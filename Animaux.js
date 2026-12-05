/* =====================================================================
   Animaux.js — pigeons PROCÉDURAUX améliorés (trottoirs stricts, carrefours, vol en altitude, LOD)
   API attendue par index.html :
     ANIMAUX.preload(ctx)  -> Promise
     ANIMAUX.onSpawn()
     ANIMAUX.update(dt)
   Réglages rapides dans l'URL :  ?oiseaux=0  (aucun)   ?oiseaux=40  (nombre)
   ===================================================================== */
(function () {
'use strict';
if (typeof THREE === 'undefined') return;

/* ------------------------------ utilitaires ------------------------------ */
const PI = Math.PI, TAU = PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; else if (d < -PI) d += TAU; return d; };
const appr = (v, t, r) => v < t ? Math.min(t, v + r) : Math.max(t, v - r);
const frac = x => x - Math.floor(x);
const NOB = -1e8;                       // topAt() < NOB  => pas de bâtiment à cet endroit

/* ------------------------------ réglages ------------------------------ */
const CFG = {
  n: 44,            // nombre total de pigeons (réparti aux carrefours + vol en altitude)
  highFrac: 0.30,   // part des pigeons en vol haut dans toute la ville
  maxCrossings: 36, // nombre max de carrefours peuplés
  maxDetail: 16,    // max de pigeons articulés proches affichés en même temps (les autres = LOD 1 draw call)
  detailDist: 70,   // distance (m) sous laquelle le pigeon complet articulé est affiché
  vue: 220,         // distance max d'affichage des LOD (m)
  scale: 1.45,      // taille lisible sur mobile
  cruise: 7.5,      // vitesse de vol (m/s)
  volHaut: [16, 36],// altitude (m au-dessus de MAP.g) des patrouilleurs en ville
  swMargin: 0.55,   // marge (m) à l'intérieur du trottoir (loin de la bordure et du goudron)
  spawnMin: 5, spawnMax: 42
};

/* ------------------------------ état global ------------------------------ */
let C = null, P = null, grp = null, G = null, MATS = null, BLOBG = null, BLOBM = null;
let lodFly = null, lodGnd = null;
let birds = [], spawned = false, tNow = 0, lazyT = 0, lastFlock = null, ready = false, frame = 0;
let swMeshes = [], rdMeshes = [], crossings = [], crossCursor = 0, swPerches = [];
const _v = new THREE.Vector3(), _cp = new THREE.Vector3(), _cd = new THREE.Vector3();
const _rc = new THREE.Raycaster(), _ro = new THREE.Vector3(), _rd = new THREE.Vector3(0, -1, 0);
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m4 = new THREE.Matrix4(), _s3 = new THREE.Vector3(), _p3 = new THREE.Vector3();
const SW_MAT_RE = /side_?walks?/i, RD_MAT_RE = /^CityGen_?Streets$/i;

/* ------------------------------ accès au monde ------------------------------ */
const map = () => { try { return C.getMap(); } catch (e) { return null; } };
const stand = (x, z) => { try { return !!C.canStand(x, z); } catch (e) { return true; } };
const top = (x, z) => { try { const t = C.topAt(x, z); return isFinite(t) ? t : -1e9; } catch (e) { return -1e9; } };
const free = (x, z) => top(x, z) < NOB;
const okSpot = (x, z) => stand(x, z) && free(x, z);

function collectCityMeshes() {
  swMeshes.length = 0; rdMeshes.length = 0;
  if (!C || !C.scene) return;
  C.scene.traverse(o => {
    if (!o.isMesh || o.userData.decal || o.userData.noCast) return;
    let p = o; while (p) { if (p === grp) return; p = p.parent; }
    const ms = [].concat(o.material);
    if (ms.some(m => m && SW_MAT_RE.test(m.name || ''))) swMeshes.push(o);
    else if (ms.some(m => m && RD_MAT_RE.test(m.name || ''))) rdMeshes.push(o);
  });
}

function rayHitY(meshes, x, z, g) {
  if (!meshes.length) return -1e9;
  _ro.set(x, g + 3.5, z); _rc.set(_ro, _rd); _rc.far = 6.0;
  const hits = _rc.intersectObjects(meshes, false);
  let best = -1e9;
  for (let i = 0; i < hits.length; i++) {
    const hy = hits[i].point.y;
    if (hy >= g - 0.8 && hy <= g + 1.6 && hy > best) best = hy;
  }
  return best;
}

// Retourne la hauteur exacte du trottoir si (x,z) est STRICTEMENT sur un trottoir (loin du goudron), sinon null
function probeSidewalk(x, z) {
  if (!okSpot(x, z)) return null;
  const M = map(); if (!M) return null;
  if (!swMeshes.length) return null; // sans maillage trottoir identifié, on ne pose pas sur le goudron
  const g = M.g;
  const ySw = rayHitY(swMeshes, x, z, g);
  if (ySw < -1e8) return null;
  const yRd = rayHitY(rdMeshes, x, z, g);
  if (yRd >= ySw - 0.02) return null;
  const m = CFG.swMargin;
  if (m > 0) {
    const offs = [[m, 0], [-m, 0], [0, m], [0, -m]];
    for (let i = 0; i < 4; i++) {
      const px = x + offs[i][0], pz = z + offs[i][1];
      if (!okSpot(px, pz)) return null;
      const ys = rayHitY(swMeshes, px, pz, g);
      if (ys < -1e8 || Math.abs(ys - ySw) > 0.18) return null;
      const yr = rayHitY(rdMeshes, px, pz, g);
      if (yr >= ys - 0.02) return null;
    }
  }
  return ySw;
}

function groundAcc(x, z) { try { const y = C.groundAt(x, z); return isFinite(y) ? y : null; } catch (e) { return null; } }
function ghAt(x, z) {
  const M = map(); if (!M || !M.GH) return null;
  let k = -1; try { k = C.cellAt(x, z); } catch (e) { return null; }
  if (k < 0) return null;
  const v = M.GH[k]; return (v === undefined || !isFinite(v)) ? null : v;
}
function measureGround(b, x, z, exactY) {
  const acc = exactY != null ? exactY : groundAcc(x, z), gh = ghAt(x, z), M = map();
  b.gy0 = acc != null ? acc : (M && isFinite(M.g) ? M.g : (b.gy0 || 0));
  b.gOff = (acc != null && gh != null) ? clamp(acc - gh, -3, 3) : 0;
  b.gy = b.gy0;
  return b.gy0;
}
function groundNow(b, x, z) {
  const gh = ghAt(x, z);
  if (gh == null) return b.gy;
  return clamp(gh + b.gOff, b.gy0 - .6, b.gy0 + .6);
}
function pathClear(x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / 3.5));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (!free(lerp(x0, x1, t), lerp(z0, z1, t))) return false;
  }
  return true;
}

