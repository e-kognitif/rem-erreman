import type { HidingSpotInfo, WorldDoorState } from './types.ts';

export const FIELD_HALF_SIZE = 44; // Playable 88m x 88m sunlit village field

/**
 * Outer village perimeter spawn points FAR from Pohon PAL (28m–39m from 0,0)
 * supporting up to 50 concurrent players in 1 shared server room.
 */
export const FAR_FROM_PAL_SPAWNS: readonly { x: number; z: number; yaw: number }[] = [
  { x: -34.0, z: 28.0, yaw: Math.PI * 0.78 },
  { x: 34.0, z: 29.0, yaw: -Math.PI * 0.75 },
  { x: -35.0, z: -26.0, yaw: Math.PI * 0.25 },
  { x: 34.5, z: -25.5, yaw: -Math.PI * 0.25 },
  { x: 0.0, z: 36.0, yaw: Math.PI },
  { x: -36.5, z: 3.5, yaw: Math.PI * 0.5 },
  { x: 36.5, z: 4.5, yaw: -Math.PI * 0.5 },
  { x: -20.0, z: 34.5, yaw: Math.PI * 0.88 },
  { x: 18.5, z: -34.0, yaw: -Math.PI * 0.15 },
  { x: -19.5, z: -34.0, yaw: Math.PI * 0.15 },
  { x: -38.0, z: 16.5, yaw: Math.PI * 0.62 },
  { x: 38.0, z: 17.5, yaw: -Math.PI * 0.62 },
  { x: -38.0, z: -15.5, yaw: Math.PI * 0.36 },
  { x: 38.0, z: -14.5, yaw: -Math.PI * 0.36 },
  { x: -9.5, z: 37.5, yaw: Math.PI * 0.94 },
  { x: 9.5, z: 37.5, yaw: -Math.PI * 0.94 },
  { x: -27.5, z: 34.0, yaw: Math.PI * 0.82 },
  { x: 28.5, z: 34.5, yaw: -Math.PI * 0.82 },
  { x: -28.0, z: -33.5, yaw: Math.PI * 0.18 },
  { x: 28.0, z: -33.5, yaw: -Math.PI * 0.18 },
  { x: -12.0, z: -36.5, yaw: Math.PI * 0.08 },
  { x: 12.0, z: -36.5, yaw: -Math.PI * 0.08 },
  { x: -37.5, z: 23.0, yaw: Math.PI * 0.7 },
  { x: 37.5, z: -21.0, yaw: -Math.PI * 0.3 },
  { x: 0.0, z: -37.5, yaw: 0 },
];

/**
 * Multi-ring spawn points NEAR Pohon PAL (7.6m–11.8m from 0,0)
 * supporting up to 50 simultaneous players joining together in 1 room.
 */
export function getNearPalSpawnSlot(slotIdx: number): { x: number; z: number; yaw: number } {
  const safeIdx = Math.max(0, slotIdx % 50);
  let ringRadius = 7.8;
  let angle = 0;

  if (safeIdx < 14) {
    ringRadius = 7.8;
    angle = (safeIdx / 14) * Math.PI * 2 + 0.18;
  } else if (safeIdx < 30) {
    ringRadius = 9.6;
    angle = ((safeIdx - 14) / 16) * Math.PI * 2 + 0.35;
  } else {
    ringRadius = 11.4;
    angle = ((safeIdx - 30) / 20) * Math.PI * 2 + 0.12;
  }

  const x = Math.round(Math.sin(angle) * ringRadius * 100) / 100;
  const z = Math.round(Math.cos(angle) * ringRadius * 100) / 100;
  const yaw = Math.round(Math.atan2(x, z) * 1000) / 1000;
  return { x, z, yaw };
}

export interface BoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  doorId?: string; // If linked to a door, blocks only when door is closed
}

export interface HouseBlueprint {
  id: string;
  name: string;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  wallHeight: number;
  roofColor: string;
  wallColor: string;
  floorColor: string;
  doorIds: string[];
}

