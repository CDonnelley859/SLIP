// Split out so three.js and the mesh only download when a mascot is actually on screen.
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import url from "./horse.bin?url";
import { MascotStage, type MascotOptions } from "./engine";

let data: Promise<ArrayBuffer> | null = null;
export async function createStage(canvas: HTMLCanvasElement, opt: MascotOptions) {
  data ??= fetch(url).then((r) => { if (!r.ok) throw new Error(`mascot mesh ${r.status}`); return r.arrayBuffer(); });
  try { const [buf] = await Promise.all([data, MeshoptDecoder.ready]); return new MascotStage(canvas, buf, opt); }
  catch (e) { data = null; throw e; }
}
