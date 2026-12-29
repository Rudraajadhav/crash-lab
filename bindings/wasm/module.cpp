// Lets the website use the C++ engine. Each step fills a few flat arrays that
// JavaScript copies out, which is much faster than passing 10,000 objects.

#include <emscripten/bind.h>
#include <emscripten/val.h>

#include <cstdint>
#include <deque>
#include <string>
#include <utility>
#include <vector>

#include "crashlab/market.hpp"
#include "crashlab/metrics.hpp"
#include "crashlab/score.hpp"

using namespace crashlab;
using emscripten::typed_memory_view;
using emscripten::val;

namespace {

class BrowserMarket {
public:
    // crash_tick < 0 means no crash is planned.
    BrowserMarket(int seed, int traders, int giant_shares_pct, int giant_sell_ticks, int crash_tick, Rules rules)
        : market_(make_config(seed, traders, giant_shares_pct, giant_sell_ticks, crash_tick, rules)) {
        // Every trader is one figure on screen. Market makers wait on both
        // sides at once, so each gets a second figure for their sell order.
        const auto& all = market_.traders();
        second_figure_.resize(all.size(), 0);
        figures_ = static_cast<std::uint32_t>(all.size());
        for (std::size_t i = 0; i < all.size(); ++i) {
            if (all[i].type == TraderType::Maker) second_figure_[i] = figures_++;
        }
        panicking_.resize(all.size());
    }

    void step() { market_.step(); }
    void crash() { market_.trigger_crash(CrashType::GiantSeller); }

    // Writes down who is waiting where. Call before reading the arrays below.
    void look() {
        waiting_.clear();
        prices_.clear();
        const Price price = market_.history().back().price;
        const Price near = price - price / 50;  // within 2%
        buyers_near_ = 0;
        const auto add = [&](Price at, std::uint32_t figure) {
            waiting_.push_back(figure);
            prices_.push_back(static_cast<std::int32_t>(at));
        };
        market_.book().for_each_waiting(Side::Sell, [&](Price at, TraderId id, Quantity) {
            add(at, second_figure_[id] != 0 ? second_figure_[id] : id);
        });
        sellers_ = static_cast<int>(waiting_.size());
        market_.book().for_each_waiting(Side::Buy, [&](Price at, TraderId id, Quantity quantity) {
            add(at, id);
            if (at >= near) buyers_near_ += static_cast<int>(quantity);
        });
        const auto& all = market_.traders();
        for (std::size_t i = 0; i < all.size(); ++i) panicking_[i] = all[i].fear > all[i].fear_threshold;
    }

    // These views point into WebAssembly memory. Copy them straight away.
    val waiting() const { return val(typed_memory_view(waiting_.size(), waiting_.data())); }
    val prices() const { return val(typed_memory_view(prices_.size(), prices_.data())); }
    val panicking() const { return val(typed_memory_view(panicking_.size(), panicking_.data())); }

    int sellers() const { return sellers_; }  // the first `sellers` entries are sellers
    int figures() const { return static_cast<int>(figures_); }
    int buyers_near() const { return buyers_near_; }  // shares wanted within 2% of the price
    int tick() const { return market_.tick(); }
    int price() const { return static_cast<int>(market_.history().back().price); }
    int panicking_count() const { return market_.history().back().panicking; }
    bool halted() const { return market_.history().back().halted; }
    bool ban_active() const { return market_.history().back().ban_active; }
    std::string trade_hash() const { return std::to_string(market_.trade_hash()); }

private:
    static Config make_config(int seed, int traders, int giant_shares_pct, int giant_sell_ticks, int crash_tick,
                              Rules rules) {
        Config config;
        config.seed = static_cast<std::uint64_t>(seed);
        config.traders = traders;
        config.giant_shares_pct = giant_shares_pct;
        config.giant_sell_ticks = giant_sell_ticks;
        config.ticks = 1'000'000;  // the landing page never runs out
        config.rules = rules;
        if (crash_tick >= 0) {
            config.crash = CrashType::GiantSeller;
            config.crash_tick = crash_tick;
        }
        return config;
    }

