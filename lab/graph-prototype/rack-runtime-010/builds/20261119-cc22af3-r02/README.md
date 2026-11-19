# GOHO Rack 010 handoff (experimental)

This package delivers the ONLINE-010 software Rack prototype: original Plaits, Rings, Clouds and Warps DSP, one editable GOHO Custom module, and a fixed stereo Master. It runs at 48 kHz in one AudioWorklet and routes real PCM buffers. Rack Patch v2 is separate from the H743 Hardware Graph contract.

## Browser integration

Serve this directory over localhost or HTTPS so ES modules and WebAssembly can load. Create an `AudioContext` with `sampleRate: 48000`, then import `createGohoRack010Node` from `tools/rack_010/web/rack_controller_v2.mjs`. Connect the returned node to the context destination. Load `tools/rack_010/interop/examples/default_rack_patch_v2.json`, await `controller.ready`, and call `await controller.applyPatch(bundle)`. The promise resolves only after the Worklet observes the target active revision at a positive audio process block. Request acceptance alone is not activation confirmation.

The Worklet processor fetches no files itself: the controller passes verified bytes as `wasmBytes`, and Emscripten receives them as `wasmBinary`. Keep the `.mjs`, `.wasm`, processor, adapter and Rack 008 dependency paths in this package layout. The controller rejects AudioContexts not running at 48 kHz.

## Patch/runtime limits

- Up to 10 Rack modules, at most two instances of each Mutable module type and one Custom instance.
- Audio-only, acyclic connections; no CV/Gate/trigger cables or feedback. Rings/Clouds support explicit trigger commands.
- Plaits OUT/AUX, Rings ODD/EVEN, Clouds stereo outputs, and Warps OUT/AUX are independent mono ports.
- Master mirrors a sole L or R input to both outputs, preserves independent L/R inputs, and emits silence with no input.
- Fixed WASM linear memory: 16 MiB. The rack context pool uses about 6.46 MiB.

## Package layout

- `tools/rack_010/web/`: generated Emscripten module, WASM, link map, and matching Worklet adapter.
- `tools/rack_010/`: ABI, runtime source, Rack Patch v2, registry, Worklet adapter, tests and provenance.
- `tools/rack_008/`: Custom Graph v2 adapter/editor dependency retained at its import path.
- `docs/`: graph lifecycle reference.
- `MANIFEST.json` and `SHA256SUMS.txt`: content inventory and integrity hashes.

Original upstream source is not duplicated in this package. The source manifest fixes each compiler input to its commit/tree/blob/hash; accompanying upstream README and stmlib license preserve provenance and notices. This package is not a standalone source checkout; CMake builds from the GOHO repository with pinned source staging.

## Verification boundary

Native, WASM PCM parity, and an AudioWorkletGlobalScope-shaped shim passed. Actual Chrome AudioWorklet playback has not been run for this handoff. See `TEST_RESULTS.md` before integration.
