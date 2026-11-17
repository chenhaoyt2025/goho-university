# GOHO Online WebUSB Hardware Checklist

Status for this ONLINE-002 run: `NOT RUN`; no GOHO device was detected on the
host during the USB inventory check. Use a GOHO H743 Graph Prototype image and
the USB2 connector on PB14/PB15. USB1 CDC is not the Graph transport.

## Test order

Record firmware SHA-256, host OS, browser/version, USB port, browser console,
and a result (`PASS`, `FAIL`, or `NOT RUN`) for every item.

1. Boot the Graph Prototype and confirm normal audio and controls.
2. Connect USB2; confirm the composite device enumerates.
3. In a secure browser origin (`https://` or `localhost`), confirm the browser
   exposes the vendor-specific WebUSB interface.
4. Send `HELLO_REQ` (`0x01`, `{}`); verify the `HELLO_RSP` identity.
5. Send `GET_CAPABILITIES_REQ` (`0x02`, `{}`); validate returned limits and
   registered controls.
6. Send `GET_CONFIG_REQ` (`0x03`, `{}`); save the original active Graph JSON.
7. Send `VALIDATE_CONFIG_REQ` (`0x04`) with a known-good hardware Graph; require
   a successful validation response.
8. Send `APPLY_CONFIG_REQ` (`0x05`) with the same Graph; require an accepted
   apply response.
9. Read back with `GET_CONFIG_REQ`; compare the active configuration with the
   submitted Graph.
10. Send `SET_PARAMETER_REQ` (`0x07`) using the short wire key, then query
    `GET_CONFIG_REQ` and `GET_CONTROL_STATE_REQ` (`0x08`) to confirm the value.
11. Map registered `pot.k3` to oscillator `frequency_hz`; turn the physical
    control and check the reported/controlled value and audible pitch direction.
12. Keep USB Audio streaming while repeating read-only WebUSB requests; check
    for audio interruptions or device resets.
13. Keep USB MIDI active while repeating WebUSB requests; confirm ordinary
    MIDI messages and version queries remain available.
14. Disconnect and reconnect USB2 during an incomplete message and again with
    a queued response; confirm the new session does not receive stale data.
15. Verify bounded error handling for bad CRC, malformed JSON, timeout, and
    unsupported command. Do not retry side-effecting commands blindly.
16. Only after steps 1-15 pass, save the original Graph JSON and record the
    current user-data status. Then send one `SAVE_CONFIG_REQ` (`0x06`).
17. Confirm a successful save, power-cycle the board, and verify the saved
    Graph loads. Verify the prior Bennu calibration and unrelated namespaces
    remain unchanged.

## Save boundary and recovery

The prototype uses UserData namespace `6` (`kGraphPrototypeNamespace`). The
H743 UserData sector is Bank 2 Sector 7, `0x081E0000..0x08200000` (128 KiB),
shared with namespaced records and the legacy Bennu log. `APPLY_CONFIG` changes
the active RAM configuration; only `SAVE_CONFIG` requests persistence. The
UserData journal appends a namespaced record and commit word; normal save does
not erase the sector. An interrupted/uncommitted record is ignored and the
previous committed record remains eligible for load. No compaction or
automatic erase exists; a full sector must fail closed. Do not run sector-erase
or destructive recovery tests as part of this checklist.

Before the first physical save, capture the current Graph JSON and the
UserData storage status through the prototype's diagnostics. If storage is
already full, stop before `SAVE_CONFIG`; do not erase or relocate data. Restore
the recorded Graph with `APPLY_CONFIG` if a saved Graph is unsuitable. This
recovery does not alter or restore unrelated UserData namespaces.

## Result log template

| Item | Result | Evidence/log |
|---|---|---|
| USB2 enumeration and vendor interface | NOT RUN | |
| HELLO / capabilities / config read | NOT RUN | |
| Validate / apply / readback | NOT RUN | |
| Parameter / pot.k3 | NOT RUN | |
| Audio coexistence | NOT RUN | |
| MIDI coexistence | NOT RUN | |
| Disconnect/reconnect reset | NOT RUN | |
| SAVE_CONFIG / power-cycle restore | NOT RUN | |
