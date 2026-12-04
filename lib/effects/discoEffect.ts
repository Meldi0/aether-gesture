interface SpotlightBeam {
  originXRatio: number;
  originYRatio: number;
  baseAngle: number;
  sweepAmp: number;
  speed: number;
  phase: number;
  paletteIndex: number;
  widthScale: number;
}

interface LaserFan {
  originXRatio: number;
  originYRatio: number;
  baseAngle: number;
  sweepAmp: number;
  speed: number;
  phase: number;
  paletteIndex: number;
}

interface MirrorballFlare {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  paletteIndex: number;
  phase: number;
  twinkleSpeed: number;
  isStar: boolean;
}

interface SpriteBank {
  beams: HTMLCanvasElement[];
  lasers: HTMLCanvasElement[];
  stars: HTMLCanvasElement[];
  bokeh: HTMLCanvasElement[];
  rims: HTMLCanvasElement[];
  vignette: HTMLCanvasElement;
}

const MAX_FLARES = 28;

// High-impact club neon palette: Hot Magenta, Electric Cyan, Royal Violet, Acid Emerald, Gold Amber, Laser Cobalt
const CLUB_PALETTE = [
  'hsl(328, 100%, 60%)',
  'hsl(188, 100%, 56%)',
  'hsl(272, 98%, 64%)',
  'hsl(152, 100%, 54%)',
  'hsl(42, 100%, 60%)',
  'hsl(216, 100%, 62%)',
];

export class DiscoEffect {
  // Perimeter & top-truss volumetric spotlights (angled to frame the user without washing out center face)
  private beams: SpotlightBeam[] = [
    { originXRatio: 0.04, originYRatio: -0.05, baseAngle: Math.PI * 0.25, sweepAmp: 0.24, speed: 1.05, phase: 0.0, paletteIndex: 0, widthScale: 0.95 },
    { originXRatio: 0.22, originYRatio: -0.06, baseAngle: Math.PI * 0.34, sweepAmp: 0.26, speed: -0.92, phase: 1.3, paletteIndex: 1, widthScale: 0.85 },
    { originXRatio: 0.78, originYRatio: -0.06, baseAngle: Math.PI * 0.66, sweepAmp: 0.26, speed: 0.96, phase: 2.4, paletteIndex: 2, widthScale: 0.85 },
    { originXRatio: 0.96, originYRatio: -0.05, baseAngle: Math.PI * 0.75, sweepAmp: 0.24, speed: -1.08, phase: 3.9, paletteIndex: 3, widthScale: 0.95 },
    { originXRatio: -0.02, originYRatio: 0.24, baseAngle: Math.PI * 0.08, sweepAmp: 0.2, speed: 0.78, phase: 0.8, paletteIndex: 4, widthScale: 0.72 },
    { originXRatio: 1.02, originYRatio: 0.24, baseAngle: Math.PI * 0.92, sweepAmp: 0.2, speed: -0.82, phase: 3.1, paletteIndex: 5, widthScale: 0.72 },
  ];

  // Crisp concert laser rays sweeping across the corners & outer stage
  private lasers: LaserFan[] = [
    { originXRatio: 0.06, originYRatio: -0.02, baseAngle: Math.PI * 0.22, sweepAmp: 0.28, speed: 1.85, phase: 0.2, paletteIndex: 1 },
    { originXRatio: 0.06, originYRatio: -0.02, baseAngle: Math.PI * 0.32, sweepAmp: 0.25, speed: -1.65, phase: 1.5, paletteIndex: 0 },
    { originXRatio: 0.94, originYRatio: -0.02, baseAngle: Math.PI * 0.78, sweepAmp: 0.28, speed: -1.9, phase: 0.9, paletteIndex: 3 },
    { originXRatio: 0.94, originYRatio: -0.02, baseAngle: Math.PI * 0.68, sweepAmp: 0.25, speed: 1.7, phase: 2.7, paletteIndex: 2 },
    { originXRatio: 0.5, originYRatio: -0.04, baseAngle: Math.PI * 0.3, sweepAmp: 0.16, speed: 2.1, phase: 0.4, paletteIndex: 4 },
    { originXRatio: 0.5, originYRatio: -0.04, baseAngle: Math.PI * 0.7, sweepAmp: 0.16, speed: -2.1, phase: 3.54, paletteIndex: 5 },
    { originXRatio: 0.0, originYRatio: 0.75, baseAngle: -Math.PI * 0.14, sweepAmp: 0.18, speed: 1.45, phase: 2.0, paletteIndex: 0 },
    { originXRatio: 1.0, originYRatio: 0.75, baseAngle: -Math.PI * 0.86, sweepAmp: 0.18, speed: -1.45, phase: 4.1, paletteIndex: 1 },
  ];

