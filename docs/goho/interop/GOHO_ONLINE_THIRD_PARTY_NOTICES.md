# GOHO Online Web DSP third-party notices

This notice set applies to the exact ONLINE-002 Web DSP link and handoff.
It is not a repository-wide license audit or a license grant for GOHO-authored
code. Public redistribution remains blocked; see
`GOHO_ONLINE_BINARY_RELEASE_MATRIX.md`.

## Emilie Gillet / Bennu reverb and stmlib — MIT

The linked Bennu-derived reverb implementation uses these MIT-noticed files:

- `goho_modules/bennu/dsp/frame.h`
- `goho_modules/bennu/dsp/fx/fx_engine.h`
- `goho_modules/bennu/dsp/fx/reverb.h`
- `third_party/mutable_instruments/stmlib/dsp/cosine_oscillator.h`
- `third_party/mutable_instruments/stmlib/dsp/dsp.h`
- `third_party/mutable_instruments/stmlib/dsp/parameter_interpolator.h`
- `third_party/mutable_instruments/stmlib/stmlib.h`

The unchanged stmlib MIT license is included as
`notices/STMLIB_LICENSE.txt` (SHA-256
`6fde7600ac71ff9e4bdc28b642063d1a65e195f28bb07fb52a9b476efb5aa791`). The
fixed source/header hashes are in `GOHO_ONLINE_WASM_PROVENANCE.json`. The
separate ST guidance-only files and GPL serial uploader mentioned by stmlib
are not compiled or included.

## Emscripten distribution — MIT or University of Illinois/NCSA

Emscripten 7.0.0 produces the JS glue and contributes linked `libemcc.a`
runtime members. Its exact dual-license text is included at
`notices/EMSCRIPTEN_LICENSE.txt` (SHA-256
`620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86`).

## musl libc — MIT

The linker map shows `libc-debug.a` members from the Emscripten sysroot. The
corresponding musl copyright and MIT terms are included unchanged at
`notices/EMSCRIPTEN_MUSL_COPYRIGHT.txt` (SHA-256
`b870108ec5e7790e9f9919064f1b9421d62d5f9b0e6c230c6adf7ea2da62e97b`).

## LLVM compiler-rt and libc++ headers — Apache-2.0 WITH LLVM-exception

The linker map shows `libclang_rt.builtins.a` members. The build dependency
files also show libc++ headers in compiled GOHO translation units; no libc++
archive member was linked. Their exact license texts from this Emscripten
distribution are included at:

- `notices/LLVM_COMPILER_RT_LICENSE.txt` (SHA-256
  `1a8f1058753f1ba890de984e48f0242a3a5c29a6a8f2ed9fd813f36985387e8d`)
- `notices/LLVM_LIBCXX_LICENSE.txt` (SHA-256
  `539dd7aed86e8a4f12cbdd0e6c50c189c7d74847e4fecc64ce2c6ee3a01da38b`)

The exact compile-time header paths and SHA-256 values are recorded in
`GOHO_ONLINE_WASM_PROVENANCE.json`; no Emscripten or LLVM source headers are
copied into this handoff.

## Doug Lea dlmalloc — public domain

The linker map shows `libdlmalloc-debug.a(dlmalloc.o)` and its `sbrk` support.
The corresponding Emscripten `system/lib/dlmalloc.c` source identifies
dlmalloc 2.8.6 as released to the public domain. Emscripten's `sbrk` wrapper
is covered by the Emscripten distribution license above.

## GOHO-authored sources

The owner has not recorded a public binary license grant for GOHO-authored
code. This handoff does not assign a license or authorize public
redistribution. Localhost internal engineering use is the permitted boundary
for this run.

## Excluded components

No STM32 HAL, CMSIS, USB middleware, bootloader, optional GPL uploader, ST
guidance-only files, `waves.bin`, or full Mutable product application is
present in the Web DSP link. Only the enumerated Bennu-derived reverb path is
included from the product's DSP sources.
