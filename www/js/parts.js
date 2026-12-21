import * as THREE from 'three';
import { box, cyl, M } from './batch.js';
import { labelTex } from './textures.js';

export const BOLT_MAX = 6;

function mesh(g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  o.castShadow = true; o.receiveShadow = true;
  return o;
}
function grp(...ch) { const g = new THREE.Group(); ch.forEach((c) => g.add(c)); return g; }
const X = [1, 0, 0], NX = [-1, 0, 0], Y = [0, 1, 0], NY = [0, -1, 0], Z = [0, 0, 1];
const b = (x, y, z, a) => [x, y, z, ...a];

// Lazily-made shared materials for parts
const PM = {};
function pm() {
  if (PM.ok) return PM;
  PM.ok = true;
  PM.iron = new THREE.MeshStandardMaterial({ color: '#3d3e40', roughness: 0.65, metalness: 0.75 });
  PM.alu = new THREE.MeshStandardMaterial({ color: '#b0b2b2', roughness: 0.42, metalness: 0.85 });
  PM.gold = new THREE.MeshStandardMaterial({ color: '#b89a5a', roughness: 0.35, metalness: 0.9 });
  PM.valve = new THREE.MeshStandardMaterial({ color: '#8f1b17', roughness: 0.35, metalness: 0.3 });
  PM.gasket = new THREE.MeshStandardMaterial({ color: '#7d6a4f', roughness: 0.8, metalness: 0.3 });
  PM.ceramic = new THREE.MeshStandardMaterial({ color: '#efefe8', roughness: 0.3 });
  PM.blue = new THREE.MeshStandardMaterial({ color: '#1d3f8a', roughness: 0.4, metalness: 0.2 });
  PM.orange = new THREE.MeshStandardMaterial({ color: '#d0631a', roughness: 0.4, metalness: 0.2 });
  PM.rust = new THREE.MeshStandardMaterial({ color: '#5b4033', roughness: 0.85, metalness: 0.5 });
  PM.bolt = new THREE.MeshStandardMaterial({ color: '#8d8f90', roughness: 0.3, metalness: 0.95 });
  PM.boltLoose = new THREE.MeshStandardMaterial({ color: '#c9a03a', roughness: 0.3, metalness: 0.9 });
  PM.batt = new THREE.MeshStandardMaterial({ color: '#202225', roughness: 0.5, map: labelTex('BATERÍA 12V', '#202225', '#e8c040') });
  PM.food = new THREE.MeshStandardMaterial({ color: '#e8d2a0', roughness: 0.8 });
  PM.can = new THREE.MeshStandardMaterial({ color: '#c01818', roughness: 0.3, metalness: 0.6 });
  PM.bottle = new THREE.MeshStandardMaterial({ color: '#9ec8e0', roughness: 0.1, transparent: true, opacity: 0.7 });
  PM.oilJug = new THREE.MeshStandardMaterial({ color: '#d9b520', roughness: 0.5, map: labelTex('ACEITE 4L', '#d9b520', '#222') });
  PM.coolJug = new THREE.MeshStandardMaterial({ color: '#2fa34a', roughness: 0.5, map: labelTex('ANTICONG.', '#2fa34a', '#fff') });
  PM.gasCan = new THREE.MeshStandardMaterial({ color: '#b31d16', roughness: 0.5, metalness: 0.2 });
  PM.paper = new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.9 });
  PM.coffee = new THREE.MeshStandardMaterial({ color: '#7a4a2a', roughness: 0.6 });
  PM.meat = new THREE.MeshStandardMaterial({ color: '#a8403a', roughness: 0.7 });
  PM.bean = new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.9 });
  PM.tomato = new THREE.MeshStandardMaterial({ color: '#c8321e', roughness: 0.5 });
  PM.chile = new THREE.MeshStandardMaterial({ color: '#3f8a2a', roughness: 0.5 });
  PM.cheese = new THREE.MeshStandardMaterial({ color: '#f2eedc', roughness: 0.7 });
  PM.hay = new THREE.MeshStandardMaterial({ color: '#c9b064', roughness: 1 });
  PM.fish = new THREE.MeshStandardMaterial({ color: '#8a9aa0', roughness: 0.35, metalness: 0.4 });
  PM.tupper = new THREE.MeshStandardMaterial({ color: '#d8e4ea', roughness: 0.3, transparent: true, opacity: 0.85 });
  return PM;
}

const tire = (r, w, tt) => {
  const P = pm();
  const g = grp();
  const t = new THREE.CylinderGeometry(r, r, w, 28, 1);
  const tm = mesh(t, M.tread, 0, 0, 0, 0, 0, Math.PI / 2);
  // scale tread uv
  const uv = t.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (tt ? 3 : 4), uv.getY(i));
  g.add(tm);
  g.add(mesh(new THREE.TorusGeometry(r - 0.02, w * 0.28, 8, 28), M.rubber, 0, 0, 0, 0, Math.PI / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.01, 20), tt ? M.metalDark : M.metal, 0, 0, 0, 0, 0, Math.PI / 2));
  g.add(mesh(new THREE.CylinderGeometry(r * 0.25, r * 0.3, 0.06, 16), M.chrome, w / 2, 0, 0, 0, 0, Math.PI / 2));
  return g;
};

