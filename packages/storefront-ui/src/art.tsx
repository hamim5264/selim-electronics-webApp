// Drawings for the top of a website, one per trade, for shops without a photo yet. They take the store's own colours
// (store.css: --ink, --soft, --deep, --pop, --paper) and move with CSS only: transforms and opacity, nothing else.
// Loaded on their own, by pages that use one.
const D = (d: number): React.CSSProperties => ({ animationDelay: `${d}s` });
type P = { wide?: boolean };

// x, width, height, look (0 plain, 1 stepped, 2 slanted, 3 with a mast)
const TOWERS: [number, number, number, number][] = [[0, 70, 150, 0], [66, 54, 220, 1], [128, 84, 130, 0], [206, 58, 280, 3], [270, 76, 190, 2], [352, 60, 330, 1], [418, 88, 160, 0], [512, 62, 250, 2], [580, 74, 200, 0], [660, 56, 300, 3], [722, 90, 170, 0], [818, 64, 360, 1], [888, 80, 220, 0], [974, 58, 290, 2], [1038, 86, 180, 0], [1130, 60, 320, 3], [1196, 82, 210, 1], [1284, 62, 270, 0], [1350, 90, 160, 2]];
function Skyline({ wide }: P) {
  const W = wide ? 1440 : 600, H = wide ? 560 : 480, list = TOWERS.filter(t => t[0] < W);
  const tower = ([x, w, h, k]: (typeof TOWERS)[number], i: number) => {
    const y = H - h;
    const shape = k === 1 ? `M${x} ${H}V${y + 34}h${w * 0.2}V${y}h${w * 0.6}v34h${w * 0.2}V${H}z` : k === 2 ? `M${x} ${H}V${y + 30}L${x + w} ${y}V${H}z` : `M${x} ${H}V${y}h${w}V${H}z`;
    return (
      <g key={x}>
        {k === 3 && <path d={`M${x + w / 2} ${y}v-38`} stroke="var(--soft)" strokeWidth="3" />}
        {k === 3 && <circle cx={x + w / 2} cy={y - 40} r="4" fill="var(--pop)" className="sf-a-blink" style={D(i * 0.3)} />}
        <path d={shape} fill={i % 2 ? "var(--deep)" : "var(--soft)"} />
        {Array.from({ length: Math.floor((h - 50) / 30) }, (_, r) => Array.from({ length: Math.floor((w - 16) / 15) }, (_, c) => {
          const lit = (r * 7 + c * 5 + i * 3) % 4 === 0;
          return <rect key={`${r}${c}`} x={x + 10 + c * 15} y={y + 46 + r * 30} width="7" height="13" fill={lit ? "var(--glow)" : "var(--ink)"} opacity={lit ? 0.95 : 0.14} className={lit && (r + c + i) % 3 === 0 ? "sf-a-blink" : undefined} style={lit ? D(((r * 3 + c + i) % 9) * 0.7) : undefined} />;
        }))}
      </g>
    );
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
      <circle cx={W * 0.72} cy={wide ? 130 : 120} r="46" fill="var(--glow)" opacity="0.9" />
      <g className="sf-a-drift" fill="var(--paper)" opacity="0.5"><path d="M60 128h120a20 20 0 0 0-6-39 34 34 0 0 0-64-6 26 26 0 0 0-50 45z" /><path d={`M${W * 0.5} 190h96a16 16 0 0 0-5-31 27 27 0 0 0-51-5 21 21 0 0 0-40 36z`} /></g>
      <g className="sf-a-grow">{[...list].filter((_, i) => i % 2 === 0).map((t, i) => tower(t, i * 2))}</g>
      <g className="sf-a-grow" style={D(0.15)}>{[...list].filter((_, i) => i % 2).map((t, i) => tower(t, i * 2 + 1))}</g>
      <g stroke="var(--pop)" strokeWidth="4" fill="none" transform={wide ? "translate(392 -10)" : "translate(60 20)"}><path d={`M430 ${H}V90M430 96H300M430 96h44M430 70L316 96M430 70l40 26M430 70v26`} /><g className="sf-a-swing" style={{ transformOrigin: "330px 96px" }}><path d="M330 96v70" strokeWidth="2" /><path d="M318 166h24v14h-24z" fill="var(--pop)" /></g></g>
      <path d={`M0 ${H - 2}H${W}`} stroke="var(--ink)" strokeWidth="4" opacity="0.4" />
    </svg>
  );
}

