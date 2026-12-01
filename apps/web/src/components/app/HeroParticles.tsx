import { useEffect, useRef, type RefObject } from "react";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseVy: number;
  r: number;
  color: string;
  alpha: number;
  phase: number;
};

const PALETTE = [
  "rgba(14, 138, 130, 0.55)", // Teal
  "rgba(232, 129, 42, 0.50)", // Saffron Orange
  "rgba(11, 37, 69, 0.42)",  // Deep Navy
];

/**
 * Lightweight 60fps weightless particle constellation for the Hero section.
 * Tracks pointer position from the parent container without triggering React re-renders.
 */
export function HeroParticles({
  pointerRef,
}: {
  pointerRef: RefObject<{ x: number; y: number; active: boolean } | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let raf = 0;
    let particles: Particle[] = [];

    const initParticles = () => {
      const count = Math.min(64, Math.max(26, Math.floor((width * height) / 14000)));
      particles = Array.from({ length: count }, (_, i) => {
        const baseVy = -(0.18 + Math.random() * 0.28);
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.28,
          vy: baseVy,
          baseVy,
          r: 2 + Math.random() * 2.4,
          color: PALETTE[i % PALETTE.length]!,
          alpha: 0.45 + Math.random() * 0.45,
          phase: Math.random() * Math.PI * 2,
        };
      });
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParticles();
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const tick = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const ptr = pointerRef.current;

      // Soft radial spotlight following cursor
      if (ptr?.active) {
        const grad = ctx.createRadialGradient(ptr.x, ptr.y, 0, ptr.x, ptr.y, 200);
        grad.addColorStop(0, "rgba(14, 138, 130, 0.10)");
        grad.addColorStop(0.55, "rgba(232, 129, 42, 0.05)");
        grad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]!;

        // Weightless drift + gentle horizontal float
        p.vx += Math.sin(t * 0.0008 + p.phase) * 0.004;
        p.vy += (p.baseVy - p.vy) * 0.03;

        // Antigravity cursor interaction
        if (ptr?.active) {
          const dx = p.x - ptr.x;
          const dy = p.y - ptr.y;
          const dist = Math.hypot(dx, dy);
          const radius = 145;
          if (dist > 0 && dist < radius) {
            const force = (1 - dist / radius) * 0.85;
            p.vx += (dx / dist) * force;
            p.vy += (dy / dist) * force;
          }
        }

        // Damping so particles glide smoothly
        p.vx *= 0.96;
        p.x += p.vx;
        p.y += p.vy;

        // Wrap seamlessly around hero edges
        if (p.y < -12) p.y = height + 12;
        if (p.y > height + 12) p.y = -12;
        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;

        // Constellation links between nearby particles
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j]!;
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = dx * dx + dy * dy;
          if (dist < 115 * 115) {
            const lineAlpha = (1 - Math.sqrt(dist) / 115) * 0.16;
            ctx.strokeStyle = `rgba(14, 138, 130, ${lineAlpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }

        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [pointerRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