// ---------- definitions ----------
// size: [w,h,d] resting bounds; bolts: [x,y,z, ax,ay,az]
export const DEFS = {
  empaque: { name: 'Empaque de culata', kind: 'empaque', price: 380, size: [0.5, 0.012, 0.7], bolts: [], build: () => grp(mesh(box(0.5, 0.008, 0.7), pm().gasket)) },
  culata: {
    name: 'Culata', kind: 'culata', price: 2900, size: [0.5, 0.14, 0.7],
    bolts: [-0.27, -0.09, 0.09, 0.27].flatMap((z) => [b(0.18, 0.07, z, Y), b(-0.18, 0.07, z, Y)]),
    build: () => grp(mesh(box(0.5, 0.14, 0.7), pm().alu), mesh(box(0.46, 0.02, 0.66), pm().iron, 0, -0.06, 0)),
  },
  tapa: {
    name: 'Tapa de punterías', kind: 'tapa', price: 650, size: [0.42, 0.07, 0.62],
    bolts: [-0.25, 0, 0.25].flatMap((z) => [b(0.19, 0.035, z, Y), b(-0.19, 0.035, z, Y)]),
    build: () => grp(mesh(box(0.42, 0.07, 0.62), pm().valve), mesh(cyl(0.035, 0.035, 0.03, 12), M.blackPlastic, 0.08, 0.045, 0.15)),
  },
  bujia: {
    name: 'Bujía', kind: 'bujia', price: 65, size: [0.09, 0.025, 0.025], bolts: [b(-0.025, 0, 0, NX)],
    build: () => grp(mesh(cyl(0.008, 0.008, 0.035, 8), M.metal, 0.03, 0, 0, 0, 0, Math.PI / 2), mesh(cyl(0.011, 0.011, 0.045, 10), pm().ceramic, -0.02, 0, 0, 0, 0, Math.PI / 2)),
  },
  cables: {
    name: 'Cables de bujía', kind: 'cables', price: 320, size: [0.2, 0.05, 0.4], bolts: [],
    build: () => { const g = grp(); for (let i = 0; i < 4; i++) g.add(mesh(cyl(0.007, 0.007, 0.5, 5), M.rubber, -0.02 * i, 0, 0.08 * i - 0.06, Math.PI / 2 - 0.3, 0.3, 0)); return g; },
  },
  distribuidor: {
    name: 'Distribuidor', kind: 'distribuidor', price: 900, size: [0.1, 0.16, 0.1], bolts: [b(0.055, -0.05, 0, Y)],
    build: () => grp(mesh(cyl(0.035, 0.03, 0.12, 12), pm().alu, 0, -0.02, 0), mesh(cyl(0.05, 0.045, 0.05, 12), M.red, 0, 0.05, 0), mesh(box(0.04, 0.01, 0.03), pm().alu, 0.055, -0.06, 0)),
  },
  admision: {
    name: 'Múltiple de admisión', kind: 'admision', price: 1100, size: [0.1, 0.12, 0.6], bolts: [b(0.05, 0.035, -0.2, X), b(0.05, 0.035, 0.2, X), b(0.05, -0.035, -0.2, X), b(0.05, -0.035, 0.2, X)],
    build: () => { const g = grp(mesh(box(0.06, 0.12, 0.6), pm().alu)); for (let i = 0; i < 4; i++) g.add(mesh(cyl(0.022, 0.022, 0.08, 8), pm().alu, -0.04, 0, -0.22 + i * 0.146, 0, 0, Math.PI / 2)); return g; },
  },
  carb: {
    name: 'Carburador de serie', kind: 'carb', price: 1500, power: 1, size: [0.16, 0.13, 0.16], bolts: [b(0.06, 0.065, 0.06, Y), b(-0.06, 0.065, 0.06, Y), b(0.06, 0.065, -0.06, Y), b(-0.06, 0.065, -0.06, Y)],
    build: () => grp(mesh(box(0.14, 0.12, 0.14), pm().gold), mesh(cyl(0.04, 0.04, 0.02, 12), M.metalDark, 0, 0.065, 0)),
  },
  carb_doble: {
    name: 'Carburador doble cuerpo (+25% potencia)', kind: 'carb', price: 4200, power: 1.25, size: [0.2, 0.15, 0.24], mod: true, bolts: [b(0.08, 0.075, 0.1, Y), b(-0.08, 0.075, 0.1, Y), b(0.08, 0.075, -0.1, Y), b(-0.08, 0.075, -0.1, Y)],
    build: () => grp(mesh(box(0.18, 0.14, 0.22), pm().alu), mesh(cyl(0.04, 0.04, 0.02, 12), M.chrome, 0, 0.075, 0.05), mesh(cyl(0.04, 0.04, 0.02, 12), M.chrome, 0, 0.075, -0.05)),
  },
  filtro_aire: {
    name: 'Filtro de aire', kind: 'filtro_aire', price: 250, size: [0.34, 0.06, 0.34], bolts: [b(0, 0.035, 0, Y)],
    build: () => grp(mesh(cyl(0.17, 0.17, 0.06, 24), M.metalDark), mesh(cyl(0.172, 0.172, 0.025, 24), M.chrome, 0, 0, 0)),
  },
  escape_mult: {
    name: 'Múltiple de escape', kind: 'escape_mult', price: 1200, size: [0.08, 0.1, 0.6], bolts: [b(-0.045, 0.03, -0.2, NX), b(-0.045, 0.03, 0.2, NX), b(-0.045, -0.03, -0.2, NX), b(-0.045, -0.03, 0.2, NX)],
    build: () => grp(mesh(box(0.08, 0.1, 0.6), pm().rust), mesh(cyl(0.035, 0.035, 0.3, 8), pm().rust, -0.02, -0.15, 0.05, 0, 0, 0)),
  },
  escape: {
    name: 'Tubo de escape con mofle', kind: 'escape', price: 1600, power: 1, size: [0.22, 0.16, 2.6], bolts: [b(-0.05, 0, 1.0, NX), b(-0.05, 0, 0, NX), b(-0.05, 0, -1.0, NX)],
    build: () => grp(mesh(cyl(0.035, 0.035, 2.6, 8), pm().rust, 0, 0, 0, Math.PI / 2, 0, 0), mesh(box(0.2, 0.14, 0.6), pm().rust, 0, 0, -0.3)),
  },
  escape_dep: {
    name: 'Escape deportivo (+8% potencia, ruidoso)', kind: 'escape', price: 3500, power: 1.08, loud: true, mod: true, size: [0.22, 0.16, 2.6], bolts: [b(-0.05, 0, 1.0, NX), b(-0.05, 0, 0, NX), b(-0.05, 0, -1.0, NX)],
    build: () => grp(mesh(cyl(0.045, 0.045, 2.6, 10), M.chrome, 0, 0, 0, Math.PI / 2, 0, 0), mesh(cyl(0.09, 0.09, 0.5, 14), M.chrome, 0, 0, -0.4, Math.PI / 2, 0, 0), mesh(cyl(0.06, 0.07, 0.2, 12), M.metalDark, 0, 0, -1.35, Math.PI / 2, 0, 0)),
  },
  bomba_agua: {
    name: 'Bomba de agua', kind: 'bomba_agua', price: 850, size: [0.3, 0.22, 0.1], bolts: [b(0.12, 0.08, 0.05, Z), b(-0.12, 0.08, 0.05, Z), b(0.12, -0.08, 0.05, Z), b(-0.12, -0.08, 0.05, Z)],
    build: () => grp(mesh(box(0.3, 0.22, 0.06), pm().alu), mesh(cyl(0.07, 0.07, 0.03, 16), M.metal, 0, 0, 0.05, Math.PI / 2, 0, 0)),
  },
  alternador: {
    name: 'Alternador', kind: 'alternador', price: 1800, size: [0.18, 0.18, 0.16], bolts: [b(0, 0.085, 0.06, Z), b(0, -0.085, 0.06, Z)],
    build: () => grp(mesh(cyl(0.085, 0.085, 0.14, 16), pm().alu, 0, 0, 0, Math.PI / 2, 0, 0), mesh(cyl(0.04, 0.04, 0.03, 12), M.metalDark, 0, 0, 0.085, Math.PI / 2, 0, 0)),
  },
  banda: {
    name: 'Banda del ventilador', kind: 'banda', price: 180, size: [0.4, 0.2, 0.02], bolts: [b(0.2, 0, 0.012, Z)],
    build: () => { const t = mesh(new THREE.TorusGeometry(0.12, 0.007, 6, 32), M.rubber); t.scale.set(1.5, 0.8, 1); return grp(t); },
  },
  radiador: {
    name: 'Radiador', kind: 'radiador', price: 2200, size: [0.7, 0.5, 0.06], bolts: [b(0.33, 0.22, 0.03, Z), b(-0.33, 0.22, 0.03, Z), b(0.33, -0.22, 0.03, Z), b(-0.33, -0.22, 0.03, Z)],
    build: () => grp(mesh(box(0.64, 0.46, 0.04), M.fins), mesh(box(0.7, 0.05, 0.06), M.metalDark, 0, 0.25, 0), mesh(box(0.7, 0.05, 0.06), M.metalDark, 0, -0.25, 0), mesh(cyl(0.025, 0.025, 0.03, 10), M.metal, 0.2, 0.29, 0)),
  },
  manguera_sup: {
    name: 'Manguera superior del radiador', kind: 'manguera_sup', price: 160, size: [0.05, 0.05, 0.3], bolts: [b(0, 0.03, 0.12, Y), b(0, 0.03, -0.12, Y)],
    build: () => grp(mesh(cyl(0.025, 0.025, 0.3, 8), M.rubber, 0, 0, 0, Math.PI / 2, 0, 0)),
  },
  manguera_inf: {
    name: 'Manguera inferior del radiador', kind: 'manguera_inf', price: 160, size: [0.05, 0.05, 0.3], bolts: [b(0, 0.03, 0.12, Y), b(0, 0.03, -0.12, Y)],
    build: () => grp(mesh(cyl(0.025, 0.025, 0.3, 8), M.rubber, 0, 0, 0, Math.PI / 2, 0, 0)),
  },
  marcha: {
    name: 'Marcha (motor de arranque)', kind: 'marcha', price: 1700, size: [0.12, 0.12, 0.24], bolts: [b(0.065, 0.03, 0.08, X), b(0.065, -0.03, 0.08, X)],
    build: () => grp(mesh(cyl(0.055, 0.055, 0.22, 14), M.metalDark, 0, 0, 0, Math.PI / 2, 0, 0), mesh(cyl(0.03, 0.03, 0.1, 10), M.metal, 0, 0.07, 0.02, Math.PI / 2, 0, 0)),
  },
  bateria: {
    name: 'Batería 12V', kind: 'bateria', price: 1900, size: [0.25, 0.22, 0.32], bolts: [b(0.07, 0.12, 0.1, Y), b(-0.07, 0.12, 0.1, Y)], data: { charge: 100 },
    build: () => grp(mesh(box(0.25, 0.22, 0.32), pm().batt), mesh(cyl(0.012, 0.012, 0.02, 8), M.red, 0.07, 0.115, 0.1), mesh(cyl(0.012, 0.012, 0.02, 8), M.blackPlastic, -0.07, 0.115, 0.1)),
  },
  bomba_gas: {
    name: 'Bomba de gasolina', kind: 'bomba_gas', price: 600, size: [0.1, 0.1, 0.1], bolts: [b(0.055, 0.03, 0, X), b(0.055, -0.03, 0, X)],
    build: () => grp(mesh(box(0.08, 0.1, 0.1), pm().alu), mesh(cyl(0.008, 0.008, 0.08, 6), M.metal, 0, 0.06, 0.03)),
  },
  filtro_aceite: {
    name: 'Filtro de aceite', kind: 'filtro_aceite', price: 120, size: [0.11, 0.1, 0.1], bolts: [b(-0.06, 0, 0, NX)],
    build: () => grp(mesh(cyl(0.048, 0.048, 0.11, 14), pm().blue, 0, 0, 0, 0, 0, Math.PI / 2)),
  },
  tapon: {
    name: 'Tapón del cárter', kind: 'tapon', price: 40, size: [0.03, 0.02, 0.03], pickR: 0.06, bolts: [b(0, -0.012, 0, NY)],
    build: () => grp(mesh(cyl(0.012, 0.012, 0.02, 8), M.metal)),
  },
  llanta: {
    name: 'Llanta de serie', kind: 'llanta', price: 1400, radius: 0.38, grip: 1, size: [0.24, 0.76, 0.76],
    bolts: [0, 1, 2, 3, 4].map((i) => b(0.125, Math.cos((i / 5) * 6.283) * 0.07, Math.sin((i / 5) * 6.283) * 0.07, X)),
    build: () => tire(0.38, 0.24, false),
  },
  llanta_tt: {
    name: 'Llanta todoterreno (más agarre, eleva)', kind: 'llanta', price: 3200, radius: 0.42, grip: 1.25, offroad: true, mod: true, size: [0.3, 0.84, 0.84],
    bolts: [0, 1, 2, 3, 4].map((i) => b(0.155, Math.cos((i / 5) * 6.283) * 0.07, Math.sin((i / 5) * 6.283) * 0.07, X)),
    build: () => tire(0.42, 0.3, true),
  },
  llanta_auto: {
    name: 'Llanta de auto', kind: 'llanta_auto', price: 900, radius: 0.31, size: [0.2, 0.62, 0.62],
    bolts: [0, 1, 2, 3].map((i) => b(0.105, Math.cos((i / 4) * 6.283) * 0.06, Math.sin((i / 4) * 6.283) * 0.06, X)),
    build: () => tire(0.31, 0.2, false),
  },
  susp_serie: {
    name: 'Suspensión de serie', kind: 'susp', price: 2000, lift: 0, size: [1.2, 0.12, 2.6], bolts: [b(0.5, -0.06, 1.1, NY), b(-0.5, -0.06, 1.1, NY), b(0.5, -0.06, -1.1, NY), b(-0.5, -0.06, -1.1, NY)],
    build: () => grp(mesh(box(0.08, 0.06, 2.6), pm().iron, 0.5, 0, 0), mesh(box(0.08, 0.06, 2.6), pm().iron, -0.5, 0, 0)),
  },
  susp_alta: {
    name: 'Kit de suspensión elevada (+12 cm)', kind: 'susp', price: 4500, lift: 0.12, mod: true, size: [1.2, 0.2, 2.6], bolts: [b(0.5, -0.1, 1.1, NY), b(-0.5, -0.1, 1.1, NY), b(0.5, -0.1, -1.1, NY), b(-0.5, -0.1, -1.1, NY)],
    build: () => { const g = grp(mesh(box(0.1, 0.08, 2.6), M.yellow, 0.5, 0, 0), mesh(box(0.1, 0.08, 2.6), M.yellow, -0.5, 0, 0)); for (const s of [-1, 1]) for (const t of [-1, 1]) g.add(mesh(cyl(0.06, 0.06, 0.22, 10), M.redPaint, s * 0.5, 0.1, t * 1.0)); return g; },
  },
  tanque: {
    name: 'Tanque séptico con bomba', kind: 'tanque', price: 5500, size: [1.0, 0.95, 1.7], bolts: [b(0.45, -0.42, 0.7, Y), b(-0.45, -0.42, 0.7, Y), b(0.45, -0.42, -0.7, Y), b(-0.45, -0.42, -0.7, Y)],
    build: () => grp(mesh(cyl(0.42, 0.42, 1.6, 18), M.white, 0, 0.05, 0, Math.PI / 2, 0, 0), mesh(box(1.0, 0.06, 1.6), M.metalDark, 0, -0.42, 0), mesh(box(0.25, 0.25, 0.3), M.blue, 0.3, 0.4, 0.7), mesh(cyl(0.05, 0.05, 0.9, 8), M.rubber, -0.45, 0.2, 0.2, 0.4, 0, 0)),
  },
  faros: {
    name: 'Barra de faros auxiliares', kind: 'faros', price: 1800, mod: true, size: [1.4, 0.12, 0.12], bolts: [b(0.6, -0.05, 0, Y), b(-0.6, -0.05, 0, Y)],
    build: () => { const g = grp(mesh(box(1.4, 0.04, 0.04), M.metalDark)); for (let i = 0; i < 4; i++) g.add(mesh(cyl(0.06, 0.06, 0.07, 14), M.chrome, -0.45 + i * 0.3, 0.05, 0.02, Math.PI / 2, 0, 0)); return g; },
  },
  // ----- consumables / misc -----
  torta: { name: 'Torta de jamón', kind: 'food', price: 45, food: 40, size: [0.18, 0.08, 0.1], build: null },
  tacos: { name: 'Orden de tacos', kind: 'food', price: 60, food: 50, size: [0.25, 0.06, 0.18], build: () => grp(mesh(box(0.25, 0.02, 0.18), M.white), mesh(cyl(0.04, 0.04, 0.16, 8), pm().food, -0.06, 0.03, 0, Math.PI / 2, 0, 0), mesh(cyl(0.04, 0.04, 0.16, 8), pm().food, 0.06, 0.03, 0, Math.PI / 2, 0, 0)) },
  pan: { name: 'Bolsa de pan dulce', kind: 'food', price: 25, food: 20, size: [0.2, 0.12, 0.15], build: () => grp(mesh(box(0.2, 0.12, 0.15), pm().paper)) },
  refresco: { name: 'Refresco 600 ml', kind: 'drink', price: 22, drink: 35, size: [0.07, 0.22, 0.07], build: () => grp(mesh(cyl(0.035, 0.035, 0.2, 12), pm().can)) },
  agua: { name: 'Botella de agua 1 L', kind: 'drink', price: 15, drink: 45, size: [0.08, 0.26, 0.08], build: () => grp(mesh(cyl(0.04, 0.04, 0.24, 12), pm().bottle)) },
  cafe: { name: 'Café de olla', kind: 'drink', price: 25, drink: 10, sleep: 25, size: [0.08, 0.1, 0.08], build: () => grp(mesh(cyl(0.04, 0.035, 0.1, 12), pm().coffee)) },
  // ----- ingredientes: se guardan en el refri y se cocinan en la estufa (uses = porciones) -----
  huevos: { name: 'Huevos (media docena)', kind: 'ingr', price: 38, uses: 3, size: [0.2, 0.07, 0.1], build: () => { const g = grp(mesh(box(0.2, 0.035, 0.1), pm().paper, 0, -0.015, 0)); for (let i = 0; i < 6; i++) g.add(mesh(new THREE.SphereGeometry(0.022, 8, 6), pm().ceramic, -0.065 + (i % 3) * 0.065, 0.015, i < 3 ? -0.025 : 0.025)); return g; } },
  tortillas: { name: 'Tortillas (1 kg)', kind: 'ingr', price: 24, uses: 4, raw: 10, size: [0.2, 0.06, 0.2], build: () => grp(mesh(cyl(0.1, 0.1, 0.06, 16), pm().paper), mesh(cyl(0.095, 0.095, 0.062, 16, 1), pm().food)) },
  frijoles: { name: 'Frijoles (1 kg)', kind: 'ingr', price: 32, uses: 4, size: [0.14, 0.18, 0.08], build: () => grp(mesh(box(0.14, 0.18, 0.08), pm().bean), mesh(box(0.1, 0.06, 0.082), pm().paper, 0, 0.02, 0)) },
  carne: { name: 'Carne para bistec (½ kg)', kind: 'ingr', price: 95, uses: 2, size: [0.22, 0.04, 0.16], build: () => grp(mesh(box(0.22, 0.01, 0.16), pm().paper, 0, -0.015, 0), mesh(box(0.18, 0.025, 0.12), pm().meat, 0, 0.005, 0)) },
  queso: { name: 'Queso fresco', kind: 'ingr', price: 55, uses: 3, raw: 12, size: [0.12, 0.06, 0.12], build: () => grp(mesh(cyl(0.06, 0.06, 0.06, 14), pm().cheese)) },
  verdura: { name: 'Jitomate, cebolla y chile', kind: 'ingr', price: 28, uses: 3, raw: 4, size: [0.2, 0.08, 0.14], build: () => grp(mesh(new THREE.SphereGeometry(0.04, 10, 8), pm().tomato, -0.05, 0, 0), mesh(new THREE.SphereGeometry(0.038, 10, 8), pm().tomato, 0.03, 0, 0.03), mesh(new THREE.SphereGeometry(0.035, 10, 8), pm().cheese, 0.04, 0, -0.04), mesh(cyl(0.012, 0.006, 0.09, 6), pm().chile, -0.02, 0, -0.04, 0, 0, Math.PI / 2)) },
  lonche: { name: 'Lonche (comida hecha en casa)', kind: 'food', price: 0, food: 50, size: [0.18, 0.07, 0.13], build: () => grp(mesh(box(0.18, 0.06, 0.13), pm().tupper), mesh(box(0.185, 0.015, 0.135), pm().blue, 0, 0.035, 0)) },
  // ----- fase 4: mudanzas, pacas, grúa y pesca -----
  ropero: { name: 'Ropero (acostado)', kind: 'mueble', price: 0, size: [0.9, 0.5, 1.5], build: () => grp(mesh(box(0.9, 0.5, 1.5), M.woodDark), mesh(box(0.02, 0.4, 0.6), M.wood, 0, 0.26, 0.35, 0, 0, Math.PI / 2), mesh(box(0.06, 0.03, 0.06), M.chrome, 0.1, 0.26, 0)) },
  colchon: { name: 'Colchón matrimonial', kind: 'mueble', price: 0, size: [1.3, 0.22, 1.85], build: () => grp(mesh(box(1.3, 0.22, 1.85), M.mattress)) },
  mesa: { name: 'Mesa de madera', kind: 'mueble', price: 0, size: [1.1, 0.75, 0.8], build: () => { const g = grp(mesh(box(1.1, 0.05, 0.8), M.wood, 0, 0.35, 0)); for (const x of [-0.5, 0.5]) for (const z of [-0.34, 0.34]) g.add(mesh(box(0.05, 0.7, 0.05), M.wood, x, 0, z)); return g; } },
  sillas: { name: 'Sillas (dos, encimadas)', kind: 'mueble', price: 0, size: [0.5, 0.9, 0.5], build: () => { const g = grp(); for (const y of [-0.2, 0.05]) { g.add(mesh(box(0.45, 0.04, 0.45), M.wood, 0, y, 0)); g.add(mesh(box(0.45, 0.4, 0.04), M.wood, 0, y + 0.22, -0.21)); } for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) g.add(mesh(box(0.035, 0.42, 0.035), M.wood, x, -0.24, z)); return g; } },
  refri_viejo: { name: 'Refrigerador viejo', kind: 'mueble', price: 0, size: [0.7, 1.4, 0.7], build: () => grp(mesh(box(0.7, 1.4, 0.68), M.white), mesh(box(0.03, 0.35, 0.03), M.metal, 0.28, 0.25, 0.35)) },
  estufa_vieja: { name: 'Estufa vieja', kind: 'mueble', price: 0, size: [0.75, 0.9, 0.6], build: () => { const g = grp(mesh(box(0.75, 0.9, 0.6), M.white)); for (let i = 0; i < 4; i++) g.add(mesh(cyl(0.08, 0.08, 0.02, 10), M.iron, -0.17 + (i % 2) * 0.34, 0.46, -0.13 + Math.floor(i / 2) * 0.26)); return g; } },
  paca: { name: 'Paca de rastrojo', kind: 'paca', price: 0, size: [0.9, 0.45, 0.45], build: () => grp(mesh(box(0.9, 0.45, 0.45), pm().hay), mesh(box(0.02, 0.46, 0.46), M.rubber, -0.22, 0, 0), mesh(box(0.02, 0.46, 0.46), M.rubber, 0.22, 0, 0)) },
  cadena: { name: 'Cadena de remolque', kind: 'cadena', price: 450, size: [0.35, 0.12, 0.35], build: () => { const g = grp(); for (let i = 0; i < 3; i++) g.add(mesh(new THREE.TorusGeometry(0.15 - i * 0.03, 0.02, 5, 14), M.metalDark, 0, -0.04 + i * 0.04, 0, Math.PI / 2, 0, 0)); g.add(mesh(box(0.08, 0.04, 0.12), pm().orange, 0.15, 0.04, 0)); return g; } },
  cana: { name: 'Caña de pescar', kind: 'cana', price: 350, size: [0.08, 0.08, 1.6], build: () => grp(mesh(cyl(0.008, 0.015, 1.6, 6), M.blackPlastic, 0, 0, 0, Math.PI / 2, 0, 0), mesh(cyl(0.035, 0.035, 0.05, 10), M.metal, 0, -0.03, -0.45, 0, 0, Math.PI / 2)) },
  carnada: { name: 'Lombrices para carnada (8)', kind: 'carnada', price: 25, uses: 8, size: [0.1, 0.08, 0.1], build: () => grp(mesh(cyl(0.05, 0.05, 0.08, 10), pm().bean)) },
  pez: { name: 'Pescado', kind: 'ingr', price: 0, uses: 1, size: [0.4, 0.08, 0.12], build: () => { const m = mesh(new THREE.SphereGeometry(0.1, 10, 6), pm().fish); m.scale.set(2, 0.45, 0.6); return grp(m, mesh(new THREE.ConeGeometry(0.06, 0.1, 4), pm().fish, -0.22, 0, 0, 0, 0, Math.PI / 2)); } },
  aceite: { name: 'Aceite de motor (4 L)', kind: 'fluid', fluid: 'oil', price: 380, cap: 4, data: { l: 4 }, size: [0.18, 0.28, 0.1], build: () => grp(mesh(box(0.18, 0.26, 0.1), pm().oilJug), mesh(cyl(0.02, 0.02, 0.04, 8), M.blackPlastic, 0.05, 0.15, 0)) },
  anticongelante: { name: 'Anticongelante (5 L)', kind: 'fluid', fluid: 'coolant', price: 250, cap: 5, data: { l: 5 }, size: [0.2, 0.3, 0.12], build: () => grp(mesh(box(0.2, 0.28, 0.12), pm().coolJug), mesh(cyl(0.022, 0.022, 0.04, 8), M.blackPlastic, 0.05, 0.16, 0)) },
  bidon: { name: 'Bidón de combustible (20 L)', kind: 'fluid', fluid: 'fuel', price: 180, cap: 20, data: { l: 0 }, size: [0.2, 0.36, 0.34], build: () => grp(mesh(box(0.18, 0.34, 0.32), pm().gasCan), mesh(box(0.04, 0.04, 0.16), pm().gasCan, 0, 0.19, 0), mesh(cyl(0.02, 0.02, 0.08, 8), M.metal, 0, 0.2, 0.15, 0.6, 0, 0)) },
  tronco: { name: 'Tronco', kind: 'tronco', price: 0, size: [0.4, 0.4, 1.2], heavy: true, build: () => grp(mesh(cyl(0.18, 0.2, 1.2, 10, 1), M.bark, 0, 0, 0, Math.PI / 2, 0, 0)) },
  lena: { name: 'Atado de leña', kind: 'lena', price: 0, size: [0.5, 0.4, 0.55], build: () => { const g = grp(); for (let i = 0; i < 7; i++) g.add(mesh(box(0.11, 0.11, 0.55), M.wood, -0.18 + (i % 4) * 0.12, -0.12 + Math.floor(i / 4) * 0.12, 0, 0, 0, (i % 3) * 0.2)); g.add(mesh(new THREE.TorusGeometry(0.22, 0.008, 4, 16), M.rubber, 0, 0, 0)); return g; } },
  paquete: { name: 'Paquete', kind: 'paquete', price: 0, size: [0.4, 0.3, 0.3], build: () => grp(mesh(box(0.4, 0.3, 0.3), M.cardboard), mesh(box(0.41, 0.04, 0.31), pm().paper, 0, 0, 0)) },
  caja: { name: 'Caja de pedido', kind: 'caja', price: 0, size: [0.55, 0.4, 0.45], build: () => grp(mesh(box(0.55, 0.4, 0.45), M.cardboard)) },
  camilla: {
    name: 'Camilla de mecánico', kind: 'camilla', price: 650, size: [0.5, 0.14, 1.05],
    build: () => grp(
      mesh(box(0.46, 0.035, 1.0), M.redPaint, 0, 0.015, 0),
      mesh(box(0.4, 0.03, 0.82), M.blackPlastic, 0, 0.045, -0.05),
      mesh(box(0.3, 0.05, 0.16), M.blackPlastic, 0, 0.06, 0.4),
      ...[[-0.19, -0.42], [0.19, -0.42], [-0.19, 0.42], [0.19, 0.42], [-0.19, 0], [0.19, 0]].map(([x, z]) => mesh(cyl(0.03, 0.03, 0.025, 8), M.rubber, x, -0.035, z, 0, 0, Math.PI / 2)),
    ),
  },
  gato: {
    name: 'Gato hidráulico', kind: 'gato', price: 850, size: [0.3, 0.2, 0.62],
    build: () => {
      const saddle = grp(mesh(cyl(0.035, 0.035, 0.16, 10), M.chrome, 0, -0.08, 0), mesh(cyl(0.06, 0.06, 0.025, 12), M.metalDark, 0, 0.01, 0));
      saddle.position.set(0, 0.08, 0.2);
      const g = grp(
        mesh(box(0.26, 0.1, 0.56), M.redPaint, 0, -0.05, 0),
        mesh(cyl(0.05, 0.05, 0.12, 12), M.redPaint, 0, 0.02, 0.2),
        mesh(cyl(0.012, 0.012, 0.5, 6), M.metal, 0, 0.05, -0.45, Math.PI / 2 - 0.35, 0, 0),
        mesh(cyl(0.028, 0.028, 0.03, 8), M.metalDark, 0, -0.07, -0.2, 0, 0, Math.PI / 2),
        mesh(cyl(0.028, 0.028, 0.03, 8), M.metalDark, 0, -0.07, 0.22, 0, 0, Math.PI / 2),
        saddle,
      );
      g.userData.saddle = saddle;
      return g;
    },
  },
  llaves: { name: 'Llaves de la camioneta', kind: 'llaves', price: 0, size: [0.08, 0.02, 0.05], pickR: 0.08, build: () => grp(mesh(new THREE.TorusGeometry(0.02, 0.004, 6, 12), M.metal), mesh(box(0.05, 0.004, 0.015), M.metal, 0.04, 0, 0)) },
  hacha: { name: 'Hacha', kind: 'hacha', price: 450, size: [0.15, 0.06, 0.8], build: () => grp(mesh(cyl(0.018, 0.022, 0.8, 6), M.wood, 0, 0, 0, Math.PI / 2, 0, 0), mesh(box(0.14, 0.03, 0.12), M.metalDark, 0.05, 0, 0.36)) },
  pintura_roja: { name: 'Pintura en aerosol (rojo)', kind: 'pintura', color: '#8e1d18', price: 350, size: [0.07, 0.2, 0.07], build: () => grp(mesh(cyl(0.032, 0.032, 0.18, 12), new THREE.MeshStandardMaterial({ color: '#8e1d18', metalness: 0.5, roughness: 0.3 }))) },
  pintura_azul: { name: 'Pintura en aerosol (azul)', kind: 'pintura', color: '#1f3c78', price: 350, size: [0.07, 0.2, 0.07], build: () => grp(mesh(cyl(0.032, 0.032, 0.18, 12), new THREE.MeshStandardMaterial({ color: '#1f3c78', metalness: 0.5, roughness: 0.3 }))) },
  pintura_verde: { name: 'Pintura en aerosol (verde)', kind: 'pintura', color: '#2c5236', price: 350, size: [0.07, 0.2, 0.07], build: () => grp(mesh(cyl(0.032, 0.032, 0.18, 12), new THREE.MeshStandardMaterial({ color: '#2c5236', metalness: 0.5, roughness: 0.3 }))) },
  pintura_negra: { name: 'Pintura en aerosol (negro)', kind: 'pintura', color: '#141414', price: 350, size: [0.07, 0.2, 0.07], build: () => grp(mesh(cyl(0.032, 0.032, 0.18, 12), new THREE.MeshStandardMaterial({ color: '#141414', metalness: 0.5, roughness: 0.3 }))) },
  pintura_blanca: { name: 'Pintura en aerosol (blanco)', kind: 'pintura', color: '#e6e2d6', price: 350, size: [0.07, 0.2, 0.07], build: () => grp(mesh(cyl(0.032, 0.032, 0.18, 12), new THREE.MeshStandardMaterial({ color: '#e6e2d6', metalness: 0.5, roughness: 0.3 }))) },

  // ----- autobús (motor diésel atrás) -----
  b_empaque: { name: 'Empaque de culata diésel', kind: 'b_empaque', bus: true, price: 650, size: [1.0, 0.012, 0.4], bolts: [], build: () => grp(mesh(box(1.0, 0.008, 0.4), pm().gasket)) },
  b_culata: {
    name: 'Culata diésel', kind: 'b_culata', bus: true, price: 5200, size: [1.0, 0.16, 0.4],
    bolts: [-0.42, -0.14, 0.14, 0.42].flatMap((x) => [b(x, 0.08, 0.15, Y), b(x, 0.08, -0.15, Y)]),
    build: () => grp(mesh(box(1.0, 0.16, 0.4), pm().alu), mesh(box(0.96, 0.03, 0.36), pm().iron, 0, -0.07, 0), mesh(box(0.9, 0.04, 0.12), pm().valve, 0, 0.09, 0)),
  },
  b_inyector: {
    name: 'Inyector diésel', kind: 'b_inyector', bus: true, price: 950, size: [0.06, 0.16, 0.06], bolts: [b(0.035, 0.03, 0, Y)],
    build: () => grp(mesh(cyl(0.018, 0.014, 0.16, 10), M.chrome), mesh(cyl(0.026, 0.026, 0.04, 10), pm().gold, 0, 0.05, 0), mesh(box(0.05, 0.012, 0.03), M.metalDark, 0.03, 0.02, 0)),
  },
  b_turbo: {
    name: 'Turbo de serie', kind: 'b_turbo', bus: true, price: 4800, power: 1, size: [0.3, 0.26, 0.3],
    bolts: [b(0.1, 0.08, -0.15, [0, 0, -1]), b(-0.1, 0.08, -0.15, [0, 0, -1]), b(0, -0.1, -0.15, [0, 0, -1])],
    build: () => grp(mesh(new THREE.TorusGeometry(0.09, 0.05, 10, 18), pm().iron), mesh(cyl(0.07, 0.07, 0.16, 14), pm().alu, 0, 0, 0.05, Math.PI / 2, 0, 0), mesh(cyl(0.04, 0.04, 0.14, 10), pm().iron, 0.12, 0.06, 0, 0, 0, Math.PI / 2)),
  },
  b_turbo_dep: {
    name: 'Turbo de alto flujo (+30% potencia)', kind: 'b_turbo', bus: true, mod: true, price: 11000, power: 1.3, size: [0.32, 0.3, 0.32],
    bolts: [b(0.1, 0.08, -0.16, [0, 0, -1]), b(-0.1, 0.08, -0.16, [0, 0, -1]), b(0, -0.11, -0.16, [0, 0, -1])],
    build: () => grp(mesh(new THREE.TorusGeometry(0.1, 0.055, 10, 18), M.chrome), mesh(cyl(0.08, 0.08, 0.18, 14), pm().blue, 0, 0, 0.05, Math.PI / 2, 0, 0), mesh(cyl(0.045, 0.045, 0.16, 10), M.chrome, 0.13, 0.06, 0, 0, 0, Math.PI / 2)),
  },
  b_radiador: {
    name: 'Radiador del autobús', kind: 'b_radiador', bus: true, price: 4200, size: [0.58, 0.68, 0.08],
    bolts: [b(0.26, 0.31, -0.04, [0, 0, -1]), b(-0.26, 0.31, -0.04, [0, 0, -1]), b(0.26, -0.31, -0.04, [0, 0, -1]), b(-0.26, -0.31, -0.04, [0, 0, -1])],
    build: () => grp(mesh(box(0.52, 0.62, 0.06), M.fins), mesh(box(0.58, 0.05, 0.08), M.metalDark, 0, 0.33, 0), mesh(box(0.58, 0.05, 0.08), M.metalDark, 0, -0.33, 0)),
  },
  b_mangueras: {
    name: 'Mangueras del radiador (juego)', kind: 'b_mangueras', bus: true, price: 380, size: [0.5, 0.06, 0.06], bolts: [b(0.22, 0.035, 0, Y), b(-0.22, 0.035, 0, Y)],
    build: () => grp(mesh(cyl(0.03, 0.03, 0.5, 8), M.rubber, 0, 0, 0, 0, 0, Math.PI / 2), mesh(cyl(0.022, 0.022, 0.3, 8), M.rubber, -0.1, -0.06, 0.04, 0, 0, Math.PI / 2 + 0.4)),
  },
  b_alternador: {
    name: 'Alternador 24V', kind: 'b_alternador', bus: true, price: 3200, size: [0.22, 0.22, 0.2], bolts: [b(0, 0.1, -0.1, [0, 0, -1]), b(0, -0.1, -0.1, [0, 0, -1])],
    build: () => grp(mesh(cyl(0.1, 0.1, 0.18, 16), pm().alu, 0, 0, 0, Math.PI / 2, 0, 0), mesh(cyl(0.045, 0.045, 0.04, 12), M.metalDark, 0, 0, -0.1, Math.PI / 2, 0, 0)),
  },
  b_compresor: {
    name: 'Compresor del clima', kind: 'b_compresor', bus: true, price: 3800, size: [0.24, 0.22, 0.24], bolts: [b(0.1, 0.09, -0.12, [0, 0, -1]), b(-0.1, 0.09, -0.12, [0, 0, -1]), b(0, -0.1, -0.12, [0, 0, -1])],
    build: () => grp(mesh(cyl(0.1, 0.1, 0.22, 16), M.metalDark, 0, 0, 0, Math.PI / 2, 0, 0), mesh(cyl(0.06, 0.06, 0.04, 14), M.chrome, 0, 0, -0.12, Math.PI / 2, 0, 0), mesh(box(0.06, 0.06, 0.1), pm().alu, 0.1, 0.08, 0)),
  },
  b_banda: {
    name: 'Banda serpentina', kind: 'b_banda', bus: true, price: 420, size: [0.9, 0.3, 0.02], bolts: [b(0.4, 0, -0.012, [0, 0, -1])],
    build: () => { const t = mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 40), M.rubber); t.scale.set(2.8, 0.75, 1); return grp(t); },
  },
  b_marcha: {
    name: 'Marcha diésel', kind: 'b_marcha', bus: true, price: 2600, size: [0.14, 0.14, 0.3], bolts: [b(0.04, 0.06, -0.15, [0, 0, -1]), b(-0.04, -0.06, -0.15, [0, 0, -1])],
    build: () => grp(mesh(cyl(0.065, 0.065, 0.28, 14), M.metalDark, 0, 0, 0, Math.PI / 2, 0, 0), mesh(cyl(0.035, 0.035, 0.12, 10), M.metal, 0, 0.08, 0.02, Math.PI / 2, 0, 0)),
  },
  b_valv_puerta: {
    name: 'Válvula neumática de la puerta', kind: 'b_valv_puerta', bus: true, price: 1800, size: [0.22, 0.16, 0.12],
    bolts: [b(-0.08, 0, 0.065, [0, 0, 1]), b(0.08, 0, 0.065, [0, 0, 1])],
    build: () => grp(mesh(box(0.2, 0.12, 0.1), M.metalDark), mesh(cyl(0.025, 0.025, 0.14, 10), M.chrome, 0, 0.1, 0), mesh(cyl(0.012, 0.012, 0.2, 8), M.blackPlastic, 0.12, 0.02, -0.02, 0, 0, Math.PI / 2), mesh(box(0.05, 0.05, 0.03), M.red, -0.06, 0.07, 0.04)),
  },
  b_fusibles: {
    name: 'Caja de fusibles (luces, clima y botones)', kind: 'b_fusibles', bus: true, price: 900, size: [0.26, 0.2, 0.08],
    bolts: [b(-0.11, 0.08, 0.045, [0, 0, 1]), b(0.11, 0.08, 0.045, [0, 0, 1]), b(-0.11, -0.08, 0.045, [0, 0, 1]), b(0.11, -0.08, 0.045, [0, 0, 1])],
    build: () => grp(mesh(box(0.26, 0.2, 0.06), M.blackPlastic), ...[-0.07, -0.025, 0.02, 0.065].map((x, i) => mesh(box(0.03, 0.05, 0.02), [M.yellow, M.metal, M.yellow, M.metal][i], x, 0.02, 0.035))),
  },
  b_filtro_diesel: {
    name: 'Filtro de diésel', kind: 'b_filtro_diesel', bus: true, price: 280, size: [0.1, 0.18, 0.1], bolts: [b(0, 0.095, 0, Y)],
    build: () => grp(mesh(cyl(0.05, 0.05, 0.18, 14), M.yellow), mesh(cyl(0.052, 0.052, 0.03, 14), M.metalDark, 0, 0.08, 0)),
  },
  b_clima: {
    name: 'Equipo de clima de serie', kind: 'b_clima', bus: true, price: 6500, cool: 1, size: [0.7, 0.25, 0.4], bolts: [b(0.32, 0.13, 0.17, Y), b(-0.32, 0.13, 0.17, Y), b(0.32, 0.13, -0.17, Y), b(-0.32, 0.13, -0.17, Y)],
    build: () => grp(mesh(box(0.7, 0.24, 0.4), M.white), mesh(box(0.6, 0.02, 0.3), M.fins, 0, 0.125, 0), mesh(cyl(0.012, 0.012, 0.3, 6), M.copper, 0.3, -0.05, -0.2, Math.PI / 2, 0, 0)),
  },
  b_clima_pro: {
    name: 'Clima de alta potencia (enfría el doble)', kind: 'b_clima', bus: true, mod: true, price: 14000, cool: 2, size: [0.7, 0.25, 0.4], bolts: [b(0.32, 0.13, 0.17, Y), b(-0.32, 0.13, 0.17, Y), b(0.32, 0.13, -0.17, Y), b(-0.32, 0.13, -0.17, Y)],
    build: () => grp(mesh(box(0.7, 0.24, 0.4), pm().blue), mesh(box(0.6, 0.02, 0.3), M.fins, 0, 0.125, 0), mesh(cyl(0.012, 0.012, 0.3, 6), M.copper, 0.3, -0.05, -0.2, Math.PI / 2, 0, 0), mesh(cyl(0.08, 0.08, 0.03, 16), M.chrome, -0.15, 0.13, 0)),
  },
  b_llanta: {
    name: 'Llanta de autobús', kind: 'b_llanta', bus: true, price: 2600, radius: 0.5, grip: 1, size: [0.32, 1.0, 1.0],
    bolts: [0, 1, 2, 3, 4, 5].map((i) => b(0.165, Math.cos((i / 6) * 6.283) * 0.1, Math.sin((i / 6) * 6.283) * 0.1, X)),
    build: () => tire(0.5, 0.32, false),
  },
  b_llanta_dep: {
    name: 'Llanta de alto rendimiento, rin de aluminio (+agarre)', kind: 'b_llanta', bus: true, mod: true, price: 5200, radius: 0.5, grip: 1.3, size: [0.34, 1.0, 1.0],
    bolts: [0, 1, 2, 3, 4, 5].map((i) => b(0.175, Math.cos((i / 6) * 6.283) * 0.1, Math.sin((i / 6) * 6.283) * 0.1, X)),
    build: () => { const g = tire(0.5, 0.34, false); g.add(mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.35, 24), M.chrome, 0, 0, 0, 0, 0, Math.PI / 2)); return g; },
  },
  b_susp_serie: {
    name: 'Suspensión de muelles (autobús)', kind: 'b_susp', bus: true, price: 6000, comfort: 1, size: [1.9, 0.12, 6.0], bolts: [b(0.8, -0.06, 2.6, NY), b(-0.8, -0.06, 2.6, NY), b(0.8, -0.06, -2.6, NY), b(-0.8, -0.06, -2.6, NY)],
    build: () => grp(mesh(box(0.1, 0.08, 6.0), pm().iron, 0.8, 0, 0), mesh(box(0.1, 0.08, 6.0), pm().iron, -0.8, 0, 0)),
  },
  b_susp_aire: {
    name: 'Suspensión de aire (viaje más suave)', kind: 'b_susp', bus: true, mod: true, price: 15000, comfort: 1.6, size: [1.9, 0.2, 6.0], bolts: [b(0.8, -0.1, 2.6, NY), b(-0.8, -0.1, 2.6, NY), b(0.8, -0.1, -2.6, NY), b(-0.8, -0.1, -2.6, NY)],
    build: () => { const g = grp(mesh(box(0.12, 0.08, 6.0), M.yellow, 0.8, 0, 0), mesh(box(0.12, 0.08, 6.0), M.yellow, -0.8, 0, 0)); for (const s of [-1, 1]) for (const t of [-2.6, 2.6]) g.add(mesh(cyl(0.14, 0.14, 0.18, 14), M.rubber, s * 0.8, 0.12, t)); return g; },
  },
  b_puerta: {
    name: 'Puerta corrediza del autobús', kind: 'b_puerta', bus: true, price: 3400, size: [0.12, 2.6, 1.12],
    bolts: [b(-0.07, 1.1, -0.5, NX), b(-0.07, 0.4, -0.5, NX), b(-0.07, -0.4, -0.5, NX), b(-0.07, -1.1, -0.5, NX)],
    build: () => {
      // una hoja con vidrio grande arriba y lámina abajo; gira sobre la bisagra de atrás (z -0.53)
      const leaf = grp(
        mesh(box(0.04, 1.62, 0.92), M.glassClear, 0, 0.36, 0),
        mesh(box(0.05, 0.75, 0.98), M.metalDark, 0, -0.86, 0),
        mesh(box(0.05, 2.56, 0.06), M.blackPlastic, 0, 0, 0.5), mesh(box(0.05, 2.56, 0.06), M.blackPlastic, 0, 0, -0.5),
        mesh(box(0.05, 0.06, 1.0), M.blackPlastic, 0, 1.25, 0), mesh(box(0.05, 0.06, 1.0), M.blackPlastic, 0, -0.47, 0),
        mesh(box(0.04, 0.04, 0.3), M.chrome, -0.04, -0.2, 0.3));
      leaf.position.z = 0.53;
      const pivot = grp(leaf); pivot.position.z = -0.53;
      const g = grp(mesh(box(0.08, 2.6, 0.08), M.metalDark, -0.02, 0, -0.56), mesh(box(0.1, 0.06, 0.16), M.chrome, -0.06, 0.9, -0.5), mesh(box(0.1, 0.06, 0.16), M.chrome, -0.06, -0.9, -0.5), pivot);
      g.userData.leaf = pivot;
      return g;
    },
  },
  b_asientos: { name: 'Juego de asientos reclinables de lujo', kind: 'b_kit', bus: true, mod: true, price: 9000, size: [0.8, 0.6, 0.6], build: () => grp(mesh(box(0.8, 0.6, 0.6), M.cardboard), mesh(box(0.5, 0.3, 0.02), pm().blue, 0, 0.05, 0.31)) },
};
// fix torta builder (simple)
DEFS.torta.build = () => { const m = mesh(new THREE.SphereGeometry(0.08, 10, 6), pm().food); m.scale.set(1.1, 0.5, 0.7); return grp(m); };

