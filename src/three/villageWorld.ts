import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  FIELD_HALF_SIZE,
  HIDING_SPOTS,
  HOUSES,
  INITIAL_DOORS,
  type DoorSpec,
} from '../shared/worldLayout';

export interface AnimatedDoorHandle {
  spec: DoorSpec;
  pivot: THREE.Group;
  targetAngle: number;
  currentAngle: number;
}

export interface AnimatedBushHandle {
  id: string;
  group: THREE.Group;
  baseY: number;
  rustleEnergy: number;
}

export interface VillageWorldHandles {
  worldGroup: THREE.Group;
  doors: Map<string, AnimatedDoorHandle>;
  houseRoofs: Map<string, THREE.Group>;
  bushes: Map<string, AnimatedBushHandle>;
  pedestalGroup: THREE.Group;
  palBeaconGroup: THREE.Group;
  updateWildlife: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

function makeGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5D9B45';
  ctx.fillRect(0, 0, 512, 512);

  // Organic sunlit village meadow patches & grass blades
  for (let i = 0; i < 420; i += 1) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 10 + Math.random() * 28;
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(116, 174, 72, 0.28)' : 'rgba(72, 128, 52, 0.24)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 1600; i += 1) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = i % 3 === 0 ? '#79B852' : '#4E8638';
    ctx.fillRect(x, y, 2, 7 + Math.random() * 5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeTerracottaRoofTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#B24328';
  ctx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 16; row += 1) {
    const y = row * 16;
    ctx.fillStyle = row % 2 === 0 ? '#C24D30' : '#9E371F';
    ctx.fillRect(0, y, 256, 14);
    ctx.fillStyle = 'rgba(40, 14, 8, 0.32)';
    ctx.fillRect(0, y + 13, 256, 3);
    for (let col = 0; col < 16; col += 1) {
      const x = col * 16 + (row % 2) * 8;
      ctx.strokeStyle = 'rgba(60, 20, 10, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 16);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeWoodPlankTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 8; i += 1) {
    const x = i * 32;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, 0, 32, 256);
    ctx.fillStyle = 'rgba(25, 12, 5, 0.35)';
    ctx.fillRect(x, 0, 2, 256);
  }
  for (let i = 0; i < 240; i += 1) {
    ctx.fillStyle = 'rgba(30, 15, 5, 0.09)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 24 + Math.random() * 40);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makePlasterWallTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 600; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(120, 95, 68, 0.08)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 8, 4);
  }
  // Traditional lower stone wainscoting trim
  ctx.fillStyle = 'rgba(120, 98, 76, 0.25)';
  ctx.fillRect(0, 210, 256, 46);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeFloorTileTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(65, 48, 32, 0.25)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWallSegment(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  height: number,
  thickness: number,
  mat: THREE.Material,
): THREE.Mesh {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(len, height, thickness),
    mat,
  );
  mesh.position.set((x1 + x2) / 2, height / 2, (z1 + z2) / 2);
  mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createDoorOverhangLintel(
  door: DoorSpec,
  wallHeight: number,
  thickness: number,
  mat: THREE.Material,
): THREE.Mesh {
  const lintelH = Math.max(0.4, wallHeight - door.height);
  const geo =
    door.axis === 'x'
      ? new THREE.BoxGeometry(door.width + 0.12, lintelH, thickness)
      : new THREE.BoxGeometry(thickness, lintelH, door.width + 0.12);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(door.x, door.height + lintelH / 2, door.z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createInteractiveDoor(
  spec: DoorSpec,
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  brassMat: THREE.Material,
): { group: THREE.Group; handle: AnimatedDoorHandle } {
  const wrapper = new THREE.Group();

  // Carved wooden door frame jambs
  const jambGeo = new THREE.BoxGeometry(0.18, spec.height + 0.08, 0.56);
  const j1 = new THREE.Mesh(jambGeo, frameMat);
  const j2 = new THREE.Mesh(jambGeo, frameMat);
  if (spec.axis === 'x') {
    j1.position.set(spec.x - spec.width / 2, spec.height / 2, spec.z);
    j2.position.set(spec.x + spec.width / 2, spec.height / 2, spec.z);
  } else {
    j1.rotation.y = Math.PI / 2;
    j2.rotation.y = Math.PI / 2;
    j1.position.set(spec.x, spec.height / 2, spec.z - spec.width / 2);
    j2.position.set(spec.x, spec.height / 2, spec.z + spec.width / 2);
  }
  wrapper.add(j1, j2);

  // Hinged door pivot placed at exact hinge coordinate
  const pivot = new THREE.Group();
  pivot.position.set(spec.hingeX, 0, spec.hingeZ);
  wrapper.add(pivot);

  const leafW = spec.width - 0.14;
  const leafH = spec.height - 0.06;
  const leafGroup = new THREE.Group();
  if (spec.axis === 'x') {
    leafGroup.position.set(leafW / 2 + 0.05, leafH / 2, 0);
  } else {
    leafGroup.rotation.y = -Math.PI / 2;
    leafGroup.position.set(0, leafH / 2, leafW / 2 + 0.05);
  }
  pivot.add(leafGroup);

  // Main wooden door leaf
  const panel = new THREE.Mesh(
    new RoundedBoxGeometry(leafW, leafH, 0.14, 2, 0.02),
    woodMat,
  );
  panel.castShadow = true;
  panel.receiveShadow = true;
  leafGroup.add(panel);

  // Recessed traditional wood trim panels
  const upperInset = new THREE.Mesh(
    new THREE.BoxGeometry(leafW * 0.68, leafH * 0.34, 0.17),
    frameMat,
  );
  upperInset.position.y = 0.52;
  leafGroup.add(upperInset);

  const lowerInset = new THREE.Mesh(
    new THREE.BoxGeometry(leafW * 0.68, leafH * 0.32, 0.17),
    frameMat,
  );
  lowerInset.position.y = -0.5;
  leafGroup.add(lowerInset);

  // Brass door knobs (both sides so it's readable inside & outside)
  const knobGeo = new THREE.SphereGeometry(0.075, 12, 10);
  const knobFront = new THREE.Mesh(knobGeo, brassMat);
  knobFront.position.set(leafW * 0.36, -0.05, 0.11);
  const knobBack = knobFront.clone();
  knobBack.position.z = -0.11;
  leafGroup.add(knobFront, knobBack);

  return {
    group: wrapper,
    handle: {
      spec,
      pivot,
      targetAngle: 0,
      currentAngle: 0,
    },
  };
}

interface SharedPropAssets {
  barrelBodyGeo: THREE.LatheGeometry;
  barrelInteriorGeo: THREE.CylinderGeometry;
  barrelHoopMidGeo: THREE.TorusGeometry;
  barrelHoopEdgeGeo: THREE.TorusGeometry;
  barrelLidGeo: THREE.CylinderGeometry;
  unitDodecaGeo: THREE.DodecahedronGeometry;
  flowerGeo: THREE.SphereGeometry;
  bushGreenMats: THREE.MeshStandardMaterial[];
  bushFlowerMats: THREE.MeshStandardMaterial[];
}

function createSharedPropAssets(): SharedPropAssets {
  const barrelPts = [
    new THREE.Vector2(0.74, 0),
    new THREE.Vector2(0.86, 0.45),
    new THREE.Vector2(0.92, 0.95),
    new THREE.Vector2(0.88, 1.48),
    new THREE.Vector2(0.82, 1.72),
    new THREE.Vector2(0.74, 1.72),
    new THREE.Vector2(0.74, 0.12),
  ];
  return {
    barrelBodyGeo: new THREE.LatheGeometry(barrelPts, 18),
    barrelInteriorGeo: new THREE.CylinderGeometry(0.75, 0.75, 0.15, 14),
    barrelHoopMidGeo: new THREE.TorusGeometry(0.925, 0.036, 6, 20),
    barrelHoopEdgeGeo: new THREE.TorusGeometry(0.855, 0.036, 6, 20),
    barrelLidGeo: new THREE.CylinderGeometry(0.8, 0.8, 0.08, 16),
    unitDodecaGeo: new THREE.DodecahedronGeometry(1, 1),
    flowerGeo: new THREE.SphereGeometry(0.14, 6, 6),
    bushGreenMats: ['#2F7A32', '#3B8F3A', '#26672B', '#48A142'].map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0 }),
    ),
    bushFlowerMats: ['#E11D48', '#EC4899', '#F59E0B', '#F43F5E'].map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.45 }),
    ),
  };
}

