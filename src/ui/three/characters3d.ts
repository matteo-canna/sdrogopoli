// Personaggi 3D animati usati come pedine (modelli KayKit, CC0) e anteprima da studio.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Appearance } from '../../engine';
import { characterDef } from '../characters';
import { motionReduced } from '../motion';
import { brushedBumpTex, getStudioEnvMap, woodTex } from './materials';

// altezza del modello originale (circa 2,4 unità) ridotta a quella di una pedina
const MODEL_HEIGHT = 2.4;

export type Pose = 'idle' | 'walk' | 'jump' | 'cheer' | 'defeat' | 'sit' | 'hit' | 'collect' | 'build';
const CLIPS: Record<Pose, string> = {
  idle: 'Idle',
  walk: 'Walking_A',
  jump: 'Jump_Full_Short',
  cheer: 'Cheer',
  defeat: 'Death_A',
  sit: 'Sit_Floor_Idle',
  hit: 'Hit_A',
  collect: 'Interact',
  build: 'Use_Item',
};
export type Reaction = 'cheer' | 'hit' | 'collect' | 'build';
const ONCE: Pose[] = ['jump', 'defeat', 'hit', 'collect', 'build'];

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();

let sharedContactShadow: THREE.CanvasTexture | null = null;
function contactShadowTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (sharedContactShadow) return sharedContactShadow;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  g.addColorStop(0, 'rgba(10, 18, 14, 0.42)');
  g.addColorStop(0.55, 'rgba(10, 18, 14, 0.2)');
  g.addColorStop(1, 'rgba(10, 18, 14, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  sharedContactShadow = new THREE.CanvasTexture(c);
  return sharedContactShadow;
}

// Carica un modello una sola volta (le pedine uguali ne condividono i dati).
export function loadModel(characterId: string): Promise<GLTF> {
  const def = characterDef(characterId);
  let p = cache.get(def.id);
  if (!p) {
    p = loader.loadAsync(`${import.meta.env.BASE_URL}characters/${def.file}`);
    p.catch(() => cache.delete(def.id));
    cache.set(def.id, p);
  }
  return p;
}

export interface Piece {
  readonly root: THREE.Group;
  readonly reacting: boolean;
  play(pose: Pose, fade?: number): void;
  setBase(pose: Pose, fade?: number, interrupt?: boolean): void;
  react(reaction: Reaction): void;
  update(dt: number): void;
  dispose(): void;
}

export class CharacterModel implements Piece {
  readonly root = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private actions = new Map<Pose, THREE.AnimationAction>();
  private pose: Pose | null = null;
  private basePose: Pose = 'idle';
  private reactionUntil = 0;
  private time = 0;
  private ownedMeshes: THREE.Mesh[] = [];