// ---------- slots ----------
const Rq = (...a) => a;
export const TRUCK_SLOTS = [
  { id: 'empaque', kind: 'empaque', pos: [0, 1.046, 1.62], bay: true },
  { id: 'culata', kind: 'culata', pos: [0, 1.12, 1.62], req: Rq('empaque'), bay: true },
  { id: 'tapa', kind: 'tapa', pos: [0, 1.225, 1.62], req: Rq('culata'), bay: true },
  ...[-0.27, -0.09, 0.09, 0.27].map((z, i) => ({ id: 'bujia' + (i + 1), kind: 'bujia', pos: [-0.29, 1.12, 1.62 + z], req: Rq('culata'), bay: true })),
  { id: 'distribuidor', kind: 'distribuidor', pos: [-0.2, 1.06, 1.18], bay: true },
  { id: 'cables', kind: 'cables', pos: [-0.24, 1.23, 1.42], req: Rq('bujia1', 'bujia2', 'bujia3', 'bujia4', 'distribuidor'), bay: true },
  { id: 'admision', kind: 'admision', pos: [0.31, 1.1, 1.62], req: Rq('culata'), bay: true },
  { id: 'carb', kind: 'carb', pos: [0.37, 1.17, 1.62], req: Rq('admision'), bay: true },
  { id: 'filtro_aire', kind: 'filtro_aire', pos: [0.37, 1.25, 1.62], req: Rq('carb'), bay: true },
  { id: 'escape_mult', kind: 'escape_mult', pos: [-0.33, 0.93, 1.62], req: Rq('culata'), bay: true },
  { id: 'escape', kind: 'escape', pos: [-0.55, 0.36, -0.05], req: Rq('escape_mult') },
  { id: 'bomba_agua', kind: 'bomba_agua', pos: [0, 0.92, 2.03], bay: true },
  { id: 'alternador', kind: 'alternador', pos: [0.28, 0.84, 2.02], bay: true },
  { id: 'banda', kind: 'banda', pos: [0.12, 0.9, 2.12], req: Rq('bomba_agua', 'alternador'), bay: true },
  { id: 'radiador', kind: 'radiador', pos: [0, 0.95, 2.31], bay: true },
  { id: 'manguera_sup', kind: 'manguera_sup', pos: [0, 1.12, 2.17], req: Rq('radiador', 'culata'), bay: true },
  { id: 'manguera_inf', kind: 'manguera_inf', pos: [0.25, 0.655, 2.15], req: Rq('radiador', 'bomba_agua'), bay: true },
  { id: 'marcha', kind: 'marcha', pos: [0.31, 0.68, 1.33] },
  { id: 'bateria', kind: 'bateria', pos: [-0.6, 1.0, 2.05], bay: true },
  { id: 'bomba_gas', kind: 'bomba_gas', pos: [0.33, 0.92, 1.4], bay: true },
  { id: 'filtro_aceite', kind: 'filtro_aceite', pos: [-0.33, 0.72, 1.45] },
  { id: 'tapon', kind: 'tapon', pos: [0, 0.488, 1.75] },
  { id: 'wFL', kind: 'llanta', pos: [0.8, 0.38, 1.55], rot: [0, 0, 0], wheel: 0 },
  { id: 'wFR', kind: 'llanta', pos: [-0.8, 0.38, 1.55], rot: [0, Math.PI, 0], wheel: 1 },
  { id: 'wRL', kind: 'llanta', pos: [0.8, 0.38, -1.5], rot: [0, 0, 0], wheel: 2 },
  { id: 'wRR', kind: 'llanta', pos: [-0.8, 0.38, -1.5], rot: [0, Math.PI, 0], wheel: 3 },
  { id: 'susp', kind: 'susp', pos: [0, 0.5, 0.05] },
  { id: 'tanque', kind: 'tanque', pos: [0, 1.34, -1.45] },
  { id: 'faros', kind: 'faros', pos: [0, 2.0, 0.3] },
];

