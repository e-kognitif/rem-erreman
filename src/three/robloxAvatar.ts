import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type {
  AvatarConfig,
  AvatarGender,
  FaceExpressionId,
  HeadgearStyleId,
  OutfitStyleId,
} from '../shared/types';

export interface RobloxAvatarRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  shadowDisc: THREE.Mesh;
  nametagSprite: THREE.Sprite | null;
  crownGroup: THREE.Group;
  configKey: string;
}

const faceTextureCache = new Map<string, THREE.CanvasTexture>();
const outfitTextureCache = new Map<string, THREE.CanvasTexture>();
let cachedHeadGeo: THREE.LatheGeometry | null = null;
let cachedShadowTex: THREE.CanvasTexture | null = null;

// Shared reusable body-part geometries (zero per-avatar tessellation overhead)
interface SharedAvatarGeos {
  leg: THREE.BufferGeometry;
  shoe: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  skirt: THREE.BufferGeometry;
  sash: THREE.BufferGeometry;
  sleeve: THREE.BufferGeometry;
  cuff: THREE.BufferGeometry;
  hand: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  crownRing: THREE.BufferGeometry;
  shadowPlane: THREE.BufferGeometry;
  hairCap: THREE.BufferGeometry;
  hairBackDrape: THREE.BufferGeometry;
}

let cachedBodyGeos: SharedAvatarGeos | null = null;
const sharedGeoSet = new Set<THREE.BufferGeometry>();

function registerSharedGeo<T extends THREE.BufferGeometry>(geo: T): T {
  sharedGeoSet.add(geo);
  return geo;
}

function getSharedBodyGeos(): SharedAvatarGeos {
  if (cachedBodyGeos) return cachedBodyGeos;
  cachedBodyGeos = {
    leg: registerSharedGeo(new RoundedBoxGeometry(0.36, 0.72, 0.38, 3, 0.065)),
    shoe: registerSharedGeo(new RoundedBoxGeometry(0.38, 0.15, 0.44, 2, 0.04)),
    torso: registerSharedGeo(new RoundedBoxGeometry(0.84, 0.82, 0.44, 3, 0.075)),
    skirt: registerSharedGeo(new THREE.CylinderGeometry(0.45, 0.52, 0.34, 16)),
    sash: registerSharedGeo(new THREE.TorusGeometry(0.455, 0.024, 8, 20)),
    sleeve: registerSharedGeo(new RoundedBoxGeometry(0.32, 0.46, 0.34, 3, 0.06)),
    cuff: registerSharedGeo(new RoundedBoxGeometry(0.33, 0.06, 0.35, 2, 0.015)),
    hand: registerSharedGeo(new RoundedBoxGeometry(0.28, 0.34, 0.3, 3, 0.075)),
    neck: registerSharedGeo(new THREE.CylinderGeometry(0.14, 0.16, 0.12, 12)),
    crownRing: registerSharedGeo(new THREE.TorusGeometry(0.38, 0.04, 8, 20)),
    shadowPlane: registerSharedGeo(new THREE.PlaneGeometry(1.55, 1.55)),
    // High-clearance crown hair cap: front hairline sits cleanly at y >= 0.52 (far above eyebrows!)
    hairCap: registerSharedGeo(
      new THREE.SphereGeometry(0.348, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.38),
    ),
    // Back-only hair drape covering ONLY behind ears (-Z hemisphere: 104° to 256°), never front face (+Z)
    hairBackDrape: registerSharedGeo(
      new THREE.CylinderGeometry(
        0.344,
        0.336,
        0.34,
        16,
        1,
        false,
        Math.PI * 0.58,
        Math.PI * 0.84,
      ),
    ),
  };
  return cachedBodyGeos;
}

function getRobloxHeadGeometry(): THREE.LatheGeometry {
  if (cachedHeadGeo) return cachedHeadGeo;
  // Iconic smooth beveled Roblox cylindrical head profile via LatheGeometry
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.22, 0.0),
    new THREE.Vector2(0.295, 0.045),
    new THREE.Vector2(0.325, 0.12),
    new THREE.Vector2(0.33, 0.28),
    new THREE.Vector2(0.33, 0.44),
    new THREE.Vector2(0.32, 0.52),
    new THREE.Vector2(0.28, 0.585),
    new THREE.Vector2(0.19, 0.62),
    new THREE.Vector2(0.0, 0.625),
  ];
  const geo = registerSharedGeo(new THREE.LatheGeometry(pts, 24));
  geo.computeVertexNormals();
  cachedHeadGeo = geo;
  return geo;
}

function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10, 18, 28, 0.48)');
  grad.addColorStop(0.6, 'rgba(10, 18, 28, 0.18)');
  grad.addColorStop(1, 'rgba(10, 18, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedShadowTex = tex;
  return tex;
}

