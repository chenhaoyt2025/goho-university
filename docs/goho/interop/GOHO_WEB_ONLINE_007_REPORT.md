# GOHO WEB ONLINE 007 Report

Date: 2026-11-18  
Branch: `feature/goho-next019-webusb-graph-prototype`  
Scope: local experiment branch only; no firmware, production deploy, push, or main merge.

## Changes

- Kept WebUSB v1 on `navigator.usb`; descriptor discovery selects only the vendor-specific interface with bulk endpoint number 5 in each direction. The discovered interface number is claimed dynamically. Audio/MIDI interfaces are not claimed.
- Added a distinct Readback action. After Apply acknowledgement, the page now performs bounded `GET_CONFIG` readback and compares it with the submitted Hardware Graph. An Apply acknowledgement alone is not shown as a verified readback or runtime execution.
- Separated compatibility, device validation, Apply acknowledgement, configuration readback, runtime verification, and Flash-save state in the hardware panel.
- Control polling keeps a per-session baseline, ignores changes below 0.2% of normalized range, polls serially every 250 ms, and only forwards a control change after the current device config matches the Patch. Parameter writes require an explicit `set: true` response. No control hotspot or rotation direction is invented; direction stays marked unverified.
- Added explicit WebUSB diagnostics download with interface/endpoints, command names, transaction IDs, timing, frame and byte counts, errors, device identity, capability counts, and workflow outcomes. USB serial numbers and request payloads are omitted. Successful control-state poll entries are rate-limited to one per second.
- Flash Save remains disabled because `GOHO_HARDWARE_ACCEPTANCE_007.md` is not present. The UI does not send `SAVE_CONFIG`.
- Bumped only the Graph Prototype cache revision to ONLINE-007. The ONLINE-006 WASM artifact is unchanged.

## Verification

| Check | Result | Evidence |
|---|---|---|
| Node regression suite | PASS, 61/61 | `node --experimental-vm-modules --test lab/graph-prototype/tests/*.test.mjs` |
| Syntax checks | PASS | `node --check` on changed JS modules and tests |
| Whitespace check | PASS | `git diff --check` |
| WebUSB mock workflow | PASS | HELLO, capabilities, config, validate, apply, readback, parameter, control state, disconnect/reconnect, error tracing |
| Descriptor/endpoint mock | PASS | Claims only discovered vendor interface; sends and receives endpoint number `5` |
| ONLINE-006 WASM checksum | PASS, unchanged | `d9d5302bf657e47a7cb27dd7682d40b3f12125f8e16b158a04e7ae0101b5b531` |
| Actual Chrome/Chromium WebUSB session | NOT RUN | No supported Chrome/Chromium installation was found in the checked application paths; user browser was not controlled |
| GOHO H743 USB identity / Graph commands | NOT RUN | Host inventory showed `GOHO Bennu`, but did not establish a running H743 Graph Prototype vendor interface. No command was sent to hardware. |
| Physical pot / Frequency synchronization | NOT RUN | Requires the accepted H743 Graph Prototype image and an actual browser WebUSB session |
| USB Audio + MIDI + WebUSB coexistence | NOT RUN | Requires physical H743 validation |
| Flash Save / power-cycle recovery | NOT RUN, LOCKED | Awaiting firmware team's Flash safety acceptance; the page cannot issue Save |
| ONLINE-006 real-browser audio regression | NOT RUN in this run | The prompt reports a prior Chromium 132 PASS; this run did not repeat browser interaction |

## Remaining acceptance

The page-side WebUSB v1 workflow and mocks are ready for a supported H743 Graph Prototype device. Real-browser enumeration, HELLO identity, capabilities, live parameter behavior, control direction, Audio/MIDI coexistence, and runtime execution still need physical acceptance. `GET_CONFIG` readback proves the returned configuration matches; it does not prove DSP runtime execution. Flash Save requires the missing `GOHO_HARDWARE_ACCEPTANCE_007.md` review before it can be enabled.

## Git

Implementation commit: `ec924c2` (`Implement ONLINE-007 WebUSB workflow safety`).  
This report is committed separately on the same experimental branch. No push or merge was performed.
