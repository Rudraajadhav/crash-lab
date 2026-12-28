#pragma once

#include <cstdint>

#include "crashlab/types.hpp"

namespace crashlab {

// Boils a whole trade log down to one number (64-bit FNV-1a). Two runs with the
// same trades in the same order get the same number. Detects accidents, not
// deliberate tampering.
class TradeHash {
public:
    void add(const Trade& trade) {
        add_number(trade.maker_order);
        add_number(trade.taker_order);
        add_number(trade.maker);
        add_number(trade.taker);
        add_number(static_cast<std::uint64_t>(trade.taker_side));
        add_number(static_cast<std::uint64_t>(trade.price));
        add_number(static_cast<std::uint64_t>(trade.quantity));
    }

    std::uint64_t value() const { return hash_; }

private:
    // Feed one byte at a time, lowest first, so the result does not depend on
    // how a particular machine lays out memory.
    void add_number(std::uint64_t number) {
        for (int byte = 0; byte < 8; ++byte) {
            hash_ ^= (number >> (8 * byte)) & 0xff;
            hash_ *= 0x100000001b3ULL;
        }
    }

    std::uint64_t hash_ = 0xcbf29ce484222325ULL;
};

}  // namespace crashlab