// A jamdani ground: the same diamond-and-leaf motif laid in offset rows, drawn in by the needle.
function Thread() {
  const motif = "M0-26L14 0 0 26-14 0zM0-12L6 0 0 12-6 0zM14 0c10-2 16-10 18-18-10 2-16 8-18 18zm0 0c10 2 16 10 18 18-10-2-16-8-18-18zM-14 0c-10-2-16-10-18-18 10 2 16 8 18 18zm0 0c-10 2-16 10-18 18 10-2 16-8 18-18z";
  return (
    <svg viewBox="0 0 600 480" preserveAspectRatio="xMidYMid slice">
      <path d="M140 0c30 90-20 150 10 240s-10 160 20 240h280c-30-80 20-150-10-240s30-150 0-240z" fill="var(--deep)" className="sf-a-sway" />
      <g fill="none" stroke="var(--paper)" strokeWidth="2" className="sf-a-sway">{Array.from({ length: 6 }, (_, r) => Array.from({ length: 3 }, (_, c) => <path key={`${r}${c}`} d={motif} pathLength={1} className="sf-a-draw" style={D((r + c) * 0.18)} transform={`translate(${200 + c * 92 + (r % 2) * 40} ${50 + r * 78})`} />))}</g>
      <g className="sf-a-sway"><path d="M140 0c30 90-20 150 10 240s-10 160 20 240h26c-30-80 10-150-20-240s20-150-10-240z" fill="var(--pop)" /><path d="M153 0c30 90-20 150 10 240s-10 160 20 240" fill="none" stroke="var(--glow)" strokeWidth="3" strokeDasharray="2 12" strokeLinecap="round" /></g>
      <g stroke="var(--pop)" strokeWidth="2.5" fill="none"><path d="M600 70C500 40 470 140 520 200s-40 150 10 220" pathLength={1} className="sf-a-draw" style={D(0.6)} /><path d="M530 420l26 40" strokeWidth="5" strokeLinecap="round" stroke="var(--ink)" /></g>
    </svg>
  );
}

function Plate() {
  return (
    <svg viewBox="0 0 600 480">
      <g className="sf-a-spin" style={{ transformOrigin: "300px 270px" }} fill="none" stroke="var(--pop)" strokeWidth="2" strokeDasharray="3 16" strokeLinecap="round"><circle cx="300" cy="270" r="205" /></g>
      <circle cx="300" cy="270" r="172" fill="var(--paper)" /><circle cx="300" cy="270" r="140" fill="none" stroke="var(--soft)" strokeWidth="3" />
      <circle cx="300" cy="270" r="118" fill="var(--glow)" opacity="0.5" />
      {[[248, 232], [300, 210], [352, 236], [276, 292], [336, 300], [300, 258], [246, 286], [362, 280], [310, 334], [268, 338]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="30" ry="13" fill={i % 3 ? "var(--glow)" : "var(--paper)"} stroke="var(--pop)" strokeOpacity="0.35" transform={`rotate(${i * 37} ${x} ${y})`} />)}
      <path d="M262 262c8-40 70-52 92-18 18 30-4 66-44 64-32 0-56-16-48-46z" fill="var(--pop)" /><path d="M284 258c10-18 36-24 52-10" stroke="var(--paper)" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.7" />
      {[[226, 318, -30], [376, 322, 40], [330, 184, 100]].map(([x, y, r], i) => <path key={i} d="M0 0c14-16 34-14 42 0-8 14-28 16-42 0zM0 0h38" fill="var(--leaf)" stroke="var(--paper)" strokeWidth="1.5" transform={`translate(${x} ${y}) rotate(${r})`} />)}
      <g stroke="var(--ink)" strokeWidth="7" strokeLinecap="round" fill="none" opacity="0.75">{[250, 300, 350].map((x, i) => <path key={x} d={`M${x} 150c-18-22 18-36 0-60s18-36 0-58`} className="sf-a-steam" style={D(i * 0.9)} />)}</g>
      <g className="sf-a-float" style={D(0.4)}><circle cx="98" cy="150" r="30" fill="var(--pop)" /><path d="M86 128c8 6 20 6 26-2" stroke="var(--leaf)" strokeWidth="7" strokeLinecap="round" fill="none" /></g>
      <g className="sf-a-float" style={D(1.6)}><path d="M486 360c26-6 50 10 70 34-30 6-60-4-70-34z" fill="var(--pop)" /><path d="M486 360c-8-8-8-16-4-22" stroke="var(--leaf)" strokeWidth="6" strokeLinecap="round" fill="none" /></g>
      <g className="sf-a-float" style={D(2.4)}><path d="M500 96c30-10 54 10 48 40-28 8-54-8-48-40z" fill="var(--leaf)" /><path d="M504 100l38 32" stroke="var(--paper)" strokeWidth="2" /></g>
    </svg>
  );
}

