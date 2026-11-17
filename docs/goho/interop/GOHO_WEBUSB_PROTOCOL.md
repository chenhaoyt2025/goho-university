# GOHO WebUSB Control Protocol v1.0

WebUSB is an experimental USB2 vendor-specific interface on PB14/PB15. USB1
CDC and the USB2 Audio/MIDI interfaces keep their existing ownership. The web
editor claims only the vendor interface and never uses CDC or MIDI for graph
data.

## Frame

Each USB Full-Speed bulk packet contains one frame of 10-64 bytes:

| Offset | Size | Meaning |
|---:|---:|---|
| 0 | 2 | ASCII `GH` (`0x47 0x48`) |
| 2 | 1 | Protocol version `0x01` |
| 3 | 1 | Message type |
| 4 | 2 | Transaction ID, little-endian |
| 6 | 1 | Flags: bit 0 START, bit 1 END; all other bits zero |
| 7 | 1 | Payload bytes, 0-54 |
| 8 | 0-54 | Fragment of the UTF-8 JSON message |
| 8+N | 2 | CRC-16/CCITT-FALSE, little-endian |

CRC covers bytes 0 through the final payload byte. Parameters: polynomial
`0x1021`, initial `0xFFFF`, no reflection, xor-out `0x0000`. Messages are
reassembled in a fixed 2048-byte buffer. Fragments in one message must retain
message type and transaction ID. A partial message expires after 1000 ms; CRC,
length, version, fragment-flag or capacity errors discard it before JSON parsing.

There is one message assembler: fragments from separate messages cannot be
interleaved. A new START while an assembly is active rejects and resets that
assembly. The current implementation has no fragment sequence number and no
request replay cache. Transaction IDs are opaque 16-bit correlation values;
the host should allocate one per in-flight request, match the response, and
avoid reusing it until that exchange ends. The device echoes the ID but does
not use it for duplicate detection or exactly-once execution. Repeating a
request can therefore execute it again; retries are safest for read-only
commands, while APPLY_CONFIG, SET_PARAMETER, and SAVE_CONFIG should only be
retried after considering their side effects. Responses may themselves be
fragmented and retain the original transaction ID.

The current 1000 ms expiry check is strict (`elapsed > 1000 ms`). Frame errors
are discarded and, when the packet begins with `GH`, the service attempts an
ERROR response with `{"error":"bad_frame"}`. Completed malformed JSON returns
`bad_json`; unsupported commands return `unknown_command`; invalid graphs or
parameters return `invalid_config` / `invalid_parameter`; a busy audio graph
returns `audio_busy`. A full transmit queue can prevent a response from being
queued, so the host must use a bounded timeout and surface a missing response.
There is no guaranteed delivery or automatic device-side retry.

## Disconnect and reset boundary

Every WebUSB class initialization and deinitialization advances a transport
generation. The USB callback only signals that boundary; the protocol poller
resets any partial frame assembly and drops queued RX/TX packets from an older
generation. The device adapter also drops a locally queued, not-yet-submitted
IN packet after a generation change. This prevents a partial request or stale
reply from a disconnected browser session from being reused after reconnect.
This is covered by the native `goho_webusb_session_reset` test. USB class
callbacks remain bounded packet enqueue/dequeue operations; JSON parsing,
graph validation, graph application and persistence remain in foreground
polling, outside the audio callback.

`tools/web_dsp/interop/tests/webusb_protocol_vectors.json` contains exact
single-frame and fragmented-frame bytes. The native protocol-vector test
re-encodes each frame with the firmware implementation, validates CRC and
fields, tests message assembly, and rejects a bad CRC and expired continuation.

## Message types

| Type | Name | Payload |
|---:|---|---|
| `0x01` | HELLO_REQ | `{}` |
| `0x81` | HELLO_RSP | Board, Bootloader, APP and protocol identity |
| `0x02` | GET_CAPABILITIES_REQ | `{}` |
| `0x82` | GET_CAPABILITIES_RSP | Nodes, parameters, hardware registry and limits |
| `0x03` | GET_CONFIG_REQ | `{}` |
| `0x83` | GET_CONFIG_RSP | Active JSON graph |
| `0x04` | VALIDATE_CONFIG_REQ | `{"config": ...}` |
| `0x84` | VALIDATE_CONFIG_RSP | Validation result and error code |
| `0x05` | APPLY_CONFIG_REQ | `{"config": ...}` |
| `0x85` | APPLY_CONFIG_RSP | Queued/apply result |
| `0x06` | SAVE_CONFIG_REQ | `{}`; saves the active configuration |
| `0x86` | SAVE_CONFIG_RSP | Save result and storage status |
| `0x07` | SET_PARAMETER_REQ | Node, short `protocol_parameter_key` (legacy JSON field name `parameter_id`) and finite value |
| `0x87` | SET_PARAMETER_RSP | Set result |
| `0x08` | GET_CONTROL_STATE_REQ | `{}` |
| `0x88` | GET_CONTROL_STATE_RSP | Current registered control values |
| `0x7F` | ERROR_RSP | Error code and short detail |

Every response uses the request Transaction ID. A response larger than one
frame is fragmented with START on its first frame and END on its last frame.
Only one configuration transaction is accepted at a time. USB callbacks copy
packets into a fixed queue; JSON parsing, validation, configuration staging and
Flash writes run from foreground polling, never from the audio ISR.

## Identity fields

HELLO reports `board_id`, Bootloader `id/name/version/capacity_kib`, APP
`product_id/name/version`, `protocol_version`, and `build_type`. Bootloader
identity comes only from the validated fixed Flash metadata record. Invalid or
missing metadata is returned as unknown; the APP must not infer a version.

## USB descriptors and Windows

The vendor interface uses dedicated Bulk OUT `0x05` and Bulk IN `0x85`, both
64-byte Full-Speed endpoints. A WebUSB BOS Platform Capability is provided.
Automatic WinUSB binding on Windows requires Microsoft's OS descriptors and a
working device-recipient vendor control request. The prototype advertises an
MS OS 2.0 `WINUSB` compatible-ID descriptor and installs a request wrapper on
each USB2 class Setup callback (Audio, MIDI and WebUSB). This accounts for the
middleware dispatching device-recipient vendor requests through its current
class slot without editing the middleware. Host descriptor tests and the H743
build cover the software path; Windows driver binding, macOS/Linux enumeration
and actual browser transfers still require hardware testing.

## MIDI compatibility

The Graph Prototype keeps USB MIDI separate from graph transport. It routes
14-bit Pitch Bend through the existing GOHO Pitch control arbiter to the
oscillator frequency mapping and keeps System Reset's virtual-disk request.
Reserved MIDI version CCs retain the existing wire format, including
Bootloader and APP records. The WebUSB editor gets identity only from HELLO
and does not send MIDI identity queries.
