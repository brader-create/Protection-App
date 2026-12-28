import { useEffect, useRef, useState } from 'react';
import { Snowman, Tree } from './ChristmasDecor';

// The New Year's theme's decorations: fireworks over a starry sky, confetti
// and a little snow, fairy lights, a party hat, a live countdown to midnight,
// and a snowy town with a clock tower at the foot of the page. Looks only:
// apart from the countdown (click it for a volley of fireworks) nothing here
// can be clicked or covers the content. Colours come from CSS variables, so
// each piece suits dark and light mode.

// A fixed pseudo-random sequence, so the confetti, stars and lit windows land
// in the same places on every render.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// The current time, updated on each whole `interval` (a second, by default).
function useNow(interval = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer;
    const tick = () => {
      setNow(new Date());
      timer = setTimeout(tick, interval - (Date.now() % interval));
    };
    timer = setTimeout(tick, interval - (Date.now() % interval));
    return () => clearTimeout(timer);
  }, [interval]);
  return now;
}

// Where the year stands: counting down to the next 1 January (local time),
// or celebrating during the first week of January.
function newYearStatus(now) {
  const year = now.getFullYear();
  if (now.getMonth() === 0 && now.getDate() <= 7) return { celebrating: true, year };
  const left = Math.max(0, Math.floor((new Date(year + 1, 0, 1) - now) / 1000));
  return {
    celebrating: false,
    year: year + 1,
    total: left,
    days: Math.floor(left / 86400),
    hours: Math.floor((left % 86400) / 3600),
    minutes: Math.floor((left % 3600) / 60),
    seconds: left % 60,
  };
}

const pad = (n) => String(n).padStart(2, '0');

// Ask the fireworks for a volley: `burst` rockets now, then a faster show
// for `seconds`.
function celebrate(burst = 6, seconds = 6) {
  window.dispatchEvent(new CustomEvent('ny:fireworks', { detail: { burst, seconds } }));
}

// --- Fireworks ---

const DARK_COLORS = ['#ffd166', '#ff5d8f', '#7bdff2', '#b388ff', '#f8f9fa', '#ff9f1c', '#80ffdb', '#ff4d6d', '#fde68a'];
const LIGHT_COLORS = ['#d97706', '#db2777', '#2563eb', '#7c3aed', '#059669', '#dc2626', '#ca8a04', '#0891b2'];
const MAX_SPARKS = 2600;

/**
 * Rockets that rise from the bottom of the window and burst into peonies,
 * rings, gold willows and crackling sparks, leaving fading trails. Every second
 * or so normally, much faster for a celebration (at midnight, or when the
 * countdown is clicked). Drawn on a transparent canvas behind the page; not
 * drawn at all for anyone who asks for less motion.
 */