function Cup() {
  return (
    <svg viewBox="0 0 600 480">
      <ellipse cx="300" cy="410" rx="210" ry="24" fill="var(--soft)" />
      <path d="M170 210h240v70a120 120 0 0 1-240 0z" fill="var(--deep)" /><path d="M410 226h26a44 44 0 0 1 0 88h-38" fill="none" stroke="var(--deep)" strokeWidth="18" />
      <ellipse cx="290" cy="210" rx="120" ry="26" fill="var(--paper)" /><ellipse cx="290" cy="211" rx="104" ry="20" fill="var(--pop)" />
      <path d="M290 222c-26-10-34-22-18-26 10-2 16 4 18 8 2-4 8-10 18-8 16 4 8 16-18 26z" fill="var(--paper)" className="sf-a-pulse" style={{ transformOrigin: "290px 208px" }} />
      <g stroke="var(--ink)" strokeWidth="8" strokeLinecap="round" fill="none" opacity="0.55">{[240, 292, 344].map((x, i) => <path key={x} d={`M${x} 170c-20-24 20-38 0-64s20-40 0-64`} className="sf-a-steam" style={D(i * 0.8)} />)}</g>
      <g className="sf-a-float"><path d="M470 400a40 26 0 1 0 0-.1z" fill="var(--glow)" transform="translate(-6 -6)" /></g>
      {[[96, 376, 20], [132, 398, -24], [498, 392, 8]].map(([x, y, r], i) => <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}><ellipse rx="19" ry="13" fill="var(--pop)" /><path d="M-17 0c10-8 24 8 34 0" stroke="var(--paper)" strokeWidth="2.5" fill="none" /></g>)}
      <g className="sf-a-swing" style={{ transformOrigin: "480px 0px" }}><path d="M480 0v70" stroke="var(--ink)" strokeWidth="3" opacity="0.5" /><path d="M436 120a44 44 0 0 1 88 0z" fill="var(--pop)" /><circle cx="480" cy="124" r="11" fill="var(--glow)" /></g>
    </svg>
  );
}