export const SEDAN_SLOTS = [
  { id: 'wFL', kind: 'llanta_auto', pos: [0.74, 0.31, 1.3], rot: [0, 0, 0] },
  { id: 'wFR', kind: 'llanta_auto', pos: [-0.74, 0.31, 1.3], rot: [0, Math.PI, 0] },
  { id: 'wRL', kind: 'llanta_auto', pos: [0.74, 0.31, -1.3], rot: [0, 0, 0] },
  { id: 'wRR', kind: 'llanta_auto', pos: [-0.74, 0.31, -1.3], rot: [0, Math.PI, 0] },
  { id: 'bateria', kind: 'bateria', pos: [-0.48, 0.82, 1.75], bay: true },
  ...[-0.18, -0.06, 0.06, 0.18].map((z, i) => ({ id: 'bujia' + (i + 1), kind: 'bujia', pos: [-0.25, 0.9, 1.5 + z], bay: true })),
  { id: 'filtro_aceite', kind: 'filtro_aceite', pos: [-0.27, 0.6, 1.4] },
];

// autobús: el motor va atrás (z negativa), se abre con la tapa trasera
export const BUS_SLOTS = [
  { id: 'b_empaque', kind: 'b_empaque', pos: [0, 1.266, -4.25], bay: true },
  { id: 'b_culata', kind: 'b_culata', pos: [0, 1.352, -4.25], req: Rq('b_empaque'), bay: true },
  ...[-0.36, -0.12, 0.12, 0.36].map((x, i) => ({ id: 'b_iny' + (i + 1), kind: 'b_inyector', pos: [x, 1.51, -4.3], req: Rq('b_culata'), bay: true })),
  { id: 'b_turbo', kind: 'b_turbo', pos: [0.8, 1.3, -4.35], req: Rq('b_culata'), bay: true },
  { id: 'b_radiador', kind: 'b_radiador', pos: [-0.92, 1.2, -4.62], bay: true },
  { id: 'b_mangueras', kind: 'b_mangueras', pos: [-0.5, 1.6, -4.5], req: Rq('b_radiador', 'b_culata'), bay: true },
  { id: 'b_alternador', kind: 'b_alternador', pos: [0.42, 0.8, -4.62], bay: true },
  { id: 'b_compresor', kind: 'b_compresor', pos: [-0.3, 0.8, -4.62], bay: true },
  { id: 'b_banda', kind: 'b_banda', pos: [0.06, 0.8, -4.76], req: Rq('b_alternador', 'b_compresor'), bay: true },
  { id: 'b_marcha', kind: 'b_marcha', pos: [0.78, 0.82, -4.35], bay: true },
  { id: 'bateria', kind: 'bateria', pos: [0.98, 0.82, -4.75], bay: true },
  { id: 'b_filtro_diesel', kind: 'b_filtro_diesel', pos: [0.48, 1.08, -4.68], bay: true },
  { id: 'filtro_aceite', kind: 'filtro_aceite', pos: [-0.68, 0.72, -4.6], bay: true },
  { id: 'b_clima', kind: 'b_clima', pos: [0, 1.76, -4.62], bay: true },
  { id: 'puerta1', kind: 'b_puerta', pos: [-1.27, 1.66, 4.05], door: 0 },
  // compartimento del frente (tapa tipo cofre)
  { id: 'b_valv_puerta', kind: 'b_valv_puerta', pos: [-0.22, 0.78, 4.7], fbay: true },
  { id: 'b_fusibles', kind: 'b_fusibles', pos: [0.2, 0.9, 4.66], fbay: true },
  { id: 'wFL', kind: 'b_llanta', pos: [1.08, 0.5, 3.0], rot: [0, 0, 0], wheel: 0 },
  { id: 'wFR', kind: 'b_llanta', pos: [-1.08, 0.5, 3.0], rot: [0, Math.PI, 0], wheel: 1 },
  { id: 'wRL', kind: 'b_llanta', pos: [1.08, 0.5, -2.6], rot: [0, 0, 0], wheel: 2 },
  { id: 'wRR', kind: 'b_llanta', pos: [-1.08, 0.5, -2.6], rot: [0, Math.PI, 0], wheel: 3 },
  { id: 'b_susp', kind: 'b_susp', pos: [0, 0.48, 0.2] },
];

