// Lets Python use the C++ engine: `import crashlab`.

#include <pybind11/numpy.h>
#include <pybind11/pybind11.h>

#include "crashlab/market.hpp"
#include "crashlab/metrics.hpp"
#include "crashlab/score.hpp"

namespace py = pybind11;
using namespace crashlab;

namespace {

// Copies one column of the history into a NumPy array.
template <typename T, typename Member>
py::array_t<T> column(const Market& market, Member TickRecord::* member) {
    const auto& history = market.history();
    py::array_t<T> out(static_cast<py::ssize_t>(history.size()));
    auto view = out.template mutable_unchecked<1>();
    for (std::size_t i = 0; i < history.size(); ++i) {
        view(static_cast<py::ssize_t>(i)) = static_cast<T>(history[i].*member);
    }
    return out;
}

}  // namespace

PYBIND11_MODULE(crashlab, m) {
    m.doc() = "Crash Lab market engine";

    py::enum_<CrashType>(m, "CrashType")
        .value("NONE", CrashType::None)
        .value("GIANT_SELLER", CrashType::GiantSeller)
        .value("RUMOUR", CrashType::Rumour)
        .value("LIQUIDITY_VANISHES", CrashType::LiquidityVanishes)
        .value("BAD_NEWS", CrashType::BadNews);

    py::enum_<HaltFear>(m, "HaltFear")
        .value("FADES", HaltFear::Fades)
        .value("SAME", HaltFear::Same)
        .value("GROWS", HaltFear::Grows);

    py::class_<Rules>(m, "Rules")
        .def(py::init<>())
        .def_readwrite("halt_always", &Rules::halt_always)
        .def_readwrite("halt_fall_bps", &Rules::halt_fall_bps)
        .def_readwrite("window", &Rules::window)
        .def_readwrite("halt_length", &Rules::halt_length)
        .def_readwrite("max_halts", &Rules::max_halts)
        .def_readwrite("ban_always", &Rules::ban_always)
        .def_readwrite("ban_fall_bps", &Rules::ban_fall_bps)
        .def_readwrite("ban_length", &Rules::ban_length);

    py::class_<Config>(m, "Config")
        .def(py::init<>())
        .def_readwrite("seed", &Config::seed)
        .def_readwrite("traders", &Config::traders)
        .def_readwrite("ticks", &Config::ticks)
        .def_readwrite("start_price", &Config::start_price)
        .def_readwrite("noise_pct", &Config::noise_pct)
        .def_readwrite("trend_pct", &Config::trend_pct)
        .def_readwrite("value_pct", &Config::value_pct)
        .def_readwrite("maker_pct", &Config::maker_pct)
        .def_readwrite("short_pct", &Config::short_pct)
        .def_readwrite("mood_step", &Config::mood_step)
        .def_readwrite("crash", &Config::crash)
        .def_readwrite("crash_tick", &Config::crash_tick)
        .def_readwrite("giant_shares_pct", &Config::giant_shares_pct)
        .def_readwrite("giant_sell_ticks", &Config::giant_sell_ticks)
        .def_readwrite("rumour_pct", &Config::rumour_pct)
        .def_readwrite("rumour_ticks", &Config::rumour_ticks)
        .def_readwrite("makers_gone_ticks", &Config::makers_gone_ticks)
        .def_readwrite("maker_exit_shares", &Config::maker_exit_shares)
        .def_readwrite("bad_news_fall_bps", &Config::bad_news_fall_bps)
        .def_readwrite("halt_fear", &Config::halt_fear)
        .def_readwrite("halt_clears_memory", &Config::halt_clears_memory)
        .def_readwrite("fear_window", &Config::fear_window)
        .def_readwrite("fear_ignore_bps", &Config::fear_ignore_bps)
        .def_readwrite("fear_gain_pct", &Config::fear_gain_pct)
        .def_readwrite("panic_sell_pct", &Config::panic_sell_pct)
        .def_readwrite("fear_fade_permille", &Config::fear_fade_permille)
        .def_readwrite("fear_spread_permille", &Config::fear_spread_permille)
        .def_readwrite("fear_halt_growth_permille", &Config::fear_halt_growth_permille)
        .def_readwrite("rules", &Config::rules);

    py::class_<SessionMetrics>(m, "SessionMetrics")
        .def_readonly("overshoot_bps", &SessionMetrics::overshoot_bps)
        .def_readonly("recovery_ticks", &SessionMetrics::recovery_ticks)
        .def_readonly("spread_bps_x100", &SessionMetrics::spread_bps_x100)
        .def_readonly("halted_ticks", &SessionMetrics::halted_ticks)
        .def_readonly("ticks", &SessionMetrics::ticks)
        .def_readonly("orders_blocked", &SessionMetrics::orders_blocked)
        .def_readonly("orders_sent", &SessionMetrics::orders_sent);

    m.def("measure", py::overload_cast<const Market&>(&measure));
    m.def("cost", &score::cost);
    m.attr("WEIGHTS") = py::dict(
        py::arg("overshoot") = score::overshoot_weight, py::arg("recovery") = score::recovery_weight,
        py::arg("spread") = score::spread_weight, py::arg("interference") = score::interference_weight);
    m.attr("NORMAL") = py::dict(
        py::arg("overshoot") = score::normal_overshoot_bps,
        py::arg("recovery") = score::normal_recovery_ticks,
        py::arg("spread") = score::normal_spread_bps_x100);

    py::class_<Market>(m, "Market")
        .def(py::init<const Config&>())
        .def("step", &Market::step)
        // Let other Python threads work while a session runs.
        .def("run", &Market::run, py::call_guard<py::gil_scoped_release>())
        .def_property_readonly("tick", &Market::tick)
        .def_property_readonly("trade_hash", &Market::trade_hash)
        .def_property_readonly("trade_count", &Market::trade_count)
        .def_property_readonly("orders_sent", &Market::orders_sent)
        .def_property_readonly("orders_blocked", &Market::orders_blocked)
        .def_property_readonly("halts", &Market::halts)
        .def_property_readonly("price", [](const Market& s) { return column<std::int64_t>(s, &TickRecord::price); })
        .def_property_readonly("fair_value", [](const Market& s) { return column<std::int64_t>(s, &TickRecord::fair_value); })
        .def_property_readonly("best_bid", [](const Market& s) { return column<std::int64_t>(s, &TickRecord::best_bid); })
        .def_property_readonly("best_ask", [](const Market& s) { return column<std::int64_t>(s, &TickRecord::best_ask); })
        .def_property_readonly("panicking", [](const Market& s) { return column<std::int32_t>(s, &TickRecord::panicking); })
        .def_property_readonly("halted", [](const Market& s) { return column<bool>(s, &TickRecord::halted); })
        .def_property_readonly("ban_active", [](const Market& s) { return column<bool>(s, &TickRecord::ban_active); });
}
