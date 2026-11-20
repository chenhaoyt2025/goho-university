cmake_minimum_required(VERSION 3.20)
project(goho_rack_011 LANGUAGES CXX)

set(GOHO_RACK_011_GOHO_ROOT "" CACHE PATH "Read-only GOHO DSP project root")
set(GOHO_RACK_011_UPSTREAM_ROOT "" CACHE PATH "Read-only pinned Mutable Instruments sources")
set(GOHO_RACK_011_BEADS_ROOT "" CACHE PATH "Read-only pinned Beads source tree")
set(GOHO_RACK_011_MARBLES_ROOT "" CACHE PATH "Read-only pinned Marbles source tree")
set(GOHO_RACK_011_STMLIB_ROOT "" CACHE PATH "Read-only pinned stmlib source tree")
set(GOHO_RACK_011_OUTPUT_DIR "${CMAKE_BINARY_DIR}/web" CACHE PATH
    "Rack 011 browser runtime output directory")

foreach(required_path GOHO_RACK_011_GOHO_ROOT GOHO_RACK_011_UPSTREAM_ROOT
        GOHO_RACK_011_BEADS_ROOT GOHO_RACK_011_MARBLES_ROOT GOHO_RACK_011_STMLIB_ROOT)
  if(NOT EXISTS "${${required_path}}")
    message(FATAL_ERROR "${required_path} must point to the existing read-only source tree")
  endif()
endforeach()
if(NOT EXISTS "${GOHO_RACK_011_BEADS_ROOT}/dsp/processor.cc" OR
   NOT EXISTS "${GOHO_RACK_011_MARBLES_ROOT}/random/t_generator.cc" OR
   NOT EXISTS "${GOHO_RACK_011_UPSTREAM_ROOT}/clouds/dsp/granular_processor.cc" OR
   NOT EXISTS "${GOHO_RACK_011_STMLIB_ROOT}/fft/shy_fft.h")
  message(FATAL_ERROR "A required pinned Beads, Mutable or stmlib source file is missing")
endif()

set(BUILD_TESTING OFF CACHE BOOL "Disable nested project tests" FORCE)
set(GOHO_DSP_BUILD_TESTS OFF CACHE BOOL "Disable nested GOHO DSP tests" FORCE)
add_subdirectory("${GOHO_RACK_011_GOHO_ROOT}/goho_dsp"
                 "${CMAKE_BINARY_DIR}/goho_dsp")

file(GLOB_RECURSE CLOUDS_DSP_SOURCES CONFIGURE_DEPENDS
  "${GOHO_RACK_011_UPSTREAM_ROOT}/clouds/dsp/*.cc")
file(GLOB_RECURSE WARPS_DSP_SOURCES CONFIGURE_DEPENDS
  "${GOHO_RACK_011_UPSTREAM_ROOT}/warps/dsp/*.cc")
file(GLOB_RECURSE RINGS_DSP_SOURCES CONFIGURE_DEPENDS
  "${GOHO_RACK_011_UPSTREAM_ROOT}/rings/dsp/*.cc")
file(GLOB_RECURSE PLAITS_DSP_SOURCES CONFIGURE_DEPENDS
  "${GOHO_RACK_011_UPSTREAM_ROOT}/plaits/dsp/*.cc")
file(GLOB_RECURSE BEADS_DSP_SOURCES CONFIGURE_DEPENDS
  "${GOHO_RACK_011_BEADS_ROOT}/dsp/*.cc")
list(FILTER BEADS_DSP_SOURCES EXCLUDE REGEX "/synth\\.cc$")

add_library(goho_online011_stmlib STATIC
  "${GOHO_RACK_011_STMLIB_ROOT}/dsp/atan.cc"
  "${GOHO_RACK_011_STMLIB_ROOT}/dsp/units.cc"
  "${GOHO_RACK_011_STMLIB_ROOT}/utils/random.cc")
target_compile_features(goho_online011_stmlib PUBLIC cxx_std_11)
target_compile_definitions(goho_online011_stmlib PUBLIC TEST)
target_include_directories(goho_online011_stmlib PUBLIC
  "${GOHO_RACK_011_STMLIB_ROOT}/..")

add_library(goho_online011_plaits_dsp STATIC
  ${PLAITS_DSP_SOURCES}
  "${GOHO_RACK_011_UPSTREAM_ROOT}/plaits/resources.cc")
target_compile_features(goho_online011_plaits_dsp PUBLIC cxx_std_11)
target_compile_definitions(goho_online011_plaits_dsp PUBLIC TEST)
target_include_directories(goho_online011_plaits_dsp PUBLIC
  "${GOHO_RACK_011_GOHO_ROOT}/goho_modules/pluto/include"
  "${GOHO_RACK_011_UPSTREAM_ROOT}"
  "${GOHO_RACK_011_STMLIB_ROOT}/..")
target_link_libraries(goho_online011_plaits_dsp PUBLIC goho_online011_stmlib)

add_library(goho_online011_mutable_dsp STATIC
  ${CLOUDS_DSP_SOURCES}
  ${WARPS_DSP_SOURCES}
  ${RINGS_DSP_SOURCES}
  "${GOHO_RACK_011_UPSTREAM_ROOT}/clouds/resources.cc"
  "${GOHO_RACK_011_UPSTREAM_ROOT}/warps/resources.cc"
  "${GOHO_RACK_011_UPSTREAM_ROOT}/rings/resources.cc")