/* ------------------------------ détection des carrefours ------------------------------ */
function findCityCrossings(M) {
  const out = []; if (!M || M.free || !M.walk) return out;
  const N = Math.round(Math.sqrt(M.walk.length)); if (N < 64) return out;
  const D = 128, f = N / D, cd = M.cell * f, w = new Uint8Array(D * D);
  for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) {
    const si = Math.min(N - 1, Math.floor(i * f + f * .5)), sj = Math.min(N - 1, Math.floor(j * f + f * .5));
    w[j * D + i] = M.walk[sj * N + si] ? 1 : 0;
  }
  const rx = new Uint16Array(D * D), rz = new Uint16Array(D * D);
  for (let j = 0; j < D; j++) { let i = 0; while (i < D) { if (!w[j * D + i]) { i++; continue; } let e = i; while (e < D && w[j * D + e]) e++; for (let q = i; q < e; q++) rx[j * D + q] = e - i; i = e; } }
  for (let i = 0; i < D; i++) { let j = 0; while (j < D) { if (!w[j * D + i]) { j++; continue; } let e = j; while (e < D && w[e * D + i]) e++; for (let q = j; q < e; q++) rz[q * D + i] = e - j; j = e; } }
  const hist = new Uint32Array(D + 1); let tot = 0;
  for (let k = 0; k < D * D; k++) if (w[k]) { hist[Math.min(rx[k], rz[k])]++; tot++; }
  let acc = 0, med = 0; for (let v = 0; v <= D; v++) { acc += hist[v]; if (acc >= tot / 2) { med = v; break; } }
  const T = Math.max(Math.round(1.5 * med), Math.round(24 / cd));
  const lab = new Uint8Array(D * D), st = new Int32Array(D * D), sp = 42 / cd, big = 65 / cd;
  for (let s0 = 0; s0 < D * D && out.length < 120; s0++) {
    if (lab[s0] || !w[s0] || rx[s0] < T || rz[s0] < T) continue;
    const cells = []; let sp0 = 0, sx = 0, sz = 0, x0 = D, x1 = 0, y0 = D, y1 = 0; st[sp0++] = s0; lab[s0] = 1;
    while (sp0) {
      const p = st[--sp0], i = p % D, j = (p - i) / D; cells.push(p); sx += i; sz += j;
      if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= D || nj >= D) continue;
        const q = nj * D + ni; if (!lab[q] && w[q] && rx[q] >= T && rz[q] >= T) { lab[q] = 1; st[sp0++] = q; }
      }
    }
    if (cells.length < 2) continue;
    const pk = [];
    if (Math.max(x1 - x0, y1 - y0) <= big) {
      const cx = sx / cells.length, cz = sz / cells.length; let bd = 1e18, bq = cells[0];
      for (const p of cells) { const i = p % D, j = (p - i) / D, d = (i - cx) * (i - cx) + (j - cz) * (j - cz); if (d < bd) { bd = d; bq = p; } }
      pk.push([bq % D, (bq - bq % D) / D]);
    } else {
      for (const p of cells) { const i = p % D, j = (p - i) / D; let ok = true; for (const q of pk) { const dx = i - q[0], dz = j - q[1]; if (dx * dx + dz * dz < sp * sp) { ok = false; break; } } if (ok) pk.push([i, j]); }
    }
    pk.forEach(q => out.push({ x: M.x0 + (q[0] + .5) * cd, z: M.z0 - (q[1] + .5) * cd, spots: [], probed: false }));
  }
  return out;
}

function probeCrossingSidewalks(cr) {
  if (cr.probed) return cr.spots;
  cr.probed = true;
  const radii = [9, 13, 17, 22], pts = cr.spots;
  for (let a = 0; a < 16 && pts.length < 4; a++) {
    const ang = (a / 16) * TAU + 0.2, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let r = 0; r < radii.length; r++) {
      const x = cr.x + ca * radii[r], z = cr.z + sa * radii[r];
      const y = probeSidewalk(x, z);
      if (y !== null) {
        let ok = true;
        for (let i = 0; i < pts.length; i++) { if (Math.hypot(pts[i].x - x, pts[i].z - z) < 3.8) { ok = false; break; } }
        if (ok) {
          const sp = { x, y, z, home: cr };
          pts.push(sp); swPerches.push(sp); break;
        }
      }
    }
  }
  return pts;
}

/* =====================================================================
   Géométrie procédurale : on fusionne des ellipsoïdes colorés par sommet
   ===================================================================== */
const _c = new THREE.Color();
const hx = h => { _c.setHex(h); return [_c.r, _c.g, _c.b]; };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function Mesher() {
  const Pp = [], Nn = [], Cc = [];
  const api = {
    ell(rx, ry, rz, ox, oy, oz, col, o) {
      o = o || {};
      const ws = o.ws || 9, hs = o.hs || 6, rot = o.rotX || 0, cs = Math.cos(rot), sn = Math.sin(rot);
      const g = new THREE.SphereGeometry(1, ws, hs).toNonIndexed(), pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const ux = pa.getX(i), uy = pa.getY(i), uz = pa.getZ(i);
        let px = ux * rx, py = uy * ry, pz = uz * rz;
        let nx = ux / rx, ny = uy / ry, nz = uz / rz;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        if (rot) {
          let t = py * cs - pz * sn; pz = py * sn + pz * cs; py = t;
          t = ny * cs - nz * sn; nz = ny * sn + nz * cs; ny = t;
        }
        const c = typeof col === 'function' ? col(ux, uy, uz) : col;
        Pp.push(px + ox, py + oy, pz + oz); Nn.push(nx, ny, nz); Cc.push(c[0], c[1], c[2]);
      }
      g.dispose();
    },
    tri(a, b, c, ca, cb, cc) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      [[a, ca], [b, cb], [c, cc]].forEach(q => {
        Pp.push(q[0][0], q[0][1], q[0][2]); Nn.push(nx, ny, nz); Cc.push(q[1][0], q[1][1], q[1][2]);
      });
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
      g.computeBoundingSphere();
      return g;
    }
  };
  return api;
}

const PIV = .11, NECK_Y = .215, NECK_Z = .105;

