import * as THREE from 'three';
import { box, cyl, M } from './batch.js';

// Remolque chico de dos llantas para la moto. Se jala a mano o va enganchado atrás de la moto.
function mk(parent, g, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  o.castShadow = true; o.receiveShadow = true;
  parent.add(o);
  return o;
}

export const TL = 1.55; // del eje al enganche (lanza)
const WR = 0.23; // radio de llanta
export const BED = { x: 0.56, z0: -0.72, z1: 0.62, y: 0.47 }; // caja (local)

export class Trailer {
  constructor(scene, world) {
    this.world = world;
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.body = new THREE.Group();
    this.root.add(this.body);
    scene.add(this.root);
    this.hits = [];
    this.pos = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.hitch = null; // null | 'moto' | 'hand'
    this.spin = 0;
    this.build();
  }

  build() {
    const B = this.body;
    const paint = new THREE.MeshStandardMaterial({ color: '#2f5d3a', roughness: 0.6, metalness: 0.35 });
    // caja
    mk(B, box(1.2, 0.04, 1.42), M.wood, 0, BED.y - 0.02, -0.05);
    for (const s of [-1, 1]) mk(B, box(0.04, 0.3, 1.42), paint, s * 0.6, BED.y + 0.13, -0.05);
    mk(B, box(1.24, 0.3, 0.04), paint, 0, BED.y + 0.13, 0.66);
    mk(B, box(1.24, 0.3, 0.04), paint, 0, BED.y + 0.13, -0.76);
    // chasis y lanza en "V"
    mk(B, box(1.2, 0.06, 0.06), M.metalDark, 0, BED.y - 0.07, 0);
    for (const s of [-1, 1]) mk(B, box(0.05, 0.05, 1.05), M.metalDark, s * 0.3, BED.y - 0.07, 1.05, 0, -s * 0.28, 0);
    mk(B, box(0.06, 0.06, 0.5), M.metalDark, 0, BED.y - 0.07, 1.32);
    mk(B, cyl(0.045, 0.045, 0.08, 10), M.chrome, 0, BED.y - 0.04, TL);
    mk(B, cyl(0.03, 0.03, 0.12, 8), M.blackPlastic, 0, BED.y - 0.07, TL - 0.05, 0, 0, Math.PI / 2);
    // eje, llantas y salpicaderas
    mk(B, cyl(0.025, 0.025, 1.4, 8), M.metalDark, 0, WR, 0, 0, 0, Math.PI / 2);
    this.wheels = [-1, 1].map((s) => {
      const g = new THREE.Group();
      g.position.set(s * 0.7, WR, 0);
      B.add(g);
      mk(g, new THREE.TorusGeometry(WR - 0.05, 0.05, 8, 20), M.rubber, 0, 0, 0, 0, Math.PI / 2, 0);
      mk(g, cyl(0.15, 0.15, 0.05, 14), M.metal, 0, 0, 0, 0, 0, Math.PI / 2);
      mk(B, box(0.14, 0.03, 0.58), paint, s * 0.7, WR * 2 + 0.06, 0);
      return g;
    });
    // calaveras
    for (const s of [-1, 1]) mk(B, box(0.08, 0.05, 0.02), M.red, s * 0.48, BED.y + 0.12, -0.785);
    // patita de apoyo de la lanza
    this.stand = mk(B, cyl(0.015, 0.015, 0.36, 6), M.metalDark, 0, BED.y - 0.25, TL - 0.2);
    // agarradera para jalarlo / engancharlo
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), M.hit);
    h.position.set(0, BED.y - 0.05, TL - 0.1);
    h.userData.hit = { key: 'trailer', label: 'Remolque' };
    B.add(h);
    this.hits.push(h);
    this.root.traverse((o) => { if (o.isMesh && o.material !== M.hit) o.userData.trailerBody = true; });
  }

  toLocal(x, z) {
    const dx = x - this.pos.x, dz = z - this.pos.z;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return { x: dx * cy - dz * sy, z: dx * sy + dz * cy };
  }
  toWorld(lx, lz) {
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return { x: this.pos.x + lx * cy + lz * sy, z: this.pos.z - lx * sy + lz * cy };
  }
  tongue() { const w = this.toWorld(0, TL); return new THREE.Vector3(w.x, this.pos.y + BED.y - 0.04 + Math.sin(this.pitch) * TL, w.z); }

  placeAt(x, z, yaw) {
    this.yaw = yaw;
    this.pos.set(x, this.world.groundAt(x, z), z);
    this.hitch = null;
    this.pitch = 0;
    this.apply(0);
  }

  // la lanza sigue al punto de enganche (moto o mano); el eje queda detrás
  follow(hx, hy, hz, dt) {
    let dx = hx - this.pos.x, dz = hz - this.pos.z;
    const L = Math.hypot(dx, dz) || 1;
    dx /= L; dz /= L;
    const ox = this.pos.x, oz = this.pos.z;
    this.yaw = Math.atan2(dx, dz);
    this.pos.x = hx - dx * TL; this.pos.z = hz - dz * TL;
    const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
    const fwd = (this.pos.x - ox) * dx + (this.pos.z - oz) * dz;
    this.spin += (moved * Math.sign(fwd || 1)) / WR;
    this.pos.y = this.world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.6);
    const want = Math.atan2(hy - (this.pos.y + BED.y - 0.04), TL);
    this.pitch += (Math.max(-0.35, Math.min(0.35, want)) - this.pitch) * Math.min(1, dt * 12);
  }

  apply(dt) {
    if (!this.hitch) {
      // suelto: la lanza descansa en su patita
      this.pos.y = this.world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.6);
      const tw = this.toWorld(0, TL - 0.2);
      const gT = this.world.groundAt(tw.x, tw.z, this.pos.y + 0.6);
      const want = Math.atan2(gT + 0.36 - (this.pos.y + BED.y - 0.07), TL - 0.2);
      this.pitch += (want - this.pitch) * Math.min(1, (dt || 1) * 8);
    }
    this.stand.visible = !this.hitch;
    this.root.position.copy(this.pos);
    this.root.rotation.set(-this.pitch, this.yaw, 0);
    for (const w of this.wheels) w.rotation.x = this.spin;
  }

  serialize() { return { pos: this.pos.toArray(), yaw: this.yaw, hitch: this.hitch === 'moto' ? 'moto' : null }; }
  load(d) { this.placeAt(d.pos[0], d.pos[2], d.yaw); this.hitch = d.hitch || null; }
}
