interface RainDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dx: number;
  dy: number;
  length: number;
  layer: 0 | 1 | 2;
  bright: boolean;
}

interface SplashRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  active: boolean;
}

interface LensDroplet {
  x: number;
  y: number;
  r: number;
  vy: number;
  wobblePhase: number;
}

const MAX_DROPS = 220;
const MAX_SPLASHES = 24;
const MAX_LENS_DROPLETS = 12;

export class RainEffect {
  private drops: RainDrop[] = [];
  private splashes: SplashRipple[] = [];
  private lensDroplets: LensDroplet[] = [];
  private width = 1280;
  private height = 720;
  private intensity = 0;
  private targetIntensity = 0;
  private windPhase = 0;
  private qualityScale = 1;

  // Cached fog gradient offscreen strip (avoids per-frame gradient allocations)
  private fogStrip: HTMLCanvasElement | null = null;

  constructor() {
    for (let i = 0; i < MAX_DROPS; i++) {
      const layer: 0 | 1 | 2 = i < 90 ? 0 : i < 175 ? 1 : 2;
      this.drops.push(this.createDrop(layer, true));
    }
    for (let i = 0; i < MAX_SPLASHES; i++) {
      this.splashes.push({
        x: 0,
        y: 0,
        radius: 0,
        maxRadius: 16,
        alpha: 0,
        active: false,
      });
    }
    for (let i = 0; i < MAX_LENS_DROPLETS; i++) {
      this.lensDroplets.push({
        x: Math.random(),
        y: Math.random(),
        r: 2.2 + Math.random() * 3.0,
        vy: 0.012 + Math.random() * 0.022,
        wobblePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private ensureFogStrip(): HTMLCanvasElement | null {
    if (this.fogStrip) return this.fogStrip;
    if (typeof document === 'undefined') return null;

    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, 'rgba(120, 160, 200, 0.22)');
      g.addColorStop(0.45, 'rgba(7, 15, 28, 0.05)');
      g.addColorStop(0.68, 'rgba(7, 15, 28, 0.04)');
      g.addColorStop(1, 'rgba(155, 195, 232, 0.28)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 128);
    }
    this.fogStrip = c;
    return c;
  }

  private createDrop(layer: 0 | 1 | 2, randomY: boolean): RainDrop {
    const speedBase = layer === 0 ? 540 : layer === 1 ? 940 : 1440;
    const lenBase = layer === 0 ? 18 : layer === 1 ? 32 : 54;
    const bright = layer === 2 && Math.random() > 0.58;
    const vx = -(55 + layer * 28 + Math.random() * 25);
    const vy = speedBase + Math.random() * (layer === 0 ? 180 : 320);
    const length = lenBase + Math.random() * (layer === 0 ? 12 : 24);
    const mag = Math.hypot(vx, vy);
    return {
      x: Math.random() * (this.width + 240) - 120,
      y: randomY ? Math.random() * this.height : -60 - Math.random() * 140,
      vx,
      vy,
      dx: (vx / mag) * length,
      dy: (vy / mag) * length,
      length,
      layer,
      bright,
    };
  }

  private resetDrop(drop: RainDrop): void {
    drop.x = Math.random() * (this.width + 260) - 80;
    drop.y = -40 - Math.random() * 120;
  }

  private spawnSplash(x: number, y: number): void {
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i];
      if (!s.active) {
        s.x = x;
        s.y = y;
        s.radius = 2;
        s.maxRadius = 10 + Math.random() * 14;
        s.alpha = 0.44 + Math.random() * 0.2;
        s.active = true;
        break;
      }
    }
  }

  public setSize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  public setQualityScale(scale: number): void {
    this.qualityScale = Math.max(0.4, Math.min(1, scale));
  }

  public setActive(active: boolean): void {
    this.targetIntensity = active ? 1 : 0;
  }

  public getIntensity(): number {
    return this.intensity;
  }

  public update(dt: number): void {
    const rate = this.targetIntensity > this.intensity ? 3.4 : 1.7;
    this.intensity += (this.targetIntensity - this.intensity) * Math.min(1, dt * rate);
    if (Math.abs(this.targetIntensity - this.intensity) < 0.002) {
      this.intensity = this.targetIntensity;
    }

    if (this.intensity <= 0.004) return;

    this.windPhase += dt * 0.85;
    const gust = Math.sin(this.windPhase) * 28 + Math.cos(this.windPhase * 0.43) * 18;
    const activeCount = Math.floor(MAX_DROPS * this.qualityScale * (0.38 + 0.62 * this.intensity));

    for (let i = 0; i < activeCount; i++) {
      const d = this.drops[i];
      const windInfluence = d.layer === 0 ? 0.55 : d.layer === 1 ? 1.0 : 1.3;
      d.x += (d.vx + gust * windInfluence) * dt;
      d.y += d.vy * dt;

      if (d.y > this.height - 8) {
        if (d.layer >= 1 && Math.random() < 0.24 * this.intensity) {
          this.spawnSplash(d.x, this.height - 8 - Math.random() * 28);
        }
        this.resetDrop(d);
      } else if (d.x < -140) {
        d.x = this.width + 60;
      }
    }

    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i];
      if (!s.active) continue;
      s.radius += dt * 44;
      s.alpha -= dt * 1.15;
      if (s.alpha <= 0 || s.radius >= s.maxRadius) {
        s.active = false;
      }
    }

