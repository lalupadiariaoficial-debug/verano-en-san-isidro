import * as THREE from 'three';
import { DEFS, boltMeshes, updateBoltVisual } from './parts.js';
import { M } from './batch.js';

export class Items {
  constructor(scene) {
    this.scene = scene;
    this.all = new Map();
    this.next = 1;
    this._v = new THREE.Vector3();
  }
  create(id, opts = {}) {
    const def = DEFS[id];
    if (!def) throw new Error('def ' + id);
    const item = {
      uid: opts.uid || this.next++, id, def,
      cond: opts.cond ?? 100,
      bolts: new Array(def.bolts ? def.bolts.length : 0).fill(0),
      boltObjs: [],
      data: JSON.parse(JSON.stringify({ ...(def.data || {}), ...(opts.data || {}) })),
      loc: { t: 'none' },
    };
    if (item.uid >= this.next) this.next = item.uid + 1;
    const g = def.build();
    item.mesh = g;
    if (def.pickR) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(def.pickR, 6, 4), M.hit);
      g.add(p);
    }
    boltMeshes(g, def, item);
    g.traverse((o) => { o.userData.item = item; });
    this.all.set(item.uid, item);
    updateBoltVisual(item);
    return item;
  }
  placeWorld(item, x, surfaceY, z, ry = 0) {
    item.mesh.removeFromParent();
    this.scene.add(item.mesh);
    item.mesh.position.set(x, surfaceY + item.def.size[1] / 2 + 0.002, z);
    item.mesh.rotation.set(0, ry, 0);
    item.mesh.scale.setScalar(1);
    item.loc = { t: 'world' };
    updateBoltVisual(item);
  }
  placeBed(item, truck, lx, lz, ry = 0) {
    item.mesh.removeFromParent();
    truck.body.add(item.mesh);
    item.mesh.position.set(lx, 0.925 + item.def.size[1] / 2, lz);
    item.mesh.rotation.set(0, ry, 0);
    item.mesh.scale.setScalar(1);
    item.loc = { t: 'bed' };
    updateBoltVisual(item);
  }
  placeTrailer(item, trailer, lx, lz, ry = 0) {
    item.mesh.removeFromParent();
    trailer.body.add(item.mesh);
    item.mesh.position.set(lx, 0.47 + item.def.size[1] / 2 + 0.002, lz);
    item.mesh.rotation.set(0, ry, 0);
    item.mesh.scale.setScalar(1);
    item.loc = { t: 'trailer' };
    updateBoltVisual(item);
  }
  destroy(item) {
    item.mesh.removeFromParent();
    this.all.delete(item.uid);
  }
  worldPos(item, out = this._v) { return item.mesh.getWorldPosition(out); }
  *near(x, z, r, filter) {
    const v = this._v;
    for (const it of this.all.values()) {
      if (it.loc.t === 'held' || it.loc.t === 'none') continue;
      it.mesh.getWorldPosition(v);
      if ((v.x - x) ** 2 + (v.z - z) ** 2 < r * r && (!filter || filter(it))) yield it;
    }
  }
  serialize() {
    const out = [];
    for (const it of this.all.values()) {
      const o = { uid: it.uid, id: it.id, cond: it.cond, data: it.data, bolts: it.bolts };
      const p = it.mesh.position;
      if (it.loc.t === 'slot') o.loc = { t: 'slot', host: it.loc.host, slot: it.loc.slot };
      else if (it.loc.t === 'bed') o.loc = { t: 'bed', p: [p.x, p.y, p.z], r: it.mesh.rotation.y };
      else if (it.loc.t === 'trailer') o.loc = { t: 'trailer', p: [p.x, p.y, p.z], r: it.mesh.rotation.y };
      else if (it.loc.t === 'world') o.loc = { t: 'world', p: [p.x, p.y, p.z], r: it.mesh.rotation.y };
      else if (it.loc.t === 'held') o.loc = { t: 'held' };
      else continue;
      if (it.loc.host === 'customer') continue;
      out.push(o);
    }
    return out;
  }
}
