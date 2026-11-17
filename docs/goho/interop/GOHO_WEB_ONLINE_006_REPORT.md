# GOHO WEB ONLINE 006 — OSC Frequency Regression Report

## Result

The reported `220 Hz → 364 Hz` was caused by the browser regression measurement window, not by the GOHO WASM parameter path or oscillator. Replaying the old browser measurement against actual GOHO WASM PCM reproduced **364.2578125 Hz**. Measuring new, non-overlapping Worklet PCM produces **220.0005 Hz** and **439.9997 Hz**.

The runtime WASM and firmware were not changed. The Google Chrome browser run is **NOT RUN** because Google Chrome is not installed in this environment.

## Parameter Path Review

1. The UI input handler reads `Number(input.value)` for Frequency because this parameter is not percentage-scaled, then stores that numeric value in the draft.
2. The GOHO oscillator source node ID is `osc-main`.
3. Catalog v2 maps stable parameter ID `goho.native.oscillator.basic.frequency_hz` to protocol key `frequency_hz`.
4. The UI sends `nodeId`, short protocol key, and numeric value to `GohoAudioHost.setParameter`.
5. The adapter coalesces rapid updates to the latest value and sends a correlated `set-parameter` message.
6. The Worklet UTF-8 encodes `osc-main` and `frequency_hz`, and calls `_goho_web_dsp_set_parameter(..., 440)`.
7. C ABI v1 recognizes the source node and frequency key, stages the updated graph config, and returns status `0`. The Worklet separately reports Accepted and then confirms Activated after a successful DSP process block.
8. `GraphAudioEngine::ApplyPlan` calls `SineOscillator::SetFrequency`. The oscillator sets its phase increment directly; this implementation does not smooth frequency changes.

The trace shows the value remains **440 Hz**, with the correct source node and request correlation. The observed 364 Hz does not indicate a conversion, stale-request, BUSY, or DSP error.

## Root Cause: Old Browser Measurement

The previous test used an `AnalyserNode` with `fftSize = 16384`. At 48 kHz, each time-domain snapshot spans **341.333 ms**. It waited 180 ms after changing Frequency, then read three snapshots 40 ms apart. These are overlapping rolling windows; each still contains samples from before the parameter update. Summing crossings from those windows and dividing by all three full windows averages the old and new pitches during the transition.

The old method was replayed using the actual GOHO WASM Worklet output: after 68 × 128-frame blocks (181.333 ms), followed by two 15-block steps (40 ms each), its three overlapping windows report **364.2578125 Hz**. This closely matches the browser's reported 364 Hz and reproduces the failure without changing any expected frequency.

