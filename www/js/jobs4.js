// Fase 4: fletes y mudanzas, trabajo de campo (pacas), servicio de grúa, lotería y raspaditos, y pesca en la presa.
// Se mezcla en la clase Game (Object.assign(Game.prototype, Jobs4)).
import * as THREE from 'three';
import { buildSedan } from './vehicle.js';
import { M } from './batch.js';
import { DEFS } from './parts.js';
import { clamp, fmtMoney } from './util.js';
import { smellMult, smellNote } from './life.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FURN = ['ropero', 'colchon', 'mesa', 'sillas', 'refri_viejo', 'estufa_vieja'];
const FURN_KG = { ropero: 55, colchon: 22, mesa: 18, sillas: 10, refri_viejo: 50, estufa_vieja: 35 };
const PACA_PAY = 55;
const TOW_L = 3.2, TOW_FRONT = 2.15, TOW_HITCH = -2.7, TOW_KG = 350, TOW_SNAP = 22; // m/s ≈ 80 km/h
const LOTTO_PRICE = 30, RASPA_PRICE = 20;
const FISH = [
  { sp: 'Mojarra', p: 0.58, kg: [0.2, 0.55], price: 45, fight: 0.6 },
  { sp: 'Carpa', p: 0.27, kg: [0.8, 3.0], price: 35, fight: 1.0 },
  { sp: 'Bagre', p: 0.12, kg: [1.0, 4.0], price: 50, fight: 1.2 },
  { sp: 'Lobina', p: 0.03, kg: [1.0, 3.5], price: 90, fight: 1.5 },
];
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function initFase4(st) {
  if (!st.fletes) st.fletes = [];
  if (st.pacas === undefined) st.pacas = null;
  if (st.tow === undefined) st.tow = null;
  if (st.bait === undefined) st.bait = 0;
  if (!st.lotto) st.lotto = { tickets: [], last: null, prize: 0 };
}
// sorteo de la lotería: los domingos (cada 7 días)
const drawDay = (day) => Math.ceil(day / 7) * 7 + (day % 7 === 0 ? 7 : 0);

