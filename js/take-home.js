/* Take-home pay calculator (2026): federal income tax, Social Security, Medicare,
   state income tax, 401(k) and pre-tax health premiums. Pure engine + page wiring. */
(function (root) {
    "use strict";

    var PERIODS = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };

    function bracketTax(income, brackets) {
        if (income <= 0) return 0;
        var tax = 0;
        for (var i = 0; i < brackets.length; i++) {
            var lo = brackets[i][0];
            var hi = i + 1 < brackets.length ? brackets[i + 1][0] : Infinity;
            if (income <= lo) break;
            tax += (Math.min(income, hi) - lo) * brackets[i][1] / 100;
        }
        return tax;
    }

    function marginalRate(income, brackets) {
        var rate = 0;
        for (var i = 0; i < brackets.length; i++) {
            if (income > brackets[i][0]) rate = brackets[i][1];
        }
        return rate;
    }

    function stateTax(st, wages, status, kids, fed) {
        if (!st || st.none) return 0;
        var idx = status === "married" ? 1 : 0;
        var key = status === "married" ? "married" : "single";

        if (st.special === "SC") {
            var sciad = { single: 15000, married: 30000, hoh: 22500 }[status];
            var inc = wages - sciad;
            if (inc <= 0) return 0;
            return inc < 30000 ? inc * 0.0199 : Math.max(0, inc * 0.0521 - 966);
        }

        if (st.special === "UT") {
            var tax = wages * st.rate / 100;
            var thr = status === "married" ? 36426 : 18213;
            var credit = 0.06 * (fed.stdDeduction[status] + kids * st.depExemption) -
                0.013 * Math.max(0, wages - thr);
            return Math.max(0, tax - Math.max(0, credit));
        }

        var sd = st.sd ? st.sd[idx] : 0;
        if (st.sdPhase) {
            var p = st.sdPhase[key];
            if (wages >= p[1]) sd = 0;
            else if (wages > p[0]) sd = sd * (p[1] - wages) / (p[1] - p[0]);
        }

        var personal = st.ex ? st.ex[idx] : 0;
        if (st.exPhase) {
            var over = wages - st.exPhase[key];
            if (over > 0) personal = Math.max(0, personal - Math.ceil(over / 1000) * 1000);
        }
        var depCount = st.depSkipFirst ? Math.max(0, kids - 1) : kids;
        var deps = depCount * (st.ex ? st.ex[2] : 0);

        var taxable, t;
        if (st.exCredit) {
            taxable = Math.max(0, wages - sd);
            t = bracketTax(taxable, st.b[key]);
            var allowCredit = !(st.exCreditLimit && wages > st.exCreditLimit[key]);
            if (allowCredit) t -= personal + deps;
        } else {
            taxable = Math.max(0, wages - sd - personal - deps);
            t = bracketTax(taxable, st.b[key]);
        }
        if (st.depCredit) t -= kids * st.depCredit;
        return Math.max(0, t);
    }

    /* input: { gross, frequency, status, state, kids, k401Pct, healthPerCheck } (annual gross) */
    function compute(input, data) {
        var fed = data.federal;
        var status = input.status;
        var n = PERIODS[input.frequency] || 26;
        var gross = Math.max(0, input.gross);
        var kids = Math.max(0, Math.floor(input.kids || 0));

        var k401 = gross * Math.min(Math.max(input.k401Pct || 0, 0), 100) / 100;
        var health = Math.min(Math.max(input.healthPerCheck || 0, 0) * n, gross - k401);
        var agi = Math.max(0, gross - k401 - health);

        // Federal income tax
        var fedTaxable = Math.max(0, agi - fed.stdDeduction[status]);
        var fedBrackets = fed.brackets[status];
        var fedBefore = bracketTax(fedTaxable, fedBrackets);

        var ctc = kids * fed.childCredit;
        var overPhase = agi - fed.childCreditPhaseout[status];
        if (overPhase > 0) ctc = Math.max(0, ctc - Math.ceil(overPhase / 1000) * 50);
        var ctcNonRef = Math.min(ctc, fedBefore);
        var ctcRef = Math.min(ctc - ctcNonRef, kids * fed.childCreditRefundable,
            0.15 * Math.max(0, agi - 2500));
        var federalTax = fedBefore - ctcNonRef - ctcRef;

        // FICA: 401(k) does not reduce it; Section 125 health premiums do
        var ficaWages = Math.max(0, gross - health);
        var ss = Math.min(ficaWages, fed.socialSecurityWageBase) * fed.socialSecurityRate / 100;
        var medicare = ficaWages * fed.medicareRate / 100 +
            Math.max(0, ficaWages - fed.additionalMedicareThreshold[status]) * fed.additionalMedicareRate / 100;

        // State
        var st = data.states[input.state];
        var stateWages = Math.max(0, gross - health - (st && st.no401k ? 0 : k401));
        var state = stateTax(st, stateWages, status, kids, fed);

        var totalTax = federalTax + ss + medicare + state;
        var net = gross - k401 - health - totalTax;

        return {
            periods: n,
            gross: gross,
            federal: federalTax,
            socialSecurity: ss,
            medicare: medicare,
            state: state,
            k401: k401,
            health: health,
            net: net,
            totalTax: totalTax,
            effectiveRate: gross > 0 ? totalTax / gross * 100 : 0,
            marginalFederal: marginalRate(fedTaxable, fedBrackets),
            fedTaxable: fedTaxable,
            childCredit: ctcNonRef + ctcRef
        };
    }

    root.TakeHome = { compute: compute, bracketTax: bracketTax, stateTax: stateTax, PERIODS: PERIODS };

    /* ---------------- Page wiring ---------------- */
    if (typeof document === "undefined") return;

    var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
    var money0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
    var FREQ_LABEL = { weekly: "week", biweekly: "paycheck (every 2 weeks)", semimonthly: "paycheck (twice a month)", monthly: "month" };

    function $(id) { return document.getElementById(id); }
    function val(id) { var v = parseFloat($(id).value); return isFinite(v) ? v : 0; }
    function setText(id, t) { var el = $(id); if (el) el.textContent = t; }

    function fillStates() {
        var sel = $("thState");
        var states = root.TAX_DATA_2026.states;
        Object.keys(states)
            .sort(function (a, b) { return states[a].name.localeCompare(states[b].name); })
            .forEach(function (code) {
                var o = document.createElement("option");
                o.value = code;
                o.textContent = states[code].name;
                sel.appendChild(o);
            });
    }

    function readInput() {
        var basis = $("thBasis").value;
        var amount = val("thAmount");
        var hours = val("thHours");
        var gross = basis === "hourly" ? amount * hours * 52 : amount;
        return {
            gross: gross,
            frequency: $("thFrequency").value,
            status: $("thStatus").value,
            state: $("thState").value,
            kids: val("thKids"),
            k401Pct: val("thK401"),
            healthPerCheck: val("thHealth")
        };
    }

    function render() {
        var input = readInput();
        $("thHoursGroup").hidden = $("thBasis").value !== "hourly";

        var r = compute(input, root.TAX_DATA_2026);
        var n = r.periods;
        var st = root.TAX_DATA_2026.states[input.state];

        setText("thNetPeriod", money.format(r.net / n));
        setText("thNetLabel", "Take-home pay per " + FREQ_LABEL[input.frequency]);
        setText("thStickyNet", money.format(r.net / n) + (input.frequency === "monthly" ? "/mo" : input.frequency === "weekly" ? "/wk" : "/check"));
        setText("thNetSummary", money0.format(r.net) + " a year after taxes · " +
            money0.format(r.net / 12) + " a month");

        var rows = [
            ["Gross", r.gross],
            ["Federal", r.federal],
            ["SS", r.socialSecurity],
            ["Medicare", r.medicare],
            ["State", r.state],
            ["K401", r.k401],
            ["Health", r.health],
            ["Net", r.net]
        ];
        rows.forEach(function (row) {
            var negative = row[0] !== "Gross" && row[0] !== "Net";
            var fmt = function (v, f) {
                if (negative && v < 0) return "+" + f.format(-v); // refundable credit
                return (negative && v > 0 ? "−" : "") + f.format(v);
            };
            setText("th" + row[0] + "P", fmt(row[1] / n, money));
            setText("th" + row[0] + "Y", fmt(row[1], money0)); // yearly in whole dollars keeps the table narrow
        });
        setText("thStateName", st ? st.name + " income tax" : "State income tax");
        $("thK401Row").hidden = r.k401 <= 0;
        $("thHealthRow").hidden = r.health <= 0;

        setText("thEffective", r.effectiveRate.toFixed(1) + "%");
        setText("thMarginal", r.marginalFederal + "%");
        setText("thPerPeriodLabel", "Per " + (input.frequency === "monthly" ? "month" : input.frequency === "weekly" ? "week" : "paycheck"));

        // Stacked bar
        var parts = [
            ["thBarNet", Math.max(0, r.net)],
            ["thBarFed", Math.max(0, r.federal)],
            ["thBarFica", r.socialSecurity + r.medicare],
            ["thBarState", r.state],
            ["thBarSave", r.k401 + r.health]
        ];
        var total = parts.reduce(function (s, p) { return s + p[1]; }, 0) || 1;
        parts.forEach(function (p) {
            var pct = p[1] / total * 100;
            $(p[0]).style.width = pct + "%";
            $(p[0]).title = pct.toFixed(1) + "%";
        });
        setText("thLegNet", (Math.max(0, r.net) / total * 100).toFixed(0) + "%");
        setText("thLegFed", (Math.max(0, r.federal) / total * 100).toFixed(0) + "%");
        setText("thLegFica", ((r.socialSecurity + r.medicare) / total * 100).toFixed(0) + "%");
        setText("thLegState", (r.state / total * 100).toFixed(0) + "%");

        var note = st && st.note ? st.note : (st && st.none ? st.name + " has no state income tax on wages." : "");
        setText("thStateNote", note);
        $("thStateNote").hidden = !note;

        try {
            var params = new URLSearchParams(window.location.search);
            params.set("state", input.state);
            window.history.replaceState(null, "", window.location.pathname + "?" + params.toString());
        } catch (e) { /* ignore */ }
    }

    document.addEventListener("DOMContentLoaded", function () {
        if (!$("thState") || !root.TAX_DATA_2026) return;
        fillStates();

        var params;
        try { params = new URLSearchParams(window.location.search); } catch (e) { params = null; }
        var initialState = params && params.get("state") ? params.get("state").toUpperCase() : "CA";
        if (!root.TAX_DATA_2026.states[initialState]) initialState = "CA";
        $("thState").value = initialState;
        if (params && params.get("salary")) $("thAmount").value = params.get("salary");

        $("calculator").addEventListener("input", render);
        $("calculator").addEventListener("change", render);

        // State table links load the state in place instead of reloading the page
        Array.prototype.forEach.call(document.querySelectorAll(".state-link[data-state]"), function (a) {
            a.addEventListener("click", function (e) {
                e.preventDefault();
                $("thState").value = a.getAttribute("data-state");
                render();
                $("calculator").scrollIntoView({ behavior: "smooth", block: "start" });
            });
        });

        render();
    });
})(typeof window !== "undefined" ? window : globalThis);
