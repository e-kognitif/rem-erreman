export type ClassRoom = string;

export type AvatarGender = 'male' | 'female';

export type AvatarPresetId =
  | 'sakera'
  | 'marlena'
  | 'jokotole'
  | 'putre_batik'
  | 'pendekar'
  | 'srikandi_bali'
  | 'kancah_dayak'
  | 'rara_minang'
  | 'raden_jawa'
  | 'dewi_sunda'
  | 'pangeran_bugis'
  | 'putri_papua';

export type OutfitStyleId =
  | 'pesaan_sakera'
  | 'kebaya_marlena'
  | 'keraton_sumenep'
  | 'batik_klampar'
  | 'silat_nusantara'
  | 'kebaya_bali'
  | 'tenun_dayak'
  | 'songket_minang'
  | 'beskap_jawa'
  | 'kebaya_sunda'
  | 'jas_bugis'
  | 'rumbai_papua';

export type HeadgearStyleId =
  | 'odheng_madura'
  | 'konde_melati'
  | 'udheng_keraton'
  | 'hijab_batik'
  | 'ikat_pendekar'
  | 'mahkota_kamboja'
  | 'lavung_dayak'
  | 'suntiang_minang'
  | 'blangkon_jawa'
  | 'siger_sunda'
  | 'songkok_bugis'
  | 'mahkota_papua'
  | 'peci_nusantara'
  | 'rambut_pendek';

export type FaceExpressionId =
  | 'ceria'
  | 'semangat'
  | 'santai'
  | 'keren'
  | 'ramah'
  | 'terkejut';

export interface AvatarConfig {
  presetId: AvatarPresetId;
  gender: AvatarGender;
  skinTone: string;
  outfitId: OutfitStyleId;
  headgearId: HeadgearStyleId;
  faceId: FaceExpressionId;
  accentColor: string;
}

export interface AvatarPresetMeta {
  id: AvatarPresetId;
  name: string;
  shortName: string;
  origin: string;
  subtitle: string;
  gender: AvatarGender;
  defaultConfig: AvatarConfig;
}

export const SKIN_TONES: readonly { id: string; label: string; hex: string }[] = [
  { id: 'cerah', label: 'Cerah Hangat', hex: '#F7D4B6' },
  { id: 'kuning', label: 'Kuning Langsat', hex: '#F0C29B' },
  { id: 'sawo', label: 'Sawo Matang', hex: '#D89B6E' },
  { id: 'manis', label: 'Cokelat Manis', hex: '#B97A4E' },
  { id: 'gelap', label: 'Eksotis Timur', hex: '#8E5838' },
];