function getFaceTexture(
  faceId: FaceExpressionId,
  gender: AvatarGender,
  skinHex: string,
): THREE.CanvasTexture {
  const key = `${faceId}:${gender}:${skinHex}`;
  const existing = faceTextureCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Base skin fill with subtle warm cheek gradient
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 512, 256);

  // Face sits centered at u = 0.5 (+Z front) and cy = 140 for generous forehead clearance under all headgear
  const cx = 256;
  const cy = 140;

  // Soft rosy cheeks
  const drawCheek = (x: number, y: number) => {
    const g = ctx.createRadialGradient(x, y, 2, x, y, 22);
    g.addColorStop(0, 'rgba(232, 108, 108, 0.34)');
    g.addColorStop(1, 'rgba(232, 108, 108, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCheek(cx - 52, cy + 16);
  drawCheek(cx + 52, cy + 16);

  // Expressive glossy Roblox eyes
  const drawEye = (ex: number, ey: number, isLeft: boolean) => {
    // White sclera subtle backing for polished Roblox-world look
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 14, 17, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark rich iris
    ctx.fillStyle = '#181412';
    ctx.beginPath();
    ctx.ellipse(ex, ey + 1, 10.5, 13.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm dark-brown iris sheen at bottom
    ctx.fillStyle = '#533524';
    ctx.beginPath();
    ctx.arc(ex, ey + 5, 6.5, 0, Math.PI);
    ctx.fill();

    // Primary specular catchlight
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex - 4, ey - 5, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Secondary micro catchlight
    ctx.beginPath();
    ctx.arc(ex + 3.5, ey + 4.5, 2.0, 0, Math.PI * 2);
    ctx.fill();

    // Eyelashes for female avatars
    if (gender === 'female') {
      ctx.strokeStyle = '#1E1612';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, ey - 1, 14.5, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();

      const wingDir = isLeft ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(ex + wingDir * 12, ey - 7);
      ctx.lineTo(ex + wingDir * 19, ey - 12);
      ctx.stroke();
    }
  };

  if (faceId === 'keren') {
    // Stylish half-lidded confident Roblox eyes
    drawEye(cx - 32, cy - 10, true);
    drawEye(cx + 32, cy - 10, false);
    ctx.fillStyle = skinHex;
    ctx.fillRect(cx - 50, cy - 30, 100, 12);
  } else {
    drawEye(cx - 32, cy - 10, true);
    drawEye(cx + 32, cy - 10, false);
  }

  // Eyebrows
  ctx.strokeStyle = '#231814';
  ctx.lineWidth = gender === 'female' ? 3.8 : 5.2;
  ctx.lineCap = 'round';
  if (faceId === 'semangat') {
    ctx.beginPath();
    ctx.moveTo(cx - 48, cy - 34);
    ctx.quadraticCurveTo(cx - 32, cy - 42, cx - 17, cy - 31);
    ctx.moveTo(cx + 48, cy - 34);
    ctx.quadraticCurveTo(cx + 32, cy - 42, cx + 17, cy - 31);
    ctx.stroke();
  } else if (faceId === 'keren') {
    ctx.beginPath();
    ctx.moveTo(cx - 47, cy - 28);
    ctx.lineTo(cx - 18, cy - 26);
    ctx.moveTo(cx + 18, cy - 30);
    ctx.lineTo(cx + 47, cy - 34);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - 46, cy - 34);
    ctx.quadraticCurveTo(cx - 32, cy - 41, cx - 18, cy - 34);
    ctx.moveTo(cx + 18, cy - 34);
    ctx.quadraticCurveTo(cx + 32, cy - 41, cx + 46, cy - 34);
    ctx.stroke();
  }

  // Mouth / Smile
  ctx.strokeStyle = '#2A1814';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  if (faceId === 'semangat') {
    // Big cheerful open smile
    ctx.fillStyle = '#8F2424';
    ctx.beginPath();
    ctx.arc(cx, cy + 20, 22, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Teeth highlight
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cx - 16, cy + 21, 32, 6.5);
  } else if (faceId === 'terkejut') {
    // Cute playful excited "O" mouth
    ctx.fillStyle = '#8F2424';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 29, 12, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (faceId === 'ramah') {
    // Warm gentle smile
    ctx.beginPath();
    ctx.arc(cx, cy + 16, 19, 0.14 * Math.PI, 0.86 * Math.PI);
    ctx.stroke();
  } else if (faceId === 'santai') {
    ctx.beginPath();
    ctx.arc(cx, cy + 17, 17, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.stroke();
  } else if (faceId === 'keren') {
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy + 28);
    ctx.quadraticCurveTo(cx + 2, cy + 32, cx + 20, cy + 20);
    ctx.stroke();
  } else {
    // Classic warm Ceria Roblox smile
    ctx.beginPath();
    ctx.arc(cx, cy + 14, 21, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
    if (gender === 'female') {
      ctx.fillStyle = '#D94F5C';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 34, 9, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  faceTextureCache.set(key, tex);
  return tex;
}

function getOutfitTexture(outfitId: OutfitStyleId): THREE.CanvasTexture {
  const existing = outfitTextureCache.get(outfitId);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (outfitId === 'pesaan_sakera') {
    // Authentic Madura Sakèra red & white striped inner shirt + open black Pesa'an outer jacket
    ctx.fillStyle = '#FAF6EE';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#C83E2B';
    for (let y = 0; y < 256; y += 26) {
      ctx.fillRect(0, y, 256, 13);
    }
    // Open black outer Pesa'an coat panels on sides
    ctx.fillStyle = '#181A22';
    ctx.fillRect(0, 0, 74, 256);
    ctx.fillRect(182, 0, 74, 256);
    // Crisp lapel stitching
    ctx.strokeStyle = '#333845';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(72, 0);
    ctx.lineTo(72, 256);
    ctx.moveTo(184, 0);
    ctx.lineTo(184, 256);
    ctx.stroke();
    // Red & Gold Sabbhu' Madura waistband
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(0, 212, 256, 44);
    ctx.fillStyle = '#F2B84B';
    ctx.fillRect(0, 212, 256, 6);
    ctx.fillRect(108, 220, 40, 26);
    ctx.fillStyle = '#7C2D12';
    ctx.fillRect(114, 226, 28, 14);
  } else if (outfitId === 'kebaya_marlena') {
    // Rich Madura crimson Kebaya Rancongan with golden floral embroidery
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(0, 0, 256, 256);
    // Subtle brocade floral dots
    ctx.fillStyle = 'rgba(242, 184, 75, 0.25)';
    for (let y = 16; y < 220; y += 28) {
      for (let x = 16; x < 256; x += 28) {
        ctx.beginPath();
        ctx.arc(x + ((y / 28) % 2) * 12, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Central V-trim & golden brooch (peniti)
    ctx.strokeStyle = '#F2B84B';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(92, 0);
    ctx.lineTo(128, 95);
    ctx.lineTo(164, 0);
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(128, 98, 10, 0, Math.PI * 2);
    ctx.fill();
    // Golden batik sash at waist
    ctx.fillStyle = '#D97706';
    ctx.fillRect(0, 210, 256, 46);
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 3;
    for (let x = 8; x < 256; x += 24) {
      ctx.strokeRect(x, 220, 14, 14);
    }
  } else if (outfitId === 'keraton_sumenep') {
    // Royal Indigo & Gold Keraton Sumenep tunic
    ctx.fillStyle = '#14294A';
    ctx.fillRect(0, 0, 256, 256);
    // Gold royal collar & central placket
    ctx.fillStyle = '#D99B26';
    ctx.fillRect(116, 0, 24, 210);
    ctx.fillStyle = '#FAF6EE';
    ctx.fillRect(124, 18, 8, 8);
    ctx.fillRect(124, 58, 8, 8);
    ctx.fillRect(124, 98, 8, 8);
    ctx.fillRect(124, 138, 8, 8);
    // Golden shoulder trim
    ctx.fillStyle = '#E6A63A';
    ctx.fillRect(0, 0, 256, 16);
    // Batik Parang sash
    ctx.fillStyle = '#78350F';
    ctx.fillRect(0, 206, 256, 50);
    ctx.strokeStyle = '#F2B84B';
    ctx.lineWidth = 5;
    for (let x = -30; x < 290; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 256);
      ctx.lineTo(x + 28, 206);
      ctx.stroke();
    }
  } else if (outfitId === 'batik_klampar') {
    // Emerald Batik Tulis Klampar Pamekasan
    ctx.fillStyle = '#0F6B52';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#F2B84B';
    ctx.lineWidth = 3;
    for (let y = 20; y < 240; y += 36) {
      for (let x = 20; x < 256; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, y - 12);
        ctx.lineTo(x + 12, y);
        ctx.lineTo(x, y + 12);
        ctx.lineTo(x - 12, y);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#D97706';
    ctx.fillRect(0, 212, 256, 44);
  } else if (outfitId === 'silat_nusantara') {
    ctx.fillStyle = '#1F2937';
    ctx.fillRect(0, 0, 256, 256);
    // Crossed lapel martial top
    ctx.strokeStyle = '#EAB308';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(60, 0);
    ctx.lineTo(175, 200);
    ctx.moveTo(196, 0);
    ctx.lineTo(135, 110);
    ctx.stroke();
    // Crimson woven waist belt
    ctx.fillStyle = '#C83E2B';
    ctx.fillRect(0, 204, 256, 52);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, 224, 256, 10);
  } else if (outfitId === 'kebaya_bali') {
    ctx.fillStyle = '#A21CAF';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let y = 14; y < 200; y += 22) {
      for (let x = 14; x < 256; x += 22) {
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Vibrant gold Balinese selendang sash
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, 198, 256, 58);
    ctx.fillStyle = '#FEF3C7';
    ctx.fillRect(0, 212, 256, 8);
    ctx.fillRect(0, 236, 256, 8);
  } else if (outfitId === 'tenun_dayak') {
    ctx.fillStyle = '#292524';
    ctx.fillRect(0, 0, 256, 256);
    // Geometric Borneo beadwork strips
    const bands = [
      { y: 24, color: '#DC2626' },
      { y: 68, color: '#FACC15' },
      { y: 112, color: '#FAF6EE' },
      { y: 156, color: '#DC2626' },
    ];
    for (const b of bands) {
      ctx.fillStyle = b.color;
      for (let x = 16; x < 240; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, b.y);
        ctx.lineTo(x + 12, b.y + 12);
        ctx.lineTo(x, b.y + 24);
        ctx.lineTo(x - 12, b.y + 12);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(0, 208, 256, 48);
  } else if (outfitId === 'beskap_jawa') {
    // Classic Javanese Beskap with oblique golden button flap & batik sogan waist
    ctx.fillStyle = '#3B2314';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#D99B26';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(90, 0);
    ctx.lineTo(170, 50);
    ctx.lineTo(170, 206);
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    for (const by of [68, 108, 148, 184]) {
      ctx.beginPath();
      ctx.arc(158, by, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#78350F';
    ctx.fillRect(0, 208, 256, 48);
    ctx.fillStyle = '#EAB308';
    ctx.fillRect(0, 208, 256, 6);
  } else if (outfitId === 'kebaya_sunda') {
    // Turquoise Sunda Kebaya Mojang with golden floral lace & brooch
    ctx.fillStyle = '#0E7490';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(236, 254, 255, 0.22)';
    for (let y = 18; y < 204; y += 26) {
      for (let x = 18; x < 256; x += 26) {
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(116, 0, 24, 206);
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.arc(128, 74, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#B45309';
    ctx.fillRect(0, 208, 256, 48);
  } else if (outfitId === 'jas_bugis') {
    // Papua Asmat geometric terracotta-wood chest pattern with cowrie shell cross-band & rumbai waist
    ctx.fillStyle = '#7C2D12';
    ctx.fillRect(0, 0, 256, 256);
    // Crossed Asmat woven bands with white shell beads
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(42, 0);
    ctx.lineTo(214, 198);
    ctx.moveTo(214, 0);
    ctx.lineTo(42, 198);
    ctx.stroke();
    ctx.fillStyle = '#FEF3C7';
    for (let i = 1; i <= 7; i += 1) {
      const t = i / 8;
      ctx.beginPath();
      ctx.arc(42 + t * 172, t * 198, 4.5, 0, Math.PI * 2);
      ctx.arc(214 - t * 172, t * 198, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#B45309';
    ctx.fillRect(0, 198, 256, 58);
    ctx.fillStyle = '#FACC15';
    for (let x = 8; x < 256; x += 16) {
      ctx.fillRect(x, 204, 7, 52);
    }
  } else if (outfitId === 'rumbai_papua') {
    // Papua Cenderawasih woven tunic with warm ochre & golden shell necklace
    ctx.fillStyle = '#9A3412';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(128, 12, 68, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#FEF3C7';
    for (let i = 0; i < 9; i += 1) {
      const a = 0.2 * Math.PI + (i / 8) * 0.6 * Math.PI;
      ctx.beginPath();
      ctx.arc(128 + Math.cos(a) * 68, 12 + Math.sin(a) * 68, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Natural golden rumbai fringe at waist
    ctx.fillStyle = '#D97706';
    ctx.fillRect(0, 198, 256, 58);
    ctx.fillStyle = '#FDE047';
    for (let x = 6; x < 256; x += 14) {
      ctx.fillRect(x, 204, 6, 52);
    }
  } else {
    // Songket Minang
    ctx.fillStyle = '#991B1B';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#EAB308';
    for (let y = 16; y < 220; y += 32) {
      for (let x = 16; x < 256; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, y - 9);
        ctx.lineTo(x + 9, y);
        ctx.lineTo(x, y + 9);
        ctx.lineTo(x - 9, y);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(114, 0, 28, 256);
    ctx.fillStyle = '#7F1D1D';
    ctx.fillRect(122, 0, 12, 256);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  outfitTextureCache.set(outfitId, tex);
  return tex;
}

function getOutfitPalette(outfitId: OutfitStyleId): {
  sleeve: string;
  pants: string;
  shoe: string;
  trim: string;
} {
  switch (outfitId) {
    case 'pesaan_sakera':
      return { sleeve: '#181A22', pants: '#171920', shoe: '#451A03', trim: '#C83E2B' };
    case 'kebaya_marlena':
      return { sleeve: '#B91C1C', pants: '#6B2A14', shoe: '#78350F', trim: '#F2B84B' };
    case 'keraton_sumenep':
      return { sleeve: '#14294A', pants: '#45240E', shoe: '#27170C', trim: '#D99B26' };
    case 'batik_klampar':
      return { sleeve: '#0F6B52', pants: '#1E3A34', shoe: '#3F2815', trim: '#F2B84B' };
    case 'beskap_jawa':
      return { sleeve: '#3B2314', pants: '#5C3A21', shoe: '#27170C', trim: '#D99B26' };
    case 'kebaya_sunda':
      return { sleeve: '#0E7490', pants: '#78350F', shoe: '#451A03', trim: '#F59E0B' };
    case 'jas_bugis':
      return { sleeve: '#7C2D12', pants: '#9A3412', shoe: '#451A03', trim: '#F59E0B' };
    case 'rumbai_papua':
      return { sleeve: '#9A3412', pants: '#B45309', shoe: '#5C3A21', trim: '#FACC15' };
    case 'silat_nusantara':
      return { sleeve: '#1F2937', pants: '#111827', shoe: '#3B2314', trim: '#C83E2B' };
    case 'kebaya_bali':
      return { sleeve: '#A21CAF', pants: '#78350F', shoe: '#5C3A21', trim: '#F59E0B' };
    case 'tenun_dayak':
      return { sleeve: '#292524', pants: '#1C1917', shoe: '#44403C', trim: '#FACC15' };
    case 'songket_minang':
      return { sleeve: '#991B1B', pants: '#7F1D1D', shoe: '#451A03', trim: '#EAB308' };
  }
}

function addClearHairBase(
  target: THREE.Group,
  hairMat: THREE.Material,
  includeBackDrape = true,
): void {
  const geos = getSharedBodyGeos();
  // Crown hair cap sits cleanly above forehead (bottom rim y ≈ 0.525, eyebrows at y ≈ 0.40)
  const crownCap = new THREE.Mesh(geos.hairCap, hairMat);
  crownCap.scale.set(1, 0.78, 1);
  crownCap.position.y = 0.43;
  crownCap.castShadow = true;
  target.add(crownCap);

  if (includeBackDrape) {
    // Strictly back-of-head & behind-ear drape (-Z hemisphere), NEVER clips front face
    const backDrape = new THREE.Mesh(geos.hairBackDrape, hairMat);
    backDrape.position.y = 0.31;
    target.add(backDrape);
  }
}

function buildHeadgear(
  headgearId: HeadgearStyleId,
  accentHex: string,
): THREE.Group {
  const g = new THREE.Group();
  const darkHairMat = new THREE.MeshStandardMaterial({
    color: '#1C1613',
    roughness: 0.45,
    metalness: 0.05,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#F2B84B',
    roughness: 0.28,
    metalness: 0.74,
  });

  if (headgearId === 'odheng_madura') {
    // Iconic Madura Odheng seated cleanly above forehead (y >= 0.50)
    const batikMat = new THREE.MeshStandardMaterial({
      color: '#6E2614',
      roughness: 0.72,
      metalness: 0.02,
    });
    const redBandMat = new THREE.MeshStandardMaterial({
      color: '#B91C1C',
      roughness: 0.68,
    });

    const wrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.352, 0.344, 0.18, 20),
      batikMat,
    );
    wrap.position.y = 0.59;
    wrap.castShadow = true;
    g.add(wrap);

    const topCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.315, 0.348, 0.09, 20),
      redBandMat,
    );
    topCap.position.y = 0.69;
    g.add(topCap);

    // Front folded triangular crest of Odheng
    const crest = new THREE.Mesh(
      new THREE.ConeGeometry(0.145, 0.22, 4),
      goldMat,
    );
    crest.position.set(0, 0.71, 0.25);
    crest.rotation.x = 0.22;
    crest.rotation.y = Math.PI / 4;
    g.add(crest);

    // Rear iconic upturned Madura Odheng knot wings
    const leftWing = new THREE.Mesh(
      new RoundedBoxGeometry(0.12, 0.22, 0.08, 2, 0.02),
      redBandMat,
    );
    leftWing.position.set(-0.22, 0.65, -0.25);
    leftWing.rotation.set(-0.25, 0.45, 0.45);
    g.add(leftWing);

    const rightWing = leftWing.clone();
    rightWing.position.x = 0.22;
    rightWing.rotation.set(-0.25, -0.45, -0.45);
    g.add(rightWing);
  } else if (headgearId === 'konde_melati') {
    // Clean high hairline + back hair drape + sculpted Konde bun + white Melati pearl garland
    addClearHairBase(g, darkHairMat, true);

    const bun = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 16, 12),
      darkHairMat,
    );
    bun.scale.set(1.15, 0.95, 0.85);
    bun.position.set(0, 0.34, -0.37);
    g.add(bun);

    const melatiMat = new THREE.MeshStandardMaterial({
      color: '#FFFDF7',
      roughness: 0.35,
    });
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2;
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.034, 6, 6), melatiMat);
      bead.position.set(
        Math.cos(ang) * 0.16,
        0.34 + Math.sin(ang) * 0.13,
        -0.31,
      );
      g.add(bead);
    }

    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.01, 0.42, 6), goldMat);
    pin.position.set(0, 0.38, -0.37);
    pin.rotation.z = 1.15;
    g.add(pin);
  } else if (headgearId === 'hijab_batik') {
    // True face-framing Hijab Batik: completely open front (+Z), neat forehead hairline (y >= 0.51)
    const hijabMat = new THREE.MeshStandardMaterial({
      color: accentHex || '#0F6B52',
      roughness: 0.65,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#F2B84B',
      roughness: 0.42,
      metalness: 0.32,
    });

    // Top crown hood (front rim ends cleanly at y ≈ 0.515, never covering eyebrows)
    const hoodTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.354, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.4),
      hijabMat,
    );
    hoodTop.scale.set(1, 0.8, 1);
    hoodTop.position.y = 0.43;
    hoodTop.castShadow = true;
    g.add(hoodTop);

    // Back & side hijab drape wrapping behind ears (94° to 266°), leaving 100% of front face open!
    const drape = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.35,
        0.4,
        0.5,
        18,
        1,
        false,
        Math.PI * 0.52,
        Math.PI * 0.96,
      ),
      hijabMat,
    );
    drape.position.y = 0.25;
    g.add(drape);

    // Sleek under-chin / shoulder shawl cowl sitting cleanly BELOW the chin
    const chinCowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.325, 0.42, 0.13, 18),
      hijabMat,
    );
    chinCowl.position.y = 0.015;
    g.add(chinCowl);

    // Forehead gold inner-cap accent band cleanly at top forehead hairline (y = 0.52)
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.344, 0.018, 8, 20),
      trimMat,
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.525;
    g.add(rim);
  } else if (headgearId === 'udheng_keraton') {
    // Royal Sumenep Udheng Keraton seated cleanly above forehead (y >= 0.50)
    const clothMat = new THREE.MeshStandardMaterial({
      color: '#14294A',
      roughness: 0.62,
    });
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.352, 0.346, 0.2, 20),
      clothMat,
    );
    base.position.y = 0.6;
    base.castShadow = true;
    g.add(base);

    const crownBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.348, 0.022, 8, 20),
      goldMat,
    );
    crownBand.rotation.x = Math.PI / 2;
    crownBand.position.y = 0.52;
    g.add(crownBand);

    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), goldMat);
    emblem.position.set(0, 0.61, 0.35);
    g.add(emblem);
  } else if (headgearId === 'ikat_pendekar') {
    // Clean high hair + martial crimson headband above forehead + rear cloth tails
    addClearHairBase(g, darkHairMat, true);

    const bandMat = new THREE.MeshStandardMaterial({
      color: '#C83E2B',
      roughness: 0.65,
    });
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.354, 0.354, 0.09, 20),
      bandMat,
    );
    band.position.y = 0.545;
    g.add(band);

    const tail1 = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.3, 0.03, 2, 0.01), bandMat);
    tail1.position.set(-0.08, 0.38, -0.37);
    tail1.rotation.set(0.35, 0, -0.2);
    g.add(tail1);

    const tail2 = tail1.clone();
    tail2.position.x = 0.08;
    tail2.rotation.set(0.35, 0, 0.25);
    g.add(tail2);
  } else if (headgearId === 'mahkota_kamboja') {
    // High hairline + golden Bali tiara + twin white/gold Kamboja blossoms tucked by ears
    addClearHairBase(g, darkHairMat, true);

    const tiara = new THREE.Mesh(
      new THREE.TorusGeometry(0.315, 0.024, 8, 20, Math.PI),
      goldMat,
    );
    tiara.position.set(0, 0.57, 0.06);
    tiara.rotation.x = -0.28;
    g.add(tiara);

    const petalMat = new THREE.MeshStandardMaterial({ color: '#FFFDF7', roughness: 0.35 });
    const centerMat = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.35 });
    for (const side of [-1, 1]) {
      const flower = new THREE.Group();
      for (let p = 0; p < 5; p += 1) {
        const a = (p / 5) * Math.PI * 2;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), petalMat);
        petal.position.set(Math.cos(a) * 0.042, Math.sin(a) * 0.042, 0);
        flower.add(petal);
      }
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), centerMat);
      core.position.z = 0.02;
      flower.add(core);
      flower.position.set(side * 0.34, 0.46, 0.02);
      flower.rotation.y = side * 1.3;
      g.add(flower);
    }
  } else if (headgearId === 'lavung_dayak') {
    // High hair + Borneo woven band above forehead + 3 hornbill feathers
    addClearHairBase(g, darkHairMat, true);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.354, 0.354, 0.1, 20),
      new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.6 }),
    );
    band.position.y = 0.55;
    g.add(band);

    const featherWhite = new THREE.MeshStandardMaterial({ color: '#FAF6EE', roughness: 0.4 });
    const featherTip = new THREE.MeshStandardMaterial({ color: '#18181B', roughness: 0.45 });
    for (let i = -1; i <= 1; i += 1) {
      const fGroup = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.34, 6), featherWhite);
      shaft.position.y = 0.17;
      fGroup.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.09, 6), featherTip);
      tip.position.y = 0.32;
      fGroup.add(tip);
      fGroup.position.set(i * 0.09, 0.6, -0.12);
      fGroup.rotation.z = -i * 0.28;
      fGroup.rotation.x = -0.2;
      g.add(fGroup);
    }
  } else if (headgearId === 'suntiang_minang') {
    // High hair + radiant golden Minang Suntiang fan crown
    addClearHairBase(g, darkHairMat, true);

    const fanBase = new THREE.Mesh(
      new THREE.TorusGeometry(0.335, 0.03, 8, 20, Math.PI),
      goldMat,
    );
    fanBase.position.set(0, 0.58, 0);
    g.add(fanBase);

    for (let i = -3; i <= 3; i += 1) {
      const ang = i * 0.24;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.25, 5), goldMat);
      spire.position.set(Math.sin(ang) * 0.35, 0.65 + Math.cos(ang) * 0.23, 0.01);
      spire.rotation.z = -ang;
      g.add(spire);
    }
  } else if (headgearId === 'blangkon_jawa') {
    // Authentic Blangkon Solo seated cleanly above forehead (y >= 0.51) with rear Mondholan
    const soganMat = new THREE.MeshStandardMaterial({ color: '#6E3B1B', roughness: 0.72 });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.4),
      soganMat,
    );
    dome.scale.set(1, 0.82, 1);
    dome.position.y = 0.44;
    dome.castShadow = true;
    g.add(dome);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.344, 0.036, 8, 20), soganMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.535;
    g.add(rim);

    // Iconic rear Mondholan knot
    const mondholan = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), soganMat);
    mondholan.position.set(0, 0.47, -0.36);
    g.add(mondholan);
  } else if (headgearId === 'siger_sunda') {
    addClearHairBase(g, darkHairMat, true);

    const crownBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.346, 0.028, 8, 20),
      goldMat,
    );
    crownBand.rotation.x = Math.PI / 2;
    crownBand.position.y = 0.54;
    g.add(crownBand);

    const peak = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 4), goldMat);
    peak.position.set(0, 0.71, 0.25);
    peak.rotation.y = Math.PI / 4;
    g.add(peak);
  } else if (headgearId === 'songkok_bugis') {
    // Papua Ikat Cenderawasih headband with golden & crimson paradise feathers
    addClearHairBase(g, darkHairMat, true);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.354, 0.354, 0.1, 20),
      new THREE.MeshStandardMaterial({ color: '#9A3412', roughness: 0.65 }),
    );
    band.position.y = 0.55;
    g.add(band);

    const shellRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.352, 0.018, 8, 20),
      goldMat,
    );
    shellRim.rotation.x = Math.PI / 2;
    shellRim.position.y = 0.55;
    g.add(shellRim);

    const featherAmber = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.4 });
    const featherCrimson = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.45 });
    for (let i = -2; i <= 2; i += 1) {
      const ang = i * 0.25;
      const plume = new THREE.Mesh(
        new THREE.ConeGeometry(0.052, 0.38, 6),
        i === 0 ? featherCrimson : featherAmber,
      );
      plume.position.set(Math.sin(ang) * 0.32, 0.72, Math.cos(ang) * 0.1 - 0.08);
      plume.rotation.z = -ang;
      g.add(plume);
    }
  } else if (headgearId === 'mahkota_papua') {
    addClearHairBase(g, darkHairMat, true);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.354, 0.354, 0.1, 20),
      new THREE.MeshStandardMaterial({ color: '#EA580C', roughness: 0.6 }),
    );
    band.position.y = 0.55;
    g.add(band);

    const featherGold = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.45 });
    const featherDark = new THREE.MeshStandardMaterial({ color: '#292524', roughness: 0.55 });
    for (let i = -3; i <= 3; i += 1) {
      const ang = i * 0.22;
      const feather = new THREE.Mesh(
        new THREE.ConeGeometry(0.048, 0.34, 6),
        i % 2 === 0 ? featherGold : featherDark,
      );
      feather.position.set(Math.sin(ang) * 0.33, 0.7, Math.cos(ang) * 0.12 - 0.1);
      feather.rotation.z = -ang;
      g.add(feather);
    }
  } else if (headgearId === 'peci_nusantara') {
    const peciMat = new THREE.MeshStandardMaterial({
      color: '#17171B',
      roughness: 0.85,
    });
    const peci = new THREE.Mesh(
      new RoundedBoxGeometry(0.56, 0.24, 0.64, 3, 0.065),
      peciMat,
    );
    peci.position.y = 0.62;
    peci.castShadow = true;
    g.add(peci);

    const goldLine = new THREE.Mesh(
      new RoundedBoxGeometry(0.574, 0.032, 0.654, 2, 0.01),
      goldMat,
    );
    goldLine.position.y = 0.525;
    g.add(goldLine);
  } else {
    // Modern neat Roblox sculpted hair sitting cleanly above forehead
    addClearHairBase(g, darkHairMat, true);
    const quiff = new THREE.Mesh(
      new RoundedBoxGeometry(0.4, 0.14, 0.22, 3, 0.055),
      darkHairMat,
    );
    quiff.position.set(0, 0.65, 0.14);
    quiff.rotation.x = -0.22;
    g.add(quiff);
  }

  return g;
}

