// Every pose is a function of time that returns plain numbers; the rig turns them into bones.
// Units are the master sheet's pixels: the horse stands about 510 tall, faces +x, ground is y = 0.
import { Bone, Matrix4, Quaternion, Vector2, Vector3 } from "three";

export type PoseName = "idle" | "gallop" | "win" | "sleep" | "lost" | "laugh";
export const LEGS = ["fl", "fr", "hl", "hr"] as const;
export const NS = 8;
export type Leg = { x: number; y: number; z: number; /** hoof pitch, toe up is + */ r: number; /** sideways bow of the hose */ bow: number; /** how far the hip and ankle ends hold their direction */ k: number; /** which way the hose leaves the body: 0 down, + forward */ dir: number; /** hose length to keep, 1 is natural: a short gap makes it bow, a long one stretches it. 0 lets it shrink */ len: number };
export type Face = { shut: number; frown: number; jaw: number; lid: number; low: number; tilt: number; happy: number; pupil: number; wide: number; look: [number, number] };
export type Frame = {
  body: { x: number; y: number; pitch: number; roll: number; sq: number };
  bend: number; neck: [number, number, number]; head: [number, number, number];
  legs: Leg[]; tail: number; ears: [number, number]; gog: number; cap: number;
  face: Face; shadow: [number, number, number]; view: [number, number, number, number]; turn: number; /** 1 floats Zs, 2 floats a question mark */ prop: number;
};
const TAU = Math.PI * 2, { sin, cos, max } = Math;

const GRIN: Face = { shut: 0, frown: 0, jaw: 0, lid: 0.5, low: 0, tilt: 0, happy: 0, pupil: 1, wide: 0, look: [0.1, 0] };
const leg = (x: number, y: number, z: number, r = 0, bow = 0, k = 1, dir = 0, len = 1): Leg => ({ x, y, z, r, bow, k, dir, len });
const stand = () => [leg(72, 0, 34, 0, 10), leg(106, 0, -32, 0, 10), leg(-124, 0, 36, 0, -15), leg(-80, 0, -32, 0, -15)];
const base = (): Frame => ({
  body: { x: 0, y: 0, pitch: 0, roll: 0, sq: 0 }, bend: 0, neck: [0, 0, 0], head: [0, -0.34, 0], legs: stand(), tail: 0, ears: [0, 0], gog: 0, cap: 0,
  face: { ...GRIN }, shadow: [-8, 1, 1], view: [-34, 262, 580, 590], turn: 0, prop: 0,
});
/** 0 to 1 and back, eased, once per period. */
const wave = (t: number, period: number, phase = 0) => 0.5 - 0.5 * cos((t / period + phase) * TAU);
/** Read a looping list of drawings at u (0 to 1), smoothly between them. */
const loop = (k: number[], u: number) => {
  const n = k.length, w = (((u % 1) + 1) % 1) * n, i = Math.floor(w), f = w - i, a = k[(i + n - 1) % n], b = k[i % n], c = k[(i + 1) % n], d = k[(i + 2) % n];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
};

// The gallop, drawing by drawing: 20 to a stride, starting as the pair of feet lands. Front and hind pairs share
// it half a stride apart, so he bounces twice. Feet trail far behind, curl up under him, then swing out and slap down.
const RUN = {
  x: [20, -25, -85, -135, -165, -185, -195, -190, -165, -130, -95, -60, -15, 40, 90, 125, 140, 130, 100, 60],
  lift: [-30, 0, 0, 5, 20, 45, 70, 88, 92, 85, 75, 70, 62, 55, 55, 60, 62, 48, 20, -10],
  toe: [0.05, 0, -0.35, -0.7, -0.95, -1.25, -1.55, -1.8, -2, -2, -1.85, -1.5, -1.05, -0.55, -0.15, 0.2, 0.5, 0.7, 0.7, 0.4],
  body: [18, -30, -10, 32, 70, 96, 108, 104, 84, 52],
};

