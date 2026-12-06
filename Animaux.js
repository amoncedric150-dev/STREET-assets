/* =====================================================================
   Animaux.js — pigeons PROCÉDURAUX (trottoirs stricts, groupes aux carrefours, vol en altitude, LOD mobile)
   API attendue par index.html :
     ANIMAUX.preload(ctx)  -> Promise
     ANIMAUX.onSpawn()
     ANIMAUX.update(dt)
   Réglages rapides dans l'URL :  ?oiseaux=0  (aucun)   ?oiseaux=60  (nombre total)   ?plumage=0  (sans texture)

   Principes :
   - isSidewalk(x,z) = raycast vers le bas (trottoir valide, pas de goudron au même niveau ou au-dessus,
     hors bâtiment, MAP.walk==1) + même test sur 4 points à ±0.55 m. Il est évalué HORS de update()
     (au spawn puis en tâche de fond par petites tranches) et mémorisé dans une grille par carrefour.
   - update() ne fait AUCUN raycast : il ne lit que ces grilles (gridOK / gridY).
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
  nGround: 20,      // pigeons posés (en groupes de 3 à 5 sur les coins de trottoir)
  nHigh: 12,        // pigeons patrouilleurs en altitude
  n: 32,            // total (recalculé dans preload)
  groupMin: 3, groupMax: 5,
  maxCrossings: 16, // carrefours sondés (les plus proches du joueur d'abord)
  maxDetail: 4,     // pool de pigeons articulés complets (les plus proches, devant la caméra) : chacun = 8 appels de dessin
  detailDist: 30,   // distance (m) sous laquelle le modèle articulé est autorisé
  vue: 160,         // distance max d'affichage des LOD (m)
  scale: 1.45,
  cruise: 7.5,      // vitesse de vol (m/s)
  volHaut: [12, 28],// altitude (m au-dessus de MAP.g) des patrouilleurs
  swMargin: 0.55,   // marge (m) à l'intérieur du trottoir (= pas de la grille)
  gridR: 18,        // rayon (m) de la grille autour d'un carrefour
  syncCross: 1,     // carrefours calculés immédiatement au spawn (avant : 3 = gel au démarrage)
  sliceMs: 2.5, sliceGap: 60, // calcul de fond très léger : 2,5 ms toutes les 60 ms (maintenant sans raycast, donc vraiment 2,5 ms)
  binSize: 2,       // taille (m) des cases de la grille de triangles de trottoir / route
  minPlayer: 8,     // atterrissage interdit à moins de 8 m du joueur
  blobs: false,     // ombres désactivées
  texSize: 256,     // taille unique mobile (256 px) : pas de version ordinateur
  texBase: 'https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/Animaux/',  // photos de plumage (R2)
  texGain: 1.5,     // éclaircit l'albédo des photos (plumage trop sombre en jeu -> monte à 1.8 ; trop clair -> 1.2)
  useTex: true      // ?plumage=0 dans l'URL = couleurs unies d'origine
};

/* ------------------------------ état global ------------------------------ */
let C = null, P = null, grp = null, G = null, MATS = null, BLOBG = null, BLOBM = null;
let lodFly = null, lodGnd = null, GY = 0;
let birds = [], rigs = [], perfLvl = 0, spawned = false, spawning = false, tNow = 0, lazyT = 0, lastFlock = null, ready = false, frame = 0;
let swMeshes = [], rdMeshes = [], crossings = [], patrolPts = [], allGroups = [], pending = [];
let gridCursor = 0, pumpTimer = 0, fallbackIdx = 0;
const detBuf = [];
const _v = new THREE.Vector3(), _cp = new THREE.Vector3(), _cd = new THREE.Vector3();
const _rc = new THREE.Raycaster(), _ro = new THREE.Vector3(), _rd = new THREE.Vector3(0, -1, 0);
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m4 = new THREE.Matrix4(), _s3 = new THREE.Vector3(), _p3 = new THREE.Vector3();
const SW_MAT_RE = /side_?walks?/i, RD_MAT_RE = /^CityGen_?Streets$/i;

/* ------------------------------ accès au monde ------------------------------ */
const map = () => { try { return C.getMap(); } catch (e) { return null; } };
const stand = (x, z) => { try { return !!C.canStand(x, z); } catch (e) { return true; } };   // MAP.walk == 1
const top = (x, z) => { try { const t = C.topAt(x, z); return isFinite(t) ? t : -1e9; } catch (e) { return -1e9; } };
const free = (x, z) => {                                                                      // hors bâtiment (topAt renvoie la hauteur du sol si présent)
  const t = top(x, z);
  if (t < NOB) return true;
  const M = map();
  const g = (M && isFinite(M.g)) ? M.g : GY;
  return t <= g + 1.8;
};
const roofAt = (x, z) => { const t = top(x, z); return t > GY + 2.0 ? t : -1e9; };
const okSpot = (x, z) => stand(x, z) && free(x, z);

const _bx = new THREE.Box3(), _hitBuf = [];
function collectCityMeshes() {
  swMeshes.length = 0; rdMeshes.length = 0;
  if (!C || !C.scene) return;
  C.scene.traverse(o => {
    if (!o.isMesh || o.userData.decal || o.userData.noCast) return;
    let p = o; while (p) { if (p === grp) return; p = p.parent; }
    const ms = [].concat(o.material);
    const isSw = ms.some(m => m && SW_MAT_RE.test(m.name || ''));
    const isRd = !isSw && ms.some(m => m && RD_MAT_RE.test(m.name || ''));
    if (!isSw && !isRd) return;
    o.updateWorldMatrix(true, false);
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    _bx.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    // mode de face (comme le Raycaster de three.js) : 0 = face avant, 1 = face arrière, 2 = double face
    const mode = ms.some(m => m && m.side === THREE.DoubleSide) ? 2 : (ms.every(m => m && m.side === THREE.BackSide) ? 1 : 0);
    const rec = { m: o, mode, x0: _bx.min.x - .5, x1: _bx.max.x + .5, z0: _bx.min.z - .5, z1: _bx.max.z + .5 };
    if (isSw) swMeshes.push(rec); else rdMeshes.push(rec);
  });
}

function rayHitY(meshes, x, z, g) {
  if (!meshes.length) return -1e9;
  _hitBuf.length = 0;
  for (let i = 0; i < meshes.length; i++) {
    const r = meshes[i];
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) _hitBuf.push(r.m);
  }
  if (!_hitBuf.length) return -1e9;
  _ro.set(x, g + 3.5, z); _rc.set(_ro, _rd); _rc.far = 6.0;
  const hits = _rc.intersectObjects(_hitBuf, false);
  let best = -1e9;
  for (let i = 0; i < hits.length; i++) {
    const hy = hits[i].point.y;
    if (hy >= g - 0.8 && hy <= g + 1.6 && hy > best) best = hy;
  }
  return best;
}

/* ---------- SONDE RAPIDE (remplace les raycasts de la grille) ----------
   AVANT : chaque case de la grille lançait 2 raycasts three.js contre les maillages de la ville (sans accélération :
           three.js teste TOUS les triangles du maillage touché) -> des dizaines de milliers de raycasts = gel du jeu.
   MAINTENANT : pour chaque carrefour, on extrait UNE fois (par petites tranches de temps) les triangles de trottoir et de
           route qui sont dans sa zone, on les range dans une grille 2D de cases de 2 m, puis chaque « sonde verticale »
           ne teste que les quelques triangles de sa case (même résultat que le raycast vers le bas : face dessus,
           hauteur entre g-0.8 et g+1.6, la plus haute gagne). */
function bbOverlap(rec, E) { return !(rec.x1 < E.x0 || rec.x0 > E.x1 || rec.z1 < E.z0 || rec.z0 > E.z1); }