export const HOUSES: readonly HouseBlueprint[] = [
  {
    id: 'roma-induk',
    name: 'Roma Induk Tanèyan',
    centerX: 0,
    centerZ: -25,
    width: 16,
    depth: 10,
    wallHeight: 4.0,
    roofColor: '#B8432A',
    wallColor: '#F3E9D2',
    floorColor: '#C5B091',
    doorIds: ['door-induk-depan', 'door-induk-kamar', 'door-induk-belakang'],
  },
  {
    id: 'roma-langghar',
    name: "Langghâr Bârâ'",
    centerX: -26,
    centerZ: -3,
    width: 10,
    depth: 10,
    wallHeight: 3.8,
    roofColor: '#9E3822',
    wallColor: '#EFE4CA',
    floorColor: '#B58453',
    doorIds: ['door-langghar-utama'],
  },
  {
    id: 'roma-dapor',
    name: 'Dâpor & Ghudhâng',
    centerX: 26,
    centerZ: -4,
    width: 11,
    depth: 10,
    wallHeight: 3.7,
    roofColor: '#A84A2D',
    wallColor: '#E9DFC5',
    floorColor: '#A99C8A',
    doorIds: ['door-dapor-utama', 'door-dapor-gudang'],
  },
  {
    id: 'roma-pendhopo',
    name: 'Balè Pendhopo & Ruang Baca',
    centerX: 23,
    centerZ: 22,
    width: 12,
    depth: 10,
    wallHeight: 3.8,
    roofColor: '#9F3B24',
    wallColor: '#F5ECDA',
    floorColor: '#C2A883',
    doorIds: ['door-pendhopo-depan', 'door-pendhopo-baca'],
  },
];

export interface DoorSpec extends WorldDoorState {
  hingeX: number;
  hingeZ: number;
  width: number;
  height: number;
  axis: 'x' | 'z';
  openDir: 1 | -1;
}

export const INITIAL_DOORS: readonly DoorSpec[] = [
  {
    id: 'door-induk-depan',
    label: 'Pintu Depan Roma Induk',
    houseId: 'roma-induk',
    x: -2.5,
    z: -20,
    hingeX: -3.5,
    hingeZ: -20,
    width: 2.0,
    height: 2.75,
    axis: 'x',
    openDir: -1,
    isOpen: false,
  },
  {
    id: 'door-induk-kamar',
    label: 'Pintu Kamar Tidur Induk',
    houseId: 'roma-induk',
    x: 0.5,
    z: -24.5,
    hingeX: 0.5,
    hingeZ: -23.5,
    width: 2.0,
    height: 2.7,
    axis: 'z',
    openDir: 1,
    isOpen: false,
  },
  {
    id: 'door-induk-belakang',
    label: 'Pintu Samping Roma Induk',
    houseId: 'roma-induk',
    x: 4.5,
    z: -20,
    hingeX: 3.5,
    hingeZ: -20,
    width: 2.0,
    height: 2.75,
    axis: 'x',
    openDir: -1,
    isOpen: false,
  },
  {
    id: 'door-langghar-utama',
    label: "Pintu Langghâr Bârâ'",
    houseId: 'roma-langghar',
    x: -21,
    z: -3,
    hingeX: -21,
    hingeZ: -4.0,
    width: 2.0,
    height: 2.75,
    axis: 'z',
    openDir: -1,
    isOpen: false,
  },
  {
    id: 'door-dapor-utama',
    label: 'Pintu Dâpor',
    houseId: 'roma-dapor',
    x: 20.5,
    z: -1.5,
    hingeX: 20.5,
    hingeZ: -2.5,
    width: 2.0,
    height: 2.7,
    axis: 'z',
    openDir: 1,
    isOpen: false,
  },
  {
    id: 'door-dapor-gudang',
    label: 'Pintu Ruang Ghudhâng',
    houseId: 'roma-dapor',
    x: 26,
    z: -4.5,
    hingeX: 25.0,
    hingeZ: -4.5,
    width: 2.0,
    height: 2.65,
    axis: 'x',
    openDir: -1,
    isOpen: false,
  },
  {
    id: 'door-pendhopo-depan',
    label: 'Pintu Balè Pendhopo',
    houseId: 'roma-pendhopo',
    x: 17,
    z: 20.5,
    hingeX: 17,
    hingeZ: 19.5,
    width: 2.0,
    height: 2.75,
    axis: 'z',
    openDir: 1,
    isOpen: false,
  },
  {
    id: 'door-pendhopo-baca',
    label: 'Pintu Ruang Baca',
    houseId: 'roma-pendhopo',
    x: 23.5,
    z: 22.0,
    hingeX: 23.5,
    hingeZ: 21.0,
    width: 2.0,
    height: 2.7,
    axis: 'z',
    openDir: 1,
    isOpen: false,
  },
];

