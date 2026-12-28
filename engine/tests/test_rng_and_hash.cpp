#include <catch2/catch_test_macros.hpp>

#include <array>

#include "crashlab/rng.hpp"
#include "crashlab/trade_hash.hpp"

using namespace crashlab;

TEST_CASE("Rng matches the author's own C code") {
    // Printed by the original splitmix.c with its state set to 2026.
    Rng rng(2026);
    CHECK(rng.next() == 0xdb9c559891948d23ULL);
    CHECK(rng.next() == 0x78bc927ded35455dULL);
    CHECK(rng.next() == 0xaad71e75cde2b88eULL);
    CHECK(rng.next() == 0x6280938ad5a104f2ULL);
}

TEST_CASE("Rng::below stays in range and is roughly even") {
    Rng rng(1);
    std::array<int, 6> counts{};
    for (int i = 0; i < 60000; ++i) {
        const auto value = rng.below(6);
        REQUIRE(value < 6);
        ++counts[value];
    }
    for (const int count : counts) {
        CHECK(count > 9500);  // a perfectly even split is 10,000 each
        CHECK(count < 10500);
    }
    CHECK(rng.below(1) == 0);
}

TEST_CASE("Trade hash notices any change, including order") {
    const Trade a{1, 2, 10, 20, Side::Buy, 100, 5};
    Trade b = a;
    b.price = 101;

    TradeHash ab, ba, just_a;
    ab.add(a);
    ab.add(b);
    ba.add(b);
    ba.add(a);
    just_a.add(a);
    CHECK(ab.value() != ba.value());
    CHECK(ab.value() != just_a.value());
}
