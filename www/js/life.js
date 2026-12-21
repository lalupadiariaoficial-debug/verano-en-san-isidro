// Fase 3: la vida en la casa. Higiene, cansancio (cabeceos al manejar), cocina con la despensa del refri,
// recibos de luz y agua (si no pagas, te cortan), el gas de la estufa y el temazcal de El Ocotal.
import { DEFS } from './parts.js';
import { clamp, fmtMoney } from './util.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const INGR = ['huevos', 'tortillas', 'frijoles', 'carne', 'queso', 'verdura', 'pez'];
const INGR_NAME = { huevos: 'huevos', tortillas: 'tortillas', frijoles: 'frijoles', carne: 'carne', queso: 'queso', verdura: 'verdura', pez: 'pescado' };
export const RECIPES = [
  { id: 'desayuno', name: 'Desayuno ranchero', need: { huevos: 1, frijoles: 1, tortillas: 1 }, food: 80, energy: 10, health: 8, min: 25 },
  { id: 'tacos', name: 'Tacos de bistec', need: { carne: 1, tortillas: 1, verdura: 1 }, food: 75, energy: 5, health: 8, min: 20 },
  { id: 'huevos', name: 'Huevos a la mexicana', need: { huevos: 1, verdura: 1, tortillas: 1 }, food: 60, health: 6, min: 15 },
  { id: 'quesadillas', name: 'Quesadillas', need: { queso: 1, tortillas: 1 }, food: 45, health: 3, min: 10 },
  { id: 'pescado', name: 'Pescado frito con tortillas', need: { pez: 1, tortillas: 1 }, food: 70, health: 10, min: 20 },
  { id: 'frijoles', name: 'Frijoles de la olla', need: { frijoles: 1 }, food: 35, drink: 15, health: 4, min: 45 },
];
export const BILL_DAYS = 7, BILL_GRACE = 5, RECONNECT = 150;
export const GAS_PRICE = 380, TEMAZCAL_PRICE = 180;
const KITCHEN_GAS = 4; // % del cilindro por comida

// estado nuevo (partidas nuevas y viejas)
export function initLife(st) {
  const n = st.needs;
  if (n.hygiene === undefined) n.hygiene = 85;
  if (!st.pantry) st.pantry = { tortillas: 2, frijoles: 2 };
  if (st.gasLP === undefined) st.gasLP = 60;
  if (!st.bills) st.bills = { kwh: 0, water: 0, list: [], cut: { luz: false, agua: false }, last: Math.floor(st.minutes / 1440) + 1 };
}

export const luzOn = (st) => !st.bills?.cut?.luz;
export const aguaOn = (st) => !st.bills?.cut?.agua;
const relaxed = (st) => (st.relaxUntil || 0) > st.minutes;

// cuánto se cansa y se ensucia por minuto de juego (multiplicadores para simMinutes)
export function energyRate(st) { return relaxed(st) ? 0.6 : 1; }

// avanzar m minutos de juego (también cuando se saltan minutos durmiendo o cocinando)
export function lifeMinutes(g, m, skipNeeds) {
  const st = g.state, B = st.bills, n = st.needs;
  if (!B) return;
  // luz: refri siempre, cada foco prendido y el cargador de baterías
  if (luzOn(st)) {
    const HL = st.homeLights || {};
    const lights = Object.values(HL).filter(Boolean).length;
    const S = g.world.spots;
    const charging = [...g.items.near(S.charger.x, S.charger.z, 0.6, (i) => i.id === 'bateria' && i.loc.t === 'world')].length;
    B.kwh += (m / 60) * (0.06 + lights * 0.06 + charging * 0.3);
  }
  if (!skipNeeds) {
    let r = 0.022;
    if (g.under) r *= 3; // trabajando abajo de un carro: grasa y tierra
    if (g.riding && g.world.wet > 0.3) r *= 2; // en moto con lodo
    if (relaxed(st)) r *= 0.5;
    n.hygiene = Math.max(0, n.hygiene - m * r);
  }
  // llega el cilindro de gas
  if (st.gasDue && st.minutes + m >= st.gasDue) { st.gasDue = 0; st.gasLP = 100; g.toast('Llegó el gas: cambiaron el cilindro de la estufa.'); }
}

