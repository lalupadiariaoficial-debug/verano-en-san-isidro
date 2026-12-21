import { beamMesh, glowSprite, NIGHT } from './lights.js';
import * as THREE from 'three';
import { box, cyl, M } from './batch.js';
import { labelTex } from './textures.js';
import { PartHost, TRUCK_SLOTS, SEDAN_SLOTS, BOLT_MAX, DEFS, updateBoltVisual } from './parts.js';
import { clamp, lerp } from './util.js';
import { Wear, partQ, tuneFactor, tuneMix, tuneTim } from './wear.js';
import { alignPull, applyDentVisual } from './damage.js';

function mk(parent, g, m, x, y, z, rx = 0, ry = 0, rz = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  o.castShadow = shadow; o.receiveShadow = true;
  parent.add(o);
  return o;
}
function hitbox(parent, x, y, z, w, h, d, key, label) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.hit);
  m.position.set(x, y, z);
  m.userData.hit = { key, label };
  parent.add(m);
  return m;
}

const GEARS = ['R', 'N', '1', '2', '3', '4'];
const RATIO = { R: -3.3, N: 0, 1: 3.6, 2: 2.2, 3: 1.45, 4: 1.0 };
const FINAL = 3.9;

export class Truck {
  constructor(scene, world) {
    this.world = world;
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.body = new THREE.Group();
    this.root.add(this.body);
    scene.add(this.root);
    this.paint = new THREE.MeshPhysicalMaterial({ color: '#4d6a86', roughness: 0.55, metalness: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.5 });
    this.hits = [];
    this.buildBody();
    this.host = new PartHost('truck', this.body, TRUCK_SLOTS);
    for (const s of this.host.slots) s.parentObj = s.wheel !== undefined ? this.root : this.body;
    this.host.install = (s, item) => {
      s.item = item;
      item.loc = { t: 'slot', host: 'truck', slot: s.id };
      item.bolts.fill(0);
      s.parentObj.add(item.mesh);
      item.mesh.position.set(...s.pos);
      item.mesh.rotation.order = 'YXZ';
      item.mesh.rotation.set(...(s.rot || [0, 0, 0]));
      if (s.wheel !== undefined) item.mesh.position.y = item.def.radius || 0.38;
      updateBoltVisual(item);
      this.onPartsChanged();
    };
    this.host.remove = (s) => { const it = s.item; s.item = null; if (it) it.mesh.removeFromParent(); this.onPartsChanged(); return it; };
    // state
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.vel = new THREE.Vector2();
    this.vy = 0; this.bodyY = 0; this.pitch = 0; this.roll = 0; this.vp = 0; this.vr = 0;
    this.steer = 0;
    this.spin = 0;
    this.fluids = { oil: 0, coolant: 0, fuel: 0 };
    this.eng = { running: false, rpm: 0, temp: 22, gear: 1, crank: 0, shift: 0, gasket: 100, block: 100, seized: false, choke: false, throttle: 0 };
    this.ignition = false;
    this.lights = false;
    this.handbrake = true;
    this.blocks = [true, true, true, true];
    this.jackCorner = -1; this.jackH = 0; this.jackTarget = 0;
    this.tank = 0; // septic tank fill %
    this.lastWarn = {};
    this.km = 0;
    this.wear = new Wear(this, 'truck');
    this._n = new THREE.Vector3();
  }