export const OUTFIT_CATALOG: readonly {
  id: OutfitStyleId;
  label: string;
  origin: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}[] = [
  {
    id: 'pesaan_sakera',
    label: "Pesa'an Sakèra",
    origin: 'Madura',
    primaryColor: '#1B1D24',
    secondaryColor: '#C83E2B',
    accentColor: '#FAF6EE',
  },
  {
    id: 'kebaya_marlena',
    label: 'Kebaya Marlèna',
    origin: 'Madura',
    primaryColor: '#B91C1C',
    secondaryColor: '#7C2D12',
    accentColor: '#F2B84B',
  },
  {
    id: 'keraton_sumenep',
    label: 'Keraton Sumenep',
    origin: 'Sumenep',
    primaryColor: '#14294A',
    secondaryColor: '#D99B26',
    accentColor: '#FAF6EE',
  },
  {
    id: 'batik_klampar',
    label: 'Batik Klampar',
    origin: 'Pamekasan',
    primaryColor: '#0F6B52',
    secondaryColor: '#D97706',
    accentColor: '#FEF3C7',
  },
  {
    id: 'beskap_jawa',
    label: 'Beskap Keraton',
    origin: 'Jawa',
    primaryColor: '#3B2314',
    secondaryColor: '#D99B26',
    accentColor: '#FAF2E1',
  },
  {
    id: 'kebaya_sunda',
    label: 'Kebaya Mojang',
    origin: 'Sunda',
    primaryColor: '#0E7490',
    secondaryColor: '#F59E0B',
    accentColor: '#ECFEFF',
  },
  {
    id: 'jas_bugis',
    label: 'Tenun Asmat Papua',
    origin: 'Papua',
    primaryColor: '#7C2D12',
    secondaryColor: '#F59E0B',
    accentColor: '#FEF3C7',
  },
  {
    id: 'rumbai_papua',
    label: 'Busana Cenderawasih',
    origin: 'Papua',
    primaryColor: '#9A3412',
    secondaryColor: '#FACC15',
    accentColor: '#FEF3C7',
  },
  {
    id: 'silat_nusantara',
    label: 'Silat Nusantara',
    origin: 'Nusantara',
    primaryColor: '#1F2937',
    secondaryColor: '#B91C1C',
    accentColor: '#F59E0B',
  },
  {
    id: 'kebaya_bali',
    label: 'Kebaya Bali',
    origin: 'Bali',
    primaryColor: '#A21CAF',
    secondaryColor: '#F59E0B',
    accentColor: '#FDF4FF',
  },
  {
    id: 'tenun_dayak',
    label: 'Tenun Dayak',
    origin: 'Kalimantan',
    primaryColor: '#292524',
    secondaryColor: '#DC2626',
    accentColor: '#FACC15',
  },
  {
    id: 'songket_minang',
    label: 'Songket Minang',
    origin: 'Sumatra',
    primaryColor: '#991B1B',
    secondaryColor: '#EAB308',
    accentColor: '#FEF9C3',
  },
];

export const HEADGEAR_CATALOG: readonly {
  id: HeadgearStyleId;
  label: string;
  genderHint: AvatarGender | 'any';
}[] = [
  { id: 'odheng_madura', label: 'Odheng Madhurâ', genderHint: 'male' },
  { id: 'konde_melati', label: 'Konde Melati', genderHint: 'female' },
  { id: 'udheng_keraton', label: 'Udheng Keraton', genderHint: 'male' },
  { id: 'hijab_batik', label: 'Hijab Batik', genderHint: 'female' },
  { id: 'blangkon_jawa', label: 'Blangkon Solo', genderHint: 'male' },
  { id: 'siger_sunda', label: 'Siger Sunda', genderHint: 'female' },
  { id: 'songkok_bugis', label: 'Ikat Cenderawasih', genderHint: 'male' },
  { id: 'mahkota_papua', label: 'Mahkota Kasuari', genderHint: 'any' },
  { id: 'ikat_pendekar', label: 'Ikat Pendekar', genderHint: 'male' },
  { id: 'mahkota_kamboja', label: 'Kamboja Bali', genderHint: 'female' },
  { id: 'lavung_dayak', label: 'Lavung Dayak', genderHint: 'male' },
  { id: 'suntiang_minang', label: 'Suntiang Emas', genderHint: 'female' },
  { id: 'peci_nusantara', label: 'Kopiah Batik', genderHint: 'male' },
  { id: 'rambut_pendek', label: 'Rambut Rapi', genderHint: 'any' },
];

export const FACE_CATALOG: readonly { id: FaceExpressionId; label: string }[] = [
  { id: 'ceria', label: 'Ceria' },
  { id: 'ramah', label: 'Ramah' },
  { id: 'semangat', label: 'Semangat' },
  { id: 'santai', label: 'Santai' },
  { id: 'keren', label: 'Keren' },
  { id: 'terkejut', label: 'Takjub' },
];