// 42 Challenging & Authentic Hiding Spots across outdoor field + EVERY indoor room!
export const HIDING_SPOTS: readonly HidingSpotInfo[] = [
  // 9 Hollow Giant Barrels (Tong Besar)
  { id: 'tong-1', kind: 'barrel', label: 'Dalam Tong Besar Utara', x: -11.5, z: -18.5, radius: 1.55 },
  { id: 'tong-2', kind: 'barrel', label: 'Dalam Tong Besar Timur Rumah', x: 11.5, z: -19.0, radius: 1.55 },
  { id: 'tong-3', kind: 'barrel', label: 'Dalam Tong Besar Samping Dâpor', x: 18.0, z: 5.5, radius: 1.55 },
  { id: 'tong-4', kind: 'barrel', label: 'Dalam Tong Besar Dekat Sumur', x: 10.5, z: 10.0, radius: 1.55 },
  { id: 'tong-5', kind: 'barrel', label: 'Dalam Tong Besar Selatan', x: -6.5, z: 26.5, radius: 1.55 },
  { id: 'tong-6', kind: 'barrel', label: "Dalam Tong Besar Samping Langghâr", x: -18.0, z: 6.5, radius: 1.55 },
  { id: 'tong-7', kind: 'barrel', label: 'Dalam Tong Besar Barat Daya', x: -24.0, z: 21.0, radius: 1.55 },
  { id: 'tong-8', kind: 'barrel', label: 'Dalam Tong Besar Dekat Pendhopo', x: 13.0, z: 25.5, radius: 1.55 },
  {
    id: 'tong-dapor',
    kind: 'barrel',
    label: 'Dalam Gentong Besar Dâpor',
    x: 28.8,
    z: -1.6,
    radius: 1.55,
    insideHouseId: 'roma-dapor',
  },

  // 14 Dense Realistic Bushes (Semak-Semak Lebat)
  { id: 'semak-1', kind: 'bush', label: 'Dalam Semak Kembang Sepatu Utara', x: -15.5, z: -26.0, radius: 2.2 },
  { id: 'semak-2', kind: 'bush', label: 'Dalam Semak Rimbun Timur Laut', x: 16.5, z: -26.5, radius: 2.2 },
  { id: 'semak-3', kind: 'bush', label: 'Dalam Semak Melati Barat', x: -33.0, z: -13.5, radius: 2.2 },
  { id: 'semak-4', kind: 'bush', label: 'Dalam Semak Pagar Barat', x: -34.0, z: 10.5, radius: 2.2 },
  { id: 'semak-5', kind: 'bush', label: 'Dalam Semak Lapangan Barat', x: -13.0, z: 10.5, radius: 2.1 },
  { id: 'semak-6', kind: 'bush', label: 'Dalam Semak Lapangan Timur', x: 13.5, z: -8.5, radius: 2.1 },
  { id: 'semak-7', kind: 'bush', label: 'Dalam Semak Rimbun Timur', x: 35.0, z: 7.5, radius: 2.2 },
  { id: 'semak-8', kind: 'bush', label: 'Dalam Semak Bugenvil Selatan', x: 5.5, z: 30.0, radius: 2.2 },
  { id: 'semak-9', kind: 'bush', label: 'Dalam Semak Pagar Selatan', x: -14.0, z: 31.0, radius: 2.2 },
  { id: 'semak-10', kind: 'bush', label: 'Dalam Semak Pojok Barat Laut', x: -29.0, z: -27.5, radius: 2.2 },
  { id: 'semak-11', kind: 'bush', label: 'Dalam Semak Pojok Timur Laut', x: 32.0, z: -23.0, radius: 2.2 },
  { id: 'semak-12', kind: 'bush', label: 'Dalam Semak Pojok Tenggara', x: 35.0, z: 29.0, radius: 2.2 },
  { id: 'semak-13', kind: 'bush', label: 'Dalam Semak Pandan Tengah Utara', x: -6.5, z: -11.5, radius: 2.0 },
  { id: 'semak-14', kind: 'bush', label: 'Dalam Semak Pandan Tengah Selatan', x: 2.5, z: 14.5, radius: 2.0 },

  // 4 Dense Golden Bamboo Groves (Rumpun Bambu Kuning)
  { id: 'bambu-1', kind: 'bamboo', label: 'Rumpun Bambu Kuning Barat Laut', x: -19.5, z: -28.0, radius: 2.3 },
  { id: 'bambu-2', kind: 'bamboo', label: 'Rumpun Bambu Kuning Timur', x: 33.5, z: -13.5, radius: 2.3 },
  { id: 'bambu-3', kind: 'bamboo', label: 'Rumpun Bambu Kuning Barat Daya', x: -32.5, z: 27.5, radius: 2.3 },
  { id: 'bambu-4', kind: 'bamboo', label: 'Rumpun Bambu Kuning Selatan', x: 15.0, z: 34.0, radius: 2.3 },

  // 3 Traditional Madura Bullock Carts (Gerobak Sapi / Pedati)
  { id: 'gerobak-1', kind: 'cart', label: 'Balik Gerobak Sapi Barat', x: -21.0, z: -16.5, radius: 2.15 },
  { id: 'gerobak-2', kind: 'cart', label: 'Balik Gerobak Sapi Timur', x: 23.0, z: 9.5, radius: 2.15 },
  { id: 'gerobak-3', kind: 'cart', label: 'Balik Gerobak Sapi Selatan', x: -3.0, z: 33.0, radius: 2.15 },

  // 2 Village Bamboo Guard Posts (Pos Ronda Kentongan)
  { id: 'pos-ronda-1', kind: 'guardpost', label: 'Dalam Pos Ronda Kentongan Utara', x: 10.5, z: -29.5, radius: 2.15 },
  { id: 'pos-ronda-2', kind: 'guardpost', label: 'Dalam Pos Ronda Kentongan Barat', x: -33.5, z: -2.0, radius: 2.15 },

  // 3 Terracotta Pottery & Tile Stacks (Tumpukan Tempayan & Genteng)
  { id: 'tempayan-1', kind: 'terracotta', label: 'Balik Tempayan Tanah Liat Utara', x: 6.5, z: -13.5, radius: 1.95 },
  { id: 'tempayan-2', kind: 'terracotta', label: 'Balik Tumpukan Genteng Barat', x: -17.0, z: 17.5, radius: 1.95 },
  { id: 'tempayan-3', kind: 'terracotta', label: 'Balik Tempayan Garam Timur', x: 34.0, z: 17.5, radius: 1.95 },

  // 6 Indoor Room Hiding Spots across ALL 4 houses
  {
    id: 'ruang-tamu-meja',
    kind: 'table_under',
    label: 'Kolong Meja Tamu Roma Induk',
    x: -4.2,
    z: -25.2,
    radius: 1.85,
    insideHouseId: 'roma-induk',
  },
  {
    id: 'ruang-lemari',
    kind: 'room_closet',
    label: 'Dalam Lemari Kamar Induk',
    x: 5.8,
    z: -27.8,
    radius: 1.85,
    insideHouseId: 'roma-induk',
  },
  {
    id: 'ruang-langghar',
    kind: 'room_closet',
    label: "Balik Tirai Batik Langghâr",
    x: -28.6,
    z: -5.8,
    radius: 1.85,
    insideHouseId: 'roma-langghar',
  },
  {
    id: 'ruang-gudang',
    kind: 'crates',
    label: 'Balik Karung Padi Ghudhâng',
    x: 29.0,
    z: -7.1,
    radius: 1.85,
    insideHouseId: 'roma-dapor',
  },
  {
    id: 'ruang-pendhopo-peti',
    kind: 'crates',
    label: 'Dalam Peti Gamelan Pendhopo',
    x: 19.6,
    z: 24.8,
    radius: 1.85,
    insideHouseId: 'roma-pendhopo',
  },
  {
    id: 'ruang-baca-rak',
    kind: 'room_closet',
    label: 'Balik Rak Buku Ruang Baca',
    x: 26.8,
    z: 24.6,
    radius: 1.85,
    insideHouseId: 'roma-pendhopo',
  },

  // 4 Haystacks (Tumpukan Jerami) + 2 Gazebos (Balè-Balè) + 1 Outdoor Crate Stack
  { id: 'jerami-1', kind: 'haystack', label: 'Dalam Tumpukan Jerami Barat', x: -26.5, z: 12.5, radius: 2.2 },
  { id: 'jerami-2', kind: 'haystack', label: 'Dalam Tumpukan Jerami Selatan', x: 6.5, z: 24.5, radius: 2.2 },
  { id: 'jerami-3', kind: 'haystack', label: 'Dalam Tumpukan Jerami Timur Laut', x: 26.5, z: -15.5, radius: 2.2 },
  { id: 'jerami-4', kind: 'haystack', label: 'Dalam Tumpukan Jerami Barat Laut', x: -9.5, z: -31.5, radius: 2.2 },
  { id: 'bale-1', kind: 'gazebo', label: 'Kolong Balè-Balè Barat', x: -13.5, z: -7.5, radius: 2.1 },
  { id: 'bale-2', kind: 'gazebo', label: 'Kolong Balè-Balè Selatan', x: -12.5, z: 23.0, radius: 2.1 },
  { id: 'peti-1', kind: 'crates', label: 'Balik Peti Kayu Timur', x: 15.5, z: 11.5, radius: 1.9 },
];