/* Extrait par tranches les triangles utiles. Renvoie true quand tout est extrait ET rangé (gr.tsw / gr.trd prêts). */
function extractSlice(gr, deadline) {
  const E = gr.ex, lists = [swMeshes, rdMeshes];
  while (E.k < 2) {
    const L = lists[E.k], out = E.out[E.k];
    while (E.mi < L.length) {
      const rec = L[E.mi];
      if (!bbOverlap(rec, E)) { E.mi++; E.ti = 0; continue; }
      const geo = rec.m.geometry, pa = geo && geo.attributes.position;
      if (!pa) { E.mi++; E.ti = 0; continue; }
      if (E.ti === 0) rec.m.updateWorldMatrix(true, false);
      const e = rec.m.matrixWorld.elements, ix = geo.index ? geo.index.array : null;
      const n = Math.floor((ix ? ix.length : pa.count) / 3);
      const det = e[0] * (e[5] * e[10] - e[9] * e[6]) - e[4] * (e[1] * e[10] - e[9] * e[2]) + e[8] * (e[1] * e[6] - e[5] * e[2]);
      const sg = det < 0 ? -1 : 1, mode = rec.mode;
      const fast = !pa.isInterleavedBufferAttribute && !pa.normalized && Object.prototype.toString.call(pa.array) === '[object Float32Array]' && pa.itemSize >= 3;
      const arr = pa.array, st = pa.itemSize, W = E.w;
      let t = E.ti;
      while (t < n) {
        const i0 = ix ? ix[t * 3] : t * 3, i1 = ix ? ix[t * 3 + 1] : t * 3 + 1, i2 = ix ? ix[t * 3 + 2] : t * 3 + 2;
        let x0, y0, z0, x1, y1, z1, x2, y2, z2;
        if (fast) {
          let o = i0 * st; x0 = arr[o]; y0 = arr[o + 1]; z0 = arr[o + 2];
          o = i1 * st; x1 = arr[o]; y1 = arr[o + 1]; z1 = arr[o + 2];
          o = i2 * st; x2 = arr[o]; y2 = arr[o + 1]; z2 = arr[o + 2];
        } else {
          x0 = pa.getX(i0); y0 = pa.getY(i0); z0 = pa.getZ(i0);
          x1 = pa.getX(i1); y1 = pa.getY(i1); z1 = pa.getZ(i1);
          x2 = pa.getX(i2); y2 = pa.getY(i2); z2 = pa.getZ(i2);
        }
        const ax = e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12], ay = e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13], az = e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14];
        const bx = e[0] * x1 + e[4] * y1 + e[8] * z1 + e[12], by = e[1] * x1 + e[5] * y1 + e[9] * z1 + e[13], bz = e[2] * x1 + e[6] * y1 + e[10] * z1 + e[14];
        const cx = e[0] * x2 + e[4] * y2 + e[8] * z2 + e[12], cy = e[1] * x2 + e[5] * y2 + e[9] * z2 + e[13], cz = e[2] * x2 + e[6] * y2 + e[10] * z2 + e[14];
        t++;
        if (Math.max(ax, bx, cx) >= E.x0 && Math.min(ax, bx, cx) <= E.x1 && Math.max(az, bz, cz) >= E.z0 && Math.min(az, bz, cz) <= E.z1) {
          const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);      // composante y de la normale (b-a)x(c-a)
          if (Math.abs(ny) > 1e-9 && (mode === 2 || (mode === 0 ? ny * sg > 0 : ny * sg < 0))) out.push(ax, ay, az, bx, by, bz, cx, cy, cz);
        }
        if ((t & 255) === 0 && performance.now() > deadline) { E.ti = t; return false; }
      }
      E.mi++; E.ti = 0;
    }
    E.k++; E.mi = 0; E.ti = 0;
  }
  gr.tsw = binTris(E.out[0], gr); gr.trd = binTris(E.out[1], gr);
  gr.ex = null; return true;
}
/* Range les triangles (9 flottants chacun) dans une grille 2D : chaque case liste les triangles qui la touchent. */
function binTris(list, gr) {
  const tri = new Float32Array(list), n = tri.length / 9, bs = CFG.binSize, x0 = gr.bx0, z0 = gr.bz0, nb = gr.nb;
  const bins = new Array(nb * nb);
  for (let k = 0; k < n; k++) {
    const o = k * 9;
    const mnx = Math.min(tri[o], tri[o + 3], tri[o + 6]), mxx = Math.max(tri[o], tri[o + 3], tri[o + 6]);
    const mnz = Math.min(tri[o + 2], tri[o + 5], tri[o + 8]), mxz = Math.max(tri[o + 2], tri[o + 5], tri[o + 8]);
    const i0 = Math.max(0, Math.floor((mnx - x0) / bs)), i1 = Math.min(nb - 1, Math.floor((mxx - x0) / bs));
    const j0 = Math.max(0, Math.floor((mnz - z0) / bs)), j1 = Math.min(nb - 1, Math.floor((mxz - z0) / bs));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * nb + i; (bins[c] || (bins[c] = [])).push(k); }
  }
  return { tri, bins, x0, z0, nb, bs };
}
/* Sonde verticale : plus haute surface « face dessus » dont la hauteur est dans [g-0.8, g+1.6] ; -1e9 si rien. */
function probe(S, x, z, g) {
  if (!S) return -1e9;
  const i = Math.floor((x - S.x0) / S.bs), j = Math.floor((z - S.z0) / S.bs);
  if (i < 0 || j < 0 || i >= S.nb || j >= S.nb) return -1e9;
  const lst = S.bins[j * S.nb + i]; if (!lst) return -1e9;
  const T = S.tri, lo = g - 0.8, hi = g + 1.6, EPS = -1e-6;
  let best = -1e9;
  for (let q = 0; q < lst.length; q++) {
    const o = lst[q] * 9;
    const ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (d === 0) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const w = 1 - u - v;
    if (u < EPS || v < EPS || w < EPS) continue;
    const y = u * ay + v * by + w * cy;
    if (y >= lo && y <= hi && y > best) best = y;
  }
  return best;
}

/* ---------- TROTTOIR STRICT ----------
   swPoint : un point. NaN si : bâtiment / non marchable / pas de trottoir / goudron au même niveau ou au-dessus.
   Version « grille » (sondes rapides, aucun raycast) : utilisée pour construire les grilles de carrefour. */
function swPointG(gr, x, z) {
  if (!okSpot(x, z)) return NaN;
  const M = map(); if (!M) return NaN;
  const ys = probe(gr.tsw, x, z, M.g);
  if (ys < -1e8) return NaN;
  if (probe(gr.trd, x, z, M.g) >= ys - 0.02) return NaN;
  return ys;
}
/* Version raycast (lente) : seulement pour ANIMAUX.isSidewalk(x,z), appelée à la demande hors boucle. */
function swPoint(x, z) {
  if (!okSpot(x, z)) return NaN;
  const M = map(); if (!M) return NaN;
  const ys = rayHitY(swMeshes, x, z, M.g);
  if (ys < -1e8) return NaN;
  if (rayHitY(rdMeshes, x, z, M.g) >= ys - 0.02) return NaN;
  return ys;
}
/* isSidewalk : point + 4 points à ±swMargin (évite les bordures). Hauteur trouvée dans swY.
   `samp` (optionnel) = fonction d'échantillonnage mémorisée (utilisée par la grille). */
let swY = 0;
function isSidewalk(x, z, samp) {
  if (!swMeshes.length) return false;               // sans trottoir identifié : jamais de pose
  samp = samp || swPoint;
  const y = samp(x, z); if (y !== y) return false;
  const m = CFG.swMargin, ox = [m, -m, 0, 0], oz = [0, 0, m, -m];
  for (let i = 0; i < 4; i++) {
    const yy = samp(x + ox[i], z + oz[i]);
    if (yy !== yy || Math.abs(yy - y) > .18) return false;
  }
  swY = y; return true;
}