  buildBody() {
    const B = this.body, P = this.paint;
    // el frente (cofre, salpicaderas, parrilla, defensa y faros) va en su propio grupo para poder quitarlo
    const F = (this.front = new THREE.Group());
    B.add(F);
    this.frontOff = false;
    // chassis
    for (const s of [-1, 1]) mk(B, box(0.12, 0.15, 5.0), M.metalDark, s * 0.45, 0.55, -0.1);
    mk(B, box(1.0, 0.1, 0.1), M.metalDark, 0, 0.55, 2.2);
    mk(B, box(1.0, 0.1, 0.1), M.metalDark, 0, 0.55, -2.3);
    // engine block, pan, gearbox, axles
    const iron = new THREE.MeshStandardMaterial({ color: '#3d3e40', roughness: 0.65, metalness: 0.75 });
    mk(B, box(0.55, 0.43, 0.72), iron, 0, 0.825, 1.62);
    mk(B, box(0.45, 0.11, 0.5), iron, 0, 0.555, 1.7);
    mk(B, cyl(0.14, 0.1, 0.8, 10), iron, 0, 0.72, 0.85, Math.PI / 2, 0, 0);
    mk(B, cyl(0.035, 0.035, 2.1, 8), M.metalDark, 0, 0.5, -0.45, Math.PI / 2 + 0.08, 0, 0);
    mk(B, cyl(0.05, 0.05, 1.5, 8), M.metalDark, 0, 0.38, -1.5, 0, 0, Math.PI / 2);
    mk(B, cyl(0.15, 0.15, 0.3, 12), M.metalDark, 0, 0.38, -1.5, 0, 0, Math.PI / 2);
    mk(B, cyl(0.045, 0.045, 1.5, 8), M.metalDark, 0, 0.38, 1.55, 0, 0, Math.PI / 2);
    mk(B, box(0.6, 0.3, 0.7), M.metalDark, 0.42, 0.62, -1.0);
    // cab panels
    mk(B, box(1.8, 0.05, 1.25), M.metalDark, 0, 0.8, 0.3);
    mk(B, box(1.7, 0.02, 1.15), M.rubber, 0, 0.83, 0.3);
    for (const s of [-1, 1]) {
      mk(B, box(0.06, 0.52, 1.25), P, s * 0.905, 1.03, 0.3);
      mk(B, box(0.07, 0.6, 0.07), P, s * 0.88, 1.56, 0.86, -0.3, 0, 0);
      mk(B, box(0.07, 0.6, 0.07), P, s * 0.88, 1.56, -0.29);
      mk(B, box(0.02, 0.48, 1.05), M.glassClear, s * 0.9, 1.56, 0.3, 0, 0, 0, false);
      mk(B, box(0.22, 0.56, 0.05), P, s * 0.79, 1.56, -0.31);
      // fenders
      mk(F, box(0.18, 0.56, 1.45), P, s * 0.86, 1.066, 1.65, 0.11, 0, 0);
      mk(F, box(0.22, 0.08, 0.9), P, s * 0.88, 0.8, 1.55);
      // bed sides
      mk(B, box(0.08, 0.5, 2.15), P, s * 0.87, 1.15, -1.42);
      mk(B, box(0.13, 0.26, 1.0), P, s * 0.97, 0.88, -1.5);
      mk(B, box(0.1, 0.1, 0.08), M.red, s * 0.8, 1.2, -2.52);
    }
    mk(B, box(1.8, 0.52, 0.05), P, 0, 1.03, -0.31);
    mk(B, box(1.36, 0.42, 0.02), M.glassClear, 0, 1.56, -0.31, 0, 0, 0, false);
    mk(B, box(1.8, 0.52, 0.05), M.metalDark, 0, 1.03, 0.93);
    mk(B, box(1.8, 0.07, 1.2), P, 0, 1.87, 0.27);
    mk(B, box(1.72, 0.6, 0.02), M.glassClear, 0, 1.56, 0.87, -0.3, 0, 0, false);
    // dashboard
    mk(B, box(1.74, 0.22, 0.32), M.blackPlastic, 0, 1.22, 0.76);
    mk(B, box(1.78, 0.14, 0.2), P, 0, 1.33, 0.86);
    const gauge = new THREE.MeshStandardMaterial({ color: '#e8e2cc', roughness: 0.4, map: labelTex('0  40  80  120', '#111', '#ddd') });
    mk(B, new THREE.CircleGeometry(0.065, 20), gauge, 0.42, 1.27, 0.595, 0, Math.PI, 0);
    mk(B, new THREE.CircleGeometry(0.045, 16), gauge, 0.27, 1.26, 0.598, 0, Math.PI, 0);
    // steering wheel
    this.wheelPivot = new THREE.Group();
    this.wheelPivot.position.set(0.42, 1.3, 0.52);
    this.wheelPivot.rotation.x = -1.1 + Math.PI / 2;
    B.add(this.wheelPivot);
    mk(this.wheelPivot, new THREE.TorusGeometry(0.17, 0.015, 8, 28), M.blackPlastic, 0, 0, 0);
    mk(this.wheelPivot, box(0.32, 0.03, 0.02), M.blackPlastic, 0, 0, 0);
    mk(B, cyl(0.025, 0.025, 0.35, 8), M.blackPlastic, 0.42, 1.24, 0.65, 0.45 + Math.PI / 2, 0, 0);
    // seat
    mk(B, box(1.6, 0.16, 0.55), M.fabric, 0, 1.0, -0.02);
    mk(B, box(1.6, 0.58, 0.12), M.fabric, 0, 1.33, -0.24, 0.12, 0, 0);
    // choke knob & gear stick
    this.chokeKnob = mk(B, cyl(0.015, 0.015, 0.05, 8), M.chrome, 0.15, 1.18, 0.6, Math.PI / 2, 0, 0);
    this.hits.push(hitbox(B, 0.15, 1.18, 0.6, 0.08, 0.08, 0.08, 'choke', 'Ahogador (choke)'));
    this.stick = mk(B, cyl(0.012, 0.012, 0.45, 6), M.chrome, 0.1, 1.05, 0.35, 0.3, 0, 0);
    mk(this.stick, new THREE.SphereGeometry(0.03, 8, 6), M.blackPlastic, 0, 0.23, 0);
    // hood
    this.hoodPivot = new THREE.Group();
    this.hoodPivot.position.set(0, 1.4, 0.93);
    F.add(this.hoodPivot);
    // el cofre baja hacia el frente (se ve mejor el camino y el motor)
    const hoodTilt = new THREE.Group(); hoodTilt.rotation.x = 0.11; this.hoodPivot.add(hoodTilt);
    mk(hoodTilt, box(1.78, 0.05, 1.47), P, 0, 0, 0.735);
    this.hoodOpenAmt = 0;
    // grille, lights, bumpers
    mk(F, box(1.5, 0.36, 0.04), M.grille, 0, 1.06, 2.4);
    mk(F, box(1.7, 0.22, 0.05), P, 0, 0.83, 2.39);
    this.headMat = new THREE.MeshStandardMaterial({ color: '#f4f0e0', emissive: '#fff2c0', emissiveIntensity: 0, roughness: 0.1 });
    for (const s of [-1, 1]) {
      mk(F, cyl(0.1, 0.1, 0.05, 16), M.chrome, s * 0.68, 1.08, 2.41, Math.PI / 2, 0, 0);
      mk(F, new THREE.CircleGeometry(0.085, 16), this.headMat, s * 0.68, 1.08, 2.44);
    }
    mk(F, box(1.98, 0.16, 0.12), M.chrome, 0, 0.72, 2.47);
    mk(B, box(1.98, 0.14, 0.12), M.chrome, 0, 0.72, -2.56);
    // bed
    mk(B, box(1.7, 0.05, 2.15), M.wood, 0, 0.9, -1.42);
    mk(B, box(1.74, 0.5, 0.08), P, 0, 1.15, -0.37);
    mk(B, box(1.74, 0.5, 0.06), P, 0, 1.15, -2.49);
    const plate = new THREE.MeshStandardMaterial({ map: labelTex('VBA-21-47', '#f0f0e8', '#1a2a6a'), roughness: 0.5 });
    mk(B, box(0.32, 0.16, 0.01), plate, 0, 0.9, -2.53);
    // blocks
    this.blockMeshes = [];
    const pos = [[0.62, 1.55], [-0.62, 1.55], [0.62, -1.5], [-0.62, -1.5]];
    pos.forEach(([x, z], i) => {
      const m = mk(this.root, box(0.24, 0.32, 0.4, 0.5), M.concrete, x, 0.16, z);
      this.blockMeshes.push(m);
      const h = hitbox(this.root, x, 0.2, z, 0.3, 0.4, 0.45, 'block', 'Quitar bloque');
      h.userData.hit.data = { i };
      this.hits.push(h);
      m.userData.hitRef = h;
    });
    // interaction hitboxes
    this.hits.push(hitbox(B, 0.97, 1.25, 0.3, 0.15, 0.9, 1.1, 'door', 'Subir a la camioneta'));
    this.hoodHit = hitbox(B, 0, 1.15, 2.47, 1.5, 0.45, 0.15, 'hood', 'Abrir / cerrar cofre');
    this.hits.push(this.hoodHit);
    // quitar el frente: desde el costado de las salpicaderas; ponerlo: desde el chasis de enfrente
    this.frontHits = [-1, 1].map((s) => hitbox(B, s * 0.97, 1.12, 1.65, 0.1, 0.5, 1.2, 'front', 'Quitar el frente'));
    this.frontBackHit = hitbox(B, 0, 0.66, 2.32, 1.7, 0.3, 0.22, 'front', 'Poner el frente');
    this.frontBackHit.layers.set(1);
    // zonas grandes: no deben tapar las piezas y tornillos que quedan detrás (radiador, mangueras...)
    [...this.frontHits, this.frontBackHit].forEach((h) => (h.userData.hit.low = true));
    this.hits.push(...this.frontHits, this.frontBackHit);
    this.hits.push(hitbox(B, 0.96, 1.0, -1.0, 0.12, 0.2, 0.2, 'fuelcap', 'Tanque de gasolina (ver / vaciar)'));
    mk(B, cyl(0.05, 0.05, 0.03, 12), M.metalDark, 0.93, 1.0, -1.0, 0, 0, Math.PI / 2);
    this.oilHit = hitbox(B, 0.08, 1.28, 1.77, 0.12, 0.08, 0.12, 'oilcap', 'Tapón de aceite');
    this.coolHit = hitbox(B, 0.2, 1.24, 2.31, 0.12, 0.1, 0.12, 'coolcap', 'Tapón del radiador');
    this.hits.push(this.oilHit, this.coolHit);
    this.hits.push(hitbox(B, 0, 1.0, -1.45, 1.7, 0.4, 2.1, 'bed', 'Caja de la camioneta'));
    this.hits[this.hits.length - 1].userData.hit.passive = true;
    // headlight spots
    this.spots = [];
    for (const s of [-1, 1]) {
      const sp = new THREE.SpotLight('#fff1d0', 0, 90, 0.55, 0.5, 1.2);
      sp.position.set(s * 0.68, 1.08, 2.45);
      sp.target.position.set(s * 0.5, 0.2, 14);
      B.add(sp); B.add(sp.target);
      this.spots.push(sp);
    }
    this.extraLight = new THREE.SpotLight('#ffffff', 0, 120, 0.6, 0.6, 1.1);
    this.extraLight.position.set(0, 2.05, 0.5);
    this.extraLight.target.position.set(0, 0, 20);
    B.add(this.extraLight); B.add(this.extraLight.target);
    this.root.traverse((o) => { if (o.isMesh && o.material !== M.hit) o.userData.truckBody = true; });
    // haz de luz visible y resplandor de los faros (solo se nota de noche)
    this.beams = []; this.glows = [];
    for (const s of [-1, 1]) {
      const bm = beamMesh(16, 3.2, '#fff0cc', 1);
      bm.position.set(s * 0.68, 1.08, 2.46);
      bm.rotation.x = 0.06;
      F.add(bm); this.beams.push(bm);
      const gl = glowSprite('#fff2d0', 0.9);
      gl.position.set(s * 0.68, 1.08, 2.5);
      F.add(gl); this.glows.push(gl);
    }
    this.tailGlows = [];
    for (const s of [-1, 1]) {
      const tg = glowSprite('#ff2a14', 0.45);
      tg.position.set(s * 0.8, 1.2, -2.58);
      B.add(tg); this.tailGlows.push(tg);
    }
  }