export const AVATAR_PRESETS: readonly AvatarPresetMeta[] = [
  {
    id: 'sakera',
    name: 'Sakèra Madhurâ',
    shortName: 'Sakèra',
    origin: 'Madura',
    subtitle: "Pesa'an & Odheng",
    gender: 'male',
    defaultConfig: {
      presetId: 'sakera',
      gender: 'male',
      skinTone: '#D89B6E',
      outfitId: 'pesaan_sakera',
      headgearId: 'odheng_madura',
      faceId: 'semangat',
      accentColor: '#C83E2B',
    },
  },
  {
    id: 'marlena',
    name: 'Marlèna Madhurâ',
    shortName: 'Marlèna',
    origin: 'Madura',
    subtitle: 'Kebaya & Melati',
    gender: 'female',
    defaultConfig: {
      presetId: 'marlena',
      gender: 'female',
      skinTone: '#F0C29B',
      outfitId: 'kebaya_marlena',
      headgearId: 'konde_melati',
      faceId: 'ceria',
      accentColor: '#E6A63A',
    },
  },
  {
    id: 'jokotole',
    name: 'Joko Tole',
    shortName: 'Joko Tole',
    origin: 'Sumenep',
    subtitle: 'Busana Keraton',
    gender: 'male',
    defaultConfig: {
      presetId: 'jokotole',
      gender: 'male',
      skinTone: '#D89B6E',
      outfitId: 'keraton_sumenep',
      headgearId: 'udheng_keraton',
      faceId: 'keren',
      accentColor: '#D99B26',
    },
  },
  {
    id: 'putre_batik',
    name: 'Putrè Klampar',
    shortName: 'Putrè',
    origin: 'Pamekasan',
    subtitle: 'Hijab Batik Tolès',
    gender: 'female',
    defaultConfig: {
      presetId: 'putre_batik',
      gender: 'female',
      skinTone: '#F0C29B',
      outfitId: 'batik_klampar',
      headgearId: 'hijab_batik',
      faceId: 'ramah',
      accentColor: '#10B981',
    },
  },
  {
    id: 'raden_jawa',
    name: 'Raden Bagus',
    shortName: 'Raden',
    origin: 'Jawa',
    subtitle: 'Beskap & Blangkon',
    gender: 'male',
    defaultConfig: {
      presetId: 'raden_jawa',
      gender: 'male',
      skinTone: '#D89B6E',
      outfitId: 'beskap_jawa',
      headgearId: 'blangkon_jawa',
      faceId: 'ramah',
      accentColor: '#D99B26',
    },
  },
  {
    id: 'dewi_sunda',
    name: 'Neng Geulis',
    shortName: 'Mojang',
    origin: 'Sunda',
    subtitle: 'Kebaya & Siger',
    gender: 'female',
    defaultConfig: {
      presetId: 'dewi_sunda',
      gender: 'female',
      skinTone: '#F7D4B6',
      outfitId: 'kebaya_sunda',
      headgearId: 'siger_sunda',
      faceId: 'ceria',
      accentColor: '#0E7490',
    },
  },
  {
    id: 'pangeran_bugis',
    name: 'Karel Papua',
    shortName: 'Karel Papua',
    origin: 'Papua',
    subtitle: 'Tenun Asmat & Cenderawasih',
    gender: 'male',
    defaultConfig: {
      presetId: 'pangeran_bugis',
      gender: 'male',
      skinTone: '#8E5838',
      outfitId: 'jas_bugis',
      headgearId: 'songkok_bugis',
      faceId: 'semangat',
      accentColor: '#D97706',
    },
  },
  {
    id: 'putri_papua',
    name: 'Yuliana Papua',
    shortName: 'Cenderawasih',
    origin: 'Papua',
    subtitle: 'Rumbai & Kasuari',
    gender: 'female',
    defaultConfig: {
      presetId: 'putri_papua',
      gender: 'female',
      skinTone: '#8E5838',
      outfitId: 'rumbai_papua',
      headgearId: 'mahkota_papua',
      faceId: 'semangat',
      accentColor: '#EA580C',
    },
  },
  {
    id: 'pendekar',
    name: 'Pendekar Silat',
    shortName: 'Pendekar',
    origin: 'Nusantara',
    subtitle: 'Ikat Kepala Merah',
    gender: 'male',
    defaultConfig: {
      presetId: 'pendekar',
      gender: 'male',
      skinTone: '#B97A4E',
      outfitId: 'silat_nusantara',
      headgearId: 'ikat_pendekar',
      faceId: 'semangat',
      accentColor: '#DC2626',
    },
  },
  {
    id: 'srikandi_bali',
    name: 'Srikandi Bali',
    shortName: 'Srikandi',
    origin: 'Bali',
    subtitle: 'Kebaya & Kamboja',
    gender: 'female',
    defaultConfig: {
      presetId: 'srikandi_bali',
      gender: 'female',
      skinTone: '#F7D4B6',
      outfitId: 'kebaya_bali',
      headgearId: 'mahkota_kamboja',
      faceId: 'santai',
      accentColor: '#C026D3',
    },
  },
  {
    id: 'kancah_dayak',
    name: 'Kancah Borneo',
    shortName: 'Borneo',
    origin: 'Kalimantan',
    subtitle: 'Tenun & Lavung',
    gender: 'male',
    defaultConfig: {
      presetId: 'kancah_dayak',
      gender: 'male',
      skinTone: '#B97A4E',
      outfitId: 'tenun_dayak',
      headgearId: 'lavung_dayak',
      faceId: 'keren',
      accentColor: '#FACC15',
    },
  },
  {
    id: 'rara_minang',
    name: 'Rara Minang',
    shortName: 'Minang',
    origin: 'Sumatra',
    subtitle: 'Songket & Suntiang',
    gender: 'female',
    defaultConfig: {
      presetId: 'rara_minang',
      gender: 'female',
      skinTone: '#F0C29B',
      outfitId: 'songket_minang',
      headgearId: 'suntiang_minang',
      faceId: 'ceria',
      accentColor: '#EAB308',
    },
  },
];