/* ---------- Grille de trottoir par carrefour (cache : update() ne raycast jamais) ---------- */
function initGrid(cr) {
  const cs = CFG.swMargin, R = CFG.gridR, N = Math.ceil(2 * R / cs) + 1;
  const gr = { cs, N, R, x0: cr.x - R, z0: cr.z - R, pt: new Float32Array(N * N), seen: new Uint8Array(N * N),
    good: new Uint8Array(N * N), gy: new Float32Array(N * N), idx: 0, done: false, samp: null,
    tsw: null, trd: null };
  // zone d'extraction des triangles (un peu plus large que la grille) + grille 2D de cases
  const pad = 1.2, bs = CFG.binSize;
  gr.bx0 = gr.x0 - pad; gr.bz0 = gr.z0 - pad; gr.nb = Math.ceil((2 * R + 2 * pad) / bs) + 1;
  gr.ex = { k: 0, mi: 0, ti: 0, out: [[], []], w: 0, x0: gr.bx0, x1: gr.bx0 + gr.nb * bs, z0: gr.bz0, z1: gr.bz0 + gr.nb * bs };
  gr.samp = (x, z) => {
    const i = Math.round((x - gr.x0) / cs), j = Math.round((z - gr.z0) / cs);
    if (i < 0 || j < 0 || i >= N || j >= N) return NaN;
    const k = j * N + i;
    if (!gr.seen[k]) { gr.seen[k] = 1; gr.pt[k] = swPointG(gr, gr.x0 + i * cs, gr.z0 + j * cs); }
    return gr.pt[k];
  };
  cr.gr = gr;
}
function buildGridSlice(cr, deadline) {
  if (!cr.gr) initGrid(cr);
  const gr = cr.gr, N = gr.N, tot = N * N, R2 = gr.R * gr.R;
  if (!gr.tsw && !extractSlice(gr, deadline)) return false;      // 1) extraction des triangles (par tranches)
  let n = 0;
  while (gr.idx < tot) {
    const k = gr.idx++, i = k % N, j = (k - i) / N;
    const x = gr.x0 + i * gr.cs, z = gr.z0 + j * gr.cs, dx = x - cr.x, dz = z - cr.z;
    if (dx * dx + dz * dz <= R2 && isSidewalk(x, z, gr.samp)) { gr.good[k] = 1; gr.gy[k] = swY; }
    if (performance.now() > deadline) break;
  }
  if (gr.idx < tot) return false;
  finalizeGrid(cr);
  return true;
}
/* Coins de trottoir = zones larges de trottoir proches du carrefour (jusqu'à 4 groupes par carrefour) */
function finalizeGrid(cr) {
  const gr = cr.gr, N = gr.N, cs = gr.cs, K = 4, cand = [];
  gr.pt = null; gr.seen = null; gr.samp = null; gr.done = true;
  gr.tsw = null; gr.trd = null; gr.ex = null;      // libère la mémoire des triangles (inutiles une fois la grille calculée)
  for (let j = K; j < N - K; j += 2) for (let i = K; i < N - K; i += 2) {
    if (!gr.good[j * N + i]) continue;
    const x = gr.x0 + i * cs, z = gr.z0 + j * cs, d = Math.hypot(x - cr.x, z - cr.z);
    if (d < 6 || d > gr.R - 3) continue;
    let c = 0;
    for (let b = -K; b <= K; b++) for (let a = -K; a <= K; a++) if (a * a + b * b <= K * K && gr.good[(j + b) * N + i + a]) c++;
    if (c >= 16) cand.push({ i, j, x, z, y: gr.gy[j * N + i], s: c - .25 * d });
  }
  cand.sort((p, q) => q.s - p.s);
  const sel = [];
  for (const c of cand) {
    if (sel.length >= 4) break;
    let ok = true; for (const s of sel) if (Math.hypot(s.x - c.x, s.z - c.z) < 8) { ok = false; break; }
    if (ok) sel.push(c);
  }
  cr.groups = sel.map(c => {
    const cells = [], KK = 5;
    for (let b = -KK; b <= KK; b++) for (let a = -KK; a <= KK; a++) {
      const ii = c.i + a, jj = c.j + b;
      if (ii < 0 || jj < 0 || ii >= N || jj >= N || a * a + b * b > KK * KK || !gr.good[jj * N + ii]) continue;
      cells.push(gr.x0 + ii * cs, gr.z0 + jj * cs, gr.gy[jj * N + ii]);
    }
    const g = { x: c.x, z: c.z, y: c.y, cr, cells: new Float32Array(cells) };
    allGroups.push(g); return g;
  });
  cr.ready = true;
}
function gridK(cr, x, z) {
  const g = cr && cr.gr; if (!g || !g.done) return -1;
  const i = Math.round((x - g.x0) / g.cs), j = Math.round((z - g.z0) / g.cs);
  return (i < 0 || j < 0 || i >= g.N || j >= g.N) ? -1 : j * g.N + i;
}
const gridOK = (cr, x, z) => { const k = gridK(cr, x, z); return k >= 0 && cr.gr.good[k] === 1; };
const gridY = (cr, x, z) => { const k = gridK(cr, x, z); return (k >= 0 && cr.gr.good[k]) ? cr.gr.gy[k] : NaN; };

/* calcul de fond : 4 ms toutes les 40 ms (hors update) */
function pumpGrids() {
  pumpTimer = 0;
  const slMs = perfLvl >= 4 ? 1.5 : CFG.sliceMs;
  const dl = performance.now() + slMs;
  while (gridCursor < crossings.length && performance.now() < dl) {
    const cr = crossings[gridCursor];
    if (cr.ready || buildGridSlice(cr, dl)) gridCursor++;
  }
  if (gridCursor < crossings.length) pumpTimer = setTimeout(pumpGrids, CFG.sliceGap);
}

/* ------------------------------ sol ------------------------------ */
function ghAt(x, z) {
  const M = map(); if (!M || !M.GH) return null;
  let k = -1; try { k = C.cellAt(x, z); } catch (e) { return null; }
  if (k < 0) return null;
  const v = M.GH[k]; return (v === undefined || !isFinite(v)) ? null : v;
}
function measureGround(b, x, z, exactY) {      // exactY (hauteur de trottoir de la grille) : aucun raycast
  const gh = ghAt(x, z), M = map();
  b.gy0 = exactY != null ? exactY : (M && isFinite(M.g) ? M.g : (b.gy0 || 0));
  b.gOff = (exactY != null && gh != null) ? clamp(exactY - gh, -3, 3) : 0;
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
    pk.forEach(q => out.push({ x: M.x0 + (q[0] + .5) * cd, z: M.z0 - (q[1] + .5) * cd, groups: [], ready: false, gr: null, nPlans: 0, planned: false }));
  }
  return out;
}

/* =====================================================================
   Géométrie procédurale : ellipsoïdes fusionnés (couleurs par sommet + UV pour le plumage)
   ===================================================================== */
const _c = new THREE.Color();
const hx = h => { _c.setHex(h); return [_c.r, _c.g, _c.b]; };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const sh = l => [l, l, l];

/* UV d'une sphère (u,v) vers une zone de planche (r = [x0,y0,x1,y1] en pixels relatifs, origine en haut)
   ou vers une texture répétable (rep). La planche est lue en miroir gauche/droite : pas de couture sur le dos. */
function uvOf(s, u, v) {
  if (!s) return [.5, .5];
  if (s.m === 'tile') return [u * s.rep[0], v * s.rep[1]];
  const d = Math.abs(frac(u + .25) - .5), r = s.r;
  return [r[0] + (r[2] - r[0]) * (.5 + d), 1 - (r[1] + (1 - v) * (r[3] - r[1]))];
}
/* UV planaire de l'aile (x = envergure 0..0.215, z = corde +0.045..-0.145) */
function wingUV(s, x, z) {
  if (!s) return [.5, .5];
  if (s.m === 'tile') return [x / .25, (.045 - z) / .25];
  const r = s.r, tx = clamp(x / .215, 0, 1), tz = clamp((.045 - z) / .19, 0, 1);
  return [r[0] + tx * (r[2] - r[0]), 1 - (r[1] + tz * (r[3] - r[1]))];
}

function Mesher() {
  const Pp = [], Nn = [], Cc = [], Uv = [], Ii = [];   // Ii : index (géométrie INDEXÉE = 3× moins de sommets à traiter)
  let vc = 0;
  const api = {
    ell(rx, ry, rz, ox, oy, oz, col, o) {
      o = o || {};
      const ws = o.ws || 9, hs = o.hs || 6, rot = o.rotX || 0, cs = Math.cos(rot), sn = Math.sin(rot);
      const g = new THREE.SphereGeometry(1, ws, hs), pa = g.attributes.position, ta = g.attributes.uv, gi = g.index.array, base = vc;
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
        const t2 = uvOf(o.uv, ta.getX(i), ta.getY(i)); Uv.push(t2[0], t2[1]);
      }
      for (let i = 0; i < gi.length; i++) Ii.push(gi[i] + base);
      vc += pa.count;
      g.dispose();
    },
    tri(a, b, c, ca, cb, cc, uvs) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      [[a, ca], [b, cb], [c, cc]].forEach(q => {
        Pp.push(q[0][0], q[0][1], q[0][2]); Nn.push(nx, ny, nz); Cc.push(q[1][0], q[1][1], q[1][2]);
        const t2 = wingUV(uvs, q[0][0], q[0][2]); Uv.push(t2[0], t2[1]);
      });
      Ii.push(vc, vc + 1, vc + 2); vc += 3;
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2));
      g.setIndex(vc > 65535 ? new THREE.Uint32BufferAttribute(Ii, 1) : new THREE.Uint16BufferAttribute(Ii, 1));
      g.computeBoundingSphere();
      return g;
    }
  };
  return api;
}

const PIV = .11, NECK_Y = .215, NECK_Z = .105;

