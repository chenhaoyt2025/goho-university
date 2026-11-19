import test from "node:test";
import assert from "node:assert/strict";
import { compileRackPatch } from "../rack-runtime/builds/1b10ba10f8a2/patch_adapter.mjs";
import {
  compileRackRuntimeBundle,
  createDefaultRackPatch,
  createStereoDemoPatch,
  disconnectRackConnection,
} from "../rack-model.mjs";

test("explicit demo patch compiles against the verified Rack WASM adapter", () => {
  const demo = createStereoDemoPatch(createDefaultRackPatch());
  demo.connections = demo.connections.filter((edge) => !(edge.to.module_id === "master-1" && edge.to.port_id === "right"));
  const bundle = compileRackRuntimeBundle(demo);
  const compiled = compileRackPatch(bundle.patch, bundle.customDefinition);
  assert.equal(compiled.customSource, 1);
  assert.equal(compiled.masterLeftSource, 3);
  assert.equal(compiled.masterRightSource, 0);
  assert.deepEqual(compiled.customNodes.map((node) => node.type), [0, 1, 2, 3]);
  assert.deepEqual(compiled.customNodes.slice(1, 3).map((node) => node.value), [12000, 1]);
  assert.equal(compiled.customNodes[1].secondaryValue, 0.2);
});

test("Stereo Demo routes Plaits AUX to the independent Master R input", () => {
  const bundle = compileRackRuntimeBundle(createStereoDemoPatch());
  const compiled = compileRackPatch(bundle.patch, bundle.customDefinition);
  assert.equal(compiled.masterLeftSource, 3);
  assert.equal(compiled.masterRightSource, 2);
});

test("disconnected Master compiles to two silent inputs", () => {
  let patch = createStereoDemoPatch(createDefaultRackPatch());
  for (const edge of [...patch.connections]) patch = disconnectRackConnection(patch, edge.id);
  const bundle = compileRackRuntimeBundle(patch);
  const compiled = compileRackPatch(bundle.patch, bundle.customDefinition);
  assert.equal(compiled.masterLeftSource, 0);
  assert.equal(compiled.masterRightSource, 0);
});
