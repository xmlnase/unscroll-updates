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
    { match: '^/([^/]+/)?reel/[^/]+', page: 'SINGLE_REEL' },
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

    /* A post or reel opened from a chat pops up in a box whose bottom half (likes,
       comments) is wider than the video, so on a phone its right side is cut off.
       Keep everything inside the box. */
    '[role="dialog"] article, [role="dialog"] article * { max-width: 100% !important; min-width: 0 !important; box-sizing: border-box; }',
    '[role="dialog"] article section { flex-wrap: wrap !important; }',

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
      case 'SINGLE_REEL':
      case 'PROFILE_REELS': return REELS === 'OFF' ? 'blocked' : 'other';
      default: return 'other';
    }
  }

  /*
   * "Only reels sent to me": one reel plays, but you can't swipe on to the next.
   * Instagram opens a reel from a DM in different ways (its own /reel/ page, a pop-up
   * over the chat, an in-place viewer), so the lock doesn't rely on the address:
   *  1. A swipe that starts on a reel-shaped video (portrait, at least 3:2, not a
   *     4:5 post video) is swallowed: no scrolling, no swiping. Taps still work
   *     (pause, like, sound). Stories keep their own swipes.
   *  2. A scroll box holding that video is pinned where it was, in case a swipe
   *     gets through some other way.
   *  3. If the address moves straight from one post or reel to a different one
   *     (/p/ID, /reel/ID, /name/reel/ID, /reels/ID: a chat opens a reel as /p/ID),
   *     the page is hidden and we step back to the one you were sent.
   */
  var lastPath = null;
  /* The post/reel ID in an address, or null. /p/X, /reel/X and /name/reel/X are one item. */
  function mediaKey(p) {
    var m = /\/(?:p|reel|reels|tv)\/([^\/?#]+)/i.exec(p || '');
    return m ? m[1].toLowerCase() : null;
  }
  function swipedToAnotherReel(p) {
    if (REELS === 'FULL' || lastPath === null) return false;
    var a = mediaKey(lastPath), b = mediaKey(p);
    return !!a && !!b && a !== b;
  }

  var gesture = null; /* { x, y, locked, boxes: [[el, top, left]] } while a finger is down */
  function lockable() {
    return REELS !== 'FULL' && !/^\/stories\//i.test(location.pathname);
  }
  function bigVideoAt(x, y) {
    var vh = window.innerHeight || 800;
    var vids = document.getElementsByTagName('video');
    for (var i = 0; i < vids.length; i++) {
      var r = vids[i].getBoundingClientRect();
      if (r.height >= vh * 0.3 && r.height >= r.width * 1.5 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return vids[i];
    }
    return null;
  }
  function scrollBoxes(el) {
    var out = [];
    for (var n = el && el.parentElement; n; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 20 || n.scrollWidth > n.clientWidth + 20) out.push([n, n.scrollTop, n.scrollLeft]);
    }
    return out;
  }
  function point(e) {
    var t = (e.touches && e.touches[0]) || e;
    return { x: t.clientX, y: t.clientY };
  }
  function onStart(e) {
    gesture = null;
    if (!lockable()) return;
    var p = point(e);
    var v = bigVideoAt(p.x, p.y);
    if (v) gesture = { x: p.x, y: p.y, boxes: scrollBoxes(v) };
  }
  function onMove(e) {
    if (!gesture) return;
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation(); /* Instagram's own swipe code never hears it */
  }
  function onEnd() {
    var g = gesture;
    if (!g) return;
    setTimeout(function () { gesture = null; }, 600); /* let momentum settle, then let go */
    pin(g);
  }
  function pin(g) {
    for (var i = 0; i < g.boxes.length; i++) {
      var b = g.boxes[i];
      if (b[0].scrollTop !== b[1]) b[0].scrollTop = b[1];
      if (b[0].scrollLeft !== b[2]) b[0].scrollLeft = b[2];
    }
  }
  if (REELS !== 'FULL') {
    var opt = { capture: true, passive: false };
    window.addEventListener('touchstart', onStart, opt);
    window.addEventListener('pointerdown', function (e) { if (!gesture) onStart(e); }, opt);
    ['touchmove', 'pointermove', 'wheel'].forEach(function (type) {
      window.addEventListener(type, function (e) {
        if (type === 'wheel' && lockable() && bigVideoAt(e.clientX, e.clientY)) {
          e.preventDefault(); e.stopImmediatePropagation(); return;
        }
        onMove(e);
      }, opt);
    });
    ['touchend', 'touchcancel', 'pointerup', 'pointercancel'].forEach(function (type) {
      window.addEventListener(type, onEnd, true);
    });
    window.addEventListener('scroll', function () { if (gesture) pin(gesture); }, true);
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