    Market market_;
    std::uint32_t figures_ = 0;
    std::vector<std::uint32_t> second_figure_;
    std::vector<std::uint32_t> waiting_;
    std::vector<std::int32_t> prices_;
    std::vector<std::uint8_t> panicking_;
    int sellers_ = 0;
    int buyers_near_ = 0;
};

// One whole session with exactly the experiments' settings (1,000 traders,
// 2,000 ticks), scored with the frozen score. Used for the crash tests.
class Trial {
public:
    // `crash` and `halt_fear` are the positions in CrashType and HaltFear.
    Trial(int seed, int crash, int halt_fear, Rules rules) {
        Config config;
        config.seed = static_cast<std::uint64_t>(seed);
        config.crash = static_cast<CrashType>(crash);
        config.halt_fear = static_cast<HaltFear>(halt_fear);
        config.rules = rules;
        Market market(config);
        market.run();
        for (const TickRecord& r : market.history()) {
            prices_.push_back(static_cast<std::int32_t>(r.price));
            fair_.push_back(static_cast<std::int32_t>(r.fair_value));
            halted_.push_back(r.halted);
            banned_.push_back(r.ban_active);
        }
        metrics_ = measure(market);
        hash_ = market.trade_hash();
    }

    val prices() const { return val(typed_memory_view(prices_.size(), prices_.data())); }
    val fair() const { return val(typed_memory_view(fair_.size(), fair_.data())); }
    val halted() const { return val(typed_memory_view(halted_.size(), halted_.data())); }
    val banned() const { return val(typed_memory_view(banned_.size(), banned_.data())); }

    int overshoot_bps() const { return metrics_.overshoot_bps; }
    int recovery_ticks() const { return metrics_.recovery_ticks; }
    int halted_ticks() const { return metrics_.halted_ticks; }
    int orders_blocked() const { return static_cast<int>(metrics_.orders_blocked); }
    double cost() const { return score::cost(metrics_); }
    std::string trade_hash() const { return std::to_string(hash_); }

    // How much of the cost comes from each measure, so the site can say why a
    // rule won or lost. Each one is the cost of a session with only that measure.
    double fall_cost() const { return only([](auto& m, auto& all) { m.overshoot_bps = all.overshoot_bps; }); }
    double recovery_cost() const { return only([](auto& m, auto& all) { m.recovery_ticks = all.recovery_ticks; }); }
    double difficulty_cost() const { return only([](auto& m, auto& all) { m.spread_bps_x100 = all.spread_bps_x100; }); }
    double interference_cost() const {
        return only([](auto& m, auto& all) {
            m.halted_ticks = all.halted_ticks;
            m.orders_blocked = all.orders_blocked;
            m.orders_sent = all.orders_sent;
        });
    }

private:
    template <typename Copy>
    double only(Copy copy) const {
        SessionMetrics m;
        m.ticks = metrics_.ticks;
        copy(m, metrics_);
        return score::cost(m);
    }

    std::vector<std::int32_t> prices_;
    std::vector<std::int32_t> fair_;
    std::vector<std::uint8_t> halted_;
    std::vector<std::uint8_t> banned_;
    SessionMetrics metrics_;
    std::uint64_t hash_ = 0;
};

// 1,000 traders seen by type, for the Method page. The experiments' settings,
// except that visitors can swap noise traders for trend followers.
class CrowdMarket {
public:
    static constexpr int memory = 10;  // "bought" and "sold" mean in the last 10 ticks

    CrowdMarket(int seed, int trend_pct) : market_(make_config(seed, trend_pct)) {
        // The giant seller comes last and is not one of the crowd.
        const auto& all = market_.traders();
        for (std::size_t i = 0; i + 1 < all.size(); ++i) types_.push_back(static_cast<std::uint8_t>(all[i].type));
        doing_.resize(types_.size());
        remember();
    }

    void step() {
        market_.step();
        remember();
        const auto& all = market_.traders();
        for (std::size_t i = 0; i < doing_.size(); ++i) {
            const Quantity change = all[i].shares - held_.front()[i];
            doing_[i] = change > 0 ? 1 : change < 0 ? 2 : 0;
            if (all[i].fear > all[i].fear_threshold) doing_[i] += 4;
        }
    }

