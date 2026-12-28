#pragma once

#include "crashlab/metrics.hpp"

// The score (PRD section 6).
//
// FROZEN on 28 December 2026, before the optimiser was first run.
// Changing these after seeing results would be cheating.
namespace crashlab::score {

// A price error smaller than 2% is an everyday wobble, not a crash.
constexpr int recovery_needed_bps = 200;

// The most a missing or huge gap between buy and sell prices can count for.
// Also used for every halted tick. About twice the gap seen in the worst 1%
// of crash ticks with no rule.
constexpr int worst_spread_bps = 200;

// No-rule averages over 1,000 training sessions, 200 of each kind. Dividing by
// them puts three different units on one scale, where 1 means "as bad as usual".
constexpr double normal_overshoot_bps = 1745;
constexpr double normal_recovery_ticks = 26;
constexpr double normal_spread_bps_x100 = 1475;

// The first three add up to 1, so "no rule" costs about 1.
constexpr double overshoot_weight = 0.50;  // the crash itself matters most
constexpr double recovery_weight = 0.25;
constexpr double spread_weight = 0.25;
// Interference is already a share of the session, from 0 to 1. Weight 1 means
// that shutting the market all day costs as much as letting every crash happen.
constexpr double interference_weight = 1.0;

// Cost of one session. Lower is better. To score a rule, average this over many
// sessions: score = 100 x (1 - average cost with rule / average cost without).
inline double cost(const SessionMetrics& m) {
    if (m.ticks == 0) return 0;
    const double halted = static_cast<double>(m.halted_ticks) / m.ticks;
    const double wanted = static_cast<double>(m.orders_sent + m.orders_blocked);
    const double blocked = wanted > 0 ? static_cast<double>(m.orders_blocked) / wanted : 0;
    return overshoot_weight * m.overshoot_bps / normal_overshoot_bps +
           recovery_weight * m.recovery_ticks / normal_recovery_ticks +
           spread_weight * m.spread_bps_x100 / normal_spread_bps_x100 +
           interference_weight * (halted + blocked);
}

}  // namespace crashlab::score