function buildGeometry() {
  const cBack = hx(0x7d8590), cBelly = hx(0xb4bac3), cRump = hx(0xd8dce2);
  const cGreen = hx(0x3f7a5f), cPurple = hx(0x7b4f94), cSlate = hx(0x484c55), cTip = hx(0x202226);
  const cHead = hx(0x858c97), cHeadTop = hx(0x666d78);
  const by = y => y - PIV;

  let m = Mesher();
  m.ell(.062, .066, .118, 0, by(.12), -.012, (ux, uy, uz) => {
    let c = mix(cBelly, cBack, sstep(-.55, .45, uy));
    if (uz < -.45) c = mix(c, cRump, sstep(-.45, -.85, uz) * .85);
    return c;
  }, { ws: 11, hs: 8 });
  m.ell(.058, .064, .066, 0, by(.135), .07, (ux, uy, uz) => {
    const sh = mix(cGreen, cPurple, clamp(.5 + ux * .6 + uy * .4, 0, 1));
    return mix(mix(cBelly, cBack, .4), sh, sstep(-.1, .5, uy) * .9);
  }, { ws: 10, hs: 7 });
  m.ell(.032, .052, .034, 0, by(.185), .098, (ux, uy, uz) => {
    const sh = mix(cGreen, cPurple, clamp(.5 + ux * .7 - uy * .3, 0, 1));
    return mix(cBack, sh, .85);
  }, { ws: 8, hs: 6, rotX: -.35 });
  m.ell(.042, .009, .078, 0, by(.108), -.158, (ux, uy, uz) => {
    return uz < -.2 ? mix(cSlate, cTip, sstep(-.2, -.9, uz)) : cSlate;
  }, { ws: 8, hs: 4, rotX: -.1 });
  const body = m.build();

  m = Mesher();
  m.ell(.03, .03, .034, 0, .022, .02, (ux, uy, uz) => mix(cHead, cHeadTop, sstep(0, .8, uy)), { ws: 9, hs: 7 });
  for (const s of [1, -1]) {
    m.ell(.009, .009, .009, s * .023, .03, .028, hx(0xe0732a), { ws: 6, hs: 4 });
    m.ell(.0048, .0048, .0048, s * .029, .03, .03, hx(0x101012), { ws: 5, hs: 3 });
  }
  m.ell(.011, .009, .01, 0, .025, .047, hx(0xf0f0f0), { ws: 6, hs: 4 });
  m.ell(.0085, .0075, .021, 0, .02, .064, hx(0x45464c), { ws: 6, hs: 4 });
  const head = m.build();

  m = Mesher();
  const W = [
    [[0, 0, .045], hx(0xa2a9b3)], [[.07, 0, .042], hx(0x929aa5)], [[.13, 0, .03], hx(0x6d7480)],
    [[.2, 0, 0], hx(0x2a2c31)], [[.215, 0, -.05], hx(0x1f2024)], [[.2, 0, -.09], hx(0x2d2f35)],
    [[.19, 0, -.14], hx(0x26282d)], [[.16, 0, -.105], hx(0x33353b)], [[.15, 0, -.145], hx(0x26282d)],
    [[.12, 0, -.095], hx(0x4a4d55)], [[.11, 0, -.13], hx(0x32343a)], [[.075, 0, -.085], hx(0x3c3f46)],
    [[0, 0, -.045], hx(0xa9b0ba)]
  ];
  for (let i = 1; i < W.length - 1; i++) m.tri(W[0][0], W[i][0], W[i + 1][0], W[0][1], W[i][1], W[i + 1][1]);
  const wing = m.build();

  m = Mesher();
  const cLeg = hx(0xb4505f);
  m.ell(.0065, .05, .0065, 0, -.05, 0, cLeg, { ws: 5, hs: 3 });
  m.ell(.017, .0045, .026, 0, -.097, .013, hx(0x9c4452), { ws: 6, hs: 3 });
  const leg = m.build();

  return { body, head, wing, leg };
}

function buildMaterials() {
  const tints = [[1, 1, 1], [.65, .67, .72], [1.28, 1.24, 1.18], [1.05, .82, .70]];
  return tints.map(t => {
    const b = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, metalness: 0 });
    const w = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, metalness: 0, side: THREE.DoubleSide });
    b.color.setRGB(t[0], t[1], t[2]); w.color.setRGB(t[0], t[1], t[2]);
    return { body: b, wing: w };
  });
}

function makeBlob() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(.55, 'rgba(0,0,0,.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  BLOBM = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  BLOBG = new THREE.PlaneGeometry(1, 1); BLOBG.rotateX(-PI / 2);
}

/* ---------- LOD léger (1 draw call pour tous les pigeons éloignés ou en haute altitude) ---------- */
function lodGeo(avecAiles) {
  const pos = [], col = [];
  const cB = [.62, .66, .74], cH = [.28, .32, .38], cW = [.50, .54, .62], cT = [.26, .28, .34];
  const tri = (a, b, c, ca, cb, cc) => { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); col.push(...ca, ...cb, ...cc); };
  const F = [0, .03, .22], B = [0, .01, -.24], T = [0, .08, .02], Bt = [0, -.04, .02], L = [-.06, .02, .02], R = [.06, .02, .02];
  tri(F, L, T, cH, cB, cB); tri(F, T, R, cH, cB, cB); tri(F, R, Bt, cH, cB, cB); tri(F, Bt, L, cH, cB, cB);
  tri(B, T, L, cT, cB, cB); tri(B, R, T, cT, cB, cB); tri(B, Bt, R, cT, cB, cB); tri(B, L, Bt, cT, cB, cB);
  if (avecAiles) {
    tri([-.04, .04, .08], [-.04, .04, -.10], [-.38, .08, -.03], cW, cW, cW);
    tri([.04, .04, .08], [.38, .08, -.03], [.04, .04, -.10], cW, cW, cW);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.translate(0, .04, 0);
  return g;
}
function buildLOD() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mk = (g, nom) => {
    const im = new THREE.InstancedMesh(g, mat, CFG.n);
    im.name = nom; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
    im.userData.noCast = true; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    grp.add(im); return im;
  };
  lodFly = mk(lodGeo(true), 'Pigeons_LOD_vol');
  lodGnd = mk(lodGeo(false), 'Pigeons_LOD_sol');
}

/* =====================================================================
   Un oiseau
   ===================================================================== */
