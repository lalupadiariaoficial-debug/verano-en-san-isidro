import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Desgaste intermedio, fugas, calidad del aceite y afinación.
// Las piezas pierden "cond" con los kilómetros (más si el motor va muy revolucionado);
// gastadas empiezan a fallar o a gotear, y en 0 dejan de servir.
// ---------------------------------------------------------------------------

// % de vida que pierde cada pieza por km recorrido con el motor prendido
const TRUCK_WEAR = {
  bujia1: 0.8, bujia2: 0.8, bujia3: 0.8, bujia4: 0.8,
  filtro_aire: 0.6, filtro_aceite: 0.8, banda: 0.6, cables: 0.3,
  manguera_sup: 0.45, manguera_inf: 0.45, radiador: 0.18, bomba_agua: 0.25,
  tapon: 0.15, tapa: 0.15, empaque: 0.1, alternador: 0.18, distribuidor: 0.2, carb: 0.15, bomba_gas: 0.2,
  wFL: 0.4, wFR: 0.4, wRL: 0.4, wRR: 0.4,
};
const BUS_WEAR = {
  b_iny1: 0.3, b_iny2: 0.3, b_iny3: 0.3, b_iny4: 0.3,
  b_filtro_diesel: 0.8, filtro_aceite: 0.8, b_banda: 0.6, b_mangueras: 0.45, b_radiador: 0.18,
  b_empaque: 0.1, b_turbo: 0.2, b_alternador: 0.18,
  wFL: 0.35, wFR: 0.35, wRL: 0.35, wRR: 0.35,
};
// piezas que gotean cuando ya están gastadas (abajo de 35%)
const LEAKS = {
  truck: { oil: ['tapon', 'tapa', 'empaque', 'filtro_aceite'], coolant: ['manguera_sup', 'manguera_inf', 'radiador', 'bomba_agua'] },
  bus: { oil: ['filtro_aceite', 'b_empaque'], coolant: ['b_mangueras', 'b_radiador'] },
};
export const WORN = 30; // abajo de esto la pieza se marca "gastada"

// cuánto sirve una pieza gastada (1 = bien, baja poco a poco y en 0 ya no sirve)
export function partQ(host, id) {
  const s = host.slot(id);
  if (!s || !host.ok(id)) return 0;
  const c = s.item.cond;
  return c >= 25 ? 1 : 0.45 + 0.55 * (c / 25);
}

// afinación: valores guardados en la pieza (0 = afinado); van de -5 a +5
export const tuneMix = (host) => host.slot('carb')?.item?.data?.mix || 0;
export const tuneTim = (host) => host.slot('distribuidor')?.item?.data?.tim || 0;
// factor de potencia por mala afinación
export function tuneFactor(host) {
  const m = Math.abs(tuneMix(host)), t = tuneTim(host);
  return Math.max(0.6, 1 - 0.03 * m - (t < 0 ? 0.04 : 0.025) * Math.abs(t));
}

// lo que se oye / se nota con la afinación actual (para el menú de afinar y las pistas)
export function tuneSymptoms(host) {
  const m = tuneMix(host), t = tuneTim(host), out = [];
  if (m >= 2) out.push(m >= 4 ? 'Huele mucho a gasolina y echa humo negro: la mezcla está muy rica.' : 'Huele un poco a gasolina y gasta más: mezcla algo rica.');
  else if (m <= -2) out.push(m <= -4 ? 'Jalonea, petardea y se calienta: la mezcla está muy pobre.' : 'Titubea al acelerar: mezcla algo pobre.');
  else out.push('La mezcla suena pareja.');
  if (t >= 2) out.push(t >= 4 ? 'Pistonea fuerte al acelerar: el tiempo está muy adelantado (eso daña el motor).' : 'Pistonea un poco en subida: tiempo algo adelantado.');
  else if (t <= -2) out.push(t <= -4 ? 'No tiene fuerza y se calienta: el tiempo está muy atrasado.' : 'Le cuesta subir de vueltas: tiempo algo atrasado.');
  else out.push('El tiempo se oye bien.');
  return out;
}

export class Wear {
  constructor(veh, kind) {
    this.v = veh; this.kind = kind;
    this.rates = kind === 'bus' ? BUS_WEAR : TRUCK_WEAR;
    this.leakParts = LEAKS[kind];
    this.leakAcc = { oil: 0, coolant: 0 };
    this.noticed = {};
    this.puddle = null;
  }
  get F() { return this.v.fluids; }

  // fuga por piezas gastadas (L/s); el motor prendido gotea más
  leakRate(fl, running) {
    const H = this.v.host;
    let r = 0;
    for (const id of this.leakParts[fl]) {
      const s = H.slot(id);
      if (!s?.item || !H.secure(s)) continue; // floja o sin pieza ya la maneja el motor
      const c = s.item.cond;
      if (c < 35) r += ((35 - c) / 35) * (fl === 'oil' ? 0.0035 : 0.0045);
    }
    return r * (running ? 1 : 0.2);
  }

