/* ==========================================================================
   dither.js: every image on this site is computed, not drawn.
   Each <canvas data-scene="..."> runs a small simulation at low resolution and
   is shaded with an 8x8 Bayer ordered-dither in two colours (signal + paper).
   ========================================================================== */
(() => {
  "use strict";

  // 8x8 Bayer threshold matrix, normalised to (0,1)
  const B8 = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21].map(v => (v + 0.5) / 64);

  const REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TAU = Math.PI * 2;

  function toRGB(c) {
    c = (c || "").trim();
    if (c[0] === "#") {
      if (c.length === 4) c = "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
      return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    }
    const m = c.match(/[\d.]+/g);
    return m ? m.slice(0, 3).map(Number) : [43, 43, 255];
  }
  let PAL;
  function readPalette() {
    const cs = getComputedStyle(document.documentElement);
    PAL = { on: toRGB(cs.getPropertyValue("--dither-on")), hi: toRGB(cs.getPropertyValue("--dither-hi")) };
  }
  readPalette();

  function gauss() {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  // shift every row one cell to the left (time flows right -> left)
  function shiftLeft(r) {
    const { w, h, val, hi } = r;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      val.copyWithin(row, row + 1, row + w);
      hi.copyWithin(row, row + 1, row + w);
      val[row + w - 1] = 0;
      hi[row + w - 1] = 0;
    }
  }
  function vline(r, x, y0, y1) {
    const { w, h, hi } = r;
    if (x < 0 || x >= w) return;
    if (y0 > y1) [y0, y1] = [y1, y0];
    y0 = Math.max(0, Math.round(y0)); y1 = Math.min(h - 1, Math.round(y1));
    for (let y = y0; y <= y1; y++) hi[y * w + x] = 1;
  }
  function line(r, x0, y0, x1, y1, dash) {
    const { w, h, hi } = r;
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, k = 0;
    for (;;) {
      if (x0 >= 0 && x0 < w && y0 >= 0 && y0 < h && (!dash || (k % dash) < dash / 2)) hi[y0 * w + x0] = 1;
      k++;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function dot(r, cx, cy, rad) {
    const { w, h, hi } = r;
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
      const X = Math.round(cx + x), Y = Math.round(cy + y);
      if (X >= 0 && X < w && Y >= 0 && Y < h) hi[Y * w + X] = 1;
    }
  }

  /* ------------------------------------------------------------------------
     Scenes. Each returns { init(r), step(r) }; r holds w, h, val (0..1), hi (0/1)
     ------------------------------------------------------------------------ */
  const SCENES = {

    // Ornstein–Uhlenbeck ensemble: dX = θ(μ_t − X)dt + σ_t dW.
    // Each new column is the histogram of N particles: a live Fokker–Planck density.
    ou() {
      let N, P, hist, runMax = 1, T = 0, last = [];
      const tracked = [0, 1];
      const mu = t => 0.5 + 0.2 * Math.sin(t * 0.011) + 0.09 * Math.sin(t * 0.037 + 1.3);
      const sg = t => 0.024 + 0.02 * (0.5 + 0.5 * Math.sin(t * 0.0071 + 2.0));
      function advance() {
        T++;
        const m = mu(T), s = sg(T), th = 0.045;
        for (let k = 0; k < N; k++) {
          let y = P[k] + th * (m - P[k]) + s * gauss();
          if (y < 0.02) y = 0.04 - y;
          if (y > 0.98) y = 1.96 - y;
          P[k] = y;
        }
      }
      function column(r) {
        const { w, h, val } = r;
        shiftLeft(r);
        hist.fill(0);
        for (let k = 0; k < N; k++) hist[Math.min(h - 1, Math.floor((1 - P[k]) * h))]++;
        let mx = 0;
        const sm = new Float32Array(h);
        for (let y = 0; y < h; y++) {
          const v = ((hist[y - 1] || 0) + 2 * hist[y] + (hist[y + 1] || 0)) / 4;
          sm[y] = v; if (v > mx) mx = v;
        }
        runMax = Math.max(runMax * 0.985, mx);
        for (let y = 0; y < h; y++) val[y * w + w - 1] = Math.min(1, Math.pow(sm[y] / runMax, 0.7) * 1.02);
        tracked.forEach((k, j) => {
          const b = Math.min(h - 1, Math.floor((1 - P[k]) * h));
          vline(r, w - 1, last[j] == null ? b : last[j], b);
          last[j] = b;
        });
      }
      return {
        init(r) {
          N = Math.max(900, Math.min(2400, r.h * 14));
          P = new Float32Array(N).map(() => 0.5 + 0.12 * gauss());
          hist = new Float32Array(r.h);
          last = [];
          for (let i = 0; i < r.w; i++) { advance(); column(r); }
        },
        step(r) { advance(); column(r); }
      };
    },

    // Reed–Solomon evaluation domain: the 32nd roots of unity.
    // A 20-point "agreement set" is highlighted and re-drawn every few seconds.
    roots() {
      const n = 32;
      let base, ang, rad, ringW, pts = [], set = [], T = 0;
      function pick() {
        const idx = [...Array(n).keys()];
        for (let i = n - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [idx[i], idx[j]] = [idx[j], idx[i]]; }
        set = idx.slice(0, 20).sort((a, b) => a - b);
      }
      return {
        init(r) {
          const { w, h } = r;
          const sc = Math.min(w, h) / 2.5, cx = w / 2, cy = h / 2;
          base = new Float32Array(w * h); ang = new Float32Array(w * h); rad = new Float32Array(w * h); ringW = new Float32Array(w * h);
          const s2 = 0.0016 * (120 / Math.min(w, h)) ** 0.6;
          pts = [];
          for (let k = 0; k < n; k++) pts.push([cx + Math.cos(TAU * k / n) * sc, cy - Math.sin(TAU * k / n) * sc, Math.cos(TAU * k / n), Math.sin(TAU * k / n)]);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = y * w + x, zx = (x - cx) / sc, zy = (cy - y) / sc, R = Math.hypot(zx, zy);
            let g = 0;
            for (let k = 0; k < n; k++) { const dx = zx - pts[k][2], dy = zy - pts[k][3]; g += Math.exp(-(dx * dx + dy * dy) / s2); }
            base[i] = Math.min(1, g * 0.85 + 0.3 * Math.exp(-((R - 1) ** 2) / 0.0012));
            ang[i] = Math.atan2(zy, zx); rad[i] = R;
            ringW[i] = 0.42 * Math.exp(-((R - 1) ** 2) / 0.09) + 0.1 * Math.exp(-(R * R) / 0.08);
          }
          pick();
          this.step(r);
        },
        step(r) {
          const { w, h, val, hi } = r;
          T++;
          if (T % 110 === 0) pick();
          for (let i = 0; i < w * h; i++) {
            val[i] = base[i] + ringW[i] * (0.5 + 0.5 * Math.cos(n * ang[i] + rad[i] * 9 - T * 0.06));
          }
          hi.fill(0);
          // star polygon {20/7} through the agreement set
          for (let j = 0; j < set.length; j++) {
            const a = pts[set[j]], b = pts[set[(j + 7) % set.length]];
            line(r, a[0], a[1], b[0], b[1], 5);
          }
          const big = Math.min(w, h) > 90 ? 1 : 0;
          for (const k of set) dot(r, pts[k][0], pts[k][1], big);
        }
      };
    },

    // Limit-order-book heatmap: depth by price level (rows) through time (columns).
    lob() {
      let mid, L, lastMid;
      function column(r) {
        const { w, h, val } = r;
        shiftLeft(r);
        mid += gauss() * 0.8 + (h / 2 - mid) * 0.008;
        for (let y = 0; y < h; y++) {
          L[y] = Math.min(1, Math.max(0, L[y] + gauss() * 0.035));
          if (Math.random() < 0.0015) L[y] = 1;
        }
        for (let y = 0; y < h; y++) {
          const p = h - 1 - y, d = p - mid;
          let v = 0;
          if (Math.abs(d) > 1.6) v = (0.15 + 0.95 * L[y] * L[y]) * Math.exp(-Math.abs(d) / (h * 0.3)) * (d > 0 ? 0.85 : 1.05);
          val[y * w + w - 1] = v;
        }
        const my = h - 1 - mid;
        vline(r, w - 1, lastMid == null ? my : lastMid, my);
        lastMid = my;
        if (Math.random() < 0.18) dot(r, w - 1, my + (Math.random() < 0.5 ? -2 : 2), 0);
      }
      return {
        init(r) {
          mid = r.h / 2; lastMid = null;
          L = new Float32Array(r.h).map(() => Math.random());
          for (let i = 0; i < r.w; i++) column(r);
        },
        step(r) { column(r); }
      };
    },

    // Twenty anonymous assets x time. A weak cross-sectional pattern buried in noise.
    noise() {
      let T = 0, s = 0, last = null;
      const rows = 20;
      function column(r) {
        const { w, h, val } = r;
        shiftLeft(r);
        T++;
        const bh = h / rows;
        for (let y = 0; y < h; y++) {
          const band = Math.floor(y / bh);
          const edge = (y % bh) < 1;
          const sig = Math.sin(T * 0.045 + band * 0.95) + 0.6 * Math.sin(T * 0.013 - band * 0.4);
          val[y * w + w - 1] = edge ? 0 : 0.5 + 0.5 * Math.tanh(0.32 * sig + gauss() * 0.85);
        }
        s += -0.08 * s + gauss() * 0.9;
        const yy = h * 0.5 - s * h * 0.06;
        vline(r, w - 1, last == null ? yy : last, yy);
        last = yy;
      }
      return {
        init(r) { last = null; for (let i = 0; i < r.w; i++) column(r); },
        step(r) { column(r); }
      };
    },

    // Transition density of log-price under Brownian motion (a widening cone),
    // a strike line, and Monte Carlo paths that grow across it.
    heat() {
      let base, paths = [], prog = 0, hold = 0, y0, K;
      function newPaths(r) {
        const { w, h } = r;
        paths = [];
        for (let m = 0; m < 6; m++) {
          const p = new Float32Array(w);
          let y = y0;
          for (let x = 0; x < w; x++) { p[x] = y; y += gauss() * h * 0.5 * 0.55 * Math.sqrt(1 / w) * 0.9 - 0.0015 * h * 0.2; }
          paths.push(p);
        }
        prog = 0; hold = 0;
      }
      return {
        init(r) {
          const { w, h } = r;
          y0 = h * 0.52; K = h * 0.3;
          base = new Float32Array(w * h);
          for (let x = 0; x < w; x++) {
            const t = (x + 2) / w, sd = 0.55 * Math.sqrt(t) * h * 0.5;
            for (let y = 0; y < h; y++) {
              const d = y - y0;
              base[y * w + x] = 0.98 * Math.exp(-(d * d) / (2 * sd * sd)) * (0.55 + 0.45 * (1 - t));
            }
          }
          r.val.set(base);
          newPaths(r);
          prog = w;
          this.step(r);
        },
        step(r) {
          const { w, hi } = r;
          if (prog < w) prog = Math.min(w, prog + Math.max(2, w / 90));
          else if (++hold > 70) newPaths(r);
          hi.fill(0);
          line(r, 0, K, w - 1, K, 6);
          for (const p of paths) for (let x = 1; x < prog; x++) vline(r, x, p[x - 1], p[x]);
        }
      };
    },

    // Spectrogram of code-mixed speech: syllables, harmonics, formants, silence.
    wave() {
      let timer = 0, voiced = false, F = [0.18, 0.36, 0.62], Ft = [0.18, 0.36, 0.62], f0 = 0.03, age = 0, len = 1, fric = false;
      function column(r) {
        const { w, h, val } = r;
        shiftLeft(r);
        if (--timer <= 0) {
          voiced = !voiced || Math.random() < 0.35;
          fric = !voiced && Math.random() < 0.4;
          timer = len = voiced ? 7 + Math.random() * 16 : 2 + Math.random() * 7;
          age = 0;
          if (voiced) { Ft = [0.1 + Math.random() * 0.16, 0.3 + Math.random() * 0.2, 0.55 + Math.random() * 0.15]; f0 = 0.022 + Math.random() * 0.016; }
        }
        age++;
        for (let k = 0; k < 3; k++) F[k] += (Ft[k] - F[k]) * 0.25;
        const env = Math.sin(Math.PI * Math.min(1, age / len));
        for (let y = 0; y < h; y++) {
          const f = (h - 1 - y) / h;
          let v = Math.random() * 0.07;
          if (voiced) {
            const harm = Math.pow(0.5 + 0.5 * Math.cos(TAU * f / f0), 6);
            let fm = 0;
            for (let k = 0; k < 3; k++) fm += Math.exp(-((f - F[k]) ** 2) / (2 * 0.03 * 0.03)) * (1 - k * 0.22);
            v += env * (0.25 + 0.75 * harm) * Math.min(1, fm) * (1.1 - f * 0.6);
          } else if (fric) {
            v += env * (f > 0.55 ? 0.55 * Math.random() : 0);
          }
          val[y * w + w - 1] = Math.min(1, v);
        }
      }
      return {
        init(r) { for (let i = 0; i < r.w; i++) column(r); },
        step(r) { column(r); }
      };
    },

    // Black–Scholes solution surface V(ln S, tau), with a finite-difference mesh
    // drawn over it that refines (coarse -> fine) every few seconds.
    pde() {
      let T = 0, level = 0;
      const steps = [24, 12, 6];
      const ncdf = z => 0.5 * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z * z * z)));
      return {
        init(r) {
          const { w, h, val } = r, sig = 0.35;
          for (let y = 0; y < h; y++) {
            const tau = 0.03 + 0.97 * (1 - y / (h - 1));
            const sT = sig * Math.sqrt(tau);
            for (let x = 0; x < w; x++) {
              const lx = -1.2 + 2.4 * x / (w - 1), S = Math.exp(lx);
              const d1 = (lx + 0.5 * sig * sig * tau) / sT, d2 = d1 - sT;
              val[y * w + x] = Math.min(1, Math.sqrt(Math.max(0, S * ncdf(d1) - ncdf(d2)) / 2.4));
            }
          }
          this.step(r);
        },
        step(r) {
          const { w, h, hi } = r;
          if (++T % 90 === 0) level = (level + 1) % steps.length;
          const s = steps[level];
          hi.fill(0);
          for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += 3) hi[y * w + x] = 1;
          for (let x = 0; x < w; x += s) for (let y = 0; y < h; y += 3) hi[y * w + x] = 1;
        }
      };
    },

    // Footer: slow interference field fading in from the bottom.
    field() {
      let T = 0;
      return {
        init(r) { this.step(r); },
        step(r) {
          const { w, h, val } = r;
          T++;
          for (let y = 0; y < h; y++) {
            const fade = Math.pow(y / h, 1.5);
            for (let x = 0; x < w; x++) {
              val[y * w + x] = fade * (0.5 + 0.5 * Math.sin(x * 0.045 + 2.2 * Math.sin(y * 0.06 + T * 0.018) + T * 0.025));
            }
          }
        }
      };
    }
  };

  /* ------------------------------------------------------------------------
     Renderer
     ------------------------------------------------------------------------ */
  const live = [];

  class Dither {
    constructor(canvas) {
      this.canvas = canvas;
      this.cell = Number(canvas.dataset.cell) || 3;
      this.fps = Number(canvas.dataset.fps) || 20;
      const make = SCENES[canvas.dataset.scene];
      if (!make) return;
      this.scene = make();
      this.visible = false;
      this.t = 0;
      this.resize();
    }
    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(16, Math.round(rect.width / this.cell));
      const h = Math.max(12, Math.round(rect.height / this.cell));
      if (w === this.w && h === this.h) return;
      this.w = w; this.h = h;
      this.canvas.width = w; this.canvas.height = h;
      this.ctx = this.canvas.getContext("2d");
      this.img = this.ctx.createImageData(w, h);
      this.val = new Float32Array(w * h);
      this.hi = new Uint8Array(w * h);
      this.scene.init(this);
      this.draw();
    }
    draw() {
      const { w, h, val, hi, img } = this, d = img.data, on = PAL.on, hc = PAL.hi;
      for (let y = 0; y < h; y++) {
        const by = (y & 7) << 3;
        for (let x = 0; x < w; x++) {
          const i = y * w + x, o = i << 2;
          if (hi[i]) { d[o] = hc[0]; d[o + 1] = hc[1]; d[o + 2] = hc[2]; d[o + 3] = 255; }
          else if (val[i] > B8[by + (x & 7)]) { d[o] = on[0]; d[o + 1] = on[1]; d[o + 2] = on[2]; d[o + 3] = 255; }
          else d[o + 3] = 0;
        }
      }
      this.ctx.putImageData(img, 0, 0);
    }
    frame(now) {
      if (!this.visible || REDUCED) return;
      if (now - this.t < 1000 / this.fps) return;
      this.t = now;
      this.scene.step(this);
      this.draw();
    }
  }

  function boot() {
    const io = "IntersectionObserver" in window
      ? new IntersectionObserver(es => es.forEach(e => { if (e.target._d) e.target._d.visible = e.isIntersecting; }), { rootMargin: "80px" })
      : null;
    document.querySelectorAll("canvas[data-scene]").forEach(c => {
      const d = new Dither(c);
      if (!d.scene) return;
      c._d = d; live.push(d);
      if (io) io.observe(c); else d.visible = true;
    });
    if (!REDUCED) {
      const loop = now => { for (const d of live) d.frame(now); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
    let rt;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => live.forEach(d => d.resize()), 150); });
    document.addEventListener("themechange", () => { readPalette(); live.forEach(d => d.draw()); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