export const Jobs4 = {
  // ---------------------------------------------------------------- tablero de avisos
  boardOffers() {
    const st = this.state, W = this.world;
    if (st.board && st.board.day === this.day) return st.board.offers;
    const ranchos = W.ranchos.filter((r) => !r.village);
    const offers = [];
    for (let i = 0; i < 2; i++) {
      const a = pick(W.ranchos);
      let b = pick(W.ranchos), tries = 0;
      while ((b === a || Math.hypot(a.x - b.x, a.z - b.z) < 300) && tries++ < 20) b = pick(W.ranchos);
      const n = 2 + Math.floor(Math.random() * 3);
      const items = [];
      const pool = [...FURN];
      for (let k = 0; k < n; k++) items.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      const kg = items.reduce((s, id) => s + FURN_KG[id], 0);
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      offers.push({ type: 'flete', from: a.name, to: b.name, fx: a.mail.x, fz: a.mail.z, hx: a.x, hz: a.z, x: b.mail.x, z: b.mail.z, items, kg, pay: Math.round((180 + dist * 0.35 + kg * 2.5) / 10) * 10 });
    }
    const r = pick(ranchos);
    const n = 6 + Math.floor(Math.random() * 5);
    offers.push({ type: 'pacas', ranch: r.name, n, field: r.field, corral: r.corral, pay: n * PACA_PAY });
    st.board = { day: this.day, offers };
    return offers;
  },
  board() {
    const st = this.state;
    const offers = this.boardOffers();
    const busy = st.fletes.length >= 2;
    const rows = offers.map((o, i) => {
      if (o.taken) return '';
      if (o.type === 'flete') return `<div class="srow"><span class="nm"><b>Mudanza:</b> de ${esc(o.from)} a ${esc(o.to)}<br><small>${o.items.map((id) => DEFS[id].name).join(', ')} · ~${o.kg} kg · pagan ${fmtMoney(o.pay)} si llega sin golpes</small></span><span class="qty"><button data-o="${i}" ${busy ? 'disabled' : ''}>Aceptar</button></span></div>`;
      return `<div class="srow"><span class="nm"><b>Trabajo de campo:</b> ${esc(o.ranch)}<br><small>Acarrear ${o.n} pacas de rastrojo de la milpa al corral (25 kg cada una) · ${fmtMoney(PACA_PAY)} por paca</small></span><span class="qty"><button data-o="${i}" ${st.pacas ? 'disabled' : ''}>Aceptar</button></span></div>`;
    }).join('') || '<p>Ya no hay avisos hoy. Mañana ponen más.</p>';
    this.modal('Tablero de avisos', `<p class="sub">Avisos de la gente del valle. Cambian cada día. Los muebles son pesados: mejor en la caja de la camioneta, y maneja con cuidado.</p><div class="shop">${rows}</div>`, [{ label: 'Cerrar', primary: true }]);
    $('mBody').querySelectorAll('button[data-o]').forEach((b) => (b.onclick = () => {
      const o = offers[+b.dataset.o];
      o.taken = true;
      this.closeScreens();
      if (o.type === 'flete') this.startFlete(o); else this.startPacas(o);
    }));
  },

  // ---------------------------------------------------------------- mudanzas
  startFlete(o) {
    const st = this.state, W = this.world;
    const id = Date.now() % 1e8;
    const job = { id, from: o.from, to: o.to, x: o.x, z: o.z, fx: o.fx, fz: o.fz, pay: o.pay, kg: o.kg, uids: [], got: 0 };
    // los muebles quedan afuera de la casa de origen, entre el buzón y la casa
    const dx = o.hx - o.fx, dz = o.hz - o.fz, L = Math.hypot(dx, dz) || 1;
    o.items.forEach((iid, k) => {
      const it = this.items.create(iid, { data: { flete: id, dest: o.to, kg: FURN_KG[iid] } });
      const t = 3 + k * 0.6, side = (k % 2 ? 1 : -1) * (1 + k * 0.4);
      const x = o.fx + (dx / L) * t + (-dz / L) * side, z = o.fz + (dz / L) * t + (dx / L) * side;
      this.items.placeWorld(it, x, W.groundAt(x, z), z, Math.atan2(dx, dz));
      job.uids.push(it.uid);
    });
    st.fletes.push(job);
    this.toast(`Mudanza aceptada: los muebles están afuera de ${o.from}. Llévalos a ${o.to} (salen en el mapa) y déjalos junto a su buzón.`);
  },
  checkFlete(it) {
    const st = this.state, job = st.fletes.find((j) => j.id === it.data.flete);
    if (!job) return;
    const p = this.items.worldPos(it);
    if (Math.hypot(p.x - job.x, p.z - job.z) > 8) return;
    const share = (FURN_KG[it.id] || 20) / job.kg;
    const pay = Math.round(job.pay * share * (it.cond / 100) * smellMult(st));
    st.money += pay; job.got += pay;
    job.uids = job.uids.filter((u) => u !== it.uid);
    this.items.destroy(it);
    this.audio.cash();
    this.toast(`Entregaste ${DEFS[it.id].name}${it.cond < 95 ? ` (llegó al ${Math.round(it.cond)}%)` : ''}. +${fmtMoney(pay)}${smellNote(st)}`);
    if (!job.uids.length) {
      st.fletes = st.fletes.filter((j) => j !== job);
      this.toast(`Mudanza terminada en ${job.to}. En total cobraste ${fmtMoney(job.got)}.`);
    }
  },
  // los golpes maltratan lo que llevas atrás
  cargoCrash(impact) {
    if (impact < 4) return;
    let hurt = 0;
    for (const it of this.items.all.values()) {
      if ((it.loc.t !== 'bed' && it.loc.t !== 'trailer') || !it.data.flete) continue;
      it.cond = Math.max(10, it.cond - impact * 2.2);
      hurt++;
    }
    if (hurt) this.toast('¡Se maltrató la mudanza! Los muebles golpeados pagan menos.');
  },
  cancelFlete(job) {
    const st = this.state;
    for (const u of job.uids) { const it = this.items.all.get(u); if (it) { if (st.held === it) { st.held = null; this.updateHeld(); } this.items.destroy(it); } }
    st.fletes = st.fletes.filter((j) => j !== job);
  },

  // ---------------------------------------------------------------- pacas
  startPacas(o) {
    const st = this.state, W = this.world;
    const id = Date.now() % 1e8;
    for (let k = 0; k < o.n; k++) {
      const it = this.items.create('paca', { data: { paca: id } });
      const x = o.field.x + rnd(-5, 5), z = o.field.z + rnd(-6, 6);
      this.items.placeWorld(it, x, W.groundAt(x, z), z, Math.random() * 3);
    }
    st.pacas = { id, ranch: o.ranch, n: o.n, done: 0, field: o.field, corral: o.corral, pay: o.pay };
    this.toast(`Trabajo de campo en ${o.ranch}: las pacas están en la milpa. Llévalas al corral (cercado de madera junto a la casa).`);
  },
  checkPaca(it) {
    const st = this.state, J = st.pacas;
    if (!J || it.data.paca !== J.id) return;
    const p = this.items.worldPos(it);
    if (Math.hypot(p.x - J.corral.x, p.z - J.corral.z) > 6) return;
    it.data.paca = 0; it.data.stacked = J.id;
    J.done++;
    this.audio.thud(0.3);
    if (J.done < J.n) { this.toast(`Paca en el corral: ${J.done} de ${J.n}.`); return; }
    const pay = Math.round(J.pay * smellMult(st));
    st.money += pay; this.audio.cash();
    for (const q of [...this.items.all.values()]) if (q.data.stacked === J.id && q.loc.t === 'world') this.items.destroy(q);
    st.pacas = null;
    this.toast(`¡Listo! El ranchero acomodó las ${J.n} pacas y te pagó ${fmtMoney(pay)}${smellNote(st)}.`);
  },
  cancelPacas() {
    const st = this.state, J = st.pacas;
    if (!J) return;
    for (const q of [...this.items.all.values()]) if (q.data.paca === J.id || q.data.stacked === J.id) { if (st.held === q) { st.held = null; this.updateHeld(); } this.items.destroy(q); }
    st.pacas = null;
  },

  // ---------------------------------------------------------------- grúa
  towMenu(buttons) {
    const st = this.state;
    if (st.tow) {
      buttons.push({ label: 'Cancelar la grúa', fn: () => { this.endTow(false); this.toast('Cancelaste el servicio de grúa.'); } });
      return `<p>Servicio de grúa: el carro está ${st.tow.hooked ? 'enganchado a tu camioneta. Tráelo aquí al taller' : `tirado en <b>${esc(st.tow.where)}</b> (sale en el mapa)`}. Paga <b>${fmtMoney(st.tow.pay)}</b>.</p>`;
    }
    const roads = this.world.roads.filter((r) => r.type !== 3 && r.pts.length > 2);
    let pt = null, road = null;
    const S = this.world.spots.tallerBay;
    for (let tries = 0; tries < 40 && !pt; tries++) {
      road = pick(roads);
      const i = 1 + Math.floor(Math.random() * (road.pts.length - 2));
      const p = road.pts[i], q = road.pts[i + 1] || road.pts[i - 1];
      const d = Math.hypot(p.x - S.x, p.z - S.z);
      if (d < 350 || d > 1300 || this.world.isWater(p.x, p.z, 1)) continue;
      const tx = q.x - p.x, tz = q.z - p.z, L = Math.hypot(tx, tz) || 1;
      const off = (road.w || 6) / 2 + 1.6;
      pt = { x: p.x + (-tz / L) * off, z: p.z + (tx / L) * off, yaw: Math.atan2(tx, tz), d };
    }
    if (!pt) return '';
    const pay = Math.round((350 + pt.d * 0.45) / 10) * 10;
    buttons.push({ label: `Grúa (${fmtMoney(pay)})`, fn: () => {
      st.tow = { x: pt.x, z: pt.z, yaw: pt.yaw, where: road.name, pay, color: pick(['#8a1f1f', '#d8d4c8', '#2b4a6a', '#5a6a3a', '#a07a2a']), hooked: false };
      this.buildTow();
      this.toast(`Grúa: el carro está en ${road.name} (sale en el mapa). Llévate una cadena de remolque (El Pistón la vende) y engánchalo a tu camioneta.`);
    } });
    return `<p>"También me hablan para la grúa: se quedó tirado un carro en <b>${esc(road.name)}</b>. Si me lo traes con tu camioneta te doy <b>${fmtMoney(pay)}</b>. Ocupas una <b>cadena de remolque</b>."</p>`;
  },
  buildTow() {
    const st = this.state;
    if (this.towCar) { this.towCar.root.removeFromParent(); this.towCar = null; }
    if (!st.tow) return;
    const s = buildSedan(st.tow.color, true);
    this.scene.add(s.root);
    s.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const hm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 1.2), M.hit);
    hm.position.set(0, 0.7, 2.0);
    hm.userData.hit = { key: 'towcar', label: 'Carro descompuesto', data: {} };
    s.body.add(hm);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#202020' }));
    line.frustumCulled = false; line.visible = false;
    this.scene.add(line);
    this.towCar = { ...s, hits: [hm], line };
    // si se guardó enganchado, aparece detrás de la camioneta
    if (st.tow.hooked) {
      const T = this.truck, p = T.toWorld(0, TOW_HITCH - TOW_L - TOW_FRONT);
      st.tow.x = p.x; st.tow.z = p.z; st.tow.yaw = T.yaw;
    }
    this.placeTowCar();
  },
  placeTowCar() {
    const st = this.state, C = this.towCar, t = st.tow, W = this.world;
    const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw);
    const yf = W.groundAt(t.x + fx * 1.3, t.z + fz * 1.3), yb = W.groundAt(t.x - fx * 1.3, t.z - fz * 1.3);
    C.root.position.set(t.x, (yf + yb) / 2, t.z);
    C.root.rotation.set(-Math.atan2(yf - yb, 2.6), t.yaw, 0, 'YXZ');
  },
  towHook() {
    const st = this.state, T = this.truck, t = st.tow;
    if (!t) return;
    if (t.hooked) {
      const p = T.toWorld(0, TOW_HITCH - 1);
      t.hooked = false;
      const it = this.items.create('cadena');
      this.items.placeWorld(it, p.x, this.world.groundAt(p.x, p.z), p.z);
      this.toast('Desenganchaste el carro. La cadena quedó en el piso.');
      return;
    }
    if (!st.held || st.held.id !== 'cadena') { this.toast('Necesitas una cadena de remolque en la mano (la vende El Pistón).'); return; }
    const h = T.toWorld(0, TOW_HITCH), C = this.towCar.root.position;
    const fx = C.x + Math.sin(t.yaw) * TOW_FRONT, fz = C.z + Math.cos(t.yaw) * TOW_FRONT;
    if (Math.hypot(h.x - fx, h.z - fz) > 6) { this.toast('Pon la parte de atrás de la camioneta frente al carro (a unos 3 metros) para engancharlo.'); return; }
    this.items.destroy(st.held); st.held = null; this.updateHeld();
    t.hooked = true;
    this.audio.thud(0.4);
    this.toast('Enganchaste el carro con la cadena. Maneja despacio (menos de 80 km/h) y llévalo al taller de Beto.');
  },
  updateTow(dt, dyn) {
    const st = this.state, t = st.tow, C = this.towCar;
    if (!t) { if (C) this.buildTow(); return; }
    if (!C) { this.buildTow(); return; }
    const T = this.truck;
    if (t.hooked) {
      const h = T.toWorld(0, TOW_HITCH);
      const fx = t.x + Math.sin(t.yaw) * TOW_FRONT, fz = t.z + Math.cos(t.yaw) * TOW_FRONT;
      const dx = h.x - fx, dz = h.z - fz, d = Math.hypot(dx, dz);
      if (T.vel.length() > TOW_SNAP || d > TOW_L + 4) {
        t.hooked = false; C.line.visible = false;
        this.audio.thud(0.8);
        this.toast('¡Se reventó la cadena! Ibas muy rápido. Compra otra cadena y vuelve por el carro.');
      } else if (d > TOW_L) {
        // la cadena jala: el carro se acerca y voltea hacia la camioneta
        const k = 1 - TOW_L / d;
        const cx = t.x + dx * k, cz = t.z + dz * k;
        const want = Math.atan2(h.x - cx, h.z - cz);
        let da = want - t.yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
        t.yaw += da * Math.min(1, dt * 4);
        const nfx = cx + Math.sin(t.yaw) * TOW_FRONT, nfz = cz + Math.cos(t.yaw) * TOW_FRONT;
        // conservar la distancia de la cadena desde la defensa
        const ex = h.x - nfx, ez = h.z - nfz, e = Math.hypot(ex, ez);
        t.x = cx + (e > TOW_L ? ex * (1 - TOW_L / e) : 0); t.z = cz + (e > TOW_L ? ez * (1 - TOW_L / e) : 0);
      }
      this.placeTowCar();
      const hy = this.world.groundAt(h.x, h.z) + 0.55;
      const fy = C.root.position.y + 0.45;
      const P = C.line.geometry.attributes.position;
      P.setXYZ(0, h.x, hy, h.z);
      P.setXYZ(1, t.x + Math.sin(t.yaw) * TOW_FRONT, fy, t.z + Math.cos(t.yaw) * TOW_FRONT);
      P.needsUpdate = true;
      C.line.visible = true;
      // llegó al taller
      const S = this.world.spots.tallerBay;
      if (Math.hypot(t.x - S.x, t.z - S.z) < 12 && T.vel.length() < 1) {
        const pay = Math.round(t.pay * smellMult(st));
        st.money += pay; this.audio.cash();
        this.toast(`Beto recibió el carro. +${fmtMoney(pay)}${smellNote(st)}. Tu cadena te la deja junto al taller.`);
        const it = this.items.create('cadena');
        this.items.placeWorld(it, S.x + 3, S.y, S.z + 2);
        this.endTow(true);
      }
    } else {
      C.line.visible = false;
      // parado estorba como cualquier carro
      for (const s of [1.3, -1.3]) dyn.push({ x: t.x + Math.sin(t.yaw) * s, z: t.z + Math.cos(t.yaw) * s, r: 1.0 });
    }
  },
  endTow() {
    const C = this.towCar;
    if (C) { C.root.removeFromParent(); C.line.removeFromParent(); }
    this.towCar = null;
    this.state.tow = null;
  },

  // ---------------------------------------------------------------- lotería
  lottery() {
    const st = this.state, L = st.lotto, day = this.day;
    const tk = L.tickets.map((t) => `<li>Cachito <b>${t.num}</b> · sorteo del día ${t.draw}</li>`).join('') || '<li>No tienes cachitos.</li>';
    const last = L.last ? `<p>Último sorteo (día ${L.last.day}): salió el <b>${L.last.num}</b>.</p>` : '';
    this.modal('Lotería y raspaditos', `<p class="sub">Doña Lupe vende cachitos de la Lotería (el sorteo es cada 7 días, el día ${drawDay(day)}) y raspaditos de premio al instante.</p>${last}
      ${L.prize ? `<p class="ok"><b>¡Tienes un premio de ${fmtMoney(L.prize)} por cobrar!</b></p>` : ''}
      <p><b>Premios del cachito:</b> 5 cifras $150,000 · últimas 4 $15,000 · últimas 3 $1,500 · últimas 2 $300 · la última (reintegro) $30.</p>
      <h4>Tus cachitos</h4><ul>${tk}</ul>`, [
      { label: 'Cerrar' },
      ...(L.prize ? [{ label: `Cobrar ${fmtMoney(L.prize)}`, primary: true, fn: () => { st.money += L.prize; this.audio.cash(); this.toast(`Cobraste ${fmtMoney(L.prize)} de la lotería.`); L.prize = 0; } }] : []),
      { label: `Raspadito (${fmtMoney(RASPA_PRICE)})`, disabled: st.money < RASPA_PRICE, fn: () => { this.raspadito(); return true; } },
      { label: `Cachito (${fmtMoney(LOTTO_PRICE)})`, disabled: st.money < LOTTO_PRICE || L.tickets.length >= 5, fn: () => {
        st.money -= LOTTO_PRICE;
        const num = String(Math.floor(Math.random() * 100000)).padStart(5, '0');
        L.tickets.push({ num, draw: drawDay(day) });
        this.toast(`Compraste el cachito ${num}. El sorteo es el día ${drawDay(day)}.`);
        setTimeout(() => this.lottery(), 0);
      } },
    ]);
  },
  raspadito() {
    const st = this.state;
    st.money -= RASPA_PRICE;
    const r = Math.random();
    const prize = r < 0.0002 ? 20000 : r < 0.005 ? 1000 : r < 0.05 ? 100 : r < 0.25 ? 20 : 0;
    const SYM = ['🌽', '🐓', '🌵', '⭐', '🍋', '🐴'];
    let sy;
    if (prize) { const s = prize >= 20000 ? '⭐' : prize >= 1000 ? '🐴' : prize >= 100 ? '🐓' : '🌽'; sy = [s, s, s]; }
    else { sy = [pick(SYM), pick(SYM), pick(SYM)]; if (sy[0] === sy[1] && sy[1] === sy[2]) sy[2] = SYM[(SYM.indexOf(sy[2]) + 1) % SYM.length]; }
    st.money += prize;
    if (prize) this.audio.cash();
    $('mBody').innerHTML = `<p class="sub">Tres iguales = premio. 🌽 $20 · 🐓 $100 · 🐴 $1,000 · ⭐ $20,000</p><p style="font-size:46px;text-align:center;letter-spacing:12px">${sy.join(' ')}</p><p style="text-align:center"><b>${prize ? '¡Ganaste ' + fmtMoney(prize) + '!' : 'Nada esta vez.'}</b> Tienes ${fmtMoney(st.money)}.</p>`;
  },
  lottoNewDay() {
    const st = this.state, L = st.lotto, day = this.day;
    if (!L || day % 7 !== 0) return;
    const num = String(Math.floor(Math.random() * 100000)).padStart(5, '0');
    L.last = { day, num };
    let won = 0;
    for (const t of L.tickets.filter((q) => q.draw <= day)) {
      let m = 0; while (m < 5 && t.num[4 - m] === num[4 - m]) m++;
      won += [0, 30, 300, 1500, 15000, 150000][m];
    }
    L.tickets = L.tickets.filter((q) => q.draw > day);
    if (won) L.prize += won;
    setTimeout(() => this.toast(`🎟 Sorteo de la Lotería: salió el ${num}.${won ? ` ¡Ganaste ${fmtMoney(won)}! Cóbralo con Doña Lupe.` : ''}`), 4000);
  },

  // ---------------------------------------------------------------- pesca
  useRod() {
    const st = this.state, F = this.fishing, P = this.player;
    if (F) {
      if (F.phase === 'wait') { this.endFishing('Recogiste el hilo.'); return; }
      if (F.phase === 'bite') { F.phase = 'reel'; F.tension = 45; F.prog = 0; F.low = 0; this.toast('¡Lo enganchaste! Sostén clic para jalar, suelta para que no se reviente el hilo.'); return; }
      return;
    }
    if (st.bait <= 0) { this.toast('No tienes carnada. Compra lombrices en la tienda y haz clic con ellas en la mano.'); return; }
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), W = this.world;
    let spot = null;
    for (const d of [3, 5, 7, 9, 12]) { const x = P.pos.x + fx * d, z = P.pos.z + fz * d; if (W.isWater(x, z, -0.1)) { spot = { x, z }; break; } }
    if (!spot) { this.toast('Apunta hacia el agua (en la orilla de la presa o desde el muelle).'); return; }
    st.bait--;
    const h = (st.minutes % 1440) / 60;
    const good = (h > 5.5 && h < 9.5) || (h > 17.5 && h < 21) || this.world.rain > 0.2;
    const bob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: '#e03020', roughness: 0.4 }));
    bob.position.set(spot.x, W.waterY + 0.03, spot.z);
    this.scene.add(bob);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#dddddd' }));
    line.frustumCulled = false;
    this.scene.add(line);
    this.fishing = { phase: 'wait', t: good ? rnd(3, 10) : rnd(6, 20), bob, line, spot, from: P.pos.clone() };
    this.audio.click();
    this.toast(`Lanzaste el anzuelo${good ? ' (buena hora para pescar)' : ''}. Espera a que pique… (carnada: ${st.bait})`);
  },
  endFishing(msg) {
    const F = this.fishing;
    if (!F) return;
    F.bob.removeFromParent(); F.line.removeFromParent();
    this.fishing = null;
    $('fishUI').hidden = true;
    if (msg) this.toast(msg);
  },
  updateFishing(dt) {
    const F = this.fishing, st = this.state;
    if (!F) return;
    if (!st.held || st.held.id !== 'cana' || this.inVehicle || this.player.pos.distanceTo(F.from) > 3) { this.endFishing('Dejaste de pescar.'); return; }
    const W = this.world, t = performance.now() / 1000;
    // hilo de la punta de la caña al corcho
    const tip = new THREE.Vector3(0.35, 0.25, -1.3).applyMatrix4(this.camera.matrixWorld);
    const P = F.line.geometry.attributes.position;
    P.setXYZ(0, tip.x, tip.y, tip.z); P.setXYZ(1, F.bob.position.x, F.bob.position.y, F.bob.position.z); P.needsUpdate = true;
    const ui = $('fishUI');
    if (F.phase === 'wait') {
      F.bob.position.y = W.waterY + 0.03 + Math.sin(t * 2) * 0.01;
      F.t -= dt;
      if (F.t <= 0) { F.phase = 'bite'; F.t = 1.3; this.audio.click(); this.toast('¡Pica! Clic rápido'); }
    } else if (F.phase === 'bite') {
      F.bob.position.y = W.waterY - 0.05 + Math.sin(t * 25) * 0.04;
      F.t -= dt;
      if (F.t <= 0) { this.endFishing('Se comió la carnada y se fue.'); }
    } else if (F.phase === 'reel') {
      if (!F.fish) {
        let r = Math.random(), f = FISH[0];
        for (const q of FISH) { if (r < q.p) { f = q; break; } r -= q.p; }
        F.fish = { ...f, kg: Math.round(rnd(f.kg[0], f.kg[1]) * 100) / 100 };
      }
      const fight = F.fish.fight * (0.7 + F.fish.kg * 0.15);
      F.tension += (this.input.lmb ? 50 : -42) * dt + Math.sin(t * 3.1 + F.fish.kg) * 30 * fight * dt + (Math.random() - 0.5) * 40 * fight * dt;
      F.tension = clamp(F.tension, 0, 110);
      const good = F.tension > 25 && F.tension < 85;
      F.prog += (good ? 15 : this.input.lmb ? 4 : 0) / fight * dt;
      F.low = F.tension < 8 ? F.low + dt : 0;
      F.bob.position.y = W.waterY - 0.03 + Math.sin(t * 9) * 0.03;
      ui.hidden = false;
      $('fishT').style.width = clamp(F.tension, 0, 100) + '%';
      $('fishT').style.background = F.tension > 85 ? '#e04030' : F.tension < 25 ? '#d0a030' : '#50b060';
      $('fishP').style.width = clamp(F.prog, 0, 100) + '%';
      if (F.tension >= 100) { this.endFishing('¡Se reventó el hilo! Jalaste muy fuerte.'); return; }
      if (F.low > 2.5) { this.endFishing('El pez se soltó: dejaste el hilo muy flojo.'); return; }
      if (F.prog >= 100) {
        const f = F.fish;
        const it = this.items.create('pez', { data: { sp: f.sp, kg: f.kg, price: Math.round(f.price * f.kg) } });
        this.endFishing(`¡Sacaste ${f.sp === 'Mojarra' || f.sp === 'Carpa' || f.sp === 'Lobina' ? 'una' : 'un'} ${f.sp.toLowerCase()} de ${f.kg.toFixed(2)} kg! Véndela en la tienda o cocínala en casa.`);
        if (st.held) { const p = this.player.pos; this.items.placeWorld(it, p.x + 0.6, W.groundAt(p.x + 0.6, p.z, p.y + 1, true), p.z); }
        else this.hold(it);
        this.audio.cash();
      }
    }
  },
  sellFish() {
    const st = this.state, P = this.player.pos;
    const fish = [...this.items.near(P.x, P.z, 4, (i) => i.id === 'pez' && (i.loc.t === 'world' || i.loc.t === 'bed'))];
    if (st.held && st.held.id === 'pez') fish.push(st.held);
    if (!fish.length) { this.toast('Trae el pescado en la mano o déjalo en el mostrador.'); return; }
    const pay = fish.reduce((s, f) => s + (f.data.price || 20), 0);
    for (const f of fish) { if (st.held === f) { st.held = null; this.updateHeld(); } this.items.destroy(f); }
    st.money += pay; this.audio.cash();
    this.toast(`Doña Lupe te compró ${fish.length} pescado${fish.length > 1 ? 's' : ''}: +${fmtMoney(pay)}.`);
  },

  // ---------------------------------------------------------------- libreta y mapa
  fase4JobsHtml() {
    const st = this.state;
    const fl = st.fletes.map((j) => `<li>Mudanza de <b>${esc(j.from)}</b> a <b>${esc(j.to)}</b> · faltan ${j.uids.length} muebles · ${fmtMoney(j.pay)}</li>`).join('') || '<li>Ninguna. Mira el tablero de avisos de la plaza.</li>';
    const pa = st.pacas ? `<li>${esc(st.pacas.ranch)}: ${st.pacas.done}/${st.pacas.n} pacas en el corral · ${fmtMoney(st.pacas.pay)}</li>` : '<li>Ninguno. Mira el tablero de avisos.</li>';
    const tw = st.tow ? `<li>Carro en ${esc(st.tow.where)} · ${st.tow.hooked ? 'enganchado' : 'esperando'} · ${fmtMoney(st.tow.pay)}</li>` : '<li>Ninguno. Pregúntale a Beto.</li>';
    const lt = st.lotto.tickets.length ? `<li>${st.lotto.tickets.length} cachitos para el sorteo del día ${st.lotto.tickets[0].draw}</li>` : '';
    return `<h4>Mudanzas</h4><ul>${fl}</ul><h4>Trabajo de campo</h4><ul>${pa}</ul><h4>Grúa</h4><ul>${tw}</ul><h4>Pesca y lotería</h4><ul><li>Carnada: ${st.bait}</li>${lt}${st.lotto.prize ? `<li><b>Premio por cobrar: ${fmtMoney(st.lotto.prize)}</b></li>` : ''}</ul>`;
  },
  fase4MapMarks(mark) {
    const st = this.state;
    for (const j of st.fletes) { mark(j.fx, j.fz, '#2a7a8a', 'Muebles'); mark(j.x, j.z, '#1a5a6a', 'Mudanza'); }
    if (st.pacas) { mark(st.pacas.field.x, st.pacas.field.z, '#a08020', 'Pacas'); mark(st.pacas.corral.x, st.pacas.corral.z, '#6a5010', 'Corral'); }
    if (st.tow && !st.tow.hooked) mark(st.tow.x, st.tow.z, '#b02020', 'Grúa');
  },
};
