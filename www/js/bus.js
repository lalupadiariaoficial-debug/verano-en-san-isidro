// Autobús moderno con motor diésel atrás, clima, puertas con botón e interior caminable.
import * as THREE from 'three';
import { box, cyl, M, Batcher } from './batch.js';
import { labelTex } from './textures.js';
import { Wear, partQ } from './wear.js';
import { alignPull } from './damage.js';
import { PartHost, BUS_SLOTS, updateBoltVisual } from './parts.js';
import { beamMesh, glowSprite, NIGHT } from './lights.js';
import { clamp } from './util.js';

export const BUS_F = 0.85; // altura del piso por dentro
export const BUS_TANK = 200, BUS_OIL = 8, BUS_COOL = 10;
const GEARS = ['R', 'N', 'D'];
const AUTO = [3.4, 2.0, 1.35, 1.0, 0.76];
const FINAL = 5.0, R = 0.5, WB = 5.6, TRACK = 2.16;
const CORN = [[1.08, 3.0], [-1.08, 3.0], [1.08, -2.6], [-1.08, -2.6]];
// hx/hz para chocar con la gente
export const BUS_HX = 1.3, BUS_HZ = 5.05;

// asientos (todos miran hacia adelante, +z)
export const BUS_SEATS = [];
{
  const rows = [3.0, 2.24, 1.48, 0.72, -0.04, -0.8, -1.56, -2.32, -3.08];
  for (const z of rows) for (const x of [0.55, 0.98]) BUS_SEATS.push({ x, z });
  for (const z of rows) for (const x of [-0.55, -0.98]) BUS_SEATS.push({ x, z });
}
// zonas donde se puede caminar adentro (posición del centro de la persona)
const WALK = [
  { x0: -0.3, x1: 0.3, z0: -3.15, z1: 3.62 },
  { x0: -1.02, x1: 0.36, z0: 3.58, z1: 4.5 },
];
// una sola puerta adelante (del lado derecho, x negativa): z del centro y el hueco
export const BUS_DOORS = [{ z: 4.05, z0: 3.62, z1: 4.48 }];

function hitbox(parent, x, y, z, w, h, d, key, label, data) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.hit);
  m.position.set(x, y, z);
  m.userData.hit = { key, label, data };
  parent.add(m);
  return m;
}

export class Bus {
  constructor(scene, world) {
    this.world = world;
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.body = new THREE.Group();
    this.root.add(this.body);
    scene.add(this.root);
    this.paint = new THREE.MeshPhysicalMaterial({ color: '#ddd6c3', roughness: 0.5, metalness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.4 });
    this.seatMat = new THREE.MeshStandardMaterial({ color: '#46505c', roughness: 0.95 });
    this.hits = [];
    this.buildBody();
    this.host = new PartHost('bus', this.body, BUS_SLOTS);
    for (const s of this.host.slots) s.parentObj = s.wheel !== undefined ? this.root : this.body;
    this.host.install = (s, item) => {
      s.item = item;
      item.loc = { t: 'slot', host: 'bus', slot: s.id };
      item.bolts.fill(0);
      s.parentObj.add(item.mesh);
      item.mesh.position.set(...s.pos);
      item.mesh.rotation.order = 'YXZ';
      item.mesh.rotation.set(...(s.rot || [0, 0, 0]));
      item.mesh.scale.setScalar(1);
      if (s.wheel !== undefined) item.mesh.position.y = item.def.radius || R;
      updateBoltVisual(item);
      this.onPartsChanged();
    };
    this.host.remove = (s) => { const it = s.item; s.item = null; if (it) it.mesh.removeFromParent(); this.onPartsChanged(); return it; };
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.vel = new THREE.Vector2();
    this.vy = 0; this.pitch = 0; this.roll = 0; this.vp = 0; this.vr = 0;
    this.steer = 0; this.spin = 0;
    this.fluids = { oil: 0, coolant: 0, fuel: 0 };
    this.eng = { running: false, rpm: 0, temp: 24, gear: 1, auto: 1, crank: 0, shift: 0, block: 100, seized: false, throttle: 0 };
    this.ignition = false; this.lights = false; this.handbrake = true;
    this.blocks = [true, true, true, true];
    this.jackCorner = -1; this.jackH = 0; this.jackTarget = 0;
    this.doorsOpen = false; this.doorAmt = 0; this.locked = false;
    this.ac = false; this.cabinT = 30; this.lux = false;
    this.setT = 22; this.fan = false; // clima: temperatura deseada y ventiladores de recirculación
    this.bump = 0; this.comfort = 1;
    this.lastWarn = {};
    this.km = 0;
    this.wear = new Wear(this, 'bus');
    this._n = new THREE.Vector3();
    this.onPartsChanged();
  }

