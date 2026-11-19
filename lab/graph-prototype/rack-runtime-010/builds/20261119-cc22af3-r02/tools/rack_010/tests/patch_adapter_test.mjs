import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  compileRackPatchV2,
  loadRackPatchV2,
  migrateRackPatchV1ToV2,
  rackNumericIdForInstance,
  saveRackPatchV2,
} from "../web/patch_adapter_v2.mjs";

const fixtureUrl = new URL("../interop/examples/default_rack_patch_v2.json", import.meta.url);
const fixture = JSON.parse(await readFile(fixtureUrl, "utf8"));
const compiled = compileRackPatchV2(fixture.patch, fixture.customDefinitions);
assert.equal(compiled.modules.length, 5);
assert.equal(compiled.connections.length, 9);
assert.equal(compiled.customNodes.length, 4);
assert.ok(compiled.modules.every((module) => module.numericId > 0));
assert.equal(rackNumericIdForInstance("stable-instance"),
  rackNumericIdForInstance("stable-instance"));

assert.throws(() => compileRackPatchV2({ ...fixture.patch,
  connections: [...fixture.patch.connections,
    { kind: "cv", from: { module: "plaits-main", port: "out" },
      to: { module: "rings-main", port: "in" } }],
}, fixture.customDefinitions), /typed audio/);
assert.throws(() => compileRackPatchV2({ ...fixture.patch,
  modules: [...fixture.patch.modules, fixture.patch.modules[0]],
}, fixture.customDefinitions), /duplicate module ID/);

const roundTrip = loadRackPatchV2(saveRackPatchV2(fixture.patch,
  fixture.customDefinitions));
assert.deepEqual(roundTrip.patch, fixture.patch);
assert.deepEqual(compileRackPatchV2(roundTrip.patch,
  roundTrip.customDefinitions).connections, compiled.connections);

const legacy = {
  schema: "goho.rack-patch.v1", patchId: "online-008-compat",
  sampleRate: 48000,
  modules: [
    { id: "plaits-1", type: "mutable.plaits.original.v1", version: 1,
      parameters: { engine: 0, pitchSemitones: 48,
        harmonics: 0.5, timbre: 0.5, morph: 0.5 } },
    { id: "custom-1", type: "goho.custom.v1", version: 1, parameters: {} },
    { id: "master-1", type: "system.master.stereo.v1", version: 1,
      parameters: { gain: 0.75 } },
  ],
  connections: [
    { from: { module: "plaits-1", port: "out" },
      to: { module: "custom-1", port: "audio.in" } },
    { from: { module: "custom-1", port: "audio.out" },
      to: { module: "master-1", port: "L" } },
  ],
};
const customDefinition = fixture.customDefinitions["goho.custom.default.v2"];
const migrated = migrateRackPatchV1ToV2(legacy, customDefinition);
assert.equal(migrated.patch.schema, "goho.rack-patch.v2");
assert.equal(compileRackPatchV2(migrated.patch,
  migrated.customDefinitions).connections.length, 2);

console.log("PASS: Rack Patch v2 compile, typed cable rejection, stable IDs, " +
  "save/load round-trip and ONLINE-008 migration");
