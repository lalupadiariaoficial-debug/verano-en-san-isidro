import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from './batch.js';

// Postes con flechas en los cruces: cada flecha apunta hacia el lugar y dice a qué distancia está.

const SHORT = {
  'San Isidro del Monte': 'San Isidro',
  'Gasolinera San Isidro': 'Gasolinera',
  'Refacciones El Pistón': 'Refacciones El Pistón',
  'Abarrotes La Esperanza': 'Abarrotes La Esperanza',
  'Paquetería Envíos del Valle': 'Paquetería',
  'Taller Hermanos Ríos': 'Taller Hermanos Ríos',
  'Leñería Don Chuy': 'Leñería Don Chuy',
  'Planta de tratamiento': 'Planta de tratamiento',
  'Presa El Salto (muelle)': 'Presa El Salto',
  'El Ocotal': 'El Ocotal',
  'Casa del abuelo (tu casa)': 'Tu casa',
  'Parroquia de San Isidro': 'Parroquia',
};
// los más importantes pesan menos y salen antes en el poste
const PRIORITY = { 'Refacciones El Pistón': 0.45, 'Gasolinera San Isidro': 0.5, 'San Isidro del Monte': 0.5, 'Casa del abuelo (tu casa)': 0.35, 'Abarrotes La Esperanza': 0.8 };

const CELL_W = 512, CELL_H = 96, COLS = 4, ROWS = 21;
const BOARD_L = 2.0, BOARD_H = 0.42, TIP = 0.3, GAP = 0.48;

function fmtDist(d) {
  if (d < 950) return Math.max(50, Math.round(d / 50) * 50) + ' m';
  return (d / 1000).toFixed(1).replace('.0', '') + ' km';
}

