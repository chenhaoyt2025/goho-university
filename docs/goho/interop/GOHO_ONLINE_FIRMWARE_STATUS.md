# GOHO Online Firmware Status

Status: `SOFTWARE PROTOTYPE`; physical USB/browser acceptance remains pending.

The existing NEXT-019 Graph Prototype provides a fixed H743 graph with sine
oscillator, low-pass, Bennu-derived reverb, master gain, control mapping,
configuration validation/application, and a dedicated WebUSB interface. The
online Web DSP build reuses GOHO DSP and graph code for the same four first
nodes. This does not enable the graph prototype in Bennu, Pluto, Rhea, Eris,
or the Bootloader product builds.

The host-side software tests cover frame encoding, graph validation and
processing. The STM32 target build is kept separate from WASM. No test in this
package claims physical USB enumeration, browser transfer, flash persistence,
audio/MIDI coexistence, control direction, or device real-time performance.

When testing a physical GOHO H743 board, use USB2/PB14-PB15 for WebUSB. Do not
use USB1 CDC or USB MIDI to send graph configuration. Follow existing firmware
backup and non-destructive configuration rules; do not perform destructive
Flash erase tests without an explicit test plan.
