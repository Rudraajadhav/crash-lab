#include "crashlab/metrics.hpp"

#include <algorithm>

#include "crashlab/score.hpp"

namespace crashlab {

namespace {

// How far `price` is below `fair`, in bps. Negative if it is above.
int gap_bps(const TickRecord& r) {
    return static_cast<int>((r.fair_value - r.price) * 10'000 / r.fair_value);
}

}  // namespace

SessionMetrics measure(const std::vector<TickRecord>& history) {
    SessionMetrics m;
    m.ticks = static_cast<int>(history.size());
    if (history.empty()) return m;

    // Overshoot, and when it happened.
    std::size_t low = 0;
    for (std::size_t t = 0; t < history.size(); ++t) {
        if (gap_bps(history[t]) > m.overshoot_bps) {
            m.overshoot_bps = gap_bps(history[t]);
            low = t;
        }
    }

    // Recovery, part 1: ticks from the low until half the overshoot is back.
    // Everyday wobbles are too small to need a recovery.
    if (m.overshoot_bps >= score::recovery_needed_bps) {
        std::size_t t = low;
        while (t < history.size() && gap_bps(history[t]) * 2 > m.overshoot_bps) ++t;
        m.recovery_ticks += static_cast<int>(t - low);
    }
    // Part 2: after real bad news, ticks until the price has come down to the
    // new fair value. Without this, a rule that props up a wrong price would
    // look free.
    for (std::size_t t = 1; t < history.size(); ++t) {
        if (history[t].fair_value >= history[t - 1].fair_value) continue;
        while (t < history.size() && -gap_bps(history[t]) > score::recovery_needed_bps) {
            ++m.recovery_ticks;
            ++t;
        }
        break;
    }

    // Trading difficulty. If you cannot trade at all, count the worst case.
    std::int64_t spread_sum = 0;
    for (const TickRecord& r : history) {
        std::int64_t spread = score::worst_spread_bps * 100;
        if (!r.halted && r.best_bid > 0 && r.best_ask > 0) {
            spread = std::min<std::int64_t>(spread, (r.best_ask - r.best_bid) * 1'000'000 / r.price);
        }
        spread_sum += spread;
        m.halted_ticks += r.halted;
    }
    m.spread_bps_x100 = static_cast<int>(spread_sum / m.ticks);
    return m;
}

SessionMetrics measure(const Market& market) {
    SessionMetrics m = measure(market.history());
    m.orders_blocked = market.orders_blocked();
    m.orders_sent = market.orders_sent();
    return m;
}

}  // namespace crashlab
