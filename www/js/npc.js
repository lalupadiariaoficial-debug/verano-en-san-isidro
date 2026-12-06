import * as THREE from 'three';
import { box, cyl, M } from './batch.js';
import { buildSedan } from './vehicle.js';
import { rng } from './util.js';

const matCache = {};
const mat = (c, r = 0.85) => matCache[c + r] || (matCache[c + r] = new THREE.MeshStandardMaterial({ color: c, roughness: r }));
const SKIN = ['#8d5a3b', '#a8714d', '#c18a64', '#6e4429', '#d2a07a'];
const SHIRT = ['#e8e2d0', '#3b5f8a', '#a83232', '#4a7a4a', '#d9a640', '#6a4a8a', '#2a2a2a', '#c86a3a', '#f0f0f0', '#8a6a4a'];
const PANTS = ['#2b3a55', '#3a3a3a', '#5a4a3a', '#22303f', '#6a5a40'];
const LINES = [
  '¡Buenas! ¿Ya arreglaste la camioneta de tu abuelo?',
  'Dicen que va a llover en la tarde.',
  'En la paquetería siempre andan buscando quien reparta.',
  'Don Chuy paga bien la leña, pero la quiere bien atada.',
  'Cuidado con la curva de la presa, ahí se han volteado varios.',
  'La gasolina sigue subiendo, ¿verdad?',
  'Los Ríos son buenos mecánicos, pero muy exigentes.',
  'Si vas a manejar de noche, revisa los faros.',
  'Mi compadre vacía fosas para el ingeniero Mendoza. Huele feo, pero deja dinero.',
  'Las tortas de Doña Lupe son las mejores del pueblo.',
  '¡Qué calor hace hoy!',
  'Tu abuelo era muy querido aquí. Siempre andaba con esa camioneta.',
];

export function makePerson(R, opts = {}) {
  const g = new THREE.Group();
  const skin = mat(SKIN[Math.floor(R() * SKIN.length)], 0.7);
  const shirt = mat(opts.shirt || SHIRT[Math.floor(R() * SHIRT.length)]);
  const pants = mat(PANTS[Math.floor(R() * PANTS.length)]);
  const shoe = mat('#2a1f18', 0.6);
  const hair = mat(R() < 0.2 ? '#888' : '#1a1410', 0.9);
  const female = opts.female ?? R() < 0.45;
  const add = (p, geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.1, 0.9, 0); g.add(hip);
    if (female && R() < 0.5) add(hip, box(0.15, 0.6, 0.17), mat(SHIRT[Math.floor(R() * SHIRT.length)]), 0, -0.3, 0);
    add(hip, box(0.14, 0.84, 0.16), female ? skin : pants, 0, -0.44, 0);
    add(hip, box(0.14, 0.08, 0.26), shoe, 0, -0.86, 0.05);
    legs.push(hip);
    const sh = new THREE.Group(); sh.position.set(s * 0.27, 1.45, 0); g.add(sh);
    add(sh, box(0.1, 0.34, 0.12), shirt, 0, -0.15, 0);
    add(sh, box(0.085, 0.3, 0.1), skin, 0, -0.45, 0);
    add(sh, new THREE.SphereGeometry(0.05, 8, 6), skin, 0, -0.62, 0);
    arms.push(sh);
  }
  if (female) add(g, box(0.46, 0.25, 0.3), mat(SHIRT[Math.floor(R() * SHIRT.length)]), 0, 0.88, 0);
  add(g, box(0.42, 0.6, 0.24), shirt, 0, 1.2, 0);
  add(g, cyl(0.05, 0.05, 0.08, 8), skin, 0, 1.53, 0);
  const head = add(g, new THREE.SphereGeometry(0.115, 14, 10), skin, 0, 1.67, 0);
  head.scale.set(0.9, 1.08, 0.95);
  const hc = add(g, new THREE.SphereGeometry(0.122, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), hair, 0, 1.69, -0.01);
  if (female) add(g, box(0.22, 0.3, 0.06), hair, 0, 1.55, -0.1);
  const hat = R();
  if (!female && hat < 0.3) {
    add(g, cyl(0.26, 0.26, 0.02, 18), mat('#c8b07a', 0.9), 0, 1.79, 0);
    add(g, cyl(0.1, 0.12, 0.15, 14), mat('#c8b07a', 0.9), 0, 1.86, 0);
  } else if (!female && hat < 0.5) {
    add(g, new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(SHIRT[Math.floor(R() * SHIRT.length)]), 0, 1.71, 0);
    add(g, box(0.16, 0.015, 0.12), mat('#222'), 0, 1.72, 0.12);
  }
  const s = 0.92 + R() * 0.14;
  g.scale.setScalar(s);
  g.userData.anim = { legs, arms, head };
  g.traverse((o) => (o.userData.npcRoot = g));
  return g;
}

