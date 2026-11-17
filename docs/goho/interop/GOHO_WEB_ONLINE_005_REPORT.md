# GOHO WEB ONLINE 005 Report

## Scope and delivery boundary

- Branch: `feature/goho-next019-webusb-graph-prototype`
- Project: `/Users/hoho_mini/Documents/TOE/GOHO_Web`
- Runtime handoff retained unchanged: source commit `3f6bff1eeb498cafb8ec0ac80f42b38bf512512a`; WASM SHA-256 `d9d5302bf657e47a7cb27dd7682d40b3f12125f8e16b158a04e7ae0101b5b531`.
- No firmware, GOHO-eurorack, third-party library, `main`, or production deployment changes.

## Findings

The ONLINE-004 browser page replaced its `latestStatus` object on every callback. `GohoAudioHost` first received Graph confirmation fields from the adapter, then published a later `running` status without those fields. The test consequently reported “Graph Apply not confirmed” even though its status object had discarded the confirmation. The page and host now both use a cumulative status snapshot; the regression page intentionally replaces its local copy so an incomplete host snapshot will fail again.

The ABI lifecycle was checked against the read-only program implementation and `GOHO_GRAPH_APPLY_LIFECYCLE.md`:

1. `apply_graph() == 0` means accepted/staged, not active.
2. At 48 kHz, the next successful positive-frame `goho_web_dsp_process()` consumes the staged graph before producing that block.
3. ABI v1 has no activation query or generation field. The new `graphGeneration` is therefore explicitly a Web Worklet observed counter, incremented only after a successful process call; it is not claimed to come from the ABI.

The supplied earlier `apply-graph request timed out` text is a separate outcome from the status-object loss. Without a fresh real-browser trace, this turn cannot establish whether that run lacked a scheduled callback or lost a reply. The added events distinguish those cases. A timeout after acceptance is now reported as an unknown activation outcome, and any late acknowledgment must match the original request ID before it can restore the active status.

The Worklet remains connected to the zero-gain keep-alive route before initial Graph Apply and returns `true` while rendering. The implementation records callback invocation separately from successful WASM processing and Graph activation. AudioWorklet `process()` is the render-block callback; the code reads actual frame-array lengths instead of assuming a fixed quantum, consistent with [MDN’s AudioWorkletProcessor.process documentation](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process).

## Changes

- `lab/graph-prototype/audio/audio-host.mjs`
  - Publishes cumulative status snapshots and clears them on Start/Stop lifecycle resets.
  - Requests and verifies a 48 kHz AudioContext, the rate needed for the ABI v1 block-edge proof used here.
  - Reports context creation/resume, state changes, output connection and stop diagnostics.
- `lab/graph-prototype/audio/goho-audio-adapter.mjs`
  - Separates accepted/pending from activated Graph state.
  - Validates matching request IDs, block-edge phase, positive successful render evidence and last applied ID.
  - Keeps BUSY retries bounded to 8 attempts; tracks accepted requests that time out and safely reconciles a late matching acknowledgment.
  - Marks accepted-but-unconfirmed requests as unknown rather than claiming the old graph is active.
- `lab/graph-prototype/audio/goho_web_dsp_worklet_loader.mjs` and `goho_web_dsp_worklet_processor.mjs`
  - Add low-frequency lifecycle/Graph diagnostics, `renderBlockCount`, `successfulProcessBlockCount`, `lastRenderFrames`, Web-observed `graphGeneration`, pending/last-applied request IDs, and last Graph error.
  - A Graph acknowledgment is sent only after a positive-frame WASM process call returns success at 48 kHz. Metrics remain independent and are reported in 256-block windows.
- `lab/graph-prototype/app.mjs`
  - Shows Graph generation, render callback evidence and metrics availability separately; retains an error until a new valid Graph or parameter confirmation.
  - Diagnostics download records event names, IDs, phases, results, counters and error codes.
- `lab/graph-prototype/tests/start-audio-browser.html`
  - Verifies lifecycle events, initial and subsequent Graph IDs/generations, real output, OSC 220/440 Hz, Filter, Reverb, Master Volume, two branches, reordering, undo/redo-style graph restoration, invalid-Graph preservation, Stop/Start and metrics availability.
  - Regression status is replaced per callback to exercise the host’s full-snapshot contract.
- `lab/graph-prototype/index.html`: bumps the experiment cache key to `goho-web-online-005`.
- Automated tests cover adapter, host snapshot, actual WASM Graph activation, BUSY/retry, missing process callbacks, request expiry/late acknowledgment, unsupported sample rate, parameters and lifecycle.

## Verification

- `node --experimental-vm-modules --test lab/graph-prototype/tests/*.test.mjs`: **PASS, 49/49**.
- `node --experimental-vm-modules lab/graph-prototype/tests/audio-worklet-scope-regression.mjs`: **PASS** with the actual handoff WASM in an isolated AudioWorklet-shaped VM. This is not a browser test.
- JavaScript syntax checks, extracted browser regression module syntax check, and `git diff --check`: **PASS**.
- Local server routes `/lab/graph-prototype/` and `/lab/graph-prototype/tests/start-audio-browser.html`: **HTTP 200**.
- Real Chrome Start Audio/browser regression: **NOT RUN**. No Google Chrome or Chromium executable is installed in this environment; the available 360 browser was not controlled. The regression page is ready for a real Chrome run.

## Remaining browser acceptance

Open `http://127.0.0.1:8765/lab/graph-prototype/tests/start-audio-browser.html`, click **Run browser regression**, and check for `data-result="PASS"`. The page’s `window.gohoBrowserRegression` object contains its status snapshot and event trace if it fails. Test the main page’s Start Audio and Graph editor separately in Chrome as well. Do not use `blockFrames` or `wasmMemoryBytes` alone to judge Graph Apply; inspect the matching Graph request ID, activation generation, successful process count and `graph-apply-ack-received` event.

## Git

- Implementation commit: `c508f69927fbc3736df99b8b9bd266f98eb47dc5`.
- Branch: `feature/goho-next019-webusb-graph-prototype`.
- Production deployment: not performed.
