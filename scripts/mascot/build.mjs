// Sculpts the SLIP horse in code, measured off the locked 2D master (MASTER-FINAL-pink-emerald, side view, in its pixels),
// then bakes one skinned mesh. Rebuild with: node scripts/mascot/build.mjs src/components/mascot/horse.bin
import fs from 'fs';
const out = process.argv[2] || 'horse.bin';
// ---------- maths ----------
const X = px => px - 900, Y = py => 545 - py;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const S = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  x -= cx; y -= cy; z -= cz;
  const k0 = Math.hypot(x / rx, y / ry, z / rz), k1 = Math.hypot(x / rx / rx, y / ry / ry, z / rz / rz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
};
const cone = (x, y, z, a, b, ra, rb) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - mix(ra, rb, t);
};
const lerpCurve = pts => x => { // piecewise-linear lookup with smooth joins
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = [pts[i - 1], pts[i]]; return mix(a[1], b[1], (x - a[0]) / (b[0] - a[0])); }
  return pts.at(-1)[1];
};
const polyDist2 = (x, y, pts) => { let m = 1e9, tt = 0; for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)), d = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); if (d < m) { m = d; tt = (i - 1 + t) / (pts.length - 1); } } return [m, tt]; };
const catmull = (pts, n) => { const o = []; for (let i = 0; i < pts.length - 1; i++) { const p = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]]; for (let j = 0; j < n; j++) { const t = j / n; o.push(p[1].map((_, k) => .5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t ** 3))); } } o.push(pts.at(-1)); return o; };

const cp = 13 * Math.PI / 180, cc = Math.cos(cp), cs = Math.sin(cp);
const capL = (x, y) => { x -= X(976); y -= Y(89); return [x * cc + y * cs, -x * cs + y * cc]; };
// ---------- rig ----------
const B = {}, bones = [];
const bone = (n, px, py, z = 0, parent = null) => { B[n] = bones.length; bones.push({ n, p: [X(px), Y(py), z], parent: parent === null ? -1 : B[parent] }); };
bone('root', 900, 545); bone('hips', 835, 315, 0, 'root'); bone('spine', 903, 315, 0, 'hips'); bone('chest', 968, 305, 0, 'spine');
bone('neck1', 988, 255, 0, 'chest'); bone('neck2', 979, 208, 0, 'neck1'); bone('neck3', 976, 170, 0, 'neck2');
bone('head', 980, 140, 0, 'neck3'); bone('jaw', 1012, 145, 0, 'head'); bone('goggles', 1000, 110, 0, 'head'); bone('cap', 975, 88, 0, 'head'); bone('pom', 961, 54, 0, 'cap');
bone('earL', 966, 98, 32, 'head'); bone('earR', 966, 98, -32, 'head');
const MANE = [[950, 105], [935, 145], [927, 185], [922, 225]]; MANE.forEach(([x, y], i) => bone('mane' + i, x, y, 0, i ? 'mane' + (i - 1) : 'head'));
const TAIL = [[798, 266], [762, 252], [730, 268], [722, 310], [728, 355], [715, 400]]; TAIL.forEach(([x, y], i) => bone('tail' + i, x, y, 0, i ? 'tail' + (i - 1) : 'hips'));
const LEGS = [['fl', 978, 27], ['fr', 978, -27], ['hl', 806, 29], ['hr', 806, -29]];
const HIPY = 345, ANK = 505, NS = 8;
for (const [n, x, z] of LEGS) { for (let i = 0; i <= NS; i++) bone(n + i, x, mix(HIPY, ANK, i / NS), z, 'root'); bone(n + 'hoof', x, ANK, z, 'root'); }

