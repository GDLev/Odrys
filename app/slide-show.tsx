import type { CSSProperties } from 'react';

// Each drawing uses its own page coordinates. The sketch and final artwork
// share the same geometry so the scan can cross them without a visible shift.
function Bars() {
  return <>
    <rect x="18" y="18" width="96" height="10" rx="3" className="art-ink" />
    <path d="M21 43h68M21 57h78" className="art-copy" />
    <rect x="18" y="90" width="44" height="26" rx="4" className="art-line" />
    <path d="M66 103h26M158 18v104h84" className="art-line" />
    <rect x="96" y="90" width="44" height="26" rx="4" className="art-line" />
    {[46, 66, 86].map((h,i) => <rect key={h} x={168+22*i} y={122-h} width="14" height={h} className="art-accent" />)}
  </>;
}

function Report() {
  return <>
    <rect x="14" y="14" width="68" height="8" rx="2" className="art-ink" />
    <path d="M16 33h78M16 43h53" className="art-copy" />
    <circle cx="56" cy="85" r="24" fill="none" stroke="#dededc" strokeWidth="13" />
    <path d="M56 61a24 24 0 1 1-22.55 32.2" fill="none" stroke="var(--accent)" strokeWidth="13" />
    <path d="M32 132h62M32 146h43" className="art-copy" />
    <circle cx="18" cy="132" r="4" className="art-accent" />
    <circle cx="18" cy="146" r="4" className="art-ink" />
  </>;
}

function Hierarchy() {
  return <>
    <rect x="14" y="14" width="74" height="8" rx="2" className="art-ink" />
    <path d="M104 60v21M38 94V81h132v13M104 81v13" className="art-line" />
    <rect x="76" y="36" width="56" height="24" rx="4" className="art-accent" />
    <path d="M90 48h28" stroke="white" strokeWidth="4" strokeLinecap="round" />
    {[38,104,170].map(x => <g key={x}>
      <rect x={x-24} y="94" width="48" height="24" rx="4" className="art-line" />
      <path d={`M${x-10} 106h20M${x-15} 132h30`} className="art-copy" />
    </g>)}
  </>;
}

function Trend() {
  return <>
    <rect x="16" y="16" width="72" height="9" rx="2" className="art-ink" />
    <path d="M18 37h43" className="art-copy" />
    <path d="M20 60h116M20 84h116M20 108h116" stroke="#e6e6e4" strokeWidth="2" />
    <path d="M20 54v77h118" className="art-line" />
    <path d="M30 114l27-29 22 12 23-25 28-14" stroke="var(--accent)" strokeWidth="3" fill="none" />
    {[[30,114],[57,85],[79,97],[102,72],[130,58]].map(([x,y]) =>
      <circle key={x} cx={x} cy={y} r="5" className="art-accent" />)}
  </>;
}

function Timeline() {
  return <>
    <rect x="18" y="14" width="88" height="8" rx="2" className="art-ink" />
    <path d="M18 68h240m-6-6 6 6-6 6" className="art-line" />
    {[40,104,168,232].map((x,i) => {
      const dir = i%2 ? 1 : -1;
      return <g key={x} transform={`translate(${x} 68)`}>
        <path d={`M0 0v${dir*18}`} className="art-line" />
        <path d={`M-18 ${dir*27}h36M-18 ${dir*37}h22`} className="art-copy" />
        <circle r="7" className={i%2 ? 'art-ink' : 'art-accent'} />
      </g>;
    })}
  </>;
}

function Classroom() {
  return (
    <g className="art-room" strokeLinejoin="round" strokeLinecap="round">
      <rect x="-40" y="-24" width="400" height="248" fill="#e4e5e3" />
      <path d="M-40-24h400l-79 48H36zM-40 224h400l-79-79H36z" fill="#d5d7d6" />
      <path d="M36 24h245v121H36z" fill="#f3f3f0" stroke="#cacdcd" />
      <path d="M-40-24l76 48M360-24l-79 48M-40 224l76-79m324 79-79-79" stroke="#c3c6c7" />
      <g className="art-lectern">
        <path d="M234 115h26v36h-26z" fill="#c6c9cc" stroke="#81868c" />
        <path d="M231 115h32m-19 0-3-10 5-4" fill="none" stroke="#545861" strokeWidth="2.5" />
      </g>
      {[0,1].map(row => (
        <g key={row} transform={`translate(${row ? -30 : 0} ${row ? 180 : 154})`}>
          <path d="M0 5h360" stroke="#90969c" strokeWidth="5" />
          {[0,1,2,3,4,5].map(i => (
            <rect key={i} x={i*62-15} y="0" width="45" height="27" rx="6"
              fill={row ? '#767e8b' : '#b4bac2'} stroke="#e4e5e3" strokeWidth="2" />
          ))}
        </g>
      ))}
    </g>
  );
}