function makeBird(idx, highFly) {
  const r = Math.random();
  const tint = r < .55 ? 0 : r < .72 ? 1 : r < .84 ? 2 : 3;
  const M = MATS[tint];
  const root = new THREE.Group();
  const bodyG = new THREE.Group(); bodyG.position.y = PIV; root.add(bodyG);
  const mBody = new THREE.Mesh(G.body, M.body); bodyG.add(mBody);
  const mHead = new THREE.Mesh(G.head, M.body); mHead.position.set(0, NECK_Y - PIV, NECK_Z); bodyG.add(mHead);
  const wL = new THREE.Mesh(G.wing, M.wing), wR = new THREE.Mesh(G.wing, M.wing);
  wL.rotation.order = wR.rotation.order = 'YXZ';
  wL.position.set(.05, .155 - PIV, .045); wR.position.set(-.05, .155 - PIV, .045); wR.scale.x = -1;
  bodyG.add(wL, wR);
  const lL = new THREE.Mesh(G.leg, M.body), lR = new THREE.Mesh(G.leg, M.body);
  lL.position.set(.028, .095, 0); lR.position.set(-.028, .095, 0); root.add(lL, lR);
  const sc = CFG.scale * rnd(.92, 1.08) * (highFly ? 1.15 : 1); root.scale.setScalar(sc);
  root.traverse(o => { o.userData.noCast = true; o.userData.noLamp = true; o.castShadow = false; o.receiveShadow = false; });
  const blob = new THREE.Mesh(BLOBG, BLOBM); blob.renderOrder = 3; blob.frustumCulled = false;
  blob.userData.decal = true; blob.userData.noCast = true; blob.castShadow = false;
  grp.add(root, blob);
  return {
    i: idx, root, bodyG, mHead, wL, wR, lL, lR, blob, sc, highFly: !!highFly, home: null,
    x: 0, y: 0, z: 0, h: rnd(0, TAU), gy: 0, gy0: 0, gOff: 0, hx: 0, hz: 0,
    st: 'idle', t: 1, age: 0, react: 0, d: 99, dCam: 999, ahead: 0, hold: false,
    v: 0, v1: .7, vy: 0, tx: 0, tz: 0, ty: 0, alt: 5, ft: 0, turn: 0, clear: true, gliding: false, gt: 1,
    w: rnd(0, 1), pk: rnd(0, 1), ph: 0, fa: 0, len: 1, spread: 0, spreadT: 0,
    pitch: 0, roll: 0, pitchF: 0, rollF: 0, look: 0, lookT: 0, lookTgt: 0, lookX: 0, nup: 0, side: 1, tuck: 0,
    cx: 0, cz: 0, rad: 18, ang: rnd(0, TAU), dir: Math.random() < .5 ? 1 : -1
  };
}

/* ---------------- placement ---------------- */
function placeBird(b, x, z, exactY, home) {
  b.x = x; b.z = z; b.hx = x; b.hz = z; if (home) b.home = home;
  measureGround(b, x, z, exactY); b.y = b.gy;
  b.st = 'idle'; b.t = rnd(.4, 3); b.react = 0; b.v = 0; b.vy = 0; b.spread = 0; b.spreadT = 0; b.tuck = 0;
  b.pitch = 0; b.roll = 0; b.h = rnd(0, TAU); b.hold = false;
}

function findSidewalkNear(cx, cz, rMin, rMax, tries) {
  for (let t = 0; t < tries; t++) {
    const a = rnd(0, TAU), d = rnd(rMin, rMax);
    const x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
    const y = probeSidewalk(x, z);
    if (y !== null) return [x, z, y];
  }
  return null;
}

function placeHighFlyer(b, cr, M) {
  b.home = cr;
  b.cx = cr ? cr.x + rnd(-14, 14) : P.x + rnd(-120, 120);
  b.cz = cr ? cr.z + rnd(-14, 14) : P.z + rnd(-120, 120);
  b.rad = rnd(14, 28); b.ang = rnd(0, TAU); b.dir = Math.random() < .5 ? 1 : -1;
  b.x = b.cx + Math.cos(b.ang) * b.rad; b.z = b.cz + Math.sin(b.ang) * b.rad;
  const tp = top(b.x, b.z), baseY = M ? M.g : 0;
  b.alt = rnd(CFG.volHaut[0], CFG.volHaut[1]);
  b.y = Math.max(baseY + b.alt, tp > NOB ? tp + 4.5 : baseY + b.alt);
  b.gy = baseY; b.gy0 = baseY; b.st = 'fly'; b.spread = 1; b.spreadT = 1; b.tuck = 1; b.hold = false;
  b.h = Math.atan2(-b.dir * Math.sin(b.ang), b.dir * Math.cos(b.ang));
}

function spawnAll() {
  if (!P || !isFinite(P.x) || !isFinite(P.z)) return;
  const M = map(); if (!M) return;
  spawned = true;
  collectCityMeshes();
  swPerches.length = 0; crossCursor = 0;
  crossings = findCityCrossings(M);
  crossings.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z));
  if (crossings.length > CFG.maxCrossings) crossings.length = CFG.maxCrossings;

  // Sondage immédiat des 8 carrefours les plus proches du joueur (< 5 ms)
  const initCross = Math.min(8, crossings.length);
  for (let i = 0; i < initCross; i++) probeCrossingSidewalks(crossings[i]);
  crossCursor = initCross;

  // Quelques perchoirs trottoir tout près du joueur au cas où
  const nearSpots = [];
  for (let a = 0; a < 16 && nearSpots.length < 5; a++) {
    const ang = (a / 16) * TAU, d = 5 + Math.random() * 14;
    const x = P.x + Math.cos(ang) * d, z = P.z + Math.sin(ang) * d;
    const y = probeSidewalk(x, z);
    if (y !== null) {
      const sp = { x, y, z, home: crossings[0] || null };
      nearSpots.push(sp); swPerches.push(sp);
    }
  }

  const nHigh = Math.round(birds.length * CFG.highFrac);
  const nGnd = birds.length - nHigh;
  let bi = 0;

  // 1) Pigeons au sol sur les trottoirs proches + premiers carrefours
  for (let i = 0; i < nearSpots.length && bi < nGnd; i++) {
    birds[bi].highFly = false;
    placeBird(birds[bi++], nearSpots[i].x, nearSpots[i].z, nearSpots[i].y, nearSpots[i].home);
  }
  for (let c = 0; c < initCross && bi < nGnd; c++) {
    const cr = crossings[c];
    for (let k = 0; k < cr.spots.length && k < 2 && bi < nGnd; k++) {
      birds[bi].highFly = false;
      placeBird(birds[bi++], cr.spots[k].x, cr.spots[k].z, cr.spots[k].y, cr);
    }
  }
  // Le reste des pigeons de carrefour survole son carrefour en attendant que ses trottoirs soient sondés
  for (let c = initCross; c < crossings.length && bi < nGnd; c++) {
    const cr = crossings[c], b = birds[bi++];
    b.highFly = false; b.home = cr; b.hold = false;
    b.x = cr.x + rnd(-5, 5); b.z = cr.z + rnd(-5, 5); b.y = M.g + rnd(7, 12);
    b.gy = M.g; b.gy0 = M.g; b.st = 'fly'; b.tx = cr.x; b.tz = cr.z; b.ty = M.g; b.alt = rnd(6, 10);
    b.spread = 1; b.spreadT = 1; b.tuck = 1; b.ft = 29; // choisira vite un trottoir dès que sondé
  }
  while (bi < nGnd) {
    const sp = swPerches.length ? swPerches[bi % swPerches.length] : null;
    if (sp) { birds[bi].highFly = false; placeBird(birds[bi++], sp.x, sp.z, sp.y, sp.home); }
    else { birds[bi].highFly = true; placeHighFlyer(birds[bi++], crossings[0] || null, M); }
  }

  // 2) Pigeons en vol haut dans toute la ville
  for (let k = 0; bi < birds.length; k++, bi++) {
    birds[bi].highFly = true;
    const cr = crossings.length ? crossings[k % crossings.length] : null;
    placeHighFlyer(birds[bi], cr, M);
  }
}

