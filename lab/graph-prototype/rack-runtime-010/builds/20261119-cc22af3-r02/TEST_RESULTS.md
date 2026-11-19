# ONLINE-010 verification summary

Environment: macOS arm64; Apple clang 17.0.0; CMake 4.2.3; Emscripten 7.0.0-git; Node v26.13.1. This is the project's verified environment, not a claim about an upstream historical build environment.

| Check | Result |
|---|---|
| Native Rack 010 suite | PASS: invalid typed edges/cycles/capacity, Rings/Clouds/Warps/all-module PCM, live parameter changes, graph removal, Stereo Master routing |
| Rack Patch adapter | PASS: v2 compile, invalid cable rejection, stable IDs, save/load, ONLINE-008 v1 migration |
| WASM PCM vs Native | PASS: Rings, Clouds, Warps and all-module concurrent scenarios; exact errors are recorded in the project execution report |
| Worklet-shaped runtime | PASS: WASM init, queued patch, active-revision acknowledgement, parameter update, variable 700-frame block, stereo PCM and Rings trigger; no DOM/shell/Node FS/Worker APIs |
| ONLINE-006 Native CTest regression | PASS: 6/6 |
| ONLINE-008/009 Rack CTest regression | PASS: latest ONLINE-009 build 2/2 |
| ONLINE-008/009 PCM and Worklet regressions | PASS |
| Real Chrome AudioWorklet playback | NOT RUN |
| Hardware / H743 / deployment | OUT OF SCOPE; NOT RUN |

The older `build/online_modular/rack-008/native` CTest cache was also invoked and its patch adapter case failed because its generated test command lacks the newer Custom Definition v2 argument. The newer ONLINE-009 native build, configured against the current test signature, passed both tests; no product or source change was made to hide the stale-build mismatch.

Native context and 12-slot pool: 6,496,288 bytes. WASM Rack context: 6,455,744 bytes. WASM linear memory: 16,777,216 bytes. Processing 32,768 frames at 48 kHz measured about 96.77 ms in Node in this run, including JS/WASM buffer-call overhead; this is a host-side reference, not browser real-time certification.
