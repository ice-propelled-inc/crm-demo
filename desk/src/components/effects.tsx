/* Visual effects of the design UI-kit: ambient background, cursor spotlight and 3D tilt, button ripple,
   count-up numbers, confetti and the voice waveform. All of them stop when the user prefers reduced motion. */
import { useEffect, useRef, useState } from 'react';

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Slowly drifting colour blobs, a fading grid and grain behind the desk. */
export function Ambient() {
  return (
    <div className="vm-ambient" aria-hidden="true">
      <div className="blob b1" /><div className="blob b2" /><div className="blob b3" />
      <div className="grid" /><div className="grain" />
    </div>
  );
}

/** One delegated handler for the whole page: spotlight (.vm-spot), 3D tilt (.vm-tilt) and button ripple. */
export function usePointerEffects() {
  useEffect(() => {
    let tilted: HTMLElement | null = null;
    const move = (e: PointerEvent) => {
      const el = e.target as Element | null;
      const off = document.documentElement.classList;
      const spot = off.contains('vm-fx-no-spot') ? null : el?.closest?.('.vm-spot') as HTMLElement | null;
      if (spot) {
        const r = spot.getBoundingClientRect();
        spot.style.setProperty('--mx', `${e.clientX - r.left}px`);
        spot.style.setProperty('--my', `${e.clientY - r.top}px`);
      }
      const tilt = el?.closest?.('.vm-tilt') as HTMLElement | null;
      if (tilted && tilted !== tilt) { tilted.style.setProperty('--rx', '0deg'); tilted.style.setProperty('--ry', '0deg'); }
      tilted = tilt;
      if (tilt && !reducedMotion() && !off.contains('vm-fx-no-tilt')) {
        const r = tilt.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        const k = Number(tilt.dataset.tilt) || 9;
        tilt.style.setProperty('--ry', `${(x * k).toFixed(2)}deg`);
        tilt.style.setProperty('--rx', `${(-y * k).toFixed(2)}deg`);
      }
    };
    const down = (e: PointerEvent) => {
      if (reducedMotion() || document.documentElement.classList.contains('vm-fx-no-ripple')) return;
      const b = (e.target as Element | null)?.closest?.('button[data-ripple]') as HTMLElement | null;
      if (!b || (b as HTMLButtonElement).disabled) return;
      const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2;
      const s = document.createElement('span');
      s.className = 'vm-ripple';
      Object.assign(s.style, { width: `${d}px`, height: `${d}px`, left: `${e.clientX - r.left - d / 2}px`, top: `${e.clientY - r.top - d / 2}px` });
      b.appendChild(s);
      setTimeout(() => s.remove(), 650);
    };
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerdown', down);
    return () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerdown', down); };
  }, []);
}

/** A number that counts up to its value (easeOutQuart, 1.3 s) and then follows changes. */
export function useCountUp(value: number, decimals = 0) {
  const [shown, setShown] = useState(reducedMotion() ? value : 0);
  const from = useRef(reducedMotion() ? value : 0);
  useEffect(() => {
    if (reducedMotion()) { setShown(value); return; }
    const start = from.current, t0 = performance.now(), dur = 1300;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / dur), k = 1 - Math.pow(1 - p, 4);
      const v = start + (value - start) * k;
      from.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  const f = 10 ** decimals;
  return Math.round(shown * f) / f;
}

export function CountUp({ value, decimals = 0, suffix = '' }: { value: number; decimals?: number; suffix?: string }) {
  return <>{useCountUp(value, decimals).toFixed(decimals)}{suffix}</>;
}

/** A burst of confetti from a point of the window. */
export function confetti(x = innerWidth / 2, y = innerHeight / 2, n = 140) {
  if (reducedMotion()) return;
  const c = document.createElement('canvas');
  Object.assign(c.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '200' });
  document.body.appendChild(c);
  const dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const ctx = c.getContext('2d');
  if (!ctx) { c.remove(); return; }
  ctx.scale(dpr, dpr);
  const cols = ['#f5a67e', '#34d399', '#818cf8', '#fcd34d', '#f87171', '#f5efe6'];
  const ps = Array.from({ length: n }, () => {
    const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, r: 3 + Math.random() * 5, c: cols[(Math.random() * cols.length) | 0],
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, round: Math.random() < 0.3, life: 1 };
  });
  let last = performance.now();
  const step = (now: number) => {
    const dt = Math.min(2, (now - last) / 16.7); last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = 0;
    for (const p of ps) {
      p.vy += 0.28 * dt; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= 0.008 * dt;
      if (p.life <= 0 || p.y > innerHeight + 20) continue;
      alive++;
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 1.6); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.r * 0.7, 0, 7); ctx.fill(); } else ctx.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
      ctx.restore();
    }
    if (alive) requestAnimationFrame(step); else c.remove();
  };
  requestAnimationFrame(step);
}

/** Symmetric voice bars on a canvas; the height follows `level` (0–1). `hole` leaves the centre empty (for a button). */
export function Waveform({ level, color = '#10b981', bars = 46, gap = 3, hole = 0, className }: {
  level: number; color?: string; bars?: number; gap?: number; hole?: number; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const target = useRef(level);
  target.current = level;
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const seed = Array.from({ length: bars }, () => Math.random());
    let t = 0, cur = target.current, raf = 0;
    const still = reducedMotion();
    const draw = () => {
      const dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
      if (w) {
        if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
        if (!still) t += 0.06;
        cur += (target.current - cur) * 0.06;
        const bw = (w - gap * (bars - 1)) / bars, mid = h / 2;
        for (let i = 0; i < bars; i++) {
          const centre = Math.abs((i / (bars - 1) - 0.5) * 2);
          if (hole && centre < hole) continue;
          const env = hole ? Math.pow(1 - (centre - hole) / (1 - hole), 0.6) : 1 - Math.pow(centre, 2) * 0.7;
          const n1 = Math.sin(t * (1.3 + seed[i]) + i * 0.7) * 0.5 + 0.5;
          const n2 = Math.sin(t * 2.7 + i * 1.9 + seed[i] * 6) * 0.5 + 0.5;
          const bh = Math.max(2, Math.max(0.06, (0.25 + 0.75 * n1 * n2) * cur * env) * h);
          const g = ctx.createLinearGradient(0, mid - bh / 2, 0, mid + bh / 2);
          g.addColorStop(0, `${color}55`); g.addColorStop(0.5, color); g.addColorStop(1, `${color}55`);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.roundRect(i * (bw + gap), mid - bh / 2, bw, bh, Math.min(bw / 2, 2)); ctx.fill();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [bars, color, gap, hole]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