  placeAt(x, z, yaw) {
    this.pos.set(x, 0, z); this.yaw = yaw; this.vel.set(0, 0); this._snap = true;
  }

  setPaint(c) { this.paint.color.set(c); }

  // esa esquina está apoyada en un bloque o levantada con el gato (se puede quitar/poner la llanta)
  supported(i) { return this.blocks[i] || (this.jackCorner === i && this.jackH > 0.3); }
  // el frente está levantado con el gato (se alcanza el tapón del cárter y el filtro de aceite)
  frontUp() { return (this.jackCorner === 0 || this.jackCorner === 1) && this.jackH > 0.3; }

  // quitar o poner el frente completo (cofre, salpicaderas, parrilla, defensa y faros)
  setFront(off) {
    this.frontOff = !!off;
    this.front.visible = !off;
    // los hitboxes invisibles se apagan pasándolos a otra capa (el rayo solo ve la capa 0)
    this.hoodHit.layers.set(off ? 1 : 0);
    this.frontHits.forEach((h) => h.layers.set(off ? 1 : 0));
    this.frontBackHit.layers.set(off ? 0 : 1);
    if (off) this.host.hoodOpen = true; // sin cofre, el motor queda a la vista
  }

  onPartsChanged() {
    const s = this.host.slot('susp');
    this.lift = s?.item ? s.item.def.lift || 0 : 0;
  }