// ---------- coat ----------
const torso = (x, y, z) => {
  const az = Math.abs(z);
  let d = ell(x, y, z, X(836), Y(312), 0, 60, 59, 57);
  d = smin(d, ell(x, y, z, X(903), Y(318), 0, 66, 61, 61), 30);
  d = smin(d, ell(x, y, z, X(973), Y(308), 0, 65, 67, 55), 30);
  d = smin(d, ell(x, y, az, X(812), Y(330), 26, 40, 48, 30), 22);              // haunch
  // neck
  d = smin(d, cone(x, y, z, [X(991), Y(262), 0], [X(978), Y(200), 0], 44, 26), 26);
  d = smin(d, cone(x, y, z, [X(978), Y(200), 0], [X(976), Y(135), 0], 26, 23), 10);
  // rubber hose legs: one even tube each, melted into the belly
  for (const [lx, lz, r0] of [[978, 27, 23], [806, 29, 29]]) {
    const u = clamp((HIPY + 5 - (545 - y)) / -58), r = mix(r0, 11.6, S(u));
    const yy = clamp(y, Y(ANK + 8), Y(HIPY));
    d = smin(d, Math.hypot(x - X(lx), y - yy, az - lz) - r, 15);
  }
  return d;
};
const HX = px => X(1000 + (px - 1000) * 1.07); // master head is turned to camera; undo a touch of foreshortening
const mU = lerpCurve([[1016, 140], [1026, 144], [1036, 149], [1048, 157], [1060, 167], [1068, 171], [1100, 172]].map(([a, b]) => [HX(a), Y(b)]));
const mL = lerpCurve([[1016, 140], [1024, 151], [1036, 168], [1048, 178], [1058, 182], [1068, 183], [1100, 183]].map(([a, b]) => [HX(a), Y(b)]));
const CX = HX(1016), CY = Y(140);
const mouth = (x, y) => x < CX ? Math.hypot(x - CX, y - CY) + .01 : Math.max(y - mU(x), mL(x) - y) * .8;
const mid = x => mix(mU(x), mL(x), .52);
const headSolid = (x, y, z) => {
  const az = Math.abs(z);
  let d = ell(x, y, z, X(985), Y(108), 0, 35, 36, 33);
  { const [u, v] = capL(x, y); d = smin(d, smax(ell(u, v, z, 0, 0, 0, 33, 39.5, 34.5), -v - 16, 14), 8); }
  d = smin(d, ell(x, y, az, X(1001), Y(136), 14, 29, 26, 24), 12);
  let m = cone(x, y, z * .86, [HX(1006), Y(137), 0], [HX(1058), Y(152), 0], 17, 19.5);
  m = smin(m, ell(x, y, az, HX(1064), Y(152.5), 6, 21.5, 20.5, 20), 8);
  m = smin(m, ell(x, y, az, HX(1068), Y(144.5), 14, 13, 10, 11), 7);
  d = smin(d, m, 12);
  let j = cone(x, y, z * .66, [HX(1008), Y(148), 0], [HX(1050), Y(173), 0], 14, 15.5);
  j = smin(j, ell(x, y, z, HX(1057), Y(182.5), 0, 17.5, 11.5, 25), 8);
  return smin(d, j, 9);
};
const nost = (x, y, z) => ell(x, y, Math.abs(z), HX(1073), Y(144.5), 20, 7.6, 5.4, 6);
const headF = (x, y, z) => {
  let d = headSolid(x, y, z);
  d = smax(d, -nost(x, y, z) - 1.5, 3);
  return smax(d, -mouth(x, y), 2.2);
};
const coat = (x, y, z) => {
  const t = torso(x, y, z); if (y < Y(235)) return t;
  return smin(t, headF(x, y, z), 9);
};
const coatC = (x, y, z) => { // keep the mouth cut clean after the neck blend
  let d = coat(x, y, z); if (y > Y(200) && x > CX - 4) d = smax(d, -mouth(x, y), 2.2); return d;
};