/* sp = espèce texturée (avec sp.u = zones UV) ou null = couleurs de sommet d'origine (repli sans texture) */
function buildGeometry(sp) {
  const T = !!sp, U = k => (T ? sp.u[k] : null);
  const cBack = hx(0x7d8590), cBelly = hx(0xb4bac3), cRump = hx(0xd8dce2);
  const cGreen = hx(0x3f7a5f), cPurple = hx(0x7b4f94), cSlate = hx(0x484c55), cTip = hx(0x202226);
  const cHead = hx(0x858c97), cHeadTop = hx(0x666d78);
  const by = y => y - PIV;

  let m = Mesher();
  m.ell(.062, .066, .118, 0, by(.12), -.012, T ? (ux, uy, uz) => {
    let l = lerp(1.1, .88, sstep(-.55, .45, uy));
    if (uz < -.45) l = lerp(l, 1.15, sstep(-.45, -.85, uz) * .8);
    return sh(l);
  } : (ux, uy, uz) => {
    let c = mix(cBelly, cBack, sstep(-.55, .45, uy));
    if (uz < -.45) c = mix(c, cRump, sstep(-.45, -.85, uz) * .85);
    return c;
  }, { ws: 10, hs: 7, uv: U('body') });
  m.ell(.058, .064, .066, 0, by(.135), .07, T ? sh(1) : (ux, uy, uz) => {
    const s = mix(cGreen, cPurple, clamp(.5 + ux * .6 + uy * .4, 0, 1));
    return mix(mix(cBelly, cBack, .4), s, sstep(-.1, .5, uy) * .9);
  }, { ws: 9, hs: 6, uv: U('chest') });
  m.ell(.032, .052, .034, 0, by(.185), .098, T ? sh(1) : (ux, uy, uz) => {
    const s = mix(cGreen, cPurple, clamp(.5 + ux * .7 - uy * .3, 0, 1));
    return mix(cBack, s, .85);
  }, { ws: 7, hs: 5, rotX: -.35, uv: U('neck') });
  m.ell(.042, .009, .078, 0, by(.108), -.158, T ? (ux, uy, uz) => sh(uz < -.2 ? lerp(.85, .5, sstep(-.2, -.9, uz)) : .85)
    : (ux, uy, uz) => (uz < -.2 ? mix(cSlate, cTip, sstep(-.2, -.9, uz)) : cSlate), { ws: 6, hs: 3, rotX: -.1, uv: U('tail') });
  const body = m.build();

  m = Mesher();   // tête (texturée)
  m.ell(.03, .03, .034, 0, .022, .02, T ? (ux, uy, uz) => sh(lerp(1, .9, sstep(0, .8, uy)))
    : (ux, uy, uz) => mix(cHead, cHeadTop, sstep(0, .8, uy)), { ws: 8, hs: 6, uv: U('head') });
  const head = m.build();

  m = Mesher();   // visage : yeux, cire, bec (jamais texturés)
  for (const s of [1, -1]) {
    m.ell(.009, .009, .009, s * .023, .03, .028, hx(0xe0732a), { ws: 5, hs: 3 });
    m.ell(.0048, .0048, .0048, s * .029, .03, .03, hx(0x101012), { ws: 4, hs: 3 });
  }
  m.ell(.011, .009, .01, 0, .025, .047, hx(0xf0f0f0), { ws: 5, hs: 3 });
  m.ell(.0085, .0075, .021, 0, .02, .064, hx(0x45464c), { ws: 5, hs: 3 });
  const face = m.build();

  m = Mesher();   // aile
  const wl = T ? i => sh(i < 3 ? 1 : .86) : null;
  const W = [
    [[0, 0, .045], hx(0xa2a9b3)], [[.07, 0, .042], hx(0x929aa5)], [[.13, 0, .03], hx(0x6d7480)],
    [[.2, 0, 0], hx(0x2a2c31)], [[.215, 0, -.05], hx(0x1f2024)], [[.2, 0, -.09], hx(0x2d2f35)],
    [[.19, 0, -.14], hx(0x26282d)], [[.16, 0, -.105], hx(0x33353b)], [[.15, 0, -.145], hx(0x26282d)],
    [[.12, 0, -.095], hx(0x4a4d55)], [[.11, 0, -.13], hx(0x32343a)], [[.075, 0, -.085], hx(0x3c3f46)],
    [[0, 0, -.045], hx(0xa9b0ba)]
  ];
  const wc = i => (T ? wl(i) : W[i][1]);
  for (let i = 1; i < W.length - 1; i++) m.tri(W[0][0], W[i][0], W[i + 1][0], wc(0), wc(i), wc(i + 1), U('wing'));
  const wing = m.build();

  m = Mesher();   // pattes
  const cLeg = hx(0xb4505f);
  m.ell(.0065, .05, .0065, 0, -.05, 0, cLeg, { ws: 4, hs: 3 });
  m.ell(.017, .0045, .026, 0, -.097, .013, hx(0x9c4452), { ws: 5, hs: 3 });
  const leg = m.build();

  return { body, head, face, wing, leg };
}

/* =====================================================================
   Espèces / plumage : 3 photos albédo hébergées sur R2
   IMG_3433 & IMG_3435 = planches non répétables (zones par partie du corps)
   IMG_3436           = texture répétable (seamless)
   ===================================================================== */
const SP = [
  { name: 'biset', file: 'IMG_3433.jpeg', mode: 'atlas', w: .50, fb: [1, 1, 1],
    r: { body: [.05, .40, .55, .80], chest: [.22, .02, .78, .50], neck: [.28, .04, .72, .34], head: [.08, .52, .34, .78], tail: [.04, .66, .42, .95], wing: [.45, .52, .99, .92] } },
  { name: 'roux', file: 'IMG_3435.jpeg', mode: 'atlas', w: .28, fb: [1.05, .82, .70],
    r: { body: [.20, .35, .75, .72], chest: [.00, .02, .50, .45], neck: [.02, .02, .40, .28], head: [.05, .38, .35, .64], tail: [.04, .80, .50, .97], wing: [.45, .52, .99, .92] } },
  { name: 'gris-brun', file: 'IMG_3436.jpeg', mode: 'tile', w: .22, fb: [.80, .78, .74],
    rep: { body: [2, 1.1], chest: [1, .6], neck: [1, .4], head: [1, .5], tail: [1, .4], wing: [1, 1] } }
];
const VAR = [1, .88, 1.12];           // petites variations de luminosité entre individus
let SPS = [];

function spUV(sp) {
  const u = {};
  ['body', 'chest', 'neck', 'head', 'tail', 'wing'].forEach(k => {
    u[k] = sp.mode === 'tile' ? { m: 'tile', rep: sp.rep[k] } : { m: 'atlas', r: sp.r[k] };
  });
  sp.u = u;
}

function loadSpeciesTex(sp, S) {
  return new Promise(res => {
    let done = false;
    const img = new Image(); img.crossOrigin = 'anonymous'; try { img.decoding = 'async'; } catch (e) { }
    const fin = ok => {
      if (done) return; done = true;
      img.onload = img.onerror = null;
      try { img.src = ''; } catch (e) { }
      res(ok);
    };
    img.onload = () => {
      try {
        const cv = document.createElement('canvas'); cv.width = cv.height = S;
        const g = cv.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium';
        g.drawImage(img, 0, 0, S, S);
        sp.avg = null;                       // couleur moyenne du corps (linéaire) pour le LOD
        try {
          const r = sp.r ? sp.r.body : [0, 0, 1, 1], t = document.createElement('canvas'); t.width = t.height = 8;
          const tg = t.getContext('2d'); tg.drawImage(cv, r[0] * S, r[1] * S, (r[2] - r[0]) * S, (r[3] - r[1]) * S, 0, 0, 8, 8);
          const d = tg.getImageData(0, 0, 8, 8).data; let R = 0, Gc = 0, B = 0;
          for (let i = 0; i < 256; i += 4) { R += d[i]; Gc += d[i + 1]; B += d[i + 2]; }
          sp.avg = [Math.pow(R / 64 / 255, 2.2), Math.pow(Gc / 64 / 255, 2.2), Math.pow(B / 64 / 255, 2.2)];
          t.width = t.height = 0;
        } catch (e) { }
        const tex = new THREE.CanvasTexture(cv);
        tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 1;
        tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
        tex.wrapS = tex.wrapT = sp.mode === 'tile' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true; sp.tex = tex; fin(true);
      } catch (e) { fin(false); }
    };
    img.onerror = () => fin(false);
    img.src = CFG.texBase + sp.file;
    setTimeout(() => fin(false), 7000);      // jamais bloquer le chargement du jeu
  });
}

function buildSpecies() {                   // mobile uniquement : MeshLambertMaterial léger
  const Mat = THREE.MeshLambertMaterial, base = {};
  SPS = SP.map(sp => {
    spUV(sp);
    const tx = !!sp.tex;
    const Gm = buildGeometry(tx ? sp : null);
    const M = VAR.map(v => {
      const o = Object.assign({ vertexColors: true }, base);
      if (tx) o.map = sp.tex;
      const b = new Mat(o), w = new Mat(Object.assign({ side: THREE.DoubleSide }, o));
      const p = new Mat(Object.assign({ vertexColors: true }, base));   // pattes + visage : sans texture
      const k = tx ? [CFG.texGain * v, CFG.texGain * v, CFG.texGain * v] : [sp.fb[0] * v, sp.fb[1] * v, sp.fb[2] * v];
      b.color.setRGB(k[0], k[1], k[2]); w.color.setRGB(k[0], k[1], k[2]);
      return { body: b, wing: w, plain: p };
    });
    // couleur d'instance du LOD : même teinte moyenne que le modèle texturé (réf. LOD ≈ .56/.59/.66)
    const ref = [.56, .59, .66], a = tx && sp.avg ? sp.avg : [sp.fb[0] * .56, sp.fb[1] * .59, sp.fb[2] * .66];
    const g = tx && sp.avg ? CFG.texGain : 1;
    const lod = VAR.map(v => new THREE.Color(clamp(a[0] * g * v / ref[0], .2, 2), clamp(a[1] * g * v / ref[1], .2, 2), clamp(a[2] * g * v / ref[2], .2, 2)));
    return { G: Gm, M, lod, tex: tx };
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
  const mk = (g, nom) => {
    // un matériau PAR InstancedMesh : avant, les deux partageaient le même et three.js le « rebasculait » (avec/sans couleur d'instance)
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const im = new THREE.InstancedMesh(g, mat, CFG.n);
    im.name = nom; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
    im.userData.noCast = true; im.userData.noLamp = true; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // couleur d'instance créée dès le départ : le shader est compilé UNE fois (préchauffage du personnage) et plus jamais en plein jeu
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CFG.n * 3).fill(1), 3);
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    grp.add(im); return im;
  };
  lodFly = mk(lodGeo(true), 'Pigeons_LOD_vol');
  lodGnd = mk(lodGeo(false), 'Pigeons_LOD_sol');
}