  wheelR(i) {
    const s = this.host.slots.find((q) => q.wheel === i);
    return s.item ? s.item.def.radius || 0.38 : 0;
  }

  // ---------- engine ----------
  engineStatus() {
    const H = this.host;
    // bujías gastadas cuentan a medias (el motor falla)
    const plugs = ['bujia1', 'bujia2', 'bujia3', 'bujia4'].reduce((a, id) => a + partQ(H, id), 0);
    const spark = H.ok('distribuidor') && H.ok('cables') ? plugs * Math.min(partQ(H, 'cables'), partQ(H, 'distribuidor')) : 0;
    const bat = H.slot('bateria').item;
    const batOk = bat && H.secure(H.slot('bateria'));
    const charge = bat ? bat.data.charge : 0;
    const fuelSys = H.ok('bomba_gas') && H.ok('carb') && H.ok('admision');
    const compress = H.ok('culata') && H.has('empaque') && H.slot('empaque').item.cond > 0 && this.eng.block > 0 && !this.eng.seized;
    const cooling = H.ok('radiador') && H.ok('manguera_sup') && H.ok('manguera_inf') && H.ok('bomba_agua') && H.ok('banda') && this.fluids.coolant > 3;
    return { plugs, spark, bat, batOk, charge, fuelSys, compress, cooling, starter: H.ok('marcha') };
  }

  powerFactor(st) {
    const H = this.host;
    let p = st.spark / 4;
    const carb = H.slot('carb').item, ex = H.slot('escape').item;
    if (carb) p *= carb.def.power || 1;
    if (ex && H.ok('escape')) p *= ex.def.power || 1;
    p *= H.ok('filtro_aire') ? 0.85 + 0.15 * partQ(H, 'filtro_aire') : 0.9;
    p *= tuneFactor(H);
    if (!H.ok('escape_mult')) p *= 0.85;
    if (this.eng.choke && this.eng.temp > 50) p *= 0.75;
    return p;
  }