/* =====================================================================
   Comportements au sol (STRICTEMENT sur trottoir)
   ===================================================================== */
function pickWalk(b) {
  for (let t = 0; t < 8; t++) {
    const home = Math.random() < .6, d = rnd(.6, 2.8), a = rnd(0, TAU);
    const x = (home ? b.hx : b.x) + Math.sin(a) * (home ? rnd(0, 3.5) : d);
    const z = (home ? b.hz : b.z) + Math.cos(a) * (home ? rnd(0, 3.5) : d);
    if (Math.hypot(x - b.x, z - b.z) < .4) continue;
    const y = probeSidewalk(x, z);
    if (y === null) continue; // jamais sur le goudron
    b.tx = x; b.tz = z; b.ty = y; b.v1 = rnd(.5, .95);
    b.t = Math.hypot(x - b.x, z - b.z) / b.v1 + 2; b.st = 'walk'; return true;
  }
  return false;
}
function chooseNext(b) {
  const r = Math.random();
  if (r < .42) { b.st = 'peck'; b.t = rnd(2, 5.5); b.pk = Math.random(); }
  else if (r < .78) { if (!pickWalk(b)) { b.st = 'idle'; b.t = rnd(1, 2.5); } }
  else if (r < .88) { b.st = 'preen'; b.t = rnd(1.4, 2.8); b.side = Math.random() < .5 ? 1 : -1; }
  else { b.st = 'idle'; b.t = rnd(1.2, 3.5); }
}
function walkStep(b, v, dt) {
  const nx = b.x + Math.sin(b.h) * v * dt, nz = b.z + Math.cos(b.h) * v * dt;
  // On reste proche du chemin déjà vérifié (trottoir)
  if (okSpot(nx, nz)) { b.x = nx; b.z = nz; return true; }
  return false;
}
function lookAround(b, dt) {
  b.lookT -= dt;
  if (b.lookT <= 0) { b.lookT = rnd(.6, 1.9); b.lookTgt = rnd(-.9, .9); b.lookX = Math.random() < .25 ? rnd(-.15, .25) : 0; }
}

function doGround(b, dt, d) {
  const spd = P.spd || 0, thr = 2.7 + clamp(spd, 0, 9) * .5;
  if (b.react > 0) { b.react -= dt; if (b.react <= 0) { startTakeoff(b, true); return; } }
  else if (d < thr) { b.react = rnd(.02, .22); }
  else if (d < thr * 1.9 && b.st !== 'alert' && (spd > .4 || d < thr * 1.35)) { b.st = 'alert'; b.t = rnd(1.3, 2.6); }

  const toP = Math.atan2(P.x - b.x, P.z - b.z);
  switch (b.st) {
    case 'alert': {
      b.t -= dt;
      const away = toP + PI;
      b.h += clamp(angDiff(b.h, away), -5 * dt, 5 * dt);
      if (Math.abs(angDiff(b.h, away)) < .7) { if (walkStep(b, 1.05, dt)) b.w += 1.05 * dt / .17; }
      b.look = clamp(angDiff(b.h, toP), -1.2, 1.2); b.lookTgt = b.look;
      if (b.t <= 0) { if (d > thr * 1.9) chooseNext(b); else b.t = rnd(1, 2); }
      break;
    }
    case 'walk': {
      b.t -= dt;
      const dd = Math.hypot(b.tx - b.x, b.tz - b.z), want = Math.atan2(b.tx - b.x, b.tz - b.z);
      b.h += clamp(angDiff(b.h, want), -6 * dt, 6 * dt);
      if (Math.abs(angDiff(b.h, want)) < .6) {
        if (walkStep(b, b.v1, dt)) b.w += b.v1 * dt / .17;
        else { b.st = 'idle'; b.t = rnd(.4, 1.2); break; }
      }
      if (dd < .15 || b.t <= 0) { Math.random() < .5 ? chooseNext(b) : (b.st = 'idle', b.t = rnd(.5, 1.6)); }
      break;
    }
    case 'peck':
      b.t -= dt; b.pk += dt * 2.1;
      if (b.t <= 0) chooseNext(b);
      break;
    case 'preen':
      b.t -= dt;
      if (b.t <= 0) chooseNext(b);
      break;
    default:
      b.t -= dt; lookAround(b, dt);
      b.look = lerp(b.look, b.lookTgt, Math.min(1, dt * 8));
      if (b.t <= 0) chooseNext(b);
  }
  const gt = b.st === 'walk' && isFinite(b.ty) ? lerp(b.gy, b.ty, Math.min(1, dt * 6)) : groundNow(b, b.x, b.z);
  b.gy = lerp(b.gy, gt, Math.min(1, dt * 8)); b.y = b.gy;
  b.v = 0; b.vy = 0;
}

/* =====================================================================
   Envol, vol, atterrissage (uniquement sur trottoirs de carrefour)
   ===================================================================== */
