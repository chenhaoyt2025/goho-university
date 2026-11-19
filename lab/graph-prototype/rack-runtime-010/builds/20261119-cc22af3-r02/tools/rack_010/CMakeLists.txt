cmake_minimum_required(VERSION 3.20)
project(goho_rack_010 LANGUAGES CXX)

set(GOHO_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../..")
set(GOHO_RACK_010_UPSTREAM_ROOT "${CMAKE_BINARY_DIR}/upstream" CACHE PATH
    "Read-only extracted upstream Mutable source tree")
set(GOHO_RACK_010_STMLIB_ROOT
    "${GOHO_RACK_010_UPSTREAM_ROOT}/stmlib-e3bd7c9/stmlib" CACHE PATH
    "Read-only stmlib checkout pinned by the fixed Mutable source tree")
set(GOHO_RACK_010_OUTPUT_DIR "${CMAKE_BINARY_DIR}/handoff" CACHE PATH
    "Isolated ONLINE-010 WASM output directory")
option(GOHO_RACK_010_BUILD_TESTS "Build Native Rack 010 tests" ON)

if(NOT EXISTS "${GOHO_RACK_010_UPSTREAM_ROOT}/clouds/dsp/granular_processor.cc" OR
   NOT EXISTS "${GOHO_RACK_010_UPSTREAM_ROOT}/warps/dsp/modulator.cc")
  message(FATAL_ERROR "Extract fixed ONLINE-010 Clouds/Warps sources before configuring")
endif()
if(NOT EXISTS "${GOHO_RACK_010_STMLIB_ROOT}/fft/shy_fft.h")
  message(FATAL_ERROR
    "Stage stmlib at the pinned submodule commit e3bd7c9 before configuring")
endif()

set(BUILD_TESTING OFF CACHE BOOL "Disable nested project tests" FORCE)
set(GOHO_DSP_BUILD_TESTS OFF CACHE BOOL "Disable nested GOHO DSP tests" FORCE)
add_subdirectory("${GOHO_ROOT}/goho_dsp" "${CMAKE_BINARY_DIR}/goho_dsp")

set(STMLIB_ROOT "${GOHO_RACK_010_STMLIB_ROOT}")
set(RINGS_ROOT "${GOHO_RACK_010_UPSTREAM_ROOT}")
set(PLAITS_ROOT "${GOHO_RACK_010_UPSTREAM_ROOT}")
file(GLOB_RECURSE CLOUDS_DSP_SOURCES CONFIGURE_DEPENDS
  "${GOHO_RACK_010_UPSTREAM_ROOT}/clouds/dsp/*.cc")
file(GLOB_RECURSE WARPS_DSP_SOURCES CONFIGURE_DEPENDS
  "${GOHO_RACK_010_UPSTREAM_ROOT}/warps/dsp/*.cc")
file(GLOB_RECURSE RINGS_DSP_SOURCES CONFIGURE_DEPENDS
  "${RINGS_ROOT}/rings/dsp/*.cc")
file(GLOB_RECURSE PLAITS_DSP_SOURCES CONFIGURE_DEPENDS
  "${PLAITS_ROOT}/plaits/dsp/*.cc")

add_library(goho_online010_stmlib STATIC
  "${STMLIB_ROOT}/dsp/atan.cc"
  "${STMLIB_ROOT}/dsp/units.cc"
  "${STMLIB_ROOT}/utils/random.cc")
target_compile_features(goho_online010_stmlib PUBLIC cxx_std_11)
target_compile_definitions(goho_online010_stmlib PUBLIC TEST)
target_include_directories(goho_online010_stmlib PUBLIC "${STMLIB_ROOT}/..")

add_library(goho_online010_plaits_dsp STATIC
  ${PLAITS_DSP_SOURCES}
  "${PLAITS_ROOT}/plaits/resources.cc")
target_compile_features(goho_online010_plaits_dsp PUBLIC cxx_std_11)
target_compile_definitions(goho_online010_plaits_dsp PUBLIC TEST)
target_include_directories(goho_online010_plaits_dsp PUBLIC
  "${GOHO_ROOT}/goho_modules/pluto/include"
  "${PLAITS_ROOT}"
  "${STMLIB_ROOT}/..")
target_link_libraries(goho_online010_plaits_dsp PUBLIC goho_online010_stmlib)

add_library(goho_online010_mutable_dsp STATIC
  ${CLOUDS_DSP_SOURCES}
  ${WARPS_DSP_SOURCES}
  ${RINGS_DSP_SOURCES}
  "${GOHO_RACK_010_UPSTREAM_ROOT}/clouds/resources.cc"
  "${GOHO_RACK_010_UPSTREAM_ROOT}/warps/resources.cc"
  "${RINGS_ROOT}/rings/resources.cc"
  )
target_compile_features(goho_online010_mutable_dsp PUBLIC cxx_std_11)
target_compile_definitions(goho_online010_mutable_dsp PUBLIC TEST)
target_compile_options(goho_online010_mutable_dsp PRIVATE
  -Wall -Wextra -Wpedantic)
target_include_directories(goho_online010_mutable_dsp PUBLIC
  "${GOHO_RACK_010_UPSTREAM_ROOT}"
  "${RINGS_ROOT}"
  "${STMLIB_ROOT}/..")
target_link_libraries(goho_online010_mutable_dsp PUBLIC goho_online010_stmlib)

set(RACK_010_LINK_LIBS
  goho_online010_plaits_dsp goho_online010_mutable_dsp
  goho_online010_stmlib goho_dsp goho_dsp_reverb)

if(EMSCRIPTEN)
  add_executable(goho_rack_010_wasm src/rack_runtime.cc)
  target_compile_features(goho_rack_010_wasm PRIVATE cxx_std_17)
  target_compile_definitions(goho_rack_010_wasm PRIVATE TEST)
  target_compile_options(goho_rack_010_wasm PRIVATE -O3 -Wall -Wextra -Wpedantic)
  target_include_directories(goho_rack_010_wasm PRIVATE include)
  target_link_libraries(goho_rack_010_wasm PRIVATE ${RACK_010_LINK_LIBS})
  set_target_properties(goho_rack_010_wasm PROPERTIES
    OUTPUT_NAME goho_rack_010 SUFFIX ".mjs"
    RUNTIME_OUTPUT_DIRECTORY "${GOHO_RACK_010_OUTPUT_DIR}")
  target_link_options(goho_rack_010_wasm PRIVATE
    "-Wl,--no-entry" "-Wl,--gc-sections"
    "-sMODULARIZE=1" "-sEXPORT_ES6=1"
    "-sEXPORT_NAME=createGohoRack010"
    "-sINCOMING_MODULE_JS_API=['wasmBinary']"
    "-sENVIRONMENT=web,worker,node,worklet"
    "-sAUDIO_WORKLET=0" "-sWASM_WORKERS=0" "-sSHARED_MEMORY=0"
    "-sTEXTDECODER=1"
    "-sEXPORTED_RUNTIME_METHODS=['HEAPF32','HEAPU8']"
    "-sEXPORTED_FUNCTIONS=['_goho_rack_010_abi_version','_goho_rack_010_create','_goho_rack_010_destroy','_goho_rack_010_begin_patch','_goho_rack_010_clear_modules','_goho_rack_010_add_module','_goho_rack_010_connect_audio','_goho_rack_010_connect_master','_goho_rack_010_set_master_gain','_goho_rack_010_trigger_module','_goho_rack_010_custom_clear','_goho_rack_010_custom_add_node_v2','_goho_rack_010_custom_connect_v2','_goho_rack_010_commit_patch','_goho_rack_010_active_revision','_goho_rack_010_process','_goho_rack_010_context_bytes','_goho_rack_010_context_pool_bytes','_malloc','_free']"
    "-sALLOW_MEMORY_GROWTH=0" "-sINITIAL_MEMORY=16777216"
    "-sSTACK_SIZE=524288" "-sFILESYSTEM=0" "-sASSERTIONS=1"
    "-Wl,-Map=${GOHO_RACK_010_OUTPUT_DIR}/goho_rack_010.map")
else()
  add_library(goho_rack_010_core STATIC src/rack_runtime.cc)
  target_compile_features(goho_rack_010_core PUBLIC cxx_std_17)
  target_compile_options(goho_rack_010_core PRIVATE -Wall -Wextra -Wpedantic)
  target_include_directories(goho_rack_010_core PUBLIC include)
  target_link_libraries(goho_rack_010_core PUBLIC ${RACK_010_LINK_LIBS})
  if(GOHO_RACK_010_BUILD_TESTS)
    enable_testing()
    add_executable(goho_rack_010_native_test tests/rack_runtime_test.cc)
    target_compile_features(goho_rack_010_native_test PRIVATE cxx_std_17)
    target_compile_options(goho_rack_010_native_test PRIVATE
      -Wall -Wextra -Wpedantic -UNDEBUG)
    target_link_libraries(goho_rack_010_native_test PRIVATE goho_rack_010_core)
    add_test(NAME goho_rack_010_native_test COMMAND goho_rack_010_native_test)
    find_program(GOHO_RACK_010_NODE_EXECUTABLE node)
    if(GOHO_RACK_010_NODE_EXECUTABLE)
      add_test(NAME goho_rack_010_patch_adapter_test
        COMMAND "${GOHO_RACK_010_NODE_EXECUTABLE}"
          "${CMAKE_CURRENT_SOURCE_DIR}/tests/patch_adapter_test.mjs")
    endif()
  endif()
endif()