function Fireworks() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;

    const rand = (a, b) => a + Math.random() * (b - a);
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const isLight = () => document.documentElement.classList.contains('light-mode');

    let width = 0;
    let height = 0;
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    const rockets = [];
    const sparks = [];
    const flashes = [];
    let nextLaunch = 0.3;
    let fastUntil = 0;
    let last = performance.now();
    let frame = 0;

    function launch() {
      // Most go up either side of the page's content, where they show best.
      const side = Math.random();
      const x = side < 0.32
        ? rand(width * 0.03, width * 0.2)
        : side < 0.64
          ? rand(width * 0.8, width * 0.97)
          : rand(width * 0.1, width * 0.9);
      const startY = height + 12;
      const peak = rand(height * 0.16, height * 0.55);
      const g = 320;
      rockets.push({
        x, y: startY, px: x, py: startY,
        vx: rand(-30, 30),
        vy: -Math.sqrt(2 * g * (startY - peak)),
        g,
        color: pick(isLight() ? LIGHT_COLORS : DARK_COLORS),
      });
    }

    function burst(r) {
      const colors = isLight() ? LIGHT_COLORS : DARK_COLORS;
      const type = pick(['peony', 'peony', 'ring', 'willow', 'crackle', 'double', 'peony']);
      const second = pick(colors);
      const room = Math.max(0, MAX_SPARKS - sparks.length);
      const count = Math.min(room, type === 'ring' ? 60 : type === 'willow' ? 90 : 115);
      const speed = rand(150, 245) * Math.min(1.3, Math.max(0.7, height / 800));
      flashes.push({ x: r.x, y: r.y, age: 0, color: r.color, size: speed * 0.45 });
      for (let i = 0; i < count; i++) {
        const angle = type === 'ring' ? (i / count) * Math.PI * 2 : Math.random() * Math.PI * 2;
        const v = type === 'ring' ? speed : speed * (0.25 + 0.75 * Math.sqrt(Math.random()));
        const willow = type === 'willow';
        sparks.push({
          x: r.x, y: r.y,
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v,
          age: 0,
          life: willow ? rand(2.2, 3.1) : rand(1.1, 1.9),
          drag: willow ? 1.9 : 1.15,
          gravity: willow ? 70 : 110,
          color: willow ? (isLight() ? '#b45309' : '#ffd166') : type === 'double' && i % 2 ? second : r.color,
          width: willow ? 1.6 : 2.3,
          crackle: type === 'crackle',
        });
      }
    }

    function onCelebrate(event) {
      const { burst: count = 6, seconds = 6 } = event.detail || {};
      for (let i = 0; i < count; i++) launch();
      fastUntil = performance.now() + seconds * 1000;
    }
    window.addEventListener('ny:fireworks', onCelebrate);
    window.addEventListener('resize', resize);

    // A welcome volley as the theme comes on.
    for (let i = 0; i < 3; i++) launch();

    // Midnight on New Year's Eve, if the page is open: a minute and a half
    // of the full show.
    const now = new Date();
    const untilMidnight = new Date(now.getFullYear() + 1, 0, 1) - now;
    const midnight = untilMidnight < 2147483647
      ? setTimeout(() => celebrate(14, 90), untilMidnight)
      : null;

    function draw(t) {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;

      // Fade what's there, leaving trails, without darkening the sky behind.
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, dt * 6)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = isLight() ? 'source-over' : 'lighter';

      nextLaunch -= dt;
      if (nextLaunch <= 0) {
        const fast = t < fastUntil;
        const volley = fast ? 1 + Math.floor(Math.random() * 3) : Math.random() < 0.2 ? 2 : 1;
        for (let i = 0; i < volley; i++) launch();
        // Wider windows get a few more.
        const scale = 1400 / Math.max(900, width);
        nextLaunch = fast ? rand(0.12, 0.32) : rand(0.45, 1.35) * scale;
      }

      ctx.lineCap = 'round';
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.px = r.x;
        r.py = r.y;
        r.vy += r.g * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        ctx.globalAlpha = isLight() ? 0.6 : 0.9;
        ctx.strokeStyle = isLight() ? '#b45309' : '#fff3c4';
        ctx.lineWidth = isLight() ? 1.4 : 2;
        ctx.beginPath();
        ctx.moveTo(r.px, r.py);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
        if (r.vy >= -15) {
          burst(r);
          rockets.splice(i, 1);
        }
      }

      // The flash of each burst: a quick soft glow.
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        f.age += dt;
        if (f.age > 0.3) {
          flashes.splice(i, 1);
          continue;
        }
        const glow = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.size);
        glow.addColorStop(0, f.color);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = (1 - f.age / 0.3) * (isLight() ? 0.25 : 0.45);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += dt;
        if (s.age >= s.life) {
          sparks.splice(i, 1);
          continue;
        }
        const slow = Math.exp(-s.drag * dt);
        s.vx *= slow;
        s.vy = s.vy * slow + s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.crackle && Math.random() < 0.45) continue;
        // A short streak behind each spark, longer the faster it moves.
        const fade = 1 - s.age / s.life;
        ctx.globalAlpha = Math.max(0, fade * fade * 0.6 + fade * 0.4);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.width;
        ctx.beginPath();
        ctx.moveTo(s.x - s.vx * 0.045, s.y - s.vy * 0.045);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      if (midnight) clearTimeout(midnight);
      window.removeEventListener('ny:fireworks', onCelebrate);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="ny-fireworks" />;
}

// --- The sky ---

const CONFETTI = (() => {
  const rand = seeded(43);
  const colors = ['#facc15', '#f472b6', '#a78bfa', '#38bdf8', '#e5e7eb', '#fb923c', '#34d399'];
  return Array.from({ length: 34 }, () => ({
    left: rand() * 100,
    w: 5 + rand() * 4,
    h: 9 + rand() * 6,
    fall: 9 + rand() * 12,
    delay: -rand() * 22,
    sway: 2 + rand() * 3,
    spin: 1.2 + rand() * 2.2,
    color: colors[Math.floor(rand() * colors.length)],
  }));
})();