function pickLanding(b, flee) {
  const fl = lastFlock && (tNow - lastFlock.t) < 1.3 ? lastFlock : null;
  // 1) Priorité aux trottoirs vérifiés du carrefour d'origine ou des carrefours proches
  if (b.home && b.home.spots && b.home.spots.length && (!flee || Math.random() < .65)) {
    for (let t = 0; t < b.home.spots.length; t++) {
      const sp = b.home.spots[(Math.random() * b.home.spots.length) | 0];
      if (Math.hypot(sp.x - P.x, sp.z - P.z) < 7) continue;
      if (Math.hypot(sp.x - b.x, sp.z - b.z) > 2 && pathClear(b.x, b.z, sp.x, sp.z)) return [sp.x, sp.z, true, sp.y];
    }
  }
  if (swPerches.length) {
    for (let t = 0; t < 12; t++) {
      const sp = swPerches[(Math.random() * swPerches.length) | 0];
      if (Math.hypot(sp.x - P.x, sp.z - P.z) < 7) continue;
      if (Math.hypot(sp.x - b.x, sp.z - b.z) < 55 && pathClear(b.x, b.z, sp.x, sp.z)) return [sp.x, sp.z, true, sp.y];
    }
  }
  // 2) Sinon recherche d'un trottoir dans les environs
  const awayA = Math.atan2(b.x - P.x, b.z - P.z);
  for (let t = 0; t < 12; t++) {
    let tx, tz;
    if (fl && t < 4) { tx = fl.tx + rnd(-2, 2); tz = fl.tz + rnd(-2, 2); }
    else {
      const a = (flee && Math.random() < .7) ? awayA + rnd(-1.1, 1.1) : rnd(0, TAU), d = rnd(9, 28);
      tx = b.x + Math.sin(a) * d; tz = b.z + Math.cos(a) * d;
    }
    if (Math.hypot(tx - P.x, tz - P.z) < 7) continue;
    const y = probeSidewalk(tx, tz);
    if (y !== null && pathClear(b.x, b.z, tx, tz)) return [tx, tz, true, y];
  }
  return [b.hx || b.x, b.hz || b.z, false, b.gy0];
}

function startTakeoff(b, flee) {
  const tg = pickLanding(b, flee);
  b.tx = tg[0]; b.tz = tg[1]; b.clear = tg[2];
  b.ty = tg[3] != null ? tg[3] : b.gy0;
  const dist = Math.hypot(b.tx - b.x, b.tz - b.z);
  b.alt = b.clear ? rnd(4.0, 9.5) : rnd(2.5, 4.0);
  if (dist < 12) b.alt = Math.min(b.alt, rnd(2.5, 4.2));
  b.st = 'takeoff'; b.t = .32; b.v = .5; b.vy = rnd(2.6, 3.6); b.react = 0; b.ft = 0; b.ph = rnd(0, TAU);
  b.gliding = false; b.gt = rnd(1.2, 2.4); b.spreadT = 1;
  lastFlock = { t: tNow, tx: b.tx, tz: b.tz };
  for (const o of birds) {
    if (o === b || o.st === 'fly' || o.st === 'takeoff' || o.react > 0 || o.hold || o.highFly) continue;
    if (Math.hypot(o.x - b.x, o.z - b.z) < 7) o.react = rnd(.06, .38);
  }
}

function doTakeoff(b, dt) {
  b.t -= dt;
  const want = Math.atan2(b.tx - b.x, b.tz - b.z), dh = angDiff(b.h, want);
  b.h += clamp(dh, -8 * dt, 8 * dt);
  b.v = appr(b.v, 2.6, 6 * dt);
  const nx = b.x + Math.sin(b.h) * b.v * dt, nz = b.z + Math.cos(b.h) * b.v * dt;
  if (free(nx, nz)) { b.x = nx; b.z = nz; }
  b.vy = Math.max(b.vy - .8 * dt, 2.0); b.y += b.vy * dt;
  b.gy = lerp(b.gy, groundNow(b, b.x, b.z), Math.min(1, dt * 6));
  b.ph += dt * 13 * TAU; const sn = Math.sin(b.ph);
  b.fa = .2 + .95 * sn; b.len = .9 - .14 * sn; b.spreadT = 1;
  b.pitchF = -.28; b.rollF = 0; b.tuckT = 1;
  if (b.t <= 0) { b.st = 'fly'; b.ft = 0; }
}

function finishLanding(b) {
  b.x = b.tx; b.z = b.tz; b.hx = b.tx; b.hz = b.tz;
  measureGround(b, b.x, b.z, b.ty); b.y = b.gy;
  b.st = 'idle'; b.t = rnd(.8, 2.5); b.v = 0; b.vy = 0; b.spreadT = 0; b.tuckT = 0; b.look = 0; b.lookTgt = 0;
  b.pitch = 0; b.roll = 0;
}

function doHighFly(b, dt) {
  b.ft += dt;
  const M = map(), g = M ? M.g : 0;
  b.ang += b.dir * (CFG.cruise / b.rad) * dt;
  let nx = b.cx + Math.cos(b.ang) * b.rad, nz = b.cz + Math.sin(b.ang) * b.rad;
  const dx = nx - b.x, dz = nz - b.z, want = Math.atan2(dx, dz), dh = angDiff(b.h, want);
  b.h += clamp(dh, -3.5 * dt, 3.5 * dt);
  b.turn = lerp(b.turn, clamp(dh / Math.max(dt, 1e-3), -2.5, 2.5), Math.min(1, dt * 6));
  b.x = nx; b.z = nz;
  const tp = top(b.x, b.z), minY = tp > NOB ? tp + 4.5 : g + CFG.volHaut[0];
  const ty = Math.max(g + b.alt + Math.sin(tNow * 1.1 + b.i) * 1.2, minY);
  const vyT = clamp((ty - b.y) * 2.0, -3.5, 4.5);
  b.vy = lerp(b.vy, vyT, Math.min(1, dt * 4));
  b.y += b.vy * dt; b.gy = g;
  if (b.ft > 16 && crossings.length) {
    b.ft = 0;
    const cr = crossings[(Math.random() * crossings.length) | 0];
    b.cx = cr.x + rnd(-12, 12); b.cz = cr.z + rnd(-12, 12);
    b.alt = rnd(CFG.volHaut[0], CFG.volHaut[1]);
  }
  b.spreadT = 1; b.tuckT = 1;
  b.gt -= dt;
  if (b.gt <= 0) { b.gliding = !b.gliding; b.gt = b.gliding ? rnd(.8, 2.0) : rnd(1.5, 3.2); }
  if (b.gliding) { b.fa = lerp(b.fa, .14, Math.min(1, dt * 8)); b.len = lerp(b.len, 1, Math.min(1, dt * 6)); }
  else { b.ph += dt * 8.5 * TAU; const sn = Math.sin(b.ph); b.fa = .18 + .85 * sn; b.len = .9 - .15 * sn; }
  b.pitchF = clamp(-b.vy * .07, -.28, .28);
  b.rollF = clamp(-b.turn * .18, -.35, .35);
}

