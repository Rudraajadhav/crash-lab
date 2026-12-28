#include "crashlab/order_book.hpp"

#include <algorithm>
#include <iterator>

namespace crashlab {

template <typename Levels>
Quantity OrderBook::match(Levels& levels, TraderId trader, Side side, std::optional<Price> limit,
                          Quantity quantity, SubmitResult& result) {
    while (quantity > 0 && !levels.empty()) {
        const auto level = levels.begin();  // best price
        const Price price = level->first;
        Queue& queue = level->second;

        if (limit) {
            const bool too_expensive = side == Side::Buy && price > *limit;
            const bool too_cheap = side == Side::Sell && price < *limit;
            if (too_expensive || too_cheap) break;
        }

        Order& maker = queue.front();  // oldest order at this price

        if (maker.trader == trader) {
            // Never let a trader trade with themself: drop their older order.
            result.self_cancelled.push_back(maker.id);
            locations_.erase(maker.id);
            queue.pop_front();
        } else {
            const Quantity traded = std::min(quantity, maker.quantity);
            // The waiting order set the price, so that is the trade price.
            result.trades.push_back(
                Trade{maker.id, result.id, maker.trader, trader, side, price, traded});
            quantity -= traded;
            maker.quantity -= traded;
            if (maker.quantity == 0) {
                locations_.erase(maker.id);
                queue.pop_front();
            }
        }

        if (queue.empty()) levels.erase(level);
    }
    return quantity;
}

SubmitResult OrderBook::submit_limit(TraderId trader, Side side, Price limit, Quantity quantity) {
    SubmitResult result;
    if (limit <= 0 || quantity <= 0) return result;
    result.accepted = true;
    result.id = next_id_++;

    // A buyer trades with sellers, and a seller trades with buyers.
    const Quantity left = side == Side::Buy
                              ? match(asks_, trader, side, limit, quantity, result)
                              : match(bids_, trader, side, limit, quantity, result);
    result.filled = quantity - left;
    result.resting = left;

    if (left > 0) {
        Queue& queue = side == Side::Buy ? bids_[limit] : asks_[limit];
        queue.push_back(Order{result.id, trader, left});  // back of the queue
        locations_.emplace(result.id, Location{side, limit, std::prev(queue.end())});
    }
    return result;
}

SubmitResult OrderBook::submit_market(TraderId trader, Side side, Quantity quantity) {
    SubmitResult result;
    if (quantity <= 0) return result;
    result.accepted = true;
    result.id = next_id_++;

    const Quantity left = side == Side::Buy
                              ? match(asks_, trader, side, std::nullopt, quantity, result)
                              : match(bids_, trader, side, std::nullopt, quantity, result);
    result.filled = quantity - left;
    return result;
}

bool OrderBook::cancel(OrderId id) {
    const auto found = locations_.find(id);
    if (found == locations_.end()) return false;
    const Location location = found->second;

    const auto remove_from = [&](auto& levels) {
        const auto level = levels.find(location.price);
        level->second.erase(location.position);
        if (level->second.empty()) levels.erase(level);
    };
    if (location.side == Side::Buy) {
        remove_from(bids_);
    } else {
        remove_from(asks_);
    }
    locations_.erase(found);
    return true;
}

std::optional<Price> OrderBook::best_bid() const {
    if (bids_.empty()) return std::nullopt;
    return bids_.begin()->first;
}

std::optional<Price> OrderBook::best_ask() const {
    if (asks_.empty()) return std::nullopt;
    return asks_.begin()->first;
}

Quantity OrderBook::quantity_at(Side side, Price price) const {
    const auto total = [price](const auto& levels) {
        Quantity sum = 0;
        const auto level = levels.find(price);
        if (level != levels.end()) {
            for (const Order& order : level->second) sum += order.quantity;
        }
        return sum;
    };
    return side == Side::Buy ? total(bids_) : total(asks_);
}

}  // namespace crashlab