export function poseAt(p: PoseName, t: number): Frame {
  const f = base();
  switch (p) {
    case "idle": {
      // The old cartoon bounce: he never stands still, he bobs on the beat. Front and back dip in turn.
      const B = 0.74, d = wave(t, B) ** 1.25, late = wave(t, B, -0.16), sway = sin((t * Math.PI) / B), sl = sin((t * Math.PI) / B - 0.7);
      f.body = { x: sway * 9, y: 3 - d * 29, pitch: sway * 0.05, roll: sway * 0.02, sq: 0.035 - d * 0.085 };
      f.neck = [0.05 - late * 0.12 + sl * 0.05, sl * 0.1, 0.09 - late * 0.17]; f.head = [late * 0.13 - sl * 0.07, -0.34 + sl * 0.1, sl * 0.07];
      f.tail = -0.12 + sl * 0.24; f.ears = [late * 0.3 - 0.1, late * 0.3 - 0.1]; f.cap = (1 - late) * 4;
      const g = t % 7; if (g > 4.6 && g < 6.2) f.face.look = [-0.7, 0.05];           // a sly sideways glance
      const bar = t % (B * 12), tap = bar > B * 8 ? wave(t, B) : 0;                  // and a big floppy toe tap
      f.legs[0].r = tap * 0.75; f.legs[0].y = tap * 26; f.legs[0].x += tap * 14;
      break;
    }
    case "gallop": {
      const u = (t / 0.8) % 1, v = u * 2, fall = cos((v - 0.94) * TAU), g = (u - 0.3) * TAU, y = loop(RUN.body, v), high = max(0, y) / 108;
      f.body = { x: 8 * sin(g), y, pitch: -0.12 * cos(u * TAU), roll: 0, sq: 0.075 * cos((v - 0.98) * TAU) - 0.02 };
      f.bend = -0.17 * cos(g);
      f.neck = [-0.4 + 0.2 * fall, 0, 0.12 + 0.2 * fall]; f.head = [0.26 - 0.15 * fall, -0.3, 0];
      const foot = (off: number, x: number, z: number) => {
        const w = u + off, toe = loop(RUN.toe, w);
        return leg(x + loop(RUN.x, w), max(0, y + loop(RUN.lift, w)), z, toe, 8, 1, 0.12 + 0.12 * toe);
      };
      f.legs = [foot(0, 82, 30), foot(-0.035, 98, -30), foot(0.5, -112, 32), foot(0.465, -96, -32)];
      f.tail = -0.25 - 0.5 * cos((v - 0.75) * TAU); f.ears = [0.2 - 0.5 * fall, 0.2 - 0.5 * fall]; f.cap = max(0, fall) * 13;
      f.face.jaw = 0.13 - 0.13 * fall; f.face.look = [0.2, 0];
      f.shadow = [-12 + 90 * cos(u * TAU), 1 - 0.5 * high, 1 - 0.45 * high]; f.view = [-8, 282, 720, 640];
      break;
    }
    case "win": {
      // Crouch, spring, hang, splat. Front legs flail like noodles the whole time.
      const T = 0.84, u = (t / T) % 1, up = u > 0.3 && u < 0.8 ? sin(((u - 0.3) / 0.5) * Math.PI) : 0, crouch = u < 0.3 ? sin((u / 0.3) * Math.PI) : u > 0.8 ? 0.45 * sin(((u - 0.8) / 0.2) * Math.PI) : 0;
      const w = t * TAU / T, late = cos((u - 0.42) * TAU), hop = up * 58;
      f.body = { x: -26, y: 40 + hop + up * 14 - crouch * 44, pitch: 0.8 + up * 0.08 - crouch * 0.05, roll: 0.04 * sin(w / 2), sq: up * 0.06 - crouch * 0.1 };
      f.neck = [-0.52 + late * 0.06, -0.1, 0.3 + late * 0.1]; f.head = [0.05 - late * 0.12, -0.5, 0.1 * sin(w / 2)];
      const flail = (a: number, x: number, h: number, z: number) => leg(x + 12 * cos(w * 2 + a), h + hop - crouch * 34 + 38 * sin(w * 2 + a), z, 0.1 + 0.8 * sin(w * 2 + a - 0.9), 18, 1, 0.7, 0.9);
      f.legs = [flail(0, 208, 270, 52), flail(Math.PI, 182, 250, -40), leg(-62, hop, 38, -up * 0.7, -26), leg(-14, hop, -34, -up * 0.5, -26)];
      f.tail = -0.5 - 0.25 * late; f.face = { ...GRIN, jaw: 0.18 + max(0, late) * 0.2, happy: 1 }; f.ears = [-0.3 * late, -0.3 * late]; f.cap = max(0, cos((u - 0.62) * TAU)) * 20;
      f.shadow = [-36, 0.72 - up * 0.2, 1 - up * 0.35]; f.view = [-40, 350, 640, 720];
      break;
    }
    case "laugh": {
      // Helpless: the whole body heaves, the neck pumps, and he stamps a front hoof.
      const T = 0.3, h = wave(t, T), late = wave(t, T, -0.2), roll = sin((t * TAU) / 1.2), stamp = wave(t, T * 2);
      f.body = { x: roll * 12, y: -8 - h * 24, pitch: 0.06 + roll * 0.05, roll: roll * 0.03, sq: 0.03 - h * 0.075 };
      f.neck = [0.2 + roll * 0.14 - late * 0.06, 0, 0.1 - late * 0.16]; f.head = [0.16 + roll * 0.08 + late * 0.14, -0.36, roll * 0.08];
      f.legs[0] = leg(84 + stamp * 22, stamp * 46, 34, stamp * 0.5, 16);
      f.face = { ...GRIN, jaw: 0.3 + late * 0.24, happy: 1 }; f.tail = -0.3 + 0.28 * sin((t * TAU) / 1.2 + 1); f.cap = 2 + (1 - late) * 9; f.ears = [0.3 * late, 0.3 * late];
      break;
    }
    case "sleep": {
      const b = sin((t * TAU) / 3.8), late = sin((t * TAU) / 3.8 - 0.6);
      f.body = { x: 0, y: -146 + b * 5, pitch: b * 0.012, roll: 0, sq: b * 0.055 - 0.02 };
      f.neck = [-0.78 + late * 0.045, 0, -0.06 + late * 0.05]; f.head = [0.44 - late * 0.06, -0.4, 0.1 + late * 0.03];
      // folded under the chest like a real resting horse, never crossed in front of the face
      f.legs = [leg(66, 0, 50, -1.45, 0, 1.25, 1.35, 0), leg(74, 0, -48, -1.45, 0, 1.25, 1.35, 0), leg(-26, 0, 62, 0.1, 6, 0.9, 1.3, 0), leg(-22, 0, -60, 0.1, 6, 0.9, 1.3, 0)];
      f.tail = 0.12 + late * 0.08; f.ears = [0.35 + late * 0.16, 0.35 + late * 0.1]; f.face = { ...GRIN, shut: 1, lid: 0.3, low: 0.46 }; f.cap = 1.5 + late * 1.5;
      f.shadow = [16, 1.25, 1]; f.view = [20, 186, 500, 460]; f.prop = 1;
      break;
    }
    case "lost": {
      // A proper rubberneck: he cranes out long to each side, and sinks as he swings between.
      const w = (t * TAU) / 3, q = sin(w), e = q * (1.5 - 0.5 * q * q), far = e * e, dip = 1 - far, bob = sin(t * 8.4);
      f.body = { x: e * 14, y: -dip * 30 + bob * 2, pitch: e * 0.03, roll: e * 0.04, sq: far * 0.03 - dip * 0.05 };
      f.neck = [-0.04 - far * 0.08, e * 0.42, 0.02 + far * 0.26]; f.head = [-0.05 + dip * 0.12, -0.62 + e * 0.4, 0.26 * e];
      f.face = { ...GRIN, shut: 1, frown: 1, lid: 0.86, tilt: 0.24, pupil: 0.82, wide: 0.5, look: [-e * 0.4, 0.3] };
      f.ears = [0.3 * dip + 0.5 * max(0, e), 0.3 * dip + 0.5 * max(0, -e)]; f.tail = -0.25 * e; f.legs[0].x = 88; f.legs[1].x = 92; f.prop = 2; f.view = [4, 290, 500, 650];
    }
  }
  return f;
}

