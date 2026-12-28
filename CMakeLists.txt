cmake_minimum_required(VERSION 3.25)
project(crash_lab LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(CRASHLAB_SANITIZE "Stop on memory errors and undefined behaviour" OFF)

# Must come before any target so it applies to Catch2 as well as our code.
if(CRASHLAB_SANITIZE)
  # -O1 keeps the checks but makes the market tests far quicker.
  add_compile_options(-O1 -fsanitize=address,undefined -fno-sanitize-recover=all)
  add_link_options(-fsanitize=address,undefined)
endif()

# WebAssembly turns C++ exceptions off unless asked. Our tests need them.
if(EMSCRIPTEN)
  add_compile_options(-fexceptions)
  add_link_options(-fexceptions)
endif()

# ---- Engine library ----
add_library(crashlab_engine STATIC
  engine/src/market.cpp
  engine/src/metrics.cpp
  engine/src/order_book.cpp
)
set_target_properties(crashlab_engine PROPERTIES POSITION_INDEPENDENT_CODE ON)
target_include_directories(crashlab_engine PUBLIC engine/include)
# -ffp-contract=off: never merge a multiply and an add into one step, because
# that rounds differently on different machines (PRD section 4, Determinism).
target_compile_options(crashlab_engine
  PUBLIC -ffp-contract=off
  PRIVATE -Wall -Wextra -Wpedantic -Wconversion -Werror)

# ---- Python module: `import crashlab` ----
option(CRASHLAB_PYTHON "Build the Python module" OFF)
if(CRASHLAB_PYTHON)
  set(PYBIND11_FINDPYTHON ON)
  set(Python_EXECUTABLE ${CMAKE_SOURCE_DIR}/.venv/bin/python)
  execute_process(
    COMMAND ${Python_EXECUTABLE} -m pybind11 --cmakedir
    OUTPUT_VARIABLE pybind11_DIR OUTPUT_STRIP_TRAILING_WHITESPACE
    COMMAND_ERROR_IS_FATAL ANY)
  find_package(pybind11 CONFIG REQUIRED)
  pybind11_add_module(crashlab bindings/python/module.cpp)
  target_link_libraries(crashlab PRIVATE crashlab_engine)
endif()

# ---- Browser module: web/src/engine/crashlab.{js,wasm} ----
if(EMSCRIPTEN)
  add_executable(crashlab_web bindings/wasm/module.cpp)
  target_link_libraries(crashlab_web PRIVATE crashlab_engine)
  target_link_options(crashlab_web PRIVATE
    -lembind -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node
    -sALLOW_MEMORY_GROWTH=1)
  set_target_properties(crashlab_web PROPERTIES
    OUTPUT_NAME crashlab
    RUNTIME_OUTPUT_DIRECTORY ${CMAKE_SOURCE_DIR}/web/src/engine)
endif()

# ---- Tests ----
include(CTest)
if(BUILD_TESTING)
  include(FetchContent)
  FetchContent_Declare(
    Catch2
    GIT_REPOSITORY https://github.com/catchorg/Catch2.git
    GIT_TAG 08092139210881f01a34e60c5f2fd6afa0ea4024 # v3.16.1
  )
  FetchContent_MakeAvailable(Catch2)

  add_executable(engine_tests
    engine/tests/test_market.cpp
    engine/tests/test_metrics.cpp
    engine/tests/test_order_book.cpp
    engine/tests/test_random_orders.cpp
    engine/tests/test_rng_and_hash.cpp
  )
  target_link_libraries(engine_tests PRIVATE crashlab_engine Catch2::Catch2WithMain)
  target_compile_options(engine_tests PRIVATE -Wall -Wextra -Wpedantic)
  if(EMSCRIPTEN)
    # NODERAWFS lets the tests read and write real files when run in Node.
    target_link_options(engine_tests PRIVATE
      -sALLOW_MEMORY_GROWTH=1 -sNODERAWFS=1)
  endif()

  list(APPEND CMAKE_MODULE_PATH ${catch2_SOURCE_DIR}/extras)
  include(Catch)
  catch_discover_tests(engine_tests)
endif()
