# GOHO Web DSP C ABI v1

Header: `tools/web_dsp/include/goho_web_dsp.h`
Implementation: `tools/web_dsp/src/c_api.cc`

All sizes and frame counts are in bytes/frames as named. Strings passed to the
API are UTF-8; graph JSON buffers are length-delimited and need not be NUL
terminated. A context handle is a small pool index, not a pointer. The current
runtime supports four contexts and host output rates from 8 kHz through 192
kHz.

One runtime instance and its contexts have one owning thread. The browser
adapter sends control messages and calls process from its AudioWorklet thread;
callers must not concurrently mutate a context from another thread.

| Function | Contract |
|---|---|
| `goho_web_dsp_abi_version()` | Returns ABI version `1`. |
| `goho_web_dsp_create(rate)` | Initializes one context and returns a nonzero handle, or `0` on invalid rate/pool/init failure. DSP runs at 48 kHz; explicit streaming conversion adapts host rate. |
| `goho_web_dsp_reset(handle)` | Resets graph and all DSP state to defaults. |
| `goho_web_dsp_destroy(handle)` | Releases the handle for reuse; no heap allocation is involved. |
| `goho_web_dsp_get_capabilities(out, capacity)` | Copies a NUL-terminated JSON capability document; returns JSON bytes excluding NUL or a negative error. ABI v1 includes each runnable node and its stable parameter ID, short v1 key, type, default, range/enum, unit, mapping curve, mutability and hardware-mapping flags. The handoff tests compare this structure with Catalog v2 in both Native and WASM builds. |
| `goho_web_dsp_validate_graph(json, length)` | Validates Graph schema v1 without changing a context. |
| `goho_web_dsp_apply_graph(handle, json, length)` | Validates and stages a graph; the compiled plan becomes active at a processing block edge. |
| `goho_web_dsp_set_parameter(handle, node, protocol_parameter_key, value)` | Stages a finite in-range parameter using the v1 short key (for example, `frequency_hz`). Do not pass the stable Catalog `parameter_id`. If a prior graph/parameter plan is still pending, returns `-4`; retry after one `process` call reaches the next block edge. |
| `goho_web_dsp_process(handle, stereo, frames)` | Writes caller-owned interleaved stereo float32 output for any positive frame count. The caller must provide `2 * frames` floats. No allocation, file access, or blocking. |

Return values are `0` for success, then `-1` argument, `-2` handle,
`-3` graph/configuration, `-4` pending-plan busy, `-5` parameter range or
identity, `-6` process/init, and `-7` output buffer/capacity errors. Output is
duplicated mono and bounded to approximately [-1, +1]; this is peak limiting,
not a loudness or dynamics processor.

`goho_web_dsp_context_bytes`, `...context_pool_bytes`, `...graph_engine_bytes`,
`...oscillator_state_bytes`, `...filter_state_bytes`, `...reverb_state_bytes`,
and `...reverb_workspace_bytes` report native object/workspace sizes in the
compiled target. The context pool reserves independent reverb workspaces so
multiple web instances do not share mutable delay memory. The WASM build uses
fixed linear memory; its exact size is tested and reported by the runtime
test.

## Audio scheduling

Internal DSP and graph coefficients use 48 kHz. For another AudioContext rate,
the adapter uses the existing streaming linear resampler; when converting
down from 48 kHz it applies a 48 kHz low-pass at 0.45 times the host rate before
resampling. AudioWorklet may supply different block sizes, so its adapter
processes chunks of at most 512 frames. Browser scheduling, device latency,
and actual real-time deadline performance remain browser/device dependent.

Graph validation, JSON encoding, graph application, and parameter messages
must run outside the per-sample DSP loop. The sample processing function itself
uses only preallocated state and the caller's output buffer.

## AudioWorklet message model

The checked-in adapter uses these `MessagePort` messages:

| Direction | `type` | Fields | Result |
|---|---|---|---|
| main thread → worklet | `initialize` | transferable `wasmBytes` | creates the ABI v1 runtime/context and posts `ready` or `error` |
| main thread → worklet | `apply-graph` | Graph Schema v1 JSON string in `json` | stages a graph; failures post `error` |
| main thread → worklet | `set-parameter` | `nodeId`, `protocolParameterKey`, finite numeric `value` | stages a short-key update; `parameterId` is accepted as the legacy message alias and also means the short key |
| worklet → main thread | `ready` | `abiVersion` | ABI version confirmation |
| worklet → main thread | `error` | `message` | validation, allocation, or processing failure |

The `process()` adapter accepts the render quantum supplied by the browser and
splits it into preallocated C ABI calls of at most 512 frames. It does not
assume 128 frames. `tools/web_dsp/tests/worklet_adapter_test.mjs` exercises
1, 63, 128, 129, 256, 511, 512, 513, and 1024-frame callbacks under Node with
an AudioWorklet stub. This is an adapter test, not execution inside a browser.

Runnable example from the repository root after building the WASM target:

```sh
node tools/web_dsp/examples/minimal_wasm_call.mjs \
  build/online_modular/goho_web_dsp.mjs \
  tools/web_dsp/interop/examples/basic_patch.json
```

It prints JSON with ABI version `1`, `48000` Hz, `128` frames, `256`
interleaved stereo samples, a finite nonzero peak, and the first eight samples.
Exact floating-point values may vary with compiler/toolchain; the tests enforce
finite bounded audio and Native/WASM parity tolerances.