The Web Audio API specifies that the `AnalyserNode` time-domain data represents the most recent `fftSize` sample-frames, which is why the 180 ms wait did not clear the earlier samples. See the [Web Audio API specification](https://www.w3.org/TR/webaudio/) and [AnalyserNode `getFloatTimeDomainData()` documentation](https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/getFloatTimeDomainData).

## Fix

- Added bounded, opt-in PCM capture inside the AudioWorklet. A capture is limited to 16,384 samples, records sample rate and graph/parameter request IDs, and transfers one `ArrayBuffer` after the requested window is complete. Normal rendering does not stream PCM to the main thread.
- Added optional capture of the first activated output block to the parameter acknowledgement. This is used only by the manual regression page.
- Added a shared PCM analyzer that removes DC and interpolates positive zero crossings.
- The browser regression now captures 8,192 future samples per window, measures three consecutive windows, and calls a pitch settled only when all three are within ±2 Hz of the target and remain within 2 Hz of one another.
- Browser checks now show separate PASS / FAIL / SKIPPED entries for parameter Accepted, block-edge Activated, transition PCM, and stable audio, and continue reporting unrelated checks after an individual failure.
- Updated the app and test cache revision to `goho-web-online-006`.

## Actual GOHO WASM PCM Measurements

All samples below came from the actual handoff WASM running through the project AudioWorklet processor in the Node regression harness, not from a JavaScript oscillator substitute.

| Capture | Samples | Rate | Measured frequency | RMS | SHA-256 |
|---|---:|---:|---:|---:|---|
| Before update, 220 Hz | 8,192 | 48,000 Hz | 220.000539 Hz | 0.530285 | `fbab5ffba76913285f2e9cad94745b03dad92eb6da4ddd0035b28d8e45b35d45` |
| First activated block, 440 Hz | 128 | 48,000 Hz | 439.999325 Hz* | 0.511150 | `b1a98db78639aea3bc3055fcc23af435adb7245c373328a929b7e074784329a6` |
| Stable 440 Hz window 1 | 8,192 | 48,000 Hz | 439.999724 Hz | 0.530640 | `98c314e2c889695b84ea2b13b9294d9b63e5513c03653649f0d298a69bf283ff` |
| Stable 440 Hz window 2 | 8,192 | 48,000 Hz | 439.999721 Hz | 0.530454 | `d9749a1a797877ab1a965d14641a7834835a7f4c482aa00f323b52fac294e658` |
| Stable 440 Hz window 3 | 8,192 | 48,000 Hz | 439.999720 Hz | 0.530115 | `e65129cdd8a052e09aa2b2113d38cc708ae1ba0919d46bd0fde38da8b3a5b74` |
| Stable return to 220 Hz, window 1 | 8,192 | 48,000 Hz | 220.000538 Hz | 0.530183 | `2b3e1ef12081fb85b6097634189454c49c77733318451503f11dc03772779662` |

\* The 128-sample block contains only about one 220/440 Hz cycle. It is evidence of the first post-update output block, not the stable-pitch acceptance window.

The three 440 Hz windows and three return-to-220 Hz windows passed the stability rule. Rapid `220 → 330 → 440 Hz` updates ended at **439.999724 Hz** in an 8,192-sample capture. The actual PCM vectors, their hashes, crossing counts, and RMS are emitted by running the test with `GOHO_PCM_DIAGNOSTICS=1`.

## Verification

- Node tests using actual WASM: **53 PASS, 0 FAIL** (`node --experimental-vm-modules --test lab/graph-prototype/tests/*.mjs`).
- Targeted GOHO WASM PCM test: **5 PASS, 0 FAIL**.
- PCM analysis tests: 220 Hz and 440 Hz precision, stable-window criteria, and 220 ↔ 440 changes covered.
- Worklet tests: bounded capture, request IDs, transfer-list usage, first-block capture, BUSY/retry, and repeated lifecycle covered.
- JavaScript syntax checks and the browser regression inline module parse: **PASS**.
- Local test page and graph prototype responded HTTP 200.
- AudioWorklet-shaped isolated VM regression: **PASS**, but this is not a real browser test.
- Real Google Chrome Browser Regression: **NOT RUN**; `/Applications/Google Chrome.app` and Chrome/Chromium executables are absent.
- Physical hardware / WebUSB: **NOT RUN**.
- GOHO firmware repository: unchanged.
- GOHO WASM SHA-256 unchanged: `d9d5302bf657e47a7cb27dd7682d40b3f12125f8e16b158a04e7ae0101b5b531`.

## Files Changed

- `lab/graph-prototype/audio/goho_web_dsp_worklet_processor.mjs`
- `lab/graph-prototype/audio/goho-audio-adapter.mjs`
- `lab/graph-prototype/audio/audio-host.mjs`
- `lab/graph-prototype/audio/pcm-analysis.mjs`
- `lab/graph-prototype/app.mjs`
- `lab/graph-prototype/index.html`
- `lab/graph-prototype/tests/start-audio-browser.html`
- `lab/graph-prototype/tests/worklet-wasm.test.mjs`
- `lab/graph-prototype/tests/audio-adapter.test.mjs`
- `lab/graph-prototype/tests/pcm-analysis.test.mjs`
- `lab/graph-prototype/tests/audio-worklet-scope-regression.mjs`

The test page is available at `http://127.0.0.1:8765/lab/graph-prototype/tests/start-audio-browser.html`. Click **Run browser regression** in Google Chrome to perform the remaining real-browser acceptance. No result from that run is claimed here.

## Runtime and Repository Boundary

- GOHO runtime source/build commit: `3f6bff1eeb498cafb8ec0ac80f42b38bf512512a`.
- WASM SHA-256: `d9d5302bf657e47a7cb27dd7682d40b3f12125f8e16b158a04e7ae0101b5b531`.
- Experimental branch: `feature/goho-next019-webusb-graph-prototype`.
- Implementation commit: `a80a669a78b28eaf0127e40ad01c8f2658aaae42`.
- No firmware, main branch, `goho.party`, or Cloudflare deployment changes.
- Program AI does not need to provide another handoff for this browser-measurement fix.