function createGiantBarrel(
  shared: SharedPropAssets,
  woodMat: THREE.Material,
  ironMat: THREE.Material,
  darkInsideMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(shared.barrelBodyGeo, woodMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const interior = new THREE.Mesh(shared.barrelInteriorGeo, darkInsideMat);
  interior.position.y = 0.15;
  g.add(interior);

  for (const hy of [0.32, 0.95, 1.52]) {
    const hoop = new THREE.Mesh(
      hy === 0.95 ? shared.barrelHoopMidGeo : shared.barrelHoopEdgeGeo,
      ironMat,
    );
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = hy;
    g.add(hoop);
  }

  const lid = new THREE.Mesh(shared.barrelLidGeo, woodMat);
  lid.position.set(0.45, 1.76, -0.35);
  lid.rotation.set(0.14, 0.3, -0.25);
  lid.castShadow = true;
  g.add(lid);

  return g;
}

const BUSH_LOBE_OFFSETS = [
  { x: 0, y: 1.05, z: 0, r: 1.38 },
  { x: -0.88, y: 0.78, z: 0.42, r: 1.02 },
  { x: 0.86, y: 0.8, z: 0.38, r: 1.05 },
  { x: -0.58, y: 0.84, z: -0.78, r: 1.02 },
  { x: 0.64, y: 0.82, z: -0.74, r: 0.98 },
  { x: 0, y: 1.48, z: -0.1, r: 0.95 },
  { x: 0.15, y: 0.72, z: 0.92, r: 0.92 },
] as const;

function createLushBush(shared: SharedPropAssets, seed: number): THREE.Group {
  const g = new THREE.Group();

  BUSH_LOBE_OFFSETS.forEach((o, i) => {
    const mat = shared.bushGreenMats[(seed + i) % shared.bushGreenMats.length];
    const lobe = new THREE.Mesh(shared.unitDodecaGeo, mat);
    lobe.position.set(o.x, o.y, o.z);
    lobe.scale.set(o.r * 1.06, o.r * 0.86, o.r * 1.06);
    lobe.rotation.set(seed * 0.4 + i, i * 0.8, 0);
    lobe.castShadow = i < 2;
    lobe.receiveShadow = true;
    g.add(lobe);
  });

  const flowerMat = shared.bushFlowerMats[seed % shared.bushFlowerMats.length];
  for (let f = 0; f < 5; f += 1) {
    const ang = (f / 5) * Math.PI * 2 + seed * 0.3;
    const fl = new THREE.Mesh(shared.flowerGeo, flowerMat);
    fl.position.set(
      Math.cos(ang) * 1.32,
      0.82 + (f % 3) * 0.32,
      Math.sin(ang) * 1.28,
    );
    g.add(fl);
  }

  return g;
}

function createCentralBanyanTree(shared: SharedPropAssets): THREE.Group {
  const g = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#5B3E2B',
    roughness: 0.9,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#9A8F82',
    roughness: 0.85,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: '#E6A63A',
    roughness: 0.4,
    metalness: 0.45,
  });

  // Stone circular base ("Tiang / Pohon Jaga") where Seeker counts 15 -> 1
  const stoneRing = new THREE.Mesh(
    new THREE.CylinderGeometry(2.15, 2.35, 0.42, 24),
    stoneMat,
  );
  stoneRing.position.y = 0.21;
  stoneRing.receiveShadow = true;
  stoneRing.castShadow = true;
  g.add(stoneRing);

  const goldRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.38, 0.06, 8, 28),
    goldTrimMat,
  );
  goldRing.rotation.x = Math.PI / 2;
  goldRing.position.y = 0.08;
  g.add(goldRing);

  // Fluted Banyan trunk + buttress roots
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 1.32, 5.2, 12),
    barkMat,
  );
  trunk.position.y = 2.6;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const rootGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.2, 7);
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2;
    const rootMesh = new THREE.Mesh(rootGeo, barkMat);
    rootMesh.position.set(Math.cos(a) * 0.95, 1.0, Math.sin(a) * 0.95);
    rootMesh.rotation.z = Math.cos(a) * 0.32;
    rootMesh.rotation.x = -Math.sin(a) * 0.32;
    g.add(rootMesh);
  }

  // Lush layered tropical banyan canopy sharing unitDodecaGeo & 3 leaf materials
  const crowns = [
    { x: 0, y: 6.1, z: 0, r: 3.6 },
    { x: -2.4, y: 5.2, z: 1.4, r: 2.5 },
    { x: 2.5, y: 5.3, z: 1.1, r: 2.6 },
    { x: -1.8, y: 5.4, z: -2.2, r: 2.4 },
    { x: 2.1, y: 5.1, z: -1.9, r: 2.5 },
    { x: 0, y: 7.4, z: 0, r: 2.3 },
  ];
  crowns.forEach((c, idx) => {
    const m = new THREE.Mesh(
      shared.unitDodecaGeo,
      shared.bushGreenMats[idx % 3],
    );
    m.position.set(c.x, c.y, c.z);
    m.scale.set(c.r * 1.12, c.r * 0.72, c.r * 1.12);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  });

  // Hanging aerial roots sharing 1 geometry
  const vineGeo = new THREE.CylinderGeometry(0.035, 0.025, 3.1, 6);
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    const vine = new THREE.Mesh(vineGeo, barkMat);
    vine.position.set(Math.cos(a) * 2.2, 3.5, Math.sin(a) * 2.2);
    g.add(vine);
  }

  return g;
}

function createHaystack(): THREE.Group {
  const g = new THREE.Group();
  const strawMat = new THREE.MeshStandardMaterial({ color: '#D9A741', roughness: 0.92 });
  const strawDark = new THREE.MeshStandardMaterial({ color: '#B8862D', roughness: 0.94 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 2.05, 1.4, 14), strawMat);
  base.position.y = 0.7;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const top = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.35, 14), strawDark);
  top.position.y = 2.05;
  top.castShadow = true;
  g.add(top);

  return g;
}

function createBambooGazebo(woodMat: THREE.Material, roofMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#C69D53', roughness: 0.72 });

  // Raised bamboo sitting deck (players can crouch under/behind!)
  const deck = new THREE.Mesh(new RoundedBoxGeometry(3.8, 0.24, 3.2, 2, 0.04), bambooMat);
  deck.position.y = 0.75;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // 4 corner bamboo pillars
  const pillarGeo = new THREE.CylinderGeometry(0.1, 0.11, 2.95, 10);
  for (const sx of [-1.65, 1.65]) {
    for (const sz of [-1.35, 1.35]) {
      const p = new THREE.Mesh(pillarGeo, woodMat);
      p.position.set(sx, 1.48, sz);
      p.castShadow = true;
      g.add(p);
    }
  }

  // Woven privacy screen on back side
  const screen = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.6, 0.12), bambooMat);
  screen.position.set(0, 1.6, -1.35);
  screen.castShadow = true;
  g.add(screen);

  // Pitched pyramid terracotta roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.45, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 3.62;
  roof.castShadow = true;
  g.add(roof);

  return g;
}

