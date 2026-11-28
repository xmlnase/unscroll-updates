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
    /* Everywhere: no way into Explore (grids, hashtags, suggested people). Search stays. */
    'a[href^="/explore/"]:not([href^="/explore/search"]) { display: none !important; }',

    /* Home: keep the stories tray (not an <article>), hide every post and suggestion. */
    'html[data-unscroll-page="home"] article { display: none !important; }',
    /* With the posts hidden, the "loading more" spinner would spin forever. */
    'html[data-unscroll-page="home"] main [data-visualcompletion="loading-state"] { display: none !important; }',
    'html[data-unscroll-page="home"] main:has(article)::after {',
    '  content: "Feed hidden \\2014  tap a story above, or use Search and Messages below.";',
    '  display: block; padding: 48px 24px; text-align: center;',
    '  color: #8e8e8e; font: 15px/1.4 -apple-system, Roboto, sans-serif;',
    '}',

    /* Search: keep the box and the accounts list, hide post grids (a keyword search is one
       endless grid). Posts link as /p/ID or /name/p/ID, reels as /reel/ID or /name/reel/ID. */
    'html[data-unscroll-page="search"] main a[href*="/p/"],',
    'html[data-unscroll-page="search"] main a[href*="/reel/"] { display: none !important; }',
    'html[data-unscroll-page="search"] main:has(a[href*="/p/"])::before {',
    '  content: "Post grids are hidden. Search for an account by name instead.";',
    '  display: block; padding: 40px 24px; text-align: center;',
    '  color: #8e8e8e; font: 15px/1.4 -apple-system, Roboto, sans-serif;',
    '}',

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
  /* While Reels are off, a profile's Reels tab and its reel tiles only lead to "blocked":
     hide the tab, and dim the tiles (hiding them would leave holes in the grid). */
  if (REELS === 'OFF') css.unshift(
    'a[href$="/reels/"] { display: none !important; }',
    'a[href*="/reel/"] { opacity: .15 !important; pointer-events: none !important; }');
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
   * Reels sent to you play one at a time. Trying to go on to another one (a swipe or
   * scroll on the reel, the reel sliding away, or the address moving to a different
   * post or reel) puts up a full-screen "No scrolling" screen. It pauses the video and
   * its only way out is back to Messages. (A chat opens a reel as /p/ID in a pop-up.)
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
  /*
   * Watching one post or reel? On a phone a reel from a chat opens in a full-screen
   * viewer that keeps the chat's address, so a big reel-shaped video on screen counts
   * too. Stories keep their own swipes.
   */
  function onOneItem() {
    if (REELS === 'FULL' || /^\/stories\//i.test(location.pathname)) return false;
    return !!mediaKey(location.pathname) || !!viewerVideo();
  }
  /* The reel filling the screen in a viewer (55%+ of its height, 70%+ of its width), or null. */
  function viewerVideo() {
    var vids = document.getElementsByTagName('video');
    for (var i = 0; i < vids.length; i++) {
      var r = vids[i].getBoundingClientRect();
      if (r.height >= (window.innerHeight || 800) * 0.55 && r.height >= r.width * 1.3 &&
          r.width >= (window.innerWidth || 400) * 0.7 &&
          r.bottom > 0 && r.top < (window.innerHeight || 800)) return vids[i];
    }
    return null;
  }
  /* Is this video in a reel list (the snapping, scrolling viewer a chat opens)? */
  function inReelList(v) {
    for (var n = v.parentElement; n && n !== document.body; n = n.parentElement) {
      var cs = getComputedStyle(n);
      if (cs.scrollSnapType && cs.scrollSnapType !== 'none' && n.scrollHeight > n.clientHeight * 1.5) return true;
    }
    return false;
  }
  function srcOf(v) { return v.currentSrc || v.src || v.poster || ''; }
  /* A reel-shaped video: portrait 3:2 or taller (not a 4:5 post video) and reasonably big. */
  function isReel(v) {
    var r = v.getBoundingClientRect();
    return r.height >= (window.innerHeight || 800) * 0.3 && r.height >= r.width * 1.5;
  }
  function reelAt(x, y) {
    var vids = document.getElementsByTagName('video');
    for (var i = 0; i < vids.length; i++) {
      var r = vids[i].getBoundingClientRect();
      if (isReel(vids[i]) && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return vids[i];
    }
    return null;
  }

  var blocked = false;
  function pauseAll() {
    var vids = document.getElementsByTagName('video');
    for (var i = 0; i < vids.length; i++) { try { vids[i].muted = true; vids[i].pause(); } catch (e) {} }
  }
  function block(title, text) {
    if (blocked || REELS === 'FULL') return;
    blocked = true;
    pauseAll();
    var q = QUOTES.length ? QUOTES[Math.floor(Math.random() * QUOTES.length)] : null;
    var el = document.createElement('div');
    el.id = 'unscroll-stop';
    el.setAttribute('style', [
      'position:fixed', 'inset:0', 'z-index:2147483647', 'background:#0b0b0f',
      'display:flex', 'flex-direction:column', 'align-items:center', 'justify-content:center',
      'padding:32px', 'box-sizing:border-box', 'text-align:center', 'color:#ececf1',
      'font:16px/1.45 -apple-system,Roboto,sans-serif', 'touch-action:none'
    ].join(';'));
    el.innerHTML =
      '<div style="font-size:56px;line-height:1">✋</div>' +
      '<div id="unscroll-stop-t" style="font-size:24px;font-weight:700;margin:16px 0 8px"></div>' +
      '<div id="unscroll-stop-m" style="color:#a8a8b0;max-width:320px"></div>' +
      '<div id="unscroll-stop-q" style="font:italic 16px/1.5 Georgia,serif;color:#8e8e96;max-width:320px;margin-top:28px;white-space:pre-line"></div>' +
      '<button id="unscroll-stop-btn" style="margin-top:36px;padding:14px 28px;border:0;border-radius:12px;' +
      'background:#ff8a65;color:#0b0b0f;font:600 16px -apple-system,Roboto,sans-serif">Back to Messages</button>';
    el.querySelector('#unscroll-stop-t').textContent = title || 'No scrolling';
    el.querySelector('#unscroll-stop-m').textContent = text ||
      'You watched the reel you were sent. Swiping on to more reels is blocked.';
    if (q) el.querySelector('#unscroll-stop-q').textContent = q.by ? '“' + q.text + '”\n— ' + q.by : q.text;
    ['touchstart', 'touchmove', 'wheel', 'pointerdown', 'pointermove', 'click'].forEach(function (t) {
      el.addEventListener(t, function (e) {
        if (e.target && e.target.id === 'unscroll-stop-btn') return;
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      }, { passive: false });
    });
    el.querySelector('#unscroll-stop-btn').addEventListener('click', function () {
      location.href = '/direct/inbox/';
    });
    (document.body || document.documentElement).appendChild(el);
  }
  function unblockIfLeft() {
    /* Leaving the post/reel (back to the chat, another tab) takes the screen away. */
    if (!blocked || mediaKey(location.pathname) || viewerVideo()) return;
    blocked = false;
    watch = null;
    var el = document.getElementById('unscroll-stop');
    if (el) el.remove();
  }

  /* A swipe or scroll that starts on the reel. */
  var start = null;
  function point(e) { var t = (e.touches && e.touches[0]) || e; return { x: t.clientX, y: t.clientY }; }
  function onStart(e) {
    start = null;
    if (!onOneItem() || blocked) return;
    var p = point(e);
    if (reelAt(p.x, p.y)) start = p;
  }
  function onMove(e) {
    if (!start) return;
    var p = point(e);
    if (Math.abs(p.y - start.y) > 24 || Math.abs(p.x - start.x) > 40) {
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      start = null;
      block();
    }
  }

  /* The reel sliding away without a swipe we saw (or after one). */
  var watch = null; /* { key, video, top, src } for the reel on screen */
  function firstReel() {
    var v = viewerVideo();
    if (v) return v;
    var vids = document.getElementsByTagName('video');
    for (var i = 0; i < vids.length; i++) if (isReel(vids[i])) return vids[i];
    return null;
  }
  function checkReelMoved() {
    if (blocked || !onOneItem()) { if (!onOneItem()) watch = null; return; }
    var key = mediaKey(location.pathname) || 'viewer';
    if (!watch || watch.key !== key) {
      var f = firstReel();
      if (f) watch = { key: key, video: f, top: f.getBoundingClientRect().top, src: srcOf(f) };
      return;
    }
    var v = watch.video;
    if (!v.isConnected) {
      /* The reel was swapped out: a different one in its place means you moved on. */
      var n = firstReel();
      if (n && watch.src && srcOf(n) && srcOf(n) !== watch.src) block();
      else if (n) watch.video = n;
      return;
    }
    if (!watch.src) watch.src = srcOf(v);
    var r = v.getBoundingClientRect();
    if (Math.abs(r.top - watch.top) > r.height / 3) block();
  }

  /*
   * A reel viewer sizes each reel's box from the screen height (90vh x 9/16). Above
   * Unscroll's own bottom bar that box is narrower than the screen, while the video and
   * the like/comment/share buttons are laid out full width, so their right side is cut
   * off. Any box between a full-width reel and its scroll list that is narrower than the
   * reel is widened to match.
   */
  function fixCroppedReel() {
    var vw = window.innerWidth || 400;
    var vids = document.getElementsByTagName('video');
    for (var i = 0; i < vids.length; i++) {
      var v = vids[i], r = v.getBoundingClientRect();
      if (r.width < vw * 0.7 || r.height < r.width * 1.3) continue;
      for (var n = v.parentElement; n && n !== document.body; n = n.parentElement) {
        var b = n.getBoundingClientRect();
        if (Math.abs(b.height - r.height) > 4) break;
        if (b.width > 0 && b.width < r.width - 2) {
          n.style.setProperty('width', '100%', 'important');
          n.style.setProperty('max-width', 'none', 'important');
        }
      }
    }
  }

  if (REELS !== 'FULL') {
    var opt = { capture: true, passive: false };
    window.addEventListener('touchstart', onStart, opt);
    window.addEventListener('pointerdown', function (e) { if (!start) onStart(e); }, opt);
    window.addEventListener('touchmove', onMove, opt);
    window.addEventListener('pointermove', onMove, opt);
    window.addEventListener('wheel', function (e) {
      if (onOneItem() && reelAt(e.clientX, e.clientY)) {
        if (e.cancelable) e.preventDefault();
        e.stopImmediatePropagation();
        block();
      }
    }, opt);
    ['touchend', 'touchcancel', 'pointerup', 'pointercancel'].forEach(function (t) {
      window.addEventListener(t, function () { start = null; }, true);
    });
    window.addEventListener('scroll', checkReelMoved, true);
  }

  /*
   * Instagram's "Use the app" bar sits fixed above its bottom nav and covers the like and
   * comment buttons of a post. Its wording follows the account language.
   */
  var APP_BANNER = /^(use the app|app gebruiken|uygulamay\u0131 kullan|open (the )?app|uygulamada a\u00e7)$/i;
  function hideAppBanner() {
    var btns = document.querySelectorAll('button, a[role="button"], div[role="button"]');
    for (var i = 0; i < btns.length; i++) {
      if (!APP_BANNER.test((btns[i].textContent || '').trim())) continue;
      for (var n = btns[i]; n && n !== document.body; n = n.parentElement) {
        if (getComputedStyle(n).position === 'fixed') { n.style.setProperty('display', 'none', 'important'); break; }
      }
    }
  }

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
      block(); // a different post/reel straight after the one you were sent
    } else if (!blocked) {
      lastPath = path;
    }
    unblockIfLeft();
    if (!blocked && REELS === 'OFF') {
      /* Reels are blocked: a chat's reel viewer (it keeps the chat's address) stops at once. */
      var rv = viewerVideo();
      if (rv && inReelList(rv)) block('Reels are blocked', 'Reels sent to you are blocked too. To watch them, set \u22EF \u2192 Reels setting \u2192 Only reels sent to me.');
    }
    if (blocked) pauseAll(); // nothing plays behind the screen
    else checkReelMoved();
    fixCroppedReel();
    hideAppBanner();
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
