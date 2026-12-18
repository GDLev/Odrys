'use client';

import { useEffect, useRef } from 'react';
import { mountOdrys } from '../js/app.js';

const sectionTitle = 'text-[length:clamp(24px,1.4vw+18px,32px)] leading-[1.1]';

export default function Odrys() {
  const appRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const app = appRef.current;
    if (app) return mountOdrys(app);
  }, []);

  return (
    <div ref={appRef} className="contents">
      <Header />
      <main id="main" tabIndex={-1}>
        <Start />
        <Camera />
        <Crop />
        <Processing />
        <Result />
      </main>
      <div className="toast" id="toast" role="status" aria-live="polite"></div>
    </div>
  );
}

function Header() {
  return (
    <header className="bar sticky top-0 z-10 h-(--nav) border-0 border-b border-solid border-divider bg-page">
      <div className="wrap bar__in flex h-full items-center justify-between gap-4">
        <a className="skip-link" href="#main">Skip to content</a>
        <a className="brand" href="./" data-action="home" aria-label="Odrys, home">
          <svg className="brand__mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" /><path d="M8 10l16-2v16l-16-2z" /><circle cx="24" cy="8" r="3" /></svg>
          <span>Odrys</span>
        </a>
        <div className="bar__actions flex items-center gap-2.5">
          <button className="btn btn--secondary btn--sm" data-action="new" aria-label="New photo" data-show="result">
            <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg><span>New photo</span>
          </button>
          <button className="btn language" id="language" aria-label="Przełącz na polski" title="Przełącz na polski">
            <svg className="flag-pl" viewBox="0 0 30 20" aria-hidden="true">
              <path fill="#fff" d="M0 0h30v20H0z" /><path fill="#dc143c" d="M0 10h30v10H0z" />
            </svg>
            <svg className="flag-en" viewBox="0 0 30 20" aria-hidden="true">
              <path fill="#012169" d="M0 0h30v20H0z" />
              <path stroke="white" strokeWidth="5" d="M0 0l30 20M0 20L30 0" />
              <path stroke="#c8102e" strokeWidth="2" d="M0 0l30 20M0 20L30 0" />
              <path stroke="white" strokeWidth="7" d="M15 0v20M0 10h30" />
              <path stroke="#c8102e" strokeWidth="4" d="M15 0v20M0 10h30" />
            </svg>
          </button>
          <a className="btn btn--secondary btn--sm source" href="https://github.com/GDLev/Odrys" target="_blank" rel="noopener noreferrer" aria-label="Source code on GitHub" title="Source code on GitHub">
            <img className="size-[18px] flex-none object-contain" src="/assets/github-mark.svg" width="18" height="18" alt="" />
            <span>Source Code</span>
          </a>
        </div>
      </div>
    </header>
  );
}