type Rest = { n: string; p: [number, number, number]; parent: number };
const V = () => new Vector3();
const UPZ = new Vector3(0, 0, 1);

/** A damped spring, used for everything that trails: mane, tail, ears, pompom. */
class Spring { x = 0; v = 0; constructor(private set = true) {} to(target: number, dt: number, k = 90, c = 9) { if (!this.set) { this.set = true; this.x = target; } const n = Math.max(1, Math.ceil(dt / 0.012)); for (let i = 0; i < n; i++) { const h = dt / n; this.v += ((target - this.x) * k - this.v * c) * h; this.x += this.v * h; } return this.x; } }

export class Rig {
  private by: Record<string, Bone> = {}; private rest: Record<string, Rest> = {};
  private restLocal: Record<string, Vector3> = {};
  private maneS = [0, 1, 2, 3].map(() => new Spring()); private tailS = [0, 1, 2, 3, 4, 5].map(() => new Spring()); private earS = [new Spring(), new Spring()]; private pomS = new Spring();
  // the neck whips: each joint follows the one below a little later, and overshoots
  private neckS = [0, 1, 2, 3, 4].map(() => new Spring(false)); private boing = new Spring(); private sag = LEGS.map(() => [new Spring(false), new Spring(false)]);
  private prev = new Vector2(); private vel = new Vector2(); private prevHead = 0; private clock = 0; private nextBlink = 2.2;
  blink = 0;

