import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import createRack from "../rack-runtime/builds/1b10ba10f8a2/goho_rack_008.mjs";
import { submitRackPatch } from "../rack-runtime/builds/1b10ba10f8a2/patch_adapter.mjs";
import {
  compileRackRuntimeBundle,
  connectRackPorts,
  createDefaultRackPatch,
  createStereoDemoPatch,
  disconnectRackConnection,
  setCustomParameter,
  updateCustomDefinition,
} from "../rack-model.mjs";

const wasmBytes = new Uint8Array(await readFile(fileURLToPath(new URL(
  "../rack-runtime/builds/1b10ba10f8a2/goho_rack_008.wasm", import.meta.url,
))));
const runtime = await createRack({ wasmBinary: wasmBytes });

function render(patch, customDefinition, frames = 512) {
  const handle = runtime._goho_rack_008_create(48000);
  assert.ok(handle > 0);
  const pointer = runtime._malloc(frames * 2 * Float32Array.BYTES_PER_ELEMENT);
  assert.ok(pointer > 0);
  try {
    const revision = submitRackPatch(runtime, handle, patch, customDefinition);
    assert.equal(runtime._goho_rack_008_process(handle, pointer, frames), 0);
    assert.equal(runtime._goho_rack_008_active_revision(handle), revision);
    return runtime.HEAPF32.slice(pointer >>> 2, (pointer >>> 2) + frames * 2);
  } finally {
    runtime._goho_rack_008_destroy(handle);
    runtime._free(pointer);
  }
}

function monoDemoPatch() {
  const patch = createStereoDemoPatch(createDefaultRackPatch());
  patch.connections = patch.connections.filter((edge) => !(edge.to.module_id === "master-1" && edge.to.port_id === "right"));
  return patch;
}

test("explicit mono demo generates real Plaits PCM through Custom and mirrors Master L to stereo", () => {
  const bundle = compileRackRuntimeBundle(monoDemoPatch());
  const pcm = render(bundle.patch, bundle.customDefinition);
  assert.ok(pcm.some((sample) => Math.abs(sample) > 1e-8));
  for (let index = 0; index < pcm.length; index += 2)
    assert.equal(pcm[index], pcm[index + 1], "default L-only route must copy the same PCM to R");
});

test("web Custom filter changes PCM, Stereo Demo separates channels, and empty Master is silent", () => {
  const defaultPatch = monoDemoPatch();
  const base = compileRackRuntimeBundle(defaultPatch);
  const customModule = defaultPatch.modules.find((module) => module.type === "goho.custom");
  const lowCut = setCustomParameter(customModule.custom_definition, "filter-1", "cutoff_hz", 400);
  const filteredPatch = updateCustomDefinition(defaultPatch, lowCut);
  const filtered = compileRackRuntimeBundle(filteredPatch);
  const basePcm = render(base.patch, base.customDefinition);
  const filteredPcm = render(filtered.patch, filtered.customDefinition);
  assert.ok(basePcm.some((sample, i) => sample !== filteredPcm[i]), "Filter must change real PCM");

  const lowerGain = setCustomParameter(customModule.custom_definition, "gain-1", "gain", 0.25);
  const gainPatch = compileRackRuntimeBundle(updateCustomDefinition(defaultPatch, lowerGain));
  const gainPcm = render(gainPatch.patch, gainPatch.customDefinition);
  assert.ok(basePcm.some((sample, i) => sample !== gainPcm[i]), "Gain must change real PCM");

  const moreResonant = setCustomParameter(customModule.custom_definition, "filter-1", "resonance", 0.8);
  const resonancePatch = compileRackRuntimeBundle(updateCustomDefinition(defaultPatch, moreResonant));
  const resonancePcm = render(resonancePatch.patch, resonancePatch.customDefinition);
  assert.ok(basePcm.some((sample, i) => sample !== resonancePcm[i]), "Filter resonance must change real PCM");

  const stereo = compileRackRuntimeBundle(createStereoDemoPatch());
  const stereoPcm = render(stereo.patch, stereo.customDefinition);
  assert.ok(stereoPcm.some((sample, i) => i % 2 === 0 && sample !== stereoPcm[i + 1]),
    "Plaits OUT/AUX must remain independent in the stereo demo");

  const silentPatch = structuredClone(defaultPatch);
  silentPatch.connections = [];
  const silent = compileRackRuntimeBundle(silentPatch);
  assert.ok(render(silent.patch, silent.customDefinition).every((sample) => sample === 0),
    "unconnected Master must remain silent");
});

test("a right-only Master input mirrors Plaits AUX to both output channels", () => {
  let patch = monoDemoPatch();
  patch = disconnectRackConnection(patch, patch.connections.find((edge) => edge.to.module_id === "master-1" && edge.to.port_id === "left").id);
  patch = connectRackPorts(patch,
    { module_id: "plaits-1", port_id: "aux" },
    { module_id: "master-1", port_id: "right" });
  const bundle = compileRackRuntimeBundle(patch);
  const pcm = render(bundle.patch, bundle.customDefinition);
  assert.ok(pcm.some((sample) => Math.abs(sample) > 1e-8));
  for (let index = 0; index < pcm.length; index += 2)
    assert.equal(pcm[index], pcm[index + 1], "R-only route must mirror the same PCM to L");
});
