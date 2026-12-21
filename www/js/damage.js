// ---------------------------------------------------------------------------
// Daño por choques: según dónde pegaste (frente, atrás o un lado) se dañan las
// piezas de esa zona, la carrocería se abolla y el vehículo puede quedar
// desalineado (se va de lado). En el taller de los Ríos lo enderezan.
// ---------------------------------------------------------------------------
import { updateBoltVisual } from './parts.js';

const ZONES = {
  truck: {
    front: ['radiador', 'manguera_sup', 'manguera_inf', 'bomba_agua', 'alternador', 'banda', 'bateria', 'wFL', 'wFR'],
    rear: ['tanque', 'escape', 'wRL', 'wRR'],
    left: ['wFL', 'wRL', 'escape', 'susp'],
    right: ['wFR', 'wRR', 'susp'],
  },
  // el autobús lleva el motor atrás
  bus: {
    front: ['b_valv_puerta', 'b_fusibles', 'wFL', 'wFR'],
    rear: ['b_radiador', 'b_mangueras', 'b_alternador', 'b_compresor', 'b_banda', 'b_turbo'],
    left: ['wFL', 'wRL', 'puerta1'],
    right: ['wFR', 'wRR', 'b_susp'],
  },
};
// truck: llanta izquierda = x+ (wFL en +0.8)
export function crashZone(veh, nx, nz) {
  const fx = Math.sin(veh.yaw), fz = Math.cos(veh.yaw);
  const d = nx * fx + nz * fz; // la normal apunta del obstáculo hacia el vehículo
  if (d < -0.55) return 'front';
  if (d > 0.55) return 'rear';
  const side = nx * fz - nz * fx; // + : el golpe vino del lado x+ (izquierdo)
  return side < 0 ? 'left' : 'right';
}
const ZONE_NAME = { front: 'el frente', rear: 'la parte de atrás', left: 'el costado izquierdo', right: 'el costado derecho' };

// regresa un texto con lo que se dañó (o '' si fue leve)
export function applyCrash(veh, kind, impact, nx, nz) {
  const zone = crashZone(veh, nx, nz);
  const dent = veh.dent || (veh.dent = { front: 0, rear: 0, left: 0, right: 0 });
  const hard = Math.max(0, impact - (kind === 'bus' ? 5 : 6));
  dent[zone] = Math.min(1, dent[zone] + hard * 0.035);
  const H = veh.host, hurt = [];
  const ids = ZONES[kind][zone].filter((id) => H.slot(id)?.item);
  const n = Math.min(ids.length, 1 + Math.floor(hard / 5));
  for (let i = 0; i < n; i++) {
    const id = ids.splice(Math.floor(Math.random() * ids.length), 1)[0];
    const it = H.slot(id).item;
    const loss = hard * (2 + Math.random() * 3);
    it.cond = Math.max(0, it.cond - loss);
    if (loss > 8) hurt.push(it.def.name + (it.cond <= 0 ? ' (rota)' : ''));
    // un golpe fuerte también afloja tornillos de esa pieza
    if (hard > 8 && it.bolts.length) { const b = Math.floor(Math.random() * it.bolts.length); it.bolts[b] = Math.max(0, it.bolts[b] - 2); updateBoltVisual(it); }
  }
  applyDentVisual(veh);
  if (!hard) return '';
  return `Le pegaste en ${ZONE_NAME[zone]}${hurt.length ? '. Se dañó: ' + hurt.join(', ') : ''}.`;
}

// cuánto se va de lado al manejar (radianes de volante)
export function alignPull(veh) {
  const d = veh.dent; if (!d) return 0;
  return (d.left - d.right) * 0.035 + (d.front - 0.3 > 0 ? (d.front - 0.3) * 0.02 : 0);
}
export function dentTotal(veh) { const d = veh.dent; return d ? d.front + d.rear + d.left + d.right : 0; }
export function bodyPct(veh) { return Math.round(100 - Math.min(100, dentTotal(veh) * 40)); }

// abolladura visible del frente de la camioneta (el cofre y la defensa se hunden un poco)
export function applyDentVisual(veh) {
  const d = veh.dent;
  if (!veh.front || !d) return;
  veh.front.position.z = -0.11 * d.front;
  veh.front.rotation.x = -0.035 * d.front;
  veh.front.rotation.z = 0.02 * (d.left - d.right) * d.front;
}
export function fixDents(veh) { veh.dent = { front: 0, rear: 0, left: 0, right: 0 }; applyDentVisual(veh); }