  constructor(bones: Bone[], rest: Rest[]) { bones.forEach((b, i) => { this.by[b.name] = b; this.rest[b.name] = rest[i]; this.restLocal[b.name] = b.position.clone(); }); }
  /** Jolt him like jelly, for a pose change or a tap. */
  kick(v = 1.5) { this.boing.v -= v; }
  get(n: string) { return this.by[n]; }

  static mix(a: Frame, b: Frame, k: number): Frame {
    const go = (x: unknown, y: unknown): unknown => typeof x === "number" ? x + ((y as number) - x) * k
      : Array.isArray(x) ? x.map((v, i) => go(v, (y as unknown[])[i]))
      : Object.fromEntries(Object.entries(x as object).map(([q, v]) => [q, go(v, (y as Record<string, unknown>)[q])]));
    return go(a, b) as Frame;
  }

  apply(f: Frame, dt: number, look: Vector2) {
    const b = this.by, L = this.restLocal; this.clock += dt;
    // blink now and then
    if (this.clock > this.nextBlink) { const q = (this.clock - this.nextBlink) / 0.16; this.blink = q < 1 ? sin(q * Math.PI) : 0; if (q >= 1) this.nextBlink = this.clock + 1.8 + ((this.clock * 7.13) % 3.2); }
    const sq = f.body.sq + Math.max(-0.12, Math.min(0.12, this.boing.to(0, dt, 260, 8)));
    b.hips.position.set(L.hips.x * (1 - sq) + f.body.x, L.hips.y + f.body.y, 0);
    // pitch about the middle of the back rather than the hips
    const px = -L.hips.x * (1 - sq); b.hips.position.x += px * (1 - cos(f.body.pitch)); b.hips.position.y -= px * sin(f.body.pitch);
    b.hips.rotation.set(f.body.roll, 0, f.body.pitch - f.bend * 0.5);
    b.hips.scale.set(1 - sq, 1 + sq, 1 + sq * 0.6);
    b.spine.rotation.z = f.bend * 0.5; b.chest.rotation.z = f.bend * 0.5;
    const N = this.neckS, n0 = f.neck[0], long = 1 + Math.max(-0.16, N[4].to(f.neck[2], dt, 420, 17)), thin = Math.min(1.06, long ** -0.4);
    b.neck1.rotation.set(0, f.neck[1] * 0.3, N[0].to(n0, dt, 700, 34) * 0.45); b.neck2.rotation.set(0, f.neck[1] * 0.35, N[1].to(n0, dt, 480, 24) * 0.3); b.neck3.rotation.set(0, f.neck[1] * 0.35, N[2].to(n0, dt, 340, 18) * 0.25);
    b.neck2.scale.set(thin, long, thin); b.head.scale.set(1 / thin, 1 / long, 1 / thin);
    b.head.rotation.set(f.head[2], f.head[1] - look.x * 0.35, N[3].to(f.head[0], dt, 420, 19) + look.y * 0.18, "YZX");
    b.jaw.rotation.z = -f.face.jaw;
    b.goggles.position.set(L.goggles.x - f.gog * 8, L.goggles.y + f.gog * 34, 0); b.goggles.rotation.z = f.gog * 0.32;
    b.cap.position.set(L.cap.x - f.cap * 0.2, L.cap.y + f.cap, 0); b.cap.rotation.z = f.cap * 0.006;

    // trailing parts follow the body's motion a beat late
    const cx = f.body.x, cy = f.body.y + f.head[0] * 30 + f.neck[0] * 40, idt = 1 / Math.max(dt, 0.004);
    this.vel.lerp(new Vector2((cx - this.prev.x) * idt, (cy - this.prev.y) * idt), 0.5); this.prev.set(cx, cy);
    const drag = Math.max(-0.5, Math.min(0.5, -this.vel.y * 0.0011)), ha = f.head[0] + f.neck[0];
    this.maneS.forEach((s, i) => { b["mane" + i].rotation.z = s.to(i ? drag * 0.75 + f.tail * 0.18 : -ha * 0.55 + drag * 0.3, dt, 110 - i * 14, 9); });
    this.tailS.forEach((s, i) => { b["tail" + i].rotation.z = s.to(i ? drag * 0.24 + f.tail * 0.5 : drag * 0.35 + f.tail, dt, 95 - i * 9, 8); });
    b.earL.rotation.z = this.earS[0].to(f.ears[0] - drag * 0.9, dt, 190, 11); b.earR.rotation.z = this.earS[1].to(f.ears[1] - drag * 0.9, dt, 190, 11);
    b.pom.rotation.z = this.pomS.to(-drag * 1.6, dt, 240, 7);

    b.root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(b.root.matrixWorld).invert();
    LEGS.forEach((n, i) => this.leg(n, f.legs[i], i < 2 ? "chest" : "hips", inv, this.sag[i], dt));
  }