const T = 0.42; // wall half-thickness

export const WORLD_COLLIDERS: readonly BoxCollider[] = [
  // === 1. ROMA INDUK (center 0, -25; X: -8..8, Z: -30..-20) ===
  { id: 'ri-n', minX: -8 - T, maxX: 8 + T, minZ: -30 - T, maxZ: -30 + T },
  { id: 'ri-w', minX: -8 - T, maxX: -8 + T, minZ: -30, maxZ: -20 },
  { id: 'ri-e', minX: 8 - T, maxX: 8 + T, minZ: -30, maxZ: -20 },
  { id: 'ri-s1', minX: -8 - T, maxX: -3.5, minZ: -20 - T, maxZ: -20 + T },
  { id: 'ri-s2', minX: -1.5, maxX: 3.5, minZ: -20 - T, maxZ: -20 + T },
  { id: 'ri-s3', minX: 5.5, maxX: 8 + T, minZ: -20 - T, maxZ: -20 + T },
  { id: 'ri-p1', minX: 0.5 - T * 0.7, maxX: 0.5 + T * 0.7, minZ: -30, maxZ: -25.5 },
  { id: 'ri-p2', minX: 0.5 - T * 0.7, maxX: 0.5 + T * 0.7, minZ: -23.5, maxZ: -20 },
  { id: 'ri-d1', minX: -3.5, maxX: -1.5, minZ: -20 - T, maxZ: -20 + T, doorId: 'door-induk-depan' },
  { id: 'ri-d2', minX: 0.5 - T, maxX: 0.5 + T, minZ: -25.5, maxZ: -23.5, doorId: 'door-induk-kamar' },
  { id: 'ri-d3', minX: 3.5, maxX: 5.5, minZ: -20 - T, maxZ: -20 + T, doorId: 'door-induk-belakang' },

  // === 2. LANGGHAR BARA' (center -26, -3; X: -31..-21, Z: -8..2) ===
  { id: 'lg-n', minX: -31 - T, maxX: -21 + T, minZ: -8 - T, maxZ: -8 + T },
  { id: 'lg-s', minX: -31 - T, maxX: -21 + T, minZ: 2 - T, maxZ: 2 + T },
  { id: 'lg-w', minX: -31 - T, maxX: -31 + T, minZ: -8, maxZ: 2 },
  { id: 'lg-e1', minX: -21 - T, maxX: -21 + T, minZ: -8, maxZ: -4.0 },
  { id: 'lg-e2', minX: -21 - T, maxX: -21 + T, minZ: -2.0, maxZ: 2 },
  { id: 'lg-d1', minX: -21 - T, maxX: -21 + T, minZ: -4.0, maxZ: -2.0, doorId: 'door-langghar-utama' },

  // === 3. DAPOR & GHUDHANG (center 26, -4; X: 20.5..31.5, Z: -9..1) ===
  { id: 'dp-n', minX: 20.5 - T, maxX: 31.5 + T, minZ: -9 - T, maxZ: -9 + T },
  { id: 'dp-s', minX: 20.5 - T, maxX: 31.5 + T, minZ: 1 - T, maxZ: 1 + T },
  { id: 'dp-e', minX: 31.5 - T, maxX: 31.5 + T, minZ: -9, maxZ: 1 },
  { id: 'dp-w1', minX: 20.5 - T, maxX: 20.5 + T, minZ: -9, maxZ: -2.5 },
  { id: 'dp-w2', minX: 20.5 - T, maxX: 20.5 + T, minZ: -0.5, maxZ: 1 },
  { id: 'dp-p1', minX: 20.5, maxX: 25.0, minZ: -4.5 - T * 0.7, maxZ: -4.5 + T * 0.7 },
  { id: 'dp-p2', minX: 27.0, maxX: 31.5, minZ: -4.5 - T * 0.7, maxZ: -4.5 + T * 0.7 },
  { id: 'dp-d1', minX: 20.5 - T, maxX: 20.5 + T, minZ: -2.5, maxZ: -0.5, doorId: 'door-dapor-utama' },
  { id: 'dp-d2', minX: 25.0, maxX: 27.0, minZ: -4.5 - T, maxZ: -4.5 + T, doorId: 'door-dapor-gudang' },

  // === 4. BALE PENDHOPO & RUANG BACA (center 23, 22; X: 17..29, Z: 17..27) ===
  { id: 'pd-n', minX: 17 - T, maxX: 29 + T, minZ: 17 - T, maxZ: 17 + T },
  { id: 'pd-s', minX: 17 - T, maxX: 29 + T, minZ: 27 - T, maxZ: 27 + T },
  { id: 'pd-e', minX: 29 - T, maxX: 29 + T, minZ: 17, maxZ: 27 },
  { id: 'pd-w1', minX: 17 - T, maxX: 17 + T, minZ: 17, maxZ: 19.5 },
  { id: 'pd-w2', minX: 17 - T, maxX: 17 + T, minZ: 21.5, maxZ: 27 },
  { id: 'pd-p1', minX: 23.5 - T * 0.7, maxX: 23.5 + T * 0.7, minZ: 17, maxZ: 21.0 },
  { id: 'pd-p2', minX: 23.5 - T * 0.7, maxX: 23.5 + T * 0.7, minZ: 23.0, maxZ: 27 },
  { id: 'pd-d1', minX: 17 - T, maxX: 17 + T, minZ: 19.5, maxZ: 21.5, doorId: 'door-pendhopo-depan' },
  { id: 'pd-d2', minX: 23.5 - T, maxX: 23.5 + T, minZ: 21.0, maxZ: 23.0, doorId: 'door-pendhopo-baca' },

  // Central Pohon PAL trunk collider (center 0, 0)
  { id: 'tree-base', minX: -1.35, maxX: 1.35, minZ: -1.35, maxZ: 1.35 },
  // Stone well solid core at (7, 10.5)
  { id: 'well-core', minX: 5.7, maxX: 8.3, minZ: 9.2, maxZ: 11.8 },
];