export function buildSignposts(world) {
  const W = world;
  const town = W.places.find((p) => p.kind === 'town');
  const dests = W.places.filter((p) => SHORT[p.name]);

  // cruces donde va un poste
  const junctions = [];
  for (const r of W.roads) {
    if (r.closed) continue;
    const a = r.pts[0], b = r.pts[Math.min(6, r.pts.length - 1)];
    junctions.push({ x: a.x, z: a.z, dx: b.x - a.x, dz: b.z - a.z, w: r.w });
  }
  // cruces dentro del pueblo
  for (const x of [260, 340]) for (const z of [-120, -40, 40]) junctions.push({ x, z, dx: 1, dz: 0, w: 6 });
  // a la salida de la casa
  const home = W.places.find((p) => p.kind === 'home');
  if (home) junctions.push({ x: -756, z: 664, dx: 0, dz: -1, w: 5, here: true });

  // quitar cruces repetidos (calles que empiezan en el mismo punto)
  const uniq = [];
  for (const j of junctions) if (!uniq.some((u) => Math.hypot(u.x - j.x, u.z - j.z) < 25)) uniq.push(j);

  const tmp = [];
  const blocked = (x, z) => {
    if (W.isWater(x, z, 2)) return true;
    for (const f of W.footprints) if (x > f.x0 - 0.8 && x < f.x1 + 0.8 && z > f.z0 - 0.8 && z < f.z1 + 0.8) return true;
    W.boxes.query(x, z, 1.5, tmp);
    for (const b of tmp) if (x > b.x0 - 0.6 && x < b.x1 + 0.6 && z > b.z0 - 0.6 && z < b.z1 + 0.6) return true;
    W.circles.query(x, z, 3, tmp);
    for (const c of tmp) if (Math.hypot(x - c.x, z - c.z) < c.r + 0.8) return true;
    const rd = W.roadDist(x, z, 25).d;
    return rd < 1.0 || rd > 4.5;
  };
  const posts = [];
  for (const j of uniq) {
    const L = Math.hypot(j.dx, j.dz) || 1, ux = j.dx / L, uz = j.dz / L, nx = -uz, nz = ux;
    let spot = null;
    for (const along of [8, 11, 5, 14, 3]) {
      for (const side of [1, -1]) {
        for (const off of [j.w / 2 + 1.6, j.w / 2 + 2.6, j.w / 2 + 3.6]) {
          const x = j.x + ux * along + nx * off * side, z = j.z + uz * along + nz * off * side;
          if (!blocked(x, z)) { spot = { x, z }; break; }
        }
        if (spot) break;
      }
      if (spot) break;
    }
    if (spot) posts.push(spot);
  }

  // qué letreros lleva cada poste
  const atlas = document.createElement('canvas');
  atlas.width = CELL_W * COLS; atlas.height = CELL_H * ROWS;
  const ctx = atlas.getContext('2d');
  let cell = 0;
  const label = (name, dist) => {
    if (cell >= COLS * ROWS) return null;
    const cx = (cell % COLS) * CELL_W, cy = Math.floor(cell / COLS) * CELL_H;
    cell++;
    ctx.fillStyle = '#1f6a3c'; ctx.fillRect(cx, cy, CELL_W, CELL_H);
    ctx.strokeStyle = '#f2f2ea'; ctx.lineWidth = 5; ctx.strokeRect(cx + 6, cy + 6, CELL_W - 12, CELL_H - 12);
    ctx.fillStyle = '#f7f7f0'; ctx.textBaseline = 'middle';
    let fs = 50;
    const setF = () => { ctx.font = `700 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`; };
    setF();
    ctx.textAlign = 'right';
    ctx.fillText(dist, cx + CELL_W - 70, cy + CELL_H / 2 + 2);
    const dw = ctx.measureText(dist).width;
    ctx.textAlign = 'left';
    while (ctx.measureText(name).width > CELL_W - 130 - dw && fs > 22) { fs -= 2; setF(); }
    ctx.fillText(name, cx + 22, cy + CELL_H / 2 + 2);
    return { u0: cx / atlas.width, v0: 1 - (cy + CELL_H) / atlas.height, u1: (cx + CELL_W) / atlas.width, v1: 1 - cy / atlas.height };
  };

  const shape = new THREE.Shape();
  shape.moveTo(0, -BOARD_H / 2); shape.lineTo(BOARD_L - TIP, -BOARD_H / 2); shape.lineTo(BOARD_L, 0);
  shape.lineTo(BOARD_L - TIP, BOARD_H / 2); shape.lineTo(0, BOARD_H / 2); shape.closePath();
  const base = new THREE.ShapeGeometry(shape);

  const boardGeo = (uv, back) => {
    const g = base.clone();
    const pos = g.attributes.position, uva = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      let fu = Math.min(1, x / (BOARD_L - TIP * 0.35));
      if (back) fu = 1 - Math.min(1, (x - TIP * 0.35) / (BOARD_L - TIP * 0.35));
      const fv = (y + BOARD_H / 2) / BOARD_H;
      fu = Math.max(0, Math.min(1, fu));
      uva.setXY(i, uv.u0 + (uv.u1 - uv.u0) * fu, uv.v0 + (uv.v1 - uv.v0) * fv);
      pos.setZ(i, back ? -0.018 : 0.018);
    }
    if (back) { const idx = g.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; } }
    g.computeVertexNormals();
    return g;
  };

  const boards = [], sticks = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const p of posts) {
    const y = W.heightAt(p.x, p.z);
    const inTown = town && Math.hypot(p.x - town.x, p.z - town.z) < 230;
    const list = dests.map((d) => ({ d, dist: Math.hypot(d.x - p.x, d.z - p.z) }))
      .filter(({ d, dist }) => {
        if (dist < 35 || (d.kind === 'home' && dist < 150)) return false;
        const dIn = town && Math.hypot(d.x - town.x, d.z - town.z) < 230 && d.kind !== 'town';
        if (!inTown && dIn && d.name !== 'Refacciones El Pistón') return false; // de lejos basta "San Isidro"
        if (inTown && d.kind === 'town') return false;
        return true;
      })
      .sort((a, b) => a.dist * (PRIORITY[a.d.name] || 1) - b.dist * (PRIORITY[b.d.name] || 1))
      .slice(0, inTown ? 5 : 4);
    if (!list.length) continue;
    sticks.push({ x: p.x, y, z: p.z, h: 1.2 + list.length * GAP + 0.3 });
    (W.signpostList || (W.signpostList = [])).push({ x: p.x, z: p.z, dests: list.map((l) => SHORT[l.d.name]) });
    list.forEach(({ d, dist }, i) => {
      const uv = label(SHORT[d.name], fmtDist(dist * 1.15));
      if (!uv) return;
      const ang = Math.atan2(-(d.z - p.z), d.x - p.x);
      q.setFromAxisAngle(up, ang);
      m4.compose(new THREE.Vector3(p.x, y + 1.2 + (list.length - 1 - i) * GAP + BOARD_H / 2, p.z), q, new THREE.Vector3(1, 1, 1));
      // separa un poco la flecha del poste
      const off = new THREE.Matrix4().makeTranslation(0.07, 0, 0);
      for (const back of [false, true]) boards.push(boardGeo(uv, back).applyMatrix4(off).applyMatrix4(m4));
    });
    W.addCircle(p.x, p.z, 0.12);
  }
  if (!boards.length) return;

  const tex = new THREE.CanvasTexture(atlas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.12 });
  const mesh = new THREE.Mesh(mergeGeometries(boards), mat);
  mesh.castShadow = true;
  W.group.add(mesh);

  const poles = sticks.map((s) => {
    const g = new THREE.CylinderGeometry(0.045, 0.05, s.h, 8);
    g.translate(s.x, s.y + s.h / 2, s.z);
    return g;
  });
  const pm = new THREE.Mesh(mergeGeometries(poles), M.metal);
  pm.castShadow = true;
  W.group.add(pm);
  W.signposts = posts.length;
}