  updateEngine(dt, keyHeld, throttle, game) {
    const e = this.eng, st = this.engineStatus(), H = this.host;
    const warn = (k, msg, every = 6) => { const t = performance.now() / 1000; if (!this.lastWarn[k] || t - this.lastWarn[k] > every) { this.lastWarn[k] = t; game.toast(msg); } };
    // leaks (always)
    if (!H.ok('tapon') && this.fluids.oil > 0) { this.fluids.oil = Math.max(0, this.fluids.oil - 1.2 * dt); warn('oilleak', 'Se está tirando el aceite por abajo del motor (tapón del cárter).'); }
    if (!H.ok('filtro_aceite') && this.fluids.oil > 0) { this.fluids.oil = Math.max(0, this.fluids.oil - (e.running ? 0.35 : 0.08) * dt); warn('oilleak2', 'Gotea aceite donde va el filtro de aceite.'); }
    if (!H.ok('radiador') && this.fluids.coolant > 0) { this.fluids.coolant = 0; warn('coolleak', 'El anticongelante se fue directo al suelo: falta el radiador o está flojo.'); }
    if ((!H.ok('manguera_sup') || !H.ok('manguera_inf')) && this.fluids.coolant > 0) { this.fluids.coolant = Math.max(0, this.fluids.coolant - 0.6 * dt); warn('hoseleak', 'Se sale el anticongelante por las mangueras.'); }
    this.wear.tick(dt, game, e.rpm / 5000);
    const bat = st.bat;
    // ignition drain
    if (bat && st.batOk && this.ignition && !e.running) bat.data.charge = Math.max(0, bat.data.charge - (this.lights ? 0.25 : 0.03) * dt);
    if (!e.running) {
      e.rpm = Math.max(0, e.rpm - 1500 * dt);
      const canCrank = this.ignition && st.batOk && st.charge > 8 && st.starter && game.hasKeys;
      if (keyHeld && this.ignition && !canCrank) {
        if (!game.hasKeys) warn('nokeys', 'No traes las llaves de la camioneta.');
        else if (!st.bat) warn('nobat', 'Nada... no hay batería.', 3);
        else if (!st.batOk) warn('batloose', 'Clic... la batería está floja (aprieta las terminales).', 3);
        else if (st.charge <= 8) warn('batdead', 'Clic, clic... la batería está descargada.', 3);
        else if (!st.starter) warn('nostart', 'No hace nada. Revisa la marcha.', 3);
        game.audio?.click();
      }
      if (keyHeld && canCrank) {
        bat.data.charge = Math.max(0, bat.data.charge - 2.5 * dt);
        e.rpm = 220 + Math.sin(performance.now() / 40) * 60;
        e.crank += dt;
        game.audio?.crank(true);
        if (e.crank > 0.7) {
          e.crank = 0;
          const bad = this.badFuel();
          const fuelOk = st.fuelSys && this.fluids.fuel > 0.05 && bad < 0.12;
          if (st.spark >= 2 && fuelOk && st.compress) {
            const cold = e.temp < 45;
            const tune = Math.max(0.35, 1 - 0.05 * (Math.abs(tuneMix(H)) + Math.abs(tuneTim(H))));
            const p = (cold ? (e.choke ? 0.6 : 0.15) : e.choke ? 0.3 : 0.75) * tune * Math.min(1, st.spark / 3.6);
            if (Math.random() < p) { e.running = true; e.rpm = 1200; game.audio?.crank(false); game.toast(st.spark < 4 ? 'Arrancó... pero tiembla, le falla un cilindro.' : '¡Arrancó!'); }
          } else {
            if (!fuelOk) warn('nofuel', bad >= 0.12 && st.fuelSys && this.fluids.fuel > 0.05 ? 'Gira pero no arranca: el tanque tiene diésel. Vacía el tanque (E en el tapón de la gasolina).' : 'Gira pero no arranca: no le llega gasolina.', 4);
            else if (st.spark < 2) warn('nospark', 'Gira pero no arranca: no hay chispa (bujías, cables, distribuidor).', 4);
            else warn('nocomp', 'Gira pero no arranca: no tiene compresión (culata/empaque).', 4);
          }
        }
      } else game.audio?.crank(false);
    } else {
      game.audio?.crank(false);
      // stall conditions
      let stall = null;
      if (!this.ignition) stall = '';
      else if (this.fluids.fuel <= 0) stall = 'Se acabó la gasolina.';
      else if (this.badFuel() > 0.03 && Math.random() < (this.badFuel() >= 0.12 ? 0.5 : 0.04) * dt) stall = 'El motor tosió y se apagó: le echaste diésel. Vacía el tanque (E en el tapón de la gasolina).';
      else if (!st.fuelSys) stall = 'El motor se apagó: falla en el sistema de gasolina.';
      else if (st.spark < 2) stall = 'El motor se apagó: no hay chispa.';
      else if (!st.compress) stall = e.seized ? '¡El motor se desbieló!' : 'El motor se apagó: perdió compresión.';
      if (stall !== null) { e.running = false; if (stall) game.toast(stall); return; }
      // temperature
      const mix = tuneMix(H), tim = tuneTim(H);
      const heat = 0.35 + (e.rpm / 5000) * 1.6 * (0.4 + throttle) + 0.05 * Math.max(0, -mix) + 0.05 * Math.max(0, -tim);
      if (tim >= 3 && throttle > 0.6 && e.rpm > 2000) warn('knock', '¡Tin-tin-tin! El motor pistonea al acelerar: el tiempo del distribuidor está muy adelantado.', 25);
      if (this.fluids.oilQ < 20 && this.fluids.oil > 0.5) warn('dirtyoil', 'Se prendió el foco del aceite: está muy sucio. Cambia aceite y filtro antes de que se dañe el motor.', 60);
      const cool = st.cooling ? Math.max(0, (e.temp - 82) * 0.12) : 0.02 * (e.temp - 25);
      e.temp += (heat - cool) * dt;
      if (e.temp > 112) {
        warn('hot', '¡El motor se está sobrecalentando! Sale vapor del cofre.', 5);
        const g = H.slot('empaque').item;
        if (g) g.cond = Math.max(0, g.cond - 3 * dt);
        if (g && g.cond <= 0) { e.running = false; game.toast('¡Se botó el empaque de culata! Hay que cambiarlo.'); }
      }
      // oil
      if (this.fluids.oil < 1) {
        e.block = Math.max(0, e.block - 6 * dt);
        warn('nooil', '¡Golpeteo en el motor! No tiene aceite.', 4);
        if (e.block <= 0) { e.seized = true; e.running = false; game.toast('¡El motor se desbieló por falta de aceite! Llévalo al taller de los Ríos.'); }
      }
      // charging
      if (bat) {
        if (H.ok('alternador') && H.ok('banda')) bat.data.charge = Math.min(100, bat.data.charge + 0.5 * dt * partQ(H, 'banda'));
        else bat.data.charge = Math.max(0, bat.data.charge - (this.lights ? 0.3 : 0.08) * dt);
      }
      if (!H.ok('banda') || !H.ok('alternador')) warn('charge', 'Se prendió el foco de la batería: no está cargando.', 30);
      else if (partQ(H, 'banda') < 1 && throttle > 0.5) warn('squeal', '¡Iiiiih! Chilla la banda: ya está gastada, cámbiala antes de que se reviente.', 40);
      const used = Math.min(this.fluids.fuel, (0.0006 + 0.012 * throttle * (e.rpm / 5000)) * dt * (1 + 0.07 * Math.max(0, mix)));
      if (this.fluids.wrong) this.fluids.wrong = Math.max(0, this.fluids.wrong - used * this.badFuel());
      this.fluids.fuel -= used;
    }
    if (!e.running) e.temp += (24 - e.temp) * 0.004 * dt;
  }

