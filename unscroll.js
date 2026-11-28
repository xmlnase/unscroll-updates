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
 * The app sets window.__unscrollCfg = { reels: "OFF"|"SHARED"|"FULL",
 * rules: [...config.json rules...] } just before this script, so the address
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
  var CSS = css.join('\n');

  function kind(p) {
    p = (p || '/').toLowerCase();
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(p)) return RULES[i][1];
    return 'OTHER';
  }

  function page(p) {
    switch (kind(p)) {
      case 'HOME': return 'home';
      case 'SEARCH': return 'search';
      case 'EXPLORE': return 'blocked';
      case 'REELS_FEED': return REELS === 'FULL' ? 'other' : 'blocked';
      case 'SINGLE_REEL':
      case 'PROFILE_REELS': return REELS === 'OFF' ? 'blocked' : 'other';
      default: return 'other';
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
    var p = page(location.pathname);
    if (root.getAttribute('data-unscroll-page') !== p) root.setAttribute('data-unscroll-page', p);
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