function doFly(b, dt) {
  if (b.highFly) { doHighFly(b, dt); return; }
  b.ft += dt;
  let dx = b.tx - b.x, dz = b.tz - b.z, dist = Math.hypot(dx, dz);
  if (b.ft > 24) {
    const tg = pickLanding(b, false); b.tx = tg[0]; b.tz = tg[1]; b.clear = tg[2];
    b.ty = tg[3] != null ? tg[3] : b.gy0; b.ft = 0;
    dx = b.tx - b.x; dz = b.tz - b.z; dist = Math.hypot(dx, dz);
  }
  const want = Math.atan2(dx, dz), dh = angDiff(b.h, want);
  const maxT = (dist < 12 ? 4.6 : 3.2) * dt, tr = clamp(dh, -maxT, maxT);
  b.h += tr; b.turn = lerp(b.turn, tr / Math.max(dt, 1e-3), Math.min(1, dt * 6));
  let vd = CFG.cruise * (b.clear ? 1 : .55);
  if (dist < 14) vd = Math.min(vd, 1.2 + dist * .55);
  if (dist < 2) vd = Math.min(vd, .7 + dist * .6);
  if (Math.abs(dh) > 1.2 && dist > 3) vd *= .55;
  b.v = appr(b.v, vd, (vd > b.v ? 5 : 4) * dt);
  b.x += Math.sin(b.h) * b.v * dt; b.z += Math.cos(b.h) * b.v * dt;

  b.gy = lerp(b.gy, groundNow(b, b.x, b.z), Math.min(1, dt * 4));
  let yt = b.gy + b.alt;
  const approaching = dist < b.alt / .36 + 1;
  if (approaching) yt = b.ty + clamp((dist - .5) * .36, 0, b.alt);
  if (dist < .6) yt = b.ty;
  if (!approaching || dist > 9) {
    const f = Math.sin(b.h), g = Math.cos(b.h);
    let tp = -1e9;
    for (const L of [3, 7, 12]) { const t = top(b.x + f * L, b.z + g * L); if (t > tp) tp = t; }
    if (tp > NOB) yt = Math.max(yt, tp + 2.2);
  }
  const vyT = clamp((yt - b.y) * 2.2, -4.0, 4.5);
  b.vy = lerp(b.vy, vyT, Math.min(1, dt * 5));
  b.y += b.vy * dt;
  const tHere = top(b.x, b.z); if (tHere > NOB && b.y < tHere + .4) b.y = tHere + .4;
  if (b.y < b.gy + .03) b.y = b.gy + .03;

  const flare = sstep(3.5, .7, dist), landing = dist < 4.5;
  b.spreadT = 1; b.tuckT = landing ? 0 : 1;
  b.gt -= dt;
  if (b.gt <= 0) {
    if (b.gliding) { b.gliding = false; b.gt = rnd(1.2, 2.4); }
    else if (!landing && dist > 8 && Math.abs(b.vy) < 1.2) { b.gliding = true; b.gt = rnd(.5, 1); }
    else b.gt = .5;
  }
  if (b.gliding && (landing || Math.abs(b.vy) > 1.6)) b.gliding = false;
  if (b.gliding) {
    b.fa = lerp(b.fa, .14, Math.min(1, dt * 8)); b.len = lerp(b.len, 1, Math.min(1, dt * 6));
  } else {
    const rate = landing ? 11 : (b.vy > 1.5 ? 9.5 : 8);
    b.ph += dt * rate * TAU; const sn = Math.sin(b.ph), A = landing ? 1 : .85;
    b.fa = .18 + A * sn; b.len = .9 - .15 * sn;
  }
  b.pitchF = clamp(-b.vy * .08 - .38 * flare, -.45, .35);
  b.rollF = clamp(-b.turn * .18, -.42, .42);
  if (dist < .5 && Math.abs(b.y - b.ty) < .45) finishLanding(b);
}

/* =====================================================================
   Pose : articulations pour les oiseaux proches, LOD pour les autres
   ===================================================================== */
function pose(b, dt) {
  const st = b.st, k = Math.min(1, dt * 12);
  const flying = st === 'fly' || st === 'takeoff';
  let pitchT = 0, headX = 0, headY = 0, nupT = 0, bobZ = 0, bodyY = 0, legA = 0, rollT = 0;

  if (flying) {
    pitchT = b.pitchF || 0; rollT = b.rollF || 0;
    b.tuck = lerp(b.tuck, b.tuckT == null ? 1 : b.tuckT, Math.min(1, dt * 8));
    headX = -.1 * (b.pitchF || 0);
  } else {
    b.spreadT = 0; b.tuck = lerp(b.tuck, 0, Math.min(1, dt * 10));
    switch (st) {
      case 'peck': {
        const p = frac(b.pk), q = p < .22 ? sstep(0, .22, p) : 1 - sstep(.22, 1, p);
        pitchT = .25 + .55 * q; headX = .25 * q; headY = Math.sin(b.pk * .7) * .15; bodyY = -.006 * q;
        break;
      }
      case 'walk': case 'alert': {
        const f = frac(b.w), bob = f < .7 ? (.5 - f / .7) : (-.5 + (f - .7) / .3);
        bobZ = bob * .045; bodyY = Math.abs(Math.sin(f * PI)) * .004; legA = Math.sin(f * TAU) * .6;
        pitchT = st === 'alert' ? -.12 : .05; nupT = st === 'alert' ? 1 : 0; headY = st === 'alert' ? b.look : 0;
        break;
      }
      case 'preen':
        headY = b.side * (1.15 + .12 * Math.sin(tNow * 18 + b.i)); headX = .45; pitchT = .08; break;
      default:
        headY = b.look; headX = b.lookX; bodyY = Math.sin(tNow * 3 + b.i) * .0015;
    }
  }
  b.pitch = lerp(b.pitch, pitchT, k); b.roll = lerp(b.roll, rollT, Math.min(1, dt * 8));
  b.nup = lerp(b.nup, nupT, Math.min(1, dt * 7));
  b.hHeadY = lerp(b.hHeadY || 0, headY, Math.min(1, dt * 12));
  b.hHeadX = lerp(b.hHeadX || 0, headX, Math.min(1, dt * 14));

  const r = b.root;
  r.position.set(b.x, b.y + bodyY, b.z); r.rotation.y = b.h;
  b.bodyG.rotation.x = b.pitch; b.bodyG.rotation.z = b.roll;
  b.mHead.position.set(0, NECK_Y - PIV + .018 * b.nup, NECK_Z + bobZ);
  b.mHead.rotation.set(b.hHeadX, b.hHeadY, 0);

  const tk = b.tuck, swing = legA * (1 - tk);
  b.lL.rotation.x = lerp(swing, 1.15, tk); b.lR.rotation.x = lerp(-swing, 1.15, tk);

  b.spread = lerp(b.spread, b.spreadT, Math.min(1, dt * (b.spreadT > b.spread ? 14 : 7)));
  const sp = b.spread, sw = lerp(1.5708, .14, sp), a = flying ? b.fa * sp : 0, rx = lerp(.28, 0, sp);
  const len = lerp(.85, flying ? b.len : 1, sp);
  b.wL.rotation.set(rx, sw, a); b.wR.rotation.set(rx, -sw, -a);
  b.wL.scale.x = len; b.wR.scale.x = -len;

  const h = Math.max(0, b.y - b.gy), s = .46 * (1 - clamp(h / 6, 0, 1));
  b.blob.visible = r.visible && s > .02;
  if (b.blob.visible) { b.blob.position.set(b.x, b.gy + .025, b.z); b.blob.scale.set(s * (1 + h * .05), 1, s * (1 + h * .05)); }
}