// A phone taken apart: glass, board, battery and back, floating in a stack.
function Device() {
  const plate = "M300 60L470 150 300 240 130 150z";
  const layer = (y: number, d: number, fill: string, inside?: React.ReactNode) => <g transform={`translate(0 ${y})`}><g className="sf-a-float" style={D(d)}><path d={`${plate}M130 150v12l170 90 170-90v-12l-170 90z`} fill={fill} stroke="var(--ink)" strokeOpacity="0.35" strokeWidth="2" strokeLinejoin="round" />{inside}</g></g>;
  return (
    <svg viewBox="0 0 600 480">
      <ellipse cx="300" cy="410" rx="190" ry="40" fill="var(--pop)" opacity="0.35" className="sf-a-pulse" style={{ transformOrigin: "300px 410px" }} />
      {layer(180, 0, "var(--deep)", <circle cx="250" cy="140" r="16" fill="none" stroke="var(--pop)" strokeWidth="4" />)}
      {layer(120, 0.3, "var(--soft)", <path d="M300 92l94 50-94 50-94-50z" fill="var(--pop)" />)}
      {layer(60, 0.6, "var(--deep)", <g fill="none" stroke="var(--glow)" strokeWidth="3"><path d="M210 150h40l20-12h30M390 150h-46l-18 12h-20M300 100v26M300 200v-22" pathLength={1} className="sf-a-draw" /><path d="M300 126l38 22-38 22-38-22z" fill="var(--glow)" /></g>)}
      {layer(0, 0.9, "var(--glass)", <path d="M186 148L300 88l20 10-114 62z" fill="var(--paper)" opacity="0.5" />)}
      <g fill="var(--pop)">{[[96, 120], [520, 210], [86, 330], [500, 60]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" className="sf-a-blink" style={D(i * 0.6)} />)}</g>
    </svg>
  );
}

const CODE: [number, number, string][][] = [[[0, 70, "pop"], [78, 110, "ink"]], [[24, 60, "glow"], [92, 150, "soft"]], [[24, 130, "ink"], [162, 70, "pop"]], [[48, 90, "soft"], [146, 110, "glow"]], [[48, 180, "ink"]], [[24, 50, "pop"]], [[0, 120, "glow"], [128, 60, "ink"]]];
function Code() {
  return (
    <svg viewBox="0 0 600 480">
      <g className="sf-a-float"><rect x="60" y="54" width="440" height="330" rx="16" fill="var(--deep)" stroke="var(--ink)" strokeOpacity="0.25" strokeWidth="2" /><path d="M60 94h440" stroke="var(--ink)" strokeOpacity="0.25" strokeWidth="2" />
        {[84, 104, 124].map((x, i) => <circle key={x} cx={x} cy="74" r="6" fill={i ? "var(--soft)" : "var(--pop)"} />)}
        {CODE.map((row, r) => <g key={r} transform={`translate(96 ${124 + r * 34})`}>{row.map(([x, w, c], i) => <rect key={i} x={x} width={w} height="11" rx="5.5" fill={`var(--${c})`} opacity={c === "ink" ? 0.6 : 1} className="sf-a-type" style={D(r * 0.35 + i * 0.2)} />)}</g>)}
        <rect x="158" y="288" width="9" height="20" fill="var(--glow)" className="sf-a-blink" />
      </g>
      <g className="sf-a-float" style={D(1.2)}><rect x="390" y="250" width="150" height="196" rx="20" fill="var(--paper)" stroke="var(--soft)" strokeWidth="3" /><rect x="412" y="280" width="106" height="60" rx="8" fill="var(--pop)" /><path d="M424 326l22-22 16 14 28-26" stroke="var(--paper)" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="sf-a-draw" style={D(1)} /><rect x="412" y="354" width="70" height="9" rx="4.5" fill="var(--soft)" /><rect x="412" y="374" width="106" height="9" rx="4.5" fill="var(--soft)" /><rect x="412" y="402" width="60" height="22" rx="11" fill="var(--deep)" /></g>
    </svg>
  );
}

function Orbit() {
  return (
    <svg viewBox="0 0 600 480">
      {[90, 150, 212].map((r, i) => (
        <g key={r}><ellipse cx="300" cy="240" rx={r * 1.25} ry={r} fill="none" stroke="var(--ink)" strokeOpacity="0.22" strokeWidth="2" strokeDasharray={i === 1 ? "4 10" : undefined} />
          <g transform="translate(300 240) scale(1.25 1)"><g className={i % 2 ? "sf-a-spin sf-a-back" : "sf-a-spin"} style={{ animationDuration: `${22 + i * 12}s` }}><circle cx={r} r={13 + i * 3} fill={i === 1 ? "var(--pop)" : "var(--glow)"} /><circle cx={-r} r={8} fill="var(--paper)" /></g></g></g>
      ))}
      <g className="sf-a-pulse" style={{ transformOrigin: "300px 240px" }}><rect x="238" y="178" width="124" height="124" rx="34" fill="var(--paper)" /></g>
      <path d="M270 244l22 22 40-46" fill="none" stroke="var(--deep)" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="sf-a-draw" style={D(0.4)} />
      {[[88, 104, 92], [446, 84, 110], [430, 372, 100]].map(([x, y, w], i) => <g key={i} className="sf-a-float" style={D(i * 0.9)}><rect x={x} y={y} width={w} height="42" rx="21" fill="var(--paper)" /><circle cx={x + 21} cy={y + 21} r="10" fill={i % 2 ? "var(--pop)" : "var(--deep)"} /><rect x={x + 40} y={y + 17} width={w - 58} height="8" rx="4" fill="var(--soft)" /></g>)}
    </svg>
  );
}

function Bloom() {
  const petal = "M0 0C-46-40-46-120 0-158 46-120 46-40 0 0z";
  return (
    <svg viewBox="0 0 600 480">
      <circle cx="300" cy="240" r="208" fill="var(--soft)" opacity="0.5" />
      <g transform="translate(300 240)">
        {Array.from({ length: 8 }, (_, i) => <g key={i} transform={`rotate(${i * 45})`}><path d={petal} fill={i % 2 ? "var(--pop)" : "var(--deep)"} opacity="0.86" className="sf-a-open" style={D(i * 0.08)} /></g>)}
        {Array.from({ length: 8 }, (_, i) => <g key={i} transform={`rotate(${i * 45 + 22}) scale(0.58)`}><path d={petal} fill="var(--glow)" opacity="0.9" className="sf-a-open" style={D(0.4 + i * 0.06)} /></g>)}
        <circle r="26" fill="var(--paper)" /><circle r="11" fill="var(--pop)" className="sf-a-pulse" />
      </g>
      {[[76, 118, 24], [520, 96, 16], [540, 372, 28], [82, 382, 14]].map(([x, y, r], i) => <g key={i} className="sf-a-float" style={D(i * 0.7)}><circle cx={x} cy={y} r={r} fill="var(--paper)" stroke="var(--pop)" strokeWidth="2" strokeOpacity="0.5" /><circle cx={x - r * 0.3} cy={y - r * 0.3} r={r * 0.22} fill="var(--pop)" opacity="0.5" /></g>)}
    </svg>
  );
}

function Room() {
  return (
    <svg viewBox="0 0 600 480">
      <path d="M60 40h480v330H60z" fill="var(--soft)" opacity="0.55" /><path d="M0 370h600v110H0z" fill="var(--soft)" />
      <path d="M100 80h110v150H100z" fill="var(--paper)" stroke="var(--deep)" strokeWidth="5" /><path d="M155 80v150M100 155h110" stroke="var(--deep)" strokeWidth="4" /><circle cx="184" cy="112" r="14" fill="var(--glow)" />
      <g className="sf-a-swing" style={{ transformOrigin: "390px 0px" }}><path d="M390 0v96" stroke="var(--ink)" strokeWidth="3" /><path d="M340 150l22-54h56l22 54z" fill="var(--pop)" /><path d="M340 150h100l70 220H270z" fill="var(--glow)" opacity="0.3" className="sf-a-blink-soft" /></g>
      <ellipse cx="330" cy="420" rx="230" ry="26" fill="var(--pop)" opacity="0.35" />
      <path d="M210 270a30 30 0 0 1 30-30h190a30 30 0 0 1 30 30v60H210z" fill="var(--deep)" /><path d="M180 310a22 22 0 0 1 44 0v30h222v-30a22 22 0 0 1 44 0v76H180z" fill="var(--deep)" stroke="var(--paper)" strokeOpacity="0.3" strokeWidth="2" /><path d="M335 244v94" stroke="var(--paper)" strokeOpacity="0.3" strokeWidth="2" /><path d="M200 386v22M470 386v22" stroke="var(--ink)" strokeWidth="8" /><rect x="244" y="276" width="62" height="54" rx="10" fill="var(--pop)" transform="rotate(-9 275 303)" />
      <g><path d="M78 396h56l-8 50H86z" fill="var(--pop)" />{[-46, -20, 8, 34, 58].map((r, i) => <g key={r} transform={`translate(106 396) rotate(${r})`}><path d="M0 0C-16-44-12-88 4-116 18-84 18-40 0 0z" fill="var(--leaf)" className="sf-a-leaf" style={D(i * 0.4)} /></g>)}</g>
      <path d="M510 408h60M540 408v-96" stroke="var(--ink)" strokeWidth="5" /><path d="M510 312h60v-8h-60z" fill="var(--ink)" /><path d="M526 304c-4-20 2-34 14-34s18 14 14 34z" fill="var(--paper)" />
    </svg>
  );
}

function Basket() {
  return (
    <svg viewBox="0 0 600 480">
      <circle cx="300" cy="230" r="200" fill="var(--soft)" opacity="0.5" />
      <g className="sf-a-drop" style={D(0.1)}><path d="M196 270c-40-60 0-130 40-150 30 40 40 110 10 160z" fill="var(--pop)" /><path d="M236 122c-12-26-34-30-44-28M236 122c0-26 14-40 26-42M236 122c-4-30-2-44 4-54" stroke="var(--leaf)" strokeWidth="9" strokeLinecap="round" fill="none" /></g>
      <g className="sf-a-drop" style={D(0.3)}><circle cx="322" cy="230" r="62" fill="var(--deep)" /><path d="M322 172c-18-8-32-2-38 8 16 10 30 6 38-8zm0 0c2-16 12-24 22-26" fill="var(--leaf)" stroke="var(--leaf)" strokeWidth="4" /><path d="M290 214c4-14 14-22 26-24" stroke="var(--paper)" strokeWidth="6" strokeLinecap="round" fill="none" opacity="0.6" /></g>
      <g className="sf-a-drop" style={D(0.5)}><path d="M386 280c-20-70 10-130 60-140 20 50 0 120-40 146z" fill="var(--leaf)" /><path d="M392 270c6-50 22-90 48-120" stroke="var(--paper)" strokeWidth="3" fill="none" opacity="0.6" /></g>
      <path d="M130 262h340l-34 150a20 20 0 0 1-20 16H184a20 20 0 0 1-20-16z" fill="var(--paper)" stroke="var(--deep)" strokeWidth="6" strokeLinejoin="round" />
      <g stroke="var(--deep)" strokeWidth="5" opacity="0.55"><path d="M142 312h316M154 360h292M214 264l16 162M300 264v162M386 264l-16 162" /></g><path d="M118 250h364v24H118z" fill="var(--deep)" />
      {[[70, 130, 0], [520, 160, 1.1], [94, 330, 2]].map(([x, y, d]) => <path key={x} d="M0 0c16-18 38-16 48 0-10 16-32 18-48 0zM0 0h42" transform={`translate(${x} ${y})`} fill="var(--leaf)" stroke="var(--paper)" strokeWidth="1.5" className="sf-a-sway" style={D(d)} />)}
    </svg>
  );
}

function Pulse() {
  return (
    <svg viewBox="0 0 600 480">
      <circle cx="300" cy="230" r="196" fill="var(--soft)" opacity="0.5" /><circle cx="300" cy="230" r="196" fill="none" stroke="var(--pop)" strokeWidth="3" className="sf-a-ring" style={{ transformOrigin: "300px 230px" }} />
      <path d="M300 384C150 280 140 190 190 150c44-34 92-6 110 34 18-40 66-68 110-34 50 40 40 130-110 234z" fill="var(--deep)" className="sf-a-beat" style={{ transformOrigin: "300px 260px" }} />
      <path d="M40 250h150l24-54 34 110 34-150 30 130 20-36h230" fill="none" stroke="var(--paper)" strokeWidth="14" strokeLinejoin="round" strokeLinecap="round" /><path d="M40 250h150l24-54 34 110 34-150 30 130 20-36h230" fill="none" stroke="var(--pop)" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="sf-a-trace" />
      <g className="sf-a-float" style={D(0.5)}><rect x="440" y="70" width="84" height="84" rx="24" fill="var(--paper)" stroke="var(--soft)" strokeWidth="3" /><path d="M482 92v40M462 112h40" stroke="var(--pop)" strokeWidth="13" strokeLinecap="round" /></g>
      <g className="sf-a-float" style={D(1.6)}><g transform="rotate(-28 120 120)"><rect x="76" y="98" width="92" height="42" rx="21" fill="var(--paper)" stroke="var(--deep)" strokeWidth="4" /><path d="M122 98h25a21 21 0 0 1 0 42h-25z" fill="var(--pop)" /></g></g>
    </svg>
  );
}

function Letters() {
  const L: [string, number, number, number, number][] = [["অ", 130, 130, 76, 0], ["ক", 300, 96, 92, 0.6], ["A", 452, 146, 70, 1.2], ["π", 86, 250, 54, 1.8], ["√x", 496, 262, 48, 0.9], ["৭", 208, 208, 60, 1.5], ["b", 392, 226, 56, 2.1]];
  return (
    <svg viewBox="0 0 600 480">
      {L.map(([t, x, y, s, d]) => <text key={t} x={x} y={y} fontSize={s} fontWeight="700" textAnchor="middle" fill={d > 1 ? "var(--glow)" : "var(--paper)"} className="sf-a-float" style={D(d)}>{t}</text>)}
      <path d="M300 440C250 396 150 390 60 410V296c90-20 190-14 240 30 50-44 150-50 240-30v114c-90-20-190-14-240 30z" fill="var(--paper)" stroke="var(--deep)" strokeWidth="6" strokeLinejoin="round" /><path d="M300 326v114" stroke="var(--deep)" strokeWidth="5" />
      <g stroke="var(--soft)" strokeWidth="6" strokeLinecap="round" fill="none">{[0, 26, 52].map(y => <path key={y} d={`M92 ${328 + y}c60-8 120-4 172 18M508 ${328 + y}c-60-8-120-4-172 18`} pathLength={1} className="sf-a-draw" style={D(y / 60)} />)}</g>
      <g className="sf-a-write"><path d="M420 350l70-112 26 16-70 112-32 18z" fill="var(--pop)" stroke="var(--deep)" strokeWidth="4" strokeLinejoin="round" /></g>
    </svg>
  );
}

function Route() {
  const road = "M120 430C190 360 100 300 190 270s200 20 250-50-20-70 30-116";
  return (
    <svg viewBox="0 0 600 480" preserveAspectRatio="xMidYMax slice">
      <circle cx="430" cy="130" r="62" fill="var(--glow)" className="sf-a-pulse" style={{ transformOrigin: "430px 130px" }} />
      <path d="M0 330l110-120 70 70 110-150 120 150 70-60 120 120v140H0z" fill="var(--soft)" opacity="0.8" /><path d="M290 130l-34 48 22 12 14-16 18 18 16-18z" fill="var(--paper)" />
      <path d="M0 390c80-60 170-60 260-20s220 40 340-30v140H0z" fill="var(--leaf)" /><path d="M0 440c120-40 220-10 320 0s190 0 280-30v70H0z" fill="var(--deep)" />
      <path d={road} fill="none" stroke="var(--paper)" strokeWidth="5" strokeDasharray="4 16" strokeLinecap="round" />
      <g className="sf-a-travel" style={{ offsetPath: `path("${road}")` }}><path d="M-22-9h30l14 9-14 9h-30l8-9z" fill="var(--pop)" stroke="var(--paper)" strokeWidth="3" strokeLinejoin="round" /></g>
      {[[190, 270], [470, 104]].map(([x, y], i) => <g key={i} className="sf-a-bounce" style={D(i * 0.5)}><path d={`M${x} ${y}c-26-30-26-64 0-66 26 2 26 36 0 66z`} fill="var(--pop)" stroke="var(--paper)" strokeWidth="3" /><circle cx={x} cy={y - 42} r="8" fill="var(--paper)" /></g>)}
      <g className="sf-a-drift" fill="var(--paper)" opacity="0.7"><path d="M70 120h110a18 18 0 0 0-5-35 31 31 0 0 0-58-6 24 24 0 0 0-47 41z" /></g>
    </svg>
  );
}

function Blueprint() {
  const line = (d: string, delay: number, w = 4) => <path d={d} pathLength={1} className="sf-a-draw" style={D(delay)} strokeWidth={w} />;
  return (
    <svg viewBox="0 0 600 480">
      <g stroke="var(--ink)" strokeOpacity="0.14">{Array.from({ length: 15 }, (_, i) => <path key={i} d={`M${i * 42} 0v480M0 ${i * 42}h600`} />)}</g>
      <g fill="none" stroke="var(--paper)" strokeLinejoin="round" strokeLinecap="round">
        {line("M100 400V190L300 80l200 110v210z", 0)}{line("M70 206L300 78l230 128", 0.4, 6)}{line("M250 400V290h100v110", 0.9)}{line("M140 240h70v70h-70zM175 240v70M140 275h70M390 240h70v70h-70zM425 240v70M390 275h70", 1.2, 3)}{line("M276 180a24 24 0 1 0 48 0 24 24 0 1 0-48 0", 1.5, 3)}{line("M332 346h.1", 1.6, 8)}
      </g>
      <g stroke="var(--pop)" strokeWidth="3" fill="none">{line("M100 436h400M100 426v20M500 426v20", 1.8, 3)}{line("M540 190v210M530 190h20M530 400h20", 2, 3)}</g>
      <text x="300" y="464" textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--glow)">42′-0″</text>
      <g className="sf-a-float" style={D(0.8)}><path d="M44 96h150v30H44z" fill="var(--pop)" stroke="var(--deep)" strokeWidth="3" /><rect x="96" y="102" width="46" height="18" rx="9" fill="var(--glow)" /><circle cx="119" cy="111" r="6" fill="var(--paper)" className="sf-a-level" /></g>
    </svg>
  );
}

function Gem() {
  return (
    <svg viewBox="0 0 600 480">
      <g stroke="var(--glow)" strokeWidth="2" opacity="0.5" className="sf-a-spin" style={{ transformOrigin: "300px 230px", animationDuration: "60s" }}>{Array.from({ length: 24 }, (_, i) => <path key={i} d={`M300 ${i % 2 ? 22 : 4}v${i % 2 ? 26 : 44}`} transform={`rotate(${i * 15} 300 230)`} />)}</g>
      <g strokeLinejoin="round" stroke="var(--paper)" strokeOpacity="0.5" strokeWidth="2">
        <path d="M210 110h180l70 80-160 190L140 190z" fill="var(--soft)" /><path d="M210 110l-70 80h86z" fill="var(--glow)" /><path d="M210 110h90l-74 80z" fill="var(--paper)" opacity="0.9" /><path d="M300 110h90l-16 80z" fill="var(--pop)" /><path d="M300 110l74 80H226z" fill="var(--glow)" opacity="0.85" /><path d="M390 110l70 80h-86z" fill="var(--paper)" opacity="0.7" />
        <path d="M140 190h86l74 190z" fill="var(--pop)" /><path d="M226 190h148l-74 190z" fill="var(--paper)" opacity="0.8" /><path d="M374 190h86L300 380z" fill="var(--glow)" opacity="0.9" />
      </g>
      {[[210, 110, 0], [452, 180, 1.1], [300, 366, 2], [132, 300, 2.8], [480, 330, 0.6]].map(([x, y, d]) => <path key={x} d="M0-26C2-6 6-2 26 0 6 2 2 6 0 26-2 6-6 2-26 0-6-2-2-6 0-26z" fill="var(--paper)" transform={`translate(${x} ${y})`} className="sf-a-glint" style={D(d)} />)}
      <path d="M170 440c60-24 200-24 260 0" stroke="var(--glow)" strokeWidth="3" fill="none" strokeDasharray="1 12" strokeLinecap="round" />
    </svg>
  );
}

function Frames() {
  return (
    <svg viewBox="0 0 600 480">
      <g className="sf-a-float"><rect x="40" y="90" width="210" height="270" fill="var(--pop)" /><circle cx="145" cy="200" r="62" fill="var(--paper)" /><path d="M40 360l80-90 50 50 40-34 40 40v34z" fill="var(--deep)" /></g>
      <g className="sf-a-float" style={D(0.8)}><rect x="212" y="40" width="220" height="160" fill="var(--deep)" /><path d="M292 88l70 34-70 34z" fill="var(--paper)" /><circle cx="322" cy="120" r="56" fill="none" stroke="var(--paper)" strokeWidth="4" className="sf-a-ring" style={{ transformOrigin: "322px 120px" }} /></g>
      <g className="sf-a-float" style={D(1.6)}><rect x="300" y="220" width="250" height="210" fill="var(--soft)" /><text x="425" y="368" textAnchor="middle" fontSize="130" fontWeight="800" fill="var(--deep)">আ</text></g>
      <path d="M452 60h110v110H452z" fill="none" stroke="var(--pop)" strokeWidth="6" pathLength={1} className="sf-a-draw" /><path d="M96 410h150" stroke="var(--deep)" strokeWidth="14" /><circle cx="270" cy="410" r="9" fill="var(--pop)" className="sf-a-blink" />
    </svg>
  );
}

export const ART: Record<string, (p: P) => React.ReactElement> = { skyline: Skyline, thread: Thread, plate: Plate, cup: Cup, device: Device, code: Code, orbit: Orbit, bloom: Bloom, room: Room, basket: Basket, pulse: Pulse, letters: Letters, route: Route, blueprint: Blueprint, gem: Gem, frames: Frames };
/** `still`: for small pictures in a picker, which move only while pointed at. */
export default function Art({ name, dark, wide, still, className = "" }: { name: string; dark?: boolean; wide?: boolean; still?: boolean; className?: string }) {
  const Scene = ART[name];
  return Scene ? <div aria-hidden className={`sf-art ${dark ? "sf-art-dark" : ""} ${still ? "sf-art-still" : ""} ${className}`}><Scene wide={wide} /></div> : null;
}