// ---------- host ----------
export class PartHost {
  constructor(name, root, slots) {
    this.name = name;
    this.root = root;
    this.slots = slots.map((s) => ({ ...s, item: null }));
    this.hoodOpen = false;
  }
  slot(id) { return this.slots.find((s) => s.id === id); }
  freeFor(def) { return this.slots.filter((s) => !s.item && s.kind === def.kind); }
  missingReq(s) { return (s.req || []).filter((id) => !this.slot(id)?.item); }
  dependents(s) { return this.slots.filter((o) => o.item && (o.req || []).includes(s.id)); }
  install(s, item) {
    s.item = item;
    item.loc = { t: 'slot', host: this.name, slot: s.id };
    item.bolts.fill(0);
    this.root.add(item.mesh);
    item.mesh.position.set(...s.pos);
    item.mesh.rotation.set(...(s.rot || [0, 0, 0]));
    item.mesh.visible = true;
    updateBoltVisual(item);
  }
  remove(s) {
    const it = s.item;
    s.item = null;
    if (it) this.root.remove(it.mesh);
    return it;
  }
  secure(s) { return !!s.item && s.item.bolts.every((v) => v >= BOLT_MAX); }
  ok(id) { const s = this.slot(id); return !!s && this.secure(s) && s.item.cond > 0; }
  has(id) { return !!this.slot(id)?.item; }
  looseness(s) {
    if (!s.item || !s.item.bolts.length) return 0;
    let t = 0; for (const v of s.item.bolts) t += BOLT_MAX - v;
    return t / (s.item.bolts.length * BOLT_MAX);
  }
}

