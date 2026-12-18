// Second Look admin dashboard. This page holds no data and no secret key.
// The key below is the publishable key, the same one the app ships with; it
// only lets the page talk to Supabase Auth and call admin-metrics. Every
// number comes from admin-metrics, which refuses anyone who is not the admin
// with a passed authenticator step.
(function () {
  "use strict";
  var SUPABASE_URL = "https://claxjeprhgdvwsamfvoi.supabase.co";
  var PUBLISHABLE_KEY = "sb_publishable_JcZ3hBDOETDLkNrhk0x8vQ_43yiLLxf";
  var FUNCTION_URL = SUPABASE_URL + "/functions/v1/admin-metrics";
  var IDLE_LIMIT_MS = 30 * 60 * 1000;
  var REFRESH_MS = 60 * 1000;
  var ACTIVITY_KEY = "sl-admin-last-activity";
  // "Keep me logged in on this device for 30 days": the login is kept in this
  // browser's local storage until REMEMBER_KEY's time passes (the server also
  // stops accepting the authenticator step after 30 days). Otherwise it lives
  // in this tab only and ends after 30 idle minutes, as before.
  var REMEMBER_KEY = "sl-admin-remember-until";
  var REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;

  function rememberedUntil() { try { return Number(localStorage.getItem(REMEMBER_KEY) || 0); } catch (e) { return 0; } }
  function remembered() { return rememberedUntil() > Date.now(); }
  function forgetDevice() {
    try {
      localStorage.removeItem(REMEMBER_KEY);
      for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (k && k.indexOf("sl-admin-auth") === 0) localStorage.removeItem(k); }
    } catch (e) { /* storage off */ }
  }
  if (rememberedUntil() && !remembered()) forgetDevice(); // the 30 days are up
  // Supabase keeps the login wherever this says: this device, or this tab.
  var authStore = {
    getItem: function (k) { try { return (remembered() ? localStorage : sessionStorage).getItem(k); } catch (e) { return null; } },
    setItem: function (k, v) { try { (remembered() ? localStorage : sessionStorage).setItem(k, v); } catch (e) { /* storage off */ } },
    removeItem: function (k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) { /* storage off */ } },
  };

  var sb = window.supabase.createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { storage: authStore, storageKey: "sl-admin-auth", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  var $ = function (id) { return document.getElementById(id); };
  var steps = ["login-form", "enroll-form", "mfa-form"];
  var enrolling = null;
  var refreshTimer = null;

  function show(step, message, ok) {
    $("gate").hidden = false;
    $("app").hidden = true;
    steps.forEach(function (s) { $(s).hidden = s !== step; });
    $("gate-message").textContent = message || "";
    $("gate-message").className = "message" + (ok ? " ok" : "");
    $("gate-signout").hidden = step === "login-form";
    var first = $(step) && $(step).querySelector("input");
    if (first) setTimeout(function () { first.focus(); }, 0);
  }
  function busy(form, on) {
    var b = $(form).querySelector("button[type=submit]");
    if (b) b.disabled = on;
  }

  // ---- Idle logout ----------------------------------------------------------
  function touch() { try { sessionStorage.setItem(ACTIVITY_KEY, String(Date.now())); } catch (e) { /* storage off */ } }
  function idleFor() {
    var at = Number(sessionStorage.getItem(ACTIVITY_KEY) || 0);
    return at ? Date.now() - at : 0;
  }
  ["pointerdown", "keydown", "scroll", "touchstart", "mousemove"].forEach(function (ev) {
    window.addEventListener(ev, throttle(touch, 5000), { passive: true });
  });
  function throttle(fn, ms) {
    var last = 0;
    return function () { var n = Date.now(); if (n - last > ms) { last = n; fn(); } };
  }
  function checkIdle() {
    if (remembered()) return;
    if (idleFor() > IDLE_LIMIT_MS) signOut("Logged out after 30 minutes without activity.", true);
  }
  setInterval(checkIdle, 15000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) checkIdle(); });

  async function signOut(message, ok) {
    stopRefresh();
    enrolling = null;
    try { await sb.auth.signOut({ scope: "local" }); } catch (e) { /* already gone */ }
    forgetDevice();
    try { sessionStorage.removeItem(ACTIVITY_KEY); } catch (e) { /* storage off */ }
    window.dispatchEvent(new CustomEvent("sl-admin-signed-out"));
    show("login-form", message, ok);
  }
  $("gate-signout").addEventListener("click", function () { signOut(""); });

  // ---- Calling admin-metrics -----------------------------------------------
  async function callMetrics(body) {
    var s = (await sb.auth.getSession()).data.session;
    if (!s) return { status: 401, json: null };
    var res = await fetch(FUNCTION_URL, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: PUBLISHABLE_KEY, authorization: "Bearer " + s.access_token },
      body: JSON.stringify(body || {}),
      cache: "no-store",
    });
    var json = null;
    try { json = await res.json(); } catch (e) { /* not JSON */ }
    return { status: res.status, json: json };
  }

  // ---- Login steps -----------------------------------------------------------
  $("login-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    busy("login-form", true);
    $("gate-message").textContent = "";
    // Decide where the login is kept before Supabase writes it.
    forgetDevice();
    if ($("login-remember").checked) { try { localStorage.setItem(REMEMBER_KEY, String(Date.now() + REMEMBER_MS)); } catch (e) { /* storage off */ } }
    var r = await sb.auth.signInWithPassword({ email: $("login-email").value.trim(), password: $("login-password").value });
    $("login-password").value = "";
    busy("login-form", false);
    if (r.error) return show("login-form", "That email and password didn't work.");
    touch();
    afterPassword();
  });

  async function afterPassword() {
    // Ask the server first, so a non-admin account is turned away before any
    // authenticator setup is offered.
    var probe = await callMetrics({ action: "check" });
    if (probe.status === 200) return enterApp();
    var code = probe.json && probe.json.code;
    if (probe.status === 429) return signOut("Too many tries. Wait a minute and log in again.");
    if (code !== "needs_mfa" && code !== "mfa_too_old") return signOut(code === "not_admin" ? "This account does not have access." : "Couldn't check this account. Try again.");

    var aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data;
    if (aal && aal.currentLevel === "aal2" && code === "mfa_too_old") return signOut("Please log in again.", true);
    var factors = (await sb.auth.mfa.listFactors()).data;
    var verified = (factors && factors.totp || []).filter(function (f) { return f.status === "verified"; });
    if (verified.length) return show("mfa-form");
    return startEnroll();
  }

  async function startEnroll() {
    var all = (await sb.auth.mfa.listFactors()).data;
    var stale = (all && all.all || []).filter(function (f) { return f.status !== "verified"; });
    for (var i = 0; i < stale.length; i++) await sb.auth.mfa.unenroll({ factorId: stale[i].id });
    var r = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Second Look admin", issuer: "Second Look" });
    if (r.error) return signOut("Couldn't start the authenticator setup. Try again.");
    enrolling = r.data.id;
    $("enroll-qr").src = r.data.totp.qr_code;
    $("enroll-secret").textContent = r.data.totp.secret;
    show("enroll-form");
  }

  $("enroll-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    busy("enroll-form", true);
    var r = await sb.auth.mfa.challengeAndVerify({ factorId: enrolling, code: $("enroll-code").value.trim() });
    $("enroll-code").value = "";
    busy("enroll-form", false);
    if (r.error) return show("enroll-form", "That code didn't work. Codes change every 30 seconds; try the current one.");
    enrolling = null;
    $("enroll-secret").textContent = "";
    $("enroll-qr").removeAttribute("src");
    touch();
    afterMfa();
  });

  $("mfa-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    busy("mfa-form", true);
    var factors = (await sb.auth.mfa.listFactors()).data;
    var f = (factors && factors.totp || []).filter(function (x) { return x.status === "verified"; })[0];
    var r = f ? await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: $("mfa-code").value.trim() }) : { error: true };
    $("mfa-code").value = "";
    busy("mfa-form", false);
    if (r.error) return show("mfa-form", "That code didn't work. Codes change every 30 seconds; try the current one.");
    touch();
    afterMfa();
  });

  async function afterMfa() {
    var r = await callMetrics({ action: "check" });
    if (r.status === 200) return enterApp();
    return signOut(r.status === 429 ? "Too many tries. Wait a minute and log in again." : "Couldn't open the dashboard. Log in again.");
  }

  // ---- Signed in ---------------------------------------------------------------
  function stopRefresh() { if (refreshTimer) clearInterval(refreshTimer); refreshTimer = null; }

  window.SLAdmin = {
    load: async function (body) {
      var r = await callMetrics(body);
      if (r.status === 401) { signOut("Please log in again.", true); return null; }
      if (r.status === 403) { signOut(r.json && r.json.code === "mfa_too_old" ? "Please log in again." : "Access ended. Log in again.", true); return null; }
      if (r.status !== 200) return { error: (r.json && r.json.error) || "Couldn't load the numbers." };
      return r.json;
    },
    // Replaced by admin-ui.js, which draws the screens.
    render: function () {},
    refresh: function () {},
    signOut: function () { return signOut("", true); },
  };

  function enterApp() {
    $("gate").hidden = true;
    $("app").hidden = false;
    window.SLAdmin.render();
    stopRefresh();
    refreshTimer = setInterval(function () {
      if (!document.hidden) window.SLAdmin.refresh();
    }, REFRESH_MS);
  }

  // ---- Start -----------------------------------------------------------------
  (async function start() {
    if (!remembered() && idleFor() > IDLE_LIMIT_MS) return signOut("Logged out after 30 minutes without activity.", true);
    var s = (await sb.auth.getSession()).data.session;
    if (!s) return show("login-form");
    touch();
    afterPassword();
  })();
})();