// ---------- weights ----------
const pyOf = y => 545 - y, pxOf = x => x + 900;
const bodyW = (x, y, z) => {
  const px = pxOf(x), py = pyOf(y), w = {};
  const add = (b, v) => { if (v > 1e-4) w[b] = (w[b] || 0) + v; };
  const Hn = S(clamp(Math.max((172 - py) / 34, Math.min((px - 980) / 34, (232 - py) / 66))));
  let rest = 1; add('head', Hn); rest -= Hn;
  const h = (290 - py) - (px < 960 ? (960 - px) * .7 : 0); // progress up the neck
  const n1 = S(h / 45), n2 = S((h - 45) / 45), n3 = S((h - 88) / 36);
  add('neck3', rest * n3); add('neck2', rest * (1 - n3) * n2); add('neck1', rest * (1 - n3) * (1 - n2) * n1);
  rest *= (1 - n3) * (1 - n2) * (1 - n1);
  if (rest > 1e-4) for (const [n, lx, lz] of LEGS) {
    const rho = Math.hypot(px - lx, z - lz), L = S((py - 352) / 40) * S((44 - rho) / 18) * (z * lz > 0 ? 1 : 0) * S(Math.abs(z) / 9);
    if (L > 0) { const f = clamp((py - HIPY) / (ANK - HIPY)) * NS, i = Math.min(NS - 1, Math.floor(f)); add(n + i, rest * L * (1 - f + i)); add(n + (i + 1), rest * L * (f - i)); rest *= 1 - L; }
  }
  const c = S((px - 895) / 75), hp = S((910 - px) / 75);
  add('chest', rest * c); add('hips', rest * hp); add('spine', rest * Math.max(0, 1 - c - hp));
  return w;
};
const headW = (x, y, z) => {
  const w = bodyW(x, y, z); if (!w.head) return w;
  const px = pxOf(x), py = pyOf(y);
  if (px > 990 && y < (x > CX ? mid(x) : CY) + 0) { const j = S((px - 998) / 22) * (x > CX ? 1 : S((CY - y) / 16)); w.jaw = w.head * j; w.head *= 1 - j; }
  return w;
};
const chainW = (pfx, pts, base) => (x, y) => { const [, t] = polyDist2(x, y, pts.map(([a, b]) => [X(a), Y(b)])), f = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)); return { [pfx + i]: 1 - f + i, [pfx + (i + 1)]: f - i }; };
const rigid = b => () => ({ [b]: 1 });

// ---------- mesher (naive surface nets) ----------
const parts = [];
function mesh(name, f, [x0, x1, y0, y1, z0, z1], c, o) {
  const nx = Math.ceil((x1 - x0) / c) + 1, ny = Math.ceil((y1 - y0) / c) + 1, nz = Math.ceil((z1 - z0) / c) + 1;
  const g = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx;) {
    const d = f(x0 + i * c, y0 + j * c, z0 + k * c); const n = Math.max(1, Math.min(nx - i, Math.floor(Math.abs(d) * .55 / c))); // skip along empty space
    for (let q = 0; q < n; q++) g[id(i + q, j, k)] = d; i += n;
  }
  const vi = new Int32Array(nx * ny * nz).fill(-1), P = [], idx = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; for (let q = 0; q < 8; q++) { v[q] = g[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (v[q] < 0) m |= 1 << q; }
    if (!m || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); sx += mix(a & 1, b & 1, t); sy += mix(a >> 1 & 1, b >> 1 & 1, t); sz += mix(a >> 2, b >> 2, t); n++; }
    vi[id(i, j, k)] = P.length; P.push([x0 + (i + sx / n) * c, y0 + (j + sy / n) * c, z0 + (k + sz / n) * c]);
  }
  const quad = (a, b, c2, d, fl) => { if (a < 0 || b < 0 || c2 < 0 || d < 0) return; if (o.keep && !o.keep(P[a]) ) return; fl ? idx.push(a, b, c2, a, c2, d) : idx.push(a, c2, b, a, d, c2); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[id(i, j, k)] < 0;
    if (s !== g[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], s);
    if (s !== g[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], s);
    if (s !== g[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], s);
  }
  const e = .35, N = P.map(p => {
    const gr = q => [f(q[0] + e, q[1], q[2]) - f(q[0] - e, q[1], q[2]), f(q[0], q[1] + e, q[2]) - f(q[0], q[1] - e, q[2]), f(q[0], q[1], q[2] + e) - f(q[0], q[1], q[2] - e)];
    for (let it = 0; it < 2; it++) { const n = gr(p), d = f(...p), l2 = (n[0] ** 2 + n[1] ** 2 + n[2] ** 2) / (4 * e * e); if (l2 > .05) { const s = clamp(d / l2, -c, c) / (2 * e); p[0] -= n[0] * s; p[1] -= n[1] * s; p[2] -= n[2] * s; } }
    const n = gr(p), l = Math.hypot(...n) || 1; return n.map(a => a / l);
  });
  parts.push({ name, P, N, idx, ...o });
  console.log(name.padEnd(9), P.length, 'v', idx.length / 3, 't');
}
const MAT = { flat: 0, gloss: 1, hair: 5, head: 6, ear: 7, brim: 8, cloth: 2, teeth: 3, dark: 4 };
const COL = { coat: '#a0582b', green: '#0f3027', pink: '#f41f8d', emerald: '#14e08a', pom: '#1fc47f', teeth: '#fffdf3', tongue: '#ec6a52', silver: '#d9d5c4', mouth: '#3a0f0a' };
const V2 = a => a.map(([x, y]) => [X(x), Y(y)]), H2 = a => a.map(([x, y]) => [HX(x), Y(y)]);
const line = (d, w, taper = true) => (d[0] - w * (taper ? Math.sqrt(Math.max(0, Math.sin(Math.PI * clamp(d[1], .02, .98)))) : 1));
const CHEEK = catmull(V2([[971, 130], [972, 143], [980, 154], [991, 160], [1000, 162]]), 5), TICK = catmull(H2([[1008, 146], [1012, 141], [1017, 138.5], [1025, 138]]), 5), BROWN = catmull(H2([[1062, 138], [1067, 134], [1074, 134.5]]), 5);