/* =====================================================================
   Boucle
   ===================================================================== */
function step(b, dt) {
  if (b.hold) return;
  const d = Math.hypot(b.x - P.x, b.z - P.z); b.d = d;
  const dx = b.x - _cp.x, dy = b.y - _cp.y, dz = b.z - _cp.z;
  b.dCam = Math.sqrt(dx * dx + dy * dy + dz * dz);
  b.ahead = dx * _cd.x + dy * _cd.y + dz * _cd.z;
  b.age += dt;
  if (b.st === 'takeoff') doTakeoff(b, dt);
  else if (b.st === 'fly') doFly(b, dt);
  else doGround(b, dt, d);
}

const API = {
  preload(ctx) {
    try {
      C = ctx; P = ctx.P;
      let mob = false; try { mob = typeof IS_MOBILE !== 'undefined' && !!IS_MOBILE; } catch (e) { mob = /iPhone|iPad|Android/i.test(navigator.userAgent); }
      CFG.n = mob ? 44 : 64;
      CFG.maxDetail = mob ? 14 : 24;
      const q = (typeof location !== 'undefined' ? location.search + location.hash : '').match(/[?&#]oiseaux=(\d+)/i);
      if (q) CFG.n = Math.min(120, parseInt(q[1], 10) || 0);
      if (CFG.n <= 0) { ready = true; return Promise.resolve(); }
      G = buildGeometry(); MATS = buildMaterials(); makeBlob();
      grp = new THREE.Group(); grp.name = 'Pigeons_procedural'; grp.userData.noCast = true;
      ctx.scene.add(grp);
      buildLOD();
      for (let i = 0; i < CFG.n; i++) {
        const b = makeBird(i, false); b.root.visible = false; b.blob.visible = false; b.hold = true; birds.push(b);
      }
      ready = true;
      console.log('[animaux] ' + birds.length + ' pigeons procéduraux prêts (trottoirs + carrefours + vol haut)');
    } catch (e) { console.warn('[animaux] preload', e); }
    return Promise.resolve();
  },
  onSpawn() {
    if (!ready || !grp) return;
    try { lastFlock = null; spawnAll(); } catch (e) { console.warn('[animaux] spawn', e); }
  },
  update(dt) {
    if (!ready || !grp || !C || !P) return;
    dt = Math.min(Math.max(dt || .016, 0), .05);
    let ind = false; try { ind = !!C.indoors(); } catch (e) { }
    if (ind) { grp.visible = false; return; }
    grp.visible = true; tNow += dt; frame++;
    if (!spawned) { lazyT += dt; if (lazyT > 2.5 && map()) { try { spawnAll(); } catch (e) { } } return; }

    // Sondage progressif des carrefours restants (3 par image, 0 saccade)
    if (crossCursor < crossings.length) {
      const end = Math.min(crossings.length, crossCursor + 3);
      for (; crossCursor < end; crossCursor++) probeCrossingSidewalks(crossings[crossCursor]);
    }

    C.cam.getWorldPosition(_cp); C.cam.getWorldDirection(_cd);
    for (let i = 0; i < birds.length; i++) step(birds[i], dt);

    // Choix des maxDetail pigeons les plus proches devant la caméra en modèle articulé complet, les autres en LOD léger
    const det = [];
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      if (!b.hold && b.dCam < CFG.detailDist && (b.ahead > -3 || b.dCam < 12)) det.push(b);
    }
    if (det.length > CFG.maxDetail) det.sort((a, b) => a.dCam - b.dCam);
    const detSet = new Set(det.slice(0, CFG.maxDetail));

    let nf = 0, ng = 0;
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      if (b.hold) { b.root.visible = false; b.blob.visible = false; continue; }
      if (detSet.has(b)) {
        b.root.visible = true;
        pose(b, dt);
      } else {
        b.root.visible = false; b.blob.visible = false;
        if (b.dCam < CFG.vue && (b.ahead > -4 || b.dCam < 16)) {
          _e.set(b.pitch, b.h, b.roll); _q.setFromEuler(_e);
          const s = b.sc, flying = b.st === 'fly' || b.st === 'takeoff';
          if (flying && lodFly && nf < CFG.n) {
            _s3.set(s * (.58 + .42 * Math.abs(Math.sin(tNow * 10 + i * 1.7))), s, s);
            _m4.compose(_p3.set(b.x, b.y, b.z), _q, _s3); lodFly.setMatrixAt(nf++, _m4);
          } else if (!flying && lodGnd && ng < CFG.n) {
            _s3.set(s, s, s);
            _m4.compose(_p3.set(b.x, b.y, b.z), _q, _s3); lodGnd.setMatrixAt(ng++, _m4);
          }
        }
      }
    }
    if (lodFly) { lodFly.count = nf; if (nf) lodFly.instanceMatrix.needsUpdate = true; }
    if (lodGnd) { lodGnd.count = ng; if (ng) lodGnd.instanceMatrix.needsUpdate = true; }
  },
  debug() {
    const c = {}; let hf = 0;
    birds.forEach(b => { c[b.st] = (c[b.st] || 0) + 1; if (b.highFly) hf++; });
    return { oiseaux: birds.length, volHaut: hf, carrefours: crossings.length, perchoirsTrottoir: swPerches.length, etats: c };
  }
};
window.ANIMAUX = API;
})();