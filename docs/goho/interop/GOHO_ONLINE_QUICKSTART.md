# GOHO Online Web DSP Quickstart

This package contains ABI v1 and WebUSB Protocol v1. The handoff is an
internal localhost experiment; GOHO-authored binary redistribution remains
unlicensed.

## 1. Run the WebAssembly ABI sample

From the source checkout, after `tools/web_dsp/build_and_test.sh`:

```sh
node tools/web_dsp/examples/minimal_wasm_call.mjs \
  build/online_modular/goho_web_dsp.mjs \
  tools/web_dsp/interop/examples/basic_patch.json
```

Expected fields include ABI version `1`, sample rate `48000`, `128` frames,
`256` interleaved stereo samples, and a finite nonzero peak. Exact sample
values depend on compiler/toolchain. The source example demonstrates the C
ABI memory contract and uses the short wire key `frequency_hz`; it does not
pass the stable Catalog parameter ID to ABI v1.

## 2. Host a browser AudioWorklet

Serve the `.mjs`, `.wasm`, and the two `goho_web_dsp_worklet_*.mjs` files from
the same origin over HTTPS or localhost. Construct the loader/processor on the
AudioWorklet thread, send an `initialize` message with transferable WASM bytes,
wait for `ready`, then send the graph and parameter messages documented in
`GOHO_WEB_DSP_ABI.md`. The processor accepts variable render quanta and chunks
them into at most 512 frames. Node adapter tests are not browser acceptance.

## 3. Start hardware integration

Use the USB2 PB14/PB15 vendor interface and follow
`GOHO_ONLINE_WEBUSB_HARDWARE_CHECKLIST.md` in order. First run read-only
identity/capability/config requests; then validate and apply a known-good graph.
Do not test `SAVE_CONFIG` until the audio, MIDI, reconnect, and readback checks
have passed and the current graph/storage status has been recorded.

## Identity contracts

- Catalog `parameter_id` is the stable global identity.
- `protocol_parameter_key` is the implementation-local v1 wire name.
- Graph Schema v1 keeps the existing `target.parameter_id` field but its value
  is the short `protocol_parameter_key`.
- ABI v1 setter also accepts the short key only.
- WebUSB uses the same short key in its existing JSON field. No protocol or
  ABI number changed for this handoff.