  /** Lay one hose along a curve from hip to hoof: no knees, and it keeps its length, so slack has to bow out somewhere. */
  private leg(n: string, g: Leg, parent: string, inv: Matrix4, sag: Spring[], dt: number) {
    const r = this.rest, m = new Matrix4().multiplyMatrices(inv, this.by[parent].matrixWorld);
    const pp = r[parent].p, q0 = r[n + 0].p;
    const a = new Vector3(q0[0] - pp[0], q0[1] - pp[1], q0[2] - pp[2]).applyMatrix4(m);
    const down = new Vector3(sin(g.dir), -cos(g.dir), 0).transformDirection(m);
    const c = cos(g.r), s = sin(g.r), up = new Vector3(-s, c, 0);
    const d = new Vector3(g.x, g.y + 27 * Math.abs(s), g.z).addScaledVector(up, 40); // ankle sits 40 above the sole; a tipped boot stands on its rim
    const len = a.distanceTo(d), k = Math.max(len, 95) * 0.42 * g.k;
    const p1 = a.clone().addScaledVector(down, k), p2 = d.clone().addScaledVector(up, k);
    const chord = d.clone().sub(a).normalize(), side = new Vector3(-chord.y, chord.x, 0);
    p1.addScaledVector(side, g.bow * 1.3); p2.addScaledVector(side, -g.bow * 0.7);
    // the middle of the hose has weight: it swings late behind hip and hoof
    const mx = (a.x + d.x) / 2, my = (a.y + d.y) / 2, lag = (v: number) => Math.max(-26, Math.min(26, v)) * Math.min(1, g.len);
    const wx = lag(sag[0].to(mx, dt, 520, 20) - mx), wy = lag(sag[1].to(my, dt, 520, 20) - my) * 0.5;
    p1.x += wx; p2.x += wx; p1.y += wy; p2.y += wy;
    const P = (t: number, o: Vector3) => { const u = 1 - t; return o.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(p1, 3 * u * u * t).addScaledVector(p2, 3 * u * t * t).addScaledVector(d, t * t * t); };
    const natural = (q0[1] - 40) * g.len, sz = Math.sign(g.bow || 1), o = V(), pr = V();
    const long = () => { let n = 0; pr.copy(a); for (let i = 1; i <= 12; i++) { P(i / 12, o); n += o.distanceTo(pr); pr.copy(o); } return n; };
    if (g.len > 0 && long() < natural) {
      let lo = 0, hi = natural; const b1 = p1.clone(), b2 = p2.clone();
      for (let i = 0; i < 9; i++) { const h = (lo + hi) / 2; p1.copy(b1).addScaledVector(side, h * sz * 0.85); p2.copy(b2).addScaledVector(side, h * sz * 1.08); if (long() < natural) lo = h; else hi = h; }
    }
    // even spacing along the curve keeps the hose from thinning
    const S = 24, pts: Vector3[] = [], cum = [0]; for (let i = 0; i <= S; i++) { pts.push(P(i / S, V())); if (i) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1])); }
    const at = (w: number) => { let i = 1; while (i < S && cum[i] < w) i++; return V().lerpVectors(pts[i - 1], pts[i], (w - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])); };
    const T = cum[S], pull = Math.max(0.8, Math.min(1.05, (natural / T || 1) ** 0.6)); const X = V(), Y = V(), Z = V(), M = new Matrix4();
    for (let i = 0; i <= NS; i++) {
      const w = (i / NS) * T, p = at(w), e = T * 0.03;
      Y.copy(at(Math.max(0, w - e))).sub(at(Math.min(T, w + e))).normalize();
      X.crossVectors(Y, UPZ).normalize(); Z.crossVectors(X, Y);
      const o = this.by[n + i]; M.makeBasis(X, Y, Z); o.quaternion.setFromRotationMatrix(M); o.position.copy(p);
      const thin = g.len > 0 ? 1 + (pull - 1) * sin((i / NS) * Math.PI) : 1; o.scale.set(thin, 1, thin);
    }
    const h = this.by[n + "hoof"]; h.position.copy(d); h.quaternion.copy(new Quaternion().setFromAxisAngle(UPZ, g.r));
  }
}
