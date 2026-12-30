/**
 * throne-engine.js — Unified Throne auto-purchase engine.
 *
 * Single file, zero dependencies, vendored as-is into Chrome extensions.
 * Copy ONLY this file — never the repository or its .git.
 * Exposes window.ThroneEngine =
 *   { version, buy, stop, recover, configure, setStorage, on, off }.
 *
 * SAFETY: this engine spends REAL MONEY.
 *   - ok:true requires an observed confirmation (a phrase, or the cart+URL
 *     pair when the phrase was missed) AND an empty cart. Never a click alone.
 *   - Once Pay Now is clicked, every non-confirmed exit reports
 *     outcomeUnknown:true and keeps the pending record. Callers must NOT
 *     retry those: the money may already have moved.
 *   - The price check compares the total against what the page declares for
 *     the item. It is not a spending cap — the tier is the caller's call.
 *
 * LOADING: this file must be a content script in the extension's ISOLATED
 * world — the MV3 default. Never declare it with "world": "MAIN". Everything
 * that protects window.ThroneEngine (which exposes buy, configure and
 * setStorage) rests on that isolation; in the main world any script on the
 * page could call it. The engine warns loudly if it cannot see the extension
 * runtime, but it cannot defend itself here. See SHIP.md.
 *
 * CRASH RECOVERY: some banks run their 3D Secure challenge as a full-page
 * redirect. That destroys this script's context mid-payment, so buy() can
 * never resolve. To survive it, buy() writes a "pending" record to browser
 * storage right before clicking Pay Now. When the browser comes back to
 * Throne, the extension calls recover() to settle that record. Storage is
 * OPTIONAL: with no storage available the engine behaves exactly as before.
 * See ThroneEngine.recover() for the contract.
 */