/* =====================================================================
   Un oiseau
   ===================================================================== */
function makeRig() {
  const S = SPS[0], M = S.M[0], GS = S.G;
  const root = new THREE.Group();
  const bodyG = new THREE.Group(); bodyG.position.y = PIV; root.add(bodyG);
  const mBody = new THREE.Mesh(GS.body, M.body); bodyG.add(mBody);
  const mHead = new THREE.Mesh(GS.head, M.body); mHead.position.set(0, NECK_Y - PIV, NECK_Z); bodyG.add(mHead);
  const mFace = new THREE.Mesh(GS.face, M.plain); mHead.add(mFace);
  const wL = new THREE.Mesh(GS.wing, M.wing), wR = new THREE.Mesh(GS.wing, M.wing);
  wL.rotation.order = wR.rotation.order = 'YXZ';
  wL.position.set(.05, .155 - PIV, .045); wR.position.set(-.05, .155 - PIV, .045); wR.scale.x = -1;
  bodyG.add(wL, wR);
  const lL = new THREE.Mesh(GS.leg, M.plain), lR = new THREE.Mesh(GS.leg, M.plain);
  lL.position.set(.028, .095, 0); lR.position.set(-.028, .095, 0); root.add(lL, lR);
  root.traverse(o => { o.userData.noCast = true; o.userData.noLamp = true; o.castShadow = false; o.receiveShadow = false; });
  const blob = new THREE.Mesh(BLOBG, BLOBM); blob.renderOrder = 3; blob.frustumCulled = false;
  blob.userData.decal = true; blob.userData.noCast = true; blob.userData.noLamp = true; blob.castShadow = false;
  root.visible = false; blob.visible = false;
  grp.add(root, blob);
  return { sp: 0, vr: 0, root, bodyG, mBody, mHead, mFace, wL, wR, lL, lR, blob };
}
function bindRig(rg, b) {
  if (rg.sp !== b.sp || rg.vr !== b.vr) {
    const S = SPS[b.sp], M = S.M[b.vr], GS = S.G;
    rg.mBody.geometry = GS.body; rg.mBody.material = M.body;
    rg.mHead.geometry = GS.head; rg.mHead.material = M.body;
    rg.mFace.geometry = GS.face; rg.mFace.material = M.plain;
    rg.wL.geometry = GS.wing; rg.wL.material = M.wing;
    rg.wR.geometry = GS.wing; rg.wR.material = M.wing;
    rg.lL.geometry = GS.leg; rg.lL.material = M.plain;
    rg.lR.geometry = GS.leg; rg.lR.material = M.plain;
    rg.sp = b.sp; rg.vr = b.vr;
  }
  rg.root.scale.setScalar(b.sc);
  rg.root.visible = true;
}
function makeBird(idx) {
  let r = Math.random() * (SP[0].w + SP[1].w + SP[2].w), sp = 0;
  if (r > SP[0].w) { r -= SP[0].w; sp = r < SP[1].w ? 1 : 2; }
  const v = Math.random() < .5 ? 0 : (Math.random() < .6 ? 1 : 2);
  const S = SPS[sp];
  const sc0 = CFG.scale * rnd(.92, 1.08);
  return {
    i: idx, sp, vr: v, lodCol: S.lod[v], sc0, sc: sc0, highFly: false,
    home: null, group: null, tgrp: null, wait: null, isDet: false, fm: 'land',
    x: 0, y: 0, z: 0, h: rnd(0, TAU), gy: 0, gy0: 0, gOff: 0, hx: 0, hz: 0,
    st: 'idle', t: 1, age: 0, react: 0, d: 99, dCam: 999, ahead: 0, hold: true,
    v: 0, v1: .7, vy: 0, tx: 0, tz: 0, ty: 0, alt: 5, ft: 0, turn: 0, gliding: false, gt: 1, chk: 0, retry: 0,
    w: rnd(0, 1), pk: rnd(0, 1), ph: 0, fa: 0, len: 1, spread: 0, spreadT: 0, tuckT: 1,
    pitch: 0, roll: 0, pitchF: 0, rollF: 0, look: 0, lookT: 0, lookTgt: 0, lookX: 0, nup: 0, side: 1, tuck: 0,
    cx: 0, cz: 0, crad: 11, cdir: 1, calt: 12, spd: 1
  };
}

/* ---------------- placement ---------------- */
function placeBird(b, x, z, exactY, cr, gp) {
  b.x = x; b.z = z; b.hx = x; b.hz = z; b.home = cr || null; b.group = gp || null;
  b.highFly = false; b.sc = b.sc0;
  measureGround(b, x, z, exactY); b.y = b.gy;
  b.st = 'idle'; b.t = rnd(.4, 3); b.react = 0; b.v = 0; b.vy = 0; b.spread = 0; b.spreadT = 0; b.tuck = 0; b.tuckT = 0;
  b.pitch = 0; b.roll = 0; b.h = rnd(0, TAU); b.hold = false;
}

function nearestCrossing(x, z) {
  let best = null, bd = 1e18;
  for (let i = 0; i < crossings.length; i++) { const c = crossings[i], d = (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z); if (d < bd) { bd = d; best = c; } }
  return best;
}

/* Patrouilleurs : ils volent de carrefour en carrefour (donc le long des avenues), toujours au-dessus des toits */
function newWaypoint(b) {
  b.ft = 0; b.alt = rnd(CFG.volHaut[0], CFG.volHaut[1]);
  const pts = patrolPts.length ? patrolPts : crossings;
  if (pts.length > 1) {
    for (let t = 0; t < 12; t++) {
      const c = pts[(Math.random() * pts.length) | 0], d = Math.hypot(c.x - b.x, c.z - b.z);
      if (d > 40 && d < 200) { b.tx = c.x + rnd(-8, 8); b.tz = c.z + rnd(-8, 8); return; }
    }
    const c = pts[(Math.random() * pts.length) | 0]; b.tx = c.x; b.tz = c.z; return;
  }
  const a = rnd(0, TAU); b.tx = b.x + Math.sin(a) * 90; b.tz = b.z + Math.cos(a) * 90;
}
function makeHigh(b) {
  const pts = patrolPts.length ? patrolPts : crossings;
  b.highFly = true; b.wait = null; b.hold = false; b.group = null; b.home = null;
  b.sc = b.sc0 * 1.15;
  let c = null;
  if (pts.length) {
    if (Math.random() < 0.65) {
      const near = pts.filter(p => Math.hypot(p.x - P.x, p.z - P.z) < 120);
      c = near.length ? near[(Math.random() * near.length) | 0] : null;
    } else {
      c = pts[(Math.random() * pts.length) | 0];
    }
  }
  b.x = c ? c.x + rnd(-25, 25) : P.x + rnd(-75, 75); b.z = c ? c.z + rnd(-25, 25) : P.z + rnd(-75, 75);
  b.alt = rnd(CFG.volHaut[0], CFG.volHaut[1]);
  const tp = roofAt(b.x, b.z);
  b.y = Math.max(GY + b.alt, tp > NOB ? tp + 4.5 : -1e9);
  b.gy = GY; b.gy0 = GY; b.st = 'fly'; b.fm = 'patrol'; b.react = 0;
  b.spread = 1; b.spreadT = 1; b.tuck = 1; b.tuckT = 1; b.gt = rnd(.5, 2.5); b.gliding = false;
  b.spd = rnd(.85, 1.15); b.v = CFG.cruise * b.spd; b.vy = 0; b.turn = 0;
  newWaypoint(b); b.h = Math.atan2(b.tx - b.x, b.tz - b.z);
}

