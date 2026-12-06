import * as THREE from 'three';

// ---------- tileable value noise ----------
function hash(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}
function vnoise(x, y, per, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const m = (a) => ((a % per) + per) % per;
  const a = hash(m(xi), m(yi), s), b = hash(m(xi + 1), m(yi), s);
  const c = hash(m(xi), m(yi + 1), s), d = hash(m(xi + 1), m(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function tfbm(u, v, base, oct, s = 0) {
  let sum = 0, amp = 1, tot = 0, f = base;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise(u * f, v * f, f, s + i * 17);
    tot += amp; amp *= 0.5; f *= 2;
  }
  return sum / tot;
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// heightFn(u,v) -> 0..1 ; colorFn(h,u,v,out) -> fills out[0..3] 0..255
function gen(size, heightFn, colorFn, normalStr = 0) {
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) H[y * size + x] = heightFn(x / size, y / size);
  const c = canvas(size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data;
  const out = [0, 0, 0, 255];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      out[3] = 255;
      colorFn(H[i], x / size, y / size, out);
      d[i * 4] = out[0]; d[i * 4 + 1] = out[1]; d[i * 4 + 2] = out[2]; d[i * 4 + 3] = out[3];
    }
  ctx.putImageData(img, 0, 0);
  let n = null;
  if (normalStr) n = normalCanvas(H, size, normalStr);
  return { c, n, H };
}

function normalCanvas(H, size, str) {
  const c = canvas(size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const l = H[y * size + ((x - 1 + size) % size)], r = H[y * size + ((x + 1) % size)];
      const u = H[((y - 1 + size) % size) * size + x], b = H[((y + 1) % size) * size + x];
      let nx = (l - r) * str, ny = (u - b) * str, nz = 1;
      const L = Math.hypot(nx, ny, nz);
      nx /= L; ny /= L; nz /= L;
      const i = (y * size + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const cache = {};
function lazy(name, fn) {
  Object.defineProperty(T, name, { get() { if (!cache[name]) cache[name] = fn(); return cache[name]; } });
}
export const T = {};

lazy('ground', () => {
  const g = gen(512, (u, v) => tfbm(u, v, 8, 6, 1) * 0.7 + tfbm(u, v, 64, 2, 9) * 0.3, (h, u, v, o) => {
    const k = 150 + h * 120 + (hash((u * 512) | 0, (v * 512) | 0, 3) - 0.5) * 30;
    o[0] = o[1] = o[2] = Math.min(255, k);
  }, 5);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('asphalt', () => {
  const g = gen(256, (u, v) => tfbm(u, v, 16, 4, 2), (h, u, v, o) => {
    const s = hash((u * 256) | 0, (v * 256) | 0, 5);
    let k = 52 + h * 28 + (s > 0.93 ? 25 : 0);
    o[0] = k; o[1] = k; o[2] = k + 2;
  }, 3);
  const ctx = g.c.getContext('2d');
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = '#d8d4c4';
  ctx.fillRect(256 * 0.035, 0, 5, 256); ctx.fillRect(256 * 0.965 - 5, 0, 5, 256);
  ctx.fillStyle = '#d6a92a';
  ctx.fillRect(126, 0, 4, 128);
  // wear
  ctx.globalAlpha = 0.12; ctx.fillStyle = '#000';
  ctx.fillRect(256 * 0.2, 0, 30, 256); ctx.fillRect(256 * 0.7, 0, 30, 256);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('street', () => {
  const g = gen(256, (u, v) => tfbm(u, v, 16, 4, 12), (h, u, v, o) => {
    const k = 70 + h * 35; o[0] = k + 4; o[1] = k + 2; o[2] = k;
  }, 3);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('dirt', () => {
  const g = gen(256, (u, v) => tfbm(u, v, 8, 5, 4) * 0.7 + tfbm(u, v, 64, 2, 6) * 0.3, (h, u, v, o) => {
    const track = Math.exp(-((u - 0.28) ** 2) / 0.004) + Math.exp(-((u - 0.72) ** 2) / 0.004);
    const edge = Math.min(1, Math.min(u, 1 - u) * 8);
    const k = 0.75 + h * 0.4 - track * 0.12;
    o[0] = 128 * k; o[1] = 104 * k; o[2] = 78 * k;
    o[3] = 255 * (0.55 + 0.45 * edge);
  }, 4);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('stucco', () => {
  const g = gen(256, (u, v) => tfbm(u, v, 8, 5, 7) * 0.6 + tfbm(u, v, 32, 3, 8) * 0.4, (h, u, v, o) => {
    const k = 205 + h * 50; o[0] = k; o[1] = k; o[2] = k - 4;
  }, 6);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('adobe', () => {
  const g = gen(256, (u, v) => {
    const row = Math.floor(v * 8), off = row % 2 ? 0.5 : 0;
    const bu = (u * 4 + off) % 1, bv = (v * 8) % 1;
    const mortar = Math.min(bu, 1 - bu) < 0.03 || Math.min(bv, 1 - bv) < 0.06 ? 0 : 1;
    return mortar * 0.6 + tfbm(u, v, 16, 4, 21) * 0.4;
  }, (h, u, v, o) => {
    const k = 0.6 + h * 0.5; o[0] = 178 * k; o[1] = 140 * k; o[2] = 104 * k;
  }, 5);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('tile', () => {
  const g = gen(256, (u, v) => {
    const cu = (u * 8) % 1, cv = (v * 6) % 1;
    return Math.sin(cu * Math.PI) * 0.7 * (0.6 + 0.4 * cv) + tfbm(u, v, 16, 3, 31) * 0.3;
  }, (h, u, v, o) => {
    const t = hash(Math.floor(u * 8), Math.floor(v * 6), 2);
    const k = 0.55 + h * 0.55;
    o[0] = (150 + t * 40) * k; o[1] = (70 + t * 20) * k; o[2] = (45 + t * 10) * k;
  }, 6);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('lamina', () => {
  const g = gen(256, (u, v) => Math.sin(u * Math.PI * 2 * 12) * 0.5 + 0.5, (h, u, v, o) => {
    const rust = Math.max(0, tfbm(u, v, 8, 5, 41) - 0.55) * 3;
    const k = 120 + h * 50;
    o[0] = k * (1 - rust) + 120 * rust; o[1] = k * (1 - rust) + 70 * rust; o[2] = (k + 6) * (1 - rust) + 40 * rust;
  }, 4);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('wood', () => {
  const g = gen(256, (u, v) => {
    const plank = Math.floor(v * 6);
    const seam = Math.min((v * 6) % 1, 1 - ((v * 6) % 1)) < 0.04 ? 0 : 1;
    return seam * (0.5 + 0.5 * tfbm(u * 0.25, v * 3 + plank * 0.37, 8, 4, 51));
  }, (h, u, v, o) => {
    const t = hash(Math.floor(v * 6), 0, 9);
    const k = 0.45 + h * 0.6;
    o[0] = (140 + t * 30) * k; o[1] = (98 + t * 20) * k; o[2] = (62 + t * 10) * k;
  }, 3);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('concrete', () => {
  const g = gen(256, (u, v) => tfbm(u, v, 8, 5, 61) * 0.7 + tfbm(u, v, 64, 2, 62) * 0.3, (h, u, v, o) => {
    const k = 150 + h * 60; o[0] = k; o[1] = k - 2; o[2] = k - 6;
  }, 3);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('stone', () => {
  const g = gen(256, (u, v) => {
    const row = Math.floor(v * 6), off = (row % 2) * 0.5;
    const bu = (u * 4 + off) % 1, bv = (v * 6) % 1;
    const e = Math.min(bu, 1 - bu, bv * 0.66, (1 - bv) * 0.66);
    return Math.min(1, e * 12) * (0.7 + 0.3 * tfbm(u, v, 16, 3, 71));
  }, (h, u, v, o) => {
    const t = hash(Math.floor(u * 4 + (Math.floor(v * 6) % 2) * 0.5), Math.floor(v * 6), 4);
    const k = 0.5 + h * 0.5;
    o[0] = (170 + t * 40) * k; o[1] = (150 + t * 35) * k; o[2] = (125 + t * 25) * k;
  }, 6);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('bark', () => {
  const g = gen(128, (u, v) => tfbm(u * 4, v * 0.5, 8, 4, 81), (h, u, v, o) => {
    const k = 0.5 + h * 0.6; o[0] = 95 * k; o[1] = 75 * k; o[2] = 58 * k;
  }, 5);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('leaf', () => {
  const g = gen(128, (u, v) => tfbm(u, v, 16, 4, 91), (h, u, v, o) => {
    const k = 150 + h * 105; o[0] = o[1] = o[2] = k;
  }, 6);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('grassTuft', () => {
  const c = canvas(128), ctx = c.getContext('2d');
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 40; i++) {
    const x = 10 + r() * 108, hgt = 50 + r() * 70, bend = (r() - 0.5) * 30;
    const g = 90 + r() * 70;
    ctx.strokeStyle = `rgb(${g * 0.8 + 30},${g + 10},${g * 0.35})`;
    ctx.lineWidth = 2 + r() * 2.5;
    ctx.beginPath(); ctx.moveTo(x, 128);
    ctx.quadraticCurveTo(x + bend * 0.3, 128 - hgt * 0.6, x + bend, 128 - hgt);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
});

lazy('tread', () => {
  const g = gen(128, (u, v) => ((Math.floor(v * 24) + (u > 0.5 ? 0.5 : 0)) % 2 < 1 && Math.abs(u - 0.5) > 0.06 ? 1 : 0.2), (h, u, v, o) => {
    const k = 22 + h * 18; o[0] = k; o[1] = k; o[2] = k;
  }, 4);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('cardboard', () => {
  const g = gen(128, (u, v) => tfbm(u, v, 8, 4, 101), (h, u, v, o) => {
    const k = 0.8 + h * 0.3; o[0] = 176 * k; o[1] = 134 * k; o[2] = 88 * k;
  });
  const ctx = g.c.getContext('2d');
  ctx.fillStyle = 'rgba(200,170,110,.9)'; ctx.fillRect(0, 56, 128, 16);
  return { map: tex(g.c) };
});

lazy('water', () => {
  const g = gen(256, (u, v) => tfbm(u, v, 8, 5, 111), () => {}, 4);
  return { normal: tex(g.n, false) };
});

lazy('fins', () => {
  const g = gen(128, (u, v) => ((u * 40) % 1 < 0.5 ? 1 : 0), (h, u, v, o) => {
    const k = 40 + h * 30; o[0] = k; o[1] = k; o[2] = k;
  }, 2);
  return { map: tex(g.c), normal: tex(g.n, false) };
});

lazy('grille', () => {
  const c = canvas(128), ctx = c.getContext('2d');
  ctx.fillStyle = '#111'; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#9a9a9a';
  for (let i = 0; i < 6; i++) ctx.fillRect(0, i * 22 + 4, 128, 6);
  return tex(c);
});

export function signTex(text, bg = '#f4efe2', fg = '#1d2a44', w = 1024, h = 192, font = 'Barlow Condensed') {
  const c = canvas(w, h), ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = fg; ctx.lineWidth = 10; ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.fillStyle = fg;
  let fs = h * 0.6;
  ctx.font = `700 ${fs}px "${font}", Impact, sans-serif`;
  while (ctx.measureText(text).width > w - 60 && fs > 10) { fs -= 4; ctx.font = `700 ${fs}px "${font}", Impact, sans-serif`; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 4);
  // weathering
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(80,60,40,${Math.random() * 0.08})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 20, 2 + Math.random() * 6);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function labelTex(text, bg = '#d9c27a', fg = '#222') {
  return signTex(text, bg, fg, 256, 128);
}
