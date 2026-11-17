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
| `goho_web_dsp_get_capabilities(out, capacity)` | Copies a NUL-terminated JSON capability document; returns JSON bytes excluding NUL or a negative error. |
| `goho_web_dsp_validate_graph(json, length)` | Validates Graph schema v1 without changing a context. |
| `goho_web_dsp_apply_graph(handle, json, length)` | Validates and stages a graph; the compiled plan becomes active at a processing block edge. |
| `goho_web_dsp_set_parameter(handle, node, parameter, value)` | Stages a finite in-range parameter value using graph node ID and the existing wire key. |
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