target_compile_features(goho_online011_mutable_dsp PUBLIC cxx_std_11)
target_compile_definitions(goho_online011_mutable_dsp PUBLIC TEST)
target_compile_options(goho_online011_mutable_dsp PRIVATE -Wall -Wextra -Wpedantic)
target_include_directories(goho_online011_mutable_dsp PUBLIC
  "${GOHO_RACK_011_UPSTREAM_ROOT}"
  "${GOHO_RACK_011_STMLIB_ROOT}/..")
target_link_libraries(goho_online011_mutable_dsp PUBLIC goho_online011_stmlib)

add_library(goho_online011_beads_dsp STATIC
  ${BEADS_DSP_SOURCES}
  "${GOHO_RACK_011_BEADS_ROOT}/resources.cc")
target_compile_features(goho_online011_beads_dsp PUBLIC cxx_std_11)
target_compile_definitions(goho_online011_beads_dsp PUBLIC TEST)
target_compile_options(goho_online011_beads_dsp PRIVATE -Wall -Wextra -Wpedantic)
target_include_directories(goho_online011_beads_dsp PUBLIC
  "${GOHO_RACK_011_BEADS_ROOT}/.."
  "${GOHO_RACK_011_STMLIB_ROOT}/..")
target_link_libraries(goho_online011_beads_dsp PUBLIC goho_online011_stmlib)

# The upstream Marbles UI, settings persistence and hardware drivers are
# intentionally excluded. Only its signal-processing classes are compiled.
add_library(goho_online011_marbles_dsp STATIC
  "${GOHO_RACK_011_MARBLES_ROOT}/resources.cc"
  "${GOHO_RACK_011_MARBLES_ROOT}/random/discrete_distribution_quantizer.cc"
  "${GOHO_RACK_011_MARBLES_ROOT}/random/lag_processor.cc"
  "${GOHO_RACK_011_MARBLES_ROOT}/random/output_channel.cc"
  "${GOHO_RACK_011_MARBLES_ROOT}/random/quantizer.cc"
  "${GOHO_RACK_011_MARBLES_ROOT}/random/t_generator.cc"
  "${GOHO_RACK_011_MARBLES_ROOT}/random/x_y_generator.cc"
  "${GOHO_RACK_011_MARBLES_ROOT}/ramp/ramp_extractor.cc")
target_compile_features(goho_online011_marbles_dsp PUBLIC cxx_std_11)
target_compile_definitions(goho_online011_marbles_dsp PUBLIC TEST)
target_compile_options(goho_online011_marbles_dsp PRIVATE -Wall -Wextra -Wpedantic)
target_include_directories(goho_online011_marbles_dsp PUBLIC
  "${GOHO_RACK_011_MARBLES_ROOT}/.."
  "${GOHO_RACK_011_STMLIB_ROOT}/..")
target_link_libraries(goho_online011_marbles_dsp PUBLIC goho_online011_stmlib)

set(RACK_011_LINK_LIBS
  goho_online011_plaits_dsp goho_online011_mutable_dsp
  goho_online011_beads_dsp goho_online011_stmlib goho_dsp goho_dsp_reverb)
list(APPEND RACK_011_LINK_LIBS goho_online011_marbles_dsp)

if(NOT EMSCRIPTEN)
  message(FATAL_ERROR "Use emcmake to build the browser Rack 011 runtime")
endif()

add_executable(goho_rack_011_wasm src/rack_runtime.cc)
target_compile_features(goho_rack_011_wasm PRIVATE cxx_std_17)
target_compile_definitions(goho_rack_011_wasm PRIVATE TEST)
target_compile_options(goho_rack_011_wasm PRIVATE -O3 -Wall -Wextra -Wpedantic)
target_include_directories(goho_rack_011_wasm PRIVATE include)
target_link_libraries(goho_rack_011_wasm PRIVATE ${RACK_011_LINK_LIBS})
set_target_properties(goho_rack_011_wasm PROPERTIES
  OUTPUT_NAME goho_rack_011 SUFFIX ".mjs"
  RUNTIME_OUTPUT_DIRECTORY "${GOHO_RACK_011_OUTPUT_DIR}")
target_link_options(goho_rack_011_wasm PRIVATE
  "-Wl,--no-entry" "-Wl,--gc-sections"
  "-sMODULARIZE=1" "-sEXPORT_ES6=1"
  "-sEXPORT_NAME=createGohoRack011"
  "-sINCOMING_MODULE_JS_API=['wasmBinary']"
  "-sENVIRONMENT=web,worker,node,worklet"
  "-sAUDIO_WORKLET=0" "-sWASM_WORKERS=0" "-sSHARED_MEMORY=0"
  "-sTEXTDECODER=1"
  "-sEXPORTED_RUNTIME_METHODS=['HEAPF32','HEAPU8']"
  "-sEXPORTED_FUNCTIONS=['_goho_rack_011_abi_version','_goho_rack_011_create','_goho_rack_011_destroy','_goho_rack_011_begin_patch','_goho_rack_011_clear_modules','_goho_rack_011_add_module','_goho_rack_011_connect_audio','_goho_rack_011_connect_typed','_goho_rack_011_connect_master','_goho_rack_011_set_master_gain','_goho_rack_011_trigger_module','_goho_rack_011_custom_clear','_goho_rack_011_custom_add_node_v2','_goho_rack_011_custom_connect_v2','_goho_rack_011_commit_patch','_goho_rack_011_active_revision','_goho_rack_011_process','_goho_rack_011_context_bytes','_goho_rack_011_context_pool_bytes','_malloc','_free']"
  "-sALLOW_MEMORY_GROWTH=1" "-sINITIAL_MEMORY=35651584"
  "-sSTACK_SIZE=524288" "-sFILESYSTEM=0" "-sASSERTIONS=1"
  "-Wl,-Map=${CMAKE_BINARY_DIR}/goho_rack_011.map")