/* Plan de groupes : 3 à 5 pigeons par coin de trottoir ; un groupe attend que la grille de son carrefour soit prête */
function nextSpare() {
  while (fallbackIdx < crossings.length) { const c = crossings[fallbackIdx++]; if (!c.planned) { c.planned = true; return c; } }
  return null;
}
function placePlan(plan) {
  const cr = plan.cr;
  if (!cr.ready) return false;
  if (!cr.groups.length) {                       // pas de trottoir exploitable ici : carrefour suivant
    const nx = nextSpare();
    if (!nx) { plan.birds.forEach(makeHigh); return true; }
    plan.cr = nx; plan.slot = nx.nPlans++; return false;
  }
  const gp = cr.groups[plan.slot % cr.groups.length], cells = gp.cells, nc = cells.length / 3, used = [];
  for (const b of plan.birds) {
    let x = 0, z = 0, y = 0;
    for (let t = 0; t < 14; t++) {
      const k = ((Math.random() * nc) | 0) * 3; x = cells[k]; z = cells[k + 1]; y = cells[k + 2];
      let ok = true; for (const u of used) if (Math.hypot(u[0] - x, u[1] - z) < .75) { ok = false; break; }
      if (ok) break;
    }
    used.push([x, z]);
    placeBird(b, x, z, y, cr, gp); b.wait = null;
  }
  return true;
}

function spawnAll() {
  spawning = false;
  if (!P || !isFinite(P.x) || !isFinite(P.z)) return;
  const M = map(); if (!M) return;
  spawned = true; GY = M.g;
  clearTimeout(pumpTimer); pumpTimer = 0;
  collectCityMeshes();
  if (!swMeshes.length) console.warn('[animaux] aucun maillage de trottoir (CityGenside_walks) trouvé : pigeons en vol uniquement');
  allGroups.length = 0; pending.length = 0; lastFlock = null; fallbackIdx = 0;

  patrolPts = findCityCrossings(M);
  crossings = patrolPts.slice();
  crossings.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z));
  if (crossings.length > CFG.maxCrossings) crossings.length = CFG.maxCrossings;

  for (const b of birds) { b.hold = true; b.wait = null; b.group = null; b.home = null; }
  for (const rg of rigs) { rg.root.visible = false; rg.blob.visible = false; }

  // Les carrefours les plus proches du joueur sont prêts tout de suite, le reste se calcule en tâche de fond
  const sync = Math.min(CFG.syncCross, crossings.length);
  for (let i = 0; i < sync; i++) buildGridSlice(crossings[i], Infinity);
  gridCursor = sync;
  if (gridCursor < crossings.length) pumpTimer = setTimeout(pumpGrids, CFG.sliceGap);

  // Groupes de 3 à 5 pigeons, un par carrefour (les 4 plus proches, puis répartis dans la ville)
  const nG = Math.min(CFG.nGround, birds.length), L = crossings.length;
  if (swMeshes.length && L) {
    const k = Math.max(1, Math.floor(nG / 4)), sizes = new Array(k).fill(Math.floor(nG / k));
    let rem = nG - sizes.reduce((a, c) => a + c, 0); for (let i = 0; rem > 0; i = (i + 1) % k, rem--) sizes[i] = Math.min(CFG.groupMax, sizes[i] + 1);
    for (let i = 0; i + 1 < k; i += 2) if (sizes[i] > CFG.groupMin && sizes[i + 1] < CFG.groupMax && Math.random() < .5) { sizes[i]--; sizes[i + 1]++; }
    const stride = Math.max(1, Math.floor((L - 4) / Math.max(1, k - 4)));
    let bi = 0;
    for (let g = 0; g < k; g++) {
      const ci = (g < 4 || k <= 4 || L <= 4) ? g % L : (4 + (g - 4) * stride) % L, cr = crossings[ci];
      cr.planned = true;
      const plan = { cr, slot: cr.nPlans++, birds: [] };
      for (let s = 0; s < sizes[g] && bi < nG; s++) { const b = birds[bi++]; b.wait = plan; plan.birds.push(b); }
      pending.push(plan);
    }
    while (bi < nG) makeHigh(birds[bi++]);        // reste éventuel
    for (let i = pending.length - 1; i >= 0; i--) if (placePlan(pending[i])) pending.splice(i, 1);
  }
  const start = (swMeshes.length && L) ? nG : 0;
  for (let i = start; i < birds.length; i++) makeHigh(birds[i]);
}

/* =====================================================================
   Comportements au sol (STRICTEMENT sur trottoir, lus dans la grille : 0 raycast)
   ===================================================================== */