// cada día nuevo: recibos, cortes y la comida que se echa a perder sin luz
export function lifeNewDay(g) {
  const st = g.state, B = st.bills, day = g.day;
  if (!B) return;
  for (const b of B.list) if (!b.paid && day > b.due && !B.cut[b.t]) {
    B.cut[b.t] = true;
    setTimeout(() => g.toast(b.t === 'luz' ? '⚡ Te cortaron la luz por no pagar el recibo. Págalo en Abarrotes La Esperanza (más $150 de reconexión).' : '💧 Te cortaron el agua por no pagar el recibo. Págalo en Abarrotes La Esperanza (más $150 de reconexión).'), 1500);
  }
  if (B.cut.luz) {
    const lost = ['carne', 'queso', 'pez'].filter((k) => st.pantry[k] > 0);
    if (lost.length) { lost.forEach((k) => (st.pantry[k] = 0)); setTimeout(() => g.toast(`Sin luz el refri no enfría: se echó a perder ${lost.map((k) => (k === 'pez' ? 'el ' : 'la ') + INGR_NAME[k]).join(' y ')}.`), 3000); }
  }
  if (day - B.last >= BILL_DAYS) {
    const luz = Math.round(90 + B.kwh * 3), agua = Math.round(70 + B.water * 8);
    B.list = B.list.filter((b) => !b.paid);
    B.list.push({ t: 'luz', amt: luz, issued: day, due: day + BILL_GRACE }, { t: 'agua', amt: agua, issued: day, due: day + BILL_GRACE });
    B.kwh = 0; B.water = 0; B.last = day;
    setTimeout(() => g.toast(`📬 Llegaron los recibos: luz ${fmtMoney(luz)} y agua ${fmtMoney(agua)}. Págalos antes del día ${day + BILL_GRACE} en Abarrotes La Esperanza.`), 2500);
  }
}

export function billsDue(st) {
  const B = st.bills;
  if (!B) return { list: [], total: 0 };
  const list = B.list.filter((b) => !b.paid);
  const fee = ['luz', 'agua'].filter((t) => B.cut[t]).length * RECONNECT;
  return { list, total: list.reduce((a, b) => a + b.amt, 0) + fee, fee };
}
export function payBills(g) {
  const st = g.state, B = st.bills, d = billsDue(st);
  if (!d.list.length) { g.toast('No debes ningún recibo.'); return; }
  if (st.money < d.total) { g.toast('No te alcanza para pagar los recibos.'); return; }
  st.money -= d.total;
  d.list.forEach((b) => (b.paid = true));
  const back = ['luz', 'agua'].filter((t) => B.cut[t]);
  B.cut.luz = false; B.cut.agua = false;
  B.list = B.list.filter((b) => !b.paid);
  g.audio.cash();
  g.toast(`Pagaste los recibos: ${fmtMoney(d.total)}.${back.length ? ' Te reconectan ' + back.join(' y ') + ' hoy mismo.' : ''}`);
}

// los clientes pagan menos si hueles mal
export function smellMult(st) { return (st.needs.hygiene ?? 100) < 20 ? 0.8 : 1; }
export const smellNote = (st) => (smellMult(st) < 1 ? ' (−20%: se quejaron de tu olor)' : '');

// ---------------------------------------------------------------- baño, refri, estufa
export function shower(g) {
  const st = g.state;
  if (!aguaOn(st)) { g.toast('No sale agua: te cortaron el servicio. Paga el recibo en Abarrotes La Esperanza.'); return; }
  g.fade(() => {
    st.needs.hygiene = 100;
    st.needs.energy = Math.min(100, st.needs.energy + 5);
    st.bills.water += 1;
    g.addMinutes(15);
    g.toast('Te bañaste con agua fría. Limpio y más despierto.');
  });
}
export function toilet(g) {
  const st = g.state;
  if (!aguaOn(st)) { g.toast('No hay agua para el baño: te la cortaron por falta de pago.'); return; }
  st.bills.water += 0.3; g.addMinutes(5); g.toast('Listo.');
}