function buildNametagSprite(
  name: string,
  className: string,
  isSeeker: boolean,
): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, 512, 112);

  // Clean dark translucent rounded label
  const bg = isSeeker ? 'rgba(185, 28, 28, 0.92)' : 'rgba(15, 29, 51, 0.88)';
  const border = isSeeker ? '#FDE047' : 'rgba(242, 184, 75, 0.72)';

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(24, 14, 464, 80, 26);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = border;
  ctx.stroke();

  const label = isSeeker ? `PENJAGA · ${name}` : `${name} (${className})`;
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillStyle = '#FAF6EE';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 24), 256, 55);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.52, 1);
  sprite.position.set(0, 2.75, 0);
  return sprite;
}

export function avatarConfigKey(config: AvatarConfig): string {
  return `${config.presetId}|${config.gender}|${config.skinTone}|${config.outfitId}|${config.headgearId}|${config.faceId}|${config.accentColor}`;
}

/**
 * Creates a hyper-polished, smooth-beveled Roblox R15-proportioned Nusantara/Madura 3D Character.
 * Grounded cleanly at y = 0 (bottom of shoes) with soft radial contact shadow.
 */
export function createRobloxNusantaraAvatar(
  config: AvatarConfig,
  options?: {
    labelName?: string;
    className?: string;
    isSeeker?: boolean;
  },
): RobloxAvatarRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const geos = getSharedBodyGeos();
  const palette = getOutfitPalette(config.outfitId);

  const skinMat = new THREE.MeshStandardMaterial({
    color: config.skinTone,
    roughness: 0.42,
    metalness: 0.02,
  });

  const torsoTex = getOutfitTexture(config.outfitId);
  const torsoFrontMat = new THREE.MeshStandardMaterial({
    map: torsoTex,
    roughness: 0.62,
    metalness: 0.05,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: palette.sleeve,
    roughness: 0.65,
    metalness: 0.04,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: palette.pants,
    roughness: 0.72,
    metalness: 0.02,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: palette.shoe,
    roughness: 0.48,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: palette.trim,
    roughness: 0.35,
    metalness: 0.45,
  });

  // === LEGS (y = 0 .. 0.84) ===
  const createLeg = (xOffset: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOffset, 0.84, 0);

    const legMesh = new THREE.Mesh(geos.leg, pantsMat);
    legMesh.position.y = -0.36;
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    legPivot.add(legMesh);

    const shoe = new THREE.Mesh(geos.shoe, shoeMat);
    shoe.position.set(0, -0.76, 0.03);
    legPivot.add(shoe);

    return legPivot;
  };

  const leftLegPivot = createLeg(-0.2);
  const rightLegPivot = createLeg(0.2);
  bodyPivot.add(leftLegPivot, rightLegPivot);

  // === TORSO (y = 0.84 .. 1.66) ===
  const torsoMaterials = [
    sleeveMat, // +X
    sleeveMat, // -X
    sleeveMat, // +Y
    pantsMat, // -Y
    torsoFrontMat, // +Z front
    torsoFrontMat, // -Z back
  ];
  const torsoMesh = new THREE.Mesh(geos.torso, torsoMaterials);
  torsoMesh.position.y = 1.25;
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  bodyPivot.add(torsoMesh);

  // Female kebaya / songket flared skirt hem accent
  if (
    config.gender === 'female' ||
    config.outfitId === 'kebaya_marlena' ||
    config.outfitId === 'kebaya_bali' ||
    config.outfitId === 'kebaya_sunda' ||
    config.outfitId === 'rumbai_papua' ||
    config.outfitId === 'batik_klampar' ||
    config.outfitId === 'songket_minang'
  ) {
    const skirtHem = new THREE.Mesh(geos.skirt, pantsMat);
    skirtHem.position.y = 0.72;
    bodyPivot.add(skirtHem);

    const sashTrim = new THREE.Mesh(geos.sash, trimMat);
    sashTrim.rotation.x = Math.PI / 2;
    sashTrim.position.y = 0.86;
    bodyPivot.add(sashTrim);
  }

  // === ARMS (pivoted at shoulder y = 1.56) ===
  const createArm = (xOffset: number): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOffset, 1.56, 0);

    const upperSleeve = new THREE.Mesh(geos.sleeve, sleeveMat);
    upperSleeve.position.y = -0.2;
    upperSleeve.castShadow = true;
    armPivot.add(upperSleeve);

    const cuff = new THREE.Mesh(geos.cuff, trimMat);
    cuff.position.y = -0.42;
    armPivot.add(cuff);

    const hand = new THREE.Mesh(geos.hand, skinMat);
    hand.position.y = -0.58;
    armPivot.add(hand);

    return armPivot;
  };

  const leftArmPivot = createArm(-0.6);
  const rightArmPivot = createArm(0.6);
  bodyPivot.add(leftArmPivot, rightArmPivot);

  // === NECK + SMOOTH ROBLOX HEAD (y = 1.66 .. 2.34) ===
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.68, 0);
  bodyPivot.add(headGroup);

  const neck = new THREE.Mesh(geos.neck, skinMat);
  neck.position.y = 0.02;
  headGroup.add(neck);

  const faceTex = getFaceTexture(config.faceId, config.gender, config.skinTone);
  const headMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.36,
    metalness: 0.02,
  });

  const headMesh = new THREE.Mesh(getRobloxHeadGeometry(), headMat);
  // LatheGeometry places UV u=0.5 (phi=PI) at (0, y, -r); rotating by PI aligns the face dead-on forward (+Z)
  headMesh.rotation.y = Math.PI;
  headMesh.position.y = 0.03;
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Traditional Headgear / Hair
  const headgear = buildHeadgear(config.headgearId, config.accentColor);
  headGroup.add(headgear);

  // Seeker Golden Halo / Crown Indicator (toggled when player is Seeker)
  const crownGroup = new THREE.Group();
  const crownRing = new THREE.Mesh(
    geos.crownRing,
    new THREE.MeshStandardMaterial({
      color: '#FACC15',
      emissive: '#F59E0B',
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.8,
    }),
  );
  crownRing.rotation.x = Math.PI / 2;
  crownGroup.add(crownRing);
  crownGroup.position.y = 0.96;
  crownGroup.visible = Boolean(options?.isSeeker);
  headGroup.add(crownGroup);

  // Grounded soft contact shadow plane at y = 0.025
  const shadowDisc = new THREE.Mesh(
    geos.shadowPlane,
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  let nametagSprite: THREE.Sprite | null = null;
  if (options?.labelName) {
    nametagSprite = buildNametagSprite(
      options.labelName,
      options.className ?? '4',
      Boolean(options.isSeeker),
    );
    root.add(nametagSprite);
  }

  return {
    root,
    bodyPivot,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    shadowDisc,
    nametagSprite,
    crownGroup,
    configKey: avatarConfigKey(config),
  };
}

