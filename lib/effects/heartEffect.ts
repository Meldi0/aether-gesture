import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { HeartAnchor } from '../gestureTypes';

const _targetPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

const MAX_HEARTS = 42;
const MAX_SPARKS = 24;

interface SpreadingHeart {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  lift: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  rotSpeedX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
  life: number;
  maxLife: number;
  baseScale: number;
  swayPhase: number;
  swayAmp: number;
}

interface SparkParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
}

function createHeartShape(scale = 1): THREE.Shape {
  const shape = new THREE.Shape();
  const segments = 32;
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y =
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t);
    const px = (x / 16) * scale;
    const py = ((y + 2.2) / 16) * scale;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  return shape;
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 210, 232, 0.95)');
    grad.addColorStop(0.32, 'rgba(251, 66, 124, 0.55)');
    grad.addColorStop(0.7, 'rgba(225, 29, 72, 0.14)');
    grad.addColorStop(1, 'rgba(225, 29, 72, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class Heart3DEffect {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private emitterGlowSprite: THREE.Sprite;
  private heartSwarmMesh: THREE.InstancedMesh;
  private sparkMesh: THREE.InstancedMesh;

  private hearts: SpreadingHeart[] = [];
  private sparks: SparkParticle[] = [];

  private disposables: Array<{ dispose: () => void }> = [];
  private isSoftwareGl: boolean;
  private active = false;
  private wasActive = false;
  private presence = 0;
  private qualityScale = 1;
  private anchor: HeartAnchor = { x: 0.5, y: 0.5, scale: 1 };
  private smoothWorldPos = new THREE.Vector3(0, 0, 0);
  private smoothScale = 1;
  private time = 0;
  private contextLost = false;
  private spawnTimer = 0;
  private sparkTimer = 0;
  private anyVisibleParticles = false;

  constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      preserveDrawingBuffer: this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.25));
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.pointerEvents = 'none';

    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.camera.position.set(0, 0, 6.4);

    // Lightweight studio environment reflection for glossy 3D beveled hearts
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.disposables.push(envTex);
    pmrem.dispose();

    // Crisp 2-light + PMREM rig (lightweight fragment shading)
    const keyLight = new THREE.DirectionalLight(0xfff1f5, 2.35);
    keyLight.position.set(3.2, 4.2, 5.5);
    this.scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0xffb8d4, 0x450a28, 1.25);
    this.scene.add(hemiLight);

    // Subtle soft origin pulse inside the hand opening (never obscures faces/hands)
    const glowTex = createGlowSpriteTexture();
    const spriteMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xff4d88,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(glowTex, spriteMat);
    this.emitterGlowSprite = new THREE.Sprite(spriteMat);
    this.emitterGlowSprite.scale.set(0.95, 0.95, 1);
    this.scene.add(this.emitterGlowSprite);

    // Single optimized InstancedMesh for ALL spreading 3D glossy hearts
    const heartShape = createHeartShape(0.22);
    const heartGeo = new THREE.ExtrudeGeometry(heartShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.036,
      bevelThickness: 0.038,
      curveSegments: 14,
    });
    heartGeo.center();
    heartGeo.computeVertexNormals();

    const heartMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.16,
      envMapIntensity: 1.35,
      emissive: new THREE.Color(0x9e0a3c),
      emissiveIntensity: 0.36,
    });
    this.disposables.push(heartGeo, heartMat);

    this.heartSwarmMesh = new THREE.InstancedMesh(heartGeo, heartMat, MAX_HEARTS);
    this.heartSwarmMesh.frustumCulled = false;

    const palette = [0xff2e78, 0xe11d48, 0xfb7185, 0xff5c97, 0xf43f5e, 0xff85b3];
    for (let i = 0; i < MAX_HEARTS; i++) {
      this.hearts.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        drag: 0.98,
        lift: 0.35,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        rotSpeedX: 0,
        rotSpeedY: 1,
        rotSpeedZ: 0,
        life: 0,
        maxLife: 1,
        baseScale: 0,
        swayPhase: 0,
        swayAmp: 0,
      });
      _color.setHex(palette[i % palette.length]);
      this.heartSwarmMesh.setColorAt(i, _color);
    }
    if (this.heartSwarmMesh.instanceColor) this.heartSwarmMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.heartSwarmMesh);

    // Lightweight additive micro-sparkles radiating from the hand opening
    const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(sparkGeo, sparkMat);

    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 0,
      });
      _color.setHSL(0.92 + Math.random() * 0.08, 0.95, 0.72 + Math.random() * 0.22);
      this.sparkMesh.setColorAt(i, _color);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.sparkMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
  };

  public isSoftwareRenderer(): boolean {
    return this.isSoftwareGl;
  }

  public getRenderer(): THREE.WebGLRenderer {
    return this.renderer;
  }

  public setSize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public setQualityScale(scale: number): void {
    this.qualityScale = Math.max(0.45, Math.min(1, scale));
  }

  public setState(active: boolean, anchor: HeartAnchor): void {
    this.active = active;
    this.anchor = anchor;
  }

  public isVisible(): boolean {
    return this.presence > 0.005 || this.anyVisibleParticles;
  }

  private anchorToWorld(anchor: HeartAnchor, out: THREE.Vector3): THREE.Vector3 {
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * this.camera.position.z;
    const halfW = halfH * this.camera.aspect;
    const ndcX = (anchor.x - 0.5) * 2;
    const ndcY = -(anchor.y - 0.5) * 2;
    out.set(ndcX * halfW, ndcY * halfH, 0);
    return out;
  }

  private spawnHeart(burst = false): void {
    const activeCap = Math.floor(MAX_HEARTS * this.qualityScale);
    for (let i = 0; i < activeCap; i++) {
      const h = this.hearts[i];
      if (h.life <= 0) {
        // Radiate outward in all directions so NO heart lingers statically over the hands
        const angle = Math.random() * Math.PI * 2;
        const radialSpeed = burst ? 1.55 + Math.random() * 1.9 : 1.05 + Math.random() * 1.7;
        const speedBiasX = Math.cos(angle) * radialSpeed * 1.25;
        const speedBiasY = Math.sin(angle) * radialSpeed * 0.92 + 0.45 + Math.random() * 0.55;

        h.x = this.smoothWorldPos.x + (Math.random() - 0.5) * 0.14;
        h.y = this.smoothWorldPos.y + (Math.random() - 0.5) * 0.14;
        h.z = this.smoothWorldPos.z + (Math.random() - 0.5) * 0.15;
        h.vx = speedBiasX;
        h.vy = speedBiasY;
        h.vz = (Math.random() - 0.45) * 0.85;
        h.drag = 0.985;
        h.lift = 0.28 + Math.random() * 0.42;

        h.rotX = (Math.random() - 0.5) * 0.35;
        h.rotY = (Math.random() - 0.5) * 1.2;
        h.rotZ = (Math.random() - 0.5) * 0.4;
        h.rotSpeedX = (Math.random() - 0.5) * 0.7;
        h.rotSpeedY = (Math.random() - 0.5) * 2.4;
        h.rotSpeedZ = (Math.random() - 0.5) * 0.7;

        h.maxLife = 1.9 + Math.random() * 1.25;
        h.life = h.maxLife;
        h.baseScale = (0.68 + Math.random() * 0.62) * this.smoothScale;
        h.swayPhase = Math.random() * Math.PI * 2;
        h.swayAmp = 0.25 + Math.random() * 0.45;
        break;
      }
    }
  }

  private spawnSpark(burst = false): void {
    const activeCap = Math.floor(MAX_SPARKS * this.qualityScale);
    for (let i = 0; i < activeCap; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = burst ? 1.8 + Math.random() * 2.2 : 1.1 + Math.random() * 1.6;
        s.x = this.smoothWorldPos.x + (Math.random() - 0.5) * 0.18;
        s.y = this.smoothWorldPos.y + (Math.random() - 0.5) * 0.18;
        s.z = this.smoothWorldPos.z + (Math.random() - 0.5) * 0.18;
        s.vx = Math.sin(phi) * Math.cos(theta) * speed * 1.15;
        s.vy = Math.sin(phi) * Math.sin(theta) * speed + 0.45;
        s.vz = Math.cos(phi) * speed * 0.6;
        s.maxLife = 0.85 + Math.random() * 0.75;
        s.life = s.maxLife;
        s.size = 0.65 + Math.random() * 0.95;
        break;
      }
    }
  }

  public update(dt: number): void {
    this.time += dt;

    // Anchor mapping inside the hand opening
    this.anchorToWorld(this.anchor, _targetPos);
    if (!this.wasActive && this.active) {
      this.smoothWorldPos.copy(_targetPos);
      // Immediate joyful bloom of small->large spreading hearts when hand formation triggers
      const burstCount = Math.floor(14 * this.qualityScale);
      for (let i = 0; i < burstCount; i++) {
        this.spawnHeart(true);
      }
      for (let i = 0; i < Math.floor(12 * this.qualityScale); i++) {
        this.spawnSpark(true);
      }
    } else {
      this.smoothWorldPos.x = THREE.MathUtils.damp(this.smoothWorldPos.x, _targetPos.x, 8.5, dt);
      this.smoothWorldPos.y = THREE.MathUtils.damp(this.smoothWorldPos.y, _targetPos.y, 8.5, dt);
      this.smoothWorldPos.z = THREE.MathUtils.damp(this.smoothWorldPos.z, _targetPos.z, 8.5, dt);
    }

    // Dissolve spark pop on gesture release
    if (this.wasActive && !this.active && this.presence > 0.2) {
      for (let i = 0; i < Math.floor(14 * this.qualityScale); i++) {
        this.spawnSpark(true);
      }
    }
    this.wasActive = this.active;

    const targetPresence = this.active ? 1 : 0;
    this.presence = THREE.MathUtils.damp(this.presence, targetPresence, this.active ? 4.2 : 3.2, dt);
    if (Math.abs(this.presence - targetPresence) < 0.002) {
      this.presence = targetPresence;
    }

    const clampedAnchorScale = THREE.MathUtils.clamp(this.anchor.scale, 0.75, 1.25);
    this.smoothScale = THREE.MathUtils.damp(this.smoothScale, clampedAnchorScale, 5.5, dt);

    // Subtle origin glow right at the hand opening (no solid heart blocking center)
    const pulse = 0.85 + 0.15 * Math.sin(this.time * 4.2);
    this.emitterGlowSprite.position.copy(this.smoothWorldPos);
    this.emitterGlowSprite.scale.setScalar((0.75 + 0.35 * pulse) * this.smoothScale);
    (this.emitterGlowSprite.material as THREE.SpriteMaterial).opacity = 0.28 * this.presence * pulse;

    // Continuous fountain emission while active
    if (this.active) {
      this.spawnTimer += dt;
      const interval = 0.052 / Math.max(0.5, this.qualityScale);
      while (this.spawnTimer >= interval) {
        this.spawnTimer -= interval;
        this.spawnHeart(false);
      }

      this.sparkTimer += dt;
      if (this.sparkTimer >= 0.065) {
        this.sparkTimer = 0;
        this.spawnSpark(false);
      }
    }

    // Update all spreading 3D hearts (start tiny inside hands -> grow & spread outward everywhere)
    let alive = false;
    const dampFactor = Math.pow(0.985, dt * 60);

    for (let i = 0; i < MAX_HEARTS; i++) {
      const h = this.hearts[i];
      if (h.life > 0) {
        alive = true;
        h.life -= dt;
        h.vx *= dampFactor;
        h.vy = h.vy * dampFactor + h.lift * dt;
        h.vz *= dampFactor;
        h.swayPhase += dt * 2.8;

        h.x += (h.vx + Math.sin(h.swayPhase) * h.swayAmp) * dt;
        h.y += h.vy * dt;
        h.z += h.vz * dt;

        h.rotX += h.rotSpeedX * dt;
        h.rotY += h.rotSpeedY * dt;
        h.rotZ += h.rotSpeedZ * dt;

        const t = Math.max(0, Math.min(1, 1 - h.life / h.maxLife));
        // Bloom from tiny (0.12) -> full glossy size (1.05) -> gentle shrink at end
        const grow = 0.12 + 0.93 * THREE.MathUtils.smoothstep(t, 0.0, 0.38);
        const exitFade = t > 0.74 ? 1 - THREE.MathUtils.smoothstep(t, 0.74, 1.0) : 1;
        const scale = Math.max(0.001, h.baseScale * grow * exitFade);

        _dummy.position.set(h.x, h.y, h.z);
        _dummy.rotation.set(h.rotX, h.rotY, h.rotZ);
        _dummy.scale.setScalar(scale);
      } else {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
      }
      _dummy.updateMatrix();
      this.heartSwarmMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.heartSwarmMesh.instanceMatrix.needsUpdate = true;

    // Update radiating sparkle dust
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i];
      if (s.life > 0) {
        alive = true;
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.vx *= dampFactor;
        s.vy *= dampFactor;
        s.vz *= dampFactor;
        const lifeT = Math.max(0, s.life / s.maxLife);
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.rotation.set(this.time * 2 + i, this.time * 1.5, 0);
        _dummy.scale.setScalar(s.size * lifeT);
      } else {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
      }
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.anyVisibleParticles = alive;
  }

  public render(): void {
    if (this.contextLost) return;
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);

    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderer.dispose();
  }
}
