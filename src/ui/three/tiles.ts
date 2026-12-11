// Tabellone fisso di pregio: cornice artigianale in noce con filetti d'ottone, marciapiede in travertino,
// centro città dipinto per il tabellone attivo e caselle con texture HD.
import * as THREE from 'three';
import { board, currentBoard } from '../../data';
import { centerTexture, spaceTexture } from './boardTextures';
import { dioramaData } from './diorama';
import { boardSide, spaceCenter, textRotation, TILE } from './layout';
import { brushedBumpTex, woodTex } from './materials';

export function buildBoard(scene: THREE.Scene, renderer: THREE.WebGLRenderer): { tiles: THREE.Mesh[]; buildings: THREE.Group[] } {
  const tiles: THREE.Mesh[] = [];
  const buildings: THREE.Group[] = [];
  const g = boardSide();

  // Panno verde smeraldo del tavolo sotto il tabellone: radica il diorama nello spazio
  const tableFelt = new THREE.Mesh(
    new THREE.CylinderGeometry(g * 1.45, g * 1.5, 0.2, 64),
    new THREE.MeshStandardMaterial({ color: 0x153e2b, roughness: 0.94, metalness: 0.02 }),
  );
  tableFelt.position.y = -0.63;
  tableFelt.receiveShadow = true;
  scene.add(tableFelt);

  // Zoccolo/cornice esterna in legno di noce lucidato
  const walnutMat = new THREE.MeshStandardMaterial({
    map: woodTex('walnut'),
    roughness: 0.44,
    metalness: 0.08,
  });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(g + 2.15, 0.44, g + 2.15), walnutMat);
  plinth.position.y = -0.32;
  plinth.receiveShadow = true;
  scene.add(plinth);

  // Filetti in ottone spazzolato incassati sul bordo della cornice (effetto edizione da collezione)
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9ae52,
    roughness: 0.24,
    metalness: 0.9,
    bumpMap: brushedBumpTex(),
    bumpScale: 0.004,
  });
  const trimSpan = g + 1.88;
  const trimHalf = trimSpan / 2;
  const trimThickness = 0.045;
  for (const s of [-1, 1]) {
    const barZ = new THREE.Mesh(new THREE.BoxGeometry(trimSpan + trimThickness, 0.026, trimThickness), brassMat);
    barZ.position.set(0, -0.095, s * trimHalf);
    barZ.receiveShadow = true;
    const barX = new THREE.Mesh(new THREE.BoxGeometry(trimThickness, 0.026, trimSpan - trimThickness), brassMat);
    barX.position.set(s * trimHalf, -0.095, 0);
    barX.receiveShadow = true;
    scene.add(barZ, barX);
  }
  // Borchie d'ottone negli angoli della cornice
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.036, 0.22), brassMat);
      cap.position.set(sx * trimHalf, -0.092, sz * trimHalf);
      scene.add(cap);
    }
  }

  // Marciapiede rialzato in travertino caldo sotto le caselle
  const sidewalk = new THREE.Mesh(
    new THREE.BoxGeometry(g + 1.48, 0.14, g + 1.48),
    new THREE.MeshStandardMaterial({ color: 0xcbc3b3, roughness: 0.82, metalness: 0.04 }),
  );
  sidewalk.position.y = -0.11;
  sidewalk.receiveShadow = true;
  scene.add(sidewalk);

  // Filetto interno in ottone che incornicia il cortile della città
  const innerSpan = g - 2 + 0.08;
  const innerHalf = innerSpan / 2;
  for (const s of [-1, 1]) {
    const iZ = new THREE.Mesh(new THREE.BoxGeometry(innerSpan + 0.03, 0.018, 0.03), brassMat);
    iZ.position.set(0, -0.032, s * innerHalf);
    const iX = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.018, innerSpan), brassMat);
    iX.position.set(s * innerHalf, -0.032, 0);
    scene.add(iZ, iX);
  }

  // Centro: il suolo del diorama dipinto in base al tabellone attivo (Città / Valle / Isola)
  const center = new THREE.Mesh(
    new THREE.PlaneGeometry(g - 2 + 0.04, g - 2 + 0.04),
    new THREE.MeshStandardMaterial({ map: centerTexture(renderer, currentBoard()), roughness: 0.86, metalness: 0.02 }),
  );
  center.rotation.x = -Math.PI / 2;
  center.position.y = -0.036;
  center.receiveShadow = true;
  // i tabelloni illustrati hanno il loro plastico in rilievo (diorama.ts): il piano piatto non serve
  if (!dioramaData(currentBoard())) scene.add(center);

  // Caselle: blocchetti in cartoncino avorio con bordo caldo e stampa HD
  const geo = new THREE.BoxGeometry(TILE, 0.088, TILE);
  const sideMat = new THREE.MeshStandardMaterial({ color: 0xd4cab5, roughness: 0.72, metalness: 0.04 });
  board.spaces.forEach((space, i) => {
    const tex = spaceTexture(space, renderer);
    tex.center.set(0.5, 0.5);
    tex.rotation = textRotation(i);
    const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.68, metalness: 0.03, emissive: 0x000000 });
    // ordine facce BoxGeometry: +x, -x, +y, -y, +z, -z
    const tile = new THREE.Mesh(geo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
    tile.position.copy(spaceCenter(i)).setY(-0.042);
    tile.receiveShadow = true;
    tile.userData.spaceId = space.id;
    scene.add(tile);
    tiles.push(tile);

    const group = new THREE.Group();
    group.position.copy(spaceCenter(i));
    scene.add(group);
    buildings.push(group);
  });
  return { tiles, buildings };
}
