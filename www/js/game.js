import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { World, HALF, N, CELL, LAKE } from './world.js';
import { initMaterials, M, box, cyl } from './batch.js';
import { DEFS, BOLT_MAX, ghostFor, updateBoltVisual, itemKg } from './parts.js';
export const TRAILER_MAX = 120, BED_MAX = 600;
import { Weather, forecast } from './weather.js';
import { applyCrash, dentTotal, bodyPct, fixDents } from './damage.js';
import { Animals } from './animals.js';
import { initLife, lifeMinutes, lifeNewDay, lifeFrame, dozeInput, energyRate, luzOn, shower, toilet, fridge, stove, temazcal, billsDue, payBills, smellMult, smellNote, homeNotes, BILL_DAYS } from './life.js';
import { dipstick, coolLevel, oilWord, tuneMix, tuneTim, tuneSymptoms, WORN } from './wear.js';
import { Items } from './items.js';
import { Truck, CustomerCar } from './vehicle.js';
import { Moto, MOTO_TANK } from './moto.js';
import { Trailer, BED as TBED } from './trailer.js';
import { Bus, BUS_OIL, BUS_COOL, BUS_TANK } from './bus.js';
import { BusGame, BUS_SHOP } from './busgame.js';
import { Jobs4, initFase4 } from './jobs4.js';
import { Phone } from './phone.js';
import { Touch } from './touch.js';
import { NightLights } from './lights.js';
import { Player } from './player.js';
import { NPCs, Traffic } from './npc.js';
import { Audio } from './audio.js';
import { clamp, lerp, smooth, fmtMoney, fmtTime } from './util.js';

// focos de la casa al empezar: adentro prendidos, afuera apagados
const HOME_LIGHTS = { house: true, garage: true, porch: false, garageOut: false, yard: false, busShed: false };
const SAVE_KEY = 'verano_sanisidro_v1'; // guardado viejo (una sola partida): se pasa a "Mis partidas"
const SAVES_KEY = 'verano_partidas_v1', SLOT_PREFIX = 'verano_partida_';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SHOPS = {
  tienda: { name: 'Abarrotes La Esperanza', items: ['torta', 'tacos', 'pan', 'refresco', 'agua', 'cafe', 'huevos', 'tortillas', 'frijoles', 'carne', 'queso', 'verdura', 'cana', 'carnada', 'aceite', 'bidon', 'hacha'] },
  gasolinera: { name: 'Tiendita de la gasolinera', items: ['torta', 'refresco', 'agua', 'cafe', 'aceite', 'anticongelante', 'bidon'] },
  refacciones: {
    name: 'Refacciones El Pistón',
    items: ['empaque', 'culata', 'tapa', 'bujia', 'cables', 'distribuidor', 'admision', 'carb', 'filtro_aire', 'escape_mult', 'escape', 'bomba_agua', 'alternador', 'banda', 'radiador', 'manguera_sup', 'manguera_inf', 'marcha', 'bateria', 'bomba_gas', 'filtro_aceite', 'tapon', 'llanta', 'aceite', 'anticongelante', 'bidon', 'gato', 'camilla', 'cadena',
      'carb_doble', 'escape_dep', 'llanta_tt', 'susp_alta', 'faros', 'tanque', 'pintura_roja', 'pintura_azul', 'pintura_verde', 'pintura_negra', 'pintura_blanca'],
  },
};
// piezas de abajo del motor: solo se alcanzan con el frente levantado con el gato
const UNDER = ['tapon', 'filtro_aceite'];
// minutos de juego por segundo real (antes 1.0: un día duraba 24 min; ahora ~72 min)
const TIME_RATE = 1 / 3;
// el remolque empieza al lado de la cochera, con la lanza hacia donde está la moto
const TRAILER_POS = [-738.6, 702.5, Math.PI];
const MOTO_POS = [-738, 690, Math.PI];
const FUEL_PRICE = 24.5, DIESEL_PRICE = 26.3;
const TALLER_JOBS = [
  { type: 'llantas', title: 'Cambiar las 4 llantas', slots: ['wFL', 'wFR', 'wRL', 'wRR'], part: 'llanta_auto', pay: 1300 },
  { type: 'bateria', title: 'Cambiar la batería', slots: ['bateria'], part: 'bateria', pay: 650 },
  { type: 'bujias', title: 'Cambiar las 4 bujías', slots: ['bujia1', 'bujia2', 'bujia3', 'bujia4'], part: 'bujia', pay: 800 },
  { type: 'filtro', title: 'Cambiar el filtro de aceite', slots: ['filtro_aceite'], part: 'filtro_aceite', pay: 450 },
  { type: 'combo', title: 'Batería y filtro de aceite', slots: ['bateria', 'filtro_aceite'], part: null, pay: 1000 },
];