    for (let i = 0; i < this.lensDroplets.length; i++) {
      const ld = this.lensDroplets[i];
      ld.wobblePhase += dt * 1.6;
      ld.y += ld.vy * dt;
      ld.x += Math.sin(ld.wobblePhase) * 0.00025;
      if (ld.y > 1.04) {
        ld.y = -0.04;
        ld.x = Math.random();
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.intensity <= 0.005) return;

    const w = this.width;
    const h = this.height;
    const e = this.intensity;

    ctx.save();

    // 1. Subtle moody darkening + pre-baked fog strip
    ctx.fillStyle = `rgba(7, 15, 28, ${(0.36 * e).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);

    const fog = this.ensureFogStrip();
    if (fog) {
      ctx.globalAlpha = e;
      ctx.drawImage(fog, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    // 2. Batched rain streaks (4 path flushes total instead of 220+ individual strokes!)
    ctx.lineCap = 'round';
    const activeCount = Math.floor(MAX_DROPS * this.qualityScale * (0.38 + 0.62 * e));

    // Layer 0 (far mist)
    ctx.strokeStyle = `rgba(175, 210, 240, ${(0.28 * e).toFixed(3)})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (let i = 0; i < activeCount; i++) {
      const d = this.drops[i];
      if (d.layer !== 0) continue;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.dx, d.y - d.dy);
    }
    ctx.stroke();

    // Layer 1 (mid streaks)
    ctx.strokeStyle = `rgba(210, 234, 255, ${(0.45 * e).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < activeCount; i++) {
      const d = this.drops[i];
      if (d.layer !== 1) continue;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.dx, d.y - d.dy);
    }
    ctx.stroke();

    // Layer 2 (near streaks)
    ctx.strokeStyle = `rgba(225, 244, 255, ${(0.56 * e).toFixed(3)})`;
    ctx.lineWidth = 1.55;
    ctx.beginPath();
    for (let i = 0; i < activeCount; i++) {
      const d = this.drops[i];
      if (d.layer !== 2 || d.bright) continue;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.dx, d.y - d.dy);
    }
    ctx.stroke();

    // Bright highlights (outer soft glow + crisp inner core batched)
    ctx.strokeStyle = `rgba(186, 228, 255, ${(0.28 * e).toFixed(3)})`;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    for (let i = 0; i < activeCount; i++) {
      const d = this.drops[i];
      if (!d.bright) continue;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.dx, d.y - d.dy);
    }
    ctx.stroke();

    ctx.strokeStyle = `rgba(242, 251, 255, ${(0.84 * e).toFixed(3)})`;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    for (let i = 0; i < activeCount; i++) {
      const d = this.drops[i];
      if (!d.bright) continue;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.dx, d.y - d.dy);
    }
    ctx.stroke();

    // 3. Batched bottom splash ripples
    ctx.strokeStyle = `rgba(215, 240, 255, ${(0.45 * e).toFixed(3)})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i];
      if (!s.active) continue;
      ctx.moveTo(s.x + s.radius, s.y);
      ctx.ellipse(s.x, s.y, s.radius, s.radius * 0.36, 0, 0, Math.PI * 2);
    }
    ctx.stroke();

    // 4. Batched glass lens droplets (2 fill calls total)
    const dropletCount = Math.floor(MAX_LENS_DROPLETS * this.qualityScale);
    ctx.fillStyle = `rgba(220, 242, 255, ${(0.28 * e).toFixed(3)})`;
    ctx.beginPath();
    for (let i = 0; i < dropletCount; i++) {
      const ld = this.lensDroplets[i];
      const cx = ld.x * w;
      const cy = ld.y * h;
      ctx.moveTo(cx + ld.r, cy);
      ctx.arc(cx, cy, ld.r, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.fillStyle = `rgba(255, 255, 255, ${(0.52 * e).toFixed(3)})`;
    ctx.beginPath();
    for (let i = 0; i < dropletCount; i++) {
      const ld = this.lensDroplets[i];
      const cx = ld.x * w - ld.r * 0.32;
      const cy = ld.y * h - ld.r * 0.32;
      const hr = ld.r * 0.34;
      ctx.moveTo(cx + hr, cy);
      ctx.arc(cx, cy, hr, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.restore();
  }
}
