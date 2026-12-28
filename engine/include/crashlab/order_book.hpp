#pragma once

#include <cstddef>
#include <functional>
#include <list>
#include <map>
#include <optional>
#include <unordered_map>
#include <vector>

#include "crashlab/types.hpp"

namespace crashlab {

// What happened to an order we submitted.
struct SubmitResult {
    bool accepted = false;     // false if the price or quantity was not positive
    OrderId id = 0;            // 0 if rejected
    Quantity filled = 0;       // how much traded immediately
    Quantity resting = 0;      // how much is now waiting in the book
    std::vector<Trade> trades;
    // Older orders removed because the trader would have traded with themself.
    std::vector<OrderId> self_cancelled;
};

// A limit order book with price-time priority:
// the best price trades first, and at the same price the oldest order does.
class OrderBook {
public:
    OrderBook() = default;
    // locations_ holds iterators into this book's own lists, so a copied book
    // would point into the original. Copying is therefore switched off.
    OrderBook(const OrderBook&) = delete;
    OrderBook& operator=(const OrderBook&) = delete;

    // Trade at `limit` or better. Whatever is left waits in the book.
    SubmitResult submit_limit(TraderId trader, Side side, Price limit, Quantity quantity);

    // Trade at any price. Whatever is left is dropped, not left waiting.
    SubmitResult submit_market(TraderId trader, Side side, Quantity quantity);

    // Returns false if the order is unknown, already filled or already cancelled.
    bool cancel(OrderId id);

    std::optional<Price> best_bid() const;  // highest price a buyer offers
    std::optional<Price> best_ask() const;  // lowest price a seller accepts
    Quantity quantity_at(Side side, Price price) const;
    // Visits every waiting order on one side: best price first, oldest first.
    // Calls visit(price, trader, quantity).
    template <typename Visit>
    void for_each_waiting(Side side, Visit visit) const {
        const auto walk = [&](const auto& levels) {
            for (const auto& [price, queue] : levels) {
                for (const Order& order : queue) visit(price, order.trader, order.quantity);
            }
        };
        if (side == Side::Buy) {
            walk(bids_);
        } else {
            walk(asks_);
        }
    }

    std::size_t order_count() const { return locations_.size(); }

private:
    struct Order {
        OrderId id;
        TraderId trader;
        Quantity quantity;
    };
    using Queue = std::list<Order>;  // front = oldest

    // Both maps are sorted so that begin() is the best price.
    using Bids = std::map<Price, Queue, std::greater<Price>>;
    using Asks = std::map<Price, Queue, std::less<Price>>;

    // Where to find a waiting order, so cancel() needs no search.
    struct Location {
        Side side;
        Price price;
        Queue::iterator position;
    };

    // Trades against `levels`, best price first, until the order is filled or
    // the next price is worse than `limit`. No limit means a market order.
    // Returns the quantity left over.
    template <typename Levels>
    Quantity match(Levels& levels, TraderId trader, Side side, std::optional<Price> limit,
                   Quantity quantity, SubmitResult& result);

    Bids bids_;
    Asks asks_;
    // Only ever looked up by id. Never loop over it: its order can differ
    // between machines, which would break determinism.
    std::unordered_map<OrderId, Location> locations_;
    OrderId next_id_ = 1;
};

}  // namespace crashlab
