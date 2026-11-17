# GOHO Online Modular — Web AI Handoff

Handoff format: `2.0`
Protocol: GOHO WebUSB Control Protocol `1`
Hardware graph: schema `1`
Web DSP ABI: `1`

## What this handoff contains

The Web AI can use this package without scanning the firmware repository:

- `GOHO_ONLINE_MODULE_CATALOG.json` and its schema describe stable module,
  implementation, port, parameter, license, and target identities.
- `planned_module_families` reserves identities and source evidence for the
  original/GOHO product pairs. Those entries are not implemented, licensed
  for Web redistribution, or accepted by the runnable DSP graph.
- `GOHO_WEB_GRAPH_INTEROP.md` defines browser graph versus deployable H743
  graph conversion and rejects silent substitution.
- `GOHO_WEB_DSP_ABI.md` and the JS worklet files define browser execution.
- `GOHO_ONLINE_HANDOFF_MANIFEST.json` pins the source revision, tool versions,
  build artifacts, hashes, and verification status.
- `GOHO_ONLINE_SOURCE_PROVENANCE.md`, `GOHO_ONLINE_THIRD_PARTY_NOTICES.md`,
  and `notices/` identify the compiled source and carry the applicable
  third-party license texts. GOHO-authored code is not granted a license here.
- `examples/` includes a runnable patch, a hardware-deployable graph, and a
  hardware parameter mapping.
- `tests/webusb_protocol_vectors.json` supplies exact binary frames and CRCs.
- `GOHO_ONLINE_FIRMWARE_STATUS.md` records the firmware-side feature boundary
  and what still requires a physical board.
- `GOHO_ONLINE_QUICKSTART.md` gives the runnable ABI sample and integration
  order; `GOHO_ONLINE_WEBUSB_HARDWARE_CHECKLIST.md` is the explicit physical
  test procedure.
- `GOHO_ONLINE_BINARY_RELEASE_MATRIX.md` records the current local-only
  binary boundary. GOHO-authored code has no public redistribution grant.

## Runtime artifacts

The build creates `build/online_modular/goho_web_dsp.mjs` and
`build/online_modular/goho_web_dsp.wasm`. Copy both files and the two
`goho_web_dsp_worklet_*.mjs` files together into the web application's served
asset directory. Serve over HTTPS or localhost; the page must request WebUSB
from the USB2 vendor interface after a user gesture. These outputs are test
artifacts, not a release or a claim of browser/hardware acceptance.

Build and test commands are in `tools/web_dsp/README.md`; exact source/build
commit, versions, generated time and SHA-256 digests are in the manifest. Do
not modify the WebUSB frame, command
numbers, endpoint ownership, MIDI protocol, or hardware Graph v1 schema as a
web-only workaround.
