// El teléfono: botón en la pantalla (o tecla N) que abre un celular con aplicaciones:
// Mandado (comida y despensa de Abarrotes La Esperanza a domicilio), Refacciones El Pistón,
// Llamadas (viajes del autobús) y Mis pedidos. Se mezcla en la clase Game.
import { DEFS } from './parts.js';
import { BUS_SHOP } from './busgame.js';
import { fmtMoney, fmtTime } from './util.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WEEK = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// tiendas del teléfono
export const PHONE_STORES = {
  mandado: {
    name: 'Mandaditos La Esperanza', icon: '🛒', color: '#2a8a4a', fee: 40, mins: 60,
    note: 'Abarrotes La Esperanza te lo lleva al porche en una hora.',
    cats: [
      ['Comida lista', ['torta', 'tacos', 'pan']],
      ['Bebidas', ['refresco', 'agua', 'cafe']],
      ['Despensa (para cocinar)', ['huevos', 'tortillas', 'frijoles', 'carne', 'queso', 'verdura']],
      ['Otros', ['carnada', 'cana', 'aceite', 'bidon']],
    ],
  },
  piston: {
    name: 'Refacciones El Pistón', icon: '🔧', color: '#16305e', fee: 150, mins: 120,
    note: 'Te lo dejan en el porche en unas 2 horas.',
    cats: [
      ['Motor', ['empaque', 'culata', 'tapa', 'bujia', 'cables', 'distribuidor', 'admision', 'carb', 'filtro_aire', 'escape_mult', 'escape']],
      ['Enfriamiento y eléctrico', ['bomba_agua', 'alternador', 'banda', 'radiador', 'manguera_sup', 'manguera_inf', 'marcha', 'bateria']],
      ['Aceite y combustible', ['bomba_gas', 'filtro_aceite', 'tapon', 'aceite', 'anticongelante', 'bidon']],
      ['Llantas y herramienta', ['llanta', 'gato', 'camilla', 'cadena']],
      ['Mejoras', ['carb_doble', 'escape_dep', 'llanta_tt', 'susp_alta', 'faros', 'tanque']],
      ['Pintura', ['pintura_roja', 'pintura_azul', 'pintura_verde', 'pintura_negra', 'pintura_blanca']],
    ],
  },
};