function pantryHtml(st) {
  const p = st.pantry;
  const rows = INGR.map((k) => `<tr><td>${esc(DEFS[k].name)}</td><td class="${p[k] > 0 ? 'ok' : ''}">${p[k] > 0 ? p[k] + ' porc.' : '—'}</td></tr>`).join('');
  return `<table class="chk">${rows}</table>`;
}
// guarda en el refri lo que traes en la mano (si es ingrediente)
export function storeHeld(g) {
  const st = g.state, it = st.held;
  if (!it || it.def.kind !== 'ingr') return false;
  st.pantry[it.id] = (st.pantry[it.id] || 0) + (it.def.uses || 1);
  g.items.destroy(it); st.held = null; g.updateHeld();
  g.toast(`Guardaste ${it.def.name} en el refri.`);
  return true;
}
export function fridge(g) {
  const st = g.state;
  if (storeHeld(g)) return;
  // también guarda lo que dejaste en la mesa o junto al refri
  const near = [...g.items.near(g.player.pos.x, g.player.pos.z, 2.2, (i) => i.def.kind === 'ingr' && i.loc.t === 'world')];
  near.forEach((i) => { st.pantry[i.id] = (st.pantry[i.id] || 0) + (i.def.uses || 1); g.items.destroy(i); });
  const cold = luzOn(st) ? '' : '<p class="bad"><b>No hay luz:</b> el refri no enfría. La carne, el queso y el pescado se echan a perder al otro día.</p>';
  g.modal('Refrigerador', `${near.length ? `<p>Guardaste ${near.length} cosas que estaban cerca.</p>` : ''}${cold}<p class="sub">Compra ingredientes en Abarrotes La Esperanza y guárdalos aquí (clic al refri con ellos en la mano). Se cocinan en la estufa.</p>${pantryHtml(st)}`, [
    { label: 'Ir a la estufa', fn: () => { setTimeout(() => stove(g), 0); return false; } },
    { label: 'Cerrar', primary: true },
  ]);
}
const canCook = (st, r) => Object.entries(r.need).every(([k, q]) => (st.pantry[k] || 0) >= q);
function cook(g, r, lonche) {
  const st = g.state, n = st.needs;
  if (!canCook(st, r)) return;
  if (st.gasLP < KITCHEN_GAS) { g.toast('Se acabó el gas de la estufa. Pide un cilindro.'); return; }
  for (const [k, q] of Object.entries(r.need)) st.pantry[k] -= q;
  st.gasLP = Math.max(0, st.gasLP - KITCHEN_GAS);
  g.fade(() => {
    g.addMinutes(r.min);
    if (lonche) {
      const it = g.items.create('lonche', { data: { food: r.food, health: r.health || 0, energy: r.energy || 0, drink: r.drink || 0, dish: r.name } });
      const s = g.world.spots.stoveTop;
      if (!st.held) g.hold(it); else g.items.placeWorld(it, s.x, s.y, s.z, s.ry);
      g.toast(`Preparaste ${r.name} para llevar. El lonche te lo comes con clic cuando quieras.`);
    } else {
      n.hunger = Math.min(100, n.hunger + r.food);
      if (r.drink) n.thirst = Math.min(100, n.thirst + r.drink);
      if (r.energy) n.energy = Math.min(100, n.energy + r.energy);
      if (r.health) n.health = Math.min(100, n.health + r.health);
      g.toast(`Cocinaste ${r.name}. ¡Como en casa! Comida casera: llena más y te cura un poco.`);
    }
  });
}
export function stove(g) {
  const st = g.state;
  storeHeld(g);
  const gas = st.gasDue ? `viene en camino (${Math.max(0, Math.round(st.gasDue - st.minutes))} min)` : `${Math.round(st.gasLP)}%`;
  const rows = RECIPES.map((r) => {
    const ok = canCook(st, r) && st.gasLP >= KITCHEN_GAS;
    const need = Object.entries(r.need).map(([k, q]) => `<span class="${(st.pantry[k] || 0) >= q ? 'ok' : 'bad'}">${INGR_NAME[k]}</span>`).join(' + ');
    return `<div class="srow"><span class="nm"><b>${esc(r.name)}</b><br><small>${need} · ${r.min} min · llena ${r.food}%${r.health ? ' · salud +' + r.health : ''}</small></span><span class="qty"><button data-r="${r.id}" data-l="0" ${ok ? '' : 'disabled'}>Comer</button><button data-r="${r.id}" data-l="1" ${ok ? '' : 'disabled'}>Lonche</button></span></div>`;
  }).join('');
  g.modal('Estufa', `<p class="sub">Gas del cilindro: <b>${gas}</b>. La comida hecha en casa llena más que la de la tienda y te cura un poco. "Lonche" = te la llevas en un traste para el trabajo.</p><div class="shop">${rows}</div><h4>Despensa (refri)</h4>${pantryHtml(st)}`, [
    { label: `Pedir gas (${fmtMoney(GAS_PRICE)})`, disabled: !!st.gasDue || st.gasLP > 60, fn: () => {
      if (st.money < GAS_PRICE) { g.toast('No te alcanza para el gas.'); return; }
      st.money -= GAS_PRICE; st.gasDue = st.minutes + 60; g.audio.cash();
      g.toast('Pediste un cilindro de gas. Llega en una hora.');
    } },
    { label: 'Cerrar', primary: true },
  ]);
  $('mBody').querySelectorAll('button[data-r]').forEach((b) => (b.onclick = () => {
    const r = RECIPES.find((q) => q.id === b.dataset.r);
    g.closeScreens();
    cook(g, r, b.dataset.l === '1');
  }));
}

