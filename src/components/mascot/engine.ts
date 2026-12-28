// The mascot's stage: loads the baked horse, poses it every frame, draws it. No React in here.
import {
  BackSide, Bone, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, ExtrudeGeometry, Group, Matrix4, Mesh, MeshBasicMaterial,
  PerspectiveCamera, Scene, ShaderMaterial, Shape, Skeleton, SkinnedMesh, Sphere, SphereGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { eyeFrag, eyeVert, horseFrag, horseVert } from "./shaders";
import { Rig, type Frame, type PoseName, poseAt } from "./poses";

type Attr = { off: number; bytes: number; count: number; stride: number; size: number; type: string };
type Head = {
  bones: { n: string; p: [number, number, number]; parent: number }[];
  attrs: Record<string, Attr>;
  eye: { x: number; y: number; z: number; yaw: number; rx: number; ry: number };
};
const ARR = { Int16Array, Int8Array, Uint8Array, Uint16Array, Uint32Array } as const;
const INK = new Color("#0b1f1a");

function parse(buf: ArrayBuffer) {
  const n = new DataView(buf).getUint32(0, true);
  const head: Head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const get = (k: string) => { const a = head.attrs[k]; const raw = new Uint8Array(a.count * a.stride); MeshoptDecoder.decodeGltfBuffer(raw, a.count, a.stride, new Uint8Array(buf, 4 + n + a.off, a.bytes), k === "index" ? "TRIANGLES" : "ATTRIBUTES"); return new ARR[a.type as keyof typeof ARR](raw.buffer); };
  const g = new BufferGeometry();
  const packed = get("position"), n3 = packed.length / 4, pos = new Float32Array(n3 * 3);
  for (let i = 0; i < n3; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = packed[i * 4 + k] / 60;
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("normal", new BufferAttribute(get("normal"), 4, true));
  g.setAttribute("aColor", new BufferAttribute(get("color"), 4, true));
  g.setAttribute("ext", new BufferAttribute(get("ext"), 4));
  g.setAttribute("shut", new BufferAttribute(Float32Array.from(get("shut"), (v) => v / 8), 4));
  g.setAttribute("skinIndex", new BufferAttribute(get("skinIndex"), 4));
  g.setAttribute("skinWeight", new BufferAttribute(get("skinWeight"), 4, true));
  g.setIndex(new BufferAttribute(get("index"), 1));
  g.boundingSphere = new Sphere(new Vector3(0, 250, 0), 600);
  return { head, g };
}

export type MascotOptions = { pose: PoseName; yaw?: number };

// Every mascot on the page shares one WebGL context and one copy of the mesh, then copies its frame to its own
// 2D canvas. Browsers cap live WebGL contexts, so one per slot would start killing canvases on busy lists.
let shared: { gl: WebGLRenderer; lost: boolean } | null = null;
function renderer() {
  if (!shared) {
    const gl = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    gl.setClearColor(0, 0); gl.setPixelRatio(1);
    const s: { gl: WebGLRenderer; lost: boolean } = { gl, lost: false }; shared = s;
    gl.domElement.addEventListener("webglcontextlost", () => { s.lost = true; });
    gl.domElement.addEventListener("webglcontextrestored", () => { s.lost = false; });
  }
  return shared;
}
let horse: { buf: ArrayBuffer; out: ReturnType<typeof parse> } | null = null;
const sharedHorse = (buf: ArrayBuffer) => (horse?.buf === buf ? horse : (horse = { buf, out: parse(buf) })).out;

export class MascotStage {
  private ctx: CanvasRenderingContext2D;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(20, 1, 10, 6000);
  private rig!: Rig;
  private u = {
    uShut: { value: 0 }, uFrown: { value: 0 }, uHull: { value: 1.6 }, uPx: { value: 0 },
    uLight: { value: new Vector3(0.42, 0.72, 0.62).normalize() }, uInk: { value: INK }, uDots: { value: new Vector3() },
  };
  /** Printed-dot shading. Off gives plain toon shading. */
  halftone = true;
  private eyes: ShaderMaterial[] = [];
  private shadow!: Mesh;
  private turn = new Group(); private zs: Group[] = []; private huh = new Group();
  private from: PoseName; private to: PoseName; private blend = 1;
  private t = 0; private poseT = 0; private fromT = 0; private last = 0; private raf = 0;
  yaw: number; look = new Vector2(); private lookNow = new Vector2();
  private size = new Vector2(1, 1); private dpr = 1;

  constructor(private canvas: HTMLCanvasElement, data: ArrayBuffer, opt: MascotOptions) {
    this.ctx = canvas.getContext("2d")!; renderer();
    this.from = this.to = opt.pose; this.yaw = opt.yaw ?? -0.42;
    this.build(data);
  }

  private build(data: ArrayBuffer) {
    const { head, g } = sharedHorse(data);
    const bones = head.bones.map((b) => { const o = new Bone(); o.name = b.n; return o; });
    head.bones.forEach((b, i) => {
      const pa = b.parent < 0 ? [0, 0, 0] : head.bones[b.parent].p;
      bones[i].position.set(b.p[0] - pa[0], b.p[1] - pa[1], b.p[2] - pa[2]);
      if (b.parent >= 0) bones[b.parent].add(bones[i]);
    });
    bones[0].updateMatrixWorld(true);
    const skel = new Skeleton(bones);
    const mat = new ShaderMaterial({ vertexShader: horseVert, fragmentShader: horseFrag, uniforms: this.u });
    const ink = new ShaderMaterial({ vertexShader: horseVert, fragmentShader: horseFrag, uniforms: this.u, defines: { HULL: 1 }, side: BackSide });
    // a thin cream edge behind everything, so the dark mane and hooves still read on the app's dark green panels
    const rim = new ShaderMaterial({ vertexShader: horseVert, fragmentShader: horseFrag, uniforms: { ...this.u, uInk: { value: new Color("#f5e8df") } }, defines: { HULL: 1, RIM: 1 }, side: BackSide, depthWrite: false });
    this.turn.add(bones[0]);
    for (const m of [rim, mat, ink]) { const s = new SkinnedMesh(g, m); s.renderOrder = m === rim ? -1 : 0; s.frustumCulled = false; s.bind(skel, new Matrix4()); this.turn.add(s); }
    this.rig = new Rig(bones, head.bones);

    const e = head.eye, disc = new CircleGeometry(1, 48);
    { // gentle dome, so the drawn eye sits in the lens like glass
      const p = disc.getAttribute("position");
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x * e.rx, y * e.ry, (1 - x * x - y * y) * 1.6); }
    }
    const gog = this.rig.get("goggles"), gp = head.bones.find((b) => b.n === "goggles")!.p;
    for (const s of [1, -1]) {
      const m = new ShaderMaterial({
        vertexShader: eyeVert, fragmentShader: eyeFrag, uniforms: {
          uR: { value: new Vector2(e.rx, e.ry) }, uLook: { value: new Vector2() }, uLid: { value: 0.5 }, uLow: { value: 0 }, uTilt: { value: 0 },
          uHappy: { value: 0 }, uSide: { value: s }, uPupil: { value: 1 }, uWide: { value: 0 }, uInk: this.u.uInk,
        },
      });
      const o = new Mesh(disc, m); o.position.set(e.x - gp[0], e.y - gp[1], e.z * s - gp[2]);
      o.rotation.y = Math.PI / 2 - s * e.yaw; o.translateZ(-0.5);
      gog.add(o); this.eyes.push(m);
    }
    this.shadow = new Mesh(new CircleGeometry(1, 48), new MeshBasicMaterial({ color: "#0b1f1a", transparent: true, opacity: 0.22, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.renderOrder = -1;
    this.turn.add(this.shadow); this.scene.add(this.turn);
    this.buildProps();
  }

  /** Sleepy Zs and the lost question mark: chunky inked shapes that always face the viewer. */
  private buildProps() {
    const pink = new MeshBasicMaterial({ color: "#f41f8d" }), ink = new MeshBasicMaterial({ color: INK, side: BackSide });
    const inked = (g: BufferGeometry, w: number) => {
      const o = new Group(); o.add(new Mesh(g, pink));
      const h = g.clone(), p = h.getAttribute("position"), n = h.getAttribute("normal");
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * w, p.getY(i) + n.getY(i) * w, p.getZ(i) + n.getZ(i) * w);
      o.add(new Mesh(h, ink)); return o;
    };
    const z = new Shape(); ([[-10, 12], [10, 12], [10, 6], [-1, -6], [10, -6], [10, -12], [-10, -12], [-10, -6], [1, 6], [-10, 6]] as const).forEach(([x, y], i) => i ? z.lineTo(x, y) : z.moveTo(x, y));
    const zg = new ExtrudeGeometry(z, { depth: 5, bevelEnabled: true, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 2 });
    for (let i = 0; i < 3; i++) { const o = new Group(); o.add(new Mesh(zg, pink)); const b = new Mesh(new ExtrudeGeometry(z, { depth: 1, bevelEnabled: true, bevelSize: 4.2, bevelThickness: 1, bevelSegments: 1 }), new MeshBasicMaterial({ color: INK })); b.position.z = -6; o.add(b); this.zs.push(o); this.scene.add(o); }
    const c = new CatmullRomCurve3([[-15, 14], [-9, 26], [5, 28], [15, 18], [11, 5], [1, -4], [0, -14]].map(([x, y]) => new Vector3(x, y, 0)));
    this.huh.add(inked(new TubeGeometry(c, 40, 5.6, 14), 2.6), inked(new SphereGeometry(5.6, 18, 14), 2.6), inked(new SphereGeometry(5.6, 18, 14), 2.6), inked(new SphereGeometry(6.8, 18, 14), 2.6));
    this.huh.children[1].position.set(-15, 14, 0); this.huh.children[2].position.set(0, -14, 0); this.huh.children[3].position.set(0, -31, 0);
    this.scene.add(this.huh);
  }
  private moveProps(f: Frame) {
    const s = f.prop > 0 && f.prop <= 1.001 && this.to === "sleep" ? f.prop : 0, q = this.to === "lost" ? this.blend : 0;
    const h = this.rig.get("cap").getWorldPosition(new Vector3());
    this.zs.forEach((o, i) => { const k = (this.poseT / 3.8 + i / 3) % 1, a = Math.sin(Math.min(1, k * 1.25) * Math.PI); o.visible = s > 0.02 && a > 0.02; o.scale.setScalar(Math.max(0.001, s * a * (0.55 + k * 0.7))); o.position.set(h.x + 34 + k * 46 + Math.sin(k * 7) * 7, h.y + 42 + k * 92, 80); o.rotation.z = Math.sin(k * 6 + i) * 0.22; });
    this.huh.visible = q > 0.02; const b = Math.sin(this.poseT * 3.1); this.huh.position.set(h.x + 92, h.y + 74 + b * 5, 60); this.huh.scale.setScalar(Math.max(0.001, q * (1 + (1 - q) * q * 1.6))); this.huh.rotation.set(0, b * 0.35, b * 0.09 - 0.1);
  }

  setPose(p: PoseName) {
    if (p === this.to) return;
    this.from = this.to; this.fromT = this.poseT; this.to = p; this.poseT = 0; this.blend = 0; this.rig.kick();
  }

  resize(w: number, h: number, dpr: number) {
    this.size.set(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)));
    this.canvas.width = this.size.x; this.canvas.height = this.size.y;
    this.camera.aspect = w / Math.max(1, h); this.dpr = dpr;
  }

  /** Advance by dt seconds and draw. */
  step(dt: number) {
    this.t += dt; this.poseT += dt; this.fromT += dt; this.blend = Math.min(1, this.blend + dt / 0.38);
    const k = this.blend * this.blend * (3 - 2 * this.blend);
    let f: Frame = poseAt(this.to, this.poseT);
    if (k < 1) f = Rig.mix(poseAt(this.from, this.fromT), f, k);
    this.lookNow.lerp(this.look, 1 - Math.exp(-dt * 7));
    this.rig.apply(f, dt, this.lookNow);
    this.u.uShut.value = f.face.shut; this.u.uFrown.value = f.face.frown;
    this.eyes.forEach((m, i) => {
      const u = m.uniforms, s = i ? -1 : 1;
      u.uLid.value = f.face.lid * (1 - this.rig.blink); u.uLow.value = f.face.low; u.uTilt.value = f.face.tilt * s;
      u.uHappy.value = f.face.happy > 0.5 ? 1 : 0; u.uPupil.value = f.face.pupil; u.uWide.value = f.face.wide;
      u.uLook.value.set((-f.face.look[0] - this.lookNow.x) * 1, f.face.look[1] + this.lookNow.y);
    });
    const [sx, sr, so] = f.shadow;
    this.shadow.position.set(sx, 0.5, 0); this.shadow.scale.set(150 * sr, 62 * sr, 1);
    (this.shadow.material as MeshBasicMaterial).opacity = 0.22 * so;
    this.turn.rotation.y = this.yaw + f.turn;
    this.frame(f); this.scene.updateMatrixWorld(true); this.moveProps(f);
    const { x: w, y: h } = this.size;
    this.dots(w, h);
    const s = renderer(); if (s.lost) return;
    const el = s.gl.domElement;
    if (el.width < w || el.height < h) s.gl.setSize(Math.max(el.width, w), Math.max(el.height, h), false);
    s.gl.setViewport(0, 0, w, h); s.gl.setScissor(0, 0, w, h); s.gl.setScissorTest(true);
    s.gl.render(this.scene, this.camera);
    this.ctx.clearRect(0, 0, w, h); this.ctx.drawImage(el, 0, el.height - h, w, h, 0, 0, w, h);
  }

  /** Pin the dots to his chest so they travel with him, and keep them big enough to read in the smallest slot. */
  private dots(w: number, h: number) {
    this.camera.updateMatrixWorld();
    const c = this.rig.get("chest").getWorldPosition(new Vector3()), a = c.clone().project(this.camera), perUnit = 0.8 * this.dpr / this.u.uPx.value / c.distanceTo(this.camera.position);
    this.u.uDots.value.set((a.x + 1) * w / 2, (a.y + 1) * h / 2, this.halftone ? Math.max(9.5 * perUnit, 3 * this.dpr, 4.2) : 0);
  }

  /** Fit the pose's box whatever shape the slot is. */
  private frame(f: Frame) {
    const [cx, cy, w, h] = f.view, c = this.camera, t = Math.tan((c.fov * Math.PI) / 360);
    const d = Math.max(h / 2 / t, w / 2 / t / c.aspect) + 120;
    c.position.set(cx, cy + d * 0.07, d); c.lookAt(cx, cy, 0); c.updateProjectionMatrix();
    this.u.uPx.value = (0.8 * this.dpr * 2 * t) / this.size.y;
  }

  start() {
    if (this.raf) return; this.last = performance.now();
    const loop = (n: number) => { this.raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (n - this.last) / 1000); this.last = n; this.step(dt); };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  dispose() {
    this.stop();
    const mesh = horse?.out.g; // the shared horse outlives any one slot
    this.scene.traverse((o) => { const m = o as SkinnedMesh; if (m.geometry && m.geometry !== mesh) m.geometry.dispose(); (m.material as ShaderMaterial | undefined)?.dispose?.(); m.skeleton?.dispose(); });
  }
}
