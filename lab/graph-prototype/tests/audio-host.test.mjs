import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  GohoAudioHost,
  inspectAudioHandoff,
  fetchVerifiedRuntimeArtifacts,
  AudioHandoffPendingError,
  GOHO_AUDIO_HANDOFF_URL
} from "../audio/audio-host.mjs";
import { loadGohoModuleCatalog, validateGohoModuleCatalog } from "../catalog-loader.mjs";
import { installModuleCatalog, NODE_DEFINITIONS, PARAMETER_IDS } from "../module-catalog.mjs";

const interopRoot = new URL("../../../docs/goho/interop/", import.meta.url);
const canonicalManifest = JSON.parse(await readFile(new URL("GOHO_ONLINE_HANDOFF_MANIFEST.json", interopRoot), "utf8"));
const canonicalCatalog = JSON.parse(await readFile(new URL("GOHO_ONLINE_MODULE_CATALOG.json", interopRoot), "utf8"));
const manifestResponse = async () => ({ ok: true, json: async () => canonicalManifest });

test("audio host publishes a cumulative status snapshot and clears it on lifecycle reset", () => {
  const snapshots = [];
  const host = new GohoAudioHost({ onStatus: (status) => snapshots.push(status) });
  host.publishStatus({ state: "starting", contextState: "running" }, { reset: true });
  host.publishStatus({ graphRequestAccepted: true, graphApplyOutcome: "pending", graphApplyRequestId: 8, pendingGraphRequestId: 8 });
  host.publishStatus({ graphApplied: true, graphApplyOutcome: "activated", graphApplyPhase: "block-edge", graphGeneration: 1, renderBlockCount: 2, successfulProcessBlockCount: 2, lastAppliedGraphRequestId: 8, pendingGraphRequestId: null });
  host.publishStatus({ state: "running", contextState: "running", sampleRate: 48000 });
  assert.equal(snapshots.at(-1).graphApplied, true);
  assert.equal(snapshots.at(-1).graphApplyRequestId, 8);
  assert.equal(snapshots.at(-1).lastAppliedGraphRequestId, 8);
  assert.equal(snapshots.at(-1).graphGeneration, 1);

  host.publishStatus({ state: "stopped", contextState: "closed", graphApplied: false, graphApplyOutcome: "idle" }, { reset: true });
  assert.equal(snapshots.at(-1).graphApplyRequestId, undefined);
  assert.equal(host.getStatus().state, "stopped");
});

test("missing GOHO handoff is reported as pending, never replaced by fake DSP", async () => {
  const status = await inspectAudioHandoff({ fetchImpl: async () => ({ ok: false, status: 404 }) });
  assert.equal(status.ready, false);
  assert.match(status.reason, /manifest has not been delivered/);
  assert.equal(new AudioHandoffPendingError().code, "GOHO_DSP_HANDOFF_PENDING");
});

test("canonical program module catalog loads exact names, versions and parameter defaults", async () => {
  const absent = await loadGohoModuleCatalog({ fetchImpl: async () => ({ ok: false, status: 404 }) });
  assert.equal(absent.ready, false);
  const ready = await loadGohoModuleCatalog({ fetchImpl: async () => ({ ok: true, json: async () => canonicalCatalog }) });
  assert.equal(ready.ready, true);
  assert.equal(ready.modules.length, 4);
  installModuleCatalog(ready.catalog);
  assert.equal(NODE_DEFINITIONS.reverb.catalog.name, "GOHO Shared Reverb");
  assert.equal(NODE_DEFINITIONS.reverb.parameters[PARAMETER_IDS.reverbDecay].editorDefault, 0.55);
  assert.equal(NODE_DEFINITIONS.filter.parameters[PARAMETER_IDS.cutoff].editorDefault, 3000);
  assert.equal(NODE_DEFINITIONS.master.parameters[PARAMETER_IDS.gain].editorDefault, 0.75);
});

