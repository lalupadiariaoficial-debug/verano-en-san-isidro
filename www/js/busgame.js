// Todo lo del autobús del lado del juego: comprarlo, subir y caminar adentro, manejarlo y los viajes con pasajeros.
// Se mezcla en la clase Game (Object.assign(Game.prototype, BusGame)).
import * as THREE from 'three';
import { BUS_F, BUS_SEATS, BUS_DOORS, BUS_TANK, BUS_OIL, BUS_COOL, BUS_HX, BUS_HZ } from './bus.js';
import { makePerson } from './npc.js';
import { BOLT_MAX, updateBoltVisual, DEFS } from './parts.js';
import { clamp, fmtMoney, fmtTime } from './util.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const BUS_PRICE = 8000;
// minutos de juego por segundo real (igual que en game.js)
const TR = 1 / 3;
export const BUS_SHOP = ['b_empaque', 'b_culata', 'b_inyector', 'b_turbo', 'b_radiador', 'b_mangueras', 'b_alternador', 'b_compresor', 'b_banda', 'b_marcha', 'b_filtro_diesel', 'b_clima', 'b_valv_puerta', 'b_fusibles', 'b_llanta', 'b_puerta', 'b_susp_serie',
  'b_turbo_dep', 'b_clima_pro', 'b_llanta_dep', 'b_susp_aire', 'b_asientos'];
const CALLERS = ['Doña Chela', 'Don Pancho', 'La maestra Lucía', 'El padre Tomás', 'Don Goyo', 'Doña Rosa', 'La familia Martínez', 'El comisariado ejidal', 'Doña Toña', 'La señora Inés', 'El equipo de fútbol', 'Las señoras del rosario', 'Don Chencho', 'La familia Ramírez'];
const REASONS = ['van a una boda', 'van a misa', 'regresan del mercado', 'van a un bautizo', 'van a trabajar', 'van al partido', 'van a visitar a la familia', 'van a unos XV años', 'regresan de la escuela', 'van al doctor', 'van a la feria'];
const BUS_SLOT_NAMES = {
  b_empaque: 'Empaque de culata', b_culata: 'Culata diésel', b_turbo: 'Turbo', b_radiador: 'Radiador', b_mangueras: 'Mangueras del radiador', b_alternador: 'Alternador', b_compresor: 'Compresor del clima',
  b_banda: 'Banda serpentina', b_marcha: 'Marcha', bateria: 'Batería', b_filtro_diesel: 'Filtro de diésel', filtro_aceite: 'Filtro de aceite', b_clima: 'Equipo de clima', puerta1: 'Puerta', b_susp: 'Suspensión', b_valv_puerta: 'Válvula de la puerta (frente)', b_fusibles: 'Caja de fusibles (frente)',
};

