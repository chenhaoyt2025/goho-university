import test from "node:test";
import assert from "node:assert/strict";
import {
  RACK_MODULES,
  addRackModule,
  connectRackPorts,
  createDefaultRackPatch,
} from "../rack-model.mjs";
import { compileRack011Bundle } from "../rack-runtime-011-bridge.mjs";
import createGohoRack011 from "../rack-runtime-011/builds/20261121-cv-marbles-r02/tools/rack_011/web/goho_rack_011.mjs";
import { submitRackPatchV3 } from "../rack-runtime-011/builds/20261121-cv-marbles-r02/tools/rack_011/web/patch_adapter_v3.mjs";
import { compileRackPatchV3 } from "../rack-runtime-011/builds/20261121-cv-marbles-r02/tools/rack_011/web/patch_adapter_v3.mjs";

function setupCVPair(destinationType, destinationPort) {
  let patch = createDefaultRackPatch();
  patch = addRackModule(patch, "mutable.marbles", { row: "top", hpStart: 0 });
  patch = addRackModule(patch, destinationType, { row: "bottom", hpStart: 0 });
  const marbles = patch.modules.find((module) => module.type === "mutable.marbles");
  const destination = patch.modules.find((module) => module.type === destinationType);
  patch = connectRackPorts(patch,
    { module_id: marbles.id, port_id: "x1" },
    { module_id: destination.id, port_id: destinationPort });
  return { patch, marbles, destination };
}

test("Rack v3 compiles real Marbles CV/Gate ports and typed ABI indexes", () => {
  let { patch, marbles, destination } = setupCVPair(RACK_MODULES.plaits.type, "v_oct");
  patch = connectRackPorts(patch,
    { module_id: marbles.id, port_id: "t1" },
    { module_id: destination.id, port_id: "trig" });
  const bundle = compileRack011Bundle(patch);
  assert.equal(bundle.patch.schema, "goho.rack-patch.v3");
  const compiled = compileRackPatchV3(bundle);
  const marblesModule = compiled.modules.find((module) => module.id === marbles.id);
  assert.equal(marblesModule.type, 7);
  assert.equal(marblesModule.parameters.length, 19);
  assert.deepEqual(compiled.connections.map((edge) => [edge.kind, edge.sourcePort, edge.destinationPort]), [[1, 0, 6], [2, 0, 0]]);
});

test("Marbles CV reaches Mutable CV inputs through the v3 typed map", () => {
  const cases = [
    [RACK_MODULES.plaits.type, "model", 0],
    ["mutable.rings", "frequency_cv", 0],
    ["mutable.clouds", "position_cv", 0],
    ["mutable.warps", "carrier_level_cv", 0],
    ["mutable.beads", "position_cv", 0],
  ];
  for (const [type, port, index] of cases) {
    const { patch, marbles, destination } = setupCVPair(type, port);
    const bundle = compileRack011Bundle(patch);
    const compiled = compileRackPatchV3(bundle);
    assert.deepEqual(compiled.connections.map((edge) => [edge.kind, edge.sourcePort, edge.destinationPort]), [[1, index, index]], `${type}.${port}`);
    assert.equal(compiled.connections[0].sourceNumericId, compiled.modules.find((module) => module.id === marbles.id).numericId);
    assert.ok(destination);
  }
});

test("Rack adapter has no per-type instance caps and retains only shared runtime capacity", () => {
  let patch = createDefaultRackPatch();
  patch = addRackModule(patch, "mutable.plaits", { row: "top", hpStart: 0 });
  const bundle = compileRack011Bundle(patch);
  const template = bundle.patch.modules[0];
  bundle.patch.modules = Array.from({ length: 20 }, (_, index) => ({ ...template, id: `plaits-capacity-${index}` }));
  const compiled = compileRackPatchV3(bundle);
  assert.equal(compiled.modules.filter((module) => module.type === 1).length, 20);
  const overCapacity = structuredClone(bundle);
  overCapacity.patch.modules.push({ ...template, id: "plaits-capacity-20" });
  assert.throws(() => compileRackPatchV3(overCapacity), /module count must be 1–20/);
});