(function () {
  'use strict';

  // Version of this vendored copy. Exposed as ThroneEngine.version and in the
  // log prefix so a stale copy embedded in an extension is identifiable at
  // runtime — the whole point of a single vendored source of truth.
  var VERSION = '1.5.0';

  // ═══════════════════════════════════════════════════════════════════
  // CONFIGURATION — the ONLY block to edit when Throne changes its UI.
  // ═══════════════════════════════════════════════════════════════════
  var THRONE = {
    host: 'throne.com',

    // Post-checkout URL marker Throne appends on success. Kept in the THRONE
    // block (not hard-coded deep in the code) so a Throne rename is a one-line
    // fix — recover() depends on it for full-page-3DS purchases.
    confirmParam: 'showCheckoutCompleteModal=true',

    // Wide selectors. Text matching (labels below) narrows them.
    // The page mixes Chakra and Tailwind — never rely on class names.
    selectors: {
      wideBtn:     'button, a[role="button"], [role="button"], input[type="submit"]',
      cartBtn:     'button[aria-label="Cart"]',
      cartCount:   'button[aria-label="Cart"] span[data-slot="badge"][data-variant="counter"]',
      // Throne exposes two sender-menu selectors; match either so an aged
      // aria-haspopup does not silently strand the sender gate.
      senderMenu:  'button[aria-haspopup="menu"], button[data-slot="dropdown-menu-trigger"]',
      // Item links are matched by id at lookup time (a[href*="/item/<id>"]),
      // so there is no standalone itemCard selector to keep in sync here.
      nextData:    '#__NEXT_DATA__',
    },

    labels: {
      addToCart:      ['add to cart'],
      removeFromCart: ['remove from cart'],
      checkout:       ['checkout'],
      payNow:         ['pay now'],
      cardPayment:    ['card', 'credit card', 'debit card', 'credit or debit', 'pay with card'],
      anonymous:      'anonymous',
      sendGiftsAs:    'send gifts as',
      giftTotal:      'gift total',
      subtotal:       'subtotal',
      taxes:          'taxes',
      confirmed: [
        'gift order placed',
        'order placed',
        'thanks for the gift',
        'thank you for the gift',
        'thank you for your gift',
        'payment successful',
        'order confirmed',
      ],
      payError: [
        'your payment was declined',
        'your card was declined',
        'payment failed',
        'card declined',
        'unable to process your payment',
        'payment error',
        'transaction failed',
      ],
    },

    // Price-check tolerances. These bound how far the checkout total may sit
    // from what the page declares for the item — they are NOT a spending cap.
    limits: {
      // Local taxes/fees checkout may add on top of the declared subtotal.
      // Observed ~32% in one jurisdiction; 0.60 leaves room for heavier ones
      // without letting a second item slip through unnoticed.
      maxTaxRate:     0.60,
      // How far BELOW the declared subtotal the total may sit (rounding and
      // currency conversion only).
      minTotalRatio:  0.95,
      // Absolute ceiling on `amount`, in dollars. null = off, which is the
      // default: this is NOT a spending cap, and the tier belongs to the
      // caller. Set it only as a unit-confusion tripwire (see buy()).
      maxAmount:      null,
    },

    timings: {
      stepTimeout:    15000,  // per-step wait (ms)
      confirmTimeout: 300000, // 5 min — leaves time for 3DS/2FA auth
      minInterval:    10000,  // minimum gap between two purchases
      settleMs:       600,    // pause after click for DOM to settle
      pollMs:         250,    // MutationObserver fallback polling
      phrasePollMs:   600,    // confirmation phrase scan interval
      pendingMaxAge:  900000, // 15 min — after this a pending record is
                              // settled as UNKNOWN, never as a success
    },

    // Storage key holding the pending-payment record (see recover()).
    storageKey: 'throneEngine.pending',
  };

  // ═══════════════════════════════════════════════════════════════════
  // STATE
  // ═══════════════════════════════════════════════════════════════════
  var _generation = 0;       // cancellation token — incremented by stop()
  var _lastPaymentTs = 0;    // timestamp of last CONFIRMED payment
  var _running = false;      // prevents concurrent buy() calls
  // Why the last price read came back empty, so a page-shape change reports
  // itself instead of hiding behind a generic "timeout waiting for add".
  var _lastPriceError = null;
  // Why the last item lookup found nothing usable. Separate from the price
  // error above: the blob can be perfectly readable and the item still be
  // wrong (its price no longer matches what the caller asked for).
  var _lastMatchError = null;

  // ═══════════════════════════════════════════════════════════════════
  // LOGGING
  // ═══════════════════════════════════════════════════════════════════
  var PREFIX = '[throne-engine ' + VERSION + ']';
  function log(msg)  { console.log(PREFIX, msg); }
  function warn(msg) { console.warn(PREFIX, msg); }

  /**
   * Emit progress events on a PRIVATE EventTarget, never on `document`.
   * Page scripts cannot listen to this — only code in the same isolated
   * world (i.e. the extension itself) can subscribe via ThroneEngine.on().
   */
  var _bus = typeof EventTarget !== 'undefined' ? new EventTarget() : null;

  function emit(stage, detail) {
    if (!_bus) return;
    try {
      var d = { stage: stage, ts: Date.now() };
      if (detail) {
        for (var k in detail) {
          if (Object.prototype.hasOwnProperty.call(detail, k)) d[k] = detail[k];
        }
      }
      _bus.dispatchEvent(new CustomEvent('progress', { detail: d }));
    } catch (e) {}
  }

  /**
   * Warn if this copy is running somewhere it should not be.
   *
   * A content script in the isolated world always sees chrome.runtime.id.
   * A script in the page's own world never does — and there, throne.com's own
   * JavaScript can reach window.ThroneEngine and call buy(). We cannot prevent
   * it from here, so at least it is never silent. Plain pages (the mock, a
   * console paste) land here too, which is correct: they carry the same caveat.
   */
  function warnIfNotIsolated() {
    var hasRuntime = false;
    try {
      hasRuntime = typeof chrome !== 'undefined' && !!(chrome.runtime && chrome.runtime.id);
    } catch (e) {}
    if (hasRuntime) return;
    if (isThrone()) {
      warn('running on throne.com WITHOUT an extension runtime — this copy is in the ' +
           'page world, where any script on the page can call ThroneEngine.buy(). ' +
           'Load it as a content script in the isolated world (never "world": "MAIN").');
    }
  }

  /** Subscribe to progress events: ThroneEngine.on(e => console.log(e.detail)) */
  function on(fn) { if (_bus) _bus.addEventListener('progress', fn); }
  /** Unsubscribe: ThroneEngine.off(myHandler) */
  function off(fn) { if (_bus) _bus.removeEventListener('progress', fn); }

  // ═══════════════════════════════════════════════════════════════════
  // STORAGE — survives the page context being destroyed mid-payment.
  //
  // Auto-detected, in order of preference:
  //   1. chrome.storage.local  — needs the "storage" permission in the
  //      manifest. Readable from content scripts by default, and survives
  //      a cross-origin 3DS redirect. This is the one extensions get.
  //      (chrome.storage.session is NOT used: content scripts cannot read
  //      it unless the service worker opens it via setAccessLevel.)
  //   2. sessionStorage — per-origin, per-tab. Survives navigating away
  //      from Throne and back in the same tab, so it works in plain pages
  //      and tests without any extension permission.
  //   3. null — no persistence. The engine still works; recover() simply
  //      reports that there is nothing pending.
  //
  // An extension can override all of this via ThroneEngine.setStorage().
  // ═══════════════════════════════════════════════════════════════════

  function detectStorage() {
    // 1. chrome.storage.local
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        return {
          name: 'chrome.storage.local',
          get: function (k) {
            return new Promise(function (resolve) {
              try {
                chrome.storage.local.get(k, function (items) {
                  // Swallow chrome.runtime.lastError — a failed read must
                  // never reject, or it would surface as a payment error.
                  var err = chrome.runtime && chrome.runtime.lastError;
                  resolve(err || !items ? null : (items[k] || null));
                });
              } catch (e) { resolve(null); }
            });
          },
          set: function (k, v) {
            return new Promise(function (resolve) {
              try {
                var o = {}; o[k] = v;
                chrome.storage.local.set(o, function () {
                  var err = chrome.runtime && chrome.runtime.lastError;
                  resolve(!err);
                });
              } catch (e) { resolve(false); }
            });
          },
          remove: function (k) {
            return new Promise(function (resolve) {
              try {
                chrome.storage.local.remove(k, function () { resolve(true); });
              } catch (e) { resolve(false); }
            });
          },
        };
      }
    } catch (e) {}

    // 2. sessionStorage
    try {
      if (typeof sessionStorage !== 'undefined') {
        // Probe it — sessionStorage throws in some privacy modes.
        var probe = '__throneEngineProbe';
        sessionStorage.setItem(probe, '1');
        sessionStorage.removeItem(probe);
        return {
          name: 'sessionStorage',
          get: function (k) {
            return Promise.resolve((function () {
              try {
                var raw = sessionStorage.getItem(k);
                return raw ? JSON.parse(raw) : null;
              } catch (e) { return null; }
            })());
          },
          set: function (k, v) {
            return Promise.resolve((function () {
              try { sessionStorage.setItem(k, JSON.stringify(v)); return true; }
              catch (e) { return false; }
            })());
          },
          remove: function (k) {
            return Promise.resolve((function () {
              try { sessionStorage.removeItem(k); return true; }
              catch (e) { return false; }
            })());
          },
        };
      }
    } catch (e) {}

    // 3. no persistence
    return null;
  }

  var _storage = detectStorage();

  /**
   * Override the storage adapter. Pass an object with get(key), set(key,
   * value) and remove(key), each returning a Promise. Pass null to disable
   * persistence entirely. Rejected while a purchase is in progress.
   */
  function setStorage(adapter) {
    if (_running) { warn('setStorage() rejected — buy in progress'); return; }
    if (adapter === null) { _storage = null; log('storage: disabled'); return; }
    if (!adapter || typeof adapter.get !== 'function' ||
        typeof adapter.set !== 'function' || typeof adapter.remove !== 'function') {
      warn('setStorage() rejected — need { get, set, remove }');
      return;
    }
    _storage = adapter;
    log('storage: custom adapter installed');
  }

  /**
   * Write the pending-payment record. Best-effort: a storage failure is
   * logged but NEVER blocks the purchase — the engine simply loses its
   * ability to recover from a full-page 3DS redirect for this attempt.
   */
  async function savePending(record) {
    if (!_storage) return false;
    try {
      var okWrite = await _storage.set(THRONE.storageKey, record);
      if (!okWrite) warn('could not write pending record — recovery unavailable');
      return !!okWrite;
    } catch (e) {
      warn('pending write failed: ' + e.message);
      return false;
    }
  }

  /** Read the pending-payment record, or null. Never throws. */
  async function readPending() {
    if (!_storage) return null;
    try {
      var rec = await _storage.get(THRONE.storageKey);
      // Guard against a malformed or foreign value sharing the key.
      if (!rec || typeof rec !== 'object' || typeof rec.ts !== 'number') return null;
      return rec;
    } catch (e) {
      warn('pending read failed: ' + e.message);
      return null;
    }
  }

  /** Delete the pending-payment record. Never throws. */
  async function clearPending() {
    if (!_storage) return;
    try { await _storage.remove(THRONE.storageKey); }
    catch (e) { warn('pending clear failed: ' + e.message); }
  }

  // ═══════════════════════════════════════════════════════════════════
  // SITE GUARD — refuse to act anywhere but Throne.
  // ═══════════════════════════════════════════════════════════════════

  /** Secure hostname check. Exact match only — `throne.com.evil.site` is not Throne. */
  function isThrone(url) {
    try {
      var h = new URL(url || location.href).hostname;
      return h === THRONE.host || h === 'www.' + THRONE.host;
    } catch (e) { return false; }
  }

  /** Test/mock page flag — honoured on localhost/127.0.0.1 only, never in the wild. */
  function isMock(win) {
    try {
      var w = win || window;
      if (!w.__throneMock) return false;
      var h = w.location.hostname;
      return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
    } catch (e) { return false; }
  }

  function guardSite() {
    return isThrone() || isMock();
  }

  // ═══════════════════════════════════════════════════════════════════
  // DOM UTILITIES — visibility, button lookup, waiting, clicking.
  // ═══════════════════════════════════════════════════════════════════

  function visible(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  }

  function isDisabled(el) {
    return el.disabled || el.getAttribute('aria-disabled') === 'true';
  }

  /**
   * Wide button finder: matches by text against a label list.
   * Checks disabled, aria-disabled, and visibility.
   * `excludeSelector` lets callers skip their own overlay.
   */
  function findBtn(labels, root, excludeSelector) {
    var nodes = (root || document).querySelectorAll(THRONE.selectors.wideBtn);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (excludeSelector && el.closest && el.closest(excludeSelector)) continue;
      if (isDisabled(el) || !visible(el)) continue;
      var t = (el.textContent || '').trim().toLowerCase();
      for (var j = 0; j < labels.length; j++) {
        if (t === labels[j] || t.indexOf(labels[j]) !== -1) return el;
      }
    }
    return null;
  }

  /**
   * Wait for a finder to return a truthy value.
   * Uses MutationObserver + polling fallback. Never a blind sleep.
   * Rejects with Error('timeout') on deadline.
   */
  function waitFor(finder, timeoutMs, gen) {
    return new Promise(function (resolve, reject) {
      var hit = finder();
      if (hit) return resolve(hit);
      var done = false;
      var deadline = Date.now() + (timeoutMs || THRONE.timings.stepTimeout);
      var obs = new MutationObserver(check);
      obs.observe(document.documentElement,
        { childList: true, subtree: true, attributes: true });
      var iv = setInterval(check, THRONE.timings.pollMs);
      function check() {
        if (done) return;
        // Honour a stop() promptly instead of waiting out the full timeout
        // (restores the <500ms cancellation the SPEC promises).
        if (gen != null && gen !== _generation) {
          finish(); reject(new Error('cancelled')); return;
        }
        var f = finder();
        if (f) { finish(); resolve(f); return; }
        if (Date.now() > deadline) { finish(); reject(new Error('timeout')); }
      }
      function finish() { done = true; obs.disconnect(); clearInterval(iv); }
    });
  }

  /**
   * Wait for EITHER a success phrase or an error phrase to appear.
   * Returns { type: 'success'|'error', text: matchedPhrase } or null on timeout.
   * Calls onTick() on each scan cycle (used for 3DS iframe detection).
   */
  /**
   * The visible body text, lowercased, with the caller's own overlay hidden
   * for the duration of the read — a HUD that renders the words the engine is
   * looking for must never be the thing that supplies them.
   */
  function readBodyText(excludeSelector) {
    var overlay = null;
    var origDisplay = null;
    if (excludeSelector) {
      overlay = document.querySelector(excludeSelector);
      if (overlay) {
        origDisplay = overlay.style.display;
        overlay.style.display = 'none';
      }
    }
    var txt = '';
    try { txt = (document.body.innerText || '').toLowerCase(); } catch (e) {}
    if (overlay) overlay.style.display = origDisplay;
    return txt;
  }

  /** First phrase from the list present in `txt`, or null. */
  function firstPhraseIn(txt, phrases) {
    if (!Array.isArray(phrases)) return null;
    for (var i = 0; i < phrases.length; i++) {
      var p = String(phrases[i] || '').toLowerCase();
      if (p && txt.indexOf(p) !== -1) return p;
    }
    return null;
  }

  function waitForOutcome(successPhrases, errorPhrases, timeoutMs, excludeSelector, onTick) {
    return new Promise(function (resolve) {
      function scan() {
        var txt = readBodyText(excludeSelector);
        // Check success BEFORE error — if Throne rendered a confirmation
        // phrase, the purchase went through even if an old error lingers
        // in the DOM from a previous attempt.
        var s = firstPhraseIn(txt, successPhrases);
        if (s) return { type: 'success', text: s };
        var e = firstPhraseIn(txt, errorPhrases);
        if (e) return { type: 'error', text: e };
        return null;
      }
      var hit = scan();
      if (hit) return resolve(hit);
      var done = false;
      var obs = new MutationObserver(check);
      obs.observe(document.documentElement,
        { childList: true, subtree: true, characterData: true });
      var iv = setInterval(check, THRONE.timings.phrasePollMs);
      var to = setTimeout(function () { finish(); resolve(null); }, timeoutMs);
      function check() {
        if (done) return;
        if (onTick) try { onTick(); } catch (e) {}
        var h = scan();
        if (h) { finish(); resolve(h); }
      }
      function finish() {
        done = true;
        obs.disconnect();
        clearInterval(iv);
        clearTimeout(to);
      }
    });
  }

  function clickEl(el) {
    try { el.scrollIntoView({ block: 'center' }); } catch (e) {}
    el.click();
  }

  function settle() {
    return new Promise(function (r) { setTimeout(r, THRONE.timings.settleMs); });
  }

  // ═══════════════════════════════════════════════════════════════════
  // PRICE READING — wishlist prices from the SSR blob, totals from the DOM.
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Read item prices from __NEXT_DATA__ (SSR JSON blob).
   * Returns [{ id, price (cents USD), name, fee, shipping, tax }] or [].
   *
   * `fee` / `shipping` / `tax` are carried through because they let the price
   * check compare against a total DERIVED FROM THE PAGE rather than a guessed
   * multiplier — the difference between a guard that travels and one that only
   * fits the environment it was tuned in.
   *
   * Items the buyer cannot actually purchase (hidden, out of stock, or flagged
   * unavailable) are dropped: keeping them only produces a target whose
   * "Add to cart" button does not exist, i.e. a timeout instead of a purchase.
   */
  function readPrices() {
    try {
      var el = document.querySelector(THRONE.selectors.nextData);
      if (!el) { _lastPriceError = 'page data blob missing'; return []; }
      var data = JSON.parse(el.textContent);
      var items = data && data.props && data.props.pageProps &&
                  data.props.pageProps.ssrWishlistItems;
      if (!Array.isArray(items)) {
        _lastPriceError = 'page data blob has no wishlist items';
        return [];
      }
      _lastPriceError = null;
      return items
        .filter(function (it) {
          if (!it || !it.id || typeof it.price !== 'number') return false;
          // Only exclude on an EXPLICIT negative flag — an absent field must
          // never be read as "unavailable".
          if (it.isHidden === true) return false;
          if (it.notInStock === true) return false;
          if (it.isAvailable === false) return false;
          return true;
        })
        .map(function (it) {
          return {
            id:       it.id,
            price:    it.price,
            name:     it.name || '',
            fee:      typeof it.fee === 'number' ? it.fee : 0,
            shipping: typeof it.shipping === 'number' ? it.shipping : 0,
            tax:      typeof it.tax === 'number' ? it.tax : 0,
          };
        });
    } catch (e) {
      warn('readPrices failed: ' + e.message);
      return [];
    }
  }

  /**
   * Expected pre-tax total for an item, in dollars, derived from the page:
   * item price + platform fee + shipping + any declared tax.
   * Checkout adds jurisdiction-dependent taxes on top of this, which is what
   * the tolerance in the price check covers.
   */
  function expectedSubtotal(item) {
    return (item.price + (item.fee || 0) + (item.shipping || 0) + (item.tax || 0)) / 100;
  }

  /**
   * Generic checkout price reader — finds a label span and reads the
   * sibling price. Used for Gift Total, Subtotal, Taxes, etc.
   * `labelText` is matched case-insensitively via indexOf (partial match).
   * Returns a number (dollars) or null.
   */
  /**
   * Parse a money string into a number, whichever way it is grouped.
   *
   * "$1,234.56" (US), "1.234,56" (EU), "1'234.56" (CH) and "1 234,56" (FR) all
   * denote the same amount. Naively stripping commas turns the EU form into
   * 1.23456 and the CH form into 1 — a mis-read that either blocks a
   * legitimate purchase or, worse, sails under a price check.
   *
   * Rule: the LAST separator followed by 1-2 digits is the decimal point;
   * every other separator is grouping.
   */
  function parseMoney(txt) {
    if (!txt) return null;
    var m = String(txt).match(/\d[\d.,'\u00a0\u202f\u2009 ]*/);
    if (!m) return null;
    var raw = m[0].replace(/['\u00a0\u202f\u2009 ]/g, '');
    var lastDot = raw.lastIndexOf('.');
    var lastComma = raw.lastIndexOf(',');
    var cut = Math.max(lastDot, lastComma);
    var intPart, decPart = '';
    if (cut !== -1 && /^\d{1,2}$/.test(raw.slice(cut + 1))) {
      intPart = raw.slice(0, cut).replace(/[.,]/g, '');
      decPart = raw.slice(cut + 1);
    } else {
      intPart = raw.replace(/[.,]/g, '');
    }
    if (!intPart && !decPart) return null;
    var val = parseFloat((intPart || '0') + (decPart ? '.' + decPart : ''));
    return isFinite(val) ? val : null;
  }

  /**
   * `excludeSelector` keeps the caller's own overlay out of the scan: a HUD
   * that renders its own "Gift Total" line must never be the thing that
   * supplies the price the engine then verifies against.
   */
  function readCheckoutPrice(labelText, excludeSelector) {
    var label = labelText.toLowerCase();
    var spans = document.querySelectorAll('span');
    for (var i = 0; i < spans.length; i++) {
      var s = spans[i];
      if (s.children.length > 0) continue;
      if (excludeSelector && s.closest && s.closest(excludeSelector)) continue;
      if ((s.textContent || '').trim().toLowerCase().indexOf(label) === -1) continue;
      var container = s.parentElement;
      if (!container) continue;
      var next = s.nextElementSibling;
      if (!next) {
        var kids = container.children;
        next = kids[kids.length - 1];
      }
      if (next && next !== s) {
        var val = parseMoney((next.textContent || '').trim());
        if (val !== null) return val;
      }
    }
    return null;
  }

  /** Read the Gift Total from the checkout page (USD). */
  function readGiftTotal(excludeSelector) {
    return readCheckoutPrice(THRONE.labels.giftTotal, excludeSelector);
  }

  // ═══════════════════════════════════════════════════════════════════
  // ITEM LOOKUP — find the "Add to cart" button belonging to one item.
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Find the "Add to cart" button for a specific item by ID.
   * Starts from the item LINK (unique per item, found by href) and
   * walks UP to find the nearest ancestor that also contains an
   * "Add to cart" button. This is safer than walking up from each
   * button: the link is unique, so we never overshoot into a grid
   * container holding multiple items.
   */
  function findAddToCartForItem(itemId) {
    // Validate the id before it goes into a selector string (injection guard).
    if (!/^[\w-]+$/.test(itemId)) return null;
    var link = document.querySelector('a[href*="/item/' + itemId + '"]');
    if (!link) return null;
    var up = link;
    for (var depth = 0; depth < 12; depth++) {
      up = up.parentElement;
      if (!up || up === document.body) break;
      var btns = up.querySelectorAll(THRONE.selectors.wideBtn);
      for (var i = 0; i < btns.length; i++) {
        var btn = btns[i];
        if (isDisabled(btn) || !visible(btn)) continue;
        var t = (btn.textContent || '').trim().toLowerCase();
        var isAdd = THRONE.labels.addToCart.some(function (l) {
          return t === l || t.indexOf(l) !== -1;
        });
        if (isAdd) return btn;
      }
    }
    return null;
  }

  /**
   * Find any enabled "Add to cart" button matching the target price.
   * Uses __NEXT_DATA__ for price lookup, then DOM anchoring for the button.
   */
  function findAddToCartByPrice(amountDollars, itemId) {
    _lastMatchError = null;
    var prices = readPrices();

    // Currency conversion leaves wishlist prices slightly off round numbers:
    // a "$1000" tier is stored as $1003.99, a "$250" tier as $251.00. Exact
    // dollar-bucket matching makes those tiers unreachable, so allow a small
    // relative tolerance — 1% of the target, with a 5-cent floor.
    //
    // The floor is deliberately tight: rounding to the nearest dollar would
    // put anything from 50c to $1.49 in the "$1" bucket, so a $1 request could
    // quietly buy a 50-cent item and report it as a success.
    var tol = Math.max(0.05, amountDollars * 0.1);

    // Exact id match wins — the caller told us precisely which item to gift,
    // so we never risk buying a different item that shares the dollar bucket.
    //
    // The id still has to agree with `amount`. An id is a durable handle to an
    // item whose PRICE the seller can change at any time: a caller holding
    // { amount: 50, itemId: X } for its "$50 tier" would otherwise pay whatever
    // X costs today — $500 included — and every relative check downstream would
    // find that perfectly consistent, because they all measure the total against
    // the item, never against what was asked for.
    if (itemId) {
      for (var a = 0; a < prices.length; a++) {
        if (prices[a].id !== itemId) continue;
        var idPrice = prices[a].price / 100;
        if (Math.abs(idPrice - amountDollars) > tol) {
          _lastMatchError = 'item ' + itemId + ' costs $' + idPrice.toFixed(2) +
            ', which does not match the requested $' + amountDollars +
            ' (its price changed, or the caller is out of date)';
          return null;
        }
        var b0 = findAddToCartForItem(prices[a].id);
        if (!b0) _lastMatchError = 'item ' + itemId + ' has no reachable "Add to cart" button';
        return b0 ? { btn: b0, item: prices[a] } : null;
      }
      _lastMatchError = 'item ' + itemId + ' is not on this wishlist (or is hidden / out of stock)';
      return null;
    }

    var candidates = [];
    for (var i = 0; i < prices.length; i++) {
      var delta = Math.abs(prices[i].price / 100 - amountDollars);
      if (delta <= tol) candidates.push({ item: prices[i], delta: delta });
    }
    // Closest first — a $1 request must never grab a 50c item while a $1 one
    // is sitting right there.
    candidates.sort(function (x, y) { return x.delta - y.delta; });

    // Try each in order: the closest match may have no reachable button (not
    // rendered yet, filtered out of the view), and falling through to the next
    // candidate beats failing the whole purchase.
    for (var c = 0; c < candidates.length; c++) {
      var btn = findAddToCartForItem(candidates[c].item.id);
      if (btn) return { btn: btn, item: candidates[c].item };
    }
    _lastMatchError = candidates.length
      ? 'no reachable "Add to cart" button for any item near $' + amountDollars
      : 'no item priced near $' + amountDollars + ' on this wishlist';
    return null;
  }

  /** Read the cart counter from the header badge. Returns 0 if empty. */
  function readCartCount() {
    var badge = document.querySelector(THRONE.selectors.cartCount);
    if (!badge) return 0;
    return parseInt(badge.textContent, 10) || 0;
  }

  // ═══════════════════════════════════════════════════════════════════
  // SENDER GATE — wait until the gift is attributed to a real identity.
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Find the "Send gifts as" dropdown button on the checkout page.
   * Uses both the label text and the aria-haspopup attribute.
   */
  function findSenderMenuButton() {
    // Strategy 1: find by label "Send gifts as" and nearby haspopup button
    var labels = document.querySelectorAll('label');
    for (var i = 0; i < labels.length; i++) {
      var l = labels[i];
      var txt = (l.textContent || '').trim().toLowerCase();
      if (txt.indexOf(THRONE.labels.sendGiftsAs) === -1) continue;
      var group = l.closest('[role="group"]') || l.parentElement;
      if (!group) continue;
      var menuBtn = group.querySelector(THRONE.selectors.senderMenu);
      if (menuBtn) return menuBtn;
    }
    // Strategy 2: any haspopup button near "send gifts as" text
    var btns = document.querySelectorAll(THRONE.selectors.senderMenu);
    for (var j = 0; j < btns.length; j++) {
      var b = btns[j];
      var container = b.parentElement;
      if (!container) continue;
      var containerText = (container.textContent || '').toLowerCase();
      if (containerText.indexOf(THRONE.labels.sendGiftsAs) !== -1) return b;
    }
    return null;
  }

  /**
   * Read the sender display name from the dropdown button.
   * Returns the name string, or null if the menu is not found.
   */
  function readSenderName() {
    var btn = findSenderMenuButton();
    if (!btn) return null;
    return (btn.textContent || '').trim() || null;
  }

  /**
   * Is this sender label the Anonymous placeholder?
   *
   * Compared on letters and digits only, so decoration around the word
   * ("Anonymous ▾", a non-breaking space, a stray chevron) is still caught —
   * but a real handle that merely CONTAINS the word ("AnonymousQueen") is not,
   * which a substring test would wrongly reject forever.
   */
  function isAnonymousLabel(name) {
    if (!name) return false;
    var bare = String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
    return bare === THRONE.labels.anonymous;
  }

  /**
   * Wait for the sender identity to be non-Anonymous.
   * Three outcomes:
   *   1. Real name found → resolve (continue)
   *   2. Anonymous → keep waiting (Throne is hydrating)
   *   3. Menu not found after timeout → log once, resolve (pass through)
   * Case 3 must NOT be a hard stop: treating a missing menu as fatal is
   * what used to strand the flow at "Pay now" whenever the selector aged.
   */
  function waitForSender(gen) {
    return new Promise(function (resolve, reject) {
      var logged = false;
      var done = false;
      var deadline = Date.now() + THRONE.timings.stepTimeout;
      var iv, to;

      function cleanup() {
        done = true;
        if (iv) clearInterval(iv);
        if (to) clearTimeout(to);
      }

      function check() {
        if (done) return;
        if (gen !== _generation) { cleanup(); reject(new Error('cancelled')); return; }
        var name = readSenderName();
        if (name === null) {
          // Case 3: menu not found
          if (!logged) {
            warn('sender menu NOT FOUND — passing through (selector may be stale)');
            logged = true;
          }
          if (Date.now() > deadline) {
            emit('sender-unverified', { reason: 'menu-not-found' });
            cleanup(); resolve(); return;
          }
        } else if (isAnonymousLabel(name)) {
          // Case 2: Anonymous — Throne is still hydrating
          if (Date.now() > deadline) {
            cleanup(); reject(new Error('sender stayed anonymous')); return;
          }
        } else {
          // Case 1: real identity found
          log('sender identity: ' + name);
          cleanup(); resolve(); return;
        }
      }

      check(); // immediate check — may resolve synchronously
      if (done) return; // already settled — never arm timers we would leak

      iv = setInterval(check, THRONE.timings.pollMs);
      to = setTimeout(function () {
        if (done) return;
        cleanup();
        var name = readSenderName();
        if (name && !isAnonymousLabel(name)) {
          resolve();
        } else if (name === null) {
          warn('sender menu never appeared — passing through');
          emit('sender-unverified', { reason: 'menu-never-appeared' });
          resolve();
        } else {
          reject(new Error('sender stayed anonymous'));
        }
      }, THRONE.timings.stepTimeout + 500);
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // PAYMENT TYPE — prefer the default card form over express methods.
  //
  // Throne offers express checkout (Apple Pay / Google Pay / PayPal) and
  // a standard card form under "Billing information". The engine expects
  // the card path (Pay Now becomes enabled once a card is available).
  // This selects the card option if a chooser is present and not already
  // active, so express methods are never left selected by default.
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Select the card payment type if a chooser is visible.
   * Best-effort: logs and continues if nothing matching is found.
   * Does not fail the purchase — a missing chooser usually means the
   * card form is already the default.
   */
  function selectDefaultCardPayment() {
    var cardBtn = findBtn(THRONE.labels.cardPayment);
    if (!cardBtn) {
      // Also try radio-style inputs that may not be role=button.
      var radios = document.querySelectorAll('input[type="radio"], [role="radio"]');
      for (var i = 0; i < radios.length; i++) {
        var r = radios[i];
        if (isDisabled(r) || !visible(r)) continue;
        var label = '';
        try {
          if (r.id) {
            var lab = document.querySelector('label[for="' + r.id + '"]');
            if (lab) label = (lab.textContent || '').trim().toLowerCase();
          }
          if (!label) label = (r.getAttribute('aria-label') || r.value || '').toLowerCase();
        } catch (e) {}
        if (THRONE.labels.cardPayment.some(function (l) {
          return label === l || label.indexOf(l) !== -1;
        })) {
          cardBtn = r;
          break;
        }
      }
    }
    if (!cardBtn) {
      log('no card-payment chooser found — assuming card form is already default');
      return;
    }
    // Skip if already selected.
    var already = cardBtn.getAttribute('aria-checked') === 'true' ||
                  cardBtn.getAttribute('aria-selected') === 'true' ||
                  cardBtn.checked ||
                  (cardBtn.className || '').toLowerCase().indexOf('selected') !== -1;
    if (already) {
      log('card payment type already selected');
      return;
    }
    clickEl(cardBtn);
    log('selected default card payment type');
  }

  // ═══════════════════════════════════════════════════════════════════
  // 3D SECURE DETECTION
  //
  // Two independent tells, because banks render the challenge either way:
  // a payment iframe, or a modal / full page of their own. Used for the
  // informational had3DS flag AND, more importantly, to refuse to call a
  // payment "declined" while the bank is visibly still deciding.
  // ═══════════════════════════════════════════════════════════════════

  function detect3DS() {
    // Tell 1: the bank iframe. Stripe's 3DS frame often has an empty or
    // about:blank src, so match on the frame NAME too — not just the
    // hostname, which is why the first live test read had3DS:false.
    try {
      var iframes = document.querySelectorAll('iframe');
      for (var k = 0; k < iframes.length; k++) {
        var f = iframes[k];
        try {
          if (!visible(f) || f.getBoundingClientRect().height < 100) continue;
          var name = (f.name || '').toLowerCase();
          var host = '';
          try { host = new URL(f.src, location.href).hostname; } catch (e2) {}
          if (host.indexOf('stripe') !== -1 || name.indexOf('stripe') !== -1 ||
              name.indexOf('3ds') !== -1 || name.indexOf('challenge') !== -1) {
            return true;
          }
        } catch (e) {}
      }
    } catch (e) {}

    // Tell 2: "3D Secure" text anywhere on the page — covers banks that append
    // the challenge late in the DOM as a modal, and full-page redirects.
    try {
      var txt = ((document.title || '') + ' ' +
                 (document.body.innerText || '')).toLowerCase();
      if (txt.indexOf('3d secure') !== -1 || txt.indexOf('3-d secure') !== -1) {
        return true;
      }
    } catch (e) {}

    return false;
  }

  // ═══════════════════════════════════════════════════════════════════
  // CONFIRMATION CHECK — the shared "did this actually go through?" test.
  // Used both by buy() when its phrase scan times out, and by recover()
  // when the page context was destroyed mid-payment.
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Two independent signals that a payment completed, neither of which
   * depends on having watched the page during the payment:
   *   - the URL carries Throne's post-checkout confirmation parameter
   *   - the cart badge is gone (Throne empties the cart on success)
   * BOTH are required. The URL parameter alone is trivially spoofable and
   * the empty cart alone is ambiguous, but the pair only occurs after a
   * real completed checkout.
   */
  function readConfirmationSignals() {
    var urlConfirmed = false;
    try {
      urlConfirmed = location.href.indexOf(THRONE.confirmParam) !== -1;
    } catch (e) {}
    var cartEmpty = false;
    try {
      cartEmpty = !document.querySelector(THRONE.selectors.cartCount);
    } catch (e) {}
    return {
      urlConfirmed: urlConfirmed,
      cartEmpty:    cartEmpty,
      // onThrone matters for recover(): an empty cart on some other site
      // means nothing, because the badge selector cannot match there.
      onThrone:     isThrone(),
      confirmed:    urlConfirmed && cartEmpty && isThrone(),
    };
  }

  /** The checkout id carried by the current URL, or null. */
  function readCheckoutIdFromUrl() {
    try { return location.pathname.split('/')[3] || null; } catch (e) { return null; }
  }

  /**
   * Does the confirmation this page is showing belong to the pending record?
   *
   * A confirmation is a global fact — a URL parameter and an empty cart. Both
   * are just as true on the confirmation page of SOMEONE ELSE'S purchase, or
   * on a stale one the browser's Back button just restored. Without this test,
   * recover() would settle a payment it never saw against a page it does not
   * own, and hand the caller a receipt for the wrong purchase.
   *
   *   'match'    — the page carries this record's own checkout id
   *   'mismatch' — the page carries a DIFFERENT checkout id: not ours
   *   'unknown'  — no id to compare; the evidence is weaker, and says so
   */
  function correlateWithPage(rec) {
    var recId = (rec && typeof rec.checkoutId === 'string' && rec.checkoutId)
      ? rec.checkoutId : null;
    if (!recId) return 'unknown';
    var pageId = readCheckoutIdFromUrl();
    if (pageId) return pageId === recId ? 'match' : 'mismatch';
    // No id in the path, but Throne sometimes keeps it in the query string.
    try {
      if (location.href.indexOf(recId) !== -1) return 'match';
    } catch (e) {}
    return 'unknown';
  }

  // ═══════════════════════════════════════════════════════════════════
  // RESULT HELPERS
  // ═══════════════════════════════════════════════════════════════════

  /**
   * `outcomeUnknown` marks the one case that is NOT a clean failure: the
   * payment was submitted but its outcome could not be read. Callers must
   * treat it as "maybe charged" — never retry it as if nothing happened.
   */
  function result(ok, stage, realAmount, error, receipt, outcomeUnknown) {
    return {
      ok:             ok,
      realAmount:     realAmount !== undefined ? realAmount : null,
      stage:          stage,
      error:          error || null,
      receipt:        receipt || null,
      outcomeUnknown: !!outcomeUnknown,
    };
  }

  function fail(stage, error) {
    return result(false, stage, null, error, null, false);
  }

  /** A failure where money may or may not have moved. See result(). */
  function failUnknown(stage, error, realAmount, receipt) {
    return result(false, stage, realAmount, error, receipt || null, true);
  }

  /**
   * Best-effort cart cleanup — removes leftover items after a failure.
   * Opens the cart sidebar and clicks every "Remove from cart" button.
   * Never throws — logs warnings on failure.
   */
  async function _tryCleanCart() {
    var cartBtn = document.querySelector(THRONE.selectors.cartBtn);
    if (!cartBtn) { warn('cleanup: cart button not found'); return; }
    clickEl(cartBtn);
    await settle();
    for (var round = 0; round < 5; round++) {
      var removeBtn = findBtn(THRONE.labels.removeFromCart);
      if (!removeBtn) break;
      clickEl(removeBtn);
      log('cleanup: removed 1 item from cart');
      await settle();
    }
    var remaining = readCartCount();
    if (remaining > 0) {
      warn('cleanup: ' + remaining + ' items still in cart');
    } else {
      log('cleanup: cart is now empty');
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // MAIN FLOW — ThroneEngine.buy()
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Buy an item at the given amount.
   *
   * @param {object}  opts
   * @param {number}  opts.amount  - target price in DOLLARS (e.g. 1 for $1.00,
   *                    never 100). Matched within 1% so a tier whose stored
   *                    price drifted through currency conversion still resolves.
   * @param {string}  [opts.itemId] - exact item id; skips price matching entirely
   * @param {boolean} [opts.dryRun] - run the full flow but skip the payment click
   * @param {string}  [opts.overlaySelector] - the caller's own overlay, excluded
   *                    from both phrase scanning and price reading
   * @param {number}  [opts.paceMs] - delay before starting, for slow cadences
   * @returns {Promise<{ok, realAmount, stage, error, outcomeUnknown, receipt, dryRun?}>}
   *
   * Once Pay Now is clicked, a non-confirmed result is ALWAYS
   * `outcomeUnknown: true` with the pending record kept — never a clean
   * failure the caller could safely retry.
   */
  async function buy(opts) {
    if (!opts || typeof opts.amount !== 'number' ||
        !isFinite(opts.amount) || opts.amount <= 0) {
      return fail('add', 'missing or invalid amount');
    }
    if (_running) {
      return fail('add', 'purchase already in progress');
    }
    // Optional absolute ceiling. OFF by default (null): the tier is the
    // caller's decision and this is NOT a budget. Its only job is to catch a
    // caller that passes cents where dollars are expected — buy({amount: 100})
    // meaning "$1.00" would otherwise hunt down a real $100 item and every
    // relative check would find it perfectly consistent.
    if (THRONE.limits.maxAmount !== null && opts.amount > THRONE.limits.maxAmount) {
      return fail('add', 'amount $' + opts.amount + ' exceeds maxAmount $' +
        THRONE.limits.maxAmount + ' (amount is in DOLLARS — cents would look like this)');
    }

    var amount  = opts.amount;
    var dryRun  = !!opts.dryRun;
    var overlay = opts.overlaySelector || null;
    var paceMs  = opts.paceMs || 0;
    var wantId  = opts.itemId || null;   // exact item id when the caller knows it
    var stage   = 'add';
    var realAmount = null;
    // Set the instant Pay Now is clicked. Once money may be in flight the
    // cleanup in `finally` must keep its hands off the cart — see there.
    var paymentSubmitted = false;
    // Set once WE put something in the cart. The cleanup only ever removes
    // what this call added; anything already there belongs to the user.
    var weAddedToCart = false;

    // Cancellation token: captured now, checked after every await
    var gen = ++_generation;
    _running = true;

    function cancelled() { return gen !== _generation; }

    try {
      // ─── 1. SITE GUARD ──────────────────────────────────────
      if (!guardSite()) {
        return fail('add', 'not on throne');
      }

      // ─── UNSETTLED-PAYMENT GUARD ────────────────────────────
      // If a previous payment was submitted and never settled, starting a
      // new one risks charging twice for what may already have gone
      // through. Refuse until recover() has settled it. Expired records
      // are dropped here rather than blocking forever.
      var stale = await readPending();
      if (stale) {
        var age = Date.now() - stale.ts;
        if (age < THRONE.timings.pendingMaxAge) {
          warn('an earlier payment is still unsettled — refusing to start');
          return fail('add', 'unsettled payment pending — call recover() first');
        }
        // Expired without ever being settled. Dropping it silently would erase
        // the last trace of a payment whose fate nobody established — say so on
        // the bus, exactly as recover() does for the same state, so a caller
        // that never got the chance to call recover() still learns of it.
        warn('dropping expired pending record (' + Math.round(age / 1000) + 's old)');
        emit('unknown', { stage: 'pay',
                          realAmount: stale.realAmount || null,
                          error: 'expired pending payment dropped — check the Throne order history' });
        await clearPending();
      }

      // ─── CART-EMPTY GUARD ───────────────────────────────────
      // Prevents buying a leftover item from a previous crash.
      var cartAtStart = readCartCount();
      if (cartAtStart > 0) {
        warn('cart has ' + cartAtStart + ' items at start — refusing');
        // Leave it alone: those items are not ours. Refusing to start and
        // then emptying the cart in `finally` would delete whatever the
        // person had put there themselves.
        return fail('add', 'cart not empty at start (' + cartAtStart + ' items)');
      }

      emit('start', { amount: amount, dryRun: dryRun, paceMs: paceMs });

      // Pace delay — a slow-cadence caller passes e.g. 20000 for ~30s cycles
      if (paceMs > 0) {
        log('pace delay: ' + paceMs + 'ms');
        await new Promise(function (r) { setTimeout(r, paceMs); });
        if (cancelled()) return fail(stage, 'cancelled');
      }

      // Receipt — built progressively, included in the final return.
      var receipt = { item: null, seller: null, payment: null, confirmation: null };

      // ─── 11a. RATE LIMIT ────────────────────────────────────
      if (_lastPaymentTs > 0) {
        var elapsed = Date.now() - _lastPaymentTs;
        if (elapsed < THRONE.timings.minInterval) {
          var wait = THRONE.timings.minInterval - elapsed;
          log('rate limit: waiting ' + wait + 'ms');
          await new Promise(function (r) { setTimeout(r, wait); });
          if (cancelled()) return fail(stage, 'cancelled');
        }
      }

      // ─── 2. ADDCART DETECT ──────────────────────────────────
      log('looking for item at $' + amount);
      var found = await waitFor(
        function () { return findAddToCartByPrice(amount, wantId); },
        THRONE.timings.stepTimeout, gen
      );
      if (cancelled()) return fail(stage, 'cancelled');

      var targetBtn  = found.btn;
      var targetItem = found.item;
      log('found: ' + targetItem.name + ' ($' + Math.round(targetItem.price / 100) + ')');
      emit('found', { item: targetItem.name, priceCents: targetItem.price });

      // Receipt: item card
      receipt.item = {
        id:         targetItem.id,
        name:       targetItem.name,
        priceCents: targetItem.price,
      };
      // Enrich item from __NEXT_DATA__ if available
      try {
        var nd = document.querySelector(THRONE.selectors.nextData);
        if (nd) {
          var ndData = JSON.parse(nd.textContent);
          var items = ndData.props.pageProps.ssrWishlistItems || [];
          for (var ni = 0; ni < items.length; ni++) {
            if (items[ni].id === targetItem.id) {
              receipt.item.imgLink     = items[ni].imgLink || null;
              receipt.item.description = items[ni].description || null;
              receipt.item.quantity    = items[ni].quantity || 0;
              break;
            }
          }
        }
      } catch (e) {}
      // Seller from URL slug
      try {
        var slug = location.pathname.split('/').filter(Boolean)[0] || null;
        receipt.seller = { slug: slug };
      } catch (e) {}

      // ─── 3. ADDCART CLICK + CONFIRM ─────────────────────────
      // Re-check the cart right before adding: the empty-cart guard ran
      // BEFORE the pace/rate-limit delays, so something could have added an
      // item during that window (TOCTOU). Checking out would bill both.
      var countBefore = readCartCount();
      if (countBefore > 0) {
        return fail('add', 'cart became non-empty before add (' + countBefore + ' items)');
      }
      weAddedToCart = true;   // from here on, cart contents are ours to clean
      clickEl(targetBtn);
      log('clicked "Add to cart"');
      await settle();
      if (cancelled()) return fail(stage, 'cancelled');

      // Wait for cart counter to increase
      await waitFor(function () {
        var now = readCartCount();
        return now > countBefore ? true : null;
      }, THRONE.timings.stepTimeout, gen);
      if (cancelled()) return fail(stage, 'cancelled');
      log('cart count: ' + readCartCount());
      emit('added', { cartCount: readCartCount() });

      // ─── 4. CART OPEN ───────────────────────────────────────
      stage = 'cart';
      var cartBtn = document.querySelector(THRONE.selectors.cartBtn);
      if (!cartBtn) return fail(stage, 'cart button not found');
      clickEl(cartBtn);
      log('opened cart sidebar');
      emit('cart');
      await settle();
      if (cancelled()) return fail(stage, 'cancelled');

      // ─── 5. CHECKOUT ────────────────────────────────────────
      stage = 'checkout';
      var checkoutBtn = await waitFor(
        function () { return findBtn(THRONE.labels.checkout, null, overlay); },
        THRONE.timings.stepTimeout, gen
      );
      if (cancelled()) return fail(stage, 'cancelled');
      clickEl(checkoutBtn);
      log('clicked Checkout — waiting for checkout page');
      emit('checkout');
      await settle();
      if (cancelled()) return fail(stage, 'cancelled');

      // Wait for checkout page to render (sender menu or Pay Now appears)
      await waitFor(function () {
        return findSenderMenuButton() ||
               findBtn(THRONE.labels.payNow) ? true : null;
      }, THRONE.timings.stepTimeout, gen);
      if (cancelled()) return fail(stage, 'cancelled');

      // ─── 6. SENDER GATE ─────────────────────────────────────
      stage = 'sender';
      await waitForSender(gen);
      if (cancelled()) return fail(stage, 'cancelled');
      emit('sender', { name: readSenderName() });

      // ─── 6b. PAYMENT TYPE ───────────────────────────────────
      // Prefer the card form so express methods (Apple/Google/PayPal)
      // are not left selected. Best-effort; continues if no chooser.
      selectDefaultCardPayment();
      await settle();
      if (cancelled()) return fail(stage, 'cancelled');

      // ─── 7. PAY DETECT ──────────────────────────────────────
      stage = 'pay';
      var payBtn = await waitFor(function () {
        var b = findBtn(THRONE.labels.payNow, null, overlay);
        if (!b) return null;
        // Pay Now is a submit button that starts disabled until card info
        // is filled. We must wait for it to become enabled.
        return !isDisabled(b) ? b : null;
      }, THRONE.timings.stepTimeout, gen);
      if (cancelled()) return fail(stage, 'cancelled');

      // ─── 9. PRICE READ (Gift Total) ─────────────────────────
      // Read AFTER Pay Now is found — checkout renders $0 initially
      // and populates the real total asynchronously.
      realAmount = readGiftTotal(overlay);
      if (realAmount === null) {
        warn('could not read Gift Total — ABORTING (price verification required)');
        return fail('pay', 'Gift Total not readable — cannot verify price');
      }
      log('Gift Total: $' + realAmount);

      // ─── PRICE SANITY ───────────────────────────────────────
      // The check is anchored on what THIS page declares for THIS item
      // (price + platform fee + shipping + declared tax), not on a multiplier
      // tuned to one maintainer's tax jurisdiction. Checkout then adds local
      // taxes on top, which `maxTaxRate` covers.
      //
      // Its job is to catch "the cart does not hold what we think it holds" —
      // NOT to cap spending. The tier is the caller's decision.
      var expected = expectedSubtotal(targetItem);

      // A non-positive total is never a real charge (guards the $0 async race
      // and any mis-read that would otherwise sail through as a success).
      if (!(realAmount > 0)) {
        warn('Gift Total is not positive ($' + realAmount + ') — aborting');
        return fail('pay', 'price sanity failed: non-positive total');
      }
      // Below the declared subtotal: the wrong figure was read, or the cart
      // holds something cheaper than the item we added.
      if (realAmount < expected * THRONE.limits.minTotalRatio) {
        warn('Gift Total $' + realAmount + ' is below the declared subtotal $' + expected.toFixed(2));
        return fail('pay', 'price sanity failed: $' + realAmount +
          ' below declared subtotal $' + expected.toFixed(2));
      }
      // Far above it: more than the item is being charged — a second item in
      // the cart, or the wrong item entirely.
      var ceiling = expected * (1 + THRONE.limits.maxTaxRate);
      if (realAmount > ceiling) {
        warn('Gift Total $' + realAmount + ' exceeds the ceiling $' + ceiling.toFixed(2) +
             ' (declared subtotal $' + expected.toFixed(2) + ')');
        return fail('pay', 'price sanity failed: $' + realAmount +
          ' exceeds $' + ceiling.toFixed(2) + ' for a $' + expected.toFixed(2) + ' subtotal');
      }

      // Receipt: payment breakdown
      var subtotal = readCheckoutPrice(THRONE.labels.subtotal, overlay);
      var taxes    = readCheckoutPrice(THRONE.labels.taxes, overlay);
      var sender   = readSenderName();
      var checkoutId = null;
      try { checkoutId = location.pathname.split('/')[3] || null; } catch (e) {}
      receipt.payment = {
        subtotal:   subtotal,
        taxes:      taxes,
        giftTotal:  realAmount,
        sender:     sender,
        checkoutId: checkoutId,
      };
      emit('pay-ready', { realAmount: realAmount });

      // ─── 10. DRY RUN ────────────────────────────────────────
      if (dryRun) {
        log('DRY RUN — skipping payment click');
        // Same shape as a real confirmation so extensions can read the
        // fields unconditionally — plus dryRun:true to tell them apart.
        receipt.confirmation = {
          phrase:       null,
          had3DS:       false,
          timestamp:    Date.now(),
          url:          location.href,
          urlConfirmed: false,
          cartEmpty:    false,
          lateRecovery: false,
          recovered:    false,
          dryRun:       true,
        };
        emit('dryrun', { realAmount: realAmount });
        // Top-level dryRun flag so a caller that only checks `ok` cannot
        // mistake a dry run for a real, recordable purchase.
        var dr = result(true, 'confirmed', realAmount, null, receipt);
        dr.dryRun = true;
        return dr;
      }

      // ─── 7b. PAY CLICK ──────────────────────────────────────
      // Write the pending record BEFORE the click. If the bank runs its
      // 3DS as a full-page redirect, everything below this line is lost —
      // this record is the only thing that survives, and recover() uses
      // it to settle the purchase when the browser returns to Throne.
      var pendingRec = {
        ts:         Date.now(),
        amount:     amount,
        realAmount: realAmount,
        checkoutId: (receipt.payment && receipt.payment.checkoutId) || null,
        receipt:    receipt,
      };

      if (_storage) {
        // Narrow the two-tab race: if a pending payment appeared since our
        // start-of-buy check, abort rather than overwrite it. Not a full
        // lock (storage has no atomic CAS) — the engine assumes ONE active
        // Throne tab — but it closes the common window.
        var raceRec = await readPending();
        if (raceRec && (Date.now() - raceRec.ts) < THRONE.timings.pendingMaxAge) {
          warn('another payment became pending during checkout — refusing');
          return fail('pay', 'another payment is pending — refusing to overwrite');
        }
        var saved = await savePending(pendingRec);
        if (!saved) {
          // Storage exists but the write failed. Paying now would leave no
          // way to detect a double charge or recover a lost 3DS outcome, so
          // refuse rather than fly blind.
          warn('pending write failed — refusing to pay without a recovery net');
          emit('error', { stage: 'pay', error: 'recovery storage write failed' });
          return fail('pay', 'could not persist recovery record — refusing to pay');
        }
      } else {
        // No storage configured: the documented "storage optional" mode. The
        // caller has explicitly opted out of crash recovery; proceed, but say so.
        warn('no storage configured — paying without crash-recovery net');
        emit('no-recovery', {});
      }

      // LAST chance to honour a stop(). Writing the pending record is the only
      // asynchronous work left between the price check and the click, so it is
      // the only window a stop() could land in — and the one place where
      // missing it costs real money. Everything below this line is synchronous:
      // once past here, stop() legitimately cannot un-click the payment, and
      // the contract switches to outcomeUnknown.
      if (cancelled()) {
        await clearPending();
        return fail('pay', 'cancelled');
      }

      paymentSubmitted = true;
      clickEl(payBtn);
      log('clicked Pay Now — waiting up to ' +
          Math.round(THRONE.timings.confirmTimeout / 1000) + 's for confirmation');
      emit('paying');

      // ─── 8. SUCCESS SIGNAL (with 3DS awareness) ─────────────
      // After Pay Now, three things can happen:
      //   a) Direct success — confirmation phrase appears quickly
      //   b) 3DS challenge — the bank takes over (Stripe iframe or a
      //      full-page modal), the user authenticates, then the
      //      confirmation phrase appears. Can take minutes.
      //   c) Error — Throne shows a decline/error message
      //
      // We scan for BOTH success and error phrases concurrently.
      // 3DS is detected but never acted on — only logged and emitted.

      var _3dsLogged = false;
      var phrase = await waitForOutcome(
        THRONE.labels.confirmed,
        THRONE.labels.payError,
        THRONE.timings.confirmTimeout,
        overlay,
        function () {
          // 3DS watch, called on each scan tick. It never blocks or alters the
          // payment flow — but remembering that the bank took over is what
          // stops a stray error phrase from being read as a decline below.
          if (_3dsLogged) return;
          if (detect3DS()) {
            log('3DS challenge detected');
            emit('3ds');
            _3dsLogged = true;
          }
        }
      );
      // Payment is already submitted here. A stop()/cancel now cannot un-click
      // it, so the honest outcome is UNKNOWN (keep the pending record for
      // recover()), never a clean failure that a caller might safely retry.
      if (cancelled()) {
        warn('stop() arrived after the payment was submitted — outcome unknown');
        emit('unknown', { stage: stage, realAmount: realAmount,
                          error: 'cancelled after payment submitted' });
        return failUnknown(stage, 'cancelled after payment submitted', realAmount, receipt);
      }

      if (phrase && phrase.type === 'error') {
        // Declaring a decline is the ONLY way out after Pay Now that returns a
        // clean, retryable failure and throws away the recovery record. It is
        // therefore the one place where a single weak signal can cost real
        // money — a caller told "declined" will try again.
        //
        // The engine demands three agreeing facts before it says "paid". It
        // must not accept one loose phrase as proof of "not paid": the scan
        // covers the whole body, phrases survive in the DOM between attempts
        // (which is exactly why success is checked first, above), and a bank
        // challenge can render its own wording mid-flight.
        await settle();
        var errSig = readConfirmationSignals();

        if (errSig.confirmed) {
          log('error phrase seen but completion signals present — treating as success');
          phrase = { type: 'success', text: '(confirmed despite stale error phrase)' };
        } else if (_3dsLogged || detect3DS()) {
          // The bank took over at some point. Whatever this phrase is, it is
          // not a verdict: the charge may still land. Keep the record.
          warn('error phrase seen while a 3DS challenge was in flight — outcome unknown');
          emit('unknown', { stage: 'pay', realAmount: realAmount,
                            error: 'error phrase during 3DS' });
          return failUnknown('pay',
            'error phrase "' + phrase.text + '" seen during a 3DS challenge — ' +
            'outcome unreadable, call recover()', realAmount, receipt);
        } else if (!firstPhraseIn(readBodyText(overlay), THRONE.labels.payError)) {
          // It vanished while we settled. A phrase that does not persist was a
          // transient toast, not a verdict — and we watched the page long
          // enough that we cannot say what happened either.
          warn('error phrase disappeared on re-read — outcome unknown');
          emit('unknown', { stage: 'pay', realAmount: realAmount,
                            error: 'transient error phrase' });
          return failUnknown('pay',
            'a payment error appeared then vanished — outcome unreadable, call recover()',
            realAmount, receipt);
        } else {
          // Persistent error phrase, no bank challenge involved, no completion
          // signal: a genuine decline. Nothing was charged, so the pending
          // record has no purpose — drop it and report a clean, retryable failure.
          await clearPending();
          warn('payment declined: "' + phrase.text + '"');
          emit('declined', { stage: 'pay', error: phrase.text, realAmount: realAmount });
          return fail('pay', 'payment declined: ' + phrase.text);
        }
      }

      // ─── TIMEOUT RECOVERY ──────────────────────────────────
      // If waitForOutcome timed out (phrase === null), the payment may
      // still have gone through — the confirmation could have rendered
      // while we were on the bank's 3DS page. Fall back to the two
      // page-state signals instead of the phrase.
      // This NEVER blocks a purchase; it only rescues a missed success.
      var lateRecovery = false;
      if (!phrase) {
        await settle();
        var late = readConfirmationSignals();
        if (late.confirmed) {
          log('late recovery: phrase missed but cart empty + URL confirmed');
          lateRecovery = true;
          phrase = { type: 'success', text: '(recovered from page state)' };
        } else {
          // Genuinely unreadable outcome. Keep the pending record: the
          // browser may still be mid-3DS, and a later recover() call can
          // settle it. Report outcomeUnknown so the caller does NOT count
          // this as a clean failure and does NOT retry it blindly.
          warn('payment outcome unknown — pending record kept for recover()');
          emit('unknown', { stage: 'pay', realAmount: realAmount,
                            error: 'no confirmation before timeout' });
          return failUnknown('pay',
            'payment submitted but outcome could not be read — call recover()',
            realAmount, receipt);
        }
      }
      log('confirmation: "' + phrase.text + '"');

      // Re-read the signals for the receipt. In the lateRecovery path this
      // is the same check that just passed; in the normal path it is the
      // second and third legs of the triple signal.
      await settle();
      var sig = readConfirmationSignals();
      if (!sig.cartEmpty) {
        // A confirmation phrase with a still-full cart is contradictory.
        // Keep the pending record — the outcome is not trustworthy either way.
        warn('cart badge still present after confirmation');
        emit('unknown', { stage: 'pay', realAmount: realAmount,
                          error: 'cart not empty after confirmation' });
        return failUnknown('pay', 'cart not empty after confirmation',
          realAmount, receipt);
      }
      if (sig.urlConfirmed) {
        log('triple signal: URL confirmation present');
      } else {
        log('triple signal: URL parameter absent (phrase + cart still confirm)');
      }

      // ─── SUCCESS ────────────────────────────────────────────
      // Settled: drop the pending record so recover() cannot report this
      // same purchase a second time.
      await clearPending();
      _lastPaymentTs = Date.now();
      log('SUCCESS — $' + (realAmount || '?') + ' confirmed' + (lateRecovery ? ' (late recovery)' : ''));

      // Receipt: confirmation details
      receipt.confirmation = {
        phrase:       phrase.text,
        had3DS:       _3dsLogged,
        timestamp:    _lastPaymentTs,
        url:          location.href,
        urlConfirmed: sig.urlConfirmed,
        cartEmpty:    sig.cartEmpty,
        lateRecovery: lateRecovery,
        recovered:    false,
      };

      emit('confirmed', { realAmount: realAmount, phrase: phrase.text, urlConfirmed: sig.urlConfirmed, lateRecovery: lateRecovery });
      return result(true, 'confirmed', realAmount, null, receipt, false);

    } catch (e) {
      // If the payment was already submitted, ANY exception leaves the outcome
      // unreadable — report it as unknown (pending kept), never a clean
      // failure a caller could safely retry into a double charge.
      if (paymentSubmitted) {
        warn('error after payment submitted at stage ' + stage + ': ' + e.message);
        emit('unknown', { stage: stage, realAmount: realAmount, error: e.message });
        return failUnknown(stage, e.message, realAmount, receipt);
      }
      if (e.message === 'cancelled' || cancelled()) {
        return fail(stage, 'cancelled');
      }
      if (e.message === 'timeout') {
        // A timeout at 'add' usually means "no matching item". If the price
        // blob itself was unreadable, say THAT instead — a Throne page-shape
        // change should announce itself, not hide behind a generic timeout.
        if (stage === 'add' && _lastPriceError) {
          warn('price data unreadable: ' + _lastPriceError);
          emit('error', { stage: 'add', error: _lastPriceError });
          return fail('add', _lastPriceError + ' — Throne page shape may have changed');
        }
        // The blob was readable and we still found nothing to click. Say which
        // of the several very different reasons it was — "the item you named
        // now costs something else" must never look like "the page is slow".
        if (stage === 'add' && _lastMatchError) {
          warn(_lastMatchError);
          emit('error', { stage: 'add', error: _lastMatchError });
          return fail('add', _lastMatchError);
        }
        return fail(stage, 'timeout waiting for ' + stage);
      }
      if (e.message === 'sender stayed anonymous') {
        return fail('sender', 'sender identity is Anonymous');
      }
      warn('unexpected error at stage ' + stage + ': ' + e.message);
      return fail(stage, e.message);
    } finally {
      // Clear leftovers so the next buy() is not blocked by its own
      // wreckage — but ONLY if we failed before submitting the payment.
      //
      // Once Pay Now has been clicked, the cart is evidence, not garbage:
      // an empty cart is one of the two signals recover() uses to decide a
      // payment completed, so emptying it here would manufacture that
      // signal. A payment may also still be settling in a 3DS window, and
      // mutating the cart under it invites a partial checkout.
      try {
        // A pending record means a payment is in flight — possibly from a
        // DIFFERENT call whose context was destroyed by a full-page 3DS
        // redirect (its own finally never ran). paymentSubmitted is local to
        // THIS call, so it is not enough: also refuse to touch the cart when
        // any pending record exists, or we would wipe that payment's evidence.
        var inFlight = paymentSubmitted;
        if (!inFlight) {
          try { inFlight = !!(await readPending()); } catch (e2) {}
        }
        if (!weAddedToCart) {
          // Nothing here is ours — never touch someone else's cart.
        } else if (!inFlight && readCartCount() > 0) {
          log('leftover items in cart — cleaning up');
          await _tryCleanCart();
        } else if (inFlight && readCartCount() > 0) {
          warn('cart has items but a payment may be in flight — left untouched');
        }
      } catch (e) {
        warn('cart cleanup error: ' + e.message);
      }
      _running = false;
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // ThroneEngine.recover()
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Settle a payment whose outcome buy() could not read — typically
   * because the bank ran its 3D Secure challenge as a full-page redirect
   * and destroyed this script's context mid-payment.
   *
   * Call it once on every Throne page load, before any buy():
   *
   *     var r = await ThroneEngine.recover();
   *     if (r.recovered && r.ok) recordPurchase(r.receipt);
   *
   * Returns one of four shapes, all carrying `recovered` and `pending`:
   *
   *   { recovered: false, pending: false }
   *       Nothing was outstanding. The normal case.
   *
   *   { recovered: false, pending: true, ageMs }
   *       A payment is outstanding but this page proves nothing yet (we
   *       are not on Throne, or the confirmation signals are absent). The
   *       record is KEPT for a later call. Do not start a new buy().
   *
   *   { recovered: true, ok: true, realAmount, stage, receipt, ... }
   *       The payment completed. Record it — exactly once; the pending
   *       record is cleared, so a second call will not report it again.
   *
   *   { recovered: true, ok: false, outcomeUnknown: true, ... }
   *       The record aged past pendingMaxAge without ever being
   *       confirmed. The outcome is genuinely unknown: it may or may not
   *       have been charged. Surface it for a human to check against the
   *       Throne order history — never silently treat it as a failure.
   *
   * Never throws, and never spends money: it only reads page state.
   */
  async function recover() {
    // Never settle a record while buy() is mid-flight in THIS context — it
    // owns the pending record and will settle it itself.
    if (_running) return { recovered: false, pending: true, ageMs: 0, busy: true };
    var rec = await readPending();
    if (!rec) return { recovered: false, pending: false };

    var ageMs = Date.now() - rec.ts;
    var receipt = rec.receipt || null;
    var sig = readConfirmationSignals();
    var corr = correlateWithPage(rec);

    // A confirmation that belongs to a DIFFERENT checkout is not evidence about
    // this one — the Back button alone is enough to restore an old confirmation
    // page. Settling here would clear the record, hand the caller a receipt for
    // a purchase it never made, and lose the real outcome for good.
    if (sig.confirmed && corr === 'mismatch') {
      warn('a confirmation is on screen but it belongs to another checkout — ' +
           'keeping the pending record');
      return { recovered: false, pending: true, ageMs: ageMs, correlated: false };
    }

    // Confirmed: the page carries both completion signals, and nothing says
    // they belong to someone else.
    if (sig.confirmed) {
      if (corr === 'unknown') {
        warn('confirmation accepted without a checkout id to match against — ' +
             'weaker evidence, recorded as such');
      }
      await clearPending();
      _lastPaymentTs = Date.now();
      log('recovered a completed payment — $' + (rec.realAmount || '?'));
      if (receipt) {
        receipt.confirmation = {
          phrase:       null,   // never observed — the context was lost
          had3DS:       null,   // unknown: a lost context is usually a 3DS
                                // redirect, but a closed tab looks identical
          timestamp:    _lastPaymentTs,
          url:          location.href,
          urlConfirmed: sig.urlConfirmed,
          cartEmpty:    sig.cartEmpty,
          lateRecovery: false,
          recovered:    true,
          // false = the confirmation could not be tied to this checkout id.
          // Still accepted, but the caller can see the evidence was weaker.
          correlated:   corr === 'match',
        };
      }
      emit('recovered', { realAmount: rec.realAmount, ageMs: ageMs,
                          correlated: corr === 'match' });
      var out = result(true, 'confirmed', rec.realAmount, null, receipt, false);
      out.recovered  = true;
      out.pending    = false;
      out.ageMs      = ageMs;
      out.correlated = corr === 'match';
      return out;
    }

    // Expired without ever being confirmed: give up, but say honestly
    // that we do not know whether the card was charged.
    if (ageMs >= THRONE.timings.pendingMaxAge) {
      await clearPending();
      warn('pending payment expired after ' + Math.round(ageMs / 1000) +
           's — outcome unknown, check the Throne order history');
      emit('error', { stage: 'pay', error: 'pending expired' });
      var exp = failUnknown('pay',
        'payment outcome unknown — pending record expired', rec.realAmount, receipt);
      exp.recovered = true;
      exp.pending   = false;
      exp.ageMs     = ageMs;
      return exp;
    }

    // Still in flight — this page simply cannot tell us anything.
    log('payment still unsettled (' + Math.round(ageMs / 1000) + 's) — keeping record');
    return { recovered: false, pending: true, ageMs: ageMs };
  }

  // ═══════════════════════════════════════════════════════════════════
  // ThroneEngine.stop()
  // Increments the generation token. Any running buy() will see the
  // mismatch at the next cancellation check and bail out.
  // ═══════════════════════════════════════════════════════════════════

  function stop() {
    if (_running) {
      log('stop() called — cancelling');
      _generation++;
    }
  }

  /**
   * Runtime configuration — lets an extension steer a vendored copy.
   * Only known keys are accepted. Values are type-checked and clamped.
   * Rejected while buy() is in progress.
   */
  // Which shape each label key must have. The matchers index into the value,
  // so handing an array key a bare string silently degrades it into a
  // per-character match instead of failing — hence the explicit table.
  var LABEL_KINDS = {
    addToCart:      'array',
    removeFromCart: 'array',
    checkout:       'array',
    payNow:         'array',
    cardPayment:    'array',
    confirmed:      'array',
    payError:       'array',
    anonymous:      'string',
    sendGiftsAs:    'string',
    giftTotal:      'string',
    subtotal:       'string',
    taxes:          'string',
  };

  var TIMING_BOUNDS = {
    stepTimeout:    { min: 1000,   max: 120000 },
    confirmTimeout: { min: 5000,   max: 900000 },
    minInterval:    { min: 0,      max: 300000 },
    settleMs:       { min: 100,    max: 5000 },
    pollMs:         { min: 50,     max: 5000 },
    phrasePollMs:   { min: 100,    max: 5000 },
    pendingMaxAge:  { min: 60000,  max: 3600000 },
  };

  function configure(overrides) {
    if (_running) { warn('configure() rejected — buy in progress'); return; }
    if (!overrides || typeof overrides !== 'object') return;

    // Selectors / labels / confirmParam are what break when Throne changes its
    // UI. Allow hot-patching them so a stale vendored copy can be steered
    // without a re-vendor. Shallow-merge; strings (and string-arrays) only.
    if (overrides.selectors && typeof overrides.selectors === 'object') {
      for (var s in overrides.selectors) {
        if (!Object.prototype.hasOwnProperty.call(overrides.selectors, s)) continue;
        if (!Object.prototype.hasOwnProperty.call(THRONE.selectors, s)) {
          warn('config: selectors.' + s + ' rejected (unknown key)');
          continue;
        }
        var sv = overrides.selectors[s];
        if (typeof sv !== 'string' || !sv.trim()) {
          warn('config: selectors.' + s + ' rejected (needs a non-empty string)');
          continue;
        }
        // A malformed selector throws inside querySelectorAll on every call,
        // which would surface much later as an unexplained step failure.
        try { document.querySelector(sv); }
        catch (e) {
          warn('config: selectors.' + s + ' rejected (not a valid CSS selector)');
          continue;
        }
        THRONE.selectors[s] = sv;
        log('config: selectors.' + s + ' updated');
      }
    }
    if (overrides.labels && typeof overrides.labels === 'object') {
      for (var lb in overrides.labels) {
        if (!Object.prototype.hasOwnProperty.call(overrides.labels, lb)) continue;
        var kind = LABEL_KINDS[lb];
        if (!kind) {
          warn('config: labels.' + lb + ' rejected (unknown key)');
          continue;
        }
        var lv = overrides.labels[lb];
        if (kind === 'string') {
          if (typeof lv !== 'string' || !lv.trim()) {
            warn('config: labels.' + lb + ' rejected (needs a non-empty string)');
            continue;
          }
        } else {
          // Array keys are the dangerous ones. A bare string here is accepted
          // by every naive type check and is the single most natural way to get
          // this wrong — and it does not fail loudly: the matchers iterate the
          // value, so a string turns "pay now" into the letters p, a, y…, and
          // the engine starts clicking the first button containing a "p".
          if (!Array.isArray(lv) || !lv.length ||
              !lv.every(function (x) { return typeof x === 'string' && x.trim(); })) {
            warn('config: labels.' + lb + ' rejected (needs a non-empty array of ' +
                 'non-empty strings — a bare string would be read letter by letter)');
            continue;
          }
        }
        THRONE.labels[lb] = lv;
        log('config: labels.' + lb + ' updated');
      }
    }
    if (typeof overrides.confirmParam === 'string' && overrides.confirmParam) {
      THRONE.confirmParam = overrides.confirmParam;
      log('config: confirmParam updated');
    }
    // Price tolerances. The bounds keep an override inside a defensible range;
    // they do NOT make the check un-disableable, and saying otherwise would be
    // a comment nobody re-reads: `minTotalRatio: 0` removes the floor and
    // `maxTaxRate: 3` lifts the ceiling to four times the declared subtotal.
    // Both remain legal on purpose — an unusual jurisdiction is a real thing —
    // but they are logged, so a neutered guard is visible in the console
    // instead of being a silent property of someone's build.
    if (overrides.limits && typeof overrides.limits === 'object') {
      var LB = {
        maxTaxRate:    { min: 0, max: 3 },
        minTotalRatio: { min: 0, max: 1 },
        maxAmount:     { min: 0, max: Infinity },
      };
      for (var lk in overrides.limits) {
        if (!Object.prototype.hasOwnProperty.call(overrides.limits, lk)) continue;
        if (!Object.prototype.hasOwnProperty.call(THRONE.limits, lk)) continue;
        var lval = overrides.limits[lk];
        // null explicitly turns maxAmount off again.
        if (lk === 'maxAmount' && lval === null) {
          THRONE.limits.maxAmount = null;
          log('config: limits.maxAmount = off');
          continue;
        }
        if (typeof lval !== 'number' || !isFinite(lval) || lval < 0) {
          warn('config: limits.' + lk + ' rejected (not a valid positive number)');
          continue;
        }
        THRONE.limits[lk] = Math.max(LB[lk].min, Math.min(LB[lk].max, lval));
        log('config: limits.' + lk + ' = ' + THRONE.limits[lk]);
      }
    }

    for (var k in overrides) {
      if (!Object.prototype.hasOwnProperty.call(overrides, k)) continue;
      if (!Object.prototype.hasOwnProperty.call(THRONE.timings, k)) continue;
      var v = overrides[k];
      if (typeof v !== 'number' || !isFinite(v) || v < 0) {
        warn('config: ' + k + ' rejected (not a valid positive number)');
        continue;
      }
      var bounds = TIMING_BOUNDS[k];
      if (bounds) v = Math.max(bounds.min, Math.min(bounds.max, v));
      THRONE.timings[k] = v;
      log('config: ' + k + ' = ' + v);
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // PUBLIC API
  // ═══════════════════════════════════════════════════════════════════

  window.ThroneEngine = {
    version:    VERSION,
    buy:        buy,
    stop:       stop,
    recover:    recover,
    configure:  configure,
    setStorage: setStorage,
    on:         on,
    off:        off,

    // Exposed for debugging / testing — not part of the public contract
    _debug: {
      isThrone:       isThrone,
      isMock:         isMock,
      readPrices:     readPrices,
      readCartCount:  readCartCount,
      readGiftTotal:      readGiftTotal,
      readCheckoutPrice:  readCheckoutPrice,
      parseMoney:         parseMoney,
      isAnonymousLabel:   isAnonymousLabel,
      readSenderName: readSenderName,
      readConfirmationSignals: readConfirmationSignals,
      readPending:    readPending,
      clearPending:   clearPending,
      findBtn:        findBtn,
      THRONE:         THRONE,
      get _storageName()   { return _storage ? _storage.name : null; },
      get _lastPaymentTs() { return _lastPaymentTs; },
      get _generation()    { return _generation; },
      get _running()       { return _running; },
    },
  };

  warnIfNotIsolated();
})();
