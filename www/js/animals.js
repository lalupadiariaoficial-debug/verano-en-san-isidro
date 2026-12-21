import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Animales de los ranchos: vacas, burros y gallinas. Pastan cerca de su rancho y
// de vez en cuando una vaca o un burro se cruza el camino (y se queda parado).
// El claxon los espanta. Si atropellas una vaca o un burro, el dueño te cobra.
// ---------------------------------------------------------------------------
const COL = (g, c) => {
  const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const B = (w, h, d, x, y, z, c, rx = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return COL(g.toNonIndexed(), c);
};
const MAT = () => (MAT.m || (MAT.m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));
const LEG = {};
function legGeo(h, c) {
  const k = h + c;
  if (!LEG[k]) { const g = new THREE.BoxGeometry(0.13, h, 0.13); g.translate(0, -h / 2, 0); LEG[k] = COL(g.toNonIndexed(), c); }
  return LEG[k];
}

function makeCow(R) {
  const spotted = R() < 0.5, base = spotted ? '#ece8df' : ['#6b4226', '#8a5a34', '#3a2a20'][Math.floor(R() * 3)];
  const parts = [B(0.7, 0.72, 1.55, 0, 1.08, 0, base), B(0.42, 0.42, 0.5, 0, 1.22, 0.98, base), B(0.3, 0.22, 0.12, 0, 1.1, 1.26, '#d9a7a0'),
    B(0.06, 0.12, 0.06, 0.15, 1.48, 0.95, '#e8e0c8'), B(0.06, 0.12, 0.06, -0.15, 1.48, 0.95, '#e8e0c8'), B(0.05, 0.6, 0.05, 0, 0.9, -0.8, base)];
  if (spotted) parts.push(B(0.72, 0.35, 0.5, 0.01, 1.2, 0.2, '#1c1c1c'), B(0.72, 0.3, 0.35, -0.01, 1.0, -0.45, '#1c1c1c'));
  return { geo: mergeGeometries(parts), legH: 0.75, legs: [[0.24, 0.55], [-0.24, 0.55], [0.24, -0.55], [-0.24, -0.55]], legC: base, r: 0.85, kind: 'cow' };
}
function makeBurro(R) {
  const c = ['#7d7468', '#5f574e', '#9a8f80'][Math.floor(R() * 3)];
  const parts = [B(0.48, 0.5, 1.15, 0, 0.88, 0, c), B(0.26, 0.5, 0.3, 0, 1.15, 0.62, c, -0.5), B(0.24, 0.24, 0.45, 0, 1.35, 0.85, c),
    B(0.06, 0.28, 0.05, 0.08, 1.58, 0.75, c), B(0.06, 0.28, 0.05, -0.08, 1.58, 0.75, c), B(0.2, 0.12, 0.12, 0, 1.3, 1.08, '#d8d2c6'), B(0.04, 0.45, 0.04, 0, 0.75, -0.6, '#3a332c')];
  return { geo: mergeGeometries(parts), legH: 0.65, legs: [[0.16, 0.42], [-0.16, 0.42], [0.16, -0.42], [-0.16, -0.42]], legC: c, r: 0.65, kind: 'burro' };
}
function makeChicken(R) {
  const c = R() < 0.5 ? '#f2efe6' : '#9a5a2a';
  const parts = [B(0.2, 0.2, 0.28, 0, 0.24, 0, c), B(0.12, 0.13, 0.12, 0, 0.4, 0.13, c), B(0.03, 0.06, 0.08, 0, 0.5, 0.13, '#c0201a'), B(0.04, 0.03, 0.06, 0, 0.4, 0.22, '#e0a020'),
    B(0.14, 0.14, 0.06, 0, 0.32, -0.15, c), B(0.03, 0.14, 0.03, 0.05, 0.07, 0, '#e0a020'), B(0.03, 0.14, 0.03, -0.05, 0.07, 0, '#e0a020')];
  return { geo: mergeGeometries(parts), legs: [], r: 0.2, kind: 'chicken' };
}

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export class Animals {
  constructor(scene, world) {
    this.world = world; this.list = []; this.ranches = [];
    const R = rng(4242);
    for (const r of world.ranchPlan || []) {
      const rd = world.roadDist(r.x, r.z, 80);
      if (!rd.p) continue;
      let ax = r.x - rd.p.x, az = r.z - rd.p.z; const L = Math.hypot(ax, az) || 1; ax /= L; az /= L; // del camino hacia el rancho
      const px = -az, pz = ax; // a lo largo del camino
      const side = R() < 0.5 ? 1 : -1;
      const ranch = {
        name: r.name, road: { x: rd.p.x, z: rd.p.z }, ax, az, px: px * side, pz: pz * side,
        pasture: { x: r.x + ax * 24, z: r.z + az * 24 },
        // para cruzar: rodea la casa por un lado y atraviesa el camino
        path: [{ x: r.x + ax * 16 + px * side * 13, z: r.z + az * 16 + pz * side * 13 }, { x: rd.p.x + ax * 6 + px * side * 13, z: rd.p.z + az * 6 + pz * side * 13 }, { x: rd.p.x + px * side * 13, z: rd.p.z + pz * side * 13 }, { x: rd.p.x - ax * 9 + px * side * 13, z: rd.p.z - az * 9 + pz * side * 13 }],
        crossT: 60 + R() * 240,
      };
      this.ranches.push(ranch);
      const big = r.village ? 0 : 2 + Math.floor(R() * 3);
      for (let i = 0; i < big; i++) this.add(scene, R() < 0.75 ? makeCow(R) : makeBurro(R), ranch, ranch.pasture, 9, R);
      if (r.village && R() < 0.7) this.add(scene, makeBurro(R), ranch, { x: r.x + ax * 14, z: r.z + az * 14 }, 6, R);
      const hens = 3 + Math.floor(R() * 4);
      for (let i = 0; i < hens; i++) this.add(scene, makeChicken(R), ranch, { x: r.x + ax * 8 + px * 6, z: r.z + az * 8 + pz * 6 }, 6, R);
    }
    this.sndT = 5;
  }
  add(scene, def, ranch, home, rad, R) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(def.geo, MAT()); body.castShadow = true; g.add(body);
    const legs = def.legs.map(([x, z]) => { const m = new THREE.Mesh(legGeo(def.legH, def.legC), MAT()); m.position.set(x, def.legH, z); m.castShadow = true; g.add(m); return m; });
    const a = R() * Math.PI * 2, d = R() * rad;
    const x = home.x + Math.cos(a) * d, z = home.z + Math.sin(a) * d;
    g.position.set(x, this.world.groundAt(x, z), z); g.rotation.order = 'YXZ'; g.rotation.y = R() * 6.28;
    scene.add(g);
    this.list.push({ g, legs, def, kind: def.kind, ranch, home, rad, st: 'idle', t: R() * 6, tx: x, tz: z, phase: R() * 6, path: null, down: 0 });
  }

  // círculos para que choquen los vehículos y la gente (las gallinas no: se quitan solas)
  circles(out) { for (const a of this.list) if (a.kind !== 'chicken' && a.g.visible) out.push({ x: a.g.position.x, z: a.g.position.z, r: a.def.r, animal: a }); return out; }

  // vehs: [{ pos, vel(Vector2 o número), kind }]
  update(dt, P, vehs, horn, game) {
    const W = this.world, px = P.x, pz = P.z;
    // de vez en cuando un animal de un rancho cercano se cruza el camino
    for (const r of this.ranches) {
      const d = Math.hypot(r.road.x - px, r.road.z - pz);
      if (d > 320) continue;
      r.crossT -= dt;
      if (r.crossT <= 0) {
        r.crossT = 150 + Math.random() * 300;
        const c = this.list.filter((a) => a.ranch === r && a.kind !== 'chicken' && a.st === 'idle');
        if (c.length && d > 60) { const a = c[Math.floor(Math.random() * c.length)]; a.st = 'cross'; a.path = r.path.slice(); a.pause = 6 + Math.random() * 14; }
      }
    }
    for (const a of this.list) {
      const g = a.g, x = g.position.x, z = g.position.z;
      const dp = Math.hypot(x - px, z - pz);
      g.visible = dp < 230;
      if (dp > 260) continue;
      const chicken = a.kind === 'chicken';
      const sp0 = chicken ? 1.3 : a.kind === 'cow' ? 0.75 : 0.9;
      // atropellado: se queda tirado un rato y luego se levanta y se va a su casa
      if (a.down > 0) {
        a.down -= dt;
        g.rotation.z += (1.45 - g.rotation.z) * Math.min(1, dt * 6);
        if (a.down <= 0) { a.st = 'walk'; a.path = null; a.tx = a.home.x; a.tz = a.home.z; }
        g.position.y = W.groundAt(x, z) + 0.15;
        continue;
      }
      g.rotation.z += (0 - g.rotation.z) * Math.min(1, dt * 4);
      // espantarse: claxon cerca, o (gallinas) cualquier cosa que se acerque
      let fx = 0, fz = 0, flee = false;
      for (const v of vehs) {
        const dx = x - v.x, dz = z - v.z, dv = Math.hypot(dx, dz);
        if ((horn && v.horn && dv < 28) || (chicken && dv < 5 + v.speed * 0.4) || (!chicken && dv < 4 + v.speed * 0.25 && v.speed > 3 && a.st !== 'cross')) { fx += dx / (dv || 1); fz += dz / (dv || 1); flee = true; }
      }
      if (chicken && dp < 2.5) { fx += (x - px) / dp; fz += (z - pz) / dp; flee = true; }
      if (flee) {
        const L = Math.hypot(fx, fz) || 1;
        if (a.st !== 'flee') { a.st = 'flee'; a.t = chicken ? 1.2 : 3; if (a.kind !== 'chicken' && horn) a.path = null; if (game && Math.random() < 0.3) game.audio.animal(a.kind, 0.2); }
        a.tx = x + (fx / L) * 8; a.tz = z + (fz / L) * 8;
      }
      let speed = 0;
      if (a.st === 'idle') {
        a.t -= dt;
        if (a.t <= 0) {
          const ang = Math.random() * 6.28, r = Math.random() * a.rad;
          a.tx = a.home.x + Math.cos(ang) * r; a.tz = a.home.z + Math.sin(ang) * r; a.st = 'walk';
        }
      } else if (a.st === 'cross') {
        const w = a.path[0];
        a.tx = w.x; a.tz = w.z;
        // a media carretera se queda parado un rato (para que tengas que frenar o tocar el claxon)
        if (a.path.length === 2 && Math.hypot(w.x - x, w.z - z) < 1.5 && a.pause > 0) { a.pause -= dt; a.tx = x; a.tz = z; }
      } else if (a.st === 'flee') {
        a.t -= dt;
        if (a.t <= 0) { a.st = 'walk'; a.tx = a.home.x + (Math.random() - 0.5) * a.rad; a.tz = a.home.z + (Math.random() - 0.5) * a.rad; }
      }
      const dx = a.tx - x, dz = a.tz - z, dd = Math.hypot(dx, dz);
      if (a.st !== 'idle' && dd > 0.3) {
        speed = sp0 * (a.st === 'flee' ? (chicken ? 2.5 : 2.2) : 1);
        const yaw = Math.atan2(dx, dz);
        let dy = yaw - g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        g.rotation.y += dy * Math.min(1, dt * 3);
        const step = Math.min(dd, speed * dt);
        g.position.x += Math.sin(g.rotation.y) * step; g.position.z += Math.cos(g.rotation.y) * step;
      } else if (a.st === 'walk') { a.st = 'idle'; a.t = chicken ? 0.5 + Math.random() * 2 : 4 + Math.random() * 12; }
      else if (a.st === 'cross' && dd <= 0.3) {
        a.path.shift();
        if (!a.path.length) { a.st = 'walk'; a.tx = a.home.x; a.tz = a.home.z; }
      }
      g.position.y = W.groundAt(g.position.x, g.position.z);
      // patitas
      a.phase += dt * speed * 4;
      const sw = speed > 0.05 ? Math.sin(a.phase) * 0.45 : 0;
      a.legs.forEach((l, i) => (l.rotation.x = i === 0 || i === 3 ? sw : -sw));
      if (chicken) g.position.y += speed > 0 ? Math.abs(Math.sin(a.phase * 2)) * 0.04 : 0;
      else g.children[0].rotation.x = speed > 0 ? 0 : Math.sin(a.phase * 0.2 + performance.now() / 3000) * 0.03;
    }
    // sonidos de rancho
    this.sndT -= dt;
    if (this.sndT <= 0 && game) {
      this.sndT = 8 + Math.random() * 20;
      let best = null, bd = 60;
      for (const a of this.list) { const d = Math.hypot(a.g.position.x - px, a.g.position.z - pz); if (d < bd && Math.random() < 0.5) { bd = d; best = a; } }
      if (best) game.audio.animal(best.kind, 0.25 * (1 - bd / 60));
    }
  }

  // un vehículo le pegó a una vaca o burro
  hit(a, impact) {
    if (a.down > 0) return false;
    a.down = 8; a.st = 'down';
    return true;
  }
}
