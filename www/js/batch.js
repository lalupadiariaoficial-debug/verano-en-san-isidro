import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from './textures.js';

// Box with UVs scaled to world size (ts = meters per texture tile)
export function box(w, h, d, ts = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++)
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / ts, (uv.getY(i) * dims[f][1]) / ts);
    }
  return g;
}

export function cyl(rt, rb, h, seg = 12, ts = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (ts) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * Math.PI * 2 * rb) / ts, (uv.getY(i) * h) / ts);
  }
  return g;
}

// Triangle prism (gable end): width w along x, height h, depth d along z, base at y=0
export function prism(w, h, d) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
  return g;
}

function std(o) { return new THREE.MeshStandardMaterial(o); }

// Shared materials
export const M = {};
export function initMaterials() {
  const tx = (k, rep) => {
    const t = T[k];
    const o = {};
    if (t.map) { o.map = t.map; }
    if (t.normal) { o.normalMap = t.normal; }
    return o;
  };
  M.stucco = (color) => {
    M._st = M._st || {};
    if (!M._st[color]) M._st[color] = std({ color, roughness: 0.92, ...tx('stucco') });
    return M._st[color];
  };
  M.adobe = std({ color: '#ffffff', roughness: 0.95, ...tx('adobe') });
  M.tile = std({ color: '#ffffff', roughness: 0.8, ...tx('tile') });
  M.lamina = std({ color: '#ffffff', roughness: 0.55, metalness: 0.5, ...tx('lamina') });
  M.wood = std({ color: '#ffffff', roughness: 0.85, ...tx('wood') });
  M.woodDark = std({ color: '#8a6a50', roughness: 0.85, ...tx('wood') });
  M.concrete = std({ color: '#ffffff', roughness: 0.95, ...tx('concrete') });
  M.stone = std({ color: '#ffffff', roughness: 0.9, ...tx('stone') });
  M.bark = std({ color: '#ffffff', roughness: 0.95, ...tx('bark') });
  M.glass = new THREE.MeshPhysicalMaterial({ color: '#1b2630', roughness: 0.05, metalness: 0.1, envMapIntensity: 1.5 });
  M.glassClear = new THREE.MeshPhysicalMaterial({ color: '#9fb3bf', roughness: 0.02, metalness: 0, transparent: true, opacity: 0.28, envMapIntensity: 1.6, depthWrite: false });
  M.iron = std({ color: '#2a2a2a', roughness: 0.6, metalness: 0.7 });
  M.ironRust = std({ color: '#5a3e2e', roughness: 0.8, metalness: 0.4 });
  M.metal = std({ color: '#a8acae', roughness: 0.35, metalness: 0.9 });
  M.metalDark = std({ color: '#3a3b3c', roughness: 0.55, metalness: 0.8 });
  M.chrome = std({ color: '#e8e8e8', roughness: 0.08, metalness: 1 });
  M.rubber = std({ color: '#141414', roughness: 0.92 });
  M.blackPlastic = std({ color: '#1a1a1a', roughness: 0.6 });
  M.white = std({ color: '#eeeeea', roughness: 0.6 });
  M.red = std({ color: '#9c1e1a', roughness: 0.5 });
  M.redPaint = std({ color: '#b02a20', roughness: 0.4, metalness: 0.2 });
  M.blue = std({ color: '#2a4a8a', roughness: 0.5 });
  M.yellow = std({ color: '#d8a820', roughness: 0.5 });
  M.green = std({ color: '#2f6a3a', roughness: 0.6 });
  M.copper = std({ color: '#b87333', roughness: 0.4, metalness: 0.9 });
  M.fabric = std({ color: '#5a4636', roughness: 1 });
  M.fabricBlue = std({ color: '#35506a', roughness: 1 });
  M.mattress = std({ color: '#d8d0c0', roughness: 1 });
  M.cardboard = std({ color: '#ffffff', roughness: 0.95, map: T.cardboard.map });
  M.tank = std({ color: '#151515', roughness: 0.7 });
  // ventanas que se encienden de noche (tiendas y algunas casas)
  M.glassShop = new THREE.MeshPhysicalMaterial({ color: '#1b2630', roughness: 0.05, metalness: 0.1, envMapIntensity: 1.5, emissive: '#ffcf86', emissiveIntensity: 0 });
  M.glassHome = new THREE.MeshPhysicalMaterial({ color: '#1b2630', roughness: 0.05, metalness: 0.1, envMapIntensity: 1.5, emissive: '#ffb25e', emissiveIntensity: 0 });
  // resplandor cálido que sale por la puerta de las tiendas
  M.doorGlow = new THREE.MeshBasicMaterial({ color: '#ffc77a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  M.lampOn = std({ color: '#fff3d0', emissive: '#ffd890', emissiveIntensity: 0, roughness: 0.4 });
  M.fins = std({ color: '#ffffff', roughness: 0.6, metalness: 0.6, ...tx('fins') });
  M.grille = std({ color: '#ffffff', roughness: 0.5, metalness: 0.6, map: T.grille });
  M.tread = std({ color: '#ffffff', roughness: 0.95, ...tx('tread') });
  M.dirtFloor = std({ color: '#8a7058', roughness: 1, ...tx('concrete') });
  M.oil = std({ color: '#0b0b0b', roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.6 });
  M.hit = new THREE.MeshBasicMaterial({ visible: false });
  M.ghost = new THREE.MeshBasicMaterial({ color: '#7de08a', transparent: true, opacity: 0.25, depthWrite: false });
  M.highlight = new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.55, depthWrite: false });
}

// Accumulates static geometry per material, merged into few draw calls
export class Batcher {
  constructor() {
    this.g = new Map();
    this.base = new THREE.Matrix4();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
  }
  setBase(x, y, z, ry = 0) {
    this._e.set(0, ry, 0);
    this._q.setFromEuler(this._e);
    this.base.compose(this._p.set(x, y, z), this._q, this._s.set(1, 1, 1));
    return this;
  }
  local(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this._e.set(rx, ry, rz);
    this._q.setFromEuler(this._e);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), this._q, new THREE.Vector3(sx, sy, sz));
    return new THREE.Matrix4().multiplyMatrices(this.base, m);
  }
  put(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this.addM(geo, mat, this.local(x, y, z, rx, ry, rz, sx, sy, sz));
  }
  addM(geo, mat, m) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.morphAttributes = {};
    g.groups = [];
    if (!this.g.has(mat)) this.g.set(mat, []);
    this.g.get(mat).push(g);
  }
  // world-space point from local
  pt(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(this.base); }
  // cell > 0: se parte en trozos de cell × cell metros para que la cámara descarte lo que no ve
  build(parent, cast = true, recv = true, cell = 0) {
    const made = [];
    for (const [mat, all] of this.g) {
      const groups = new Map();
      if (cell > 0) {
        for (const g of all) {
          if (!g.boundingSphere) g.computeBoundingSphere();
          const c = g.boundingSphere.center, k = Math.floor(c.x / cell) * 10007 + Math.floor(c.z / cell);
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(g);
        }
      } else groups.set(0, all);
      for (const list of groups.values()) { const m = this.buildOne(parent, mat, list, cast, recv); if (m) made.push(m); }
    }
    this.g.clear();
    return made;
  }
  buildOne(parent, mat, list, cast, recv) {
    {
      const merged = mergeGeometries(list, false);
      if (!merged) return;
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = cast && !mat.transparent;
      m.receiveShadow = recv;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      parent.add(m);
      for (const g of list) g.dispose();
      return m;
    }
  }
}
