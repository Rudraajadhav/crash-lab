// Lets the website use the C++ engine. Each step fills a few flat arrays that
// JavaScript copies out, which is much faster than passing 10,000 objects.

#include <emscripten/bind.h>
#include <emscripten/val.h>

#include <cstdint>
#include <string>
#include <vector>

#include "crashlab/market.hpp"

using namespace crashlab;
using emscripten::typed_memory_view;
using emscripten::val;

namespace {

class BrowserMarket {
public:
    // crash_tick < 0 means no crash is planned.
    BrowserMarket(int seed, int traders, int giant_shares_pct, int giant_sell_ticks, int crash_tick)
        : market_(make_config(seed, traders, giant_shares_pct, giant_sell_ticks, crash_tick)) {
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
    std::string trade_hash() const { return std::to_string(market_.trade_hash()); }

private:
    static Config make_config(int seed, int traders, int giant_shares_pct, int giant_sell_ticks, int crash_tick) {
        Config config;
        config.seed = static_cast<std::uint64_t>(seed);
        config.traders = traders;
        config.giant_shares_pct = giant_shares_pct;
        config.giant_sell_ticks = giant_sell_ticks;
        config.ticks = 1'000'000;  // the landing page never runs out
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

}  // namespace

EMSCRIPTEN_BINDINGS(crashlab) {
    emscripten::class_<BrowserMarket>("BrowserMarket")
        .constructor<int, int, int, int, int>()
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
        .function("tradeHash", &BrowserMarket::trade_hash);
}