// ---------- parts ----------
const CUT = Y(196);
mesh('body', coat, [X(768), X(1046), Y(518), CUT + 6, -76, 76], 2.9, { col: COL.coat, w: bodyW, keep: p => p[1] < CUT + 1.5 && p[1] > Y(515) });
mesh('head', coatC, [X(938), X(1100), CUT - 8, Y(54), -46, 46], 1.55, {
  col: COL.coat, w: headW, keep: p => p[1] > CUT - 1.5,
  mat: 'head', two: (x, y, z) => x > CX - 2 ? Math.max(mouth(x, y) - 1.2, headSolid(x, y, z) + 2.4) : 9, noHull: (x, y, z) => x > CX - 2 && (mouth(x, y) < 1.6 && headSolid(x, y, z) < -.9 || mouth(x, y) < 3 && x < CX + 14),
  ink: (x, y, z) => {
    const az = Math.abs(z); let d = nost(x, y, z) - .3;
    if (az > 12) d = Math.min(d, line(polyDist2(x, y, CHEEK), 1.15), line(polyDist2(x, y, TICK), 1.3));
    if (az > 13) d = Math.min(d, line(polyDist2(x, y, BROWN), .8));
    if (x > CX - 3) { const m = mouth(x, y), hs = headSolid(x, y, z); d = Math.min(d, Math.max(m - 1.5, -hs - 1.9)); }
    return d;
  },
  shut: (x, y, z) => { // lips meet on the bite line
    if (x < CX - 14 || headSolid(x, y, z) < -9) return [0, 0, 0];
    const m = Math.max(0, mouth(x, y)), k = S(1 - m / 15) * S((x - CX + 6) / 8), up = y > mid(x);
    return [0, ((up ? mid(x) - mU(x) - .9 : mid(x) - mL(x) + .9)) * k, S(1 - m / 26) * S((x - CX + 14) / 14)];
  },
});
const teeth = (x, y, z) => { const h = headSolid(x, y, z); return smax(smax(h + 2.6, -(h + 6.4), 1), mouth(x, y) - 1.5, 1); };
const tuv = (x, y, z) => [Math.atan2(z * .8, x - HX(1022)) * 30, y - mid(x)];
mesh('teethU', (x, y, z) => Math.max(teeth(x, y, z), mid(x) - y + .1), [CX - 4, X(1092), Y(188), Y(134), -44, 44], 1.7, { col: COL.teeth, mat: 'teeth', w: rigid('head'), uv: tuv, hull: .45 });
mesh('teethL', (x, y, z) => Math.max(teeth(x, y, z), y - mid(x) + .1), [CX - 4, X(1092), Y(188), Y(134), -44, 44], 1.7, { col: COL.teeth, mat: 'teeth', w: rigid('jaw'), uv: tuv, hull: .45 });
mesh('tongue', (x, y, z) => smax(ell(x, y, z, HX(1038), Y(171), 0, 21, 8, 13), headSolid(x, y, z) + 8, 2), [X(1005), X(1080), Y(186), Y(150), -20, 20], 2, { col: COL.tongue, w: rigid('jaw'), hull: 0 });
// ears
for (const s of [1, -1]) {
  const o = [X(966), Y(101), 31 * s], up = [-.06, .985, .16 * s], n0 = [.62, 0, .78 * s];
  const du = n0[0] * up[0] + n0[2] * up[2]; let n = n0.map((v, i) => v - du * up[i]); const nl = Math.hypot(...n); n = n.map(v => v / nl);
  const r = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
  const loc = (x, y, z) => { const p = [x - o[0], y - o[1], z - o[2]], d = a => p[0] * a[0] + p[1] * a[1] + p[2] * a[2]; return [d(up), d(r), d(n)]; };
  const wid = h => 1.0 - .013 * Math.max(0, h - 22);
  const f = (x, y, z) => { const [h, a, b] = loc(x, y, z), k = wid(h); const e = ell(h, a / k, b, 28, 0, 0, 32, 11.5, 7.5) * .9; return smax(e, -ell(h, a / k, b, 29, 0, 8, 24, 7.2, 7), 2); };
  mesh(s > 0 ? 'earL' : 'earR', f, [X(948), X(984), Y(106), Y(34), s > 0 ? 18 : -56, s > 0 ? 56 : -18], 1.9, { col: COL.coat, w: rigid(s > 0 ? 'earL' : 'earR'), mat: 'ear', two: (x, y, z) => { const [h, a, b] = loc(x, y, z), k = wid(h); return ell(h, a / k, b, 29, 0, 8, 24, 7.2, 7) - .8; } });
}
// mane and tail: fat inked locks
const lock = (pts, n = 9) => { const c = catmull(pts.map(([x, y, z, r]) => [X(x), Y(y), z, r]), n); return (x, y, z) => { let m = 1e9; for (let i = 1; i < c.length; i++) { const a = c[i - 1], b = c[i]; const d = cone(x, y, z, a, b, a[3], b[3]); if (d < m) m = d; } return m; }; };
const maneL = [];
for (const s of [1, -1]) maneL.push(
  lock([[958, 88, 8 * s, 9], [944, 101, 14 * s, 8.5], [929, 112, 17 * s, 5.5], [913, 114, 18 * s, .6]]),
  lock([[955, 98, 11 * s, 13], [937, 121, 18 * s, 13], [916, 133, 22 * s, 8.5], [901, 131, 23 * s, 6], [889, 116, 23 * s, .6]]),
  lock([[950, 118, 12 * s, 16], [922, 146, 22 * s, 17], [901, 176, 26 * s, 12.5], [890, 197, 26 * s, 7], [892, 216, 25 * s, .6]]),
  lock([[946, 148, 12 * s, 17], [923, 186, 24 * s, 18], [904, 214, 26 * s, 10.5], [887, 217, 25 * s, 7], [869, 203, 24 * s, .6]]),
  lock([[945, 172, 10 * s, 17], [934, 214, 22 * s, 19], [917, 243, 23 * s, 12], [899, 246, 22 * s, 7.5], [881, 230, 20 * s, .6]]));
