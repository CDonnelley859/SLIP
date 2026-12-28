// One toon shader for the whole horse: flat colour, one crisp shadow tone, soft form shading and inked lines.
export const horseVert = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 aColor; attribute vec4 ext; attribute vec4 shut;
uniform float uShut, uFrown, uHull, uPx;
varying float vNy; varying vec3 vN, vV, vP; varying vec4 vCol; varying vec4 vExt;
void main() {
  vec3 transformed = position;
  float k = max(uShut, uFrown);
  transformed.y += shut.y * k;
  // sulky mouth: pull the corners down, lift the middle
  transformed.y += uFrown * shut.z * mix(-8.0, 3.0, smoothstep(112.0, 172.0, position.x));
  if (aColor.a > 0.0100 && aColor.a < 0.0130) { transformed.y -= ext.y * 0.01 * k; transformed.x -= 12.0 * k; transformed.z *= 1.0 - 0.2 * k; } // teeth tuck away behind closed lips
  vec3 objectNormal = normal.xyz;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec3 n = normalize(normalMatrix * objectNormal);
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  #ifdef HULL
    float w = max(uHull, uPx * -mv.z);
    #ifdef RIM
      w += max(1.7, uPx * -mv.z * 1.1);
    #endif
    mv.xyz += n * w * shut.w;
  #endif
  vNy = normal.y; vN = n; vV = -mv.xyz; vP = position; vExt = ext * 0.01;
  vCol = aColor;
  gl_Position = projectionMatrix * mv;
}`;

export const horseFrag = /* glsl */ `
#include <common>
varying float vNy; varying vec3 vN, vV, vP; varying vec4 vCol, vExt;
uniform vec3 uLight, uInk; uniform vec3 uDots; // dot lattice origin in pixels, then its pitch; pitch 0 is plain toon shading
// printed halftone: how much ink (0 to 1) lands on this pixel for a tone. Dots swell, touch, then leave paper-coloured holes
float dots(float tone, float turn) {
  vec2 p = (gl_FragCoord.xy - uDots.xy) * 6.2832 / uDots.z; float c = cos(turn), s = sin(turn); p = mat2(c, s, -s, c) * p;
  float cell = 0.5 + 0.25 * (cos(p.x) + cos(p.y)), soft = 1.1 / uDots.z;
  return smoothstep(-soft, soft, tone * (1.0 + 2.0 * soft) - soft - (1.0 - cell));
}
// capped by the real pixel footprint, so a jump in the field never smears into a ghost line
float aa(float d) { return clamp(0.5 - d / clamp(fwidth(d), 1e-4, 1.6 * length(fwidth(vP))), 0.0, 1.0); }
void main() {
  #ifdef HULL
    gl_FragColor = vec4(uInk, 1.0);
  #else
  vec3 n = normalize(vN), v = normalize(vV);
  vec3 base = vCol.rgb;
  float id = floor(vCol.a * 255.0 + 0.5); float mat = mod(id, 16.0);
  if (mat > 1.5 && mat < 2.5) {           // harlequin saddle cloth
    vec2 q = vec2(vExt.x / 28.0, vExt.y / 41.0);
    float a = q.x + q.y, b = q.x - q.y;
    float s = sin(PI * a) * sin(PI * b);
    base = mix(vec3(0.957, 0.122, 0.553), vec3(0.078, 0.878, 0.541), smoothstep(-1.0, 1.0, s / max(fwidth(s), 1e-4)));
  }
  if (mat > 5.5) {                         // second colour behind a crisp edge: mouth, inner ear, under the brim
    vec3 two = mat < 6.5 ? vec3(0.23, 0.06, 0.04) : mat < 7.5 ? vec3(0.37, 0.18, 0.08) : vec3(0.05, 0.64, 0.39);
    base = mix(base, two, aa(vExt.w));
  }
  float nl = dot(n, uLight);
  float shade = smoothstep(-0.06, 0.02, nl + 0.12);
  float form = smoothstep(-0.2, 1.0, nl);
  bool print = uDots.z > 0.0;
  vec3 dark = mix(base * base, base * 0.5, 0.45); // the second ink: same hue, deeper
  float tone = clamp((0.42 - nl) / 0.62, 0.0, 1.0);
  vec3 col = print ? mix(base * 1.06, dark, dots(tone * tone * (3.0 - 2.0 * tone), 0.7854)) : base * mix(0.70, 1.0, shade) * mix(0.95, 1.07, form);
  if (!print) col = mix(col, col * vec3(0.93, 0.9, 1.0), 1.0 - shade);
  float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  if (mat > 0.5 && mat < 1.5) {           // hooves, hair, goggle frames
    vec3 h = normalize(uLight + v);
    float sp = dot(n, h);
    if (print) col = mix(base, vec3(0.07, 0.42, 0.31), dots(smoothstep(0.62, 1.02, sp), 0.7854));
    else col += vec3(0.02, 0.17, 0.14) * smoothstep(0.80, 0.84, sp) * 0.5;
    col = mix(col, vec3(1.0, 0.992, 0.95), smoothstep(0.972, 0.976, sp));
    if (!print) col += vec3(0.03, 0.2, 0.16) * fr * 0.35;
  } else if (mat > 4.5 && mat < 5.5) {    // mane and tail: near-black green with one teal sheen
    float sp = dot(n, normalize(uLight * 0.8 + v));
    if (print) col = mix(base, vec3(0.07, 0.42, 0.31), dots(smoothstep(0.55, 1.05, sp), 0.7854));
    else col += vec3(0.02, 0.135, 0.11) * smoothstep(0.88, 0.94, sp);
    if (!print) col += vec3(0.02, 0.12, 0.10) * smoothstep(0.55, 0.6, fr) * shade;
  } else if (!print) {
    col += base * fr * 0.22 * shade;
  }
  if (mat > 2.5 && mat < 3.5) {           // teeth: bite line plus gaps
    float g = abs(fract(vExt.x / 11.0) - 0.5) * 11.0 - 0.45;
    float l = min(g, abs(vExt.y) - 0.9) + smoothstep(0.86, 0.97, abs(vNy)) * 60.0;
    col = mix(base * (print ? 1.0 : mix(0.86, 1.0, shade)), uInk * 1.5, aa(l) * 0.85);
  }
  col = mix(col, uInk, aa(vExt.z) * 1.0);
  gl_FragColor = vec4(col, 1.0);
  #endif
}`;

export const eyeVert = /* glsl */ `
varying vec2 vQ; varying vec3 vN, vV;
void main() { vQ = position.xy; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;

// The eye is drawn, not modelled, so every expression on the master sheet is a handful of numbers.
export const eyeFrag = /* glsl */ `
varying vec2 vQ; varying vec3 vN, vV;
uniform vec2 uR, uLook; uniform float uLid, uLow, uTilt, uHappy, uSide, uPupil, uWide; uniform vec3 uInk;
float aa(float d) { return clamp(0.5 - d / max(fwidth(d), 1e-4), 0.0, 1.0); }
float el(vec2 p, vec2 r) { return (length(p / r) - 1.0) * min(r.x, r.y); }
void main() {
  vec2 p = vQ;                                   // x runs towards the nose
  vec3 mint = vec3(0.62, 0.74, 0.68), cream = vec3(1.0, 0.99, 0.945);
  vec3 col = mint * mix(0.92, 1.06, smoothstep(-20.0, 20.0, p.y));
  vec2 er = vec2(12.8, 16.2) * mix(1.0, 1.1, uWide);
  vec2 c = vec2(1.6, 0.0);
  float e = el(p - c, er);
  float open = 1.0 - uHappy;
  vec3 eye = cream;
  vec2 pp = p - c - vec2(uLook.x * 6.0, uLook.y * 8.0 - 2.0 * (1.0 - uWide));
  float pr = el(pp, vec2(5.8, 6.9) * uPupil);
  eye = mix(eye, vec3(0.03, 0.07, 0.06), aa(pr));
  eye = mix(eye, cream, aa(length(pp - vec2(uSide * 1.6, 2.2)) - 1.5));
  float lidY = mix(-18.0, 19.0, uLid) + p.x * uTilt;
  float ld = lidY - (p.y - c.y);                 // >0 is eye, <0 is lid
  vec3 lid = vec3(0.60, 0.47, 0.36);
  eye = mix(lid, eye, aa(-ld));
  float lowY = mix(-17.0, 4.0, uLow) - p.x * p.x * 0.02;
  eye = mix(eye, lid * 1.03, aa(p.y - c.y - lowY));
  vec3 full = mix(col, eye, aa(e));
  full = mix(full, uInk, aa(abs(e) - 0.7));
  // lash line runs a little past the eye, like the master
  float ext = max(abs(ld) - 0.95, abs(p.x - c.x) - er.x * sqrt(max(0.0, 1.0 - pow((lidY) / er.y, 2.0))) - 2.6);
  full = mix(full, uInk, aa(ext) * step(uLid, 0.985));
  // laughing: closed happy arcs
  vec2 h = p - c - vec2(0.0, -3.0);
  float arc = max(abs(h.y - 5.5 + h.x * h.x * 0.075) - 1.5 + abs(h.x) * 0.07, abs(h.x) - 10.5);
  vec3 hap = mix(col, uInk, aa(arc));
  col = mix(hap, full, step(0.5, open));
  // glass: pale crescent, white streak upper left, small dot lower right (brief's goggle spec)
  float s = uSide;
  float rim = el(p, uR);
  float cres = max(rim + 0.8, -el(p - vec2(2.6 * s, -1.6), uR * 0.97));
  col = mix(col, cream, aa(cres) * 0.85);
  vec2 q = vec2(p.x * s, p.y);
  float st = max(abs(length(q - vec2(9.0, -9.0)) - 24.5) - 1.5, max(abs(q.x + 7.0) - 5.0, -q.y));
  col = mix(col, vec3(1.0), aa(st) * 0.8);
  col = mix(col, vec3(1.0), aa(length(q - vec2(9.0, -11.5)) - 1.3) * 0.85);
  gl_FragColor = vec4(col, 1.0);
}`;