export function getPresetMeta(presetId: string): AvatarPresetMeta {
  return AVATAR_PRESETS.find((p) => p.id === presetId) ?? AVATAR_PRESETS[0];
}

export const MADURA_NUMBERS: Readonly<Record<number, { word: string; phonetic: string }>> = {
  1: { word: 'Sèttong', phonetic: 'Sèt-tong' },
  2: { word: "Ḍuwâ'", phonetic: "Du-wâ'" },
  3: { word: "Tello'", phonetic: "Tel-lo'" },
  4: { word: "Empa'", phonetic: "Em-pa'" },
  5: { word: "Lèma'", phonetic: "Lè-ma'" },
  6: { word: 'Ennem', phonetic: 'En-nem' },
  7: { word: "Pètto'", phonetic: "Pèt-to'" },
  8: { word: "Bâllu'", phonetic: "Bâl-lu'" },
  9: { word: "Sanga'", phonetic: "Sa-nga'" },
  10: { word: 'Sapolo', phonetic: 'Sa-po-lo' },
  11: { word: 'Sabellâs', phonetic: 'Sa-bel-lâs' },
  12: { word: 'Ḍubellâs', phonetic: 'Du-bel-lâs' },
  13: { word: 'Tellobellâs', phonetic: 'Tel-lo-bel-lâs' },
  14: { word: "Pa'bhellâs", phonetic: "Pa'-bhel-lâs" },
  15: { word: 'Lèmabellâs', phonetic: 'Lè-ma-bel-lâs' },
};

export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

// 2 Mode View: Sedang (medium) & Jauh (far)
export type CameraMode = 'medium' | 'far';

// 2 Level Penjaga: Zaura = Sedang (medium) & Keenan = Sulit (hard)
export type BotDifficulty = 'medium' | 'hard';

export const MAX_SERVER_PLAYERS = 50; // 1 server room supports up to 50 concurrent players
export const QUIZ_BATCH_COUNT = 3; // 3 soal saat ketangkap buah atau bonus PAL
export const QUIZ_CORRECT_POINTS = 5; // +5 poin setiap soal benar saat tertangkap buah
export const PAL_BONUS_CORRECT_POINTS = 7; // +7 poin setiap soal benar saat berhasil menyentuh PAL
export const QUIZ_WRONG_PENALTY = -2; // -2 poin setiap soal salah
export const SEEKER_CATCH_POINTS = 5; // +5 poin penjaga saat buah mengenai pemain
export const HIDER_PAL_POINTS = 30; // +30 poin pemain berhasil menyentuh pohon PAL!