const lock0 = lock([[960, 84, 0, 14], [946, 120, 0, 20], [938, 170, 0, 22], [936, 215, 0, 20], [934, 240, 0, 10]]);
const mane = (x, y, z) => { let d = lock0(x, y, z); for (const l of maneL) d = smin(d, l(x, y, z), 1.5); return d; };
const seam = locks => (x, y, z) => { let a = 1e9, b = 1e9; for (const l of locks) { const v = l(x, y, z); if (v < a) { b = a; a = v; } else if (v < b) b = v; } return (b - a) * .42 - .55; };
mesh('mane', mane, [X(862), X(976), Y(264), Y(70), -50, 50], 2.1, { col: COL.green, mat: 'hair', w: (x, y, z) => chainW('mane', MANE)(x, y), ink: seam([lock0, ...maneL]) });
const tailL = [
  lock([[806, 268, 0, 13], [768, 251, 0, 17], [728, 266, 4, 20], [712, 310, 7, 19], [715, 356, 9, 17], [702, 390, 8, 11], [683, 397, 7, 8], [657, 379, 6, .6]]),
  lock([[806, 270, 0, 12], [770, 257, 0, 17], [735, 280, -5, 19], [728, 325, -7, 20], [738, 375, -6, 18], [722, 416, -5, 13], [699, 433, -4, 9.5], [669, 418, -3, .6]]),
  lock([[804, 272, 0, 10], [775, 264, 3, 14], [748, 290, 8, 15], [742, 335, 9, 16], [752, 380, 6, 13], [749, 410, 4, 8], [735, 434, 3, .6]])];
