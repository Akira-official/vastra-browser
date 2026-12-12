// Vastra page helper. Opens one channel to the app and answers its requests:
//   extract  -> readable text for Helix
//   reader   -> a clean article (Mozilla Readability) for reader mode
//   mute     -> mute/unmute every audio and video element on the page
// It also tells the app, once, whether the page looks like an article.
// It never acts on its own beyond that.
(function () {
  if (window.top !== window) return;
  let port;
  try { port = browser.runtime.connectNative("vastra"); } catch (e) { return; }

  function readable() {
    const root = document.querySelector("article, main, [role=main]") || document.body;
    if (!root) return "";
    const clone = root.cloneNode(true);
    clone.querySelectorAll("script, style, noscript, svg, nav, footer, header, aside, form, iframe, [aria-hidden=true]").forEach(n => n.remove());
    let text = (clone.innerText || clone.textContent || "").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
    if (text.length < 400 && root !== document.body) text = (document.body.innerText || "").trim();
    return text.slice(0, 24000);
  }

  // Article -> flat list of blocks the app renders natively in its own type.
  function article() {
    let parsed = null;
    try {
      const doc = document.cloneNode(true);
      // Mobile sites (Wikipedia, docs) collapse sections with hidden="until-found"; Readability would drop them.
      doc.querySelectorAll("[hidden]").forEach((el) => { if (el.getAttribute("hidden") === "until-found" || el.closest("main, article, #content, #bodyContent")) el.removeAttribute("hidden"); });
      doc.querySelectorAll(".collapsible-block, .mf-section-0, [class*='mf-section-']").forEach((el) => { el.style.display = ""; el.removeAttribute("hidden"); });
      // Edit links, tables of contents and other page chrome.
      doc.querySelectorAll(".mw-editsection, .editsection, #toc, .toc, .mw-references-wrap sup, sup.reference, .navbox, .hatnote, .noprint").forEach((el) => el.remove());
      parsed = new Readability(doc, { charThreshold: 400 }).parse();
    } catch (e) {}
    if (!parsed || !parsed.content) return null;
    const box = document.createElement("div");
    box.innerHTML = parsed.content;
    const blocks = [];
    const push = (t, x, extra) => { x = (x || "").replace(/\s+/g, " ").trim(); if (x || t === "img") blocks.push(Object.assign({ t, x }, extra || {})); };
    const walk = (node) => {
      for (const el of node.children) {
        const tag = el.tagName.toLowerCase();
        if (/^h[1-3]$/.test(tag)) push("h", el.textContent);
        else if (/^h[4-6]$/.test(tag)) push("h4", el.textContent);
        else if (tag === "p") push("p", el.textContent);
        else if (tag === "blockquote") push("q", el.textContent);
        else if (tag === "pre") push("code", el.textContent);
        else if (tag === "li") push("li", el.textContent);
        else if (tag === "img" && el.src && el.src.startsWith("https")) push("img", el.alt || "", { src: el.src });
        else if (tag === "figure") {
          const img = el.querySelector("img");
          if (img && img.src && img.src.startsWith("https")) push("img", (el.querySelector("figcaption") || {}).textContent || img.alt || "", { src: img.src });
        } else walk(el);
      }
    };
    walk(box);
    return {
      title: parsed.title || document.title || "",
      byline: parsed.byline || "",
      site: parsed.siteName || location.hostname,
      excerpt: parsed.excerpt || "",
      lang: document.documentElement.lang || "",
      length: parsed.length || 0,
      blocks: blocks.slice(0, 1500)
    };
  }

  // Playback speed for every video/audio on the page.
  let rate = 1;
  function applySpeed() { document.querySelectorAll("video, audio").forEach(m => { try { m.playbackRate = rate; } catch (e) {} }); }
  document.addEventListener("play", e => { if (rate !== 1 && e.target && "playbackRate" in e.target) e.target.playbackRate = rate; }, true);

  // Higher contrast: firmer text and links without touching images.
  function setContrast(on) {
    let st = document.getElementById("vastra-contrast");
    if (!on) { if (st) st.remove(); return; }
    if (!st) { st = document.createElement("style"); st.id = "vastra-contrast"; (document.head || document.documentElement).appendChild(st); }
    st.textContent = "html{filter:contrast(1.12)} p,li,td,dd,span,blockquote{color:inherit;font-weight:450} a{text-decoration:underline !important;text-underline-offset:2px}" +
      "img,video,picture,canvas,svg{filter:contrast(.893)}";
  }

  // ---------------------------------------------------------------- dark pages
  // Sites with their own dark theme get it from Gecko (prefers-color-scheme). For the rest, when
  // "Dark mode for all sites" is on, the page is inverted while pictures and video keep their colours.
  let darkOn = false;
  function lum(c) {
    const m = String(c || "").match(/[\d.]+/g); if (!m || m.length < 3) return null;
    const a = m.length > 3 ? Number(m[3]) : 1; if (a < 0.1) return null;
    return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
  }
  function pageIsLight() {
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const l = lum(getComputedStyle(el).backgroundColor);
      if (l !== null) return l > 0.5;
    }
    return true; // nothing painted: the canvas is white
  }
  function setDark(on) {
    darkOn = on;
    const old = document.getElementById("vastra-dark");
    if (!on) { if (old) old.remove(); return; }
    if (old) return;
    if (!pageIsLight()) return; // already dark: leave it alone
    const st = document.createElement("style"); st.id = "vastra-dark";
    st.textContent =
      "html{filter:invert(.9) hue-rotate(180deg) !important;background:#fff !important}" +
      "img,video,picture,canvas,iframe,embed,object,svg image,[style*='background-image'],[role='img']{filter:invert(1) hue-rotate(180deg) !important}";
    (document.head || document.documentElement).appendChild(st);
  }
  // Pages that paint late (apps, SPAs): check again once things settle.
  window.addEventListener("load", () => { if (darkOn) setDark(true); });
  setTimeout(() => { if (darkOn) setDark(true); }, 1500);

  // ---------------------------------------------------------------- cookie pop-ups
  // Declines non-essential cookies where a banner offers it; otherwise just hides the banner.
  // Never clicks "accept".
  let cookiesOn = false, cookieUntil = 0, cookieScheduled = false;
  const REJECT = [
    "#onetrust-reject-all-handler", ".ot-pc-refuse-all-handler", "#CybotCookiebotDialogBodyButtonDecline",
    "#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll", "#didomi-notice-disagree-button", ".didomi-continue-without-agreeing",
    ".fc-cta-do-not-consent", "[data-testid='uc-deny-all-button']", ".cky-btn-reject", ".cmplz-deny", ".osano-cm-denyAll",
    "#cookiescript_reject", ".cc-deny", "[data-cookiefirst-action='reject']", "#tarteaucitronAllDenied2", ".iubenda-cs-reject-btn",
    "#truste-consent-required", ".qc-cmp2-summary-buttons button[mode='secondary']",
    ".js-cookie-reject", "#cookie-reject", ".cookie-reject",
  ];
  const HIDE = [
    "#onetrust-consent-sdk", "#CybotCookiebotDialog", "#CybotCookiebotDialogBodyUnderlay", ".qc-cmp2-container", "#didomi-host",
    ".fc-consent-root", "#usercentrics-root", "#truste-consent-track", ".truste_overlay", ".cky-consent-container", ".cky-overlay",
    ".cmplz-cookiebanner", ".osano-cm-window", "#cookiescript_injected", ".cc-window", ".cc-banner", "#CookieConsent",
    ".iubenda-cs-container", "#axeptio_overlay", "#cookie-banner", ".cookie-banner", "#cookie-notice", ".cookie-notice",
    "#cookie-law-info-bar", ".cookie-consent", "#cookie-consent", "#gdpr-cookie-notice", ".gdpr-banner", "#cmpbox", "#cmpbox2",
  ];
  const REJECT_TEXT = /^\s*(reject|decline|refuse|deny|disagree|do not (accept|consent)|don.t (accept|allow)|only (necessary|essential|required)|(necessary|essential|required)( cookies)? only|use (only )?(necessary|essential) cookies( only)?|continue without (accepting|agreeing)|reject (all|non-essential)|allow (only )?(necessary|essential)|अस्वीकार)/i;
  const COOKIE_TEXT = /cookie|consent|gdpr|कुकी/i;
  function visible(el) { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; }
  function unlockScroll() {
    for (const el of [document.documentElement, document.body]) {
      if (el && getComputedStyle(el).overflow === "hidden") el.style.setProperty("overflow", "auto", "important");
    }
  }
  function handleCookies() {
    if (!cookiesOn || !document.body) return;
    for (const sel of REJECT) {
      const b = document.querySelector(sel);
      if (b && visible(b)) { b.click(); unlockScroll(); return; }
    }
    // Any fixed or sticky box near the top of the page that talks about cookies.
    const boxes = new Set(document.querySelectorAll("[id*='cookie' i],[class*='cookie' i],[id*='consent' i],[class*='consent' i],[class*='gdpr' i],[aria-label*='cookie' i],[aria-label*='consent' i],[aria-label*='privacy' i],[role='dialog'],[role='alertdialog']"));
    const walk = (el, depth) => { for (const ch of el.children) { boxes.add(ch); if (depth < 2) walk(ch, depth + 1); } };
    walk(document.body, 0);
    for (const el of boxes) {
      if (el === document.body || !el.isConnected || !visible(el)) continue;
      const pos = getComputedStyle(el).position;
      if (pos !== "fixed" && pos !== "sticky" && !(el.getAttribute("role") || "").includes("dialog")) continue;
      const text = el.innerText || "";
      if (text.length > 2500 || !COOKIE_TEXT.test(text)) continue; // a banner, not a whole page section
      const btn = Array.from(el.querySelectorAll("button,a,[role='button'],input[type='button'],input[type='submit']"))
        .find(b => REJECT_TEXT.test((b.innerText || b.value || b.getAttribute("aria-label") || "").trim()));
      if (btn) { btn.click(); unlockScroll(); return; }
      if (el.getBoundingClientRect().height < innerHeight * 0.95) { el.style.setProperty("display", "none", "important"); unlockScroll(); }
    }
  }
  function scheduleCookies() {
    if (!cookiesOn || cookieScheduled || Date.now() > cookieUntil) return;
    cookieScheduled = true;
    setTimeout(() => { cookieScheduled = false; handleCookies(); }, 400);
  }
  function setCookies(on) {
    cookiesOn = on;
    let st = document.getElementById("vastra-cookies");
    if (!on) { if (st) st.remove(); return; }
    if (!st) {
      st = document.createElement("style"); st.id = "vastra-cookies";
      st.textContent = HIDE.join(",") + "{display:none !important}";
      (document.head || document.documentElement).appendChild(st);
    }
    cookieUntil = Date.now() + 15000; // banners appear in the first seconds; stop watching after that
    handleCookies();
    setTimeout(handleCookies, 1200);
    setTimeout(handleCookies, 3500);
  }

  // ---------------------------------------------------------------- data saver
  // On mobile data: videos load only when you press play.
  let saver = false;
  function applySaver() {
    if (!saver) return;
    document.querySelectorAll("video").forEach(v => {
      if (v.dataset.vastraSaver) return;
      v.dataset.vastraSaver = "1";
      try { v.preload = "none"; v.autoplay = false; if (!v.paused && v.muted) v.pause(); } catch (e) {}
    });
  }

  // Full-page screenshots: sticky headers would repeat on every slice, so hide them after the first.
  let hidden = [];
  function hideFixed(hide) {
    if (!hide) { hidden.forEach(([el, css]) => el.style.cssText = css); hidden = []; return; }
    // Opacity hides the whole subtree (children can't opt back in like with visibility),
    // and no transition means it's gone before the next frame is captured.
    document.querySelectorAll("body *").forEach(el => {
      const p = getComputedStyle(el).position;
      if (p === "fixed" || p === "sticky") {
        hidden.push([el, el.style.cssText]);
        el.style.setProperty("transition", "none", "important");
        el.style.setProperty("animation", "none", "important");
        el.style.setProperty("opacity", "0", "important");
        el.style.setProperty("visibility", "hidden", "important");
      }
    });
  }

  let muted = false;
  function applyMute() {
    document.querySelectorAll("video, audio").forEach(m => { m.muted = muted; });
  }
  // Tell the app when the page has playable media, so speed control shows even for silent or muted video.
  let hasMedia = false;
  function checkMedia() {
    const now = !!document.querySelector("video, audio");
    if (now !== hasMedia) { hasMedia = now; try { port.postMessage({ type: "media", ok: now }); } catch (e) {} }
  }
  new MutationObserver(() => { if (muted) applyMute(); if (rate !== 1) applySpeed(); checkMedia(); if (saver) applySaver(); scheduleCookies(); }).observe(document.documentElement, { childList: true, subtree: true });


  // ------------------------------------------------------------------ autofill
  // Spots address and card fields, tells the app when one is focused (it shows saved
  // addresses/cards above the keyboard), fills what the app sends back, and offers to
  // save what you typed when you send the form. Nothing leaves the phone.
  let afOn = { address: false, card: false };
  const AC = { "name": "name", "given-name": "given", "family-name": "family", "additional-name": "middle", "organization": "org",
    "street-address": "street", "address-line1": "line1", "address-line2": "line2", "address-line3": "line2", "address-level2": "city",
    "address-level1": "state", "postal-code": "zip", "country": "country", "country-name": "country", "tel": "tel", "tel-national": "tel",
    "email": "email", "cc-name": "ccname", "cc-number": "ccnumber", "cc-exp": "ccexp", "cc-exp-month": "ccmonth", "cc-exp-year": "ccyear", "cc-csc": "csc" };
  const CARD = new Set(["ccname", "ccnumber", "ccexp", "ccmonth", "ccyear"]);
  function labelOf(el) {
    let t = "";
    if (el.id) { const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]'); if (l) t += " " + l.textContent; }
    const wrap = el.closest("label"); if (wrap) t += " " + wrap.textContent;
    const lb = el.getAttribute("aria-labelledby"); if (lb) lb.split(/\s+/).forEach(id => { const n = document.getElementById(id); if (n) t += " " + n.textContent; });
    return t;
  }
  function kindOf(el) {
    if (!el || !el.tagName) return null;
    const tag = el.tagName;
    if (tag !== "INPUT" && tag !== "SELECT" && tag !== "TEXTAREA") return null;
    const type = (el.getAttribute("type") || "text").toLowerCase();
    if (["hidden", "password", "checkbox", "radio", "submit", "button", "file", "image", "range", "color", "search", "date"].includes(type)) return null;
    for (const tok of (el.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/)) if (AC[tok]) return AC[tok];
    const h = [el.name, el.id, el.getAttribute("placeholder"), el.getAttribute("aria-label"), labelOf(el)].join(" ").toLowerCase().replace(/\s+/g, " ");
    if (/user.?name|login|otp|coupon|promo|captcha|search|gst|pan\b|aadhaar/.test(h)) return null;
    if (/cvv|cvc|csc|security code/.test(h)) return "csc";
    if (/card.?(number|no)|cc.?num|cardnum|credit.?card|debit.?card/.test(h)) return "ccnumber";
    if (/name on (the )?card|card.?holder|cc.?name/.test(h)) return "ccname";
    if (/exp.*(month|mm\b)|\bmm\b/.test(h) && /exp|card|valid/.test(h + " card")) return /year|yy/.test(h) ? "ccexp" : "ccmonth";
    if (/exp.*(year|yy)/.test(h)) return "ccyear";
    if (/expir|valid (thru|till)|mm\s*\/\s*yy/.test(h)) return "ccexp";
    if (type === "email" || /e-?mail/.test(h)) return "email";
    if (type === "tel" || /phone|mobile|\btel\b|contact.?(no|number)|whatsapp/.test(h)) return "tel";
    if (/pin.?code|postal|zip|\bpin\b/.test(h)) return "zip";
    if (/\bcity\b|town|district/.test(h)) return "city";
    if (/\bstate\b|province|region/.test(h)) return "state";
    if (/country/.test(h)) return "country";
    if (/(address|addr).?(line)?.?2|landmark|apartment|locality|\barea\b|suite|sector/.test(h)) return "line2";
    if (/address|street|house|flat|building|line.?1|addr/.test(h)) return "line1";
    if (/company|organi[sz]ation|business name/.test(h)) return "org";
    if (/first.?name|given|fname/.test(h)) return "given";
    if (/last.?name|surname|family|lname/.test(h)) return "family";
    if (/middle.?name/.test(h)) return "middle";
    if (/full.?name|your name|\bname\b|recipient|receiver/.test(h)) return "name";
    return null;
  }
  function scope(el) { return el.form || el.closest("form, [role=form], fieldset, section, main") || document.body; }
  function fieldsIn(root) {
    const out = [];
    root.querySelectorAll("input, select, textarea").forEach(el => {
      if (el.disabled || el.readOnly) return;
      const r = el.getBoundingClientRect(); if (r.width === 0 && r.height === 0 && el.type !== "hidden") return;
      const k = kindOf(el); if (k) out.push([el, k]);
    });
    return out;
  }
  function groupOf(kind, root) {
    if (CARD.has(kind)) return "card";
    if (kind === "csc") return null;
    const kinds = new Set(fieldsIn(root).map(f => f[1]).filter(k => !CARD.has(k)));
    // A lone email or phone box (newsletter, login) isn't an address form.
    return kinds.size >= 2 || ["line1", "street", "zip", "city"].includes(kind) ? "address" : null;
  }
  let afFocus = null, afBlurTimer = 0;
  document.addEventListener("focusin", e => {
    const el = e.target; const k = kindOf(el); if (!k) return;
    const g = groupOf(k, scope(el)); if (!g || !afOn[g]) return;
    clearTimeout(afBlurTimer);
    if (afFocus && afFocus.el === el) return;
    afFocus = { el, group: g };
    try { port.postMessage({ type: "af-focus", group: g, host: location.hostname }); } catch (x) {}
  }, true);
  document.addEventListener("focusout", () => {
    clearTimeout(afBlurTimer);
    afBlurTimer = setTimeout(() => {
      const a = document.activeElement;
      if (a && kindOf(a) && afFocus && scope(a) === scope(afFocus.el)) return;
      afFocus = null; try { port.postMessage({ type: "af-blur" }); } catch (x) {}
    }, 250);
  }, true);
  function setValue(el, v) {
    if (v == null || v === "") return false;
    if (el.tagName === "SELECT") {
      const want = String(v).toLowerCase();
      const opt = Array.from(el.options).find(o => o.value.toLowerCase() === want || o.text.trim().toLowerCase() === want)
        || Array.from(el.options).find(o => want.length > 2 && (o.text.toLowerCase().includes(want) || want.includes(o.text.trim().toLowerCase()) && o.text.trim().length > 2));
      if (!opt) return false;
      el.value = opt.value;
    } else {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const set = Object.getOwnPropertyDescriptor(proto, "value").set;
      set.call(el, String(v));
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    return true;
  }
  function fill(data) {
    const root = afFocus ? scope(afFocus.el) : document.body;
    const fields = fieldsIn(root);
    const kinds = new Set(fields.map(f => f[1]));
    let n = 0;
    for (const [el, k] of fields) {
      if (k === "csc") continue;
      let v = data[k];
      if (k === "name" && !v) v = [data.given, data.family].filter(Boolean).join(" ");
      if (k === "line1" && !kinds.has("line2") && data.street) v = data.street;
      if (k === "street") v = data.street || data.line1;
      if (k === "ccexp" && el.maxLength > 0 && el.maxLength <= 5 && data.ccexp) v = data.ccexp;
      if (k === "ccexp" && el.maxLength >= 7 && data.ccmonth) v = data.ccmonth + "/" + data.ccyear;
      if (k === "ccyear" && el.tagName !== "SELECT" && el.maxLength === 2 && v) v = String(v).slice(-2);
      if (k === "tel" && v) { const digits = String(v).replace(/[^\d+]/g, ""); v = (el.maxLength === 10 && digits.length > 10) ? digits.slice(-10) : digits; }
      if (setValue(el, v)) n++;
    }
    // Leave the cursor on the security code so it's the only thing left to type.
    if (data.ccnumber) { const csc = fields.find(f => f[1] === "csc"); if (csc) setTimeout(() => csc[0].focus(), 60); }
    return n;
  }
  let afOffered = false;
  function collect(root) {
    const data = {}; let group = null;
    for (const [el, k] of fieldsIn(root)) {
      const v = (el.tagName === "SELECT" ? (el.options[el.selectedIndex] || {}).text : el.value) || "";
      if (!v.trim() || k === "csc") continue;
      data[k] = v.trim();
      if (CARD.has(k)) group = "card"; else if (!group) group = "address";
    }
    return group ? { group, data } : null;
  }
  function offerSave(root) {
    if (afOffered) return;
    const c = collect(root); if (!c || !afOn[c.group]) return;
    if (c.group === "address" && Object.keys(c.data).length < 3) return;
    if (c.group === "card" && !c.data.ccnumber) return;
    afOffered = true;
    try { port.postMessage({ type: "af-save", group: c.group, data: c.data, host: location.hostname }); } catch (x) {}
  }
  document.addEventListener("submit", e => offerSave(e.target), true);
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("button, input[type=submit], [role=button]");
    if (!b) return;
    const t = (b.textContent || b.value || "").toLowerCase();
    if (b.type === "submit" || /save|continue|deliver|place order|pay|proceed|next|submit|add address|use this/.test(t)) {
      const root = b.form || b.closest("form, [role=form], section, main") || document.body;
      setTimeout(() => offerSave(root), 50);
    }
  }, true);

  port.onMessage.addListener(msg => {
    if (!msg) return;
    if (msg.type === "extract") {
      const desc = document.querySelector('meta[name="description"]');
      port.postMessage({ id: msg.id, title: document.title || "", url: location.href, description: desc ? desc.content : "", text: readable() });
    } else if (msg.type === "reader") {
      port.postMessage({ id: msg.id, article: article() });
    } else if (msg.type === "mute") {
      muted = !!msg.on; applyMute();
    } else if (msg.type === "speed") {
      rate = Number(msg.rate) || 1; applySpeed();
    } else if (msg.type === "contrast") {
      setContrast(!!msg.on);
    } else if (msg.type === "dark") {
      setDark(!!msg.on);
    } else if (msg.type === "cookies") {
      setCookies(!!msg.on);
    } else if (msg.type === "saver") {
      saver = !!msg.on; applySaver();
    } else if (msg.type === "shot-metrics") {
      port.postMessage({ id: msg.id, y: window.scrollY, vh: window.innerHeight, vw: window.innerWidth, h: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0) });
    } else if (msg.type === "shot-scroll") {
      window.scrollTo({ top: msg.y, behavior: "instant" });
      requestAnimationFrame(() => requestAnimationFrame(() => port.postMessage({ id: msg.id, y: window.scrollY })));
    } else if (msg.type === "af-on") {
      afOn = { address: !!msg.address, card: !!msg.card };
    } else if (msg.type === "af-fill") {
      const n = fill(msg.data || {});
      port.postMessage({ type: "af-filled", n });
    } else if (msg.type === "shot-fixed") {
      hideFixed(!!msg.hide); port.postMessage({ id: msg.id });
    }
  });

  try {
    const ok = typeof isProbablyReaderable === "function" && isProbablyReaderable(document, { minContentLength: 600, minScore: 30 });
    port.postMessage({ type: "readerable", ok: !!ok });
  } catch (e) {}
  checkMedia();
})();