export const BusGame = {
  // ---------------- estado inicial: abandonado en el corralón ----------------
  busNewState() { return { owned: false, calls: [], trip: null, nextCall: 0, ran: false, trips: 0 }; },
  busAbandoned() {
    const B = this.bus, H = B.host, S = this.world.spots;
    for (const s of H.slots) if (s.item) { const it = s.item; H.remove(s); this.items.destroy(it); }
    B.placeAt(S.corralonBus.x, S.corralonBus.z, 0);
    B.fluids = { oil: 0, coolant: 0, fuel: 0 };
    Object.assign(B.eng, { running: false, rpm: 0, temp: 24, gear: 1, auto: 1, block: 100, seized: false });
    B.blocks = [true, true, true, true];
    B.doorsOpen = false; B.doorAmt = 0; B.ac = false; B.setLux(false); B.setPaint('#ddd6c3'); B.host.hoodOpen = false; B.host.frontOpen = false; B.locked = false;
    B.handbrake = true; B.lights = false; B.ignition = false; B.cabinT = 32;
    const inst = (slot, id, tight) => { const it = this.items.create(id); H.install(H.slot(slot), it); it.bolts.fill(tight); updateBoltVisual(it); };
    inst('b_susp', 'b_susp_serie', BOLT_MAX);
    inst('b_empaque', 'b_empaque', 0);
    inst('b_culata', 'b_culata', 2);
    inst('puerta1', 'b_puerta', BOLT_MAX);
    inst('b_radiador', 'b_radiador', 3);
    inst('b_alternador', 'b_alternador', BOLT_MAX);
  },
  // piezas que venían sueltas adentro del autobús: la grúa las deja en el tejabán
  busDeliverParts() {
    const S = this.world.spots, fl = S.busShedFloor, tb = S.busShedTable;
    for (let i = 0; i < 4; i++) { const it = this.items.create('b_llanta'); this.items.placeWorld(it, fl.x + 0.25, this.world.homeY + 0.04, fl.z - 4.6 + i * 0.42, Math.PI / 2); }
    const put = (id, dz, ry = 0) => { const it = this.items.create(id); this.items.placeWorld(it, fl.x, fl.y, fl.z + dz, ry); };
    put('b_turbo', 0.2); put('b_mangueras', 1.2);
    const tput = (id, dx, dz) => { const it = this.items.create(id); this.items.placeWorld(it, tb.x + dx, tb.y, tb.z + dz, 0); };
    tput('b_inyector', -0.15, -0.9); tput('b_inyector', 0.15, -0.9); tput('b_banda', 0, 0.2);
  },

  // ---------------- corralón ----------------
  corralonMenu() {
    const st = this.state, bs = st.bus;
    if (bs.owned) {
      this.modal('Don Fermín', '<p>"¿Qué tal quedó el autobús? Las refacciones para él las consigues en El Pistón o por teléfono. ¡Que te vaya bien con los viajes!"</p>', [{ label: 'Gracias' }]);
      return;
    }
    this.modal('Don Fermín · Corralón El Fierro', `<p>"¿Te interesa el autobús? Era de la ruta a San Isidro: moderno, motor diésel atrás, con clima y todo. Pero lleva años parado y está desarmado: no tiene llantas, le faltan inyectores, la batería, la marcha, el compresor, el equipo del clima, y en la tapa del frente la válvula de la puerta y la caja de fusibles..."</p>
      <p>"Te lo dejo en <b>${fmtMoney(BUS_PRICE)}</b> y te lo llevo con la grúa a tu casa, a un tejabán junto a la cochera. Las piezas sueltas que trae adentro te las dejo ahí también."</p>
      <p>Tienes <b>${fmtMoney(st.money)}</b>.</p>`, [
      { label: 'Ahora no' },
      { label: `Comprar (${fmtMoney(BUS_PRICE)})`, primary: true, disabled: st.money < BUS_PRICE, fn: () => this.buyBus() },
    ]);
  },
  buyBus() {
    const st = this.state, bs = st.bus;
    if (st.money < BUS_PRICE || bs.owned) return;
    st.money -= BUS_PRICE; bs.owned = true; bs.nextCall = st.minutes + 30;
    this.audio.cash();
    this.fade(() => {
      const S = this.world.spots.busShed;
      this.bus.placeAt(S.x, S.z, Math.PI);
      this.busDeliverParts();
      this.addMinutes(90);
      this.toast('¡Compraste el autobús! La grúa lo dejó en el tejabán, junto a la cochera.');
      setTimeout(() => this.toast('Revisa la libreta (Tab): ahí está la lista de lo que le falta. Las refacciones de autobús están en El Pistón.'), 2600);
      this.save(true);
    });
  },

  // ---------------- subir, caminar, sentarse ----------------
  busEnter(door) {
    const B = this.bus, P = this.player;
    if (this.dragging) this.releaseTrailer();
    if (B.locked) { this.toast('Está cerrado con llave. Abre la chapa (junto a la puerta, adelante).'); return; }
    if (!B.doorOpenEff(door)) { B.doorsOpen = true; this.audio.thud(0.3); this.toast('Empujaste la puerta y se abrió (sin aire no aprieta). Usa la válvula de afuera para abrir y cerrar.'); return; }
    if (B.speed > 0.5) { this.toast('El autobús se está moviendo.'); return; }
    this.busMode = 'walk';
    this.busLocal = { x: -0.85, z: BUS_DOORS[door].z };
    P.yaw = B.yaw - Math.PI / 2; P.pitch = 0;
    this.audio.thud(0.15);
  },
  busExit(door) {
    const B = this.bus, P = this.player;
    this.busMode = null;
    const w = B.toWorld(-1.75, BUS_DOORS[door].z);
    P.pos.set(w.x, this.world.groundAt(w.x, w.z, B.pos.y + 1), w.z); P.vy = 0;
    P.yaw = B.yaw + Math.PI / 2;
    this.audio.thud(0.15);
  },
  // sacar al jugador si está adentro (grúa, desmayo, guardar...)
  busForceOut() { if (this.busMode) this.busExit(0); },
  busSit() {
    if (this.busMode !== 'walk') { this.toast('Sube por la puerta para manejar.'); return; }
    if (this.state.held) { this.toast('Suelta lo que traes primero (G).'); return; }
    if (this.jackItem(this.bus)) { this.toast('Primero baja y quita el gato del autobús.'); return; }
    this.busMode = 'drive';
    this.player.yaw = 0; this.player.pitch = -0.05;
    if (!this.state.bus.toldDrive) {
      this.state.bus.toldDrive = true;
      this.toast(this.touch && this.touch.enabled ? 'Autobús: Llave y mantén Marcha (arriba) · volante, Acelerar y Frenar · Cambio ▲▼ (R N D) · Puerta · Clima (pantallita: temperatura y ventiladores) · Levantarse' : 'Autobús: K llave · Q marcha (mantener) · R/F cambio (R, N, D) · X puerta · V clima (− / + temperatura, B ventiladores) · L luces · Espacio freno de mano · E levantarse');
    }
  },
  busStand() {
    const B = this.bus, P = this.player;
    if (B.speed > 0.5) this.toast('Te levantaste del asiento: el autobús frena solo.');
    this.busMode = 'walk';
    this.busLocal = { x: 0.1, z: 3.95 };
    P.yaw = B.yaw + Math.PI / 2; P.pitch = 0;
  },
  updateBusWalk(dt) {
    const B = this.bus, P = this.player, I = this.input, L = this.busLocal;
    const f = (I.fwd ? 1 : 0) - (I.back ? 1 : 0), s = (I.right ? 1 : 0) - (I.left ? 1 : 0);
    P.moving = 0;
    if (f || s) {
      const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), Ln = Math.hypot(f, s), sp = I.run ? 3.0 : 2.0;
      const mx = ((-sy * f + cy * s) / Ln) * sp * dt, mz = ((-cy * f - sy * s) / Ln) * sp * dt;
      const c = Math.cos(B.yaw), si = Math.sin(B.yaw);
      const r = B.walk(L.x, L.z, L.x + mx * c - mz * si, L.z + mx * si + mz * c);
      if (r.exit !== undefined) {
        if (B.speed > 0.5) { this.toast('¡Espera a que se detenga!'); }
        else { this.busExit(r.exit); return; }
      } else {
        if (r.blocked) this.busWarn('closed', 'La puerta está cerrada: ábrela con el botón del tablero (junto al volante).', 6);
        P.moving = Math.hypot(r.x - L.x, r.z - L.z) / Math.max(dt, 1e-4);
        L.x = r.x; L.z = r.z;
      }
    }
    if (P.moving > 0.1) P.bob += dt * P.moving * 2.2;
    const v = (this._bv || (this._bv = new THREE.Vector3())).set(L.x, BUS_F + 1.6, L.z);
    B.body.localToWorld(v);
    const bob = Math.sin(P.bob) * 0.03 * Math.min(1, P.moving / 2);
    this.camera.position.set(v.x, v.y + bob, v.z);
    this.camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
    P.pos.set(v.x, v.y - 1.62, v.z); P.vy = 0;
    I.jump = false;
  },
  updateBusDriveCam() {
    const B = this.bus, P = this.player;
    const seat = (this._bs || (this._bs = new THREE.Vector3())).set(0.72, BUS_F + 1.25, 3.98);
    B.body.localToWorld(seat);
    this.camera.position.copy(seat);
    const q = B.body.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
    const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(P.pitch, -1.0, 0.8), clamp(P.yaw, -2.2, 2.2), 0, 'YXZ'));
    this.camera.quaternion.copy(q).multiply(look);
    P.pos.set(B.pos.x, B.pos.y, B.pos.z);
  },
  busObstacle() {
    const B = this.bus;
    return { obb: { toLocal: (x, z) => B.toLocal(x, z), toWorld: (x, z) => B.toWorld(x, z), hx: BUS_HX, hz: BUS_HZ, cz: 0, top: B.pos.y + 3.1 } };
  },
  busWarn(k, msg, every = 6) {
    const t = performance.now() / 1000, W = this._bw || (this._bw = {});
    if (!W[k] || t - W[k] > every) { W[k] = t; this.toast(msg); }
  },

  // regalo de una sola vez (partidas que ya existían): piezas caras del autobús que le falten, junto a él
  busGiftParts() {
    const st = this.state, B = this.bus, H = B.host;
    st.busGift1 = true;
    const loose = [...this.items.all.values()].filter((i) => i.def.bus && i.loc.t !== 'slot');
    const want = [];
    for (const id of ['b_culata', 'b_turbo', 'b_radiador', 'b_alternador', 'b_compresor', 'b_marcha', 'b_valv_puerta', 'b_clima', 'b_puerta']) {
      const kind = DEFS[id].kind, need = H.slots.filter((s) => s.kind === kind && !s.item).length, have = loose.filter((i) => i.def.kind === kind).length;
      for (let k = have; k < need; k++) want.push(id);
    }
    const wheels = H.slots.filter((s) => s.kind === 'b_llanta' && !s.item).length - loose.filter((i) => i.def.kind === 'b_llanta').length;
    for (let k = 0; k < wheels; k++) want.push('b_llanta');
    if (!want.length) return;
    // del lado del chofer (sin puerta), en fila a lo largo del autobús
    want.forEach((id, i) => {
      const it = this.items.create(id), lz = 3.2 - (i >> 1) * 1.05, w = B.toWorld(i % 2 ? 2.85 : 2.0, lz);
      this.items.placeWorld(it, w.x, this.world.groundAt(w.x, w.z, B.pos.y + 1), w.z, B.yaw + (id === 'b_llanta' ? Math.PI / 2 : 0));
    });
    const total = want.reduce((a, id) => a + DEFS[id].price, 0);
    this.toast(`🎁 Te dejaron ${want.length} piezas del autobús junto a él (del lado del chofer), valen ${fmtMoney(total)}.`);
  },

  // regalo único (2): batería, caja de fusibles y el aceite y anticongelante que le faltan
  busGiftFluids() {
    const st = this.state, B = this.bus, H = B.host, F = B.fluids;
    st.busGift2 = true;
    const want = [];
    if (!H.slot('bateria').item) want.push('bateria');
    if (!H.slot('b_fusibles').item) want.push('b_fusibles');
    for (let k = Math.ceil(Math.max(0, BUS_OIL - (F.oil || 0)) / 4 - 0.01); k > 0; k--) want.push('aceite');
    for (let k = Math.ceil(Math.max(0, BUS_COOL - (F.coolant || 0)) / 5 - 0.01); k > 0; k--) want.push('anticongelante');
    if (!want.length) return;
    // en otra fila, un poco más afuera que el primer regalo (lado del chofer)
    want.forEach((id, i) => {
      const it = this.items.create(id), w = B.toWorld(3.7, 3.2 - i * 0.7);
      this.items.placeWorld(it, w.x, this.world.groundAt(w.x, w.z, B.pos.y + 1), w.z, B.yaw);
    });
    const n = (id) => want.filter((x) => x === id).length, L = [];
    if (n('bateria')) L.push('la batería'); if (n('b_fusibles')) L.push('la caja de fusibles');
    if (n('aceite')) L.push(`${n('aceite')} de aceite`); if (n('anticongelante')) L.push(`${n('anticongelante')} de anticongelante`);
    this.toast(`🎁 Te dejaron junto al autobús (lado del chofer): ${L.join(', ')}. ¡Para que lo pruebes!`);
  },

  // ---------------- botones ----------------
  busDoors() {
    const B = this.bus, s = B.engineStatus();
    if (!(s.batOk && s.charge > 3)) { this.toast('La puerta no se mueve: no hay corriente (revisa la batería).'); return; }
    if (!s.fuses) { this.toast('El botón no hace nada: falta la caja de fusibles (tapa del frente).'); return; }
    if (!s.valve) { this.toast('La puerta no se mueve: falta la válvula neumática (tapa del frente).'); return; }
    B.locked = false;
    B.doorsOpen = !B.doorsOpen;
    this.audio.blip(B.doorsOpen ? 520 : 380, 0.12, 'square', 0.08);
    if (!B.host.slot('puerta1').item) this.toast('Ojo: no tiene puerta. Así cuenta como abierta.');
  },
  // pantallita del clima: subir/bajar la temperatura y ventiladores
  busSetTemp(d) {
    const B = this.bus;
    if (!B.engineStatus().fuses || !B.engineStatus().batOk) { this.toast('La pantalla del clima no prende: no hay corriente (batería o fusibles).'); return; }
    B.setT = clamp(B.setT + d, 16, 30); this.audio.click();
  },
  busFan() {
    const B = this.bus, s = B.engineStatus();
    if (!s.fuses || !s.batOk) { this.toast('Los ventiladores no prenden: no hay corriente (batería o fusibles).'); return; }
    B.fan = !B.fan; this.audio.click();
    this.toast(B.fan ? 'Ventiladores de recirculación prendidos: mueven el aire de adentro.' : 'Apagaste los ventiladores.');
  },
  // la pantallita (arriba de los botones en el teléfono, arriba del tablero en la computadora)
  busClimaPanel(show) {
    let el = this._climaEl;
    if (!el) {
      el = this._climaEl = document.createElement('div');
      el.id = 'clima';
      el.innerHTML = `<div class="cTop"><button data-c="ac" class="cPow">CLIMA</button><span class="cIn">Adentro <b>--°</b></span></div>
        <div class="cRow"><button data-c="dn">−</button><span class="cSet"><b>22°</b><small>ajuste</small></span><button data-c="up">+</button><button data-c="fan" class="cFan">⟳ Ventilad.</button></div>
        <div class="cKeys">V clima · − / + temperatura · B ventiladores</div>`;
      const host = this.touch && this.touch.enabled ? document.getElementById('touch') : document.getElementById('hud');
      (host || document.body).appendChild(el);
      const act = { ac: () => this.busAC(), dn: () => this.busSetTemp(-1), up: () => this.busSetTemp(1), fan: () => this.busFan() };
      el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); act[b.dataset.c](); }));
      this._climaParts = { inT: el.querySelector('.cIn b'), set: el.querySelector('.cSet b'), pow: el.querySelector('.cPow'), fan: el.querySelector('.cFan') };
    }
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    const B = this.bus, s = B.engineStatus(), P = this._climaParts, power = s.batOk && s.charge > 3 && s.fuses;
    el.classList.toggle('off', !power);
    const t = power ? Math.round(B.cabinT) + '°' : '--°', st = power ? B.setT + '°' : '--';
    if (P.inT.textContent !== t) P.inT.textContent = t;
    if (P.set.textContent !== st) P.set.textContent = st;
    P.pow.classList.toggle('on', power && B.ac);
    P.pow.classList.toggle('warn', power && B.ac && !B.acWorking(s));
    P.fan.classList.toggle('on', power && B.fan);
    P.inT.className = power ? (B.cabinT > 25.5 ? 'hot' : B.cabinT < 19.5 ? 'cold' : '') : '';
  },
  busAC() {
    const B = this.bus, s = B.engineStatus();
    B.ac = !B.ac;
    this.audio.click();
    if (!B.ac) { this.toast('Apagaste el clima.'); return; }
    if (!s.acOk) this.toast('El clima no enfría: falta el compresor, el equipo de clima o la banda (o están flojos).');
    else if (!B.eng.running) this.toast('Clima prendido: va a enfriar cuando el motor esté encendido.');
    else this.toast('Clima prendido.');
  },

  // ---------------- interacción (llamado desde useHit) ----------------
  busHit(hit) {
    const st = this.state, B = this.bus, k = hit.key;
    switch (k) {
      case 'busenter':
        if (this.busMode === 'walk') { if (B.doorOpenEff(hit.data.door)) { if (B.speed > 0.5) this.toast('¡Espera a que se detenga!'); else this.busExit(hit.data.door); } else this.toast('La puerta está cerrada: usa el botón del tablero.'); }
        else this.busEnter(hit.data.door);
        return true;
      case 'busseat': this.busSit(); return true;
      case 'busdoorbtn': this.busDoors(); return true;
      case 'busac': this.busAC(); return true;
      case 'bushatch': B.host.hoodOpen = !B.host.hoodOpen; this.audio.thud(0.3); return true;
      case 'busfront': B.host.frontOpen = !B.host.frontOpen; this.audio.thud(0.25); return true;
      case 'busvalve': this.busValve(); return true;
      case 'buslock': this.busLock(); return true;
      case 'busblock': {
        const i = hit.data.i;
        if (B.blocks[i]) {
          if (B.wheelR(i) === 0) { this.toast('Primero instala y aprieta la llanta de esa esquina.'); return true; }
          B.blocks[i] = false; B._snap = false; this.audio.thud(0.4); this.toast('Quitaste el bloque.');
        } else {
          if (B.speed > 0.3) return true;
          B.blocks[i] = true; this.audio.thud(0.4); this.toast('Pusiste el bloque: ya puedes quitar o poner esa llanta.');
        }
        return true;
      }
      case 'busfuel': if (B.locked) { this.toast('El tapón del diésel tiene llave: abre el autobús primero.'); return true; } this.drainTankMenu('bus'); return true;
      case 'busoil': this.toast(`Aceite del autobús: ${B.fluids.oil.toFixed(1)} / ${BUS_OIL} L. Mantén clic con la botella de aceite.`); return true;
      case 'buscool': this.toast(`Anticongelante: ${B.fluids.coolant.toFixed(1)} / ${BUS_COOL} L. Mantén clic con el anticongelante.`); return true;
      case 'corralon': this.corralonMenu(); return true;
    }
    return false;
  },
  // ¿este hitbox del autobús se puede usar ahora?
  busHitOk(k) {
    const B = this.bus, H = B.host, m = this.busMode;
    if (m === 'drive') return k === 'busdoorbtn' || k === 'busac';
    if (k === 'busseat' || k === 'busdoorbtn' || k === 'busac') return m === 'walk';
    if (k === 'busenter') return true;
    if (m === 'walk') return false;
    if (k === 'busoil') return H.hoodOpen && H.has('b_culata');
    if (k === 'buscool') return H.hoodOpen && H.has('b_radiador');
    return true;
  },
  busPrompt(tg, it) {
    const B = this.bus, k = tg.hit.key;
    if (k === 'busenter') return this.busMode === 'walk' ? '[E] Bajar del autobús' : B.doorOpenEff(tg.hit.data.door) ? '[E] Subir al autobús' : '[E] Abrir la puerta (válvula de emergencia)';
    if (k === 'busseat') return '[E] Sentarte al volante';
    if (k === 'busdoorbtn') return `[E] Botón de la puerta · ${B.doorsOpen ? 'abierta' : 'cerrada'}`;
    if (k === 'busac') return `[E] Botón del clima · ${B.ac ? 'prendido' : 'apagado'} · adentro ${Math.round(B.cabinT)}°C`;
    if (k === 'bushatch') return B.host.hoodOpen ? '[E] Cerrar la tapa del motor' : '[E] Abrir la tapa del motor';
    if (k === 'busfront') return B.host.frontOpen ? '[E] Cerrar la tapa del frente' : '[E] Abrir la tapa del frente (válvula de la puerta y fusibles)';
    if (k === 'busvalve') return B.locked ? 'Válvula de la puerta · cerrado con llave' : `[E] Válvula de la puerta: ${B.doorsOpen ? 'cerrar' : 'abrir'}`;
    if (k === 'buslock') return B.locked ? '[E] Abrir la chapa con tu llave' : B.doorsOpen ? 'Chapa · primero cierra la puerta (válvula de abajo)' : '[E] Cerrar con llave';
    if (k === 'busblock') return B.blocks[tg.hit.data.i] ? '[E] Quitar el bloque' : '[E] Poner un bloque (para cambiar la llanta)';
    if (it && it.def.kind === 'fluid') {
      if (k === 'busfuel' && it.def.fluid === 'fuel') return `[Mantén clic] Echar ${this.fuelName(it.data.ft || 'gas')} al tanque del autobús (${B.fluids.fuel.toFixed(0)} / ${BUS_TANK} L)`;
      if (k === 'busoil' && it.def.fluid === 'oil') return `[Mantén clic] Echar aceite (${B.fluids.oil.toFixed(1)} / ${BUS_OIL} L)`;
      if (k === 'buscool' && it.def.fluid === 'coolant') return `[Mantén clic] Echar anticongelante (${B.fluids.coolant.toFixed(1)} / ${BUS_COOL} L)`;
    }
    return `[E] ${tg.hit.label}`;
  },
  busPourMap() { const F = this.bus.fluids, m = { busoil: ['oil', BUS_OIL, F], buscool: ['coolant', BUS_COOL, F] }; if (!this.bus.locked) m.busfuel = ['fuel', BUS_TANK, F]; return m; },

  // válvula de afuera: abre o cierra la puerta con el aire, sin subirte
  busValve() {
    const B = this.bus, s = B.engineStatus();
    if (B.locked) { this.toast('Está cerrado con llave. Primero abre la chapa (arriba de la válvula).'); return; }
    if (!B.host.slot('puerta1').item) { this.toast('No tiene puerta.'); return; }
    if (!s.valve) { this.toast('La palanca no hace nada: falta la válvula neumática (tapa del frente) o está floja.'); return; }
    if (B.speed > 0.5) return;
    B.doorsOpen = !B.doorsOpen;
    this.audio.blip(B.doorsOpen ? 300 : 240, 0.18, 'sawtooth', 0.05);
    this.toast(B.doorsOpen ? 'Abriste la puerta con la válvula de afuera.' : 'Cerraste la puerta con la válvula de afuera.');
  },
  busLock() {
    const B = this.bus;
    if (B.locked) { B.locked = false; this.audio.click(); this.toast('Abriste la chapa. Ya puedes abrir la puerta con la válvula.'); return; }
    if (!B.host.slot('puerta1').item) { this.toast('Sin puerta no se puede cerrar con llave.'); return; }
    if (B.doorsOpen || B.doorAmt > 0.05) { this.toast('Primero cierra la puerta con la válvula (abajo de la chapa).'); return; }
    B.locked = true; this.audio.click(); setTimeout(() => this.audio.click(), 120);
    this.toast('Cerraste el autobús con llave. Nadie se mete ni le saca el diésel.');
  },
  // si lo dejas abierto lejos de tu casa, en la madrugada le pueden sacar diésel
  busNightCheck() {
    const st = this.state, bs = st.bus, B = this.bus, day = Math.floor(st.minutes / 1440);
    if ((st.minutes % 1440) < 180) return;
    if (bs.nightChk === undefined) { bs.nightChk = day; return; }
    if (bs.nightChk >= day) return;
    bs.nightChk = day;
    const S = this.world.spots.busShed;
    const far = Math.hypot(B.pos.x - S.x, B.pos.z - S.z) > 40, playerFar = B.pos.distanceTo(this.player.pos) > 25;
    if (B.locked || !far || !playerFar || this.busMode || B.fluids.fuel < 20 || Math.random() > 0.45) return;
    const l = Math.round(B.fluids.fuel * (0.4 + Math.random() * 0.3));
    B.fluids.fuel -= l;
    bs.robbed = { day, l };
    this.toast(`Anoche te sacaron ${l} L de diésel del autobús porque lo dejaste abierto. Ciérralo con llave (la chapa junto a la puerta).`);
  },

  busCrash(impact) {
    this.audio.thud(Math.min(1, impact / 10));
    if (this._lastBC && performance.now() - this._lastBC < 800) return;
    this._lastBC = performance.now();
    if (impact > 6) {
      this.toast('¡Chocaste el autobús!');
      const H = this.bus.host, inst = H.slots.filter((s) => s.item && s.item.bolts.length && s.id !== 'b_susp');
      const n = Math.floor(impact / 6);
      for (let i = 0; i < n && inst.length; i++) { const s = inst[Math.floor(Math.random() * inst.length)]; const b = Math.floor(Math.random() * s.item.bolts.length); s.item.bolts[b] = Math.max(0, s.item.bolts[b] - 2); updateBoltVisual(s.item); }
      const tr = this.state.bus.trip;
      if (tr && this.busPaxAboard()) { tr.mood = Math.max(0, tr.mood - impact * 2); this.toast('¡Los pasajeros gritan del susto!'); }
      if (impact > 12 && this.busMode === 'drive') { this.state.needs.health -= (impact - 12) * 5; }
    }
  },
  ambientTemp() {
    const h = ((this.state ? this.state.minutes : 0) % 1440) / 60;
    return 23 + 10 * Math.max(0, Math.sin(((h - 7) / 14) * Math.PI));
  },
  busPaxAboard() { const tr = this.state?.bus?.trip; return tr ? tr.seated.length : 0; },

  // ---------------- llamadas ----------------
  busPlaces() {
    if (this._busPool) return this._busPool;
    const W = this.world, S = W.spots, out = [], seen = new Set();
    const add = (x, z, name) => {
      if (seen.has(name)) return;
      const rd = W.roadDist(x, z, 140); if (!rd.p) return;
      const p = rd.p; let dx = x - p.x, dz = z - p.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const off = p.road.w / 2 + 2.4;
      seen.add(name);
      out.push({ name, x: p.x + dx * off, z: p.z + dz * off, ux: dx, uz: dz });
    };
    add(S.busTown.x, S.busTown.z, 'Plaza de San Isidro');
    add(S.busHome.x, S.busHome.z, 'Parada del camino a tu casa');
    for (const r of W.ranchos) add(r.mail.x, r.mail.z, r.village ? 'El Ocotal' : r.name.replace(/ \(.*\)/, ''));
    const want = { 'Gasolinera San Isidro': 'Gasolinera', 'Presa El Salto (muelle)': 'Presa El Salto', 'Planta de tratamiento': 'Planta de tratamiento', 'Leñería Don Chuy': 'Leñería Don Chuy', 'Parroquia de San Isidro': 'Parroquia', 'Taller Hermanos Ríos': 'Taller de los Ríos' };
    for (const p of W.places) if (want[p.name]) add(p.x, p.z, want[p.name]);
    return (this._busPool = out);
  },
  genCall() {
    const pool = this.busPlaces(), R = Math.random;
    const pick = pool[Math.floor(R() * pool.length)];
    const near = pool.filter((p) => p !== pick).sort((a, b) => Math.hypot(a.x - pick.x, a.z - pick.z) - Math.hypot(b.x - pick.x, b.z - pick.z)).slice(0, 7);
    for (let i = near.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [near[i], near[j]] = [near[j], near[i]]; }
    const k = Math.min(near.length, 2 + Math.floor(R() * 3));
    let rest = near.slice(0, k), cur = pick, L = 0;
    const stops = [];
    while (rest.length) {
      rest.sort((a, b) => Math.hypot(a.x - cur.x, a.z - cur.z) - Math.hypot(b.x - cur.x, b.z - cur.z));
      const nx = rest.shift(); L += Math.hypot(nx.x - cur.x, nx.z - cur.z); stops.push({ name: nx.name, x: nx.x, z: nx.z, ux: nx.ux, uz: nx.uz, n: 1, done: false }); cur = nx;
    }
    const n = Math.max(k, 4 + Math.floor(R() * 9));
    for (let i = k; i < n; i++) stops[Math.floor(R() * k)].n++;
    const pay = Math.round(((160 + L * 0.45) * (1 + n * 0.06)) / 10) * 10;
    return { id: Math.random().toString(36).slice(2, 8), caller: CALLERS[Math.floor(R() * CALLERS.length)], reason: REASONS[Math.floor(R() * REASONS.length)], pick: { name: pick.name, x: pick.x, z: pick.z, ux: pick.ux, uz: pick.uz }, stops, n, L: Math.round(L), pay, exp: this.state.minutes + 100 };
  },
  updateBusCalls() {
    const st = this.state, bs = st.bus;
    if (!bs || !bs.owned) return;
    this.busNightCheck();
    if (!bs.ran && this.bus.eng.running) { bs.ran = true; bs.nextCall = st.minutes + 8; this.toast('¡El autobús ya funciona! Pronto te van a llamar por teléfono para hacer viajes.'); }
    if (bs.calls.length && bs.calls.some((c) => c.exp <= st.minutes)) bs.calls = bs.calls.filter((c) => c.exp > st.minutes);
    if (!bs.ran || st.minutes < (bs.nextCall || 0)) return;
    bs.nextCall = st.minutes + 35 + Math.random() * 60;
    const h = (st.minutes % 1440) / 60;
    if (h < 6 || h >= 22 || bs.calls.length >= 3) return;
    const c = this.genCall();
    bs.calls.push(c);
    this.audio.blip(880, 0.15, 'sine', 0.12); setTimeout(() => this.audio.blip(880, 0.15, 'sine', 0.12), 260);
    this.toast(`☎ Te llama ${c.caller}: ${c.n} personas ${c.reason}. Contesta con ${this.touch && this.touch.enabled ? 'el botón Llamadas' : 'la tecla N'}.`);
  },
  openPhone() {
    const st = this.state, bs = st.bus;
    if (!bs || !bs.owned) { this.toast('Todavía no tienes autobús. En el Corralón El Fierro (San Isidro) venden uno.'); return; }
    const tr = bs.trip;
    if (tr) {
      const cur = tr.stage === 'pickup' ? `Recoger a ${tr.n} personas en <b>${esc(tr.pick.name)}</b>` : `Siguiente parada: <b>${esc((tr.stops.find((s) => !s.done) || {}).name || '')}</b>`;
      this.modal('Viaje en curso · ' + esc(tr.caller), `<p>${cur}.</p><ol class="jobs">${tr.stops.map((s) => `<li>${s.done ? '<s>' : ''}${esc(s.name)} · bajan ${s.n}${s.done ? '</s>' : ''}</li>`).join('')}</ol>
        <p>Llegar antes de las <b>${fmtTime(tr.due)}</b> · a bordo: ${tr.seated.length} · humor de los pasajeros: ${Math.round(tr.mood)}%.</p>
        <p class="sub">Para que suban o bajen: detente cerca de la marca y abre la puerta (X o el botón). Pagan más si llegas a tiempo, si el clima está fresco y si no vas con la puerta abierta.</p>`, [
        { label: 'Cancelar el viaje', fn: () => { this.cancelTrip(); } },
        { label: 'Cerrar', primary: true },
      ]);
      return;
    }
    if (!bs.calls.length) {
      this.modal('Teléfono del autobús', `<p>No hay llamadas por ahora. La gente te llama entre las 6 de la mañana y las 10 de la noche${bs.ran ? '' : ', en cuanto el autobús funcione'}.</p>`, [{ label: 'Cerrar' }]);
      return;
    }
    const rows = bs.calls.map((c, i) => `<div class="call"><p><b>${esc(c.caller)}</b>: "Somos ${c.n}, ${c.reason}. ¿Nos recoges en <b>${esc(c.pick.name)}</b>?"</p>
      <p class="sub">Paradas: ${c.stops.map((s) => esc(s.name) + ' (' + s.n + ')').join(' → ')} · ~${(c.L / 1000).toFixed(1)} km · paga ~<b>${fmtMoney(c.pay)}</b></p>
      <button data-acc="${i}" class="primary">Aceptar</button> <button data-rej="${i}">Rechazar</button></div>`).join('');
    this.modal('Llamadas para el autobús', `<div class="calls">${rows}</div>`, [{ label: 'Cerrar' }]);
    $('mBody').querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => { const c = bs.calls[+b.dataset.acc]; this.closeScreens(); this.acceptCall(c); }));
    $('mBody').querySelectorAll('[data-rej]').forEach((b) => (b.onclick = () => { bs.calls.splice(+b.dataset.rej, 1); this.closeScreens(); this.toast('Rechazaste el viaje.'); }));
  },
  acceptCall(c) {
    const st = this.state, bs = st.bus, B = this.bus;
    if (!c || bs.trip) return;
    bs.calls = bs.calls.filter((x) => x !== c);
    const dBus = Math.hypot(B.pos.x - c.pick.x, B.pos.z - c.pick.z);
    const secs = (dBus + c.L) / 8 + c.n * 2.5 + c.stops.length * 25 + 60;
    const due = st.minutes + Math.ceil(secs * TR * 1.5 / 5) * 5;
    const waitStops = [];
    c.stops.forEach((s, i) => { for (let k = 0; k < s.n; k++) waitStops.push(i); });
    bs.trip = { ...c, stage: 'pickup', due, seated: [], waitStops, mood: 100, hot: 0, ride: 0, paid: 0 };
    this.spawnWaiting();
    this.toast(`Aceptaste. Ve por ellos a ${c.pick.name} antes de las ${fmtTime(due)}: está marcado en el mapa (M).`);
  },
  cancelTrip() {
    const st = this.state, bs = st.bus;
    if (!bs.trip) return;
    const fine = 200;
    st.money = Math.max(0, st.money - fine);
    bs.trip = null;
    this.clearPax();
    this.toast(`Cancelaste el viaje. La gente se quedó enojada (multa de ${fmtMoney(fine)}).`);
  },

  // ---------------- pasajeros ----------------
  clearPax() {
    for (const p of this.pax || []) p.g.removeFromParent();
    this.pax = [];
    if (this.busMarker) this.busMarker.visible = false;
  },
  newPax() {
    const g = makePerson(Math.random);
    g.traverse((o) => { delete o.userData.npcRoot; });
    return g;
  },
  spawnWaiting() {
    const tr = this.state.bus.trip; if (!tr) return;
    for (const p of this.pax || []) if (p.st === 'wait' || p.st === 'walk') p.g.removeFromParent();
    this.pax = (this.pax || []).filter((p) => p.st !== 'wait' && p.st !== 'walk');
    const pk = tr.pick, vx = -pk.uz, vz = pk.ux;
    tr.waitStops.forEach((stop, i) => {
      const g = this.newPax();
      const a = 0.9 + (i % 3) * 0.7, b = (Math.floor(i / 3) - 1.5) * 0.75;
      const x = pk.x + pk.ux * a + vx * b, z = pk.z + pk.uz * a + vz * b;
      g.position.set(x, this.world.groundAt(x, z, this.world.heightAt(x, z) + 2), z);
      g.rotation.y = Math.atan2(-pk.ux, -pk.uz) + (Math.random() - 0.5) * 0.6;
      this.scene.add(g);
      this.pax.push({ g, st: 'wait', stop, hx: x, hz: z, t: Math.random() * 6 });
    });
  },
  freeSeat() {
    const used = new Set(this.state.bus.trip.seated.map((s) => s.seat));
    const free = BUS_SEATS.map((_, i) => i).filter((i) => !used.has(i));
    return free.length ? free[Math.floor(Math.random() * free.length)] : -1;
  },
  sitPax(p, seat) {
    const g = p.g, s = BUS_SEATS[seat], sc = g.scale.x, A = g.userData.anim;
    this.bus.body.add(g);
    g.position.set(s.x, BUS_F + 0.52 - 0.9 * sc, s.z - 0.04);
    g.rotation.set(0, 0, 0);
    A.legs.forEach((l) => { l.rotation.x = -1.3; l.scale.y = 0.6; });
    A.arms.forEach((a) => { a.rotation.x = -0.5; });
    p.st = 'in'; p.seat = seat;
  },
  standPax(p) {
    const A = p.g.userData.anim;
    A.legs.forEach((l) => { l.rotation.x = 0; l.scale.y = 1; });
    A.arms.forEach((a) => { a.rotation.x = 0; });
  },
  restorePax() {
    this.clearPax();
    const tr = this.state.bus?.trip; if (!tr) return;
    for (const s of tr.seated) { const p = { g: this.newPax(), stop: s.stop }; this.pax.push(p); this.sitPax(p, s.seat); }
    if (tr.stage === 'pickup') this.spawnWaiting();
  },
  walkPax(p, tx, tz, dt, sp = 1.5) {
    const g = p.g, dx = tx - g.position.x, dz = tz - g.position.z, d = Math.hypot(dx, dz);
    if (d > 0.02) {
      const st = Math.min(d, sp * dt);
      g.position.x += (dx / d) * st; g.position.z += (dz / d) * st;
      g.position.y = this.world.groundAt(g.position.x, g.position.z, g.position.y + 1);
      g.rotation.y = Math.atan2(dx, dz);
    }
    p.t = (p.t || 0) + dt * 7;
    const A = g.userData.anim, sw = d > 0.05 ? Math.sin(p.t) * 0.5 : 0;
    A.legs[0].rotation.x = sw; A.legs[1].rotation.x = -sw; A.arms[0].rotation.x = -sw * 0.8; A.arms[1].rotation.x = sw * 0.8;
    return d;
  },
  updateTrip(dt) {
    const st = this.state, bs = st.bus, tr = bs && bs.trip, B = this.bus;
    // los que ya se bajaron se van caminando y desaparecen
    for (const p of this.pax || []) if (p.st === 'out') {
      p.life -= dt;
      if (this.walkPax(p, p.tx, p.tz, dt, 1.3) < 0.1 || p.life <= 0) { p.g.removeFromParent(); p.st = 'gone'; }
    }
    if (this.pax && this.pax.some((p) => p.st === 'gone')) this.pax = this.pax.filter((p) => p.st !== 'gone');
    if (!tr) { if (this.busMarker) this.busMarker.visible = false; return; }
    const spd = B.speed, dist = (p) => Math.hypot(B.pos.x - p.x, B.pos.z - p.z);
    const target = tr.stage === 'pickup' ? tr.pick : tr.stops.find((s) => !s.done);
    this.updateBusMarker(target);
    this._boardT = (this._boardT || 0) - dt;
    if (tr.stage === 'pickup') {
      const here = dist(tr.pick) < 18 && spd < 0.5;
      const dw = B.toWorld(-1.7, BUS_DOORS[0].z);
      if (here && B.doorOpenEff(0) && this._boardT <= 0) {
        const p = this.pax.find((q) => q.st === 'wait');
        if (p) { p.st = 'walk'; this._boardT = 0.7; }
      }
      for (const p of this.pax) {
        if (p.st === 'walk') {
          if (dist(tr.pick) > 26) { p.st = 'wait'; p.g.position.set(p.hx, this.world.groundAt(p.hx, p.hz, p.g.position.y + 2), p.hz); this.standPax(p); continue; }
          const d = this.walkPax(p, dw.x, dw.z, dt);
          if (d < 0.35 && B.doorOpenEff(0) && spd < 0.5) {
            const seat = this.freeSeat();
            if (seat < 0) { p.g.removeFromParent(); p.st = 'gone'; }
            else { this.standPax(p); this.sitPax(p, seat); tr.seated.push({ seat, stop: p.stop }); }
            const wi = tr.waitStops.indexOf(p.stop); if (wi >= 0) tr.waitStops.splice(wi, 1);
            this.audio.blip(700, 0.04, 'triangle', 0.05);
          }
        } else if (p.st === 'wait') {
          // se mueven un poquito mientras esperan
          p.t += dt; p.g.rotation.y += Math.sin(p.t * 0.7) * 0.002;
        }
      }
      if (!tr.waitStops.length && !this.pax.some((p) => p.st === 'walk')) {
        tr.stage = 'ride';
        const nx = tr.stops.find((s) => !s.done);
        this.toast(`Todos a bordo (${tr.seated.length}). Cierra la puerta. Primera parada: ${nx ? nx.name : ''}.`);
      }
    } else if (tr.stage === 'ride') {
      const ci = tr.stops.findIndex((s) => !s.done), cur = tr.stops[ci];
      if (cur && dist(cur) < 18 && spd < 0.5 && B.doorOpenEff(0)) {
        if (this._boardT <= 0) {
          const p = this.pax.find((q) => q.st === 'in' && q.stop === ci);
          if (p) {
            this._boardT = 0.7;
            const wp = p.g.getWorldPosition(new THREE.Vector3());
            const dw = B.toWorld(-1.75, BUS_DOORS[0].z);
            this.scene.add(p.g); this.standPax(p);
            p.g.position.set(dw.x, this.world.groundAt(dw.x, dw.z, wp.y + 1), dw.z);
            const away = B.toWorld(-5 - Math.random() * 3, (Math.random() - 0.5) * 6);
            Object.assign(p, { st: 'out', tx: away.x, tz: away.z, life: 7 });
            tr.seated = tr.seated.filter((s) => s.seat !== p.seat);
          } else {
            cur.done = true;
            this.payStop(cur);
            if (tr.stops.every((s) => s.done)) this.finishTrip();
            else this.toast(`Siguiente parada: ${tr.stops.find((s) => !s.done).name}. ¡Cierra la puerta!`);
          }
        }
      }
    }
    // molestias de los pasajeros
    if (bs.trip && tr.seated.length) {
      tr.ride += dt;
      if (spd > 2 && B.anyDoorOpen()) { tr.mood -= 6 * dt; this.busWarn('door', '¡Los pasajeros se quejan: vas con la puerta abierta!', 5); }
      if (B.cabinT > 26.5) { tr.hot += dt; tr.mood -= 0.2 * dt; this.busWarn('hot', `Hace mucho calor adentro (${Math.round(B.cabinT)}°C). ${B.ac ? 'Revisa el clima.' : 'Prende el clima (V).'}`, 30); }
      tr.cmtT = (tr.cmtT ?? 25 + Math.random() * 20) - dt;
      if (tr.cmtT <= 0) { tr.cmtT = 40 + Math.random() * 45; this.busPaxComment(); }
      if (B.bump > 1.2 && spd > 3) { tr.mood -= (B.bump - 1.2) * 3 * dt; this.busWarn('bump', 'Los pasajeros brincan en sus asientos. ¡Más despacio!', 15); }
      tr.mood = clamp(tr.mood, 0, 100);
    }
  },
  // de vez en cuando un pasajero comenta cómo se siente la temperatura (solo comentario)
  busPaxComment() {
    const T = this.bus.cabinT, pick = (a) => a[Math.floor(Math.random() * a.length)];
    const who = pick(['Una señora', 'Un señor', 'Una muchacha', 'Un abuelito', 'Un niño', 'La señora de adelante', 'Un muchacho de atrás']);
    let say = null;
    if (T < 19.5) say = pick(['Está algo fresco aquí adentro, chofer, ¿le sube tantito?', '¡Brr! Ya se me enfriaron las manos.', 'Qué fresquito... casi traigo suéter.', 'Chofer, ¿no está muy fuerte el aire?']);
    else if (T > 25.5) say = pick(['Uf, está calientito aquí adentro, chofer.', 'Qué bochorno... ¿le baja tantito al clima?', 'Ya me estoy echando aire con el sombrero.', 'Está como para una nieve, ¿verdad?']);
    else if (T >= 20.5 && T <= 24 && Math.random() < 0.35) say = pick(['Qué rico está el clima, chofer.', 'Así da gusto viajar, bien fresquito.', 'Está muy agusto aquí adentro.']);
    if (say) this.toast(`💬 ${who}: "${say}"`);
  },
  payStop(s) {
    const st = this.state, tr = st.bus.trip, B = this.bus;
    const onTime = st.minutes <= tr.due;
    const cool = tr.ride > 5 ? 1 - tr.hot / tr.ride : 1;
    let mult = 0.55 + 0.45 * (tr.mood / 100);
    if (onTime) mult *= 1.25;
    if (cool > 0.8) mult *= 1.2;
    if (B.lux) mult *= 1.15;
    const pay = Math.round((tr.pay * s.n) / tr.n * mult);
    st.money += pay; tr.paid += pay;
    this.audio.cash();
    this.toast(`Bajaron ${s.n} en ${s.name}. +${fmtMoney(pay)}${onTime ? ' · a tiempo' : ' · tarde'}${cool > 0.8 ? ' · clima fresco' : ''}`);
  },
  finishTrip() {
    const st = this.state, bs = st.bus, tr = bs.trip;
    bs.trips = (bs.trips || 0) + 1;
    bs.trip = null;
    if (this.busMarker) this.busMarker.visible = false;
    setTimeout(() => this.toast(`Viaje terminado: ganaste ${fmtMoney(tr.paid)} en total. ¡Gracias, chofer!`), 1500);
  },
  updateBusMarker(t) {
    if (!this.busMarker) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 14, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd23a', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
      m.renderOrder = 5;
      this.scene.add(m); this.busMarker = m;
    }
    if (!t) { this.busMarker.visible = false; return; }
    this.busMarker.visible = true;
    this.busMarker.position.set(t.x, this.world.heightAt(t.x, t.z) + 7, t.z);
    this.busMarker.material.opacity = 0.12 + 0.06 * Math.sin(performance.now() / 300);
  },

  // ---------------- libreta y mapa ----------------
  busNotes() {
    const bs = this.state.bus, B = this.bus, H = B.host;
    if (!bs.owned) return `<p class="hand">Todavía no tienes autobús. En el <b>Corralón El Fierro</b> (al norte de San Isidro, junto a la carretera) Don Fermín vende uno abandonado por ${fmtMoney(BUS_PRICE)}.</p>`;
    const rows = H.slots.map((s) => {
      const it = s.item;
      let state, cls;
      if (!it) { state = 'FALTA'; cls = 'bad'; }
      else if (!H.secure(s)) { state = `floja ${it.bolts.filter((b) => b >= BOLT_MAX).length}/${it.bolts.length}`; cls = 'warn'; }
      else if (it.cond < 30) { state = 'gastada'; cls = 'warn'; }
      else { state = 'bien'; cls = 'ok'; }
      const name = it ? it.def.name : this.busSlotName(s);
      return `<tr><td>${esc(name)}</td><td class="${cls}">${state}</td></tr>`;
    }).join('');
    const bat = H.slot('bateria').item, F = B.fluids;
    return `<p class="hand">El autobús de la ruta. Motor diésel atrás: abre la tapa trasera para trabajar en él.</p>
      <div class="cols"><table class="chk">${rows}</table><div>
      <h4>Líquidos</h4><table class="chk">
      <tr><td>Aceite de motor</td><td class="${F.oil > 5 ? 'ok' : 'bad'}">${F.oil.toFixed(1)} / ${BUS_OIL} L</td></tr>
      <tr><td>Anticongelante</td><td class="${F.coolant > 5 ? 'ok' : 'bad'}">${F.coolant.toFixed(1)} / ${BUS_COOL} L</td></tr>
      <tr><td>Diésel</td><td class="${F.fuel > 20 ? 'ok' : 'bad'}">${F.fuel.toFixed(0)} / ${BUS_TANK} L</td></tr>
      <tr><td>Carga de batería</td><td class="${bat && bat.data.charge > 40 ? 'ok' : 'bad'}">${bat ? Math.round(bat.data.charge) + '%' : '—'}</td></tr>
      <tr><td>Bloques</td><td class="${B.blocks.some((b) => b) ? 'warn' : 'ok'}">${B.blocks.filter((b) => b).length} puestos</td></tr>
      <tr><td>Motor</td><td class="${B.eng.block > 60 ? 'ok' : 'bad'}">${B.eng.seized ? 'desbielado' : Math.round(B.eng.block) + '%'}</td></tr>
      <tr><td>Asientos</td><td class="${B.lux ? 'ok' : ''}">${B.lux ? 'de lujo (+15%)' : 'de serie'}</td></tr>
      <tr><td>Viajes hechos</td><td>${bs.trips || 0}</td></tr>
      </table>
      <h4>Mejoras (El Pistón)</h4><ul class="hand"><li>Clima de alta potencia: enfría el doble.</li><li>Turbo de alto flujo: +30% de potencia.</li><li>Asientos de lujo y pintura: los pasajeros pagan más.</li><li>Llantas de alto rendimiento y suspensión de aire: más agarre, viaje más suave.</li></ul></div></div>`;
  },
  busSlotName(s) {
    if (s.id.startsWith('b_iny')) return 'Inyector ' + s.id.slice(5);
    if (s.wheel !== undefined) return 'Llanta ' + ['delantera izq.', 'delantera der.', 'trasera izq.', 'trasera der.'][s.wheel];
    return BUS_SLOT_NAMES[s.id] || s.id;
  },
  busJobsHtml() {
    const bs = this.state.bus;
    if (!bs || !bs.owned) return '';
    const tr = bs.trip;
    const now = tr ? `<li>${esc(tr.caller)}: ${tr.stage === 'pickup' ? 'recoger en ' + esc(tr.pick.name) : 'siguiente parada ' + esc((tr.stops.find((s) => !s.done) || {}).name || '')} · antes de ${fmtTime(tr.due)}</li>` : `<li>Sin viaje. ${bs.calls.length ? bs.calls.length + ' llamada(s) esperando: tecla N.' : 'Espera a que te llamen.'}</li>`;
    return `<h4>Autobús</h4><ul>${now}</ul>`;
  },
  busMapMarks(ctx, tx, ty, mark, vs) {
    const B = this.bus, bs = this.state.bus, tr = bs && bs.trip;
    if (tr) {
      if (tr.stage === 'pickup') mark(tr.pick.x, tr.pick.z, '#1f9a3a', 'Recoger: ' + tr.pick.name);
      tr.stops.forEach((s, i) => { if (!s.done) mark(s.x, s.z, '#d0a010', `Parada ${i + 1}`); });
    }
    if (bs && bs.owned) {
      ctx.save(); ctx.translate(tx(B.pos.x), ty(B.pos.z)); ctx.rotate(-B.yaw); ctx.scale(vs, vs);
      ctx.fillStyle = '#e0a020'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.fillRect(-4.5, -11, 9, 22); ctx.strokeRect(-4.5, -11, 9, 22); ctx.restore();
    }
  },
  busHUD(res) {
    const B = this.bus, s = B.engineStatus(), tr = this.state.bus.trip;
    $('spd').textContent = Math.round(res.speed);
    $('gear').textContent = B.gearName;
    $('rpm').style.width = clamp(B.eng.rpm / 2500, 0, 1) * 100 + '%';
    $('fuel').textContent = B.fluids.fuel.toFixed(0) + ' L'; $('fuelLbl').textContent = 'DIÉSEL';
    $('temp').textContent = Math.round(B.eng.temp) + '°C';
    $('bat').textContent = s.bat ? Math.round(s.charge) + '%' : '—';
    const ind = ['<i>AUTOBÚS</i>'];
    if (B.ignition) ind.push('<i class="on">LLAVE</i>');
    if (B.handbrake) ind.push('<i class="red">FRENO</i>');
    if (B.lights) ind.push('<i class="on">LUCES</i>');
    if (B.anyDoorOpen()) ind.push('<i class="amb">PUERTA</i>');
    ind.push(`<i class="${B.acWorking(s) ? 'on' : ''}">CLIMA ${Math.round(B.cabinT)}°</i>`);
    if (tr) ind.push(`<i class="on">PASAJEROS ${tr.seated.length}/${tr.n}</i>`);
    if (B.ignition && B.fluids.oil < 2) ind.push('<i class="red">ACEITE</i>');
    if (B.ignition && B.eng.temp > 105) ind.push('<i class="red">TEMP</i>');
    if (B.ignition && !(B.host.ok('b_alternador') && B.host.ok('b_banda') && B.eng.running)) ind.push('<i class="red">BAT</i>');
    $('ind').innerHTML = ind.join('');
  },
};
