# GOHO Web Graph and Hardware Graph Interop v1

## Distinct execution targets

Web Graph is a software composition graph and may contain more nodes,
connections, modulation, and modules than a particular device supports.
Hardware Graph v1 is the existing constrained GOHO H743 execution plan:

`oscillator source → split → chain_a / chain_b → average merge → post_merge → output`

It accepts only the node types and ranges in
`GOHO_GRAPH_CONFIG_SCHEMA.md`. The current hardware schema is mono internally
and duplicated to stereo output. It is not generalized by this web runtime.

## Deployment validation

Before sending a patch, the editor must:

1. Read HELLO and GET_CAPABILITIES from the selected device.
2. Confirm module type, implementation support, graph schema, sample rate,
   limits, and hardware control IDs.
3. Convert a candidate only when the mapping is lossless and explicit.
4. Run device VALIDATE_CONFIG and show its error if rejected.
5. Apply only after validation; report save separately from apply.

The editor must not delete unsupported nodes, silently change module category,
replace algorithms, reinterpret a physical control, or report success when a
device rejected the graph. The active hardware graph remains unchanged on
validation failure.

Web graph audio and parameters use the Web DSP ABI locally. Hardware graph,
control mappings, identity, and persistence use WebUSB on USB2/PB14-PB15 only.
CDC is diagnostic; USB MIDI remains musical control; USB Audio remains audio.
No graph/configuration payload is sent over CDC, MIDI, or SysEx.

## Physical control mapping

Use `goho_core/board/goho_h743/hardware_controls.json` as the stable board
registry. The control ID is not a DSP parameter ID. Mapping metadata includes
normalized input bounds, explicit linear/log curve, output bounds, and invert
flag. K3 → oscillator frequency is only the current default mapping;
clockwise direction remains unverified and the UI must expose reversal.
Board CV polarity/range and probe definitions stay as board profile semantics,
not as module-specific musical curves.

Use Catalog v2 `parameter_id` for stable UI/model identity and carry
`protocol_parameter_key` separately. Graph Schema v1's historical
`target.parameter_id` is the short wire key. The v2
`examples/parameter_mapping.json` shows the explicit translation, and
`GOHO_ONLINE_PARAMETER_CONTRACT.md` defines compatibility and migration rules.

## WebUSB v1

Keep the existing 64-byte Full-Speed frame, 54-byte payload fragments,
2048-byte message ceiling, little-endian transaction IDs and CRC-16/CCITT-FALSE.
Frame and command definitions, errors, expiry, and exact test vectors are in
`GOHO_WEBUSB_PROTOCOL.md` and `tests/webusb_protocol_vectors.json`.
HELLO is the device identity source. MIDI CC119 identity messages are unrelated
and are not required by the web editor.