  private flares: MirrorballFlare[] = [];
  private width = 1280;
  private height = 720;
  private intensity = 0;
  private targetIntensity = 0;
  private time = 0;
  private qualityScale = 1;
  private spriteBank: SpriteBank | null = null;

  constructor() {
    for (let i = 0; i < MAX_FLARES; i++) {
      // Bias slightly toward outer frame while leaving a few subtle background sparkles
      const edgeAngle = Math.random() * Math.PI * 2;
      const dist = 0.22 + Math.random() * 0.34;
      const x = Math.max(0.03, Math.min(0.97, 0.5 + Math.cos(edgeAngle) * dist * 1.15));
      const y = Math.max(0.04, Math.min(0.96, 0.5 + Math.sin(edgeAngle) * dist * 1.1));
      this.flares.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 0.055,
        vy: -0.015 + (Math.random() - 0.5) * 0.03,
        size: i % 2 === 0 ? 18 + Math.random() * 26 : 14 + Math.random() * 28,
        paletteIndex: i % CLUB_PALETTE.length,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 3.2 + Math.random() * 4.5,
        isStar: i % 2 === 0,
      });
    }
  }

  private createTintedSprite(base: HTMLCanvasElement, color: string): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = base.width;
    out.height = base.height;
    const ctx = out.getContext('2d');
    if (ctx) {
      ctx.drawImage(base, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, out.width, out.height);
    }
    return out;
  }

  private ensureSpriteBank(): SpriteBank | null {
    if (this.spriteBank) return this.spriteBank;
    if (typeof document === 'undefined') return null;

    // 1. Base feathered volumetric beam sprite (96x256)
    const bw = 96;
    const bh = 256;
    const beamBase = document.createElement('canvas');
    beamBase.width = bw;
    beamBase.height = bh;
    const bCtx = beamBase.getContext('2d');
    if (!bCtx) return null;
    const bImg = bCtx.createImageData(bw, bh);
    for (let y = 0; y < bh; y++) {
      const ny = y / (bh - 1);
      const axial = Math.pow(Math.max(0, 1 - ny), 1.35) * Math.min(1, ny * 16 + 0.35);
      const halfWidth = 0.04 + ny * 0.44;
      for (let x = 0; x < bw; x++) {
        const nx = x / (bw - 1) - 0.5;
        const distNorm = Math.abs(nx) / halfWidth;
        const lateral =
          distNorm < 1 ? Math.pow(0.5 + 0.5 * Math.cos(distNorm * Math.PI), 1.65) : 0;
        const idx = (y * bw + x) * 4;
        bImg.data[idx] = 255;
        bImg.data[idx + 1] = 255;
        bImg.data[idx + 2] = 255;
        bImg.data[idx + 3] = Math.round(Math.min(1, axial * lateral) * 255);
      }
    }
    bCtx.putImageData(bImg, 0, 0);

    // 2. Sharp concert laser sprite (32x256)
    const lw = 32;
    const lh = 256;
    const laserBase = document.createElement('canvas');
    laserBase.width = lw;
    laserBase.height = lh;
    const lCtx = laserBase.getContext('2d');
    if (lCtx) {
      const lGrad = lCtx.createLinearGradient(0, 0, lw, 0);
      lGrad.addColorStop(0, 'rgba(255,255,255,0)');
      lGrad.addColorStop(0.32, 'rgba(255,255,255,0.18)');
      lGrad.addColorStop(0.47, 'rgba(255,255,255,0.92)');
      lGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
      lGrad.addColorStop(0.53, 'rgba(255,255,255,0.92)');
      lGrad.addColorStop(0.68, 'rgba(255,255,255,0.18)');
      lGrad.addColorStop(1, 'rgba(255,255,255,0)');
      lCtx.fillStyle = lGrad;
      lCtx.fillRect(0, 0, lw, lh);
      lCtx.globalCompositeOperation = 'destination-in';
      const vGrad = lCtx.createLinearGradient(0, 0, 0, lh);
      vGrad.addColorStop(0, 'rgba(255,255,255,1)');
      vGrad.addColorStop(0.65, 'rgba(255,255,255,0.65)');
      vGrad.addColorStop(1, 'rgba(255,255,255,0)');
      lCtx.fillStyle = vGrad;
      lCtx.fillRect(0, 0, lw, lh);
    }

    // 3. 4-point mirrorball star flare sprite (64x64)
    const starSize = 64;
    const starBase = document.createElement('canvas');
    starBase.width = starSize;
    starBase.height = starSize;
    const sCtx = starBase.getContext('2d');
    if (sCtx) {
      const c = starSize / 2;
      const core = sCtx.createRadialGradient(c, c, 0, c, c, c);
      core.addColorStop(0, 'rgba(255,255,255,1)');
      core.addColorStop(0.22, 'rgba(255,255,255,0.55)');
      core.addColorStop(0.6, 'rgba(255,255,255,0.12)');
      core.addColorStop(1, 'rgba(255,255,255,0)');
      sCtx.fillStyle = core;
      sCtx.fillRect(0, 0, starSize, starSize);

      sCtx.fillStyle = 'rgba(255,255,255,0.92)';
      sCtx.beginPath();
      sCtx.moveTo(c, 2);
      sCtx.quadraticCurveTo(c + 3, c - 3, starSize - 2, c);
      sCtx.quadraticCurveTo(c + 3, c + 3, c, starSize - 2);
      sCtx.quadraticCurveTo(c - 3, c + 3, 2, c);
      sCtx.quadraticCurveTo(c - 3, c - 3, c, 2);
      sCtx.closePath();
      sCtx.fill();
    }

    // 4. Soft glowing bokeh orb sprite (64x64)
    const bokehBase = document.createElement('canvas');
    bokehBase.width = 64;
    bokehBase.height = 64;
    const kCtx = bokehBase.getContext('2d');
    if (kCtx) {
      const kGrad = kCtx.createRadialGradient(32, 32, 2, 32, 32, 31);
      kGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
      kGrad.addColorStop(0.45, 'rgba(255,255,255,0.5)');
      kGrad.addColorStop(0.85, 'rgba(255,255,255,0.15)');
      kGrad.addColorStop(1, 'rgba(255,255,255,0)');
      kCtx.fillStyle = kGrad;
      kCtx.fillRect(0, 0, 64, 64);
    }

    // 5. Outer club contrast vignette (cached once)
    const vignette = document.createElement('canvas');
    vignette.width = 128;
    vignette.height = 128;
    const vCtx = vignette.getContext('2d');
    if (vCtx) {
      const vg = vCtx.createRadialGradient(64, 64, 24, 64, 64, 88);
      vg.addColorStop(0, 'rgba(6, 5, 16, 0)');
      vg.addColorStop(0.62, 'rgba(10, 6, 26, 0.24)');
      vg.addColorStop(1, 'rgba(4, 2, 14, 0.52)');
      vCtx.fillStyle = vg;
      vCtx.fillRect(0, 0, 128, 128);
    }

    // 6. Outer neon perimeter rim glow sprite (cached once per palette hue)
    const rimBase = document.createElement('canvas');
    rimBase.width = 128;
    rimBase.height = 128;
    const rCtx = rimBase.getContext('2d');
    if (rCtx) {
      const rg = rCtx.createRadialGradient(64, 64, 22, 64, 64, 86);
      rg.addColorStop(0, 'rgba(255,255,255,0)');
      rg.addColorStop(0.58, 'rgba(255,255,255,0.16)');
      rg.addColorStop(1, 'rgba(255,255,255,0.4)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(0, 0, 128, 128);
    }

    // Pre-tint all 6 club colors once (zero per-frame gradient or tint allocations)
    this.spriteBank = {
      beams: CLUB_PALETTE.map((c) => this.createTintedSprite(beamBase, c)),
      lasers: CLUB_PALETTE.map((c) => this.createTintedSprite(laserBase, c)),
      stars: CLUB_PALETTE.map((c) => this.createTintedSprite(starBase, c)),
      bokeh: CLUB_PALETTE.map((c) => this.createTintedSprite(bokehBase, c)),
      rims: CLUB_PALETTE.map((c) => this.createTintedSprite(rimBase, c)),
      vignette,
    };
    return this.spriteBank;
  }

  public setSize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  public setQualityScale(scale: number): void {
    this.qualityScale = Math.max(0.45, Math.min(1, scale));
  }

  public setActive(active: boolean): void {
    this.targetIntensity = active ? 1 : 0;
  }

  public getIntensity(): number {
    return this.intensity;
  }

  public update(dt: number): void {
    const rate = this.targetIntensity > this.intensity ? 3.8 : 2.1;
    this.intensity += (this.targetIntensity - this.intensity) * Math.min(1, dt * rate);
    if (Math.abs(this.targetIntensity - this.intensity) < 0.002) {
      this.intensity = this.targetIntensity;
    }
    if (this.intensity <= 0.004) return;

    this.time += dt;

    for (let i = 0; i < this.flares.length; i++) {
      const f = this.flares[i];
      f.phase += dt * f.twinkleSpeed;
      f.x += (f.vx + Math.sin(this.time * 1.1 + i) * 0.012) * dt;
      f.y += f.vy * dt;
      if (f.y < -0.05) f.y = 1.05;
      if (f.y > 1.05) f.y = -0.05;
      if (f.x < -0.05) f.x = 1.05;
      if (f.x > 1.05) f.x = -0.05;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.intensity <= 0.005) return;

    const bank = this.ensureSpriteBank();
    if (!bank) return;

    const w = this.width;
    const h = this.height;
    const e = this.intensity;

    // Energetic 128 BPM club beat curve (double-kick + steady groove)
    const beatPhase = (this.time * 2.13) % 1;
    const kick = Math.exp(-Math.pow(beatPhase * 4.5, 2));
    const beatPulse = 0.72 + 0.28 * kick;
    const colorShift = Math.floor(this.time * 1.1) % CLUB_PALETTE.length;

    ctx.save();

    // 1. Subtle outer club-darkness vignette (cached bitmap blit)
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = e;
    ctx.drawImage(bank.vignette, 0, 0, w, h);

    // 2. Beat-synced neon perimeter rim wash (cached bitmap blit)
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = e * beatPulse;
    ctx.drawImage(bank.rims[colorShift], 0, 0, w, h);
    ctx.globalAlpha = 1;

    // 3. Sweeping volumetric spotlight beams (pre-tinted offscreen blits)
    const beamLength = Math.hypot(w, h) * 0.96;
    const beamWidth = Math.min(w, h) * 0.36;

    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      const ox = b.originXRatio * w;
      const oy = b.originYRatio * h;
      const swing =
        Math.sin(this.time * b.speed + b.phase) * b.sweepAmp +
        Math.sin(this.time * b.speed * 0.53 + b.phase * 1.4) * (b.sweepAmp * 0.28);
      const angle = b.baseAngle + swing;
      const sprite = bank.beams[(b.paletteIndex + colorShift) % CLUB_PALETTE.length];

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle - Math.PI * 0.5);
      ctx.globalAlpha = 0.28 * e * beatPulse;
      const bw = beamWidth * b.widthScale;
      ctx.drawImage(sprite, -bw * 0.5, 0, bw, beamLength);
      ctx.restore();
    }

    // 4. Crisp high-energy concert laser fans + rig star flares
    const laserLength = Math.hypot(w, h) * 1.05;
    const laserWidth = Math.max(14, Math.min(w, h) * 0.028);
    const activeLasers = this.qualityScale < 0.7 ? 6 : this.lasers.length;

    for (let i = 0; i < activeLasers; i++) {
      const l = this.lasers[i];
      const ox = l.originXRatio * w;
      const oy = l.originYRatio * h;
      const swing = Math.sin(this.time * l.speed + l.phase) * l.sweepAmp;
      const angle = l.baseAngle + swing;
      const pIdx = (l.paletteIndex + colorShift) % CLUB_PALETTE.length;
      const laserSprite = bank.lasers[pIdx];

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle - Math.PI * 0.5);
      ctx.globalAlpha = (0.42 + 0.28 * kick) * e;
      ctx.drawImage(laserSprite, -laserWidth * 0.5, 0, laserWidth, laserLength);
      ctx.restore();

      // Glowing light emitter star at truss mount
      const starSprite = bank.stars[pIdx];
      const mountSize = (36 + 22 * kick) * e;
      ctx.globalAlpha = (0.55 + 0.35 * kick) * e;
      ctx.drawImage(
        starSprite,
        ox - mountSize * 0.5,
        Math.max(4, oy + 12) - mountSize * 0.5,
        mountSize,
        mountSize
      );
    }

    // 5. Rotating mirrorball starlight reflections & vibrant bokeh (zero per-frame gradient allocs)
    const flareCount = Math.floor(MAX_FLARES * this.qualityScale);
    for (let i = 0; i < flareCount; i++) {
      const f = this.flares[i];
      const px = f.x * w;
      const py = f.y * h;
      const twinkle = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(f.phase), 1.8);
      const pIdx = (f.paletteIndex + colorShift) % CLUB_PALETTE.length;
      const sprite = f.isStar ? bank.stars[pIdx] : bank.bokeh[pIdx];
      const drawSize = f.size * (0.8 + 0.38 * kick);

      ctx.globalAlpha = (f.isStar ? 0.55 : 0.34) * e * twinkle;
      ctx.drawImage(sprite, px - drawSize * 0.5, py - drawSize * 0.5, drawSize, drawSize);
    }

    ctx.restore();
  }
}