/**
 * Smooth articulated R15 Roblox animation loop (zero heap allocations).
 */
export function animateRobloxAvatar(
  rig: RobloxAvatarRig,
  elapsed: number,
  dt: number,
  state: {
    speed: number;
    isHiding: boolean;
    isCounting: boolean;
    isShowcase?: boolean;
  },
): void {
  const damp = 1 - Math.exp(-12 * Math.min(dt, 0.05));

  if (state.isCounting) {
    // Seeker covering eyes with both hands while counting down 15 -> 1!
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(
      rig.bodyPivot.position.y,
      Math.sin(elapsed * 2.6) * 0.02,
      damp,
    );
    rig.bodyPivot.scale.y = THREE.MathUtils.lerp(rig.bodyPivot.scale.y, 1, damp);
    rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.x, -2.25, damp);
    rig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.z, 0.42, damp);
    rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.x, -2.25, damp);
    rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, -0.42, damp);
    rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, 0, damp);
    rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, 0, damp);
    rig.headGroup.rotation.x = THREE.MathUtils.lerp(rig.headGroup.rotation.x, 0.14, damp);
    rig.headGroup.rotation.y = THREE.MathUtils.lerp(
      rig.headGroup.rotation.y,
      Math.sin(elapsed * 1.8) * 0.08,
      damp,
    );
    return;
  }

  if (state.isHiding) {
    // Tucked crouch posture inside barrel / bush / room corner
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, -0.42, damp);
    rig.bodyPivot.scale.y = THREE.MathUtils.lerp(rig.bodyPivot.scale.y, 0.72, damp);
    rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.x, -0.75, damp);
    rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.x, -0.75, damp);
    rig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.z, 0.25, damp);
    rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, -0.25, damp);
    rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, -0.95, damp);
    rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, -0.95, damp);
    rig.headGroup.rotation.x = THREE.MathUtils.lerp(rig.headGroup.rotation.x, 0.18, damp);
    rig.headGroup.rotation.y = THREE.MathUtils.lerp(
      rig.headGroup.rotation.y,
      Math.sin(elapsed * 1.4) * 0.22,
      damp,
    );
    return;
  }

  rig.bodyPivot.scale.y = THREE.MathUtils.lerp(rig.bodyPivot.scale.y, 1, damp);

  const absSpeed = Math.abs(state.speed);
  if (absSpeed > 0.25) {
    const stride = elapsed * (5.5 + Math.min(absSpeed, 8) * 0.95);
    const amp = Math.min(0.88, absSpeed * 0.11);
    const swing = Math.sin(stride) * amp;

    rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, swing, damp);
    rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, -swing, damp);
    rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.x, -swing * 0.9, damp);
    rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.x, swing * 0.9, damp);
    rig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.z, 0.08, damp);
    rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, -0.08, damp);
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(
      rig.bodyPivot.position.y,
      Math.abs(Math.cos(stride)) * 0.09,
      damp,
    );
    rig.headGroup.rotation.x = THREE.MathUtils.lerp(rig.headGroup.rotation.x, 0.04, damp);
    rig.headGroup.rotation.y = THREE.MathUtils.lerp(rig.headGroup.rotation.y, 0, damp);
  } else {
    // Expressive Roblox idle breathing + playful wave in showcase
    const breath = Math.sin(elapsed * 2.4) * 0.025;
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, breath, damp);
    rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, 0, damp);
    rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, 0, damp);
    rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(
      rig.leftArmPivot.rotation.x,
      Math.sin(elapsed * 1.8) * 0.05,
      damp,
    );
    rig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.z, 0.08, damp);

    if (state.isShowcase) {
      // Friendly wave / dynamic stance in lobby preview
      const wavePhase = Math.sin(elapsed * 2.1);
      rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(
        rig.rightArmPivot.rotation.x,
        wavePhase > 0.3 ? -2.35 : -0.06,
        damp * 0.65,
      );
      rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
        rig.rightArmPivot.rotation.z,
        wavePhase > 0.3 ? -0.35 + Math.sin(elapsed * 9) * 0.22 : -0.08,
        damp,
      );
      rig.headGroup.rotation.y = THREE.MathUtils.lerp(
        rig.headGroup.rotation.y,
        Math.sin(elapsed * 1.1) * 0.16,
        damp,
      );
    } else {
      rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(
        rig.rightArmPivot.rotation.x,
        -Math.sin(elapsed * 1.8) * 0.05,
        damp,
      );
      rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, -0.08, damp);
      rig.headGroup.rotation.y = THREE.MathUtils.lerp(
        rig.headGroup.rotation.y,
        Math.sin(elapsed * 1.2) * 0.12,
        damp,
      );
    }
    rig.headGroup.rotation.x = THREE.MathUtils.lerp(rig.headGroup.rotation.x, 0, damp);
  }
}

export function disposeRobloxAvatar(rig: RobloxAvatarRig): void {
  rig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      // Shared cached geometries stay alive across avatar rebuilds
      if (obj.geometry && !sharedGeoSet.has(obj.geometry)) {
        obj.geometry.dispose();
      }
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else if (obj.material) {
        obj.material.dispose();
      }
    } else if (obj instanceof THREE.Sprite) {
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  });
}
