# GOHO Online Modular web architecture

This is the isolated NEXT-019 feature branch based on `64eb8d2`. The work is
kept separate from `main`, the Cloudflare Pages deployment, and the firmware
checkout.

## Runtime boundaries

- **Web Patch** is the editable browser document: node instances, ports,
  connections, parameter values, editor layout, and optional physical control
  mappings. It is stored locally and supports JSON import/export.
- **GOHO Graph Config v1** is the constrained H743 runtime format. Conversion
  validates supported modules, IDs, values, topology, mappings, and device
  capabilities. Data the firmware format cannot represent is retained in the
  Web Patch and reported; it is never silently discarded.
- **Software audio** runs in an AudioWorklet using the program team's C ABI v1
  WebAssembly build. **Hardware configuration** uses the documented WebUSB
  vendor bulk protocol, separate from CDC, USB MIDI, and USB Audio.

The current executable catalog contains OSC, low-pass Filter, shared GOHO
Reverb, and Master Volume. Planned product families are informational only and
are not admitted as executable modules. A graph incompatible with the delivered
DSP ABI is stopped and marked incompatible rather than leaving stale audio
playing.

## Program handoff and distribution gate

The program team's handoff package is copied under `docs/goho/interop/`.
`GOHO_ONLINE_HANDOFF_MANIFEST.json` identifies runtime artifacts built from
source commit `5943fe3838ac2e01d2d524158c1c62115583b375`; the manifest itself
was added after that source commit. Its four runtime artifacts are checked by
size and SHA-256 in the manifest. The manifest's GOHO-authored-code license is
marked `TODO / UNVERIFIED` and does not grant public redistribution rights.

Accordingly, the audio host accepts this DSP only from localhost until an
explicit public redistribution approval is included in the handoff. The
production domain will not fetch or execute it. The copied official WASM is
54,347 bytes with SHA-256
`a883983ba67c4fdafb62bc927283100b17ebc437bd9ad9acb9baacdcc22429b7`.
The manifest's Emscripten glue is 32,058 bytes with SHA-256
`d95e0a1e710db9173b5cf59879e5c4d881f5bc0954ed988ae3b087b746ea951b`.

The audio host fetches the manifest and WASM, verifies the binary size and
SHA-256 before creating an AudioContext, then loads the AudioWorklet. The
worklet confirms ABI v1, applies Graph Config v1, and routes parameter changes
by the catalog's stable `protocol_parameter_key`. Stop and page teardown free
the DSP context and output buffer. The worklet processes the browser-provided
render quantum in bounded 512-frame chunks.

The program handoff's `GOHO_ONLINE_MODULE_CATALOG.schema.json` omits
`protocol_parameter_key`, while the corresponding catalog records provide it.
The web loader validates against the delivered catalog fields and records this
schema discrepancy for reconciliation.

## Web Patch and hardware mapping

Web Patch data remains distinct from firmware deployment data. Legacy browser
drafts migrate into the current format while preserving values and adding a
review warning when an old field has no verified mapping. The Patch remains
editable and exportable even when it cannot be deployed to a connected device.

Physical control mappings use the program-side `control_id` registry and the
IDs advertised by the connected device. The registry contains no panel x/y
coordinates, so the editor does not invent clickable hotspots on the GIFT
image. Mapping is performed against named controls. Direction is user-adjustable
where the source does not define it.

## WebUSB v1

The client discovers the vendor-specific interface and bulk endpoints from the
active USB descriptors instead of assuming an interface number. It claims only
the documented interface and requires `HELLO` to identify `GOHO-H743` using
protocol v1; candidate VID/PID values are filters, not proof of identity.

Frames are 64 bytes with up to 54 payload bytes, messages are limited to 2048
bytes, transaction IDs are little-endian, and frame checks use
CRC-16/CCITT-FALSE plus the protocol's fragment timeout. Implemented operations
are HELLO, GET_CAPABILITIES, GET_CONFIG, VALIDATE_CONFIG, APPLY_CONFIG,
SAVE_CONFIG, SET_PARAMETER, and GET_CONTROL_STATE. Deployment is Validate →
Apply → optional explicit Save; apply status and flash-save status are kept
separate.

## Verification boundary

The source handoff records its native DSP CTest, WASM/native parity, catalog,
host, and H743 build results; those are attributed to the program-team manifest,
not claimed as web-browser or physical-device tests. This branch adds Node
tests for Patch conversion/migration, hardware config, official protocol vectors,
catalog, handoff artifact hashes, and real WASM execution through a simulated
AudioWorklet message port.

Browser AudioContext/AudioWorklet playback, browser security prompts, real USB
enumeration, a physical GOHO board, hardware deployment, knob interaction, and
browser performance remain **NOT RUN**. See
`GOHO_WEB_ONLINE_001_REPORT.md` for test results and remaining work.
