#pragma once

#include <cstdint>

#include "crashlab/types.hpp"

namespace crashlab {

// Units used everywhere below:
//   bps    basis points: 100 bps = 1%
//   fear   0 (calm) to 10,000 (terrified)
//   ticks  steps of time. One tick is not one second or one day.

enum class CrashType : std::uint8_t { None, GiantSeller, Rumour, LiquidityVanishes, BadNews };

// What fear does while trading is halted. PRD section 5: the most important
// assumption in the project, so we test all three.
enum class HaltFear : std::uint8_t { Fades, Same, Grows };

// The rule a regulator sets. The default is "no rule".
struct Rules {
    bool halt_always = false;  // only for the "shut the market" test
    int halt_fall_bps = 0;  // halt after a fall this big; 0 = off
    int window = 50;        // the fall is measured over this many ticks
    int halt_length = 50;
    int max_halts = 1;
    bool ban_always = false;
    int ban_fall_bps = 0;  // ban short selling after a fall this big; 0 = off
    int ban_length = 200;
};

// Every number here is an assumption. See docs/ASSUMPTIONS.md.
struct Config {
    std::uint64_t seed = 1;
    int traders = 1000;
    int ticks = 2000;
    Price start_price = 10'000;  // so one price step is 1 bps of the start price

    // Share of each type, in percent. Must add up to 100.
    int noise_pct = 45;
    int trend_pct = 25;
    int value_pct = 20;
    int maker_pct = 5;
    int short_pct = 5;

    int mood_step = 40;  // how fast the shared mood of noise traders drifts

    CrashType crash = CrashType::None;
    int crash_tick = 500;
    int giant_shares_pct = 20;   // the giant holds this % of the crowd's shares
    int giant_sell_ticks = 40;   // and tries to sell it all over this many ticks
    int rumour_pct = 30;         // % of traders who believe the rumour first
    int rumour_ticks = 60;       // and stay terrified for this long
    int makers_gone_ticks = 100;  // how long market makers stay away
    int maker_exit_shares = 2;   // each sells this many per tick while leaving
    int bad_news_fall_bps = 1500;

    HaltFear halt_fear = HaltFear::Same;
    // If true, traders see the flat price during a halt and so forget the fall
    // that came before it. That makes halts look good, so it is off by default.
    bool halt_clears_memory = false;
    int fear_window = 20;        // traders notice falls over this many ticks
    int fear_ignore_bps = 150;   // and shrug off falls smaller than this
    int fear_gain_pct = 20;      // 20: a fall 100 bps beyond that adds 20 fear, per tick
    int fear_fade_permille = 40;  // share of fear lost each tick
    int panic_sell_pct = 5;       // chance that a panicking trader sells, per tick
    int fear_spread_permille = 30;  // how strongly neighbours pull fear up
    int fear_halt_growth_permille = 10;  // only used by HaltFear::Grows

    Rules rules;
};

}  // namespace crashlab