test("catalog v2 rejects duplicate stable module or parameter IDs and alias drift", () => {
  const duplicate = structuredClone(canonicalCatalog);
  duplicate.modules.push(structuredClone(duplicate.modules[0]));
  assert.throws(() => validateGohoModuleCatalog(duplicate), /Duplicate module_id/);
  const aliasDrift = structuredClone(canonicalCatalog);
  aliasDrift.modules[0].parameters[0].minimum = 21;
  assert.throws(() => validateGohoModuleCatalog(aliasDrift), /aliases do not match/);
});

test("canonical manifest requires pinned ABI v1 and checksummed runtime artifacts", async () => {
  const incomplete = await inspectAudioHandoff({
    fetchImpl: async () => ({ ok: true, json: async () => ({ manifest_version: 1 }) }),
    locationObject: { hostname: "localhost" }
  });
  assert.equal(incomplete.ready, false);
  assert.match(incomplete.reason, /Catalog v2, Web DSP ABI v1/);

  const local = await inspectAudioHandoff({ fetchImpl: manifestResponse, locationObject: { hostname: "localhost" } });
  assert.equal(local.ready, true);
  assert.equal(local.localTest, false);
  assert.equal(local.ownerApprovedTest, false);
  assert.equal(local.manifest.dsp.abi_version, 1);
  assert.equal(local.manifest.module_catalog_version, 2);
  assert.equal(local.manifest.dsp.wasm_path, "artifacts/goho_web_dsp.wasm");
  assert.equal(local.manifestUrl, String(GOHO_AUDIO_HANDOFF_URL));
});

test("approved GOHO DSP runtime is allowed only on GOHO-controlled domains", async () => {
  const deployed = await inspectAudioHandoff({ fetchImpl: manifestResponse, locationObject: { hostname: "goho.party" } });
  assert.equal(deployed.ready, true);
  assert.equal(deployed.ownerApprovedTest, true);
  const external = await inspectAudioHandoff({ fetchImpl: manifestResponse, locationObject: { hostname: "example.com" } });
  assert.equal(external.ready, false);
  assert.match(external.reason, /GOHO-controlled domains/);
});

test("copied official runtime artifacts match the program handoff manifest", async () => {
  for (const artifact of canonicalManifest.runtime_artifacts) {
    const bytes = await readFile(new URL(artifact.path, interopRoot));
    assert.equal(bytes.byteLength, artifact.size_bytes, `${artifact.path} byte size`);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), artifact.sha256, `${artifact.path} SHA-256`);
  }
});

test("runtime assets are fetched with the manifest build version and every declared hash is enforced", async () => {
  const requests = [];
  const loaded = await fetchVerifiedRuntimeArtifacts({
    manifest: canonicalManifest,
    manifestUrl: GOHO_AUDIO_HANDOFF_URL,
    fetchImpl: async (url, options) => {
      requests.push({ url: new URL(url), options });
      const artifactPath = new URL(url).pathname.split("/docs/goho/interop/")[1];
      const bytes = await readFile(new URL(artifactPath, interopRoot));
      return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    }
  });
  assert.equal(requests.length, 4);
  for (const { url, options } of requests) {
    assert.equal(url.searchParams.get("v"), canonicalManifest.source.build_commit);
    assert.equal(options.cache, "no-store");
  }
  assert.equal(loaded["artifacts/goho_web_dsp.wasm"].bytes.byteLength, 56699);

  await assert.rejects(fetchVerifiedRuntimeArtifacts({
    manifest: canonicalManifest,
    manifestUrl: GOHO_AUDIO_HANDOFF_URL,
    fetchImpl: async (url) => {
      const artifactPath = new URL(url).pathname.split("/docs/goho/interop/")[1];
      const bytes = await readFile(new URL(artifactPath, interopRoot));
      if (artifactPath.endsWith("goho_web_dsp.mjs")) bytes[0] ^= 0xff;
      return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    }
  }), /SHA-256 mismatch/);
});