// ghost meshes for slot preview
const ghostCache = {};
export function ghostFor(defId) {
  if (!ghostCache[defId]) {
    const g = DEFS[defId].build();
    g.traverse((o) => { if (o.isMesh) { o.material = M.ghost; o.castShadow = false; o.receiveShadow = false; } });
    ghostCache[defId] = g;
  }
  return ghostCache[defId];
}

export function boltMeshes(group, def, itemRef) {
  const P = pm();
  const hex = new THREE.CylinderGeometry(0.013, 0.013, 0.018, 6);
  const proxy = new THREE.SphereGeometry(0.035, 6, 4);
  const up = new THREE.Vector3(0, 1, 0);
  (def.bolts || []).forEach((bd, i) => {
    const axis = new THREE.Vector3(bd[3], bd[4], bd[5]).normalize();
    const holder = new THREE.Group();
    holder.position.set(bd[0], bd[1], bd[2]);
    holder.quaternion.setFromUnitVectors(up, axis);
    const m = new THREE.Mesh(hex, P.boltLoose);
    m.castShadow = false;
    holder.add(m);
    const px = new THREE.Mesh(proxy, M.hit);
    px.userData.bolt = i;
    px.userData.item = itemRef;
    holder.add(px);
    holder.userData.boltMesh = m;
    group.add(holder);
    itemRef.boltObjs.push(holder);
  });
}

