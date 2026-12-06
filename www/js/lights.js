import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from './batch.js';

// Iluminación de noche: charcos de luz bajo los faroles, halos, ventanas y letreros encendidos,
// y unas cuantas luces reales que siguen al jugador (las más cercanas), para no cargar el teléfono.

// qué tan de noche es (0 = día, 1 = noche cerrada); lo comparten los haces de los faros
export const NIGHT = { u: { value: 0 } };

function radialTex(stops, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let _glow = null;
export function glowTex() {
  return _glow || (_glow = radialTex([[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(255,255,255,0.75)'], [0.35, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']]));
}

// halo pegado a un faro (sprite aditivo)
export function glowSprite(color, size) {
  const m = new THREE.SpriteMaterial({ map: glowTex(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 });
  const s = new THREE.Sprite(m);
  s.scale.set(size, size, 1);
  s.renderOrder = 2;
  return s;
}

// cono de luz visible delante de un faro: se desvanece con la distancia y en los bordes
export function beamMesh(length, radius, color, strength = 1) {
  const g = new THREE.CylinderGeometry(radius * 0.06, radius, length, 20, 6, true);
  g.translate(0, -length / 2, 0);
  g.rotateX(-Math.PI / 2); // la punta en el origen, abre hacia +z
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOn: { value: 0 }, uLen: { value: length }, uDark: NIGHT.u, uK: { value: strength } },
    vertexShader: `
      varying float vAlong; varying vec3 vN; varying vec3 vV;
      uniform float uLen;
      void main() {
        vAlong = clamp(position.z / uLen, 0.0, 1.0);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      varying float vAlong; varying vec3 vN; varying vec3 vV;
      uniform vec3 uColor; uniform float uOn; uniform float uDark; uniform float uK;
      void main() {
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float fall = pow(1.0 - vAlong, 1.8) * smoothstep(0.0, 0.08, vAlong);
        float a = edge * fall * uOn * uDark * uK * 0.22;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = 3;
  m.frustumCulled = false;
  m.userData.noHit = true;
  return m;
}

export class NightLights {
  constructor(world, scene, mobile) {
    this.W = world;
    this.scene = scene;
    const W = world;
    const inside = (x, z) => W.footprints.some((f) => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1);
    this.lamps = W.lamps.map((p) => ({ p, indoor: inside(p.x, p.z) }));

    // --- charcos de luz en el piso (se amoldan al terreno) ---
    const pools = [];
    for (const l of this.lamps) {
      const h = l.p.y - W.groundAt(l.p.x, l.p.z, l.p.y - 0.5);
      pools.push({ x: l.p.x, z: l.p.z, r: l.indoor ? 3.6 : Math.min(9, 2.4 + h * 1.1), maxY: l.p.y - 0.5, k: l.indoor ? 0.7 : 1 });
    }
    pools.push(...(W.pools || []));
    const geos = pools.map((pl) => this.poolGeo(pl));
    const poolTex = radialTex([[0, 'rgba(255,255,255,0.9)'], [0.25, 'rgba(255,255,255,0.55)'], [0.6, 'rgba(255,255,255,0.14)'], [1, 'rgba(255,255,255,0)']]);
    this.poolTex = poolTex;
    this.poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: '#ffc982', vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.pools = new THREE.Mesh(mergeGeometries(geos), this.poolMat);
    this.pools.renderOrder = 1;
    this.pools.visible = false;
    this.pools.userData.noHit = true;
    scene.add(this.pools);

    // --- halos en los focos de afuera ---
    const out = this.lamps.filter((l) => !l.indoor);
    const hp = new Float32Array(out.length * 3);
    out.forEach((l, i) => { hp[i * 3] = l.p.x; hp[i * 3 + 1] = l.p.y + 0.2; hp[i * 3 + 2] = l.p.z; });
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(hp, 3));
    this.haloMat = new THREE.PointsMaterial({ map: glowTex(), color: '#ffd9a0', size: 2.6, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.halos = new THREE.Points(hg, this.haloMat);
    this.halos.visible = false;
    this.halos.renderOrder = 2;
    scene.add(this.halos);

    // --- unas cuantas luces reales en los faroles más cercanos ---
    this.real = [];
    for (let i = 0; i < (mobile ? 4 : 6); i++) {
      const p = new THREE.PointLight('#ffcf8a', 0, 20, 1.5);
      p.position.set(0, -1000, 0);
      scene.add(p);
      this.real.push(p);
    }
    this._t = 99;
    this.dark = 0;
  }

  poolGeo(pl) {
    const W = this.W, S = 8;
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) {
      const u = i / S, v = j / S;
      const x = pl.x + (u - 0.5) * 2 * pl.r, z = pl.z + (v - 0.5) * 2 * pl.r;
      pos.push(x, W.groundAt(x, z, pl.maxY) + 0.07, z);
      uv.push(u, v);
    }
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const a = j * (S + 1) + i, b = a + 1, c = a + S + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    // la intensidad de cada charco va en el color de vértice
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(pl.k ?? 1), 3));
    g.setIndex(idx);
    return g;
  }

  // focos de la casa (con apagador): cada uno con su charco de luz y su halo
  buildHome() {
    const W = this.W;
    this.home = (W.homeLamps || []).map((h) => {
      const o = { h, pool: null, halo: null };
      if (h.out) {
        const mat = this.poolMat.clone();
        o.pool = new THREE.Mesh(this.poolGeo({ x: h.px, z: h.pz, r: h.r, maxY: h.p.y - 0.5, k: 1 }), mat);
        o.pool.renderOrder = 1; o.pool.visible = false;
        this.scene.add(o.pool);
        o.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#ffd9a0', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
        const s = h.key === 'yard' ? 2.4 : 1.3;
        o.halo.scale.set(s, s, 1);
        o.halo.position.copy(h.p).y += 0.2;
        o.halo.visible = false; o.halo.renderOrder = 2;
        this.scene.add(o.halo);
      }
      return o;
    });
  }

  // dark: 0..1 · isOn(key): si ese foco de la casa está prendido
  update(dt, dark, cam, isOn = () => false) {
    if (!this.home) this.buildHome();
    for (const [k, m] of Object.entries(this.W.lampMats || {})) m.emissiveIntensity = isOn(k) ? 5 : 0;
    for (const o of this.home) {
      if (!o.pool) continue;
      const on = isOn(o.h.key) && dark > 0.02;
      o.pool.visible = o.halo.visible = on;
      o.pool.material.opacity = (o.h.key === 'yard' ? 0.95 : 0.8) * dark;
      o.halo.material.opacity = 0.9 * dark;
    }
    this.dark = dark;
    NIGHT.u.value = dark;
    const on = dark > 0.02;
    this.pools.visible = this.halos.visible = on;
    this.poolMat.opacity = 0.75 * dark;
    this.haloMat.opacity = 0.9 * dark;
    M.glassShop.emissiveIntensity = 1.4 * dark;
    M.glassHome.emissiveIntensity = 0.9 * dark;
    M.doorGlow.opacity = 0.32 * dark;
    for (const m of this.W.signMats || []) m.emissiveIntensity = 0.55 * dark;
    // reasignar las luces reales cada medio segundo
    this._t += dt;
    if (on && this._t > 0.5) {
      this._t = 0;
      const c = cam;
      const cands = this.lamps.slice();
      for (const o of this.home) if (o.h.out && isOn(o.h.key)) cands.push({ p: o.h.p, indoor: false, dist: o.h.dist, home: true, k: o.h.key === 'yard' ? 3.2 : 1.4 });
      const near = cands
        .map((l) => ({ l, d: (l.p.x - c.x) ** 2 + (l.p.z - c.z) ** 2 + (l.p.y - c.y) ** 2 * 4 - (l.home ? 400 : 0) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, this.real.filter((p) => p.visible).length);
      this.real.forEach((p, i) => {
        const n = near[i];
        if (n) { p.position.copy(n.l.p); p.userData.k = n.l.k || (n.l.indoor ? 0.8 : 1); p.distance = n.l.dist || (n.l.indoor ? 12 : 20); } else p.userData.k = 0;
      });
    }
    for (const p of this.real) p.intensity = on ? 22 * dark * (p.userData.k ?? 0) : 0;
  }
}