// A lighter snowfall than Christmas: it's still winter.
const SNOW = (() => {
  const rand = seeded(17);
  return Array.from({ length: 22 }, () => ({
    left: rand() * 100,
    size: 8 + rand() * 12,
    fall: 12 + rand() * 14,
    delay: -rand() * 26,
    sway: 3 + rand() * 3,
    opacity: 0.4 + rand() * 0.5,
  }));
})();

const STARS = (() => {
  const rand = seeded(71);
  return Array.from({ length: 46 }, () => ({
    left: rand() * 100,
    top: rand() * 72,
    size: 1 + rand() * 2.2,
    delay: -rand() * 4,
    twinkle: 2 + rand() * 3,
  }));
})();

/** The sky behind the page: stars, fireworks, confetti and a little snow. */
export function NewYearBackdrop() {
  return (
    <div className="ny-backdrop" aria-hidden="true">
      {STARS.map((star, i) => (
        <span
          key={`s${i}`}
          className="ny-star"
          style={{
            left: `${star.left}%`,
            top: `${star.top}%`,
            width: star.size,
            height: star.size,
            animationDelay: `${star.delay}s`,
            animationDuration: `${star.twinkle}s`,
          }}
        />
      ))}
      <Fireworks />
      {SNOW.map((flake, i) => (
        <span
          key={`f${i}`}
          className="ny-flake"
          style={{
            left: `${flake.left}%`,
            fontSize: flake.size,
            opacity: flake.opacity,
            animationDuration: `${flake.fall}s`,
            animationDelay: `${flake.delay}s`,
          }}
        >
          <span className="ny-sway" style={{ animationDuration: `${flake.sway}s` }}>❄</span>
        </span>
      ))}
      {CONFETTI.map((piece, i) => (
        <span
          key={`c${i}`}
          className="ny-confetti"
          style={{ left: `${piece.left}%`, animationDuration: `${piece.fall}s`, animationDelay: `${piece.delay}s` }}
        >
          <span className="ny-sway" style={{ animationDuration: `${piece.sway}s` }}>
            <i
              style={{
                width: piece.w,
                height: piece.h,
                background: piece.color,
                animationDuration: `${piece.spin}s`,
              }}
            />
          </span>
        </span>
      ))}
    </div>
  );
}

// --- Header ---

/** Warm white and gold fairy lights along the foot of the header. */
export function NewYearLights() {
  return (
    <div className="ny-lights" aria-hidden="true">
      {Array.from({ length: 56 }, (_, i) => (
        <span key={i} className="ny-socket">
          <i className={`ny-bulb ny-bulb-${i % 3}`} style={{ animationDelay: `${(i % 5) * 0.47}s` }} />
        </span>
      ))}
    </div>
  );
}