// ---------------------------------------------------------------- temazcal
export function temazcal(g) {
  const st = g.state, h = (st.minutes % 1440) / 60;
  if (h < 8 || h >= 20) { g.modal('Doña Remedios', '<p>"Ya apagué el fogón, mijo. El temazcal es de 8 de la mañana a 8 de la noche."</p>', [{ label: 'OK' }]); return; }
  g.modal('Temazcal de Doña Remedios', `<p>"Pásale, ya están calientes las piedras. Una hora de vapor con hierbas, una friega con ramas de pirul y sales nuevecito."</p>
    <p><b>${fmtMoney(TEMAZCAL_PRICE)}</b> · 1 hora. Quedas limpio, descansado (+35 energía) y con +25 de salud. Por 8 horas te cansas y te ensucias más despacio.</p>`, [
    { label: 'Ahorita no' },
    { label: 'Entrar al temazcal', primary: true, disabled: st.money < TEMAZCAL_PRICE, fn: () => {
      st.money -= TEMAZCAL_PRICE; g.audio.cash();
      g.fade(() => {
        g.addMinutes(60, true);
        const n = st.needs;
        n.hygiene = 100; n.energy = Math.min(100, n.energy + 35); n.health = Math.min(100, n.health + 25);
        n.thirst = Math.max(0, n.thirst - 15);
        st.relaxUntil = st.minutes + 8 * 60;
        g.toast('Saliste del temazcal sudado, limpio y bien relajado. Tómate un agua.');
      });
    } },
  ]);
}

