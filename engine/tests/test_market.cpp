#include <catch2/catch_test_macros.hpp>

#include <algorithm>

#include "crashlab/market.hpp"

using namespace crashlab;

namespace {

Config session(std::uint64_t seed, CrashType crash) {
    Config config;
    config.seed = seed;
    config.crash = crash;
    return config;
}

constexpr CrashType all_crashes[] = {CrashType::None, CrashType::GiantSeller, CrashType::Rumour,
                                     CrashType::LiquidityVanishes, CrashType::BadNews};

struct Totals {
    std::int64_t cash = 0;
    Quantity shares = 0;
    bool operator==(const Totals&) const = default;
};

Totals totals(const Market& market) {
    Totals sum;
    for (const Trader& t : market.traders()) {
        sum.cash += t.cash;
        sum.shares += t.shares;  // short positions count as negative
    }
    return sum;
}

Quantity total_short(const Market& market) {
    Quantity sum = 0;
    for (const Trader& t : market.traders()) sum += std::max<Quantity>(0, -t.shares);
    return sum;
}

Price lowest_price(const Market& market) {
    Price low = market.history().front().price;
    for (const TickRecord& record : market.history()) low = std::min(low, record.price);
    return low;
}

// A rule that every crash type sets off.
Rules strict_halt() {
    Rules rules;
    rules.halt_fall_bps = 400;
    rules.halt_length = 80;
    rules.max_halts = 3;
    return rules;
}

}  // namespace

TEST_CASE("Total cash and shares never change, and the book never crosses") {
    for (const CrashType crash : all_crashes) {
        CAPTURE(static_cast<int>(crash));
        Config config = session(11, crash);
        config.rules = strict_halt();
        config.rules.ban_fall_bps = 600;
        Market market(config);
        const Totals start = totals(market);

        while (market.tick() < config.ticks) {
            market.step();
            REQUIRE(totals(market) == start);
            const auto bid = market.book().best_bid();
            const auto ask = market.book().best_ask();
            if (bid && ask) REQUIRE(*bid < *ask);
        }
        CHECK(market.trade_count() > 1000);
    }
}

TEST_CASE("Nobody spends cash they do not have or goes further short than allowed") {
    for (const CrashType crash : all_crashes) {
        Market market(session(12, crash));
        for (int tick = 0; tick < 2000; ++tick) {
            market.step();
            for (const Trader& t : market.traders()) {
                REQUIRE(t.cash >= 0);
                REQUIRE(t.shares >= -t.max_short);
            }
        }
    }
}

TEST_CASE("No trades happen during a halt") {
    for (const HaltFear fear : {HaltFear::Fades, HaltFear::Same, HaltFear::Grows}) {
        Config config = session(13, CrashType::GiantSeller);
        config.rules = strict_halt();
        config.halt_fear = fear;
        Market market(config);

        int fully_halted_ticks = 0;
        bool was_halted = false;
        while (market.tick() < config.ticks) {
            const auto trades_before = market.trade_count();
            const auto hash_before = market.trade_hash();
            market.step();
            const bool halted = market.history().back().halted;
            // The tick that sets off a halt has trades before the halt begins.
            if (halted && was_halted) {
                REQUIRE(market.trade_count() == trades_before);
                REQUIRE(market.trade_hash() == hash_before);
                ++fully_halted_ticks;
            }
            was_halted = halted;
        }
        CHECK(market.halts() >= 1);
        CHECK(market.halts() <= config.rules.max_halts);
        CHECK(fully_halted_ticks == market.halts() * (config.rules.halt_length - 1));
    }
}

TEST_CASE("A halt delays the giant seller but does not make them give up") {
    // A halt far longer than the time the giant needs to sell.
    Config config = session(13, CrashType::GiantSeller);
    config.rules = strict_halt();
    config.rules.halt_length = 200;
    Market market(config);
    REQUIRE(market.traders().back().type == TraderType::Giant);
    while (market.halts() == 0 && market.tick() < config.ticks) market.step();
    REQUIRE(market.halts() == 1);
    const Quantity when_halted = market.traders().back().shares;
    REQUIRE(when_halted > 0);
    for (int i = 0; i < config.rules.halt_length - 1; ++i) market.step();
    CHECK(market.traders().back().shares == when_halted);
    market.run();
    CHECK(market.traders().back().shares < when_halted);
}

