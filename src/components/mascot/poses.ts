// Every pose is a function of time that returns plain numbers; the rig turns them into bones.
// Units are the master sheet's pixels: the horse stands about 510 tall, faces +x, ground is y = 0.
import { Bone, Matrix4, Quaternion, Vector2, Vector3 } from "three";

export type PoseName = "idle" | "gallop" | "win" | "sleep" | "lost" | "laugh";
export const LEGS = ["fl", "fr", "hl", "hr"] as const;
export const NS = 8;
export type Leg = { x: number; y: number; z: number; /** hoof pitch, toe up is + */ r: number; /** sideways bow of the hose */ bow: number; /** how far the hip and ankle ends hold their direction */ k: number; /** which way the hose leaves the body: 0 down, + forward */ dir: number };
export type Face = { shut: number; frown: number; jaw: number; lid: number; low: number; tilt: number; happy: number; pupil: number; wide: number; look: [number, number] };
export type Frame = {
  body: { x: number; y: number; pitch: number; roll: number; sq: number };
  bend: number; neck: [number, number, number]; head: [number, number, number];
  legs: Leg[]; tail: number; ears: [number, number]; gog: number; cap: number;
  face: Face; shadow: [number, number, number]; view: [number, number, number, number]; turn: number; /** 1 floats Zs, 2 floats a question mark */ prop: number;
};
const TAU = Math.PI * 2, { sin, cos, max } = Math;

const GRIN: Face = { shut: 0, frown: 0, jaw: 0, lid: 0.5, low: 0, tilt: 0, happy: 0, pupil: 1, wide: 0, look: [0.1, 0] };
const leg = (x: number, y: number, z: number, r = 0, bow = 0, k = 1, dir = 0): Leg => ({ x, y, z, r, bow, k, dir });
const stand = () => [leg(72, 0, 34, 0, 10), leg(106, 0, -32, 0, 10), leg(-124, 0, 36, 0, -15), leg(-80, 0, -32, 0, -15)];
const base = (): Frame => ({
  body: { x: 0, y: 0, pitch: 0, roll: 0, sq: 0 }, bend: 0, neck: [0, 0, 0], head: [0, -0.34, 0], legs: stand(), tail: 0, ears: [0, 0], gog: 0, cap: 0,
  face: { ...GRIN }, shadow: [-8, 1, 1], view: [-8, 262, 470, 590], turn: 0, prop: 0,
});
/** 0 to 1 and back, eased, once per period. */
const wave = (t: number, period: number, phase = 0) => 0.5 - 0.5 * cos((t / period + phase) * TAU);

