#pragma once

#include <cstdint>

namespace crashlab {

// Prices are whole ticks, never decimals, so 101 always equals 101 exactly.
using Price = std::int64_t;
using Quantity = std::int64_t;
using OrderId = std::uint64_t;
using TraderId = std::uint32_t;

enum class Side : std::uint8_t { Buy = 0, Sell = 1 };

// The "maker" was already waiting in the book. The "taker" just arrived.
struct Trade {
    OrderId maker_order;
    OrderId taker_order;
    TraderId maker;
    TraderId taker;
    Side taker_side;
    Price price;
    Quantity quantity;

    bool operator==(const Trade&) const = default;
};

}  // namespace crashlab
