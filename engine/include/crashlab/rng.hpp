#pragma once

#include <cassert>
#include <cstdint>

namespace crashlab {

// SplitMix64, by Sebastiano Vigna (public domain): prng.di.unimi.it/splitmix.c
// It uses only 64-bit whole-number maths, so every machine gives the same
// numbers. It is not suitable for passwords or security.
class Rng {
public:
    explicit Rng(std::uint64_t seed) : state_(seed) {}

    std::uint64_t next() {
        state_ += 0x9e3779b97f4a7c15ULL;
        std::uint64_t z = state_;
        z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
        z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
        return z ^ (z >> 31);
    }

    // A whole number from 0 to n - 1, each equally likely. n must not be 0.
    std::uint64_t below(std::uint64_t n) {
        assert(n > 0);
        // 2^64 rarely divides evenly by n, so plain `next() % n` would slightly
        // favour small numbers. Redraw the few values that cause the bias.
        const std::uint64_t skip = (0 - n) % n;  // this is 2^64 mod n
        std::uint64_t value = next();
        while (value < skip) value = next();
        return value % n;
    }

private:
    std::uint64_t state_;
};

}  // namespace crashlab