export const Phone = {
  openPhone(app) {
    if (!this.state) return;
    if (this.openScreen === 'phoneScr' && !app) { this.closeScreens(); return; }
    this.closeScreens();
    this.openScreen = 'phoneScr';
    document.exitPointerLock?.();
    $('phoneScr').hidden = false;
    this.audio.click();
    this.phoneStack = [];
    this.phoneCart = {};
    this.phoneGo(app || 'home');
    if (!this._phoneWired) {
      this._phoneWired = true;
      $('pHome').onclick = () => this.phoneGo('home');
      $('pBack').onclick = () => { const prev = this.phoneStack.pop(); if (prev) this.phoneGo(prev, true); else this.closeScreens(); };
      $('pClose').onclick = () => this.closeScreens();
      $('phoneScr').onclick = (e) => { if (e.target.id === 'phoneScr') this.closeScreens(); };
    }
  },
  phoneGo(app, back) {
    if (!back && this.phoneApp && this.phoneApp !== app) this.phoneStack.push(this.phoneApp);
    if (app === 'home') this.phoneStack = [];
    if (this.phoneApp !== app) this.phoneCart = {};
    this.phoneApp = app;
    this.phoneRender();
    $('pBody').scrollTop = 0;
  },
  phoneRender() {
    const st = this.state, app = this.phoneApp, body = $('pBody');
    $('pTime').textContent = fmtTime(st.minutes);
    body.className = app === 'home' ? '' : 'app';
    if (app === 'home') body.innerHTML = this.phoneHome();
    else if (PHONE_STORES[app]) body.innerHTML = this.phoneStore(app);
    else if (app === 'calls') body.innerHTML = this.phoneCalls();
    else if (app === 'orders') body.innerHTML = this.phoneOrders();
    // botones
    body.querySelectorAll('[data-app]').forEach((b) => (b.onclick = () => this.phoneGo(b.dataset.app)));
    body.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => {
      const id = b.dataset.id, c = this.phoneCart;
      c[id] = Math.max(0, Math.min(9, (c[id] || 0) + (b.dataset.q === '+' ? 1 : -1)));
      if (!c[id]) delete c[id];
      const keep = body.scrollTop; this.phoneRender(); body.scrollTop = keep;
    }));
    const go = body.querySelector('[data-buy]');
    if (go) go.onclick = () => this.phoneBuy(go.dataset.buy);
    body.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => { const c = st.bus.calls[+b.dataset.acc]; this.closeScreens(); this.acceptCall(c); }));
    body.querySelectorAll('[data-rej]').forEach((b) => (b.onclick = () => { st.bus.calls.splice(+b.dataset.rej, 1); this.toast('Rechazaste el viaje.'); this.phoneRender(); }));
    const ct = body.querySelector('[data-canceltrip]');
    if (ct) ct.onclick = () => { this.cancelTrip(); this.phoneRender(); };
  },
  phoneCallCount() { const bs = this.state?.bus; return bs && bs.owned ? bs.calls.length : 0; },
  phoneHome() {
    const st = this.state, day = this.day;
    const calls = this.phoneCallCount(), orders = st.orders.length;
    const app = (id, icon, color, label, badge) => `<button class="pApp" data-app="${id}"><i style="background:${color}">${icon}</i>${label}${badge ? `<b class="pBadge">${badge}</b>` : ''}</button>`;
    return `<div class="pClock">${fmtTime(st.minutes)}</div><div class="pDate">${WEEK[(day - 1) % 7]} · día ${day}</div><div class="pCash">Saldo: ${fmtMoney(st.money)}</div>
      <div class="pApps">
        ${app('mandado', '🛒', '#2a8a4a', 'Mandado')}
        ${app('piston', '🔧', '#16305e', 'Refacciones')}
        ${app('calls', '📞', '#1d7ad0', 'Llamadas', calls)}
        ${app('orders', '📦', '#b0701a', 'Pedidos', orders)}
      </div>`;
  },
  phoneHead(icon, color, title, sub) {
    return `<div class="pHead" style="background:${color}"><i>${icon}</i><div><b>${esc(title)}</b><small>${sub}</small></div></div>`;
  },
  phoneStore(id) {
    const S = PHONE_STORES[id], st = this.state, cart = this.phoneCart;
    const cats = [...S.cats];
    if (id === 'piston' && st.bus?.owned) cats.push(['Para el autobús', BUS_SHOP]);
    const row = (iid) => {
      const d = DEFS[iid]; if (!d) return '';
      const q = cart[iid] || 0;
      return `<div class="pItem${d.mod ? ' mod' : ''}"><div><div class="nm">${esc(d.name)}</div><div class="pr">${fmtMoney(d.price)}</div></div><div class="pQty"><button data-q="-" data-id="${iid}">−</button><b>${q}</b><button data-q="+" data-id="${iid}">+</button></div></div>`;
    };
    const n = Object.values(cart).reduce((a, b) => a + b, 0);
    const sub = Object.entries(cart).reduce((a, [k, q]) => a + DEFS[k].price * q, 0);
    const tot = n ? sub + S.fee : 0;
    return `${this.phoneHead(S.icon, S.color, S.name, S.note + ' Envío ' + fmtMoney(S.fee) + '.')}
      ${cats.map(([c, ids]) => `<div class="pCat">${esc(c)}</div>${ids.map(row).join('')}`).join('')}
      <div class="pCart"><span>${n ? `${n} artículo${n > 1 ? 's' : ''} · <b>${fmtMoney(tot)}</b>` : 'Carrito vacío'}<br><small style="opacity:.6">Tienes ${fmtMoney(st.money)}</small></span><button class="go" style="background:${S.color}" data-buy="${id}" ${!n || tot > st.money ? 'disabled' : ''}>${n && tot > st.money ? 'No te alcanza' : 'Pedir'}</button></div>`;
  },
  phoneBuy(id) {
    const S = PHONE_STORES[id], st = this.state, cart = this.phoneCart;
    const list = Object.entries(cart).flatMap(([k, q]) => Array(q).fill(k));
    if (!list.length) return;
    const tot = list.reduce((a, k) => a + DEFS[k].price, 0) + S.fee;
    if (tot > st.money) { this.toast('No te alcanza el dinero.'); return; }
    st.money -= tot;
    this.audio.cash();
    st.orders.push({ due: st.minutes + S.mins, contents: list.map((k) => ({ id: k, data: DEFS[k].data || {} })), from: S.name });
    this.phoneCart = {};
    this.toast(`Pedido a ${S.name}: ${fmtMoney(tot)}. Llega al porche a las ${fmtTime(st.minutes + S.mins)}.`);
    this.phoneGo('orders');
  },
  phoneOrders() {
    const st = this.state;
    const rows = st.orders.map((o) => {
      const left = Math.max(0, Math.round(o.due - st.minutes));
      const names = {};
      o.contents.forEach((c) => (names[c.id] = (names[c.id] || 0) + 1));
      return `<div class="pCard"><p><b>${esc(o.from || 'Refacciones El Pistón')}</b></p><p>${Object.entries(names).map(([k, q]) => `${q > 1 ? q + '× ' : ''}${esc(DEFS[k].name)}`).join(', ')}</p><p class="sub">Llega al porche de tu casa a las ${fmtTime(o.due)} (en ${left >= 60 ? Math.floor(left / 60) + ' h ' + (left % 60) + ' min' : left + ' min'})</p></div>`;
    }).join('') || '<div class="pEmpty">No tienes pedidos en camino.<br>Pide comida en Mandado o piezas en Refacciones.</div>';
    return `${this.phoneHead('📦', '#b0701a', 'Mis pedidos', 'Todo llega en una caja al porche de tu casa.')}${rows}`;
  },
  phoneCalls() {
    const st = this.state, bs = st.bus;
    const head = this.phoneHead('📞', '#1d7ad0', 'Llamadas', 'Viajes con el autobús');
    if (!bs || !bs.owned) return head + '<div class="pEmpty">Todavía no tienes autobús. En el Corralón El Fierro (San Isidro) venden uno. Cuando funcione, la gente te va a llamar para hacer viajes.</div>';
    const tr = bs.trip;
    if (tr) {
      const cur = tr.stage === 'pickup' ? `Recoger a ${tr.n} personas en <b>${esc(tr.pick.name)}</b>` : `Siguiente parada: <b>${esc((tr.stops.find((s) => !s.done) || {}).name || '')}</b>`;
      return head + `<div class="pCard"><p><b>Viaje en curso · ${esc(tr.caller)}</b></p><p>${cur}.</p><ol>${tr.stops.map((s) => `<li>${s.done ? '<s>' : ''}${esc(s.name)} · bajan ${s.n}${s.done ? '</s>' : ''}</li>`).join('')}</ol>
        <p>Llegar antes de las <b>${fmtTime(tr.due)}</b> · a bordo: ${tr.seated.length} · humor: ${Math.round(tr.mood)}%</p>
        <p class="sub">Para que suban o bajen: detente cerca de la marca y abre la puerta. Pagan más si llegas a tiempo, con el clima fresco y sin ir con la puerta abierta.</p>
        <button data-canceltrip="1">Cancelar el viaje</button></div>`;
    }
    if (!bs.calls.length) return head + `<div class="pEmpty">No hay llamadas por ahora. La gente te llama entre las 6 de la mañana y las 10 de la noche${bs.ran ? '' : ', en cuanto el autobús funcione'}.</div>`;
    return head + bs.calls.map((c, i) => `<div class="pCard"><p><b>${esc(c.caller)}</b>: "Somos ${c.n}, ${esc(c.reason)}. ¿Nos recoges en <b>${esc(c.pick.name)}</b>?"</p>
      <p class="sub">Paradas: ${c.stops.map((s) => esc(s.name) + ' (' + s.n + ')').join(' → ')} · ~${(c.L / 1000).toFixed(1)} km · paga ~<b>${fmtMoney(c.pay)}</b></p>
      <button class="ok" data-acc="${i}">Aceptar</button><button data-rej="${i}">Rechazar</button></div>`).join('');
  },
  // número de llamadas en el botón del teléfono
  phoneBadge() {
    const n = this.phoneCallCount();
    if (n === this._phoneN) return;
    this._phoneN = n;
    for (const id of ['phoneBadge', 'tPhoneBadge']) { const b = $(id); if (b) { b.hidden = !n; b.textContent = n; } }
  },
};