export type QuestionTopic =
  | 'Bhâsa Alos Cèthak & Mowa'
  | 'Bhâsa Alos Bhâdhân'
  | 'Bâgiyân Bhâdhân Dasar';

export interface TeacherSettings {
  showExplanationFeedback: boolean;
  botDifficulty: BotDifficulty;
}

export const DIFFICULTY_CONFIG: Record<
  QuestionDifficulty,
  {
    label: string;
    badgeName: string;
    points: number;
    colorHex: string;
    bgTint: string;
    textClass: string;
  }
> = {
  easy: {
    label: 'Dasar',
    badgeName: 'Tingkat Dasar',
    points: QUIZ_CORRECT_POINTS,
    colorHex: '#10B981',
    bgTint: '#ECFDF5',
    textClass: 'text-[#059669]',
  },
  medium: {
    label: 'Menengah',
    badgeName: 'Tingkat Menengah',
    points: QUIZ_CORRECT_POINTS,
    colorHex: '#F59E0B',
    bgTint: '#FFFBEB',
    textClass: 'text-[#D97706]',
  },
  hard: {
    label: 'Tantangan',
    badgeName: 'Tingkat Tantangan',
    points: QUIZ_CORRECT_POINTS,
    colorHex: '#EF4444',
    bgTint: '#FEF2F2',
    textClass: 'text-[#DC2626]',
  },
};

export type PlayerRole = 'seeker' | 'hider';

export type ParticipantStatus = 'in_game' | 'spectating';

export type RoundPhase = 'seeking';

export type FruitKind = 'mangga' | 'salak' | 'jeruk' | 'jambu';

export type QuizTriggerReason = 'caught_penalty' | 'pal_bonus';

export interface FruitProjectileEvent {
  id: string;
  throwerId: string;
  throwerName: string;
  fruitKind: FruitKind;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  hitTargetId?: string;
  hitTargetName?: string;
  durationMs: number;
}

export interface WorldDoorState {
  id: string;
  label: string;
  houseId: string;
  x: number;
  z: number;
  isOpen: boolean;
}

export type HidingSpotKind =
  | 'barrel'
  | 'bush'
  | 'haystack'
  | 'room_closet'
  | 'gazebo'
  | 'crates'
  | 'table_under'
  | 'bamboo'
  | 'cart'
  | 'guardpost'
  | 'terracotta';

export interface HidingSpotInfo {
  id: string;
  kind: HidingSpotKind;
  label: string;
  x: number;
  z: number;
  radius: number;
  insideHouseId?: string;
}

export interface RoundStateSnapshot {
  roundNumber: number;
  phase: RoundPhase;
  activePlayerCount: number;
  spectatingPlayerCount: number;
  seekerSessionId: string | null;
  seekerName: string;
  seekerGender: AvatarGender;
  isNpcSeeker: boolean;
  botDifficulty: BotDifficulty;
  shuffledPlayerNames: string[]; // Auto-shuffled active names when >= 4 players
  caughtSessionIds: string[];
  palSessionIds: string[];
  lastEventText: string | null;
}

export interface RemotePlayerState {
  sessionId: string;
  studentName: string;
  className: ClassRoom;
  avatar: AvatarConfig;
  role: PlayerRole;
  participantStatus: ParticipantStatus;
  isNpc?: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  isHiding: boolean;
  hidingSpotId: string | null;
  hidingSpotLabel: string | null;
  isCaught: boolean;
  hasEscapedPal: boolean;
  isAnswering: boolean;
  invulnerableUntil: number;
  score: number;
  gamePoints: number;
  foundCount: number;
  palCount: number;
  status: 'playing' | 'finished';
}

export interface ClientQuestionOption {
  id: string;
  label: 'A' | 'B' | 'C' | 'D';
  text: string;
}

