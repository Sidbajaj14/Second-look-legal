// Second Look admin dashboard screens. Every value arrives from admin-metrics
// after login; nothing is in this file. All text goes in with textContent,
// never as HTML, because some of it (emails, card text) comes from users.
(function () {
  "use strict";
  var SVGNS = "http://www.w3.org/2000/svg";
  var RANGES = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["all", "All time"]];
  var TABS = [
    { id: "overview", name: "Overview", icon: "M3 12h4l3-8 4 16 3-8h4", line: "Who is here right now, then the six numbers to check every day." },
    { id: "growth", name: "Growth", icon: "M4 19V9m6 10V5m6 14v-7m4 7H2", line: "How many people find Second Look, download it and make an account." },
    { id: "usage", name: "Usage", icon: "M12 3a9 9 0 1 0 9 9M12 3v9h9", line: "What people do once they are in: scans, free scans, occasions, coming back and deleting their account." },
    { id: "money", name: "Money", icon: "M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6", line: "Who pays, on which plan, and how much comes in." },
    { id: "quality", name: "Quality", icon: "M7 10v11M2 10h5l4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2l-2 8a2 2 0 0 1-2 2H7", line: "Whether the advice lands: thumbs, failed scans and how long a scan takes." },
    { id: "costs", name: "Costs", icon: "M3 3v18h18M7 15l4-4 3 3 5-6", line: "What the AI costs to run, next to what comes in." },
    { id: "users", name: "Users", icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8", line: "Every account, searchable. Export to a spreadsheet with Export CSV." },
    { id: "bonus", name: "Bonus scans", icon: "M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z", line: "Give one person extra free scans on top of everyone's free scans." },
  ];
  var MAX_GRANT = 50;
  var APPLE_NOTE = "From Apple, updated daily, 1 to 2 days behind";
  var V12 = "Starts recording in 1.2";

  var state = { tab: "overview", range: "30", data: null, loading: false, error: null, usersQuery: "", usersSort: { key: "signed_up", dir: -1 } };
  try {
    var saved = sessionStorage.getItem("sl-admin-view");
    if (saved) { saved = JSON.parse(saved); if (saved.tab) state.tab = saved.tab; if (saved.range) state.range = saved.range; }
    if (location.hash && TABS.some(function (t) { return "#" + t.id === location.hash; })) state.tab = location.hash.slice(1);
  } catch (e) { /* ignore */ }
  function remember() { try { sessionStorage.setItem("sl-admin-view", JSON.stringify({ tab: state.tab, range: state.range })); } catch (e) { /* ignore */ } }

  // ---- Tiny DOM helpers -------------------------------------------------------------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "style") el.style.cssText = v; // CSSOM, allowed by the page's CSP (a style attribute is not)
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
  }
  function s(tag, attrs) {
    var el = document.createElementNS(SVGNS, tag);
    for (var k in attrs || {}) { if (k === "style") el.style.cssText = attrs[k]; else el.setAttribute(k, attrs[k]); }
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) el.appendChild(arguments[i]);
    return el;
  }
  function icon(path) {
    return s("svg", { viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, s("path", { d: path }));
  }

  // ---- Formatting -----------------------------------------------------------------------
  function n(x) { return x === null || x === undefined ? "None yet" : Math.round(x).toLocaleString("en-US"); }
  function n1(x) { return x === null || x === undefined ? "None yet" : (Math.round(x * 10) / 10).toLocaleString("en-US"); }
  function pct(x) { return x === null || x === undefined ? "Not enough data yet" : (Math.round(x * 1000) / 10).toLocaleString("en-US") + "%"; }
  function money(x, cents) {
    if (x === null || x === undefined) return "None yet";
    return "$" + x.toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  }
  function secs(x) { return x === null || x === undefined ? "None yet" : (Math.round(x * 10) / 10) + " seconds"; }
  function shortDay(day) { var d = new Date(day + "T12:00:00Z"); return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }); }
  function dateTime(iso) {
    if (!iso) return "";
    var d = new Date(iso), sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleString("en-US", { month: "short", day: "numeric", year: sameYear ? undefined : "numeric", hour: "numeric", minute: "2-digit" });
  }
  function longDay(day) { var d = new Date(day + "T12:00:00Z"); return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }); }
  function dateOnly(iso) { return iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ""; }
  function plural(k, one, many) { return k === 1 ? one : many; }

  function compareWords() {
    if (state.range === "7") return "vs last week";
    if (state.range === "30") return "vs the 30 days before";
    if (state.range === "90") return "vs the 90 days before";
    return null;
  }
  function rangeWords() {
    return state.range === "all" ? "since the first account" : "in the last " + state.range + " days";
  }
  // "up 12% vs last week", green when that is good news, red when it is not.
  function trend(cur, prev, opt) {
    opt = opt || {};
    var vs = opt.vs || compareWords();
    if (!vs || prev === null || prev === undefined || cur === null || cur === undefined) return null;
    var good = opt.goodWhenUp !== false;
    var text, dir;
    if (opt.points) {
      var d = Math.round((cur - prev) * 1000) / 10;
      if (d === 0) { text = "No change " + vs; dir = 0; }
      else { dir = d > 0 ? 1 : -1; text = (d > 0 ? "up " : "down ") + Math.abs(d) + " " + plural(Math.abs(d), "point", "points") + " " + vs; }
    } else if (prev === 0) {
      if (cur === 0) { text = "No change " + vs; dir = 0; }
      else { text = "up from 0 " + vs; dir = 1; }
    } else {
      var p = Math.round(((cur - prev) / prev) * 100);
      if (p === 0) { text = "No change " + vs; dir = 0; }
      else { dir = p > 0 ? 1 : -1; text = (p > 0 ? "up " : "down ") + Math.abs(p) + "% " + vs; }
    }
    var cls = dir === 0 ? "flat" : (dir > 0) === good ? "good" : "bad";
    return h("p", { class: "trend " + cls }, h("span", { class: "arrow", "aria-hidden": "true", text: dir > 0 ? "▲" : dir < 0 ? "▼" : "●" }), " " + text);
  }

  // ---- Building blocks ---------------------------------------------------------------------
  function tile(o) {
    return h("article", { class: "tile" + (o.wide ? " wide" : "") + (o.pending ? " pending" : "") },
      h("h3", { text: o.label }),
      o.pending ? h("p", { class: "value muted-value", text: o.pending }) : h("p", { class: "value", text: o.value }),
      o.extra ? h("p", { class: "extra", text: o.extra }) : null,
      o.small ? h("p", { class: "small-line", text: o.small }) : null,
      o.trend || null,
      h("p", { class: "means", text: o.means }),
      o.badge ? h("span", { class: "badge", text: o.badge }) : null
    );
  }
  function panel(title, means, body, o) {
    o = o || {};
    return h("section", { class: "panel" + (o.wide ? " wide" : "") },
      h("div", { class: "panel-head" }, h("h3", { text: title }), o.badge ? h("span", { class: "badge", text: o.badge }) : null),
      means ? h("p", { class: "means", text: means }) : null,
      body
    );
  }
  function empty(text) { return h("p", { class: "empty", text: text }); }
  function legend(items) {
    return h("div", { class: "legend" }, items.map(function (it) {
      return h("span", { class: "key" }, h("i", { class: "swatch", style: "background:var(" + it.color + ")" }), it.name);
    }));
  }

  // Redraw a chart whenever its box changes width (window resize, menu, rotation).
  function watch(wrap, draw) {
    var last = -1;
    var redraw = function () { var w = wrap.clientWidth; if (w && w !== last) { last = w; draw(); } };
    if (window.ResizeObserver) new ResizeObserver(redraw).observe(wrap);
    requestAnimationFrame(redraw);
  }

  var tip = null;
  function showTip(x, y, lines) {
    if (!tip) { tip = h("div", { class: "tooltip", role: "status" }); document.body.appendChild(tip); }
    tip.textContent = "";
    lines.forEach(function (l, i) { tip.appendChild(h(i === 0 ? "strong" : "div", { text: l })); });
    tip.hidden = false;
    var r = tip.getBoundingClientRect();
    var left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14));
    var top = y - r.height - 12 < 8 ? y + 16 : y - r.height - 12;
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }
  function hideTip() { if (tip) tip.hidden = true; }

  // A clean top for the axis: four equal steps of 1, 2, 2.5 or 5 times a
  // power of ten. Counts never get fractional ticks; money may.
  function niceMax(v, fraction) {
    if (!(v > 0)) return fraction ? 0.4 : 4;
    if (!fraction && v <= 4) return 4;
    var p = Math.pow(10, Math.floor(Math.log10(v / 4)));
    var steps = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < steps.length; i++) {
      var top = steps[i] * p * 4;
      if (top >= v && (fraction || Number.isInteger(top / 4))) return top;
    }
    return 10 * p * 4;
  }

  // Line chart, one axis, up to two series. Crosshair and tooltip on hover.
  function lineChart(days, series, fmt) {
    fmt = fmt || n;
    var wrap = h("div", { class: "chart" });
    function draw() {
      wrap.textContent = "";
      var W = Math.max(280, wrap.clientWidth || 600), H = 220, L = 36, R = 12, T = 12, B = 26;
      var max = 0;
      series.forEach(function (sr) { sr.values.forEach(function (v) { if (v !== null && v > max) max = v; }); });
      var top = niceMax(max);
      L = Math.max(L, 14 + 7 * [0, 1, 2, 3, 4].reduce(function (m, g) { return Math.max(m, String(fmt((top * g) / 4)).length); }, 0));
      var X = function (i) { return L + (days.length <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (days.length - 1)); };
      var Y = function (v) { return T + (H - T - B) * (1 - v / top); };
      var svg = s("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, role: "img", "aria-label": series.map(function (x) { return x.name; }).join(" and ") + " by day" });
      for (var g = 0; g <= 4; g++) {
        var gv = (top * g) / 4;
        svg.appendChild(s("line", { x1: L, x2: W - R, y1: Y(gv), y2: Y(gv), class: g === 0 ? "axis" : "grid" }));
        var t = s("text", { x: L - 8, y: Y(gv) + 4, class: "tick", "text-anchor": "end" });
        t.textContent = fmt(gv);
        svg.appendChild(t);
      }
      var every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor((W - L - R) / 70))));
      days.forEach(function (d, i) {
        if (i % every !== 0 && i !== days.length - 1) return;
        if (i !== days.length - 1 && days.length - 1 - i < every * 0.6) return;
        var t = s("text", { x: X(i), y: H - 6, class: "tick", "text-anchor": i === 0 ? "start" : i === days.length - 1 ? "end" : "middle" });
        t.textContent = shortDay(d);
        svg.appendChild(t);
      });
      series.forEach(function (sr) {
        var dpath = "", pen = false;
        sr.values.forEach(function (v, i) {
          if (v === null) { pen = false; return; }
          dpath += (pen ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1) + " ";
          pen = true;
        });
        svg.appendChild(s("path", { d: dpath, class: "line", style: "stroke:var(" + sr.color + ")" }));
        var last = -1;
        sr.values.forEach(function (v, i) { if (v !== null) last = i; });
        if (last >= 0) svg.appendChild(s("circle", { cx: X(last), cy: Y(sr.values[last]), r: 4, class: "end-dot", style: "fill:var(" + sr.color + ")" }));
      });
      var cross = s("line", { y1: T, y2: H - B, class: "cross", visibility: "hidden" });
      svg.appendChild(cross);
      var dots = series.map(function (sr) { var c = s("circle", { r: 4, class: "end-dot", style: "fill:var(" + sr.color + ")", visibility: "hidden" }); svg.appendChild(c); return c; });
      var hit = s("rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: "transparent" });
      svg.appendChild(hit);
      function move(ev) {
        var box = svg.getBoundingClientRect();
        var px = ((ev.clientX - box.left) / box.width) * W;
        var i = Math.round(((px - L) / (W - L - R)) * (days.length - 1));
        i = Math.max(0, Math.min(days.length - 1, i));
        cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
        series.forEach(function (sr, k) {
          var v = sr.values[i];
          if (v === null) { dots[k].setAttribute("visibility", "hidden"); return; }
          dots[k].setAttribute("cx", X(i)); dots[k].setAttribute("cy", Y(v)); dots[k].setAttribute("visibility", "visible");
        });
        showTip(ev.clientX, ev.clientY, [shortDay(days[i])].concat(series.map(function (sr) { return sr.name + ": " + (sr.values[i] === null ? "no data" : fmt(sr.values[i])); })));
      }
      hit.addEventListener("pointermove", move);
      hit.addEventListener("pointerdown", move);
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); dots.forEach(function (d) { d.setAttribute("visibility", "hidden"); }); hideTip(); });
      wrap.appendChild(svg);
    }
    watch(wrap, draw);
    var out = h("div", null, series.length > 1 ? legend(series) : null, wrap);
    return out;
  }

  // Columns for counts per bucket (days, weeks, free scans used). One hue.
  function columns(labels, values, fmt, tipLabel, fraction) {
    fmt = fmt || n;
    var wrap = h("div", { class: "chart" });
    function draw() {
      wrap.textContent = "";
      var W = Math.max(280, wrap.clientWidth || 600), H = 200, L = 36, R = 8, T = 18, B = 26;
      var max = Math.max.apply(null, values.map(function (v) { return v || 0; }).concat([0]));
      var top = niceMax(max, fraction);
      L = Math.max(L, 14 + 7 * [0, 1, 2, 3, 4].reduce(function (m, g) { return Math.max(m, String(fmt((top * g) / 4)).length); }, 0));
      var Y = function (v) { return T + (H - T - B) * (1 - v / top); };
      var bw = (W - L - R) / values.length;
      var svg = s("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, role: "img" });
      for (var g = 0; g <= 4; g++) {
        var gv = (top * g) / 4;
        svg.appendChild(s("line", { x1: L, x2: W - R, y1: Y(gv), y2: Y(gv), class: g === 0 ? "axis" : "grid" }));
        var t = s("text", { x: L - 8, y: Y(gv) + 4, class: "tick", "text-anchor": "end" });
        t.textContent = fmt(gv);
        svg.appendChild(t);
      }
      var every = Math.max(1, Math.ceil(values.length / Math.max(2, Math.floor((W - L - R) / 60))));
      values.forEach(function (v, i) {
        var x = L + i * bw + Math.min(2, bw * 0.15), w = Math.max(1, bw - Math.min(4, bw * 0.3));
        var y = Y(v || 0), hgt = Math.max(0, H - B - y);
        if (hgt > 0) {
          var r = Math.min(4, w / 2, hgt);
          var p = "M" + x + " " + (H - B) + "V" + (y + r) + "Q" + x + " " + y + " " + (x + r) + " " + y + "H" + (x + w - r) + "Q" + (x + w) + " " + y + " " + (x + w) + " " + (y + r) + "V" + (H - B) + "Z";
          svg.appendChild(s("path", { d: p, class: "bar" }));
        }
        if (values.length <= 12 && v) {
          var vt = s("text", { x: x + w / 2, y: y - 5, class: "tick strong", "text-anchor": "middle" });
          vt.textContent = fmt(v);
          svg.appendChild(vt);
        }
        if (i % every === 0 || values.length <= 12) {
          var t = s("text", { x: x + w / 2, y: H - 6, class: "tick", "text-anchor": "middle" });
          t.textContent = labels[i];
          svg.appendChild(t);
        }
        var hit = s("rect", { x: L + i * bw, y: T, width: bw, height: H - T - B, fill: "transparent" });
        hit.addEventListener("pointermove", function (ev) { showTip(ev.clientX, ev.clientY, [tipLabel ? tipLabel(i) : labels[i], fmt(v || 0)]); });
        hit.addEventListener("pointerdown", function (ev) { showTip(ev.clientX, ev.clientY, [tipLabel ? tipLabel(i) : labels[i], fmt(v || 0)]); });
        hit.addEventListener("pointerleave", hideTip);
        svg.appendChild(hit);
      });
      wrap.appendChild(svg);
    }
    watch(wrap, draw);
    return wrap;
  }

  // Horizontal bars for named groups (occasions, plans, sources). One hue.
  function barList(rows, o) {
    o = o || {};
    if (!rows.length) return empty(o.empty || "Nothing yet in this period.");
    var max = Math.max.apply(null, rows.map(function (r) { return r.value; }));
    return h("ol", { class: o.wrap ? "bars wrap" : "bars" }, rows.map(function (r) {
      return h("li", null,
        h("span", { class: "bar-label", text: r.label }),
        h("span", { class: "bar-track" }, h("span", { class: "bar-fill", style: "width:" + (max && r.value ? Math.max(2, (r.value / max) * 100) : 0) + "%" })),
        h("span", { class: "bar-value", text: (o.fmt || n)(r.value) + (r.note ? " " + r.note : "") })
      );
    }));
  }

  function table(cols, rows, o) {
    o = o || {};
    if (!rows.length) return empty(o.empty || "Nothing yet in this period.");
    return h("div", { class: "table-wrap" }, h("table", null,
      h("thead", null, h("tr", null, cols.map(function (c) { return h("th", { class: c.num ? "num" : null, text: c.name }); }))),
      h("tbody", null, rows.map(function (r) {
        return h("tr", null, cols.map(function (c) { var v = c.get(r); return h("td", { class: c.num ? "num" : null }, v); }));
      }))
    ));
  }

  // ---- Tabs ---------------------------------------------------------------------------

  // Live counts, not tied to the date range. Shared by Overview and Users.
  function countingSince(p) {
    return p.log_started_on ? "Counting since " + longDay(p.log_started_on) : "Counting starts once the deletion log is switched on";
  }
  function currentUsersTile(p) {
    return tile({ label: "Current users", value: n(p.current), extra: "+" + n(p.new_today) + " today", small: n(p.signed_up_all_time) + " signed up all time, " + n(p.deleted) + " deleted", means: "Accounts that exist right now. Deleted accounts are gone; your own and test accounts are left out." });
  }
  function deletionsTile(p) {
    return tile({ label: "Total deletions", value: n(p.deleted), extra: p.deleted ? "+" + n(p.deleted_today) + " today" : countingSince(p), small: p.deleted ? countingSince(p) : null, means: "Accounts that were deleted. Only the date and a few counts are kept, never who it was." });
  }
  function rightNow(p, withActive) {
    return [
      h("h2", { class: "row-label", text: "Right now" }),
      h("div", { class: "tiles three" },
        currentUsersTile(p),
        deletionsTile(p),
        withActive ? tile({ label: "Active users", value: n(p.active_7d), extra: n(p.active_30d) + " in the last 30 days", means: "People who finished at least one outfit scan in the last 7 days." }) : null
      ),
    ];
  }

  function overview(d) {
    var o = d.overview;
    var rc = o.subscribers.rc;
    return [
      rightNow(o.people, true),
      h("h2", { class: "row-label", text: rangeWords().charAt(0).toUpperCase() + rangeWords().slice(1) }),
      h("div", { class: "tiles six" },
        tile({ label: "New users", value: n(o.new_users.today) + " today", extra: n(o.new_users.week) + " in the last 7 days", trend: trend(o.new_users.week, o.new_users.prev_week, { vs: "vs the 7 days before" }), means: "People who made an account. Your own and test accounts are left out." }),
        tile({ label: "Scans", value: n(o.scans.today) + " today", extra: o.scans.per_active_person === null ? "No scans " + rangeWords() : n1(o.scans.per_active_person) + " per active person " + rangeWords(), trend: trend(o.scans.range, o.scans.prev_range), means: "Outfit scans finished. An active person finished at least one." }),
        tile({ label: "Free to paid", value: pct(o.conversion.rate), extra: n(o.conversion.paid) + " of " + n(o.conversion.signups) + " people who signed up " + rangeWords() + " bought a plan", trend: trend(o.conversion.rate, o.conversion.prev_rate, { points: true }), means: "Share of new accounts that became paying subscribers." }),
        tile({ label: "Subscribers", value: n(o.subscribers.active) + " paying", extra: rc === "ok" ? "Monthly revenue " + money(o.subscribers.mrr) : rc === "no_key" ? "Monthly revenue: add the RevenueCat key" : "Monthly revenue: RevenueCat didn't answer", means: "People with an active paid plan right now. Test purchases are left out." }),
        tile({ label: "Thumbs-up rate", value: o.thumbs.rate === null ? "No ratings yet" : pct(o.thumbs.rate), extra: n(o.thumbs.up) + " up, " + n(o.thumbs.down) + " down " + rangeWords(), trend: trend(o.thumbs.rate, o.thumbs.prev_rate, { points: true }), means: "Of the advice cards people rated, the share they gave a thumbs up." }),
        tile({ label: "AI cost vs revenue", value: money(o.cost.cost_28d, true) + " vs " + (o.cost.revenue_28d === null ? "unknown" : money(o.cost.revenue_28d, true)), extra: "Last 28 days", means: "What the AI cost to run next to what came in. Cost is an estimate: $0.08 a scan.", badge: "Estimate" })
      ),
      panel("New users and scans by day", "Accounts made and outfit scans finished each day, " + rangeWords() + ".", lineChart(d.series.days, [{ name: "New users", values: d.series.new_users, color: "--s1" }, { name: "Scans", values: d.series.scans, color: "--s2" }]), { wide: true }),
    ];
  }

  function growth(d) {
    var a = d.growth.appstore;
    var appleTiles;
    if (!a.has_data) {
      appleTiles = [
        tile({ label: "Downloads", pending: a.configured ? "Waiting for Apple" : "Not connected yet", means: "Times the app was downloaded from the App Store.", badge: APPLE_NOTE }),
        tile({ label: "App Store page views", pending: a.configured ? "Waiting for Apple" : "Not connected yet", means: "Times people opened Second Look's App Store page.", badge: APPLE_NOTE }),
        tile({ label: "Page view to download", pending: a.configured ? "Waiting for Apple" : "Not connected yet", means: "Share of page views that turned into a download.", badge: APPLE_NOTE }),
      ];
    } else {
      appleTiles = [
        tile({ label: "Downloads", value: n(a.downloads), extra: rangeWords(), trend: trend(a.downloads, a.downloads_prev), means: "Times the app was downloaded from the App Store.", badge: APPLE_NOTE }),
        tile({ label: "App Store page views", value: n(a.page_views), extra: rangeWords(), trend: trend(a.page_views, a.page_views_prev), means: "Times people opened Second Look's App Store page.", badge: APPLE_NOTE }),
        tile({ label: "Page view to download", value: pct(a.view_to_download), extra: "Last Apple day: " + shortDay(a.last_day), means: "Share of page views that turned into a download.", badge: APPLE_NOTE }),
      ];
    }
    var methods = d.growth.signup_methods;
    var totalSignups = methods.reduce(function (t, m) { return t + m.count; }, 0);
    return [
      h("div", { class: "tiles" }, appleTiles),
      a.has_data ? panel("Downloads and page views by day", APPLE_NOTE + ".", lineChart(d.series.days, [{ name: "Page views", values: a.daily_page_views, color: "--s1" }, { name: "Downloads", values: a.daily_downloads, color: "--s2" }]), { wide: true }) : null,
      h("div", { class: "panels" },
        panel("Where downloads come from", "App Store search, browsing the App Store, or a link from a website such as TikTok.", a.has_data ? barList(a.sources.map(function (x) { return { label: x.source, value: x.count }; })) : empty(a.configured ? "Waiting for Apple's first daily report." : "Connect App Store Connect to see this."), { badge: APPLE_NOTE }),
        panel("Sign-ups by sign-in method", n(totalSignups) + " " + plural(totalSignups, "account", "accounts") + " made " + rangeWords() + ".", barList(methods.map(function (m) { return { label: m.method, value: m.count, note: totalSignups ? "(" + pct(m.count / totalSignups) + ")" : "" }; })))
      ),
    ];
  }

  function usage(d) {
    var u = d.usage;
    var signups = u.free_scans.reduce(function (t, b) { return t + b.people; }, 0);
    var freeRows = u.free_scans.map(function (b) {
      var label = b.used === 0 ? "Signed up, never scanned" : b.used === u.free_limit ? "Used all " + b.used : "Used " + b.used;
      return { label: label, value: b.people, note: signups ? "(" + pct(b.people / signups) + ")" : "" };
    });
    return [
      h("div", { class: "tiles" },
        tile({ label: "Finish a first scan", value: pct(u.first_scan_rate), extra: n(u.first_scan_done) + " of " + n(u.signups) + " people who signed up " + rangeWords(), means: "Share of new accounts that finished at least one outfit scan." }),
        tile({ label: "Come back within 7 days", value: pct(u.coming_back.rate), extra: n(u.coming_back.returned) + " of " + n(u.coming_back.eligible) + " people", means: "Of people whose first scan was at least a week ago, the share who scanned again on another day within 7 days." }),
        tile({ label: "How this reads for", value: n(u.alternatives), extra: u.scans_with_alternative.rate === null ? "No scans " + rangeWords() : pct(u.scans_with_alternative.rate) + " of scans had at least one", means: "Times people tapped another occasion under a result to see how the same outfit reads there." }),
        tile({ label: "Retake", value: n(u.retakes), extra: u.retake_rate === null ? "" : pct(u.retake_rate) + " of scans", means: "Times people took a new photo after changing what the first result suggested." })
      ),
      h("div", { class: "panels" },
        panel("Free scans used", "People who signed up " + rangeWords() + ", by how many of their " + u.free_limit + " free scans they used.", barList(freeRows, { wrap: true })),
        panel("Most picked occasions", "Outfit scans " + rangeWords() + ", by the occasion they were for.", barList(u.occasions.map(function (o) { return { label: o.name + (o.typed_only ? " (typed)" : ""), value: o.count, note: "(" + pct(o.share) + ")" }; }))),
        panel("Top 20 typed occasions", "The words people typed when none of the cards matched. Today only the matched occasion is saved, not the words; Wedding Guest and General above can only be reached by typing.", h("p", { class: "pending-block", text: V12 }))
      ),
      deletionsSection(u.deletions),
    ];
  }

  function deletionsSection(x) {
    var since = countingSince(x);
    var head = h("h2", { class: "row-label", text: "Account deletions" });
    if (!x.log_started_on) return [head, h("div", { class: "panels" }, panel("Accounts deleted", null, empty(since + ".")))];
    var none = "No accounts deleted " + rangeWords() + ". " + since + ".";
    var rows = function (list) {
      return list.map(function (g) { return { label: g.label, value: g.count, note: x.range ? "(" + pct(g.count / x.range) + ")" : "" }; });
    };
    var group = function (title, means, list) { return panel(title, means, x.range ? barList(rows(list), { wrap: true }) : empty(none)); };
    return [
      head,
      panel("Accounts deleted by day", n(x.range) + " " + plural(x.range, "account", "accounts") + " deleted " + rangeWords() + ". " + since + ". Only the date and the counts below are kept, never who it was.", x.range ? columns(state.data.series.days.map(shortDay), x.daily, n) : empty(none), { wide: true }),
      h("div", { class: "panels two" },
        group("How long they had the account", "Days from sign-up to deleting.", x.by_age),
        group("Scans before deleting", "Outfit scans they finished.", x.by_scans),
        group("Ever paid", "Whether they ever had a paid plan. Test purchases don't count.", x.by_paid),
        group("Sign-in method", "How they signed in.", x.by_method)
      ),
    ];
  }

  function moneyTab(d) {
    var m = d.money;
    var rc = m.rc;
    var mrrTile = rc.ok
      ? tile({ label: "Monthly revenue", value: money(rc.mrr), extra: "Revenue in the last 28 days: " + money(rc.revenue_28d), means: "Monthly recurring revenue from RevenueCat: what all active plans add up to per month." })
      : tile({ label: "Monthly revenue", pending: rc.reason === "no_key" ? "Add the RevenueCat key" : "RevenueCat didn't answer", means: "Monthly recurring revenue from RevenueCat: what all active plans add up to per month." });
    return [
      h("div", { class: "tiles" },
        tile({ label: "Active subscribers", value: n(m.active), extra: rc.ok && rc.active_subscriptions !== null ? "RevenueCat counts " + n(rc.active_subscriptions) : null, means: "People with an active paid plan right now." }),
        mrrTile,
        tile({ label: "New purchases", value: n(m.new_purchases), extra: rangeWords(), trend: trend(m.new_purchases, m.new_purchases_prev), means: "First-time plan purchases." }),
        tile({ label: "Renewals", value: n(m.renewals), extra: rangeWords(), trend: trend(m.renewals, m.renewals_prev), means: "Plans that renewed and charged again." }),
        tile({ label: "Cancellations", value: n(m.cancellations), extra: rangeWords(), trend: trend(m.cancellations, m.cancellations_prev, { goodWhenUp: false }), means: "People who turned off renewal. Their plan runs to the end of what they paid for." }),
        tile({ label: "Refunds", pending: V12, means: "Purchases Apple refunded. Today they are counted inside cancellations." }),
        tile({ label: "Free to paid", value: pct(m.conversion.rate), extra: n(m.conversion.paid) + " of " + n(m.conversion.signups) + " new accounts " + rangeWords() + ". All time: " + pct(m.conversion_all_time.rate), means: "Share of new accounts that became paying subscribers." }),
        tile({ label: "Paywall to purchase", pending: V12, means: "Of people who saw the plans screen, the share who bought one." })
      ),
      h("div", { class: "panels" },
        panel("Active subscribers by plan", "Paying people right now, by plan.", barList(m.by_plan.map(function (p) { return { label: p.plan, value: p.count }; }), { empty: "No paying subscribers yet." })),
        panel("Left out", null, h("p", { class: "means", text: m.sandbox_events_left_out ? n(m.sandbox_events_left_out) + " test purchase " + plural(m.sandbox_events_left_out, "event", "events") + " (TestFlight and sandbox) " + rangeWords() + " are not counted anywhere on this page." : "No test purchases " + rangeWords() + "." }))
      ),
    ];
  }

  function quality(d) {
    var q = d.quality;
    var weeks = q.thumbs_by_week;
    return [
      h("div", { class: "tiles" },
        tile({ label: "Thumbs-up rate", value: q.thumbs.rate === null ? "No ratings yet" : pct(q.thumbs.rate), extra: n(q.thumbs.up) + " up, " + n(q.thumbs.down) + " down", trend: trend(q.thumbs.rate, q.thumbs_prev && q.thumbs_prev.rate, { points: true }), means: "Of the advice cards people rated, the share they gave a thumbs up." }),
        tile({ label: "Scans that didn't finish", value: n(q.not_finished), extra: q.not_finished_rate === null ? "" : pct(q.not_finished_rate) + " of " + n(q.started) + " started", means: "Started but no result: a photo that wasn't an outfit, an error, or the app closed early." }),
        tile({ label: "Median scan time", value: secs(q.scan_seconds_median), extra: q.scan_seconds_count ? "Across " + n(q.scan_seconds_count) + " scans" : null, means: "From sending the photo to the saved result. Half of scans are faster than this." }),
        tile({ label: "Slowest scan", value: secs(q.scan_seconds_slowest), extra: rangeWords(), means: "The longest wait for a result in this period." }),
        tile({ label: "Error types", pending: V12, means: "Why a scan didn't finish: not an outfit, a timeout, or a server error." })
      ),
      h("div", { class: "panels" },
        panel("Thumbs up and down by week", "Each column is a week starting on the day shown. Hover for the counts.", weeks.some(function (w) { return w.up + w.down > 0; })
          ? columns(weeks.map(function (w) { return shortDay(w.week); }), weeks.map(function (w) { return w.rate === null ? 0 : Math.round(w.rate * 100); }), function (v) { return Math.round(v) + "%"; }, function (i) { return "Week of " + shortDay(weeks[i].week) + ": " + weeks[i].up + " up, " + weeks[i].down + " down"; })
          : empty("No ratings " + rangeWords() + ".")),
        panel("Scans that didn't finish, by day", "Started but no result.", columns(d.series.days.map(shortDay), q.daily_not_finished, n)),
        panel("The 20 most thumbs-downed cards", "Grouped by the kind of advice, the occasion and the garment, with the words the card showed.", table([
          { name: "Card", get: function (r) { return h("div", null, h("strong", { text: r.text }), r.why ? h("div", { class: "muted small", text: r.why }) : null); } },
          { name: "Occasion", get: function (r) { return r.occasion; } },
          { name: "Garment", get: function (r) { return r.garment; } },
          { name: "Down", num: true, get: function (r) { return n(r.downs); } },
          { name: "Up", num: true, get: function (r) { return n(r.ups); } },
        ], q.most_downed, { empty: "No thumbs down " + rangeWords() + "." }), { wide: true })
      ),
    ];
  }

  function costs(d) {
    var c = d.costs;
    return [
      h("div", { class: "tiles" },
        tile({ label: "AI cost", value: money(c.range_cost, true), extra: n(c.range_scans_started) + " scans started " + rangeWords(), trend: trend(c.range_cost, c.range_cost_prev, { goodWhenUp: false }), means: "Every scan started calls the AI, finished or not.", badge: "Estimate" }),
        tile({ label: "Cost per scan", value: money(c.per_scan, true), means: "A fixed estimate until the app records the real cost of each scan.", badge: "Estimate" }),
        tile({ label: "Real cost per scan", pending: V12, means: "The actual AI bill for each scan, from the tokens it used." }),
        tile({ label: "Cost vs revenue", value: money(c.cost_28d, true) + " vs " + (c.revenue_28d === null ? "unknown" : money(c.revenue_28d, true)), extra: "Last 28 days", means: "AI cost next to revenue from RevenueCat over the same 28 days.", badge: "Estimate" }),
        tile({ label: "Margin", value: c.margin_28d === null ? null : pct(c.margin_28d), pending: c.margin_28d === null ? (c.revenue_28d === null ? "Needs the RevenueCat key" : "No revenue yet") : null, extra: "Last 28 days", means: "What is left of revenue after AI cost, as a share of revenue. Apple's cut is not taken out.", badge: "Estimate" })
      ),
      panel("AI cost by day", "Estimated at $0.08 for every scan started.", columns(d.series.days.map(shortDay), c.daily_cost, function (v) { return money(v, v > 0 && v < 10); }, null, true), { wide: true, badge: "Estimate" }),
    ];
  }

  function users(d) {
    var cols = [
      { key: "email", name: "Email" },
      { key: "signed_up", name: "Signed up" },
      { key: "method", name: "Sign-in method" },
      { key: "scans", name: "Scans", num: true },
      { key: "free_used", name: "Free scans used", num: true },
      { key: "plan", name: "Plan" },
      { key: "last_active", name: "Last active" },
    ];
    var body = h("tbody");
    var count = h("p", { class: "means" });
    function rows() {
      var q = state.usersQuery.trim().toLowerCase();
      var list = d.users.filter(function (u) {
        return !q || [u.email, u.method, u.plan, u.relay ? "apple private relay" : "", u.team ? "team" : ""].join(" ").toLowerCase().indexOf(q) >= 0;
      });
      var k = state.usersSort.key, dir = state.usersSort.dir;
      list.sort(function (a, b) {
        var x = a[k], y = b[k];
        if (x === null || x === undefined) x = "";
        if (y === null || y === undefined) y = "";
        return (typeof x === "number" ? x - y : String(x).localeCompare(String(y))) * dir;
      });
      return list;
    }
    function fill() {
      var list = rows();
      body.textContent = "";
      list.forEach(function (u) {
        body.appendChild(h("tr", null,
          h("td", { class: "email-cell" }, h("span", { class: "email", text: u.email || "(no email)" }), u.relay ? h("span", { class: "tag", text: "Apple private relay" }) : null, u.team ? h("span", { class: "tag", text: "Team" }) : null),
          h("td", { "data-label": "Signed up", text: dateOnly(u.signed_up) }),
          h("td", { "data-label": "Sign-in method", text: u.method }),
          h("td", { class: "num", "data-label": "Scans", text: n(u.scans) }),
          h("td", { class: "num", "data-label": "Free scans used", text: n(u.free_used) }),
          h("td", { "data-label": "Plan", text: u.plan }),
          h("td", { "data-label": "Last active", text: u.last_active ? dateTime(u.last_active) : "Never" })
        ));
      });
      count.textContent = list.length + " of " + d.users.length + " " + plural(d.users.length, "account", "accounts") + ". Team accounts (yours, Apple's review account and test accounts) are listed but left out of every other number." +
        (d.unconfirmed_left_out ? " " + n(d.unconfirmed_left_out) + " " + plural(d.unconfirmed_left_out, "email was", "emails were") + " sent a code that was never entered, usually a mistyped address; " + plural(d.unconfirmed_left_out, "it isn't", "they aren't") + " an account and " + plural(d.unconfirmed_left_out, "isn't", "aren't") + " listed or counted." : "");
      sortPick.value = state.usersSort.key + ":" + state.usersSort.dir;
      head.querySelectorAll("th").forEach(function (th) {
        var on = th.dataset.key === state.usersSort.key;
        th.setAttribute("aria-sort", on ? (state.usersSort.dir > 0 ? "ascending" : "descending") : "none");
      });
    }
    var head = h("tr", null, cols.map(function (c) {
      return h("th", { class: c.num ? "num" : null, "data-key": c.key, scope: "col" }, h("button", { type: "button", class: "sort", onclick: function () {
        if (state.usersSort.key === c.key) state.usersSort.dir *= -1; else state.usersSort = { key: c.key, dir: c.num || c.key === "signed_up" || c.key === "last_active" ? -1 : 1 };
        fill();
      } }, c.name, h("span", { class: "sort-mark", "aria-hidden": "true" })));
    }));
    var search = h("input", { type: "search", placeholder: "Search email, plan or sign-in method", "aria-label": "Search accounts", value: state.usersQuery, oninput: function (e) { state.usersQuery = e.target.value; fill(); } });
    // On a phone the table becomes cards, so sorting moves to this menu.
    var sortPick = h("select", { class: "sort-pick", "aria-label": "Sort by", onchange: function (e) {
      var parts = e.target.value.split(":");
      state.usersSort = { key: parts[0], dir: Number(parts[1]) };
      fill();
    } }, [
      ["signed_up:-1", "Newest sign-up first"], ["signed_up:1", "Oldest sign-up first"], ["last_active:-1", "Most recently active"],
      ["scans:-1", "Most scans"], ["free_used:-1", "Most free scans used"], ["email:1", "Email A to Z"], ["plan:1", "Plan A to Z"], ["method:1", "Sign-in method"],
    ].map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
    var exportBtn = h("button", { type: "button", class: "secondary", onclick: function () { exportCsv(rows()); } }, "Export CSV");
    var top = rightNow(d.overview.people, false);
    var out = panel("Accounts", null, h("div", null,
      h("div", { class: "table-tools" }, search, sortPick, exportBtn),
      count,
      h("div", { class: "table-wrap" }, h("table", { class: "users" }, h("thead", null, head), body))
    ), { wide: true });
    fill();
    return [top, out];
  }

  function exportCsv(list) {
    var cols = ["Email", "Apple private relay", "Team", "Signed up", "Sign-in method", "Scans", "Free scans used", "Plan", "Last active"];
    var esc = function (v) {
      v = v === null || v === undefined ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // keep spreadsheets from running it as a formula
      return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    var lines = [cols.join(",")].concat(list.map(function (u) {
      return [u.email, u.relay ? "yes" : "no", u.team ? "yes" : "no", u.signed_up, u.method, u.scans, u.free_used, u.plan, u.last_active || ""].map(esc).join(",");
    }));
    var blob = new Blob([lines.join("\n")], { type: "text/csv" });
    var a = h("a", { href: URL.createObjectURL(blob), download: "second-look-accounts-" + new Date().toISOString().slice(0, 10) + ".csv" });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---- Bonus scans ------------------------------------------------------------------------
  // The address stays in this page's memory only, never in storage. The
  // server hashes it and keeps the hash and the amount, never the address.
  var grant = { email: "", amount: "", confirming: false, busy: false, error: null, result: null };
  function bonus() {
    var email = h("input", { type: "email", autocomplete: "off", spellcheck: "false", value: grant.email, oninput: function (e) { grant.email = e.target.value; grant.confirming = false; grant.error = null; } });
    var amount = h("input", { type: "number", inputmode: "numeric", min: "1", max: String(MAX_GRANT), step: "1", value: grant.amount, oninput: function (e) { grant.amount = e.target.value; grant.confirming = false; grant.error = null; } });
    function check() {
      var em = grant.email.trim(), am = Number(grant.amount);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return "Enter their email address.";
      if (!Number.isInteger(am) || am < 1 || am > MAX_GRANT) return "Enter a whole number from 1 to " + MAX_GRANT + ".";
      return null;
    }
    async function send() {
      grant.busy = true; grant.error = null; paint();
      var r = await window.SLAdmin.load({ action: "grant_bonus", email: grant.email.trim(), amount: Number(grant.amount) });
      grant.busy = false; grant.confirming = false;
      if (!r) return; // signed out
      if (r.error) { grant.error = r.error; paint(); return; }
      grant.result = { email: grant.email.trim(), r: r };
      grant.email = ""; grant.amount = "";
      paint();
    }
    var form = h("form", { class: "grant-form", onsubmit: function (e) {
      e.preventDefault();
      var problem = check();
      if (problem) { grant.error = problem; paint(); return; }
      grant.confirming = true; grant.error = null; paint();
    } },
      h("label", null, "Their email address", email),
      h("label", null, "Bonus free scans (1 to " + MAX_GRANT + ")", amount),
      grant.confirming
        ? h("div", { class: "grant-confirm" },
            h("p", { text: "Give " + Number(grant.amount) + " bonus free " + plural(Number(grant.amount), "scan", "scans") + " to " + grant.email.trim() + "?" }),
            h("div", { class: "grant-buttons" },
              h("button", { type: "button", class: "primary", disabled: grant.busy, onclick: send }, grant.busy ? "Giving..." : "Yes, give them"),
              h("button", { type: "button", class: "link", disabled: grant.busy, onclick: function () { grant.confirming = false; paint(); } }, "Cancel")))
        : h("button", { type: "submit", class: "primary" }, "Give bonus scans"),
      grant.error ? h("p", { class: "message", role: "status", text: grant.error }) : null
    );
    var out = [panel("Give bonus free scans", "Adds to what this person can scan for free, on top of everyone's free scans. It stays if they delete their account and sign up again with the same address. Subscribers are not affected.", form)];
    if (grant.result) {
      var r = grant.result.r;
      var lines = [
        h("p", { class: "grant-done", text: "Done. " + grant.result.email + " got " + r.granted + " bonus free " + plural(r.granted, "scan", "scans") + "." }),
        h("ul", { class: "grant-facts" },
          h("li", { text: "Free scans in total: " + (r.total_allowance === null ? "can't read the setting right now" : r.total_allowance + " (" + r.free_scan_limit + " for everyone + " + r.bonus_free_scans + " bonus)") }),
          h("li", { text: "Free scans used: " + r.scans_used }),
          r.remaining === null ? null : h("li", { text: "Free scans left: " + r.remaining })),
        h("p", { class: "note", text: r.account_found
          ? (r.sign_in === "apple" ? "They have an account with Sign in with Apple; it covers that too." : "They have an account with this address.")
          : "No account uses this address yet. The scans will be there when they sign up with it." }),
      ];
      out.push(panel("Last grant", null, h("div", null, lines)));
    }
    out.push(panel("Good to know", null, h("ul", { class: "grant-facts" },
      h("li", { text: "Gmail addresses with dots or a +tag count as the same person." }),
      h("li", { text: "Someone using Sign in with Apple with Hide My Email has a private relay address. Copy it from the Users tab." }),
      h("li", { text: "Every grant is logged with a one-way code for the address and the amount, never the address itself." }),
      h("li", { text: "One grant is at most " + MAX_GRANT + ". Give more in a second grant if you mean it." }))));
    return out;
  }

  var VIEWS = { overview: overview, growth: growth, usage: usage, money: moneyTab, quality: quality, costs: costs, users: users, bonus: bonus };

  // ---- Shell --------------------------------------------------------------------------
  var root, main, asOf, status, navButtons = {};
  function shell() {
    var app = document.getElementById("app");
    app.textContent = "";
    var nav = h("nav", { class: "nav", "aria-label": "Sections" },
      h("div", { class: "brand nav-brand" }, h("img", { src: "../icon.png", alt: "", width: "28", height: "28" }), h("span", { text: "Second Look" })),
      h("ul", null, TABS.map(function (t) {
        var b = h("button", { type: "button", class: "tab", onclick: function () { go(t.id); } }, icon(t.icon), h("span", { text: t.name }));
        navButtons[t.id] = b;
        return h("li", null, b);
      })),
      h("button", { type: "button", class: "link nav-signout", onclick: function () { window.SLAdmin.signOut(); } }, "Log out")
    );
    asOf = h("span", { class: "as-of" });
    status = h("span", { class: "status", role: "status" });
    var picker = h("div", { class: "segmented", role: "group", "aria-label": "Date range" }, RANGES.map(function (r) {
      return h("button", { type: "button", "data-range": r[0], "aria-pressed": String(state.range === r[0]), onclick: function () { setRange(r[0]); } }, r[1]);
    }));
    var themeBtn = h("button", { type: "button", class: "icon-btn", "aria-label": "Switch light or dark", title: "Switch light or dark", onclick: toggleTheme }, icon("M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"));
    var top = h("header", { class: "topbar" },
      h("div", { class: "topbar-left" }, h("h1", { class: "page-title" }), h("p", { class: "page-line" })),
      h("div", { class: "topbar-right" }, picker, h("div", { class: "updated" }, asOf, status), themeBtn, h("button", { type: "button", class: "link top-signout", onclick: function () { window.SLAdmin.signOut(); } }, "Log out"))
    );
    main = h("main", { class: "content", id: "content", tabindex: "-1" });
    root = h("div", { class: "layout" }, nav, h("div", { class: "main-col" }, top, main));
    app.appendChild(root);
  }

  function toggleTheme() {
    var cur = document.documentElement.getAttribute("data-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    var next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("sl-admin-theme", next); } catch (e) { /* ignore */ }
  }
  try { var th = localStorage.getItem("sl-admin-theme"); if (th) document.documentElement.setAttribute("data-theme", th); } catch (e) { /* ignore */ }

  function go(tab) {
    state.tab = tab;
    remember();
    if (history.replaceState) history.replaceState(null, "", "#" + tab);
    paint();
    window.scrollTo(0, 0);
  }
  async function setRange(r) {
    if (r === state.range) return;
    state.range = r;
    remember();
    root.querySelectorAll(".segmented button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.range === r)); });
    await refresh();
  }

  function paint() {
    var t = TABS.filter(function (x) { return x.id === state.tab; })[0] || TABS[0];
    for (var id in navButtons) navButtons[id].setAttribute("aria-current", id === t.id ? "page" : "false");
    root.querySelector(".page-title").textContent = t.name;
    root.querySelector(".page-line").textContent = t.line;
    main.textContent = "";
    if (!state.data) {
      main.appendChild(state.error ? h("p", { class: "empty", text: state.error }) : h("p", { class: "empty", text: "Loading the numbers..." }));
      return;
    }
    var d = state.data;
    if (d.team_left_out && t.id !== "users") {
      main.appendChild(h("p", { class: "note", text: "Showing " + (d.range.all_time ? "all time, since " + shortDay(d.range.start) : shortDay(d.range.start) + " to " + shortDay(d.range.end)) + ", Eastern time. Your own account, Apple's review account and test accounts are left out." }));
    }
    add(main, VIEWS[t.id](d));
  }

  function stamp() {
    if (!state.data) return;
    asOf.textContent = "As of " + new Date(state.data.as_of).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
    asOf.title = "Last updated " + dateTime(state.data.as_of) + ". Refreshes every minute.";
  }

  async function refresh(quiet) {
    if (state.loading) return;
    state.loading = true;
    status.textContent = quiet ? "" : "Updating...";
    var d = await window.SLAdmin.load({ action: "metrics", range: state.range });
    state.loading = false;
    if (!d) return; // signed out
    if (d.error) {
      status.textContent = "Couldn't update. Showing the last numbers.";
      if (!state.data) { state.error = d.error; paint(); }
      return;
    }
    status.textContent = "";
    state.error = null;
    var keepScroll = window.scrollY;
    state.data = d;
    stamp();
    if (!(quiet && state.tab === "bonus") && !(quiet && state.tab === "users" && document.activeElement && document.activeElement.type === "search")) paint();
    if (quiet) window.scrollTo(0, keepScroll);
  }

  window.SLAdmin.render = function () {
    shell();
    paint();
    refresh();
  };
  window.SLAdmin.refresh = function () { return refresh(true); };
  window.addEventListener("sl-admin-signed-out", function () { state.data = null; state.usersQuery = ""; grant = { email: "", amount: "", confirming: false, busy: false, error: null, result: null }; hideTip(); });
})();
