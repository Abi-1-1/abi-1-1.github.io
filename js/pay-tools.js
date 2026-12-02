/* Overtime, salary-to-hourly, weekly pay and monthly pay calculators.
   Each block runs only on the page that has its calculator. Weekly and monthly
   after-tax figures use the 2026 engine in take-home.js + tax-data-2026.js. */
(function () {
    "use strict";

    var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
    var money0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

    function $(id) { return document.getElementById(id); }
    function num(id, fallback) {
        var el = $(id);
        if (!el || el.value.trim() === "") return fallback;
        var v = parseFloat(el.value);
        return isFinite(v) && v >= 0 ? v : fallback;
    }
    function setText(id, t) { var el = $(id); if (el) el.textContent = t; }
    function trim(n) { return String(Math.round(n * 100) / 100); }
    function wholeOrCents(v) { return Math.abs(v - Math.round(v)) < 0.005 ? money0.format(v) : money.format(v); }

    function wireChips(inputId, onChange) {
        Array.prototype.forEach.call(document.querySelectorAll(".chip[data-value]"), function (chip) {
            chip.addEventListener("click", function () {
                $(inputId).value = chip.getAttribute("data-value");
                onChange();
            });
        });
    }
    function markChips(value) {
        Array.prototype.forEach.call(document.querySelectorAll(".chip[data-value]"), function (c) {
            c.classList.toggle("is-active", value !== null && parseFloat(c.getAttribute("data-value")) === value);
        });
    }
    function wireTableRows(selector, inputId, onChange) {
        Array.prototype.forEach.call(document.querySelectorAll(selector), function (row) {
            row.tabIndex = 0;
            row.setAttribute("role", "button");
            var load = function () {
                $(inputId).value = row.getAttribute("data-value");
                onChange();
                $("calculator").scrollIntoView({ behavior: "smooth", block: "start" });
            };
            row.addEventListener("click", load);
            row.addEventListener("keydown", function (e) {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); load(); }
            });
        });
    }
    function markRows(selector, value) {
        Array.prototype.forEach.call(document.querySelectorAll(selector), function (r) {
            r.classList.toggle("is-active", value !== null && parseFloat(r.getAttribute("data-value")) === value);
        });
    }

    /* ---------- shared after-tax helper (weekly / monthly) ---------- */
    function fillStates(sel, initial) {
        if (!sel || !window.TAX_DATA_2026) return;
        var states = window.TAX_DATA_2026.states;
        Object.keys(states)
            .sort(function (a, b) { return states[a].name.localeCompare(states[b].name); })
            .forEach(function (code) {
                var o = document.createElement("option");
                o.value = code;
                o.textContent = states[code].name;
                sel.appendChild(o);
            });
        sel.value = states[initial] ? initial : "CA";
    }
    function afterTax(annualGross, stateCode, status, frequency) {
        if (!window.TakeHome || !window.TAX_DATA_2026) return null;
        return window.TakeHome.compute({
            gross: annualGross, frequency: frequency, status: status, state: stateCode,
            kids: 0, k401Pct: 0, healthPerCheck: 0
        }, window.TAX_DATA_2026);
    }
    function initialStateFromUrl() {
        try {
            var p = new URLSearchParams(window.location.search).get("state");
            return p ? p.toUpperCase() : "CA";
        } catch (e) { return "CA"; }
    }

    /* =================== OVERTIME =================== */
    function initOvertime() {
        function calc() {
            var rate = num("otRate", null);
            var reg = num("otRegular", 0);
            var ot = num("otHours", 0);
            var mult = parseFloat($("otMultiplier").value) || 1.5;
            var dt = num("otDouble", 0);

            if (rate === null) {
                ["otPayResult", "otRateDisplay", "otRegularPay", "otDoublePay", "otTotalPay", "otEffective", "otYearly"]
                    .forEach(function (id) { setText(id, "—"); });
                setText("otSummary", "Enter your hourly pay to see your overtime.");
                markChips(null);
                return;
            }

            var otRate = rate * mult;
            var otPay = ot * otRate;
            var dtPay = dt * rate * 2;
            var regPay = reg * rate;
            var total = regPay + otPay + dtPay;
            var hours = reg + ot + dt;

            setText("otPayResult", money.format(otPay + dtPay));
            setText("otSummary", trim(ot) + " h × " + money.format(otRate) + (dt > 0 ? " + " + trim(dt) + " h × " + money.format(rate * 2) : ""));
            setText("otRateDisplay", money.format(otRate) + " / hour");
            setText("otRegularPay", money.format(regPay));
            setText("otDoublePay", money.format(dtPay));
            $("otDoubleRow").hidden = !(dt > 0);
            setText("otTotalPay", money.format(total));
            setText("otEffective", hours > 0 ? money.format(total / hours) + " / hour" : "—");
            setText("otYearly", money0.format((otPay + dtPay) * 52));
            setText("otSticky", money.format(otPay + dtPay));
            setText("otStickyTotal", money.format(total) + " total");
            markChips(rate);
        }
        $("calculator").addEventListener("input", calc);
        $("calculator").addEventListener("change", calc);
        wireChips("otRate", calc);
        calc();
    }

    /* =================== SALARY TO HOURLY =================== */
    function initSalaryToHourly() {
        function calc() {
            var salary = num("annualSalary", null);
            var hours = num("hoursPerWeek", 0);
            var weeks = Math.min(num("weeksPerYear", 52), 52);

            if (salary === null || hours <= 0 || weeks <= 0) {
                ["hourlyPayResult", "shDaily", "shWeekly", "shBiweekly", "shMonthly", "shSemi"]
                    .forEach(function (id) { setText(id, "—"); });
                setText("shSummary", "Enter your salary, hours per week, and weeks per year.");
                markChips(null); markRows(".salary-table tr[data-value]", null);
                return;
            }

            var hourly = salary / (hours * weeks);
            var weekly = salary / weeks;
            setText("hourlyPayResult", money.format(hourly));
            setText("shSummary", money0.format(salary) + " ÷ (" + trim(hours) + " hours × " + trim(weeks) + " weeks)");
            setText("shDaily", money.format(weekly / 5));
            setText("shWeekly", money.format(weekly));
            setText("shBiweekly", money.format(weekly * 2));
            setText("shSemi", money.format(salary / 24));
            setText("shMonthly", money.format(salary / 12));
            setText("shSticky", money.format(hourly) + "/hr");
            setText("shStickyMonthly", money.format(salary / 12) + "/mo");
            markChips(salary);
            markRows(".salary-table tr[data-value]", salary);
        }
        $("calculator").addEventListener("input", calc);
        wireChips("annualSalary", calc);
        wireTableRows(".salary-table tr[data-value]", "annualSalary", calc);
        calc();
    }

    /* =================== WEEKLY PAY =================== */
    function initWeekly() {
        fillStates($("wpState"), initialStateFromUrl());
        function calc() {
            var rate = num("hourlyRate", null);
            var hours = num("weeklyHours", 0);
            var ot = num("wpOvertime", 0);

            if (rate === null) {
                ["weeklyPayResult", "wpNet", "wpBiweekly", "wpMonthly", "wpYearly", "wpTaxes"]
                    .forEach(function (id) { setText(id, "—"); });
                setText("wpSummary", "Enter your hourly pay to see your weekly paycheck.");
                markChips(null);
                return;
            }

            var weekly = rate * hours + ot * rate * 1.5;
            var r = afterTax(weekly * 52, $("wpState").value, $("wpStatus").value, "weekly");
            var net = r ? r.net / 52 : weekly;

            setText("weeklyPayResult", money.format(weekly));
            setText("wpSummary", money.format(rate) + " × " + trim(hours) + " h" + (ot > 0 ? " + " + trim(ot) + " h overtime at 1.5×" : "") + ", before tax");
            setText("wpNet", money.format(net));
            setText("wpTaxes", r ? "−" + money.format(r.totalTax / 52) : "—");
            setText("wpBiweekly", money.format(weekly * 2));
            setText("wpMonthly", money.format(weekly * 52 / 12));
            setText("wpYearly", money0.format(weekly * 52));
            setText("wpSticky", money.format(weekly));
            setText("wpStickyNet", money.format(net) + " after tax");
            var st = window.TAX_DATA_2026 && window.TAX_DATA_2026.states[$("wpState").value];
            setText("wpTaxLabel", "Taxes (federal, FICA" + (st && !st.none ? ", " + st.name : "") + ")");
            markChips(rate);
        }
        $("calculator").addEventListener("input", calc);
        $("calculator").addEventListener("change", calc);
        wireChips("hourlyRate", calc);
        calc();
    }

    /* =================== MONTHLY PAY =================== */
    function initMonthly() {
        fillStates($("mpState"), initialStateFromUrl());
        var PER_YEAR = { hourly: null, weekly: 52, biweekly: 26, semimonthly: 24, yearly: 1 };
        function calc() {
            var amount = num("mpAmount", null);
            var basis = $("mpBasis").value;
            var hours = num("mpHours", 0);
            $("mpHoursGroup").hidden = basis !== "hourly";

            if (amount === null) {
                ["monthlyPayResult", "mpNet", "mpYearly", "mpBiweekly", "mpWeekly", "mpTaxes"]
                    .forEach(function (id) { setText(id, "—"); });
                setText("mpSummary", "Enter your pay to see your monthly income.");
                return;
            }

            var yearly = basis === "hourly" ? amount * hours * 52 : amount * PER_YEAR[basis];
            var monthly = yearly / 12;
            var r = afterTax(yearly, $("mpState").value, $("mpStatus").value, "monthly");
            var net = r ? r.net / 12 : monthly;

            setText("monthlyPayResult", money.format(monthly));
            var how = {
                hourly: money.format(amount) + " × " + trim(hours) + " h × 52 weeks ÷ 12",
                weekly: money.format(amount) + " × 52 weeks ÷ 12",
                biweekly: money.format(amount) + " × 26 paychecks ÷ 12",
                semimonthly: money.format(amount) + " × 2",
                yearly: money0.format(amount) + " ÷ 12"
            }[basis];
            setText("mpSummary", how + ", before tax");
            setText("mpNet", money.format(net));
            setText("mpTaxes", r ? "−" + money.format(r.totalTax / 12) : "—");
            setText("mpYearly", money0.format(yearly));
            setText("mpBiweekly", money.format(yearly / 26));
            setText("mpWeekly", money.format(yearly / 52));
            setText("mpSticky", money.format(monthly));
            setText("mpStickyNet", money.format(net) + " after tax");
            var st = window.TAX_DATA_2026 && window.TAX_DATA_2026.states[$("mpState").value];
            setText("mpTaxLabel", "Taxes (federal, FICA" + (st && !st.none ? ", " + st.name : "") + ")");
        }
        $("calculator").addEventListener("input", calc);
        $("calculator").addEventListener("change", calc);
        calc();
    }

    document.addEventListener("DOMContentLoaded", function () {
        if ($("otPayResult")) initOvertime();
        if ($("hourlyPayResult") && $("annualSalary")) initSalaryToHourly();
        if ($("weeklyPayResult")) initWeekly();
        if ($("monthlyPayResult")) initMonthly();
    });
})();
