/* Hourly to Salary Calculator: live conversion with overtime and unpaid weeks. */
(function () {
    "use strict";

    var OT_MULT = 1.5;
    var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
    var moneyRound = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

    function $(id) { return document.getElementById(id); }

    function num(id, fallback) {
        var el = $(id);
        if (!el || el.value.trim() === "") return fallback;
        var v = parseFloat(el.value);
        return isFinite(v) && v >= 0 ? v : fallback;
    }

    function setText(id, text) {
        var el = $(id);
        if (el) el.textContent = text;
    }

    function trimNum(n) {
        return String(Math.round(n * 100) / 100);
    }

    function calc() {
        var rate = num("hourlyWage", null);
        var hours = num("hoursPerWeek", 0);
        var weeks = Math.min(num("weeksPerYear", 52), 52);
        var ot = num("otHours", 0);

        if (rate === null) {
            setText("annualSalaryResult", "—");
            setText("resultDescription", "Enter your hourly pay to see your salary.");
            ["monthlyIncomeDisplay", "semiMonthlyDisplay", "biweeklyDisplay", "weeklyIncomeDisplay", "dailyDisplay"]
                .forEach(function (id) { setText(id, "—"); });
            setText("stickyAnnual", "—");
            setText("stickyMonthly", "");
            $("otRow").hidden = true;
            markActive(null);
            return;
        }

        var regularWeekly = rate * hours;
        var otWeekly = ot * rate * OT_MULT;
        var weekly = regularWeekly + otWeekly;
        var annual = weekly * weeks;

        // Whole-dollar headline unless the amount has cents worth showing
        setText("annualSalaryResult", Math.abs(annual - Math.round(annual)) < 0.005
            ? moneyRound.format(annual) : money.format(annual));

        var desc = money.format(rate).replace(".00", "") + " an hour × " + trimNum(hours) + " hours × " +
            trimNum(weeks) + " weeks";
        if (ot > 0) desc += " + " + trimNum(ot) + " h overtime a week";
        setText("resultDescription", desc);

        setText("monthlyIncomeDisplay", money.format(annual / 12));
        setText("stickyAnnual", $("annualSalaryResult").textContent);
        setText("stickyMonthly", money.format(annual / 12) + "/mo");
        setText("semiMonthlyDisplay", money.format(annual / 24));
        setText("biweeklyDisplay", money.format(weekly * 2));
        setText("weeklyIncomeDisplay", money.format(weekly));
        setText("dailyDisplay", money.format(weekly / 5));

        $("otRow").hidden = !(ot > 0);
        setText("otYearDisplay", money.format(otWeekly * weeks));

        markActive(rate);
    }

    function markActive(rate) {
        var chips = document.querySelectorAll(".chip[data-rate]");
        Array.prototype.forEach.call(chips, function (c) {
            c.classList.toggle("is-active", rate !== null && parseFloat(c.getAttribute("data-rate")) === rate);
        });
        var rows = document.querySelectorAll(".salary-table tr[data-rate]");
        Array.prototype.forEach.call(rows, function (r) {
            r.classList.toggle("is-active", rate !== null && parseFloat(r.getAttribute("data-rate")) === rate);
        });
    }

    function loadRate(rate, scroll) {
        var input = $("hourlyWage");
        input.value = rate;
        calc();
        if (scroll) {
            $("calculator").scrollIntoView({ behavior: "smooth", block: "start" });
        }
    }

    document.addEventListener("DOMContentLoaded", function () {
        $("calculator").addEventListener("input", calc);

        Array.prototype.forEach.call(document.querySelectorAll(".chip[data-rate]"), function (chip) {
            chip.addEventListener("click", function () { loadRate(chip.getAttribute("data-rate"), false); });
        });

        Array.prototype.forEach.call(document.querySelectorAll(".salary-table tr[data-rate]"), function (row) {
            row.tabIndex = 0;
            row.setAttribute("role", "button");
            row.setAttribute("aria-label", "Load " + row.cells[0].textContent + " an hour into the calculator");
            row.addEventListener("click", function () { loadRate(row.getAttribute("data-rate"), true); });
            row.addEventListener("keydown", function (e) {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    loadRate(row.getAttribute("data-rate"), true);
                }
            });
        });

        calc();
    });
})();
