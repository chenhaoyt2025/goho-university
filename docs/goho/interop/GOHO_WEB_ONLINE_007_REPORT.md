# GOHO WEB ONLINE 007 Report

Date: 2026-11-18  
Branch: `feature/goho-next019-webusb-graph-prototype`  
Scope: local experiment branch only; no firmware, production deploy, push, or main merge.

## Changes

- Read and verified the program AI's `PREPARED / HARDWARE NOT RUN` acceptance contract. The prepared BIN is 154640 bytes with SHA-256 `f13b006edd5cc71093dede506e30261707e1902a3ebdcffc4e78a1b52c193515`; it was not flashed.
- The USB picker still uses shared VID/PID `0x0483:0x5740`, then rejects the device before opening unless the USB product string is exactly `GOHO Graph Prototype`. HELLO must also identify `GOHO-H743`, protocol v1, app name `GOHO Graph Prototype`, and app product ID `16`.
- Descriptor discovery requires exactly one matching vendor bulk interface in the selected configuration, with endpoint number 5 in both directions. The interface number remains dynamically discovered and claimed; Audio/MIDI interfaces are not claimed.
- On connect or page refresh, `GET_CONFIG` is captured as cached config only. It does not set Apply or runtime state. After Apply, the page distinguishes the `{applied:true}` staging acknowledgement from a matching cached-config echo; neither is called proof of audible DSP execution.
- Manual Config Echo compares against the last submitted/accepted graph, not the current mutable Patch draft. After `SET_PARAMETER`, the expected snapshot advances and the echo becomes stale until queried again.
- Control polling keeps a per-session baseline, ignores changes below 0.2% of normalized range, and polls serially every 250 ms. A mapped physical knob mirrors locally into the Web Patch/WASM only; it does not send `SET_PARAMETER` back to the board. Hardware-mode sliders for parameters owned by the submitted physical mapping are disabled. Browser-to-device parameter writes are limited to unmapped parameters and require `set: true`.
- `APPLY_CONFIG` and `SET_PARAMETER` retry only explicit `audio_busy` errors, at most twice, with a fresh transaction ID each time. Other failures are not retried.
- Added explicit WebUSB diagnostics download with interface/endpoints, command names, transaction IDs, timing, frame and byte counts, errors, device identity, capability counts, and workflow outcomes. USB serial numbers and request payloads are omitted. Successful control-state poll entries are rate-limited to one per second.
- Flash Save remains disabled because the acceptance file says hardware testing has not run, and a separate explicit approval is required before persistent writes. The UI does not send `SAVE_CONFIG`.
- Bumped the Graph Prototype module cache revision to `goho-web-online-007-hardware-acceptance`. The ONLINE-006 WASM artifact is unchanged.

## Verification

| Check | Result | Evidence |
|---|---|---|
| Node regression suite | PASS, 68/68 | `node --experimental-vm-modules --test lab/graph-prototype/tests/*.test.mjs` |
| Syntax checks | PASS | `node --check` on changed JS modules and tests |
| Whitespace check | PASS | `git diff --check` |
| Device-identity mock | PASS | Exact USB product string and HELLO app ID/name required; other GOHO app and ambiguous interface rejected before commands/interface claim |
| WebUSB mock workflow | PASS | HELLO, capabilities, cached-config capture, validate, staged Apply, config echo, parameter, control state, disconnect/reconnect, error tracing |
| Staging retry mock | PASS | Only `audio_busy` retries; each attempt uses a fresh transaction ID; other errors are not retried |
| Physical-control policy mock | PASS | Applied mapping resolves to local mirror updates; mapped parameter writes are blocked from WebUSB |
| Descriptor/endpoint mock | PASS | Claims only the unique discovered vendor interface; sends and receives endpoint number `5` |
| Prepared firmware artifact | PASS, hash matches | Read-only hash/size check; no flashing or device command |
| ONLINE-006 WASM checksum | PASS, unchanged | `d9d5302bf657e47a7cb27dd7682d40b3f12125f8e16b158a04e7ae0101b5b531` |
| Actual Chrome/Chromium WebUSB session | NOT RUN | No browser session was used in this iteration |
| GOHO H743 USB identity / Graph commands | NOT RUN | Host inventory showed `GOHO Bennu`, but did not establish a running H743 Graph Prototype vendor interface. No command was sent to hardware. |
| Physical pot / Frequency synchronization | NOT RUN | Requires the accepted H743 Graph Prototype image and an actual browser WebUSB session |
| USB Audio + MIDI + WebUSB coexistence | NOT RUN | Requires physical H743 validation |
| Flash Save / power-cycle recovery | NOT RUN, LOCKED | Program AI contract is `PREPARED / HARDWARE NOT RUN`; no persistent write was attempted |
| ONLINE-006 real-browser audio regression | NOT RUN in this run | No browser interaction was repeated |

## Remaining acceptance

The page-side WebUSB v1 workflow and mocks are ready for the exact GOHO Graph Prototype identity. The prepared BIN hash matches the handoff, but the file explicitly says hardware has not been tested. Real-browser enumeration, HELLO identity, capabilities, live parameter behavior, physical control direction, Audio/MIDI coexistence, and runtime execution remain NOT RUN. `GET_CONFIG` only confirms the protocol service's cached config echo; it cannot prove that DSP is active. Flash Save remains locked pending physical nonpersistent acceptance and a separate explicit approval.

## Git

The original ONLINE-007 implementation remains in the branch history. This handoff integration is committed separately on the same experimental branch. No push, production deployment, or main merge was performed.
