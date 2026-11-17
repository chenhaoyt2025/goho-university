# GOHO WEB ONLINE 004 Report

## Result

Implemented on `feature/goho-next019-webusb-graph-prototype`. The confirmed browser error came from calling `TextEncoder` in the app AudioWorklet, where the user’s Chromium 132 session reported it missing. The rejected async message was not returned to the main thread, so Graph Apply appeared only as a timeout.

A second timing issue was fixed: GOHO ABI v1 stages a graph and activates it at a processing block edge. Previously the Worklet was not connected until after the adapter had awaited Graph Apply. It now runs into a zero-gain keep-alive while the initial graph is applied; the host connects audible output only after receiving the block-edge confirmation. This matches the Web Audio model where `process()` is called for each render quantum and Worklet messages use an asynchronous `MessagePort` ([AudioWorkletProcessor.process](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process), [AudioWorkletGlobalScope](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletGlobalScope)).

## Changes

- Added a UTF-8 encoder fallback with correct byte lengths, Unicode scalar handling, malformed-surrogate replacement, a 64 KiB Graph JSON limit, and WASM heap-bound checks.
- Wrapped Worklet request handling so initialization, Graph Apply, parameters, ABI failures, processing errors, and exceptions return request-correlated structured diagnostics with phase, code, status, retryability, and stack.
- Delayed Graph and parameter success replies until a successful audio process block; preserved BUSY retry and prior valid graph behavior.
- Made Stop/Dispose cancel pending work, release timers and listeners, clear metrics, and prevent stale Worklet events from updating the closed session.
- Added a silent keep-alive connection before initial Graph Apply; output becomes audible after confirmation.
- Updated the main page and browser regression page to `goho-online-004`. Diagnostics now retain request ID/type, phase, error code/status, and Worklet stack.
- Kept the official handoff artifacts, ABI, schemas, WebUSB protocol, and local Patch storage unchanged. The copied official handoff loader/processor files remain checksum-verified and are not the app’s execution path; the app loads its own adapter and processor.

## Verification

- **PASS:** 43 Node tests (`node --test lab/graph-prototype/tests/*.test.mjs`).
- **PASS:** Isolated AudioWorklet-shaped VM regression with the actual GOHO WASM: startup, UTF-8 Graph Apply, parameter update, malformed/oversized inputs, heap bounds, ABI errors, BUSY/retry, process failure, duplicate request handling, and Stop/Start/Dispose. This is not browser testing.
- **PASS:** JavaScript syntax checks and `git diff --check`.
- **PASS:** Local HTTP server returns 200 for the main page and browser regression page.
- **PASS:** All 37 entries in `docs/goho/interop/SHA256SUMS.txt` verify.
- **PASS:** Handoff ZIP SHA-256: `a0b82ab3ec0adc1fe281edbf07027d8471c0708ca2f5f956ac83cba3f1ea4945`.
- **PASS:** WASM SHA-256: `d9d5302bf657e47a7cb27dd7682d40b3f12125f8e16b158a04e7ae0101b5b531`.
- **NOT RUN:** Real Chromium/Chrome Start Audio. No Google Chrome or Chromium app is installed on this Mac. The available 360 browser was not used.

## Delivery

- Implementation commit: `ca48695` (`Fix AudioWorklet graph apply and UTF-8 handling`).
- Branch: `feature/goho-next019-webusb-graph-prototype`.
- No firmware or third-party library changes; no main merge or goho.party deployment.
- Browser pages: `http://127.0.0.1:8765/lab/graph-prototype/` and `http://127.0.0.1:8765/lab/graph-prototype/tests/start-audio-browser.html`.

## One browser acceptance step

Open the regression page in Chrome and click **Run browser regression**. Send back the result block if it does not finish with `PASS`.
