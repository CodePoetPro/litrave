interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  hue: 'core' | 'accent' | 'ember';
}

export class EmberCanvas {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private particles: EmberParticle[] = [];
  private rafId: number | null = null;
  private lastTime = 0;
  private lastTrailAt = 0;
  private reducedMotion: boolean;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement, reducedMotion: boolean) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.reducedMotion = reducedMotion;
    this.resize();
    window.addEventListener('resize', this.resize, { passive: true });
    if (!this.reducedMotion) {
      window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    }
  }

  private resize = (): void => {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * this.dpr);
    this.canvas.height = Math.floor(window.innerHeight * this.dpr);
    this.canvas.style.width = `${window.innerWidth}px`;
    this.canvas.style.height = `${window.innerHeight}px`;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const now = performance.now();
    // Keep touch/pointer trail subtle (~45ms throttle) so text remains legible
    if (now - this.lastTrailAt < 45) return;
    this.lastTrailAt = now;
    this.spawnTrail(e.clientX, e.clientY);
  };

  public spawnTrail(x: number, y: number): void {
    if (this.reducedMotion) return;
    this.particles.push({
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      vx: (Math.random() - 0.5) * 14,
      vy: -16 - Math.random() * 24,
      size: 1.5 + Math.random() * 2.1,
      life: 0,
      maxLife: 0.75 + Math.random() * 0.35, // fades in ~1 second
      hue: Math.random() > 0.65 ? 'core' : 'accent',
    });
    this.ensureLoop();
  }

  public burst(x: number, y: number, count = 26): void {
    if (this.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const speed = 70 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 60,
        vy: Math.sin(angle) * speed - 35,
        size: 1.8 + Math.random() * 3.2,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.55,
        hue: i % 3 === 0 ? 'core' : i % 2 === 0 ? 'accent' : 'ember',
      });
    }
    this.ensureLoop();
  }

  public blaze(originX: number, originY: number): void {
    if (this.reducedMotion) return;
    for (let i = 0; i < 48; i++) {
      const spreadX = (Math.random() - 0.5) * window.innerWidth * 0.75;
      this.particles.push({
        x: originX + spreadX * 0.35,
        y: originY + (Math.random() - 0.5) * 30,
        vx: (Math.random() - 0.5) * 85,
        vy: -110 - Math.random() * 240,
        size: 2 + Math.random() * 3.8,
        life: 0,
        maxLife: 0.8 + Math.random() * 0.9,
        hue: i % 4 === 0 ? 'core' : i % 2 === 0 ? 'accent' : 'ember',
      });
    }
    this.ensureLoop();
  }

  /** Embers rising from under the page during press-and-hold. */
  public riseFromBottom(intensity: number): void {
    if (this.reducedMotion) return;
    const strength = Math.max(0, Math.min(1, intensity));
    if (strength < 0.02) return;

    const count = 2 + Math.floor(strength * 7);
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: w * (0.08 + Math.random() * 0.84),
        y: h + 8 + Math.random() * 28,
        vx: (Math.random() - 0.5) * (30 + strength * 50),
        vy: -(90 + Math.random() * (140 + strength * 220)),
        size: 1.8 + Math.random() * (2.4 + strength * 2.2),
        life: 0,
        maxLife: 0.7 + Math.random() * (0.55 + strength * 0.45),
        hue: i % 3 === 0 ? 'core' : i % 2 === 0 ? 'accent' : 'ember',
      });
    }
    this.ensureLoop();
  }

  private ensureLoop(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    ctx.globalCompositeOperation = 'lighter';

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy -= 12 * dt; // subtle upward thermal draft
      p.vx *= 0.985;

      const progress = p.life / p.maxLife;
      const alpha = Math.pow(1 - progress, 1.5) * 0.72;
      const radius = p.size * (1 - progress * 0.45);

      const color =
        p.hue === 'core'
          ? `rgba(255, 242, 214, ${alpha})`
          : p.hue === 'accent'
            ? `rgba(245, 166, 35, ${alpha})`
            : `rgba(232, 93, 4, ${alpha})`;

      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius * 3.2);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(232, 93, 4, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (this.particles.length > 0) {
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      this.rafId = null;
    }
  };
}