  // ---------- physics ----------
  update(dt, input, driving, game) {
    const e = this.eng, W = this.world;
    // gato: sube y baja poco a poco (bombeando)
    if (this.jackCorner < 0) this.jackTarget = 0;
    this.jackH += clamp(this.jackTarget - this.jackH, -0.3 * dt, 0.16 * dt);
    if (this.jackCorner < 0 && this.jackH <= 0.001) this.jackH = 0;
    // hood anim
    const target = this.host.hoodOpen ? 1 : 0;
    this.hoodOpenAmt += (target - this.hoodOpenAmt) * Math.min(1, dt * 5);
    this.hoodPivot.rotation.x = -1.35 * this.hoodOpenAmt;
    // inputs
    let throttle = 0, brake = 0, steerIn = 0;
    if (driving) {
      throttle = input.fwd ? 1 : 0;
      brake = input.back ? 1 : 0;
      steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      if (input.steerAxis !== undefined) { steerIn = input.steerAxis; throttle = input.thrAxis; brake = input.brakeAxis; }
    }
    e.throttle = throttle;
    this.updateEngine(dt, driving && input.key, throttle, game);
    const st = this.engineStatus();
    // wheels state
    const wheelsIn = [0, 1, 2, 3].map((i) => this.wheelR(i) > 0);
    const onBlocks = this.blocks.some((b) => b);
    const speedAbs = this.vel.length();
    const steerMax = Math.min(0.62 / (1 + speedAbs * 0.06), Math.atan((3.05 * 8) / Math.max(1, speedAbs * speedAbs)));
    // carrocería chueca: se va de lado (más se nota a velocidad)
    const pull = driving && speedAbs > 2 ? alignPull(this) : 0;
    this.steer += (steerIn * steerMax + pull - this.steer) * Math.min(1, dt * 5);
    // ground
    const fwd = new THREE.Vector2(Math.sin(this.yaw), Math.cos(this.yaw));
    const left = new THREE.Vector2(Math.cos(this.yaw), -Math.sin(this.yaw));
    let vf = this.vel.dot(fwd), vl = this.vel.dot(left);
    const n = W.normalAt(this.pos.x, this.pos.z, this._n);
    const surf = W.surfaceAt(this.pos.x, this.pos.z);
    const tt = this.host.slot('wFL').item?.def.offroad;
    const grass = surf === 0 || surf === 1;
    const mass = 1750 + (this.tank || 0) * 12 + (this.carga || 0);
    // con carga la suspensión se hunde (más atrás, donde va la caja)
    const sag = Math.min(1.2, (this.carga || 0) / 600) * 0.07;
    let F = 0;
    // engine/gear
    const gear = GEARS[e.gear];
    const ratio = RATIO[gear] * FINAL;
    const R = 0.38;
    e.shift = Math.max(0, e.shift - dt);
    if (e.running) {
      const idle = e.choke ? 1150 : 850;
      if (gear === 'N' || e.shift > 0) {
        e.rpm += (idle + throttle * 4300 - e.rpm) * Math.min(1, dt * (throttle ? 3 : 2));
      } else {
        const wheelRpm = (vf / R) * 60 / (2 * Math.PI);
        const rpmW = Math.abs(wheelRpm * ratio);
        if (rpmW < 1100) e.rpm += (Math.max(rpmW, idle + throttle * 1400) - e.rpm) * Math.min(1, dt * 6);
        else e.rpm = rpmW;
        let thr = throttle;
        if (e.rpm > 5300) thr = 0;
        const curve = 0.62 + 0.38 * Math.sin(clamp((e.rpm - 900) / 4200, 0, 1) * Math.PI);
        const torque = 255 * curve * this.powerFactor(st) * thr - (thr === 0 && e.rpm > 1300 ? 25 : 0);
        F += (torque * ratio * 0.85) / R;
        if (onBlocks || !wheelsIn[2] || !wheelsIn[3]) F = 0;
      }
      e.rpm = clamp(e.rpm, 0, 5600);
    }
    // brakes and resistances
    const brakeF = 11000 * brake + (this.handbrake ? 9000 : 0);
    if (Math.abs(vf) > 0.3) F -= Math.sign(vf) * brakeF;
    else if (brakeF > 0 && Math.abs(F) < brakeF) { F = 0; vf *= 0.5; }
    // mojado: la tierra y el pasto se hacen lodo (las llantas todo terreno lo aguantan mejor)
    const wet = W.wet || 0, mud = grass ? wet * (surf === 0 ? 1 : 0.6) : 0;
    const crr = (grass ? (tt ? 0.035 : 0.05) : 0.016) * (1 + mud * (tt ? 1.1 : 2.2));
    // tracción: en lodo las llantas patinan si le exiges mucho
    const mu = grass ? 0.75 - mud * (tt ? 0.25 : 0.4) : 0.95 - wet * 0.2;
    const Fmax = mu * mass * 9.81;
    if (Math.abs(F) > Fmax && throttle > 0.3) { F = Math.sign(F) * Fmax; if (mud > 0.4 && Math.abs(vf) < 3) game.warnOnce?.('mudspin', 'Las llantas patinan en el lodo. Acelera suavecito; con llantas todo terreno sales mejor.', 20); }
    F -= Math.sign(vf) * crr * mass * 9.81 * (Math.abs(vf) > 0.05 ? 1 : 0);
    F -= 1.6 * vf * Math.abs(vf);
    const missing = wheelsIn.filter((w) => !w).length;
    if (missing && !onBlocks) F -= vf * 2500 * missing;
    // slope
    const sinYaw = Math.sin(this.yaw), cosYaw = Math.cos(this.yaw);
    const aSlope = 9.81 * n.y * (n.x * sinYaw + n.z * cosYaw);
    const aLat = 9.81 * n.y * (n.x * cosYaw - n.z * sinYaw);
    if (onBlocks) { vf = 0; vl = 0; }
    else {
      let a = F / mass + aSlope;
      if (Math.abs(vf) < 0.3 && (this.handbrake || brake) && Math.abs(aSlope) < 3.5 && !throttle) { a = 0; vf *= 0.8; }
      vf += a * dt;
      vl += aLat * dt;
      // llantas lisas agarran menos
      const tq = ['wFL', 'wFR', 'wRL', 'wRR'].reduce((a, id) => a + (this.host.slot(id).item ? Math.min(1, 0.55 + this.host.slot(id).item.cond / 100) : 1), 0) / 4;
      let grip = (grass ? (tt ? 7 : 5) : 9) * tq * (1 - (grass ? mud * (tt ? 0.3 : 0.5) : wet * 0.25));
      if (this.handbrake && Math.abs(vf) > 3) grip = 1.4;
      vl *= Math.exp(-grip * dt);
      // yaw
      const frontOk = wheelsIn[0] && wheelsIn[1];
      const yawRate = frontOk ? (vf * Math.tan(this.steer)) / 3.05 : 0;
      this.yaw += yawRate * dt;
    }
    const f2 = new THREE.Vector2(Math.sin(this.yaw), Math.cos(this.yaw)), l2 = new THREE.Vector2(Math.cos(this.yaw), -Math.sin(this.yaw));
    this.vel.copy(f2.multiplyScalar(vf)).add(l2.multiplyScalar(vl));
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.y * dt;
    this.collide(game, dt);
    // vertical / orientation from 4 corners
    const C = [[0.8, 1.55], [-0.8, 1.55], [0.8, -1.5], [-0.8, -1.5]];
    const h = C.map(([lx, lz], i) => {
      const wx = this.pos.x + lx * cosYaw + lz * sinYaw, wz = this.pos.z - lx * sinYaw + lz * cosYaw;
      const g = W.groundAt(wx, wz, this.pos.y + 1.2);
      let hh;
      if (this.blocks[i]) hh = g;
      else { const r = this.wheelR(i); hh = r ? g + (r - 0.38) : g - 0.24; }
      // el gato empuja esa esquina hacia arriba
      if (!this.blocks[i]) hh -= (i < 2 ? 0.3 : 1.6) * sag;
      if (i === this.jackCorner) hh = Math.max(hh, g - 0.2 + this.jackH);
      return hh;
    });
    const lift = this.lift || 0;
    const targetY = (h[0] + h[1] + h[2] + h[3]) / 4;
    const tp = Math.atan2((h[0] + h[1]) / 2 - (h[2] + h[3]) / 2, 3.05);
    const tr = Math.atan2((h[0] + h[2]) / 2 - (h[1] + h[3]) / 2, 1.6);
    const k = 70, c = 11;
    if (this._snap) { this.pos.y = targetY; this.pitch = tp; this.roll = tr; this.vy = this.vp = this.vr = 0; this._snap = false; }
    this.vy += ((targetY - this.pos.y) * k - this.vy * c) * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y < targetY - 0.25) { this.pos.y = targetY - 0.25; this.vy = Math.max(0, this.vy); }
    this.vp += ((tp - this.pitch) * k - this.vp * c) * dt; this.pitch += this.vp * dt;
    this.vr += ((tr - this.roll) * k - this.vr * c) * dt; this.roll += this.vr * dt;
    this.root.position.copy(this.pos);
    this.root.rotation.set(-this.pitch, this.yaw, this.roll);
    this.body.position.y = lift;
    for (let i = 0; i < 4; i++) {
      this.blockMeshes[i].visible = this.blocks[i];
      this.blockMeshes[i].userData.hitRef.visible = this.blocks[i];
    }
    // wheels anim
    this.spin += (vf / R) * dt;
    for (const s of this.host.slots) {
      if (s.wheel === undefined || !s.item) continue;
      const m = s.item.mesh;
      const right = s.wheel % 2 === 1;
      const steer = s.wheel < 2 ? this.steer : 0;
      m.rotation.set(right ? -this.spin : this.spin, (right ? Math.PI : 0) + steer, 0);
      m.position.y = (s.item.def.radius || 0.38) + (s.wheel < 2 ? 0.3 : 1.6) * sag;
    }
    this.wheelPivot.rotation.z = -this.steer * 2.5;
    // lights
    const batOk = st.batOk && st.charge > 3;
    const lightsOn = this.lights && batOk && !this.frontOff;
    this.headMat.emissiveIntensity = lightsOn ? 3 : 0;
    // con el frente muy golpeado se rompe un faro
    const oneOut = (this.dent?.front || 0) > 0.45;
    this.spots.forEach((s, i) => (s.intensity = lightsOn && !(oneOut && i === 0) ? 160 : 0));
    if (this.beams) {
      const dk = NIGHT.u.value;
      this.beams.forEach((b) => { b.material.uniforms.uOn.value = lightsOn ? 1 : 0; b.visible = lightsOn && dk > 0.02; });
      this.glows.forEach((g) => { g.material.opacity = lightsOn ? 0.35 + 0.65 * dk : 0; g.visible = lightsOn; });
      this.tailGlows.forEach((g) => { g.material.opacity = lightsOn ? 0.25 + 0.6 * dk : 0; g.visible = lightsOn; });
    }
    if (this.extraLight) this.extraLight.intensity = lightsOn && this.host.ok('faros') ? 200 : 0;
    // loose parts fall off when moving
    if (Math.abs(vf) > 4) {
      for (const s of this.host.slots) {
        if (!s.item || !s.item.bolts.length) continue;
        const loose = this.host.looseness(s);
        if (loose <= 0) continue;
        if (this.host.dependents(s).length) continue;
        const p = loose * Math.abs(vf) * 0.004 * dt * (s.wheel !== undefined ? 1.5 : 1);
        if (Math.random() < p) game.partFell(this, s);
      }
    }
    // gear stick visual
    this.stick.rotation.x = 0.3 + (e.gear - 1) * 0.08;
    this.chokeKnob.position.z = e.choke ? 0.56 : 0.6;
    return { speed: Math.abs(vf) * 3.6, vf, rpm: e.rpm, gear, throttle };
  }

  collide(game, dt) {
    const W = this.world, out = this._co || (this._co = []);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    for (const lz of [1.6, 0, -1.6]) {
      const r = 1.0;
      const cx = this.pos.x + lz * sy, cz = this.pos.z + lz * cy;
      let px = 0, pz = 0;
      W.boxes.query(cx, cz, r + 1, out);
      for (const b of out) {
        if (b.y1 < this.pos.y + 0.3 || b.y0 > this.pos.y + 2) continue;
        const qx = clamp(cx, b.x0, b.x1), qz = clamp(cz, b.z0, b.z1);
        let dx = cx - qx, dz = cz - qz, d = Math.hypot(dx, dz);
        if (d < r) {
          if (d < 1e-4) { dx = 0; dz = 1; d = 0; } else { dx /= d; dz /= d; }
          this.push(dx, dz, r - d, game);
        }
      }
      W.circles.query(cx, cz, r + 2, out);
      for (const c of out) {
        let dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz);
        if (d < r + c.r && d > 1e-4) this.push(dx / d, dz / d, r + c.r - d, game);
      }
      for (const o of game.dynamicObstacles || []) {
        let dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz);
        if (d < r + o.r && d > 1e-4) { if (o.animal) game.onAnimalHit?.(o.animal, this.vel.length()); this.push(dx / d, dz / d, r + o.r - d, game); }
      }
    }
  }
  push(nx, nz, pen, game) {
    this.pos.x += nx * pen; this.pos.z += nz * pen;
    const vn = this.vel.x * nx + this.vel.y * nz;
    if (vn < 0) {
      this.vel.x -= nx * vn * 1.25; this.vel.y -= nz * vn * 1.25;
      if (-vn > 5) game.crash(this, -vn, nx, nz);
    }
  }

  // footprint test for player collision (local OBB)
  toLocal(x, z) {
    const dx = x - this.pos.x, dz = z - this.pos.z;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return { x: dx * cy - dz * sy, z: dx * sy + dz * cy };
  }
  toWorld(lx, lz) {
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return { x: this.pos.x + lx * cy + lz * sy, z: this.pos.z - lx * sy + lz * cy };
  }
  shiftUp() { if (this.eng.gear < GEARS.length - 1) { this.eng.gear++; this.eng.shift = 0.3; } }
  shiftDown() { if (this.eng.gear > 0) { if (GEARS[this.eng.gear - 1] === 'R' && Math.abs(this.vel.length()) > 1.5) return; this.eng.gear--; this.eng.shift = 0.3; } }
  get gearName() { return GEARS[this.eng.gear]; }
  // fracción del tanque que es diésel (combustible equivocado)
  badFuel() { const F = this.fluids; return F.fuel > 0.05 ? (F.wrong || 0) / F.fuel : 0; }

  serialize() {
    return { pos: this.pos.toArray(), yaw: this.yaw, fluids: this.fluids, eng: { temp: this.eng.temp, gear: this.eng.gear, gasket: this.eng.gasket, block: this.eng.block, seized: this.eng.seized, choke: this.eng.choke }, blocks: this.blocks, km: this.km, dent: this.dent, tank: this.tank, paint: '#' + this.paint.color.getHexString(), hood: this.host.hoodOpen, hb: this.handbrake, frontOff: this.frontOff };
  }
  load(d) {
    this.pos.fromArray(d.pos); this.yaw = d.yaw; Object.assign(this.fluids, d.fluids); Object.assign(this.eng, d.eng);
    if (d.fluids.oilQ === undefined) delete this.fluids.oilQ;
    this._snap = true; this.vel.set(0, 0);
    this.blocks = d.blocks; this.km = d.km || 0; this.dent = d.dent || { front: 0, rear: 0, left: 0, right: 0 }; applyDentVisual(this); this.tank = d.tank || 0; this.setPaint(d.paint); this.host.hoodOpen = d.hood; this.handbrake = d.hb ?? true;
    this.setFront(!!d.frontOff);
  }
}