function Start() {
  return (
    <section className="view view--start" data-view="start" aria-labelledby="h-start">
      <div className="wrap start grid gap-8 pt-10 pb-12 lg:min-h-[calc(100svh-var(--nav))] lg:grid-cols-[repeat(12,1fr)] lg:items-start lg:gap-6 lg:py-14">
        <div className="start__copy @container lg:col-start-1 lg:col-span-6 lg:pr-12">
          <h1 id="h-start" className="text-[length:clamp(34px,min(5.2vw+12px,12cqi),68px)] leading-[1.02] tracking-[-0.04em]" data-enter>
            <span className="block">Straighten photos.</span>{' '}
            <span className="block text-muted">Clean them up.</span>
          </h1>
          <div className="hero-uses-window mt-3 text-[17px] font-medium text-[color:var(--accent)]" data-enter>
            <ul className="hero-uses m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0" aria-label="Example uses" role="list">
              <li>For notes</li>
              <li>For slides</li>
              <li>For whiteboard photos</li>
              <li className="hero-use-repeat hidden" aria-hidden="true">For notes</li>
            </ul>
          </div>
          <p className="lead mt-5 max-w-[46ch] text-[18px] leading-[1.55]" data-enter>Correct perspective, even out lighting and reduce color casts. Copy the cleaned image, export it or select the text it contains.</p>
          <ul className="facts mt-7 mb-0 grid list-none gap-2.5 p-0" data-enter>
            <li className="flex items-center gap-3"><svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7V5h16v2M9 19h6M12 5v14" /></svg>Polish and English text recognition</li>
            <li className="flex items-center gap-3"><svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v12M8 12l4 4 4-4M5 19h14" /></svg>PNG exports up to 1,800 px</li>
            <li className="flex items-center gap-3"><svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>Your photos stay on your device</li>
          </ul>
        </div>

        <div className="drop relative flex flex-col items-center gap-4 rounded-[20px] border border-solid border-divider bg-paper p-4 text-center lg:col-start-7 lg:col-span-6 lg:gap-5 lg:p-6" id="drop" data-enter>
          <div className="drop__art w-full" aria-hidden="true">
            <svg viewBox="0 0 320 200" className="block h-auto w-full" id="heroArt">
              <rect className="art-ground" width="320" height="200" rx="14" />
              <g className="art-page">
                <defs>
                  <clipPath id="hero-clean-reveal" clipPathUnits="userSpaceOnUse">
                    <rect className="art-reveal" width="290" height="200" />
                  </clipPath>
                </defs>
                <rect className="art-board" x="30" y="28" width="260" height="144" rx="3" />
                <g className="art-raw">
                  <path className="art-raw-s" d="M48 51l95-1M48 71l73 1M48 85l83-1M48 119l44-1-1 26-43 1zM96 131h26M126 118l44 1-1 25-43-1zM188 46l1 104 83-1M205 148l-1-43M227 148l1-63M249 148l-1-83" />
                </g>
                <g className="art-vec" clipPath="url(#hero-clean-reveal)">
                  <rect x="31" y="29" width="258" height="142" rx="2" fill="#fff" />
                  <rect x="48" y="46" width="96" height="10" rx="3" className="art-ink" />
                  <rect x="48" y="68" width="74" height="6" rx="3" className="art-soft" />
                  <rect x="48" y="82" width="84" height="6" rx="3" className="art-soft" />
                  <rect x="48" y="118" width="44" height="26" rx="4" className="art-line" />
                  <path d="M96 131h26" className="art-line-s" />
                  <rect x="126" y="118" width="44" height="26" rx="4" className="art-line" />
                  <path d="M188 46v104h84" className="art-line-s" />
                  <rect x="198" y="104" width="14" height="46" className="art-accent" />
                  <rect x="220" y="84" width="14" height="66" className="art-accent" />
                  <rect x="242" y="64" width="14" height="86" className="art-accent" />
                </g>
                <rect className="art-scan" x="289" y="25" width="2" height="150" rx="1" />
              </g>
            </svg>
          </div>
          <p className="drop__hint hidden text-[15px] text-muted [@media(pointer:fine)]:block">Drop a photo here or paste with <kbd>Ctrl</kbd>&nbsp;+&nbsp;<kbd>V</kbd></p>
          <div className="flex w-full flex-col gap-3 min-[560px]:flex-row min-[560px]:justify-center">
            <button className="btn btn--primary w-full min-[560px]:w-auto" data-action="camera">
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>Take photo
            </button>
            <button className="btn btn--secondary w-full min-[560px]:w-auto" data-action="pick">
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" /></svg>Choose photo
            </button>
          </div>
        </div>
      </div>
      <input type="file" id="fileInput" accept="image/*" hidden />
      <input type="file" id="cameraInput" accept="image/*" capture="environment" hidden />
    </section>
  );
}

function Camera() {
  return (
    <section className="view view--camera fixed inset-0 z-40 bg-[#0c0c0c]" data-view="camera" aria-label="Camera">
      <video id="video" className="absolute inset-0 size-full object-cover" playsInline muted autoPlay></video>
      <div className="cam__frame pointer-events-none absolute inset-[12%_8%_22%]" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <p className="cam__hint">Fit the area you want to capture inside the frame</p>
      <div className="cam__controls absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+28px)] flex items-center justify-evenly">
        <button className="btn btn--glass" data-action="camera-close" aria-label="Close camera">
          <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <button className="shutter" data-action="shoot" aria-label="Take photo"><span></span></button>
        <button className="btn btn--glass" data-action="pick" aria-label="Choose a photo from your device">
          <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 16l5-5 4 4 3-3 4 4" /></svg>
        </button>
      </div>
    </section>
  );
}