export class Game {
  constructor() {
    this.canvas = $('c');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(innerWidth, innerHeight);
    // Android puede quitarle la memoria de gráficos al juego (al cambiar de app, por falta de memoria...).
    // Entonces la imagen se congela aunque el juego siga corriendo: guardamos y recargamos.
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.recoverGraphics('contexto perdido'); });
    this.renderFails = 0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.85;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.04, 5000);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.audio = new Audio();
    // si sales de la app o se apaga la pantalla, el juego se pausa y se calla
    const away = () => { this.audio.setActive(false); if (this.started && !this.paused && !this.openScreen) this.pause(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); else this.audio.setActive(true); });
    addEventListener('pagehide', away);
    addEventListener('pageshow', () => { if (!document.hidden) this.audio.setActive(true); });
    this.input = { fwd: false, back: false, left: false, right: false, run: false, jump: false, crouch: false, key: false, lmb: false, rmb: false };
    this.paused = true;
    this.started = false;
    this.quality = 'alto';
    this.toastList = [];
    this.raycaster = new THREE.Raycaster();
    this.tmpV = new THREE.Vector3();
    this.clock = new THREE.Clock();
    window.addEventListener('resize', () => this.resize());
  }

  // ------------------------------------------------------------------ setup
  async init(progress) {
    initMaterials();
    this.setupSky();
    this.world = new World(this.scene);
    await new Promise((r) => setTimeout(r, 20));
    this.world.build(progress);
    this.items = new Items(this.scene);
    this.truck = new Truck(this.scene, this.world);
    this.moto = new Moto(this.scene, this.world);
    this.trailer = new Trailer(this.scene, this.world);
    this.weather = new Weather(this);
    this.animals = new Animals(this.scene, this.world);
    this.bus = new Bus(this.scene, this.world);
    this.pax = [];
    this.player = new Player(this.world);
    this.npcs = new NPCs(this.scene, this.world);
    this.traffic = new Traffic(this.scene, this.world);
    this.setupLights();
    this.setupViewModels();
    this.setupInput();
    this.touch = new Touch(this);
    if (this.touch.enabled) this.setQuality('bajo');
    this.buildMapImage();
    this.setupMapControls();
    this.jobHits = [];
    this.state = null;
    this.resize();
    this.renderer.compile(this.scene, this.camera);
  }

  setupSky() {
    this.sky = new Sky();
    this.sky.scale.setScalar(8000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 5; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    this.scene.add(this.sky);
    this.envSky = new Sky();
    this.envSky.scale.setScalar(8000);
    Object.assign(this.envSky.material.uniforms.turbidity, { value: 5 });
    this.envScene = new THREE.Scene();
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.sunDir = new THREE.Vector3(0.5, 0.6, 0.3);
    this.scene.fog = new THREE.FogExp2('#b8c4cc', 0.0011);
    // stars
    const sp = [];
    for (let i = 0; i < 1500; i++) {
      const v = new THREE.Vector3().randomDirection(); if (v.y < 0.05) v.y = Math.abs(v.y) + 0.05;
      v.multiplyScalar(3500); sp.push(v.x, v.y, v.z);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.starMat = new THREE.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(sg, this.starMat);
    this.scene.add(this.stars);
  }

  setupLights() {
    this.sun = new THREE.DirectionalLight('#fff1dc', 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = -60; c.right = 60; c.top = 60; c.bottom = -60; c.near = 1; c.far = 500;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight('#bcd2e8', '#6a5a40', 0.6);
    this.scene.add(this.hemi);
    this.roomLights = this.world.lights.map((l) => {
      const p = new THREE.PointLight('#ffd9a0', 0, 14, 1.6);
      p.position.copy(l.p);
      this.scene.add(p);
      return p;
    });
    // faros reales compartidos: los vehículos no traen luces propias en la escena (cada luz extra
    // hace más lento cada pixel aunque esté apagada); se le prestan al vehículo que importa
    this.hlPool = [0, 1, 2].map(() => { const s = new THREE.SpotLight('#fff1d0', 0, 95, 0.55, 0.5, 1.2); this.scene.add(s, s.target); return s; });
    this.hlSrc = { truck: [...this.truck.spots, this.truck.extraLight], moto: [this.moto.spot], bus: this.bus.spots };
    for (const arr of Object.values(this.hlSrc)) for (const s of arr) s.visible = false;
    this.bus.cabinLight.visible = false;
    this.nightFx = new NightLights(this.world, this.scene, matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch'));
  }

  setupViewModels() {
    this.vm = new THREE.Group();
    this.camera.add(this.vm);
    const wrench = new THREE.Group();
    const w1 = new THREE.Mesh(box(0.025, 0.012, 0.28), M.chrome); w1.position.z = -0.1;
    const w2 = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 6, 12), M.chrome); w2.position.z = -0.25; w2.rotation.x = Math.PI / 2;
    wrench.add(w1, w2);
    wrench.position.set(0.22, -0.2, -0.35); wrench.rotation.set(0.3, 0.2, 0.2);
    const axe = new THREE.Group();
    const a1 = new THREE.Mesh(cyl(0.016, 0.02, 0.7, 6), M.wood); a1.rotation.x = Math.PI / 2 - 0.4;
    const a2 = new THREE.Mesh(box(0.02, 0.12, 0.14), M.metalDark); a2.position.set(0, 0.14, -0.3);
    axe.add(a1, a2);
    axe.position.set(0.28, -0.3, -0.45); axe.rotation.set(0.2, 0.1, 0.15);
    this.vmWrench = wrench; this.vmAxe = axe;
    this.vm.add(wrench, axe);
    wrench.scale.setScalar(0.55); axe.scale.setScalar(0.8);
    wrench.visible = axe.visible = false;
    this.swing = 0;
    wrench.traverse((o) => (o.renderOrder = 10));
    this.heldHolder = new THREE.Group();
    this.heldHolder.position.set(0.25, -0.28, -0.55);
    this.camera.add(this.heldHolder);
  }

  // ------------------------------------------------------------------ new/load game
  newGame() {
    for (const it of [...this.items.all.values()]) this.items.destroy(it);
    for (const s of this.truck.host.slots) s.item = null;
    for (const s of this.bus.host.slots) s.item = null;
    this.clearCustomer();
    this.clearPax();
    const W = this.world, S = W.spots;
    this.state = {
      money: 3200, minutes: 9 * 60 + 30, needs: { hunger: 80, thirst: 75, energy: 85, health: 100 },
      tools: { wrench: false, axe: false }, equip: 'hands', hasKeys: false,
      flags: {}, deliveries: [], septic: [], septicOffer: null, orders: [], taller: null, logs: 18, logsDay: 1, held: null,
      homeLights: { ...HOME_LIGHTS }, bus: this.busNewState(), busGift1: true, busGift2: true,
    };
    this.busAbandoned();
    this.truck.placeAt(S.truckStart.x, S.truckStart.z, Math.PI);
    this.truck.fluids = { oil: 0, coolant: 0, fuel: 0 };
    Object.assign(this.truck.eng, { running: false, rpm: 0, temp: 22, gear: 1, gasket: 100, block: 100, seized: false, choke: false });
    this.truck.blocks = [true, true, true, true];
    this.truck.tank = 0; this.truck.ignition = false; this.truck.lights = false; this.truck.handbrake = true; this.truck.host.hoodOpen = false; this.truck.setFront(false);
    this.truck.setPaint('#4d6a86');
    const susp = this.items.create('susp_serie');
    this.truck.host.install(this.truck.host.slot('susp'), susp);
    susp.bolts.fill(BOLT_MAX); updateBoltVisual(susp);
    const put = (id, spot, dx = 0, dz = 0, ry = 0, opts) => {
      const s = S[spot];
      const it = this.items.create(id, opts);
      const ca = Math.cos(s.ry || 0), sa = Math.sin(s.ry || 0);
      this.items.placeWorld(it, s.x + dx * ca + dz * sa, s.y, s.z - dx * sa + dz * ca, ry + (s.ry || 0));
      return it;
    };
    put('culata', 'bench', -1.3, 0); put('carb', 'bench', -0.55, 0.1); put('distribuidor', 'bench', 0.0, 0.1); put('filtro_aire', 'bench', 0.85, 0.05);
    put('bomba_agua', 'shelf0', 0, -1.0); put('alternador', 'shelf0', 0, 0); put('bateria', 'shelf0', 0, 1.0, 0, { data: { charge: 12 } });
    put('admision', 'shelf1', 0, -0.9, Math.PI / 2); put('escape_mult', 'shelf1', 0, 0.2); put('tapa', 'shelf1', 0, 1.0, Math.PI / 2);
    put('bomba_gas', 'shelf2', 0, -1.1); put('manguera_sup', 'shelf2', 0, -0.4); put('manguera_inf', 'shelf2', 0, 0.3); put('cables', 'shelf2', 0, 1.0); put('marcha', 'shelf0', 0, -0.45);
    put('radiador', 'garageFloorR', 0, 0.8, Math.PI / 2);
    put('llanta', 'garageFloorR', 0.1, -0.8); put('llanta', 'garageFloorR', 0.1, -1.7);
    put('llanta', 'garageOutside', 0, 0); put('llanta', 'garageOutside', 0.9, 0.3);
    put('escape', 'behindGarage', 0, 0, Math.PI / 2);
    put('tapon', 'table', 0.3, 0.1);
    put('gato', 'garageFloorL', -0.2, -1.6, 0.3);
    put('camilla', 'garageFloorL', 0.15, -0.3, 0.1);
    this.state.flags.jackGiven = true; this.state.flags.creeperGiven = true; this.state.flags.readyAll1 = true; this.state.flags.fase1 = true; this.state.flags.fase3 = true;
    initLife(this.state); initFase4(this.state); this.state.flags.fase4 = true;
    this.endFishing(); this.buildTow();
    put('hacha', 'chop', 0, 0, 0.5);
    this.truck.fluids.oilQ = undefined; this.bus.fluids.oilQ = undefined; this.truck.km = 0; this.bus.km = 0; this.initWear();
    this.player.pos.set(S.playerStart.x, S.playerStart.y, S.playerStart.z);
    this.player.yaw = S.playerStart.ry + Math.PI; this.player.pitch = 0;
    this.driving = false; this.riding = false; this.under = null; this.busMode = null;
    this.moto.fuel = 6; this.moto.lights = false; this.moto.placeAt(...MOTO_POS);
    this.trailer.placeAt(...TRAILER_POS); this.dragging = false;
    this.updateHeld();
    this.toast('Llegaste a la casa de verano de tu abuelo en San Isidro del Monte.');
    setTimeout(() => this.toast('Su vieja camioneta está desarmada en la cochera. Revisa la libreta (Tab).'), 2500);
    setTimeout(() => this.toast('Afuera de la cochera está la moto del abuelo: sí arranca. Úsala para ir al pueblo por refacciones.'), 6000);
  }

  save(silent) {
    if (!this.state) return;
    const st = this.state;
    // si estás adentro del autobús, se guarda como si estuvieras afuera, junto a la puerta
    let pp = this.player.pos.toArray();
    if (this.busMode) { const w = this.bus.toWorld(-1.75, 4.05); pp = [w.x, this.world.groundAt(w.x, w.z, this.bus.pos.y + 1), w.z]; }
    const d = {
      v: 1, st: { ...st, held: st.held ? st.held.uid : null }, player: { p: pp, yaw: this.player.yaw, driving: this.driving },
      truck: this.truck.serialize(), moto: this.moto.serialize(), trailer: this.trailer.serialize(), bus: this.bus.serialize(), items: this.items.serialize(),
    };
    try {
      const idx = this.savesIndex();
      if (!idx.cur || !idx.list.some((p) => p.id === idx.cur)) this.newSlot(idx);
      localStorage.setItem(SLOT_PREFIX + idx.cur, JSON.stringify(d));
      const meta = idx.list.find((p) => p.id === idx.cur);
      Object.assign(meta, { day: Math.floor(st.minutes / 1440) + 1, money: Math.round(st.money), bus: !!st.bus?.owned, updated: Date.now() });
      this.writeSaves(idx);
      if (!silent) this.toast('Partida guardada.');
    } catch (e) { this.toast('No se pudo guardar en este navegador.'); }
  }
  // ---------- mis partidas: varias partidas guardadas, una es la actual ----------
  savesIndex() {
    let idx = null;
    try { idx = JSON.parse(localStorage.getItem(SAVES_KEY)); } catch (e) { /* nada */ }
    if (!idx || !Array.isArray(idx.list)) {
      idx = { list: [], cur: null, n: 0 };
      // la partida de antes (guardado único) se vuelve "Partida 1", sin borrar el guardado viejo
      try {
        const old = localStorage.getItem(SAVE_KEY);
        if (old) {
          const d = JSON.parse(old), id = 'p1';
          localStorage.setItem(SLOT_PREFIX + id, old);
          idx.list.push({ id, name: 'Partida 1', day: Math.floor((d.st?.minutes || 0) / 1440) + 1, money: Math.round(d.st?.money || 0), bus: !!d.st?.bus?.owned, updated: Date.now() });
          idx.cur = id; idx.n = 1;
        }
        localStorage.setItem(SAVES_KEY, JSON.stringify(idx));
      } catch (e) { /* nada */ }
    }
    return idx;
  }
  writeSaves(idx) { try { localStorage.setItem(SAVES_KEY, JSON.stringify(idx)); } catch (e) { /* nada */ } }
  newSlot(idx = this.savesIndex()) {
    idx.n = (idx.n || idx.list.length) + 1;
    const id = 'p' + Date.now().toString(36);
    idx.list.push({ id, name: 'Partida ' + idx.n, day: 1, money: 0, updated: Date.now() });
    idx.cur = id; this.writeSaves(idx);
    return id;
  }
  hasSave() { try { const idx = this.savesIndex(); return !!(idx.cur && localStorage.getItem(SLOT_PREFIX + idx.cur)); } catch (e) { return false; } }
  // pantalla de "Mis partidas" (desde el inicio o desde la pausa)
  savesMenu() {
    const idx = this.savesIndex(), esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const list = [...idx.list].sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const when = (t) => { if (!t) return ''; const d = new Date(t); return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }); };
    const rows = list.length ? list.map((p) => `<div class="pRow${p.id === idx.cur ? ' cur' : ''}" data-id="${p.id}">
        <div class="pInfo"><b class="pName">${esc(p.name)}</b>${p.id === idx.cur ? ' <span class="pTag">actual</span>' : ''}<br><small>Día ${p.day || 1} · ${fmtMoney(p.money || 0)}${p.bus ? ' · con autobús' : ''} · ${when(p.updated)}</small></div>
        <div class="pBtns"><button data-p="play" class="primary">Jugar</button><button data-p="ren">Nombre</button><button data-p="del">Borrar</button></div>
      </div>`).join('') : '<p>Todavía no tienes partidas guardadas.</p>';
    const inGame = this.started;
    this.modal('Mis partidas', `<p style="opacity:.8;margin-top:0">Cada partida se guarda por separado: empezar una nueva no borra las demás.${inGame ? ' Tu partida actual se guarda antes de cambiar.' : ''}</p><div class="pList">${rows}</div>`, [
      { label: 'Nueva partida', fn: () => { this.playSlot(null); return true; } },
      { label: 'Cerrar' },
    ]);
    $('mBody').querySelectorAll('.pRow').forEach((row) => {
      const id = row.dataset.id, p = idx.list.find((q) => q.id === id);
      row.querySelector('[data-p=play]').onclick = () => this.playSlot(id);
      row.querySelector('[data-p=ren]').onclick = () => {
        const info = row.querySelector('.pInfo');
        info.innerHTML = `<input class="pInput" maxlength="28" value="${esc(p.name)}"> <button data-p="ok" class="primary">OK</button>`;
        const inp = info.querySelector('input'); inp.focus(); inp.select();
        const ok = () => { const v = inp.value.trim(); if (v) { p.name = v; this.writeSaves(idx); } this.savesMenu(); };
        info.querySelector('[data-p=ok]').onclick = ok;
        inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ok(); };
      };
      row.querySelector('[data-p=del]').onclick = () => {
        this.modal('Borrar partida', `<p>¿Seguro que quieres borrar <b>${esc(p.name)}</b> (día ${p.day || 1}, ${fmtMoney(p.money || 0)})? No se puede recuperar.</p>`, [
          { label: 'No, regresar', fn: () => { this.savesMenu(); return true; } },
          { label: 'Sí, borrarla', fn: () => {
            idx.list = idx.list.filter((q) => q.id !== id);
            try { localStorage.removeItem(SLOT_PREFIX + id); } catch (e) { /* nada */ }
            if (idx.cur === id) { idx.cur = inGame ? null : (idx.list.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0))[0]?.id || null); }
            this.writeSaves(idx);
            if (!inGame) $('btnContinue').disabled = !this.hasSave();
            this.savesMenu(); return true;
          } },
        ]);
      };
    });
  }
  // jugar una partida (id) o empezar una nueva (null) sin borrar ninguna otra
  playSlot(id) {
    if (this.started) {
      if (id === this.savesIndex().cur) { this.closeScreens(); return; }
      this.save(true);
      const idx = this.savesIndex();
      if (id) idx.cur = id; else this.newSlot(idx);
      this.writeSaves(idx);
      // recarga limpia y entra directo a la partida elegida
      try { sessionStorage.setItem('verano_autocontinue', id ? '1' : 'new'); } catch (e) { /* nada */ }
      this.fade(() => location.reload());
      return;
    }
    const idx = this.savesIndex();
    if (id) { idx.cur = id; this.writeSaves(idx); this.closeScreens(); this.start(true); }
    else { this.newSlot(idx); this.closeScreens(); this.start(false); }
  }
  load() {
    let d;
    try { const idx = this.savesIndex(); if (!idx.cur) return false; d = JSON.parse(localStorage.getItem(SLOT_PREFIX + idx.cur)); } catch (e) { return false; }
    if (!d) return false;
    for (const it of [...this.items.all.values()]) this.items.destroy(it);
    for (const s of this.truck.host.slots) s.item = null;
    for (const s of this.bus.host.slots) s.item = null;
    this.clearCustomer();
    this.clearPax();
    this.state = { ...d.st, held: null, taller: null };
    this.state.bus = { ...this.busNewState(), ...(d.st.bus || {}) };
    this.state.homeLights = { ...HOME_LIGHTS, ...(d.st.homeLights || {}) };
    this.truck.load(d.truck);
    let heldItem = null;
    for (const o of d.items) {
      const it = this.items.create(o.id, { uid: o.uid, cond: o.cond, data: o.data });
      if (o.loc.t === 'slot') {
        const host = o.loc.host === 'bus' ? this.bus.host : o.loc.host === 'truck' ? this.truck.host : null;
        const s = host && host.slot(o.loc.slot);
        if (s && !s.item) { host.install(s, it); it.bolts = o.bolts.slice(); updateBoltVisual(it); } else this.items.placeWorld(it, this.truck.pos.x + 2, this.world.groundAt(this.truck.pos.x + 2, this.truck.pos.z), this.truck.pos.z);
      } else if (o.loc.t === 'bed') { this.items.placeBed(it, this.truck, o.loc.p[0], o.loc.p[2], o.loc.r); }
      else if (o.loc.t === 'world') { this.items.placeWorld(it, o.loc.p[0], o.loc.p[1] - it.def.size[1] / 2, o.loc.p[2], o.loc.r); }
      else if (o.loc.t === 'held') heldItem = it;
    }
    this.player.pos.fromArray(d.player.p); this.player.yaw = d.player.yaw;
    this.driving = false; this.riding = false; this.under = null; this.busMode = null;
    if (d.bus) this.bus.load(d.bus); else this.busAbandoned();
    if (d.bus && !d.bus.fv && this.state.bus.owned) {
      for (const [sid, id] of [['b_valv_puerta', 'b_valv_puerta'], ['b_fusibles', 'b_fusibles']]) { const s = this.bus.host.slot(sid); if (!s.item) { const it = this.items.create(id); this.bus.host.install(s, it); it.bolts.fill(BOLT_MAX); updateBoltVisual(it); } }
    }
    this.restorePax();
    if (d.moto) this.moto.load(d.moto); else this.moto.placeAt(...MOTO_POS);
    this.dragging = false;
    if (d.trailer) this.trailer.load(d.trailer); else this.trailer.placeAt(...TRAILER_POS);
    for (const o of d.items) if (o.loc.t === 'trailer') { const it = this.items.all.get(o.uid); if (it) this.items.placeTrailer(it, this.trailer, o.loc.p[0], o.loc.p[2], o.loc.r); }
    if (heldItem) { this.state.held = heldItem; heldItem.loc = { t: 'held' }; }
    this.updateHeld();
    // partidas de antes del gato: el primero aparece en la cochera
    const fl = this.state.flags || (this.state.flags = {});
    if (!fl.jackGiven) {
      fl.jackGiven = true;
      if (![...this.items.all.values()].some((i) => i.id === 'gato')) {
        const sp = this.world.spots.garageFloorL, it = this.items.create('gato');
        this.items.placeWorld(it, sp.x, sp.y, sp.z - 1.6, 0.3);
        setTimeout(() => this.toast('Hay un gato hidráulico nuevo en la cochera.'), 1200);
      }
    }
    if (!fl.creeperGiven) {
      fl.creeperGiven = true;
      if (![...this.items.all.values()].some((i) => i.id === 'camilla')) {
        const sp = this.world.spots.garageFloorL, it = this.items.create('camilla');
        this.items.placeWorld(it, sp.x, sp.y, sp.z - 0.3, 0.1);
        setTimeout(() => this.toast('Hay una camilla de mecánico en la cochera: cárgala con E y acuéstate en ella con clic para meterte abajo de la camioneta o del autobús.'), 2600);
      }
    }
    if (!fl.readyAll1) { fl.readyAll1 = true; this.makeAllReady(); }
    initLife(this.state); initFase4(this.state);
    this.endFishing(); this.buildTow();
    if (!fl.fase4) { fl.fase4 = true; setTimeout(() => this.toast('Nuevo: tablero de avisos en la plaza (mudanzas y pacas), grúa con Beto, lotería y raspaditos con Doña Lupe, y pesca en la presa (caña y carnada en la tienda).'), 7500); }
    if (!fl.fase3) { fl.fase3 = true; setTimeout(() => this.toast('Nuevo: ahora te ensucias (báñate en casa), cocinas en la estufa con lo del refri, llegan recibos de luz y agua cada semana y hay un temazcal en El Ocotal. Mira la pestaña Casa de la libreta.'), 5000); }
    if (!fl.fase1) { fl.fase1 = true; this.initWear(); setTimeout(() => this.toast('Nuevo: las piezas se gastan con los kilómetros, el aceite se ensucia y la camioneta se desafina. Revisa la varilla (E en la tapa del aceite) y afina con la llave en el carburador y el distribuidor.'), 3500); }
    this.toast('Partida cargada.');
    return true;
  }
  // Fase 1: las piezas viejas del abuelo vienen desafinadas; el aceite ya está usado
  initWear() {
    for (const it of this.items.all.values()) {
      if (it.def.kind === 'carb' && it.data.mix === undefined) it.data.mix = it.loc.t === 'slot' ? 2 : 1 + Math.floor(Math.random() * 3);
      if (it.def.kind === 'distribuidor' && it.data.tim === undefined) it.data.tim = it.loc.t === 'slot' ? -2 : -1 - Math.floor(Math.random() * 2);
    }
    if (this.truck.fluids.oilQ === undefined) this.truck.fluids.oilQ = 70;
    if (this.bus.fluids.oilQ === undefined) this.bus.fluids.oilQ = 90;
  }

  // afinar con la llave: mezcla del carburador o tiempo del distribuidor
  tuneMenu(id) {
    const T = this.truck, it = T.host.slot(id).item, isCarb = id === 'carb', key = isCarb ? 'mix' : 'tim';
    const show = () => {
      const run = T.eng.running;
      const v = it.data[key] || 0;
      const idle = Math.round(850 - 35 * Math.abs(tuneMix(T.host)) - 25 * Math.abs(tuneTim(T.host)) + (Math.random() - 0.5) * 60 * (Math.abs(tuneMix(T.host)) + Math.abs(tuneTim(T.host))));
      const marks = Array.from({ length: 11 }, (_, i) => (i - 5 === v ? '●' : '·')).join(' ');
      const sym = run ? tuneSymptoms(T.host).map((x) => `<li>${x}</li>`).join('') : '<li>Prende el motor para oír cómo trabaja (déjalo en neutral).</li>';
      this.modal(isCarb ? 'Afinar el carburador (tornillo de mezcla)' : 'Afinar el distribuidor (tiempo de encendido)', `<p>${isCarb ? 'Gira el tornillo de mezcla: hacia <b>Rica</b> le entra más gasolina, hacia <b>Pobre</b> menos.' : 'Gira el distribuidor: hacia <b>Adelantar</b> la chispa salta antes, hacia <b>Atrasar</b> después.'}</p>
        <p style="font-family:monospace;font-size:18px;text-align:center">${isCarb ? 'Pobre' : 'Atrasar'} &nbsp; ${marks} &nbsp; ${isCarb ? 'Rica' : 'Adelantar'}</p>
        ${run ? `<p>Ralentí: <b>${idle} rpm</b></p>` : ''}<ul>${sym}</ul><p><small>Afinado se oye parejo, gasta menos y tiene más fuerza. Con los kilómetros se vuelve a mover un poco.</small></p>`, [
        { label: isCarb ? '◀ Pobre' : '◀ Atrasar', fn: () => { it.data[key] = Math.max(-5, v - 1); this.audio.ratchet(); show(); return true; } },
        { label: isCarb ? 'Rica ▶' : 'Adelantar ▶', fn: () => { it.data[key] = Math.min(5, v + 1); this.audio.ratchet(); show(); return true; } },
        { label: 'Listo', primary: true },
      ]);
    };
    show();
  }
  // varilla del aceite y depósito del anticongelante
  checkFluid(veh, fl) {
    const F = veh.fluids, isBus = veh === this.bus, cap = fl === 'oil' ? (isBus ? 8 : 4.5) : isBus ? 10 : 6;
    if (fl === 'oil') {
      if (F.oilQ === undefined) F.oilQ = 85;
      (this.state.dip || (this.state.dip = {}))[isBus ? 'bus' : 'truck'] = Math.round(F.oilQ);
      this.modal('Varilla del aceite', `<p>${dipstick(F.oil, cap, F.oilQ)}</p><p><small>Nivel: ${F.oil.toFixed(1)} de ${cap} L. Para cambiarlo: quita el tapón del cárter${isBus ? ' / el filtro' : ''}, deja que se vacíe, pon filtro nuevo y échale aceite nuevo.</small></p>`, [{ label: 'Cerrar', primary: true }]);
    } else this.toast(`${coolLevel(F.coolant, cap)} (${F.coolant.toFixed(1)} de ${cap} L). Mantén clic con el anticongelante para echarle.`);
  }

  // solo una vez, en partidas que ya existían: autobús comprado y armado, y la camioneta armada
  makeAllReady() {
    const st = this.state, T = this.truck, B = this.bus;
    const fill = (host, map, skip = []) => {
      for (const s of host.slots) {
        if (skip.includes(s.id)) continue;
        if (!s.item) {
          // primero usa la pieza suelta que ya tenías (en la cochera, en la caja...); si no hay, una nueva
          let it = [...this.items.all.values()].find((i) => i.loc.t === 'world' && i.def.kind === s.kind && (i.cond ?? 100) >= 50);
          if (!it) it = this.items.create(map[s.kind] || s.kind);
          host.install(s, it);
        }
        s.item.bolts.fill(BOLT_MAX); updateBoltVisual(s.item);
        if (s.item.id === 'bateria') s.item.data.charge = 100;
      }
    };
    // camioneta
    fill(T.host, { susp: 'susp_serie' }, ['tanque', 'faros']);
    if (T.frontOff) T.setFront(false);
    T.blocks = [false, false, false, false]; T._snap = true;
    Object.assign(T.fluids, { oil: 4.5, coolant: 6, fuel: 60, wrong: 0 });
    Object.assign(T.eng, { gasket: 100, block: 100, seized: false, temp: 22 });
    // autobús
    const bs = st.bus;
    if (!bs.owned) {
      bs.owned = true; bs.nextCall = st.minutes + 30;
      const S = this.world.spots.busShed; B.placeAt(S.x, S.z, Math.PI);
    }
    st.busGift1 = true; st.busGift2 = true;
    fill(B.host, { b_susp: 'b_susp_serie' });
    B.blocks = [false, false, false, false]; B._snap = true; B.jackCorner = -1;
    Object.assign(B.fluids, { oil: BUS_OIL, coolant: BUS_COOL, fuel: BUS_TANK, wrong: 0 });
    Object.assign(B.eng, { block: 100, seized: false });
    B.locked = false; B.host.hoodOpen = false; B.host.frontOpen = false;
    // si el gato estaba puesto en alguno, queda en el piso
    for (const it of this.items.all.values()) if (it.id === 'gato' && it.data.on) { it.data.on = false; it.data.h = 0; }
    T.jackCorner = -1; T.jackH = 0; B.jackH = 0;
    this.save(true);
    setTimeout(() => this.toast('🎁 Actualización: tu camioneta ya está armada y el autobús es tuyo, armado y con todo lleno, en el tejabán.'), 1800);
  }

  // ------------------------------------------------------------------ input
  setupInput() {
    const I = this.input;
    const map = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'run', ShiftRight: 'run', KeyC: 'crouch', KeyQ: 'key', KeyJ: 'horn' };
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab') { e.preventDefault(); if (this.started) this.toggleScreen('notes'); return; }
      if (!this.started) return;
      if (e.code === 'KeyM') { this.toggleScreen('mapScr'); return; }
      if (e.code === 'Escape' || e.code === 'KeyP') { if (this.openScreen) this.closeScreens(); else this.pause(); return; }
      if (e.code === 'KeyN' && this.openScreen === 'phoneScr') { this.closeScreens(); return; }
      if (this.openScreen || this.paused) return;
      if (map[e.code]) I[map[e.code]] = true;
      if (e.code === 'Space') { e.preventDefault(); if (this.riding) I.jump = true; else if (this.busMode === 'drive') { this.bus.handbrake = !this.bus.handbrake; this.audio.click(); } else if (this.driving) { this.truck.handbrake = !this.truck.handbrake; this.audio.click(); } else I.jump = true; }
      if (e.repeat) return;
      if (e.code === 'KeyE') this.interact();
      if (e.code === 'KeyG') this.drop();
      if (e.code === 'Digit1') this.equip('hands');
      if (e.code === 'Digit2') this.equip('wrench');
      if (e.code === 'Digit3') this.equip('axe');
      if (e.code === 'KeyN') this.openPhone();
      if (this.busMode === 'drive') {
        const B = this.bus;
        if (e.code === 'KeyK') { B.ignition = !B.ignition; this.audio.click(); if (!B.ignition && B.eng.running) B.eng.running = false; }
        if (e.code === 'KeyL') { B.lights = !B.lights; this.audio.click(); }
        if (e.code === 'KeyR') { B.shiftUp(); this.audio.click(); }
        if (e.code === 'KeyF') { B.shiftDown(); this.audio.click(); }
        if (e.code === 'KeyX') this.busDoors();
        if (e.code === 'KeyV') this.busAC();
        if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.busSetTemp(-1);
        if (e.code === 'Equal' || e.code === 'NumpadAdd') this.busSetTemp(1);
        if (e.code === 'KeyB') this.busFan();
      }
      if (this.riding) {
        if (e.code === 'KeyL') this.motoLights();
        if (e.code === 'KeyK') this.motoEngine();
        if (e.code === 'KeyR') this.motoReverse();
      }
      if (this.driving) {
        if (e.code === 'KeyK') { this.truck.ignition = !this.truck.ignition; this.audio.click(); if (!this.truck.ignition && this.truck.eng.running) this.truck.eng.running = false; }
        if (e.code === 'KeyL') { this.truck.lights = !this.truck.lights; this.audio.click(); }
        if (e.code === 'KeyR') this.truck.shiftUp();
        if (e.code === 'KeyF') this.truck.shiftDown();
        if (e.code === 'KeyH') { this.truck.eng.choke = !this.truck.eng.choke; this.audio.click(); }
      }
    });
    addEventListener('keyup', (e) => { if (map[e.code]) I[map[e.code]] = false; if (e.code === 'Space') I.jump = false; });
    addEventListener('blur', () => { for (const k in I) I[k] = false; });
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.started) return;
      if (this.openScreen) return;
      if (this.paused) { this.resume(); this.lock(); return; }
      if (!this.locked && !this.fallbackLook) { this.lock(); return; }
      if (e.button === 0) { I.lmb = true; this.useLeft(); }
      if (e.button === 2) { I.rmb = true; this.useRight(); }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) I.lmb = false; if (e.button === 2) I.rmb = false; });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { if (!this.started || this.paused || this.openScreen) return; if (e.deltaY < 0) this.useLeft(true); else this.useRight(true); }, { passive: true });
    addEventListener('mousemove', (e) => {
      if (!this.started || this.paused || this.openScreen) return;
      if (!this.locked && !this.fallbackLook) return;
      const s = 0.0022;
      this.player.yaw -= e.movementX * s;
      this.player.pitch = clamp(this.player.pitch - e.movementY * s, -1.5, 1.5);
    });
    document.addEventListener('pointerlockerror', () => { this.fallbackLook = true; });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked && this.started && !this.openScreen && !this.paused && !this.fallbackLook) this.pause();
    });
  }
  lock() {
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { if (!this.locked) this.fallbackLook = true; });
    } catch (e) { this.fallbackLook = true; }
    this.audio.init();
  }
  pause() { this.paused = true; $('pause').hidden = false; $('hud').classList.add('dim'); }
  resume() { this.paused = false; $('pause').hidden = true; $('hud').classList.remove('dim'); this.clock.getDelta(); }
  toggleScreen(id) { if (this.openScreen === id) this.closeScreens(); else { this.closeScreens(); this.openScreen = id; $(id).hidden = false; if (id === 'notes') this.renderNotes(); if (id === 'mapScr') this.drawMap(); document.exitPointerLock?.(); } }
  closeScreens() { for (const id of ['notes', 'mapScr', 'modal', 'phoneScr']) $(id).hidden = true; this.openScreen = null; this.phoneApp = null; for (const k in this.input) this.input[k] = false; this.clock.getDelta(); if (this.started && !this.paused) this.lock(); }

  modal(title, html, buttons) {
    this.closeScreens();
    this.openScreen = 'modal';
    document.exitPointerLock?.();
    $('modal').hidden = false;
    $('mTitle').textContent = title;
    $('mBody').innerHTML = html;
    const b = $('mBtns'); b.innerHTML = '';
    for (const bt of buttons) {
      const el = document.createElement('button');
      el.textContent = bt.label;
      if (bt.primary) el.className = 'primary';
      if (bt.disabled) el.disabled = true;
      el.onclick = () => { const keep = bt.fn && bt.fn(); if (!keep) this.closeScreens(); };
      b.appendChild(el);
    }
  }

  // atropellaste una vaca o un burro: el animal se queda tirado y el dueño te cobra
  onAnimalHit(a, speed) {
    if (speed < 3.5 || !this.animals.hit(a, speed)) return;
    this.audio.animal(a.kind, 0.4);
    const fine = Math.round((a.kind === 'cow' ? 450 : 300) * Math.min(2, 0.6 + speed / 12) / 10) * 10;
    const st = this.state, paid = Math.min(fine, Math.max(0, st.money));
    st.money -= paid;
    const who = a.ranch?.name || 'un rancho';
    this.toast(`¡Le pegaste a ${a.kind === 'cow' ? 'una vaca' : 'un burro'} de ${who}! El dueño te cobra ${fmtMoney(fine)}${paid < fine ? ' (le diste lo que traías)' : ''}. El animal quedó adolorido, pero se va a levantar.`);
  }
  // aviso que no se repite antes de "every" segundos
  warnOnce(k, msg, every = 10) {
    const t = performance.now() / 1000, w = this._wo || (this._wo = {});
    if (w[k] && t - w[k] < every) return;
    w[k] = t; this.toast(msg);
  }
  toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('toasts').appendChild(el);
    while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => el.remove(), 5000);
  }

  equip(t) {
    const st = this.state;
    if (t === 'wrench' && !st.tools.wrench) { this.toast('No tienes llave. Hay una caja de herramientas en la cochera.'); return; }
    if (t === 'axe' && !st.tools.axe) { this.toast('No tienes hacha. Tu abuelo dejaba una junto a la leña.'); return; }
    st.equip = st.equip === t ? 'hands' : t;
    this.audio.click();
  }

  get hasKeys() { return this.state?.hasKeys; }

  // ------------------------------------------------------------------ picking
  visibleChain(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
  hostOf(item) {
    if (item.loc.t !== 'slot') return null;
    if (item.loc.host === 'truck') return this.truck.host;
    if (item.loc.host === 'bus') return this.state?.bus?.owned ? this.bus.host : null;
    if (item.loc.host === 'customer' && this.customer) return this.customer.host;
    return null;
  }
  slotOf(item) { const h = this.hostOf(item); return h ? h.slot(item.loc.slot) : null; }

  pick() {
    const cam = this.camera, P = cam.getWorldPosition(this.tmpV).clone();
    this.raycaster.setFromCamera({ x: 0, y: 0 }, cam);
    this.raycaster.far = 2.8;
    const cand = [];
    const near = (o, r) => { const p = o.getWorldPosition(new THREE.Vector3()); return p.distanceToSquared(P) < r * r; };
    for (const m of this.world.hits) if (m.position.distanceToSquared(P) < 49) cand.push(m);
    for (const m of this.jobHits) if (m.position.distanceToSquared(P) < 49) cand.push(m);
    if (this.moto.pos.distanceTo(P) < 5) for (const m of this.moto.hits) cand.push(m);
    if (this.trailer.pos.distanceTo(P) < 6) for (const m of this.trailer.hits) cand.push(m);
    const tNear = this.truck.pos.distanceTo(P) < 9;
    if (tNear) for (const m of this.truck.hits) cand.push(m);
    if (this.customer) for (const m of this.customer.hits) cand.push(m);
    if (this.towCar && this.towCar.root.position.distanceTo(P) < 9) for (const m of this.towCar.hits) cand.push(m);
    if (this.state.bus?.owned && this.bus.pos.distanceTo(P) < 15) for (const m of this.bus.hits) cand.push(m);
    for (const it of this.items.near(P.x, P.z, 5)) cand.push(it.mesh);
    for (const n of this.npcs.list) if (n.g.visible && n.g.position.distanceToSquared(P) < 16) cand.push(n.g);
    let hits = this.raycaster.intersectObjects(cand, true);
    const st = this.state, wrench = st.equip === 'wrench' && !st.held;
    // con la llave en la mano, un tornillo justo detrás de otra pieza gana (no hay que apuntar perfecto)
    if (wrench) hits = hits.map((h) => ({ h, k: h.distance - (h.object.userData.bolt !== undefined ? 0.3 : 0) })).sort((a, b) => a.k - b.k).map((o) => o.h);
    let lowHit = null, underBlocked = false;
    for (const h of hits) {
      const o = h.object;
      if (!this.visibleChain(o)) continue;
      const ud = o.userData;
      if (this.riding) continue;
      if (ud.bolt !== undefined) {
        if (!wrench) continue;
        const it = ud.item, host = this.hostOf(it);
        if (!host) continue;
        const s = host.slot(it.loc.slot);
        if ((s.bay && !host.hoodOpen) || (s.fbay && !host.frontOpen)) continue;
        if (host === this.truck.host && UNDER.includes(s.id) && !this.reachUnder()) { underBlocked = true; continue; }
        return { kind: 'bolt', item: it, bolt: ud.bolt, host, slot: s, point: h.point, dist: h.distance };
      }
      if (ud.item) {
        const it = ud.item;
        if (it.loc.t === 'held') continue;
        if (it.loc.t === 'slot') {
          const host = this.hostOf(it); if (!host) continue;
          const s = host.slot(it.loc.slot);
          if ((s.bay && !host.hoodOpen) || (s.fbay && !host.frontOpen)) continue;
          if (host === this.truck.host && UNDER.includes(s.id) && !this.reachUnder()) { underBlocked = true; continue; }
          return { kind: 'part', item: it, host, slot: s, point: h.point, dist: h.distance };
        }
        return { kind: 'item', item: it, point: h.point, dist: h.distance };
      }
      if (ud.hit) {
        const k = ud.hit.key;
        if (k.startsWith('bus')) {
          if (ud.hit.low) { if (!lowHit && !this.busMode) lowHit = { kind: 'hit', hit: ud.hit, obj: o, point: h.point, dist: h.distance }; continue; }
          if (!this.busHitOk(k)) continue;
          return { kind: 'hit', hit: ud.hit, obj: o, point: h.point, dist: h.distance };
        }
        if (this.busMode === 'drive') continue;
        if (ud.hit.passive) { if (st.held) return { kind: 'hit', hit: ud.hit, obj: o, point: h.point, dist: h.distance }; continue; }
        // zonas grandes (poner/quitar el frente): solo si no hay una pieza o tornillo detrás
        if (ud.hit.low) { if (!lowHit) lowHit = { kind: 'hit', hit: ud.hit, obj: o, point: h.point, dist: h.distance }; continue; }
        if ((k === 'oilcap' && !(this.truck.host.has('tapa') && this.truck.host.hoodOpen)) || (k === 'coolcap' && !(this.truck.host.has('radiador') && this.truck.host.hoodOpen))) continue;
        if (k === 'choke' && !this.driving) continue;
        if (this.driving && k !== 'choke') continue;
        return { kind: 'hit', hit: ud.hit, obj: o, point: h.point, dist: h.distance };
      }
      if (ud.npcRoot) {
        if (this.inVehicle) continue;
        return { kind: 'npc', npc: this.npcs.list.find((n) => n.g === ud.npcRoot), point: h.point, dist: h.distance };
      }
    }
    if (lowHit && !this.driving && !this.riding && this.busMode !== 'drive') return lowHit;
    if (underBlocked) return { kind: 'under', point: null, dist: 3 };
    return { kind: 'none', point: null, dist: 3 };
  }

  // slot targeting while holding a part
  slotTarget(item) {
    const def = item.def;
    const hosts = [this.truck.host];
    if (this.customer) hosts.push(this.customer.host);
    if (this.state.bus?.owned && this.bus.pos.distanceTo(this.player.pos) < 13) hosts.push(this.bus.host);
    const ray = this.raycaster.ray;
    let best = null, bd = 1e9;
    for (const h of hosts) {
      for (const s of h.freeFor(def)) {
        if ((s.bay && !h.hoodOpen) || (s.fbay && !h.frontOpen)) continue;
        const parent = s.parentObj || h.root;
        const p = new THREE.Vector3(...s.pos);
        if (s.wheel !== undefined) p.y = def.radius || 0.38;
        parent.localToWorld(p);
        const t = p.clone().sub(ray.origin).dot(ray.direction);
        if (t < 0 || t > 3.2) continue;
        const d = ray.distanceToPoint(p);
        const lim = Math.max(0.18, Math.max(...def.size) * 0.45);
        if (d < lim && d < bd) { bd = d; best = { host: h, slot: s, parent, p }; }
      }
    }
    return best;
  }

  showGhost(t, item) {
    if (!t) { if (this.ghost) { this.ghost.removeFromParent(); this.ghost = null; } return; }
    const g = ghostFor(item.id);
    if (this.ghost !== g) { if (this.ghost) this.ghost.removeFromParent(); this.ghost = g; }
    t.parent.add(g);
    g.position.set(...t.slot.pos);
    if (t.slot.wheel !== undefined) g.position.y = item.def.radius || 0.38;
    g.rotation.order = 'YXZ';
    g.rotation.set(...(t.slot.rot || [0, 0, 0]));
  }

  // ------------------------------------------------------------------ interaction
  interact() {
    const st = this.state, tg = this.target;
    if (this.riding) { this.dismountMoto(); return; }
    // acostado en la camilla: no puedes subirte a nada ni cargar la camilla en la que estás
    if (this.under && tg && (tg.kind === 'hit' || (tg.kind === 'item' && tg.item === this.under.item))) return;
    if (this.busMode === 'drive') {
      if (tg && tg.kind === 'hit' && (tg.hit.key === 'busdoorbtn' || tg.hit.key === 'busac')) { this.busHit(tg.hit); return; }
      this.busStand(); return;
    }
    if (this.driving) {
      if (tg && tg.kind === 'hit' && tg.hit.key === 'choke') { this.truck.eng.choke = !this.truck.eng.choke; this.audio.click(); return; }
      this.exitTruck(); return;
    }
    if (this.dragging) { this.releaseTrailer(); return; }
    if (!tg || tg.kind === 'none') { if (st.held) this.drop(); return; }
    if (tg.kind === 'item') {
      if (st.held) { this.drop(); return; }
      const it = tg.item;
      if (it.id === 'llaves') { st.hasKeys = true; this.items.destroy(it); this.toast('Tomaste las llaves de la camioneta.'); this.audio.click(); return; }
      if (it.id === 'gato' && it.data.on) { this.jackMenu(it); return; }
      if (it.id === 'hacha') { st.tools.axe = true; st.equip = 'axe'; this.items.destroy(it); this.toast('Tomaste el hacha (tecla 3).'); return; }
      this.hold(it);
      return;
    }
    if (tg.kind === 'part') {
      if (st.held) { this.toast('Tienes las manos ocupadas.'); return; }
      const { host, slot, item } = tg;
      if (host === this.truck.host && (slot.id === 'carb' || slot.id === 'distribuidor') && host.secure(slot) && st.equip === 'wrench') { this.tuneMenu(slot.id); return; }
      const deps = host.dependents(slot);
      if (deps.length) { this.toast('Primero quita: ' + deps.map((d) => d.item.def.name).join(', ')); return; }
      if (item.bolts.some((b) => b > 0)) { this.toast('Está atornillada. Afloja todos los tornillos con la llave (2).'); return; }
      if (host === this.truck.host && slot.wheel !== undefined && !this.truck.supported(slot.wheel)) { this.toast('Levanta esa esquina con el gato antes de quitar la llanta.'); return; }
      if (host === this.bus.host && slot.wheel !== undefined && !this.bus.supported(slot.wheel)) { this.toast('Pon el bloque o levanta esa esquina del autobús con el gato antes de quitar la llanta.'); return; }
      host.remove(slot);
      this.hold(item);
      return;
    }
    if (tg.kind === 'npc') { const n = tg.npc; this.toast((n?.name ? n.name + ': ' : '') + this.npcs.line()); return; }
    if (tg.kind === 'hit') this.useHit(tg.hit, tg);
  }

  hold(it) {
    const st = this.state;
    it.mesh.removeFromParent();
    it.loc = { t: 'held' };
    st.held = it;
    this.updateHeld();
    this.audio.click();
  }
  updateHeld() {
    const st = this.state;
    this.heldHolder.clear();
    if (st && st.held) {
      const it = st.held;
      const m = it.mesh;
      const sz = Math.max(...it.def.size);
      const sc = clamp(0.38 / sz, 0.25, 1.2);
      m.position.set(0, 0, 0); m.rotation.set(0.2, -0.5, 0); m.scale.setScalar(sc);
      this.heldHolder.add(m);
      updateBoltVisual(it);
      $('held').textContent = it.def.name + this.itemExtra(it) + (itemKg(it) >= 1 ? ` · ${Math.round(itemKg(it))} kg` : '');
    } else $('held').textContent = '';
  }
  itemExtra(it) {
    if (it.def.kind === 'fluid') return it.def.fluid === 'fuel' ? (it.data.l > 0.05 ? ` · ${it.data.l.toFixed(1)} L de ${this.fuelName(it.data.ft || 'gas')}` : ' · vacío') : ` · ${it.data.l.toFixed(1)} L`;
    if (it.id === 'bateria') return ` · carga ${Math.round(it.data.charge)}%`;
    if (it.id === 'paquete') return ` · para ${it.data.destName}`;
    if (it.data.flete) return ` · para ${it.data.dest}${it.cond < 99 ? ' · ' + Math.round(it.cond) + '%' : ''}`;
    if (it.id === 'pez') return ` · ${it.data.sp} · ${fmtMoney(it.data.price)}`;
    if (it.id === 'caja') return ` · ${it.data.contents.length} artículos`;
    if (it.cond < 50) return ' · gastada';
    return '';
  }

  cargoKg(t) { let s = 0; for (const it of this.items.all.values()) if (it.loc.t === t) s += itemKg(it); return s; }
  cargoChip(kg, max) { return kg > 0.5 ? `<i class="${kg > max * 0.8 ? 'amb' : ''}">CARGA ${Math.round(kg)}/${max} kg</i>` : ''; }
  fitsCargo(it, t) {
    const max = t === 'trailer' ? TRAILER_MAX : BED_MAX, now = this.cargoKg(t), kg = itemKg(it);
    if (now + kg <= max) return true;
    this.toast(`${t === 'trailer' ? 'El remolque' : 'La caja de la camioneta'} ya no aguanta eso: lleva ${Math.round(now)} kg de ${max} kg y esto pesa ${Math.round(kg)} kg.`);
    return false;
  }

  drop() {
    const st = this.state, it = st.held;
    if (!it) return;
    if (this.busMode) { this.toast('No dejes cosas tiradas adentro del autobús. Bájate para soltarlo.'); return; }
    const cam = this.camera;
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
    const tg = this.target;
    const d = tg && tg.point ? Math.min(tg.dist, 1.8) : 1.4;
    const p = origin.clone().addScaledVector(dir, d);
    // caja del remolque
    const Tr = this.trailer, tl = Tr.toLocal(p.x, p.z);
    if (Math.abs(tl.x) < TBED.x && tl.z > TBED.z0 && tl.z < TBED.z1 && p.y > Tr.pos.y + 0.25 && p.y < Tr.pos.y + 1.6 && !this.inVehicle) {
      if (!this.fitsCargo(it, 'trailer')) return;
      this.items.placeTrailer(it, Tr, tl.x, tl.z, Math.random() * 0.4);
      st.held = null; this._loadT = 0; this.updateHeld(); this.audio.thud(0.2);
      return;
    }
    // truck bed
    const T = this.truck;
    const l = T.toLocal(p.x, p.z);
    if (Math.abs(l.x) < 0.78 && l.z < -0.45 && l.z > -2.4 && p.y > T.pos.y + 0.6 && !this.driving) {
      if (!this.fitsCargo(it, 'bed')) return;
      this.items.placeBed(it, T, l.x, l.z, Math.random() * 0.4);
      st.held = null; this._loadT = 0; this.updateHeld(); this.audio.thud(0.2);
      return;
    }
    let x = p.x, z = p.z;
    // keep out of walls: if blocked, drop at feet
    const out = [];
    this.world.boxes.query(x, z, 0.3, out);
    if (out.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 > p.y - 0.5 && b.y0 < p.y)) {
      const fd = new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
      x = this.player.pos.x + fd.x * 0.5; z = this.player.pos.z + fd.z * 0.5;
    }
    // no soltar cosas adentro del autobús (desde afuera)
    const bl = this.bus.toLocal(x, z);
    if (Math.abs(bl.x) < 1.35 && Math.abs(bl.z) < 5.1) {
      const fd = new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
      x = this.player.pos.x + fd.x * 0.4; z = this.player.pos.z + fd.z * 0.4;
    }
    let y = this.world.groundAt(x, z, p.y + 0.15, true);
    let ry = this.player.yaw;
    // snap rules
    const S = this.world.spots;
    if (it.id === 'tronco' && Math.hypot(x - S.chop.x, z - S.chop.z) < 1.0) { x = S.chop.x; z = S.chop.z; y = S.chop.y; it.data.onBlock = true; ry = 0; }
    else it.data.onBlock = false;
    if (it.id === 'bateria' && Math.hypot(x - S.charger.x, z - S.charger.z) < 0.7) { x = S.charger.x; z = S.charger.z; y = S.charger.y; this.toast('Batería conectada al cargador.'); }
    this.items.placeWorld(it, x, y, z, ry);
    st.held = null;
    this.updateHeld();
    this.audio.thud(0.15);
    if (it.id === 'paquete') this.checkDelivery(it);
    if (it.data.flete) this.checkFlete(it);
    if (it.data.paca) this.checkPaca(it);
  }

  useLeft(wheel = false) {
    const st = this.state, tg = this.target;
    if (this.inVehicle) return;
    if (tg && tg.kind === 'bolt') { this.turnBolt(tg, +1); return; }
    if (wheel) return;
    const it = st.held;
    // Acción sobre la camilla: acostarte en ella, esté donde esté
    if (!it && tg && tg.kind === 'item' && tg.item.id === 'camilla') { this.enterUnder(tg.item); return; }
    if (it) {
      const t = this.slotTarget(it);
      if (t) { this.installPart(it, t); return; }
      const k = it.def.kind;
      if (k === 'food' || k === 'drink') { this.consume(it); return; }
      if (k === 'cana') { this.useRod(); return; }
      if (k === 'carnada') { st.bait += it.def.uses || 8; this.items.destroy(it); st.held = null; this.updateHeld(); this.toast(`Guardaste la carnada: tienes ${st.bait}.`); return; }
      if (k === 'ingr') { if (it.def.raw) this.consume(it); else this.toast('Así crudo no. Guárdalo en el refri de tu casa y cocínalo en la estufa.'); return; }
      if (k === 'caja') { this.openBox(it); return; }
      if (k === 'gato') { this.placeJack(it); return; }
      const nearBus = this.state.bus?.owned && (this.busMode === 'walk' || this.bus.pos.distanceTo(this.player.pos) < 7);
      if (k === 'b_kit' && nearBus) { this.bus.setLux(true); this.items.destroy(it); st.held = null; this.updateHeld(); this.audio.thud(0.4); this.toast('Instalaste los asientos de lujo. Los pasajeros pagan 15% más.'); return; }
      if (k === 'pintura' && nearBus && (this.busMode || this.bus.pos.distanceTo(this.player.pos) < this.truck.pos.distanceTo(this.player.pos))) { this.bus.setPaint(it.def.color); this.items.destroy(it); st.held = null; this.updateHeld(); this.toast('Pintaste el autobús. ¡Se ve de agencia!'); return; }
      if (k === 'pintura' && this.truck.pos.distanceTo(this.player.pos) < 4) { this.truck.setPaint(it.def.color); this.items.destroy(it); st.held = null; this.updateHeld(); this.toast('Pintaste la camioneta. ¡Quedó como nueva!'); return; }
      return;
    }
    if (st.equip === 'axe' && tg && tg.kind === 'item' && tg.item.id === 'tronco') { this.chop(tg.item); return; }
    if (st.equip === 'axe') this.swing = 1;
  }
  useRight(wheel = false) {
    const tg = this.target;
    if (this.inVehicle) return;
    if (tg && tg.kind === 'bolt') this.turnBolt(tg, -1);
  }

  turnBolt(tg, dir) {
    const it = tg.item;
    const v = it.bolts[tg.bolt];
    const nv = clamp(v + dir, 0, BOLT_MAX);
    if (nv === v) return;
    it.bolts[tg.bolt] = nv;
    updateBoltVisual(it);
    this.audio.ratchet();
    this.swing = 0.4;
    if (dir > 0 && tg.host.secure(tg.slot)) { this.toast(it.def.name + ' asegurada.'); this.audio.blip(900, 0.08, 'triangle', 0.15); }
  }

  installPart(it, t) {
    const miss = t.host.missingReq(t.slot);
    if (miss.length) { this.toast('Antes necesitas instalar: ' + miss.map((id) => this.slotLabel(id)).join(', ')); return; }
    if (t.host === this.truck.host && t.slot.wheel !== undefined && !this.truck.supported(t.slot.wheel)) { this.toast('Levanta esa esquina con el gato para poder poner la llanta.'); return; }
    if (t.host === this.bus.host && t.slot.wheel !== undefined && !this.bus.supported(t.slot.wheel)) { this.toast('Pon el bloque o levanta esa esquina del autobús con el gato para poder poner la llanta.'); return; }
    if (t.host === this.truck.host && UNDER.includes(t.slot.id) && !this.reachUnder()) { this.toast('Métete abajo con la camilla (o levanta el frente con el gato) para alcanzar abajo del motor.'); return; }
    this.state.held = null;
    this.updateHeld();
    it.mesh.scale.setScalar(1);
    t.host.install(t.slot, it);
    updateBoltVisual(it);
    this.audio.thud(0.25);
    if (it.bolts.length) this.toast('Pieza colocada. Apriétala con la llave (2): clic o rueda sobre cada tornillo.');
  }
  slotLabel(id) {
    const s = this.truck.host.slot(id) || this.customer?.host.slot(id);
    const names = { b_empaque: 'empaque de culata', b_culata: 'culata', b_radiador: 'radiador', b_alternador: 'alternador', b_compresor: 'compresor del clima', empaque: 'empaque de culata', culata: 'culata', bujia1: 'bujía 1', bujia2: 'bujía 2', bujia3: 'bujía 3', bujia4: 'bujía 4', distribuidor: 'distribuidor', radiador: 'radiador', bomba_agua: 'bomba de agua', alternador: 'alternador', admision: 'múltiple de admisión', carb: 'carburador', escape_mult: 'múltiple de escape' };
    return names[id] || id;
  }

  consume(it) {
    const n = this.state.needs, d = it.def;
    const x = it.id === 'lonche' ? it.data : {}, food = x.food ?? (d.kind === 'ingr' ? d.raw : d.food);
    if (food) n.hunger = Math.min(100, n.hunger + food);
    if (x.drink ?? d.drink) n.thirst = Math.min(100, n.thirst + (x.drink ?? d.drink));
    if (x.energy ?? d.sleep) n.energy = Math.min(100, n.energy + (x.energy ?? d.sleep));
    if (x.health) n.health = Math.min(100, n.health + x.health);
    this.items.destroy(it); this.state.held = null; this.updateHeld();
    this.toast(x.dish ? `Te comiste tu lonche: ${x.dish}. ¡Sabe a casa!` : d.kind === 'ingr' ? `Te comiste ${d.name.toLowerCase()} así nomás. Mejor cocínalo en la estufa.` : d.kind === 'food' ? 'Mmm, qué rico.' : 'Ahh, refrescante.');
  }

  openBox(box) {
    const contents = box.data.contents || [];
    const p = this.items.worldPos(box).clone();
    let x, z, y;
    if (box.loc.t === 'held') {
      const f = new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
      x = this.player.pos.x + f.x * 1.0; z = this.player.pos.z + f.z * 1.0;
    } else { x = p.x; z = p.z; }
    this.items.destroy(box);
    if (this.state.held === box) { this.state.held = null; this.updateHeld(); }
    contents.forEach((c, i) => {
      const it = this.items.create(c.id, { data: c.data });
      const a = (i / Math.max(1, contents.length)) * Math.PI * 2, r = contents.length > 1 ? 0.5 : 0;
      const xx = x + Math.cos(a) * r, zz = z + Math.sin(a) * r;
      y = this.world.groundAt(xx, zz, this.player.pos.y + 1.2, true);
      this.items.placeWorld(it, xx, y, zz, a);
    });
    this.toast('Abriste la caja: ' + contents.map((c) => DEFS[c.id].name).join(', '));
  }

  chop(log) {
    if (!log.data.onBlock) { this.toast('Pon el tronco sobre el tocón para partirlo.'); return; }
    this.swing = 1;
    this.audio.thud(0.6);
    log.data.hits = (log.data.hits || 0) + 1;
    this.state.needs.energy -= 0.6;
    this.state.needs.hygiene = Math.max(0, this.state.needs.hygiene - 1.2);
    if (log.data.hits >= 3) {
      const p = this.items.worldPos(log).clone();
      this.items.destroy(log);
      const it = this.items.create('lena');
      const S = this.world.spots;
      const x = p.x + 0.9 + Math.random() * 0.4, z = p.z + (Math.random() - 0.5) * 0.8;
      this.items.placeWorld(it, x, this.world.groundAt(x, z), z, Math.random());
      this.toast('Partiste el tronco: un atado de leña listo.');
    }
  }

  useHit(hit, tg) {
    const st = this.state, S = this.world.spots, T = this.truck;
    const k = hit.key;
    if (this.busHit(hit)) return;
    switch (k) {
      case 'moto': this.mountMoto(); return;
      case 'trailer': {
        const Tr = this.trailer;
        if (Tr.hitch === 'moto') { Tr.hitch = null; this.audio.click(); this.toast('Desenganchaste el remolque.'); return; }
        if (st.held) { this.toast('Suelta lo que traes primero (G).'); return; }
        Tr.hitch = 'hand'; this.dragging = true; this.audio.click();
        this.toast(this.touch && this.touch.enabled ? 'Jalando el remolque. Llévalo atrás de la moto y toca Usar para engancharlo.' : 'Jalando el remolque. Llévalo atrás de la moto y presiona E para engancharlo.');
        return;
      }
      case 'switch': {
        const L = st.homeLights || (st.homeLights = { ...HOME_LIGHTS }), key = hit.data.light;
        L[key] = !L[key];
        if (!luzOn(st)) this.toast('No prende: te cortaron la luz. Paga el recibo en Abarrotes La Esperanza.');
        this.audio.click();
        return;
      }
      case 'door':
        if (st.held) { this.toast('Suelta lo que traes primero (G).'); return; }
        this.enterTruck(); return;
      case 'front': {
        if (this.driving) return;
        if (st.held) { this.toast('Suelta lo que traes primero (G).'); return; }
        if (st.equip !== 'wrench') { this.toast(T.frontOff ? 'Necesitas la llave para atornillar el frente.' : 'Necesitas la llave para desatornillar el frente.'); return; }
        const off = !T.frontOff;
        this.fade(() => {
          T.setFront(off);
          this.addMinutes(20);
          this.audio.thud(0.5);
          this.toast(off ? 'Quitaste el frente: cofre, salpicaderas, parrilla y faros. El motor quedó a la vista.' : 'Pusiste el frente otra vez.');
        });
        return;
      }
      case 'hood': {
        const host = hit.car ? hit.car.host : T.host;
        host.hoodOpen = !host.hoodOpen; this.audio.thud(0.3); return;
      }
      case 'block': {
        const i = hit.data.i;
        if (T.wheelR(i) === 0) { this.toast('Primero instala y aprieta la llanta de esa esquina.'); return; }
        T.blocks[i] = false; T._snap = false; this.audio.thud(0.4); this.toast('Quitaste el bloque.'); return;
      }
      case 'fuelcap': this.drainTankMenu('truck'); return;
      case 'oilcap': this.checkFluid(T, 'oil'); return;
      case 'coolcap': this.checkFluid(T, 'coolant'); return;
      case 'bed': this.drop(); return;
      case 'sleep': this.sleep(); return;
      case 'logpile': {
        if (st.held) { this.toast('Tienes las manos ocupadas.'); return; }
        if (st.logs <= 0) { this.toast('Ya no hay troncos. Mañana traen más.'); return; }
        st.logs--;
        const it = this.items.create('tronco');
        this.hold(it);
        this.toast(`Tomaste un tronco (${st.logs} quedan). Ponlo sobre el tocón.`);
        return;
      }
      case 'toolbox':
        if (!st.tools.wrench) { st.tools.wrench = true; st.equip = 'wrench'; this.toast('Tomaste el juego de llaves (tecla 2). Rueda o clic: apretar · clic derecho: aflojar.'); }
        else this.toast('Ya tienes la llave. Tecla 2 para usarla.');
        return;
      case 'charger': {
        const b = [...this.items.near(S.charger.x, S.charger.z, 0.6, (i) => i.id === 'bateria' && i.loc.t === 'world')][0];
        this.toast(!luzOn(st) ? 'Sin luz el cargador no sirve: te la cortaron por falta de pago.' : b ? `Batería cargando: ${Math.round(b.data.charge)}%` : 'Pon una batería junto al cargador para cargarla.');
        return;
      }
      case 'manual': this.closeScreens(); this.notesTab = 'manual'; this.toggleScreen('notes'); return;
      case 'dresser':
        if (!st.flags.keys) { st.flags.keys = true; const it = this.items.create('llaves'); this.items.placeWorld(it, S.dresserTop.x, S.dresserTop.y, S.dresserTop.z); this.toast('Entre la ropa vieja encontraste unas llaves.'); }
        else this.toast('Sólo hay ropa vieja de tu abuelo.');
        return;
      case 'fridge': fridge(this); return;
      case 'stove': stove(this); return;
      case 'temazcal': temazcal(this); return;
      case 'board': this.board(); return;
      case 'towcar': this.towHook(); return;
      case 'shower': if (st.held) { this.toast('Suelta lo que traes primero (G).'); return; } shower(this); return;
      case 'toilet': toilet(this); return;
      case 'phone': this.openPhone(); return;
      case 'shop': this.openShop(hit.data.shop, false); return;
      case 'pump': this.openPump(hit.data.fuel || 'gas'); return;
      case 'bus': this.takeBus(hit.data.to); return;
      case 'paqueteria': this.paqueteria(); return;
      case 'lena': this.sellLena(); return;
      case 'plantaBoss': this.plantaBoss(); return;
      case 'planta': this.dumpTank(); return;
      case 'fosa': this.pumpFosa(hit.data.job); return;
      case 'taller': this.tallerBoss(); return;
      case 'choke': T.eng.choke = !T.eng.choke; return;
    }
  }

  // ------------------------------------------------------------------ moto
  get inVehicle() { return this.driving || this.riding || this.busMode === 'drive'; }
  mountMoto() {
    const Mo = this.moto;
    if (this.dragging) this.releaseTrailer();
    if (Mo.pos.distanceTo(this.truck.pos) < 1.6) { this.toast('La moto está atorada junto a la camioneta.'); return; }
    this.riding = true;
    this.player.pitch = -0.14; this.player.yaw = 0;
    if (Mo.badFuel > 0.03) { this.riding = false; this.drainTankMenu('moto'); return; }
    Mo.on = Mo.fuel > 0;
    this.audio.click();
    if (Mo.fuel <= 0) this.toast('La moto no tiene gasolina. Trae un bidón y sostén clic sobre el tanque.');
    else this.toast(this.touch.enabled ? 'Moto: volante para girar · Acelerar · Frenar · Reversa · Luces · Bajar' : 'Moto: W acelerar · S/Espacio frenar (parado: S reversa) · R reversa · A D girar · L luces · K apagar · E bajar');
    if (this.state.held) this.toast(`Llevas ${this.state.held.def.name} contigo.`);
  }
  motoReverse() {
    const Mo = this.moto;
    if (!Mo.reverse && Mo.v > 1) { this.toast('Detente para meter reversa.'); return; }
    Mo.reverse = !Mo.reverse; this.audio.click();
    this.toast(Mo.reverse ? 'Reversa: acelera para ir hacia atrás despacio.' : 'Quitaste la reversa.');
  }
  dismountMoto() {
    const Mo = this.moto;
    if (Math.abs(Mo.v) > 2.5) { this.toast('Frena antes de bajarte.'); return; }
    this.riding = false;
    Mo.v = 0;
    let best = null;
    for (const [lx, lz] of [[-0.9, 0], [0.9, 0], [0, -1.6], [0, 1.6]]) {
      const p = Mo.toWorld(lx, lz);
      if (!this.posBlocked(p.x, p.z)) { best = p; break; }
    }
    best = best || Mo.toWorld(-0.9, 0);
    this.player.pos.set(best.x, this.world.groundAt(best.x, best.z, Mo.pos.y + 1), best.z);
    this.player.yaw = Mo.yaw + Math.PI; this.player.pitch = -0.1;
    this.player.vy = 0;
  }
  posBlocked(x, z) {
    const out = [];
    this.world.boxes.query(x, z, 0.8, out);
    const y = this.moto.pos.y;
    for (const b of out) if (!(b.y1 < y + 0.45 || b.y0 > y + 1.75) && x > b.x0 - 0.35 && x < b.x1 + 0.35 && z > b.z0 - 0.35 && z < b.z1 + 0.35) return true;
    const bl = this.bus.toLocal(x, z);
    if (Math.abs(bl.x) < 1.6 && Math.abs(bl.z) < 5.4) return true;
    const l = this.truck.toLocal(x, z);
    return Math.abs(l.x) < 1.3 && Math.abs(l.z) < 2.9;
  }
  // Saca al personaje si quedó atrapado dentro de algo (botón de la pausa)
  unstick() {
    if (this.riding) { this.moto.v = 0; this.dismountMoto(); }
    if (this.driving) { this.truck.vel.set(0, 0); this.driving = false; }
    if (this.busMode) { this.bus.vel.set(0, 0); this.busForceOut(); }
    const W = this.world, P = this.player, out = [];
    const free = (x, z) => {
      const y = W.groundAt(x, z, P.pos.y + 1.5);
      W.boxes.query(x, z, 1.2, out);
      for (const b of out) if (!(b.y1 < y + 0.45 || b.y0 > y + 1.75) && x > b.x0 - 0.45 && x < b.x1 + 0.45 && z > b.z0 - 0.45 && z < b.z1 + 0.45) return null;
      W.circles.query(x, z, 2, out);
      for (const c of out) if (Math.hypot(x - c.x, z - c.z) < c.r + 0.45) return null;
      const l = this.truck.toLocal(x, z);
      if (Math.abs(l.x) < 1.4 && Math.abs(l.z) < 3) return null;
      const bl = this.bus.toLocal(x, z);
      if (Math.abs(bl.x) < 1.7 && Math.abs(bl.z) < 5.5) return null;
      if (W.isWater(x, z, -0.5)) return null;
      return y;
    };
    for (let r = 0; r <= 12; r += 0.5) {
      const n = Math.max(1, Math.round(r * 6));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r;
        const y = free(x, z);
        if (y !== null) { P.pos.set(x, y, z); P.vy = 0; this.toast('Listo, te moví a un lugar libre.'); return; }
      }
    }
    const S = this.world.spots.playerStart;
    P.pos.set(S.x, S.y, S.z); P.vy = 0;
    this.toast('Te regresamos a la casa.');
  }

  motoLights() { this.moto.lights = !this.moto.lights; this.audio.click(); }
  motoEngine() {
    const Mo = this.moto;
    if (Mo.on) { Mo.on = false; this.audio.click(); return; }
    if (Mo.fuel <= 0) { this.toast('Sin gasolina.'); return; }
    Mo.on = true; this.audio.click();
  }
  motoCrash(impact) {
    this.audio.thud(Math.min(1, impact / 10));
    if (this._lastMC && performance.now() - this._lastMC < 900) return;
    this._lastMC = performance.now();
    const st = this.state;
    st.needs.health -= (impact - 6) * 5;
    this.moto.v = 0;
    if (impact > 10) {
      this.toast('¡Te caíste de la moto! Te raspaste feo.');
      this.riding = false;
      const Mo = this.moto, p = Mo.toWorld(-1.0, -1.2);
      this.player.pos.set(p.x, this.world.groundAt(p.x, p.z, Mo.pos.y + 1), p.z);
      this.player.yaw = Mo.yaw + Math.PI;
    } else this.toast('¡Golpe con la moto!');
  }

  // ------------------------------------------------------------------ truck enter/exit
  enterTruck() {
    if (this.under || this.busMode) return;
    if (this.jackItem()) { this.toast('Primero baja y quita el gato de la camioneta.'); return; }
    this.driving = true;
    this.player.pitch = 0; this.player.yaw = 0;
    this.toast(this.touch && this.touch.enabled ? 'Llave, luego mantén Marcha (arriba) para arrancar · volante, Acelerar y Frenar · Cambio ▲▼ · Bajar' : 'Q: marcha (mantener) · K: llave · H: ahogador · R/F: cambios · Espacio: freno de mano · L: luces · E: bajar');
  }
  exitTruck() {
    const T = this.truck;
    if (T.vel.length() > 2) { this.toast('Detén la camioneta antes de bajarte.'); return; }
    this.driving = false;
    const p = T.toWorld(1.6, 0.3);
    this.player.pos.set(p.x, this.world.groundAt(p.x, p.z, T.pos.y + 1), p.z);
    this.player.yaw = T.yaw - Math.PI / 2;
    this.player.pitch = 0;
  }

  // ------------------------------------------------------------------ shops
  openShop(shopId, phone) {
    const shop = SHOPS[shopId], st = this.state;
    const cart = {};
    const list = shop.items.concat(shopId === 'refacciones' && st.bus?.owned ? ['-bus', ...BUS_SHOP] : []);
    const render = () => {
      const tot = Object.entries(cart).reduce((a, [id, q]) => a + DEFS[id].price * q, 0) + (phone && Object.keys(cart).length ? 150 : 0);
      const rows = list.map((id) => {
        if (id === '-bus') return '<div class="srow hdr"><span class="nm"><b>— Refacciones para autobús —</b></span></div>';
        const d = DEFS[id], q = cart[id] || 0;
        return `<div class="srow${d.mod ? ' mod' : ''}"><span class="nm">${esc(d.name)}</span><span class="pr">${fmtMoney(d.price)}</span><span class="qty"><button data-a="-" data-id="${id}">−</button><b>${q}</b><button data-a="+" data-id="${id}">+</button></span></div>`;
      }).join('');
      // guardar dónde iba la lista para que no regrese hasta arriba al picar + o −
      const card = document.querySelector('#modal .card'), oldList = $('mBody').querySelector('.shop');
      const keep = [card ? card.scrollTop : 0, oldList ? oldList.scrollTop : 0];
      const bill = shopId === 'tienda' ? billsDue(st) : null;
      const billP = bill && bill.list.length ? `<p class="sub">Aquí también se pagan los recibos de luz y agua: debes <b>${fmtMoney(bill.total)}</b>${bill.fee ? ` (incluye ${fmtMoney(bill.fee)} de reconexión)` : ''}.</p>` : '';
      $('mBody').innerHTML = `${billP}<p class="sub">${phone ? 'Catálogo por teléfono: te lo dejan en el porche en unas 2 horas. Envío $150.' : 'Tus compras quedan junto al mostrador.'} Tienes <b>${fmtMoney(st.money)}</b>.</p><div class="shop">${rows}</div><p class="total">Total: <b>${fmtMoney(tot)}</b></p>`;
      if (card) card.scrollTop = keep[0];
      const newList = $('mBody').querySelector('.shop'); if (newList) newList.scrollTop = keep[1];
      $('mBody').querySelectorAll('button[data-id]').forEach((b) => (b.onclick = () => { const id = b.dataset.id; cart[id] = clamp((cart[id] || 0) + (b.dataset.a === '+' ? 1 : -1), 0, 9); if (!cart[id]) delete cart[id]; render(); }));
      return tot;
    };
    const due = shopId === 'tienda' ? billsDue(st) : { list: [] };
    this.modal(phone ? 'Catálogo de Refacciones El Pistón' : shop.name, '', [
      { label: 'Cerrar' },
      ...(due.list.length ? [{ label: `Pagar recibos (${fmtMoney(due.total)})`, fn: () => { payBills(this); return false; } }] : []),
      ...(shopId === 'tienda' && !phone ? [{ label: 'Lotería', fn: () => { setTimeout(() => this.lottery(), 0); return false; } }] : []),
      ...(shopId === 'tienda' && !phone && (st.held?.id === 'pez' || [...this.items.near(this.player.pos.x, this.player.pos.z, 4, (i) => i.id === 'pez')].length) ? [{ label: 'Vender pescado', fn: () => { this.sellFish(); return false; } }] : []),
      {
        label: 'Comprar', primary: true, fn: () => {
          const tot = render();
          const list = Object.entries(cart).flatMap(([id, q]) => Array(q).fill(id));
          if (!list.length) return true;
          if (tot > st.money) { this.toast('No te alcanza el dinero.'); return true; }
          st.money -= tot;
          this.audio.cash();
          const contents = list.map((id) => ({ id, data: DEFS[id].data || {} }));
          if (phone) { st.orders.push({ due: st.minutes + 120, contents }); this.toast('Pedido hecho. Llegará al porche en unas 2 horas.'); }
          else this.spawnPurchase(shopId, contents);
          return false;
        },
      },
    ]);
    render();
  }
  spawnPurchase(shopId, contents) {
    const s = this.world.spots[shopId];
    if (contents.length > 1) {
      const bx = this.items.create('caja', { data: { contents } });
      this.items.placeWorld(bx, s.x, s.y, s.z, s.ry);
      this.toast('Tus compras están en una caja junto al mostrador. Clic con la caja en la mano para abrirla.');
    } else {
      const it = this.items.create(contents[0].id, { data: contents[0].data });
      this.items.placeWorld(it, s.x, s.y, s.z, s.ry);
      this.toast('Tu compra está junto al mostrador.');
    }
  }

  // ---------- combustible: gasolina (camioneta y moto) o diésel (autobús) ----------
  fuelName(ft) { return ft === 'diesel' ? 'diésel' : 'gasolina'; }
  canFuel(it) { return it.data.l > 0.05 ? it.data.ft || 'gas' : null; } // qué trae el bidón (null = vacío)
  // echa l litros de combustible ft a un tanque; si no es el del motor, se cuenta como combustible equivocado
  addFuel(obj, key, engine, l, ft) { obj[key] += l; if (ft !== engine) obj.wrong = (obj.wrong || 0) + l; }
  // vaciar el tanque (cuando le echaste el combustible equivocado)
  drainTankMenu(which) {
    const T = this.truck, B = this.bus, Mo = this.moto;
    const o = which === 'bus' ? B.fluids : which === 'moto' ? Mo : T.fluids, key = which === 'moto' ? 'fuel' : 'fuel';
    const eng = which === 'bus' ? 'diesel' : 'gas', other = eng === 'diesel' ? 'gas' : 'diesel';
    const name = which === 'bus' ? 'del autobús' : which === 'moto' ? 'de la moto' : 'de la camioneta';
    const bad = o[key] > 0.05 ? (o.wrong || 0) / o[key] : 0;
    const mins = which === 'bus' ? 40 : which === 'moto' ? 10 : 20;
    const msg = bad > 0.03
      ? `<p>El tanque ${name} tiene <b>${o[key].toFixed(1)} L</b> y el <b>${Math.round(bad * 100)}%</b> es ${this.fuelName(other)}. Así el motor falla o no arranca.</p><p>Hay que vaciarlo todo (se tira el combustible) y volver a llenarlo con ${this.fuelName(eng)}. Tardas unos ${mins} minutos.</p>`
      : `<p>El tanque ${name} tiene <b>${o[key].toFixed(1)} L</b> de ${this.fuelName(eng)}. Está bien, no hace falta vaciarlo.</p>`;
    this.modal(`Tanque ${name}`, msg, [
      { label: 'Vaciar el tanque', primary: bad > 0.03, disabled: o[key] < 0.05 || (which === 'bus' ? B.eng.running : which === 'truck' ? T.eng.running : Mo.running), fn: () => {
        this.fade(() => { o[key] = 0; o.wrong = 0; this.addMinutes(mins); this.toast(`Vaciaste el tanque ${name}. Ahora llénalo con ${this.fuelName(eng)}.`); });
      } },
      { label: 'Cerrar' },
    ]);
  }
  openPump(ft = 'gas') {
    const st = this.state, T = this.truck;
    const price = ft === 'diesel' ? DIESEL_PRICE : FUEL_PRICE;
    const near = T.pos.distanceTo(this.player.pos) < 9;
    const Mo = this.moto, nearM = Mo.pos.distanceTo(this.player.pos) < 9;
    const can = st.held && st.held.id === 'bidon' ? st.held : null;
    const warn = (eng) => (eng !== ft ? ` <span style="color:#e0563f">⚠ usa ${this.fuelName(eng)}</span>` : '');
    // a dónde se puede echar y cuánto le cabe
    const targets = [];
    if (near) targets.push({ id: 'truck', name: 'Camioneta' + warn('gas'), cur: T.fluids.fuel, cap: 60 });
    if (nearM) targets.push({ id: 'moto', name: 'Moto' + warn('gas'), cur: Mo.fuel, cap: MOTO_TANK });
    if (can) targets.push({ id: 'can', name: 'Bidón', cur: can.data.l, cap: can.def.cap });
    const Bu = this.bus;
    if (st.bus?.owned && !Bu.locked && Bu.pos.distanceTo(this.player.pos) < 15) targets.unshift({ id: 'bus', name: 'Autobús' + warn('diesel'), cur: Bu.fluids.fuel, cap: 200 });
    const title = ft === 'diesel' ? `Bomba de diésel · $${price.toFixed(2)}/L` : `Bomba de gasolina · Magna $${price.toFixed(2)}/L`;
    if (!targets.length) { this.modal(title, '<p>Acerca la camioneta, la moto o el autobús a la bomba, o trae un bidón en la mano.</p>', [{ label: 'Cerrar' }]); return; }
    // ordena: primero lo que sí usa este combustible
    const engOf = { truck: 'gas', moto: 'gas', bus: 'diesel', can: ft };
    targets.sort((a2, b2) => (engOf[a2.id] === ft ? 0 : 1) - (engOf[b2.id] === ft ? 0 : 1));
    let sel = targets[0], liters = 0;
    const free = () => Math.max(0, sel.cap - sel.cur);
    const maxL = () => Math.max(0, Math.min(free(), Math.floor((st.money / price) * 10) / 10));
    const html = `<div class="pump">
      <div class="pumpTargets">${targets.map((t, i) => `<button data-t="${t.id}" class="${i ? '' : 'on'}">${t.name}<br><small>${t.cur.toFixed(1)} / ${t.cap} L</small></button>`).join('')}</div>
      <div class="pumpRead"><b id="pumpL">0.0 L</b> · <b id="pumpC">$0.00</b></div>
      <input id="pumpRange" type="range" min="0" max="10" step="0.5" value="0" style="width:100%">
      <div class="pumpQuick"><button data-l="5">5 L</button><button data-l="10">10 L</button><button data-m="100">$100</button><button data-m="200">$200</button><button data-m="500">$500</button><button data-full="1">Lleno</button></div>
      <p style="opacity:.75;font-size:13px;margin:6px 0 0">Tienes ${fmtMoney(st.money)}.</p></div>`;
    const doBuy = () => {
      if (sel.id === 'can' && this.canFuel(can) && this.canFuel(can) !== ft) { this.toast(`El bidón trae ${this.fuelName(this.canFuel(can))}. Vacíalo antes de echarle ${this.fuelName(ft)}.`); return true; }
      const l = Math.min(liters, maxL());
      if (l <= 0.05) { this.toast(free() <= 0.05 ? 'Ya está lleno.' : 'Escoge cuántos litros quieres.'); return true; }
      const cost = l * price;
      st.money -= cost; this.audio.cash();
      if (sel.id === 'bus') this.addFuel(Bu.fluids, 'fuel', 'diesel', l, ft);
      else if (sel.id === 'truck') this.addFuel(T.fluids, 'fuel', 'gas', l, ft);
      else if (sel.id === 'moto') this.addFuel(Mo, 'fuel', 'gas', l, ft);
      else { can.data.l += l; can.data.ft = ft; this.updateHeld(); }
      const bad = sel.id !== 'can' && engOf[sel.id] !== ft;
      this.toast(bad ? `Cargaste ${l.toFixed(1)} L de ${this.fuelName(ft)}... ¡pero ese motor es de ${this.fuelName(engOf[sel.id])}!` : `Cargaste ${l.toFixed(1)} L de ${this.fuelName(ft)} por ${fmtMoney(cost)}.`);
      this.addMinutes(3);
    };
    this.modal(title, html, [{ label: 'Cancelar' }, { label: ft === 'diesel' ? 'Cargar diésel' : 'Cargar gasolina', primary: true, fn: doBuy }]);
    const body = $('mBody'), range = $('pumpRange');
    const show = () => {
      liters = Math.min(liters, maxL());
      range.max = String(Math.max(0.5, maxL())); range.value = String(liters);
      $('pumpL').textContent = liters.toFixed(1) + ' L';
      $('pumpC').textContent = fmtMoney(liters * price);
    };
    range.oninput = () => { liters = +range.value; show(); };
    body.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => {
      sel = targets.find((t) => t.id === b.dataset.t);
      body.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('on', x === b));
      liters = 0; show();
    }));
    body.querySelectorAll('.pumpQuick button').forEach((b) => (b.onclick = () => {
      if (b.dataset.l) liters = +b.dataset.l;
      else if (b.dataset.m) liters = Math.floor((+b.dataset.m / price) * 10) / 10;
      else liters = maxL();
      show();
    }));
    show();
  }

  takeBus(to) {
    const st = this.state;
    if (st.money < 15) { this.toast('No tienes para el pasaje.'); return; }
    st.money -= 15;
    const S = this.world.spots, dest = to === 'home' ? S.busHome : S.busTown;
    this.fade(() => {
      this.player.pos.set(dest.x, this.world.groundAt(dest.x, dest.z) + 0.05, dest.z);
      this.addMinutes(30);
      this.toast(to === 'home' ? 'Te bajaste en la parada del camino a la casa.' : 'Llegaste a la plaza de San Isidro.');
    });
  }
  // ---------- remolque de la moto ----------
  motoHitch() { const w = this.moto.toWorld(0, -1.12); return new THREE.Vector3(w.x, this.moto.pos.y + 0.46, w.z); }
  canHook() { return this.trailer.tongue().distanceTo(this.motoHitch()) < 1.1 && !this.riding; }
  releaseTrailer() {
    const Tr = this.trailer;
    this.dragging = false;
    if (this.canHook()) {
      Tr.hitch = 'moto';
      const h = this.motoHitch(); Tr.follow(h.x, h.y, h.z, 1);
      this.audio.thud(0.3);
      this.toast('Enganchaste el remolque a la moto.');
    } else { Tr.hitch = null; this.audio.thud(0.2); }
  }
  updateTrailer(dt) {
    const Tr = this.trailer, P = this.player;
    if (Tr.hitch === 'moto') { const h = this.motoHitch(); Tr.follow(h.x, h.y, h.z, dt); }
    else if (Tr.hitch === 'hand') {
      if (!this.dragging || this.inVehicle || this.under) { Tr.hitch = null; this.dragging = false; }
      else {
        const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
        Tr.follow(P.pos.x + fx * 0.55, P.pos.y + 0.75, P.pos.z + fz * 0.55, dt);
      }
    }
    Tr.apply(dt);
  }

  // ---------- camilla: cargarla (Usar) y acostarte en ella (Acción) donde esté ----------
  reachUnder() { return this.truck.frontUp() || this.under?.veh === this.truck; }
  // ¿la camilla está junto a la camioneta o al autobús? (para meterte abajo)
  camillaVeh(it) {
    if (this.driving || this.riding) return null;
    const p = it.mesh.getWorldPosition(this.tmpV3 || (this.tmpV3 = new THREE.Vector3()));
    let l = this.truck.toLocal(p.x, p.z);
    if (Math.abs(l.x) < 2.6 && Math.abs(l.z) < 3.6) return this.truck;
    if (this.state.bus?.owned && !this.busMode) { l = this.bus.toLocal(p.x, p.z); if (Math.abs(l.x) < 2.8 && Math.abs(l.z) < 6.3) return this.bus; }
    return null;
  }
  underBounds(V) { return V === this.bus ? { x: 1.15, z0: -5.0, z1: 5.3, out: 1.8 } : { x: 1.25, z0: -2.3, z1: 2.5, out: 1.45 }; }
  enterUnder(it) {
    if (this.state.held) { this.toast('Suelta lo que traes primero (G).'); return; }
    if (this.under || this.inVehicle || this.busMode) return;
    const V = this.camillaVeh(it), P = this.player, tc = this.touch && this.touch.enabled;
    const p = it.mesh.getWorldPosition(new THREE.Vector3());
    this.fade(() => {
      it.loc = { t: 'world' };
      if (V) {
        const B = this.underBounds(V), l = V.toLocal(p.x, p.z);
        // entras por el lado donde está la camilla
        const side = l.x >= 0 ? 1 : -1;
        this.under = { item: it, veh: V, lx: side * Math.min(Math.abs(l.x), 0.15), lz: clamp(l.z, B.z0 + 0.4, B.z1 - 0.4), side };
        P.pitch = 1.15; P.yaw = V.yaw + Math.PI; // boca arriba, viendo hacia adelante
        const nm = V === this.bus ? 'del autobús' : 'de la camioneta';
        this.toast(tc ? `Estás abajo ${nm}. Muévete con la palanca · Saltar: levantarte.` : `Estás abajo ${nm}. Muévete con WASD · Espacio: levantarte.`);
      } else {
        this.under = { item: it, veh: null, x: p.x, z: p.z, yaw: it.mesh.rotation.y };
        P.pitch = 1.0;
        this.toast(tc ? 'Estás acostado en la camilla. Muévete con la palanca · Saltar: levantarte.' : 'Estás acostado en la camilla. Rueda con WASD · Espacio: levantarte.');
      }
      this.audio.thud(0.2);
    });
  }
  exitUnder() {
    const U = this.under; if (!U) return;
    const P = this.player, V = U.veh;
    this.under = null;
    if (!V) {
      // te levantas junto a la camilla, que se queda donde la dejaste
      const ox = Math.cos(P.yaw) * 0.55, oz = -Math.sin(P.yaw) * 0.55;
      P.pos.set(U.x + ox, this.world.groundAt(U.x + ox, U.z + oz, P.pos.y + 0.5), U.z + oz);
      P.collide([]);
      P.vy = 0; P.pitch = 0;
      this.items.placeWorld(U.item, U.x, this.world.groundAt(U.x, U.z, P.pos.y + 0.5), U.z, U.item.mesh.rotation.y);
      this.audio.thud(0.2);
      return;
    }
    const B = this.underBounds(V);
    const side = U.lx >= 0 ? 1 : -1;
    const w = V.toWorld(side * B.out, U.lz);
    P.pos.set(w.x, this.world.groundAt(w.x, w.z, V.pos.y + 0.5), w.z);
    P.vy = 0; P.pitch = 0; P.yaw = V.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + Math.PI;
    const c = V.toWorld(side * (B.out - 0.3), U.lz);
    this.items.placeWorld(U.item, c.x, this.world.groundAt(c.x, c.z, V.pos.y + 0.5), c.z, V.yaw);
    this.audio.thud(0.2);
  }
  updateUnder(dt) {
    const U = this.under, V = U.veh, P = this.player, I = this.input;
    if (I.jump) { I.jump = false; this.exitUnder(); return; }
    // moverse rodando según hacia dónde ves
    const f = (I.fwd ? 1 : 0) - (I.back ? 1 : 0), s = (I.right ? 1 : 0) - (I.left ? 1 : 0);
    let mx = 0, mz = 0;
    if (f || s) {
      const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), L = Math.hypot(f, s), sp = 0.9;
      mx = ((-sy * f + cy * s) / L) * sp * dt; mz = ((-cy * f - sy * s) / L) * sp * dt;
    }
    let wx, wz, ry, gy;
    if (V) {
      const B = this.underBounds(V), c = Math.cos(V.yaw), si = Math.sin(V.yaw);
      U.lx = clamp(U.lx + mx * c - mz * si, -B.x, B.x);
      U.lz = clamp(U.lz + mx * si + mz * c, B.z0, B.z1);
      const w = V.toWorld(U.lx, U.lz); wx = w.x; wz = w.z; ry = V.yaw;
      gy = this.world.groundAt(wx, wz, V.pos.y + 0.5);
    } else {
      // rodando libre por el piso: no atraviesa paredes ni muebles
      if (mx || mz) {
        const ox = P.pos.x, oz = P.pos.z, oy = P.pos.y;
        P.pos.set(U.x + mx, oy, U.z + mz); P.collide([]);
        const ng = this.world.groundAt(P.pos.x, P.pos.z, oy + 0.3);
        if (Math.abs(ng - oy) < 0.25) { U.x = P.pos.x; U.z = P.pos.z; }
        P.pos.set(ox, oy, oz);
        const tgt = Math.atan2(-mx, -mz); let d = tgt - U.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
        if (Math.abs(d) > Math.PI / 2) d = Math.atan2(Math.sin(d + Math.PI), Math.cos(d + Math.PI));
        U.yaw += d * Math.min(1, dt * 4);
      }
      wx = U.x; wz = U.z; ry = U.yaw;
      gy = this.world.groundAt(wx, wz, P.pos.y + 0.4);
    }
    P.pos.set(wx, gy, wz); P.moving = 0;
    U.item.mesh.position.set(wx, gy + U.item.def.size[1] / 2 + 0.002, wz);
    U.item.mesh.rotation.set(0, ry, 0);
    this.camera.position.set(wx, gy + 0.24, wz);
    this.camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
    I.jump = false;
  }

  // ---------- gato hidráulico (camioneta o autobús) ----------
  jackVeh(it) { return it.data.veh === 'bus' ? this.bus : this.truck; }
  jackItem(veh = this.truck) { for (const it of this.items.all.values()) if (it.id === 'gato' && it.data.on && this.jackVeh(it) === veh) return it; return null; }
  // puntos donde se pone el gato (abajo del chasis, junto a cada llanta, sin chocar con los bloques)
  jackPoint(i, out = new THREE.Vector3(), veh = this.truck) {
    const C = veh === this.bus ? [[0.5, 3.0], [-0.5, 3.0], [0.5, -2.6], [-0.5, -2.6]][i] : [[0.5, 1.08], [-0.5, 1.08], [0.5, -1.02], [-0.5, -1.02]][i];
    const c = Math.cos(veh.yaw), s = Math.sin(veh.yaw);
    out.set(veh.pos.x + C[0] * c + C[1] * s, 0, veh.pos.z - C[0] * s + C[1] * c);
    out.y = this.world.groundAt(out.x, out.z, veh.pos.y + 0.5);
    return out;
  }
  placeJack(it) {
    const P = this.player.pos;
    let best = -1, bd = 2.6, bv = null;
    const v = new THREE.Vector3();
    const vehs = [this.truck]; if (this.state.bus?.owned) vehs.push(this.bus);
    for (const veh of vehs) for (let i = 0; i < 4; i++) { this.jackPoint(i, v, veh); const d = Math.hypot(v.x - P.x, v.z - P.z); if (d < bd) { bd = d; best = i; bv = veh; } }
    if (best < 0) { this.toast('Acércate a una llanta de la camioneta o del autobús para poner el gato abajo.'); return; }
    const isBus = bv === this.bus, name = isBus ? 'el autobús' : 'la camioneta';
    if (this.jackItem(bv)) { this.toast(`Ya hay un gato puesto en ${name}.`); return; }
    if (bv.vel.length() > 0.3) { this.toast(`${isBus ? 'El autobús' : 'La camioneta'} se está moviendo.`); return; }
    this.jackPoint(best, v, bv);
    this.items.placeWorld(it, v.x, v.y, v.z, bv.yaw + (best % 2 ? -Math.PI / 2 : Math.PI / 2));
    it.data.on = true; it.data.corner = best; it.data.h = 0; it.data.veh = isBus ? 'bus' : 'truck';
    this.state.held = null; this.updateHeld();
    this.audio.thud(0.4);
    this.toast(`Pusiste el gato abajo de la ${['llanta delantera izquierda', 'llanta delantera derecha', 'llanta trasera izquierda', 'llanta trasera derecha'][best]} de ${name}. Úsalo (E) para subir.`);
  }
  jackMenu(it) {
    const T = this.jackVeh(it), isBus = T === this.bus, up = it.data.h > 0;
    const where = ['delantera izquierda', 'delantera derecha', 'trasera izquierda', 'trasera derecha'][it.data.corner];
    const extra = !isBus && it.data.corner < 2 ? ' y trabajar abajo del motor (tapón del cárter y filtro de aceite).' : '.';
    this.modal('Gato hidráulico', `<p>Está abajo de la llanta <b>${where}</b> de ${isBus ? 'el autobús' : 'la camioneta'}. ${up ? 'La esquina está <b>levantada</b>: ya puedes quitar o poner esa llanta' + extra : 'Está abajo, sin levantar.'}</p>`, [
      { label: 'Subir', primary: !up, disabled: up, fn: () => { it.data.h = 1; this.audio.ratchet(); this.toast(`Bombeando el gato... ${isBus ? 'el autobús' : 'la camioneta'} va subiendo.`); } },
      { label: 'Bajar', disabled: !up, fn: () => {
        if (T.wheelR(it.data.corner) === 0 && !T.blocks[it.data.corner]) this.toast(`¡Ojo! Esa esquina no tiene llanta: ${isBus ? 'el autobús' : 'la camioneta'} va a quedar sobre el piso.`);
        it.data.h = 0; this.audio.ratchet();
      } },
      { label: 'Quitar el gato', disabled: up || T.jackH > 0.03, fn: () => { it.data.on = false; T.jackCorner = -1; this.hold(it); } },
      { label: 'Cerrar' },
    ]);
  }
  updateJack() {
    for (const T of [this.truck, this.bus]) {
      const it = this.jackItem(T);
      if (!it) { T.jackCorner = -1; continue; }
      T.jackCorner = it.data.corner;
      T.jackTarget = it.data.h ? 0.42 : 0;
      const v = this.jackPoint(it.data.corner, this._jv || (this._jv = new THREE.Vector3()), T);
      it.mesh.position.set(v.x, v.y + it.def.size[1] / 2 + 0.002, v.z);
      const sd = it.mesh.userData.saddle;
      if (sd) sd.position.y = 0.08 + Math.max(0, T.jackH - 0.06) * 0.9;
    }
  }

  // grúa: lleva la moto o la camioneta a la casa (por si moriste o la dejaste lejos)
  towMenu() {
    const P = this.player.pos, S = this.world.spots;
    const dist = (v, x, z) => Math.round(Math.hypot(v.x - x, v.z - z));
    const dm = dist(this.moto.pos, MOTO_POS[0], MOTO_POS[1]);
    const dt = dist(this.truck.pos, S.truckStart.x, S.truckStart.z);
    const far = (d) => (d < 15 ? 'ya está en la casa' : d >= 1000 ? `está a ${(d / 1000).toFixed(1)} km` : `está a ${d} m`);
    const hasBus = this.state.bus?.owned, db = dist(this.bus.pos, S.busShed.x, S.busShed.z);
    this.modal('Grúa Hermanos Ríos', `<p>La grúa lleva tu vehículo hasta tu casa. Tarda como una hora.</p>
      <p><b>Moto:</b> ${far(dm)}<br><b>Camioneta:</b> ${far(dt)}${hasBus ? '<br><b>Autobús:</b> ' + far(db) : ''}</p>`, [
      { label: 'Traer la moto', primary: true, disabled: dm < 15, fn: () => this.tow('moto') },
      { label: 'Traer la camioneta', disabled: dt < 15, fn: () => this.tow('truck') },
      ...(hasBus ? [{ label: 'Traer el autobús', disabled: db < 15, fn: () => this.tow('bus') }] : []),
      { label: 'Ir yo a la casa', fn: () => this.goHome() },
      { label: 'Cancelar' },
    ]);
  }
  tow(which) {
    if (which === 'moto' && this.riding) this.dismountMoto();
    if (which === 'truck' && this.driving) this.exitTruck();
    if (which === 'bus') this.busForceOut();
    this.fade(() => {
      const S = this.world.spots;
      if (which === 'bus') {
        const B = this.bus, bs = S.busShed;
        const jb = this.jackItem(B);
        if (jb) { jb.data.on = false; jb.data.h = 0; B.jackCorner = -1; B.jackH = 0; }
        B.eng.running = false; B.ignition = false; B.handbrake = true; B.doorsOpen = false;
        B.placeAt(bs.x, bs.z, Math.PI);
        if (Math.hypot(this.player.pos.x - bs.x, this.player.pos.z - bs.z) < 6.5) { const p = S.porch; this.player.pos.set(p.x, this.world.groundAt(p.x, p.z) + 0.05, p.z); }
        this.toast('La grúa dejó el autobús en el tejabán.');
      } else if (which === 'moto') {
        this.moto.on = false; this.moto.v = 0;
        this.moto.placeAt(...MOTO_POS);
        if (this.trailer.hitch === 'moto') { const h = this.motoHitch(); this.trailer.follow(h.x, h.y, h.z, 1); this.trailer.apply(1); }
        this.toast(this.trailer.hitch === 'moto' ? 'La grúa dejó la moto (con el remolque) afuera de la cochera.' : 'La grúa dejó la moto afuera de la cochera.');
      } else {
        const T = this.truck, ts = S.truckStart;
        // si tenía el gato puesto, se queda en el piso donde estaba
        const jk = this.jackItem();
        if (jk) { jk.data.on = false; jk.data.h = 0; T.jackCorner = -1; T.jackH = 0; }
        T.eng.running = false; T.ignition = false; T.handbrake = true;
        T.placeAt(ts.x, ts.z, Math.PI);
        // si estabas parado donde va la camioneta, te hago a un lado
        if (Math.hypot(this.player.pos.x - ts.x, this.player.pos.z - ts.z) < 4.5) {
          const p = S.porch; this.player.pos.set(p.x, this.world.groundAt(p.x, p.z) + 0.05, p.z);
        }
        this.toast('La grúa dejó la camioneta en la cochera.');
      }
      this.addMinutes(60);
    });
  }
  // te lleva a ti a la casa (aparece en el porche)
  goHome() {
    if (this.under) this.exitUnder();
    if (this.riding) this.dismountMoto();
    if (this.driving) this.exitTruck();
    if (this.riding || this.driving) return; // va muy rápido: primero frena
    if (this.busMode === 'drive' && this.bus.speed > 2) { this.toast('Detén el autobús primero.'); return; }
    this.busForceOut();
    this.fade(() => {
      const p = this.world.spots.porch;
      this.player.pos.set(p.x, this.world.groundAt(p.x, p.z) + 0.05, p.z);
      this.player.vy = 0;
      this.toast('Llegaste a tu casa.');
    });
  }
  fade(fn) {
    const f = $('fade');
    f.classList.add('on');
    setTimeout(() => { fn(); setTimeout(() => f.classList.remove('on'), 300); }, 600);
  }

  // ------------------------------------------------------------------ sleep & time
  // dormir hasta la hora que tú escojas (de día o de noche, con o sin sueño)
  sleep() {
    const st = this.state;
    const now = st.minutes % 1440;
    const def = now >= 20 * 60 || now < 5 * 60 ? 7 : (Math.floor(now / 60) + 8) % 24;
    let pick = def;
    const minsTo = (h) => { let m = h * 60 - now; if (m < 30) m += 1440; return m; };
    const render = () => {
      const m = minsTo(pick), hrs = m / 60, wakeDay = Math.floor((st.minutes + m) / 1440) + 1;
      const gain = Math.min(100 - st.needs.energy, hrs * 12.5);
      const grid = Array.from({ length: 24 }, (_, h) => `<button data-h="${h}" class="${h === pick ? 'primary' : ''}" style="min-width:58px;padding:8px 4px">${String(h).padStart(2, '0')}:00</button>`).join('');
      $('mBody').innerHTML = `<p class="sub">Son las ${fmtTime(st.minutes)}. Escoge a qué hora quieres despertar.</p>
        <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin:10px 0">${grid}</div>
        <p>Duermes <b>${hrs >= 1 ? Math.round(hrs * 10) / 10 + ' h' : Math.round(m) + ' min'}</b> y despiertas a las <b>${String(pick).padStart(2, '0')}:00</b>${wakeDay !== this.day ? ` del día ${wakeDay}` : ''}. Energía +${Math.round(gain)}${hrs < 8 && st.needs.energy + gain < 100 ? ' (8 horas la llenan)' : ''}.${hrs > 12 ? ' Te va a dar hambre y sed.' : ''}</p>`;
      $('mBody').querySelectorAll('button[data-h]').forEach((bt) => (bt.onclick = () => { pick = +bt.dataset.h; render(); }));
    };
    this.modal('Dormir', '', [
      { label: 'Cancelar' },
      { label: 'Dormir', primary: true, fn: () => {
        const m = minsTo(pick), hrs = m / 60;
        this.fade(() => {
          this.addMinutes(m, true);
          const n = st.needs;
          n.energy = Math.min(100, n.energy + hrs * 12.5);
          n.hunger = Math.max(5, n.hunger - hrs * 2.5);
          n.thirst = Math.max(5, n.thirst - hrs * 3.1);
          n.hygiene = Math.max(0, n.hygiene - hrs * 1);
          this.toast(`Dormiste ${hrs >= 1 ? Math.round(hrs * 10) / 10 + ' horas' : Math.round(m) + ' minutos'}. Día ${this.day}, ${fmtTime(st.minutes)}.`);
          this.save();
        });
      } },
    ]);
    render();
  }
  get day() { return Math.floor(this.state.minutes / 1440) + 1; }
  addMinutes(m, skipNeeds) {
    const st = this.state;
    const before = this.day;
    // simulate charger & orders during skips
    this.simMinutes(m, skipNeeds);
    st.minutes += m;
    if (this.day !== before) this.newDay();
  }
  simMinutes(m, skipNeeds) {
    const st = this.state, S = this.world.spots;
    if (luzOn(st)) for (const b of this.items.near(S.charger.x, S.charger.z, 0.6, (i) => i.id === 'bateria' && i.loc.t === 'world')) b.data.charge = Math.min(100, b.data.charge + m * 0.25);
    lifeMinutes(this, m, skipNeeds);
    if (!skipNeeds) {
      st.needs.hunger = Math.max(0, st.needs.hunger - m * 0.05);
      st.needs.thirst = Math.max(0, st.needs.thirst - m * 0.07);
      st.needs.energy = Math.max(0, st.needs.energy - m * 0.045 * energyRate(st));
    }
  }
  newDay() {
    const st = this.state;
    st.logs = 18;
    st.septicOffer = null;
    lifeNewDay(this);
    this.lottoNewDay();
    this.toast(`Comienza el día ${this.day}.`);
  }

  // ------------------------------------------------------------------ jobs: packages
  paqueteria() {
    const st = this.state, W = this.world;
    const active = st.deliveries.length;
    if (active >= 5) { this.modal('Envíos del Valle', `<p>Todavía traes ${active} paquetes por entregar. Entrégalos primero.</p>`, [{ label: 'OK' }]); return; }
    const pick = [];
    const pool = [...W.ranchos];
    for (let i = 0; i < 3 && pool.length; i++) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    const list = pick.map((r) => {
      const d = Math.hypot(r.x - 300, r.z + 80);
      return { dest: r.name, x: r.mail.x, z: r.mail.z, pay: Math.round(90 + d * 0.16) };
    });
    this.modal('Envíos del Valle · Paquetería', `<p>"Tenemos estos envíos para hoy. Se pagan al entregar: déjalos junto al buzón de cada casa. Salen en el mapa (M)."</p><ul class="jobs">${list.map((l) => `<li>${esc(l.dest)} <b>${fmtMoney(l.pay)}</b></li>`).join('')}</ul>`, [
      { label: 'Ahora no' },
      {
        label: 'Aceptar los 3', primary: true, fn: () => {
          const s = W.spots.paqueteria;
          list.forEach((l, i) => {
            const it = this.items.create('paquete', { data: { destName: l.dest, x: l.x, z: l.z, pay: l.pay } });
            this.items.placeWorld(it, s.x + (i - 1) * 0.5, s.y, s.z, s.ry);
            st.deliveries.push({ uid: it.uid, dest: l.dest, x: l.x, z: l.z, pay: l.pay });
          });
          this.toast('Los paquetes están en el mostrador.');
        },
      },
    ]);
  }
  checkDelivery(it) {
    const st = this.state, d = st.deliveries.find((q) => q.uid === it.uid);
    if (!d) return;
    const p = this.items.worldPos(it);
    if (Math.hypot(p.x - d.x, p.z - d.z) < 4) {
      const pay = Math.round(d.pay * smellMult(st));
      st.money += pay;
      st.deliveries = st.deliveries.filter((q) => q !== d);
      this.items.destroy(it);
      this.audio.cash();
      this.toast(`Paquete entregado en ${d.dest}. +${fmtMoney(pay)}${smellNote(st)}`);
    }
  }

  // ------------------------------------------------------------------ jobs: firewood
  sellLena() {
    const st = this.state, T = this.truck, S = this.world.spots;
    const inBed = [...this.items.all.values()].filter((i) => i.id === 'lena' && i.loc.t === 'bed');
    const truckNear = T.pos.distanceTo(this.player.pos) < 25;
    const ground = [...this.items.near(S.lenaDrop.x, S.lenaDrop.z, 14, (i) => i.id === 'lena' && i.loc.t === 'world')];
    const inTrailer = this.trailer.pos.distanceTo(this.player.pos) < 25 ? [...this.items.all.values()].filter((i) => i.id === 'lena' && i.loc.t === 'trailer') : [];
    const all = [...(truckNear ? inBed : []), ...inTrailer, ...ground];
    if (!all.length) {
      this.modal('Don Chuy', '<p>"¿Leña? Te la compro a <b>$140 el atado</b>. Corta troncos con el hacha, pártelos sobre un tocón y tráemelos en la camioneta."</p>', [{ label: 'Va' }]);
      return;
    }
    const pay = all.length * 140;
    this.modal('Don Chuy', `<p>"Déjame ver... ${all.length} atados. Te doy <b>${fmtMoney(pay)}</b>."</p>`, [
      { label: 'No, gracias' },
      { label: 'Vender', primary: true, fn: () => { all.forEach((i) => this.items.destroy(i)); st.money += pay; this.audio.cash(); this.toast(`Vendiste ${all.length} atados de leña. +${fmtMoney(pay)}`); } },
    ]);
  }

  // ------------------------------------------------------------------ jobs: septic
  plantaBoss() {
    const st = this.state, W = this.world;
    if (!st.septicOffer) {
      const pool = [...W.ranchos];
      st.septicOffer = [];
      for (let i = 0; i < 3 && pool.length; i++) {
        const r = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        st.septicOffer.push({ id: Math.random().toString(36).slice(2, 8), dest: r.name, x: r.fosa.x, z: r.fosa.z, amount: 25 + Math.floor(Math.random() * 25), done: false });
      }
    }
    const hasTank = this.truck.host.has('tanque');
    const offer = st.septicOffer.filter((o) => !st.septic.find((s) => s.id === o.id));
    this.modal('Ing. Mendoza · Servicios Sanitarios', `<p>"Necesito que vacíen estas fosas. Llévate la camioneta con <b>tanque séptico</b> (lo venden en la refaccionaria), estaciónate cerca de la fosa con el motor prendido y bombea. Luego descarga aquí en la válvula: pago <b>$16 por cada %</b> del tanque."</p>${hasTank ? '' : '<p class="warn">Tu camioneta todavía no tiene tanque séptico.</p>'}<ul class="jobs">${offer.map((o) => `<li>${esc(o.dest)} · ~${o.amount}%</li>`).join('') || '<li>Ya tomaste todas las de hoy.</li>'}</ul>`, [
      { label: 'Ahora no' },
      { label: 'Aceptar', primary: true, disabled: !offer.length, fn: () => { st.septic.push(...offer); this.refreshJobHits(); this.toast('Fosas marcadas en el mapa (M).'); } },
    ]);
  }
  pumpFosa(job) {
    const st = this.state, T = this.truck;
    if (job.done) { this.toast('Esta fosa ya está vacía.'); return; }
    if (!T.host.ok('tanque')) { this.toast('La camioneta necesita el tanque séptico instalado y bien atornillado.'); return; }
    if (T.pos.distanceTo(this.player.pos) > 14) { this.toast('Acerca la camioneta a la fosa.'); return; }
    if (!T.eng.running) { this.toast('La bomba necesita el motor encendido.'); return; }
    if (T.tank >= 100) { this.toast('El tanque está lleno. Ve a descargar a la planta.'); return; }
    this.pumping = { job, left: job.amount };
    this.toast('Bombeando... no te alejes.');
  }
  dumpTank() {
    const st = this.state, T = this.truck;
    if (T.pos.distanceTo(this.player.pos) > 16) { this.toast('Trae la camioneta junto a la válvula.'); return; }
    if (T.tank < 1) { this.toast('El tanque está vacío.'); return; }
    const pay = Math.round(T.tank * 16);
    st.money += pay; this.audio.cash();
    this.toast(`Descargaste ${Math.round(T.tank)}% del tanque. +${fmtMoney(pay)}`);
    T.tank = 0;
    st.septic = st.septic.filter((s) => !s.done);
    this.refreshJobHits();
  }
  refreshJobHits() {
    for (const m of this.jobHits) m.removeFromParent();
    this.jobHits = [];
    for (const j of this.state.septic) {
      if (j.done) continue;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 1.2), M.hit);
      m.position.set(j.x, this.world.heightAt(j.x, j.z) + 0.3, j.z);
      m.userData.hit = { key: 'fosa', label: 'Fosa séptica: bombear', data: { job: j } };
      this.scene.add(m);
      this.jobHits.push(m);
    }
  }

  // ------------------------------------------------------------------ jobs: taller
  tallerBoss() {
    const st = this.state, T = this.truck;
    const buttons = [{ label: 'Ahora no' }];
    let html = '';
    const nearTruck = T.pos.distanceTo(this.world.spots.tallerBay) < 25;
    const nearBus = this.state.bus?.owned && this.bus.pos.distanceTo(this.world.spots.tallerBay) < 30;
    for (const [V, near, name, base, per] of [[T, nearTruck, 'la camioneta', 400, 2500], [this.bus, nearBus, 'el autobús', 900, 4000]]) {
      const dt = dentTotal(V);
      if (dt < 0.04) continue;
      const cost = Math.round((base + per * dt) / 50) * 50;
      html += `<p>"${name === 'la camioneta' ? 'Tu camioneta' : 'Tu autobús'} está golpeado (carrocería al ${bodyPct(V)}%)${near ? '' : ' — tráemelo aquí'}. Te lo enderezo y lo alineo por <b>${fmtMoney(cost)}</b>."</p>`;
      buttons.push({ label: `Enderezar ${name} (${fmtMoney(cost)})`, disabled: !near || st.money < cost, fn: () => { st.money -= cost; fixDents(V); this.addMinutes(120); this.audio.cash(); this.toast(`Beto enderezó y alineó ${name}. Las piezas dañadas cámbialas tú (revisa la libreta).`); } });
    }
    if (T.eng.seized || T.eng.block < 60) {
      html += `<p>"Ese motor ya está muy dañado. Si me la traes aquí, te lo reconstruyo por <b>$6,000</b>."</p>`;
      buttons.push({ label: 'Reconstruir motor ($6,000)', disabled: !nearTruck || st.money < 6000, fn: () => { st.money -= 6000; T.eng.seized = false; T.eng.block = 100; this.addMinutes(240); this.toast('Beto reconstruyó tu motor. ¡Revisa el aceite!'); } });
    }
    if (st.taller) {
      const job = st.taller;
      const done = job.slots.every((id) => { const s = this.customer.host.slot(id); return s.item && s.item.cond >= 90 && this.customer.host.secure(s); });
      html += `<p>Trabajo actual: <b>${esc(job.title)}</b> · paga ${fmtMoney(job.pay)}.</p><p>${done ? '"¡Quedó bien! Aquí está tu pago."' : '"Todavía no está. Quita las piezas viejas, pon las nuevas del estante y apriétalas bien."'}</p>`;
      if (done) buttons.push({ label: 'Cobrar', primary: true, fn: () => { const pay = Math.round(job.pay * smellMult(st)); st.money += pay; this.audio.cash(); this.toast(`Trabajo terminado. +${fmtMoney(pay)}${smellNote(st)}`); this.finishTaller(); } });
      else buttons.push({ label: 'Cancelar trabajo', fn: () => { this.finishTaller(); this.toast('Cancelaste el trabajo.'); } });
    } else {
      const job = { ...TALLER_JOBS[Math.floor(Math.random() * TALLER_JOBS.length)] };
      html += `<p>"Tengo chamba: <b>${esc(job.title)}</b> a un cliente. Te pago <b>${fmtMoney(job.pay)}</b>. Las piezas nuevas te las dejo en el estante. Ocupas tu llave."</p>`;
      buttons.push({ label: 'Aceptar', primary: true, fn: () => this.startTaller(job) });
    }
    html += this.towMenu(buttons);
    this.modal('Beto Ríos · Taller Mecánico', html, buttons);
  }
  startTaller(job) {
    const S = this.world.spots;
    const colors = ['#8a1f1f', '#d8d4c8', '#2b4a6a', '#5a6a3a', '#a07a2a'];
    this.customer = new CustomerCar(this.scene, colors[Math.floor(Math.random() * colors.length)]);
    const c = this.customer;
    c.root.position.set(S.tallerBay.x, S.tallerBay.y, S.tallerBay.z);
    c.root.rotation.y = S.tallerBay.ry + Math.PI;
    // install all parts: old for job slots
    for (const s of c.host.slots) {
      const def = s.kind === 'llanta_auto' ? 'llanta_auto' : s.kind;
      const old = job.slots.includes(s.id);
      const it = this.items.create(def, { cond: old ? 12 : 95, data: def === 'bateria' ? { charge: old ? 0 : 90, taller: true } : { taller: true } });
      c.host.install(s, it);
      it.bolts.fill(BOLT_MAX); updateBoltVisual(it);
    }
    // new parts on shelf
    job.slots.forEach((id, i) => {
      const s = c.host.slot(id);
      const def = s.kind === 'llanta_auto' ? 'llanta_auto' : s.kind;
      const it = this.items.create(def, { data: def === 'bateria' ? { charge: 100 } : {} });
      it.data.taller = true;
      const sp = def === 'llanta_auto' ? { ...S.tallerBay } : S.tallerShelf;
      const ca = Math.cos(sp.ry), sa = Math.sin(sp.ry);
      const dx = def === 'llanta_auto' ? 3.2 : (i - 1.5) * 0.625, dz = def === 'llanta_auto' ? -2 + i * 0.8 : 0;
      this.items.placeWorld(it, sp.x + dx * ca + dz * sa, sp.y, sp.z - dx * sa + dz * ca, sp.ry);
    });
    this.state.taller = job;
    this.toast('El coche del cliente está en la bahía del taller.');
  }
  finishTaller() {
    this.clearCustomer();
    this.state.taller = null;
  }
  clearCustomer() {
    if (!this.customer) return;
    for (const s of this.customer.host.slots) if (s.item) this.items.destroy(s.item);
    for (const it of [...this.items.all.values()]) if (it.data.taller && it.loc.t !== 'slot') this.items.destroy(it);
    this.customer.dispose();
    this.customer = null;
  }

  // ------------------------------------------------------------------ vehicle callbacks
  partFell(truck, s) {
    const it = truck.host.slot(s.id).item;
    const wp = it.mesh.getWorldPosition(new THREE.Vector3());
    truck.host.remove(s);
    this.items.placeWorld(it, wp.x, this.world.groundAt(wp.x, wp.z, wp.y), wp.z, Math.random() * 6);
    this.audio.thud(0.7);
    this.toast(`¡Se cayó algo ${truck === this.bus ? 'del autobús' : 'de la camioneta'}! (${it.def.name}) Seguramente estaba flojo.`);
    if (s.wheel !== undefined) this.toast('¡Se te zafó una llanta!');
  }
  crash(truck, impact, nx = 0, nz = 1) {
    this.audio.thud(Math.min(1, impact / 12));
    if (this._lastCrash && performance.now() - this._lastCrash < 800) return;
    this._lastCrash = performance.now();
    if (impact > 7) {
      const msg = applyCrash(truck, 'truck', impact, nx, nz);
      this.cargoCrash(impact);
      this.toast('¡Chocaste! ' + msg);
      if (impact > 13) { this.state.needs.health -= (impact - 13) * 6; this.toast('Te lastimaste con el golpe.'); }
    }
  }

  // ------------------------------------------------------------------ update loop
  start(load) {
    this.started = true;
    if (!(load && this.load())) {
      // una partida nueva va en su propio lugar: nunca encima de otra
      const idx = this.savesIndex();
      if (idx.cur && localStorage.getItem(SLOT_PREFIX + idx.cur)) this.newSlot(idx);
      this.newGame();
      this.save(true);
    }
    this.refreshJobHits();
    $('start').hidden = true;
    $('hud').hidden = false;
    this.resume();
    this.lock();
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    let dt = Math.min(0.05, this.clock.getDelta());
    const t = performance.now() / 1000;
    if (!this.started) { this.attract(t); this.render(); return; }
    if (this.paused || this.openScreen) { this.render(); this.audio.engine(false, 0, 0); this.audio.crank(false); this.audio.pour(false); return; }
    this.update(dt, t);
    this.render();
  }

  attract(t) {
    if (!this.sun || !this.npcs) return;
    const a = t * 0.04;
    this.camera.position.set(300 + Math.cos(a) * 70, this.world.townY + 22, -80 + Math.sin(a) * 70);
    this.camera.lookAt(300, this.world.townY + 4, -80);
    this.updateSky(17.6 * 60, 0);
    this.world.update(0.016, t, this.camera.position.x, this.camera.position.z);
    this.npcs.update(0.016, { pos: this.camera.position }, 0);
  }

  update(dt, t) {
    const st = this.state, T = this.truck, P = this.player;
    // time
    const gm = dt * TIME_RATE;
    const before = this.day;
    st.minutes += gm;
    this.simMinutes(gm * (P.moving > 5 ? 1.5 : 1));
    if (this.day !== before) this.newDay();
    // orders
    for (const o of [...st.orders]) if (st.minutes >= o.due) {
      const s = this.world.spots.porch;
      const bx = this.items.create('caja', { data: { contents: o.contents } });
      this.items.placeWorld(bx, s.x, s.y, s.z, s.ry);
      st.orders = st.orders.filter((q) => q !== o);
      this.toast(`Llegó tu pedido${o.from ? ' de ' + o.from : ''}: está en una caja en el porche de la casa.`);
    }
    // needs effects
    const n = st.needs;
    if (n.hunger <= 0 || n.thirst <= 0) n.health -= gm * 0.25; else if (n.energy > 5) n.health = Math.min(100, n.health + gm * 0.03);
    if (n.energy <= 0) { this.toast('Te quedaste dormido de puro cansancio.'); this.passOut(); return; }
    if (n.health <= 0) { this.toast('Te desmayaste. Unos vecinos te llevaron a tu casa.'); this.passOut(true); return; }
    lifeFrame(this, dt);
    const inp = dozeInput(this, this.input);
    // obstacles
    const dyn = this.traffic.update(dt, P, T, this.night);
    const Mo = this.moto;
    if (!this.riding) for (const lz of [0.5, -0.5]) { const q = Mo.toWorld(0, lz); dyn.push({ x: q.x, z: q.z, r: 0.42, moto: true }); }
    this.animals.circles(dyn);
    this.updateTow(dt, dyn);
    this.dynamicObstacles = dyn;
    // claxon (J o el botón en el teléfono) y animales
    const horn = !!this.input.horn && this.inVehicle;
    this.audio.horn(horn);
    const vehs = [{ x: T.pos.x, z: T.pos.z, speed: T.vel.length(), horn: horn && this.driving }, { x: Mo.pos.x, z: Mo.pos.z, speed: Math.abs(Mo.v), horn: horn && this.riding }];
    if (st.bus?.owned) vehs.push({ x: this.bus.pos.x, z: this.bus.pos.z, speed: this.bus.vel.length(), horn: horn && this.busMode === 'drive' });
    this.animals.update(dt, P.pos, vehs, horn, this);
    this.bus.circles(dyn);
    this._loadT = (this._loadT || 0) - dt;
    if (this._loadT <= 0) {
      this._loadT = 0.4;
      this.bedKg = this.cargoKg('bed'); this.trailerKg = this.cargoKg('trailer');
      T.carga = this.bedKg + (st.tow?.hooked ? 350 : 0);
      Mo.carga = this.trailer.hitch === 'moto' ? 35 + this.trailerKg : 0;
    }
    const mres = Mo.update(dt, inp, this.riding, this);
    this.updateTrailer(dt);
    const bres = this.bus.update(dt, inp, this.busMode === 'drive', this);
    this.cullParts();
    this.updateBusCalls();
    if (st.bus?.owned && !st.busGift1) this.busGiftParts();
    if (st.bus?.owned && !st.busGift2) this.busGiftFluids();
    this.updateTrip(dt);
    // vehicle
    const res = T.update(dt, inp, this.driving, this);
    if (this.customer) this.customer.update(dt);
    this.updateJack();
    // el resplandor de los faros se ve desde afuera; desde el asiento estorbaría la vista
    if (this.riding) Mo.glow.visible = false;
    if (this.driving && T.glows) T.glows.forEach((g) => (g.visible = false));
    if (this.busMode === 'drive') this.bus.glows.forEach((g) => (g.visible = false));
    // pumping
    if (this.pumping) {
      const pj = this.pumping;
      if (!T.eng.running || T.pos.distanceTo(new THREE.Vector3(pj.job.x, T.pos.y, pj.job.z)) > 16 || P.pos.distanceTo(T.pos) > 20 || T.tank >= 100) { this.pumping = null; this.toast('Se detuvo el bombeo.'); }
      else {
        const r = 6 * dt; pj.left -= r; T.tank = Math.min(100, T.tank + r);
        if (pj.left <= 0) { pj.job.done = true; this.pumping = null; this.refreshJobHits(); this.toast('Fosa vaciada. Llévalo a la planta para cobrar.'); }
      }
    }
    // pouring fluids
    this.updatePour(dt);
    this.updateFishing(dt);
    // player / camera
    if (this.riding) {
      const seat = new THREE.Vector3(0, 1.62, -0.28);
      Mo.body.localToWorld(seat);
      this.camera.position.copy(seat);
      const q = Mo.body.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
      const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(P.pitch, -1.0, 0.8), clamp(P.yaw, -1.9, 1.9), -Mo.lean * 0.6, 'YXZ'));
      this.camera.quaternion.copy(q).multiply(look);
      P.pos.set(Mo.pos.x, Mo.pos.y, Mo.pos.z);
    } else if (this.driving) {
      const seat = new THREE.Vector3(0.42, 1.8, 0.14);
      T.body.localToWorld(seat);
      this.camera.position.copy(seat);
      const q = T.body.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
      const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(P.pitch, -1.0, 0.8), clamp(P.yaw, -1.9, 1.9), 0, 'YXZ'));
      this.camera.quaternion.copy(q).multiply(look);
      P.pos.set(T.pos.x, T.pos.y, T.pos.z);
    } else if (this.busMode === 'drive') {
      this.updateBusDriveCam();
    } else if (this.busMode === 'walk') {
      this.updateBusWalk(dt);
    } else if (this.under) {
      this.updateUnder(dt);
    } else {
      const obs = [this.busObstacle(), { obb: { toLocal: (x, z) => T.toLocal(x, z), toWorld: (x, z) => T.toWorld(x, z), hx: 0.98, hz: 2.55, cz: -0.05, top: T.pos.y + 1.6 } }, ...dyn];
      const Tr = this.trailer;
      if (!this.dragging) obs.push({ obb: { toLocal: (x, z) => Tr.toLocal(x, z), toWorld: (x, z) => Tr.toWorld(x, z), hx: 0.78, hz: 0.75, cz: -0.05, top: Tr.pos.y + 0.8 } });
      if (this.customer) { const c = this.customer.root; const cyw = c.rotation.y; obs.push({ obb: { toLocal: (x, z) => { const dx = x - c.position.x, dz = z - c.position.z; return { x: dx * Math.cos(cyw) - dz * Math.sin(cyw), z: dx * Math.sin(cyw) + dz * Math.cos(cyw) }; }, toWorld: (lx, lz) => ({ x: c.position.x + lx * Math.cos(cyw) + lz * Math.sin(cyw), z: c.position.z - lx * Math.sin(cyw) + lz * Math.cos(cyw) }), hx: 0.88, hz: 2.2, cz: 0, top: c.position.y + 1.3 } }); }
      // jalando el remolque se camina despacio
      P.update(dt, this.dragging ? { ...this.input, run: false } : this.input, obs);
      const bob = Math.sin(P.bob) * 0.035 * Math.min(1, P.moving / 3);
      this.camera.position.set(P.pos.x, P.pos.y + P.eye + bob, P.pos.z);
      this.camera.rotation.set(P.pitch, P.yaw, 0);
      this.input.jump = false;
    }
    this.camera.updateMatrixWorld();
    // view models
    const holding = !!st.held;
    this.vmWrench.visible = !holding && st.equip === 'wrench' && !this.inVehicle;
    this.vmAxe.visible = !holding && st.equip === 'axe' && !this.inVehicle;
    this.heldHolder.visible = !this.inVehicle;
    this.swing = Math.max(0, this.swing - dt * 3);
    this.vmAxe.rotation.x = 0.2 - Math.sin(this.swing * Math.PI) * 1.2;
    this.vmWrench.rotation.z = 0.2 + Math.sin(this.swing * Math.PI) * 0.6;
    // picking
    this.target = this.pick();
    this.updatePrompt();
    // world
    this.world.update(dt, t, P.pos.x, P.pos.z);
    this.npcs.update(dt, P, st.minutes);
    this.weather.update(dt, gm, t);
    this.updateSky(st.minutes, dt);
    this.weather.applySky();
    // audio
    const ex = T.host.slot('escape').item;
    const Bu = this.bus, busNear = Bu.eng.running && Bu.pos.distanceTo(P.pos) < T.pos.distanceTo(P.pos);
    if (this.busMode === 'drive' || (busNear && !this.riding && !this.driving)) this.audio.engine(Bu.eng.running, Bu.eng.rpm * 2.1, Bu.eng.throttle, false, Bu.engineStatus().inj < 4);
    else if (this.riding || (Mo.running && !T.eng.running)) this.audio.engine(Mo.running, Mo.rpm * 0.55, Mo.throttle, true, false);
    else this.audio.engine(T.eng.running, T.eng.rpm, T.eng.throttle, !T.host.ok('escape') || (ex && ex.def.loud), T.engineStatus().spark < 4);
    if (this.touch) this.touch.update();
    this.audio.ambient(dt, this.night, this.indoor());
    this.updateHUD(this.riding ? mres : this.busMode === 'drive' ? bres : res);
  }

  indoor() { return false; }

  passOut(hurt) {
    const st = this.state, S = this.world.spots;
    this.fade(() => {
      this.busForceOut();
      if (st.held) this.drop();
      this.driving = false; this.riding = false; this.under = null;
      this.player.pos.set(S.playerStart.x, S.playerStart.y, S.playerStart.z);
      this.addMinutes(10 * 60, true);
      st.needs.energy = 70; st.needs.health = Math.max(st.needs.health, 50); st.needs.hunger = Math.max(st.needs.hunger, 30); st.needs.thirst = Math.max(st.needs.thirst, 30);
      if (hurt) st.money = Math.floor(st.money * 0.85);
    });
  }

  updatePour(dt) {
    const st = this.state, it = st.held, tg = this.target, T = this.truck;
    let pouring = false;
    if (it && it.def.kind === 'fluid' && this.input.lmb && tg && tg.kind === 'hit') {
      const map = { fuelcap: ['fuel', 60, T.fluids], oilcap: ['oil', 4.5, T.fluids], coolcap: ['coolant', 6, T.fluids], moto: ['fuel', MOTO_TANK, this.moto] };
      Object.assign(map, this.busPourMap());
      const m = map[tg.hit.key];
      if (m && m[0] === it.def.fluid && it.data.l > 0) {
        const r = Math.min(it.data.l, (m[0] === 'fuel' ? 2 : 0.6) * dt, m[1] - m[2][m[0]]);
        if (r > 0) {
          if (m[0] === 'fuel') {
            const eng = tg.hit.key === 'busfuel' ? 'diesel' : 'gas', ft = it.data.ft || 'gas';
            this.addFuel(m[2], 'fuel', eng, r, ft);
            if (ft !== eng && !this._wrongWarn) { this._wrongWarn = true; this.toast(`¡Ojo! Ese bidón trae ${this.fuelName(ft)} y este motor es de ${this.fuelName(eng)}.`); }
          } else {
            // aceite nuevo revuelto con el que quedaba
            if (m[0] === 'oil') { const F = m[2], q = F.oilQ ?? 85; F.oilQ = (F.oil * q + r * 100) / Math.max(0.001, F.oil + r); }
            m[2][m[0]] += r;
          }
          it.data.l -= r; pouring = true;
          if (it.data.l <= 0.01) { it.data.l = 0; delete it.data.ft; }
          $('held').textContent = it.def.name + this.itemExtra(it) + (itemKg(it) >= 1 ? ` · ${Math.round(itemKg(it))} kg` : '');
        }
      }
    }
    if (!pouring) this._wrongWarn = false;
    this.audio.pour(pouring);
  }

  // ------------------------------------------------------------------ prompts & HUD
  updatePrompt() {
    const st = this.state, tg = this.target, el = $('prompt');
    let txt = '';
    const it = st.held;
    let slotT = null;
    if (it && !this.inVehicle && it.def.bolts !== undefined && (it.def.kind !== 'fluid')) slotT = this.slotTarget(it);
    this.showGhost(slotT, it);
    if (this.riding) txt = '';
    else if (this.busMode === 'drive') txt = tg && tg.kind === 'hit' ? this.busPrompt(tg, it) : '';
    else if (this.driving) {
      txt = tg && tg.kind === 'hit' && tg.hit.key === 'choke' ? `[E] Ahogador ${this.truck.eng.choke ? '(jalado)' : ''}` : '';
    } else if (slotT) {
      const miss = slotT.host.missingReq(slotT.slot);
      txt = miss.length ? `Falta antes: ${miss.map((m) => this.slotLabel(m)).join(', ')}` : `[Clic] Instalar ${it.def.name}`;
    } else if (tg.kind === 'bolt') {
      const v = tg.item.bolts[tg.bolt];
      txt = `Tornillo de ${tg.item.def.name}: ${v}/${BOLT_MAX}  ·  [Clic/Rueda ↑] apretar  [Clic der./Rueda ↓] aflojar`;
    } else if (tg.kind === 'part') {
      const tight = tg.item.bolts.filter((b) => b >= BOLT_MAX).length, tot = tg.item.bolts.length;
      const loose = tg.item.bolts.every((b) => b === 0);
      txt = `${tg.item.def.name}${tot ? ` · tornillos ${tight}/${tot} apretados` : ''} · vida ${Math.round(tg.item.cond)}%${tg.item.cond < WORN ? ' · GASTADA' : ''}`;
      if (loose && !st.held) txt += '  ·  [E] Retirar';
      else if (tg.host === this.truck.host && (tg.slot.id === 'carb' || tg.slot.id === 'distribuidor') && tg.host.secure(tg.slot) && !st.held) txt += st.equip === 'wrench' ? `  ·  [E] Afinar ${tg.slot.id === 'carb' ? 'la mezcla' : 'el tiempo'}` : '  ·  saca la llave (2) para afinar';
      else if (st.equip !== 'wrench' && tot) txt += '  ·  saca la llave (2)';
    } else if (tg.kind === 'item') {
      txt = `[E] Tomar ${tg.item.def.name}${this.itemExtra(tg.item)}`;
      if (tg.item.id === 'gato' && tg.item.data.on) txt = `[E] Gato hidráulico: subir o bajar la camioneta`;
      if (tg.item.id === 'camilla') { const V = this.camillaVeh(tg.item); txt = `[E] Cargar la camilla · [Clic] Acostarte${V ? (V === this.bus ? ' y meterte abajo del autobús' : ' y meterte abajo de la camioneta') : ' en la camilla'}`; }
      if (tg.item.id === 'tronco' && st.equip === 'axe' && tg.item.data.onBlock) txt = `[Clic] Partir tronco (${3 - (tg.item.data.hits || 0)} golpes)`;
    } else if (tg.kind === 'hit') {
      const k = tg.hit.key;
      if (k.startsWith('bus') && k !== 'bus') txt = this.busPrompt(tg, it);
      else if (k === 'moto' && it && it.def.fluid === 'fuel') txt = `[Mantén clic] Echar ${this.fuelName(it.data.ft || 'gas')} a la moto (${this.moto.fuel.toFixed(1)} / ${MOTO_TANK} L)`;
      else if (k === 'moto') txt = `[E] Subirse a la moto · gasolina ${this.moto.fuel.toFixed(1)} / ${MOTO_TANK} L`;
      else if (it && it.def.kind === 'fluid' && ['fuelcap', 'oilcap', 'coolcap'].includes(k)) txt = `[Mantén clic] Verter ${it.def.name} (${it.data.l.toFixed(1)} L)`;
      else if (k === 'oilcap') txt = '[E] Sacar la varilla del aceite';
      else if (k === 'coolcap') txt = '[E] Revisar el anticongelante';
      else if (k === 'bed') txt = '[E/G] Dejar en la caja de la camioneta';
      else if (k === 'trailer') txt = this.trailer.hitch === 'moto' ? '[E] Desenganchar el remolque de la moto' : '[E] Jalar el remolque con la mano';
      else if (k === 'front') txt = this.truck.frontOff ? `[E] Poner el frente (cofre, salpicaderas y parrilla)${st.equip !== 'wrench' ? ' · saca la llave (2)' : ''}` : `[E] Quitar el frente (cofre, salpicaderas y parrilla)${st.equip !== 'wrench' ? ' · saca la llave (2)' : ''}`;
      else if (k === 'switch') txt = `[E] ${tg.hit.label} · ${st.homeLights && st.homeLights[tg.hit.data.light] ? 'prendido' : 'apagado'}`;
      else txt = `[E] ${tg.hit.label}`;
    } else if (tg.kind === 'under') txt = 'Métete abajo con la camilla o levanta el frente con el gato para alcanzar abajo del motor';
    else if (tg.kind === 'npc') txt = `[E] Hablar${tg.npc?.name ? ' con ' + tg.npc.name : ''}`;
    if (!txt && it) {
      if (it.def.kind === 'food' || it.def.kind === 'drink') txt = '[Clic] Consumir  ·  [G] Soltar';
      else if (it.id === 'caja') txt = '[Clic] Abrir caja  ·  [G] Soltar';
      else if (it.id === 'paquete') { const d = Math.hypot(it.data.x - this.player.pos.x, it.data.z - this.player.pos.z); txt = d < 4 ? '[G] Dejar paquete junto al buzón' : `Entregar en ${it.data.destName} (${Math.round(d)} m)  ·  [G] Soltar`; }
      else if (it.def.kind === 'pintura' && this.state.bus?.owned && (this.busMode || (this.bus.pos.distanceTo(this.player.pos) < 7 && this.bus.pos.distanceTo(this.player.pos) < this.truck.pos.distanceTo(this.player.pos)))) txt = '[Clic] Pintar el autobús';
      else if (it.def.kind === 'b_kit') txt = this.state.bus?.owned && (this.busMode || this.bus.pos.distanceTo(this.player.pos) < 7) ? '[Clic] Instalar los asientos de lujo en el autobús' : 'Llévalo al autobús para instalarlo';
      else if (it.def.kind === 'pintura') txt = this.truck.pos.distanceTo(this.player.pos) < 4 ? '[Clic] Pintar la camioneta' : 'Acércate a la camioneta para pintarla';
      else txt = '[G] Soltar';
    }
    if (this.under && !txt) txt = this.under.veh ? `[Espacio] Salir de abajo ${this.under.veh === this.bus ? 'del autobús' : 'de la camioneta'}` : '[Espacio] Levantarte de la camilla';
    if (this.dragging) txt = this.canHook() ? '[E] Enganchar el remolque a la moto' : '[E] Soltar el remolque';
    if (txt && this.touch && this.touch.enabled) txt = this.touch.label(txt);
    if (el.textContent !== txt) el.textContent = txt;
    el.style.opacity = txt ? 1 : 0;
  }

  updateHUD(res) {
    const st = this.state, T = this.truck;
    $('clock').textContent = fmtTime(st.minutes);
    $('day').textContent = 'Día ' + this.day;
    $('money').textContent = fmtMoney(st.money);
    this.phoneBadge();
    const n = st.needs;
    for (const k of ['hunger', 'thirst', 'energy', 'hygiene', 'health']) {
      const b = $('n_' + k);
      b.style.width = clamp(n[k], 0, 100) + '%';
      b.parentElement.parentElement.classList.toggle('low', n[k] < 25);
    }
    document.querySelectorAll('#toolbar [data-t]').forEach((e) => {
      const t = e.dataset.t;
      e.classList.toggle('on', st.equip === t);
      e.classList.toggle('off', (t === 'wrench' && !st.tools.wrench) || (t === 'axe' && !st.tools.axe));
    });
    $('dash').hidden = !this.inVehicle;
    this.busClimaPanel(this.busMode === 'drive' && !this.openScreen);
    $('toolbar').hidden = this.inVehicle;
    if (this.riding) {
      const Mo = this.moto;
      $('spd').textContent = Math.round(res.speed);
      $('gear').textContent = Mo.reverse || (Mo.v < -0.5 && this.input.back) ? 'R' : Mo.running ? Mo.gear : '—';
      $('rpm').style.width = clamp(Mo.rpm / 9000, 0, 1) * 100 + '%';
      $('fuel').textContent = Mo.fuel.toFixed(1) + ' L'; $('fuelLbl').textContent = 'GASOLINA';
      $('temp').textContent = Mo.running ? 'OK' : '—';
      $('bat').textContent = 'OK';
      $('ind').innerHTML = '<i>MOTO</i>' + (Mo.running ? '<i class="on">MOTOR</i>' : '<i class="red">APAGADA</i>') + (Mo.lights ? '<i class="on">LUCES</i>' : '') + (Mo.fuel < 1.5 ? '<i class="red">RESERVA</i>' : '') + (this.trailer.hitch === 'moto' ? `<i class="${(this.trailerKg || 0) > TRAILER_MAX * 0.8 ? 'amb' : ''}">CARGA ${Math.round(this.trailerKg || 0)}/${TRAILER_MAX} kg</i>` : '');
    } else if (this.busMode === 'drive') {
      this.busHUD(res);
    } else if (this.driving) {
      const s = T.engineStatus();
      $('spd').textContent = Math.round(res.speed);
      $('gear').textContent = T.gearName;
      $('rpm').style.width = clamp(T.eng.rpm / 5600, 0, 1) * 100 + '%';
      $('fuel').textContent = T.fluids.fuel.toFixed(1) + ' L'; $('fuelLbl').textContent = 'GASOLINA';
      $('temp').textContent = Math.round(T.eng.temp) + '°C';
      $('bat').textContent = s.bat ? Math.round(s.charge) + '%' : '—';
      const ind = [];
      if (T.ignition) ind.push('<i class="on">LLAVE</i>');
      if (T.handbrake) ind.push('<i class="red">FRENO</i>');
      if (T.lights) ind.push('<i class="on">LUCES</i>');
      if (T.eng.choke) ind.push('<i class="amb">AHOG.</i>');
      if (T.ignition && T.fluids.oil < 1) ind.push('<i class="red">ACEITE</i>');
      if (T.ignition && T.eng.temp > 105) ind.push('<i class="red">TEMP</i>');
      if (T.ignition && !(T.host.ok('alternador') && T.host.ok('banda') && T.eng.running)) ind.push('<i class="red">BAT</i>');
      if (T.host.has('tanque')) ind.push(`<i>TANQUE ${Math.round(T.tank)}%</i>`);
      const cc = this.cargoChip(this.bedKg || 0, BED_MAX); if (cc) ind.push(cc);
      if (T.ignition && T.fluids.oil >= 1 && (T.fluids.oilQ ?? 85) < 20) ind.push('<i class="amb">ACEITE</i>');
      ind.push(`<i>${(T.km || 0).toFixed(1)} km</i>`);
      $('ind').innerHTML = ind.join('');
    }
  }

  // ------------------------------------------------------------------ sky & lighting
  get night() { const h = (this.state ? this.state.minutes : 0) % 1440 / 60; return h < 6.4 || h > 19.7; }
  updateSky(minutes, dt) {
    const h = (minutes % 1440) / 60;
    const ang = ((h - 6.2) / 13.6) * Math.PI;
    const dir = this.sunDir.set(Math.cos(ang) * 0.9, Math.sin(ang), 0.35).normalize();
    const e = dir.y;
    const dayF = smooth(-0.08, 0.25, e);
    const duskF = smooth(0.3, 0.02, Math.abs(e)) * (e > -0.15 ? 1 : 0);
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(dir);
    this.envSky.material.uniforms.sunPosition.value.copy(dir);
    // la sombra se concentra adelante de la cámara (lo de atrás no se ve)
    const cp = this.camera.position, fw = this._shF || (this._shF = new THREE.Vector3());
    this.camera.getWorldDirection(fw); fw.y = 0; if (fw.lengthSq() < 1e-4) fw.set(0, 0, -1); fw.normalize();
    const center = (this._shC || (this._shC = new THREE.Vector3())).copy(cp).addScaledVector(fw, 30);
    const sunOn = e > -0.02;
    const ld = sunOn ? dir : new THREE.Vector3(-dir.x, -dir.y, -dir.z);
    this.sun.position.set(center.x + ld.x * 200, center.y + ld.y * 200, center.z + ld.z * 200);
    this.sun.target.position.copy(center);
    this.sun.intensity = sunOn ? 3.2 * dayF : 0.18;
    this.sun.color.setRGB(1, lerp(0.62, 0.95, dayF), lerp(0.42, 0.88, dayF));
    if (!sunOn) this.sun.color.set('#9fb4ff');
    this.hemi.intensity = 0.08 + 0.55 * dayF;
    this.hemi.color.setRGB(lerp(0.25, 0.74, dayF), lerp(0.3, 0.82, dayF), lerp(0.45, 0.91, dayF));
    this.renderer.toneMappingExposure = lerp(0.55, 0.82, dayF);
    const fogDay = new THREE.Color('#b9c6cf'), fogDusk = new THREE.Color('#d39a72'), fogNight = new THREE.Color('#0d1320');
    const fc = fogNight.clone().lerp(fogDay, dayF).lerp(fogDusk, duskF * 0.55);
    this.scene.fog.color.copy(fc);
    this.starMat.opacity = smooth(0.0, -0.2, e);
    this.stars.position.copy(cp);
    this.sky.position.copy(cp);
    const lamps = this.night || h > 19.2 || h < 6.8;
    M.lampOn.emissiveIntensity = lamps ? 5 : 0;
    const dark = lamps ? Math.max(0.35, 1 - dayF) : 0;
    const HL = (this.state && this.state.homeLights) || HOME_LIGHTS, power = !this.state || luzOn(this.state), isOn = (k) => power && !!HL[k];
    // focos de adentro: si están prendidos alumbran; apagados, de día sigue entrando algo de luz
    this.roomLights.forEach((l, i) => (l.intensity = isOn(this.world.lights[i].key) ? 6 : 1.2 * (1 - dark)));
    if (this.nightFx) this.nightFx.update(dt || 0.016, dark, this.camera.getWorldPosition(this.tmpV2 || (this.tmpV2 = new THREE.Vector3())), isOn);
    // env map refresh
    this._envT = (this._envT ?? 99) + (dt || 0.016);
    if (this._envT > (this.touch && this.touch.enabled ? 30 : 8) || this._lastE === undefined || Math.abs(this._lastE - e) > 0.08) {
      this._envT = 0; this._lastE = e;
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 1, 10000);
      this.scene.environment = this.envRT.texture;
    }
  }

  // piezas que no se ven (motor con la tapa cerrada, o el vehículo lejos) no se dibujan
  cullParts() {
    const P = this.player.pos, hide = new Set(), B = this.bus, T = this.truck;
    const bfar = B.pos.distanceTo(P) > 40;
    for (const s of B.host.slots) {
      if (!s.item) continue;
      if ((s.bay && B.hatchAmt < 0.01) || (s.fbay && B.frontAmt < 0.01) || (bfar && s.wheel === undefined && s.door === undefined)) hide.add(s.item);
    }
    if (T.pos.distanceTo(P) > 35) for (const s of T.host.slots) if (s.item && s.bay) hide.add(s.item);
    if (this._culled) for (const it of this._culled) if (!hide.has(it)) it.mesh.visible = true;
    for (const it of hide) it.mesh.visible = false;
    this._culled = hide;
  }
  updateHeadlightPool() {
    const P = this.player.pos, c = [];
    const add = (pos, arr, mine) => { const on = arr.filter((s) => s.intensity > 0); if (!on.length) return; const d = pos.distanceTo(P); if (d < 160 || mine) c.push({ d: mine ? -1 : d, on }); };
    add(this.truck.pos, this.hlSrc.truck, this.driving);
    add(this.moto.pos, this.hlSrc.moto, this.riding);
    if (this.state?.bus?.owned) add(this.bus.pos, this.hlSrc.bus, this.busMode === 'drive');
    c.sort((a, b) => a.d - b.d);
    const list = c.flatMap((x) => x.on);
    this.hlPool.forEach((p, i) => {
      const s = list[i];
      if (!s) { p.intensity = 0; return; }
      s.getWorldPosition(p.position); s.target.getWorldPosition(p.target.position);
      p.intensity = s.intensity; p.angle = s.angle; p.penumbra = s.penumbra; p.distance = s.distance; p.decay = s.decay; p.color.copy(s.color);
    });
  }
  render() {
    if (this.recovering) return;
    if (this.hlPool) this.updateHeadlightPool();
    try {
      this.renderer.render(this.scene, this.camera);
      this.renderFails = 0;
    } catch (e) {
      console.error(e);
      if (++this.renderFails >= 3) this.recoverGraphics(e.message);
    }
  }
  recoverGraphics(why) {
    if (this.recovering) return;
    this.recovering = true;
    console.warn('Recuperando gráficos:', why);
    const playing = this.started && this.state;
    if (playing) { try { this.save(true); } catch (e) { /* sin guardado */ } }
    document.getElementById('fade').classList.add('on');
    const msg = document.getElementById('recoverMsg');
    if (msg) msg.hidden = false;
    try { if (playing) sessionStorage.setItem('verano_autocontinue', 'gfx'); } catch (e) { /* nada */ }
    setTimeout(() => location.reload(), 900);
  }
  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  }
  setQuality(q) {
    this.quality = q;
    const hi = q === 'alto';
    this.renderer.setPixelRatio(hi ? Math.min(devicePixelRatio, 1.5) : (this.touch && this.touch.enabled ? 0.8 : 0.75));
    this.renderer.shadowMap.enabled = true;
    const st = hi ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.renderer.shadowMap.type !== st) { this.renderer.shadowMap.type = st; this.renderer.shadowMap.needsUpdate = true; this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); }); }
    this.sun.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024);
    if (this.nightFx) this.nightFx.real.forEach((p, i) => { p.visible = hi || i < 2; if (!p.visible) p.intensity = 0; });
    if (this.hlPool) this.hlPool.forEach((p, i) => { p.visible = hi || i < 2; });
    this.world.setVegQuality(hi);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.world.grass.visible = hi;
    const qb = document.getElementById('btnQuality'); if (qb) qb.textContent = 'Gráficos: ' + q;
    this.resize();
  }

  // ------------------------------------------------------------------ notes & map
  renderNotes() {
    const tab = this.notesTab || 'truck';
    const st = this.state, T = this.truck, H = T.host;
    const tabs = [['truck', 'Camioneta'], ['bus', 'Autobús'], ['jobs', 'Trabajos'], ['home', 'Casa'], ['manual', 'Manual'], ['controls', 'Controles']];
    let body = '';
    if (tab === 'truck') {
      const rows = H.slots.filter((s) => !['tanque', 'faros'].includes(s.id) || s.item).map((s) => {
        const it = s.item;
        let state, cls;
        if (!it) { state = 'FALTA'; cls = 'bad'; }
        else if (!H.secure(s)) { state = `floja ${it.bolts.filter((b) => b >= BOLT_MAX).length}/${it.bolts.length}`; cls = 'warn'; }
        else if (it.cond < WORN) { state = it.cond <= 0 ? 'rota' : `gastada ${Math.round(it.cond)}%`; cls = it.cond <= 0 ? 'bad' : 'warn'; }
        else { state = it.cond < 60 ? `bien ${Math.round(it.cond)}%` : 'bien'; cls = 'ok'; }
        const name = it ? it.def.name : this.slotName(s);
        return `<tr><td>${esc(name)}</td><td class="${cls}">${state}</td></tr>`;
      }).join('');
      const bat = H.slot('bateria').item;
      body = `<p class="hand">Lista de revisión de la camioneta del abuelo. Lo que dice FALTA hay que encontrarlo o comprarlo.</p>
      <div class="cols"><table class="chk">${rows}</table><div>
      <h4>Líquidos</h4><table class="chk">
      <tr><td>Aceite de motor</td><td class="${T.fluids.oil > 3 ? 'ok' : 'bad'}">${T.fluids.oil.toFixed(1)} / 4.5 L</td></tr>
      <tr><td>Anticongelante</td><td class="${T.fluids.coolant > 3 ? 'ok' : 'bad'}">${T.fluids.coolant.toFixed(1)} / 6 L</td></tr>
      <tr><td>Gasolina</td><td class="${T.fluids.fuel > 5 ? 'ok' : 'bad'}">${T.fluids.fuel.toFixed(1)} / 60 L</td></tr>
      <tr><td>Carga de batería</td><td class="${bat && bat.data.charge > 40 ? 'ok' : 'bad'}">${bat ? Math.round(bat.data.charge) + '%' : '—'}</td></tr>
      <tr><td>Bloques bajo la camioneta</td><td class="${T.blocks.some((b) => b) ? 'warn' : 'ok'}">${T.blocks.filter((b) => b).length} puestos</td></tr>
      <tr><td>Llaves</td><td class="${st.hasKeys ? 'ok' : 'bad'}">${st.hasKeys ? 'las traes' : 'no las encuentras'}</td></tr>
      <tr><td>Motor</td><td class="${T.eng.block > 60 ? 'ok' : 'bad'}">${T.eng.seized ? 'desbielado' : Math.round(T.eng.block) + '%'}</td></tr>
      <tr><td>Aceite (última varilla)</td><td class="${st.dip?.truck === undefined ? '' : st.dip.truck > 40 ? 'ok' : 'bad'}">${st.dip?.truck === undefined ? 'revisa la varilla' : oilWord(st.dip.truck)}</td></tr>
      <tr><td>Kilometraje</td><td>${(T.km || 0).toFixed(1)} km</td></tr>
      <tr><td>Carrocería</td><td class="${bodyPct(T) > 85 ? 'ok' : 'warn'}">${bodyPct(T)}%${dentTotal(T) > 0.04 ? ' (Beto la endereza)' : ''}</td></tr>
      </table>
      <h4>Notas del abuelo</h4><ul class="hand">
      <li>Las llaves las dejé con la ropa, en el cajón.</li>
      <li>El tapón del cárter está en la mesa de la cocina, ¡no se te olvide antes del aceite!</li>
      <li>La batería se descarga: ponla en el cargador de la cochera un buen rato.</li>
      <li>Faltan bujías, empaque de culata, filtro de aceite y la banda. En El Pistón (San Isidro) o por teléfono.</li>
      <li>El camión a San Isidro pasa en la carretera, a la salida del camino.</li></ul></div></div>`;
    } else if (tab === 'bus') {
      body = this.busNotes();
    } else if (tab === 'home') {
      body = homeNotes(this);
    } else if (tab === 'jobs') {
      const d = st.deliveries.map((q) => `<li>Paquete para <b>${esc(q.dest)}</b> · ${fmtMoney(q.pay)}</li>`).join('') || '<li>Ninguno. Pide en la paquetería de San Isidro.</li>';
      const s = st.septic.map((q) => `<li>Fosa en <b>${esc(q.dest)}</b> · ${q.done ? 'vaciada, falta descargar' : '~' + q.amount + '%'}</li>`).join('') || '<li>Ninguna. Habla con el Ing. Mendoza en la planta.</li>';
      body = `<p class="hand"><b>Pronóstico (radio):</b> hoy ${forecast(this.day - 1)} Mañana: ${forecast(this.day).replace('Se espera', 'se espera').replace('Despejado', 'despejado')}</p><div class="cols"><div><h4>Paquetes</h4><ul>${d}</ul><h4>Fosas sépticas</h4><ul>${s}</ul></div><div>
      <h4>Taller Hermanos Ríos</h4><ul><li>${st.taller ? esc(st.taller.title) + ' · ' + fmtMoney(st.taller.pay) : 'Sin trabajo. Habla con Beto.'}</li></ul>
      <h4>Leña</h4><ul><li>Troncos en tu patio: ${st.logs}. Don Chuy paga $140 el atado.</li></ul>
      ${this.busJobsHtml()}
      ${this.fase4JobsHtml()}
      <h4>Pedidos por teléfono</h4><ul>${st.orders.map((o) => `<li>${o.contents.length} artículos · llega ${fmtTime(o.due)}</li>`).join('') || '<li>Ninguno.</li>'}</ul></div></div>`;
    } else if (tab === 'manual') {
      body = `<div class="manual"><h4>Manual de reparación — camioneta pickup 4 cil.</h4><ol>
      <li><b>Motor arriba:</b> empaque de culata → culata (8 tornillos) → tapa de punterías.</li>
      <li><b>Encendido:</b> 4 bujías al costado de la culata, distribuidor atrás del motor, luego cables de bujía.</li>
      <li><b>Combustible:</b> múltiple de admisión → carburador → filtro de aire. Bomba de gasolina al costado del bloque.</li>
      <li><b>Escape:</b> múltiple de escape, luego el tubo con mofle por debajo (agáchate con C).</li>
      <li><b>Enfriamiento:</b> radiador al frente, bomba de agua, alternador, banda, manguera superior e inferior. Llena con anticongelante.</li>
      <li><b>Lubricación:</b> tapón del cárter y filtro de aceite (por abajo: métete con la camilla o levanta el frente con el gato), luego 4 L de aceite por la tapa de punterías. Para cambiar el aceite, quita el tapón y se vacía.</li>
      <li><b>Eléctrico:</b> marcha (abajo del lado derecho) y batería cargada.</li>
      <li><b>Llantas:</b> 4 llantas, 5 birlos cada una. Luego quita los bloques.</li>
      <li><b>Gato hidráulico:</b> está en la cochera. Tómalo, acércate a una llanta de la camioneta o del autobús y haz clic para ponerlo abajo; úsalo (E) para subir o bajar esa esquina. Con la esquina arriba puedes quitar y poner la llanta. No se puede manejar con el gato puesto.</li>
      <li><b>Camilla:</b> E (Usar) la carga para llevarla a otro lado; clic (Acción) te acuestas en ella donde esté. Junto a la camioneta o al autobús te metes abajo; en otro lugar ruedas por el piso. Espacio (Saltar) para levantarte.</li>
      <li><b>Remolque de la moto:</b> está al lado de la cochera. Apunta a la lanza y usa E para jalarlo; llévalo atrás de la moto y presiona E para engancharlo. Deja cajas y paquetes en la caja del remolque (G).</li>
      <li><b>Camilla:</b> déjala junto a la camioneta y úsala (E) para meterte abajo. Muévete con WASD o la palanca; Espacio (Saltar) para salir.</li>
      <li><b>Arranque:</b> súbete, gira la llave (K), jala el ahogador si está frío (H) y mantén Q para dar marcha.</li></ol>
      <h4>Mantenimiento</h4><ol>
      <li><b>Desgaste:</b> las piezas se gastan con los kilómetros (bujías, filtros, banda, mangueras, llantas...). Gastadas fallan: el motor tiembla, chilla la banda, gotea, agarra menos. En la libreta ves cuáles están gastadas; apuntándoles ves su vida en %.</li>
      <li><b>Aceite:</b> se ensucia con el uso. Revisa la varilla (E en la tapa del aceite): negro = toca cambio. Cambio: quita el tapón del cárter, que se vacíe, ponlo de nuevo con filtro nuevo y échale aceite. Aceite muy sucio daña el motor.</li>
      <li><b>Fugas:</b> empaques, tapón, filtro, mangueras o radiador gastados gotean: verás un charco abajo (negro aceite, verde anticongelante). Cambia la pieza.</li>
      <li><b>Lluvia y lodo:</b> en verano llueve seguido por la tarde (el pronóstico está en la pestaña Trabajos). Con el piso mojado se agarra menos (frena con tiempo) y la tierra y el pasto se hacen lodo: las llantas patinan y te puedes atascar. Con llantas todo terreno sales mejor; el autobús, mejor por lo pavimentado.</li>
      <li><b>Choques:</b> según dónde pegues se dañan las piezas de esa zona (frente: radiador, mangueras, banda, batería; atrás y lados: llantas, escape, tanque). La carrocería se abolla y puede irse de lado: Beto la endereza en el taller. Las piezas dañadas las cambias tú.</li>
      <li><b>Animales:</b> en los ranchos hay vacas, burros y gallinas; a veces se cruzan el camino y se quedan parados. Toca el claxon (J) para que se quiten. Si atropellas una vaca o un burro, el dueño te cobra.</li>
      <li><b>Afinación:</b> con la llave (2), E en el carburador (mezcla) o en el distribuidor (tiempo), con el motor prendido. Mezcla rica = humo negro y gasta más; pobre = jalonea y se calienta. Tiempo adelantado = pistonea (daña el motor); atrasado = sin fuerza. Afinado se oye parejo.</li></ol>
      <h4>La vida en la casa</h4><ol>
      <li><b>Higiene:</b> te ensucias con el día, más trabajando abajo de los carros, cortando leña o en moto con lodo. Báñate en tu casa (regadera). Si hueles muy mal, los clientes pagan 20% menos.</li>
      <li><b>Cansancio:</b> con poca energía se oscurece la vista; muy cansado y manejando, cabeceas: cierras los ojos un momento y el volante se va de lado. Duerme en tu cama (escoges a qué hora despertar) o tómate un café.</li>
      <li><b>Cocina:</b> compra huevos, tortillas, frijoles, carne, queso y verdura en Abarrotes La Esperanza. Clic al refri con ellos en la mano para guardarlos; en la estufa cocinas. La comida casera llena más y te cura; "Lonche" te la llevas al trabajo. La estufa gasta gas: pide otro cilindro desde ahí.</li>
      <li><b>Recibos:</b> cada 7 días llegan los de luz (focos prendidos, refri y cargador) y agua (baños). Tienes 5 días para pagarlos en Abarrotes La Esperanza. Si no, te cortan: sin luz no prenden los focos ni el cargador y se echa a perder la carne y el queso; sin agua no hay regadera. Reconexión: $150.</li>
      <li><b>Temazcal:</b> con Doña Remedios, en el camino a El Ocotal (8 a 20 h, $180). Sales limpio, descansado y con más salud, y por 8 horas te cansas más despacio.</li></ol>
      <h4>Más trabajos y pasatiempos</h4><ol>
      <li><b>Tablero de avisos</b> (plaza de San Isidro): cada día hay mudanzas y trabajo de campo.</li>
      <li><b>Mudanzas:</b> los muebles quedan afuera de la casa de origen. Súbelos a la camioneta (G para soltarlos en la caja) y déjalos junto al buzón de la casa de destino. Cada golpe los maltrata y pagan menos.</li>
      <li><b>Trabajo de campo:</b> acarrea las pacas de la milpa al corral del rancho (el cercado junto a la casa). Pagan al terminar.</li>
      <li><b>Grúa:</b> Beto te manda por carros descompuestos. Compra una cadena de remolque en El Pistón, pon la parte de atrás de la camioneta frente al carro y E con la cadena en la mano. Llévalo al taller sin pasar de 80 km/h o se revienta la cadena.</li>
      <li><b>Lotería:</b> con Doña Lupe: cachitos ($30, sorteo cada 7 días) y raspaditos ($20, premio al instante).</li>
      <li><b>Pesca:</b> compra caña y lombrices en la tienda. Clic con las lombrices para guardarlas; con la caña en la mano, apunta al agua de la presa y haz clic. Cuando pique, clic rápido; luego sostén clic para jalar y suelta para que no se reviente el hilo (la barra en verde). Pican más temprano, al atardecer y con lluvia. Vende el pescado en la tienda o guárdalo en el refri y fríelo.</li></ol>
      <h4>Autobús (diésel, motor atrás)</h4><ol>
      <li><b>Comprarlo:</b> Don Fermín, en el Corralón El Fierro (al norte de San Isidro), lo vende en $8,000 y te lo lleva al tejabán de tu casa.</li>
      <li><b>Motor:</b> abre la tapa trasera (E). Empaque → culata diésel (8 tornillos) → 4 inyectores y el turbo encima. Filtro de diésel, marcha y batería a los lados.</li>
      <li><b>Enfriamiento y clima:</b> radiador a la izquierda, mangueras, alternador y compresor del clima abajo, luego la banda serpentina. El equipo de clima va arriba del motor.</li>
      <li><b>Líquidos:</b> 8 L de aceite (tapón amarillo del bloque), 10 L de anticongelante (tapón del radiador) y diésel en la bomba de la derecha de la gasolinera (tanque del lado izquierdo).</li>
      <li><b>¡No le eches gasolina!</b> Con gasolina en el tanque el diésel falla o no arranca (y la camioneta y la moto, igual con diésel). Para arreglarlo, E en el tapón del tanque → Vaciar el tanque.</li>
      <li><b>Llantas:</b> 4 llantas de 6 birlos. Con el bloque puesto se pueden quitar y poner; quita los bloques para manejar.</li>
      <li><b>Tapa del frente:</b> se abre como cofre (E). Adentro van la <b>válvula neumática de la puerta</b> (sin ella no abre ni el botón ni la palanca de afuera) y la <b>caja de fusibles</b> (sin ella no hay luces, clima ni botones).</li>
      <li><b>Válvula y chapa de afuera:</b> junto a la puerta, adelante. La palanca roja abre y cierra la puerta sin subirte; con la puerta cerrada, la chapa lo cierra con llave. Si lo dejas abierto lejos de tu casa, en la madrugada le pueden sacar diésel.</li>
      <li><b>Puerta:</b> una sola, adelante del lado derecho, con 4 tornillos en la bisagra. Sale hacia afuera y se recorre hacia atrás con el botón verde del tablero (X).</li>
      <li><b>Adentro:</b> sube por una puerta abierta y camina por el pasillo. Siéntate al volante (E). Solo te puedes levantar estando parado: si te levantas andando, frena solo.</li>
      <li><b>Viajes:</b> te llaman por teléfono (N). Recoge al grupo en la marca, abre la puerta para que suban y llévalos a sus paradas. Pagan más si llegas a tiempo, con el clima fresco (V) y sin ir con la puerta abierta.</li></ol>
      <p class="hand">Todo tornillo flojo se puede caer con el camino. ¡Aprieta todo!</p></div>`;
    } else {
      body = $('controlsTpl').innerHTML;
    }
    $('notesBody').innerHTML = `<div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>${body}`;
    $('notesBody').querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { this.notesTab = b.dataset.tab; this.renderNotes(); }));
  }
  slotName(s) {
    const map = { empaque: 'Empaque de culata', culata: 'Culata', tapa: 'Tapa de punterías', distribuidor: 'Distribuidor', cables: 'Cables de bujía', admision: 'Múltiple de admisión', carb: 'Carburador', filtro_aire: 'Filtro de aire', escape_mult: 'Múltiple de escape', escape: 'Tubo de escape', bomba_agua: 'Bomba de agua', alternador: 'Alternador', banda: 'Banda', radiador: 'Radiador', manguera_sup: 'Manguera superior', manguera_inf: 'Manguera inferior', marcha: 'Marcha', bateria: 'Batería', bomba_gas: 'Bomba de gasolina', filtro_aceite: 'Filtro de aceite', tapon: 'Tapón del cárter', susp: 'Suspensión', tanque: 'Tanque séptico', faros: 'Faros auxiliares' };
    if (s.id.startsWith('bujia')) return 'Bujía ' + s.id.slice(5);
    if (s.wheel !== undefined) return 'Llanta ' + ['delantera izq.', 'delantera der.', 'trasera izq.', 'trasera der.'][s.wheel];
    return map[s.id] || s.id;
  }

  buildMapImage() {
    // solo el relieve; caminos, casas y nombres se dibujan encima con el zoom
    const W = this.world, S = 800;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const wx = ((x + 0.5) / S) * 2 * HALF - HALF, wz = ((y + 0.5) / S) * 2 * HALF - HALF;
      const h = W.heightAt(wx, wz);
      const n = W.normalAt(wx, wz);
      const shade = 0.75 + n.x * 0.5 - n.z * 0.2;
      let r, g, b;
      if (W.isWater(wx, wz)) { r = 120; g = 160; b = 180; }
      else { const t = clamp((h + 20) / 120, 0, 1); r = lerp(206, 170, t); g = lerp(196, 150, t); b = lerp(150, 120, t); }
      const i = (y * S + x) * 4;
      img.data[i] = r * shade; img.data[i + 1] = g * shade; img.data[i + 2] = b * shade; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.mapBase = c;
    this.mapView = { zoom: 1, cx: 0, cz: 0 };
  }

  setupMapControls() {
    const cv = $('map'), V = () => this.mapView;
    const clampView = () => {
      const v = V(), half = HALF / v.zoom;
      v.zoom = clamp(v.zoom, 1, 10);
      v.cx = clamp(v.cx, -HALF + half, HALF - half);
      v.cz = clamp(v.cz, -HALF + half, HALF - half);
    };
    const zoomAt = (f, px, py) => {
      const v = V(), S = cv.width, k = (S / (2 * HALF)) * v.zoom;
      const wx = v.cx + (px - S / 2) / k, wz = v.cz + (py - S / 2) / k;
      v.zoom = clamp(v.zoom * f, 1, 10);
      const k2 = (S / (2 * HALF)) * v.zoom;
      v.cx = wx - (px - S / 2) / k2; v.cz = wz - (py - S / 2) / k2;
      clampView(); this.drawMap();
    };
    this.mapZoom = (f) => zoomAt(f, cv.width / 2, cv.height / 2);
    this.mapCenter = () => { const v = V(); v.zoom = Math.max(v.zoom, 3); v.cx = this.player.pos.x; v.cz = this.player.pos.z; clampView(); this.drawMap(); };
    this.mapAll = () => { Object.assign(V(), { zoom: 1, cx: 0, cz: 0 }); this.drawMap(); };
    const rel = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) }; };
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = rel(e); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, p.x, p.y); }, { passive: false });
    // arrastrar para mover, pellizcar con dos dedos para acercar
    const ptrs = new Map();
    let pinch = 0;
    cv.addEventListener('pointerdown', (e) => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (_) {} ptrs.set(e.pointerId, rel(e)); pinch = 0; });
    cv.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId)) return;
      const p = rel(e), prev = ptrs.get(e.pointerId);
      ptrs.set(e.pointerId, p);
      if (ptrs.size === 1) {
        const v = V(), k = (cv.width / (2 * HALF)) * v.zoom;
        v.cx -= (p.x - prev.x) / k; v.cz -= (p.y - prev.y) / k;
        clampView(); this.drawMap();
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) zoomAt(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch = d;
      }
    });
    const up = (e) => { ptrs.delete(e.pointerId); pinch = 0; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    $('mapIn').onclick = () => this.mapZoom(1.6);
    $('mapOut').onclick = () => this.mapZoom(1 / 1.6);
    $('mapMe').onclick = () => this.mapCenter();
    $('mapAll').onclick = () => this.mapAll();
  }

  drawMap() {
    const cv = $('map'), ctx = cv.getContext('2d');
    const short = innerHeight < 500;
    const S = Math.round(Math.min(short ? innerWidth - 200 : innerWidth * 0.94, innerHeight * (short ? 0.94 : 0.8), 900));
    this._labels = [];
    if (cv.width !== S) cv.width = cv.height = S;
    const v = this.mapView, z = v.zoom;
    const k = (S / (2 * HALF)) * z;
    const tx = (x) => (x - v.cx) * k + S / 2, ty = (zz) => (zz - v.cz) * k + S / 2;
    // relieve
    const B = this.mapBase, bs = B.width / (2 * HALF);
    const sx = (v.cx - HALF / z + HALF) * bs, sw = (2 * HALF / z) * bs;
    const sy = (v.cz - HALF / z + HALF) * bs;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(B, sx, sy, sw, sw, 0, 0, S, S);
    const W = this.world;
    // casas y edificios
    if (z >= 2.2) {
      ctx.fillStyle = 'rgba(92,64,44,0.75)';
      for (const f of W.footprints) {
        const x0 = tx(f.x0), y0 = ty(f.z0), w = (f.x1 - f.x0) * k, h = (f.z1 - f.z0) * k;
        if (x0 > S || y0 > S || x0 + w < 0 || y0 + h < 0) continue;
        ctx.fillRect(x0, y0, Math.max(1.5, w), Math.max(1.5, h));
      }
    }
    // caminos
    for (const r of W.roads) {
      const wpx = Math.max(r.type === 2 ? 3 : r.type === 3 ? 2 : 1.6, r.w * k);
      ctx.strokeStyle = r.type === 2 ? '#7a2a1a' : r.type === 3 ? '#555' : '#8a6a3a';
      ctx.lineWidth = wpx;
      ctx.setLineDash(r.type === 1 ? [Math.max(5, wpx * 2), Math.max(3, wpx * 1.2)] : []);
      ctx.beginPath();
      r.pts.forEach((p, i) => { i ? ctx.lineTo(tx(p.x), ty(p.z)) : ctx.moveTo(tx(p.x), ty(p.z)); });
      if (r.closed) ctx.closePath();
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const fs = Math.max(12, Math.min(18, S / 55));
    // lugares
    ctx.font = `600 ${fs}px Barlow Condensed, sans-serif`;
    const col = { home: '#1d4a2a', shop: '#16305e', gas: '#a01818', job: '#6a3a10', town: '#222', poi: '#333' };
    for (const p of W.places) {
      const x = tx(p.x), y = ty(p.z);
      if (x < -50 || y < -50 || x > S + 50 || y > S + 50) continue;
      ctx.fillStyle = col[p.kind] || '#222';
      ctx.beginPath(); ctx.arc(x, y, p.kind === 'town' ? 6 : 4 + Math.min(3, z * 0.4), 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      const showName = p.kind !== 'shop' || z >= 2.2;
      if (showName && !(p.kind === 'town' && z >= 4)) this.mapText(ctx, p.name, x, y - 12, col[p.kind] || '#222', p.kind === 'home' || p.kind === 'town');
    }
    // nombres de calles con zoom
    if (z >= 3.5) {
      ctx.font = `italic 600 ${fs * 0.85}px Barlow Condensed, sans-serif`; ctx.fillStyle = '#333';
      for (const r of W.roads) if (r.type === 3) { const m = r.pts[Math.floor(r.pts.length * 0.3)]; this.mapText(ctx, r.name, tx(m.x), ty(m.z) - 8, '#333'); }
    }
    ctx.font = `600 ${fs}px Barlow Condensed, sans-serif`;
    const st = this.state;
    const mark = (x, zz, c, label) => { ctx.fillStyle = c; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(tx(x), ty(zz), 6, 0, 7); ctx.fill(); ctx.stroke(); if (label) this.mapText(ctx, label, tx(x), ty(zz) + 16, '#111'); };
    st.deliveries.forEach((d) => mark(d.x, d.z, '#d07a10', 'Paquete'));
    st.septic.filter((s) => !s.done).forEach((d) => mark(d.x, d.z, '#5a3a8a', 'Fosa'));
    this.fase4MapMarks(mark);
    const vs = Math.min(2.2, 1 + (z - 1) * 0.15);
    this.busMapMarks(ctx, tx, ty, mark, vs);
    // camioneta y moto
    const T = this.truck;
    ctx.save(); ctx.translate(tx(T.pos.x), ty(T.pos.z)); ctx.rotate(-T.yaw); ctx.scale(vs, vs);
    ctx.fillStyle = '#2a4a6a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.fillRect(-4, -7, 8, 14); ctx.strokeRect(-4, -7, 8, 14); ctx.restore();
    const Mo = this.moto;
    ctx.save(); ctx.translate(tx(Mo.pos.x), ty(Mo.pos.z)); ctx.rotate(-Mo.yaw); ctx.scale(vs, vs);
    ctx.fillStyle = '#8e1f18'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.fillRect(-2.5, -6, 5, 12); ctx.strokeRect(-2.5, -6, 5, 12); ctx.restore();
    // tú
    const P = this.player;
    ctx.save(); ctx.translate(tx(P.pos.x), ty(P.pos.z)); ctx.rotate(-P.yaw + Math.PI); ctx.scale(vs, vs);
    ctx.fillStyle = '#e02020'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(6, -6); ctx.lineTo(0, -2); ctx.lineTo(-6, -6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    // escala
    const meters = [50, 100, 200, 500, 1000].find((m) => m * k > 70) || 1000;
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(10, S - 30, meters * k + 16, 22);
    ctx.fillStyle = '#222'; ctx.fillRect(18, S - 16, meters * k, 3);
    ctx.font = `600 13px Barlow Condensed, sans-serif`; ctx.textAlign = 'left';
    ctx.fillText(meters >= 1000 ? meters / 1000 + ' km' : meters + ' m', 18, S - 23);
    $('mapZoomLbl').textContent = 'x' + (Math.round(z * 10) / 10);
  }
  mapText(ctx, t, x, y, color, force) {
    // evita que los nombres se encimen: prueba arriba y abajo, y si no cabe lo omite
    const w = ctx.measureText(t).width + 6, h = 16;
    const L = this._labels || (this._labels = []);
    const free = (yy) => !L.some((r) => Math.abs(r.x - x) < (r.w + w) / 2 && Math.abs(r.y - yy) < h);
    let yy = y;
    if (!free(yy)) { if (free(y + 26)) yy = y + 26; else if (free(y - 16)) yy = y - 16; else if (!force) return; }
    L.push({ x, y: yy, w });
    y = yy;
    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(245,240,225,0.92)'; ctx.lineJoin = 'round';
    ctx.strokeText(t, x, y); ctx.fillStyle = color; ctx.fillText(t, x, y);
  }
}

// el autobús: comprarlo, manejarlo, caminar adentro y los viajes con pasajeros
Object.assign(Game.prototype, BusGame);
Object.assign(Game.prototype, Jobs4);
Object.assign(Game.prototype, Phone);