  constructor(gltf: GLTF, look: Appearance, height: number) {
    const def = characterDef(look.character);
    const model = cloneSkinned(gltf.scene) as THREE.Group;
    model.scale.setScalar(height / MODEL_HEIGHT);
    const tint = new THREE.Color(look.color);
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const named = o.userData.name ? o : (o.parent ?? o);
      const inHand = named.parent?.name.startsWith('handslot') ?? false;
      if (inHand) mesh.visible = named.name === look.item;
      else if (named.name === def.hat) mesh.visible = look.hat;
      else if (named.name === def.cape) {
        mesh.visible = look.cape;
        const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
        mat.color = tint.clone().lerp(new THREE.Color(0xffffff), 0.12);
        mat.roughness = 0.58;
        mat.metalness = 0.08;
        mesh.material = mat;
      }
    });
    this.root.add(model);

    // Base smaltata con anello in ottone spazzolato + morbida ombra di contatto a terra
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(height * 0.295, height * 0.32, height * 0.068, 32),
      new THREE.MeshPhysicalMaterial({
        color: tint,
        roughness: 0.28,
        metalness: 0.14,
        clearcoat: 0.65,
        clearcoatRoughness: 0.12,
      }),
    );
    base.name = 'base';
    base.position.y = height * 0.034;
    base.castShadow = true;
    base.receiveShadow = true;
    this.root.add(base);
    this.ownedMeshes.push(base);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(height * 0.312, height * 0.019, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0xd9a84c, roughness: 0.22, metalness: 0.92 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = height * 0.022;
    rim.castShadow = true;
    rim.receiveShadow = true;
    this.root.add(rim);
    this.ownedMeshes.push(rim);

    const shadowTex = contactShadowTex();
    if (shadowTex) {
      const disk = new THREE.Mesh(
        new THREE.CircleGeometry(height * 0.42, 24),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      );
      disk.rotation.x = -Math.PI / 2;
      disk.position.y = 0.004;
      this.root.add(disk);
      this.ownedMeshes.push(disk);
    }

    model.position.y = height * 0.068;

    this.mixer = new THREE.AnimationMixer(model);
    for (const pose of Object.keys(CLIPS) as Pose[]) {
      const clip = gltf.animations.find((a) => a.name === CLIPS[pose]);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      if (ONCE.includes(pose)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(pose, action);
    }
    this.play('idle', 0);
  }

  play(pose: Pose, fade = 0.2): void {
    if (pose === this.pose) return;
    const next = this.actions.get(pose);
    if (!next) return;
    const prev = this.pose ? this.actions.get(this.pose) : undefined;
    next.reset().setEffectiveWeight(1).play();
    if (prev && fade > 0) next.crossFadeFrom(prev, fade, false);
    else prev?.stop();
    this.pose = pose;
  }

  get currentPose(): Pose | null {
    return this.pose;
  }

  setBase(pose: Pose, fade = 0.2, interrupt = false): void {
    this.basePose = pose;
    if (interrupt) this.reactionUntil = 0;
    if (this.time >= this.reactionUntil) this.play(pose, fade);
  }

  react(reaction: Reaction): void {
    const action = this.actions.get(reaction);
    if (!action) return;
    this.play(reaction, 0.15);
    const seconds = reaction === 'cheer' ? Math.min(action.getClip().duration * 1.5, 2.5) : action.getClip().duration;
    this.reactionUntil = this.time + seconds;
  }

  get reacting(): boolean {
    return this.time < this.reactionUntil;
  }

  update(dt: number): void {
    this.time += dt;
    if (this.reactionUntil && this.time >= this.reactionUntil) {
      this.reactionUntil = 0;
      this.play(this.basePose, 0.25);
    }
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    for (const m of this.ownedMeshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

export async function createCharacter(look: Appearance, height: number): Promise<Piece> {
  if (characterDef(look.character).collection) {
    const { CollectionModel } = await import('./collection');
    return new CollectionModel(look, height);
  }
  if (characterDef(look.character).figure) {
    const { FigureModel } = await import('./figures');
    return new FigureModel(look, height);
  }
  const gltf = await loadModel(look.character);
  return new CharacterModel(gltf, look, height);
}

// Anteprima da studio fotografico: piattaforma girevole in noce e ottone + luci a 3 punti.
export class CharacterPreview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private clock = new THREE.Clock();
  private character: Piece | null = null;
  private turntable = new THREE.Group();
  private fit: { height: number; width: number } | null = null;
  private frame = 0;
  private request = 0;
  private resizeObserver: ResizeObserver;

  private get reduceMotion(): boolean {
    return motionReduced();
  }

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Ambiente IBL da studio + illuminazione a 3 punti (chiave calda, fill freddo, controluce oro)
    this.scene.environment = getStudioEnvMap(this.renderer);
    this.scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x3b352c, 1.15));

    const key = new THREE.DirectionalLight(0xfff6e8, 2.35);
    key.position.set(2.4, 4.5, 3.2);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    key.shadow.bias = -0.0005;
    key.shadow.camera.left = key.shadow.camera.bottom = -2.2;
    key.shadow.camera.right = key.shadow.camera.top = 2.2;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 14;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xbcd8ff, 0.85);
    fill.position.set(-3.2, 2.1, 2.0);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffdca0, 1.25);
    rim.position.set(-0.6, 3.2, -3.5);
    this.scene.add(rim);

    // Piattaforma girevole da collezione in noce lucidato e anello d'ottone
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.06, 0.14, 40),
      new THREE.MeshStandardMaterial({ map: woodTex('walnut'), roughness: 0.36, metalness: 0.08 }),
    );
    plinth.position.y = -0.075;
    plinth.receiveShadow = true;
    this.turntable.add(plinth);

    const velvetTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 0.86, 0.012, 40),
      new THREE.MeshStandardMaterial({ color: 0x164234, roughness: 0.86, metalness: 0.02 }),
    );
    velvetTop.position.y = -0.004;
    velvetTop.receiveShadow = true;
    this.turntable.add(velvetTop);

    const brassBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.94, 0.022, 12, 48),
      new THREE.MeshStandardMaterial({
        color: 0xdca94a,
        roughness: 0.22,
        metalness: 0.94,
        bumpMap: brushedBumpTex(),
        bumpScale: 0.004,
      }),
    );
    brassBand.rotation.x = Math.PI / 2;
    brassBand.position.y = -0.015;
    this.turntable.add(brassBand);
    this.scene.add(this.turntable);

    this.frame3d();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.loop();
  }

  moveTo(container: HTMLElement): void {
    if (container === this.container) return;
    this.resizeObserver.unobserve(this.container);
    this.container = container;
    container.appendChild(this.renderer.domElement);
    this.resizeObserver.observe(container);
    this.resize();
  }

  async show(look: Appearance): Promise<void> {
    const req = ++this.request;
    try {
      const next = await createCharacter(look, 1.7);
      if (req !== this.request || !this.frame) {
        next.dispose();
        return;
      }
      const yaw = this.character?.root.rotation.y ?? -0.5;
      if (this.character) {
        this.scene.remove(this.character.root);
        this.character.dispose();
      }
      this.character = next;
      next.root.rotation.y = yaw;
      this.scene.add(next.root);
      if (characterDef(look.character).collection) {
        const size = new THREE.Box3().setFromObject(next.root).getSize(new THREE.Vector3());
        this.fit = { height: size.y, width: Math.hypot(size.x, size.z) };
        const s = Math.max(0.85, Math.min(1.5, Math.max(size.x, size.z) * 0.72));
        this.turntable.scale.set(s, 1, s);
      } else {
        this.fit = null;
        this.turntable.scale.set(1, 1, 1);
      }
      this.frame3d();
    } catch {
      /* anteprima non disponibile */
    }
  }

  private loop = (): void => {
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.1);
    if (this.character) {
      this.character.update(dt);
      if (!this.reduceMotion) {
        this.character.root.rotation.y += dt * 0.55;
        this.turntable.rotation.y = this.character.root.rotation.y;
      }
    }
    this.renderer.render(this.scene, this.camera);
  };

  private resize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frame3d();
  }

  private frame3d(): void {
    if (!this.fit) {
      this.camera.position.set(0, 1.5, 4.75);
      this.camera.lookAt(0, 0.96, 0);
      return;
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dist = Math.max((this.fit.height * 0.58) / tan, (this.fit.width * 0.54) / (tan * this.camera.aspect));
    const cy = this.fit.height * 0.46;
    this.camera.position.set(0, cy + dist * 0.2, dist * 1.05);
    this.camera.lookAt(0, cy, 0);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.character?.dispose();
    this.turntable.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.resizeObserver.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
