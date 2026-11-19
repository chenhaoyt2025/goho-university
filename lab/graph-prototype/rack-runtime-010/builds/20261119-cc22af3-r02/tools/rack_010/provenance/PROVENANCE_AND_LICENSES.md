# GOHO Rack 010 Source Provenance and Notices

## Fixed upstream source

Original Mutable Instruments DSP is taken from the repository already pinned in this GOHO checkout:

- Repository: `reference/mutable-instruments`
- Commit: `f4cfa7697095a28d292bff758beb51deb49b5a86`
- Tree: `ff8f91e678a0bf64dfdc40dfe84e506c91849888`
- Rings tree: `713c6527a379a800888bbd8055af3d46b385347a`
- Clouds tree: `5749a8fa3ff4f7f60ab4318e64eba337cc26e249`
- Warps tree: `70a886dc13f52d40a5803d36df0600f98520527d`
- Plaits tree: `87a97c835abdad80ea62dbe439b901e5250e756b`
- stmlib gitlink: `e3bd7c9cc00e4364166f9905c0509b6ffd0535ec`, tree `613fc0a4cea9530105606f932bb84768cd4be131`.

The build stages those exact commits under the ignored `build/online_modular/online010-.../upstream/` directory. It does not build from an external reference checkout. Staged upstream files are checked against their fixed Git blob IDs before source-manifest generation.

`SOURCE_MANIFEST.csv` is generated from the Emscripten compiler dependency files. It records all 213 resolved project/upstream inputs: 59 compiled translation units and 154 included headers, including 183 Mutable source/header inputs, 19 stmlib inputs and 11 GOHO project inputs. Every upstream row has its fixed commit, tree, Git blob ID and raw SHA-256. GOHO source rows have their repository path, working-tree blob ID and SHA-256. Emscripten system headers are identified by the recorded Emscripten 7.0.0 toolchain and are not copied into this source manifest.

## Copyright and licenses

The fixed Mutable source README states STM32F project code is under the MIT License and credits Emilie Gillet. The verbatim fixed-commit README is included as `MUTABLE_SOURCE_README.md`. Original module source headers preserve their copyright and permission notices; source files are not edited.

The pinned stmlib commit identifies MIT licensing in `LICENSE`; its exact text is included as `LICENSE_STMLIB.txt`. The build uses only the listed stmlib inputs and does not compile stmlib's `third_party/STM` guidance-only files.

The handoff contains generated WASM and GOHO Rack adapters, not a duplicate upstream source tree. The fixed source map and upstream notices accompany it so recipients can identify the exact source and its license. This provenance record is not a separate legal clearance or a change to the upstream license.

## Reference-only material

The public `stets/noodlerack-dsp-build` wrappers and `noodlerack.com` documentation were consulted to compare browser DSP integration and rate/block adaptation. No NOODLERACK code or prebuilt WASM is copied or linked into GOHO Rack 010.

## GOHO implementation boundary

`tools/rack_010/src/rack_runtime.cc`, its public C ABI, patch adapter and Worklet glue are GOHO-owned integration code. The Plaits user-data compatibility include resolves to the existing GOHO adapter `goho_modules/pluto/include/plaits/user_data.h`; the build does not use the original STM32 flash-backed Plaits UserData implementation. No source under `reference/`, `third_party/`, SDK, HAL, or CMSIS was modified.
