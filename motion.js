/* ============================================================
   24G MEDIA — MOTION
   Everything that moves on the DOM side. (world.js owns the
   three.js city behind the page; city.js is its 2D stand-in.)

   THE BRAND MARK: the real logo, never a reconstruction. It
   enters large and centred, makes ONE liquid flight to the header
   — a small WebGL ripple surface over the real artwork, an SVG
   displacement filter as the fallback — and stays there as the
   header's live mark. Hover the header logo and it ripples.

   Also here: smooth scroll + the scroll bridge, the footer's live
   line, custom cursor with magnetic targets
   and contextual labels, page covers, velocity-skewed type,
   decoding labels, the velocity marquee, rolling nav links, the
   two pinned set pieces (network flythrough, production line),
   masked type, reveals, card tilt and the footer finale.
   ============================================================ */

(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var html = document.documentElement;
  var REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DESKTOP = matchMedia('(min-width: 900px)').matches;
  var FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (!window.gsap || !window.ScrollTrigger) { html.classList.add('no-motion'); html.classList.remove('arriving'); return; }
  gsap.registerPlugin(ScrollTrigger);
  var hasSplit = !!window.SplitText;
  if (hasSplit) gsap.registerPlugin(SplitText);
  ScrollTrigger.config({ ignoreMobileResize: true });

  var EASE = 'power4.out';
  var EASE_IO = 'power4.inOut';
  var clamp01 = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  function pad(n) { return String(n).padStart(2, '0'); }

  /* rest-anchored snapping for the pinned set pieces: a nudge under a
     fifth of a stop settles back, one gesture moves exactly one stop
     (never two), a fling rounds to the nearest */
  function stopSnap(N) {
    var inc = 1 / (N - 1), s = { rest: 0 };
    s.to = function (v) {
      var from = s.rest * inc, d = v - from;
      if (Math.abs(d) < inc * 0.22) return from;
      if (Math.abs(d) <= inc * 1.1) return clamp01(from + (d > 0 ? inc : -inc));
      return Math.round(v / inc) * inc;
    };
    s.settle = function (self) { s.rest = Math.round(self.progress * (N - 1)); };
    return s;
  }

  /* the entry hand-off: the hero headline rises the moment the mark
     lifts away to the header — never underneath it */
  var launchQ = [], launched = false;
  function whenLaunched(fn) { if (launched) fn(); else launchQ.push(fn); }
  function flushLaunch() { launched = true; launchQ.splice(0).forEach(function (fn) { fn(); }); }

  /* the curtain: whatever "enters" waits for the red page cover to lift,
     so nothing plays — or assembles itself — underneath it */
  var revealQ = [], revealed = false;
  function whenRevealed(fn) { if (revealed) fn(); else revealQ.push(fn); }
  function flushReveal() {
    revealed = true;
    revealQ.splice(0).forEach(function (fn) { fn(); });
    document.dispatchEvent(new Event('page:revealed'));      // the world re-measures the settled type
  }

  /* the fixed header's height — pinned stages sit just under it */
  var head = $('.site-head');
  function setHead() { if (head) html.style.setProperty('--head-h', head.offsetHeight + 'px'); }
  setHead();

  /* ---------------------------------------------------------------
     0 · smooth scroll + the shared scroll bridge + the rail
     --------------------------------------------------------------- */
  var lenis = null;
  if (!REDUCED && window.Lenis) {
    lenis = new Lenis({ autoRaf: false });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(function (t) { if (lenis) lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
  }
  window.__lenis = lenis;
  window.__site = { scroll: 0, velocity: 0 };

  var rail = document.createElement('div');
  rail.className = 'scroll-rail';
  rail.setAttribute('aria-hidden', 'true');
  document.body.appendChild(rail);

  ScrollTrigger.create({
    start: 0, end: 'max',
    onUpdate: function (self) {
      window.__site.scroll = self.progress;
      window.__site.velocity = self.getVelocity() / 1000;
      rail.style.transform = 'scaleX(' + self.progress.toFixed(4) + ')';
    },
  });
  /* velocity decays to rest when the scroll stops (getVelocity only updates on scroll) */
  gsap.ticker.add(function () {
    var v = window.__site.velocity;
    if (v !== 0) window.__site.velocity = Math.abs(v) < 0.01 ? 0 : v * 0.9;
  });

  /* ---------------------------------------------------------------
     0b · the footer's live line: verified free sites (data/sites.json
     only) and the time in Dubai. The left-hand dial + HUD rail was
     retired at the client's request — the page reads clearer without it.
     --------------------------------------------------------------- */
  var footLive = null, legal = $('.foot-legal'), freeText = '';
  if (legal) {
    footLive = document.createElement('p');
    footLive.className = 'foot-live'; footLive.setAttribute('aria-hidden', 'true');
    legal.appendChild(footLive);
  }
  var dxb = null;
  try { dxb = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); } catch (e) { dxb = null; }
  function tickClock() {
    if (!footLive) return;
    var time = dxb ? dxb.format(new Date()) : '--:--';
    footLive.textContent = (freeText ? 'FREE ' + freeText + ' · ' : '') + 'DXB ' + time;
  }
  function readInventory() {
    var sites = (window.__SITES && window.__SITES.sites) || [];
    var free = sites.filter(function (s) { return s.verified !== false && s.status === 'available'; }).length;
    freeText = sites.length ? pad(free) : '';
    tickClock();
  }
  readInventory();
  if (!freeText) document.addEventListener('sites:ready', readInventory, { once: true });
  if (footLive) setInterval(tickClock, 10000);

  /* ---------------------------------------------------------------
     1 · THE BRAND MARK — real logo, liquid only in transit
     --------------------------------------------------------------- */
  var FX = '<svg class="fx-defs" aria-hidden="true" focusable="false"><defs>' +
    '<filter id="fx-liquid" x="-35%" y="-35%" width="170%" height="170%" color-interpolation-filters="sRGB">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.010 0.016" numOctaves="2" seed="9" result="noise"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="noise" scale="0" xChannelSelector="R" yChannelSelector="G" result="disp"/>' +
      '<feGaussianBlur in="disp" stdDeviation="0" result="soft"/>' +
      '<feColorMatrix in="soft" type="matrix" result="goo" ' +
        'values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 26 -11"/>' +
      '<feComposite in="goo" in2="goo" operator="atop"/>' +
    '</filter></defs></svg>';
  document.body.insertAdjacentHTML('beforeend', FX);

  var slots = $$('.drop-slot');
  var mark = null, markImg = null, ripple = null, markTilt = null, markGlow = null;
  var tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  if (FINE) {
    addEventListener('pointermove', function (e) {
      if (!mark) return;
      var r = mark.getBoundingClientRect();
      // the mark leans toward the cursor — parallax, capped so it stays legible
      tilt.tx = Math.max(-14, Math.min(14, (e.clientX - (r.left + r.width / 2)) / 26));
      tilt.ty = Math.max(-14, Math.min(14, (e.clientY - (r.top + r.height / 2)) / 26));
    }, { passive: true });
  }
  var fxTurb = $('#fx-liquid feTurbulence');
  var fxDisp = $('#fx-liquid feDisplacementMap');
  var fxBlur = $('#fx-liquid feGaussianBlur');

  if (slots.length || $('.brand')) {
    mark = document.createElement('div');
    mark.className = 'brandmark';
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML =
      '<span class="brandmark__glow"></span>' +
      '<span class="brandmark__tilt">' +
        '<span class="brandmark__fx">' +
          '<img class="brandmark__img" src="assets/logo-512.png" alt="" width="512" height="512" decoding="async">' +
        '</span>' +
      '</span>' +
      '<span class="brandmark__ripple"></span>';
    document.body.appendChild(mark);
    markImg = $('.brandmark__fx', mark);
    ripple = $('.brandmark__ripple', mark);
    markTilt = $('.brandmark__tilt', mark);
    markGlow = $('.brandmark__glow', mark);
  }

  /* ---------------------------------------------------------------
     1b · the ripple surface
     A small WebGL layer that draws the REAL logo (full colour, so the
     24G reads) and displaces it with smooth concentric waves. Smooth
     and radial on purpose: turbulence noise shatters lettering, a
     coherent wave carries body and letters together. Built when the
     browser is idle; falls back silently to the crisp <img>.
     --------------------------------------------------------------- */
  var mgl = null;

  function initMarkGL() {
    if (!mark || REDUCED) return;
    var cv = document.createElement('canvas');
    cv.className = 'brandmark__gl';
    cv.setAttribute('aria-hidden', 'true');
    var g = null;
    try { g = cv.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true }); } catch (e) { g = null; }
    if (!g) return;

    var VS = 'attribute vec2 aPos;\nvarying vec2 vUv;\nvoid main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.,1.); }';
    var FS = [
      'precision highp float;',
      'varying vec2 vUv;',
      'uniform sampler2D uTex;',
      'uniform vec4 uR[3];',            // xy centre (uv) · z age (s) · w strength
      'uniform float uTime, uIdle;',
      'void main(){',
      '  vec2 uv = vUv;',
      '  vec2 d = vec2(0.0);',
      '  float crest = 0.0;',
      '  for (int i = 0; i < 3; i++) {',
      '    vec4 R = uR[i];',
      '    if (R.w > 0.001) {',
      '      vec2 v = uv - R.xy;',
      '      float r = length(v) + 0.0001;',
      '      float front = R.z * 0.62;',                       // ring expands outward
      '      float ring = exp(-pow((r - front) / 0.20, 2.0));',
      '      float wave = sin(r * 34.0 - R.z * 8.5);',
      '      float life = exp(-R.z * 1.05);',
      '      float amp = ring * life * R.w;',
      '      d += (v / r) * wave * amp * 0.055;',              // ~28px on a 512 box
      '      crest += wave * amp; } }',
      '  d += vec2(sin(uv.y*13.0 + uTime*1.1), cos(uv.x*11.0 + uTime*0.85)) * 0.0035 * uIdle;',
      '  vec4 c = texture2D(uTex, clamp(uv + d, 0.002, 0.998));',
      '  float redness = clamp(1.0 - (c.g + c.b) * 1.6, 0.0, 1.0);',
      '  float k = clamp(crest, -1.0, 1.0);',
      '  c.rgb += vec3(1.0, 0.95, 0.93) * max(0.0, k) * 0.85 * redness;',
      '  c.rgb *= 1.0 - max(0.0, -k) * 0.38 * redness;',
      '  gl_FragColor = c;',
      '}',
    ].join('\n');

    function mk(t, src) {
      var s = g.createShader(t); g.shaderSource(s, src); g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s));
      return s;
    }
    var pr;
    try {
      pr = g.createProgram();
      g.attachShader(pr, mk(g.VERTEX_SHADER, VS));
      g.attachShader(pr, mk(g.FRAGMENT_SHADER, FS));
      g.linkProgram(pr);
      if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(pr));
    } catch (err) { window.__markGlErr = String(err); return; }

    g.useProgram(pr);
    var buf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, buf);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    var aP = g.getAttribLocation(pr, 'aPos');
    g.enableVertexAttribArray(aP);
    g.vertexAttribPointer(aP, 2, g.FLOAT, false, 0, 0);
    var uR = g.getUniformLocation(pr, 'uR'),
        uTime = g.getUniformLocation(pr, 'uTime'),
        uIdle = g.getUniformLocation(pr, 'uIdle'),
        uTex = g.getUniformLocation(pr, 'uTex');
    g.enable(g.BLEND);
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);

    var tex = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, tex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.uniform1i(uTex, 0);

    var ready = false, im = new Image();
    im.onload = function () {
      g.bindTexture(g.TEXTURE_2D, tex);
      g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, im);
      ready = true;
      mark.classList.add('has-gl');           // hides the <img>, shows the canvas
    };
    if (location.protocol === 'file:') {
      // WebGL cannot texture a file:// image — load the inlined copy instead
      var sc = document.createElement('script');
      sc.src = 'assets/logo-uri.js';
      sc.onload = function () { if (window.__LOGO_URI) im.src = window.__LOGO_URI; };
      document.head.appendChild(sc);
    } else {
      im.src = 'assets/logo-512.png';
    }

    var rs = [{ x: .5, y: .5, t: 9, s: 0 }, { x: .5, y: .5, t: 9, s: 0 }, { x: .5, y: .5, t: 9, s: 0 }];
    var buf12 = new Float32Array(12);
    var next = 0;
    var dpr = Math.min(devicePixelRatio || 1, 2);
    function size() {
      var px = Math.round(260 * dpr);
      if (cv.width !== px) { cv.width = px; cv.height = px; g.viewport(0, 0, px, px); }
    }

    mgl = {
      ripple: function (ux, uy, strength) {
        var r = rs[next % 3]; next++;
        r.x = ux; r.y = uy; r.t = 0; r.s = strength === undefined ? 1 : strength;
      },
      frame: function (dt, idle) {
        if (!ready) return;
        size();
        for (var i = 0; i < 3; i++) {
          var r = rs[i];
          r.t += dt;
          if (r.t > 3.0) r.s = 0;
          buf12[i * 4] = r.x; buf12[i * 4 + 1] = r.y; buf12[i * 4 + 2] = r.t; buf12[i * 4 + 3] = r.s;
        }
        g.useProgram(pr);
        g.uniform4fv(uR, buf12);
        g.uniform1f(uTime, performance.now() / 1000);
        g.uniform1f(uIdle, idle);
        g.activeTexture(g.TEXTURE0);
        g.bindTexture(g.TEXTURE_2D, tex);
        g.clearColor(0, 0, 0, 0);
        g.clear(g.COLOR_BUFFER_BIT);
        g.drawArrays(g.TRIANGLES, 0, 3);
      },
    };
    mark.insertBefore(cv, mark.firstChild);
  }
  (window.requestIdleCallback || function (f) { return setTimeout(f, 200); })(initMarkGL, { timeout: 1200 });

  var mState = { x: 0, y: 0, s: 1, tx: 0, ty: 0, ts: 1, live: 0, pop: 1 };
  var liquid = { v: 0 };            // 0 = crisp mark · 1 = fully liquid
  var lastT = performance.now();

  /* where the header's mark sits — the entry flight's destination */
  var docked = false;
  function brandSlot() {
    var img = $('.brand img');
    if (!img) return { x: 60, y: 34, s: 0.16 };
    var r = img.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, s: r.width / 260 };
  }

  /* watermarks reveal with their section (presence, not travel) */
  if (slots.length) {
    ScrollTrigger.batch(slots, {
      start: 'top 92%', once: true,
      onEnter: function (b) { b.forEach(function (el, i) { gsap.delayedCall(i * 0.08, function () { el.classList.add('is-in'); }); }); },
    });
  }

  /* the liquid pulse: turbulence + displacement + goo, then settle */
  function liquefy(strength, dur) {
    if (REDUCED || !fxDisp) return;
    strength = strength === undefined ? 1 : strength;
    gsap.killTweensOf(liquid);
    gsap.timeline()
      .to(liquid, { v: strength, duration: (dur || 0.45) * 0.42, ease: 'power2.out' })
      .to(liquid, { v: 0, duration: (dur || 0.45) * 1.5, ease: 'power3.inOut' });
  }

  /* MEASURED FINDING (STUDY.md): no top-ranked site flies a logo between
     sections. lusion parks it, obys pins it centre-screen, merci-michel
     does ONE hero→header morph. So: one entry flight, then the mark is
     the header's fixed point. Sections get watermarks instead. */
  function markFrame() {
    if (!mark) return;
    if (docked) {
      var b = brandSlot();
      mState.tx = b.x; mState.ty = b.y; mState.ts = b.s;
      mState.live += (1 - mState.live) * 0.08;
    } else {
      mState.tx = innerWidth * 0.5;
      mState.ty = innerHeight * 0.46;
      mState.ts = Math.min(1.5, innerWidth / 900);
      mState.live += (1 - mState.live) * 0.10;
    }
    var k = REDUCED ? 1 : 0.085;
    var dx = mState.tx - mState.x, dy = mState.ty - mState.y;
    mState.x += dx * k; mState.y += dy * k; mState.s += (mState.ts - mState.s) * k;

    // travelling far keeps it liquid; arriving lets surface tension win
    var travel = Math.min(1, (Math.abs(dx) + Math.abs(dy)) / 260);
    var vel = Math.min(0.6, Math.abs(window.__site.velocity) * 0.22);
    var amount = Math.max(liquid.v, travel * 0.85 + vel);

    /* the GL surface carries the ripple; the SVG filter is only the
       fallback path, kept gentle so lettering survives turbulence */
    if (mgl) {
      var now = performance.now();
      mgl.frame(Math.min(0.05, (now - lastT) / 1000) || 0.016, 0.35 + amount);
      lastT = now;
      if (fxDisp) fxDisp.setAttribute('scale', '0');
    } else if (fxDisp) {
      fxDisp.setAttribute('scale', (amount * 15).toFixed(1));
      fxBlur.setAttribute('stdDeviation', (amount * 0.9).toFixed(2));
      var f = 0.009 + amount * 0.005;
      fxTurb.setAttribute('baseFrequency', f.toFixed(4) + ' ' + (f * 1.6).toFixed(4));
    }
    /* lean toward the cursor, and throw more light the harder it works */
    tilt.x += (tilt.tx - tilt.x) * 0.07;
    tilt.y += (tilt.ty - tilt.y) * 0.07;
    if (markTilt) gsap.set(markTilt, { rotateY: tilt.x, rotateX: -tilt.y, transformPerspective: 700 });
    if (markGlow) {
      var heat = Math.min(1, amount * 0.9 + Math.abs(window.__site.velocity) * 0.12);
      gsap.set(markGlow, { opacity: 0.16 + heat * 0.42, scale: 1 + heat * 0.16 });
    }
    // squash along the direction of travel — it has weight
    var stretch = 1 + Math.min(0.16, (Math.abs(dx) + Math.abs(dy)) / 2600);
    var sc = mState.s * mState.pop;
    gsap.set(mark, {
      x: mState.x, y: mState.y,
      scaleX: sc * stretch, scaleY: sc / stretch,
      autoAlpha: mState.live,
      rotate: Math.max(-9, Math.min(9, dx * 0.025)),
    });
  }

  if (mark) {
    gsap.set(mark, { xPercent: -50, yPercent: -50, autoAlpha: 0 });
    mState.x = mState.tx = innerWidth * 0.5;
    mState.y = mState.ty = innerHeight * 0.46;
    mState.s = mState.ts = Math.min(1.5, innerWidth / 900);
    html.classList.add('mark-flying');
    gsap.ticker.add(markFrame);

    /* THE ENTRY: one flight, hero → header. It liquefies in transit and
       lands crisp. This is the memorable moment, and it happens once. */
    var launch = function () {
      if (docked) return;
      docked = true;
      flushLaunch();
      liquefy(1.15, 0.7);
      if (mgl) mgl.ripple(0.5, 0.5, 1.1);
      gsap.delayedCall(1.15, function () {
        mark.classList.add('is-docked');
        if (mgl) mgl.ripple(0.5, 0.5, 0.55);
      });
    };
    if (REDUCED) { docked = true; html.classList.remove('mark-flying'); flushLaunch(); }
    else {
      /* the flight starts from the revealed page: the curtain lifts on the
         big centred mark, which holds a beat, then flies to the header */
      var early = function () { whenRevealed(launch); };
      whenRevealed(function () { gsap.delayedCall(1.15, launch); });
      addEventListener('wheel', early, { passive: true, once: true });
      addEventListener('touchstart', early, { passive: true, once: true });
    }
    if (!REDUCED) {
      gsap.to(markImg, { y: -7, duration: 3.2, ease: 'sine.inOut', yoyo: true, repeat: -1 });
      gsap.to(markImg, { rotate: 2.2, duration: 5.4, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    }
    /* the mark never blocks the logo link: hover (or tap) the header logo
       and a ring crosses the surface from where the pointer came in */
    var brandLink = $('.brand');
    var strike = function (e, strength) {
      if (REDUCED) return;
      var r = mark.getBoundingClientRect();
      var ux = e && e.clientX !== undefined ? clamp01((e.clientX - r.left) / r.width) : 0.5;
      var uy = e && e.clientY !== undefined ? clamp01(1 - (e.clientY - r.top) / r.height) : 0.5;
      if (mgl) mgl.ripple(ux, uy, strength); else liquefy(strength, 0.55);
      if (ripple) gsap.fromTo(ripple, { scale: 0.15, opacity: 0.7 }, { scale: 2.4, opacity: 0, duration: 1.0, ease: 'power2.out' });
    };
    if (brandLink) {
      brandLink.addEventListener('pointerenter', function (e) { strike(e, 0.9); });
      brandLink.addEventListener('focus', function () { strike(null, 0.9); });
    }
  }
  if (!mark) flushLaunch();                                  // no mark to wait for

  /* ---------------------------------------------------------------
     2 · custom cursor + magnetic targets + contextual labels
     --------------------------------------------------------------- */
  if (FINE && !REDUCED) {
    var cur = document.createElement('div');
    cur.className = 'cursor'; cur.setAttribute('aria-hidden', 'true');
    cur.innerHTML = '<span class="cursor__dot"></span><span class="cursor__ring"><span class="cursor__label"></span></span>';
    document.body.appendChild(cur);
    var curLabel = $('.cursor__label', cur);
    var cx = gsap.quickTo('.cursor__dot', 'x', { duration: 0.12, ease: 'power3' });
    var cy = gsap.quickTo('.cursor__dot', 'y', { duration: 0.12, ease: 'power3' });
    var rx = gsap.quickTo('.cursor__ring', 'x', { duration: 0.45, ease: 'power3' });
    var ry = gsap.quickTo('.cursor__ring', 'y', { duration: 0.45, ease: 'power3' });
    /* the labelled ring takes the first quadrant round the pointer that
       isn't on copy, so it never covers what it points at */
    var TEXTY = 'p, h1, h2, h3, li, dd, dt, label, input, textarea, .btn, text, .fm-pin, .fm-active, .nm-pin';
    var QUADS = [['', 56, 56], ['q-bl', -56, 56], ['q-tr', 56, -56], ['q-tl', -56, -56]];
    var quad = '', lastQ = 0;
    var pickQuad = function (x, y) {
      for (var i = 0; i < QUADS.length; i++) {
        var el = document.elementFromPoint(x + QUADS[i][1], y + QUADS[i][2]);
        if (!el || !el.closest(TEXTY)) return QUADS[i][0];
      }
      return '';
    };
    addEventListener('pointermove', function (e) {
      if (!cur.classList.contains('is-ready')) cur.classList.add('is-ready');
      cx(e.clientX); cy(e.clientY); rx(e.clientX); ry(e.clientY);
      if (cur.classList.contains('has-label') && e.timeStamp - lastQ > 110) {
        lastQ = e.timeStamp;
        var q = pickQuad(e.clientX, e.clientY);
        if (q !== quad) { if (quad) cur.classList.remove(quad); if (q) cur.classList.add(q); quad = q; }
      }
    }, { passive: true });
    document.addEventListener('pointerover', function (e) {
      var hot = e.target.closest && e.target.closest('a, button, label, .card, input, textarea, select');
      cur.classList.toggle('is-hot', !!hot);
      var lab = e.target.closest && e.target.closest('[data-cursor]');
      cur.classList.toggle('has-label', !!lab && !hot);
      if (lab && curLabel.textContent !== lab.getAttribute('data-cursor')) curLabel.textContent = lab.getAttribute('data-cursor');
    });
    // magnetic buttons
    $$('.btn').forEach(function (b) {
      var mx = gsap.quickTo(b, 'x', { duration: 0.4, ease: 'power3' });
      var my = gsap.quickTo(b, 'y', { duration: 0.4, ease: 'power3' });
      b.addEventListener('pointermove', function (e) {
        var r = b.getBoundingClientRect();
        mx((e.clientX - r.left - r.width / 2) * 0.28);
        my((e.clientY - r.top - r.height / 2) * 0.42);
      });
      b.addEventListener('pointerleave', function () { mx(0); my(0); });
    });
    // nav links roll their label on hover
    $$('.nav a').forEach(function (a) {
      if (a.querySelector('.roll')) return;
      var t = a.textContent.trim();
      a.innerHTML = '<span class="roll" data-text="' + t + '"><span>' + t + '</span></span>';
    });
  }

  /* ---------------------------------------------------------------
     3 · page transitions — the mark leads, the cover follows.
     Every arrival opens on the red curtain, the very first visit
     included: it is drawn in <head> before first paint, held until the
     page is composed (fonts set, the city's first frame rendered), then
     lifted — so the first view arrives whole, never assembling itself.
     A floor keeps it from flashing; a ceiling keeps it from hanging.
     --------------------------------------------------------------- */
  var cover = document.createElement('div');
  cover.className = 'page-cover'; cover.setAttribute('aria-hidden', 'true');
  cover.innerHTML = '<img src="assets/logo-160.png" alt="" width="72" height="72"><span class="page-cover__line"></span>';
  document.body.appendChild(cover);
  gsap.set(cover, { y: 0, yPercent: 100 });
  var arriving = html.classList.contains('arriving');
  var cold = html.classList.contains('cold');
  try { sessionStorage.removeItem('24g-cover'); } catch (e) { /* storage blocked */ }
  if (arriving && !REDUCED) {
    gsap.set(cover, { yPercent: 0 });
    cover.classList.add('is-waiting');
    html.classList.remove('arriving', 'cold');
    var coverT0 = performance.now();
    var floorMs = cold ? 700 : 150, ceilingMs = cold ? 5000 : 2200;   // ceiling: ms since navigation start
    var waits = [document.fonts ? document.fonts.ready : Promise.resolve()];
    var worldScript = document.querySelector('script[type="module"][src*="world"]');
    if (worldScript) {
      waits.push(new Promise(function (res) {
        if (window.__worldReady || window.__worldErr) { res(); return; }
        document.addEventListener('world:ready', res, { once: true });
        document.addEventListener('world:failed', res, { once: true });
        worldScript.addEventListener('error', res, { once: true });
      }));
    }
    var lifted = false;
    var lift = function () {
      if (lifted) return;
      lifted = true;
      gsap.delayedCall(Math.max(0, floorMs - (performance.now() - coverT0)) / 1000, function () {
        window.__coverLiftAt = Math.round(performance.now());
        cover.classList.remove('is-waiting');
        flushReveal();
        gsap.to(cover, { yPercent: -100, duration: 0.95, ease: EASE_IO });
      });
    };
    Promise.all(waits).then(lift, lift);
    setTimeout(lift, Math.max(0, ceilingMs - performance.now()));
  } else {
    html.classList.remove('arriving', 'cold');
    gsap.set(cover, { yPercent: 100 });
    flushReveal();
  }
  addEventListener('pageshow', function (e) { if (e.persisted) { gsap.set(cover, { yPercent: 100 }); if (mark) gsap.set(mark, { scale: 1 }); } });
  if (!REDUCED) {
    $$('a[href]').forEach(function (a) {
      var href = a.getAttribute('href');
      if (!href || href.charAt(0) === '#' || a.target === '_blank' || /^(mailto|tel|https?):/.test(href)) return;
      a.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
        e.preventDefault();
        try { sessionStorage.setItem('24g-cover', '1'); } catch (err) { /* storage blocked */ }
        liquefy(1.3, 0.5);
        if (mgl) mgl.ripple(0.5, 0.5, 1.2);
        gsap.timeline()
          .to(mark || {}, { scale: 0.4, autoAlpha: 0, duration: 0.45, ease: 'power3.in' }, 0)
          .fromTo(cover, { yPercent: 100 }, { yPercent: 0, duration: 0.6, ease: EASE_IO }, 0.05)
          .add(function () { location.href = href; });
      });
    });
  }

  /* ---------------------------------------------------------------
     4 · decoding labels — mono furniture resolves like an instrument
     --------------------------------------------------------------- */
  var GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/·+';
  function decode(el, dur) {
    if (REDUCED || !el || el.__decoded || el.children.length) return;
    var final = el.textContent;
    if (!final.trim()) return;
    el.__decoded = true;
    var o = { p: 0 };
    gsap.to(o, {
      p: 1, duration: dur || 0.9, ease: 'none',
      onUpdate: function () {
        var n = Math.floor(o.p * final.length), out = final.slice(0, n);
        for (var i = n; i < final.length; i++) {
          var c = final.charAt(i);
          out += (c === ' ' || c === '—' || c === '·') ? c : GLYPHS.charAt((Math.random() * GLYPHS.length) | 0);
        }
        el.textContent = out;
      },
      onComplete: function () { el.textContent = final; },
    });
  }

  /* ---------------------------------------------------------------
     5 · THE NETWORK FLYTHROUGH (home)
     The ORBIT carousel pattern on real inventory: pinned, one stop
     per site, snapped. ONE progress value drives the caption, the
     route, the travelling marker, the map camera and the stop
     counter — they cannot drift apart because they are the same number. Captions swap on the snap points; everything
     spatial scrubs continuously between them.
     --------------------------------------------------------------- */
  function initFly(host, ctx) {
    var D = host.__fly, P = D && D.pts;
    var caps = $$('.fly__cap', host);
    if (!P || P.length < 2 || caps.length !== P.length) return null;
    var N = P.length;
    host.classList.add('is-live');
    host.setAttribute('data-cursor', 'Scroll');
    setHead();

    var nEl = $('[data-fly-n]', host), coordEl = $('[data-fly-coord]', host), sr = $('[data-fly-sr]', host);
    var segs = $$('.fly__segs i', host), pins = $$('.fm-pin', host);
    var cam = $('.fm-cam', host), act = $('.fm-active', host), route = $('.fm-route', host);
    var ring = $('.fm-ring', host), halo = $('.fm-halo', host);
    /* the camera's zoom: the active stop always stays in frame (it
       half-follows), the far stops slide in as you travel */
    var ZOOM = DESKTOP ? 1.45 : 1.3;
    route.style.strokeDasharray = D.total.toFixed(1);
    route.style.strokeDashoffset = D.total.toFixed(1);

    /* every stop stays in the accessibility tree and the tab order: the
       stage shows one at a time by opacity (pointer events follow), and
       a stop that takes keyboard focus brings the camera to it */
    var show = function (c, on) { c.style.pointerEvents = on ? '' : 'none'; };
    gsap.set(caps, { opacity: 0 });
    caps.forEach(function (c) { show(c, false); });
    gsap.set(caps[0], { opacity: 1 });
    show(caps[0], true);
    var handing = false;

    /* names become masked lines up front (fonts first). Only the LINES
       ever move: the name element itself never takes a transform, so no
       early transition can leave it parked off its label */
    var split = false;
    function splitNames() {
      if (split || !hasSplit) return;
      split = true;
      (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () {
        ctx.add(function () {
          caps.forEach(function (c, k) {
            var nm = $('.fly__name', c);
            if (nm) SplitText.create(nm, { type: 'lines', mask: 'lines', autoSplit: true, linesClass: 'sline',
              onSplit: function (self) {
                gsap.set(nm, { clearProps: 'transform', opacity: 1 });
                c.__lines = self.lines;
                if (k !== st.idx) gsap.set(self.lines, { yPercent: 110 });
              } });
          });
        });
      });
    }

    var st = { target: 0, pos: 0, idx: 0, last: -1 };
    var trig = null;
    window.__fly = { on: false, pos: 0, idx: 0, site: P[0].i, st: null };

    function swap(i, prev) {
      var dir = i > prev ? 1 : -1;
      var hasPrev = prev >= 0 && caps[prev];
      caps.forEach(function (c, k) {
        if (k === i || k === prev) return;
        gsap.killTweensOf(c); gsap.set(c, { opacity: 0 }); show(c, false);
      });
      /* outgoing: name lines exit through their masks, the rest fades fast */
      if (hasPrev) {
        var pc = caps[prev];
        show(pc, false);
        if (pc.__lines) gsap.to(pc.__lines, { yPercent: -110 * dir, duration: 0.35, ease: 'power4.in', stagger: 0.03, overwrite: true });
        else gsap.to($('.fly__name', pc), { opacity: 0, duration: 0.25, ease: EASE_IO, overwrite: true });
        gsap.to($$('.fly__meta, .fly__specs, .fly__cta', pc), { opacity: 0, duration: 0.2, ease: EASE_IO, overwrite: true });
        var pp = $('.fly__plate', pc);
        if (pp) gsap.to(pp, { clipPath: dir > 0 ? 'inset(0% 0% 100% 0%)' : 'inset(100% 0% 0% 0%)', duration: 0.3, ease: 'power4.in', overwrite: true });
        gsap.set(pc, { opacity: 0, delay: 0.36 });
      }
      /* incoming: waits for the exit, so no frame shows two names */
      var c = caps[i];
      gsap.killTweensOf(c);
      gsap.set(c, { opacity: 1, y: 0 });
      show(c, true);
      var nameEl = $('.fly__name', c);
      var face = $('.fd-face', c), dims = $('.fd-dim', c);
      var tl = gsap.timeline({ defaults: { ease: EASE }, delay: hasPrev ? 0.2 : 0 });
      if (c.__lines) {
        gsap.set(nameEl, { opacity: 1, clearProps: 'transform' });
        tl.fromTo(c.__lines, { yPercent: 110 * dir }, { yPercent: 0, duration: 0.9, stagger: 0.06, overwrite: true }, 0);
      } else if (nameEl) {
        tl.fromTo(nameEl, { opacity: 0 }, { opacity: 1, duration: 0.6, overwrite: true }, 0);
      }
      tl
        .fromTo($$('.fly__meta, .fly__specs, .fly__cta', c), { opacity: 0, y: 18 * dir },
          { opacity: 1, y: 0, duration: 0.6, stagger: 0.08, overwrite: true }, 0.1);
      /* the format plate wipes open in the travel direction */
      var plate = $('.fly__plate', c);
      if (plate) {
        tl.fromTo(plate, { opacity: 1, clipPath: dir > 0 ? 'inset(100% 0% 0% 0%)' : 'inset(0% 0% 100% 0%)' },
          { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.8, ease: EASE_IO, overwrite: true }, 0.08);
      }
      if (face) {
        tl.fromTo(face, { strokeDashoffset: 1, fillOpacity: 0 }, { strokeDashoffset: 0, duration: 0.9, ease: EASE_IO, overwrite: true }, 0.15)
          .to(face, { fillOpacity: 1, duration: 0.6 }, 0.6);
      }
      if (dims) tl.fromTo(dims, { opacity: 0 }, { opacity: 1, duration: 0.6, overwrite: true }, 0.7);
      /* the site ignites on the map */
      pins.forEach(function (p, k) { p.classList.toggle('is-on', k === i); });
      gsap.fromTo(ring, { attr: { r: 44 }, opacity: 0 }, { attr: { r: 15 }, opacity: 1, duration: 0.6, ease: EASE, overwrite: true });
      gsap.fromTo(halo, { attr: { r: 12 }, opacity: 1 }, { attr: { r: 34 }, opacity: 1, duration: 0.9, ease: EASE, overwrite: true });
      if (nEl) nEl.textContent = pad(i + 1);
      if (sr && D.names && prev >= 0) sr.textContent = 'Stop ' + (i + 1) + ' of ' + N + ': ' + D.names[i];
      /* keyboard focus follows the stop on stage */
      if (hasPrev && caps[prev].contains(document.activeElement)) {
        var to = $('.fly__cta a', c);
        if (to) { handing = true; to.focus({ preventScroll: true }); handing = false; }
      }
    }
    /* tabbing to a stop drives the stage to it */
    caps.forEach(function (c, k) {
      c.addEventListener('focusin', function () {
        if (handing || !trig || !host.classList.contains('is-live')) return;
        var y = trig.start + (trig.end - trig.start) * (k / (N - 1));
        var settle = function () {
          snap.rest = k;
          if (Math.abs((window.scrollY || 0) - y) < 2) return;
          if (window.__lenis) window.__lenis.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y);
        };
        settle();
        requestAnimationFrame(settle);                       // again, after the browser's own scroll-into-view
      });
    });

    function render(pos) {
      var a = Math.min(N - 2, Math.max(0, Math.floor(pos))), f = pos - a;
      var A = P[a], B = P[a + 1];
      var x = A.x + (B.x - A.x) * f, y = A.y + (B.y - A.y) * f;
      act.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')');
      route.style.strokeDashoffset = (D.total - (D.cum[a] + D.seg[a] * f)).toFixed(1);
      /* the camera half-follows the marker: the map moves AND the marker travels */
      var cxx = D.VW / 2 + (x - D.VW / 2) * 0.5, cyy = D.VH / 2 + (y - D.VH / 2) * 0.5;
      cam.setAttribute('transform', 'translate(' + D.VW / 2 + ' ' + D.VH / 2 + ') scale(' + ZOOM + ') translate(' +
        (-cxx).toFixed(1) + ' ' + (-cyy).toFixed(1) + ')');
      for (var k = 0; k < segs.length; k++) {
        segs[k].style.transform = 'scaleX(' + clamp01(pos - k + 1).toFixed(3) + ')';
      }
      if (coordEl) coordEl.textContent = (A.lat + (B.lat - A.lat) * f).toFixed(4) + '° N · ' +
        (A.lng + (B.lng - A.lng) * f).toFixed(4) + '° E';
    }

    var snap = stopSnap(N), entered = false;
    trig = ScrollTrigger.create({
      trigger: host, start: 'top top',
      end: function () { return '+=' + Math.round(innerHeight * 0.85 * (N - 1)); },
      pin: true, anticipatePin: 1, invalidateOnRefresh: true,
      snap: { snapTo: snap.to, inertia: false, duration: { min: 0.3, max: 0.6 }, ease: EASE_IO },
      onSnapComplete: snap.settle,
      onRefreshInit: setHead,
      onUpdate: function (self) { st.target = self.progress * (N - 1); },
      onToggle: function (self) {
        snap.settle(self);
        if (self.isActive && !entered) { entered = true; if (st.idx === 0) swap(0, -1); }
      },
    });
    window.__fly.st = trig;
    splitNames();

    /* inertia: the stage glides to the scroll value, never jumps */
    function tick() {
      var y = window.scrollY || 0;
      window.__fly.on = y >= trig.start - 2 && y <= trig.end + 2;
      var k = 1 - Math.pow(1 - 0.16, gsap.ticker.deltaRatio(60));
      var d = st.target - st.pos;
      st.pos = Math.abs(d) < 0.0004 ? st.target : st.pos + d * k;
      if (st.pos === st.last) return;
      st.last = st.pos;
      render(st.pos);
      var i = Math.round(st.pos);
      if (i !== st.idx) { var prev = st.idx; st.idx = i; swap(i, prev); }
      window.__fly.pos = st.pos; window.__fly.idx = i; window.__fly.site = P[i].i;
    }
    gsap.ticker.add(tick);

    return function () {
      gsap.ticker.remove(tick);
      host.classList.remove('is-live');
      host.removeAttribute('data-cursor');
      route.style.strokeDasharray = ''; route.style.strokeDashoffset = '';
      cam.removeAttribute('transform');
      caps.forEach(function (c) { c.style.pointerEvents = ''; });
      gsap.set(caps, { clearProps: 'opacity' });
      window.__fly.on = false;
    };
  }

  /* ---------------------------------------------------------------
     6 · THE PRODUCTION LINE (capabilities)
     The eclipse-burn pattern on vertical integration: pinned, four
     snapped stages. ONE scrubbed timeline builds the billboard —
     face, LED modules, steel, the 24/7 loop — and swaps the step
     captions on the same clock, so drawing and words never drift.
     --------------------------------------------------------------- */
  function initLine(host) {
    var steps = $$('.line__step', host), N = steps.length;
    var svg = $('.pl', host);
    if (N < 2 || !svg) return null;
    host.classList.add('is-live');
    host.setAttribute('data-cursor', 'Scroll');
    setHead();

    var nEl = $('[data-line-n]', host), segs = $$('.line__segs i', host);
    var face = $('.pl-face', svg), frame = $('.pl-frame', svg);
    var mods = $$('.pl-mod', svg);
    var glyph = mods.filter(function (m) { return m.classList.contains('is-g'); });
    var plain = mods.filter(function (m) { return !m.classList.contains('is-g'); });
    var struct = $$('.pl-struct', svg), ground = $('.pl-ground', svg);
    var halo = $('.pl-halo', svg), loop = $('.pl-loop', svg), orbit = $('.pl-orbit', svg), t247 = $('.pl-247', svg);
    var notes = [1, 2, 3, 4].map(function (k) { return $$('.pl-note[data-s="' + k + '"]', svg); });
    var allNotes = notes[0].concat(notes[1], notes[2], notes[3]);

    var found = $('.pl-found', svg);
    gsap.set([face, frame, loop].concat(struct), { strokeDasharray: 1, strokeDashoffset: 1 });
    if (found) gsap.set(found, { fillOpacity: 0 });
    gsap.set(mods, { opacity: 0 });
    gsap.set(glyph, { fill: '#E20613' });
    gsap.set([ground, halo, orbit, t247].concat(allNotes), { opacity: 0 });
    /* opacity only: inactive steps stay in the accessibility tree, so a
       screen reader hears all four stages in order */
    gsap.set(steps, { opacity: 0 });
    gsap.set(steps[0], { opacity: 1 });
    window.__line = { on: false };

    /* stage 1 draws as the stage arrives */
    ScrollTrigger.create({
      trigger: host, start: 'top 75%', once: true,
      onEnter: function () {
        gsap.timeline({ defaults: { ease: EASE_IO } })
          .to(face, { strokeDashoffset: 0, duration: 1.2 })
          .to(frame, { strokeDashoffset: 0, duration: 0.9 }, 0.5)
          .to(notes[0], { opacity: 1, duration: 0.6, stagger: 0.08, ease: EASE }, 1.0);
      },
    });

    var tl = gsap.timeline({ defaults: { ease: 'none' } });
    /* 02 · supply: the modules commission in a sweep */
    tl.to(mods, { opacity: 0.32, duration: 0.6, stagger: { grid: [9, 19], from: 'start', amount: 0.3 } }, 0.05)
      .to(notes[1], { opacity: 1, duration: 0.15 }, 0.75)
    /* 03 · install: the steel goes up under the face */
      .to(struct, { strokeDashoffset: 0, duration: 0.7, stagger: 0.1 }, 1.05)
      .to(found || {}, { fillOpacity: 1, duration: 0.2 }, 1.6)
      .to(ground, { opacity: 1, duration: 0.3 }, 1.05)
      .to(notes[2], { opacity: 1, duration: 0.15, stagger: 0.05 }, 1.7)
    /* 04 · run: the face goes live — 24G, in pixels — and the loop turns */
      .to(glyph, { opacity: 1, fill: '#FFF6E8', duration: 0.35, stagger: { each: 0.004, from: 'random' } }, 2.1)
      .to(plain, { opacity: 0.6, duration: 0.3 }, 2.1)
      .to(frame, { opacity: 0.2, duration: 0.3 }, 2.1)
      .to(halo, { opacity: 1, duration: 0.4 }, 2.2)
      .to(loop, { strokeDashoffset: 0, duration: 0.4 }, 2.35)
      .to([orbit, t247], { opacity: 1, duration: 0.15 }, 2.7)
      .to(notes[3], { opacity: 1, duration: 0.15 }, 2.75);
    /* the step captions ride the same clock */
    for (var k = 1; k < N; k++) {
      var out = steps[k - 1], inn = steps[k], t0 = k - 1 + 0.35;
      tl.to(out, { opacity: 0, y: -14, duration: 0.15 }, t0)
        .fromTo(inn, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.2, immediateRender: false }, t0 + 0.17)
        .fromTo($('.mask__inner', inn), { yPercent: 105 }, { yPercent: 0, duration: 0.25, immediateRender: false }, t0 + 0.17);
    }
    tl.to({}, { duration: 0.001 }, N - 1 - 0.001);

    /* no snap inertia: the scrubbed timeline is still catching up when the
       scroll stops, and its velocity would overshoot a stage */
    var snap = stopSnap(N), idx = 0;
    var lineTrig = ScrollTrigger.create({
      animation: tl, trigger: host, start: 'top top',
      end: function () { return '+=' + Math.round(innerHeight * 0.9 * (N - 1)); },
      pin: true, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true,
      snap: { snapTo: snap.to, inertia: false, duration: { min: 0.3, max: 0.6 }, ease: EASE_IO, delay: 0.05 },
      onSnapComplete: snap.settle,
      onToggle: snap.settle,
      onRefreshInit: setHead,
      onUpdate: function (self) {
        var p = self.progress * (N - 1);
        idx = Math.round(p);
        if (nEl) nEl.textContent = pad(idx + 1);
        for (var s = 0; s < segs.length; s++) segs[s].style.transform = 'scaleX(' + clamp01(p - s + 1).toFixed(3) + ')';
      },
    });

    /* "on" holds through the pin's own end stops (isActive is false there) */
    var lineTick = function () {
      var y = window.scrollY || 0;
      window.__line.on = y >= lineTrig.start - 2 && y <= lineTrig.end + 2;
    };
    gsap.ticker.add(lineTick);

    return function () {
      gsap.ticker.remove(lineTick);
      host.classList.remove('is-live'); host.removeAttribute('data-cursor');
      gsap.set(steps, { clearProps: 'opacity,transform' });
      window.__line.on = false;
    };
  }

  /* ---------------------------------------------------------------
     7 · scroll choreography
     --------------------------------------------------------------- */
  var mm = gsap.matchMedia();
  mm.add({ motion: '(prefers-reduced-motion: no-preference)' }, function (ctx) {
    if (!ctx.conditions.motion) {
      html.classList.remove('is-motion');
      if (lenis) { lenis.destroy(); lenis = null; window.__lenis = null; }
      return;
    }
    html.classList.add('is-motion');
    var cleanups = [];

    /* quiet reveals everywhere — opacity only, so nothing hidden is
       ever skipped by the keyboard; focus reveals a block instantly */
    var rev = $$('[data-reveal]');
    if (rev.length) {
      gsap.set(rev, { opacity: 0, y: 44 });
      ScrollTrigger.batch(rev, {
        start: 'top 88%', once: true,
        onEnter: function (b) { gsap.to(b, { opacity: 1, y: 0, duration: 0.9, ease: EASE, stagger: 0.08, overwrite: true }); },
      });
      /* anything already inside the first screen reveals on load */
      gsap.delayedCall(0.5, function () {
        var stranded = rev.filter(function (el) {
          var r = el.getBoundingClientRect();
          return r.top < innerHeight && gsap.getProperty(el, 'opacity') < 0.5;
        });
        if (stranded.length) gsap.to(stranded, { opacity: 1, y: 0, duration: 0.9, ease: EASE, stagger: 0.08, overwrite: true });
      });
      var onFocus = function (e) {
        var r = e.target.closest && e.target.closest('[data-reveal]');
        if (r && gsap.getProperty(r, 'opacity') < 1) gsap.to(r, { opacity: 1, y: 0, duration: 0.3, overwrite: true });
      };
      document.addEventListener('focusin', onFocus);
      cleanups.push(function () { document.removeEventListener('focusin', onFocus); });
    }

    /* header entrance — props cleared after, so the fixed menu overlay
       inside it is never trapped by a leftover transform */
    /* the header drops in as the curtain clears the top of the screen */
    var headIn = gsap.from('.site-head', { yPercent: -100, autoAlpha: 0, duration: 1, ease: EASE, paused: true, clearProps: 'transform,opacity,visibility' });
    whenRevealed(function () { gsap.delayedCall(0.5, function () { headIn.play(); }); });

    /* hero parallax */
    var hero = $('.hero');
    if (hero) {
      gsap.to('.hero__title', { yPercent: -12, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
      gsap.to('.hero__ticker', { autoAlpha: 0, y: 20, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: '40% top', scrub: true } });
    }

    /* section kickers: the rule draws in and the label decodes */
    $$('.kicker').forEach(function (k) {
      ScrollTrigger.create({
        trigger: k, start: 'top 90%', once: true,
        onEnter: function () { k.classList.add('is-drawn'); decode($('.kicker__label', k), 0.8); },
      });
    });
    $$('[data-decode]').forEach(function (el) {
      ScrollTrigger.create({ trigger: el, start: 'top 92%', once: true, onEnter: function () { decode(el, 0.9); } });
    });

    /* velocity skew: big type leans into the scroll, settles at rest */
    var skew = { v: 0, on: false };
    var skewTick = function () {
      var target = Math.max(-5, Math.min(5, -(window.__site.velocity || 0) * 0.9));
      skew.v += (target - skew.v) * 0.12;
      if (Math.abs(skew.v) < 0.01 && Math.abs(target) < 0.01) {
        if (skew.on) { html.style.setProperty('--skew', '0deg'); skew.on = false; }
        return;
      }
      html.style.setProperty('--skew', skew.v.toFixed(2) + 'deg');
      skew.on = true;
    };
    gsap.ticker.add(skewTick);
    cleanups.push(function () { gsap.ticker.remove(skewTick); html.style.removeProperty('--skew'); });

    /* the marquee: runs with the scroll, faster as you go */
    $$('[data-marquee]').forEach(function (mq) {
      var track = $('.marquee__track', mq);
      if (!track) return;
      var x = 0, dir = 1, w = 0;
      var measure = function () { w = track.scrollWidth / 2; };
      measure();
      var tick = function () {
        var v = window.__site.velocity || 0;
        if (Math.abs(v) > 0.05) dir = v > 0 ? 1 : -1;
        x -= (0.7 + Math.min(7, Math.abs(v) * 2.4)) * dir * gsap.ticker.deltaRatio(60);
        if (w) x = ((x % w) - w) % w;
        track.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,0)';
      };
      ScrollTrigger.create({
        trigger: mq, start: 'top bottom', end: 'bottom top',
        onToggle: function (self) { if (self.isActive) { measure(); gsap.ticker.add(tick); } else gsap.ticker.remove(tick); },
      });
      cleanups.push(function () { gsap.ticker.remove(tick); track.style.transform = ''; });
    });

    /* stats: counters + a lift */
    $$('[data-count]').forEach(function (el) {
      var to = parseFloat(el.dataset.count), sfx = el.dataset.suffix || '', o = { v: 0 };
      gsap.to(o, {
        v: to, duration: 1.8, ease: 'power3.out',
        scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        onUpdate: function () { el.textContent = Math.round(o.v) + sfx; },
      });
    });
    gsap.utils.toArray('.stat').forEach(function (s, i) {
      gsap.from(s, {
        yPercent: 18, autoAlpha: 0, duration: 0.9, ease: EASE, delay: i * 0.07,
        scrollTrigger: { trigger: s.closest('.stats') || s, start: 'top 85%', once: true },
      });
    });

    /* client rows slide in from the rule */
    $$('.clients li').forEach(function (li, i) {
      gsap.from(li, { xPercent: -4, opacity: 0, duration: 0.9, ease: EASE, delay: i * 0.06,
        scrollTrigger: { trigger: li, start: 'top 92%', once: true } });
    });

    /* network cards: rise + 3D tilt on hover */
    var cards = $$('.card');
    if (cards.length) {
      ScrollTrigger.batch(cards, {
        start: 'top 92%', once: true,
        onEnter: function (b) { gsap.from(b, { yPercent: 12, opacity: 0, duration: 0.8, ease: EASE, stagger: 0.06, overwrite: true }); },
      });
    }
    if (FINE) {
      var tiltCard = function (e) {
        var c = e.target.closest && e.target.closest('.card');
        if (!c) return;
        var r = c.getBoundingClientRect();
        gsap.to(c, {
          rotateY: ((e.clientX - r.left) / r.width - 0.5) * 7,
          rotateX: -((e.clientY - r.top) / r.height - 0.5) * 7,
          duration: 0.5, ease: 'power3.out', transformPerspective: 900,
        });
      };
      var releaseCard = function (e) {
        var c = e.target.closest && e.target.closest('.card');
        if (c && !c.contains(e.relatedTarget)) gsap.to(c, { rotateY: 0, rotateX: 0, duration: 0.7, ease: EASE });
      };
      document.addEventListener('pointermove', tiltCard, { passive: true });
      document.addEventListener('pointerout', releaseCard);
      cleanups.push(function () { document.removeEventListener('pointermove', tiltCard); document.removeEventListener('pointerout', releaseCard); });
    }

    /* the network flythrough — built by main.js from sites.json */
    var flyOff = null, flyHost = $('[data-fly]');
    var flyStart = function () { if (!flyOff && flyHost && flyHost.__fly) flyOff = initFly(flyHost, ctx); };
    flyStart();
    if (flyHost && !flyOff) {
      document.addEventListener('sites:ready', function () {
        ctx.add(function () { flyStart(); ScrollTrigger.refresh(); });
      }, { once: true });
    }

    /* the production line */
    var lineHost = $('[data-line]');
    var lineOff = lineHost ? initLine(lineHost) : null;

    /* work: the stage wipes open, the format drawing draws itself,
       the client's name drifts behind it */
    $$('.case__stage').forEach(function (st) {
      var draws = $$('.wp-draw', st), ghost = $('.case__ghost', st);
      if (draws.length) gsap.set(draws, { strokeDasharray: 1, strokeDashoffset: 1 });
      var tl = gsap.timeline({ scrollTrigger: { trigger: st, start: 'top 82%', once: true } });
      tl.fromTo(st, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.1, ease: EASE_IO });
      if (draws.length) tl.to(draws, { strokeDashoffset: 0, duration: 1.2, ease: EASE_IO, stagger: 0.07 }, 0.35);
      if (ghost) {
        tl.from(ghost, { y: 40, opacity: 0, duration: 1.2, ease: EASE }, 0.25);
        gsap.fromTo(ghost, { xPercent: 4 }, { xPercent: -10, ease: 'none', scrollTrigger: { trigger: st, start: 'top bottom', end: 'bottom top', scrub: true } });
      }
    });

    /* studio: 2000 → today draws as one rule */
    $$('[data-since]').forEach(function (el) {
      gsap.fromTo(el, { '--since': 0 }, { '--since': 1, ease: 'none', scrollTrigger: { trigger: el, start: 'top 85%', end: 'top 35%', scrub: true } });
    });
    /* the founder's year, in outline, slides up its plate */
    $$('.founder__year').forEach(function (y) {
      gsap.from(y, { yPercent: 40, opacity: 0, duration: 1.2, ease: EASE, scrollTrigger: { trigger: y, start: 'top 90%', once: true } });
    });

    /* the footer wordmark drifts up and fills with brand red as the page ends */
    var fm = $('.foot-mark');
    if (fm) gsap.fromTo(fm, { yPercent: 22, '--fill': '0%' }, { yPercent: -4, '--fill': '100%', ease: 'none',
      scrollTrigger: { trigger: fm, start: 'top bottom', end: 'bottom bottom', scrub: 1 } });

    /* THE CLOSING LINE shares one clock with the Burj: its masked lines
       rise as the logo scan climbs, so "WORTH SEEING." lands on the
       scan's last row; the lock-in flash lights it and draws its rule.
       Without the 3D world, the same lines reveal as the section enters. */
    var finLines = null, finRev = -1;
    var finEl = $('.finale'), finRule = $('.finale__rule');
    var finTick = function () {
      if (!finLines || !finEl) return;
      var w = window.__world, rev;
      if (w && w.logo && html.classList.contains('is-3d')) rev = w.logo();
      else { var r = finEl.getBoundingClientRect(); rev = clamp01((innerHeight * 0.88 - r.top) / (innerHeight * 0.45)); }
      if (rev === finRev) return;
      finRev = rev;
      finLines.forEach(function (ln, j) {
        var p = clamp01((rev - j * 0.32) / 0.68);
        gsap.set(ln, { yPercent: 115 * Math.pow(1 - p, 3) });
      });
    };
    gsap.ticker.add(finTick);
    cleanups.push(function () { gsap.ticker.remove(finTick); });
    var onLock = function () {
      if (finRule) gsap.to(finRule, { scaleX: 1, duration: 1.1, ease: EASE, overwrite: true });
      /* resolved now, not at load: SplitText rebuilt the line around it */
      var finEm = $$('.finale__line em');
      if (finEm.length) gsap.fromTo(finEm, { color: '#FFF6E8', textShadow: '0 0 34px rgba(255, 70, 80, 0.95)' },
        { color: '#E20613', textShadow: '0 0 0px rgba(255, 70, 80, 0)', duration: 1.2, ease: 'power2.out', overwrite: true });
    };
    var onUnlock = function () { if (finRule) gsap.to(finRule, { scaleX: 0, duration: 0.5, ease: EASE_IO, overwrite: true }); };
    document.addEventListener('finale:lock', onLock);
    document.addEventListener('finale:unlock', onUnlock);
    cleanups.push(function () {
      document.removeEventListener('finale:lock', onLock);
      document.removeEventListener('finale:unlock', onUnlock);
    });

    /* masked line reveals, after the fonts settle */
    var fonts = Promise.race([
      document.fonts ? document.fonts.ready : Promise.resolve(),
      new Promise(function (r) { setTimeout(r, 1600); }),
    ]);
    fonts.then(function () {
      ctx.add(function () {
        if (hasSplit) {
          $$('[data-split]').forEach(function (el) {
            SplitText.create(el, {
              type: 'lines', mask: 'lines', autoSplit: true, linesClass: 'sline',
              onSplit: function (self) {
                /* the closing line runs on the world's clock (below) */
                if (el.closest('.finale')) { finLines = self.lines; finRev = -1; gsap.set(finLines, { yPercent: 115 }); return; }
                var inHero = !!el.closest('.hero');
                var tw = gsap.from(self.lines, {
                  yPercent: 115, duration: 1.15, ease: EASE, stagger: 0.09,
                  paused: inHero,
                  scrollTrigger: inHero ? null : { trigger: el, start: 'top 88%', once: true },
                });
                if (inHero) whenLaunched(function () { tw.play(); });
                return tw;
              },
            });
          });
        }
        ScrollTrigger.refresh();
      });
    });

    return function () {
      if (flyOff) { flyOff(); flyOff = null; }
      if (lineOff) { lineOff(); lineOff = null; }
      cleanups.forEach(function (fn) { fn(); });
      html.classList.remove('is-motion');
    };
  });

  if (document.fonts) {
    document.fonts.ready.then(function () {
      setHead();
      if (!html.classList.contains('is-motion')) ScrollTrigger.refresh();
    });
  }

  window.__mark = { liquefy: liquefy, state: function () { return { x: Math.round(mState.x), y: Math.round(mState.y), s: +mState.s.toFixed(2), live: +mState.live.toFixed(2), liquid: +liquid.v.toFixed(2) }; } };
})();
