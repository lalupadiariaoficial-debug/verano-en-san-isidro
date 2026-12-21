import * as THREE from 'three';
import { clamp, lerp, smooth, rng, simplex, fbm, Grid2D } from './util.js';
import { T, signTex } from './textures.js';
import { Batcher, box, cyl, prism, M } from './batch.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildSignposts } from './signs.js';

export const HALF = 1200, CELL = 5, N = (HALF * 2) / CELL + 1;
export const LAKE = { x: 620, z: 760, r: 185 };
const DOCK_ANG = Math.atan2(505 - 620, 548 - 760);

const ROAD_DEFS = [
  { name: 'Carretera Federal 45', type: 2, w: 7.5, closed: true, pts: [[-950, -150], [-700, -330], [-380, -400], [-50, -300], [300, -205], [620, -280], [900, -380], [990, -60], [960, 250], [780, 400], [420, 360], [120, 430], [-180, 500], [-480, 430], [-800, 345], [-980, 80]] },
  { name: 'Calle Hidalgo', type: 3, w: 6, pts: [[260, -215], [260, 60]] },
  { name: 'Calle Juárez', type: 3, w: 6, pts: [[340, -225], [340, 60]] },
  { name: 'Calle Morelos', type: 3, w: 6, pts: [[170, -120], [430, -120]] },
  { name: 'Calle Allende', type: 3, w: 6, pts: [[170, -40], [430, -40]] },
  { name: 'Calle Zaragoza', type: 3, w: 6, pts: [[170, 40], [430, 40]] },
  { name: 'Camino a la casa', type: 1, w: 5, pts: [[-800, 345], [-830, 470], [-790, 590], [-760, 668]] },
  { name: 'Camino a El Ocotal', type: 1, w: 5.5, pts: [[-380, -400], [-400, -520], [-450, -640], [-520, -740], [-610, -800]] },
  { name: 'Camino al aserradero', type: 1, w: 5.5, pts: [[900, -380], [880, -500], [860, -620], [845, -700]] },
  { name: 'Camino a la planta', type: 1, w: 5, pts: [[120, 430], [110, 560], [90, 680], [82, 760]] },
  { name: 'Camino a la presa', type: 1, w: 5, pts: [[420, 360], [470, 470], [505, 545]] },
];

const FAMILIES = ['Hernández', 'García', 'Martínez', 'López', 'Ramírez', 'Torres', 'Flores', 'Sánchez', 'Morales', 'Cruz', 'Reyes', 'Ortiz', 'Vargas', 'Castillo', 'Mendoza', 'Aguilar', 'Rojas', 'Navarro'];
const RANCHOS = ['El Mezquite', 'La Palma', 'Los Pinos', 'El Encino', 'La Nopalera', 'Santa Rosa', 'El Capulín', 'Las Ánimas', 'La Joya', 'El Huizache', 'Los Laureles', 'San José', 'El Venado', 'La Loma', 'El Sabino', 'La Cañada'];
const WALL_COLORS = ['#d8b26a', '#c9744f', '#e3d7bf', '#8fb3a6', '#d99a9a', '#7f9cc4', '#e0c35a', '#b65a4a', '#efe8d8', '#9db07a', '#c88d5a', '#d5a7c4'];

export class World {
  constructor(scene) {
    this.scene = scene;
    this.n = simplex(1337);
    this.R = rng(4242);
    this.boxes = new Grid2D(16);
    this.circles = new Grid2D(16);
    this.floors = [];
    this.surfaces = [];
    this.hits = [];
    this.spots = {};
    this.places = [];
    this.ranchos = [];
    this.zones = [];
    this.footprints = [];
    this.npcStatic = [];
    this.walkNodes = [];
    this.treeExtra = [];
    this.fields = [];
    this.lamps = [];
    this.pools = [];
    this.homeLamps = [];
    this.lampMats = {};
    this.lights = [];
    this.group = new THREE.Group();
    scene.add(this.group);
    this.B = new Batcher();
  }

