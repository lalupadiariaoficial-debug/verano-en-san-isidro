import { beamMesh, glowSprite, NIGHT } from './lights.js';
import * as THREE from 'three';
import { box, cyl, M } from './batch.js';
import { clamp } from './util.js';

// Una moto de trabajo 125 cc, de caja automática para simplificar. Ya funciona desde el inicio.
function mk(parent, g, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  o.castShadow = true; o.receiveShadow = true;
  parent.add(o);
  return o;
}

const WB = 1.32; // distancia entre ejes
const R = 0.31; // radio de llanta
const VMAX = 26; // ~94 km/h
export const MOTO_TANK = 10;

export class Moto {
  constructor(scene, world) {
    this.world = world;
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.body = new THREE.Group();
    this.root.add(this.body);
    scene.add(this.root);
    this.paint = new THREE.MeshPhysicalMaterial({ color: '#8e1f18', roughness: 0.45, metalness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.35 });
    this.hits = [];
    this.build();
    this.pos = new THREE.Vector3();
    this.yaw = 0; this.v = 0; this.steer = 0; this.lean = 0; this.pitch = 0; this.vy = 0;
    this.spin = 0;
    this.fuel = 6;
    this.on = false;
    this.lights = false;
    this.rpm = 0; this.throttle = 0; this.gear = 1;
    this._o = [];
  }

