import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Clima: tormentas de verano (casi siempre por la tarde), suelo mojado y lodo.
// La lluvia de cada día sale de una semilla por día: siempre es la misma para ese día.
// ---------------------------------------------------------------------------
function rnd(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// lo que va a llover el día d: lista de { a, b (minutos del día), i (intensidad) }
export function dayPlan(d) {
  if (d < 2) return []; // los primeros días están despejados
  const R = rnd(d * 7919 + 17);
  const out = [];
  if (R() < 0.33) { // tormenta de la tarde
    const a = (13 + R() * 6) * 60, len = 35 + R() * 120;
    out.push({ a, b: a + len, i: 0.45 + R() * 0.55 });
  }
  if (R() < 0.12) { // lloviznita de madrugada
    const a = (1 + R() * 4) * 60;
    out.push({ a, b: a + 40 + R() * 90, i: 0.2 + R() * 0.25 });
  }
  return out;
}
export function forecast(d) {
  const p = dayPlan(d);
  if (!p.length) return 'Despejado, sin lluvia.';
  const t = p.map((e) => {
    const h = Math.floor(e.a / 60), k = e.i > 0.75 ? 'tormenta fuerte' : e.i > 0.45 ? 'tormenta' : 'llovizna';
    return `${k} como a las ${h > 12 ? h - 12 : h} ${h >= 12 ? 'de la tarde' : 'de la madrugada'}`;
  });
  return 'Se espera ' + t.join(' y ') + '.';
}
function rainAt(minutes) {
  const d = Math.floor(minutes / 1440), m = minutes - d * 1440;
  let r = 0;
  for (const e of dayPlan(d)) {
    const ramp = 12;
    const k = Math.min(1, (m - e.a) / ramp, (e.b - m) / ramp);
    if (k > 0) r = Math.max(r, e.i * k);
  }
  return r;
}

const VS = `
uniform vec3 uCam; uniform float uTime; uniform float uMinR; uniform float uAmt;
attribute vec3 seed; attribute float tip;
varying float vA;
void main() {
  float idx = seed.z;
  vec3 c = uCam;
  float x = c.x + mod(seed.x - c.x + 24.0, 48.0) - 24.0;
  float z = c.z + mod(position.x - c.z + 24.0, 48.0) - 24.0;
  float y = c.y + mod(seed.y - uTime * 17.0, 30.0) - 12.0;
  float hd = length(vec2(x - c.x, z - c.z));
  if (idx > uAmt || hd < uMinR) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
  vec3 p = vec3(x + tip * 0.05, y + tip * 0.55, z + tip * 0.02);
  vA = 0.35 * (1.0 - smoothstep(14.0, 24.0, hd));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FS = `
varying float vA;
void main() { if (vA <= 0.0) discard; gl_FragColor = vec4(0.72, 0.78, 0.86, vA); }`;

export class Weather {
  constructor(game) {
    this.g = game;
    this.rain = 0; this.flash = 0; this.thunderT = 0;
    const N = 3200, seed = new Float32Array(N * 2 * 3), tip = new Float32Array(N * 2), pos = new Float32Array(N * 2 * 3);
    for (let i = 0; i < N; i++) {
      const sx = Math.random() * 48, sy = Math.random() * 30, sz = Math.random() * 48, k = i / N;
      for (let j = 0; j < 2; j++) { const o = (i * 2 + j) * 3; seed[o] = sx; seed[o + 1] = sy; seed[o + 2] = k; pos[o] = sz; tip[i * 2 + j] = j; }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
    this.u = { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uMinR: { value: 0 }, uAmt: { value: 0 } };
    this.drops = new THREE.LineSegments(geo, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: false }));
    this.drops.frustumCulled = false; this.drops.visible = false; this.drops.renderOrder = 5;
    game.scene.add(this.drops);
  }
  get st() { const s = this.g.state; return s.weather || (s.weather = { wet: 0 }); }

  // gm = minutos de juego que pasaron
  update(dt, gm, t) {
    const g = this.g, W = g.world, st = this.st;
    const r = rainAt(g.state.minutes);
    this.rain = r;
    // el suelo se moja con la lluvia y se seca despacio (más rápido con sol)
    if (r > 0.05) st.wet = Math.min(1, st.wet + (gm * r) / 22);
    else { const h = (g.state.minutes % 1440) / 60, sunny = h > 9 && h < 18; st.wet = Math.max(0, st.wet - gm / (sunny ? 170 : 420)); }
    W.wet = st.wet; W.rain = r;
    // gotas
    this.drops.visible = r > 0.02;
    if (this.drops.visible) {
      this.u.uTime.value = t;
      this.u.uAmt.value = r;
      g.camera.getWorldPosition(this.u.uCam.value);
      this.u.uMinR.value = g.busMode === 'drive' ? 5.5 : g.driving ? 1.9 : g.under ? 2.5 : 0;
    }
    // el piso mojado se ve más oscuro y brilla
    const wet = st.wet;
    if (W.terrainMat) W.terrainMat.color.setScalar(1 - 0.25 * wet);
    if (W.roadMats) {
      W.roadMats[1].color.setScalar(1 - 0.35 * wet);
      W.roadMats[2].color.setScalar(1 - 0.22 * wet); W.roadMats[2].roughness = 0.85 - 0.5 * wet;
      W.roadMats[3].color.setScalar(1 - 0.2 * wet); W.roadMats[3].roughness = 0.9 - 0.45 * wet;
    }
    // relámpagos y truenos en tormenta fuerte
    this.flash = Math.max(0, this.flash - dt * 4);
    if (r > 0.7 && Math.random() < dt * 0.05) { this.flash = 1; this.thunderT = 1 + Math.random() * 4; }
    if (this.thunderT > 0) { this.thunderT -= dt; if (this.thunderT <= 0) g.audio.thunder?.(0.5 + Math.random() * 0.5); }
    g.audio.rain?.(r * (g.inVehicle ? 0.55 : 1));
  }

  // nublado: menos sol, más neblina y cielo gris (después de updateSky)
  applySky() {
    const g = this.g, r = this.rain, wetSky = Math.max(r, this.st.wet * 0.25);
    const u = g.sky.material.uniforms;
    if (wetSky <= 0.001 && this.flash <= 0) { g.scene.fog.density = 0.0011; u.turbidity.value = 5; u.rayleigh.value = 1.4; return; }
    g.sun.intensity *= 1 - 0.8 * wetSky;
    g.hemi.intensity = g.hemi.intensity * (1 - 0.3 * wetSky) + this.flash * 2.5;
    g.renderer.toneMappingExposure *= 1 - 0.15 * wetSky;
    g.scene.fog.density = 0.0011 * (1 + 3.5 * r);
    const fc = g.scene.fog.color, L = (fc.r + fc.g + fc.b) / 3 * 0.8, grey = this._grey || (this._grey = new THREE.Color());
    fc.lerp(grey.setRGB(L * 0.95, L, L * 1.05), 0.7 * r);
    u.turbidity.value = 5 + 15 * wetSky; u.rayleigh.value = 1.4 * (1 - 0.7 * wetSky);
  }
}