function createStoneWell(woodMat: THREE.Material, roofMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#8A857C', roughness: 0.88 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#1D5E7A',
    roughness: 0.15,
    metalness: 0.1,
  });

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 1.05, 18), stoneMat);
  rim.position.y = 0.525;
  rim.castShadow = true;
  rim.receiveShadow = true;
  g.add(rim);

  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.1, 16), waterMat);
  water.position.y = 0.92;
  g.add(water);

  const post1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 8), woodMat);
  post1.position.set(-1.02, 1.6, 0);
  const post2 = post1.clone();
  post2.position.x = 1.02;
  g.add(post1, post2);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 0.95, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 3.1;
  roof.castShadow = true;
  g.add(roof);

  return g;
}

function createCratesOrCart(woodMat: THREE.Material, isCart: boolean): THREE.Group {
  const g = new THREE.Group();
  if (!isCart) {
    const c1 = new THREE.Mesh(new RoundedBoxGeometry(1.45, 1.45, 1.45, 2, 0.04), woodMat);
    c1.position.set(-0.5, 0.725, 0);
    c1.castShadow = true;
    c1.receiveShadow = true;
    const c2 = new THREE.Mesh(new RoundedBoxGeometry(1.25, 1.25, 1.25, 2, 0.04), woodMat);
    c2.position.set(0.85, 0.625, 0.35);
    c2.rotation.y = 0.35;
    c2.castShadow = true;
    const c3 = new THREE.Mesh(new RoundedBoxGeometry(1.05, 1.05, 1.05, 2, 0.04), woodMat);
    c3.position.set(-0.25, 1.95, 0.1);
    c3.rotation.y = -0.2;
    c3.castShadow = true;
    g.add(c1, c2, c3);
    return g;
  }

  // Traditional Madura wooden bullock cart (Gerobak Sapi / Pedati)
  const bed = new THREE.Mesh(new RoundedBoxGeometry(2.8, 0.95, 1.75, 2, 0.04), woodMat);
  bed.position.y = 1.15;
  bed.castShadow = true;
  g.add(bed);

  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 2.75, 12, 1, true, 0, Math.PI),
    new THREE.MeshStandardMaterial({
      color: '#C79B59',
      roughness: 0.85,
      side: THREE.DoubleSide,
    }),
  );
  canopy.rotation.z = Math.PI / 2;
  canopy.rotation.x = Math.PI / 2;
  canopy.position.y = 1.62;
  canopy.castShadow = true;
  g.add(canopy);

  const wheelMat = new THREE.MeshStandardMaterial({ color: '#4A2E1A', roughness: 0.8 });
  for (const sz of [-0.98, 0.98]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.09, 8, 16), wheelMat);
    wheel.position.set(0, 0.72, sz);
    wheel.castShadow = true;
    g.add(wheel);
  }
  return g;
}

function createBambooGrove(shared: SharedPropAssets): THREE.Group {
  const g = new THREE.Group();
  const culmMat = new THREE.MeshStandardMaterial({ color: '#D4B04C', roughness: 0.58 });
  const culmGeo = new THREE.CylinderGeometry(0.11, 0.14, 3.6, 7);
  const offsets: Array<[number, number, number]> = [
    [-0.75, -0.55, 0.06],
    [0.72, -0.6, -0.05],
    [-0.82, 0.58, 0.04],
    [0.78, 0.62, -0.06],
    [0.0, -0.88, 0.03],
    [0.05, 0.85, -0.04],
    [-0.35, 0.0, 0.02],
    [0.38, 0.05, -0.02],
  ];
  offsets.forEach(([ox, oz, tilt], idx) => {
    const culm = new THREE.Mesh(culmGeo, culmMat);
    culm.position.set(ox, 1.8, oz);
    culm.rotation.z = tilt;
    culm.rotation.x = -tilt * 0.8;
    culm.castShadow = true;
    g.add(culm);

    const crown = new THREE.Mesh(
      shared.unitDodecaGeo,
      shared.bushGreenMats[idx % shared.bushGreenMats.length],
    );
    crown.scale.set(0.95, 0.72, 0.95);
    crown.position.set(ox * 1.15, 3.4 + (idx % 3) * 0.22, oz * 1.15);
    crown.castShadow = true;
    g.add(crown);
  });

  // Low foliage cluster at base so players hiding inside are concealed
  const baseBush = new THREE.Mesh(shared.unitDodecaGeo, shared.bushGreenMats[0]);
  baseBush.scale.set(1.55, 0.95, 1.55);
  baseBush.position.set(0, 0.82, 0);
  baseBush.castShadow = true;
  g.add(baseBush);
  return g;
}

function createGuardPost(woodMat: THREE.Material, roofMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.3, 2.4, 2, 0.04), woodMat);
  deck.position.y = 0.5;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Back & side half-walls for concealment
  const backScreen = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, 0.14), woodMat);
  backScreen.position.set(0, 1.2, -1.1);
  backScreen.castShadow = true;
  g.add(backScreen);

  const postGeo = new THREE.CylinderGeometry(0.1, 0.12, 2.7, 8);
  for (const [px, pz] of [
    [-1.12, -1.02],
    [1.12, -1.02],
    [-1.12, 1.02],
    [1.12, 1.02],
  ] as const) {
    const p = new THREE.Mesh(postGeo, woodMat);
    p.position.set(px, 1.4, pz);
    p.castShadow = true;
    g.add(p);
  }

  // Hanging Bamboo Kentongan
  const kentongan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.16, 0.85, 10),
    new THREE.MeshStandardMaterial({ color: '#D99B26', roughness: 0.55 }),
  );
  kentongan.position.set(0.95, 1.85, 0.95);
  g.add(kentongan);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.2, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 3.2;
  roof.castShadow = true;
  g.add(roof);
  return g;
}

function createTerracottaStack(roofMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const clayMat = new THREE.MeshStandardMaterial({ color: '#A94A29', roughness: 0.74 });
  const jarGeo = new THREE.SphereGeometry(0.68, 12, 10);
  const coords: Array<[number, number, number]> = [
    [-0.65, 0.72, -0.35],
    [0.65, 0.72, -0.25],
    [0.0, 0.78, 0.55],
    [-0.1, 1.62, -0.1],
  ];
  coords.forEach(([x, y, z], i) => {
    const jar = new THREE.Mesh(jarGeo, i % 2 === 0 ? clayMat : roofMat);
    jar.scale.set(0.95, 1.22, 0.95);
    jar.position.set(x, y, z);
    jar.castShadow = true;
    jar.receiveShadow = true;
    g.add(jar);
  });
  return g;
}