  // ---------------- modelo ----------------
  buildBody() {
    const Bd = this.body, P = this.paint, F = BUS_F;
    const B = new Batcher(); B.setBase(0, 0, 0, 0);
    const tint = new THREE.MeshPhysicalMaterial({ color: '#18242a', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.74, envMapIntensity: 1.6, depthWrite: false });
    const red = new THREE.MeshStandardMaterial({ color: '#b0141e', roughness: 0.35, metalness: 0.25 });
    const floorM = new THREE.MeshStandardMaterial({ color: '#3b4046', roughness: 0.9 });
    const panel = new THREE.MeshStandardMaterial({ color: '#d8dad6', roughness: 0.7 });
    const iron = new THREE.MeshStandardMaterial({ color: '#3d3e40', roughness: 0.65, metalness: 0.75 });
    const gloss = new THREE.MeshStandardMaterial({ color: '#0e1012', roughness: 0.25, metalness: 0.3 });
    const amber = new THREE.MeshStandardMaterial({ color: '#ff9a1a', emissive: '#ff7a00', emissiveIntensity: 0.35, roughness: 0.3 });
    const visor = new THREE.MeshPhysicalMaterial({ color: '#1f8a86', roughness: 0.1, transparent: true, opacity: 0.45, depthWrite: false });
    const arches = [[2.42, 3.58], [-3.18, -2.02]];
    const doors = [[3.5, 4.6]];
    const WIN0 = 1.3, WIN1 = 2.95, TOP = 3.3; // ventanas y techo (más alto, tipo autocar)
    // segmentos a lo largo de z que esquivan huecos
    const segs = (z0, z1, holes) => {
      const out = []; let a = z0;
      for (const [h0, h1] of [...holes].sort((p, q) => p[0] - q[0])) { if (h0 > a) out.push([a, Math.min(h0, z1)]); a = Math.max(a, h1); }
      if (a < z1) out.push([a, z1]);
      return out;
    };
    // franja curva pegada al costado: lista de puntos [z, y, grosor]
    const swoosh = (x, pts, mat, holes = []) => {
      for (let i = 0; i < pts.length - 1; i++) {
        let [z0, y0, t0] = pts[i], [z1, y1, t1] = pts[i + 1];
        // recorta el pedazo que cae en el hueco de una puerta
        let skip = false;
        for (const [h0, h1] of holes) {
          if (Math.max(z0, z1) <= h0 || Math.min(z0, z1) >= h1) continue;
          const lerpY = (z) => y0 + (y1 - y0) * (z - z0) / (z1 - z0);
          if (z0 > h1 && z1 < h1) { y1 = lerpY(h1); z1 = h1; } else if (z0 > h0 && z1 < h0) { y0 = lerpY(h0); z0 = h0; } else skip = true;
        }
        if (skip || Math.abs(z1 - z0) < 0.01) continue;
        const dz = z1 - z0, dy = y1 - y0, L = Math.hypot(dz, dy);
        B.put(box(0.012, (t0 + t1) / 2, L * 1.06), mat, x, (y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(-dy, dz), 0, 0);
      }
    };
    // tira de cajas siguiendo un perfil [z, y] (para el frente y el techo redondeados)
    const profile = (w, pts, mat, th = 0.06) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [z0, y0] = pts[i], [z1, y1] = pts[i + 1], dz = z1 - z0, dy = y1 - y0, L = Math.hypot(dz, dy);
        B.put(box(w, th, L + 0.02), mat, 0, (y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(-dy, dz), 0, 0);
      }
    };
    // curva en "S": empieza baja, sube y se acuesta (smoothstep) hasta zm, luego sigue derecha hasta z1
    const curve = (z0, zm, z1, y0, y1, th0, th1, n = 16) => {
      const out = [];
      for (let i = 0; i <= n; i++) { const t = i / n, k = t * t * (3 - 2 * t); out.push([z0 + (zm - z0) * t, y0 + (y1 - y0) * k, th0 + (th1 - th0) * Math.sqrt(t)]); }
      out.push([z1, y1 + 0.02, th1 * 0.9]);
      return out;
    };
    for (const s of [-1, 1]) {
      const x = s * 1.27, dh = s < 0 ? doors : [];
      // costado bajo (cajuelas) color de la carrocería, con su moldura negra abajo
      for (const [a, b] of segs(-5.0, 5.0, [...arches, ...dh])) {
        B.put(box(0.05, WIN0 - 0.33, b - a), P, x, (WIN0 + 0.33) / 2, (a + b) / 2);
        B.put(box(0.06, 0.06, b - a), M.blackPlastic, x, 0.36, (a + b) / 2);
      }
      for (const [a, b] of arches) {
        B.put(box(0.05, WIN0 - 1.05, b - a), P, x, (WIN0 + 1.05) / 2, (a + b) / 2);
        B.put(box(0.07, 0.05, b - a + 0.08), M.blackPlastic, x, 1.04, (a + b) / 2);
      }
      // líneas de las puertas de las cajuelas (entre ejes)
      for (const z of [1.8, 0.95, 0.1, -0.75, -1.6]) B.put(box(0.06, 0.66, 0.02), M.metalDark, x + s * 0.003, 0.7, z);
      // ventanas grandes: banda de vidrio oscuro con postes negros delgados
      const winEnd = 4.85;
      for (const [a, b] of segs(-4.95, winEnd, dh)) {
        B.put(box(0.03, 0.05, b - a), gloss, x, WIN0, (a + b) / 2);
        B.put(box(0.03, WIN1 - WIN0, b - a), tint, x, (WIN0 + WIN1) / 2, (a + b) / 2);
        B.put(box(0.03, 0.05, b - a), gloss, x, WIN1, (a + b) / 2);
      }
      for (const z of s < 0 ? [2.2, 0.45, -1.3, -3.05] : [3.55, 2.2, 0.45, -1.3, -3.05]) B.put(box(0.05, WIN1 - WIN0, 0.07), gloss, x, (WIN0 + WIN1) / 2, z);
      // la última ventana termina en diagonal hacia atrás
      B.put(box(0.06, 0.8, 0.4), P, x, WIN1 - 0.26, -4.56, 0.62, 0, 0);
      B.put(box(0.06, WIN1 - WIN0, 0.4), P, x, (WIN0 + WIN1) / 2, -4.8);
      // franja de arriba de las ventanas
      B.put(box(0.05, TOP - WIN1, 9.75), P, x, (TOP + WIN1) / 2, 0.12 - 0.12);
      // poste rojo detrás de la puerta (o del chofer), del vidrio al techo
      B.put(box(0.02, TOP - WIN0 - 0.1, 0.2), red, x + s * 0.03, (TOP + WIN0) / 2, 3.38);
      // franjas rojas en curva: una gruesa que sube hacia atrás y una delgada debajo
      swoosh(x + s * 0.035, curve(2.35, -2.6, -5.0, 0.4, 1.18, 0.04, 0.26, 22), red, dh);
      swoosh(x + s * 0.035, curve(0.9, -3.6, -5.0, 0.36, 0.86, 0.025, 0.08, 16), red, dh);
      // letrero lateral en letra cursiva
      const lt = new THREE.MeshStandardMaterial({ map: labelTex('Turismo San Isidro', '#ede7d8', '#7a1a14'), roughness: 0.5 });
      B.put(new THREE.BoxGeometry(1.5, 0.22, 0.02), lt, x + s * 0.03, 0.62, -1.15, 0, s * Math.PI / 2, 0);
      // orilla del techo redondeada a lo largo
      B.put(box(0.26, 0.06, 9.4), P, s * 1.18, TOP + 0.04, -0.3, 0, 0, -s * 0.55);
    }
    // marco de la puerta (va hasta arriba, con su escalón)
    for (const [a, b] of doors) {
      B.put(box(0.08, WIN1 - 0.33, 0.06), gloss, -1.27, (WIN1 + 0.33) / 2, a); B.put(box(0.08, WIN1 - 0.33, 0.06), gloss, -1.27, (WIN1 + 0.33) / 2, b);
      B.put(box(0.08, 0.06, b - a), gloss, -1.27, WIN1, (a + b) / 2);
      B.put(box(0.4, 0.04, b - a - 0.1), M.metalDark, -1.06, 0.52, (a + b) / 2);
    }
    // techo con tapa del clima larga y baja, y luces ámbar en la orilla del frente
    B.put(box(2.3, 0.1, 9.4), P, 0, TOP + 0.06, -0.3);
    B.put(box(1.8, 0.16, 3.2), P, 0, TOP + 0.18, -1.2);
    B.put(box(1.5, 0.02, 2.8), M.fins, 0, TOP + 0.27, -1.2);
    // frente redondeado: el vidrio grande se inclina hacia atrás y el copete se curva hasta el techo
    const FZ = 5.0, TZ = 4.8; // abajo y arriba del parabrisas
    profile(2.56, [[TZ, WIN1], [TZ - 0.1, WIN1 + 0.2], [TZ - 0.24, TOP + 0.04], [4.4, TOP + 0.1]], P, 0.07);
    for (let i = -2; i <= 2; i++) B.put(box(0.12, 0.05, 0.08), amber, i * 0.22, TOP + 0.03, TZ - 0.21, -0.6, 0, 0);
    for (const s of [-1, 1]) {
      // costados del copete
      B.put(box(0.05, TOP - WIN1, 0.42), P, s * 1.27, (TOP + WIN1) / 2, TZ - 0.15);
      B.put(box(0.05, 0.4, 0.2), P, s * 1.27, WIN1 - 0.05, TZ + 0.05);
      B.put(box(0.06, 0.05, 0.12), amber, s * 1.28, WIN1 + 0.12, TZ - 0.1);
    }
    const rake = Math.atan2(FZ - TZ, WIN1 - 1.25);
    // la parte baja del frente deja un hueco en medio para la tapa (compartimento de servicio)
    for (const s of [-1, 1]) B.put(box(0.78, 0.9, 0.05), P, s * 0.89, 0.75, FZ - 0.02);
    B.put(box(1.0, 0.18, 0.05), P, 0, 0.39, FZ - 0.02);
    B.put(box(1.0, 0.06, 0.05), P, 0, 1.17, FZ - 0.02);
    // compartimento: fondo, piso y costados
    const bayM = new THREE.MeshStandardMaterial({ color: '#2a2d30', roughness: 0.85 });
    B.put(box(2.48, 0.96, 0.03), bayM, 0, 0.94, 4.59);
    B.put(box(1.0, 0.03, 0.4), bayM, 0, 0.47, 4.8);
    for (const s of [-1, 1]) B.put(box(0.03, 0.7, 0.4), bayM, s * 0.5, 0.82, 4.8);
    // válvula de afuera (palanca roja) y chapa con llave, junto a la puerta
    B.put(box(0.04, 0.34, 0.16), gloss, -1.3, 1.12, 4.8);
    B.put(box(0.03, 0.05, 0.1), M.red, -1.33, 1.04, 4.8);
    B.put(cyl(0.028, 0.028, 0.03, 12), M.chrome, -1.33, 1.22, 4.8, 0, 0, Math.PI / 2);
    B.put(box(2.6, 0.24, 0.18), P, 0, 0.42, FZ + 0.05);
    B.put(box(2.6, 0.05, 0.19), M.blackPlastic, 0, 0.3, FZ + 0.05);
    B.put(box(2.56, 0.1, 0.07), gloss, 0, 1.25, FZ);
    B.put(box(2.48, WIN1 - 1.25, 0.03), M.glassClear, 0, (WIN1 + 1.25) / 2, (FZ + TZ) / 2 - 0.01, -rake, 0, 0);
    B.put(box(2.4, 0.18, 0.02), visor, 0, WIN1 - 0.36, TZ + 0.02, -rake, 0, 0);
    for (const s of [-1, 1]) {
      B.put(box(0.1, WIN1 - 1.2, 0.08), gloss, s * 1.25, (WIN1 + 1.2) / 2, (FZ + TZ) / 2, -rake, 0, 0);
      // esquinas achaflanadas
      B.put(box(0.2, 0.95, 0.05), P, s * 1.245, 0.75, FZ - 0.025, 0, s * 0.75, 0);
      B.put(box(0.16, WIN1 - 1.25, 0.05), gloss, s * 1.245, (WIN1 + 1.25) / 2, (FZ + TZ) / 2 - 0.02, -rake, s * 0.75, 0);
      // limpiadores
      B.put(box(0.03, 0.95, 0.02), M.blackPlastic, s * 0.1 - 0.3, 1.36, FZ + 0.02, 0, 0, 1.42);
      // faros: carcasa negra con tres focos redondos, franja roja y cuartos ámbar
      B.put(box(0.62, 0.22, 0.05), gloss, s * 0.82, 0.78, FZ + 0.01);
      B.put(box(0.36, 0.05, 0.02), red, s * 0.84, 1.04, FZ + 0.01, 0, 0, s * 0.18);
      B.put(cyl(0.035, 0.035, 0.03, 10), amber, s * 0.32, 0.6, FZ + 0.03, Math.PI / 2, 0, 0);
    }
    // espejos tipo "orejas de conejo": salen de arriba del frente y cuelgan enfrente del vidrio
    for (const s of [-1, 1]) {
      B.put(box(0.05, 0.05, 0.5), M.blackPlastic, s * 1.36, TOP - 0.12, TZ + 0.2, 0.3, s * 0.3, 0);
      B.put(box(0.05, 0.42, 0.05), M.blackPlastic, s * 1.47, TOP - 0.38, TZ + 0.42);
      B.put(box(0.17, 0.36, 0.08), M.blackPlastic, s * 1.47, TOP - 0.74, TZ + 0.44);
      B.put(box(0.14, 0.32, 0.01), M.chrome, s * 1.47, TOP - 0.74, TZ + 0.395);
    }
    const plateF = new THREE.MeshStandardMaterial({ map: labelTex('SI-0471-B', '#f0f0e8', '#1a2a6a'), roughness: 0.5 });
    B.put(box(0.34, 0.16, 0.01), plateF, 0, 0.42, FZ + 0.145);
    // atrás (la tapa del motor va aparte)
    for (const s of [-1, 1]) B.put(box(0.12, 1.65, 0.05), P, s * 1.21, 1.18, -4.98);
    B.put(box(2.56, 0.1, 0.05), P, 0, 0.4, -4.98);
    B.put(box(2.56, 0.08, 0.05), P, 0, 1.99, -4.98);
    B.put(box(2.2, 0.8, 0.03), tint, 0, 2.45, -4.98);
    for (const s of [-1, 1]) B.put(box(0.18, 0.8, 0.05), P, s * 1.19, 2.45, -4.98);
    B.put(box(2.56, TOP - 2.85, 0.05), P, 0, (TOP + 2.85) / 2, -4.98);
    profile(2.3, [[-4.98, TOP], [-4.9, TOP + 0.09]], P, 0.06);
    B.put(box(2.62, 0.2, 0.14), P, 0, 0.38, -5.03);
    B.put(box(2.62, 0.05, 0.15), M.blackPlastic, 0, 0.27, -5.03);
    const plate = new THREE.MeshStandardMaterial({ map: labelTex('SI-0471-B', '#f0f0e8', '#1a2a6a'), roughness: 0.5 });
    B.put(box(0.34, 0.16, 0.01), plate, 0, 0.62, -5.11);
    // motor (bloque, cárter, caja) y escape
    B.put(box(1.1, 0.62, 0.45), iron, 0, 0.95, -4.25);
    B.put(box(0.9, 0.14, 0.4), iron, 0, 0.58, -4.25);
    B.put(box(0.6, 0.5, 0.7), iron, 0.1, 0.82, -3.75);
    B.put(cyl(0.06, 0.06, 0.6, 10), M.metalDark, 1.0, 0.5, -3.6, Math.PI / 2, 0, 0);
    B.put(box(2.5, 0.05, 1.5), M.metalDark, 0, 1.98, -4.2);
    // chasis
    for (const s of [-1, 1]) B.put(box(0.14, 0.18, 9.4), M.metalDark, s * 0.75, 0.55, 0);
    for (const z of [3.0, -2.6]) B.put(cyl(0.07, 0.07, 2.0, 10), M.metalDark, 0, 0.5, z, 0, 0, Math.PI / 2);
    // interior: piso, techo, pared de atrás, cajas de las llantas
    B.put(box(2.48, 0.06, 8.05), floorM, 0, F - 0.03, 0.575);
    B.put(box(2.48, 0.04, 8.45), panel, 0, TOP - 0.08, 0.775);
    B.put(box(2.48, TOP - 0.1 - F, 0.06), panel, 0, (TOP - 0.1 + F) / 2, -3.45);
    for (const s of [-1, 1]) for (const z of [3.0, -2.6]) B.put(box(0.44, 0.27, 1.12), floorM, s * 1.03, F + 0.12, z);
    // tablero, volante (aparte) y asiento del chofer
    B.put(box(2.44, 0.3, 0.4), M.blackPlastic, 0, F + 0.7, 4.76);
    B.put(box(0.6, 0.14, 0.05), M.metalDark, 0.72, F + 0.88, 4.6, -0.6, 0, 0);
    B.put(box(0.52, 0.12, 0.5), M.fabric, 0.72, F + 0.45, 4.05);
    B.put(box(0.52, 0.72, 0.1), M.fabric, 0.72, F + 0.86, 3.82, -0.1, 0, 0);
    B.put(cyl(0.05, 0.07, 0.4, 8), M.metalDark, 0.72, F + 0.2, 4.05);
    B.put(box(0.75, 1.15, 0.04), panel, 0.82, F + 0.58, 3.66);
    // tubos para agarrarse
    for (const s of [-1, 1]) B.put(cyl(0.018, 0.018, 6.8, 6), M.chrome, s * 0.36, F + 1.85, 0.2, Math.PI / 2, 0, 0);
    B.put(cyl(0.02, 0.02, 2.3, 6), M.chrome, -0.36, F + 1.15, 3.55);
    // portaequipajes arriba de los asientos
    for (const s of [-1, 1]) B.put(box(0.5, 0.06, 7.4), M.metalDark, s * 0.98, TOP - 0.42, 0.3);
    // botones del tablero (puertas y clima)
    const btnDoor = new THREE.MeshStandardMaterial({ color: '#2a8a3a', emissive: '#30ff60', emissiveIntensity: 0.4 });
    const btnAc = new THREE.MeshStandardMaterial({ color: '#2a5a9a', emissive: '#40a0ff', emissiveIntensity: 0.4 });
    this.btnDoorMat = btnDoor; this.btnAcMat = btnAc;
    B.put(box(0.08, 0.04, 0.08), btnDoor, 0.24, F + 0.87, 4.62);
    B.put(box(0.08, 0.04, 0.08), btnAc, 0.08, F + 0.87, 4.62);
    const lblD = new THREE.MeshStandardMaterial({ map: labelTex('PUERTA  CLIMA', '#111', '#ddd'), roughness: 0.5 });
    B.put(box(0.34, 0.01, 0.06), lblD, 0.16, F + 0.855, 4.62 - 0.08);
    B.build(Bd);
    // asientos de pasajeros (material propio: cambian con el kit de lujo)
    const SB = new Batcher(); SB.setBase(0, 0, 0, 0);
    for (const s of BUS_SEATS) {
      SB.put(box(0.42, 0.1, 0.42), this.seatMat, s.x, F + 0.45, s.z);
      SB.put(box(0.42, 0.58, 0.07), this.seatMat, s.x, F + 0.78, s.z - 0.2, -0.08, 0, 0);
      SB.put(box(0.42, 0.12, 0.08), M.blackPlastic, s.x, F + 1.1, s.z - 0.22);
      SB.put(cyl(0.025, 0.025, 0.4, 6), M.chrome, s.x, F + 0.2, s.z);
    }
    SB.build(Bd);
    // luces de adentro
    this.cabinMat = new THREE.MeshStandardMaterial({ color: '#fdfaf0', emissive: '#fff6e0', emissiveIntensity: 0 });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(box(0.14, 0.02, 7.2), this.cabinMat); m.position.set(s * 0.5, TOP - 0.105, 0.6); Bd.add(m); }
    this.cabinLight = new THREE.PointLight('#fff2dc', 0, 9, 1.5);
    this.cabinLight.position.set(0, 2.85, 0.6);
    Bd.add(this.cabinLight);
    // letrero de ruta (se ilumina)
    const dt = labelTex('SAN ISIDRO', '#111111', '#ffa020');
    this.destMat = new THREE.MeshStandardMaterial({ map: dt, emissive: '#ffffff', emissiveMap: dt, emissiveIntensity: 0, roughness: 0.6 });
    const dest = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.24, 0.03), this.destMat);
    dest.position.set(0, 2.82, 4.76); dest.rotation.x = -0.1; Bd.add(dest);
    // faros y calaveras
    this.headMat = new THREE.MeshStandardMaterial({ color: '#f4f0e0', emissive: '#fff2c0', emissiveIntensity: 0, roughness: 0.1 });
    this.tailMat = new THREE.MeshStandardMaterial({ color: '#8a1410', emissive: '#ff2010', emissiveIntensity: 0.05, roughness: 0.3 });
    for (const s of [-1, 1]) {
      for (const dx of [0.62, 0.82, 1.0]) { const h = new THREE.Mesh(cyl(0.07, 0.07, 0.03, 14), this.headMat); h.rotation.x = Math.PI / 2; h.position.set(s * dx, 0.78, 5.04); Bd.add(h); }
      const t = new THREE.Mesh(box(0.12, 0.5, 0.04), this.tailMat); t.position.set(s * 1.2, 1.55, -5.02); Bd.add(t);
    }
    // tapa del motor (se abre hacia arriba)
    this.hatchPivot = new THREE.Group();
    this.hatchPivot.position.set(0, 1.95, -5.0);
    Bd.add(this.hatchPivot);
    const hp = new THREE.Mesh(box(2.3, 1.5, 0.05), P); hp.position.set(0, -0.75, 0); hp.castShadow = true; this.hatchPivot.add(hp);
    const hg = new THREE.Mesh(box(1.6, 0.35, 0.02), M.grille); hg.position.set(0, -0.4, -0.03); this.hatchPivot.add(hg);
    this.hatchAmt = 0;
    this.frontPivot = new THREE.Group();
    this.frontPivot.position.set(0, 1.15, 5.0);
    Bd.add(this.frontPivot);
    const fl = new THREE.Mesh(box(0.98, 0.68, 0.04), P); fl.position.set(0, -0.34, 0); fl.castShadow = true; this.frontPivot.add(fl);
    const fh = new THREE.Mesh(box(0.2, 0.03, 0.03), M.chrome); fh.position.set(0, -0.6, 0.03); this.frontPivot.add(fh);
    this.frontAmt = 0;
    // volante
    this.wheelPivot = new THREE.Group();
    // casi acostado (como en los autobuses de verdad) para que no tape el camino
    this.wheelPivot.position.set(0.72, F + 0.9, 4.38);
    this.wheelPivot.rotation.x = 1.22;
    Bd.add(this.wheelPivot);
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.018, 8, 28), M.blackPlastic); this.wheelPivot.add(sw);
    const sw2 = new THREE.Mesh(box(0.44, 0.03, 0.03), M.blackPlastic); this.wheelPivot.add(sw2);
    // bloques bajo las llantas (empieza abandonado, sobre bloques)
    this.blockMeshes = [];
    CORN.forEach(([x, z], i) => {
      const m = new THREE.Mesh(box(0.3, 0.42, 0.5, 0.5), M.concrete);
      m.position.set(x * 0.8, 0.21, z); m.castShadow = true;
      this.root.add(m); this.blockMeshes.push(m);
      this.hits.push(hitbox(this.root, x * 0.8, 0.25, z, 0.4, 0.5, 0.6, 'busblock', 'Bloque', { i }));
    });
    // zonas para interactuar
    this.hits.push(hitbox(Bd, 0.72, F + 0.7, 4.05, 0.55, 0.7, 0.55, 'busseat', 'Sentarte al volante'));
    this.hits.push(hitbox(Bd, 0.24, F + 0.88, 4.62, 0.12, 0.08, 0.12, 'busdoorbtn', 'Botón de la puerta'));
    this.hits.push(hitbox(Bd, 0.08, F + 0.88, 4.62, 0.12, 0.08, 0.12, 'busac', 'Botón del clima'));
    BUS_DOORS.forEach((d, i) => this.hits.push(hitbox(Bd, -1.42, 1.5, d.z, 0.22, 1.7, 0.9, 'busenter', 'Puerta del autobús', { door: i })));
    this.hatchHit = hitbox(Bd, 0, 1.2, -5.08, 2.3, 1.5, 0.12, 'bushatch', 'Abrir / cerrar la tapa del motor');
    this.hatchHit.userData.hit.low = true;
    this.frontHit = hitbox(Bd, 0, 0.8, 5.06, 1.0, 0.7, 0.1, 'busfront', 'Abrir / cerrar la tapa del frente');
    this.frontHit.userData.hit.low = true;
    this.hits.push(this.frontHit);
    this.hits.push(hitbox(Bd, -1.35, 1.04, 4.8, 0.1, 0.12, 0.2, 'busvalve', 'Válvula de la puerta'));
    this.hits.push(hitbox(Bd, -1.35, 1.22, 4.8, 0.1, 0.1, 0.2, 'buslock', 'Chapa del autobús'));
    this.hits.push(this.hatchHit);
    this.hits.push(hitbox(Bd, 1.3, 0.9, -1.8, 0.12, 0.25, 0.25, 'busfuel', 'Tanque de diésel (ver / vaciar)'));
    const cap = new THREE.Mesh(cyl(0.07, 0.07, 0.03, 12), M.metalDark); cap.position.set(1.285, 0.9, -1.8); cap.rotation.z = Math.PI / 2; Bd.add(cap);
    this.hits.push(hitbox(Bd, -0.15, 1.12, -4.52, 0.14, 0.12, 0.1, 'busoil', 'Tapón de aceite del motor'));
    const oc = new THREE.Mesh(cyl(0.035, 0.035, 0.04, 10), M.yellow); oc.position.set(-0.15, 1.12, -4.49); oc.rotation.x = Math.PI / 2; Bd.add(oc);
    this.hits.push(hitbox(Bd, -0.92, 1.6, -4.62, 0.14, 0.1, 0.14, 'buscool', 'Tapón del radiador'));
    // faros: luz, haz visible y resplandor
    this.spots = []; this.beams = []; this.glows = []; this.tailGlows = [];
    for (const s of [-1, 1]) {
      const sp = new THREE.SpotLight('#fff1d0', 0, 95, 0.55, 0.5, 1.2);
      sp.position.set(s * 0.82, 0.78, 5.05); sp.target.position.set(s * 0.6, 0.1, 16);
      Bd.add(sp); Bd.add(sp.target); this.spots.push(sp);
      const bm = beamMesh(17, 3.4, '#fff0cc', 1); bm.position.set(s * 0.82, 0.78, 5.06); bm.rotation.x = 0.05; Bd.add(bm); this.beams.push(bm);
      const gl = glowSprite('#fff2d0', 1.0); gl.position.set(s * 0.82, 0.78, 5.1); Bd.add(gl); this.glows.push(gl);
      const tg = glowSprite('#ff2a14', 0.55); tg.position.set(s * 1.2, 1.55, -5.08); Bd.add(tg); this.tailGlows.push(tg);
    }
  }

  placeAt(x, z, yaw) { this.pos.set(x, 0, z); this.yaw = yaw; this.vel.set(0, 0); this._snap = true; }
  setPaint(c) { this.paint.color.set(c); }
  setLux(on) { this.lux = !!on; this.seatMat.color.set(on ? '#7a2a34' : '#46505c'); }
  onPartsChanged() {
    const s = this.host?.slot('b_susp');
    this.comfort = s?.item ? s.item.def.comfort || 1 : 0.6;
  }
  wheelR(i) { const s = this.host.slots.find((q) => q.wheel === i); return s.item ? s.item.def.radius || R : 0; }
  // fracción del tanque que es gasolina (combustible equivocado)
  badFuel() { const F = this.fluids; return F.fuel > 0.1 ? (F.wrong || 0) / F.fuel : 0; }
  supported(i) { return this.blocks[i] || (this.jackCorner === i && this.jackH > 0.3); }
  get speed() { return this.vel.length(); }
  get gearName() { return GEARS[this.eng.gear] + (GEARS[this.eng.gear] === 'D' ? this.eng.auto : ''); }
  shiftUp() { if (this.eng.gear < 2) { if (this.eng.gear === 0 && this.vel.length() > 1.5) return; this.eng.gear++; this.eng.auto = 1; } }
  shiftDown() { if (this.eng.gear > 0) { if (this.eng.gear === 1 && this.vel.length() > 1.5) return; this.eng.gear--; } }
  // puertas: abiertas de verdad o sin puerta puesta
  doorOpenEff(i = 0) { const s = this.host.slot('puerta' + (i + 1)); return !!s && (this.doorsOpen || !s.item); }
  anyDoorOpen() { return this.doorOpenEff(0); }

  // ---------------- motor ----------------
  engineStatus() {
    const H = this.host;
    const inj = [1, 2, 3, 4].reduce((a, i) => a + partQ(H, 'b_iny' + i), 0);
    const bat = H.slot('bateria').item;
    const batOk = bat && H.secure(H.slot('bateria'));
    const charge = bat ? bat.data.charge : 0;
    const compress = H.ok('b_culata') && H.has('b_empaque') && H.slot('b_empaque').item.cond > 0 && this.eng.block > 0 && !this.eng.seized;
    const fuelSys = H.ok('b_filtro_diesel');
    const cooling = H.ok('b_radiador') && H.ok('b_mangueras') && H.ok('b_banda') && this.fluids.coolant > 4;
    const fuses = H.ok('b_fusibles');
    const acOk = H.ok('b_compresor') && H.ok('b_clima') && H.ok('b_banda') && fuses;
    return { inj, bat, batOk, charge, compress, fuelSys, cooling, acOk, fuses, valve: H.ok('b_valv_puerta'), starter: H.ok('b_marcha') };
  }
  powerFactor(st) {
    const t = this.host.slot('b_turbo').item;
    let p = st.inj / 4;
    p *= 0.8 + 0.2 * partQ(this.host, 'b_filtro_diesel');
    p *= t && this.host.ok('b_turbo') ? t.def.power || 1 : 0.6;
    return p;
  }
  acWorking(st = this.engineStatus()) { return this.ac && this.eng.running && st.acOk; }

  updateEngine(dt, keyHeld, throttle, game) {
    const e = this.eng, st = this.engineStatus(), H = this.host;
    const warn = (k, msg, every = 6) => { const t = performance.now() / 1000; if (!this.lastWarn[k] || t - this.lastWarn[k] > every) { this.lastWarn[k] = t; game.toast(msg); } };
    if (!H.ok('filtro_aceite') && this.fluids.oil > 0) { this.fluids.oil = Math.max(0, this.fluids.oil - (e.running ? 0.4 : 0.1) * dt); warn('boil', 'Gotea aceite del motor del autobús (falta el filtro de aceite o está flojo).'); }
    if (!H.ok('b_radiador') && this.fluids.coolant > 0) { this.fluids.coolant = 0; warn('bcool', 'El anticongelante se tiró: falta el radiador del autobús o está flojo.'); }
    if (!H.ok('b_mangueras') && this.fluids.coolant > 0) { this.fluids.coolant = Math.max(0, this.fluids.coolant - 0.6 * dt); warn('bhose', 'Se sale el anticongelante por las mangueras del autobús.'); }
    this.wear.tick(dt, game, e.rpm / 2400);
    if (this.fluids.oilQ < 20 && this.fluids.oil > 1 && e.running) warn('bdirty', 'Foco del aceite del autobús: está muy sucio. Cambia aceite y filtro.', 60);
    const bat = st.bat;
    const cabinOn = this.lights || (this.doorsOpen && NIGHT.u.value > 0.3);
    if (bat && st.batOk && this.ignition && !e.running) bat.data.charge = Math.max(0, bat.data.charge - (cabinOn ? 0.2 : 0.03) * dt);
    if (!e.running) {
      e.rpm = Math.max(0, e.rpm - 1000 * dt);
      const canCrank = this.ignition && st.batOk && st.charge > 8 && st.starter;
      if (keyHeld && this.ignition && !canCrank) {
        if (!st.bat) warn('bnobat', 'Nada... el autobús no tiene batería.', 3);
        else if (!st.batOk) warn('bbatl', 'Clic... la batería está floja.', 3);
        else if (st.charge <= 8) warn('bbatd', 'Clic, clic... la batería está descargada.', 3);
        else if (!st.starter) warn('bstart', 'No hace nada. Falta la marcha (o está floja).', 3);
        game.audio?.click();
      }
      if (keyHeld && canCrank) {
        bat.data.charge = Math.max(0, bat.data.charge - 2.5 * dt);
        e.rpm = 180 + Math.sin(performance.now() / 45) * 50;
        e.crank += dt;
        game.audio?.crank(true);
        if (e.crank > 0.8) {
          e.crank = 0;
          const bad = this.badFuel();
          const fuelOk = st.fuelSys && this.fluids.fuel > 0.1 && bad < 0.12;
          if (st.inj >= 2 && fuelOk && st.compress) {
            if (Math.random() < 0.6) { e.running = true; e.rpm = 800; game.audio?.crank(false); game.toast(st.inj < 4 ? 'Arrancó el diésel... pero cascabelea, le falla un inyector.' : '¡Arrancó el autobús!'); }
          } else if (!fuelOk) warn('bnofuel', bad >= 0.12 && st.fuelSys && this.fluids.fuel > 0.1 ? 'Gira pero no arranca: le echaste gasolina al diésel. Vacía el tanque (E en el tapón del tanque).' : 'Gira pero no arranca: no le llega diésel (tanque o filtro de diésel).', 4);
          else if (st.inj < 2) warn('bnoinj', 'Gira pero no arranca: faltan inyectores.', 4);
          else warn('bnocomp', 'Gira pero no arranca: no tiene compresión (culata/empaque).', 4);
        }
      } else if (this._drv) game.audio?.crank(false);
    } else {
      let stall = null;
      if (!this.ignition) stall = '';
      else if (this.fluids.fuel <= 0) stall = 'Se acabó el diésel.';
      else if (this.badFuel() > 0.03 && Math.random() < (this.badFuel() >= 0.12 ? 0.5 : 0.04) * dt) stall = 'El motor cascabeleó y se apagó: le echaste gasolina. Vacía el tanque (E en el tapón del tanque).';
      else if (!st.fuelSys) stall = 'El motor se apagó: falla en el filtro de diésel.';
      else if (st.inj < 2) stall = 'El motor se apagó: fallan los inyectores.';
      else if (!st.compress) stall = e.seized ? '¡El motor del autobús se desbieló!' : 'El motor se apagó: perdió compresión.';
      if (stall !== null) { e.running = false; if (stall) game.toast(stall); return; }
      const heat = 0.3 + (e.rpm / 2400) * 1.4 * (0.4 + throttle) + (this.acWorking(st) ? 0.15 : 0);
      const cool = st.cooling ? Math.max(0, (e.temp - 84) * 0.12) : 0.02 * (e.temp - 25);
      e.temp += (heat - cool) * dt;
      if (e.temp > 112) {
        warn('bhot', '¡El motor del autobús se sobrecalienta! Sale vapor de atrás.', 5);
        const g = H.slot('b_empaque').item;
        if (g) g.cond = Math.max(0, g.cond - 3 * dt);
        if (g && g.cond <= 0) { e.running = false; game.toast('¡Se botó el empaque de culata del autobús! Hay que cambiarlo.'); }
      }
      if (this.fluids.oil < 2) {
        e.block = Math.max(0, e.block - 5 * dt);
        warn('bnooil', '¡Golpeteo en el motor del autobús! Le falta aceite.', 4);
        if (e.block <= 0) { e.seized = true; e.running = false; game.toast('¡El motor del autobús se desbieló por falta de aceite!'); }
      }
      if (bat) {
        if (H.ok('b_alternador') && H.ok('b_banda')) bat.data.charge = Math.min(100, bat.data.charge + 0.5 * dt * partQ(H, 'b_banda'));
        else bat.data.charge = Math.max(0, bat.data.charge - (cabinOn ? 0.25 : 0.08) * dt);
      }
      if (!H.ok('b_banda') || !H.ok('b_alternador')) warn('bcharge', 'Foco de la batería prendido: el autobús no está cargando (alternador o banda).', 30);
      const used = Math.min(this.fluids.fuel, (0.002 + 0.02 * throttle * (e.rpm / 2400)) * dt);
      if (this.fluids.wrong) this.fluids.wrong = Math.max(0, this.fluids.wrong - used * this.badFuel());
      this.fluids.fuel -= used;
    }
    if (!e.running) e.temp += (24 - e.temp) * 0.004 * dt;
  }

  // ---------------- física ----------------
  update(dt, input, driving, game) {
    const e = this.eng, W = this.world;
    this.hatchAmt += ((this.host.hoodOpen ? 1 : 0) - this.hatchAmt) * Math.min(1, dt * 4);
    this.hatchPivot.rotation.x = 1.95 * this.hatchAmt;
    this.frontAmt += ((this.host.frontOpen ? 1 : 0) - this.frontAmt) * Math.min(1, dt * 4);
    this.frontPivot.rotation.x = -1.75 * this.frontAmt;
    this.frontHit.position.set(0, 0.8 + 0.5 * this.frontAmt, 5.06 + 0.35 * this.frontAmt);
    // puertas: las hojas se abren hacia afuera y a los lados
    this.doorAmt += ((this.doorsOpen ? 1 : 0) - this.doorAmt) * Math.min(1, dt * 4);
    for (const s of this.host.slots) if (s.door !== undefined && s.item) {
      const lf = s.item.mesh.userData.leaf; if (!lf) continue;
      // puerta corrediza: primero sale hacia afuera y luego se recorre hacia atrás, siempre derecha
      const a = this.doorAmt, out = Math.min(1, a / 0.3), t = clamp((a - 0.25) / 0.75, 0, 1), k = t * t * (3 - 2 * t);
      lf.rotation.y = 0;
      lf.position.x = -0.17 * out;
      lf.position.z = -0.53 - 1.08 * k;
    }
    let throttle = 0, brake = 0, steerIn = 0;
    if (driving) {
      throttle = input.fwd ? 1 : 0; brake = input.back ? 1 : 0;
      steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      if (input.steerAxis !== undefined) { steerIn = input.steerAxis; throttle = input.thrAxis; brake = input.brakeAxis; }
    } else brake = 1; // si nadie maneja, frena solo
    e.throttle = throttle;
    this._drv = driving;
    this.updateEngine(dt, driving && input.key, throttle, game);
    const st = this.engineStatus();
    const wheelsIn = [0, 1, 2, 3].map((i) => this.wheelR(i) > 0);
    const onBlocks = this.blocks.some((b) => b) || this.jackCorner >= 0;
    // gato: sube y baja poco a poco (bombeando)
    if (this.jackCorner < 0) this.jackTarget = 0;
    this.jackH += clamp(this.jackTarget - this.jackH, -0.3 * dt, 0.14 * dt);
    if (this.jackCorner < 0 && this.jackH <= 0.001) this.jackH = 0;
    const speedAbs = this.vel.length();
    const steerMax = Math.min(0.6 / (1 + speedAbs * 0.05), Math.atan((WB * 7) / Math.max(1, speedAbs * speedAbs)));
    const pull = driving && speedAbs > 2 ? alignPull(this) : 0;
    this.steer += (steerIn * steerMax + pull - this.steer) * Math.min(1, dt * 4);
    const fwd = new THREE.Vector2(Math.sin(this.yaw), Math.cos(this.yaw));
    const left = new THREE.Vector2(Math.cos(this.yaw), -Math.sin(this.yaw));
    let vf = this.vel.dot(fwd), vl = this.vel.dot(left);
    const n = W.normalAt(this.pos.x, this.pos.z, this._n);
    const surf = W.surfaceAt(this.pos.x, this.pos.z);
    const grass = surf === 0 || surf === 1;
    const pax = game.busPaxAboard ? game.busPaxAboard() : 0;
    const mass = 11000 + pax * 70;
    const gear = GEARS[e.gear];
    let F = 0;
    e.shift = Math.max(0, e.shift - dt);
    const wheelRpm = (vf / R) * 60 / (2 * Math.PI);
    if (e.running) {
      const idle = 650;
      if (gear === 'N') e.rpm += (idle + throttle * 1700 - e.rpm) * Math.min(1, dt * 3);
      else {
        if (gear === 'D') {
          const now = Math.abs(wheelRpm) * AUTO[e.auto - 1] * FINAL;
          if (now > 2050 && e.auto < 5 && e.shift <= 0) { e.auto++; e.shift = 0.4; }
          else if (now < 1000 && e.auto > 1 && e.shift <= 0) { e.auto--; e.shift = 0.3; }
        }
        const ratio = (gear === 'R' ? -3.6 : AUTO[e.auto - 1]) * FINAL;
        const rpmW = Math.abs(wheelRpm * ratio);
        const target = Math.max(rpmW, idle + throttle * (gear === 'R' ? 600 : 900));
        e.rpm += (target - e.rpm) * Math.min(1, dt * 5);
        let thr = throttle;
        if (e.rpm > 2350) thr = 0;
        if (e.shift > 0) thr *= 0.35;
        const curve = 0.7 + 0.3 * Math.sin(clamp((e.rpm - 600) / 1900, 0, 1) * Math.PI);
        const tc = 1 + Math.max(0, 1 - rpmW / 900) * 0.8; // convertidor de par
        const torque = 1000 * curve * this.powerFactor(st) * thr * tc - (thr === 0 && rpmW > 900 ? 40 : 0);
        F += (torque * ratio * 0.85) / R;
        if (onBlocks || !wheelsIn[2] || !wheelsIn[3]) F = 0;
      }
      e.rpm = clamp(e.rpm, 0, 2500);
    }
    const brakeF = 70000 * brake + (this.handbrake ? 60000 : 0);
    if (Math.abs(vf) > 0.3) F -= Math.sign(vf) * brakeF;
    else if (brakeF > 0 && Math.abs(F) < brakeF) { F = 0; vf *= 0.5; }
    const wet = W.wet || 0, mud = grass ? wet * (surf === 0 ? 1 : 0.6) : 0;
    const crr = (grass ? 0.03 : 0.012) * (1 + mud * 3);
    const Fmax = (grass ? 0.7 - mud * 0.45 : 0.95 - wet * 0.2) * mass * 9.81;
    if (Math.abs(F) > Fmax && throttle > 0.3) { F = Math.sign(F) * Fmax; if (mud > 0.4 && Math.abs(vf) < 3) game.warnOnce?.('bmudspin', 'El autobús patina en el lodo: es muy pesado para el pasto mojado. Busca el camino pavimentado.', 20); }
    F -= Math.sign(vf) * crr * mass * 9.81 * (Math.abs(vf) > 0.05 ? 1 : 0);
    F -= 4.0 * vf * Math.abs(vf);
    const missing = wheelsIn.filter((w) => !w).length;
    if (missing && !onBlocks) F -= vf * 12000 * missing;
    const sinYaw = Math.sin(this.yaw), cosYaw = Math.cos(this.yaw);
    const aSlope = 9.81 * n.y * (n.x * sinYaw + n.z * cosYaw);
    const aLat = 9.81 * n.y * (n.x * cosYaw - n.z * sinYaw);
    if (onBlocks) { vf = 0; vl = 0; }
    else {
      let a = F / mass + aSlope;
      if (Math.abs(vf) < 0.3 && (this.handbrake || brake) && Math.abs(aSlope) < 3.5 && !throttle) { a = 0; vf *= 0.8; }
      vf += a * dt;
      vl += aLat * dt;
      const wg = this.host.slot('wFL').item?.def.grip || 1;
      const tq = ['wFL', 'wFR', 'wRL', 'wRR'].reduce((a, id) => a + (this.host.slot(id).item ? Math.min(1, 0.55 + this.host.slot(id).item.cond / 100) : 1), 0) / 4;
      let grip = (grass ? 4.5 : 8) * wg * tq * (1 - (grass ? mud * 0.5 : wet * 0.25));
      if (this.handbrake && Math.abs(vf) > 3) grip = 1.2;
      vl *= Math.exp(-grip * dt);
      const frontOk = wheelsIn[0] && wheelsIn[1];
      this.yaw += (frontOk ? (vf * Math.tan(this.steer)) / WB : 0) * dt;
    }
    const f2 = new THREE.Vector2(Math.sin(this.yaw), Math.cos(this.yaw)), l2 = new THREE.Vector2(Math.cos(this.yaw), -Math.sin(this.yaw));
    this.vel.copy(f2.multiplyScalar(vf)).add(l2.multiplyScalar(vl));
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.y * dt;
    this.collide(game);
    // altura e inclinación con las 4 esquinas
    const h = CORN.map(([lx, lz], i) => {
      const wx = this.pos.x + lx * cosYaw + lz * sinYaw, wz = this.pos.z - lx * sinYaw + lz * cosYaw;
      const g = W.groundAt(wx, wz, this.pos.y + 1.2);
      let hh;
      if (this.blocks[i]) hh = g;
      else { const r = this.wheelR(i); hh = r ? g + (r - R) : g - 0.3; }
      // el gato empuja esa esquina hacia arriba
      if (i === this.jackCorner) hh = Math.max(hh, g - 0.2 + this.jackH);
      return hh;
    });
    const targetY = (h[0] + h[1] + h[2] + h[3]) / 4;
    const tp = Math.atan2((h[0] + h[1]) / 2 - (h[2] + h[3]) / 2, WB);
    const tr = Math.atan2((h[0] + h[2]) / 2 - (h[1] + h[3]) / 2, TRACK);
    // la suspensión de aire es más suave
    const k = 55 / this.comfort, c = 10 + 3 * this.comfort;
    if (this._snap) { this.pos.y = targetY; this.pitch = tp; this.roll = tr; this.vy = this.vp = this.vr = 0; this._snap = false; }
    this.vy += ((targetY - this.pos.y) * k - this.vy * c) * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y < targetY - 0.25) { this.pos.y = targetY - 0.25; this.vy = Math.max(0, this.vy); }
    this.vp += ((tp - this.pitch) * k - this.vp * c) * dt; this.pitch += this.vp * dt;
    this.vr += ((tr - this.roll) * k - this.vr * c) * dt; this.roll += this.vr * dt;
    // qué tanto brinca (molesta a los pasajeros)
    const raw = (Math.abs(this.vy) + Math.abs(this.vp) * 3 + Math.abs(this.vr) * 3) / this.comfort + (grass ? Math.abs(vf) * 0.01 : 0);
    this.bump += (raw - this.bump) * Math.min(1, dt * 3);
    this.root.position.copy(this.pos);
    this.root.rotation.set(-this.pitch, this.yaw, this.roll);
    for (let i = 0; i < 4; i++) this.blockMeshes[i].visible = this.blocks[i];
    // llantas
    this.spin += (vf / R) * dt;
    for (const s of this.host.slots) {
      if (s.wheel === undefined || !s.item) continue;
      const m = s.item.mesh, right = s.wheel % 2 === 1, steer = s.wheel < 2 ? this.steer : 0;
      m.rotation.set(right ? -this.spin : this.spin, (right ? Math.PI : 0) + steer, 0);
      m.position.y = s.item.def.radius || R;
    }
    this.wheelPivot.rotation.z = -this.steer * 3;
    // luces
    const batOk = st.batOk && st.charge > 3 && st.fuses;
    const lightsOn = this.lights && batOk;
    const dk = NIGHT.u.value;
    this.headMat.emissiveIntensity = lightsOn ? 3 : 0;
    this.tailMat.emissiveIntensity = (lightsOn ? 1.5 : 0.05) + (brake > 0 && driving && batOk ? 2 : 0);
    this.destMat.emissiveIntensity = lightsOn || (batOk && this.ignition) ? 1.4 : 0;
    this.spots.forEach((s) => (s.intensity = lightsOn ? 170 : 0));
    this.beams.forEach((b) => { b.material.uniforms.uOn.value = lightsOn ? 1 : 0; b.visible = lightsOn && dk > 0.02; });
    this.glows.forEach((g) => { g.material.opacity = lightsOn ? 0.35 + 0.65 * dk : 0; g.visible = lightsOn; });
    this.tailGlows.forEach((g) => { g.material.opacity = lightsOn ? 0.25 + 0.6 * dk : 0; g.visible = lightsOn; });
    const cabin = batOk && (this.lights || (this.doorsOpen && dk > 0.3) || (this.ignition && dk > 0.3));
    this.cabinMat.emissiveIntensity = cabin ? 1.6 : 0;
    this.cabinLight.intensity = cabin ? 5 : 0;
    this.btnDoorMat.emissiveIntensity = batOk ? (this.doorsOpen ? 2 : 0.5) : 0;
    this.btnAcMat.emissiveIntensity = batOk ? (this.ac ? 2 : 0.5) : 0;
    // temperatura de adentro: el clima enfría, el sol calienta, con la puerta abierta se va el fresco
    const amb = game.ambientTemp ? game.ambientTemp() : 30;
    const acW = this.acWorking(st);
    const fanOn = this.fan && batOk;
    let tgt = amb + 4, kk = 0.008;
    // solo los ventiladores: mueven el aire y quitan el bochorno, pero no enfrían de verdad
    if (fanOn) { tgt = amb + 1; kk = 0.015; }
    if (this.anyDoorOpen()) { tgt = amb; kk = 0.03; }
    // el clima lleva la cabina a la temperatura que pusiste (enfría o calienta); con ventiladores, más rápido
    if (acW) { const cool = this.host.slot('b_clima').item.def.cool || 1; tgt = this.anyDoorOpen() ? Math.max(this.setT, amb - 3) : this.setT; kk = 0.05 * cool * (fanOn ? 1.8 : 1); }
    this.cabinT += (tgt - this.cabinT) * Math.min(1, kk * dt);
    // piezas flojas se caen con el camino
    if (Math.abs(vf) > 4) {
      for (const s of this.host.slots) {
        if (!s.item || !s.item.bolts.length || s.door !== undefined) continue;
        const loose = this.host.looseness(s);
        if (loose <= 0 || this.host.dependents(s).length) continue;
        if (Math.random() < loose * Math.abs(vf) * 0.003 * dt) game.partFell(this, s);
      }
    }
    return { speed: Math.abs(vf) * 3.6, vf, rpm: e.rpm, throttle };
  }

  collide(game) {
    const W = this.world, out = this._co || (this._co = []);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), r = 1.25;
    const T = game.truck;
    for (const lz of [3.75, 1.9, 0, -1.9, -3.75]) {
      const cx = this.pos.x + lz * sy, cz = this.pos.z + lz * cy;
      W.boxes.query(cx, cz, r + 1, out);
      for (const b of out) {
        if (b.y1 < this.pos.y + 0.3 || b.y0 > this.pos.y + 3) continue;
        const qx = clamp(cx, b.x0, b.x1), qz = clamp(cz, b.z0, b.z1);
        let dx = cx - qx, dz = cz - qz, d = Math.hypot(dx, dz);
        if (d < r) { if (d < 1e-4) { dx = 0; dz = 1; d = 0; } else { dx /= d; dz /= d; } this.push(dx, dz, r - d, game); }
      }
      W.circles.query(cx, cz, r + 2, out);
      for (const c of out) { const dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz); if (d < r + c.r && d > 1e-4) this.push(dx / d, dz / d, r + c.r - d, game); }
      for (const o of game.dynamicObstacles || []) {
        if (o.bus) continue;
        const dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz);
        if (d < r + o.r && d > 1e-4) { if (o.animal) game.onAnimalHit?.(o.animal, this.vel.length()); this.push(dx / d, dz / d, r + o.r - d, game); }
      }
      if (T) for (const tz of [1.6, 0, -1.6]) {
        const p = T.toWorld(0, tz), dx = cx - p.x, dz = cz - p.z, d = Math.hypot(dx, dz);
        if (d < r + 1.0 && d > 1e-4) this.push(dx / d, dz / d, r + 1.0 - d, game);
      }
    }
  }
  push(nx, nz, pen, game) {
    this.pos.x += nx * pen; this.pos.z += nz * pen;
    const vn = this.vel.x * nx + this.vel.y * nz;
    if (vn < 0) { this.vel.x -= nx * vn * 1.2; this.vel.y -= nz * vn * 1.2; if (-vn > 4) game.busCrash(-vn, nx, nz); }
  }
  // círculos para que la camioneta, la moto y la gente choquen con el autobús
  circles(out) { for (const lz of [3.75, 1.9, 0, -1.9, -3.75]) { const p = this.toWorld(0, lz); out.push({ x: p.x, z: p.z, r: 1.25, bus: true }); } return out; }

  toLocal(x, z) { const dx = x - this.pos.x, dz = z - this.pos.z, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); return { x: dx * cy - dz * sy, z: dx * sy + dz * cy }; }
  toWorld(lx, lz) { const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); return { x: this.pos.x + lx * cy + lz * sy, z: this.pos.z - lx * sy + lz * cy }; }

  // ---------------- caminar adentro ----------------
  static inWalk(x, z) { return WALK.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1); }
  // mueve dentro de las zonas; si sale por una puerta abierta, regresa {exit: i}
  walk(lx, lz, nx, nz) {
    for (let i = 0; i < BUS_DOORS.length; i++) {
      const d = BUS_DOORS[i];
      if (nx < -1.02 && nz > d.z0 && nz < d.z1 && this.doorOpenEff(i)) return { x: nx, z: nz, exit: i };
    }
    if (Bus.inWalk(nx, nz)) return { x: nx, z: nz };
    if (Bus.inWalk(nx, lz)) return { x: nx, z: lz };
    if (Bus.inWalk(lx, nz)) return { x: lx, z: nz };
    // atorado en la orilla de una zona: se desliza hacia el pasillo
    const step = Math.hypot(nx - lx, nz - lz), tx = lx - Math.sign(lx) * Math.min(Math.abs(lx), step);
    if (Bus.inWalk(tx, nz)) return { x: tx, z: nz };
    if (Bus.inWalk(tx, lz)) return { x: tx, z: lz };
    return { x: lx, z: lz, blocked: nx < -1.02 };
  }

  serialize() {
    return {
      pos: this.pos.toArray(), yaw: this.yaw, fluids: this.fluids, eng: { temp: this.eng.temp, gear: this.eng.gear, block: this.eng.block, seized: this.eng.seized }, km: this.km, dent: this.dent,
      blocks: this.blocks, paint: '#' + this.paint.color.getHexString(), hatch: this.host.hoodOpen, hb: this.handbrake, lux: this.lux, doors: this.doorsOpen, ac: this.ac, cabinT: this.cabinT, lights: this.lights, setT: this.setT, fan: this.fan, front: !!this.host.frontOpen, locked: this.locked, fv: 1,
    };
  }
  load(d) {
    this.pos.fromArray(d.pos); this.yaw = d.yaw; Object.assign(this.fluids, d.fluids); Object.assign(this.eng, d.eng, { running: false, rpm: 0, auto: 1 });
    if (d.fluids.oilQ === undefined) delete this.fluids.oilQ;
    this._snap = true; this.vel.set(0, 0);
    this.blocks = d.blocks; this.km = d.km || 0; this.dent = d.dent || { front: 0, rear: 0, left: 0, right: 0 }; this.setPaint(d.paint === '#9a978a' ? '#ddd6c3' : d.paint); this.host.hoodOpen = !!d.hatch; this.handbrake = d.hb ?? true;
    this.setLux(d.lux); this.doorsOpen = !!d.doors; this.doorAmt = this.doorsOpen ? 1 : 0; this.ac = !!d.ac; this.cabinT = d.cabinT ?? 30; this.lights = !!d.lights; this.setT = d.setT ?? 22; this.fan = !!d.fan;
    this.host.frontOpen = !!d.front; this.locked = !!d.locked && !this.doorsOpen;
    this.ignition = false;
  }
}
