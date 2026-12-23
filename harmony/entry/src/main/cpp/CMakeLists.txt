cmake_minimum_required(VERSION 3.5.0)
project(mihonsy_enhance)

set(NATIVERENDER_ROOT_PATH ${CMAKE_CURRENT_SOURCE_DIR})

if(DEFINED PACKAGE_FIND_FILE)
    include(${PACKAGE_FIND_FILE})
endif()

add_library(enhance SHARED enhance.cpp)
target_link_libraries(enhance PUBLIC libace_napi.z.so)
target_include_directories(enhance PRIVATE ${NATIVERENDER_ROOT_PATH})
