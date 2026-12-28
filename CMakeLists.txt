cmake_minimum_required(VERSION 3.25)
project(crash_lab LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(CRASHLAB_SANITIZE "Stop on memory errors and undefined behaviour" OFF)

# Must come before any target so it applies to Catch2 as well as our code.
if(CRASHLAB_SANITIZE)
  add_compile_options(-fsanitize=address,undefined -fno-sanitize-recover=all)
  add_link_options(-fsanitize=address,undefined)
endif()

# ---- Engine library ----
add_library(crashlab_engine STATIC engine/src/order_book.cpp)
target_include_directories(crashlab_engine PUBLIC engine/include)
# -ffp-contract=off: never merge a multiply and an add into one step, because
# that rounds differently on different machines (PRD section 4, Determinism).
target_compile_options(crashlab_engine
  PUBLIC -ffp-contract=off
  PRIVATE -Wall -Wextra -Wpedantic -Wconversion -Werror)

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
    engine/tests/test_order_book.cpp
    engine/tests/test_random_orders.cpp
    engine/tests/test_rng_and_hash.cpp
  )
  target_link_libraries(engine_tests PRIVATE crashlab_engine Catch2::Catch2WithMain)
  target_compile_options(engine_tests PRIVATE -Wall -Wextra -Wpedantic)

  list(APPEND CMAKE_MODULE_PATH ${catch2_SOURCE_DIR}/extras)
  include(Catch)
  catch_discover_tests(engine_tests)
endif()
