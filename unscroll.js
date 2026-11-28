/*
 * Unscroll page filter. Runs inside instagram.com before the page draws.
 *
 * This file is updated remotely: edit it here, bump "configVersion" in
 * config.json, and publish both. Phones pick it up on the next check.
 *
 * How it works: every 200 ms (and on every in-page navigation) we tag
 * <html data-unscroll-page="home|search|blocked|other">. A stylesheet keyed
 * on that tag hides the feed, grids and Reels links. Because it's CSS, new
 * posts Instagram loads later are hidden the instant they're added; no
 * per-element work is needed.
 *
 * During a timed break (reels: "FULL") the home feed and Reels are both shown;
 * Explore stays blocked.
 *
 * The app sets window.__unscrollCfg = { reels: "OFF"|"SHARED"|"FULL",
 * rules: [...config.json rules...], quotes: [...] } just before this script, so the address
 * table is shared with the Kotlin side. The Kotlin side does the redirects;
 * this file only hides things.
 */
(function () {
  if (window.__unscroll) return;
  window.__unscroll = true;

  var cfg = window.__unscrollCfg || {};
  var REELS = cfg.reels || 'OFF';
  var RULES = [];
  (cfg.rules || [
    { match: '^/$', page: 'HOME' },
    { match: '^/explore/search(/.*)?$', page: 'SEARCH' },
    { match: '^/explore(/.*)?$', page: 'EXPLORE' },
    { match: '^/reels(/.*)?$', page: 'REELS_FEED' },
    { match: '^/reel/.+', page: 'SINGLE_REEL' },
    { match: '^/[^/]+/reels/?$', page: 'PROFILE_REELS' }
  ]).forEach(function (r) {
    try { RULES.push([new RegExp(r.match), r.page]); } catch (e) {}
  });

  var css = [
    /* Everywhere: no way into Explore. */
    'a[href="/explore/"], a[href^="/explore/tags/"] { display: none !important; }',

    /* Home: keep the stories tray (not an <article>), hide every post and suggestion. */
    'html[data-unscroll-page="home"] article { display: none !important; }',
    'html[data-unscroll-page="home"] main:has(article)::after {',
    '  content: "Feed hidden \\2014  tap a story above, or use Search and Messages below.";',
    '  display: block; padding: 48px 24px; text-align: center;',
    '  color: #8e8e8e; font: 15px/1.4 -apple-system, Roboto, sans-serif;',
    '}',

    /* Search: keep the box and results list, hide the suggested-posts grid. */
    'html[data-unscroll-page="search"] main a[href^="/p/"],',
    'html[data-unscroll-page="search"] main a[href^="/reel/"] { display: none !important; }',

    /* A blocked page never shows a single frame while we navigate away. */
    'html[data-unscroll-page="blocked"] body { visibility: hidden !important; }'
  ];
  /* Reels links stay hidden unless Reels are unlocked. */
  if (REELS !== 'FULL') css.unshift('a[href="/reels/"], a[href^="/reels/"] { display: none !important; }');
  /* A profile's Reels tab (/name/reels/) only leads to "blocked" while Reels are off. */
  if (REELS === 'OFF') css.unshift('a[href$="/reels/"] { display: none !important; }');
  var CSS = css.join('\n');

  /* Home: a quote where the feed used to be, a new one each time you come back. */
  var QUOTES = (cfg.quotes || []).filter(function (q) { return q && q.text; });
  function cssString(s) {
    return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\A ') + '"';
  }
  function showQuote() {
    if (!QUOTES.length) return;
    var q = QUOTES[Math.floor(Math.random() * QUOTES.length)];
    var text = (q.by ? '\u201C' + q.text + '\u201D\n\u2014 ' + q.by : q.text) +
      '\n\n\nFeed hidden. Tap a story above, or use Search and Messages below.';
    var el = document.getElementById('unscroll-quote');
    if (!el) {
      var parent = document.head || document.documentElement;
      if (!parent) return;
      el = document.createElement('style');
      el.id = 'unscroll-quote';
      parent.appendChild(el);
    }
    el.textContent =
      'html[data-unscroll-page="home"] main:has(article)::after {' +
      ' content: ' + cssString(text) + ' !important; white-space: pre-line;' +
      ' padding: 64px 32px !important; font: italic 18px/1.5 Georgia, serif !important; color: #a8a8b0 !important; }';
  }

  function kind(p) {
    p = (p || '/').toLowerCase();
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(p)) return RULES[i][1];
    return 'OTHER';
  }

  function page(p) {
    switch (kind(p)) {
      case 'HOME': return REELS === 'FULL' ? 'home-open' : 'home'; /* a break shows the feed too */
      case 'SEARCH': return 'search';
      case 'EXPLORE': return 'blocked';
      case 'REELS_FEED': return REELS === 'FULL' ? 'other' : 'blocked';
      case 'SINGLE_REEL': return REELS === 'OFF' ? 'blocked' : REELS === 'SHARED' ? 'reel-one' : 'other';
      case 'PROFILE_REELS': return REELS === 'OFF' ? 'blocked' : 'other';
      default: return 'other';
    }
  }

  /*
   * "Only reels sent to me": one reel plays, but you can't swipe on to the next.
   * Two locks, because Instagram doesn't always tell the app when the reel changes:
   *  1. On a single reel, swipes and wheel scrolls are swallowed (dialogs such as
   *     comments still scroll).
   *  2. If the address still moves from one reel to a different one, the page is
   *     hidden and we step back to the reel you were sent.
   */
  var lastPath = null;
  function samePath(a, b) {
    return String(a).toLowerCase().replace(/\/+$/, '') === String(b).toLowerCase().replace(/\/+$/, '');
  }
  function swipedToAnotherReel(p) {
    return REELS === 'SHARED' && lastPath !== null &&
      kind(p) === 'SINGLE_REEL' && kind(lastPath) === 'SINGLE_REEL' && !samePath(p, lastPath);
  }
  function onOneReel() {
    var r = document.documentElement;
    return !!r && r.getAttribute('data-unscroll-page') === 'reel-one';
  }
  function swallow(e) {
    if (!onOneReel()) return;
    var t = e.target;
    if (t && t.closest && t.closest('[role="dialog"], textarea, input')) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
  }
  if (REELS === 'SHARED') {
    ['touchmove', 'wheel'].forEach(function (type) {
      window.addEventListener(type, swallow, { capture: true, passive: false });
    });
    window.addEventListener('keydown', function (e) {
      if (/^(ArrowUp|ArrowDown|PageUp|PageDown| |Spacebar)$/.test(e.key)) swallow(e);
    }, true);
    css.push(
      'html[data-unscroll-page="reel-one"], html[data-unscroll-page="reel-one"] body {' +
      ' overflow: hidden !important; overscroll-behavior: none !important; }',
      'html[data-unscroll-page="reel-one"] main * { scroll-snap-type: none !important; overscroll-behavior: none !important; }'
    );
    CSS = css.join('\n');
  }
  var backTimer = null;

  function ensureStyle() {
    if (document.getElementById('unscroll-css')) return;
    var parent = document.head || document.documentElement;
    if (!parent) return;
    var s = document.createElement('style');
    s.id = 'unscroll-css';
    s.textContent = CSS;
    parent.appendChild(s);
  }

  function tag() {
    var root = document.documentElement;
    if (!root) return;
    var path = location.pathname;
    var p = page(path);
    if (swipedToAnotherReel(path)) {
      p = 'blocked'; // never show a frame of the next reel
      if (!backTimer) backTimer = setTimeout(function () {
        backTimer = null;
        // The app usually steps back itself; only do it if we're still on the other reel.
        if (swipedToAnotherReel(location.pathname)) history.back();
      }, 400);
    } else {
      lastPath = path;
    }
    if (root.getAttribute('data-unscroll-page') !== p) {
      root.setAttribute('data-unscroll-page', p);
      if (p === 'home') showQuote();
    } else if (p === 'home' && !document.getElementById('unscroll-quote')) {
      showQuote(); // Instagram rebuilt <head>
    }
    ensureStyle();
  }

  ['pushState', 'replaceState'].forEach(function (m) {
    var orig = history[m];
    history[m] = function () {
      var r = orig.apply(this, arguments);
      tag();
      return r;
    };
  });
  window.addEventListener('popstate', tag);
  document.addEventListener('DOMContentLoaded', tag);
  tag();
  setInterval(tag, 200);
})();
