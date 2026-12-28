#include <catch2/catch_test_macros.hpp>
#include <vector>

#include "crashlab/metrics.hpp"
#include "crashlab/score.hpp"

using namespace crashlab;

namespace {

// One tick with buyers and sellers 10 bps apart around the price.
TickRecord tick(Price price, Price fair, bool halted = false) {
    return {price, fair, price - 5, price + 5, 0, halted, false};
}

double average_cost(const Rules& rules) {
    double total = 0;
    int sessions = 0;
    for (int crash = 0; crash < 5; ++crash) {
        for (std::uint64_t seed = 0; seed < 4; ++seed) {
            Config config;
            config.seed = 500'000 + seed;
            config.crash = static_cast<CrashType>(crash);
            config.rules = rules;
            Market market(config);
            market.run();
            total += score::cost(measure(market));
            ++sessions;
        }
    }
    return total / sessions;
}

}  // namespace

TEST_CASE("Overshoot and recovery on a crash worked out by hand") {
    // Falls 10%, then climbs 2% a tick. Half of the fall is back when the
    // price reaches 9,500, which first happens 3 ticks after the low.
    const std::vector<TickRecord> history = {tick(10'000, 10'000), tick(9'000, 10'000),
                                             tick(9'200, 10'000), tick(9'400, 10'000),
                                             tick(9'600, 10'000)};
    const SessionMetrics m = measure(history);
    CHECK(m.overshoot_bps == 1'000);
    CHECK(m.recovery_ticks == 3);
}

TEST_CASE("A crash that never recovers counts to the end of the session") {
    std::vector<TickRecord> history(10, tick(9'000, 10'000));
    CHECK(measure(history).recovery_ticks == 10);
}

TEST_CASE("Everyday wobbles need no recovery") {
    std::vector<TickRecord> history(10, tick(9'850, 10'000));
    CHECK(measure(history).overshoot_bps == 150);
    CHECK(measure(history).recovery_ticks == 0);
}

TEST_CASE("After real bad news, holding the price up counts against a rule") {
    // Fair value drops to 8,500 at once. The price takes 3 ticks to follow.
    const std::vector<TickRecord> slow = {tick(10'000, 10'000), tick(10'000, 8'500),
                                          tick(9'500, 8'500), tick(9'000, 8'500),
                                          tick(8'600, 8'500)};
    CHECK(measure(slow).overshoot_bps == 0);
    CHECK(measure(slow).recovery_ticks == 3);
}

TEST_CASE("Halts and empty books count as the worst spread") {
    std::vector<TickRecord> history(4, tick(10'000, 10'000));
    CHECK(measure(history).spread_bps_x100 == 1'000);  // 10 bps
    history[1].halted = true;
    history[2].best_bid = 0;
    CHECK(measure(history).spread_bps_x100 == (1'000 + 20'000 + 20'000 + 1'000) / 4);
    CHECK(measure(history).halted_ticks == 1);
}

TEST_CASE("The shut-the-market test: closing for good scores below zero") {
    Rules shut;
    shut.halt_always = true;
    const double without = average_cost(Rules{});
    const double closed = average_cost(shut);
    CHECK(closed > without);
    CHECK(closed > 1.0);  // interference alone is already 1
}

TEST_CASE("Halting as often and as long as the rules allow also scores below zero") {
    Rules rules;
    rules.halt_fall_bps = 200;
    rules.window = 200;
    rules.halt_length = 300;
    rules.max_halts = 5;
    CHECK(average_cost(rules) > average_cost(Rules{}));
}