export function poseAt(p: PoseName, t: number): Frame {
  const f = base();
  switch (p) {
    case "idle": {
      const b = sin((t * TAU) / 2.4), nod = sin((t * TAU) / 4.8);
      f.body.y = b * 3 - 3; f.body.sq = b * 0.016; f.neck = [b * 0.03, nod * 0.08, 0]; f.head = [-b * 0.045, -0.34 + nod * 0.1, nod * 0.04];
      f.tail = sin(t * 1.9) * 0.2; f.ears = [max(0, sin(t * 1.3) - 0.93) * 5, max(0, sin(t * 1.3 + 2) - 0.93) * 5];
      const g = t % 7; if (g > 4.6 && g < 6.2) f.face.look = [-0.7, 0.05];           // a sly sideways glance
      const tap = max(0, sin(t * 7.2)) * (t % 9.6 > 7.4 ? 1 : 0);                    // impatient hoof
      f.legs[0].r = tap * 0.45; f.legs[0].y = tap * 13;
      break;
    }
    case "gallop": {
      // Gather, reach, fly, land. The brief's four keys as one continuous cycle.
      const T = 0.56, u = (t / T) % 1, c = cos(u * TAU), s = sin(u * TAU), fly = (0.5 - 0.5 * c) ** 1.5;
      f.body = { x: 0, y: -26 + fly * 62, pitch: s * 0.13, roll: 0, sq: 0.1 * c };
      f.bend = -0.16 * c;
      f.neck = [-0.5 - 0.14 * s + 0.12 * c, 0, -0.04 * c]; f.head = [0.36 + 0.12 * s, -0.3, 0];
      const foot = (off: number, front: boolean, z: number) => {
        const w = (u + off) * TAU, cc = cos(w), ss = sin(w), out = 0.5 - 0.5 * cc, air = max(0, front ? ss : -ss);
        const y = max(0, out ** 2 * 84 + air * 74 - 4);
        return front
          ? leg(88 - 134 * cc, y, z, -0.75 + out * 1.25 - air * 0.85, 12 + air * 26, 1, 0.1 + out * 0.5)
          : leg(-108 + 146 * cc, y + out ** 3 * 26, z, 0.25 - out * 1.75 + air * 0.1, -14 - air * 16, 1, -0.1 - out * 0.7);
      };
      f.legs = [foot(0, true, 30), foot(-0.11, true, -30), foot(0.06, false, 32), foot(-0.05, false, -32)];
      f.tail = -0.42 + 0.12 * s; f.ears = [0.35, 0.35]; f.face.look = [0.2, 0]; f.cap = fly * 5;
      f.shadow = [0, 1.16 - 0.42 * fly, 1 - 0.35 * fly]; f.view = [6, 250, 650, 560];
      break;
    }
    case "win": {
      const h = wave(t, 0.62), w = sin(t * 10);
      f.body = { x: -26, y: 34 + h * 12, pitch: 0.8 + h * 0.06, roll: 0, sq: -0.03 + h * 0.05 };
      f.neck = [-0.5 - h * 0.05, -0.1, 0.3]; f.head = [0.02 + h * 0.1, -0.5, 0.05 * w];
      f.legs = [leg(150, 306 + w * 30, 44, 0.35 + w * 0.5, 20, 1, 0.35), leg(118, 238 + h * 10, -34, -0.5, 24, 1, 0.3), leg(-62, 0, 38, 0, -26), leg(-14, 0, -34, 0, -26)];
      f.tail = -0.12 + 0.09 * w; f.face = { ...GRIN, jaw: 0.2 + h * 0.12, happy: 1 }; f.ears = [0.1 * w, -0.1 * w]; f.cap = h * 9;
      f.shadow = [-36, 0.72, 1]; f.view = [-6, 318, 440, 650];
      break;
    }
    case "laugh": {
      const q = sin(t * 21), h = wave(t, 1.5);
      f.body = { x: 0, y: -5 + q * 3, pitch: 0.03 + h * 0.03, roll: 0, sq: -0.01 + q * 0.012 };
      f.neck = [0.14 + h * 0.08 + q * 0.012, 0, 0]; f.head = [0.12 + h * 0.1 + q * 0.03, -0.36, 0];
      f.face = { ...GRIN, jaw: 0.4 + q * 0.07, happy: 1 }; f.tail = 0.25 * sin(t * 5); f.cap = 2 + q * 2; f.ears = [0.25, 0.25];
      break;
    }
    case "sleep": {
      const b = sin((t * TAU) / 3.8);
      f.body = { x: 0, y: -146 + b * 2.5, pitch: 0, roll: 0, sq: b * 0.022 - 0.03 };
      f.neck = [-0.78 + b * 0.02, 0, -0.06]; f.head = [0.44 - b * 0.02, -0.4, 0.1];
      // folded under the chest like a real resting horse, never crossed in front of the face
      f.legs = [leg(66, 0, 50, -1.45, 0, 1.25, 1.35), leg(74, 0, -48, -1.45, 0, 1.25, 1.35), leg(-26, 0, 62, 0.1, 6, 0.9, 1.3), leg(-22, 0, -60, 0.1, 6, 0.9, 1.3)];
      f.tail = 0.12 + b * 0.02; f.ears = [0.35 + b * 0.05, 0.35]; f.face = { ...GRIN, shut: 1, lid: 0.3, low: 0.46 };
      f.shadow = [16, 1.25, 1]; f.view = [20, 168, 500, 420]; f.prop = 1;
      break;
    }
    case "lost": {
      const q = sin((t * TAU) / 3.4), e = q * (1.5 - 0.5 * q * q);                    // holds at each side, then swings
      f.neck = [-0.04, e * 0.4, 0.04]; f.head = [-0.05, -0.5 + e * 0.45, 0.2 * e]; f.body.roll = e * 0.02;
      f.face = { ...GRIN, shut: 1, frown: 1, lid: 0.86, tilt: 0.24, pupil: 0.82, wide: 0.5, look: [-e * 0.35, 0.3] };
      f.ears = [0.5 * max(0, e), 0.5 * max(0, -e)]; f.tail = 0.1 * q; f.legs[0].x = 88; f.legs[1].x = 92; f.prop = 2; f.view = [4, 276, 480, 620];
    }
  }
  return f;
}

type Rest = { n: string; p: [number, number, number]; parent: number };
const V = () => new Vector3();
const UPZ = new Vector3(0, 0, 1);

/** A damped spring, used for everything that trails: mane, tail, ears, pompom. */
class Spring { x = 0; v = 0; to(target: number, dt: number, k = 90, c = 9) { const n = Math.max(1, Math.ceil(dt / 0.012)); for (let i = 0; i < n; i++) { const h = dt / n; this.v += ((target - this.x) * k - this.v * c) * h; this.x += this.v * h; } return this.x; } }

export class Rig {
  private by: Record<string, Bone> = {}; private rest: Record<string, Rest> = {};
  private restLocal: Record<string, Vector3> = {};
  private maneS = [0, 1, 2, 3].map(() => new Spring()); private tailS = [0, 1, 2, 3, 4, 5].map(() => new Spring()); private earS = [new Spring(), new Spring()]; private pomS = new Spring();
  private prev = new Vector2(); private vel = new Vector2(); private prevHead = 0; private clock = 0; private nextBlink = 2.2;
  blink = 0;

