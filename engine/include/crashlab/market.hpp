#pragma once

#include <array>
#include <cstdint>
#include <vector>

#include "crashlab/config.hpp"
#include "crashlab/order_book.hpp"
#include "crashlab/rng.hpp"
#include "crashlab/trade_hash.hpp"

namespace crashlab {

enum class TraderType : std::uint8_t { Noise, Trend, Value, Maker, Short, Giant };

constexpr int max_fear = 10'000;
constexpr int neighbour_count = 6;

struct Trader {
    TraderType type = TraderType::Noise;
    std::int64_t cash = 0;
    Quantity shares = 0;     // negative means short
    Quantity max_short = 0;  // how far below zero shares may go
    int patience = 1;        // acts about once every `patience` ticks
    int lookback = 1;        // how far back this trader looks at prices
    int opinion_bps = 0;     // value investors: how wrong their fair value is
    int fear = 0;
    int fear_threshold = max_fear;  // panics above this
    bool believes_rumour = false;
    OrderId bid = 0;                // waiting orders, 0 if none
    OrderId ask = 0;
    Quantity ask_quantity = 0;  // size of `ask` when it was placed
    std::array<std::uint32_t, neighbour_count> neighbours{};
};

// What we write down at the end of every tick.
struct TickRecord {
    Price price;  // last trade
    Price fair_value;
    Price best_bid;  // 0 if there are no buyers
    Price best_ask;  // 0 if there are no sellers
    int panicking;   // how many traders are past their fear threshold
    bool halted;
    bool ban_active;
};

class Market {
public:
    explicit Market(const Config& config);

    void step();  // advance one tick
    void run();   // run to the end of the session

    // Start a crash at the next tick, for the website's crash button. Gives
    // exactly the same result as setting crash and crash_tick in the config.
    void trigger_crash(CrashType type);

    int tick() const { return tick_; }
    const std::vector<Trader>& traders() const { return traders_; }
    const std::vector<TickRecord>& history() const { return history_; }
    const OrderBook& book() const { return book_; }
    std::uint64_t trade_hash() const { return hash_.value(); }
    std::int64_t trade_count() const { return trade_count_; }
    std::int64_t orders_sent() const { return orders_sent_; }
    std::int64_t orders_blocked() const { return orders_blocked_; }  // by the ban
    int halts() const { return halts_; }

private:
    void create_traders();
    void start_crash();
    void update_fear(bool halted);

    void act(TraderId id, Rng& rng);
    void act_noise(TraderId id, Rng& rng);
    void act_trend(TraderId id, Rng& rng);
    void act_value(TraderId id, Rng& rng);
    void act_maker(TraderId id);
    void act_short(TraderId id, Rng& rng);
    void act_giant(TraderId id);
    void panic(TraderId id, Rng& rng);

    void buy(TraderId id, Price limit, Quantity quantity);
    void sell(TraderId id, Price limit, Quantity quantity);
    void sell_at_any_price(TraderId id, Quantity quantity);
    void cancel_orders(TraderId id);
    void settle(const SubmitResult& result);

    // The most this trader may sell now, given shares held and any ban.
    Quantity sellable(const Trader& trader) const;
    Quantity limit_sale(const Trader& trader, Quantity quantity);

    void apply_rules();
    void start_ban();
    bool rumour_active() const { return tick_ < rumour_until_; }
    bool ban_active() const { return config_.rules.ban_always || tick_ < ban_until_; }

    bool halted() const { return config_.rules.halt_always || tick_ < halt_until_; }
    Price highest_price(int window, int not_before) const;
    Price highest_remembered(int window) const;
    int price_change_bps(int lookback) const;

    Config config_;
    OrderBook book_;
    std::vector<Trader> traders_;
    std::vector<TraderId> order_of_play_;
    std::vector<int> next_fear_;
    std::vector<TickRecord> history_;
    std::vector<Price> memory_;  // the prices traders look back on
    TradeHash hash_;
    Rng setup_rng_;

    int tick_ = 0;
    Price last_price_;
    Price fair_value_;
    Price rule_high_ = 0;     // highest price in the rule's window
    int halt_until_ = 0;      // trading is halted while tick_ < halt_until_
    int halts_ = 0;
    int ban_until_ = 0;
    int makers_gone_until_ = 0;
    int giant_until_ = 0;
    int rumour_until_ = 0;
    int mood_ = 0;  // above 0, noise traders buy more than they sell
    std::int64_t trade_count_ = 0;
    std::int64_t orders_sent_ = 0;
    std::int64_t orders_blocked_ = 0;
};

}  // namespace crashlab
