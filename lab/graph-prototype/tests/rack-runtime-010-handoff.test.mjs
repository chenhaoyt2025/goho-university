import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = new URL("../rack-runtime-010/builds/20261119-cc22af3-r02/", import.meta.url);
const expectedManifestSha = "040e845b72ebf1fbb6bb86c11b3218eb69543ef74bb1f15429c85e7309fa9f9e";

test("pinned RACK-010 handoff copy matches its manifest and all SHA256SUMS entries", async () => {
  const manifestBytes = await readFile(fileURLToPath(new URL("MANIFEST.json", root)));
  const manifestHash = createHash("sha256").update(manifestBytes).digest("hex");
  assert.equal(manifestHash, expectedManifestSha);
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  assert.equal(manifest.build_id, "20261119-cc22af3-r02");
  assert.equal(manifest.status, "EXPERIMENTAL");
  assert.equal(manifest.files.length, 31);
  for (const entry of manifest.files) {
    const bytes = await readFile(fileURLToPath(new URL(entry.path, root)));
    assert.equal(bytes.byteLength, entry.size_bytes, `${entry.path} size`);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), entry.sha256, `${entry.path} SHA-256`);
  }
  const checksums = (await readFile(fileURLToPath(new URL("SHA256SUMS.txt", root)), "utf8"))
    .split(/\r?\n/).filter(Boolean);
  assert.equal(checksums.length, 32);
  for (const line of checksums) {
    const match = line.match(/^([a-f0-9]{64})\s+(.+)$/);
    assert.ok(match, `invalid SHA256SUMS line: ${line}`);
    const bytes = await readFile(fileURLToPath(new URL(match[2].trim(), root)));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), match[1], `${match[2]} SHA-256`);
  }
});
