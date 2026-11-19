import test from "node:test";
import assert from "node:assert/strict";
import createGohoWebDsp from "../../../docs/goho/interop/artifacts/goho_web_dsp.mjs";
import { addNode, createDefaultDraft, moveNode, setParameter } from "../graph-model.mjs";
import { createGohoDspGraphV1 } from "../hardware-config.mjs";

function makeReverbDraft(frequency) {
  let draft = setParameter(createDefaultDraft(), "osc-main", "frequency_hz", frequency);
  draft = addNode(draft, "reverb", "chain_a", "reverb-main");
  draft = setParameter(draft, "reverb-main", "mix", 0.85);
  draft = setParameter(draft, "reverb-main", "decay", 0.9);
  return draft;
}

test("Reverb workspace remains isolated across three C ABI contexts in one WASM instance", async () => {
  const module = await createGohoWebDsp();
  const rate = 48000;
  const frames = 128;
  const bytes = frames * 2 * Float32Array.BYTES_PER_ELEMENT;
  const handles = [
    module._goho_web_dsp_create(rate),
    module._goho_web_dsp_create(rate),
    module._goho_web_dsp_create(rate)
  ];
  const outputPointer = module._malloc(bytes);
  assert.ok(handles.every((handle) => handle !== 0), "all three DSP contexts should allocate");
  assert.ok(outputPointer !== 0, "interleaved output buffer should allocate");

  function apply(handle, graph) {
    const encoded = new TextEncoder().encode(JSON.stringify(graph));
    const pointer = module._malloc(encoded.length);
    assert.ok(pointer !== 0);
    module.HEAPU8.set(encoded, pointer);
    const status = module._goho_web_dsp_apply_graph(handle, pointer, encoded.length);
    module._free(pointer);
    assert.equal(status, 0, "graph should be accepted by the native WASM runtime");
  }

  function render(handle) {
    assert.equal(module._goho_web_dsp_process(handle, outputPointer, frames), 0);
    const start = outputPointer >>> 2;
    return new Float32Array(module.HEAPF32.subarray(start, start + frames * 2));
  }

  try {
    apply(handles[0], createGohoDspGraphV1(makeReverbDraft(440)));
    const sharedGraph = createGohoDspGraphV1(makeReverbDraft(220));
    apply(handles[1], sharedGraph);
    apply(handles[2], sharedGraph);

    let leftRms = 0;
    for (let block = 0; block < 128; block += 1) {
      const reference = render(handles[1]);
      render(handles[0]); // Exercise a distinct oscillator and its independent Reverb state.
      const comparison = render(handles[2]);
      if (block === 127) {
        leftRms = Math.sqrt(reference.reduce((sum, sample) => sum + sample * sample, 0) / reference.length);
      }
      assert.deepEqual(comparison, reference, `identical contexts diverged after interleaved block ${block}`);
    }
    assert.ok(leftRms > 0.01, "the identical contexts should render audible non-zero samples");
  } finally {
    for (const handle of handles) if (handle) module._goho_web_dsp_destroy(handle);
    if (outputPointer) module._free(outputPointer);
  }
});

test("Filter and Reverb node order changes the rendered DSP output", async () => {
  const module = await createGohoWebDsp();
  const frames = 128;
  const handles = [module._goho_web_dsp_create(48000), module._goho_web_dsp_create(48000)];
  const outputPointer = module._malloc(frames * 2 * Float32Array.BYTES_PER_ELEMENT);
  let draft = setParameter(createDefaultDraft(), "osc-main", "frequency_hz", 440);
  draft = addNode(draft, "filter", "chain_a", "filter-low");
  draft = setParameter(draft, "filter-low", "cutoff_hz", 300);
  draft = addNode(draft, "reverb", "chain_a", "reverb-main");
  draft = setParameter(draft, "reverb-main", "mix", 1);
  draft = setParameter(draft, "reverb-main", "decay", 0.9);
  const filterThenReverb = draft;
  const reverbThenFilter = moveNode(draft, "reverb-main", "chain_a", 0);

  function apply(handle, graph) {
    const encoded = new TextEncoder().encode(JSON.stringify(createGohoDspGraphV1(graph)));
    const pointer = module._malloc(encoded.length);
    module.HEAPU8.set(encoded, pointer);
    const status = module._goho_web_dsp_apply_graph(handle, pointer, encoded.length);
    module._free(pointer);
    assert.equal(status, 0);
  }
  function render(handle) {
    assert.equal(module._goho_web_dsp_process(handle, outputPointer, frames), 0);
    const start = outputPointer >>> 2;
    return new Float32Array(module.HEAPF32.subarray(start, start + frames * 2));
  }

  try {
    apply(handles[0], filterThenReverb);
    apply(handles[1], reverbThenFilter);
    for (let block = 0; block < 256; block += 1) {
      render(handles[0]);
      render(handles[1]);
    }
    let squaredDifference = 0;
    let sampleCount = 0;
    for (let block = 0; block < 32; block += 1) {
      const first = render(handles[0]);
      const second = render(handles[1]);
      for (let index = 0; index < first.length; index += 1) {
        squaredDifference += (first[index] - second[index]) ** 2;
        sampleCount += 1;
      }
    }
    const differenceRms = Math.sqrt(squaredDifference / sampleCount);
    assert.ok(differenceRms > 0.0001, `reordering effects should change audio (difference RMS ${differenceRms})`);
  } finally {
    for (const handle of handles) if (handle) module._goho_web_dsp_destroy(handle);
    if (outputPointer) module._free(outputPointer);
  }
});