export function resolveCircleWorldCollision(
  x: number,
  z: number,
  radius: number,
  openDoorIds: ReadonlySet<string>,
): { x: number; z: number } {
  let nx = Math.max(-FIELD_HALF_SIZE + 1.2, Math.min(FIELD_HALF_SIZE - 1.2, x));
  let nz = Math.max(-FIELD_HALF_SIZE + 1.2, Math.min(FIELD_HALF_SIZE - 1.2, z));

  for (let pass = 0; pass < 2; pass += 1) {
    for (const box of WORLD_COLLIDERS) {
      if (box.doorId && openDoorIds.has(box.doorId)) continue;
      const closestX = Math.max(box.minX, Math.min(nx, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(nz, box.maxZ));
      const dx = nx - closestX;
      const dz = nz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          nx += (dx / dist) * push;
          nz += (dz / dist) * push;
        } else {
          const dl = Math.abs(nx - box.minX);
          const dr = Math.abs(box.maxX - nx);
          const dt = Math.abs(nz - box.minZ);
          const db = Math.abs(box.maxZ - nz);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) nx = box.minX - radius;
          else if (m === dr) nx = box.maxX + radius;
          else if (m === dt) nz = box.minZ - radius;
          else nz = box.maxZ + radius;
        }
      }
    }
  }

  return { x: nx, z: nz };
}

