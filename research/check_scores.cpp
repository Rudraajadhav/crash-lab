// A second opinion on results.json. It works out a rule's score with its own
// code, written from PRD section 6, and shares only the market with the rest.
//
// Build, from the project folder:
//   clang++ -std=c++20 -O3 -ffp-contract=off -Iengine/include
//     research/check_scores.cpp engine/src/market.cpp engine/src/order_book.cpp
//     -o build/check_scores
// Run, using the numbers from a rule in results.json (0 = off):
//   build/check_scores FEAR HALT_FALL WINDOW HALT_LENGTH MAX_HALTS BAN_FALL BAN_LENGTH
//   FEAR is 0 for fades, 1 for same, 2 for grows.

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

#include "crashlab/market.hpp"

using namespace crashlab;

namespace {

constexpr int kinds = 5;  // calm and four crashes
constexpr int per_kind = 200;

long below_fair(const TickRecord& r) {
    return static_cast<long>((r.fair_value - r.price) * 10'000 / r.fair_value);
}

double session_cost(const Market& market) {
    const auto& h = market.history();
    const std::size_t n = h.size();

    std::size_t low = 0;
    for (std::size_t t = 1; t < n; ++t) {
        if (below_fair(h[t]) > below_fair(h[low])) low = t;
    }
    const long overshoot = std::max(0L, below_fair(h[low]));

    int recovery = 0;
    if (overshoot >= 200) {
        for (std::size_t t = low; t < n && 2 * below_fair(h[t]) > overshoot; ++t) ++recovery;
    }
    for (std::size_t t = 1; t < n; ++t) {
        if (h[t].fair_value >= h[t - 1].fair_value) continue;
        for (; t < n && below_fair(h[t]) < -200; ++t) ++recovery;
        break;
    }

    long spread = 0;  // in hundredths of a bps
    int halted = 0;
    for (const TickRecord& r : h) {
        const bool can_trade = !r.halted && r.best_bid > 0 && r.best_ask > 0;
        const long gap = can_trade ? static_cast<long>((r.best_ask - r.best_bid) * 1'000'000 / r.price) : 20'000;
        spread += std::min(gap, 20'000L);
        halted += r.halted;
    }
    spread /= static_cast<long>(n);

    const auto blocked = static_cast<double>(market.orders_blocked());
    const double wanted = blocked + static_cast<double>(market.orders_sent());
    return 0.5 * static_cast<double>(overshoot) / 1745 + 0.25 * recovery / 26.0 +
           0.25 * static_cast<double>(spread) / 1475 + static_cast<double>(halted) / static_cast<double>(n) +
           (wanted > 0 ? blocked / wanted : 0);
}

std::vector<double> costs(const Rules& rules, HaltFear fear) {
    std::vector<double> result;
    for (int i = 0; i < per_kind; ++i) {
        for (int kind = 0; kind < kinds; ++kind) {
            Config config;
            config.seed = 300'000 + static_cast<std::uint64_t>(i * kinds + kind);  // the test crashes
            config.crash = static_cast<CrashType>(kind);
            config.halt_fear = fear;
            config.rules = rules;
            Market market(config);
            market.run();
            result.push_back(session_cost(market));
        }
    }
    return result;
}

}  // namespace

int main(int argc, char** argv) {
    if (argc != 8) {
        std::puts("Needs 7 numbers. See the top of check_scores.cpp.");
        return 1;
    }
    const auto fear = static_cast<HaltFear>(std::atoi(argv[1]));
    Rules rules;
    rules.halt_fall_bps = std::atoi(argv[2]);
    rules.window = std::atoi(argv[3]);
    rules.halt_length = std::atoi(argv[4]);
    rules.max_halts = std::atoi(argv[5]);
    rules.ban_fall_bps = std::atoi(argv[6]);
    rules.ban_length = std::atoi(argv[7]);
    // An unused control still has to be a legal value.
    if (rules.halt_length == 0) rules.halt_length = Rules{}.halt_length;
    if (rules.max_halts == 0) rules.max_halts = Rules{}.max_halts;
    if (rules.ban_length == 0) rules.ban_length = Rules{}.ban_length;

    const auto with_rule = costs(rules, fear);
    const auto without = costs(Rules{}, fear);
    double a = 0;
    double b = 0;
    for (std::size_t i = 0; i < with_rule.size(); ++i) {
        a += with_rule[i];
        b += without[i];
    }
    const double score = 100 * (1 - a / b);

    // A 95% interval from a formula (the delta method), not from redrawing.
    double variance = 0;
    for (std::size_t kind = 0; kind < kinds; ++kind) {
        double mean = 0;
        double squares = 0;
        const auto gap = [&](std::size_t i) { return with_rule[i] - a / b * without[i]; };
        for (std::size_t i = kind; i < with_rule.size(); i += kinds) mean += gap(i) / per_kind;
        for (std::size_t i = kind; i < with_rule.size(); i += kinds) squares += (gap(i) - mean) * (gap(i) - mean);
        variance += squares / (per_kind - 1) * per_kind;
    }
    const double error = 1.96 * 100 * std::sqrt(variance) / b;
    std::printf("score %.2f, 95%% interval %.2f to %.2f\n", score, score - error, score + error);
}
