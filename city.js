/* ============================================================
   24G MEDIA — THE CITY (2D)
   A stylised Dubai night corridor rendered with real perspective
   projection on a 2D canvas: boxes projected through a pinhole
   camera that travels down the road as you scroll, and the LED
   faces mounted on them are 24G's product doing its job.

   On the home page this is the FALLBACK for world.js (three.js):
   it draws only if the 3D world never claims the canvas (no
   WebGL, CDN blocked). On the network page it is the world.
   Reads window.__site {scroll, velocity} and window.__fly {on}.
   ============================================================ */

(function () {
  'use strict';

  var cv = document.getElementById('world');
  if (!cv || document.body.getAttribute('data-world') !== 'city') return;

  var started = false, running = true;
  function start() {
    if (started) return;
    started = true;
    running = true;
    cv = document.getElementById('world');
    if (!cv) return;
    var ctx = null;
    try { ctx = cv.getContext('2d'); } catch (e) { ctx = null; }
    if (!ctx) return;

    var REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var DESKTOP = matchMedia('(min-width: 900px)').matches;

    var W = 0, H = 0, dpr = 1;
    var FOCAL = 620;                 // pinhole focal length
    var FAR = 1500;                  // fog horizon
    var ROAD = 250;                  // half-width of the corridor

    /* ---- the skyline: two ranks of towers along a corridor ---- */
    var rnd = (function (s) { return function () { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; })(20240824);
    var blocks = [];
    var COUNT = DESKTOP ? 34 : 18;
    for (var i = 0; i < COUNT; i++) {
      var side = i % 2 === 0 ? -1 : 1;
      var depth = 140 + i * 108 + rnd() * 70;
      var w = 130 + rnd() * 190;
      var h = 240 + rnd() * 900;
      blocks.push({
        // held wide of the road so the centre column stays clean for type
        x: side * (ROAD + 190 + rnd() * 320),
        z: -depth,
        w: w, h: h, d: 120 + rnd() * 160,
        side: side,
        cols: Math.max(3, Math.round(w / 34)),
        rows: Math.max(6, Math.round(h / 46)),
        seed: rnd() * 1000,
        // some towers carry a 24G face
        led: rnd() < 0.30 ? { y: 0.30 + rnd() * 0.42, hh: 0.10 + rnd() * 0.09, ph: rnd() * 6.28 } : null,
      });
    }
    var order = blocks.slice().sort(function (a, b) { return a.z - b.z; });

    var camZ = 0, camX = 0, camY = -120, lean = 0;
    var mx = 0.5, my = 0.5, tmx = 0.5, tmy = 0.5;
    addEventListener('pointermove', function (e) {
      tmx = e.clientX / innerWidth; tmy = e.clientY / innerHeight;
    }, { passive: true });

    function size() {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    size();
    addEventListener('resize', function () { size(); frame(); });

    /* project a world point; returns null when behind the lens */
    function P(x, y, z) {
      var dz = z - camZ;
      if (dz > -12) return null;
      var s = FOCAL / -dz;
      return { x: W * 0.5 + (x - camX) * s, y: H * 0.62 + (y - camY) * s, s: s, dz: -dz };
    }
    function fog(dz) { return Math.max(0, Math.min(1, 1 - dz / FAR)); }
    function quad(a, b, c, d, fill) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    }

    function drawBlock(b, t) {
      var nearX = b.x - b.side * b.w * 0.5;
      var farX = b.x + b.side * b.w * 0.5;
      var zA = b.z + b.d * 0.5, zB = b.z - b.d * 0.5;
      var p1 = P(nearX, 0, zA), p2 = P(farX, 0, zA), p3 = P(farX, -b.h, zA), p4 = P(nearX, -b.h, zA);
      if (!p1 || !p2 || !p3 || !p4) return;
      var f = fog(p1.dz);
      if (f <= 0.01) return;

      var q1 = P(nearX, 0, zB), q4 = P(nearX, -b.h, zB);
      if (q1 && q4) quad(p1, q1, q4, p4, 'rgba(13,14,18,' + (0.92 * f).toFixed(3) + ')');
      quad(p1, p2, p3, p4, 'rgba(18,19,24,' + (0.95 * f).toFixed(3) + ')');

      ctx.strokeStyle = 'rgba(120,132,160,' + (0.10 * f).toFixed(3) + ')';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(p4.x, p4.y); ctx.lineTo(p3.x, p3.y); ctx.stroke();

      if (f > 0.42 && p1.s > 0.22) {
        var cw = (p2.x - p1.x) / b.cols, ch = (p4.y - p1.y) / b.rows;
        var aw = Math.abs(cw), ah = Math.abs(ch);
        if (aw > 1.4 && ah > 1.4) {
          for (var r = 0; r < b.rows; r++) {
            for (var c = 0; c < b.cols; c++) {
              var k = (b.seed + r * 7 + c * 13) % 10;
              if (k < 5.6) continue;
              var flick = k > 9.3 ? (0.5 + 0.5 * Math.sin(t * 1.4 + k * 9)) : 1;
              ctx.fillStyle = 'rgba(196,206,228,' + (0.055 * f * flick).toFixed(3) + ')';
              ctx.fillRect(p1.x + c * cw + aw * 0.22, p1.y + r * ch + ah * 0.22, aw * 0.5, ah * 0.42);
            }
          }
        }
      }

      /* the product: a 24G LED face mounted on the tower — kept quiet,
         so the page's accent stays with the content */
      if (b.led && f > 0.16) {
        var yTop = -b.h * (b.led.y + b.led.hh), yBot = -b.h * b.led.y;
        var l1 = P(nearX, yBot, zA), l2 = P(farX, yBot, zA), l3 = P(farX, yTop, zA), l4 = P(nearX, yTop, zA);
        if (l1 && l2 && l3 && l4) {
          var pulse = 0.72 + 0.28 * Math.sin(t * 0.9 + b.led.ph);
          quad(l1, l2, l3, l4, 'rgba(226,6,19,' + (0.35 * f * pulse).toFixed(3) + ')');
          var cxp = (l1.x + l3.x) / 2, cyp = (l1.y + l3.y) / 2;
          var rad = Math.abs(l2.x - l1.x) * 1.5 + 24;
          var gr = ctx.createRadialGradient(cxp, cyp, 1, cxp, cyp, rad);
          gr.addColorStop(0, 'rgba(226,6,19,' + (0.12 * f * pulse).toFixed(3) + ')');
          gr.addColorStop(1, 'rgba(226,6,19,0)');
          ctx.fillStyle = gr;
          ctx.fillRect(cxp - rad, cyp - rad, rad * 2, rad * 2);
          ctx.strokeStyle = 'rgba(10,10,11,' + (0.30 * f).toFixed(3) + ')';
          ctx.lineWidth = 1;
          var hpx = Math.abs(l1.y - l4.y);
          for (var sy = 2; sy < hpx; sy += 4) {
            ctx.beginPath();
            ctx.moveTo(Math.min(l1.x, l2.x), l4.y + sy);
            ctx.lineTo(Math.max(l1.x, l2.x), l4.y + sy);
            ctx.stroke();
          }
        }
      }
    }

    function road() {
      for (var i = 0; i < 26; i++) {
        var z = -(i * 120 + ((camZ * 0.999) % 120));
        var a = P(-6, 0, z), b = P(6, 0, z - 46);
        if (!a || !b) continue;
        var f = fog(a.dz);
        if (f <= 0.02) continue;
        ctx.fillStyle = 'rgba(226,6,19,' + (0.16 * f).toFixed(3) + ')';
        ctx.fillRect(a.x, b.y, Math.max(1, b.x - a.x), Math.max(1, a.y - b.y));
      }
    }

    var t0 = performance.now();
    var op = 1, lastOp = -1;

    function frame() {
      var t = (performance.now() - t0) / 1000;
      var site = window.__site || { scroll: 0, velocity: 0 };

      var targetZ = REDUCED ? 0 : -site.scroll * 2600;
      camZ += (targetZ - camZ) * (REDUCED ? 1 : 0.06);
      mx += (tmx - mx) * 0.05; my += (tmy - my) * 0.05;
      camX = (mx - 0.5) * 90;
      camY = -120 + (my - 0.5) * 40;
      lean += (Math.max(-0.5, Math.min(0.5, (site.velocity || 0) * 0.05)) - lean) * 0.08;

      // the set piece owns the accent: the city steps back while the flythrough runs
      var want = (window.__fly && window.__fly.on) ? 0.3 : 1;
      op += (want - op) * (REDUCED ? 1 : 0.08);
      if (Math.abs(op - lastOp) > 0.004) { cv.style.opacity = op.toFixed(3); lastOp = op; }

      ctx.clearRect(0, 0, W, H);
      var sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, 'rgba(10,10,11,0)');
      sky.addColorStop(0.62, 'rgba(18,20,28,0.55)');
      sky.addColorStop(1, 'rgba(26,14,16,0.75)');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(lean * 0.03);
      ctx.translate(-W / 2, -H / 2);
      road();
      for (var i = 0; i < order.length; i++) drawBlock(order[i], t);
      ctx.restore();

      // the reading column stays quiet: darken the middle band
      var col = ctx.createLinearGradient(0, 0, W, 0);
      col.addColorStop(0, 'rgba(10,10,11,0)');
      col.addColorStop(0.16, 'rgba(10,10,11,0.72)');
      col.addColorStop(0.62, 'rgba(10,10,11,0.72)');
      col.addColorStop(1, 'rgba(10,10,11,0)');
      ctx.fillStyle = col;
      ctx.fillRect(0, 0, W, H);
    }

    var tabOn = !document.hidden;
    document.addEventListener('visibilitychange', function () { tabOn = !document.hidden; });

    if (REDUCED) {
      var pending = false;
      var still = function () {
        if (pending) return; pending = true;
        requestAnimationFrame(function () { pending = false; frame(); });
      };
      addEventListener('scroll', still, { passive: true });
      setTimeout(frame, 60);
    } else {
      /* full rate only while something moves; at rest the windows and
         faces keep living at ~15fps */
      var lastDraw = 0;
      (function loop(now) {
        if (!running) return;
        requestAnimationFrame(loop);
        if (!tabOn) return;
        var site = window.__site || { scroll: 0, velocity: 0 };
        var moving = Math.abs(-site.scroll * 2600 - camZ) > 0.5 ||
          Math.abs(tmx - mx) + Math.abs(tmy - my) > 0.0008 ||
          Math.abs(site.velocity || 0) > 0.01 || Math.abs(lean) > 0.002 ||
          Math.abs(((window.__fly && window.__fly.on) ? 0.3 : 1) - op) > 0.004;
        if (!moving && now - lastDraw < 66) return;
        lastDraw = now;
        frame();
      })(performance.now());
    }

    window.__city = {
      blocks: blocks.length,
      camZ: function () { return Math.round(camZ); },
      /* the 3D world arrived late: hand the canvas over */
      stop: function () { running = false; started = false; window.__city = null; },
    };
  }

  window.__city2D = start;
  /* a three.js world on this page claims the canvas first. The 2D city
     takes over only if that module actually fails (no WebGL, CDN
     blocked: the script errors), or after a long stall — never just
     because three.js is slow to arrive on a first visit */
  var ws = document.querySelector('script[type="module"][src*="world"]');
  if (ws) {
    ws.addEventListener('error', function () { if (!window.__worldClaimed) start(); });
    setTimeout(function () { if (!window.__worldClaimed) start(); }, 12000);
  } else {
    start();
  }
})();