function CameraFrame() {
  return (
    <g className="art-camera" fill="none" stroke="white" strokeWidth="2">
      <rect x="10" y="10" width="300" height="180" rx="18" stroke="#191b21" strokeWidth="7" />
      <path d="M19 87v26" stroke="#191b21" strokeWidth="6" strokeLinecap="round" />
      <rect x="264" y="14" width="42" height="172" rx="12" fill="#191b21" fillOpacity=".76" stroke="none" />
      <circle cx="285" cy="100" r="15" />
      <circle className="art-shutter" cx="285" cy="100" r="11.5" fill="#fff" stroke="none" />
      <path d="M287 32l-9 12h6l-1 8 9-12h-6z" strokeLinejoin="round" strokeWidth="1.6" />
      <rect x="277" y="150" width="16" height="16" rx="3" />
      <path d="M278 162l5-5 4 4 2-2 3 3" strokeWidth="1.5" />
      <path className="art-focus" d="M50 44V28h16m144 0h16v16m0 83v16h-16m-144 0H50v-16"
        stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
    </g>
  );
}

const slides = [
  { drawing: Bars, width: 260, height: 144, skew: -2.5 },
  { drawing: Report, width: 112, height: 164, skew: 1.8 },
  { drawing: Hierarchy, width: 208, height: 150, skew: 2.4 },
  { drawing: Trend, width: 156, height: 156, skew: -1.7 },
  { drawing: Timeline, width: 276, height: 120, skew: 2 },
];

export default function SlideShow() {
  return (
    <svg viewBox="0 0 320 200" className="block h-auto w-full" id="heroArt">
      <defs>
        <clipPath id="room-frame"><rect width="320" height="200" rx="14" /></clipPath>
      </defs>
      <rect className="art-ground" width="320" height="200" rx="14" />
      {slides.map(({ drawing: Drawing, width, height, skew }, i) => {
        const clip = `hero-reveal-${i}`;
        const style = {
          '--skew': `${skew}deg`,
          '--page-width': `${width}px`,
          '--offset': i - slides.length,
        } as CSSProperties;
        return (
          <g className="art-slide" key={clip} style={style}>
            <g className="art-photo">
              <g clipPath="url(#room-frame)">
                <g className="art-scene">
                  <Classroom />
                  <g className="art-page">
                    <g className="art-screen">
                      <rect x="10" y="6" width="300" height="188" fill="#fbfcfc" />
                      <path d="M6 6h308M9 194h302" stroke="#525762" strokeWidth="6" strokeLinecap="round" />
                      <path d="M160 197v8" stroke="#525762" strokeWidth="2" />
                    </g>
                    <g transform={`translate(${160-width/2} ${100-height/2})`}>
                      <defs>
                        <clipPath id={clip} clipPathUnits="userSpaceOnUse">
                          <rect className="art-reveal" width={width} height={height} />
                        </clipPath>
                      </defs>
                      <rect className="art-board" width={width} height={height} rx="3" />
                      <rect className="art-tint" x="1" y="1" width={width-2} height={height-2} rx="2" />
                      <g className="art-raw"><Drawing /></g>
                      <g className="art-vec" clipPath={`url(#${clip})`}>
                        <rect x="1" y="1" width={width-2} height={height-2} rx="2" fill="#fff" />
                        <Drawing />
                      </g>
                      <g className="art-crop" fill="white" stroke="var(--accent)" strokeWidth="2">
                        <rect width={width} height={height} fill="none" />
                        {[[0,0],[width,0],[width,height],[0,height]].map(([x,y],corner) =>
                          <circle key={corner} cx={x} cy={y} r="5" />)}
                      </g>
                      <rect className="art-scan" y="-3" width="2" height={height+6} rx="1" />
                    </g>
                  </g>
                </g>
              </g>
              <rect className="art-print" x="3" y="3" width="314" height="194" rx="12" fill="none" stroke="white" strokeWidth="7" />
            </g>
            <CameraFrame />
            <rect className="art-flash" width="320" height="200" fill="white" rx="14" />
          </g>
        );
      })}
    </svg>
  );
}
