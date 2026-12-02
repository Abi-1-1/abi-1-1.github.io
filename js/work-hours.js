/* Work Hours Calculator: time card, hours × days, and hours-to-goal modes.
   Everything recalculates live on input; nothing leaves the browser. */
(function () {
    "use strict";

    var DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    var STORAGE_KEY = "wpc-work-hours-v1";
    var OT_THRESHOLD = 40;

    var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

    function $(id) { return document.getElementById(id); }

    function num(id) {
        var el = $(id);
        if (!el || el.value.trim() === "") return null;
        var v = parseFloat(el.value);
        return isFinite(v) ? v : null;
    }

    function setText(id, text) {
        var el = $(id);
        if (el) el.textContent = text;
    }

    function fmtHours(h) { return h.toFixed(2); }

    function fmtHm(h) {
        var totalMin = Math.round(h * 60);
        return Math.floor(totalMin / 60) + " h " + (totalMin % 60) + " min";
    }

    /* "HH:MM" -> minutes since midnight, or null */
    function parseTime(value) {
        if (!value) return null;
        var m = /^(\d{1,2}):(\d{2})/.exec(value);
        if (!m) return null;
        return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    }

    function loadState() {
        try {
            var raw = window.localStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function saveState(state) {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (e) { /* private mode or storage blocked: ignore */ }
    }

    /* ---------------- Tabs ---------------- */
    function initTabs() {
        var tabs = Array.prototype.slice.call(document.querySelectorAll(".calc-tab"));

        function select(mode, updateHash) {
            tabs.forEach(function (tab) {
                var on = tab.getAttribute("data-mode") === mode;
                tab.setAttribute("aria-selected", on ? "true" : "false");
                tab.tabIndex = on ? 0 : -1;
                var panel = $(tab.getAttribute("aria-controls"));
                if (panel) panel.hidden = !on;
            });
            if (updateHash && window.history && window.history.replaceState) {
                window.history.replaceState(null, "", "#" + mode);
            }
        }

        tabs.forEach(function (tab, i) {
            tab.addEventListener("click", function () {
                select(tab.getAttribute("data-mode"), true);
            });
            tab.addEventListener("keydown", function (e) {
                var next = null;
                if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
                if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
                if (next) {
                    e.preventDefault();
                    next.focus();
                    select(next.getAttribute("data-mode"), true);
                }
            });
        });

        var hash = (window.location.hash || "").replace("#", "");
        var valid = tabs.some(function (t) { return t.getAttribute("data-mode") === hash; });
        select(valid ? hash : "timecard", false);
    }

    /* ---------------- Time card ---------------- */
    function buildTimesheet() {
        var sheet = $("timesheet");
        DAYS.forEach(function (day, i) {
            var row = document.createElement("div");
            row.className = "ts-row";
            row.innerHTML =
                '<span class="ts-day">' + day + "</span>" +
                '<label class="ts-cell"><span class="ts-cell-label">Start</span>' +
                '<input type="time" id="tsStart' + i + '" aria-label="' + day + ' start time"></label>' +
                '<label class="ts-cell"><span class="ts-cell-label">End</span>' +
                '<input type="time" id="tsEnd' + i + '" aria-label="' + day + ' end time"></label>' +
                '<label class="ts-cell"><span class="ts-cell-label">Break</span>' +
                '<input type="number" id="tsBreak' + i + '" inputmode="numeric" min="0" step="5" placeholder="0" aria-label="' + day + ' unpaid break in minutes"></label>' +
                '<span class="ts-hours" id="tsHours' + i + '">–</span>';
            sheet.appendChild(row);
        });
    }

    function setDay(i, start, end, brk) {
        $("tsStart" + i).value = start;
        $("tsEnd" + i).value = end;
        $("tsBreak" + i).value = brk;
    }

    function fillWeekdays() {
        for (var i = 0; i < 7; i++) {
            if (i < 5) setDay(i, "09:00", "17:00", "30");
            else setDay(i, "", "", "");
        }
    }

    function clearAll() {
        for (var i = 0; i < 7; i++) setDay(i, "", "", "");
    }

    function readTimecardState() {
        var days = [];
        for (var i = 0; i < 7; i++) {
            days.push([$("tsStart" + i).value, $("tsEnd" + i).value, $("tsBreak" + i).value]);
        }
        return { days: days, rate: $("tcRate").value, ot: $("tcOvertime").value };
    }

    function applyTimecardState(state) {
        if (!state || !state.days || state.days.length !== 7) return false;
        state.days.forEach(function (d, i) { setDay(i, d[0] || "", d[1] || "", d[2] || ""); });
        if (state.rate != null) $("tcRate").value = state.rate;
        if (state.ot != null) $("tcOvertime").value = state.ot;
        return true;
    }

    function calcTimecard() {
        var total = 0;
        var daysWorked = 0;

        for (var i = 0; i < 7; i++) {
            var start = parseTime($("tsStart" + i).value);
            var end = parseTime($("tsEnd" + i).value);
            var cell = $("tsHours" + i);
            var row = cell.parentNode;

            if (start === null || end === null) {
                cell.textContent = "–";
                row.classList.remove("ts-row-warn");
                continue;
            }

            var minutes = end - start;
            if (minutes <= 0) minutes += 24 * 60; // overnight shift (or a full 24 h if equal)

            var brk = parseFloat($("tsBreak" + i).value);
            brk = isFinite(brk) && brk > 0 ? brk : 0;

            var worked = Math.max(0, minutes - brk) / 60;
            row.classList.toggle("ts-row-warn", brk >= minutes);
            cell.textContent = fmtHours(worked);

            if (worked > 0) daysWorked++;
            total += worked;
        }

        var otMult = parseFloat($("tcOvertime").value) || 0;
        var regular = otMult > 0 ? Math.min(total, OT_THRESHOLD) : total;
        var overtime = otMult > 0 ? Math.max(0, total - OT_THRESHOLD) : 0;

        setText("tcTotal", fmtHours(total) + " h");
        setText("tcStickyHours", fmtHours(total) + " h");
        setText("tcTotalHm", fmtHm(total));
        setText("tcRegular", fmtHours(regular));
        setText("tcOt", fmtHours(overtime));
        setText("tcDays", String(daysWorked));

        var rate = num("tcRate");
        if (rate !== null && rate >= 0) {
            var regPay = regular * rate;
            var otPay = overtime * rate * otMult;
            setText("tcRegPay", money.format(regPay));
            setText("tcOtPay", money.format(otPay));
            setText("tcPay", money.format(regPay + otPay));
            setText("tcStickyPay", money.format(regPay + otPay));
        } else {
            setText("tcRegPay", "—");
            setText("tcOtPay", "—");
            setText("tcPay", "Add hourly pay");
            setText("tcStickyPay", "");
        }

        saveState(readTimecardState());
    }

    function initTimecard() {
        buildTimesheet();
        if (!applyTimecardState(loadState())) fillWeekdays();

        var card = $("panel-timecard");
        card.addEventListener("input", calcTimecard);
        card.addEventListener("change", calcTimecard);
        $("tcFill").addEventListener("click", function () { fillWeekdays(); calcTimecard(); });
        $("tcClear").addEventListener("click", function () { clearAll(); calcTimecard(); });
        calcTimecard();
    }

    /* ---------------- Hours × days ---------------- */
    function calcDays() {
        var perDay = num("hoursPerDay") || 0;
        var days = num("daysWorked") || 0;
        var rate = num("hourlyRate");
        var total = Math.max(0, perDay) * Math.max(0, days);

        setText("dTotal", fmtHours(total) + " h");
        setText("dTotalHm", fmtHm(total));
        setText("dPerDay", fmtHours(Math.max(0, perDay)));
        setText("dDays", String(Math.max(0, days)));
        setText("dPay", rate !== null && rate >= 0 ? money.format(total * rate) : "Add hourly pay");
    }

    /* ---------------- Hours to earn a goal ---------------- */
    function calcGoal() {
        var goal = num("gGoal");
        var rate = num("gRate");
        var perDay = num("gPerDay");
        var withheld = num("gWithheld") || 0;
        withheld = Math.min(Math.max(withheld, 0), 99);

        var netRate = rate !== null ? rate * (1 - withheld / 100) : null;

        if (goal === null || goal <= 0 || netRate === null || netRate <= 0) {
            setText("gHours", "—");
            setText("gSummary", "Enter the amount you want and your hourly pay.");
            setText("gDays", "—");
            setText("gNetRate", "—");
            setText("gPerDayPay", "—");
            setText("gGross", "—");
            return;
        }

        var hours = goal / netRate;
        setText("gHours", fmtHours(hours) + " h");
        setText("gNetRate", money.format(netRate));
        setText("gGross", money.format(hours * rate));

        if (perDay !== null && perDay > 0) {
            var days = Math.ceil(hours / perDay - 1e-9);
            setText("gDays", String(days));
            setText("gPerDayPay", money.format(netRate * perDay));
            setText("gSummary",
                "That is " + days + (days === 1 ? " day" : " days") + " at " +
                perDay + (perDay === 1 ? " hour" : " hours") + " a day (" + fmtHm(hours) + " in total).");
        } else {
            setText("gDays", "—");
            setText("gPerDayPay", "—");
            setText("gSummary", "That is " + fmtHm(hours) + " of work.");
        }
    }

    document.addEventListener("DOMContentLoaded", function () {
        initTabs();
        initTimecard();

        $("panel-days").addEventListener("input", calcDays);
        calcDays();

        $("panel-goal").addEventListener("input", calcGoal);
        calcGoal();
    });
})();