// ---------------------------------------------------------------- cansancio y olor (cada cuadro)
// energía baja: se oscurecen las orillas de la vista; muy baja y manejando: cabeceas (cierras los ojos un momento
// y el volante se va de lado)
export function lifeFrame(g, dt) {
  const st = g.state, n = st.needs;
  const tired = clamp((25 - n.energy) / 25, 0, 1);
  const veh = g.inVehicle;
  const speed = g.driving ? g.truck.vel.length() : g.riding ? Math.abs(g.moto.v) : g.busMode === 'drive' ? g.bus.vel.length() : 0;
  if (n.energy < 14 && veh && speed > 3) {
    g._dozeT = (g._dozeT ?? 12) - dt;
    if (g._dozeT <= 0 && !g.doze) {
      g.doze = 1.1 + Math.random() * 0.6;
      g.dozeDrift = (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.35);
      g._dozeT = 10 + Math.random() * 16 + n.energy * 1.5;
      g.toast('¡Cabeceaste! Estás muerto de sueño: ve a dormir.');
    }
  } else if (n.energy < 8 && !veh) {
    g._dozeT = (g._dozeT ?? 8) - dt;
    if (g._dozeT <= 0 && !g.doze) { g.doze = 0.7; g.dozeDrift = 0; g._dozeT = 8 + Math.random() * 8; }
  }
  let close = 0;
  if (g.doze) {
    g.doze = Math.max(0, g.doze - dt);
    close = Math.min(1, g.doze * 3, (1.6 - g.doze) * 4 + 0.3);
  }
  const t = $('tired'), d = $('doze');
  if (t) { const o = (tired * 0.85).toFixed(2); if (t.style.opacity !== o) t.style.opacity = o; }
  if (d) { const o = clamp(close, 0, 1).toFixed(2); if (d.style.opacity !== o) d.style.opacity = o; }
  // aviso de olor de vez en cuando
  g._smellT = (g._smellT ?? 30) - dt;
  if (g._smellT <= 0) {
    g._smellT = 120;
    if (n.hygiene < 20) g.toast('Hueles bastante mal. Los clientes pagan menos: báñate en tu casa o ve al temazcal.');
    else if (n.hygiene < 35) g.toast('Ya hueles a sudor. Date un baño pronto.');
  }
}
// mientras cabeceas el volante se va solo hacia un lado
export function dozeInput(g, input) {
  if (!g.doze || !g.dozeDrift) return input;
  const o = { ...input, left: g.dozeDrift > 0, right: g.dozeDrift < 0 };
  if (input.steerAxis !== undefined) o.steerAxis = g.dozeDrift;
  return o;
}

// ---------------------------------------------------------------- libreta
export function homeNotes(g) {
  const st = g.state, n = st.needs, B = st.bills, d = billsDue(st);
  const bills = d.list.map((b) => `<tr><td>Recibo de ${b.t} (día ${b.issued})</td><td class="${g.day > b.due ? 'bad' : 'warn'}">${fmtMoney(b.amt)} · ${g.day > b.due ? 'VENCIDO' : 'vence día ' + b.due}</td></tr>`).join('') || '<tr><td>Recibos</td><td class="ok">al corriente</td></tr>';
  const next = B.last + BILL_DAYS;
  return `<p class="hand">Lo de la casa: recibos, despensa y cómo andas tú.</p><div class="cols"><div>
    <h4>Tú</h4><table class="chk">
    <tr><td>Higiene</td><td class="${n.hygiene < 20 ? 'bad' : n.hygiene < 40 ? 'warn' : 'ok'}">${Math.round(n.hygiene)}%${n.hygiene < 20 ? ' · hueles mal (pagan −20%)' : ''}</td></tr>
    <tr><td>Energía</td><td class="${n.energy < 15 ? 'bad' : n.energy < 30 ? 'warn' : 'ok'}">${Math.round(n.energy)}%${n.energy < 15 ? ' · cabeceas al manejar' : ''}</td></tr>
    <tr><td>Temazcal</td><td>${(st.relaxUntil || 0) > st.minutes ? 'relajado (' + Math.round((st.relaxUntil - st.minutes) / 60) + ' h)' : '—'}</td></tr>
    </table>
    <h4>Servicios</h4><table class="chk">
    <tr><td>Luz</td><td class="${B.cut.luz ? 'bad' : 'ok'}">${B.cut.luz ? 'CORTADA' : 'con servicio'}</td></tr>
    <tr><td>Agua</td><td class="${B.cut.agua ? 'bad' : 'ok'}">${B.cut.agua ? 'CORTADA' : 'con servicio'}</td></tr>
    ${bills}
    <tr><td>Consumo de esta semana</td><td>${B.kwh.toFixed(1)} kWh · ${Math.round(B.water)} baños</td></tr>
    <tr><td>Próximos recibos</td><td>día ${next}</td></tr>
    <tr><td>Gas de la estufa</td><td class="${st.gasLP < 15 ? 'bad' : 'ok'}">${Math.round(st.gasLP)}%${st.gasDue ? ' · ya viene' : ''}</td></tr>
    </table></div><div>
    <h4>Despensa (refri)</h4>${pantryHtml(st)}
    <h4>Recetas</h4><ul>${RECIPES.map((r) => `<li><b>${esc(r.name)}:</b> ${Object.keys(r.need).map((k) => INGR_NAME[k]).join(', ')}</li>`).join('')}</ul></div></div>`;
}