// ---------------- simple sedan (customers & traffic) ----------------
export function buildSedan(color, withWheels = true) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const body = new THREE.Group();
  root.add(body);
  const P = new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, metalness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  mk(body, box(1.68, 0.5, 4.3), P, 0, 0.62, 0);
  mk(body, box(1.5, 0.45, 2.0), P, 0, 1.1, -0.25);
  mk(body, box(1.52, 0.38, 1.9), M.glass, 0, 1.1, -0.25);
  mk(body, box(1.46, 0.06, 1.85), P, 0, 1.34, -0.25);
  mk(body, box(1.72, 0.12, 0.12), M.chrome, 0, 0.45, 2.15);
  mk(body, box(1.72, 0.12, 0.12), M.chrome, 0, 0.45, -2.15);
  const lm = new THREE.MeshStandardMaterial({ color: '#fff6dd', emissive: '#ffe9b0', emissiveIntensity: 0.0 });
  for (const s of [-1, 1]) {
    mk(body, box(0.3, 0.12, 0.03), lm, s * 0.6, 0.72, 2.16);
    mk(body, box(0.3, 0.1, 0.03), M.red, s * 0.6, 0.72, -2.16);
  }
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, 0.875, 0.75);
  body.add(hoodPivot);
  mk(hoodPivot, box(1.6, 0.04, 1.35), P, 0, 0, 0.675);
  const iron = new THREE.MeshStandardMaterial({ color: '#3d3e40', roughness: 0.65, metalness: 0.75 });
  mk(body, box(0.45, 0.38, 0.55), iron, 0, 0.62, 1.5);
  const wheels = [];
  if (withWheels) {
    for (const [x, z] of [[0.74, 1.3], [-0.74, 1.3], [0.74, -1.3], [-0.74, -1.3]]) {
      const w = DEFS.llanta_auto.build();
      w.position.set(x, 0.31, z);
      if (x < 0) w.rotation.y = Math.PI;
      root.add(w);
      wheels.push(w);
    }
  }
  return { root, body, hoodPivot, wheels, paint: P, lightMat: lm };
}

export class CustomerCar {
  constructor(scene, color) {
    const s = buildSedan(color, false);
    Object.assign(this, s);
    scene.add(this.root);
    this.host = new PartHost('customer', this.root, SEDAN_SLOTS);
    this.hits = [];
    const h1 = hitbox(this.body, 0, 0.75, 2.2, 1.4, 0.3, 0.15, 'hood', 'Abrir / cerrar cofre');
    h1.userData.hit.car = this;
    this.hits.push(h1);
    this.blocks = [];
    for (const [x, z] of [[0.55, 1.3], [-0.55, 1.3], [0.55, -1.3], [-0.55, -1.3]]) mk(this.root, box(0.24, 0.32, 0.4, 0.5), M.concrete, x, 0.16, z);
    this.openAmt = 0;
  }
  update(dt) {
    this.openAmt += ((this.host.hoodOpen ? 1 : 0) - this.openAmt) * Math.min(1, dt * 5);
    this.hoodPivot.rotation.x = -1.1 * this.openAmt;
  }
  dispose() { this.root.removeFromParent(); }
}