export interface ClientQuestion {
  id: string;
  number: number;
  topic: QuestionTopic;
  difficulty: QuestionDifficulty;
  basePoints: number;
  prompt: string;
  poemLines?: string[];
  highlightTerm?: string;
  caughtBy?: string;
  spotLabel?: string;
  options: ClientQuestionOption[];
}

export interface StartSessionRequest {
  studentName: string;
  className: ClassRoom;
  avatar: AvatarConfig;
}

export interface StartSessionResponse {
  sessionId: string;
  sessionToken: string;
  studentName: string;
  className: ClassRoom;
  avatar: AvatarConfig;
  totalQuestions: number;
  participantStatus: ParticipantStatus;
  spawnNearPal: boolean;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  answeredIds: string[];
  doors: WorldDoorState[];
  players: RemotePlayerState[];
  round: RoundStateSnapshot;
  settings: TeacherSettings;
}

export interface ResumeSessionResponse {
  sessionId: string;
  studentName: string;
  className: ClassRoom;
  avatar: AvatarConfig;
  totalQuestions: number;
  participantStatus: ParticipantStatus;
  pendingQuizReason: QuizTriggerReason | null;
  pendingQuestions: ClientQuestion[];
  answeredIds: string[];
  answeredCount: number;
  correctCount: number;
  score: number;
  gamePoints: number;
  foundCount: number;
  palCount: number;
  streak: number;
  maxStreak: number;
  status: 'playing' | 'finished';
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  doors: WorldDoorState[];
  players: RemotePlayerState[];
  round: RoundStateSnapshot;
  settings: TeacherSettings;
}

export interface SubmitAnswerRequest {
  questionId: string;
  selectedOptionId: string;
  responseTimeMs: number;
  quizReason?: QuizTriggerReason;
}

export interface SubmitAnswerResponse {
  questionId: string;
  isCorrect: boolean;
  correctOptionId: string;
  correctOptionText: string;
  explanation: string;
  difficulty: QuestionDifficulty;
  answeredCount: number;
  correctCount: number;
  score: number;
  gamePoints: number;
  pointsAwarded: number;
  streak: number;
  maxStreak: number;
  status: 'playing' | 'finished';
  rank: number;
  participantStatus: ParticipantStatus;
}

export interface LeaderboardEntry {
  sessionId: string;
  studentName: string;
  className: ClassRoom;
  avatarPresetId: AvatarPresetId;
  score: number;
  gamePoints: number;
  correctCount: number;
  answeredCount: number;
  totalQuestions: number;
  foundCount: number;
  palCount: number;
  streak: number;
  maxStreak: number;
  status: 'playing' | 'finished';
  elapsedSeconds: number;
  updatedAt: string;
}

export interface StudentAnswerLog {
  questionId: string;
  topic: QuestionTopic;
  difficulty: QuestionDifficulty;
  prompt: string;
  selectedText: string;
  correctText: string;
  isCorrect: boolean;
  responseTimeMs: number;
  answeredAt: string;
}

export interface TeacherStudentRecord extends LeaderboardEntry {
  startedAt: string;
  finishedAt: string | null;
  answers: StudentAnswerLog[];
}

export interface QuestionAnalyticsItem {
  questionId: string;
  order: number;
  topic: QuestionTopic;
  difficulty: QuestionDifficulty;
  prompt: string;
  correctText: string;
  totalAttempts: number;
  correctAttempts: number;
  accuracyPercent: number;
}

export interface ClassSummaryItem {
  className: ClassRoom;
  totalStudents: number;
  activeStudents: number;
  finishedStudents: number;
  averageScore: number;
  highestScore: number;
  topStudentName: string | null;
}

export interface TeacherDashboardPayload {
  updatedAt: string;
  totalQuestions: number;
  settings: TeacherSettings;
  round: RoundStateSnapshot;
  summary: {
    totalStudents: number;
    activeStudents: number;
    finishedStudents: number;
    averageScore: number;
    highestScore: number;
  };
  classSummaries: ClassSummaryItem[];
  students: TeacherStudentRecord[];
  questionAnalytics: QuestionAnalyticsItem[];
}
