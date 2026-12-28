type Sky = { sky: string; rays: string; sun: string; cloud: string; far: string; near: string; title: string };

const SKIES: Record<"day" | "dusk" | "night", Sky> = {
  day:   { sky: "#f5e8df", rays: "#fbd5e2", sun: "#ec5a8c", cloud: "#fffaf5", far: "#7fb79c", near: "#2f7a5a", title: "#143027" },
  dusk:  { sky: "#f48fb5", rays: "#fbb0cb", sun: "#f5e8df", cloud: "#fbd5e2", far: "#3f7f66", near: "#255c46", title: "#143027" },
  night: { sky: "#143027", rays: "#1b3f33", sun: "#f5e8df", cloud: "#2a5a49", far: "#1a3f33", near: "#1c4a39", title: "#f5e8df" },
};

export const skyNow = (hour = new Date().getHours()): Sky =>
  hour >= 6 && hour < 17 ? SKIES.day : hour >= 17 && hour < 20 ? SKIES.dusk : SKIES.night;

const INK = "#1a1410";
const RAYS = Array.from({ length: 14 }, (_, i) => i * (360 / 14));

const Cloud = ({ x, y, s, fill }: { x: number; y: number; s: number; fill: string }) => (
  <path
    transform={`translate(${x} ${y}) scale(${s})`} fill={fill} stroke={INK} strokeWidth={2.5 / s} strokeLinejoin="round"
    d="M8 30q-10 0-8-9 2-7 10-6 2-12 14-11 9 1 11 9 10-3 13 5 9 1 7 8-2 5-9 4z"
  />
);

/** The course behind the wordmark. The sky follows the time of day. */
export const RaceScene = ({ sky }: { sky: Sky }) => (
  <svg className="scene" viewBox="0 0 400 290" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <rect x="-600" width="1600" height="290" fill={sky.sky} />
    <g className="rays">
      {RAYS.map(a => <path key={a} d="M300 92L960 40V144z" fill={sky.rays} transform={`rotate(${a} 300 92)`} />)}
    </g>
    <circle cx="300" cy="92" r="30" fill={sky.sun} stroke={INK} strokeWidth="3" />
    <g className="cloud"><Cloud x={150} y={16} s={0.9} fill={sky.cloud} /></g>
    <g className="cloud cloud-2"><Cloud x={334} y={118} s={0.8} fill={sky.cloud} /></g>

    {/* harlequin balloon */}
    <g transform="translate(-28 -14) scale(0.84)"><g className="balloon" stroke={INK} strokeWidth="2.5" strokeLinejoin="round">
      <path d="M62 146l5 14h12l5-14" fill="none" />
      <path d="M73 98c-19 0-28 13-26 27 2 11 12 17 15 22h22c3-5 13-11 15-22 2-14-7-27-26-27z" fill="#ec5a8c" />
      <path d="M73 98c-9 8-12 32-8 49h16c4-17 1-41-8-49z" fill="#1fb880" />
      <rect x="66" y="160" width="14" height="10" fill="#f5e8df" />
    </g></g>

    <path d="M-600 232V198Q-420 160-240 190T0 186q70-34 150-8t130-6 130 8 190-12 400 20v50z" fill={sky.far} stroke={INK} strokeWidth="2.5" />
    <path d="M-600 250v-34q200-26 400-8t260-2 180 6 180-10 180 8 400-4v44z" fill={sky.near} stroke={INK} strokeWidth="2.5" />

    {/* grandstand */}
    <g stroke={INK} strokeWidth="2.5" strokeLinejoin="round">
      <path d="M286 238v-42h92v42z" fill="#f5e8df" />
      <path d="M278 198l10-20h88l10 20z" fill="#ec5a8c" />
      <path d="M300 178l-6 20M320 178l-3 20M344 178l3 20M364 178l6 20" fill="none" />
      <path d="M286 211h92M286 224h92" fill="none" />
      {[296, 311, 326, 341, 356, 370].map((x, i) => <circle key={x} cx={x} cy={i % 2 ? 206 : 219} r="3.6" fill={i % 3 ? "#1fb880" : "#ec5a8c"} strokeWidth="1.8" />)}
      {[292, 332, 372].map(x => <path key={x} d={`M${x} 178v-20`} />)}
      {[292, 332, 372].map((x, i) => <path key={`f${x}`} className="flag" d={`M${x} 158h15l-5 5 5 5h-15z`} fill={i === 1 ? "#ec5a8c" : "#1fb880"} />)}
    </g>

    {/* turf, rail and winning post */}
    <path d="M-600 236h1600v60H-600z" fill="#1f4d3a" stroke={INK} strokeWidth="2.5" />
    {Array.from({ length: 14 }, (_, i) => <path key={i} d={`M${200 + (i - 7) * 90} 238h45l${(i - 7) * 26 + 13} 60h-71z`} fill="#26604a" />)}
    <g fill="#f5e8df" stroke={INK} strokeWidth="2">
      {Array.from({ length: 34 }, (_, i) => <rect key={i} x={-600 + i * 48} y="246" width="5" height="18" />)}
      <rect x="-600" y="241" width="1600" height="7" />
    </g>
    <g stroke={INK} strokeWidth="2.5">
      <rect x="30" y="180" width="7" height="92" fill="#f5e8df" />
      <circle cx="33.500" cy="178" r="16" fill="#f5e8df" /><circle cx="33.500" cy="178" r="8" fill="#ec5a8c" />
    </g>
  </svg>
);
