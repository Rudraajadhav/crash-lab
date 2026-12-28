#include "crashlab/market.hpp"

#include <algorithm>
#include <cstdlib>
#include <stdexcept>
#include <utility>

// Whole-number maths only. Fractions are written as "x * bps / 10,000", so
// every machine gets exactly the same answer.

namespace crashlab {

namespace {

constexpr int one = 10'000;  // 10,000 bps = 100%

// A whole number from low to high, both included.
int between(Rng& rng, int low, int high) {
    return low + static_cast<int>(rng.below(static_cast<std::uint64_t>(high - low + 1)));
}

// `price` moved up (or down) by `bps`, and never below 1.
Price shift(Price price, int bps) { return std::max<Price>(1, price * (one + bps) / one); }

}  // namespace

// ---------------------------------------------------------------- Setting up

Market::Market(const Config& config)
    : config_(config),
      setup_rng_(config.seed),
      last_price_(config.start_price),
      fair_value_(config.start_price) {
    if (config.traders < 10 || config.ticks < 1 || config.start_price < 1) {
        throw std::invalid_argument("need at least 10 traders, 1 tick and a positive price");
    }
    if (config.noise_pct < 0 || config.trend_pct < 0 || config.value_pct < 0 ||
        config.maker_pct < 0 || config.short_pct < 0 ||
        config.noise_pct + config.trend_pct + config.value_pct + config.maker_pct +
                config.short_pct != 100) {
        throw std::invalid_argument("trader percentages must add up to 100");
    }
    history_.reserve(static_cast<std::size_t>(std::min(config.ticks, 10'000)));
    create_traders();
}

void Market::create_traders() {
    const int n = config_.traders;
    Rng& rng = setup_rng_;
    Quantity crowd_shares = 0;

    for (int i = 0; i < n; ++i) {
        Trader t;
        const int place = static_cast<int>(static_cast<std::int64_t>(i) * 100 / n);  // 0 to 99
        const int trend_from = config_.noise_pct;
        const int value_from = trend_from + config_.trend_pct;
        const int maker_from = value_from + config_.value_pct;
        const int short_from = maker_from + config_.maker_pct;

        t.shares = between(rng, 50, 150);
        t.cash = config_.start_price * between(rng, 50, 150);
        t.patience = between(rng, 10, 40);
        t.lookback = between(rng, 10, 60);
        t.fear_threshold = between(rng, 2'000, 9'000);

        if (place < trend_from) {
            t.type = TraderType::Noise;
        } else if (place < value_from) {
            t.type = TraderType::Trend;
            t.max_short = 50;
        } else if (place < maker_from) {
            t.type = TraderType::Value;
            t.opinion_bps = between(rng, -500, 500);
            t.cash *= 2;
            t.fear_threshold = between(rng, 6'000, 12'000);  // above 10,000: never panics
        } else if (place < short_from) {
            t.type = TraderType::Maker;
            t.patience = 1;
            t.cash *= 5;
            t.shares *= 3;
            t.max_short = 200;
            t.fear_threshold = max_fear + 1;  // they leave when volatile instead
        } else {
            t.type = TraderType::Short;
            t.shares = 0;
            t.cash *= 2;
            t.max_short = 150;
            t.fear_threshold = max_fear + 1;  // a falling price is what they want
        }
        for (auto& neighbour : t.neighbours) {
            neighbour = static_cast<std::uint32_t>(rng.below(static_cast<std::uint64_t>(n)));
        }
        crowd_shares += t.shares;
        traders_.push_back(t);
    }

    // One extra trader with a huge position. They exist in every session but
    // only sell in the giant-seller crash.
    Trader giant;
    giant.type = TraderType::Giant;
    giant.shares = crowd_shares * config_.giant_shares_pct / 100;
    giant.fear_threshold = max_fear + 1;
    traders_.push_back(giant);

    for (std::size_t i = 0; i < traders_.size(); ++i) {
        order_of_play_.push_back(static_cast<TraderId>(i));
    }
    next_fear_.resize(traders_.size());
}

// ----------------------------------------------------------------- One tick

void Market::run() {
    while (tick_ < config_.ticks) step();
}

void Market::step() {
    if (tick_ >= config_.ticks) return;

    // Each tick gets random numbers from the seed and tick number alone, and
    // each trader gets their own. So the same seed gives every rule the same
    // luck, which makes it fair to compare rules in pairs.
    Rng tick_rng(config_.seed ^ (static_cast<std::uint64_t>(tick_ + 1) * 0xd1342543de82ef95ULL));
    const std::uint64_t trader_seed = tick_rng.next();

    // The crowd's mood takes a small random step, and drifts back to neutral.
    mood_ += between(tick_rng, -config_.mood_step, config_.mood_step) - mood_ / 50;

    // A different order every tick, so nobody is always first in the queue.
    for (std::size_t i = order_of_play_.size() - 1; i > 0; --i) {
        const auto j = static_cast<std::size_t>(tick_rng.below(i + 1));
        std::swap(order_of_play_[i], order_of_play_[j]);
    }

    if (config_.crash != CrashType::None && tick_ == config_.crash_tick) start_crash();

    const bool halted_at_start = halted();
    update_fear(halted_at_start);

    if (halted_at_start) {
        // Shocks wait while trading is halted. Without this, a giant seller
        // would run out of time during a halt and give up, and halts would
        // look good for the wrong reason. A rumour is about fear, so it only
        // dies down in a halt if we are assuming that fear does.
        if (tick_ < giant_until_) ++giant_until_;
        if (tick_ < makers_gone_until_) ++makers_gone_until_;
        if (rumour_active() && config_.halt_fear != HaltFear::Fades) ++rumour_until_;
    }

    if (!halted_at_start) {
        // After a halt the measuring window starts afresh. Otherwise the old
        // fall would set off another halt at once.
        rule_high_ = std::max(last_price_, highest_price(config_.rules.window, halt_until_));
        for (const TraderId id : order_of_play_) {
            Rng rng(trader_seed + id * 0xa0761d6478bd642fULL);
            act(id, rng);
            apply_rules();
            if (halted()) break;  // a halt stops trading immediately
        }
    }

    int panicking = 0;
    for (const Trader& t : traders_) panicking += t.fear > t.fear_threshold;
    history_.push_back(TickRecord{last_price_, fair_value_, book_.best_bid().value_or(0),
                                  book_.best_ask().value_or(0), panicking, halted(),
                                  ban_active()});
    if (!halted_at_start || config_.halt_clears_memory) memory_.push_back(last_price_);
    ++tick_;
}

void Market::trigger_crash(CrashType type) {
    config_.crash = type;
    config_.crash_tick = tick_;
}

void Market::start_crash() {
    switch (config_.crash) {
        case CrashType::None:
            break;
        case CrashType::GiantSeller:
            giant_until_ = tick_ + config_.giant_sell_ticks;
            break;
        case CrashType::Rumour: {
            rumour_until_ = tick_ + config_.rumour_ticks;
            // The first believers are a random group, fixed by the seed.
            Rng rng(config_.seed ^ 0x72756d6f7572ULL);
            for (Trader& t : traders_) {
                t.believes_rumour = between(rng, 1, 100) <= config_.rumour_pct;
            }
            break;
        }
        case CrashType::LiquidityVanishes:
            makers_gone_until_ = tick_ + config_.makers_gone_ticks;
            break;
        case CrashType::BadNews:
            fair_value_ = shift(fair_value_, -config_.bad_news_fall_bps);
            break;
    }
}

// --------------------------------------------------------------------- Fear

void Market::update_fear(bool halted) {
    if (halted && config_.halt_fear == HaltFear::Same) return;

    // How worried should a trader be, just from watching the price?
    int alarm = 0;
    if (!halted) {
        const Price high = std::max(last_price_, highest_remembered(config_.fear_window));
        const int fall_bps = static_cast<int>((high - last_price_) * one / high);
        alarm = std::max(0, fall_bps - config_.fear_ignore_bps) * config_.fear_gain_pct / 100;
    }

    // Work out everyone's new fear first, then switch over. Otherwise fear
    // would spread faster to traders later in the list.
    for (std::size_t i = 0; i < traders_.size(); ++i) {
        const Trader& t = traders_[i];
        int fear = t.fear;
        if (halted && config_.halt_fear == HaltFear::Grows) {
            fear += fear * config_.fear_halt_growth_permille / 1000;
        } else {
            fear -= (fear * config_.fear_fade_permille + 999) / 1000;  // round up, so it reaches 0
            fear += alarm;
        }
        if (!halted || config_.halt_fear == HaltFear::Grows) {
            int sum = 0;
            for (const auto neighbour : t.neighbours) sum += traders_[neighbour].fear;
            const int average = sum / neighbour_count;
            if (average > t.fear) fear += (average - t.fear) * config_.fear_spread_permille / 1000;
        }
        if (!halted && rumour_active() && t.believes_rumour) fear = max_fear;
        next_fear_[i] = std::clamp(fear, 0, max_fear);
    }
    for (std::size_t i = 0; i < traders_.size(); ++i) traders_[i].fear = next_fear_[i];
}

// ------------------------------------------------------ How each type trades

void Market::act(TraderId id, Rng& rng) {
    const Trader& t = traders_[id];
    if (t.type == TraderType::Giant) return act_giant(id);
    if (t.fear > t.fear_threshold) return panic(id, rng);
    if (rng.below(static_cast<std::uint64_t>(t.patience)) != 0) return;  // not this time

    // Everyone replaces their old order, so nobody has more than one per side.
    cancel_orders(id);
    switch (t.type) {
        case TraderType::Noise: return act_noise(id, rng);
        case TraderType::Trend: return act_trend(id, rng);
        case TraderType::Value: return act_value(id, rng);
        case TraderType::Maker: return act_maker(id);
        case TraderType::Short: return act_short(id, rng);
        case TraderType::Giant: return;
    }
}

// Random price near the last trade. Buys or sells at random too, but leaning
// slightly one way depending on the mood everyone shares.
void Market::act_noise(TraderId id, Rng& rng) {
    const bool buying = between(rng, 1, 1000) <= 500 + mood_;
    const Quantity quantity = between(rng, 1, 10);
    // Mostly patient prices, sometimes good enough to trade at once.
    const int offset = between(rng, -20, 150);
    if (buying) {
        buy(id, shift(last_price_, -offset), quantity);
    } else {
        sell(id, shift(last_price_, offset), quantity);
    }
}

// Buys what is rising, sells what is falling.
void Market::act_trend(TraderId id, Rng& rng) {
    const int change = price_change_bps(traders_[id].lookback);
    const Quantity quantity = between(rng, 1, 10);
    if (change > 100) buy(id, shift(last_price_, 30), quantity);
    if (change < -100) sell(id, shift(last_price_, -30), quantity);
}

// Buys when the price is below what they think it is worth, sells above.
void Market::act_value(TraderId id, Rng& rng) {
    const Price worth = shift(fair_value_, traders_[id].opinion_bps);
    const int margin = between(rng, 100, 800);
    const Quantity quantity = between(rng, 5, 20);
    if (last_price_ < worth) {
        buy(id, shift(worth, -margin), quantity);
    } else {
        sell(id, shift(worth, margin), quantity);
    }
}

// Offers to buy just below the price and sell just above it. Steps back when
// the price has been moving a lot.
void Market::act_maker(TraderId id) {
    const Trader& t = traders_[id];
    if (tick_ < makers_gone_until_) {
        // They sell what they hold, a slice at a time, and stop quoting.
        sell_at_any_price(id, std::min<Quantity>(config_.maker_exit_shares, std::max<Quantity>(0, t.shares)));
        return;
    }
    const int move = std::abs(price_change_bps(20));
    if (move > 300) return;
    const int half_gap = 10 + static_cast<int>(id % 20) + move / 4;
    buy(id, shift(last_price_, -half_gap), 30);
    if (t.shares > -t.max_short) sell(id, shift(last_price_, half_gap), 30);
}

// Sells borrowed shares when the price starts to fall, buys back when it turns.
void Market::act_short(TraderId id, Rng& rng) {
    const int change = price_change_bps(traders_[id].lookback);
    const Quantity quantity = between(rng, 5, 20);
    if (change < -100) {
        sell(id, shift(last_price_, -30), quantity);
    } else if (change > 0 && traders_[id].shares < 0) {
        buy(id, shift(last_price_, 30), std::min(quantity, -traders_[id].shares));
    }
}

// Dumps an equal slice each tick, at any price.
void Market::act_giant(TraderId id) {
    if (tick_ >= giant_until_) return;
    const Quantity slices_left = giant_until_ - tick_;
    sell_at_any_price(id, traders_[id].shares / slices_left);
}

// Take back any offer to buy, then sell at whatever price is on offer.
void Market::panic(TraderId id, Rng& rng) {
    cancel_orders(id);
    if (between(rng, 1, 100) > config_.panic_sell_pct) return;
    const Quantity held = traders_[id].shares;
    if (held > 0) sell_at_any_price(id, std::min<Quantity>(held, between(rng, 5, 20)));
}

// ------------------------------------------------------------ Sending orders

void Market::buy(TraderId id, Price limit, Quantity quantity) {
    Trader& t = traders_[id];
    // Nobody can spend cash they do not have.
    quantity = std::min(quantity, std::max<std::int64_t>(0, t.cash) / limit);
    if (quantity <= 0) return;
    ++orders_sent_;
    const SubmitResult result = book_.submit_limit(id, Side::Buy, limit, quantity);
    if (result.resting > 0) t.bid = result.id;
    settle(result);
}

void Market::sell(TraderId id, Price limit, Quantity quantity) {
    Trader& t = traders_[id];
    quantity = limit_sale(t, quantity);
    if (quantity <= 0) return;
    ++orders_sent_;
    const SubmitResult result = book_.submit_limit(id, Side::Sell, limit, quantity);
    if (result.resting > 0) {
        t.ask = result.id;
        t.ask_quantity = result.resting;
    }
    settle(result);
}

void Market::sell_at_any_price(TraderId id, Quantity quantity) {
    quantity = limit_sale(traders_[id], quantity);
    if (quantity <= 0) return;
    ++orders_sent_;
    settle(book_.submit_market(id, Side::Sell, quantity));
}

void Market::cancel_orders(TraderId id) {
    Trader& t = traders_[id];
    // cancel() simply returns false if the order has already been filled.
    if (t.bid != 0) book_.cancel(t.bid);
    if (t.ask != 0) book_.cancel(t.ask);
    t.bid = 0;
    t.ask = 0;
}

void Market::settle(const SubmitResult& result) {
    for (const Trade& trade : result.trades) {
        const bool taker_buys = trade.taker_side == Side::Buy;
        Trader& buyer = traders_[taker_buys ? trade.taker : trade.maker];
        Trader& seller = traders_[taker_buys ? trade.maker : trade.taker];
        const std::int64_t cost = trade.price * trade.quantity;
        buyer.cash -= cost;
        seller.cash += cost;
        buyer.shares += trade.quantity;
        seller.shares -= trade.quantity;
        last_price_ = trade.price;
        hash_.add(trade);
        ++trade_count_;
    }
}

Quantity Market::sellable(const Trader& trader) const {
    if (ban_active()) return std::max<Quantity>(0, trader.shares);
    return std::max<Quantity>(0, trader.shares + trader.max_short);
}

Quantity Market::limit_sale(const Trader& trader, Quantity quantity) {
    const Quantity without_ban = std::min(quantity, trader.shares + trader.max_short);
    const Quantity allowed = std::min(quantity, sellable(trader));
    if (allowed < without_ban) ++orders_blocked_;
    return allowed;
}

// ----------------------------------------------------------- The regulator

void Market::apply_rules() {
    const Rules& rules = config_.rules;
    const Price fall_bps = (rule_high_ - last_price_) * one / rule_high_;

    if (rules.ban_fall_bps > 0 && !ban_active() && fall_bps >= rules.ban_fall_bps) start_ban();

    if (rules.halt_fall_bps > 0 && halts_ < rules.max_halts && fall_bps >= rules.halt_fall_bps) {
        halt_until_ = tick_ + rules.halt_length;
        ++halts_;
    }
}

void Market::start_ban() {
    ban_until_ = tick_ + config_.rules.ban_length;
    // A sell order placed before the ban could still open a short position
    // when it fills, so cancel any that is bigger than the shares held.
    for (std::size_t i = 0; i < traders_.size(); ++i) {
        Trader& t = traders_[i];
        if (t.ask != 0 && t.ask_quantity > std::max<Quantity>(0, t.shares)) {
            if (book_.cancel(t.ask)) ++orders_blocked_;
            t.ask = 0;
        }
    }
}

// ----------------------------------------------------------- Looking back

// Highest end-of-tick price in the last `window` ticks, ignoring anything
// before tick `not_before`. Returns 0 if there is nothing to look at.
Price Market::highest_price(int window, int not_before) const {
    Price high = 0;
    for (int t = std::max({0, not_before, tick_ - window}); t < tick_; ++t) {
        high = std::max(high, history_[static_cast<std::size_t>(t)].price);
    }
    return high;
}

Price Market::highest_remembered(int window) const {
    const auto count = std::min(memory_.size(), static_cast<std::size_t>(window));
    Price high = 0;
    for (std::size_t i = memory_.size() - count; i < memory_.size(); ++i) {
        high = std::max(high, memory_[i]);
    }
    return high;
}

int Market::price_change_bps(int lookback) const {
    const auto back = static_cast<std::size_t>(lookback);
    if (memory_.size() < back) return 0;
    const Price before = memory_[memory_.size() - back];
    return static_cast<int>((last_price_ - before) * one / before);
}

}  // namespace crashlab