    void crash() { market_.trigger_crash(CrashType::GiantSeller); }

    // Views into WebAssembly memory, one entry per trader. Copy them straight away.
    val types() const { return val(typed_memory_view(types_.size(), types_.data())); }
    // 1 = holds more shares than 10 ticks ago, 2 = holds fewer, plus 4 if panicking.
    val doing() const { return val(typed_memory_view(doing_.size(), doing_.data())); }

    int price() const { return static_cast<int>(market_.history().back().price); }
    std::string trade_hash() const { return std::to_string(market_.trade_hash()); }

private:
    static Config make_config(int seed, int trend_pct) {
        Config config;
        config.seed = static_cast<std::uint64_t>(seed);
        config.ticks = 1'000'000;  // runs for as long as the page is open
        config.noise_pct += config.trend_pct - trend_pct;
        config.trend_pct = trend_pct;
        return config;
    }

    // Writes down what everyone holds now, and forgets the oldest note.
    void remember() {
        std::vector<Quantity> now;
        for (std::size_t i = 0; i < types_.size(); ++i) now.push_back(market_.traders()[i].shares);
        held_.push_back(std::move(now));
        if (held_.size() > memory + 1) held_.pop_front();
    }

    Market market_;
    std::vector<std::uint8_t> types_;
    std::vector<std::uint8_t> doing_;
    std::deque<std::vector<Quantity>> held_;
};

}  // namespace

EMSCRIPTEN_BINDINGS(crashlab) {
    emscripten::value_object<Rules>("Rules")
        .field("haltFallBps", &Rules::halt_fall_bps)
        .field("window", &Rules::window)
        .field("haltLength", &Rules::halt_length)
        .field("maxHalts", &Rules::max_halts)
        .field("banAlways", &Rules::ban_always)
        .field("banFallBps", &Rules::ban_fall_bps)
        .field("banLength", &Rules::ban_length);

    emscripten::class_<Trial>("Trial")
        .constructor<int, int, int, Rules>()
        .function("prices", &Trial::prices)
        .function("fair", &Trial::fair)
        .function("halted", &Trial::halted)
        .function("banned", &Trial::banned)
        .function("overshootBps", &Trial::overshoot_bps)
        .function("recoveryTicks", &Trial::recovery_ticks)
        .function("haltedTicks", &Trial::halted_ticks)
        .function("ordersBlocked", &Trial::orders_blocked)
        .function("cost", &Trial::cost)
        .function("fallCost", &Trial::fall_cost)
        .function("recoveryCost", &Trial::recovery_cost)
        .function("difficultyCost", &Trial::difficulty_cost)
        .function("interferenceCost", &Trial::interference_cost)
        .function("tradeHash", &Trial::trade_hash);

    emscripten::class_<CrowdMarket>("CrowdMarket")
        .constructor<int, int>()
        .function("step", &CrowdMarket::step)
        .function("crash", &CrowdMarket::crash)
        .function("types", &CrowdMarket::types)
        .function("doing", &CrowdMarket::doing)
        .function("price", &CrowdMarket::price)
        .function("tradeHash", &CrowdMarket::trade_hash);

    emscripten::class_<BrowserMarket>("BrowserMarket")
        .constructor<int, int, int, int, int, Rules>()
        .function("step", &BrowserMarket::step)
        .function("crash", &BrowserMarket::crash)
        .function("look", &BrowserMarket::look)
        .function("waiting", &BrowserMarket::waiting)
        .function("prices", &BrowserMarket::prices)
        .function("panicking", &BrowserMarket::panicking)
        .function("sellers", &BrowserMarket::sellers)
        .function("figures", &BrowserMarket::figures)
        .function("buyersNear", &BrowserMarket::buyers_near)
        .function("tick", &BrowserMarket::tick)
        .function("price", &BrowserMarket::price)
        .function("panickingCount", &BrowserMarket::panicking_count)
        .function("halted", &BrowserMarket::halted)
        .function("banActive", &BrowserMarket::ban_active)
        .function("tradeHash", &BrowserMarket::trade_hash);
}
