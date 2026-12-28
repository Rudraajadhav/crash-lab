#pragma once

#include <cstdint>
#include <vector>

#include "crashlab/market.hpp"

namespace crashlab {

// What we measure about one session (PRD section 6).
struct SessionMetrics {
    int overshoot_bps = 0;    // furthest the price fell below fair value
    int recovery_ticks = 0;   // how long the price stayed badly wrong
    int spread_bps_x100 = 0;  // average gap between best buy and sell price
    int halted_ticks = 0;
    int ticks = 0;
    std::int64_t orders_blocked = 0;
    std::int64_t orders_sent = 0;
};

SessionMetrics measure(const std::vector<TickRecord>& history);
SessionMetrics measure(const Market& market);  // also counts orders

}  // namespace crashlab