export function buildMaduraVillageWorld(maxAnisotropy: number): VillageWorldHandles {
  const worldGroup = new THREE.Group();
  const doors = new Map<string, AnimatedDoorHandle>();
  const houseRoofs = new Map<string, THREE.Group>();
  const bushes = new Map<string, AnimatedBushHandle>();
  const disposables: Array<{ dispose: () => void }> = [];
  const sharedProps = createSharedPropAssets();

  const grassTex = makeGrassTexture(maxAnisotropy);
  const roofTex = makeTerracottaRoofTexture(maxAnisotropy);
  const darkWoodTex = makeWoodPlankTexture('#6B4426', maxAnisotropy);
  const warmWoodTex = makeWoodPlankTexture('#9A6638', maxAnisotropy);
  const plasterTex = makePlasterWallTexture('#F2E8D2', maxAnisotropy);
  const tileTex = makeFloorTileTexture('#C8B494', maxAnisotropy);
  disposables.push(grassTex, roofTex, darkWoodTex, warmWoodTex, plasterTex, tileTex);

  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex,
    roughness: 0.78,
    metalness: 0.04,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: darkWoodTex,
    roughness: 0.72,
    metalness: 0.04,
  });
  const warmWoodMat = new THREE.MeshStandardMaterial({
    map: warmWoodTex,
    roughness: 0.68,
    metalness: 0.04,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: plasterTex,
    roughness: 0.86,
    metalness: 0.0,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    map: tileTex,
    roughness: 0.74,
    metalness: 0.02,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#343A42',
    roughness: 0.36,
    metalness: 0.75,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#F2B84B',
    roughness: 0.28,
    metalness: 0.82,
  });
  const darkInsideMat = new THREE.MeshStandardMaterial({
    color: '#1E1510',
    roughness: 0.95,
  });
  disposables.push(
    roofMat,
    darkWoodMat,
    warmWoodMat,
    wallMat,
    floorMat,
    ironMat,
    brassMat,
    darkInsideMat,
  );

  // === 1. EXPANSIVE MEADOW GROUND & PACKED-EARTH VILLAGE PATHWAYS ===
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 340),
    new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  worldGroup.add(ground);

  // Central Tanèyan Lanjhâng warm sandy courtyard & connecting footpaths
  const earthMat = new THREE.MeshStandardMaterial({
    color: '#CDB287',
    roughness: 0.94,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const courtyard = new THREE.Mesh(new THREE.CircleGeometry(14, 36), earthMat);
  courtyard.rotation.x = -Math.PI / 2;
  courtyard.position.y = 0.02;
  courtyard.receiveShadow = true;
  worldGroup.add(courtyard);

  const pathConfigs = [
    { x: 0, z: -13, w: 5.5, d: 15 },
    { x: -14, z: -3, w: 14, d: 4.2 },
    { x: 14, z: -2, w: 14, d: 4.2 },
    { x: 0, z: 16, w: 4.6, d: 22 },
  ];
  for (const p of pathConfigs) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.d), earthMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(p.x, 0.022, p.z);
    strip.receiveShadow = true;
    worldGroup.add(strip);
  }

  // === 2. LOBBY CHARACTER SHOWCASE PEDESTAL (hidden during gameplay) ===
  const pedestalGroup = new THREE.Group();
  pedestalGroup.position.set(0, 0, 8.5);
  const pedStone = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.75, 0.28, 28),
    new THREE.MeshStandardMaterial({ color: '#E8DFC8', roughness: 0.6 }),
  );
  pedStone.position.y = 0.14;
  pedStone.receiveShadow = true;
  pedStone.castShadow = true;
  const pedGold = new THREE.Mesh(
    new THREE.TorusGeometry(1.52, 0.045, 10, 32),
    brassMat,
  );
  pedGold.rotation.x = Math.PI / 2;
  pedGold.position.y = 0.27;
  pedestalGroup.add(pedStone, pedGold);
  worldGroup.add(pedestalGroup);

  // === 3. CENTRAL POHON JAGA (BANYAN BASE TREE at 0,0) + GLOWING "PAL! +10" BEACON ===
  const banyan = createCentralBanyanTree(sharedProps);
  worldGroup.add(banyan);

  const palBeaconGroup = new THREE.Group();
  const palRingOuter = new THREE.Mesh(
    new THREE.RingGeometry(2.75, 3.35, 40),
    new THREE.MeshBasicMaterial({
      color: '#10B981',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  palRingOuter.rotation.x = -Math.PI / 2;
  palRingOuter.position.y = 0.05;
  palBeaconGroup.add(palRingOuter);

  const palRingInner = new THREE.Mesh(
    new THREE.RingGeometry(2.38, 2.62, 40),
    new THREE.MeshBasicMaterial({
      color: '#FDE047',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  palRingInner.rotation.x = -Math.PI / 2;
  palRingInner.position.y = 0.06;
  palBeaconGroup.add(palRingInner);

  // Floating crisp "POHON PAL! +10" sign sprite above trunk
  const palCanvas = document.createElement('canvas');
  palCanvas.width = 512;
  palCanvas.height = 128;
  const pctx = palCanvas.getContext('2d')!;
  pctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
  pctx.beginPath();
  pctx.roundRect(24, 16, 464, 96, 30);
  pctx.fill();
  pctx.lineWidth = 6;
  pctx.strokeStyle = '#FDE047';
  pctx.stroke();
  pctx.font = '800 40px "Plus Jakarta Sans", system-ui, sans-serif';
  pctx.fillStyle = '#FEF9C3';
  pctx.textAlign = 'center';
  pctx.textBaseline = 'middle';
  pctx.fillText('PAL! SENTUH POHON +30', 256, 65);
  const palTex = new THREE.CanvasTexture(palCanvas);
  palTex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(palTex);
  const palSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: palTex, transparent: true, depthWrite: false }),
  );
  palSprite.scale.set(4.2, 1.05, 1);
  palSprite.position.set(0, 4.15, 0);
  palBeaconGroup.add(palSprite);
  palBeaconGroup.visible = false;
  worldGroup.add(palBeaconGroup);

  // === 4. THREE ENTERABLE MADURA HOUSES WITH INTERIOR ROOMS & OPENABLE DOORS ===
  const wallT = 0.45;
  const doorById = new Map(INITIAL_DOORS.map((d) => [d.id, d]));

  // Build interactive hinged doors first
  for (const spec of INITIAL_DOORS) {
    const built = createInteractiveDoor(spec, warmWoodMat, darkWoodMat, brassMat);
    worldGroup.add(built.group);
    doors.set(spec.id, built.handle);
  }

  // Build Houses + Interior Rooms + Removable Roofs
  for (const h of HOUSES) {
    const houseGroup = new THREE.Group();
    worldGroup.add(houseGroup);

    // Raised tiled interior floor
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(h.width + 0.4, 0.18, h.depth + 0.4),
      floorMat,
    );
    floor.position.set(h.centerX, 0.09, h.centerZ);
    floor.receiveShadow = true;
    houseGroup.add(floor);

    // Subtle interior warm lantern glow
    const lanternMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10),
      new THREE.MeshStandardMaterial({
        color: '#FEF3C7',
        emissive: '#F59E0B',
        emissiveIntensity: 0.7,
      }),
    );
    lanternMesh.position.set(h.centerX, h.wallHeight - 0.55, h.centerZ);
    houseGroup.add(lanternMesh);

    // Roof Group (fades/hides when local player steps inside!)
    const roofGroup = new THREE.Group();
    const roofOverhang = 1.3;
    const roofBaseW = h.width + roofOverhang * 2;
    const roofBaseD = h.depth + roofOverhang * 2;
    const roofPeakH = 2.75;

    // Pitched hip roof using 4-sided pyramid stretched to house footprint
    const roofMesh = new THREE.Mesh(
      new THREE.ConeGeometry(Math.SQRT1_2, roofPeakH, 4),
      roofMat,
    );
    roofMesh.rotation.y = Math.PI / 4;
    roofMesh.scale.set(roofBaseW, 1, roofBaseD);
    roofMesh.position.set(h.centerX, h.wallHeight + roofPeakH / 2 - 0.1, h.centerZ);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    roofGroup.add(roofMesh);

    // Decorative Madura ridge crest beam (puncak atap)
    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(2.5, h.width * 0.42), 0.28, 0.34),
      brassMat,
    );
    ridge.position.set(h.centerX, h.wallHeight + roofPeakH - 0.12, h.centerZ);
    roofGroup.add(ridge);

    // Eaves fascia wood board
    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(roofBaseW + 0.1, 0.22, roofBaseD + 0.1),
      darkWoodMat,
    );
    fascia.position.set(h.centerX, h.wallHeight - 0.02, h.centerZ);
    roofGroup.add(fascia);

    houseGroup.add(roofGroup);
    houseRoofs.set(h.id, roofGroup);

    // Door lintels over every door of this house
    for (const did of h.doorIds) {
      const spec = doorById.get(did);
      if (spec) {
        houseGroup.add(createDoorOverhangLintel(spec, h.wallHeight, wallT, wallMat));
      }
    }
  }

  // --- ROMA INDUK WALLS & INTERIOR FURNITURE (center 0, -25; X:-8..8, Z:-30..-20) ---
  const riH = 4.0;
  worldGroup.add(
    createWallSegment(-8, -30, 8, -30, riH, wallT, wallMat), // Back N
    createWallSegment(-8, -30, -8, -20, riH, wallT, wallMat), // West
    createWallSegment(8, -30, 8, -20, riH, wallT, wallMat), // East
    createWallSegment(-8, -20, -3.5, -20, riH, wallT, wallMat), // Front S1
    createWallSegment(-1.5, -20, 3.5, -20, riH, wallT, wallMat), // Front S2
    createWallSegment(5.5, -20, 8, -20, riH, wallT, wallMat), // Front S3
    // Interior room partition at x = 0.5 leaving doorway z=-25.5..-23.5
    createWallSegment(0.5, -30, 0.5, -25.5, riH, 0.3, wallMat),
    createWallSegment(0.5, -23.5, 0.5, -20, riH, 0.3, wallMat),
  );
  // Roma Induk Front Verandah pillars & interior furniture
  for (const px of [-7.6, -4.2, 3.0, 7.6]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, riH, 10), darkWoodMat);
    pillar.position.set(px, riH / 2, -18.3);
    pillar.castShadow = true;
    worldGroup.add(pillar);
  }
  // Wooden table in Ruang Tamu (left room)
  const tamuTable = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.85, 1.3, 2, 0.04), warmWoodMat);
  tamuTable.position.set(-4.5, 0.5, -25.2);
  tamuTable.castShadow = true;
  worldGroup.add(tamuTable);
  // Carved Wardrobe (Lemari) in Kamar Dalam (right room) near hiding spot (5.8, -27.8)
  const lemari = new THREE.Mesh(new RoundedBoxGeometry(1.8, 2.5, 0.85, 2, 0.04), darkWoodMat);
  lemari.position.set(4.1, 1.35, -28.9);
  lemari.castShadow = true;
  worldGroup.add(lemari);
  // Wooden Dipan bed in right room
  const dipan = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.65, 1.7, 2, 0.05), warmWoodMat);
  dipan.position.set(6.0, 0.42, -23.0);
  worldGroup.add(dipan);

  // --- LANGGHAR BARA' WALLS & INTERIOR (center -26, -3; X:-31..-21, Z:-8..2) ---
  const lgH = 3.8;
  worldGroup.add(
    createWallSegment(-31, -8, -21, -8, lgH, wallT, wallMat),
    createWallSegment(-31, 2, -21, 2, lgH, wallT, wallMat),
    createWallSegment(-31, -8, -31, 2, lgH, wallT, wallMat),
    createWallSegment(-21, -8, -21, -4.0, lgH, wallT, wallMat),
    createWallSegment(-21, -2.0, -21, 2, lgH, wallT, wallMat),
  );
  // Woven prayer mat (Tèker) & privacy curtain inside Langghâr
  const matMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 0.04, 4.2),
    new THREE.MeshStandardMaterial({ color: '#0D8A5F', roughness: 0.85 }),
  );
  matMesh.position.set(-26, 0.21, -3);
  worldGroup.add(matMesh);
  const curtain = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 2.4, 0.14),
    new THREE.MeshStandardMaterial({ color: '#C83E2B', roughness: 0.78 }),
  );
  curtain.position.set(-28.4, 1.35, -4.6);
  worldGroup.add(curtain);

  // --- DAPOR & GHUDHANG WALLS & INTERIOR (center 26, -4; X:20.5..31.5, Z:-9..1) ---
  const dpH = 3.7;
  worldGroup.add(
    createWallSegment(20.5, -9, 31.5, -9, dpH, wallT, wallMat),
    createWallSegment(20.5, 1, 31.5, 1, dpH, wallT, wallMat),
    createWallSegment(31.5, -9, 31.5, 1, dpH, wallT, wallMat),
    createWallSegment(20.5, -9, 20.5, -2.5, dpH, wallT, wallMat),
    createWallSegment(20.5, -0.5, 20.5, 1, dpH, wallT, wallMat),
    // Partition wall at z=-4.5 with doorway x=25..27
    createWallSegment(20.5, -4.5, 25.0, -4.5, dpH, 0.3, wallMat),
    createWallSegment(27.0, -4.5, 31.5, -4.5, dpH, 0.3, wallMat),
  );
  // Rice sacks (Karung) & clay jars inside Dâpor/Ghudhâng
  const sackMat = new THREE.MeshStandardMaterial({ color: '#D6C098', roughness: 0.92 });
  for (let i = 0; i < 4; i += 1) {
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 10), sackMat);
    sack.scale.set(1.1, 1.35, 0.95);
    sack.position.set(27.4 + (i % 2) * 1.15, 0.75, -7.8 + Math.floor(i / 2) * 0.9);
    sack.castShadow = true;
    worldGroup.add(sack);
  }
  const jarMat = new THREE.MeshStandardMaterial({ color: '#8C4328', roughness: 0.75 });
  const jar = new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 10), jarMat);
  jar.scale.set(1, 1.25, 1);
  jar.position.set(29.5, 0.72, -1.5);
  worldGroup.add(jar);

  // --- BALE PENDHOPO & RUANG BACA (center 23, 22; X:17..29, Z:17..27) ---
  const pdH = 3.8;
  worldGroup.add(
    createWallSegment(17, 17, 29, 17, pdH, wallT, wallMat),
    createWallSegment(17, 27, 29, 27, pdH, wallT, wallMat),
    createWallSegment(29, 17, 29, 27, pdH, wallT, wallMat),
    createWallSegment(17, 17, 17, 19.5, pdH, wallT, wallMat),
    createWallSegment(17, 21.5, 17, 27, pdH, wallT, wallMat),
    // Interior partition at x=23.5 leaving doorway z=21..23
    createWallSegment(23.5, 17, 23.5, 21.0, pdH, 0.3, wallMat),
    createWallSegment(23.5, 23.0, 23.5, 27, pdH, 0.3, wallMat),
  );
  // Bookshelf in Ruang Baca (east room of Pendhopo) near hiding spot (26.8, 24.6)
  const shelf = new THREE.Mesh(new RoundedBoxGeometry(1.9, 2.35, 0.7, 2, 0.04), darkWoodMat);
  shelf.position.set(27.2, 1.28, 25.9);
  shelf.castShadow = true;
  worldGroup.add(shelf);

  // === 5. ALL INTERACTIVE HIDING OBJECTS (Tong, Semak, Bambu, Gerobak, Pos Ronda, Tempayan, Jerami, Balè) ===
  let bushSeed = 1;
  for (const spot of HIDING_SPOTS) {
    if (spot.kind === 'barrel') {
      const barrel = createGiantBarrel(sharedProps, warmWoodMat, ironMat, darkInsideMat);
      barrel.position.set(spot.x, 0, spot.z);
      barrel.rotation.y = (spot.x + spot.z) * 0.4;
      worldGroup.add(barrel);
    } else if (spot.kind === 'bush') {
      const bush = createLushBush(sharedProps, bushSeed++);
      bush.position.set(spot.x, 0, spot.z);
      worldGroup.add(bush);
      bushes.set(spot.id, {
        id: spot.id,
        group: bush,
        baseY: 0,
        rustleEnergy: 0,
      });
    } else if (spot.kind === 'bamboo') {
      const bamboo = createBambooGrove(sharedProps);
      bamboo.position.set(spot.x, 0, spot.z);
      worldGroup.add(bamboo);
      bushes.set(spot.id, {
        id: spot.id,
        group: bamboo,
        baseY: 0,
        rustleEnergy: 0,
      });
    } else if (spot.kind === 'haystack') {
      const hay = createHaystack();
      hay.position.set(spot.x, 0, spot.z);
      worldGroup.add(hay);
    } else if (spot.kind === 'gazebo') {
      const gazebo = createBambooGazebo(darkWoodMat, roofMat);
      gazebo.position.set(spot.x, 0, spot.z);
      worldGroup.add(gazebo);
    } else if (spot.kind === 'cart') {
      const cart = createCratesOrCart(warmWoodMat, true);
      cart.position.set(spot.x, 0, spot.z);
      cart.rotation.y = (spot.x * 0.25) % Math.PI;
      worldGroup.add(cart);
    } else if (spot.kind === 'guardpost') {
      const post = createGuardPost(darkWoodMat, roofMat);
      post.position.set(spot.x, 0, spot.z);
      worldGroup.add(post);
    } else if (spot.kind === 'terracotta') {
      const stack = createTerracottaStack(roofMat);
      stack.position.set(spot.x, 0, spot.z);
      worldGroup.add(stack);
    } else if (spot.kind === 'crates' && !spot.insideHouseId) {
      const prop = createCratesOrCart(warmWoodMat, false);
      prop.position.set(spot.x, 0, spot.z);
      worldGroup.add(prop);
    }
  }

  // Stone Well landmark at (7, 10.5) matching WORLD_COLLIDERS well-core
  const well = createStoneWell(darkWoodMat, roofMat);
  well.position.set(7, 0, 10.5);
  worldGroup.add(well);

  // === 6. INSTANCED VILLAGE PERIMETER (4 DRAW CALLS TOTAL: FENCE + PALMS + DISTANT HILLS) ===
  const fenceHalf = FIELD_HALF_SIZE + 0.5;
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#BFA05E', roughness: 0.78 });
  const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.55, 6);
  const railGeo = new THREE.CylinderGeometry(0.065, 0.065, 4.0, 5);

  const fenceSides: Array<[number, number, number, number]> = [
    [-fenceHalf, -fenceHalf, fenceHalf, -fenceHalf],
    [fenceHalf, -fenceHalf, fenceHalf, fenceHalf],
    [fenceHalf, fenceHalf, -fenceHalf, fenceHalf],
    [-fenceHalf, fenceHalf, -fenceHalf, -fenceHalf],
  ];

  const fenceDummy = new THREE.Object3D();
  const postMatrices: THREE.Matrix4[] = [];
  const railMatrices: THREE.Matrix4[] = [];

  for (const [x1, z1, x2, z2] of fenceSides) {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.floor(dist / 4);
    const ang = Math.atan2(z2 - z1, x2 - x1);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      fenceDummy.position.set(x1 + (x2 - x1) * t, 0.77, z1 + (z2 - z1) * t);
      fenceDummy.rotation.set(0, 0, 0);
      fenceDummy.scale.set(1, 1, 1);
      fenceDummy.updateMatrix();
      postMatrices.push(fenceDummy.matrix.clone());

      if (i < steps) {
        const mx = x1 + (x2 - x1) * ((i + 0.5) / steps);
        const mz = z1 + (z2 - z1) * ((i + 0.5) / steps);
        for (const ry of [0.55, 1.15]) {
          fenceDummy.position.set(mx, ry, mz);
          fenceDummy.rotation.set(0, -ang, Math.PI / 2);
          fenceDummy.scale.set(1, 1, 1);
          fenceDummy.updateMatrix();
          railMatrices.push(fenceDummy.matrix.clone());
        }
      }
    }
  }

  const instancedPosts = new THREE.InstancedMesh(postGeo, bambooMat, postMatrices.length);
  postMatrices.forEach((m, i) => instancedPosts.setMatrixAt(i, m));
  instancedPosts.instanceMatrix.needsUpdate = true;
  instancedPosts.computeBoundingSphere();
  worldGroup.add(instancedPosts);

  const instancedRails = new THREE.InstancedMesh(railGeo, bambooMat, railMatrices.length);
  railMatrices.forEach((m, i) => instancedRails.setMatrixAt(i, m));
  instancedRails.instanceMatrix.needsUpdate = true;
  instancedRails.computeBoundingSphere();
  worldGroup.add(instancedRails);

  // Instanced Perimeter Coconut Palms (2 draw calls total instead of 300+ meshes!)
  const palmRingCount = 18;
  const segsPerPalm = 5;
  const frondsPerPalm = 7;
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: '#78583C', roughness: 0.88 });
  const palmLeafMat = new THREE.MeshStandardMaterial({ color: '#398A36', roughness: 0.72 });
  const palmSegGeo = new THREE.CylinderGeometry(0.24, 0.3, 1.75, 7);
  const palmFrondGeo = new THREE.ConeGeometry(0.55, 3.7, 5);

  const instancedPalmTrunks = new THREE.InstancedMesh(
    palmSegGeo,
    palmTrunkMat,
    palmRingCount * segsPerPalm,
  );
  const instancedPalmFronds = new THREE.InstancedMesh(
    palmFrondGeo,
    palmLeafMat,
    palmRingCount * frondsPerPalm,
  );

  const palmRootMat = new THREE.Matrix4();
  const localMat = new THREE.Matrix4();
  const finalMat = new THREE.Matrix4();
  const palmObj = new THREE.Object3D();
  let trunkIdx = 0;
  let frondIdx = 0;

  for (let i = 0; i < palmRingCount; i += 1) {
    const ang = (i / palmRingCount) * Math.PI * 2 + 0.15;
    const rad = FIELD_HALF_SIZE + 8 + (i % 3) * 5;
    const sc = 0.86 + (i % 4) * 0.11;

    palmObj.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    palmObj.rotation.set(0, ang * 1.7, 0);
    palmObj.scale.setScalar(sc);
    palmObj.updateMatrix();
    palmRootMat.copy(palmObj.matrix);

    for (let s = 0; s < segsPerPalm; s += 1) {
      const taper = 1 - s * 0.08;
      palmObj.position.set(Math.sin(s * 0.25) * 0.52, 0.85 + s * 1.65, 0);
      palmObj.rotation.set(0, 0, -0.07);
      palmObj.scale.set(taper, 1, taper);
      palmObj.updateMatrix();
      localMat.copy(palmObj.matrix);
      finalMat.multiplyMatrices(palmRootMat, localMat);
      instancedPalmTrunks.setMatrixAt(trunkIdx++, finalMat);
    }

    for (let f = 0; f < frondsPerPalm; f += 1) {
      const fang = (f / frondsPerPalm) * Math.PI * 2;
      palmObj.position.set(
        0.5 + Math.cos(fang) * 1.55,
        8.6,
        Math.sin(fang) * 1.55,
      );
      palmObj.rotation.set(0, -fang, -Math.PI / 2 - 0.38);
      palmObj.scale.set(0.35, 1, 0.9);
      palmObj.updateMatrix();
      localMat.copy(palmObj.matrix);
      finalMat.multiplyMatrices(palmRootMat, localMat);
      instancedPalmFronds.setMatrixAt(frondIdx++, finalMat);
    }
  }
  instancedPalmTrunks.instanceMatrix.needsUpdate = true;
  instancedPalmFronds.instanceMatrix.needsUpdate = true;
  instancedPalmTrunks.computeBoundingSphere();
  instancedPalmFronds.computeBoundingSphere();
  worldGroup.add(instancedPalmTrunks, instancedPalmFronds);

  // Rolling sunlit distant Madura hills sharing 1 unit hemisphere geometry
  const hillMat = new THREE.MeshStandardMaterial({
    color: '#6C9A5E',
    roughness: 0.95,
  });
  const sharedHillGeo = new THREE.SphereGeometry(
    1,
    14,
    8,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.5,
  );
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2;
    const dist = 105 + (i % 3) * 18;
    const radius = 26 + (i % 4) * 8;
    const hill = new THREE.Mesh(sharedHillGeo, hillMat);
    hill.scale.set(radius * 1.6, radius * (0.45 + (i % 3) * 0.12), radius * 1.2);
    hill.position.set(Math.cos(ang) * dist, -1.5, Math.sin(ang) * dist);
    worldGroup.add(hill);
  }

  // === 7. DYNAMIC 3D VILLAGE CATS (KUCING KAMPUNG) & BIRDS (BURUNG DESA) ===
  const catBodyGeo = new RoundedBoxGeometry(0.28, 0.24, 0.56, 2, 0.06);
  const catHeadGeo = new THREE.SphereGeometry(0.165, 10, 10);
  const catEarGeo = new THREE.ConeGeometry(0.065, 0.13, 4);
  const catLegGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.24, 7);
  const catTailGeo = new THREE.CylinderGeometry(0.026, 0.036, 0.38, 7);
  const catEyeGeo = new THREE.SphereGeometry(0.024, 6, 6);

  const catPalettes = [
    { coat: '#EA580C', accent: '#FFF7ED', ear: '#F97316' }, // Kucing Oyen
    { coat: '#FAF5EE', accent: '#D97706', ear: '#1F2937' }, // Kucing Belang Tiga (Calico)
    { coat: '#1E293B', accent: '#F8FAFC', ear: '#0F172A' }, // Kucing Hitam Putih (Tuxedo)
    { coat: '#64748B', accent: '#E2E8F0', ear: '#475569' }, // Kucing Abu Tabby
  ];
  const catEyeMat = new THREE.MeshBasicMaterial({ color: '#10B981' });
  const catNoseMat = new THREE.MeshBasicMaterial({ color: '#FB7185' });
  const catCoatMats = catPalettes.map((p) => ({
    coat: new THREE.MeshStandardMaterial({ color: p.coat, roughness: 0.78 }),
    accent: new THREE.MeshStandardMaterial({ color: p.accent, roughness: 0.8 }),
    ear: new THREE.MeshStandardMaterial({ color: p.ear, roughness: 0.78 }),
  }));

  interface AnimatedCat {
    root: THREE.Group;
    headPivot: THREE.Group;
    tailPivot: THREE.Group;
    legs: [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh];
    x: number;
    z: number;
    targetX: number;
    targetZ: number;
    yaw: number;
    speed: number;
    pauseTimer: number;
    phaseOffset: number;
  }

  const pickCatWaypoint = (seed: number): { x: number; z: number } => {
    const angle = (Math.random() * Math.PI * 2 + seed) % (Math.PI * 2);
    const radius = 5.5 + Math.random() * 22.0;
    return {
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
    };
  };

  const animatedCats: AnimatedCat[] = [];
  const catCount = 7;

  for (let i = 0; i < catCount; i += 1) {
    const mats = catCoatMats[i % catCoatMats.length];
    const root = new THREE.Group();

    const torso = new THREE.Mesh(catBodyGeo, mats.coat);
    torso.position.set(0, 0.28, 0);
    torso.castShadow = true;
    root.add(torso);

    const chestPatch = new THREE.Mesh(catHeadGeo, mats.accent);
    chestPatch.scale.set(0.76, 0.72, 0.65);
    chestPatch.position.set(0, 0.27, 0.22);
    root.add(chestPatch);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.42, 0.28);
    root.add(headPivot);

    const head = new THREE.Mesh(catHeadGeo, mats.coat);
    head.castShadow = true;
    headPivot.add(head);

    const earL = new THREE.Mesh(catEarGeo, mats.ear);
    earL.position.set(-0.09, 0.15, 0.02);
    earL.rotation.z = 0.22;
    const earR = new THREE.Mesh(catEarGeo, mats.ear);
    earR.position.set(0.09, 0.15, 0.02);
    earR.rotation.z = -0.22;
    headPivot.add(earL, earR);

    const eyeL = new THREE.Mesh(catEyeGeo, catEyeMat);
    eyeL.position.set(-0.06, 0.03, 0.145);
    const eyeR = new THREE.Mesh(catEyeGeo, catEyeMat);
    eyeR.position.set(0.06, 0.03, 0.145);
    const nose = new THREE.Mesh(catEyeGeo, catNoseMat);
    nose.scale.setScalar(0.8);
    nose.position.set(0, -0.01, 0.162);
    headPivot.add(eyeL, eyeR, nose);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.34, -0.26);
    root.add(tailPivot);
    const tail = new THREE.Mesh(catTailGeo, mats.ear);
    tail.position.set(0, 0.16, -0.06);
    tail.rotation.x = -0.55;
    tailPivot.add(tail);

    const legCoords: [
      [number, number],
      [number, number],
      [number, number],
      [number, number],
    ] = [
      [-0.085, 0.18],
      [0.085, 0.18],
      [-0.085, -0.18],
      [0.085, -0.18],
    ];
    const makeCatLeg = ([lx, lz]: [number, number]): THREE.Mesh => {
      const leg = new THREE.Mesh(catLegGeo, mats.accent);
      leg.position.set(lx, 0.12, lz);
      root.add(leg);
      return leg;
    };
    const legs: [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh] = [
      makeCatLeg(legCoords[0]),
      makeCatLeg(legCoords[1]),
      makeCatLeg(legCoords[2]),
      makeCatLeg(legCoords[3]),
    ];

    const startPt = pickCatWaypoint(i * 1.15);
    const nextPt = pickCatWaypoint(i * 2.4 + 1.2);
    root.position.set(startPt.x, 0, startPt.z);
    worldGroup.add(root);

    animatedCats.push({
      root,
      headPivot,
      tailPivot,
      legs,
      x: startPt.x,
      z: startPt.z,
      targetX: nextPt.x,
      targetZ: nextPt.z,
      yaw: Math.atan2(nextPt.x - startPt.x, nextPt.z - startPt.z),
      speed: 1.45 + (i % 3) * 0.32,
      pauseTimer: (i % 3) * 1.1,
      phaseOffset: i * 1.7,
    });
  }

  // Dynamic 3D Village Birds (Flapping Wings & Soaring Flocks)
  const birdBodyGeo = new THREE.ConeGeometry(0.11, 0.36, 7);
  birdBodyGeo.rotateX(Math.PI / 2);
  const birdWingGeo = new THREE.BoxGeometry(0.34, 0.025, 0.16);
  const birdTailGeo = new THREE.ConeGeometry(0.08, 0.18, 5);
  birdTailGeo.rotateX(-Math.PI / 2);
  const birdBeakGeo = new THREE.ConeGeometry(0.032, 0.09, 5);
  birdBeakGeo.rotateX(Math.PI / 2);

  const birdBeakMat = new THREE.MeshBasicMaterial({ color: '#F59E0B' });
  const birdMats = [
    new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.55 }), // Kepodang Emas
    new THREE.MeshStandardMaterial({ color: '#38BDF8', roughness: 0.55 }), // Raja Udang Biru
    new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.55 }), // Jalak Putih
    new THREE.MeshStandardMaterial({ color: '#FB7185', roughness: 0.55 }), // Nuri Merah
  ];

  interface AnimatedBird {
    root: THREE.Group;
    leftWingPivot: THREE.Group;
    rightWingPivot: THREE.Group;
    centerX: number;
    centerZ: number;
    radiusX: number;
    radiusZ: number;
    baseAltitude: number;
    angularSpeed: number;
    angle: number;
    flapSpeed: number;
    phaseOffset: number;
  }

  const animatedBirds: AnimatedBird[] = [];
  const birdCount = 12;

  for (let i = 0; i < birdCount; i += 1) {
    const bMat = birdMats[i % birdMats.length];
    const root = new THREE.Group();

    const body = new THREE.Mesh(birdBodyGeo, bMat);
    root.add(body);

    const tail = new THREE.Mesh(birdTailGeo, bMat);
    tail.position.set(0, 0.02, -0.2);
    root.add(tail);

    const beak = new THREE.Mesh(birdBeakGeo, birdBeakMat);
    beak.position.set(0, 0.02, 0.21);
    root.add(beak);

    const leftWingPivot = new THREE.Group();
    leftWingPivot.position.set(-0.06, 0.03, 0.02);
    const leftWing = new THREE.Mesh(birdWingGeo, bMat);
    leftWing.position.set(-0.16, 0, 0);
    leftWingPivot.add(leftWing);
    root.add(leftWingPivot);

    const rightWingPivot = new THREE.Group();
    rightWingPivot.position.set(0.06, 0.03, 0.02);
    const rightWing = new THREE.Mesh(birdWingGeo, bMat);
    rightWing.position.set(0.16, 0, 0);
    rightWingPivot.add(rightWing);
    root.add(rightWingPivot);

    worldGroup.add(root);

    const ringIndex = i % 3;
    animatedBirds.push({
      root,
      leftWingPivot,
      rightWingPivot,
      centerX: ringIndex === 0 ? 0 : ringIndex === 1 ? -11 + (i % 4) * 7 : 10 - (i % 4) * 6,
      centerZ: ringIndex === 0 ? 0 : ringIndex === 1 ? -8 + (i % 3) * 8 : 9 - (i % 3) * 7,
      radiusX: 7.5 + (i % 5) * 4.2,
      radiusZ: 6.2 + ((i + 2) % 5) * 3.8,
      baseAltitude: 5.2 + (i % 4) * 1.65,
      angularSpeed: (0.34 + (i % 4) * 0.09) * (i % 2 === 0 ? 1 : -1),
      angle: (i / birdCount) * Math.PI * 2,
      flapSpeed: 13 + (i % 4) * 2.2,
      phaseOffset: i * 0.9,
    });
  }

  const updateWildlife = (elapsed: number, dt: number) => {
    // 1. Update wandering village cats
    for (const cat of animatedCats) {
      const t = elapsed + cat.phaseOffset;
      cat.tailPivot.rotation.z = Math.sin(t * 4.2) * 0.35;

      if (cat.pauseTimer > 0) {
        cat.pauseTimer -= dt;
        // Sit/idle and look around curiously
        cat.headPivot.rotation.y = Math.sin(t * 2.1) * 0.42;
        cat.headPivot.rotation.x = Math.sin(t * 1.5) * 0.12;
        for (const leg of cat.legs) {
          leg.rotation.x = THREE.MathUtils.damp(leg.rotation.x, 0, 10, dt);
        }
        continue;
      }

      const dx = cat.targetX - cat.x;
      const dz = cat.targetZ - cat.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.65) {
        const next = pickCatWaypoint(t);
        cat.targetX = next.x;
        cat.targetZ = next.z;
        cat.pauseTimer = 1.4 + Math.random() * 2.6;
        continue;
      }

      const step = Math.min(dist, cat.speed * dt);
      cat.x += (dx / dist) * step;
      cat.z += (dz / dist) * step;

      const desiredYaw = Math.atan2(dx, dz);
      let yawDiff = desiredYaw - cat.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      cat.yaw += yawDiff * (1 - Math.exp(-8 * dt));

      const stride = Math.sin(t * 11.5) * 0.52;
      cat.legs[0].rotation.x = stride;
      cat.legs[3].rotation.x = stride;
      cat.legs[1].rotation.x = -stride;
      cat.legs[2].rotation.x = -stride;
      cat.headPivot.rotation.y = THREE.MathUtils.damp(cat.headPivot.rotation.y, 0, 8, dt);

      cat.root.position.set(cat.x, Math.abs(Math.sin(t * 11.5)) * 0.035, cat.z);
      cat.root.rotation.y = cat.yaw;
    }

    // 2. Update soaring & flapping village birds
    for (const bird of animatedBirds) {
      bird.angle += bird.angularSpeed * dt;
      const t = elapsed + bird.phaseOffset;

      const nx = bird.centerX + Math.cos(bird.angle) * bird.radiusX;
      const nz = bird.centerZ + Math.sin(bird.angle) * bird.radiusZ;
      const ny =
        bird.baseAltitude +
        Math.sin(t * 1.6) * 0.85 +
        Math.cos(bird.angle * 2) * 0.45;

      const vx = -Math.sin(bird.angle) * bird.radiusX * bird.angularSpeed;
      const vz = Math.cos(bird.angle) * bird.radiusZ * bird.angularSpeed;

      bird.root.position.set(nx, ny, nz);
      bird.root.rotation.y = Math.atan2(vx, vz);
      // Bank smoothly into turns
      bird.root.rotation.z = -bird.angularSpeed * 0.42;

      // Alternate between active flapping and brief gliding
      const isGliding = Math.sin(t * 1.8) > 0.62;
      const flapAngle = isGliding
        ? 0.12
        : Math.sin(t * bird.flapSpeed) * 0.68;
      bird.leftWingPivot.rotation.z = flapAngle;
      bird.rightWingPivot.rotation.z = -flapAngle;
    }
  };

  const dispose = () => {
    const uniqueGeos = new Set<THREE.BufferGeometry>();
    const uniqueMats = new Set<THREE.Material>();
    worldGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        if (obj.geometry) uniqueGeos.add(obj.geometry);
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => uniqueMats.add(m));
        } else if (obj.material) {
          uniqueMats.add(obj.material);
        }
      }
    });
    uniqueGeos.forEach((g) => g.dispose());
    uniqueMats.forEach((m) => m.dispose());
    disposables.forEach((d) => d.dispose());
  };

  return {
    worldGroup,
    doors,
    houseRoofs,
    bushes,
    pedestalGroup,
    palBeaconGroup,
    updateWildlife,
    dispose,
  };
}
