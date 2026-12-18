(function () {
  "use strict";

  var script = document.currentScript;
  var key = script && script.getAttribute("data-key");
  var apiBase = script && script.getAttribute("data-api");
  if (!key || window.voquoraConsent !== true) return;

  apiBase = apiBase || "https://YOUR-VOQUORA-API-DOMAIN/api/v1";
  var storageKey = "voquora_session_" + key;
  var sessionId;

  try {
    sessionId = sessionStorage.getItem(storageKey);
    if (!sessionId) {
      sessionId = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : String(Date.now()) + Math.random().toString(36).slice(2);
      sessionStorage.setItem(storageKey, sessionId);
    }
  } catch (_) {
    sessionId = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : String(Date.now()) + Math.random().toString(36).slice(2);
  }

  var active = true;
  var params = new URLSearchParams(window.location.search);
  var ua = navigator.userAgent || "";
  var device = /tablet|ipad/i.test(ua) ? "tablet"
    : /mobile|android|iphone/i.test(ua) ? "mobile" : "desktop";

  function cleanUrl(value) {
    if (!value) return null;
    try {
      var parsed = new URL(value);
      return (parsed.origin + parsed.pathname).slice(0, 2048);
    } catch (_) {
      return null;
    }
  }

  function send(eventName) {
    if (!active) return;
    var payload = {
      event_name: eventName,
      page_url: cleanUrl(window.location.href),
      page_title: document.title.slice(0, 300),
      referrer: cleanUrl(document.referrer),
      session_id: sessionId,
      device: device,
      utm_source: params.get("utm_source"),
      utm_medium: params.get("utm_medium"),
      utm_campaign: params.get("utm_campaign"),
      utm_term: params.get("utm_term"),
      utm_content: params.get("utm_content")
    };

    var body = JSON.stringify(payload);
    var endpoint = apiBase.replace(/\/$/, "") + "/public/website-events/" + encodeURIComponent(key);

    if (navigator.sendBeacon) {
      navigator.sendBeacon(endpoint, new Blob([body], { type: "text/plain" }));
    } else {
      fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        keepalive: true,
        headers: { "Content-Type": "text/plain" },
        body: body
      }).catch(function () {});
    }
  }

  send("page_view");

  window.voquoraTrack = function (eventName) {
    var allowed = [
      "widget_impression", "widget_interaction", "feedback_started",
      "feedback_submitted", "testimonial_clicked", "lead_submitted", "conversion"
    ];
    if (allowed.indexOf(eventName) !== -1) send(eventName);
  };

  var lastUrl = window.location.href;

  function trackNavigation() {
    if (window.location.href === lastUrl) return;
    lastUrl = window.location.href;
    params = new URLSearchParams(window.location.search);
    send("page_view");
  }

  ["pushState", "replaceState"].forEach(function (method) {
    var original = history[method];
    history[method] = function () {
      var result = original.apply(this, arguments);
      trackNavigation();
      return result;
    };
  });

  window.addEventListener("popstate", trackNavigation);

  window.voquoraDisable = function () {
    active = false;
    try { sessionStorage.removeItem(storageKey); } catch (_) {}
    delete window.voquoraTrack;
  };

  window.addEventListener("voquora:consent-revoked", window.voquoraDisable);
})();