  // ---------------- terrain height ----------------
  base(x, z) {
    const n = this.n;
    let h = fbm(n, x * 0.0013, z * 0.0013, 4) * 36 + fbm(n, x * 0.006 + 40, z * 0.006, 3) * 5 + n(x * 0.03, z * 0.03) * 0.6;
    const d = Math.max(Math.abs(x), Math.abs(z)) / HALF;
    h += smooth(0.82, 1.0, d) * 160 * (0.6 + 0.4 * fbm(n, x * 0.004, z * 0.004, 2));
    return h;
  }
  raw(x, z) {
    let h = this.base(x, z);
    // hacia el muelle el lago hace una ensenada, para que el muelle quede sobre el agua
    const ld0 = Math.hypot(x - LAKE.x, z - LAKE.z);
    let da = Math.atan2(x - LAKE.x, z - LAKE.z) - DOCK_ANG; da = Math.atan2(Math.sin(da), Math.cos(da));
    const ld = ld0 - 40 * Math.exp(-(da * da) / 0.012);
    if (ld < LAKE.r + 130) h = lerp(h, this.lakeFloor, smooth(LAKE.r + 130, LAKE.r - 70, ld));
    // la orilla siempre queda arriba del agua: así el lago tiene forma y no "inunda" de más ni se corta
    if (this.waterY !== undefined && ld > LAKE.r - 20 && ld < LAKE.r + 420) {
      const minH = this.waterY + 0.5 + clamp((ld - LAKE.r - 15) * 0.035, 0, 5);
      const w = smooth(LAKE.r - 20, LAKE.r + 20, ld) * smooth(LAKE.r + 420, LAKE.r + 230, ld);
      if (h < minH) h = lerp(h, minH, w);
    }
    return h;
  }
  zoned(x, z) {
    let h = this.raw(x, z);
    for (const zn of this.zones) {
      const d = Math.hypot(x - zn.x, z - zn.z);
      if (d < zn.r + zn.f) h = lerp(h, zn.h, smooth(zn.r + zn.f, zn.r, d));
    }
    return h;
  }
  addZone(x, z, r, f = 25) {
    const h = this.zoned(x, z);
    const zn = { x, z, r, f, h };
    this.zones.push(zn);
    return zn;
  }
  heightAt(x, z) {
    const gx = clamp((x + HALF) / CELL, 0, N - 1.001), gz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const H = this.H, i = iz * N + ix;
    const a = H[i], b = H[i + 1], c = H[i + N], d = H[i + N + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 1.5;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }
  isWater(x, z, margin = 0) {
    return Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 170 && this.heightAt(x, z) < this.waterY + margin;
  }
  surfaceAt(x, z) {
    const ix = Math.round((x + HALF) / CELL), iz = Math.round((z + HALF) / CELL);
    if (ix < 0 || iz < 0 || ix >= N || iz >= N) return 0;
    return this.S[iz * N + ix];
  }
  // ground for walking/dropping: terrain plus building floors and surfaces below maxY
  groundAt(x, z, maxY = Infinity, useSurfaces = false) {
    let g = this.heightAt(x, z);
    for (const f of this.floors) if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1 && f.y <= maxY + 0.01 && f.y > g) g = f.y;
    if (useSurfaces) for (const f of this.surfaces) if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1 && f.y <= maxY && f.y > g) g = f.y;
    return g;
  }

  // ---------------- roads ----------------
  buildRoadSplines() {
    this.roads = [];
    this.roadIdx = new Grid2D(20);
    for (const def of ROAD_DEFS) {
      const curve = new THREE.CatmullRomCurve3(def.pts.map((p) => new THREE.Vector3(p[0], 0, p[1])), !!def.closed, 'centripetal');
      const len = curve.getLength();
      const n = Math.max(2, Math.round(len / 2));
      const pts = curve.getSpacedPoints(n).map((v) => ({ x: v.x, z: v.z, h: 0 }));
      if (def.closed) pts.pop();
      const road = { ...def, pts, len };
      this.roads.push(road);
      pts.forEach((p, i) => { p.road = road; p.i = i; this.roadIdx.insert(p, p.x, p.z, p.x, p.z); });
    }
  }
  roadDist(x, z, r = 20) {
    const near = this.roadIdx.query(x, z, r, this._rq || (this._rq = []));
    let best = Infinity, bp = null;
    for (const p of near) {
      const d = Math.hypot(p.x - x, p.z - z) - p.road.w / 2;
      if (d < best) { best = d; bp = p; }
    }
    return { d: best, p: bp };
  }
  nearestRoadPoint(name, x, z) {
    const r = this.roads.find((r) => r.name === name);
    let best = Infinity, bi = 0;
    r.pts.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bi = i; } });
    return { road: r, i: bi, p: r.pts[bi] };
  }
  // position offset from a road, facing the road; k = rotation quadrant
  alongRoad(name, x, z, off) {
    const { road, i, p } = this.nearestRoadPoint(name, x, z);
    const q = road.pts[Math.min(i + 1, road.pts.length - 1)], o = road.pts[Math.max(i - 1, 0)];
    let tx = q.x - o.x, tz = q.z - o.z;
    const L = Math.hypot(tx, tz); tx /= L; tz /= L;
    let nx = -tz, nz = tx;
    if ((x - p.x) * nx + (z - p.z) * nz < 0) { nx = -nx; nz = -nz; }
    const px = p.x + nx * off, pz = p.z + nz * off;
    // facing road: direction -n
    const ang = Math.atan2(-nx, -nz);
    const k = ((Math.round(ang / (Math.PI / 2)) % 4) + 4) % 4;
    return { x: px, z: pz, k };
  }

  isFree(x, z, w, d, margin = 2, roadMargin = 2) {
    for (const f of this.footprints)
      if (x - w / 2 - margin < f.x1 && x + w / 2 + margin > f.x0 && z - d / 2 - margin < f.z1 && z + d / 2 + margin > f.z0) return false;
    for (let a = -w / 2; a <= w / 2 + 0.01; a += Math.max(1, w / 4))
      for (let b = -d / 2; b <= d / 2 + 0.01; b += Math.max(1, d / 4))
        if (this.roadDist(x + a, z + b, 25).d < roadMargin) return false;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 60) return false;
    if (Math.abs(x) > 1060 || Math.abs(z) > 1060) return false;
    return true;
  }
  claim(x, z, w, d) { this.footprints.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }); }

  // ---------------- build everything ----------------
  build(progress = () => {}) {
    this.lakeFloor = this.base(LAKE.x, LAKE.z) - 10;
    this.waterY = this.lakeFloor + 6.5;
    this.buildRoadSplines();
    this.planPlaces();
    progress(0.25);
    this.computeHeights();
    progress(0.45);
    this.buildTerrain();
    this.buildRoadMeshes();
    this.buildWater();
    progress(0.6);
    this.buildPlaces();
    progress(0.8);
    this.buildVegetation();
    this.buildPowerLines();
    buildSignposts(this);
    this.buildRoadLamps();
    this.buildGrass();
    progress(1);
  }

  computeHeights() {
    const H = (this.H = new Float32Array(N * N));
    const S = (this.S = new Uint8Array(N * N));
    const D = (this.D = new Float32Array(N * N).fill(1e9));
    const RH = new Float32Array(N * N);
    const W = new Float32Array(N * N);
    for (let iz = 0; iz < N; iz++)
      for (let ix = 0; ix < N; ix++) H[iz * N + ix] = this.zoned(ix * CELL - HALF, iz * CELL - HALF);
    // road heights: sample & smooth
    for (const r of this.roads) {
      let hs = r.pts.map((p) => this.zoned(p.x, p.z));
      const n = hs.length, win = r.type === 3 ? 6 : 14;
      for (let pass = 0; pass < 3; pass++) {
        const o = new Array(n);
        for (let i = 0; i < n; i++) {
          let s = 0, c = 0;
          for (let k = -win; k <= win; k++) {
            let j = i + k;
            if (r.closed) j = (j + n) % n; else if (j < 0 || j >= n) continue;
            s += hs[j]; c++;
          }
          o[i] = s / c;
        }
        hs = o;
      }
      r.pts.forEach((p, i) => (p.h = hs[i]));
    }
    this.matchRoadHeights();
    // stamp
    const DD = new Float32Array(N * N).fill(1e9);
    for (const r of this.roads) {
      const core = r.w / 2 + 6, fall = r.type === 3 ? 12 : 30;
      const rad = core + fall;
      for (const p of r.pts) {
        const ix0 = Math.max(0, Math.floor((p.x - rad + HALF) / CELL)), ix1 = Math.min(N - 1, Math.ceil((p.x + rad + HALF) / CELL));
        const iz0 = Math.max(0, Math.floor((p.z - rad + HALF) / CELL)), iz1 = Math.min(N - 1, Math.ceil((p.z + rad + HALF) / CELL));
        for (let iz = iz0; iz <= iz1; iz++)
          for (let ix = ix0; ix <= ix1; ix++) {
            const c = iz * N + ix;
            const d = Math.hypot(ix * CELL - HALF - p.x, iz * CELL - HALF - p.z);
            if (d > rad) continue;
            const wgt = d < core ? 1 : smooth(rad, core, d);
            const dd = d - r.w / 2;
            if (dd < D[c]) D[c] = dd;
            if (wgt > W[c]) W[c] = wgt;
            if (d < DD[c]) { DD[c] = d; RH[c] = p.h; }
            if (d < r.w / 2 + 0.5 && r.type > S[c]) S[c] = r.type;
          }
      }
    }
    for (let c = 0; c < N * N; c++) if (W[c] > 0) H[c] = lerp(H[c], RH[c], W[c]);
  }

  // las desviaciones empatan con la altura del camino del que salen (sin lomas en el entronque)
  // y un camino que entra a un patio (planta, rancho...) llega a la altura del patio (no lo entierra)
  matchRoadHeights() {
    const order = [...this.roads].sort((a, b) => (b.type === 2) - (a.type === 2) || (b.type === 3) - (a.type === 3));
    const nearestH = (x, z, skip) => {
      let best = null, bd = 14;
      for (const o of this.roads) {
        if (o === skip) continue;
        for (const q of o.pts) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q.h; } }
      }
      return best;
    };
    for (const r of order) {
      if (r.closed || r.pts.length < 2) continue;
      const n = r.pts.length, cum = new Float32Array(n);
      for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z);
      const total = cum[n - 1];
      for (const end of [0, n - 1]) {
        const e = r.pts[end], ph = nearestH(e.x, e.z, r);
        if (ph === null) continue;
        const span = Math.min(70, total * 0.45);
        for (let i = 0; i < n; i++) {
          const d = end === 0 ? cum[i] : total - cum[i];
          if (d > span) continue;
          r.pts[i].h = lerp(r.pts[i].h, ph, smooth(span, 6, d));
        }
      }
    }
    for (const r of this.roads)
      for (const p of r.pts)
        for (const zn of this.zones) {
          const d = Math.hypot(p.x - zn.x, p.z - zn.z);
          if (d < zn.r + zn.f + 25) p.h = lerp(p.h, zn.h, smooth(zn.r + zn.f + 25, zn.r * 0.5, d));
        }
  }

  buildTerrain() {
    const CH = 8, seg = (N - 1) / CH;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: T.ground.map, normalMap: T.ground.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.97 });
    this.terrainMat = mat;
    const n = this.n, H = this.H, D = this.D;
    const col = new THREE.Color();
    const lin = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
    const C = {
      g1: lin(0.42, 0.47, 0.22), g2: lin(0.56, 0.52, 0.28), g3: lin(0.33, 0.40, 0.2),
      dirt: lin(0.48, 0.38, 0.27), rock: lin(0.5, 0.48, 0.44), sand: lin(0.62, 0.56, 0.43), forest: lin(0.3, 0.33, 0.18),
    };
    const mix = (a, b, t, o) => { o[0] = lerp(a[0], b[0], t); o[1] = lerp(a[1], b[1], t); o[2] = lerp(a[2], b[2], t); return o; };
    const COL = new Float32Array(N * N * 3);
    {
      const tmp = [0, 0, 0];
      for (let iz = 0; iz < N; iz++)
        for (let ix = 0; ix < N; ix++) {
          const c = iz * N + ix, x = ix * CELL - HALF, z = iz * CELL - HALF, h = H[c];
          const hl = H[iz * N + Math.max(0, ix - 1)], hr = H[iz * N + Math.min(N - 1, ix + 1)];
          const hu = H[Math.max(0, iz - 1) * N + ix], hd = H[Math.min(N - 1, iz + 1) * N + ix];
          const ny = 2 * CELL / Math.hypot(hl - hr, 2 * CELL, hu - hd);
            // color
            const m1 = fbm(n, x * 0.006, z * 0.006, 3) * 0.5 + 0.5;
            const m2 = n(x * 0.03 + 9, z * 0.03) * 0.5 + 0.5;
            const forest = fbm(n, x * 0.003 + 100, z * 0.003, 3);
            mix(C.g1, C.g2, m1, tmp);
            mix(tmp, C.g3, m2 * 0.5, tmp);
            if (forest > 0.15) mix(tmp, C.forest, smooth(0.15, 0.4, forest) * 0.7, tmp);
            const slope = 1 - ny;
            if (D[c] < 3.5) mix(tmp, C.dirt, smooth(3.5, 0.5, D[c]) * 0.8, tmp);
            for (const zn of this.zones) {
              const d = Math.hypot(x - zn.x, z - zn.z);
              if (d < zn.r && zn.dirt) mix(tmp, C.dirt, smooth(zn.r, zn.r * 0.4, d) * zn.dirt, tmp);
            }
            if (h < this.waterY + 1.5 && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 140) mix(tmp, C.sand, smooth(this.waterY + 1.5, this.waterY + 0.2, h), tmp);
            if (slope > 0.2) mix(tmp, C.rock, smooth(0.2, 0.42, slope), tmp);
          COL[c * 3] = tmp[0]; COL[c * 3 + 1] = tmp[1]; COL[c * 3 + 2] = tmp[2];
        }
    }
    for (let cz = 0; cz < CH; cz++)
      for (let cx = 0; cx < CH; cx++) {
        const lod = new THREE.LOD();
        const ccx = (cx + 0.5) * seg * CELL - HALF, ccz = (cz + 0.5) * seg * CELL - HALF;
        for (const st of [1, 2, 4]) {
        const sg = seg / st;
        const vc = (sg + 1) * (sg + 1);
        const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2), cl = new Float32Array(vc * 3);
        let v = 0;
        const tmp = [0, 0, 0];
        for (let j = 0; j <= sg; j++)
          for (let i = 0; i <= sg; i++, v++) {
            const ix = cx * seg + i * st, iz = cz * seg + j * st, c = iz * N + ix;
            const x = ix * CELL - HALF, z = iz * CELL - HALF, h = H[c] - (st > 1 ? 0.15 * st : 0);
            pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
            const hl = H[iz * N + Math.max(0, ix - 1)], hr = H[iz * N + Math.min(N - 1, ix + 1)];
            const hu = H[Math.max(0, iz - 1) * N + ix], hd = H[Math.min(N - 1, iz + 1) * N + ix];
            let nx = hl - hr, ny = 2 * CELL, nz = hu - hd;
            const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
            nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
            uv[v * 2] = x / 7; uv[v * 2 + 1] = z / 7;
            const k = c * 3;
            cl[v * 3] = COL[k]; cl[v * 3 + 1] = COL[k + 1]; cl[v * 3 + 2] = COL[k + 2];
          }
        const idx = [];
        for (let j = 0; j < sg; j++)
          for (let i = 0; i < sg; i++) {
            const a = j * (sg + 1) + i, b = a + 1, c = a + sg + 1, d = c + 1;
            idx.push(a, c, b, b, c, d);
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
        g.setIndex(idx);
        g.translate(-ccx, 0, -ccz);
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true;
        m.castShadow = st === 1;
        lod.addLevel(m, st === 1 ? 0 : st === 2 ? 260 : 650);
        }
        lod.position.set(ccx, 0, ccz);
        lod.autoUpdate = true;
        this.group.add(lod);
      }
  }

  buildRoadMeshes() {
    const mats = {
      2: new THREE.MeshStandardMaterial({ map: T.asphalt.map, normalMap: T.asphalt.normal, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      3: new THREE.MeshStandardMaterial({ map: T.street.map, normalMap: T.street.normal, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      1: new THREE.MeshStandardMaterial({ map: T.dirt.map, normalMap: T.dirt.normal, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    };
    this.roadMats = mats;
    for (const r of this.roads) {
      const pts = r.pts, n = pts.length;
      const cnt = r.closed ? n + 1 : n;
      const pos = [], uv = [], idx = [];
      let dist = 0;
      for (let k = 0; k < cnt; k++) {
        const i = k % n;
        const p = pts[i];
        const a = pts[r.closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[r.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
        let tx = b.x - a.x, tz = b.z - a.z;
        const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
        const nx = -tz, nz = tx;
        if (k > 0) { const q = pts[(k - 1) % n]; dist += Math.hypot(p.x - q.x, p.z - q.z); }
        const STEPS = 4;
        for (let s = 0; s <= STEPS; s++) {
          const o = (s / STEPS - 0.5) * r.w;
          const x = p.x + nx * o, z = p.z + nz * o;
          pos.push(x, this.heightAt(x, z) + 0.09, z);
          uv.push(s / STEPS, dist / (r.type === 2 ? 9 : 6));
        }
        if (k > 0) {
          const b0 = (k - 1) * (STEPS + 1), b1 = k * (STEPS + 1);
          for (let s = 0; s < STEPS; s++) idx.push(b0 + s, b1 + s, b0 + s + 1, b0 + s + 1, b1 + s, b1 + s + 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mats[r.type]);
      m.receiveShadow = true;
      m.renderOrder = r.type === 1 ? 1 : 0;
      this.group.add(m);
    }
  }

  buildWater() {
    const g = new THREE.CircleGeometry(LAKE.r + 150, 96);
    g.rotateX(-Math.PI / 2);
    const t = T.water.normal;
    t.repeat.set(30, 30);
    // menos reflejo del cielo: de lejos se ve azul-verde (antes se veía blanco y parecía tierra)
    this.waterMat = new THREE.MeshStandardMaterial({ color: '#24576a', roughness: 0.14, metalness: 0.05, envMapIntensity: 0.55, normalMap: t, normalScale: new THREE.Vector2(0.3, 0.3), transparent: true, opacity: 0.93 });
    const w = new THREE.Mesh(g, this.waterMat);
    w.position.set(LAKE.x, this.waterY, LAKE.z);
    w.receiveShadow = true;
    this.group.add(w);
  }

  // ---------------- colliders / helpers ----------------
  addBox(x0, z0, x1, z1, y0 = -1e3, y1 = 1e3) {
    const b = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0, y1 };
    this.boxes.insert(b, b.x0, b.z0, b.x1, b.z1);
    return b;
  }
  addCircle(x, z, r) {
    const c = { x, z, r };
    this.circles.insert(c, x - r, z - r, x + r, z + r);
    return c;
  }
  // local box -> world AABB via current batch base
  colLocal(lx, ly, lz, w, h, d) {
    const B = this.B;
    const a = B.pt(lx - w / 2, ly - h / 2, lz - d / 2), b = B.pt(lx + w / 2, ly + h / 2, lz + d / 2);
    return this.addBox(a.x, a.z, b.x, b.z, Math.min(a.y, b.y), Math.max(a.y, b.y));
  }
  solid(lx, ly, lz, w, h, d, mat, ts = 1) {
    this.B.put(box(w, h, d, ts), mat, lx, ly, lz);
    return this.colLocal(lx, ly, lz, w, h, d);
  }
  surfLocal(lx, lz, w, d, topY) {
    const B = this.B;
    const a = B.pt(lx - w / 2, topY, lz - d / 2), b = B.pt(lx + w / 2, topY, lz + d / 2);
    const s = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), y: a.y };
    this.surfaces.push(s);
    return s;
  }
  floorLocal(lx, lz, w, d, topY) {
    const B = this.B;
    const a = B.pt(lx - w / 2, topY, lz - d / 2), b = B.pt(lx + w / 2, topY, lz + d / 2);
    const s = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), y: a.y };
    this.floors.push(s);
    return s;
  }
  hit(lx, ly, lz, w, h, d, key, label, data = {}) {
    const p = this.B.pt(lx, ly, lz);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.hit);
    m.position.copy(p);
    m.rotation.y = this._ry || 0;
    m.userData.hit = { key, label, data };
    this.group.add(m);
    this.hits.push(m);
    return m;
  }
  spot(name, lx, ly, lz, extra = {}) {
    const p = this.B.pt(lx, ly, lz);
    this.spots[name] = { x: p.x, y: p.y, z: p.z, ry: this._ry || 0, ...extra };
    return this.spots[name];
  }
  npc(lx, lz, lyaw, role, name, y = 0) {
    const p = this.B.pt(lx, y, lz);
    this.npcStatic.push({ x: p.x, y: p.y, z: p.z, yaw: lyaw + (this._ry || 0), role, name });
  }
  sign(lx, ly, lz, w, h, text, bg, fg, ry = 0) {
    const tex = signTex(text, bg, fg);
    // de noche el letrero se ilumina (emissiveMap = el mismo letrero)
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0 });
    (this.signMats || (this.signMats = [])).push(mat);
    // caja con UV normales: el letrero completo en la cara de enfrente
    this.B.put(new THREE.BoxGeometry(w, h, 0.06), mat, lx, ly, lz, 0, ry, 0);
  }
  setBase(x, y, z, k) {
    this._ry = (k * Math.PI) / 2;
    this.B.setBase(x, y, z, this._ry);
  }
  lamp(lx, ly, lz) {
    this.B.put(new THREE.SphereGeometry(0.12, 10, 8), M.lampOn, lx, ly, lz);
    const p = this.B.pt(lx, ly - 0.2, lz);
    this.lamps.push(p);
  }

  // foco de la casa que se controla con apagador (key: house, porch, garage, garageOut, yard)
  homeLamp(key, lx, ly, lz, o = {}) {
    const mat = this.lampMats[key] || (this.lampMats[key] = M.lampOn.clone());
    if (o.fixture === 'wall') {
      // base en la pared + foco
      this.B.put(box(0.16, 0.16, 0.08), M.metalDark, lx, ly + 0.12, lz - (o.dz || 0) * 0.12);
      this.B.put(new THREE.SphereGeometry(0.1, 10, 8), mat, lx, ly, lz);
    } else if (o.fixture === 'flood') {
      this.B.put(box(0.5, 0.32, 0.22), M.metalDark, lx, ly, lz, o.tilt || 0, o.ry || 0, 0);
      this.B.put(box(0.44, 0.26, 0.03), mat, lx + Math.sin(o.ry || 0) * 0.12, ly - 0.03, lz + Math.cos(o.ry || 0) * 0.12, o.tilt || 0, o.ry || 0, 0);
    } else {
      this.B.put(new THREE.SphereGeometry(0.12, 10, 8), mat, lx, ly, lz);
    }
    const p = this.B.pt(lx + (o.ox || 0), ly - 0.2, lz + (o.oz || 0));
    const fwd = o.pool ? this.B.pt(o.pool[0], 0, o.pool[1]) : p;
    this.homeLamps.push({ key, p, out: !!o.out, r: o.r || 5, px: fwd.x, pz: fwd.z, dist: o.dist || 20 });
  }
  // apagador en la pared: plaquita con su palanca; face = +1/-1 hacia dónde mira (eje z local)
  lightSwitch(key, label, lx, ly, lz, face) {
    const B = this.B;
    B.put(box(0.09, 0.13, 0.015), M.white, lx, ly, lz);
    B.put(box(0.022, 0.045, 0.02), M.blackPlastic, lx, ly, lz + face * 0.012);
    this.hit(lx, ly, lz + face * 0.04, 0.16, 0.2, 0.12, 'switch', label, { light: key });
  }

  window(lx, ly, lz, face, w = 1.1, h = 1.0) {
    // face: 'z' (front/back) or 'x' (sides). sign gives outward direction
    const B = this.B, s = Math.sign(face === 'z' ? lz : lx) || 1;
    if (face === 'z') {
      B.put(box(w + 0.16, h + 0.16, 0.06), M.white, lx, ly, lz + s * 0.02);
      B.put(box(w, h, 0.04), this._winMat || M.glass, lx, ly, lz + s * 0.045);
      for (let i = 1; i < 5; i++) B.put(box(0.025, h, 0.025), M.iron, lx - w / 2 + (w * i) / 5, ly, lz + s * 0.09);
      B.put(box(w + 0.3, 0.06, 0.16), M.concrete, lx, ly - h / 2 - 0.08, lz + s * 0.07);
    } else {
      B.put(box(0.06, h + 0.16, w + 0.16), M.white, lx + s * 0.02, ly, lz);
      B.put(box(0.04, h, w), this._winMat || M.glass, lx + s * 0.045, ly, lz);
      for (let i = 1; i < 5; i++) B.put(box(0.025, h, 0.025), M.iron, lx + s * 0.09, ly, lz - w / 2 + (w * i) / 5);
      B.put(box(0.16, 0.06, w + 0.3), M.concrete, lx + s * 0.07, ly - h / 2 - 0.08, lz);
    }
  }

  // Generic building. local front = +z. Returns floor y.
  house(o) {
    const { x, z, k } = o;
    const w = o.w, d = o.d, H = o.h || 2.9, t = 0.2;
    const y = o.y ?? this.heightAt(x, z);
    this.setBase(x, y, z, k);
    const B = this.B;
    const fy = 0.25;
    // tiendas: ventanas encendidas de noche; casas: algunas sí, otras no (sin tocar el azar del mapa)
    const hsh = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
    this._winMat = o.sign ? M.glassShop : hsh < 0.4 ? M.glassHome : null;
    const mat = o.adobe ? M.adobe : M.stucco(o.color || '#e3d7bf');
    B.put(box(w + 0.4, 1.2, d + 0.4, 2), M.concrete, 0, fy - 0.6, 0);
    if (!o.enter) {
      this.solid(0, fy + H / 2, 0, w, H, d, mat, 3);
      const dx = o.doorX ?? (this.R() - 0.5) * (w - 3);
      B.put(box(1.0, 2.1, 0.08), o.doorMat || M.woodDark, dx, fy + 1.05, d / 2 + 0.03);
      B.put(box(1.2, 0.08, 0.5), M.concrete, dx, fy + 2.2, d / 2 + 0.25);
      const nW = Math.max(1, Math.floor((w - 2) / 3));
      for (let i = 0; i < nW; i++) {
        const wx = -w / 2 + ((i + 0.5) * w) / nW;
        if (Math.abs(wx - dx) > 1.3) this.window(wx, fy + 1.5, d / 2, 'z');
        this.window(wx, fy + 1.5, -d / 2, 'z');
      }
      if (d > 6) { this.window(w / 2, fy + 1.5, 0, 'x'); this.window(-w / 2, fy + 1.5, 0, 'x'); }
    } else {
      const op = o.open || { x: 0, w: 1.1, h: 2.15 };
      this.solid(0, fy + H / 2, -d / 2 + t / 2, w, H, t, mat, 3);
      this.solid(-w / 2 + t / 2, fy + H / 2, 0, t, H, d, mat, 3);
      this.solid(w / 2 - t / 2, fy + H / 2, 0, t, H, d, mat, 3);
      const a0 = -w / 2, a1 = op.x - op.w / 2, b0 = op.x + op.w / 2, b1 = w / 2;
      if (a1 - a0 > 0.05) this.solid((a0 + a1) / 2, fy + H / 2, d / 2 - t / 2, a1 - a0, H, t, mat, 3);
      if (b1 - b0 > 0.05) this.solid((b0 + b1) / 2, fy + H / 2, d / 2 - t / 2, b1 - b0, H, t, mat, 3);
      if (H - op.h > 0.05) this.solid(op.x, fy + op.h + (H - op.h) / 2, d / 2 - t / 2, op.w, H - op.h, t, mat, 3);
      B.put(box(w - 2 * t, 0.04, d - 2 * t, 1.5), o.floorMat || M.concrete, 0, fy + 0.02, 0);
      this.floorLocal(0, 0, w - 0.05, d - 0.05, fy + 0.04);
      // interior ceiling
      B.put(box(w - 2 * t, 0.05, d - 2 * t, 3), M.stucco('#efe9dc'), 0, fy + H - 0.03, 0);
      if (o.windows !== false) {
        if (op.w < w * 0.6) {
          const side = op.x > 0 ? -1 : 1;
          this.window(side * w * 0.28, fy + 1.5, d / 2, 'z');
        }
        this.window(w / 2, fy + 1.5, -d * 0.2, 'x');
        this.window(-w / 2, fy + 1.5, -d * 0.2, 'x');
      }
    }
    // roof
    const top = fy + H;
    if (o.roof === 'gable') {
      const rh = d * 0.28, sl = Math.hypot(d / 2 + 0.5, rh + 0.14), ang = Math.atan2(rh, d / 2);
      const rm = o.roofMat || M.tile;
      B.put(box(w + 0.6, 0.1, sl, 2), rm, 0, top + rh / 2, d / 4 + 0.02, ang, 0, 0);
      B.put(box(w + 0.6, 0.1, sl, 2), rm, 0, top + rh / 2, -d / 4 - 0.02, -ang, 0, 0);
      B.put(prism(d, rh, t), mat, w / 2 - t / 2, top, 0, 0, Math.PI / 2, 0);
      B.put(prism(d, rh, t), mat, -w / 2 + t / 2, top, 0, 0, Math.PI / 2, 0);
      B.put(cyl(0.09, 0.09, w + 0.6, 6), rm, 0, top + rh + 0.05, 0, 0, 0, Math.PI / 2);
    } else if (o.roof === 'shed') {
      const rise = 0.7, sl = Math.hypot(d + 0.8, rise), ang = Math.atan2(rise, d);
      B.put(box(w + 0.5, 0.05, sl, 2), o.roofMat || M.lamina, 0, top + rise / 2, 0, -ang, 0, 0);
    } else {
      B.put(box(w + 0.3, 0.22, d + 0.3, 2), M.stucco(o.color || '#e3d7bf'), 0, top + 0.11, 0);
      const ph = 0.45;
      B.put(box(w + 0.3, ph, 0.15, 2), mat, 0, top + 0.22 + ph / 2, d / 2 + 0.075);
      B.put(box(w + 0.3, ph, 0.15, 2), mat, 0, top + 0.22 + ph / 2, -d / 2 - 0.075);
      B.put(box(0.15, ph, d, 2), mat, w / 2 + 0.075, top + 0.22 + ph / 2, 0);
      B.put(box(0.15, ph, d, 2), mat, -w / 2 - 0.075, top + 0.22 + ph / 2, 0);
      if (o.tinaco ?? this.R() < 0.7) {
        const tx = (this.R() - 0.5) * (w - 2), tz = (this.R() - 0.5) * (d - 2);
        B.put(cyl(0.55, 0.6, 1.2, 14), M.tank, tx, top + 0.22 + 0.6, tz);
        B.put(cyl(0.3, 0.3, 0.1, 10), M.tank, tx, top + 0.22 + 1.25, tz);
      }
      if (this.R() < 0.35) {
        for (let i = 0; i < 4; i++) B.put(cyl(0.012, 0.012, 1.2, 4), M.ironRust, (i % 2 ? 1 : -1) * (w / 2 - 0.1), top + 0.8, (i < 2 ? 1 : -1) * (d / 2 - 0.1));
      }
    }
    this._winMat = null;
    if (o.sign && o.enter) {
      // luz que sale por la puerta y charco de luz en la banqueta
      const op = o.open || { x: 0, w: 1.1, h: 2.15 };
      B.put(new THREE.PlaneGeometry(op.w - 0.1, op.h - 0.1), M.doorGlow, op.x, fy + op.h / 2, d / 2 - 0.35);
      const gp = B.pt(op.x, fy, d / 2 + 2.2);
      this.pools.push({ x: gp.x, z: gp.z, r: Math.max(3.5, op.w * 1.3), maxY: gp.y + 0.6, k: 0.8 });
    }
    if (o.sign) {
      const s = o.sign;
      this.sign(o.open ? o.open.x : 0, fy + H + (o.roof === 'flat' || !o.roof ? 0.45 : -0.45), d / 2 + 0.12, Math.min(w - 0.6, s.w || 6), s.h || 1.0, s.text, s.bg, s.fg);
    }
    this.claim(x, z, k % 2 ? d : w, k % 2 ? w : d);
    return y + fy;
  }

  // ---------------- planning ----------------
  planPlaces() {
    // fixed places
    this.addZone(300, -80, 190, 90).dirt = 0;
    this.zHome = this.addZone(-760, 705, 40, 30); this.zHome.dirt = 0.5;
    this.zLena = this.addZone(842, -728, 32, 25); this.zLena.dirt = 0.7;
    this.zPlanta = this.addZone(82, 790, 32, 25); this.zPlanta.dirt = 0.5;
    this.zDock = this.addZone(505, 548, 14, 12); this.zDock.dirt = 0.4;
    const gas = this.alongRoad('Carretera Federal 45', 560, -232, 22);
    this.gas = gas;
    this.zGas = this.addZone(gas.x, gas.z, 24, 20); this.zGas.dirt = 0.2;
    const bus = this.alongRoad('Carretera Federal 45', -812, 330, 9);
    this.busHome = bus;
    // ranchos
    const cand = [];
    const add = (road, x, z, off) => cand.push({ road, x, z, off });
    add('Carretera Federal 45', -900, -220, 34); add('Carretera Federal 45', -560, -350, 32); add('Carretera Federal 45', -200, -360, 34);
    add('Carretera Federal 45', 120, -230, 34); add('Carretera Federal 45', 780, -350, 34); add('Carretera Federal 45', 1000, 100, 32);
    add('Carretera Federal 45', 880, 340, 34); add('Carretera Federal 45', 640, 400, 30); add('Carretera Federal 45', 250, 380, 34);
    add('Carretera Federal 45', -30, 480, 32); add('Carretera Federal 45', -330, 450, 34); add('Carretera Federal 45', -650, 420, 34);
    add('Carretera Federal 45', -1000, -20, 30); add('Camino a la casa', -840, 500, 30); add('Camino al aserradero', 920, -520, 30);
    add('Camino a la planta', 60, 600, 28);
    // El Ocotal village houses (tighter)
    const oc = [[-395, -500], [-420, -580], [-440, -630], [-470, -670], [-500, -715], [-540, -750], [-575, -780], [-430, -610]];
    oc.forEach(([x, z], i) => add('Camino a El Ocotal', x + (i % 2 ? 30 : -30), z, 15));
    this.ranchPlan = [];
    let ni = 0;
    for (const c of cand) {
      const p = this.alongRoad(c.road, c.x, c.z, c.off);
      const w = 9, d = 8;
      const fw = p.k % 2 ? d : w, fd = p.k % 2 ? w : d;
      if (!this.isFree(p.x, p.z, fw + 6, fd + 10, 4, 4)) continue;
      if (this.zones.some((zn) => Math.hypot(zn.x - p.x, zn.z - p.z) < zn.r + 25)) continue;
      const zn = this.addZone(p.x, p.z, 16, 18); zn.dirt = 0.45;
      this.claim(p.x, p.z, fw + 6, fd + 10);
      const village = c.road === 'Camino a El Ocotal';
      this.ranchPlan.push({ ...p, w, d, village, name: village ? 'El Ocotal' : 'Rancho ' + RANCHOS[ni % RANCHOS.length], family: FAMILIES[ni % FAMILIES.length] });
      ni++;
    }
    // temazcal de Doña Remedios, a la orilla del camino a El Ocotal (el primer lugar libre)
    this.temazcalSpot = null;
    for (const [x, z] of [[-430, -650], [-478, -628], [-462, -690], [-505, -705], [-415, -578], [-447, -568], [-540, -735]]) {
      if (this.temazcalSpot) break;
      for (const off of [22, 28, 34]) {
        const p = this.alongRoad('Camino a El Ocotal', x, z, off);
        if (!this.isFree(p.x, p.z, 12, 12, 3, 4)) continue;
        if (this.zones.some((zn) => Math.hypot(zn.x - p.x, zn.z - p.z) < zn.r + 16)) continue;
        this.claim(p.x, p.z, 12, 12);
        this.temazcalSpot = { ...p, zone: this.addZone(p.x, p.z, 9, 14) };
        this.temazcalSpot.zone.dirt = 0.5;
        break;
      }
    }
    this.footprints = [];
  }

  buildPlaces() {
    this.buildTown();
    this.buildHome();
    this.buildGas();
    this.buildLena();
    this.buildPlanta();
    this.buildDock();
    this.buildRanchos();
    this.buildTemazcal();
    this.buildBusStops();
    // al final y sin usar el azar del mapa (así no cambia nada de lo que ya existía)
    this.buildBusShed();
    this.buildCorralon();
    (this.farChunks || (this.farChunks = [])).push(...this.B.build(this.group, true, true, 300));
  }

  // ---------------- TOWN ----------------
  buildTown() {
    const B = this.B;
    const y = this.zones[0].h;
    this.townY = y;
    this.places.push({ name: 'San Isidro del Monte', x: 300, z: -80, kind: 'town' });
    // sidewalks
    const vx = [260, 340], hz = [-120, -40, 40];
    const swy = y + 0.07;
    const sideMat = M.concrete;
    for (const sx of vx) {
      const brk = [-200, ...hz, 60];
      for (let i = 0; i < brk.length - 1; i++) {
        const z0 = brk[i] + (i ? 5 : 0), z1 = brk[i + 1] - (i < brk.length - 2 ? 5 : 0);
        for (const s of [-1, 1]) { this.setBase(sx + s * 4, swy, (z0 + z1) / 2, 0); B.put(box(2, 0.2, z1 - z0, 2), sideMat, 0, 0, 0); }
      }
    }
    for (const sz of hz) {
      const brk = [170, ...vx, 430];
      for (let i = 0; i < brk.length - 1; i++) {
        const x0 = brk[i] + (i ? 5 : 0), x1 = brk[i + 1] - (i < brk.length - 2 ? 5 : 0);
        for (const s of [-1, 1]) { this.setBase((x0 + x1) / 2, swy, sz + s * 4, 0); B.put(box(x1 - x0, 0.2, 2, 2), sideMat, 0, 0, 0); }
      }
    }
    // plaza
    this.setBase(300, y, -80, 0);
    B.put(box(70, 0.3, 70, 3), M.stone, 0, 0.05, 0);
    this.floorLocal(0, 0, 70, 70, 0.2);
    // kiosco
    B.put(cyl(6, 6.3, 0.45, 16, 2), M.stone, 0, 0.42, 0);
    this.floorLocal(0, 0, 8, 8, 0.65);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      B.put(cyl(0.13, 0.15, 3.2, 8), M.white, Math.cos(a) * 5.4, 2.25, Math.sin(a) * 5.4);
      this.addCircle(300 + Math.cos(a) * 5.4, -80 + Math.sin(a) * 5.4, 0.2);
      B.put(box(4.0, 0.5, 0.06), M.iron, Math.cos(a + 0.39) * 5.5, 0.95, Math.sin(a + 0.39) * 5.6, 0, -a - 0.39 + Math.PI / 2, 0);
    }
    B.put(new THREE.ConeGeometry(7, 2.6, 8), M.redPaint, 0, 5.15, 0, 0, Math.PI / 8, 0);
    B.put(new THREE.SphereGeometry(0.4, 10, 8), M.metal, 0, 6.6, 0);
    // benches, trees, lamps
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26, r = 20;
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
      B.put(box(2, 0.08, 0.5, 1), M.wood, bx, 0.65, bz, 0, -a, 0);
      B.put(box(2, 0.5, 0.06, 1), M.wood, bx + Math.cos(a) * 0.25, 0.95, bz + Math.sin(a) * 0.25, 0, -a + Math.PI / 2 + Math.PI / 2, 0);
      B.put(box(0.1, 0.45, 0.45), M.iron, bx, 0.4, bz, 0, -a, 0);
      this.treeExtra.push({ t: 'laurel', x: 300 + Math.cos(a + 0.26) * 27, z: -80 + Math.sin(a + 0.26) * 27, s: 7 + this.R() * 2 });
      if (i % 3 === 0) {
        const lx = Math.cos(a + 0.13) * 14, lz = Math.sin(a + 0.13) * 14;
        B.put(cyl(0.06, 0.08, 3.6, 6), M.iron, lx, 1.8, lz);
        this.lamp(lx, 3.7, lz);
      }
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      this.treeExtra.push({ t: 'laurel', x: 300 + Math.cos(a) * 12, z: -80 + Math.sin(a) * 12, s: 8 });
    }
    // tablero de anuncios: fletes y trabajo de campo
    for (const sx of [-1.3, 1.3]) B.put(cyl(0.05, 0.05, 2.2, 6), M.woodDark, -8 + sx, 1.1, 31);
    B.put(box(2.6, 1.3, 0.06), M.woodDark, -8, 1.55, 31);
    B.put(box(2.4, 1.1, 0.02), M.cardboard, -8, 1.55, 31.04);
    for (let i = 0; i < 6; i++) B.put(box(0.42, 0.32, 0.01), M.white, -8.85 + (i % 3) * 0.85, 1.75 - Math.floor(i / 3) * 0.45, 31.06, 0, 0, (i % 2 - 0.5) * 0.1);
    this.sign(-8, 2.45, 31.05, 1.8, 0.35, 'AVISOS', '#5a3a1e', '#f2d48a');
    this.hit(-8, 1.5, 31.3, 2.6, 1.6, 0.6, 'board', 'Tablero de avisos (fletes y trabajo de campo)');
    this.places.push({ name: 'Tablero de avisos', x: 292, z: -49, kind: 'job' });
    this.spot('plaza', 0, 0.2, 14);
    this.spot('busTown', 33, 0.2, 30);
    // bus stop at plaza
    B.put(box(3, 0.08, 1.4), M.lamina, 31, 2.5, 33);
    B.put(cyl(0.05, 0.05, 2.5, 6), M.iron, 29.6, 1.25, 33.6); B.put(cyl(0.05, 0.05, 2.5, 6), M.iron, 32.4, 1.25, 33.6);
    B.put(box(2.6, 0.08, 0.5), M.wood, 31, 0.65, 33.4);
    this.hit(31, 1.2, 33, 3, 2.4, 1.6, 'bus', 'Parada del camión: viajar a la casa ($15)', { to: 'home' });
    this.sign(31, 2.75, 32.3, 1.6, 0.4, 'PARADA', '#1d4a8a', '#ffffff');

    // walk nodes in plaza and sidewalks
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; this.walkNodes.push({ x: 300 + Math.cos(a) * 24, z: -80 + Math.sin(a) * 24 }); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; this.walkNodes.push({ x: 300 + Math.cos(a) * 9, z: -80 + Math.sin(a) * 9 }); }
    for (const sx of vx) for (let zz = -110; zz <= 50; zz += 20) { this.walkNodes.push({ x: sx - 4, z: zz }); this.walkNodes.push({ x: sx + 4, z: zz }); }
    for (const sz of hz) for (let xx = 180; xx <= 420; xx += 20) { this.walkNodes.push({ x: xx, z: sz - 4 }); this.walkNodes.push({ x: xx, z: sz + 4 }); }

    // church north of plaza
    {
      const cx = 300, cz = -152;
      this.setBase(cx, y, cz, 0);
      const cm = M.stucco('#e8d6a8');
      B.put(box(13, 1, 25, 2), M.concrete, 0, -0.25, 0);
      this.solid(0, 5, 0, 12, 10, 24, cm, 3);
      B.put(prism(12.4, 4, 24.4), M.tile, 0, 10, 0, 0, 0, 0);
      // facade
      this.solid(0, 7, 12.2, 13, 14, 0.6, cm, 3);
      B.put(box(2.6, 4.2, 0.1), M.woodDark, 0, 2.1, 12.55);
      B.put(new THREE.CircleGeometry(1.3, 20, 0, Math.PI), M.woodDark, 0, 4.2, 12.56);
      B.put(new THREE.CircleGeometry(1.1, 20), M.glass, 0, 9.5, 12.56);
      // towers
      for (const s of [-1, 1]) {
        this.solid(s * 5.5, 9, 11, 3.2, 18, 3.2, cm, 3);
        B.put(box(3.4, 0.3, 3.4), M.stone, s * 5.5, 18.1, 11);
        B.put(box(2.4, 3, 2.4, 2), cm, s * 5.5, 19.7, 11);
        B.put(box(1.0, 1.6, 2.5), M.glass, s * 5.5, 19.8, 11);
        B.put(new THREE.SphereGeometry(1.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.tile, s * 5.5, 21.2, 11);
        B.put(box(0.12, 1.2, 0.12), M.iron, s * 5.5, 23.1, 11); B.put(box(0.7, 0.12, 0.12), M.iron, s * 5.5, 23.3, 11);
      }
      // atrium
      B.put(box(20, 0.25, 14, 3), M.stone, 0, 0.1, 19);
      this.floorLocal(0, 19, 20, 14, 0.22);
      this.claim(cx, cz + 4, 22, 36);
      this.places.push({ name: 'Parroquia de San Isidro', x: cx, z: cz, kind: 'poi' });
    }

    // Tienda de abarrotes (west of plaza, faces +x)
    {
      const x = 240, z = -80;
      const fy = this.house({ x, z, k: 1, w: 12, d: 10, h: 3.3, color: '#d8b26a', enter: true, open: { x: -1, w: 3.2, h: 2.6 }, roof: 'flat', tinaco: true, sign: { text: 'ABARROTES LA ESPERANZA', bg: '#c22e2a', fg: '#fff6e0', w: 9, h: 1.1 }, floorMat: M.stone, y });
      const lf = fy - y;
      // counter, shelves (local)
      this.solid(2.6, lf + 0.5, 1.2, 0.7, 1.0, 4.5, M.wood, 1);
      this.surfLocal(2.6, 1.2, 0.7, 4.5, lf + 1.0);
      for (const sz of [-3.5, -1.0]) {
        this.solid(-2.5, lf + 1.0, sz, 5, 2.0, 0.5, M.woodDark, 1);
        for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) {
          const col = WALL_COLORS[(r * 3 + c) % WALL_COLORS.length];
          B.put(box(0.32, 0.3, 0.3), M.stucco(col), -4.7 + c * 0.47, lf + 0.35 + r * 0.48, sz + 0.12);
        }
      }
      B.put(box(1.0, 1.9, 0.8), M.white, 4.8, lf + 0.95, -3.8);
      B.put(box(0.9, 1.6, 0.05), M.glassClear, 4.8, lf + 1.0, -3.38);
      this.npc(4.0, 1.2, -Math.PI / 2, 'tendero', 'Doña Lupe', lf);
      this.hit(2.6, lf + 1.2, 1.2, 1.0, 1.0, 4.5, 'shop', 'Comprar en la tienda', { shop: 'tienda' });
      this.spot('tienda', 1.6, lf + 0.05, 1.2);
      this.lamp(0, lf + 3.1, 0);
      this.places.push({ name: 'Abarrotes La Esperanza', x, z, kind: 'shop' });
    }
    // Refaccionaria (east of plaza, faces -x)
    {
      const x = 362, z = -80;
      const fy = this.house({ x, z, k: 3, w: 12, d: 11, h: 3.4, color: '#7f9cc4', enter: true, open: { x: 1, w: 3.2, h: 2.6 }, roof: 'flat', tinaco: true, sign: { text: 'REFACCIONES EL PISTÓN', bg: '#16305e', fg: '#ffd23a', w: 9, h: 1.1 }, y });
      const lf = fy - y;
      this.solid(-2.4, lf + 0.5, 1.5, 0.7, 1.0, 4.5, M.metalDark, 1);
      this.surfLocal(-2.4, 1.5, 0.7, 4.5, lf + 1.0);
      for (const sz of [-4.2, -2.4]) {
        this.solid(1.5, lf + 1.2, sz, 7, 2.4, 0.6, M.metalDark, 1);
        for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) B.put(box(0.38, 0.32, 0.4), r % 2 ? M.cardboard : M.redPaint, -1.6 + c * 0.53, lf + 0.3 + r * 0.58, sz + 0.05);
      }
      for (let i = 0; i < 5; i++) B.put(cyl(0.36, 0.36, 0.25, 16), M.rubber, 4.9, lf + 0.15 + i * 0.26, 2.5, 0, 0, 0);
      this.npc(-3.4, 1.5, Math.PI / 2, 'refacciones', 'Don Ramiro', lf);
      this.hit(-2.4, lf + 1.2, 1.5, 1.0, 1.0, 4.5, 'shop', 'Comprar refacciones', { shop: 'refacciones' });
      this.spot('refacciones', -1.4, lf + 0.05, 1.5);
      this.lamp(0, lf + 3.2, 0);
      this.places.push({ name: 'Refacciones El Pistón', x, z, kind: 'shop' });
    }
    // Paquetería (south of plaza, faces -z)
    {
      const x = 300, z = -18;
      const fy = this.house({ x, z, k: 2, w: 12, d: 10, h: 3.3, color: '#e0c35a', enter: true, open: { x: 0, w: 2.4, h: 2.5 }, roof: 'flat', tinaco: false, sign: { text: 'ENVÍOS DEL VALLE · PAQUETERÍA', bg: '#f2e8cf', fg: '#7a1f12', w: 10, h: 1.0 }, y });
      const lf = fy - y;
      this.solid(0, lf + 0.5, 0.5, 6, 1.0, 0.7, M.wood, 1);
      this.surfLocal(0, 0.5, 6, 0.7, lf + 1.0);
      for (let i = 0; i < 18; i++) B.put(box(0.5 + (i % 3) * 0.15, 0.4, 0.45), M.cardboard, -5 + (i % 6) * 1.1, lf + 0.2 + Math.floor(i / 6) * 0.42, -4.2);
      this.npc(0, -0.6, 0, 'paqueteria', 'Lic. Sofía', lf);
      this.hit(0, lf + 1.2, 0.5, 6, 1.0, 1.0, 'paqueteria', 'Hablar en la paquetería');
      this.spot('paqueteria', 0, lf + 0.05, 2.0);
      this.lamp(0, lf + 3.1, 0);
      this.places.push({ name: 'Paquetería Envíos del Valle', x, z, kind: 'job' });
    }
    // Taller mecánico (SW block, faces -z toward Calle Allende)
    {
      const x = 212, z = -10;
      const fy = this.house({ x, z, k: 2, w: 16, d: 14, h: 4.2, color: '#efe8d8', enter: true, open: { x: 0, w: 9, h: 3.8 }, roof: 'flat', tinaco: true, windows: false, sign: { text: 'TALLER MECÁNICO HERMANOS RÍOS', bg: '#1d1d1d', fg: '#f2c230', w: 12, h: 1.2 }, y });
      const lf = fy - y;
      B.put(box(15.5, 0.01, 13.5, 3), M.oil, 0, lf + 0.05, 0);
      this.solid(-5, lf + 0.48, -6.2, 5, 0.96, 0.8, M.metalDark, 1);
      this.surfLocal(-5, -6.2, 5, 0.8, lf + 0.96);
      // estante abierto con huecos cuadrados (8 columnas x 4 niveles) para ver las piezas
      {
        const sx = 5, sz = -6.3, W = 5, D = 0.6, Hs = 2.4, cols = 8, levels = [0.06, 0.64, 1.22, 1.8, 2.38];
        B.put(box(W, Hs, 0.03), M.metalDark, sx, lf + Hs / 2, sz - D / 2 + 0.015);
        for (const ly of levels) {
          B.put(box(W, 0.04, D), M.metalDark, sx, lf + ly, sz);
          if (ly < 2.3) this.surfLocal(sx, sz, W - 0.1, D - 0.06, lf + ly + 0.02);
        }
        for (let c = 0; c <= cols; c++) B.put(box(0.035, Hs, D), M.metalDark, sx - W / 2 + (W * c) / cols, lf + Hs / 2, sz);
        this.colLocal(sx, lf + Hs / 2, sz, W, Hs, D);
      }
      for (let i = 0; i < 8; i++) B.put(cyl(0.33, 0.33, 0.22, 14), M.rubber, 7.2, lf + 0.12 + i * 0.23, 3);
      this.npc(-6.5, -3.5, 0.8, 'taller', 'Beto Ríos', lf);
      this.hit(-6.5, lf + 1.0, -3.5, 1, 2, 1, 'taller', 'Hablar con Beto (trabajos de taller)');
      this.spot('tallerBay', 0, lf + 0.05, 0.5);
      this.spot('tallerShelf', 5, lf + 1.24, -6.25);
      this.spot('tallerBench', -5, lf + 0.96, -6.2);
      this.lamp(-3, lf + 4.0, 0); this.lamp(3, lf + 4.0, 0);
      this.places.push({ name: 'Taller Hermanos Ríos', x, z, kind: 'job' });
    }
    // Fill houses along streets
    const fills = [];
    for (const sx of vx) for (const s of [-1, 1]) for (let zz = -190; zz <= 55; zz += 14) fills.push({ x: sx + s * 12, z: zz, k: s < 0 ? 1 : 3 });
    for (const sz of hz) for (const s of [-1, 1]) for (let xx = 180; xx <= 425; xx += 14) fills.push({ x: xx, z: sz + s * 12, k: s < 0 ? 0 : 2 });
    for (let xx = 180; xx <= 425; xx += 14) fills.push({ x: xx, z: 52, k: 2 });
    for (const f of fills) {
      const w = 9 + Math.floor(this.R() * 4), d = 9 + Math.floor(this.R() * 3);
      const fw = f.k % 2 ? d : w, fd = f.k % 2 ? w : d;
      if (Math.abs(f.x - 300) < 42 && Math.abs(f.z + 80) < 42) continue;
      if (!this.isFree(f.x, f.z, fw, fd, 1.2, 2.6)) continue;
      const two = this.R() < 0.25;
      this.house({ x: f.x, z: f.z, k: f.k, w, d, h: two ? 5.6 : 2.9, color: WALL_COLORS[Math.floor(this.R() * WALL_COLORS.length)], roof: this.R() < 0.2 ? 'gable' : 'flat', y });
    }
    // street lamps
    for (const sx of vx) for (let zz = -170; zz <= 50; zz += 30) {
      this.setBase(sx + 5.2, y, zz, 0);
      B.put(cyl(0.07, 0.1, 5, 6), M.iron, 0, 2.5, 0);
      B.put(box(1.2, 0.08, 0.08), M.iron, -0.6, 5, 0);
      this.lamp(-1.2, 4.9, 0);
      this.addCircle(sx + 5.2, zz, 0.15);
    }
    // town entrance sign on highway
    this.setBase(180, this.heightAt(180, -238), -238, 0);
    B.put(cyl(0.06, 0.06, 2.6, 6), M.iron, -1.6, 1.3, 0); B.put(cyl(0.06, 0.06, 2.6, 6), M.iron, 1.6, 1.3, 0);
    this.sign(0, 2.6, 0.05, 4, 1, 'SAN ISIDRO DEL MONTE', '#1f5a3a', '#ffffff');
  }

  // ---------------- HOME ----------------
  buildHome() {
    const B = this.B;
    const y = this.zHome.h;
    this.homeY = y;
    this.places.push({ name: 'Casa del abuelo (tu casa)', x: -762, z: 706, kind: 'home' });
    // House: center (-768,706) facing -z (k=2): local +x -> world -x
    {
      const fy = this.house({ x: -768, z: 706, k: 2, w: 11, d: 8, h: 2.9, adobe: true, enter: true, open: { x: 2.5, w: 1.1, h: 2.15 }, roof: 'gable', floorMat: M.wood, y });
      const lf = fy - y;
      const wm = M.stucco('#e8dcc4');
      // bathroom partitions
      this.solid(-4.7, lf + 1.4, -1.2, 1.6, 2.8, 0.12, wm, 3);
      this.solid(-3.0, lf + 1.4, -2.6, 0.12, 2.8, 2.8, wm, 3);
      B.put(box(0.45, 0.42, 0.6), M.white, -5.0, lf + 0.21, -3.3);
      B.put(box(0.5, 0.35, 0.2), M.white, -5.0, lf + 0.65, -3.65);
      B.put(box(0.9, 0.05, 0.9), M.white, -3.6, lf + 0.03, -3.4);
      B.put(cyl(0.02, 0.02, 0.3, 6), M.metal, -3.6, lf + 2.1, -3.85);
      this.hit(-3.6, lf + 1.2, -3.4, 0.9, 2, 0.9, 'shower', 'Bañarse');
      this.hit(-5.0, lf + 0.5, -3.3, 0.6, 1.0, 0.8, 'toilet', 'Usar el baño');
      // bed
      this.solid(4.3, lf + 0.25, -2.9, 1.6, 0.5, 2.1, M.woodDark, 1);
      B.put(box(1.5, 0.2, 2.0), M.mattress, 4.3, lf + 0.6, -2.9);
      B.put(box(1.5, 0.08, 1.4), M.fabricBlue, 4.3, lf + 0.73, -2.6);
      B.put(box(0.6, 0.12, 0.35), M.white, 4.3, lf + 0.75, -3.65);
      B.put(box(1.7, 0.9, 0.08), M.woodDark, 4.3, lf + 0.75, -3.95);
      this.hit(4.3, lf + 0.7, -2.9, 1.6, 0.6, 2.1, 'sleep', 'Dormir');
      // dresser with keys
      this.solid(5.1, lf + 0.45, 0.2, 0.5, 0.9, 1.2, M.wood, 1);
      this.surfLocal(5.1, 0.2, 0.5, 1.2, lf + 0.9);
      this.hit(5.1, lf + 0.5, 0.2, 0.6, 0.9, 1.3, 'dresser', 'Buscar en el cajón');
      // kitchen
      B.put(box(0.75, 1.8, 0.7), M.white, -5.0, lf + 0.9, 1.4);
      B.put(box(0.03, 0.4, 0.03), M.metal, -4.6, lf + 1.2, 1.2);
      this.colLocal(-5.0, lf + 0.9, 1.4, 0.75, 1.8, 0.7);
      this.hit(-5.0, lf + 1, 1.4, 0.8, 1.8, 0.8, 'fridge', 'Refrigerador (guardar o ver la despensa)');
      this.solid(-5.0, lf + 0.45, 2.6, 0.7, 0.9, 1.4, M.white, 1);
      for (let i = 0; i < 4; i++) B.put(cyl(0.1, 0.1, 0.02, 10), M.iron, -5.15 + (i % 2) * 0.3, lf + 0.91, 2.3 + Math.floor(i / 2) * 0.45);
      this.surfLocal(-5.0, 2.6, 0.7, 1.4, lf + 0.9);
      B.put(box(0.06, 0.12, 0.5), M.metal, -4.62, lf + 0.7, 2.45);
      this.hit(-5.0, lf + 1.0, 2.45, 0.8, 0.5, 0.8, 'stove', 'Estufa (cocinar)');
      this.spot('stoveTop', -4.95, lf + 0.9, 3.05);
      // cilindro de gas afuera de la cocina
      B.put(cyl(0.18, 0.18, 0.95, 12), M.redPaint, -5.92, 0.47, 2.6);
      this.solid(-2.6, lf + 0.38, 2.0, 1.4, 0.06, 0.9, M.wood, 1);
      for (const s of [-1, 1]) for (const t of [-1, 1]) B.put(box(0.05, 0.75, 0.05), M.wood, -2.6 + s * 0.62, lf + 0.38, 2.0 + t * 0.38);
      B.put(box(1.4, 0.05, 0.9), M.wood, -2.6, lf + 0.77, 2.0);
      this.surfLocal(-2.6, 2.0, 1.4, 0.9, lf + 0.8);
      for (const s of [-1, 1]) { B.put(box(0.42, 0.04, 0.42), M.wood, -2.6 + s * 0.95, lf + 0.45, 2.0); B.put(box(0.42, 0.5, 0.04), M.wood, -2.6 + s * 1.15, lf + 0.7, 2.0, 0, Math.PI / 2, 0); }
      // sofa
      this.solid(0, lf + 0.25, -3.4, 2.2, 0.5, 0.8, M.fabric, 1);
      B.put(box(2.2, 0.5, 0.2), M.fabric, 0, lf + 0.7, -3.75);
      // phone on wall (right wall local +x)
      B.put(box(0.06, 0.25, 0.18), M.blackPlastic, 5.35, lf + 1.5, 2.2);
      B.put(box(0.3, 0.4, 0.02), M.cardboard, 5.37, lf + 1.5, 1.6, 0, Math.PI / 2, 0);
      this.hit(5.3, lf + 1.5, 2.0, 0.3, 0.6, 0.8, 'phone', 'Teléfono: pedir refacciones por catálogo');
      // radio
      B.put(box(0.4, 0.22, 0.15), M.woodDark, 5.1, lf + 1.02, -0.1);
      this.homeLamp('house', 0, lf + 2.75, 0);
      this.lights.push({ p: this.B.pt(0, lf + 2.5, 0), key: 'house' });
      // foco del porche, junto a la puerta (por fuera)
      this.homeLamp('porch', 1.55, lf + 2.2, 4.2, { fixture: 'wall', dz: 1, out: true, oz: 0, r: 5, pool: [2.5, 5.6], dist: 16 });
      // apagadores por dentro, junto a la puerta: casa, porche y faros del patio
      this.lightSwitch('house', 'Apagador: foco de la casa', 3.4, lf + 1.25, 3.79, -1);
      this.lightSwitch('porch', 'Apagador: foco del porche', 3.58, lf + 1.25, 3.79, -1);
      this.lightSwitch('yard', 'Apagador: faros del patio', 3.76, lf + 1.25, 3.79, -1);
      this.spot('homeInside', 1.0, lf + 0.05, 1.5);
      this.spot('table', -2.6, lf + 0.8, 2.0);
      this.spot('dresserTop', 5.1, lf + 0.9, 0.2);
      this.spot('porch', 2.5, lf - 0.2, 5.4);
      this.spot('playerStart', 3.0, lf + 0.05, -1.0);
      B.put(box(3, 0.15, 1.6, 2), M.concrete, 2.5, lf - 0.15, 4.8);
      // porch posts and awning
      B.put(box(4, 0.06, 1.8), M.tile, 2.5, lf + 2.6, 4.9, 0.15, 0, 0);
      for (const s of [-1, 1]) B.put(cyl(0.07, 0.07, 2.6, 6), M.wood, 2.5 + s * 1.8, lf + 1.3, 5.6);
    }
    // Garage: center (-746,700) facing -z
    {
      const fy = this.house({ x: -746, z: 700, k: 2, w: 7.2, d: 9, h: 3.2, color: '#d9cdb5', enter: true, open: { x: 0, w: 4.8, h: 2.9 }, roof: 'shed', windows: false, y });
      const lf = fy - y;
      B.put(box(6.6, 0.01, 8.4, 3), M.oil, 0, lf + 0.05, 0.3);
      // workbench along back wall
      this.solid(0, lf + 0.47, -3.95, 4.0, 0.94, 0.75, M.wood, 1);
      this.surfLocal(0, -3.95, 4.0, 0.75, lf + 0.94);
      B.put(box(4.0, 1.2, 0.04), M.wood, 0, lf + 1.6, -4.3);
      // tools on pegboard
      for (let i = 0; i < 9; i++) B.put(box(0.04, 0.25 + (i % 3) * 0.08, 0.02), M.metal, -1.6 + i * 0.4, lf + 1.6, -4.26);
      // toolbox
      B.put(box(0.6, 0.3, 0.3), M.redPaint, 1.5, lf + 1.09, -3.95);
      this.hit(1.5, lf + 1.1, -3.95, 0.7, 0.4, 0.4, 'toolbox', 'Caja de herramientas');
      // battery charger
      B.put(box(0.3, 0.2, 0.25), M.yellow, -1.6, lf + 1.04, -3.95);
      this.spot('charger', -1.15, lf + 0.94, -3.9);
      this.hit(-1.6, lf + 1.04, -3.95, 0.35, 0.3, 0.3, 'charger', 'Cargador de baterías');
      // manual
      B.put(box(0.3, 0.03, 0.22), M.blue, 0.4, lf + 0.96, -3.8);
      this.hit(0.4, lf + 1.0, -3.8, 0.35, 0.1, 0.3, 'manual', 'Leer manual de reparación');
      // shelves on left wall (local -x)
      for (let r = 0; r < 3; r++) {
        B.put(box(0.55, 0.04, 3), M.metalDark, -3.25, lf + 0.4 + r * 0.7, -1.5);
        this.surfLocal(-3.25, -1.5, 0.55, 3, lf + 0.42 + r * 0.7);
      }
      for (const s of [-1, 1]) for (const t of [-1, 1]) B.put(box(0.04, 2.0, 0.04), M.metalDark, -3.25 + s * 0.25, lf + 1.0, -1.5 + t * 1.48);
      this.colLocal(-3.25, lf + 1, -1.5, 0.6, 2, 3);
      this.homeLamp('garage', 0, lf + 3.0, 0);
      this.lights.push({ p: this.B.pt(0, lf + 2.8, 0), key: 'garage' });
      // foco de afuera, arriba del portón
      this.homeLamp('garageOut', 0, lf + 3.0, 4.66, { fixture: 'wall', dz: 1, out: true, r: 6, pool: [0, 7.5], dist: 18 });
      // apagadores por dentro, junto al portón
      this.lightSwitch('garage', 'Apagador: foco de la cochera', 2.85, lf + 1.3, 4.29, -1);
      this.lightSwitch('garageOut', 'Apagador: foco de afuera de la cochera', 3.05, lf + 1.3, 4.29, -1);
      this.spot('truckStart', 0, lf + 0.02, 0.4);
      this.spot('bench', 0, lf + 0.94, -3.95);
      this.spot('shelf0', -3.25, lf + 0.42, -1.5);
      this.spot('shelf1', -3.25, lf + 1.12, -1.5);
      this.spot('shelf2', -3.25, lf + 1.82, -1.5);
      this.spot('garageFloorR', 2.8, lf + 0.04, -2.5);
      this.spot('garageFloorL', -2.6, lf + 0.04, 2.8);
      this.garageFloorY = fy;
    }
    // yard
    this.setBase(-760, y, 706, 0);
    // dos faros en postes frente a la casa, apuntando al patio
    for (const [px, pz, ry] of [[-16, -13, 0.55], [1, -14, -0.35]]) {
      B.put(cyl(0.09, 0.11, 4.8, 7), M.wood, px, 2.4, pz);
      B.put(box(0.08, 0.08, 0.6), M.iron, px, 4.55, pz + 0.25, 0, ry, 0);
      this.homeLamp('yard', px + Math.sin(ry) * 0.5, 4.5, pz + Math.cos(ry) * 0.5, { fixture: 'flood', ry, tilt: 0.5, out: true, r: 10, pool: [px + Math.sin(ry) * 7, pz + Math.cos(ry) * 7], dist: 30 });
      this.addCircle(-760 + px, 706 + pz, 0.15);
    }
    // woodpile west of house: world (-784,698)
    for (let i = 0; i < 18; i++) {
      const lx = -24 + (i % 6) * 0.42, ly = 0.2 + Math.floor(i / 6) * 0.36, lz = -8 + ((i * 7) % 3) * 0.05;
      B.put(cyl(0.18, 0.2, 1.6, 9, 1), M.bark, lx, ly, lz, Math.PI / 2, 0, 0);
    }
    this.colLocal(-23, 0.6, -8, 2.8, 1.2, 1.8);
    this.hit(-23, 0.6, -8, 2.8, 1.2, 1.8, 'logpile', 'Tomar un tronco');
    this.spot('logs', -23, 0, -6.5);
    B.put(cyl(0.32, 0.36, 0.55, 12, 1), M.bark, -20, 0.27, -5.5);
    this.spot('chop', -20, 0.55, -5.5);
    this.addCircle(-780, 700.5, 0.35);
    // fosa septica behind house
    B.put(cyl(0.45, 0.45, 0.12, 14), M.concrete, -8, 0.06, 11.5);
    this.spot('homeFosa', -8, 0.12, 11.5);
    // mailbox near road end
    B.put(cyl(0.04, 0.04, 1.1, 6), M.wood, 3, 0.55, -37);
    B.put(box(0.25, 0.25, 0.45), M.metalDark, 3, 1.2, -37);
    this.spot('homeMail', 3, 0, -37);
    // tinaco stand
    for (const s of [-1, 1]) for (const t of [-1, 1]) B.put(box(0.12, 3, 0.12), M.ironRust, -15 + s * 0.6, 1.5, 4 + t * 0.6);
    B.put(cyl(0.6, 0.65, 1.3, 14), M.tank, -15, 3.65, 4);
    this.addCircle(-775, 710, 0.9);
    // clothesline
    B.put(cyl(0.04, 0.04, 2, 6), M.iron, -14, 1, 15); B.put(cyl(0.04, 0.04, 2, 6), M.iron, -4, 1, 15);
    B.put(cyl(0.006, 0.006, 10, 3), M.white, -9, 1.9, 15, 0, 0, Math.PI / 2);
    // old wreck car (decor)
    B.put(box(1.7, 0.7, 4, 1), M.ironRust, 12, 0.55, 14); B.put(box(1.5, 0.55, 2, 1), M.ironRust, 12, 1.15, 13.6);
    this.addBox(-748.9, 718, -747.1, 722);
    // fence
    const fx0 = -800, fx1 = -728, fz0 = 676, fz1 = 734;
    this.fence([[fx0, fz0], [-770, fz0]]); this.fence([[-738, fz0], [fx1, fz0]]);
    this.fence([[fx1, fz0], [fx1, fz1]]); this.fence([[fx1, fz1], [fx0, fz1]]); this.fence([[fx0, fz1], [fx0, fz0]]);
    // exhaust pipe spot behind garage
    this.setBase(-746, y, 700, 2);
    this.spot('behindGarage', 0, 0.05, -5.6);
    this.spot('garageOutside', 4.6, 0.05, 2.0);
    this.places.push({ name: 'Leña (tu patio)', x: -783, z: 698, kind: 'job' });
  }

  // ---------------- TEJABÁN para el autobús (junto a la cochera) ----------------
  buildBusShed() {
    const B = this.B, y = this.homeY;
    this.setBase(-735.5, y, 719, 0);
    B.put(box(6.6, 0.08, 14.6, 2), M.concrete, 0, 0.0, 0);
    this.floorLocal(0, 0, 6.6, 14.6, 0.04);
    this.claim(-735.5, 719, 6.6, 14.6);
    for (const sx of [-3, 3]) for (const sz of [-7, -3.5, 0, 3.5, 7]) {
      B.put(box(0.15, 4.4, 0.15), M.iron, sx, 2.2, sz);
      const p = B.pt(sx, 0, sz); this.addCircle(p.x, p.z, 0.14);
    }
    for (const sx of [-3, 3]) B.put(box(0.12, 0.2, 14.4), M.iron, sx, 4.35, 0);
    for (const sz of [-7, -3.5, 0, 3.5, 7]) B.put(box(6.2, 0.12, 0.1), M.iron, 0, 4.42, sz);
    B.put(box(7.2, 0.05, 15.4), M.lamina, 0, 4.55, 0, 0, 0, 0.06);
    // mesa de trabajo y tarima para las piezas (lado de la cochera)
    this.solid(-2.4, 0.42, 4.6, 0.9, 0.84, 2.6, M.wood, 1);
    this.surfLocal(-2.4, 4.6, 0.9, 2.6, 0.86);
    B.put(box(1.2, 0.12, 5.2), M.wood, -2.35, 0.06, -1.6);
    this.surfLocal(-2.35, -1.6, 1.2, 5.2, 0.12);
    this.homeLamp('busShed', 0, 4.15, -2.5, { out: true, r: 9, pool: [0, -2.5], dist: 26 });
    this.homeLamp('busShed', 0, 4.15, 3.5, { out: true, r: 9, pool: [0, 3.5], dist: 26 });
    this.lightSwitch('busShed', 'Apagador: focos del tejabán', 3.0, 1.3, -6.915, 1);
    this.spot('busShed', 0, 0.04, 0.2);
    this.spot('busShedTable', -2.4, 0.86, 4.6);
    this.spot('busShedFloor', -2.35, 0.12, -1.6);
    this.places.push({ name: 'Tejabán (autobús)', x: -735.5, z: 719, kind: 'home' });
  }

  // ---------------- CORRALÓN: aquí está el autobús abandonado ----------------
  buildCorralon() {
    const B = this.B, y = this.townY, cx = 305, cz = -223;
    this.setBase(cx, y, cz, 0); // el frente (+z) da a la carretera
    B.put(box(22, 0.1, 18, 3), M.dirtFloor, 0, -0.03, 0);
    this.floorLocal(0, 0, 22, 18, 0.02);
    // cerca de malla con portón ancho al frente (sin azar)
    const post = (lx, lz) => { B.put(cyl(0.05, 0.05, 2.2, 6), M.iron, lx, 1.1, lz); };
    const run = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2.5)), ang = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i <= n; i++) post(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n);
      for (const h of [0.3, 1.1, 1.9]) B.put(cyl(0.008, 0.008, L, 3), M.iron, (x0 + x1) / 2, h, (z0 + z1) / 2, Math.PI / 2, ang, 0);
      B.put(box(0.02, 1.7, L), M.fins, (x0 + x1) / 2, 1.1, (z0 + z1) / 2, 0, ang, 0);
      const a = B.pt(x0, 0, z0), b = B.pt(x1, 0, z1);
      this.addBox(Math.min(a.x, b.x) - 0.08, Math.min(a.z, b.z) - 0.08, Math.max(a.x, b.x) + 0.08, Math.max(a.z, b.z) + 0.08);
    };
    run(-11, -9, 11, -9); run(-11, -9, -11, 9); run(11, -9, 11, 9);
    run(-11, 9, -4.5, 9); run(4.5, 9, 11, 9);
    this.sign(-7.7, 2.4, 9.1, 5.6, 0.8, 'CORRALÓN EL FIERRO · COMPRA-VENTA', '#3a2a1a', '#f2c230');
    for (const sx of [-7.7 - 2.6, -7.7 + 2.6]) B.put(cyl(0.05, 0.05, 2.4, 6), M.iron, sx, 1.2, 9.1);
    // caseta del encargado
    this.solid(7.5, 1.25, -5.5, 4, 2.5, 3.2, M.stucco('#c9b48a'), 2);
    B.put(box(4.4, 0.1, 3.8), M.lamina, 7.5, 2.6, -5.3);
    B.put(box(1.0, 2.0, 0.06), M.woodDark, 6.6, 1.0, -3.88);
    B.put(box(1.1, 0.9, 0.06), M.glass, 8.5, 1.4, -3.88);
    this.npc(7.0, -2.9, 0.2, 'corralon', 'Don Fermín');
    this.hit(7.0, 1.0, -2.9, 1.0, 2.0, 1.0, 'corralon', 'Hablar con Don Fermín (corralón)');
    // fierros viejos: carcachas, llantas y tambos (solo adorno)
    const wreck = (lx, lz, ry, col) => {
      const m = M.stucco(col);
      B.put(box(1.7, 0.6, 4.1), m, lx, 0.45, lz, 0, ry, 0.04);
      B.put(box(1.5, 0.5, 2.0), m, lx + Math.sin(ry) * -0.3, 0.98, lz + Math.cos(ry) * -0.3, 0, ry, 0);
      const p = B.pt(lx, 0, lz); this.addCircle(p.x, p.z, 1.5);
    };
    wreck(-8, -5.5, 0.3, '#6a5040'); wreck(-7.5, 3.5, -0.2, '#4a5a6a'); wreck(8.5, 3.8, 1.4, '#7a3a2a');
    for (let i = 0; i < 6; i++) B.put(cyl(0.36, 0.36, 0.26, 14), M.rubber, -9.3 + (i % 2) * 0.1, 0.14 + i * 0.27, -0.2);
    for (const [lx, lz] of [[9.6, -1.2], [10.1, -0.2], [3.8, -7.9]]) { B.put(cyl(0.3, 0.3, 0.9, 12), M.ironRust, lx, 0.45, lz); const p = B.pt(lx, 0, lz); this.addCircle(p.x, p.z, 0.32); }
    this.spot('corralonBus', -1.2, 0.0, -1.0);
    this.spot('corralonGate', 0, 0.0, 12);
    this.claim(cx, cz, 22, 18);
    this.places.push({ name: 'Corralón El Fierro', x: cx, z: cz, kind: 'shop' });
  }

  fence(pts, h = 1.2) {
    const B = this.B;
    const [a, b] = pts;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(L / 3));
    for (let i = 0; i <= n; i++) {
      const x = lerp(a[0], b[0], i / n), z = lerp(a[1], b[1], i / n);
      const y = this.heightAt(x, z);
      B.setBase(x, y, z, 0);
      B.put(cyl(0.05, 0.06, h + 0.3, 5), M.wood, 0, h / 2, (this.R() - 0.5) * 0.05, (this.R() - 0.5) * 0.08, 0, (this.R() - 0.5) * 0.08);
      if (i < n) {
        const x2 = lerp(a[0], b[0], (i + 1) / n), z2 = lerp(a[1], b[1], (i + 1) / n), y2 = this.heightAt(x2, z2);
        const len = Math.hypot(x2 - x, z2 - z, y2 - y), ang = Math.atan2(x2 - x, z2 - z), pitch = Math.atan2(y2 - y, Math.hypot(x2 - x, z2 - z));
        for (const wh of [0.45, 0.85, 1.2]) B.put(cyl(0.006, 0.006, len, 3), M.iron, (x2 - x) / 2, wh + (y2 - y) / 2, (z2 - z) / 2, Math.PI / 2 - pitch, ang, 0);
      }
    }
    // collider as thin boxes (approx)
    const x0 = Math.min(a[0], b[0]) - 0.1, x1 = Math.max(a[0], b[0]) + 0.1, z0 = Math.min(a[1], b[1]) - 0.1, z1 = Math.max(a[1], b[1]) + 0.1;
    this.addBox(x0, z0, x1, z1);
  }

  // ---------------- GAS STATION ----------------
  buildGas() {
    const B = this.B, g = this.gas;
    const y = this.zGas.h;
    this.setBase(g.x, y, g.z, g.k);
    // forecourt
    B.put(box(26, 0.3, 20, 3), M.concrete, 0, 0.0, 2);
    this.floorLocal(0, 2, 26, 20, 0.15);
    // canopy
    for (const s of [-1, 1]) for (const t of [-1, 1]) { this.solid(s * 5, 2.6, 4 + t * 2.5, 0.35, 5.2, 0.35, M.white, 1); }
    B.put(box(14, 0.6, 9, 2), M.white, 0, 5.4, 4);
    B.put(box(14.1, 0.5, 9.1, 2), M.red, 0, 5.1, 4);
    this.lamp(-3, 5.0, 4); this.lamp(3, 5.0, 4);
    // pump islands
    for (const s of [-1, 1]) {
      B.put(box(1.2, 0.25, 4, 1), M.concrete, s * 3, 0.27, 4);
      this.solid(s * 3, 0.95, 4, 0.7, 1.4, 0.5, M.red, 1);
      B.put(box(0.5, 0.4, 0.02), M.glass, s * 3, 1.3, 4.26);
      B.put(box(0.5, 0.4, 0.02), M.glass, s * 3, 1.3, 3.74);
      B.put(cyl(0.02, 0.02, 1.2, 4), M.rubber, s * 3 + 0.4, 0.9, 4.2);
      // izquierda: gasolina (Magna) · derecha: diésel
      const dz = s > 0;
      for (const f of [1, -1]) this.sign(s * 3, 1.76, 4 + f * 0.27, 0.68, 0.2, dz ? 'DIÉSEL' : 'MAGNA', dz ? '#1b1b1b' : '#1f7a3a', '#ffffff', f > 0 ? 0 : Math.PI);
      this.hit(s * 3, 1.0, 4, 1.4, 2, 1.4, 'pump', dz ? 'Bomba de diésel' : 'Bomba de gasolina', { fuel: dz ? 'diesel' : 'gas' });
      this.spot('pump' + (s < 0 ? 'A' : 'B'), s * 3, 0.3, 4);
    }
    // store
    // simple enterable store built with local walls
    const sx = 0, sz = -5.5, w = 9, d = 6, H = 3.2, t = 0.2;
    const mat = M.stucco('#efe8d8');
    this.solid(sx, H / 2 + 0.15, sz - d / 2 + t / 2, w, H, t, mat, 3);
    this.solid(sx - w / 2 + t / 2, H / 2 + 0.15, sz, t, H, d, mat, 3);
    this.solid(sx + w / 2 - t / 2, H / 2 + 0.15, sz, t, H, d, mat, 3);
    this.solid(sx - 2.75, H / 2 + 0.15, sz + d / 2 - t / 2, 3.5, H, t, mat, 3);
    this.solid(sx + 2.75, H / 2 + 0.15, sz + d / 2 - t / 2, 3.5, H, t, mat, 3);
    this.solid(sx, 2.65 + 0.15, sz + d / 2 - t / 2, 2, 1.0, t, mat, 3);
    B.put(box(w + 0.3, 0.25, d + 0.3), M.red, sx, H + 0.27, sz);
    B.put(box(w - 0.4, 0.04, d - 0.4), M.stucco('#efe9dc'), sx, H + 0.1, sz);
    this.solid(sx + 2.5, 0.65, sz - 1.0, 2.5, 1.0, 0.7, M.wood, 1);
    this.surfLocal(sx + 2.5, sz - 1.0, 2.5, 0.7, 1.15);
    this.npc(sx + 2.5, sz - 1.9, 0, 'gas', 'Chuy (despachador)', 0.15);
    this.hit(sx + 2.5, 1.2, sz - 1.0, 2.5, 1, 0.9, 'shop', 'Tiendita de la gasolinera', { shop: 'gasolinera' });
    this.spot('gasolinera', sx + 2.5, 0.2, sz + 0.2);
    this.lamp(sx, H, sz);
    // sign pole
    B.put(cyl(0.18, 0.2, 8, 8), M.metalDark, -10, 4, 9);
    this.addCircle(...(() => { const p = this.B.pt(-10, 0, 9); return [p.x, p.z]; })(), 0.25);
    this.sign(-10, 8.5, 9, 3.2, 1.6, 'GASOLINA', '#c11a1a', '#ffffff');
    this.sign(-10, 7.3, 9, 3.2, 0.7, 'MAGNA $24.50', '#1a1a1a', '#ffd23a');
    this.claim(g.x, g.z, 26, 22);
    this.places.push({ name: 'Gasolinera San Isidro', x: g.x, z: g.z, kind: 'gas' });
    this.walkNodes.push({ x: this.spots.gasolinera.x, z: this.spots.gasolinera.z, solo: true });
  }

  // ---------------- LEÑERÍA ----------------
  buildLena() {
    const B = this.B, y = this.zLena.h;
    this.setBase(842, y, -728, 0);
    // shed
    for (const s of [-1, 1]) for (const t of [-1, 0, 1]) this.solid(s * 6, 2, t * 5, 0.25, 4, 0.25, M.woodDark, 1);
    B.put(box(13, 0.08, 11.5, 2), M.lamina, 0, 4.1, 0, 0.08, 0, 0);
    // log stacks
    for (let i = 0; i < 40; i++) B.put(cyl(0.2, 0.22, 2.4, 8, 1), M.bark, -4 + (i % 10) * 0.44, 0.22 + Math.floor(i / 10) * 0.4, -3.5, 0, 0, Math.PI / 2);
    this.colLocal(-2, 0.8, -3.5, 4.8, 1.6, 2.4);
    for (let i = 0; i < 30; i++) B.put(box(0.5, 0.18, 0.18), M.wood, 2 + (i % 6) * 0.55, 0.1 + Math.floor(i / 6) * 0.19, 3, 0, (i % 2) * 0.2, 0);
    // saw table
    this.solid(3, 0.45, -2, 2, 0.9, 1, M.metalDark, 1);
    B.put(cyl(0.4, 0.4, 0.02, 20), M.metal, 3, 0.95, -2, Math.PI / 2, 0, 0);
    this.npc(-1, 2.5, Math.PI, 'lena', 'Don Chuy');
    this.hit(-1, 1, 2.5, 1, 2, 1, 'lena', 'Hablar con Don Chuy (vender leña)');
    this.spot('lenaDrop', 0, 0, 9);
    this.sign(0, 4.6, 5.9, 6, 1.0, 'LEÑERÍA DON CHUY', '#3b2a1a', '#f2d48a');
    this.places.push({ name: 'Leñería Don Chuy', x: 842, z: -728, kind: 'job' });
    this.house({ x: 842 + 12, z: -728 - 8, k: 3, w: 8, d: 7, h: 2.8, adobe: true, roof: 'gable', y });
  }

  // ---------------- PLANTA ----------------
  buildPlanta() {
    const B = this.B, y = this.zPlanta.h;
    this.setBase(82, y, 790, 0);
    for (const [tx, tz] of [[-10, 4], [8, 6]]) {
      B.put(cyl(5, 5, 2.2, 24, 3), M.concrete, tx, 1.1, tz);
      B.put(new THREE.CircleGeometry(4.7, 24), M.oil, tx, 2.15, tz, -Math.PI / 2, 0, 0);
      this.addCircle(82 + tx, 790 + tz, 5);
    }
    this.house({ x: 82 - 12, z: 790 - 10, k: 0, w: 6, d: 5, h: 2.8, color: '#efe8d8', roof: 'flat', y });
    this.setBase(82, y, 790, 0);
    this.solid(4, 0.6, -10, 1.2, 1.2, 1.2, M.metalDark, 1);
    B.put(cyl(0.15, 0.15, 1.5, 8), M.metal, 4, 0.9, -8.8, Math.PI / 2, 0, 0);
    this.hit(4, 1, -10, 1.6, 2, 1.6, 'planta', 'Válvula de descarga (planta)');
    this.spot('plantaValve', 4, 0, -10);
    this.npc(-12, -6.5, Math.PI, 'planta', 'Ing. Mendoza');
    this.hit(-12, 1, -6.5, 1, 2, 1, 'plantaBoss', 'Hablar con el Ing. Mendoza (fosas sépticas)');
    this.sign(-12, 3.6, -7.4, 5.5, 0.9, 'SERVICIOS SANITARIOS DEL VALLE', '#244a2f', '#ffffff', 0);
    this.fence([[60, 770], [104, 770]]);
    this.fence([[60, 812], [104, 812]]);
    this.places.push({ name: 'Planta de tratamiento', x: 82, z: 790, kind: 'job' });
  }

  buildDock() {
    const B = this.B;
    const dx = LAKE.x - 505, dz = LAKE.z - 548, L = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);
    // el muelle empieza en la orilla y entra al agua (busca dónde empieza el agua)
    let t0 = 0;
    for (let t = 0; t < 80; t += 0.5) { if (this.heightAt(505 + dx / L * t, 548 + dz / L * t) < this.waterY - 0.15) { t0 = t; break; } }
    const bx = 505 + dx / L * (t0 - 8), bz = 548 + dz / L * (t0 - 8), y = this.waterY + 0.05;
    this._ry = ang;
    B.setBase(bx, y, bz, ang);
    for (let i = 0; i < 12; i++) B.put(box(2.2, 0.08, 1, 1), M.wood, 0, 0.5, 6 + i * 1.02);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) B.put(cyl(0.08, 0.08, 3, 6), M.woodDark, s * 1.0, -0.8, 6 + i * 2.2);
    const a = B.pt(-1.1, 0.5, 5.5), b = B.pt(1.1, 0.5, 18.3);
    // floor approx (axis aligned bounding of dock)
    this.floors.push({ x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), y: y + 0.54, dock: true });
    this.places.push({ name: 'Presa El Salto (muelle)', x: 505, z: 548, kind: 'poi' });
    this._ry = 0;
  }

  // ---------------- RANCHOS ----------------
  buildRanchos() {
    const B = this.B;
    for (const r of this.ranchPlan) {
      const y = this.heightAt(r.x, r.z);
      const color = WALL_COLORS[Math.floor(this.R() * WALL_COLORS.length)];
      const adobe = this.R() < 0.4;
      this.house({ x: r.x, z: r.z, k: r.k, w: r.w, d: r.d, h: 2.8, color, adobe, roof: adobe || this.R() < 0.4 ? 'gable' : 'flat', y });
      this.setBase(r.x, y, r.z, r.k);
      // mailbox toward road
      B.put(cyl(0.04, 0.04, 1.1, 6), M.wood, 2.5, 0.55, r.d / 2 + 7);
      B.put(box(0.25, 0.25, 0.45), M.metalDark, 2.5, 1.2, r.d / 2 + 7);
      const mail = this.B.pt(2.5, 0, r.d / 2 + 7);
      // fosa
      B.put(cyl(0.45, 0.45, 0.12, 14), M.concrete, -2, 0.06, -r.d / 2 - 4);
      const fosa = this.B.pt(-2, 0, -r.d / 2 - 4);
      // milpa field
      const f = this.B.pt(-r.w / 2 - 12, 0, 0);
      // corral
      const cx = r.w / 2 + 6;
      const c0 = this.B.pt(cx - 4, 0, -4), c1 = this.B.pt(cx + 4, 0, 4);
      this.fence([[c0.x, c0.z], [c1.x, c0.z]]); this.fence([[c1.x, c0.z], [c1.x, c1.z]]); this.fence([[c1.x, c1.z], [c0.x, c1.z]]);
      this.fields.push({ x: f.x, z: f.z, w: 14, d: 18, k: r.k, kind: this.R() < 0.7 ? 'corn' : 'agave' });
      const name = r.village ? `Casa ${r.family}, El Ocotal` : `${r.name} (familia ${r.family})`;
      this.ranchos.push({ name, x: r.x, z: r.z, mail: { x: mail.x, z: mail.z }, fosa: { x: fosa.x, z: fosa.z }, village: r.village, field: { x: f.x, z: f.z }, corral: { x: (c0.x + c1.x) / 2, z: (c0.z + c1.z) / 2 } });
      if (this.R() < 0.6) this.npc(1.5, r.d / 2 + 2, Math.PI * 0.1, 'vecino', 'Vecino');
    }
    this.places.push({ name: 'El Ocotal', x: -470, z: -660, kind: 'town' });
  }

  // temazcal: baño de vapor de adobe (quita lo sucio y lo cansado)
  buildTemazcal() {
    const t = this.temazcalSpot;
    if (!t) return;
    const B = this.B, y = t.zone.h;
    this.setBase(t.x, y, t.z, t.k);
    B.put(new THREE.SphereGeometry(2.2, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.adobe, 0, 0, -1);
    B.put(new THREE.CylinderGeometry(2.25, 2.3, 0.25, 18), M.stone, 0, 0.12, -1);
    this.colLocal(0, 1, -1, 3.4, 2, 3.4);
    // puertita (se entra agachado) y su cortina
    B.put(box(0.95, 0.95, 0.5), M.adobe, 0, 0.47, 1.05);
    B.put(box(0.7, 0.75, 0.04), M.fabricBlue, 0, 0.4, 1.31);
    // fogón donde se calientan las piedras volcánicas
    B.put(new THREE.CylinderGeometry(0.6, 0.7, 0.35, 10), M.stone, 2.9, 0.17, 0.4);
    for (let i = 0; i < 6; i++) B.put(new THREE.SphereGeometry(0.13, 6, 5), M.iron, 2.9 + Math.cos(i) * 0.3, 0.42, 0.4 + Math.sin(i) * 0.3);
    for (let i = 0; i < 12; i++) B.put(box(0.1, 0.1, 0.6), M.wood, 3.4 + (i % 4) * 0.12, 0.06 + Math.floor(i / 4) * 0.11, -1.4, 0, 0.1 * (i % 2), 0);
    // banca y ramas de pirul para las friegas
    this.solid(-2.5, 0.22, 1.4, 1.7, 0.44, 0.45, M.wood, 1);
    this.surfLocal(-2.5, 1.4, 1.7, 0.45, 0.45);
    for (const s of [-1, 1]) B.put(box(0.08, 1.4, 0.08), M.woodDark, s * 1.6, 0.7, 4.2);
    this.sign(0, 1.55, 4.2, 3.4, 0.7, 'TEMAZCAL', '#5a3a1e', '#f2d48a');
    this.npc(1.3, 2.3, 0, 'temazcal', 'Doña Remedios');
    this.hit(1.3, 1, 2.3, 1, 2, 1, 'temazcal', 'Hablar con Doña Remedios (temazcal)');
    this.places.push({ name: 'Temazcal Doña Remedios', x: t.x, z: t.z, kind: 'poi' });
  }

  buildBusStops() {
    const B = this.B, b = this.busHome;
    const y = this.heightAt(b.x, b.z);
    this.setBase(b.x, y, b.z, b.k);
    B.put(box(3, 0.08, 1.4), M.lamina, 0, 2.5, -0.5);
    B.put(cyl(0.05, 0.05, 2.5, 6), M.iron, -1.4, 1.25, -1.0); B.put(cyl(0.05, 0.05, 2.5, 6), M.iron, 1.4, 1.25, -1.0);
    B.put(box(2.6, 0.08, 0.5), M.wood, 0, 0.65, -0.9);
    this.sign(0, 2.75, 0.2, 1.6, 0.4, 'PARADA', '#1d4a8a', '#ffffff');
    this.hit(0, 1.2, -0.5, 3, 2.4, 1.6, 'bus', 'Parada del camión: viajar a San Isidro ($15)', { to: 'town' });
    this.spot('busHome', 0, 0.1, 1.5);
    // road sign
    this.setBase(b.x, y, b.z, b.k);
    B.put(cyl(0.05, 0.05, 2.4, 6), M.iron, 3, 1.2, 0);
    this.sign(3, 2.4, 0.04, 1.8, 0.5, '← CASA 1.5 km', '#1f5a3a', '#ffffff');
  }

  // ---------------- VEGETATION ----------------
  vegGeo(type, lo = false) {
    const DT = lo ? 0 : 1, CS = lo ? 5 : 8;
    const parts = [];
    const add = (g, col, m) => {
      g = g.index ? g.toNonIndexed() : g;
      if (m) g.applyMatrix4(m);
      const c = new THREE.Color(col);
      c.convertSRGBToLinear();
      const arr = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < arr.length; i += 3) { const v = 0.85 + Math.random() * 0.3; arr[i] = c.r * v; arr[i + 1] = c.g * v; arr[i + 2] = c.b * v; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      parts.push(g);
    };
    const T4 = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    const jitter = (g, a) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { p.setXYZ(i, p.getX(i) * (1 + (Math.random() - 0.5) * a), p.getY(i) * (1 + (Math.random() - 0.5) * a), p.getZ(i) * (1 + (Math.random() - 0.5) * a)); } g.computeVertexNormals(); return g; };
    if (type === 'pine') {
      add(new THREE.CylinderGeometry(0.018, 0.035, 0.5, 6), '#5a4030', T4(0, 0.25, 0));
      const cs = [[0.24, 0.42, 0.34], [0.19, 0.38, 0.52], [0.14, 0.32, 0.68], [0.08, 0.24, 0.84]];
      for (const [r, h, y] of cs) add(jitter(new THREE.ConeGeometry(r, h, CS, lo ? 1 : 2), 0.25), '#4f7a44', T4(0, y, 0, 1, 1, 1, Math.random() * 6));
    } else if (type === 'oak' || type === 'laurel') {
      add(new THREE.CylinderGeometry(0.035, 0.06, 0.55, 6), '#5d4a38', T4(0, 0.27, 0));
      const col = type === 'laurel' ? '#6a9a48' : '#7a9a4a';
      for (let i = 0; i < (lo ? 3 : 5); i++) {
        const a = (i / (lo ? 3 : 5)) * Math.PI * 2;
        add(jitter(new THREE.IcosahedronGeometry(0.22, DT), 0.12), col, T4(Math.cos(a) * 0.15, 0.62 + (i % 2) * 0.1, Math.sin(a) * 0.15));
      }
      add(jitter(new THREE.IcosahedronGeometry(0.26, DT), 0.12), col, T4(0, 0.8, 0));
    } else if (type === 'mesquite') {
      add(new THREE.CylinderGeometry(0.03, 0.05, 0.5, 5), '#4a3a2c', T4(0, 0.22, 0, 1, 1, 1, 0, 0, 0.25));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        add(jitter(new THREE.IcosahedronGeometry(0.25, DT), 0.12), '#7a8a48', T4(Math.cos(a) * 0.25, 0.55, Math.sin(a) * 0.25, 1, 0.5, 1));
      }
    } else if (type === 'nopal') {
      const pads = [[0, 0.3, 0, 0], [0.18, 0.62, 0, 0.5], [-0.15, 0.6, 0.05, -0.4], [0.05, 0.9, 0, 0.1], [0.3, 0.85, 0.03, 0.9]];
      for (const [x, y, z, rz] of (lo ? pads.slice(0, 3) : pads)) add(new THREE.SphereGeometry(0.17, lo ? 5 : 8, lo ? 3 : 6), '#4f7a3a', T4(x, y, z, 1, 1.35, 0.25, Math.random(), 0, rz));
    } else if (type === 'organ') {
      for (let i = 0; i < (lo ? 3 : 5); i++) add(new THREE.CylinderGeometry(0.06, 0.07, 1 - i * 0.1, lo ? 5 : 8), '#3f6a3a', T4((i - 2) * 0.1, (1 - i * 0.1) / 2, (i % 2) * 0.08));
    } else if (type === 'agave') {
      const na = lo ? 7 : 14;
      for (let i = 0; i < na; i++) {
        const a = (i / na) * Math.PI * 2, tilt = 0.7 + (i % 3) * 0.2;
        add(new THREE.ConeGeometry(0.06, 0.8, 4), '#6f9a92', T4(Math.cos(a) * 0.18, 0.3, Math.sin(a) * 0.18, 1, 1, 0.35, -a + Math.PI / 2, 0, -tilt).premultiply(new THREE.Matrix4()));
      }
    } else if (type === 'bush') {
      add(jitter(new THREE.IcosahedronGeometry(0.5, DT), 0.35), '#66773c', T4(0, 0.35, 0, 1, 0.7, 1));
    } else if (type === 'rock') {
      add(jitter(new THREE.DodecahedronGeometry(0.5, 0), 0.4), '#7a7468', T4(0, 0.15, 0, 1, 0.6, 1));
    } else if (type === 'corn') {
      add(new THREE.CylinderGeometry(0.012, 0.018, 1, 4), '#7a8a3a', T4(0, 0.5, 0));
      for (let i = 0; i < (lo ? 2 : 4); i++) add(new THREE.PlaneGeometry(0.06, 0.55), '#6e8a34', T4(0, 0.35 + i * 0.15, 0, 1, 1, 1, i * 1.7, 0.6, 0));
      add(new THREE.ConeGeometry(0.03, 0.18, 4), '#c8a050', T4(0, 1.05, 0));
    }
    return mergeGeometries(parts, false);
  }

  buildVegetation() {
    const R = rng(99), n = this.n;
    const types = {
      pine: { list: [], cast: true, col: 0.3 }, oak: { list: [], cast: true, col: 0.35 }, laurel: { list: [], cast: true, col: 0.4 },
      mesquite: { list: [], cast: true, col: 0.2 }, nopal: { list: [], cast: true, col: 0.3 }, organ: { list: [], cast: true, col: 0.25 },
      agave: { list: [], cast: true, col: 0 }, bush: { list: [], cast: true, col: 0 }, rock: { list: [], cast: true, col: 0.5 }, corn: { list: [], cast: false, col: 0 },
    };
    const ok = (x, z, clear = 6) => {
      if (Math.abs(x) > HALF - 20 || Math.abs(z) > HALF - 20) return false;
      if (this.isWater(x, z, 0.8)) return false;
      const rd = this.roadDist(x, z, 20);
      if (rd.d < clear) return false;
      for (const zn of this.zones) if (Math.hypot(x - zn.x, z - zn.z) < zn.r + 4) return false;
      return true;
    };
    const tries = 26000;
    for (let i = 0; i < tries; i++) {
      const x = (R() * 2 - 1) * HALF, z = (R() * 2 - 1) * HALF;
      const forest = fbm(n, x * 0.003 + 100, z * 0.003, 3);
      const h = this.heightAt(x, z);
      const mtn = smooth(0.78, 0.9, Math.max(Math.abs(x), Math.abs(z)) / HALF);
      let t = null, s = 1;
      const r = R();
      if (forest > 0.12 || mtn > 0.3) {
        if (r < 0.62 + mtn * 0.3) { t = 'pine'; s = 9 + R() * 9; } else if (r < 0.9) { t = 'oak'; s = 7 + R() * 5; } else { t = 'bush'; s = 1 + R() * 1.2; }
      } else if (forest > -0.12) {
        if (r < 0.06) { t = 'oak'; s = 6 + R() * 5; } else if (r < 0.1) { t = 'mesquite'; s = 4 + R() * 3; } else if (r < 0.14) { t = 'bush'; s = 1 + R(); } else if (r < 0.15) { t = 'rock'; s = 0.6 + R() * 1.5; }
      } else {
        if (r < 0.06) { t = 'mesquite'; s = 4 + R() * 3; } else if (r < 0.11) { t = 'nopal'; s = 1.4 + R() * 1.2; } else if (r < 0.125) { t = 'organ'; s = 3 + R() * 3; } else if (r < 0.15) { t = 'bush'; s = 0.8 + R(); } else if (r < 0.16) { t = 'rock'; s = 0.6 + R() * 1.6; }
      }
      if (!t) continue;
      if (!ok(x, z, t === 'bush' || t === 'rock' ? 3 : 6)) continue;
      types[t].list.push({ x, z, y: h, s, r: R() * 6.28 });
    }
    for (const e of this.treeExtra) types[e.t].list.push({ x: e.x, z: e.z, y: this.groundAt(e.x, e.z), s: e.s, r: R() * 6 });
    // fields
    for (const f of this.fields) {
      const kind = f.kind;
      const step = kind === 'corn' ? 0.9 : 1.6;
      for (let a = -f.w / 2; a < f.w / 2; a += step)
        for (let b = -f.d / 2; b < f.d / 2; b += kind === 'corn' ? 0.5 : 1.6) {
          const ca = Math.cos((f.k * Math.PI) / 2), sa = Math.sin((f.k * Math.PI) / 2);
          const x = f.x + a * ca + b * sa, z = f.z - a * sa + b * ca;
          if (this.roadDist(x, z, 10).d < 2) continue;
          if (kind === 'corn') types.corn.list.push({ x: x + (R() - 0.5) * 0.2, z: z + (R() - 0.5) * 0.2, y: this.heightAt(x, z), s: 1.6 + R() * 0.7, r: R() * 6 });
          else types.agave.list.push({ x, z, y: this.heightAt(x, z), s: 1.2 + R() * 0.5, r: R() * 6 });
        }
    }
    // home milpa
    for (let a = 0; a < 16; a += 0.9) for (let b = 0; b < 12; b += 0.5) {
      const x = -720 + a, z = 740 + b;
      types.corn.list.push({ x, z, y: this.heightAt(x, z), s: 1.7 + R() * 0.6, r: R() * 6 });
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: T.leaf.map, normalMap: T.leaf.normal });
    const CH = 16, cs = (HALF * 2) / CH;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const color = new THREE.Color();
    this.vegMeshes = [];
    // plantas chicas: de lejos ni se distinguen, no se dibujan
    const SMALL = new Set(['agave', 'corn', 'nopal', 'organ', 'rock', 'bush']);
    for (const [type, info] of Object.entries(types)) {
      if (!info.list.length) continue;
      const geo = this.vegGeo(type), geoLo = this.vegGeo(type, true);
      const chunks = new Map();
      for (const it of info.list) {
        const k = Math.floor((it.x + HALF) / cs) * 100 + Math.floor((it.z + HALF) / cs);
        if (!chunks.has(k)) chunks.set(k, []);
        chunks.get(k).push(it);
        if (info.col) this.addCircle(it.x, it.z, info.col * (type === 'rock' ? it.s : Math.min(1.5, it.s * 0.04 + 0.15)));
      }
      for (const [key, list] of chunks) {
        const pair = [];
        for (const g of [geo, geoLo]) {
          const im = new THREE.InstancedMesh(g, mat, list.length);
          list.forEach((it, i) => {
            const rr = ((it.x * 12.9898 + it.z * 78.233) % 1 + 1) % 1;
            e.set((rr - 0.5) * 0.06, it.r, (rr * 7 % 1 - 0.5) * 0.06);
            q.setFromEuler(e);
            const sxz = type === 'pine' ? it.s * (0.8 + rr * 0.3) : it.s;
            m4.compose(v.set(it.x, it.y - 0.1, it.z), q, sc.set(sxz, it.s, sxz));
            im.setMatrixAt(i, m4);
            const gg = 0.85 + rr * 0.3;
            im.setColorAt(i, color.setRGB(gg, gg * (0.95 + rr * 0.1), gg * 0.95));
          });
          im.castShadow = info.cast;
          im.receiveShadow = true;
          im.computeBoundingSphere();
          this.group.add(im);
          pair.push(im);
        }
        const cx = (Math.floor(key / 100) + 0.5) * cs - HALF, cz = ((key % 100) + 0.5) * cs - HALF;
        pair[1].castShadow = false; // el detalle bajo está lejos: su sombra ni se ve
        this.vegMeshes.push({ hi: pair[0], lo: pair[1], x: cx, z: cz, cast: info.cast, small: SMALL.has(type) });
      }
    }
  }

  // postes de luz a lo largo de la carretera y los caminos (el pueblo y la casa ya tienen los suyos)
  buildRoadLamps() {
    const B = new Batcher(), tmp = [];
    const town = this.places.find((p) => p.kind === 'town');
    const blocked = (x, z, self) => {
      if (this.isWater(x, z, 1)) return true;
      for (const f of this.footprints) if (x > f.x0 - 1.5 && x < f.x1 + 1.5 && z > f.z0 - 1.5 && z < f.z1 + 1.5) return true;
      this.boxes.query(x, z, 2, tmp);
      for (const b of tmp) if (x > b.x0 - 0.8 && x < b.x1 + 0.8 && z > b.z0 - 0.8 && z < b.z1 + 0.8) return true;
      this.circles.query(x, z, 3, tmp);
      for (const c of tmp) if (Math.hypot(x - c.x, z - c.z) < c.r + 1.2) return true;
      // no plantarlo en medio de otro camino (cruces)
      const rd = this.roadDist(x, z, 15);
      const other = rd.p && rd.p.road;
      return rd.d < (other && other !== self ? other.w / 2 + 1.2 : 1.0);
    };
    let n = 0;
    for (const r of this.roads) {
      if (r.type === 3) continue;
      const step = 21; // ~42 m entre postes
      for (let i = 4; i < r.pts.length - 2; i += step) {
        const p = r.pts[i], q = r.pts[i + 1];
        if (town && Math.hypot(p.x - town.x, p.z - town.z) < 215) continue;
        if (Math.hypot(p.x + 762, p.z - 700) < 45) continue;
        let tx = q.x - p.x, tz = q.z - p.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
        // del lado contrario a los postes de la luz eléctrica
        let spot = null;
        for (const off of [r.w / 2 + 1.3, r.w / 2 + 2.2]) {
          for (const side of [1, -1]) {
            const x = p.x + tz * off * side, z = p.z - tx * off * side;
            if (!blocked(x, z, r)) { spot = { x, z, side, off }; break; }
          }
          if (spot) break;
        }
        if (!spot) continue;
        const y = this.heightAt(spot.x, spot.z);
        // el brazo apunta hacia el camino
        const ax = -tz * spot.side, az = tx * spot.side; // dirección hacia el centro del camino
        B.setBase(spot.x, y, spot.z, 0);
        B.put(cyl(0.07, 0.11, 6.2, 6), M.metal, 0, 3.1, 0);
        B.put(box(0.07, 0.07, 1.7), M.metal, ax * 0.8, 6.15, az * 0.8, 0, Math.atan2(ax, az), 0);
        B.put(box(0.26, 0.1, 0.5), M.metalDark, ax * 1.6, 6.08, az * 1.6, 0, Math.atan2(ax, az), 0);
        B.put(new THREE.SphereGeometry(0.11, 8, 6), M.lampOn, ax * 1.6, 5.98, az * 1.6);
        this.lamps.push(new THREE.Vector3(spot.x + ax * 1.6, y + 5.8, spot.z + az * 1.6));
        this.addCircle(spot.x, spot.z, 0.14);
        n++;
      }
    }
    (this.farChunks || (this.farChunks = [])).push(...B.build(this.group, true, true, 300));
    this.roadLamps = n;
  }

  buildPowerLines() {
    const r = this.roads[0];
    const poles = [];
    const step = 22;
    for (let i = 0; i < r.pts.length; i += step) {
      const p = r.pts[i], q = r.pts[(i + 1) % r.pts.length];
      let tx = q.x - p.x, tz = q.z - p.z; const L = Math.hypot(tx, tz); tx /= L; tz /= L;
      const x = p.x - tz * 9, z = p.z + tx * 9;
      if (this.isWater(x, z, 0.5)) continue;
      let blocked = false;
      for (const f of this.footprints) if (x > f.x0 - 2 && x < f.x1 + 2 && z > f.z0 - 2 && z < f.z1 + 2) blocked = true;
      if (blocked) continue;
      poles.push({ x, z, y: this.heightAt(x, z), a: Math.atan2(tx, tz) });
    }
    const pg = cyl(0.12, 0.16, 9, 6);
    pg.translate(0, 4.5, 0);
    const cross = box(2.2, 0.12, 0.12); cross.translate(0, 8.4, 0);
    const g = mergeGeometries([pg.toNonIndexed(), cross.toNonIndexed()], false);
    const im = new THREE.InstancedMesh(g, M.woodDark, poles.length);
    const m4 = new THREE.Matrix4();
    poles.forEach((p, i) => {
      m4.makeRotationY(p.a); m4.setPosition(p.x, p.y - 0.3, p.z);
      im.setMatrixAt(i, m4);
      this.addCircle(p.x, p.z, 0.2);
    });
    im.castShadow = true;
    im.computeBoundingSphere();
    this.group.add(im);
    // wires
    const pos = [];
    for (let i = 0; i < poles.length; i++) {
      const a = poles[i], b = poles[(i + 1) % poles.length];
      if (Math.hypot(a.x - b.x, a.z - b.z) > step * 2 * 1.6) continue;
      for (const off of [-0.95, 0, 0.95]) {
        const ax = a.x + Math.cos(a.a) * off, az = a.z - Math.sin(a.a) * off, ay = a.y + 8.3;
        const bx = b.x + Math.cos(b.a) * off, bz = b.z - Math.sin(b.a) * off, by = b.y + 8.3;
        const S = 8;
        for (let s = 0; s < S; s++) {
          const t0 = s / S, t1 = (s + 1) / S;
          const sag = (t) => -4 * 0.9 * t * (1 - t);
          pos.push(lerp(ax, bx, t0), lerp(ay, by, t0) + sag(t0), lerp(az, bz, t0), lerp(ax, bx, t1), lerp(ay, by, t1) + sag(t1), lerp(az, bz, t1));
        }
      }
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#1a1a1a' })));
  }

  // ---------------- GRASS near player ----------------
  buildGrass() {
    const g1 = new THREE.PlaneGeometry(0.7, 0.55); g1.translate(0, 0.27, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 2);
    const g3 = g1.clone(); g3.rotateY(Math.PI / 4);
    const g = mergeGeometries([g1, g2, g3], false);
    const nrm = g.attributes.normal;
    for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
    const mat = new THREE.MeshStandardMaterial({ map: T.grassTuft, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, color: '#c8c8a0' });
    this.grassCount = 16000;
    this.grass = new THREE.InstancedMesh(g, mat, this.grassCount);
    this.grass.receiveShadow = true;
    this.grass.frustumCulled = false;
    this.group.add(this.grass);
    this.grassCenter = new THREE.Vector2(1e9, 1e9);
    const c = new THREE.Color();
    for (let i = 0; i < this.grassCount; i++) this.grass.setColorAt(i, c.setHSL(0.15 + Math.random() * 0.09, 0.3 + Math.random() * 0.25, 0.32 + Math.random() * 0.25));
  }
  updateGrass(px, pz) {
    if (Math.hypot(px - this.grassCenter.x, pz - this.grassCenter.y) < 12) return;
    this.grassCenter.set(px, pz);
    const R = 52, step = 0.75;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
    let i = 0;
    const cx = Math.floor(px / step), cz = Math.floor(pz / step), cr = Math.ceil(R / step);
    const n = this.n;
    for (let a = -cr; a <= cr && i < this.grassCount; a++)
      for (let b = -cr; b <= cr && i < this.grassCount; b++) {
        if (a * a + b * b > cr * cr) continue;
        const gx = cx + a, gz = cz + b;
        const h1 = Math.abs(Math.sin(gx * 127.1 + gz * 311.7) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin(gx * 269.5 + gz * 183.3) * 43758.5453) % 1;
        const x = (gx + h1) * step, z = (gz + h2) * step;
        const dens = fbm(n, x * 0.02, z * 0.02, 2);
        if (dens < -0.25 + h1 * 0.2) continue;
        const sf = this.surfaceAt(x, z);
        if (sf) continue;
        if (this.D[Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL)] < 1.2) continue;
        let inF = false;
        for (const f of this.floors) if (x > f.x0 - 0.5 && x < f.x1 + 0.5 && z > f.z0 - 0.5 && z < f.z1 + 0.5) { inF = true; break; }
        if (inF) continue;
        const y = this.heightAt(x, z);
        if (this.isWater(x, z, 0.3)) continue;
        const sc = 0.45 + h2 * 0.6 + dens * 0.35;
        e.set(0, h1 * 6.28, 0); q.setFromEuler(e);
        m4.compose(v.set(x, y - 0.05, z), q, s.set(sc, sc * (0.8 + h1 * 0.6), sc));
        this.grass.setMatrixAt(i++, m4);
      }
    this.grass.count = i;
    this.grass.instanceMatrix.needsUpdate = true;
  }

  // gráficos bajos: la vegetación no hace sombra, el detalle alto llega menos lejos y lo muy lejano no se dibuja
  setVegQuality(hi) {
    this.vegHi = hi;
    if (this.vegMeshes) for (const v of this.vegMeshes) { v.hi.castShadow = hi && v.cast; v.lo.castShadow = false; }
  }
  update(dt, t, px, pz) {
    this.updateGrass(px, pz);
    if (this.vegMeshes) {
      // (trozos de 150 m: lo que queda atrás o fuera de la vista lo descarta la cámara)
      const lo = this.vegHi === false, nearR = lo ? 170 : 250, farR = lo ? 950 : 1700, smallR = lo ? 380 : 520;
      for (const v of this.vegMeshes) {
        const d = Math.hypot(v.x - px, v.z - pz), near = d < nearR;
        v.hi.visible = near; v.lo.visible = !near && d < (v.small ? smallR : farR);
      }
    }
    // construcciones muy lejanas: con la neblina ya no se ven
    if (this.farChunks) {
      const far = this.vegHi === false ? 900 : 1300;
      for (const m of this.farChunks) { const c = m.geometry.boundingSphere; m.visible = Math.hypot(c.center.x - px, c.center.z - pz) - c.radius < far; }
    }
    if (this.waterMat) { this.waterMat.normalMap.offset.x = t * 0.004; this.waterMat.normalMap.offset.y = t * 0.0025; }
  }
}