export function updateBoltVisual(item) {
  const P = pm();
  item.boltObjs.forEach((h, i) => {
    const v = item.bolts[i];
    const m = h.userData.boltMesh;
    m.position.y = (1 - v / BOLT_MAX) * 0.022 + 0.004;
    m.rotation.y = v * 0.9;
    m.material = v >= BOLT_MAX ? P.bolt : P.boltLoose;
    h.visible = item.loc.t === 'slot';
  });
}

// ---------- peso (kg) para el límite de carga del remolque y la camioneta ----------
const KG = {
  tronco: 70, lena: 12, ropero: 55, colchon: 22, mesa: 18, sillas: 10, refri_viejo: 50, estufa_vieja: 35, paca: 25, cadena: 9, cana: 1, carnada: 0.3, huevos: 0.4, tortillas: 1, frijoles: 1, carne: 0.5, queso: 0.5, verdura: 0.6, lonche: 0.6, paquete: 6, gato: 28, camilla: 9, hacha: 2, llaves: 0.1,
  bateria: 16, llanta: 14, llanta_tt: 16, llanta_auto: 12, culata: 22, tapa: 3, empaque: 0.5,
  radiador: 7, alternador: 6, marcha: 7, tanque: 14, susp_serie: 18, susp_alta: 20, escape: 9, escape_mult: 8, escape_dep: 9,
  faros: 4, carb: 3, carb_doble: 4, admision: 4, bomba_agua: 3, bomba_gas: 1, distribuidor: 2,
  b_culata: 70, b_empaque: 1.5, b_turbo: 15, b_turbo_dep: 17, b_radiador: 25, b_alternador: 14, b_compresor: 18, b_marcha: 14,
  b_clima: 35, b_clima_pro: 45, b_llanta: 55, b_llanta_dep: 60, b_susp_serie: 40, b_susp_aire: 45, b_puerta: 30, b_asientos: 120,
  b_fusibles: 3, b_filtro_diesel: 1.5, b_inyector: 2, b_valv_puerta: 2,
};
export function itemKg(it) {
  const id = it.id, d = it.data || {};
  if (id === 'pez') return d.kg || 0.5;
  if (id === 'bidon') return 3 + (d.l || 0) * 0.75;
  if (id === 'aceite') return 0.3 + (d.l || 0) * 0.9;
  if (id === 'anticongelante') return 0.3 + (d.l || 0) * 1.1;
  if (id === 'caja') return 3 + (d.contents || []).reduce((s, c) => s + itemKg({ id: c.id, data: c.data || DEFS[c.id]?.data || {} }), 0);
  if (KG[id] !== undefined) return KG[id];
  const s = DEFS[id]?.size || [0.2, 0.2, 0.2];
  return Math.min(40, Math.max(0.2, s[0] * s[1] * s[2] * 300));
}
