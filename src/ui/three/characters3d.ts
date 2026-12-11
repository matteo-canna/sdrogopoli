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
  private readonly spriteHeight: number;

  constructor(texture: THREE.Texture, look: Appearance, height: number) {
    const img = texture.image as { width: number; height: number } | undefined;
    const aspect = img && img.height ? img.width / img.height : 0.68;
    this.spriteHeight = height * 1.3;
    this.material = new THREE.SpriteMaterial({ map: texture, transparent: true, alphaTest: 0.08, depthWrite: true });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.center.set(0.5, 0.02);
    this.sprite.scale.set(this.spriteHeight * aspect, this.spriteHeight, 1);
    this.sprite.position.y = height * 0.03;
    this.root.add(this.sprite);

    // anello smaltato del colore del giocatore attorno ai piedi
    const tint = new THREE.Color(look.color);
    const r = this.spriteHeight * aspect * 0.36;
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r * 1.04, height * 0.05, 32, 1, true),
      new THREE.MeshStandardMaterial({ color: tint, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide }),
    );
    ring.position.y = height * 0.025;
    this.root.add(ring);
    this.ownedMeshes.push(ring);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(r, 32),
      new THREE.MeshStandardMaterial({ color: tint, roughness: 0.4, metalness: 0.05 }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = height * 0.05;
    disc.receiveShadow = true;
    this.root.add(disc);
    this.ownedMeshes.push(disc);

    const shadowTex = contactShadowTex();
    if (shadowTex) {
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(r * 1.35, 24),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.004;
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

  update(dt: number): void {
    this.time += dt;
    this.poseTime += dt;
    if (this.reactionUntil && this.time >= this.reactionUntil) {
      this.reactionUntil = 0;
      this.play(this.basePose);
    }
    const t = this.poseTime;
    const still = motionReduced();
    let lift = 0;
    let squash = 1;
    let tiltTarget = 0;
    switch (this.pose) {
      case 'idle':
        squash = still ? 1 : 1 + Math.sin(this.time * 2.2) * 0.012;
        break;
      case 'walk':
        lift = still ? 0 : Math.abs(Math.sin(t * 9)) * 0.06;
        tiltTarget = still ? 0 : Math.sin(t * 9) * 0.06;
        break;
      case 'jump':
        lift = still ? 0 : Math.max(0, Math.sin(Math.min(t / 0.6, 1) * Math.PI)) * 0.25;
        break;
      case 'cheer':
        lift = still ? 0 : Math.abs(Math.sin(t * 7)) * 0.18;
        squash = 1 + (still ? 0 : Math.sin(t * 14) * 0.03);
        break;
      case 'collect':
      case 'build':
        lift = still ? 0 : Math.max(0, Math.sin(Math.min(t / 0.5, 1) * Math.PI)) * 0.12;
        squash = 1 + Math.max(0, Math.sin(Math.min(t / 0.8, 1) * Math.PI)) * 0.06;
        break;
      case 'hit':
        tiltTarget = still ? 0 : Math.sin(t * 40) * 0.12 * Math.max(0, 1 - t / 0.6);
        break;
      case 'sit':
        squash = 0.9;
        break;
      case 'defeat':
        tiltTarget = 1.35;
        break;
    }
    // inclinazione morbida (la sconfitta si "corica" piano)
    this.tilt += (tiltTarget - this.tilt) * Math.min(1, dt * (this.pose === 'defeat' ? 4 : 18));
    this.material.rotation = this.tilt;
    this.material.color.setScalar(this.pose === 'defeat' ? 0.6 : this.pose === 'sit' ? 0.85 : 1);
    this.sprite.position.y = this.spriteHeight * (0.023 + lift * 0.35);
    this.sprite.scale.y = this.spriteHeight * squash;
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
