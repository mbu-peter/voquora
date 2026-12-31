(function () {
  "use strict";

  var script = document.currentScript;
  var key = script && script.getAttribute("data-key");
  var apiBase = script && script.getAttribute("data-api");
  if (!key) return;
  window.__voquoraLoadedKeys = window.__voquoraLoadedKeys || {};
  var loadedFlag = "k:" + key;
  if (window.__voquoraLoadedKeys[loadedFlag]) return;
  window.__voquoraLoadedKeys[loadedFlag] = true;

  apiBase = apiBase || "https://YOUR-VOQUORA-API-DOMAIN/api/v1";
  var storageKey = "voquora_session_" + key;
  var attributionKey = storageKey + "_attribution";
  var UTM_FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
  var analyticsActive = window.voquoraConsent === true;
  var active = true;
  var sessionId = null;
  var params = new URLSearchParams(window.location.search);
  var attribution = {};

  function attributionValue(name) {
    var value = attribution[name];
    if (!value && UTM_FIELDS.indexOf(name) !== -1) value = params.get(name);
    return value ? String(value).slice(0, 150) : null;
  }

  function createSession() {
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
  }

  function captureFirstTouch() {
    try {
      attribution = JSON.parse(sessionStorage.getItem(attributionKey) || "{}");
      if (!attribution.utm_source && UTM_FIELDS.some(function (name) { return params.has(name); })) {
        UTM_FIELDS.forEach(function (name) {
          var value = params.get(name);
          attribution[name] = value ? value.slice(0, 150) : null;
        });
        sessionStorage.setItem(attributionKey, JSON.stringify(attribution));
      }
    } catch (_) {
      attribution = {};
      UTM_FIELDS.forEach(function (name) {
        var value = params.get(name);
        attribution[name] = value ? value.slice(0, 150) : null;
      });
    }
    window.voquoraAttribution = attribution;
  }

  if (analyticsActive) {
    createSession();
    captureFirstTouch();
  }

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

  function cleanReferrer(value) {
    if (!value) return null;
    try {
      return new URL(value).origin;
    } catch (_) {
      return null;
    }
  }

  function send(eventName) {
    if (!active || !analyticsActive || !sessionId) return;
    var payload = {
      event_name: eventName,
      page_url: cleanUrl(window.location.href),
      page_title: document.title.slice(0, 300),
      referrer: cleanReferrer(document.referrer),
      session_id: sessionId,
      device: device,
      utm_source: attributionValue("utm_source"),
      utm_medium: attributionValue("utm_medium"),
      utm_campaign: attributionValue("utm_campaign"),
      utm_term: attributionValue("utm_term"),
      utm_content: attributionValue("utm_content")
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

  if (analyticsActive) send("page_view");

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


  function loadLeadWidgets() {
    if (!active || !apiBase || !key) return;
    fetch(apiBase.replace(/\/+$/, "") + "/public/websites/" + encodeURIComponent(key) + "/widgets", {
      credentials: "omit",
      mode: "cors"
    }).then(function (response) {
      if (!response.ok) throw new Error("Widget configuration unavailable");
      return response.json();
    }).then(function (data) {
      if (!active || !data || !Array.isArray(data.widgets)) return;
      function mountAll() {
        if (!active) return;
        data.widgets.forEach(function (widget) { mountLeadWidget(widget); });
      }
      if (document.body) mountAll();
      else document.addEventListener("DOMContentLoaded", mountAll, { once: true });
    }).catch(function () {});
  }

  function mountLeadWidget(widget) {
    if (!widget || !widget.settings || document.getElementById("voquora-widget-host-" + widget.id)) return;
    var settings = widget.settings;
    var position = settings.position === "bottom-left" ? "bottom-left" : "bottom-right";
    var container = document.getElementById("voquora-widget-root-" + position);
    if (!container) {
      container = document.createElement("div");
      container.id = "voquora-widget-root-" + position;
      container.style.cssText = "position:fixed;z-index:2147483000;bottom:20px;" +
        (position === "bottom-left" ? "left:20px;align-items:flex-start;" : "right:20px;align-items:flex-end;") +
        "display:flex;flex-direction:column;gap:12px;pointer-events:none;";
      document.body.appendChild(container);
    }
    var host = document.createElement("div");
    host.id = "voquora-widget-host-" + widget.id;
    host.style.cssText = "display:flex;flex-direction:column;align-items:" +
      (position === "bottom-left" ? "flex-start;" : "flex-end;") + "pointer-events:auto;";
    container.appendChild(host);
    var root = host.attachShadow ? host.attachShadow({mode:"open"}) : host;
    var style = document.createElement("style");
    style.textContent = [
      ":host{font-family:Arial,Helvetica,sans-serif;color:#202923}*{box-sizing:border-box}",
      ".launch{border:0;border-radius:999px;background:"+settings.accent_color+";color:white;padding:14px 20px;font-size:14px;font-weight:600;box-shadow:0 8px 28px #17251f30;cursor:pointer;transition:transform .18s}",
      ".launch:hover{transform:translateY(-2px)}.panel{width:min(360px,calc(100vw - 32px));margin-bottom:12px;background:white;border:1px solid #e7e9e4;border-radius:18px;box-shadow:0 18px 55px #17251f25;overflow:hidden}",
      ".panel[hidden]{display:none}.panel:not([hidden]){animation:voquora-in .18s ease-out}@keyframes voquora-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}.head{position:relative;padding:19px 20px;background:"+settings.accent_color+";color:white}",
      ".head h2{font-size:18px;margin:0 32px 6px 0}.head p{font-size:12px;line-height:1.5;margin:0;color:#ffffffdc}",
      ".close{position:absolute;right:14px;top:12px;border:0;border-radius:50%;width:30px;height:30px;background:#ffffff25;color:white;font-size:20px;cursor:pointer}",
      "form{padding:18px 20px 20px;display:grid;gap:11px}label{display:grid;gap:5px;font-size:12px;font-weight:600;color:#48534b}",
      "input,textarea{width:100%;border:1px solid #dfe3dc;border-radius:9px;padding:10px 11px;background:white;color:#202923;font:13px Arial;outline:none}",
      "input:focus,textarea:focus{border-color:"+settings.accent_color+";box-shadow:0 0 0 3px "+settings.accent_color+"22}",
      "textarea{min-height:72px;resize:vertical}.consent{display:flex;grid-template-columns:auto 1fr;align-items:start;gap:8px;font-size:11px;line-height:1.5;font-weight:400}",
      ".consent input{width:15px;height:15px;margin:1px 0 0;accent-color:"+settings.accent_color+"}",
      ".submit{border:0;border-radius:9px;padding:12px;background:"+settings.accent_color+";color:white;font-size:13px;font-weight:650;cursor:pointer}",
      ".submit:disabled{opacity:.6;cursor:wait}.status{font-size:12px;line-height:1.5;color:#a33b35;min-height:16px}",
      ".success{padding:26px 20px;text-align:center;color:#435248;font-size:13px;line-height:1.6}",
      ".trap{position:absolute!important;left:-10000px!important;width:1px!important;height:1px!important;overflow:hidden!important}",
      "@media(prefers-reduced-motion:reduce){.launch{transition:none}.launch:hover{transform:none}.panel:not([hidden]){animation:none}}"
    ].join("");
    root.appendChild(style);

    var panel = document.createElement("section");
    panel.className = "panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", settings.headline || "Contact form");
    var header = document.createElement("div");
    header.className = "head";
    var title = document.createElement("h2");
    title.textContent = settings.headline || "Let's talk";
    var intro = document.createElement("p");
    intro.textContent = settings.description || "Send us an enquiry.";
    var close = document.createElement("button");
    close.type = "button";
    close.className = "close";
    close.setAttribute("aria-label", "Close enquiry form");
    close.textContent = "×";
    header.append(title, intro, close);

    var form = document.createElement("form");
    function addField(labelText, type, name, required, maxLength, minLength) {
      var label = document.createElement("label");
      label.appendChild(document.createTextNode(labelText));
      var input = document.createElement("input");
      input.type = type;
      input.name = name;
      input.required = !!required;
      if (maxLength) input.maxLength = maxLength;
      if (minLength) input.minLength = minLength;
      input.autocomplete = name === "name" ? "name" : name === "email" ? "email" : name === "phone" ? "tel" : "off";
      label.appendChild(input);
      form.appendChild(label);
    }
    addField("Your name", "text", "name", true, 160, 2);
    addField("Email address", "email", "email", true, 254);
    addField("Phone (optional)", "tel", "phone", false, 40);

    var messageLabel = document.createElement("label");
    messageLabel.appendChild(document.createTextNode("How can we help? (optional)"));
    var message = document.createElement("textarea");
    message.name = "message";
    message.maxLength = 3000;
    messageLabel.appendChild(message);
    form.appendChild(messageLabel);

    var trapLabel = document.createElement("label");
    trapLabel.className = "trap";
    trapLabel.setAttribute("aria-hidden", "true");
    trapLabel.appendChild(document.createTextNode("Leave empty"));
    var trap = document.createElement("input");
    trap.name = "website";
    trap.tabIndex = -1;
    trap.autocomplete = "off";
    trapLabel.appendChild(trap);
    form.appendChild(trapLabel);

    var consentLabel = document.createElement("label");
    consentLabel.className = "consent";
    var consent = document.createElement("input");
    consent.type = "checkbox";
    consent.required = true;
    var consentText = document.createElement("span");
    consentText.textContent = "I agree that this business may contact me about this enquiry.";
    consentLabel.append(consent, consentText);
    form.appendChild(consentLabel);

    var status = document.createElement("div");
    status.className = "status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    var submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "submit";
    submit.textContent = settings.button_text || "Send enquiry";
    form.append(status, submit);
    panel.append(header, form);

    var launcher = document.createElement("button");
    launcher.type = "button";
    launcher.className = "launch";
    launcher.textContent = settings.launcher_text || "Get in touch";
    launcher.setAttribute("aria-expanded", "false");
    launcher.setAttribute("aria-controls", "voquora-lead-panel-" + widget.id);
    panel.id = "voquora-lead-panel-" + widget.id;
    root.append(panel, launcher);

    function closePanel() {
      panel.hidden = true;
      launcher.setAttribute("aria-expanded", "false");
      launcher.focus();
    }
    close.addEventListener("click", closePanel);
    launcher.addEventListener("click", function () {
      panel.hidden = !panel.hidden;
      launcher.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) {
        send("widget_interaction");
        form.querySelector("input[name=name]").focus();
      }
    });
    panel.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closePanel();
    });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!form.reportValidity() || !active) return;
      submit.disabled = true;
      status.textContent = "";
      var payload = {
        name: form.querySelector("input[name=name]").value.trim(),
        email: form.querySelector("input[name=email]").value.trim(),
        phone: form.querySelector("input[name=phone]").value.trim() || null,
        message: form.querySelector("textarea[name=message]").value.trim() || null,
        page_url: cleanUrl(window.location.href),
        referrer: cleanReferrer(document.referrer),
        utm_source: attributionValue("utm_source"),
        utm_medium: attributionValue("utm_medium"),
        utm_campaign: attributionValue("utm_campaign"),
        utm_content: attributionValue("utm_content"),
        consent_to_contact: consent.checked,
        widget_id: widget.id,
        website: trap.value
      };
      try {
        var response = await fetch(apiBase.replace(/\/+$/, "") + "/public/websites/" + encodeURIComponent(key) + "/leads", {
          method: "POST",
          mode: "cors",
          headers: {"Content-Type":"text/plain"},
          body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error("Submission failed");
        var result = await response.json();
        form.replaceChildren();
        var success = document.createElement("div");
        success.className = "success";
        success.setAttribute("role", "status");
        success.tabIndex = -1;
        success.textContent = result.message || "Thank you. Your enquiry has been sent.";
        form.appendChild(success);
        success.focus();
        send("lead_submitted");
      } catch (_) {
        status.textContent = "We couldn't send your enquiry. Please try again in a moment.";
        submit.disabled = false;
      }
    });
    send("widget_impression");
  }

  loadLeadWidgets();

  window.voquoraEnable = function () {
    if (analyticsActive) return;
    analyticsActive = true;
    createSession();
    captureFirstTouch();
    send("page_view");
  };

  window.voquoraDisable = function () {
    analyticsActive = false;
    sessionId = null;
    attribution = {};
    try {
      sessionStorage.removeItem(storageKey);
      sessionStorage.removeItem(attributionKey);
    } catch (_) {}
    delete window.voquoraAttribution;
  };

  window.addEventListener("voquora:consent-granted", window.voquoraEnable);
  window.addEventListener("voquora:consent-revoked", window.voquoraDisable);
})();