export class NPCs {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.list = [];
    const R = rng(7);
    this.R = R;
    for (const s of world.npcStatic) {
      const g = makePerson(R, { female: s.role === 'tendero' || s.role === 'paqueteria' });
      g.position.set(s.x, s.y, s.z);
      g.rotation.y = s.yaw;
      scene.add(g);
      this.list.push({ g, type: 'static', name: s.name, role: s.role, yaw0: s.yaw, t: R() * 10 });
    }
    // walk graph
    const nodes = world.walkNodes.filter((n) => !n.solo);
    const ok = (a, b) => {
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      const out = [];
      for (let t = 0; t <= d; t += 1) {
        const x = a.x + ((b.x - a.x) * t) / d, z = a.z + ((b.z - a.z) * t) / d;
        world.boxes.query(x, z, 0.6, out);
        for (const bx of out) if (x > bx.x0 - 0.5 && x < bx.x1 + 0.5 && z > bx.z0 - 0.5 && z < bx.z1 + 0.5) return false;
        world.circles.query(x, z, 0.6, out);
        for (const c of out) if (Math.hypot(x - c.x, z - c.z) < c.r + 0.4) return false;
      }
      return true;
    };
    nodes.forEach((n) => (n.nb = []));
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z);
        if (d < 26 && ok(nodes[i], nodes[j])) { nodes[i].nb.push(nodes[j]); nodes[j].nb.push(nodes[i]); }
      }
    const usable = nodes.filter((n) => n.nb.length);
    for (let i = 0; i < 24 && usable.length; i++) {
      const n = usable[Math.floor(R() * usable.length)];
      const g = makePerson(R);
      g.position.set(n.x, world.groundAt(n.x, n.z), n.z);
      scene.add(g);
      this.list.push({ g, type: 'walker', from: n, to: n.nb[Math.floor(R() * n.nb.length)], phase: R() * 6, wait: R() * 3, speed: 1.1 + R() * 0.4 });
    }
  }

  line() { return LINES[Math.floor(this.R() * LINES.length)]; }

  update(dt, player, time) {
    const px = player.pos.x, pz = player.pos.z;
    for (const n of this.list) {
      const g = n.g;
      const d = Math.hypot(g.position.x - px, g.position.z - pz);
      g.visible = d < 260;
      if (d > 160) continue;
      const A = g.userData.anim;
      if (n.type === 'static') {
        n.t += dt;
        A.arms[0].rotation.x = Math.sin(n.t * 0.8) * 0.05;
        A.arms[1].rotation.x = -Math.sin(n.t * 0.8) * 0.05;
        if (d < 6) {
          const target = Math.atan2(px - g.position.x, pz - g.position.z);
          let diff = target - g.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          g.rotation.y += diff * Math.min(1, dt * 2);
        } else {
          let diff = n.yaw0 - g.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          g.rotation.y += diff * Math.min(1, dt);
        }
        continue;
      }
      // walker
      if (n.wait > 0) {
        n.wait -= dt;
        A.legs.forEach((l) => (l.rotation.x *= 0.9)); A.arms.forEach((l) => (l.rotation.x *= 0.9));
        continue;
      }
      const tx = n.to.x - g.position.x, tz = n.to.z - g.position.z, L = Math.hypot(tx, tz);
      if (L < 0.5) {
        n.from = n.to;
        n.to = n.from.nb[Math.floor(this.R() * n.from.nb.length)];
        if (this.R() < 0.25) n.wait = 2 + this.R() * 6;
        continue;
      }
      // stop if player in the way
      const ax = tx / L, az = tz / L;
      const rx = px - g.position.x, rz = pz - g.position.z;
      const ahead = rx * ax + rz * az;
      if (ahead > 0 && ahead < 1.6 && Math.abs(rx * az - rz * ax) < 0.7) { n.wait = 0.5; continue; }
      g.position.x += ax * n.speed * dt;
      g.position.z += az * n.speed * dt;
      g.position.y = this.world.groundAt(g.position.x, g.position.z, g.position.y + 0.5);
      const target = Math.atan2(ax, az);
      let diff = target - g.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      g.rotation.y += diff * Math.min(1, dt * 6);
      n.phase += dt * n.speed * 4.2;
      const sw = Math.sin(n.phase) * 0.5;
      A.legs[0].rotation.x = sw; A.legs[1].rotation.x = -sw;
      A.arms[0].rotation.x = -sw * 0.7; A.arms[1].rotation.x = sw * 0.7;
    }
  }
}