test("all Mutable CV inputs compile to their matching typed runtime ports", () => {
  const inputs = [
    [RACK_MODULES.plaits.type, ["model", "timbre_cv", "fm", "morph_cv", "harmonics_cv", "level", "v_oct"]],
    ["mutable.rings", ["frequency_cv", "structure_cv", "brightness_cv", "damping_cv", "position_cv", "v_oct"]],
    ["mutable.clouds", ["position_cv", "size_cv", "v_oct", "blend_cv", "density_cv", "texture_cv"]],
    ["mutable.warps", ["carrier_level_cv", "modulator_level_cv", "algorithm_cv", "timbre_cv"]],
    ["mutable.beads", ["position_cv", "size_cv", "v_oct", "density_cv", "shape_cv", "time_cv", "dry_wet_cv", "reverb_cv"]],
  ];
  for (const [type, ports] of inputs) {
    for (let index = 0; index < ports.length; index += 1) {
      const { patch, marbles, destination } = setupCVPair(type, ports[index]);
      const compiled = compileRackPatchV3(compileRack011Bundle(patch));
      assert.deepEqual(
        compiled.connections.map((edge) => [edge.kind, edge.sourcePort, edge.destinationPort]),
        [[1, 0, index]],
        `${type}.${ports[index]}`,
      );
      assert.ok(compiled.modules.some((module) => module.id === marbles.id));
      assert.ok(compiled.modules.some((module) => module.id === destination.id));
    }
  }
});

test("built Rack 011 WASM applies Marbles CV to real Plaits PCM", async () => {
  async function render(withCv) {
    const wasm = await createGohoRack011();
    const handle = wasm._goho_rack_011_create(48000);
    assert.equal(handle, 1);
    try {
      let patch = createDefaultRackPatch();
      patch = addRackModule(patch, RACK_MODULES.plaits.type, { row: "top", hpStart: 0 });
      const plaits = patch.modules.find((module) => module.type === RACK_MODULES.plaits.type);
      plaits.id = "plaits-cv-pcm-test";
      if (withCv) {
        patch = addRackModule(patch, "mutable.marbles", { row: "bottom", hpStart: 0 });
        const marbles = patch.modules.find((module) => module.type === "mutable.marbles");
        marbles.id = "marbles-cv-pcm-test";
        patch = connectRackPorts(patch,
          { module_id: marbles.id, port_id: "x1" },
          { module_id: plaits.id, port_id: "v_oct" });
      }
      patch = connectRackPorts(patch,
        { module_id: plaits.id, port_id: "out" },
        { module_id: "master-1", port_id: "left" });
      const bundle = compileRack011Bundle(patch);
      submitRackPatchV3(wasm, handle, bundle.patch, bundle.customDefinitions);
      const pointer = wasm._malloc(128 * 2 * Float32Array.BYTES_PER_ELEMENT);
      assert.ok(pointer);
      const samples = [];
      try {
        for (let block = 0; block < 400; block += 1) {
          assert.equal(wasm._goho_rack_011_process(handle, pointer, 128), 0);
          if (block < 100) continue;
          const start = pointer >>> 2;
          for (let frame = 0; frame < 128; frame += 1) samples.push(wasm.HEAPF32[start + frame * 2]);
        }
      } finally {
        wasm._free(pointer);
      }
      return samples;
    } finally {
      wasm._goho_rack_011_destroy(handle);
    }
  }

  const dry = await render(false);
  const cv = await render(true);
  assert.equal(dry.length, cv.length);
  let squaredDifference = 0;
  for (let index = 0; index < dry.length; index += 1) {
    const difference = dry[index] - cv[index];
    squaredDifference += difference * difference;
  }
  const rmsDifference = Math.sqrt(squaredDifference / dry.length);
  assert.ok(rmsDifference > 1e-5, `Marbles CV should change Plaits PCM; got RMS delta ${rmsDifference}`);
});

test("Worklet-style patch submission retains Custom definitions", async () => {
  const wasm = await createGohoRack011();
  const handle = wasm._goho_rack_011_create(48000);
  assert.equal(handle, 1);
  try {
    const patch = addRackModule(createDefaultRackPatch(), RACK_MODULES.custom.type);
    const bundle = compileRack011Bundle(patch);
    assert.ok(Object.keys(bundle.customDefinitions).length);
    const targetRevision = submitRackPatchV3(wasm, handle, bundle.patch, bundle.customDefinitions);
    const pcm = wasm._malloc(128 * 2 * Float32Array.BYTES_PER_ELEMENT);
    try {
      assert.equal(wasm._goho_rack_011_process(handle, pcm, 128), 0);
      assert.equal(wasm._goho_rack_011_active_revision(handle), targetRevision);
    } finally {
      wasm._free(pcm);
    }
  } finally {
    wasm._goho_rack_011_destroy(handle);
  }
});
