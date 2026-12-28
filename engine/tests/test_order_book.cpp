#include <catch2/catch_test_macros.hpp>

#include "crashlab/order_book.hpp"

using namespace crashlab;

namespace {
constexpr TraderId alice = 1;
constexpr TraderId bob = 2;
constexpr TraderId carol = 3;
}  // namespace

TEST_CASE("An empty book has no prices and nothing to trade") {
    OrderBook book;
    CHECK(!book.best_bid());
    CHECK(!book.best_ask());

    const auto result = book.submit_market(alice, Side::Buy, 10);
    CHECK(result.accepted);
    CHECK(result.filled == 0);
    CHECK(result.trades.empty());
    CHECK(book.order_count() == 0);  // the market order did not wait
}

TEST_CASE("Orders that do not cross wait on their own side") {
    OrderBook book;
    CHECK(book.submit_limit(alice, Side::Buy, 99, 10).resting == 10);
    CHECK(book.submit_limit(bob, Side::Sell, 101, 5).resting == 5);

    CHECK(book.best_bid() == 99);
    CHECK(book.best_ask() == 101);
    CHECK(book.quantity_at(Side::Buy, 99) == 10);
    CHECK(book.quantity_at(Side::Sell, 101) == 5);
    CHECK(book.quantity_at(Side::Buy, 101) == 0);
}

TEST_CASE("Price priority: the best price trades first, even if it arrived later") {
    OrderBook book;
    SECTION("a buyer takes the cheapest seller") {
        book.submit_limit(alice, Side::Sell, 105, 10);
        const auto cheaper = book.submit_limit(bob, Side::Sell, 102, 10);
        const auto result = book.submit_market(carol, Side::Buy, 10);
        REQUIRE(result.trades.size() == 1);
        CHECK(result.trades[0].maker_order == cheaper.id);
        CHECK(result.trades[0].price == 102);
    }
    SECTION("a seller takes the highest buyer") {
        book.submit_limit(alice, Side::Buy, 95, 10);
        const auto higher = book.submit_limit(bob, Side::Buy, 98, 10);
        const auto result = book.submit_market(carol, Side::Sell, 10);
        REQUIRE(result.trades.size() == 1);
        CHECK(result.trades[0].maker_order == higher.id);
        CHECK(result.trades[0].price == 98);
    }
}

TEST_CASE("Time priority: at one price, the oldest order trades first") {
    OrderBook book;
    const auto first = book.submit_limit(alice, Side::Sell, 100, 10);
    const auto second = book.submit_limit(bob, Side::Sell, 100, 10);

    const auto result = book.submit_market(carol, Side::Buy, 15);
    REQUIRE(result.trades.size() == 2);
    CHECK(result.trades[0].maker_order == first.id);
    CHECK(result.trades[0].quantity == 10);
    CHECK(result.trades[1].maker_order == second.id);
    CHECK(result.trades[1].quantity == 5);
    CHECK(book.quantity_at(Side::Sell, 100) == 5);
}

TEST_CASE("A partly filled order keeps its place at the front") {
    OrderBook book;
    const auto first = book.submit_limit(alice, Side::Buy, 100, 10);
    book.submit_limit(bob, Side::Buy, 100, 10);

    book.submit_market(carol, Side::Sell, 4);
    const auto result = book.submit_market(carol, Side::Sell, 6);
    REQUIRE(result.trades.size() == 1);
    CHECK(result.trades[0].maker_order == first.id);
}

TEST_CASE("Trades happen at the waiting order's price") {
    OrderBook book;
    book.submit_limit(alice, Side::Sell, 100, 10);
    const auto result = book.submit_limit(bob, Side::Buy, 110, 10);
    REQUIRE(result.trades.size() == 1);
    CHECK(result.trades[0].price == 100);  // not 110
}

TEST_CASE("A limit order never trades past its limit, and the rest waits") {
    OrderBook book;
    book.submit_limit(alice, Side::Sell, 100, 5);
    book.submit_limit(alice, Side::Sell, 101, 5);
    book.submit_limit(alice, Side::Sell, 102, 5);

    const auto result = book.submit_limit(bob, Side::Buy, 101, 20);
    CHECK(result.filled == 10);
    CHECK(result.resting == 10);
    CHECK(book.best_bid() == 101);
    CHECK(book.best_ask() == 102);
}

TEST_CASE("A market order walks through prices, then drops what is left") {
    OrderBook book;
    book.submit_limit(alice, Side::Buy, 100, 5);
    book.submit_limit(alice, Side::Buy, 90, 5);

    const auto result = book.submit_market(bob, Side::Sell, 50);
    REQUIRE(result.trades.size() == 2);
    CHECK(result.trades[1].price == 90);
    CHECK(result.filled == 10);
    CHECK(result.resting == 0);
    CHECK(book.order_count() == 0);
}

TEST_CASE("Cancelling") {
    OrderBook book;
    const auto first = book.submit_limit(alice, Side::Buy, 100, 10);
    const auto second = book.submit_limit(bob, Side::Buy, 100, 10);

    SECTION("removes only that order") {
        CHECK(book.cancel(first.id));
        CHECK(book.quantity_at(Side::Buy, 100) == 10);
        const auto result = book.submit_market(carol, Side::Sell, 10);
        REQUIRE(result.trades.size() == 1);
        CHECK(result.trades[0].maker_order == second.id);
    }
    SECTION("fails the second time, and for an unknown order") {
        CHECK(book.cancel(first.id));
        CHECK_FALSE(book.cancel(first.id));
        CHECK_FALSE(book.cancel(9999));
    }
    SECTION("fails once the order has been filled") {
        book.submit_market(carol, Side::Sell, 10);
        CHECK_FALSE(book.cancel(first.id));
        CHECK(book.cancel(second.id));
        CHECK(!book.best_bid());
    }
}

TEST_CASE("A trader never trades with themself: the older order is cancelled") {
    OrderBook book;
    const auto own = book.submit_limit(alice, Side::Sell, 100, 10);
    const auto other = book.submit_limit(bob, Side::Sell, 100, 10);

    const auto result = book.submit_limit(alice, Side::Buy, 100, 10);
    CHECK(result.self_cancelled == std::vector<OrderId>{own.id});
    REQUIRE(result.trades.size() == 1);
    CHECK(result.trades[0].maker_order == other.id);
    CHECK_FALSE(book.cancel(own.id));
    CHECK(book.order_count() == 0);
}

TEST_CASE("Waiting orders are visited best price first, then oldest first") {
    OrderBook book;
    book.submit_limit(alice, Side::Buy, 98, 1);
    book.submit_limit(bob, Side::Buy, 99, 2);
    book.submit_limit(carol, Side::Buy, 99, 3);
    std::vector<TraderId> seen;
    book.for_each_waiting(Side::Buy, [&](Price, TraderId trader, Quantity) { seen.push_back(trader); });
    CHECK(seen == std::vector<TraderId>{bob, carol, alice});
}

TEST_CASE("Bad orders are rejected and leave the book alone") {
    OrderBook book;
    CHECK_FALSE(book.submit_limit(alice, Side::Buy, 0, 10).accepted);
    CHECK_FALSE(book.submit_limit(alice, Side::Buy, -5, 10).accepted);
    CHECK_FALSE(book.submit_limit(alice, Side::Buy, 100, 0).accepted);
    CHECK_FALSE(book.submit_market(alice, Side::Sell, -1).accepted);
    CHECK(book.order_count() == 0);
}