  build() {
    const B = this.body, P = this.paint;
    const wheel = (parent, z) => {
      const g = new THREE.Group();
      g.position.set(0, R, z);
      parent.add(g);
      const tire = mk(g, new THREE.TorusGeometry(R - 0.055, 0.058, 10, 28), M.rubber, 0, 0, 0, 0, Math.PI / 2, 0);
      tire.scale.set(1, 1, 1.15);
      mk(g, cyl(0.235, 0.235, 0.035, 24), M.metalDark, 0, 0, 0, 0, 0, Math.PI / 2);
      mk(g, cyl(0.06, 0.06, 0.13, 12), M.metal, 0, 0, 0, 0, 0, Math.PI / 2);
      for (let i = 0; i < 6; i++) mk(g, box(0.012, 0.44, 0.012), M.metal, 0, 0, 0, (i / 6) * Math.PI, 0, 0);
      return g;
    };
    // horquilla delantera (gira con el manubrio)
    this.fork = new THREE.Group();
    this.fork.position.set(0, 0, 0.66);
    B.add(this.fork);
    this.wheelF = wheel(this.fork, 0);
    for (const s of [-1, 1]) {
      mk(this.fork, cyl(0.022, 0.022, 0.62, 8), M.chrome, s * 0.09, 0.62, -0.06, -0.2, 0, 0);
      mk(this.fork, cyl(0.032, 0.032, 0.3, 8), M.metalDark, s * 0.09, 0.37, 0.0, -0.2, 0, 0);
    }
    mk(this.fork, box(0.13, 0.03, 0.42), P, 0, R + 0.29, 0.02, 0.15, 0, 0);
    mk(this.fork, cyl(0.016, 0.016, 0.72, 8), M.chrome, 0, 1.08, -0.2, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) {
      mk(this.fork, cyl(0.022, 0.022, 0.12, 8), M.blackPlastic, s * 0.31, 1.08, -0.2, 0, 0, Math.PI / 2);
      mk(this.fork, cyl(0.006, 0.006, 0.2, 5), M.metalDark, s * 0.22, 1.18, -0.18);
      mk(this.fork, cyl(0.035, 0.035, 0.012, 12), M.glass, s * 0.24, 1.27, -0.18, Math.PI / 2, 0, 0);
    }
    mk(this.fork, box(0.2, 0.09, 0.07), M.blackPlastic, 0, 1.12, -0.14);
    mk(this.fork, cyl(0.085, 0.07, 0.1, 16), M.chrome, 0, 0.98, 0.0, Math.PI / 2, 0, 0);
    this.headMat = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffe9b0', emissiveIntensity: 0, roughness: 0.2 });
    mk(this.fork, new THREE.CircleGeometry(0.07, 16), this.headMat, 0, 0.98, 0.052);
    this.spot = new THREE.SpotLight('#fff1d0', 0, 95, 0.56, 0.45, 1.2);
    this.spot.position.set(0, 0.98, 0.1);
    this.spot.target.position.set(0, 0.2, 12);
    this.fork.add(this.spot, this.spot.target);
    this.beam = beamMesh(13, 2.6, '#fff0cc', 1.1);
    this.beam.position.set(0, 0.98, 0.07);
    this.beam.rotation.x = 0.07;
    this.fork.add(this.beam);
    this.glow = glowSprite('#fff2d0', 0.7);
    this.glow.position.set(0, 0.98, 0.1);
    this.fork.add(this.glow);
    // rueda trasera y basculante
    this.wheelR = wheel(B, -0.66);
    for (const s of [-1, 1]) mk(B, box(0.03, 0.05, 0.62), M.metalDark, s * 0.08, R + 0.03, -0.36);
    for (const s of [-1, 1]) mk(B, cyl(0.022, 0.022, 0.5, 8), M.chrome, s * 0.11, 0.62, -0.5, 0.45, 0, 0);
    // cuadro
    mk(B, cyl(0.03, 0.03, 0.8, 8), M.metalDark, 0, 0.78, 0.25, 1.1, 0, 0);
    mk(B, cyl(0.03, 0.03, 0.62, 8), M.metalDark, 0, 0.84, -0.3, Math.PI / 2 - 0.12, 0, 0);
    mk(B, cyl(0.045, 0.045, 0.22, 8), M.metalDark, 0, 0.98, 0.58, -0.2, 0, 0);
    // motor
    const iron = new THREE.MeshStandardMaterial({ color: '#4a4b4d', roughness: 0.55, metalness: 0.8 });
    mk(B, box(0.26, 0.24, 0.34), iron, 0, 0.42, 0.05);
    mk(B, box(0.17, 0.2, 0.17), iron, 0, 0.6, 0.18, -0.4, 0, 0);
    for (let i = 0; i < 4; i++) mk(B, box(0.2, 0.012, 0.2), iron, 0, 0.56 + i * 0.04, 0.2, -0.4, 0, 0);
    mk(B, cyl(0.1, 0.1, 0.04, 16), M.metal, -0.14, 0.42, 0.02, 0, 0, Math.PI / 2);
    mk(B, box(0.05, 0.04, 0.7), M.metalDark, -0.11, R, -0.32);
    // escape
    mk(B, cyl(0.022, 0.022, 0.5, 8), M.chrome, 0.1, 0.38, 0.14, 1.2, 0, 0);
    mk(B, cyl(0.045, 0.035, 0.55, 12), M.chrome, 0.15, 0.36, -0.42, Math.PI / 2 - 0.12, 0, 0);
    // tanque y tapas
    const tank = mk(B, new THREE.SphereGeometry(0.2, 18, 12), P, 0, 0.96, 0.32);
    tank.scale.set(0.82, 0.62, 1.45);
    mk(B, cyl(0.035, 0.035, 0.02, 12), M.chrome, 0, 1.085, 0.36);
    for (const s of [-1, 1]) mk(B, box(0.02, 0.18, 0.28), P, s * 0.13, 0.72, -0.12);
    // asiento
    mk(B, box(0.25, 0.09, 0.66), M.blackPlastic, 0, 0.93, -0.27);
    mk(B, box(0.23, 0.05, 0.6), new THREE.MeshStandardMaterial({ color: '#1c1a18', roughness: 0.85 }), 0, 0.99, -0.27);
    // salpicadera, parrilla y calavera
    mk(B, box(0.15, 0.025, 0.55), P, 0, 0.8, -0.78, -0.25, 0, 0);
    mk(B, box(0.3, 0.02, 0.32), M.iron, 0, 0.95, -0.72);
    for (const s of [-1, 1]) mk(B, box(0.02, 0.06, 0.32), M.iron, s * 0.15, 0.93, -0.72);
    this.tailMat = new THREE.MeshStandardMaterial({ color: '#7a0e0a', emissive: '#ff2010', emissiveIntensity: 0, roughness: 0.3 });
    mk(B, box(0.1, 0.05, 0.03), this.tailMat, 0, 0.84, -1.04);
    this.tailGlow = glowSprite('#ff2a14', 0.4);
    this.tailGlow.position.set(0, 0.84, -1.07);
    B.add(this.tailGlow);
    // pata lateral
    this.stand = mk(B, cyl(0.012, 0.012, 0.32, 6), M.metalDark, -0.12, 0.17, -0.05, 0, 0, -0.5);
    // zona interactiva
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.0, 1.9), M.hit);
    h.position.set(0, 0.6, 0);
    h.userData.hit = { key: 'moto', label: 'Subirse a la moto' };
    B.add(h);
    this.hits.push(h);
  }

  placeAt(x, z, yaw) {
    this.pos.set(x, this.world.groundAt(x, z), z);
    this.yaw = yaw; this.v = 0;
    this.update(0.016, {}, false, null);
  }
  get running() { return this.on && this.fuel > 0; }
  // fracción del tanque que es diésel (combustible equivocado)
  get badFuel() { return this.fuel > 0.05 ? (this.wrong || 0) / this.fuel : 0; }

  toLocal(x, z) {
    const dx = x - this.pos.x, dz = z - this.pos.z;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return { x: dx * cy - dz * sy, z: dx * sy + dz * cy };
  }
  toWorld(lx, lz) {
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return { x: this.pos.x + lx * cy + lz * sy, z: this.pos.z - lx * sy + lz * cy };
  }

  update(dt, input, riding, game) {
    const W = this.world;
    if (!riding) { this.on = false; this.reverse = false; }
    let thr = 0, brake = 0, steerIn = 0;
    if (riding) {
      thr = input.fwd ? 1 : 0;
      brake = (input.back ? 1 : 0) + (input.jump ? 1 : 0);
      steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      // palanca táctil analógica: cuánto la mueves es cuánto giras / aceleras
      if (input.steerAxis !== undefined) {
        steerIn = input.steerAxis;
        thr = input.thrAxis;
        brake = input.brakeAxis + (input.jump ? 1 : 0);
      }
    }
    if (!this.running) thr = 0;
    // reversa: el acelerador mueve la moto despacito hacia atrás
    let rev = 0;
    if (this.reverse) { rev = thr; thr = 0; }
    this.throttle = thr || rev * 0.3;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const n = W.normalAt(this.pos.x, this.pos.z);
    const surf = W.surfaceAt(this.pos.x, this.pos.z);
    const grass = surf === 0 || surf === 1;
    const v = this.v;
    // empuje del motor (cae con la velocidad)
    // el remolque cargado le quita fuerza, velocidad y freno (moto + piloto ~ 200 kg)
    const lf = 200 / (200 + (this.carga || 0));
    const vr = Math.max(0, v) / (VMAX * (0.7 + 0.3 * lf));
    const wet = W.wet || 0, mud = grass ? wet * (surf === 0 ? 1 : 0.6) : 0;
    let a = thr * 4.2 * lf * Math.max(0, 1 - vr * vr) * (1 - mud * 0.45);
    // freno, rodadura y aire
    if (brake && Math.abs(v) > 0.2) a -= Math.sign(v) * 8.5 * (0.55 + 0.45 * lf) * Math.min(1, brake);
    a -= Math.sign(v) * (grass ? 0.55 * (1 + mud * 1.6) : 0.15) * (Math.abs(v) > 0.05 ? 1 : 0);
    a -= 0.0012 * v * Math.abs(v);
    // pendiente
    a += 9.81 * n.y * (n.x * sy + n.z * cy);
    this.v += a * dt;
    if (brake && Math.abs(this.v) < 0.3 && !thr) this.v = 0;
    // reversa empujando con los pies (S) o con el modo reversa y el acelerador
    if (riding && input.back && !thr && !rev && Math.abs(v) < 0.6) this.v = -1.1;
    if (riding && rev > 0.05 && !brake && this.v > -1.8) this.v = Math.max(-1.8, this.v - 2.4 * rev * dt);
    if (!riding) { this.v *= Math.exp(-3 * dt); if (Math.abs(this.v) < 0.05) this.v = 0; }
    // agua profunda
    if (W.isWater(this.pos.x, this.pos.z, -0.7)) {
      this.v *= Math.exp(-4 * dt);
      if (this.on && game) { this.on = false; game.toast('Se ahogó el motor de la moto en el agua.'); }
    }
    // dirección
    const sp = Math.abs(this.v);
    // a más velocidad, menos giro: se limita la aceleración lateral (como una moto real)
    const smax = Math.min(0.5, Math.atan((WB * 9) / Math.max(1, sp * sp)));
    this.steer += (steerIn * smax - this.steer) * Math.min(1, dt * 4.5);
    const yawRate = (this.v * Math.tan(this.steer)) / WB;
    this.yaw += yawRate * dt;
    this.pos.x += Math.sin(this.yaw) * this.v * dt;
    this.pos.z += Math.cos(this.yaw) * this.v * dt;
    if (game) this.collide(game);
    // altura e inclinación
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw);
    const hf = W.groundAt(this.pos.x + s2 * 0.66, this.pos.z + c2 * 0.66, this.pos.y + 1);
    const hr = W.groundAt(this.pos.x - s2 * 0.66, this.pos.z - c2 * 0.66, this.pos.y + 1);
    const ty = (hf + hr) / 2;
    if (Math.abs(ty - this.pos.y) > 1.5) this.pos.y = ty;
    this.vy += ((ty - this.pos.y) * 90 - this.vy * 13) * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y < ty - 0.1) { this.pos.y = ty - 0.1; this.vy = Math.max(0, this.vy); }
    this.pitch += (Math.atan2(hf - hr, WB) - this.pitch) * Math.min(1, dt * 12);
    const leanT = riding ? clamp(-yawRate * sp * 0.075, -0.6, 0.6) : (sp < 0.2 ? 0.17 : 0);
    this.lean += (leanT - this.lean) * Math.min(1, dt * 5);
    this.root.position.copy(this.pos);
    this.root.rotation.set(-this.pitch, this.yaw, this.lean);
    this.fork.rotation.y = this.steer;
    this.stand.visible = !riding;
    this.spin += (this.v / R) * dt;
    this.wheelF.rotation.x = this.spin; this.wheelR.rotation.x = this.spin;
    // motor
    if (this.running) {
      this.gear = clamp(Math.floor(Math.max(0, this.v) / 5.6) + 1, 1, 5);
      const lo = (this.gear - 1) * 5.6;
      const target = Math.max(0, this.v) < 0.5 ? 1500 + thr * 3200 : 2200 + clamp((this.v - lo) / 5.6, 0, 1.2) * 5200 * (this.gear === 5 ? 0.85 : 1) + thr * 600;
      this.rpm += (target - this.rpm) * Math.min(1, dt * 6);
      const used = Math.min(this.fuel, (0.0005 + 0.0042 * thr) * dt);
      if (this.wrong) this.wrong = Math.max(0, this.wrong - used * this.badFuel);
      this.fuel -= used;
      if (this.fuel <= 0 && game) game.toast('La moto se quedó sin gasolina.');
      const bf = this.badFuel;
      if (bf > 0.03 && Math.random() < (bf > 0.12 ? 0.6 : 0.05) * dt) { this.on = false; game?.toast('La moto tosió y se apagó: le pusiste diésel. Hay que vaciar el tanque (te lo ofrece al subirte).'); }
    } else this.rpm = Math.max(0, this.rpm - 4000 * dt);
    const lit = this.lights && riding;
    this.headMat.emissiveIntensity = lit ? 3 : 0;
    this.spot.intensity = lit ? 240 : 0;
    this.tailMat.emissiveIntensity = riding && (lit || brake) ? 2 : 0;
    const dk = NIGHT.u.value, tail = riding && (lit || brake);
    this.beam.material.uniforms.uOn.value = lit ? 1 : 0;
    this.beam.visible = lit && dk > 0.02;
    this.glow.visible = lit; this.glow.material.opacity = lit ? 0.35 + 0.65 * dk : 0;
    this.tailGlow.visible = tail; this.tailGlow.material.opacity = tail ? (brake ? 0.5 : 0.25) + 0.5 * dk : 0;
    return { speed: sp * 3.6 };
  }

  collide(game) {
    const W = this.world, out = this._o, r = 0.42;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const push = (nx, nz, pen) => {
      this.pos.x += nx * pen; this.pos.z += nz * pen;
      const vn = (sy * nx + cy * nz) * this.v;
      if (vn < 0) {
        if (-vn > 6.5) game.motoCrash(-vn);
        this.v *= Math.max(0, 1 - (-vn / Math.max(0.1, Math.abs(this.v))) * 1.1);
      }
    };
    for (const lz of [0.6, -0.55]) {
      const cx = this.pos.x + lz * sy, cz = this.pos.z + lz * cy;
      W.boxes.query(cx, cz, r + 1, out);
      for (const b of out) {
        if (b.y1 < this.pos.y + 0.3 || b.y0 > this.pos.y + 1.6) continue;
        const qx = clamp(cx, b.x0, b.x1), qz = clamp(cz, b.z0, b.z1);
        let dx = cx - qx, dz = cz - qz, d = Math.hypot(dx, dz);
        if (d < r) { if (d < 1e-4) { dx = -sy; dz = -cy; d = 0; } else { dx /= d; dz /= d; } push(dx, dz, r - d); }
      }
      W.circles.query(cx, cz, r + 2, out);
      for (const c of out) {
        const dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz);
        if (d < r + c.r && d > 1e-4) push(dx / d, dz / d, r + c.r - d);
      }
      for (const o of game.dynamicObstacles || []) {
        if (o.moto) continue;
        const dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz);
        if (d < r + o.r && d > 1e-4) { if (o.animal) game.onAnimalHit?.(o.animal, Math.abs(this.v)); push(dx / d, dz / d, r + o.r - d); }
      }
      // la camioneta
      const T = game.truck, l = T.toLocal(cx, cz);
      const hx = 0.98 + r, hz = 2.55 + r, lz2 = l.z + 0.05;
      if (Math.abs(l.x) < hx && Math.abs(lz2) < hz && this.pos.y < T.pos.y + 1.6) {
        const px = hx - Math.abs(l.x), pz = hz - Math.abs(lz2);
        const tsy = Math.sin(T.yaw), tcy = Math.cos(T.yaw);
        if (px < pz) { const s = Math.sign(l.x || 1); push(s * tcy, -s * tsy, px); }
        else { const s = Math.sign(lz2 || 1); push(s * tsy, s * tcy, pz); }
      }
    }
  }

  serialize() { return { pos: this.pos.toArray(), yaw: this.yaw, fuel: this.fuel, wrong: this.wrong || 0, lights: this.lights }; }
  load(d) { this.fuel = d.fuel ?? 6; this.wrong = d.wrong || 0; this.lights = !!d.lights; this.placeAt(d.pos[0], d.pos[2], d.yaw); }
}
