// Fires many random orders at the book and checks it after every one.
//
// SlowBook is a second order book written the most obvious way: one unsorted
// list, searched from start to end. It is far too slow for the simulator but
// easy to trust, so any disagreement between the two points to a bug.

#include <catch2/catch_test_macros.hpp>

#include <algorithm>
#include <optional>
#include <vector>

#include "crashlab/order_book.hpp"
#include "crashlab/rng.hpp"
#include "crashlab/trade_hash.hpp"

using namespace crashlab;

namespace {

class SlowBook {
public:
    std::vector<Trade> submit(OrderId id, TraderId trader, Side side, std::optional<Price> limit,
                              Quantity quantity) {
        std::vector<Trade> trades;
        while (quantity > 0) {
            const int best = find_best(opposite(side));
            if (best < 0) break;
            Waiting& maker = orders_[static_cast<std::size_t>(best)];
            if (limit && side == Side::Buy && maker.price > *limit) break;
            if (limit && side == Side::Sell && maker.price < *limit) break;
            if (maker.trader == trader) {
                self_cancelled += maker.quantity;
                orders_.erase(orders_.begin() + best);
                continue;
            }
            const Quantity traded = std::min(quantity, maker.quantity);
            trades.push_back({maker.id, id, maker.trader, trader, side, maker.price, traded});
            quantity -= traded;
            maker.quantity -= traded;
            if (maker.quantity == 0) orders_.erase(orders_.begin() + best);
        }
        if (limit && quantity > 0) orders_.push_back({id, trader, side, *limit, quantity});
        return trades;
    }

    // Returns the quantity removed, or 0 if the order is not waiting.
    Quantity cancel(OrderId id) {
        for (std::size_t i = 0; i < orders_.size(); ++i) {
            if (orders_[i].id == id) {
                const Quantity removed = orders_[i].quantity;
                orders_.erase(orders_.begin() + static_cast<std::ptrdiff_t>(i));
                return removed;
            }
        }
        return 0;
    }

    std::optional<Price> best(Side side) const {
        const int index = find_best(side);
        if (index < 0) return std::nullopt;
        return orders_[static_cast<std::size_t>(index)].price;
    }

    std::size_t order_count() const { return orders_.size(); }

    Quantity self_cancelled = 0;

private:
    struct Waiting {
        OrderId id;
        TraderId trader;
        Side side;
        Price price;
        Quantity quantity;
    };

    static Side opposite(Side side) { return side == Side::Buy ? Side::Sell : Side::Buy; }

    // New orders are added at the end, so the first match is also the oldest.
    int find_best(Side side) const {
        int best = -1;
        for (int i = 0; i < static_cast<int>(orders_.size()); ++i) {
            const Waiting& order = orders_[static_cast<std::size_t>(i)];
            if (order.side != side) continue;
            if (best < 0) {
                best = i;
                continue;
            }
            const Price best_price = orders_[static_cast<std::size_t>(best)].price;
            if (side == Side::Buy ? order.price > best_price : order.price < best_price) best = i;
        }
        return best;
    }

    std::vector<Waiting> orders_;
};

struct RunSummary {
    std::uint64_t hash = 0;
    std::size_t trades = 0;
    std::size_t cancels = 0;
    std::size_t failed_cancels = 0;
    Quantity self_cancelled = 0;
};

constexpr Price lowest_price = 90;
constexpr Price price_range = 21;  // 90 to 110

RunSummary run(std::uint64_t seed, int steps) {
    Rng rng(seed);
    OrderBook book;
    SlowBook slow;
    TradeHash hash;
    RunSummary summary;

    Quantity submitted = 0, traded = 0, cancelled = 0, dropped = 0;
    OrderId last_id = 0;

    for (int step = 0; step < steps; ++step) {
        const auto action = rng.below(100);
        if (action < 25 && last_id > 0) {
            // Half the time pick a recent order, which is probably still waiting.
            // Otherwise pick any order ever, which is probably long gone.
            const std::uint64_t recent = std::min<std::uint64_t>(last_id, 20);
            const OrderId id =
                rng.below(2) == 0 ? last_id - rng.below(recent) : 1 + rng.below(last_id);
            const Quantity removed = slow.cancel(id);
            REQUIRE(book.cancel(id) == (removed > 0));
            cancelled += removed;
            (removed > 0 ? summary.cancels : summary.failed_cancels) += 1;
        } else {
            const bool is_market = action >= 85;
            const auto trader = static_cast<TraderId>(rng.below(8));
            const Side side = rng.below(2) == 0 ? Side::Buy : Side::Sell;
            const auto quantity = static_cast<Quantity>(1 + rng.below(20));
            std::optional<Price> limit;
            if (!is_market) limit = lowest_price + static_cast<Price>(rng.below(price_range));

            const SubmitResult result = is_market
                                            ? book.submit_market(trader, side, quantity)
                                            : book.submit_limit(trader, side, *limit, quantity);
            REQUIRE(result.accepted);
            last_id = result.id;
            REQUIRE(result.trades == slow.submit(result.id, trader, side, limit, quantity));

            submitted += quantity;
            for (const Trade& trade : result.trades) {
                REQUIRE(trade.maker != trade.taker);
                traded += trade.quantity;
                hash.add(trade);
            }
            summary.trades += result.trades.size();
            if (is_market) dropped += quantity - result.filled;
        }

        // The buyers' best price must stay strictly below the sellers'.
        const auto bid = book.best_bid();
        const auto ask = book.best_ask();
        if (bid && ask) REQUIRE(*bid < *ask);
        REQUIRE(bid == slow.best(Side::Buy));
        REQUIRE(ask == slow.best(Side::Sell));
        REQUIRE(book.order_count() == slow.order_count());

        // Nothing lost or created. Each trade uses up quantity from two orders.
        Quantity waiting = 0;
        for (Price p = lowest_price; p < lowest_price + price_range; ++p) {
            waiting += book.quantity_at(Side::Buy, p) + book.quantity_at(Side::Sell, p);
        }
        REQUIRE(submitted == 2 * traded + cancelled + slow.self_cancelled + dropped + waiting);
    }
    summary.hash = hash.value();
    summary.self_cancelled = slow.self_cancelled;
    return summary;
}

}  // namespace

TEST_CASE("Random orders: the book matches a simple reference book at every step") {
    for (std::uint64_t seed = 1; seed <= 20; ++seed) {
        CAPTURE(seed);
        const RunSummary summary = run(seed, 5000);
        // Make sure the test really exercised the interesting paths.
        CHECK(summary.trades > 100);
        CHECK(summary.cancels > 100);
        CHECK(summary.failed_cancels > 100);
        CHECK(summary.self_cancelled > 0);
    }
}

TEST_CASE("Same seed, same trade-log hash") {
    CHECK(run(7, 5000).hash == run(7, 5000).hash);
    CHECK(run(7, 5000).hash != run(8, 5000).hash);
}

TEST_CASE("Golden hash: this exact number must appear on every machine") {
    // Only change this if the engine was meant to change, and say so in the commit.
    CHECK(run(2026, 5000).hash == 0x938d2ba19dec226dULL);
}