TEST_CASE("Fear during a halt follows the chosen assumption") {
    const auto fear_change_in_halt = [](HaltFear assumption) {
        Config config = session(13, CrashType::GiantSeller);
        config.rules = strict_halt();
        config.halt_fear = assumption;
        Market market(config);
        const auto total_fear = [&] {
            std::int64_t sum = 0;
            for (const Trader& t : market.traders()) sum += t.fear;
            return sum;
        };
        while (market.halts() == 0 && market.tick() < config.ticks) market.step();
        REQUIRE(market.halts() == 1);
        const auto before = total_fear();
        REQUIRE(before > 0);
        for (int i = 0; i < config.rules.halt_length - 1; ++i) market.step();
        return total_fear() - before;
    };
    CHECK(fear_change_in_halt(HaltFear::Fades) < 0);
    CHECK(fear_change_in_halt(HaltFear::Same) == 0);
    CHECK(fear_change_in_halt(HaltFear::Grows) > 0);
}

TEST_CASE("No new short positions open during a ban") {
    SECTION("a ban that is always on: nobody is ever short") {
        for (const CrashType crash : all_crashes) {
            Config config = session(14, crash);
            config.rules.ban_always = true;
            Market market(config);
            while (market.tick() < config.ticks) {
                market.step();
                REQUIRE(total_short(market) == 0);
            }
            CHECK(market.orders_blocked() > 0);
        }
    }
    SECTION("a ban that starts mid-crash: no trader's short position grows") {
        Config config = session(14, CrashType::GiantSeller);
        config.rules.ban_fall_bps = 500;
        config.rules.ban_length = 300;
        Market market(config);
        int ban_ticks = 0;
        Quantity most_short = 0;
        while (market.tick() < config.ticks) {
            const bool ban_before = !market.history().empty() && market.history().back().ban_active;
            const std::vector<Trader> before = market.traders();
            market.step();
            if (ban_before && market.history().back().ban_active) {
                ++ban_ticks;
                most_short = std::max(most_short, total_short(market));
                for (std::size_t i = 0; i < before.size(); ++i) {
                    const Quantity now = market.traders()[i].shares;
                    if (now < 0) REQUIRE(now >= before[i].shares);
                }
            }
        }
        CHECK(ban_ticks > 200);
        CHECK(most_short > 0);  // people were already short, so the test means something
    }
}

TEST_CASE("Each crash really makes the price fall, and a calm session does not") {
    for (std::uint64_t seed = 21; seed <= 30; ++seed) {
        CAPTURE(seed);
        for (const CrashType crash : all_crashes) {
            CAPTURE(static_cast<int>(crash));
            Market market(session(seed, crash));
            market.run();
            if (crash == CrashType::None) {
                CHECK(lowest_price(market) > 8'000);
            } else {
                CHECK(lowest_price(market) < 9'500);
            }
            // Only bad news changes what a share is really worth.
            CHECK(market.history().back().fair_value ==
                  (crash == CrashType::BadNews ? 8'500 : 10'000));
        }
    }
}

TEST_CASE("A crash changes nothing before it starts, and neither does an unused rule") {
    Market calm(session(15, CrashType::None));
    Config config = session(15, CrashType::GiantSeller);
    config.rules = strict_halt();
    Market crash(config);
    for (int tick = 0; tick < config.crash_tick; ++tick) {
        calm.step();
        crash.step();
        REQUIRE(calm.trade_hash() == crash.trade_hash());
    }
}

TEST_CASE("The crash button does exactly what a planned crash does") {
    for (const CrashType crash : all_crashes) {
        Market planned(session(16, crash));  // crashes at tick 500
        planned.run();

        Market pressed(session(16, CrashType::None));
        for (int tick = 0; tick < 500; ++tick) pressed.step();
        pressed.trigger_crash(crash);
        pressed.run();
        CHECK(pressed.trade_hash() == planned.trade_hash());
    }
}

TEST_CASE("Settings that make no sense are refused") {
    Config config;
    config.noise_pct = 50;  // now adds up to 105
    CHECK_THROWS_AS(Market(config), std::invalid_argument);
}

TEST_CASE("Market: same seed gives the same hash, a new seed does not") {
    const auto hash = [](std::uint64_t seed) {
        Market market(session(seed, CrashType::GiantSeller));
        market.run();
        return market.trade_hash();
    };
    CHECK(hash(1) == hash(1));
    CHECK(hash(1) != hash(2));
}

// The same numbers are in research/tests/test_engine.py. If the engine is meant
// to change, update both and say so in the commit.
TEST_CASE("Golden market hashes: identical in every build") {
    const std::uint64_t expected[] = {
        0xdf0db74c6eaf9d36ULL,
        0x57e0597cf530d1beULL,
        0x2071b298a8987bf9ULL,
        0x6ba6cb7eb6d90c36ULL,
        0x6eb84066fa6c11f5ULL,
    };
    for (std::size_t i = 0; i < std::size(all_crashes); ++i) {
        CAPTURE(i);
        Config config = session(2026, all_crashes[i]);
        config.halt_fear = HaltFear::Grows;
        config.rules = strict_halt();
        config.rules.ban_fall_bps = 600;
        Market market(config);
        market.run();
        CHECK(market.trade_hash() == expected[i]);
    }
}