const tail = (x, y, z) => { let d = 1e9; for (const l of tailL) d = smin(d, l(x, y, z), 1.5); return d; };
mesh('tail', tail, [X(650), X(822), Y(448), Y(228), -34, 34], 2.3, { col: COL.green, mat: 'hair', w: chainW('tail', TAIL), ink: seam(tailL) });
// cap
const dome = (x, y, z) => { const [u, v] = capL(x, y); return smax(ell(u, v, z, 0, 0, 0, 35, 41.5, 36.5), -v - 1 + (u > 4 ? .16 * (u - 4) : 0), 2); };
mesh('dome', dome, [X(936), X(1018), Y(104), Y(42), -40, 40], 2.3, { col: COL.pink, w: rigid('cap'), ink: (x, y, z) => { const [u, v] = capL(x, y); const a = Math.atan2(z, u + 2), r = Math.hypot(u + 2, z); let m = 1e9; for (const t of [.95, -.95, 2.2, -2.2, Math.PI]) { const q = Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t))) * r; m = Math.min(m, q); } return Math.max(m - 1.1, 4 - r); } });
mesh('brim', (x, y, z) => {
  const [u, v] = capL(x, y), e = (Math.hypot((u - 18) / 58, z / 41) - 1) * 41, sv = .16 * Math.max(0, u - 5) - .0062 * z * z + 1.5;
  return smax(smax(Math.abs(v - sv) * .93 - 2, e, 3), -ell(u, v, z, 0, 0, 0, 31, 60, 33), 1);
}, [X(930), X(1064), Y(110), Y(42), -46, 46], 1.9, { col: COL.emerald, w: rigid('cap'), mat: 'brim', two: (x, y, z) => { const [u, v] = capL(x, y); return v - (.16 * Math.max(0, u - 5) - .0062 * z * z + .6); }, keep: p => { const [u] = capL(p[0], p[1]); return u > 3; } });
mesh('pom', (x, y, z) => Math.hypot(x - X(958), y - Y(46), z) - 12.6, [X(942), X(974), Y(62), Y(30), -16, 16], 2.2, { col: COL.pom, w: rigid('pom') });
// goggles
const GY = 107.5, GZ = 23.6, GX = 1031, YAW = 13 * Math.PI / 180;
const gl = (x, y, z) => { const s = z < 0 ? -1 : 1, X0 = x - X(GX), Z0 = Math.abs(z) - GZ; const n = X0 * Math.cos(YAW) + Z0 * Math.sin(YAW), a = -X0 * Math.sin(YAW) + Z0 * Math.cos(YAW); return [n, a, y - Y(GY), s]; };
const goggles = (x, y, z) => {
  const [n, a, b] = gl(x, y, z), r = (Math.hypot(a / 19, b / 23.4) - 1) * 21;
  let d = smax(Math.abs(r) - 2.7, Math.abs(n + 2.5) - 4.6, 2.6);
  d = smin(d, smax(r - 1, Math.abs(n + 11) - 7, 1), 1);                                   // cup back
  d = smin(d, cone(x, y, z, [X(1030), Y(107), -6], [X(1030), Y(107), 6], 3.4, 3.4), 3);  // bridge
  const sy = Math.abs(y - Y(114) - (x - X(975)) * .03) - 5;
  d = Math.min(d, smax(smax(Math.min(headSolid(x, y, z), torso(x, y, z)) - 1.7, sy, 1.5), x - X(1012), 1));
  return d;
};
mesh('goggles', goggles, [X(944), X(1042), Y(140), Y(78), -50, 50], 1.7, { col: COL.green, mat: 'hair', w: rigid('goggles'), keep: p => p[0] > X(1000) || headSolid(...p) > -.8 });
// saddle cloth, girth and buckle: shells lifted off the same body, so they can never float or clip
const clE = (x, y) => { const py = pyOf(y), px = pxOf(x); const l = 859 + 11 * S((py - 252) / 60), r = 945 + 9 * S((py - 245) / 45) - 5 * S((py - 325) / 20); return Math.max(l - px, px - r, py - 343); };
mesh('cloth', (x, y, z) => smax(Math.abs(torso(x, y, z) - 1.2) - 2.2, clE(x, y), 3), [X(852), X(962), Y(350), Y(236), -72, 72], 2.1, { col: COL.pink, mat: 'cloth', w: bodyW, mat2: 1, uv: (x, y, z) => { const th = Math.atan2(Math.abs(z), y - Y(318)); return [x - X(910), th * 62 + 4]; }, ink: (x, y) => -clE(x, y) - 2.2 });
const gi = (x, y) => { const px = pxOf(x), py = pyOf(y), c = 907 + (py - 345) * .22; return Math.abs(px - c) - 14.5; };
mesh('girth', (x, y, z) => smax(Math.abs(torso(x, y, z) - 1) - 1.6, Math.max(gi(x, y), y - Y(338)), 1.2), [X(880), X(944), Y(392), Y(332), -70, 70], 2.4, { col: COL.green, mat: 'gloss', w: bodyW });
mesh('buckle', (x, y, z) => {
  const px = pxOf(x) - 907, py = pyOf(y) - 349, q = Math.max(Math.abs(px) - 13, Math.abs(py) - 7.5);
  const ring = Math.abs(Math.hypot(Math.max(Math.abs(px) - 11, 0), Math.max(Math.abs(py) - 5.5, 0)) + Math.min(Math.max(Math.abs(px) - 11, Math.abs(py) - 5.5), 0) - 4) - 2;
  return smax(Math.min(ring, Math.max(Math.abs(px) - 1.2, Math.abs(py) - 8)), Math.abs(torso(x, y, z) - 4) - 2, 1.5);
}, [X(886), X(928), Y(366), Y(332), -74, 74], 1.8, { col: COL.silver, w: bodyW });
// boot hooves
for (const [n, lx, lz] of LEGS) mesh('hoof_' + n, (x, y, z) => {
  const u = x - X(lx) - 3, h = y - Y(548); // slight forward lean like the master's boots
  return smax(ell(u + h * .1, h, z - lz * 1.0, 0, 6, 0, 29.5, 40, 27.5), 1.5 - h, 5);
}, [X(lx) - 36, X(lx) + 40, Y(552), Y(498), lz - 32, lz + 32], 2.7, { col: COL.green, mat: 'gloss', w: rigid(n + 'hoof') });