function Crop() {
  return (
    <section className="view view--crop" data-view="crop" aria-labelledby="h-crop">
      <div className="wrap crop grid gap-4 pt-5 pb-[calc(var(--btn-h)+40px+env(safe-area-inset-bottom))] md:pb-12">
        <div className="crop__head">
          <h2 id="h-crop" className={sectionTitle}>Adjust the corners</h2>
          <p className="mt-1.5 max-w-[60ch] text-[15px] text-muted">Drag the handles to the corners of the area you want to keep.<span className="fine-only"> Use the arrow keys to fine-tune the selected corner.</span></p>
        </div>
        <div className="stage relative touch-none select-none justify-self-center rounded-xl" id="stage">
          <canvas id="cropCanvas" className="block rounded-xl"></canvas>
          <svg id="cropOverlay" className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true"></svg>
          <div id="handles"></div>
          <canvas className="loupe" id="loupe" width="240" height="240" aria-hidden="true"></canvas>
        </div>
        <div className="crop__tools flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
          <div className="seg" role="radiogroup" aria-label="Output aspect ratio" id="aspect">
            <button role="radio" aria-checked="true" data-aspect="auto">Auto</button>
            <button role="radio" aria-checked="false" data-aspect="1.7778">16:9</button>
            <button role="radio" aria-checked="false" data-aspect="1.3333">4:3</button>
            <span className="seg__ind" aria-hidden="true"></span>
          </div>
          <div className="flex gap-5">
            <button className="link" data-action="redetect">Detect again</button>
            <button className="link" data-action="fullframe">Full image</button>
          </div>
        </div>
        <div className="dock">
          <button className="btn btn--secondary" data-action="home">Back</button>
          <button className="btn btn--primary" data-action="analyse">Process photo
            <svg className="m-arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
          </button>
        </div>
      </div>
    </section>
  );
}

function Processing() {
  return (
    <section className="view view--work" data-view="work" aria-labelledby="h-work">
      <div className="wrap work grid gap-6 pt-6 pb-12 lg:min-h-[calc(100svh-var(--nav))] lg:grid-cols-[repeat(12,1fr)] lg:items-center">
        <div className="work__img relative overflow-hidden rounded-xl border border-solid border-divider bg-paper lg:col-start-1 lg:col-span-7"><canvas id="workCanvas" className="block h-auto w-full"></canvas><span className="scan" aria-hidden="true"></span></div>
        <div className="work__side lg:col-start-9 lg:col-span-4">
          <h2 id="h-work" className={sectionTitle}>Processing your photo</h2>
          <ol className="steps mt-5 mb-0 grid list-none gap-1 p-0" id="steps" aria-live="polite">
            <li data-step="warp">Straightening the image</li>
            <li data-step="clean">Correcting colors and lighting</li>
            <li data-step="load">Loading text recognition <span className="text-muted">(first use only)</span></li>
            <li data-step="read">Reading text</li>
            <li data-step="shapes">Detecting shapes</li>
            <li data-step="reread">Checking labels</li>
            <li data-step="charts">Rebuilding charts</li>
          </ol>
          <div className="mt-5 h-1 overflow-hidden rounded-sm bg-panel" aria-hidden="true"><span id="meter" className="block size-full origin-left bg-ink"></span></div>
        </div>
      </div>
    </section>
  );
}

function Result() {
  return (
    <section className="view view--result" data-view="result" aria-labelledby="h-result">
      <div className="wrap result grid justify-items-center gap-4 pt-5 pb-[calc(var(--btn-h)+48px+env(safe-area-inset-bottom))] md:pb-8">
        <h2 id="h-result" className="sr-only">Your image is ready</h2>
        <div className="sheet relative w-full overflow-hidden rounded-xl border border-solid border-divider bg-paper" id="sheet">
          <canvas id="cleanCanvas" className="block h-auto w-full" aria-hidden="true"></canvas>
          <div className="textlayer absolute inset-0 leading-none whitespace-pre" id="textLayer" aria-label="Selectable image text"></div>
        </div>
        <div className="result__bar flex w-full flex-wrap items-center justify-between gap-x-5 gap-y-2 md:gap-x-3">
          <div className="result__tools flex flex-wrap items-center gap-x-5 gap-y-2 md:gap-x-[14px]">
            <div className="seg seg--sm" role="radiogroup" aria-label="Image filter" id="filterSeg">
              <button role="radio" aria-checked="true" data-filter="clean">Clean</button>
              <button role="radio" aria-checked="false" data-filter="photo">Photo</button>
              <button role="radio" aria-checked="false" data-filter="mono">Black &amp; white</button>
              <span className="seg__ind" aria-hidden="true"></span>
            </div>
            <label className="switch inline-flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
              <input type="checkbox" id="showText" /><span className="switch__ui" aria-hidden="true"></span>
              <span>Show text</span>
            </label>
          </div>
          <div className="dock dock--result">
            <button className="btn btn--primary" data-action="copy-png">
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg>Copy image
            </button>
            <button className="btn btn--secondary" data-action="download">
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5M4 20h16" /></svg><span id="dlLabel">Download PNG</span>
            </button>
            <button className="btn btn--secondary btn--icon" popoverTarget="moreMenu" aria-label="More options" title="More options">
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></svg>
            </button>
            <div className="menu" id="moreMenu" popover="auto">
              <button data-action="copy-text">Copy text</button>
              <button data-action="download-svgtext">Download SVG with selectable text</button>
              <button data-action="download-svg">Download vector SVG</button>
              <button data-action="copy-svg">Copy SVG code</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
