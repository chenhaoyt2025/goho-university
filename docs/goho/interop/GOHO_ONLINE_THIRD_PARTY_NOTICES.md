# GOHO Online Web DSP third-party notices

This notice set applies only to components included in the Web DSP handoff.
It is not a complete repository license audit or a license grant for GOHO
authored code.

## Emilie Gillet / stmlib — MIT

The retained Bennu reverb and the compiled stmlib DSP headers carry Emilie
Gillet MIT notices. The unchanged stmlib license text is included at
`notices/STMLIB_LICENSE.txt`; its SHA-256 is
`6fde7600ac71ff9e4bdc28b642063d1a65e195f28bb07fb52a9b476efb5aa791`.
The stmlib license also calls out separate ST guidance-only files and a GPL
serial uploader. Those files are not part of the Web DSP build.

## Emscripten — MIT

The generated `goho_web_dsp.mjs` glue is produced by Emscripten 7.0.0. The
corresponding Emscripten license is included at
`notices/EMSCRIPTEN_LICENSE.txt`; its SHA-256 is
`620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86`.

## GOHO-authored sources

GOHO-authored code remains `TODO / UNVERIFIED` in the repository notice file.
This handoff does not assign a license or permit public redistribution.

## Excluded components

No Mutable product module beyond the existing reverb dependency, STM32 HAL,
CMSIS, bootloader, USB middleware, or optional uploader is included in the
WASM artifact. The planned original/GOHO product families are not executable
or bundled DSP modules.