function pickWalk(b) {
  const gp = b.group, cr = b.home; if (!gp || !cr) return false;
  for (let t = 0; t < 8; t++) {
    const home = Math.random() < .6, a = rnd(0, TAU), d = home ? rnd(0, 3.2) : rnd(.6, 2.8);
    const x = (home ? gp.x : b.x) + Math.sin(a) * d, z = (home ? gp.z : b.z) + Math.cos(a) * d;
    const dd = Math.hypot(x - b.x, z - b.z);
    if (dd < .4 || Math.hypot(x - gp.x, z - gp.z) > 4.2) continue;   // reste avec son groupe
    const y = gridY(cr, x, z); if (y !== y) continue;                // jamais hors trottoir
    let ok = true; const n = Math.ceil(dd / .4);
    for (let s = 1; s < n; s++) if (!gridOK(cr, lerp(b.x, x, s / n), lerp(b.z, z, s / n))) { ok = false; break; }
    if (!ok) continue;
    b.tx = x; b.tz = z; b.ty = y; b.v1 = rnd(.5, .95);
    b.t = dd / b.v1 + 2; b.st = 'walk'; return true;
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
function walkStep(b, v, dt) {      // utilisé par walk ET alert : le pas doit rester sur trottoir
  const nx = b.x + Math.sin(b.h) * v * dt, nz = b.z + Math.cos(b.h) * v * dt;
  if (gridOK(b.home, nx, nz)) { b.x = nx; b.z = nz; return true; }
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
  const yy = gridY(b.home, b.x, b.z), gt = yy === yy ? yy : groundNow(b, b.x, b.z);
  b.gy = lerp(b.gy, gt, Math.min(1, dt * 8)); b.y = b.gy;
  b.v = 0; b.vy = 0;
}

/* =====================================================================
   Envol, vol, atterrissage
   - jamais de cible = position actuelle ; trottoir libre à >= 8 m du joueur, sinon montée franche + cercles
   ===================================================================== */
function spotFree(x, z, self) {
  for (let i = 0; i < birds.length; i++) {
    const o = birds[i]; if (o === self || o.hold || o.highFly) continue;
    if (o.st === 'fly' || o.st === 'takeoff') { if (o.fm === 'land' && Math.hypot(o.tx - x, o.tz - z) < .8) return false; }
    else if (Math.hypot(o.x - x, o.z - z) < .7) return false;
  }
  return true;
}
function pickLanding(b, flee) {            // -> {x,z,y,grp} ou null (jamais la position courante)
  const n = allGroups.length; if (!n) return null;
  const fl = lastFlock && (tNow - lastFlock.t) < 1.5 ? lastFlock : null;
  const dP0 = Math.hypot(b.x - P.x, b.z - P.z);
  for (let t = 0; t < 16; t++) {
    let gp;
    if (fl && t < 4) gp = fl.grp;
    else if (b.group && t < 8 && (!flee || Math.random() < .5)) gp = b.group;
    else gp = allGroups[(Math.random() * n) | 0];
    if (!gp) continue;
    const nc = gp.cells.length / 3; if (!nc) continue;
    const k = ((Math.random() * nc) | 0) * 3, x = gp.cells[k], z = gp.cells[k + 1], y = gp.cells[k + 2];
    const dP = Math.hypot(x - P.x, z - P.z);
    if (dP < CFG.minPlayer) continue;
    if (flee && t < 12 && dP < dP0) continue;                       // en fuite : on s'éloigne du joueur
    const dB = Math.hypot(x - b.x, z - b.z);
    if (dB < 3 || dB > 110) continue;                                // pas ici-même, pas trop loin
    if (!spotFree(x, z, b) || !pathClear(b.x, b.z, x, z)) continue;
    return { x, z, y, grp: gp };
  }
  return null;
}
function setTarget(b, tg, alt) {
  b.tx = tg.x; b.tz = tg.z; b.ty = tg.y; b.tgrp = tg.grp; b.fm = 'land'; b.alt = alt; b.chk = .5; b.ft = 0;
}
function startCirc(b) {                     // aucun trottoir libre : on monte et on tourne au-dessus du carrefour
  const cr = nearestCrossing(b.x, b.z);
  b.cx = cr ? cr.x : b.x; b.cz = cr ? cr.z : b.z;
  b.crad = rnd(9, 14); b.cdir = Math.random() < .5 ? 1 : -1; b.calt = rnd(11, 17);
  b.fm = 'circ'; b.retry = rnd(.8, 1.4); b.ft = 0;
}
let RTx = 0, RTz = 0;
function ringTarget(b) {                    // point de poursuite sur le cercle : trajectoire continue, sans téléportation
  const a = Math.atan2(b.z - b.cz, b.x - b.cx) + b.cdir * .6;
  RTx = b.cx + Math.cos(a) * b.crad; RTz = b.cz + Math.sin(a) * b.crad;
}

function startTakeoff(b, flee) {
  const tg = pickLanding(b, flee);
  if (tg) {
    const dist = Math.hypot(tg.x - b.x, tg.z - b.z);
    let alt = rnd(4.0, 9.5); if (dist < 12) alt = Math.min(alt, rnd(2.5, 4.2));
    setTarget(b, tg, alt);
    lastFlock = { t: tNow, grp: tg.grp };
    b.vy = rnd(3.0, 3.8);
  } else {
    startCirc(b);
    b.vy = rnd(3.2, 4.2);                   // montée franche (>= 3 m/s)
  }
  b.st = 'takeoff'; b.t = .32; b.v = .5; b.react = 0; b.ft = 0; b.ph = rnd(0, TAU);
  b.gliding = false; b.gt = rnd(1.2, 2.4); b.spreadT = 1;
  for (const o of birds) {
    if (o === b || o.st === 'fly' || o.st === 'takeoff' || o.react > 0 || o.hold || o.highFly) continue;
    if (Math.hypot(o.x - b.x, o.z - b.z) < 7) o.react = rnd(.06, .38);
  }
}

function doTakeoff(b, dt) {
  b.t -= dt;
  let wx = b.tx, wz = b.tz;
  if (b.fm === 'circ') { ringTarget(b); wx = RTx; wz = RTz; }
  const want = Math.atan2(wx - b.x, wz - b.z), dh = angDiff(b.h, want);
  b.h += clamp(dh, -8 * dt, 8 * dt);
  b.v = appr(b.v, 2.6, 6 * dt);
  const nx = b.x + Math.sin(b.h) * b.v * dt, nz = b.z + Math.cos(b.h) * b.v * dt;
  if (free(nx, nz)) { b.x = nx; b.z = nz; }
  b.vy = Math.max(b.vy - .8 * dt, b.fm === 'circ' ? 3.0 : 2.4); b.y += b.vy * dt;
  b.gy = lerp(b.gy, groundNow(b, b.x, b.z), Math.min(1, dt * 6));
  b.ph += dt * 13 * TAU; const sn = Math.sin(b.ph);
  b.fa = .2 + .95 * sn; b.len = .9 - .14 * sn; b.spreadT = 1;
  b.pitchF = -.28; b.rollF = 0; b.tuckT = 1;
  if (b.t <= 0) { b.st = 'fly'; b.ft = 0; }
}

function finishLanding(b) {
  b.x = b.tx; b.z = b.tz;
  if (b.tgrp) { b.group = b.tgrp; b.home = b.tgrp.cr; b.hx = b.tgrp.x; b.hz = b.tgrp.z; }
  measureGround(b, b.x, b.z, b.ty); b.y = b.gy;
  b.st = 'idle'; b.t = rnd(.8, 2.5); b.v = 0; b.vy = 0; b.spreadT = 0; b.tuckT = 0; b.look = 0; b.lookTgt = 0;
  b.pitch = 0; b.roll = 0; b.fm = 'land';
}

/* altitude au-dessus des toits (topAt = lecture de tableau, pas de raycast) */
const LOOK = [4, 9, 16];
function climb(b, dt, base, boost) {
  const f = Math.sin(b.h), g = Math.cos(b.h);
  let tp = roofAt(b.x, b.z);
  for (let i = 0; i < 3; i++) { const t = roofAt(b.x + f * LOOK[i], b.z + g * LOOK[i]); if (t > tp) tp = t; }
  let ty = base; if (tp > NOB) ty = Math.max(ty, tp + 4.5);
  let vyT = clamp((ty - b.y) * 2.0, -3.0, 4.5);
  if (boost && b.y < ty - 1) vyT = Math.max(vyT, 3.2);
  b.vy = lerp(b.vy, vyT, Math.min(1, dt * 4));
  b.y += b.vy * dt;
  const th = roofAt(b.x, b.z); if (th > NOB && b.y < th + 1) b.y = th + 1;
}
function flapAir(b, dt) {
  b.spreadT = 1; b.tuckT = 1; b.gt -= dt;
  if (b.gt <= 0) { b.gliding = !b.gliding; b.gt = b.gliding ? rnd(.8, 2.0) : rnd(1.5, 3.2); }
  if (b.gliding && b.vy > 1.5) b.gliding = false;
  if (b.gliding) { b.fa = lerp(b.fa, .14, Math.min(1, dt * 8)); b.len = lerp(b.len, 1, Math.min(1, dt * 6)); }
  else { b.ph += dt * 8.5 * TAU; const sn = Math.sin(b.ph); b.fa = .18 + .85 * sn; b.len = .9 - .15 * sn; }
}

function doPatrol(b, dt) {                  // vol de ville en altitude, de carrefour en carrefour
  b.ft += dt;
  if (Math.hypot(b.tx - b.x, b.tz - b.z) < 16 || b.ft > 45) newWaypoint(b);
  const want = Math.atan2(b.tx - b.x, b.tz - b.z), tr = clamp(angDiff(b.h, want), -1.3 * dt, 1.3 * dt);
  b.h += tr; b.turn = lerp(b.turn, tr / Math.max(dt, 1e-3), Math.min(1, dt * 5));
  b.v = appr(b.v, CFG.cruise * b.spd, 3 * dt);
  b.x += Math.sin(b.h) * b.v * dt; b.z += Math.cos(b.h) * b.v * dt;
  climb(b, dt, GY + b.alt + 1.5 + Math.sin(tNow * .6 + b.i) * 1.5, false);   // jamais sous volHaut[0]
  b.gy = GY; flapAir(b, dt);
  b.pitchF = clamp(-b.vy * .07, -.28, .28); b.rollF = clamp(-b.turn * .22, -.4, .4);
}

function doCirc(b, dt) {                    // cercles au-dessus du carrefour jusqu'à trouver un trottoir libre
  b.ft += dt;
  ringTarget(b);
  const want = Math.atan2(RTx - b.x, RTz - b.z), tr = clamp(angDiff(b.h, want), -2.6 * dt, 2.6 * dt);
  b.h += tr; b.turn = lerp(b.turn, tr / Math.max(dt, 1e-3), Math.min(1, dt * 5));
  b.v = appr(b.v, CFG.cruise * .9, 5 * dt);
  b.x += Math.sin(b.h) * b.v * dt; b.z += Math.cos(b.h) * b.v * dt;
  climb(b, dt, GY + b.calt + Math.sin(tNow * 1.1 + b.i) * .8, true);
  b.gy = GY; flapAir(b, dt);
  b.pitchF = clamp(-b.vy * .07, -.3, .3); b.rollF = clamp(-b.turn * .2, -.4, .4);
  b.retry -= dt;
  if (b.retry <= 0) {
    b.retry = rnd(.9, 1.5);
    const tg = pickLanding(b, false);
    if (tg) setTarget(b, tg, clamp(b.y - tg.y, 4, 12));
  }
}

function doLand(b, dt) {
  b.ft += dt; b.chk -= dt;
  if (b.chk <= 0 || b.ft > 30) {            // la cible est-elle toujours valable ?
    b.chk = .5;
    if (b.ft > 30 || Math.hypot(b.tx - P.x, b.tz - P.z) < CFG.minPlayer - 1 || !spotFree(b.tx, b.tz, b)) {
      const tg = pickLanding(b, false); b.ft = 0;
      if (tg) setTarget(b, tg, clamp(b.y - tg.y, 4, 12)); else { startCirc(b); return; }
    }
  }
  const dx = b.tx - b.x, dz = b.tz - b.z, dist = Math.hypot(dx, dz);
  const want = Math.atan2(dx, dz), dh = angDiff(b.h, want);
  const maxT = (dist < 12 ? 4.6 : 3.2) * dt, tr = clamp(dh, -maxT, maxT);
  b.h += tr; b.turn = lerp(b.turn, tr / Math.max(dt, 1e-3), Math.min(1, dt * 6));
  let vd = CFG.cruise;
  if (dist < 14) vd = Math.min(vd, 1.2 + dist * .55);
  if (dist < 2) vd = Math.min(vd, .7 + dist * .6);
  if (Math.abs(dh) > 1.2 && dist > 3) vd *= .55;
  b.v = appr(b.v, vd, (vd > b.v ? 5 : 4) * dt);
  b.x += Math.sin(b.h) * b.v * dt; b.z += Math.cos(b.h) * b.v * dt;

  b.gy = lerp(b.gy, groundNow(b, b.x, b.z), Math.min(1, dt * 4));
  const SL = .3, approaching = dist < b.alt / SL + 1;      // pente d'approche douce (~17°)
  let yt = b.gy + b.alt;
  if (approaching) yt = b.ty + clamp((dist - .5) * SL, 0, b.alt);
  if (dist < .6) yt = b.ty;
  if (!approaching || dist > 9) {           // évite les immeubles devant
    const f = Math.sin(b.h), g = Math.cos(b.h);
    let tp = -1e9;
    for (let i = 0; i < 3; i++) { const t = roofAt(b.x + f * LOOK[i], b.z + g * LOOK[i]); if (t > tp) tp = t; }
    if (tp > NOB) yt = Math.max(yt, tp + 2.2);
  }
  const vyT = clamp((yt - b.y) * 2.2, -2.6, 4.5);
  b.vy = lerp(b.vy, vyT, Math.min(1, dt * 5));
  b.y += b.vy * dt;
  const tHere = roofAt(b.x, b.z); if (tHere > NOB && b.y < tHere + .4) b.y = tHere + .4;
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
  b.pitchF = clamp(-b.vy * .08 - .22 * flare, -.32, .3);   // cabrage doux
  b.rollF = clamp(-b.turn * .18, -.35, .35);
  if (dist < .5 && Math.abs(b.y - b.ty) < .45) finishLanding(b);
}

function doFly(b, dt) {
  if (b.highFly) doPatrol(b, dt);
  else if (b.fm === 'circ') doCirc(b, dt);
  else doLand(b, dt);
}

/* =====================================================================
   Pose : articulations pour les oiseaux proches, LOD pour les autres
   ===================================================================== */
function pose(b, dt, rg) {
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

  const r = rg.root;
  r.position.set(b.x, b.y + bodyY, b.z); r.rotation.y = b.h;
  rg.bodyG.rotation.x = b.pitch; rg.bodyG.rotation.z = b.roll;
  rg.mHead.position.set(0, NECK_Y - PIV + .018 * b.nup, NECK_Z + bobZ);
  rg.mHead.rotation.set(b.hHeadX, b.hHeadY, 0);

  const tk = b.tuck, swing = legA * (1 - tk);
  rg.lL.rotation.x = lerp(swing, 1.15, tk); rg.lR.rotation.x = lerp(-swing, 1.15, tk);

  b.spread = lerp(b.spread, b.spreadT, Math.min(1, dt * (b.spreadT > b.spread ? 14 : 7)));
  const sp = b.spread, sw = lerp(1.5708, .14, sp), a = flying ? b.fa * sp : 0, rx = lerp(.28, 0, sp);
  const len = lerp(.85, flying ? b.len : 1, sp);
  rg.wL.rotation.set(rx, sw, a); rg.wR.rotation.set(rx, -sw, -a);
  rg.wL.scale.x = len; rg.wR.scale.x = -len;

  const h = Math.max(0, b.y - b.gy), s = .46 * (1 - clamp(h / 6, 0, 1));
  rg.blob.visible = CFG.blobs && r.visible && s > .02;
  if (rg.blob.visible) { rg.blob.position.set(b.x, b.gy + .025, b.z); rg.blob.scale.set(s * (1 + h * .05), 1, s * (1 + h * .05)); }
}

/* =====================================================================
   Boucle (aucun raycast ici : seulement des lectures de tableaux)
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
const byDist = (a, b) => a.dCam - b.dCam;

const API = {
  preload(ctx) {
    C = ctx; P = ctx.P;
    const qs = typeof location !== 'undefined' ? location.search + location.hash : '';
    const q = qs.match(/[?&#]oiseaux=(\d+)/i);
    if (q) {
      const N = Math.min(90, parseInt(q[1], 10) || 0);
      CFG.nHigh = Math.min(CFG.nHigh, Math.round(N * .35)); CFG.nGround = Math.max(0, N - CFG.nHigh);
    }
    if (/[?&#]plumage=0/i.test(qs)) CFG.useTex = false;
    CFG.n = CFG.nGround + CFG.nHigh;
    if (CFG.n <= 0) { ready = true; return Promise.resolve(); }
    // Chargement séquentiel des textures mobile (256 px) pour éviter tout pic mémoire Safari
    const texP = CFG.useTex
      ? SP.reduce((p, sp) => p.then(() => loadSpeciesTex(sp, CFG.texSize)), Promise.resolve())
      : Promise.resolve();
    return texP.then(() => {
      try {
        buildSpecies(); makeBlob();
        grp = new THREE.Group(); grp.name = 'Pigeons_procedural'; grp.userData.noCast = true;
        ctx.scene.add(grp);
        buildLOD();
        for (let i = 0; i < CFG.maxDetail; i++) rigs.push(makeRig());
        for (let i = 0; i < CFG.n; i++) birds.push(makeBird(i));
        ready = true;
        console.log('[animaux] ' + birds.length + ' pigeons prêts (' + CFG.nGround + ' sol, ' + CFG.nHigh + ' vol, pool=' + rigs.length + ', plumage=' + SP.map((sp, k) => sp.name + ':' + (SPS[k].tex ? 'texture' : 'uni')).join(' ') + ')');
      } catch (e) { console.warn('[animaux] preload', e); }
    });
  },
  onSpawn() {
    if (!ready || !grp) return;
    try { spawnAll(); } catch (e) { console.warn('[animaux] spawn', e); }
  },
  update(dt) {
    if (!ready || !grp || !C || !P) return;
    dt = Math.min(Math.max(dt || .016, 0), .05);
    let ind = false; try { ind = !!C.indoors(); } catch (e) { }
    if (ind) { grp.visible = false; return; }
    grp.visible = true; tNow += dt; frame++;
    if (!spawned) {
      lazyT += dt;
      if (lazyT > 2.5 && !spawning && map()) { spawning = true; setTimeout(() => { try { spawnAll(); } catch (e) { spawning = false; } }, 0); }  // hors update
      return;
    }

    // groupes en attente d'un carrefour dont la grille vient d'être calculée en tâche de fond
    for (let i = pending.length - 1; i >= 0; i--) if (placePlan(pending[i])) pending.splice(i, 1);

    C.cam.getWorldPosition(_cp); C.cam.getWorldDirection(_cd);
    for (let i = 0; i < birds.length; i++) step(birds[i], dt);

    // Modèles articulés complets : seulement les plus proches DEVANT la caméra (pool de rigs) ; les autres = 2 InstancedMesh
    for (let i = 0; i < rigs.length; i++) { rigs[i].root.visible = false; rigs[i].blob.visible = false; }
    let nd = 0;
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i]; b.isDet = false;
      if (!b.hold && b.dCam < CFG.detailDist && (b.ahead > -1 || b.dCam < 8)) detBuf[nd++] = b;
    }
    detBuf.length = nd;
    if (nd > CFG.maxDetail) detBuf.sort(byDist);
    const capDet = perfLvl >= 4 ? Math.min(2, rigs.length) : (perfLvl >= 3 ? Math.min(2, rigs.length) : (perfLvl >= 2 ? Math.min(3, rigs.length) : rigs.length));
    const mDet = Math.min(nd, capDet);
    for (let i = 0; i < mDet; i++) {
      const b = detBuf[i], rg = rigs[i];
      b.isDet = true;
      bindRig(rg, b);
      pose(b, dt, rg);
    }

    let nf = 0, ng = 0;
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      if (b.hold || b.isDet) continue;
      if (b.dCam < CFG.vue && (b.ahead > -4 || b.dCam < 16)) {
        const flying = b.st === 'fly' || b.st === 'takeoff', s = b.sc;
        _e.set(flying ? b.pitchF : 0, b.h, flying ? b.rollF : 0); _q.setFromEuler(_e);
        if (flying && lodFly) {
          _s3.set(s * (.58 + .42 * Math.abs(Math.sin(tNow * 10 + i * 1.7))), s, s);
          _m4.compose(_p3.set(b.x, b.y, b.z), _q, _s3); lodFly.setColorAt(nf, b.lodCol); lodFly.setMatrixAt(nf++, _m4);
        } else if (!flying && lodGnd) {
          _s3.set(s, s, s);
          _m4.compose(_p3.set(b.x, b.y, b.z), _q, _s3); lodGnd.setColorAt(ng, b.lodCol); lodGnd.setMatrixAt(ng++, _m4);
        }
      }
    }
    if (lodFly) { lodFly.count = nf; if (nf) { lodFly.instanceMatrix.needsUpdate = true; if (lodFly.instanceColor) lodFly.instanceColor.needsUpdate = true; } }
    if (lodGnd) { lodGnd.count = ng; if (ng) { lodGnd.instanceMatrix.needsUpdate = true; if (lodGnd.instanceColor) lodGnd.instanceColor.needsUpdate = true; } }
  },
  setPerfLevel(l) { perfLvl = l | 0; },        // appelé par index.html (perfApply) : 0 = tout / 3 = 3 oiseaux détaillés / 5 = LOD seulement
  isSidewalk(x, z) { return isSidewalk(x, z); },   // utilisable à la demande (hors boucle)
  debug() {
    const c = {}; let hf = 0, circ = 0, wait = 0;
    birds.forEach(b => { c[b.st] = (c[b.st] || 0) + 1; if (b.highFly) hf++; if (b.fm === 'circ' && !b.highFly && b.st !== 'idle') circ++; if (b.hold) wait++; });
    return { oiseaux: birds.length, volHaut: hf, enCercle: circ, enAttente: wait, carrefours: crossings.length,
      grillesPretes: crossings.filter(c => c.ready).length, groupes: allGroups.length, etats: c };
  }
};
window.ANIMAUX = API;
})();