/** A striped party hat perched on the logo. */
export function PartyHat() {
  return (
    <svg className="party-hat" viewBox="0 0 30 34" aria-hidden="true">
      <polygon points="3,30 27,30 15,3" fill="#7c3aed" />
      <polygon points="15,3 21,16.5 18,23 12,23 9,16.5" fill="#6d28d9" opacity="0.55" />
      <polygon points="7.8,21 22.2,21 20.4,17 9.6,17" fill="#facc15" />
      <polygon points="11.4,13 18.6,13 17.2,9.8 12.8,9.8" fill="#facc15" />
      <rect x="2" y="28" width="26" height="4.5" rx="2.2" fill="#fde68a" />
      <circle cx="15" cy="3.5" r="3.4" fill="#fde047" />
      <path d="M15 0 L15 -4 M12 1 L9.5 -2 M18 1 L20.5 -2" stroke="#fde047" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The countdown to midnight in days, hours, minutes and seconds, in the middle
 * of the header on wide screens. During the first week of January it wishes a
 * happy new year instead. Click it for a volley of fireworks.
 */
export function NewYearClock() {
  const status = newYearStatus(useNow());
  const final = !status.celebrating && status.total <= 60;

  return (
    <button
      type="button"
      onClick={() => celebrate(8, 5)}
      className={`ny-clock ${final ? 'ny-clock-final' : ''}`}
      title="Click for fireworks"
    >
      {status.celebrating ? (
        <span className="ny-clock-cheer">
          <span aria-hidden="true">🎉 </span>Happy New Year {status.year}!<span aria-hidden="true"> 🥂</span>
        </span>
      ) : (
        <>
          <span className="ny-clock-label">
            Countdown to <b>{status.year}</b>
          </span>
          <span className="ny-clock-units" aria-label={`${status.days} days, ${status.hours} hours, ${status.minutes} minutes and ${status.seconds} seconds until ${status.year}`}>
            {[
              [status.days, 'days'],
              [status.hours, 'hrs'],
              [status.minutes, 'min'],
              [status.seconds, 'sec'],
            ].map(([value, label], i) => (
              <span key={label} className="ny-clock-group" aria-hidden="true">
                {i > 0 && <span className="ny-clock-colon">:</span>}
                <span className="ny-clock-unit">
                  <span className="ny-clock-num">{pad(value)}</span>
                  <span className="ny-clock-unit-label">{label}</span>
                </span>
              </span>
            ))}
          </span>
        </>
      )}
    </button>
  );
}

/** The same countdown, compact, under the header on narrower screens. */
export function NewYearCountdown() {
  const status = newYearStatus(useNow());
  return (
    <button type="button" className="ny-countdown" onClick={() => celebrate(6, 4)} title="Click for fireworks">
      {status.celebrating
        ? `🎉 Happy New Year ${status.year}!`
        : `🎆 ${status.days}d ${pad(status.hours)}:${pad(status.minutes)}:${pad(status.seconds)} until ${status.year}`}
    </button>
  );
}

// Sparkles around the edge of the 🎆 button, clockwise from the top: two on
// each side and one on each rounded corner, as % of the button.
const TOGGLE_SPARKS = [
  [35, 0, 'gold', 0], [65, 0, 'pink', 1.5],
  [91.5, 8.5, 'silver', 0.6],
  [100, 35, 'gold', 2.4], [100, 65, 'violet', 1.0],
  [91.5, 91.5, 'silver', 2.9],
  [65, 100, 'gold', 1.7], [35, 100, 'pink', 0.3],
  [8.5, 91.5, 'silver', 2.1],
  [0, 65, 'gold', 0.8], [0, 35, 'violet', 2.6],
  [8.5, 8.5, 'silver', 1.2],
];

/** Tiny sparkles that glint around the 🎆 button while the theme is off. */
export function ToggleSparkles() {
  return (
    <span className="toggle-sparkles" aria-hidden="true">
      {TOGGLE_SPARKS.map(([x, y, color, delay], i) => (
        <i
          key={i}
          className={`toggle-spark-${color}`}
          style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${delay}s` }}
        />
      ))}
    </span>
  );
}

// --- Best Mix card ---

/**
 * A glittering gold frame for the Best Mix card, with sparkles at its corners
 * and two champagne flutes clinking at the top. Shown only with this theme.
 */
export function NewYearCardDecor() {
  return (
    <>
      <span className="ny-frame" aria-hidden="true" />
      <span className="ny-frame-sparkles" aria-hidden="true">
        <i /><i /><i /><i />
      </span>
      <svg className="ny-cheers" viewBox="0 0 56 36" aria-hidden="true">
        <g transform="rotate(-16 20 30)">
          <path d="M13 3 H25 L22.5 17 Q19 21 15.5 17 Z" fill="#fef3c7" opacity="0.55" stroke="#fbbf24" strokeWidth="1" />
          <path d="M13.8 7.5 H24.2 L22.5 17 Q19 21 15.5 17 Z" fill="#facc15" />
          <rect x="18.3" y="19" width="1.4" height="11" fill="#fde68a" />
          <rect x="14.5" y="29.5" width="9" height="1.8" rx="0.9" fill="#fde68a" />
          <circle cx="17" cy="12" r="0.9" fill="#fffbeb" />
          <circle cx="20.5" cy="9.8" r="0.7" fill="#fffbeb" />
        </g>
        <g transform="rotate(16 36 30)">
          <path d="M31 3 H43 L40.5 17 Q37 21 33.5 17 Z" fill="#fef3c7" opacity="0.55" stroke="#fbbf24" strokeWidth="1" />
          <path d="M31.8 7.5 H42.2 L40.5 17 Q37 21 33.5 17 Z" fill="#facc15" />
          <rect x="36.3" y="19" width="1.4" height="11" fill="#fde68a" />
          <rect x="32.5" y="29.5" width="9" height="1.8" rx="0.9" fill="#fde68a" />
          <circle cx="35" cy="11" r="0.9" fill="#fffbeb" />
          <circle cx="38.5" cy="13.5" r="0.7" fill="#fffbeb" />
        </g>
        <path d="M28 1 L28 -3 M24.5 2 L22 -1 M31.5 2 L34 -1" stroke="#fde047" strokeWidth="1.4" strokeLinecap="round" className="ny-clink" />
      </svg>
    </>
  );
}

// --- The town at the foot of the page ---

// Buildings left and right of the clock tower: [x, width, roof height, roof].
const BUILDINGS = [
  [840, 44, 100, 'peak'], [886, 40, 86, 'flat'], [928, 54, 74, 'flat'], [984, 40, 94, 'peak'],
  [1026, 62, 62, 'flat'], [1090, 44, 90, 'peak'], [1136, 42, 78, 'flat'],
  [1222, 46, 80, 'flat'], [1270, 42, 96, 'peak'], [1314, 64, 64, 'flat'], [1380, 40, 92, 'peak'],
  [1422, 54, 78, 'flat'], [1478, 42, 100, 'peak'], [1522, 48, 88, 'flat'],
];
const BASE = 160;

const WINDOWS = (() => {
  const rand = seeded(5);
  const list = [];
  BUILDINGS.forEach(([x, w, top]) => {
    const cols = Math.max(2, Math.floor((w - 8) / 10));
    const gap = (w - cols * 5) / (cols + 1);
    for (let y = top + 9; y < 136; y += 12) {
      for (let c = 0; c < cols; c++) {
        list.push({ x: x + gap + c * (5 + gap), y, lit: rand() < 0.62 });
      }
    }
  });
  return list;
})();

// Pennants along a sagging string from (x0, y0) to (x2, y2).
function bunting(x0, y0, x1, y1, x2, y2, count) {
  const colors = ['#facc15', '#a855f7', '#e5e7eb', '#ec4899'];
  return Array.from({ length: count }, (_, i) => {
    const t = (i + 0.5) / count;
    const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * x1 + t ** 2 * x2;
    const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * y1 + t ** 2 * y2;
    return { x, y, color: colors[i % colors.length] };
  });
}
const FLAGS_LEFT = bunting(910, 88, 966, 104, 1032, 64, 7);
const FLAGS_RIGHT = bunting(1374, 66, 1430, 94, 1488, 102, 6);

// The clock tower shows the real time.
function TownClock({ cx, cy }) {
  const now = useNow(30000);
  const minutes = now.getMinutes();
  const hourAngle = ((now.getHours() % 12) + minutes / 60) * 30;
  const minuteAngle = minutes * 6;
  return (
    <g>
      <circle cx={cx} cy={cy} r="12.5" className="ny-clock-face" />
      {Array.from({ length: 12 }, (_, i) => (
        <line
          key={i}
          x1={cx}
          y1={cy - 10.5}
          x2={cx}
          y2={cy - (i % 3 === 0 ? 8 : 9.2)}
          transform={`rotate(${i * 30} ${cx} ${cy})`}
          className="ny-clock-tick"
        />
      ))}
      <line x1={cx} y1={cy} x2={cx} y2={cy - 6} transform={`rotate(${hourAngle} ${cx} ${cy})`} className="ny-clock-hand" strokeWidth="2" />
      <line x1={cx} y1={cy} x2={cx} y2={cy - 9.5} transform={`rotate(${minuteAngle} ${cx} ${cy})`} className="ny-clock-hand" strokeWidth="1.3" />
      <circle cx={cx} cy={cy} r="1.3" className="ny-clock-pin" />
    </g>
  );
}

function LampPost({ x, y }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cx="0" cy="-34" r="12" className="ny-lamp-glow" />
      <rect x="-1.2" y="-32" width="2.4" height="32" className="ny-lamp-post" />
      <rect x="-4" y="-38" width="8" height="7" rx="1.5" className="ny-lamp-post" />
      <rect x="-2.6" y="-36.5" width="5.2" height="4.5" rx="1" fill="#fde68a" />
      <rect x="-5" y="-40" width="10" height="2" rx="1" className="scene-snow" />
    </g>
  );
}

/**
 * The town on New Year's Eve, above the footer: snowy hills and pine woods,
 * houses with lit windows, bunting, a "year" sign and a clock tower showing
 * the time. Same size and cropping as the Christmas village.
 */
export function NewYearScene() {
  const status = newYearStatus(useNow(60000));
  return (
    <div className="winter-scene" aria-hidden="true">
      <svg viewBox="0 0 2400 190" preserveAspectRatio="xMidYMax slice">
        <path
          d="M0 112 C160 100 390 150 480 128 C660 84 840 108 1020 96 S1360 70 1560 98 S1810 82 1920 100 C2030 118 2200 84 2400 100 V190 H0 Z"
          className="scene-far"
        />
        <Tree x={70} y={116} s={0.85} far />
        <Tree x={200} y={123} s={1} far />
        <Tree x={330} y={135} s={0.8} far />
        <Tree x={570} y={118} s={0.8} far />
        <Tree x={615} y={112} s={1} far />
        <Tree x={700} y={104} s={0.8} far />
        <Tree x={1700} y={110} s={0.9} far />
        <Tree x={1780} y={112} s={0.8} far />
        <Tree x={1860} y={104} s={1} far />
        <Tree x={2010} y={111} s={0.9} far />
        <Tree x={2140} y={106} s={1.05} far />
        <Tree x={2330} y={102} s={0.8} far />

        {/* The town */}
        {BUILDINGS.map(([x, w, top, roof], i) => (
          <g key={i}>
            <rect x={x} y={top} width={w} height={BASE - top} className={`ny-bldg ny-bldg-${i % 3}`} />
            {roof === 'peak' ? (
              <>
                <polygon points={`${x - 2},${top} ${x + w / 2},${top - 14} ${x + w + 2},${top}`} className={`ny-roof ny-roof-${i % 2}`} />
                <polygon points={`${x - 3},${top + 0.5} ${x + w / 2},${top - 15} ${x + w + 3},${top + 0.5} ${x + w - 4},${top + 0.5} ${x + w / 2},${top - 10} ${x + 4},${top + 0.5}`} className="scene-snow" />
              </>
            ) : (
              <rect x={x - 1} y={top - 3} width={w + 2} height="4" rx="1.5" className="scene-snow" />
            )}
          </g>
        ))}
        {WINDOWS.map((win, i) => (
          <rect key={i} x={win.x} y={win.y} width="5" height="6" rx="0.6" className={win.lit ? 'ny-window ny-window-lit' : 'ny-window'} />
        ))}

        {/* Clock tower */}
        <rect x="1180" y="34" width="40" height={BASE - 34} className="ny-tower" />
        <polygon points="1176,35 1200,12 1224,35" className="ny-roof ny-roof-0" />
        <polygon points="1175,35.5 1200,11 1225,35.5 1219,35.5 1200,17 1181,35.5" className="scene-snow" />
        <rect x="1176" y="70" width="48" height="4" rx="1.5" className="scene-snow" />
        <TownClock cx={1200} cy={52} />
        <rect x="1192" y="84" width="16" height="22" rx="8" className="ny-window ny-window-lit" />

        {/* Bunting and the year in lights */}
        <path d="M910 88 Q966 104 1032 64" className="ny-string" />
        <path d="M1374 66 Q1430 94 1488 102" className="ny-string" />
        {[...FLAGS_LEFT, ...FLAGS_RIGHT].map((flag, i) => (
          <polygon key={i} points={`${flag.x - 3.5},${flag.y} ${flag.x + 3.5},${flag.y} ${flag.x},${flag.y + 8}`} fill={flag.color} />
        ))}
        <rect x="1322" y="44" width="2" height="20" className="ny-lamp-post" />
        <rect x="1368" y="44" width="2" height="20" className="ny-lamp-post" />
        <text x="1346" y="58" textAnchor="middle" className="ny-sign">{status.year}</text>

        <path
          d="M0 150 C150 138 370 177 480 160 C700 126 960 150 1200 138 S1640 118 1920 150 C2060 166 2240 128 2400 140 V190 H0 Z"
          className="scene-near"
        />
        <Tree x={175} y={157} s={1.7} lights="gold" star />
        <Tree x={300} y={165} s={1.1} />
        <Tree x={400} y={170} s={1.3} lights="gold" />
        <Tree x={540} y={157} s={1.5} lights="gold" />
        <Tree x={640} y={150} s={1.15} />
        <LampPost x={760} y={144} />
        <LampPost x={1610} y={131} />
        <Snowman x={1660} y={134} partyHat />
        <Tree x={1760} y={140} s={1.4} lights="gold" star />
        <Tree x={1860} y={148} s={1.1} />
        <Tree x={2060} y={158} s={1.5} lights="gold" star />
        <Tree x={2200} y={149} s={1.2} />
        <Tree x={2370} y={144} s={1.4} lights="gold" />
      </svg>
    </div>
  );
}