  constructor(bones: Bone[], rest: Rest[]) { bones.forEach((b, i) => { this.by[b.name] = b; this.rest[b.name] = rest[i]; this.restLocal[b.name] = b.position.clone(); }); }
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
    const sq = f.body.sq;
    b.hips.position.set(L.hips.x * (1 - sq) + f.body.x, L.hips.y + f.body.y, 0);
    // pitch about the middle of the back rather than the hips
    const px = -L.hips.x * (1 - sq); b.hips.position.x += px * (1 - cos(f.body.pitch)); b.hips.position.y -= px * sin(f.body.pitch);
    b.hips.rotation.set(f.body.roll, 0, f.body.pitch - f.bend * 0.5);
    b.hips.scale.set(1 - sq, 1 + sq, 1 + sq * 0.6);
    b.spine.rotation.z = f.bend * 0.5; b.chest.rotation.z = f.bend * 0.5;
    b.neck1.rotation.set(0, f.neck[1] * 0.3, f.neck[0] * 0.45); b.neck2.rotation.set(0, f.neck[1] * 0.35, f.neck[0] * 0.3); b.neck3.rotation.set(0, f.neck[1] * 0.35, f.neck[0] * 0.25);
    b.neck2.scale.y = 1 + f.neck[2];
    b.head.scale.y = 1 / (1 + f.neck[2]);
    b.head.rotation.set(f.head[2], f.head[1] - look.x * 0.35, f.head[0] + look.y * 0.18, "YZX");
    b.jaw.rotation.z = -f.face.jaw;
    b.goggles.position.set(L.goggles.x - f.gog * 8, L.goggles.y + f.gog * 34, 0); b.goggles.rotation.z = f.gog * 0.32;
    b.cap.position.set(L.cap.x - f.cap * 0.2, L.cap.y + f.cap, 0); b.cap.rotation.z = f.cap * 0.006;

    // trailing parts follow the body's motion a beat late
    const cx = f.body.x, cy = f.body.y + f.head[0] * 30 + f.neck[0] * 40, idt = 1 / Math.max(dt, 0.004);
    this.vel.lerp(new Vector2((cx - this.prev.x) * idt, (cy - this.prev.y) * idt), 0.5); this.prev.set(cx, cy);
    const drag = Math.max(-0.5, Math.min(0.5, -this.vel.y * 0.0011)), ha = f.head[0] + f.neck[0];
    this.maneS.forEach((s, i) => { b["mane" + i].rotation.z = s.to(i ? drag * 0.75 + f.tail * 0.18 : -ha * 0.55 + drag * 0.3, dt, 110 - i * 14, 9); });
    this.tailS.forEach((s, i) => { b["tail" + i].rotation.z = s.to(i ? drag * 0.42 + f.tail * 0.5 : drag * 0.5 + f.tail, dt, 95 - i * 9, 8); });
    b.earL.rotation.z = this.earS[0].to(f.ears[0] - drag * 0.9, dt, 190, 11); b.earR.rotation.z = this.earS[1].to(f.ears[1] - drag * 0.9, dt, 190, 11);
    b.pom.rotation.z = this.pomS.to(-drag * 1.6, dt, 240, 7);

    b.root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(b.root.matrixWorld).invert();
    LEGS.forEach((n, i) => this.leg(n, f.legs[i], i < 2 ? "chest" : "hips", inv));
  }

  /** Lay one hose along a curve from hip to hoof: even width, no knees. */
  private leg(n: string, g: Leg, parent: string, inv: Matrix4) {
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
    const P = (t: number, o: Vector3) => { const u = 1 - t; return o.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(p1, 3 * u * u * t).addScaledVector(p2, 3 * u * t * t).addScaledVector(d, t * t * t); };
    // even spacing along the curve keeps the hose from thinning
    const S = 24, pts: Vector3[] = [], cum = [0]; for (let i = 0; i <= S; i++) { pts.push(P(i / S, V())); if (i) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1])); }
    const at = (w: number) => { let i = 1; while (i < S && cum[i] < w) i++; return V().lerpVectors(pts[i - 1], pts[i], (w - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])); };
    const T = cum[S]; const X = V(), Y = V(), Z = V(), M = new Matrix4();
    for (let i = 0; i <= NS; i++) {
      const w = (i / NS) * T, p = at(w), e = T * 0.03;
      Y.copy(at(Math.max(0, w - e))).sub(at(Math.min(T, w + e))).normalize();
      X.crossVectors(Y, UPZ).normalize(); Z.crossVectors(X, Y);
      const o = this.by[n + i]; M.makeBasis(X, Y, Z); o.quaternion.setFromRotationMatrix(M); o.position.copy(p);
    }
    const h = this.by[n + "hoof"]; h.position.copy(d); h.quaternion.copy(new Quaternion().setFromAxisAngle(UPZ, g.r));
  }
}