// ---------- simplify: keep curves, outlines and inked edges, drop the rest ----------
const { MeshoptSimplifier: MS } = await import('meshoptimizer'); await MS.ready;
const KEEP = { body: .27, head: .4, cloth: .22, girth: .25, mane: .4, tail: .36, dome: .6, goggles: .5, brim: .45, teethU: .4, teethL: .4, pom: .5, tongue: .4 };
for (const p of parts) {
  const n = p.P.length, A = new Float32Array(n * 6);
  p.P.forEach((q, i) => { const c = (f, m) => f ? clamp(f(...q), -m, m) / m : 1; A.set([...p.N[i], c(p.ink, 4), c(p.two, 4), p.noHull?.(...q) ? 0 : 1], i * 6); });
  const k = KEEP[p.name] ?? .4, [ix2] = MS.simplifyWithAttributes(Uint32Array.from(p.idx), Float32Array.from(p.P.flatMap(q => { // wiggle the straight hoses so the simplifier keeps the rings they need to bend
    const leg = p.name === 'body' ? S((Y(355) - q[1]) / 30) * 9 : 0; return [q[0] + leg * Math.sin(q[1] / 7), q[1], q[2] + leg * Math.cos(q[1] / 7)]; })), 3, A, 6, [.5, .5, .5, .35, .35, .1], null, Math.floor(p.idx.length * k / 3) * 3, .02, ['LockBorder']);
  p.idx = Array.from(ix2);
}
// ---------- pack ----------
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
let nv = 0, ni = 0; for (const p of parts) { nv += p.P.length; ni += p.idx.length; }
const pos = new Int16Array(nv * 3), nor = new Int8Array(nv * 4), col = new Uint8Array(nv * 4), ext = new Int16Array(nv * 4), shut = new Int8Array(nv * 4), jo = new Uint8Array(nv * 4), we = new Uint8Array(nv * 4), ix = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
let v0 = 0, i0 = 0; const groups = [];
for (const p of parts) {
  // drop vertices no face uses
  const used = new Int32Array(p.P.length).fill(-1); let n = 0; for (const i of p.idx) if (used[i] < 0) used[i] = n++;
  const base = hex(p.col); groups.push({ name: p.name, start: i0, count: p.idx.length });
  p.P.forEach((q, i) => {
    if (used[i] < 0) return; const v = v0 + used[i], [x, y, z] = q;
    pos.set([x, y, z].map(a => Math.round(a * 60)), v * 3); nor.set(p.N[i].map(a => Math.round(a * 127)), v * 4); nor[v * 4 + 3] = p.hull === 0 ? 0 : 127;
    const c = p.paint?.(x, y, z); col.set(c ? hex(c) : base, v * 4); col[v * 4 + 3] = (MAT[p.mat] || 0) ;
    const uv = p.uv?.(x, y, z) || [0, 0], ink = clamp(p.ink?.(x, y, z) ?? 40, -40, 40);
    ext.set([uv[0] * 100, uv[1] * 100, ink * 100, clamp(p.two?.(x, y, z) ?? 40, -40, 40) * 100].map(Math.round), v * 4);
    shut[v * 4 + 3] = p.hull === 0 || p.noHull?.(x, y, z) ? 0 : 8 * (p.hull ?? 1); if (p.shut) shut.set(p.shut(x, y, z).map(a => clamp(Math.round(a * 8), -127, 127)), v * 4);
    const w = Object.entries(p.w(x, y, z)).sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((a, b) => a + b[1], 0); let left = 255;
    w.forEach(([b, a], k) => { const q8 = k === w.length - 1 ? left : Math.min(left, Math.round(a / s * 255)); jo[v * 4 + k] = B[b]; we[v * 4 + k] = q8; left -= q8; });
  });
  for (const i of p.idx) ix[i0++] = v0 + used[i]; v0 += n;
}
const N = v0, bufs = [['position', (() => { const o = new Int16Array(N * 4); for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) o[i * 4 + k] = pos[i * 3 + k]; return o; })(), 4], ['normal', nor.subarray(0, N * 4), 4], ['color', col.subarray(0, N * 4), 4], ['ext', ext.subarray(0, N * 4), 4], ['shut', shut.subarray(0, N * 4), 4], ['skinIndex', jo.subarray(0, N * 4), 4], ['skinWeight', we.subarray(0, N * 4), 4], ['index', ix, 1]];
const { MeshoptEncoder: ME } = await import('meshoptimizer'); await ME.ready;
{ // cache-friendly order, which also packs smaller
  const [remap] = ME.reorderMesh(Uint32Array.from(ix), true, true);
  for (let i = 0; i < ix.length; i++) ix[i] = remap[ix[i]];
  for (const b of bufs) if (b[0] !== 'index') { const o = b[1].slice(); for (let v = 0; v < N; v++) for (let k = 0; k < b[2]; k++) o[remap[v] * b[2] + k] = b[1][v * b[2] + k]; b[1] = o; }
}
let off = 0; const chunks = [], head = { v: 1, bones, groups, eye: { x: X(GX), y: Y(GY), z: GZ, yaw: YAW, rx: 17.4, ry: 21.8 }, attrs: {} };
for (const [n, a, s] of bufs) { const idxb = n === 'index', cnt = idxb ? a.length : N, stride = idxb ? a.BYTES_PER_ELEMENT : s * a.BYTES_PER_ELEMENT; const b = Buffer.from(ME.encodeGltfBuffer(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), cnt, stride, idxb ? 'TRIANGLES' : 'ATTRIBUTES')); head.attrs[n] = { off, bytes: b.length, count: cnt, stride, size: s, type: a.constructor.name }; const pad = (4 - b.length % 4) % 4; chunks.push(b, Buffer.alloc(pad)); off += b.length + pad; }
let h = Buffer.from(JSON.stringify(head)); h = Buffer.concat([h, Buffer.alloc((4 - h.length % 4) % 4, 32)]);
const l = Buffer.alloc(4); l.writeUInt32LE(h.length); const file = Buffer.concat([l, h, ...chunks]); fs.writeFileSync(out, file);
const { gzipSync } = await import('zlib'); console.log('verts', N, 'tris', ni / 3, 'KB', file.length / 1024 | 0, 'gz', gzipSync(file).length / 1024 | 0);