export function getHouseContainingPoint(x: number, z: number): string | null {
  for (const h of HOUSES) {
    const hw = h.width / 2;
    const hd = h.depth / 2;
    if (
      x >= h.centerX - hw &&
      x <= h.centerX + hw &&
      z >= h.centerZ - hd &&
      z <= h.centerZ + hd
    ) {
      return h.id;
    }
  }
  return null;
}

export function findNearestHidingSpot(
  x: number,
  z: number,
  maxBonusRange = 1.65,
): HidingSpotInfo | null {
  let best: HidingSpotInfo | null = null;
  let bestDist = Infinity;
  for (const spot of HIDING_SPOTS) {
    const d = Math.hypot(spot.x - x, spot.z - z);
    if (d <= spot.radius + maxBonusRange && d < bestDist) {
      bestDist = d;
      best = spot;
    }
  }
  return best;
}

export function findNearestDoor(
  x: number,
  z: number,
  doors: readonly WorldDoorState[],
  maxRange = 3.4,
): WorldDoorState | null {
  let best: WorldDoorState | null = null;
  let bestDist = Infinity;
  for (const door of doors) {
    const d = Math.hypot(door.x - x, door.z - z);
    if (d <= maxRange && d < bestDist) {
      bestDist = d;
      best = door;
    }
  }
  return best;
}
