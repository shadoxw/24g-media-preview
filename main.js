/* ============================================================
   24G MEDIA — interface + data layer.
   The header and mobile menu, live counts, the inventory (network
   grid + owned map, flythrough markup, production-line modules)
   and the enquiry form. Everything that MOVES lives in motion.js.
   ============================================================ */

(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var html = document.documentElement;
  var WA = '971505377555';

  $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

  /* ---- shared formatting ---- */
  var TODAY = new Date().toISOString().slice(0, 10);
  var fmt = function (n) { return Number.isInteger(n) ? n : n.toFixed(1); };
  var pad2 = function (n) { return String(n).padStart(2, '0'); };
  var esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  };
  var monthYear = function (iso) {
    var d = new Date(iso + 'T00:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }).toUpperCase();
  };
  var dayMonthYear = function (iso) {
    var d = new Date(iso + 'T00:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  var isFree = function (s) { return s.status === 'available'; };
  /* placeholders are flagged in sites.json — they never count as real inventory */
  var isReal = function (s) { return s.verified !== false; };
  /* an available site whose start date has passed is simply available now */
  var when = function (s) { return isFree(s) && s.availableFrom <= TODAY ? 'Now' : monthYear(s.availableFrom); };
  var statusLabel = { available: 'Available', booked: 'Booked', coming: 'Coming soon' };
  var FORMAT = { unipole: 'Unipole', hoarding: 'Hoarding', rooftop: 'Rooftop', lightbox: 'Lightbox', digital: 'Digital LED', transparent: 'Transparent LED', indoor: 'Indoor LED', wrap: 'Building wrap' };
  var waLink = function (text) { return 'https://wa.me/' + WA + (text ? '?text=' + encodeURIComponent(text) : ''); };
  var chipFor = function (s) {
    return isReal(s)
      ? '<span class="chip chip--' + s.status + '">' + statusLabel[s.status] + '</span>'
      : '<span class="chip chip--sample">Sample</span>';
  };

  /* ---- header: a solid bar once the page moves, so nothing reads through the nav ---- */
  var head = $('.site-head');
  var onScroll = function () { if (head) head.classList.toggle('is-scrolled', (window.scrollY || 0) > 8); };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---- mobile menu: one button, a full-screen overlay ---- */
  var toggle = $('.nav-toggle'), nav = $('#primary-nav');
  if (toggle && nav) {
    var label = $('.nav-toggle__label', toggle);
    $$('a', nav).forEach(function (a, i) { a.style.setProperty('--i', i); });
    var foot = document.createElement('p');
    foot.className = 'nav__foot';
    foot.innerHTML = '<a href="' + waLink() + '" rel="noopener">WhatsApp</a><a href="tel:+971505377555">+971 50 537 7555</a>';
    nav.appendChild(foot);
    var isOpen = function () { return toggle.getAttribute('aria-expanded') === 'true'; };
    /* while the menu is open, the page behind it is inert */
    var behind = [$('main'), $('.site-footer'), $('.skip-link')].filter(Boolean);
    var setOpen = function (open, focusBack) {
      nav.classList.toggle('is-open', open);
      html.classList.toggle('menu-open', open);
      behind.forEach(function (el) { el.inert = open; });
      toggle.setAttribute('aria-expanded', String(open));
      if (label) label.textContent = open ? 'Close' : 'Menu';
      if (window.__lenis) { if (open) window.__lenis.stop(); else window.__lenis.start(); }
      if (open) { var first = $('a', nav); if (first) first.focus(); }
      else if (focusBack) toggle.focus();
    };
    toggle.addEventListener('click', function () { setOpen(!isOpen(), true); });
    nav.addEventListener('click', function (e) { if (isOpen() && e.target.closest('a')) setOpen(false, false); });
    addEventListener('keydown', function (e) {
      if (!isOpen()) return;
      if (e.key === 'Escape') { setOpen(false, true); return; }
      if (e.key === 'Tab') {                       // keep focus inside the open menu (DOM order: links, then the toggle)
        var f = $$('a', nav).concat([toggle]);
        var i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    });
    var wide = matchMedia('(min-width: 901px)');
    var onWide = function () { if (wide.matches && isOpen()) setOpen(false, false); };
    if (wide.addEventListener) wide.addEventListener('change', onWide); else if (wide.addListener) wide.addListener(onWide);
  }

  /* ---- enquiry form ----
     Labels, validation and states are real. Until 24G connects an inbox
     (data-endpoint on the form), a valid enquiry is handed to email or
     WhatsApp, already written — the page never claims it was received. */
  var form = $('[data-form]');
  if (form) {
    var F = function (id) { return $('#' + id, form); };
    var params = new URLSearchParams(location.search);
    var body = $('.form-body', form), handoff = $('[data-handoff]', form);
    var done = $('[data-form-done]', form), err = $('[data-form-err]', form);
    var submitBtn = $('[data-submit]', form);
    var NEEDS = {
      site: { label: 'Book a site', submit: 'Ask for dates & rates', dates: 'Campaign dates', msg: 'Anything else? (optional)', msgReq: false, show: ['site', 'dates', 'area'] },
      production: { label: 'Signage or LED build', submit: 'Ask for a production quote', dates: 'When do you need it?', msg: 'What should we build, and where?', msgReq: true, show: ['dates'] },
      maintenance: { label: 'Maintenance', submit: 'Send maintenance request', dates: '', msg: 'Which site or screen, and what needs fixing?', msgReq: true, show: [] },
      other: { label: 'Something else', submit: 'Send enquiry', dates: '', msg: 'How can we help?', msgReq: true, show: [] },
    };
    var MSG = {
      name: 'Add your name so we know who to reply to.',
      email: 'Check the email address, e.g. name@agency.ae',
      message: 'Tell us a little about what you need.',
    };
    var need = function () { var r = $('input[name="need"]:checked', form); return (r && NEEDS[r.value]) ? r.value : 'site'; };
    var val = function (id) {
      var f = F(id); if (!f) return '';
      var wrap = f.closest('[data-for]');
      return (wrap && wrap.hidden) ? '' : f.value.trim();
    };
    var applyNeed = function () {
      var n = NEEDS[need()];
      $$('[data-for]', form).forEach(function (el) { el.hidden = n.show.indexOf(el.getAttribute('data-for')) < 0; });
      var dl = $('#dates-label', form); if (dl && n.dates) dl.textContent = n.dates;
      var ml = $('#message-label', form); if (ml) ml.textContent = n.msg;
      var m = F('message'); if (m) m.required = n.msgReq;
      if (submitBtn && submitBtn.firstChild) submitBtn.firstChild.nodeValue = n.submit + ' ';
    };

    var pn = params.get('need'), ps = params.get('site');
    if (pn && NEEDS[pn]) { var rb = $('input[name="need"][value="' + pn + '"]', form); if (rb) rb.checked = true; }
    if (ps && F('site')) {
      F('site').value = ps;
      var lede = $('.page-head .lede');
      if (lede) lede.textContent = 'You are asking about ' + ps + '. Add your campaign dates and we will confirm availability and rates within one working day.';
    }
    applyNeed();
    form.addEventListener('change', function (e) { if (e.target && e.target.name === 'need') applyNeed(); });

    var validate = function () {
      var first = null;
      ['name', 'email', 'message'].forEach(function (id) {
        var f = F(id); if (!f) return;
        var bad = f.required && !f.checkValidity();
        var e = $('#' + id + '-err', form);
        if (e) e.textContent = bad ? MSG[id] : '';
        f.setAttribute('aria-invalid', bad ? 'true' : 'false');
        if (bad && !first) first = f;
      });
      if (first) first.focus();
      return !first;
    };
    var summary = function () {
      var rows = [
        ['Need', NEEDS[need()].label], ['Site', val('site')], ['Dates', val('dates')], ['Area', val('area')],
        ['Name', val('name')], ['Company', val('company')], ['Email', val('email')],
        ['Mobile / WhatsApp', val('phone')], ['Message', val('message')],
      ];
      return rows.filter(function (r) { return r[1]; }).map(function (r) { return r[0] + ': ' + r[1]; }).join('\n');
    };
    var button = function (cls, href, text) {
      var a = document.createElement('a');
      a.className = cls; a.href = href; a.rel = 'noopener';
      a.innerHTML = esc(text) + ' <span class="btn__arrow" aria-hidden="true">&rarr;</span>';
      return a;
    };

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (err) err.textContent = '';
      if (!validate()) return;
      var subject = '24G enquiry: ' + NEEDS[need()].label + (val('site') ? ' (' + val('site') + ')' : '');
      var text = summary();
      var endpoint = form.getAttribute('data-endpoint');

      if (endpoint) {
        var label0 = submitBtn.firstChild.nodeValue;
        submitBtn.disabled = true; submitBtn.firstChild.nodeValue = 'Sending… ';
        fetch(endpoint, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            body.hidden = true;
            done.textContent = 'Thanks, ' + val('name').split(' ')[0] + '. Your enquiry is with our team and we reply within one working day. Need an answer sooner? WhatsApp +971 50 537 7555.';
            done.focus();
          })
          .catch(function () {
            if (err) err.textContent = 'Your enquiry did not send. Your details are still here. Try again, or WhatsApp +971 50 537 7555.';
          })
          .then(function () { submitBtn.disabled = false; submitBtn.firstChild.nodeValue = label0; });
        return;
      }

      /* no inbox yet: hand the written enquiry to email or WhatsApp */
      handoff.innerHTML =
        '<p class="handoff__t" tabindex="-1">Your enquiry is ready to send.</p>' +
        '<p class="form-note">Choose how to send it. We reply within one working day.</p>' +
        '<div class="handoff__btns"></div>' +
        '<button class="link-u" type="button" data-edit>Edit the enquiry</button>';
      var btns = $('.handoff__btns', handoff);
      btns.appendChild(button('btn btn--fill', 'mailto:info@24gmedia.ae?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text), 'Send by email'));
      btns.appendChild(button('btn btn--line', waLink(subject + '\n\n' + text), 'Send on WhatsApp'));
      body.hidden = true; handoff.hidden = false;
      $('.handoff__t', handoff).focus();
      $('[data-edit]', handoff).addEventListener('click', function () {
        handoff.hidden = true; body.hidden = false;
        var n = F('name'); if (n) n.focus();
      });
    });
  }

  /* ---- live counts: verified inventory only ---- */
  function counts(d, sites) {
    var real = sites.filter(isReal);
    var free = real.filter(isFree).length;
    $$('[data-avail]').forEach(function (el) { el.textContent = free; });
    $$('[data-updated]').forEach(function (el) { if (d && d.updated) el.textContent = dayMonthYear(d.updated); });
    var samples = sites.length - real.length;
    $$('[data-sample-note]').forEach(function (el) {
      if (!samples) { el.hidden = true; return; }
      el.hidden = false;
      el.textContent = 'Preview: ' + samples + ' of ' + sites.length + ' listings are marked Sample. They hold the layout until 24G’s full inventory is loaded, and are not counted as available.';
    });
  }

  /* ---- one projection for both maps: equirectangular, latitude-corrected ---- */
  function fitProjection(list, VW, VH, PAD) {
    var latC = list.reduce(function (a, s) { return a + s.lat; }, 0) / list.length;
    var kx = Math.cos(latC * Math.PI / 180);
    var xs = list.map(function (s) { return s.lng * kx; });
    var ys = list.map(function (s) { return -s.lat; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var sc = Math.min(VW * (1 - 2 * PAD) / Math.max(1e-4, x1 - x0), VH * (1 - 2 * PAD) / Math.max(1e-4, y1 - y0));
    var mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    return {
      latMid: -my, lngMid: mx / kx,
      proj: function (lat, lng) { return { x: VW / 2 + (lng * kx - mx) * sc, y: VH / 2 + (-lat - my) * sc }; },
    };
  }
  /* graticule every 0.05°, wide enough that a moving camera never runs off it */
  function graticule(P, VW, VH) {
    var STEP = 0.05, out = '', n = function (v) { return v.toFixed(1); };
    for (var k = -30; k <= 30; k++) {
      var gy = P.proj(Math.round(P.latMid / STEP) * STEP + k * STEP, P.lngMid).y;
      if (gy > -VH && gy < VH * 2) out += '<line x1="' + -VW + '" y1="' + n(gy) + '" x2="' + VW * 2 + '" y2="' + n(gy) + '"/>';
      var gx = P.proj(P.latMid, Math.round(P.lngMid / STEP) * STEP + k * STEP).x;
      if (gx > -VW && gx < VW * 2) out += '<line x1="' + n(gx) + '" y1="' + -VH + '" x2="' + n(gx) + '" y2="' + VH * 2 + '"/>';
    }
    return out;
  }

  /* ---- format diagram with dimension lines, drawn to true aspect ---- */
  function diagram(w, h) {
    var AW = 250, AH = 120, X0 = 56, Y0 = 12;
    var s = Math.min(AW / w, AH / h);
    var pw = Math.max(4, w * s), ph = Math.max(4, h * s);
    var x = X0 + (AW - pw) / 2, y = Y0 + (AH - ph) / 2;
    var by = y + ph + 15, lx = x - 15, my = y + ph / 2;
    var n = function (v) { return v.toFixed(1); };
    return '<svg class="fd" viewBox="0 0 340 168" role="img" aria-label="Format: ' + fmt(w) + ' by ' + fmt(h) + ' metres">' +
      '<rect class="fd-face" x="' + n(x) + '" y="' + n(y) + '" width="' + n(pw) + '" height="' + n(ph) + '" pathLength="1"/>' +
      '<g class="fd-dim">' +
        '<line x1="' + n(x) + '" y1="' + n(by) + '" x2="' + n(x + pw) + '" y2="' + n(by) + '"/>' +
        '<line x1="' + n(x) + '" y1="' + n(by - 4) + '" x2="' + n(x) + '" y2="' + n(by + 4) + '"/>' +
        '<line x1="' + n(x + pw) + '" y1="' + n(by - 4) + '" x2="' + n(x + pw) + '" y2="' + n(by + 4) + '"/>' +
        /* a narrow face can't hold its width label underneath: it sits to the right */
        (pw < 44
          ? '<text x="' + n(x + pw + 9) + '" y="' + n(by + 4) + '" text-anchor="start">' + fmt(w) + ' M</text>'
          : '<text x="' + n(x + pw / 2) + '" y="' + n(by + 16) + '" text-anchor="middle">' + fmt(w) + ' M</text>') +
        '<line x1="' + n(lx) + '" y1="' + n(y) + '" x2="' + n(lx) + '" y2="' + n(y + ph) + '"/>' +
        '<line x1="' + n(lx - 4) + '" y1="' + n(y) + '" x2="' + n(lx + 4) + '" y2="' + n(y) + '"/>' +
        '<line x1="' + n(lx - 4) + '" y1="' + n(y + ph) + '" x2="' + n(lx + 4) + '" y2="' + n(y + ph) + '"/>' +
        '<text x="' + n(lx - 9) + '" y="' + n(my) + '" text-anchor="middle" transform="rotate(-90 ' + n(lx - 9) + ' ' + n(my) + ')">' + fmt(h) + ' M</text>' +
      '</g></svg>';
  }

  /* ---- THE FLYTHROUGH (home) ----
     Stops: available sites, one per format, verified data first, max
     six, run west → east so the route reads as one drive up the coast.
     When the real inventory lands in sites.json, it rebuilds itself. */
  function featured(sites) {
    var pool = sites.map(function (s, i) { return { s: s, i: i }; })
      .filter(function (o) { return isFree(o.s); })
      .sort(function (a, b) { return ((isReal(b.s) ? 1 : 0) - (isReal(a.s) ? 1 : 0)) || (a.i - b.i); });
    var seen = {}, out = [];
    pool.forEach(function (o) {
      if (out.length < 6 && !seen[o.s.type]) { seen[o.s.type] = 1; out.push(o); }
    });
    return out.sort(function (a, b) { return a.s.lng - b.s.lng; });
  }

  function buildFly(sites) {
    var host = $('[data-fly]');
    if (!host || $('.fly__cap', host)) return;
    var feat = featured(sites);
    if (feat.length < 2) return;

    var N = feat.length, VW = 1000, VH = 640;
    var P = fitProjection(feat.map(function (o) { return o.s; }), VW, VH, 0.2);
    var n = function (v) { return v.toFixed(1); };

    var pts = feat.map(function (o) {
      var p = P.proj(o.s.lat, o.s.lng);
      return { x: p.x, y: p.y, lat: o.s.lat, lng: o.s.lng, i: o.i };
    });
    var seg = [], cum = [0], total = 0;
    for (var j = 0; j < N - 1; j++) {
      var d = Math.hypot(pts[j + 1].x - pts[j].x, pts[j + 1].y - pts[j].y);
      seg.push(d); total += d; cum.push(total);
    }
    var path = pts.map(function (p, j) { return (j ? 'L' : 'M') + n(p.x) + ' ' + n(p.y); }).join(' ');

    /* other sites as dots — except where a stop's ring would swallow them */
    var dots = sites.map(function (s, i) {
      var p = P.proj(s.lat, s.lng);
      var nearStop = pts.some(function (q) { return q.i !== i && Math.hypot(q.x - p.x, q.y - p.y) < 18; });
      if (nearStop || pts.some(function (q) { return q.i === i; })) return '';
      return '<circle class="fm-dot' + (isFree(s) ? ' is-free' : '') + '" cx="' + n(p.x) + '" cy="' + n(p.y) + '" r="5"/>';
    }).join('');

    var pins = pts.map(function (p, j) {
      var left = p.x > VW * 0.62;
      return '<g class="fm-pin' + (j === 0 ? ' is-on' : '') + '" transform="translate(' + n(p.x) + ' ' + n(p.y) + ')">' +
        '<circle r="9"/>' +
        '<text class="fm-label" x="' + (left ? -46 : 46) + '" y="5" text-anchor="' + (left ? 'end' : 'start') + '">' +
          '<tspan class="fm-no">' + pad2(j + 1) + '</tspan><tspan class="fm-area" dx="10">' + esc(feat[j].s.area.toUpperCase()) + '</tspan></text>' +
      '</g>';
    }).join('');

    var active =
      '<g class="fm-active" transform="translate(' + n(pts[0].x) + ' ' + n(pts[0].y) + ')">' +
        '<line class="fm-cross" x1="-2600" y1="0" x2="2600" y2="0"/>' +
        '<line class="fm-cross" x1="0" y1="-2000" x2="0" y2="2000"/>' +
        '<circle class="fm-halo" r="34"/>' +
        '<circle class="fm-ring" r="15"/>' +
        '<circle class="fm-core" r="5"/>' +
      '</g>';

    var map =
      '<div class="fly__map">' +
        '<svg class="fm" viewBox="0 0 ' + VW + ' ' + VH + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' +
          '<g class="fm-cam">' +
            '<g class="fm-grid">' + graticule(P, VW, VH) + '</g>' +
            '<path class="fm-ghost" d="' + path + '"/>' +
            '<path class="fm-route" d="' + path + '"/>' +
            '<g class="fm-dots">' + dots + '</g>' +
            pins + active +
          '</g>' +
        '</svg>' +
        '<p class="meta fly__coord" data-fly-coord aria-hidden="true">' + pts[0].lat.toFixed(4) + '° N · ' + pts[0].lng.toFixed(4) + '° E</p>' +
        '<p class="fly__legend" aria-hidden="true"><span class="chip chip--available">Available</span><span class="chip chip--booked">Booked</span></p>' +
      '</div>';

    var caps = feat.map(function (o, j) {
      var s = o.s;
      return '<article class="fly__cap">' +
        '<p class="fly__meta meta"><b>' + pad2(j + 1) + '</b> ' + esc(s.area) + ' · ' + esc(s.emirate) + '</p>' +
        '<h3 class="fly__name">' + esc(s.name) + '</h3>' +
        '<div class="fly__plate">' + diagram(s.w, s.h) + '</div>' +
        '<dl class="fly__specs">' +
          '<div><dt>Format</dt><dd>' + esc(s.typeLabel) + '</dd></div>' +
          '<div><dt>Size</dt><dd>' + fmt(s.w) + ' × ' + fmt(s.h) + ' m</dd></div>' +
          '<div><dt>Faces</dt><dd>' + s.faces + '</dd></div>' +
          '<div><dt>Lit</dt><dd>' + (s.illuminated ? 'Yes' : 'No') + '</dd></div>' +
          '<div><dt>Available</dt><dd>' + when(s) + '</dd></div>' +
        '</dl>' +
        '<p class="fly__cta">' + chipFor(s) +
          '<a class="btn btn--line" href="contact.html?site=' + encodeURIComponent(s.name) + '">Ask for dates &amp; rates <span class="btn__arrow" aria-hidden="true">&rarr;</span></a></p>' +
      '</article>';
    }).join('');

    var bar =
      '<div class="fly__bar">' +
        '<p class="meta fly__n" aria-hidden="true">Stop <b data-fly-n>01</b> / ' + pad2(N) + '</p>' +
        '<div class="fly__segs" aria-hidden="true">' + feat.map(function () { return '<span><i></i></span>'; }).join('') + '</div>' +
        '<a class="link-u" href="network.html">All sites <span aria-hidden="true">&rarr;</span></a>' +
      '</div>';

    host.innerHTML = '<div class="fly__inner wrap">' + bar +
      '<p class="sr-only" data-fly-sr aria-live="polite"></p>' +
      '<div class="fly__grid">' + map + '<div class="fly__captions">' + caps + '</div></div></div>';
    host.__fly = {
      VW: VW, VH: VH, pts: pts, seg: seg, cum: cum, total: total,
      names: feat.map(function (o) { return o.s.name + ', ' + o.s.area + ', ' + o.s.emirate; }),
    };
  }

  /* ---- THE PRODUCTION LINE (capabilities): the LED face's modules ----
     19 × 9 modules on the drawn face; the ones that spell 24G in a 5×7
     pixel face light white when the site goes live. */
  function buildLine() {
    var g = $('[data-pl-mods]');
    if (!g || g.firstChild) return;
    var COLS = 19, ROWS = 9, X = 120, Y = 96, W = 400, H = 180, INS = 1.6;
    var cw = W / COLS, ch = H / ROWS;
    var GLYPH = {
      '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
      '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
      'G': ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
    };
    var lit = {};
    ['2', '4', 'G'].forEach(function (c, gi) {
      GLYPH[c].forEach(function (row, r) {
        for (var k = 0; k < 5; k++) if (row.charAt(k) === '#') lit[(r + 1) + ':' + (1 + gi * 6 + k)] = 1;
      });
    });
    var out = '';
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        out += '<rect class="pl-mod' + (lit[r + ':' + c] ? ' is-g' : '') + '" x="' + (X + c * cw + INS).toFixed(1) +
          '" y="' + (Y + r * ch + INS).toFixed(1) + '" width="' + (cw - INS * 2).toFixed(1) + '" height="' + (ch - INS * 2).toFixed(1) + '"/>';
      }
    }
    g.innerHTML = out;
  }

  /* ---- NETWORK PAGE: owned map + combinable filters + cards ---- */
  var grid = $('[data-net-grid]');

  /* proportional format diagram — a media buyer reads aspect ratio first */
  var plate = function (w, h) {
    var s = Math.min(150 / w, 84 / h);
    var pw = Math.max(6, w * s), ph = Math.max(6, h * s);
    var x = (170 - pw) / 2, y = 4 + (92 - ph) / 2;
    return '<svg viewBox="0 0 170 124" role="img" aria-label="' + fmt(w) + ' by ' + fmt(h) + ' metres">' +
      '<rect class="plate" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + pw.toFixed(1) + '" height="' + ph.toFixed(1) + '"/>' +
      '<text class="plate-dim" x="85" y="' + (y + ph + 17).toFixed(1) + '" text-anchor="middle">' + fmt(w) + ' × ' + fmt(h) + ' M</text>' +
      '</svg>';
  };

  /* the owned map: SVG, no third party, numbered pins that match the cards.
     Sizes are set in screen pixels (k = viewBox units per px), so labels
     stay legible at any width; the frame fits the Dubai–Sharjah cluster
     and far sites point off the edge instead of crushing the map. */
  function buildNetMap(sites) {
    var host = $('[data-map]');
    if (!host || !sites.length) return null;
    var visible = null, hotId = null;
    var n = function (v) { return v.toFixed(1); };

    function draw() {
      var r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var VW = 1000, VH = Math.round(VW * r.height / r.width), k = VW / r.width;
      var core = sites.filter(function (s) { return s.lng >= 54.8; });
      var P = fitProjection(core.length > 1 ? core : sites, VW, VH, 0.14);
      var mobile = r.width < 640;
      var fsNo = 12 * k, fsLab = 11 * k, rDot = 4.5 * k, rHalo = 12 * k;
      var placed = [];
      var hit = function (b) {
        return placed.some(function (p) { return b.x < p.x + p.w && b.x + b.w > p.x && b.y < p.y + p.h && b.y + b.h > p.y; });
      };
      var pts = sites.map(function (s, i) {
        var p = P.proj(s.lat, s.lng);
        var m = 24 * k;
        return { s: s, i: i, x: p.x, y: p.y, inside: p.x > m && p.x < VW - m && p.y > m && p.y < VH - m };
      });
      pts.forEach(function (o) {
        if (o.inside) placed.push({ x: o.x - rHalo, y: o.y - rHalo, w: rHalo * 2, h: rHalo * 2 });
      });
      /* the legend sits over the map's corner: nothing is placed under it */
      var lg = host.parentNode && host.parentNode.querySelector('.map__legend');
      if (lg) {
        var lr = lg.getBoundingClientRect();
        if (lr.width && lr.bottom > r.top && lr.top < r.bottom) {
          placed.push({ x: (lr.left - r.left - 8) * k, y: (lr.top - r.top - 8) * k, w: (lr.width + 16) * k, h: (lr.height + 16) * k });
        }
      }

      /* a number alone takes the first free spot around its pin, so sites
         that sit on top of each other (DIFC / SZR) stay readable */
      var nums = {}, labels = {}, numBoxes = [];
      var numHit = function (b) {
        return numBoxes.some(function (p) { return b.x < p.x + p.w && b.x + b.w > p.x && b.y < p.y + p.h && b.y + b.h > p.y; });
      };
      var placeNum = function (o) {
        var w = fsNo * 1.5, h = fsNo * 1.1, g = rHalo + 3 * k;
        var spots = [
          { x: 0, y: -g, a: 'middle' }, { x: 0, y: g + h * 0.8, a: 'middle' },
          { x: -g - w / 2, y: h * 0.35, a: 'middle' }, { x: g + w / 2, y: h * 0.35, a: 'middle' },
          { x: -g, y: -g, a: 'end' }, { x: g, y: g + h * 0.8, a: 'start' },
        ];
        for (var i = 0; i < spots.length; i++) {
          var sx = o.x + spots[i].x, sy = o.y + spots[i].y;
          var bx = spots[i].a === 'middle' ? sx - w / 2 : spots[i].a === 'end' ? sx - w : sx;
          var b = { x: bx, y: sy - h * 0.85, w: w, h: h };
          if (numHit(b) || hit(b)) continue;
          numBoxes.push(b); placed.push(b);
          nums[o.i] = spots[i];
          return;
        }
        nums[o.i] = spots[0];
      };
      /* desktop: number and area read as ONE label beside the pin
         ("03 DIFC"); where no spot is free, the number stands alone */
      pts.forEach(function (o) {
        if (!o.inside) return;
        if (mobile) { placeNum(o); return; }
        var no = pad2(o.i + 1), txt = o.s.area.toUpperCase();
        var w = (no.length + 1 + txt.length) * fsLab * 0.64, h = fsLab * 1.3, gap = rHalo + 5 * k;
        var cands = [
          { x: o.x + gap, y: o.y - h / 2, a: 'start' }, { x: o.x - gap - w, y: o.y - h / 2, a: 'end' },
          { x: o.x + gap, y: o.y + h * 0.6, a: 'start' }, { x: o.x - gap - w, y: o.y + h * 0.6, a: 'end' },
          { x: o.x + gap, y: o.y - h * 1.6, a: 'start' }, { x: o.x - gap - w, y: o.y - h * 1.6, a: 'end' },
        ];
        for (var c = 0; c < cands.length; c++) {
          var b = { x: cands[c].x, y: cands[c].y, w: w, h: h };
          if (b.x < 6 * k || b.x + w > VW - 6 * k || b.y < 6 * k || b.y + h > VH - 6 * k || hit(b)) continue;
          placed.push(b);
          var tx = cands[c].a === 'start' ? b.x : b.x + w;
          labels[o.i] = '<text class="nm-label" x="' + n(tx - o.x) + '" y="' + n(b.y + h * 0.8 - o.y) + '" text-anchor="' + cands[c].a +
            '" font-size="' + n(fsLab) + '"><tspan class="nm-no">' + no + '</tspan> ' + esc(txt) + '</text>';
          return;
        }
        placeNum(o);
      });

      var far = {}, pins = '';
      pts.forEach(function (o) {
        if (!o.inside) { (far[o.s.emirate] = far[o.s.emirate] || []).push(o); return; }
        var ns = nums[o.i];
        pins += '<g class="nm-pin is-' + o.s.status + '" data-id="' + esc(o.s.id) + '" transform="translate(' + n(o.x) + ' ' + n(o.y) + ')">' +
          '<circle class="nm-halo" r="' + n(rHalo) + '"/><circle class="nm-dot" r="' + n(rDot) + '"/>' +
          (ns ? '<text class="nm-no" x="' + n(ns.x) + '" y="' + n(ns.y) + '" text-anchor="' + ns.a + '" font-size="' + n(fsNo) + '">' + pad2(o.i + 1) + '</text>' : '') +
          (labels[o.i] || '') + '</g>';
      });

      var farSvg = '';
      Object.keys(far).forEach(function (em) {
        var list = far[em];
        var ax = list.reduce(function (a, o) { return a + o.x; }, 0) / list.length;
        var ay = list.reduce(function (a, o) { return a + o.y; }, 0) / list.length;
        var left = ax < VW / 2, down = ay > VH / 2;
        var x = left ? 18 * k : VW - 18 * k;
        var y = Math.max(28 * k, Math.min(VH - 18 * k, ay));
        var arrow = down ? (left ? '↙' : '↘') : (left ? '↖' : '↗');
        var nums = list.map(function (o) { return pad2(o.i + 1); }).join(' ');
        var txt = left ? arrow + ' ' + em.toUpperCase() + ' · ' + nums : em.toUpperCase() + ' · ' + nums + ' ' + arrow;
        farSvg += '<g class="nm-far"><text x="' + n(x) + '" y="' + n(y) + '" text-anchor="' + (left ? 'start' : 'end') +
          '" font-size="' + n(fsLab) + '">' + esc(txt) + '</text></g>';
      });

      host.innerHTML = '<svg class="nm" viewBox="0 0 ' + VW + ' ' + VH + '" aria-hidden="true" focusable="false">' +
        '<g class="nm-grid">' + graticule(P, VW, VH) + '</g>' + farSvg + pins + '</svg>';
      apply();
    }
    function apply() {
      $$('.nm-pin', host).forEach(function (g) {
        var id = g.getAttribute('data-id');
        g.classList.toggle('is-out', !!visible && !visible[id]);
        g.classList.toggle('is-hot', id === hotId);
      });
    }
    draw();
    var to; addEventListener('resize', function () { clearTimeout(to); to = setTimeout(draw, 160); });
    return {
      show: function (list) { visible = {}; list.forEach(function (s) { visible[s.id] = 1; }); apply(); },
      hot: function (id) { hotId = id; apply(); },
    };
  }

  function startGrid(sites) {
    var countEl = $('[data-net-count]');
    var bar = $('[data-filters]');
    var state = { status: 'all', type: 'all', emirate: 'all' };
    var map = buildNetMap(sites);

    var uniq = function (key, labelOf) {
      var seen = {}, out = [];
      sites.forEach(function (s) {
        if (!seen[s[key]]) { seen[s[key]] = 1; out.push({ v: s[key], t: labelOf ? labelOf(s) : s[key] }); }
      });
      return out;
    };
    var groupHTML = function (name, aria, items) {
      return '<div class="filter-group" role="radiogroup" aria-label="' + aria + '" data-group="' + name + '">' +
        items.map(function (it, i) {
          return '<button class="filter" type="button" role="radio" aria-checked="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) +
            '" data-value="' + esc(it.v) + '">' + esc(it.t) + '</button>';
        }).join('') + '</div>';
    };
    var pick = function (b) {
      var g = b.parentNode;
      state[g.getAttribute('data-group')] = b.getAttribute('data-value');
      $$('.filter', g).forEach(function (x) { var on = x === b; x.setAttribute('aria-checked', String(on)); x.tabIndex = on ? 0 : -1; });
      render();
    };
    if (bar) {
      bar.innerHTML =
        groupHTML('status', 'Availability', [{ v: 'all', t: 'Any status' }, { v: 'available', t: 'Available now' }]) +
        groupHTML('type', 'Format', [{ v: 'all', t: 'All formats' }].concat(uniq('type', function (s) { return FORMAT[s.type] || s.typeLabel; }))) +
        groupHTML('emirate', 'Emirate', [{ v: 'all', t: 'All emirates' }].concat(uniq('emirate')));
      bar.addEventListener('click', function (e) { var b = e.target.closest('.filter'); if (b) pick(b); });
      bar.addEventListener('keydown', function (e) {           // radio pattern: arrows move the choice
        var b = e.target.closest('.filter'); if (!b) return;
        var dir = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : 0;
        if (!dir) return;
        e.preventDefault();
        var all = $$('.filter', b.parentNode), i = (all.indexOf(b) + dir + all.length) % all.length;
        pick(all[i]); all[i].focus();
      });
    }

    function card(s) {
      return '<article class="card" id="site-' + esc(s.id) + '" data-id="' + esc(s.id) + '">' +
        '<div class="card__top"><div>' +
          '<p class="card__no meta">' + pad2(sites.indexOf(s) + 1) + '</p>' +
          '<h2 class="card__name">' + esc(s.name) + '</h2>' +
          '<p class="card__area meta">' + esc(s.area) + ' · ' + esc(s.emirate) + '</p>' +
        '</div>' + chipFor(s) + '</div>' +
        '<div class="card__figure">' + plate(s.w, s.h) + '</div>' +
        '<dl class="card__specs">' +
          '<div><dt>Format</dt><dd>' + esc(s.typeLabel) + '</dd></div>' +
          '<div><dt>Size</dt><dd>' + fmt(s.w) + ' × ' + fmt(s.h) + ' m</dd></div>' +
          '<div><dt>Faces</dt><dd>' + s.faces + '</dd></div>' +
          '<div><dt>Lit</dt><dd>' + (s.illuminated ? 'Yes' : 'No') + '</dd></div>' +
          '<div><dt>' + (isFree(s) ? 'Available' : 'Free from') + '</dt><dd>' + when(s) + '</dd></div>' +
        '</dl>' +
        '<a class="btn btn--line card__cta" href="contact.html?site=' + encodeURIComponent(s.name) + '">' +
          (isFree(s) ? 'Ask for dates &amp; rates' : 'Ask about ' + when(s)) +
          ' <span class="btn__arrow" aria-hidden="true">&rarr;</span></a>' +
        '<a class="link-u card__wa" href="' + waLink('Hi 24G, please send dates and rates for ' + s.name + '.') + '" rel="noopener">or WhatsApp about this site</a>' +
      '</article>';
    }

    function render() {
      var list = sites.filter(function (s) {
        return (state.status === 'all' || s.status === state.status) &&
               (state.type === 'all' || s.type === state.type) &&
               (state.emirate === 'all' || s.emirate === state.emirate);
      });
      if (countEl) {
        var real = sites.filter(isReal), free = real.filter(isFree).length;
        countEl.innerHTML = '<span class="meta">Showing <b style="color:var(--text)">' + list.length + '</b> of ' + sites.length +
          ' listings · <b style="color:var(--red-ink)">' + free + '</b> verified and available now</span>';
      }
      if (map) map.show(list);
      if (!list.length) {
        grid.innerHTML = '<p class="net-empty meta">No sites match those filters. <button class="link-u" data-reset type="button">Show everything</button></p>';
        var reset = $('[data-reset]', grid);
        if (reset) reset.addEventListener('click', function () {
          if (bar) $$('.filter-group', bar).forEach(function (g) { pick($('.filter', g)); });
          /* the reset button is gone with the empty state: focus lands on the filters */
          var first = bar && $('.filter', bar);
          if (first) first.focus();
        });
        return;
      }
      grid.innerHTML = list.map(card).join('');
      if (map) {
        $$('.card', grid).forEach(function (c) {
          var id = c.getAttribute('data-id');
          c.addEventListener('pointerenter', function () { map.hot(id); });
          c.addEventListener('pointerleave', function () { map.hot(null); });
          c.addEventListener('focusin', function () { map.hot(id); });
          c.addEventListener('focusout', function () { map.hot(null); });
        });
      }
      if (window.ScrollTrigger) ScrollTrigger.refresh();
    }
    render();
    /* arriving on an old /projects/show/* URL lands on the site's card */
    if (location.hash) { var t = $(location.hash); if (t) t.scrollIntoView({ block: 'center' }); }
  }

  /* ---- boot: one data source, every consumer ---- */
  function start(d) {
    var sites = (d && d.sites) || [];
    counts(d, sites);
    buildFly(sites);
    if (grid) startGrid(sites);
    document.dispatchEvent(new CustomEvent('sites:ready'));
  }

  buildLine();
  if (window.__SITES) {
    start(window.__SITES);                    // inlined build — works from file:// too
  } else if (grid || $('[data-fly]') || $('[data-avail]')) {
    fetch('data/sites.json')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(start)
      .catch(function () {
        if (grid) grid.insertAdjacentHTML('afterbegin', '<p class="net-empty meta">The live list could not load. Call +971 50 537 7555 and we will send the current availability sheet.</p>');
      });
  }
})();