const CAR_COLORS = ['#c9c4b8', '#7a1c1c', '#1f3a5f', '#e2e2dc', '#2f4a2f', '#6b5b3e', '#3a3a3a', '#b8862f'];

export class Traffic {
  constructor(scene, world) {
    this.world = world;
    this.road = world.roads[0];
    this.cars = [];
    const n = this.road.pts.length;
    for (let i = 0; i < 6; i++) {
      const c = buildSedan(CAR_COLORS[i % CAR_COLORS.length]);
      scene.add(c.root);
      this.cars.push({ ...c, s: (i / 6) * n, dir: i % 2 ? 1 : -1, speed: 0, max: 13 + Math.random() * 4, obs: [{ x: 0, z: 0, r: 1.0 }, { x: 0, z: 0, r: 1.0 }], spin: 0 });
    }
  }
  sample(s) {
    const pts = this.road.pts, n = pts.length;
    const i = ((Math.floor(s) % n) + n) % n, j = (i + 1) % n, f = s - Math.floor(s);
    const a = pts[i], b = pts[j];
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, tx: b.x - a.x, tz: b.z - a.z };
  }
  update(dt, player, truck, night) {
    const out = [];
    for (const c of this.cars) {
      const p = this.sample(c.s);
      let tx = p.tx * c.dir, tz = p.tz * c.dir;
      const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      const rx = -tz, rz = tx;
      const x = p.x + rx * 1.9, z = p.z + rz * 1.9;
      // obstacle check
      let block = false;
      const check = (ox, oz, rr) => {
        const dx = ox - x, dz = oz - z;
        const ahead = dx * tx + dz * tz;
        if (ahead > 0 && ahead < 16 && Math.abs(dx * tz - dz * tx) < rr) block = true;
      };
      check(player.pos.x, player.pos.z, 2.0);
      check(truck.pos.x, truck.pos.z, 2.6);
      for (const o of this.cars) if (o !== c) { const q = o.root.position; check(q.x, q.z, 1.6); }
      const target = block ? 0 : c.max;
      c.speed += Math.sign(target - c.speed) * Math.min(Math.abs(target - c.speed), (block ? 9 : 2.5) * dt);
      c.s += (c.dir * c.speed * dt) / 2; // samples are 2 m apart
      const y = this.world.heightAt(x, z);
      c.root.position.set(x, y + 0.02, z);
      c.root.rotation.y = Math.atan2(tx, tz);
      const n = this.world.normalAt(x, z);
      c.root.rotation.x = Math.asin(Math.max(-0.5, Math.min(0.5, n.x * tx + n.z * tz)));
      c.spin += (c.speed / 0.31) * dt;
      c.wheels.forEach((w, i) => (w.rotation.x = i % 2 ? -c.spin : c.spin));
      c.lightMat.emissiveIntensity = night ? 2.5 : 0;
      const d = Math.hypot(x - player.pos.x, z - player.pos.z);
      c.root.visible = d < 700;
      c.obs[0].x = x + tx * 1.2; c.obs[0].z = z + tz * 1.2;
      c.obs[1].x = x - tx * 1.2; c.obs[1].z = z - tz * 1.2;
      out.push(...c.obs);
    }
    return out;
  }
}
