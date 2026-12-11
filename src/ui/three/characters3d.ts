// Pedine 3D: le figurine illustrate (public/pedine) come sagome in piedi sul tabellone,
// sempre rivolte verso la telecamera, con un anello del colore del giocatore e piccole animazioni.
import * as THREE from 'three';
import type { Appearance } from '../../engine';
import { characterArt } from '../characters';
import { motionReduced } from '../motion';

export type Pose = 'idle' | 'walk' | 'jump' | 'cheer' | 'defeat' | 'sit' | 'hit' | 'collect' | 'build';
export type Reaction = 'cheer' | 'hit' | 'collect' | 'build';

const textureLoader = new THREE.TextureLoader();
const textures = new Map<string, Promise<THREE.Texture>>();

// Carica l'immagine di una pedina una sola volta (le pedine uguali la condividono).
export function loadPieceTexture(characterId: string): Promise<THREE.Texture> {
  const url = characterArt(characterId);
  let p = textures.get(url);
  if (!p) {
    p = textureLoader.loadAsync(url).then((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    });
    p.catch(() => textures.delete(url));
    textures.set(url, p);
  }
  return p;
}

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

export interface Piece {
  readonly root: THREE.Group;
  readonly reacting: boolean;
  play(pose: Pose, fade?: number): void;
  setBase(pose: Pose, fade?: number, interrupt?: boolean): void;
  react(reaction: Reaction): void;
  land(): void;
  update(dt: number): void;
  dispose(): void;
}

// durata delle reazioni (secondi)
const REACTION_TIME: Record<Reaction, number> = { cheer: 1.8, hit: 0.6, collect: 0.8, build: 0.8 };

export class IllustratedPiece implements Piece {
  readonly root = new THREE.Group();
  private sprite: THREE.Sprite;
  private material: THREE.SpriteMaterial;
  private ownedMeshes: THREE.Mesh[] = [];
  private basePose: Pose = 'idle';
  private pose: Pose = 'idle';
  private poseTime = 0;
  private reactionUntil = 0;
  private time = 0;
  private tilt = 0;
  private lift = 0;
  private landing = 1;
  private shadow?: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly spriteHeight: number;

  constructor(texture: THREE.Texture, look: Appearance, height: number) {
    const img = texture.image as { width: number; height: number } | undefined;
    const aspect = img && img.height ? img.width / img.height : 0.68;
    this.spriteHeight = height * 1.3;
    this.material = new THREE.SpriteMaterial({ map: texture, transparent: true, alphaTest: 0.08, depthWrite: true, toneMapped: false });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.center.set(0.5, 0.02);
    this.sprite.scale.set(this.spriteHeight * aspect, this.spriteHeight, 1);
    this.sprite.position.y = height * 0.03;
    this.root.add(this.sprite);

    // anello smaltato del colore del giocatore attorno ai piedi
    const tint = new THREE.Color(look.color);
    const r = this.spriteHeight * aspect * 0.36;
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r * 1.04, height * 0.095, 32, 1, true),
      new THREE.MeshStandardMaterial({ color: tint.clone().multiplyScalar(0.52), roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide }),
    );
    ring.position.y = height * 0.0475;
    this.root.add(ring);
    this.ownedMeshes.push(ring);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(r, 32),
      new THREE.MeshStandardMaterial({ color: tint, roughness: 0.4, metalness: 0.05 }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = height * 0.095;
    disc.receiveShadow = true;
    this.root.add(disc);
    this.ownedMeshes.push(disc);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(r * 0.95, height * 0.018, 6, 32),
      new THREE.MeshStandardMaterial({ color: 0xffdf83, metalness: 0.48, roughness: 0.27, emissive: 0x603205 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = disc.position.y;
    this.root.add(rim);
    this.ownedMeshes.push(rim);

    const shadowTex = contactShadowTex();
    if (shadowTex) {
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(r * 1.35, 24),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.004;
      this.shadow = shadow;
      this.root.add(shadow);
      this.ownedMeshes.push(shadow);
    }
  }

  play(pose: Pose): void {
    if (pose === this.pose) return;
    this.pose = pose;
    this.poseTime = 0;
  }

  setBase(pose: Pose, _fade = 0.2, interrupt = false): void {
    this.basePose = pose;
    if (interrupt) this.reactionUntil = 0;
    if (this.time >= this.reactionUntil) this.play(pose);
  }

  react(reaction: Reaction): void {
    this.pose = reaction;
    this.poseTime = 0;
    this.reactionUntil = this.time + REACTION_TIME[reaction];
  }

  get reacting(): boolean {
    return this.time < this.reactionUntil;
  }

  land(): void {
    this.landing = 0;
  }

  update(dt: number): void {
    this.time += dt;
    this.poseTime += dt;
    const still = motionReduced();
    if (this.reactionUntil && (still || this.time >= this.reactionUntil)) {
      this.reactionUntil = 0;
      this.play(this.basePose);
    }
    const t = this.poseTime;
    this.landing = Math.min(1, this.landing + dt / 0.32);
    let lift = 0;
    let tilt = 0;
    if (!still) {
      switch (this.pose) {
        case 'idle':
          tilt = Math.sin(this.time * 2.2) * 0.013;
          break;
        case 'walk':
          tilt = Math.sin(t * 14) * 0.1;
          break;
        case 'jump':
          tilt = Math.sin(Math.min(t / 0.66, 1) * Math.PI * 2) * 0.26;
          break;
        case 'cheer': {
          const u = (t / 0.6) % 1;
          lift = 0.24 * 4 * u * (1 - u);
          tilt = Math.sin(t * 10.47) * 0.19;
          break;
        }
        case 'collect':
          lift = Math.sin(Math.min(t / 0.5, 1) * Math.PI) * 0.16;
          tilt = Math.sin(t * 13) * 0.18 * Math.max(0, 1 - t / 0.8);
          break;
        case 'build':
          tilt = Math.sin(t * 18) * 0.16 * Math.max(0, 1 - t / 0.8);
          break;
        case 'hit':
          tilt = Math.sin(t * 33) * 0.26 * Math.max(0, 1 - t / 0.6);
          break;
        case 'defeat':
          tilt = 1.35;
          break;
      }
      tilt += Math.sin(this.landing * 9) * (1 - this.landing) ** 2 * 0.18;
    }
    const k = still ? 1 : 1 - Math.exp(-dt * (this.pose === 'defeat' ? 4 : 22));
    this.tilt += (tilt - this.tilt) * k;
    this.lift += (lift - this.lift) * k;
    this.material.rotation = this.tilt;
    this.material.color.setScalar(this.pose === 'defeat' ? 0.6 : this.pose === 'sit' ? 0.75 : 1);
    this.sprite.position.y = this.spriteHeight * (0.067 + this.lift);
    if (this.shadow) {
      const y = this.root.parent?.position.y ?? 0;
      this.shadow.position.y = 0.006 - y;
      this.shadow.material.opacity = Math.max(0, 1 - y * 1.8);
      this.shadow.scale.setScalar(1 + y * 0.7);
    }
  }

  dispose(): void {
    this.material.dispose();
    for (const m of this.ownedMeshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

export async function createCharacter(look: Appearance, height: number): Promise<Piece> {
  const texture = await loadPieceTexture(look.character);
  return new IllustratedPiece(texture, look, height);
}
