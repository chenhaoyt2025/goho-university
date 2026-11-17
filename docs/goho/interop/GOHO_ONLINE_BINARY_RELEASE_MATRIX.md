# GOHO Online Binary Release Matrix

Scope: the exact Web DSP WASM, generated Emscripten glue, AudioWorklet files,
linker map, and engineering handoff ZIP. The machine-readable build/source
inventory is `GOHO_ONLINE_WASM_PROVENANCE.json`.

| Component | Present in final artifact or build inputs | License/provenance evidence | Local localhost use | Public binary redistribution |
|---|---|---|---|---|
| GOHO graph, DSP and ABI implementation | Yes | Exact linked translation units, source hashes and source/build commit are in the provenance JSON. GOHO source has no recorded public binary grant. | Allowed for this internal experiment | `BLOCKED / UNVERIFIED` |
| Bennu-derived reverb and stmlib headers | Yes | Actual Bennu inline headers and stmlib dependency headers carry Emilie Gillet MIT notices; exact license text and hashes are included in `notices/`. | Allowed with notices retained | Component terms documented; whole artifact remains blocked by GOHO code above |
| Emscripten generated glue/runtime (`libemcc.a`) | Yes | Emscripten distribution offers MIT or University of Illinois/NCSA terms; exact distribution license is included and hashed. | Allowed with notice retained | Component terms documented; whole artifact remains blocked by GOHO code above |
| Emscripten musl C runtime (`libc-debug.a`) | Yes | `system/lib/libc/musl/COPYRIGHT`, MIT; exact text is included and hashed. | Allowed with notice retained | Component terms documented; whole artifact remains blocked by GOHO code above |
| LLVM compiler-rt builtins (`libclang_rt.builtins.a`) | Yes | Apache-2.0 WITH LLVM-exception; exact Emscripten toolchain license text is included and hashed. | Allowed with notice retained | Component terms documented; whole artifact remains blocked by GOHO code above |
| LLVM libc++ headers | Compile-time headers; no libc++ archive member was linked | Apache-2.0 WITH LLVM-exception; exact toolchain license text is included and hashed. | Allowed with notice retained | Component terms documented; whole artifact remains blocked by GOHO code above |
| Doug Lea dlmalloc (`libdlmalloc-debug.a`) | Yes | Emscripten's `system/lib/dlmalloc.c` identifies dlmalloc 2.8.6 as public domain; actual archive members are named in the linker map. Emscripten's `sbrk` wrapper is under the Emscripten distribution license. | Allowed | Public-domain component; wrapper notice retained |
| HAL, CMSIS, USB middleware, bootloader, GPL uploader, ST guidance-only files, `waves.bin`, other product engines | No | Excluded from the WASM link map and handoff runtime. Bennu `waves.bin` remains separately blocked. | Not applicable | Not admitted |

GOHO authorship and authority to decide a license are separate. This matrix
does not grant a license, change repository visibility, or authorize hosting
the artifact on `goho.party` or another public service. The permitted boundary
is internal localhost experimentation and handoff to the designated Web AI.
Do not publish the WASM, glue, or ZIP publicly until the project owner records
a public binary redistribution decision for GOHO-authored content.