  tick(dt, game, rpmF) {
    const v = this.v, H = v.host, F = this.F, e = v.eng;
    if (F.oilQ === undefined) F.oilQ = 85;
    if (v.km === undefined) v.km = 0;
    const running = e.running;
    // kilómetros con el motor prendido
    const km = running ? (v.vel.length() * dt) / 1000 : 0;
    if (km > 0) {
      v.km += km;
      const k = km * (0.6 + 0.8 * Math.min(1.2, rpmF));
      for (const [id, rate] of Object.entries(this.rates)) {
        const s = H.slot(id);
        if (s?.item && s.item.cond > 0) s.item.cond = Math.max(0, s.item.cond - rate * k);
      }
      // el aceite se ensucia; con filtro gastado, más rápido
      const fq = partQ(H, 'filtro_aceite');
      F.oilQ = Math.max(0, F.oilQ - k * (fq >= 1 ? 0.7 : 1.6));
      // aceite muy sucio desgasta el motor (despacio, avisa antes)
      if (F.oilQ < 20 && F.oil > 0.5) e.block = Math.max(0.5, e.block - k * 0.25 * (1 - F.oilQ / 20));
      // tiempo muy adelantado: pistonea y también daña
      if (this.kind === 'truck') {
        const t = tuneTim(H);
        if (t >= 3) e.block = Math.max(0.5, e.block - k * 0.12 * (t - 2));
        // con los km la afinación se mueve un poco
        if (Math.random() < km / 25) this.drift();
      }
    }
    // fugas por piezas gastadas
    for (const fl of ['oil', 'coolant']) {
      const r = this.leakRate(fl, running);
      if (r <= 0 || F[fl] <= 0) continue;
      const l = Math.min(F[fl], r * dt);
      F[fl] -= l; this.leakAcc[fl] += l;
      if (this.leakAcc[fl] > 0.15 && !this.noticed[fl] && game) {
        this.noticed[fl] = true;
        const who = this.kind === 'bus' ? 'el autobús' : 'la camioneta';
        game.toast(fl === 'oil' ? `Huele a aceite quemado: ${who} tiene una fuga de aceite (revisa el empaque, la tapa, el tapón y el filtro).` : `Gotea anticongelante verde abajo de ${who} (revisa las mangueras y el radiador).`);
      }
      this.growPuddle(game, fl, l);
    }
    if (this.puddle && this.puddle.visible) this.puddle.userData.age += dt;
  }

  drift() {
    const H = this.v.host, c = H.slot('carb')?.item, d = H.slot('distribuidor')?.item;
    const it = Math.random() < 0.5 ? c : d;
    if (!it) return;
    const key = it === c ? 'mix' : 'tim';
    it.data[key] = Math.max(-5, Math.min(5, (it.data[key] || 0) + (Math.random() < 0.5 ? -1 : 1)));
  }

  // mancha en el piso abajo del vehículo mientras está parado y goteando
  growPuddle(game, fl, liters) {
    if (!game) return;
    const v = this.v;
    if (v.vel.length() > 0.5) { this.leaving = true; return; }
    const W = game.world;
    let p = this.puddle;
    if (!p) {
      p = this.puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      p.rotation.x = -Math.PI / 2; p.renderOrder = 2; p.userData.l = 0; p.userData.age = 0;
      game.scene.add(p);
    }
    // si el vehículo se movió, la mancha vieja se queda y empieza otra
    const off = this.kind === 'bus' ? -4.3 : 1.6;
    const x = v.pos.x + Math.sin(v.yaw) * off, z = v.pos.z + Math.cos(v.yaw) * off;
    if (this.leaving || Math.hypot(p.position.x - x, p.position.z - z) > 0.8) { p.userData.l = 0; this.leaving = false; }
    p.userData.l += liters;
    p.material.color.set(fl === 'oil' ? '#14110c' : '#2f8a3a');
    p.position.set(x, W.groundAt(x, z, v.pos.y + 1) + 0.03, z);
    const r = Math.min(this.kind === 'bus' ? 1.4 : 0.9, 0.12 + Math.sqrt(p.userData.l) * 0.7);
    p.scale.setScalar(r);
    p.visible = true;
  }

  serialize() { return { oilQ: this.F.oilQ, km: this.v.km || 0 }; }
}

// descripción de la varilla del aceite
export function dipstick(oil, cap, q) {
  const f = oil / cap;
  const lvl = oil <= 0.05 ? 'La varilla sale seca: ¡no tiene aceite!' : f > 0.95 ? 'El aceite llega a la marca de MÁXIMO.' : f > 0.72 ? 'El aceite está entre MÍNIMO y MÁXIMO: bien.' : f > 0.5 ? 'El aceite está cerca del MÍNIMO: échale un poco.' : 'El aceite está abajo del MÍNIMO: ¡échale ya!';
  const col = oil <= 0.05 ? '' : q > 70 ? ' Está color miel, limpio.' : q > 40 ? ' Está café oscuro: todavía sirve.' : q > 20 ? ' Está negro: ya toca cambio de aceite y filtro.' : ' Está negro y espeso: ¡cámbialo cuanto antes, ya está dañando el motor!';
  return lvl + col;
}
export function coolLevel(c, cap) {
  const f = c / cap;
  return c <= 0.05 ? 'El depósito está vacío: ¡no tiene anticongelante!' : f > 0.9 ? 'El anticongelante está lleno.' : f > 0.6 ? 'El anticongelante está bien.' : 'El anticongelante está bajo: échale.';
}
export const oilWord = (q) => (q > 70 ? 'limpio' : q > 40 ? 'usado' : q > 20 ? 'sucio (toca cambio)' : 'muy sucio (¡cámbialo!)');
