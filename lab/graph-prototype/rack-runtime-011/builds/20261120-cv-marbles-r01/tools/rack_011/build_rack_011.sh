#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PACKAGE_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
GOHO_ROOT="${GOHO_EURORACK_ROOT:-/Users/hoho_mini/Documents/GOHO-eurorack}"
MUTABLE_ROOT="${GOHO_MUTABLE_UPSTREAM_ROOT:-${GOHO_ROOT}/build/online_modular/online010-20261119-cc22af3-r01/upstream}"
BEADS_SOURCE_ROOT="${GOHO_BEADS_SOURCE_ROOT:-${GOHO_ROOT}/reference/mutable-instruments/beads}"
STMLIB_ROOT="${GOHO_STMLIB_SOURCE_ROOT:-${MUTABLE_ROOT}/stmlib-e3bd7c9/stmlib}"
MARBLES_SOURCE_ROOT="${GOHO_MARBLES_SOURCE_ROOT:-/private/tmp/goho-marbles-08460a6.bpONB9/marbles}"
BUILD_DIR="${PACKAGE_ROOT}/cmake-build"
WEB_OUTPUT="${PACKAGE_ROOT}/tools/rack_011/web"
BEADS_SOURCE_REV="f4cfa7697095a28d292bff758beb51deb49b5a86"
BEADS_REPOSITORY="$(git -C "${BEADS_SOURCE_ROOT}" rev-parse --show-toplevel)"
BEADS_HEAD="$(git -C "${BEADS_REPOSITORY}" rev-parse HEAD)"
if [[ "${BEADS_HEAD}" != "${BEADS_SOURCE_REV}" ]]; then
  echo "Expected pinned Beads ${BEADS_SOURCE_REV}, found ${BEADS_HEAD}" >&2
  exit 2
fi
BEADS_STAGE="${TMPDIR:-/tmp}/goho-rack-011-beads-${BEADS_SOURCE_REV}"
BEADS_ROOT="${BEADS_STAGE}/beads"

for required in "${GOHO_ROOT}/goho_dsp/CMakeLists.txt" \
  "${MUTABLE_ROOT}/clouds/dsp/granular_processor.cc" \
  "${BEADS_SOURCE_ROOT}/dsp/processor.cc" \
  "${MARBLES_SOURCE_ROOT}/random/t_generator.cc" \
  "${STMLIB_ROOT}/fft/shy_fft.h"; do
  if [[ ! -e "${required}" ]]; then
    echo "Required read-only DSP source is missing: ${required}" >&2
    exit 2
  fi
done

if [[ ! -f "${BEADS_ROOT}/resources.cc" || ! -f "${BEADS_ROOT}/resources.h" ]]; then
  mkdir -p "${BEADS_STAGE}"
  git -C "${BEADS_REPOSITORY}" archive "${BEADS_SOURCE_REV}" beads | tar -x -C "${BEADS_STAGE}"
fi
for required in "${BEADS_ROOT}/dsp/processor.cc" \
  "${BEADS_ROOT}/resources.cc" "${BEADS_ROOT}/resources.h"; do
  if [[ ! -f "${required}" ]]; then
    echo "Pinned Beads source archive is incomplete: ${required}" >&2
    exit 2
  fi
done

mkdir -p "${BUILD_DIR}"
emcmake cmake -S "${SCRIPT_DIR}" -B "${BUILD_DIR}" \
  -DGOHO_RACK_011_GOHO_ROOT="${GOHO_ROOT}" \
  -DGOHO_RACK_011_UPSTREAM_ROOT="${MUTABLE_ROOT}" \
  -DGOHO_RACK_011_BEADS_ROOT="${BEADS_ROOT}" \
  -DGOHO_RACK_011_MARBLES_ROOT="${MARBLES_SOURCE_ROOT}" \
  -DGOHO_RACK_011_STMLIB_ROOT="${STMLIB_ROOT}" \
  -DGOHO_RACK_011_OUTPUT_DIR="${WEB_OUTPUT}"
cmake --build "${BUILD_DIR}" --target goho_rack_011_wasm --parallel 4
python3 "${SCRIPT_DIR}/generate_manifest.py"

echo "Rack 011 WASM built in ${WEB_OUTPUT}"
