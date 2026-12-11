import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { board, currentBoard } from '../../data';
import { boardTitle } from '../../i18n';
import { centerTexture, spaceTexture } from './boardTextures';
import { dioramaData } from './diorama';
import { boardSide, spaceCenter, textRotation, TILE } from './layout';
import { woodTex } from './materials';
import { Coast } from './coast';

function engraving(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 144;
  const ctx = c.getContext('2d')!;
  const gold = ctx.createLinearGradient(0, 0, 0, c.height);
  gold.addColorStop(0, '#bd833e');
  gold.addColorStop(0.42, '#fff0af');
  gold.addColorStop(1, '#cd9340');
  ctx.fillStyle = ctx.strokeStyle = gold;
  ctx.lineWidth = 3;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText(boardTitle(currentBoard(), board).toUpperCase(), 1024, 74, 746);
  for (let side = 0; side < 2; side++) {
    ctx.save();
    if (side) { ctx.translate(2048, 0); ctx.scale(-1, 1); }
    for (const y of [16, 125]) ctx.fillRect(0, y, 1024, 3);
    for (let x = 0; x <= 600; x += 20) ctx.fillRect(x, 18, 2, x % 100 ? 8 : 16);
    ctx.fillRect(0, 70, 540, 3);
    for (let x = 60; x <= 560; x += 100) {
      ctx.beginPath();
      const arrow = side ? -16 : 16;
      ctx.moveTo(x + arrow, 58);
      ctx.lineTo(x, 72);
      ctx.lineTo(x + arrow, 86);
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    ctx.translate(605, 72);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(0, -30);
      ctx.lineTo(8, 0);
      ctx.fill();
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export function buildBoard(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const tiles: THREE.Mesh[] = [];
  const buildings: THREE.Group[] = [];
  const g = boardSide();
  const id = currentBoard();
  const coast = new Coast(scene, g + 2.04, id);
  const gold = new THREE.MeshStandardMaterial({ color: 0xffca65, metalness: 0.56, roughness: 0.29, emissive: 0x59320a });
  const enamel = new THREE.MeshStandardMaterial({
    color: id === 'alpi' ? 0x223555 : id === 'venti' ? 0x105469 : 0x103e42,
    roughness: 0.42, metalness: 0.22,
  });
  const layer = (span: number, y: number, h: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(span, h, span, 3, Math.min(0.09, h * 0.45)), mat);
    mesh.position.y = y;
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  layer(g + 2.04, -0.37, 0.35, new THREE.MeshStandardMaterial({ map: woodTex('walnut'), roughness: 0.42 }));
  layer(g + 2.07, -0.37, 0.044, gold);
  layer(g + 1.97, -0.202, 0.09, gold);
  layer(g + 1.88, -0.123, 0.165, enamel);
  layer(g + 0.09, -0.055, 0.036, gold);
  layer(g + 0.03, -0.054, 0.04, new THREE.MeshStandardMaterial({ color: 0x142329 }));
  const rail = new THREE.MeshBasicMaterial({ map: engraving(), transparent: true, depthWrite: false, toneMapped: false });
  const strip = new THREE.PlaneGeometry(g - 0.32, 0.76).rotateX(-Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const band = new THREE.Mesh(strip, rail);
    band.rotation.y = i * Math.PI / 2;
    band.position.set(0, -0.036, g / 2 + 0.45).applyQuaternion(band.quaternion);
    scene.add(band);
  }

  if (!dioramaData(id)) {
    const center = new THREE.Mesh(
      new THREE.PlaneGeometry(g - 2 + 0.04, g - 2 + 0.04),
      new THREE.MeshStandardMaterial({ map: centerTexture(renderer, id), roughness: 0.86 }),
    );
    center.rotation.x = -Math.PI / 2;
    center.position.y = -0.03;
    center.receiveShadow = true;
    scene.add(center);
  }

  const geo = new RoundedBoxGeometry(TILE, 0.094, TILE, 2, 0.038);
  geo.clearGroups();
  geo.addGroup(0, geo.attributes.position.count / 3, 0);
  geo.addGroup(geo.attributes.position.count / 3, geo.attributes.position.count / 6, 1);
  geo.addGroup(geo.attributes.position.count / 2, geo.attributes.position.count / 2, 0);
  board.spaces.forEach((space, i) => {
    const tex = spaceTexture(space, renderer);
    tex.center.set(0.5, 0.5);
    tex.rotation = textRotation(i);
    const top = new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.57, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.08,
    });
    const tile = new THREE.Mesh(geo, [gold, top]);
    tile.position.copy(spaceCenter(i)).setY(-0.044);
    tile.receiveShadow = true;
    tile.userData.spaceId = space.id;
    scene.add(tile);
    tiles.push(tile);

    const group = new THREE.Group();
    group.position.copy(spaceCenter(i));
    scene.add(group);
    buildings.push(group);
  });
  return { tiles, buildings, coast };
}

export function tileEdges(tiles: THREE.Mesh[]) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.shadowColor = '#fff';
  ctx.shadowBlur = 9;
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(9, 9, 110, 110, 9);
  ctx.stroke();
  const map = new THREE.CanvasTexture(c);
  const geo = new THREE.PlaneGeometry(1.02, 1.02).rotateX(-Math.PI / 2);
  return tiles.map(tile => {
    const edge = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map, toneMapped: false, transparent: true, depthWrite: false, opacity: 0,
    }));
    edge.position.y = 0.055;
    tile.add(edge);
    return edge;
  });
}
