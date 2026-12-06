import * as THREE from 'three';
import { clamp } from './util.js';

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = new THREE.Vector3();
    this.vy = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.crouch = 0;
    this.onGround = true;
    this.r = 0.3;
    this.moving = 0;
    this.bob = 0;
    this._o = [];
  }
  get eye() { return 1.62 - this.crouch * 0.7; }
  update(dt, input, obstacles) {
    const W = this.world;
    this.crouch += ((input.crouch ? 1 : 0) - this.crouch) * Math.min(1, dt * 10);
    let sp = input.run && !input.crouch ? 6.2 : 3.4;
    if (this.crouch > 0.5) sp = 1.6;
    const inWater = W.isWater(this.pos.x, this.pos.z, -0.9);
    if (inWater) sp = 1.8;
    const f = (input.fwd ? 1 : 0) - (input.back ? 1 : 0), s = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let mx = 0, mz = 0;
    if (f || s) {
      const L = Math.hypot(f, s);
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      mx = ((-sy * f + cy * s) / L) * sp;
      mz = ((-cy * f - sy * s) / L) * sp;
    }
    this.moving = Math.hypot(mx, mz);
    this.pos.x += mx * dt;
    this.pos.z += mz * dt;
    this.collide(obstacles);
    // vertical
    const ground = W.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.45);
    if (input.jump && this.onGround && !inWater) { this.vy = 5.2; this.onGround = false; }
    this.vy -= 18 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= ground) { this.pos.y = ground; this.vy = 0; this.onGround = true; }
    else if (this.pos.y - ground > 0.05) this.onGround = false;
    if (inWater) { const wy = W.waterY - 1.25; if (this.pos.y < wy) { this.pos.y = wy; this.vy = 0; this.onGround = true; } }
    const lim = 1185;
    this.pos.x = clamp(this.pos.x, -lim, lim); this.pos.z = clamp(this.pos.z, -lim, lim);
    if (this.onGround && this.moving > 0.1) this.bob += dt * this.moving * 2.2;
  }
  collide(obstacles) {
    const W = this.world, r = this.r, out = this._o;
    const feet = this.pos.y;
    for (let iter = 0; iter < 2; iter++) {
      W.boxes.query(this.pos.x, this.pos.z, r + 0.5, out);
      for (const b of out) {
        if (b.y1 < feet + 0.45 || b.y0 > feet + 1.75) continue;
        const qx = clamp(this.pos.x, b.x0, b.x1), qz = clamp(this.pos.z, b.z0, b.z1);
        let dx = this.pos.x - qx, dz = this.pos.z - qz;
        const d = Math.hypot(dx, dz);
        if (d < r) {
          if (d < 1e-5) {
            // inside: push out along shortest axis
            const l = this.pos.x - b.x0, rr = b.x1 - this.pos.x, u = this.pos.z - b.z0, dd = b.z1 - this.pos.z;
            const m = Math.min(l, rr, u, dd);
            if (m === l) this.pos.x = b.x0 - r; else if (m === rr) this.pos.x = b.x1 + r; else if (m === u) this.pos.z = b.z0 - r; else this.pos.z = b.z1 + r;
          } else { this.pos.x += (dx / d) * (r - d); this.pos.z += (dz / d) * (r - d); }
        }
      }
      W.circles.query(this.pos.x, this.pos.z, r + 1.5, out);
      for (const c of out) {
        const dx = this.pos.x - c.x, dz = this.pos.z - c.z, d = Math.hypot(dx, dz);
        if (d < r + c.r && d > 1e-5) { this.pos.x += (dx / d) * (r + c.r - d); this.pos.z += (dz / d) * (r + c.r - d); }
      }
      for (const o of obstacles) {
        if (o.obb) {
          const v = o.obb;
          if (feet > v.top) continue;
          const l = v.toLocal(this.pos.x, this.pos.z);
          const hx = v.hx + r, hz = v.hz + r;
          if (Math.abs(l.x) < hx && Math.abs(l.z - v.cz) < hz) {
            const px = hx - Math.abs(l.x), pz = hz - Math.abs(l.z - v.cz);
            if (px < pz) l.x = Math.sign(l.x || 1) * hx; else l.z = v.cz + Math.sign(l.z - v.cz || 1) * hz;
            const w = v.toWorld(l.x, l.z);
            this.pos.x = w.x; this.pos.z = w.z;
          }
        } else {
          const dx = this.pos.x - o.x, dz = this.pos.z - o.z, d = Math.hypot(dx, dz);
          if (d < r + o.r && d > 1e-5) { this.pos.x += (dx / d) * (r + o.r - d); this.pos.z += (dz / d) * (r + o.r - d); }
        }
      }
    }
  }
}
