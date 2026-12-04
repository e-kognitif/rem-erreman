import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { QUESTION_BANK, type ServerQuestion } from './server/questionBank.ts';
import {
  AVATAR_PRESETS,
  FACE_CATALOG,
  HEADGEAR_CATALOG,
  HIDER_PAL_POINTS,
  MAX_SERVER_PLAYERS,
  OUTFIT_CATALOG,
  PAL_BONUS_CORRECT_POINTS,
  QUIZ_BATCH_COUNT,
  QUIZ_CORRECT_POINTS,
  QUIZ_WRONG_PENALTY,
  SEEKER_CATCH_POINTS,
  SKIN_TONES,
  type AvatarConfig,
  type AvatarGender,
  type BotDifficulty,
  type ClassRoom,
  type ClassSummaryItem,
  type ClientQuestion,
  type FruitKind,
  type FruitProjectileEvent,
  type LeaderboardEntry,
  type ParticipantStatus,
  type QuestionAnalyticsItem,
  type QuizTriggerReason,
  type RemotePlayerState,
  type RoundStateSnapshot,
  type StudentAnswerLog,
  type TeacherDashboardPayload,
  type TeacherSettings,
  type TeacherStudentRecord,
  type WorldDoorState,
} from './src/shared/types.ts';
import {
  FAR_FROM_PAL_SPAWNS,
  FIELD_HALF_SIZE,
  getNearPalSpawnSlot,
  HIDING_SPOTS,
  INITIAL_DOORS,
  resolveCircleWorldCollision,
  WORLD_COLLIDERS,
} from './src/shared/worldLayout.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const VALID_PRESETS = new Set(AVATAR_PRESETS.map((p) => p.id));
const VALID_OUTFITS = new Set(OUTFIT_CATALOG.map((o) => o.id));
const VALID_HEADGEAR = new Set(HEADGEAR_CATALOG.map((h) => h.id));
const VALID_FACES = new Set(FACE_CATALOG.map((f) => f.id));
const VALID_SKIN_HEX = new Set(SKIN_TONES.map((s) => s.hex.toLowerCase()));

function sanitizeClassName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[^a-zA-Z0-9\s._-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16)
    .toUpperCase();
}

const OPTION_LABELS: readonly ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'petak-umpet-store.json');

const BOT_SEEKER_ID = 'bot-seeker';
const FRUIT_MAX_RANGE = 16.5;
const FRUIT_HIT_CORRIDOR = 2.45;
const PAL_TREE_DISTANCE = 5.2;
const SIMULTANEOUS_JOIN_WINDOW_MS = 6500;
const FRUIT_KINDS: readonly FruitKind[] = ['mangga', 'salak', 'jeruk', 'jambu'];

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

// Salted scrypt hashes for classroom teacher dashboard PINs when TEACHER_PASSCODES env var is unset
const DEFAULT_TEACHER_HASHES: ReadonlyArray<{ salt: string; hash: string }> = [
  {
    salt: '8b96c856a6d64d484834e1af5b5710aa',
    hash: '408d243d0cf0442f10ea13cd390fb302fddb8c01bd6fef71507a31b23e77c12c',
  },
  {
    salt: '82f902550349efdc1f69ae355fd88633',
    hash: '69bd150f7ddb002589a9eaca8943a5f8187583ca8125b0339959e9ed2d3df677',
  },
];

function sanitizeAvatar(raw: unknown): AvatarConfig {
  const fallback = AVATAR_PRESETS[0].defaultConfig;
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const obj = raw as Partial<AvatarConfig>;
  const preset =
    AVATAR_PRESETS.find((p) => p.id === obj.presetId) ?? AVATAR_PRESETS[0];
  const gender: AvatarGender =
    obj.gender === 'female' || obj.gender === 'male'
      ? obj.gender
      : preset.gender;
  const skinTone =
    typeof obj.skinTone === 'string' &&
    VALID_SKIN_HEX.has(obj.skinTone.toLowerCase())
      ? obj.skinTone
      : preset.defaultConfig.skinTone;
  const outfitId =
    typeof obj.outfitId === 'string' && VALID_OUTFITS.has(obj.outfitId as AvatarConfig['outfitId'])
      ? (obj.outfitId as AvatarConfig['outfitId'])
      : preset.defaultConfig.outfitId;
  const headgearId =
    typeof obj.headgearId === 'string' &&
    VALID_HEADGEAR.has(obj.headgearId as AvatarConfig['headgearId'])
      ? (obj.headgearId as AvatarConfig['headgearId'])
      : preset.defaultConfig.headgearId;
  const faceId =
    typeof obj.faceId === 'string' && VALID_FACES.has(obj.faceId as AvatarConfig['faceId'])
      ? (obj.faceId as AvatarConfig['faceId'])
      : preset.defaultConfig.faceId;
  const accentColor =
    typeof obj.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(obj.accentColor)
      ? obj.accentColor
      : preset.defaultConfig.accentColor;

  return {
    presetId: VALID_PRESETS.has(preset.id) ? preset.id : 'sakera',
    gender,
    skinTone,
    outfitId,
    headgearId,
    faceId,
    accentColor,
  };
}

interface StoredSession {
  sessionId: string;
  sessionTokenHash: string;
  studentName: string;
  className: ClassRoom;
  avatar: AvatarConfig;
  startedAt: string;
  updatedAt: string;
  finishedAt: string | null;
  status: 'playing' | 'finished';
  pendingQuizReason: QuizTriggerReason | null;
  pendingQuestionIds: string[];
  pendingAnsweredCount: number;
  answeredIds: string[];
  correctCount: number;
  score: number;
  gamePoints: number;
  foundCount: number;
  palCount: number;
  streak: number;
  maxStreak: number;
  answers: StudentAnswerLog[];
}

interface PersistedStore {
  sessions: StoredSession[];
  settings?: TeacherSettings;
}

const sessions = new Map<string, StoredSession>();
let teacherSettings: TeacherSettings = {
  showExplanationFeedback: true,
  botDifficulty: 'medium',
};
const questionById = new Map<string, ServerQuestion>(
  QUESTION_BANK.map((q) => [q.id, q]),
);

// === Shared 3D Madura Village World State ===
const worldDoors: WorldDoorState[] = INITIAL_DOORS.map((d) => ({
  id: d.id,
  label: d.label,
  houseId: d.houseId,
  x: d.x,
  z: d.z,
  isOpen: false,
}));

const livePlayers = new Map<string, RemotePlayerState>();
const lastPlayerTransform = new Map<string, { x: number; z: number; yaw: number }>();
let playersDirty = false;

// Simultaneous join detector: if players enter together within 6.5s, spawn them near PAL
let lastJoinTimestampMs = 0;
let recentBatchSessionIds: string[] = [];
let farSpawnCursor = 0;

// === Server-Authoritative Continuous Hide-and-Seek State (1 Shared Server Room up to 50 Players) ===
// Penjaga Zaura = Level Sedang ('medium'), Penjaga Keenan = Level Sulit ('hard')
function getSeekerPersonaByDifficulty(difficulty: BotDifficulty): 'Zaura' | 'Keenan' {
  return difficulty === 'hard' ? 'Keenan' : 'Zaura';
}

const roundState: RoundStateSnapshot = {
  roundNumber: 1,
  phase: 'seeking',
  activePlayerCount: 0,
  spectatingPlayerCount: 0,
  seekerSessionId: BOT_SEEKER_ID,
  seekerName: 'Zaura',
  seekerGender: 'female',
  isNpcSeeker: true,
  botDifficulty: 'medium',
  caughtSessionIds: [],
  palSessionIds: [],
  shuffledPlayerNames: [],
  lastEventText: 'Penjaga Zaura (Level Sedang) menjaga Pohon PAL & berkeliling desa! Sentuh Pohon PAL (+30 poin & 3 soal bonus)!',
};

let botMoveTimer: NodeJS.Timeout | null = null;
const pendingFruitTimers = new Set<NodeJS.Timeout>();
const lastFruitThrowAt = new Map<string, number>();
let botWaypointIndex = 0;
let botInspectSpotId: string | null = null;
let botInspectUntil = 0;
let lastShuffledCount = 0;

function getOpenDoorSet(): Set<string> {
  const s = new Set<string>();
  for (const d of worldDoors) {
    if (d.isOpen) s.add(d.id);
  }
  return s;
}

function getRealOnlinePlayers(): RemotePlayerState[] {
  return Array.from(livePlayers.values()).filter((p) => !p.isNpc);
}

function getActiveInGameHiders(): RemotePlayerState[] {
  return Array.from(livePlayers.values()).filter(
    (p) =>
      !p.isNpc &&
      p.participantStatus === 'in_game' &&
      p.role === 'hider' &&
      !p.isCaught &&
      !p.hasEscapedPal,
  );
}

function getSeekerAvatarConfig(persona: 'Keenan' | 'Zaura') {
  if (persona === 'Zaura') {
    const marlena = AVATAR_PRESETS.find((p) => p.id === 'marlena') ?? AVATAR_PRESETS[1];
    return {
      ...marlena.defaultConfig,
      gender: 'female' as const,
      outfitId: 'kebaya_marlena' as const,
      headgearId: 'konde_melati' as const,
      faceId: 'ceria' as const,
    };
  }
  const sakera = AVATAR_PRESETS[0];
  return {
    ...sakera.defaultConfig,
    gender: 'male' as const,
    outfitId: 'pesaan_sakera' as const,
    headgearId: 'odheng_madura' as const,
    faceId: 'semangat' as const,
  };
}

function ensureBotSeeker(): RemotePlayerState {
  const seekerName = getSeekerPersonaByDifficulty(teacherSettings.botDifficulty);
  const seekerAvatar = getSeekerAvatarConfig(seekerName);
  const existingBot = livePlayers.get(BOT_SEEKER_ID);
  let bot: RemotePlayerState;
  if (!existingBot) {
    bot = {
      sessionId: BOT_SEEKER_ID,
      studentName: seekerName,
      className: 'PENJAGA',
      avatar: seekerAvatar,
      role: 'seeker',
      participantStatus: 'in_game',
      isNpc: true,
      x: 0,
      y: 0,
      z: 2.8,
      yaw: Math.PI,
      speed: 0,
      isHiding: false,
      hidingSpotId: null,
      hidingSpotLabel: null,
      isCaught: false,
      hasEscapedPal: false,
      isAnswering: false,
      invulnerableUntil: 0,
      score: 100,
      gamePoints: 0,
      foundCount: 0,
      palCount: 0,
      status: 'playing',
    };
    livePlayers.set(BOT_SEEKER_ID, bot);
  } else {
    bot = existingBot;
    bot.studentName = seekerName;
    bot.avatar = seekerAvatar;
    bot.role = 'seeker';
    bot.participantStatus = 'in_game';
  }
  roundState.seekerSessionId = BOT_SEEKER_ID;
  roundState.seekerName = seekerName;
  roundState.seekerGender = seekerAvatar.gender;
  roundState.isNpcSeeker = true;
  roundState.botDifficulty = teacherSettings.botDifficulty;
  return bot;
}

/**
 * Updates active/spectating counts and shuffles player names continuously for ANY player count (1..50).
 */
function syncRoundCountsAndShuffle(forceShuffle = false): void {
  ensureBotSeeker();
  const reals = getRealOnlinePlayers();
  roundState.activePlayerCount = reals.filter(
    (p) => p.participantStatus === 'in_game',
  ).length;
  roundState.spectatingPlayerCount = reals.filter(
    (p) => p.participantStatus === 'spectating',
  ).length;

  if (reals.length >= 1) {
    if (
      forceShuffle ||
      roundState.shuffledPlayerNames.length !== reals.length ||
      lastShuffledCount !== reals.length
    ) {
      lastShuffledCount = reals.length;
      roundState.shuffledPlayerNames = fisherYatesShuffle(
        reals.map((p) => p.studentName),
      );
    }
  } else {
    lastShuffledCount = 0;
    roundState.shuffledPlayerNames = [];
  }
}

// Rate limiter for teacher login
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 12) return false;
  entry.count += 1;
  return true;
}

function resetLoginRateLimit(ip: string): void {
  loginAttempts.delete(ip);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeCompareHex(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyTeacherPasscode(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 64) return false;

  const envPasscodes = process.env.TEACHER_PASSCODES;
  if (envPasscodes && envPasscodes.trim().length > 0) {
    const allowed = envPasscodes
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const inputHash = sha256Hex(trimmed);
    if (allowed.some((code) => timingSafeCompareHex(inputHash, sha256Hex(code)))) {
      return true;
    }
  }

  return DEFAULT_TEACHER_HASHES.some(({ salt, hash }) => {
    const derived = crypto.scryptSync(trimmed, salt, 32).toString('hex');
    return timingSafeCompareHex(derived, hash);
  });
}

function createTeacherToken(): string {
  const payload = JSON.stringify({
    role: 'teacher',
    exp: Date.now() + 8 * 60 * 60 * 1000,
    nonce: crypto.randomBytes(12).toString('hex'),
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyTeacherToken(token: string | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as { role?: string; exp?: number };
    return (
      decoded.role === 'teacher' &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    );
  } catch {
    return false;
  }
}

function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const temp = arr[i];
    arr[i] = arr[j];
    arr[j] = temp;
  }
  return arr;
}

function toClientQuestion(
  q: ServerQuestion,
  number: number,
  extra?: { caughtBy?: string; spotLabel?: string; quizReason?: QuizTriggerReason | null },
): ClientQuestion {
  const shuffledOptions = fisherYatesShuffle(q.options).map((opt, optIdx) => ({
    id: opt.id,
    label: OPTION_LABELS[optIdx],
    text: opt.text,
  }));
  const basePoints =
    extra?.quizReason === 'pal_bonus' ? PAL_BONUS_CORRECT_POINTS : QUIZ_CORRECT_POINTS;
  const item: ClientQuestion = {
    id: q.id,
    number,
    topic: q.topic,
    difficulty: q.difficulty,
    basePoints,
    prompt: q.prompt,
    options: shuffledOptions,
  };
  if (q.poemLines) item.poemLines = q.poemLines;
  if (q.highlightTerm) item.highlightTerm = q.highlightTerm;
  if (extra?.caughtBy) item.caughtBy = extra.caughtBy;
  if (extra?.spotLabel) item.spotLabel = extra.spotLabel;
  return item;
}

function pickRandomQuestions(count: number, excludeIds: readonly string[] = []): ServerQuestion[] {
  const excludeSet = new Set(excludeIds);
  const fullShuffledBank = fisherYatesShuffle(QUESTION_BANK);
  const freshPool = fullShuffledBank.filter((q) => !excludeSet.has(q.id));
  if (freshPool.length >= count) {
    return freshPool.slice(0, count);
  }
  const restPool = fullShuffledBank.filter((q) => excludeSet.has(q.id));
  return [...freshPool, ...restPool].slice(0, count);
}

function getPendingClientQuestions(
  session: StoredSession,
  extra?: { caughtBy?: string; spotLabel?: string },
): ClientQuestion[] {
  const qs: ClientQuestion[] = [];
  session.pendingQuestionIds.forEach((qid, idx) => {
    const q = questionById.get(qid);
    if (q) {
      qs.push(
        toClientQuestion(q, idx + 1, {
          ...extra,
          quizReason: session.pendingQuizReason,
        }),
      );
    }
  });
  return qs;
}

function computeElapsedSeconds(session: StoredSession): number {
  const start = new Date(session.startedAt).getTime();
  const end = session.finishedAt
    ? new Date(session.finishedAt).getTime()
    : new Date(session.updatedAt).getTime();
  return Math.max(0, Math.round((end - start) / 1000));
}

function toLeaderboardEntry(session: StoredSession): LeaderboardEntry {
  return {
    sessionId: session.sessionId,
    studentName: session.studentName,
    className: session.className,
    avatarPresetId: session.avatar?.presetId ?? 'sakera',
    score: session.score,
    gamePoints: session.gamePoints,
    correctCount: session.correctCount,
    answeredCount: session.answeredIds.length,
    totalQuestions: QUESTION_BANK.length,
    foundCount: session.foundCount ?? 0,
    palCount: session.palCount ?? 0,
    streak: session.streak,
    maxStreak: session.maxStreak,
    status: session.status,
    elapsedSeconds: computeElapsedSeconds(session),
    updatedAt: session.updatedAt,
  };
}

function getSortedLeaderboard(): LeaderboardEntry[] {
  return Array.from(sessions.values())
    .map(toLeaderboardEntry)
    .sort((a, b) => {
      if (b.gamePoints !== a.gamePoints) return b.gamePoints - a.gamePoints;
      if (b.score !== a.score) return b.score - a.score;
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      return a.elapsedSeconds - b.elapsedSeconds;
    });
}

function getStudentRank(sessionId: string): number {
  const board = getSortedLeaderboard();
  const idx = board.findIndex((entry) => entry.sessionId === sessionId);
  return idx >= 0 ? idx + 1 : board.length + 1;
}

function buildTeacherDashboard(): TeacherDashboardPayload {
  const allSessions = Array.from(sessions.values());
  const students: TeacherStudentRecord[] = allSessions
    .map((s) => ({
      ...toLeaderboardEntry(s),
      startedAt: s.startedAt,
      finishedAt: s.finishedAt,
      answers: s.answers,
    }))
    .sort((a, b) => {
      if (b.gamePoints !== a.gamePoints) return b.gamePoints - a.gamePoints;
      if (b.score !== a.score) return b.score - a.score;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  const totalStudents = students.length;
  const activeStudents = students.filter((s) => s.status === 'playing').length;
  const finishedStudents = students.filter((s) => s.status === 'finished').length;
  const averageScore =
    totalStudents > 0
      ? Math.round(
          (students.reduce((sum, s) => sum + s.score, 0) / totalStudents) * 10,
        ) / 10
      : 0;
  const highestScore =
    totalStudents > 0 ? Math.max(...students.map((s) => s.score)) : 0;

  const uniqueClasses = Array.from(
    new Set(students.map((s) => s.className).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

  const classSummaries: ClassSummaryItem[] = uniqueClasses.map((cls) => {
    const group = students.filter((s) => s.className === cls);
    const top = group[0] ?? null;
    return {
      className: cls,
      totalStudents: group.length,
      activeStudents: group.filter((s) => s.status === 'playing').length,
      finishedStudents: group.filter((s) => s.status === 'finished').length,
      averageScore:
        group.length > 0
          ? Math.round(
              (group.reduce((sum, s) => sum + s.score, 0) / group.length) * 10,
            ) / 10
          : 0,
      highestScore: group.length > 0 ? Math.max(...group.map((s) => s.score)) : 0,
      topStudentName: top ? top.studentName : null,
    };
  });

  const statsByQuestion = new Map<string, { attempts: number; correct: number }>();
  for (const s of allSessions) {
    for (const ans of s.answers) {
      const current = statsByQuestion.get(ans.questionId) ?? {
        attempts: 0,
        correct: 0,
      };
      current.attempts += 1;
      if (ans.isCorrect) current.correct += 1;
      statsByQuestion.set(ans.questionId, current);
    }
  }

  const questionAnalytics: QuestionAnalyticsItem[] = QUESTION_BANK.map((q) => {
    const stat = statsByQuestion.get(q.id) ?? { attempts: 0, correct: 0 };
    const correctOpt = q.options.find((o) => o.id === q.correctOptionId);
    return {
      questionId: q.id,
      order: q.order,
      topic: q.topic,
      difficulty: q.difficulty,
      prompt: q.prompt,
      correctText: correctOpt?.text ?? '',
      totalAttempts: stat.attempts,
      correctAttempts: stat.correct,
      accuracyPercent:
        stat.attempts > 0 ? Math.round((stat.correct / stat.attempts) * 100) : 0,
    };
  });

  return {
    updatedAt: new Date().toISOString(),
    totalQuestions: QUESTION_BANK.length,
    settings: { ...teacherSettings },
    round: { ...roundState },
    summary: {
      totalStudents,
      activeStudents,
      finishedStudents,
      averageScore,
      highestScore,
    },
    classSummaries,
    students,
    questionAnalytics,
  };
}

// Persistent JSON disk storage
let saveTimer: NodeJS.Timeout | null = null;

function loadStoreFromDisk(): void {
  try {
    if (!fs.existsSync(STORE_PATH)) return;
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as PersistedStore;
    if (Array.isArray(parsed.sessions)) {
      for (const s of parsed.sessions) {
        const cleanClass = sanitizeClassName(s?.className);
        if (s && typeof s.sessionId === 'string' && cleanClass.length >= 1) {
          const normalizedAnsweredIds = Array.isArray(s.answeredIds)
            ? Array.from(new Set(s.answeredIds.filter((id) => questionById.has(id))))
            : [];
          sessions.set(s.sessionId, {
            ...s,
            className: cleanClass,
            avatar: sanitizeAvatar(s.avatar),
            pendingQuizReason:
              s.pendingQuizReason === 'caught_penalty' || s.pendingQuizReason === 'pal_bonus'
                ? s.pendingQuizReason
                : null,
            pendingQuestionIds: Array.isArray(s.pendingQuestionIds)
              ? s.pendingQuestionIds.filter((id) => questionById.has(id))
              : [],
            pendingAnsweredCount:
              typeof s.pendingAnsweredCount === 'number' ? s.pendingAnsweredCount : 0,
            gamePoints: typeof s.gamePoints === 'number' ? s.gamePoints : 0,
            score: typeof s.score === 'number' ? s.score : 0,
            foundCount: typeof s.foundCount === 'number' ? s.foundCount : 0,
            palCount: typeof s.palCount === 'number' ? s.palCount : 0,
            answeredIds: normalizedAnsweredIds,
            answers: Array.isArray(s.answers)
              ? s.answers.map((a) => ({
                  ...a,
                  difficulty: a.difficulty || 'medium',
                }))
              : [],
          });
        }
      }
      if (parsed.settings) {
        teacherSettings = {
          showExplanationFeedback:
            typeof parsed.settings.showExplanationFeedback === 'boolean'
              ? parsed.settings.showExplanationFeedback
              : true,
          botDifficulty:
            parsed.settings.botDifficulty === 'hard' ? 'hard' : 'medium',
        };
      }
    }
  } catch (err) {
    console.error('Failed to load persisted sessions:', err);
  }
}

function scheduleSaveStore(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const payload: PersistedStore = {
        sessions: Array.from(sessions.values()),
        settings: teacherSettings,
      };
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist sessions:', err);
    }
  }, 120);
}

loadStoreFromDisk();
ensureBotSeeker();

// === WebSocket Hub ===
interface TaggedWebSocket extends WebSocket {
  isTeacher?: boolean;
  isAlive?: boolean;
  sessionId?: string;
}

const clients = new Set<TaggedWebSocket>();

function broadcastRaw(payload: string): void {
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function broadcastPlayersSnapshot(): void {
  const payload = JSON.stringify({
    type: 'world:players',
    players: Array.from(livePlayers.values()),
  });
  broadcastRaw(payload);
}

function broadcastDoorsSnapshot(): void {
  broadcastRaw(
    JSON.stringify({
      type: 'world:doors',
      doors: worldDoors,
    }),
  );
}

function broadcastRoundSnapshot(): void {
  broadcastRaw(
    JSON.stringify({
      type: 'round:update',
      round: { ...roundState },
    }),
  );
}

function broadcastState(): void {
  const leaderboardPayload = JSON.stringify({
    type: 'leaderboard:update',
    leaderboard: getSortedLeaderboard(),
    updatedAt: new Date().toISOString(),
  });

  let teacherPayload: string | null = null;

  for (const ws of clients) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    ws.send(leaderboardPayload);
    if (ws.isTeacher) {
      if (!teacherPayload) {
        teacherPayload = JSON.stringify({
          type: 'teacher:update',
          dashboard: buildTeacherDashboard(),
        });
      }
      ws.send(teacherPayload);
    }
  }
}

/**
 * Checks if a closed wall or closed door blocks a fruit trajectory between (x1, z1) and (x2, z2).
 */
function isBlockedBySolidWall(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  openDoors: ReadonlySet<string>,
): boolean {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  if (dist < 0.8) return false;
  const steps = Math.max(4, Math.ceil(dist / 0.55));
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    for (const box of WORLD_COLLIDERS) {
      if (box.id === 'tree-base' || box.id === 'well-core') continue;
      if (box.doorId && openDoors.has(box.doorId)) continue;
      if (px >= box.minX && px <= box.maxX && pz >= box.minZ && pz <= box.maxZ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * When a player is hit by a fruit thrown by the Bot Seeker:
 * - They immediately enter Standby Mode View (`participantStatus = 'spectating'`, `isCaught = true`).
 * - They receive 3 mandatory questions (`quizReason = 'caught_penalty'`, +5 correct / -2 wrong).
 */
function triggerCaughtByFruit(
  seeker: RemotePlayerState,
  target: RemotePlayerState,
  fruitKind: FruitKind,
): boolean {
  if (
    target.participantStatus !== 'in_game' ||
    target.role !== 'hider' ||
    target.isCaught ||
    target.hasEscapedPal
  ) {
    return false;
  }
  if (Date.now() < target.invulnerableUntil) return false;

  const spotLabel = target.hidingSpotLabel || 'Lapangan Desa';

  target.isCaught = true;
  target.isHiding = false;
  target.hidingSpotId = null;
  target.hidingSpotLabel = null;
  target.speed = 0;
  target.participantStatus = 'spectating';

  if (!roundState.caughtSessionIds.includes(target.sessionId)) {
    roundState.caughtSessionIds.push(target.sessionId);
  }

  seeker.foundCount += 1;
  seeker.gamePoints += SEEKER_CATCH_POINTS;

  let quizQuestions: ClientQuestion[] = [];
  const targetSession = sessions.get(target.sessionId);
  if (targetSession) {
    const picked = pickRandomQuestions(QUIZ_BATCH_COUNT, targetSession.answeredIds);
    targetSession.pendingQuizReason = 'caught_penalty';
    targetSession.pendingQuestionIds = picked.map((q) => q.id);
    targetSession.pendingAnsweredCount = 0;
    targetSession.updatedAt = new Date().toISOString();
    quizQuestions = getPendingClientQuestions(targetSession, {
      caughtBy: seeker.studentName,
      spotLabel,
    });
    scheduleSaveStore();
  }

  const caughtBySeekerName = seeker.studentName;
  ensureBotSeeker();
  syncRoundCountsAndShuffle(false);

  roundState.lastEventText = `${caughtBySeekerName} menangkap ${target.studentName} dengan buah ${fruitKind} di ${spotLabel}!`;

  broadcastRaw(
    JSON.stringify({
      type: 'world:fruit_hit',
      seekerId: seeker.sessionId,
      seekerName: caughtBySeekerName,
      targetId: target.sessionId,
      targetName: target.studentName,
      fruitKind,
      spotLabel,
      pointsAwarded: SEEKER_CATCH_POINTS,
      quizReason: 'caught_penalty',
      quizQuestions,
    }),
  );

  broadcastRoundSnapshot();
  broadcastPlayersSnapshot();
  broadcastState();
  return true;
}

function executeFruitThrow(
  seeker: RemotePlayerState,
  dirX: number,
  dirZ: number,
  preferredTargetId?: string,
  requestedFruit?: FruitKind,
): boolean {
  if (seeker.participantStatus !== 'in_game' || seeker.role !== 'seeker') return false;

  const isHard = teacherSettings.botDifficulty === 'hard';
  const cooldownMs = seeker.isNpc ? (isHard ? 1250 : 1950) : 520;
  const now = Date.now();
  const prevThrow = lastFruitThrowAt.get(seeker.sessionId) ?? 0;
  if (now - prevThrow < cooldownMs) return false;
  lastFruitThrowAt.set(seeker.sessionId, now);

  const openDoors = getOpenDoorSet();
  const fruitKind: FruitKind =
    requestedFruit && FRUIT_KINDS.includes(requestedFruit)
      ? requestedFruit
      : FRUIT_KINDS[crypto.randomInt(0, FRUIT_KINDS.length)];

  const len = Math.hypot(dirX, dirZ);
  let nx = len > 0.01 ? dirX / len : Math.sin(seeker.yaw);
  let nz = len > 0.01 ? dirZ / len : Math.cos(seeker.yaw);

  seeker.yaw = Math.round(Math.atan2(nx, nz) * 1000) / 1000;

  const activeHiders = getActiveInGameHiders().filter(
    (p) => Date.now() >= p.invulnerableUntil,
  );

  let hitTarget: RemotePlayerState | null = null;

  if (preferredTargetId) {
    const cand = activeHiders.find((h) => h.sessionId === preferredTargetId);
    if (cand) {
      const dist = Math.hypot(cand.x - seeker.x, cand.z - seeker.z);
      if (
        dist <= FRUIT_MAX_RANGE &&
        !isBlockedBySolidWall(seeker.x, seeker.z, cand.x, cand.z, openDoors)
      ) {
        hitTarget = cand;
        if (dist > 0.05) {
          nx = (cand.x - seeker.x) / dist;
          nz = (cand.z - seeker.z) / dist;
        }
      }
    }
  }

  if (!hitTarget) {
    let bestAlong = Infinity;
    for (const cand of activeHiders) {
      const dx = cand.x - seeker.x;
      const dz = cand.z - seeker.z;
      const dist = Math.hypot(dx, dz);
      if (dist > FRUIT_MAX_RANGE) continue;

      const along = dx * nx + dz * nz;
      if (along < -0.5) continue;

      const perp = Math.abs(dx * -nz + dz * nx);
      const effectiveCorridor = dist < 3.5 ? FRUIT_HIT_CORRIDOR + 0.9 : FRUIT_HIT_CORRIDOR;
      if (
        perp <= effectiveCorridor &&
        along < bestAlong &&
        !isBlockedBySolidWall(seeker.x, seeker.z, cand.x, cand.z, openDoors)
      ) {
        bestAlong = along;
        hitTarget = cand;
      }
    }
  }

  let targetX = hitTarget ? hitTarget.x : seeker.x + nx * FRUIT_MAX_RANGE;
  let targetZ = hitTarget ? hitTarget.z : seeker.z + nz * FRUIT_MAX_RANGE;

  if (!hitTarget) {
    const steps = 24;
    for (let i = 1; i <= steps; i += 1) {
      const px = seeker.x + nx * ((FRUIT_MAX_RANGE * i) / steps);
      const pz = seeker.z + nz * ((FRUIT_MAX_RANGE * i) / steps);
      let blocked = false;
      for (const box of WORLD_COLLIDERS) {
        if (box.doorId && openDoors.has(box.doorId)) continue;
        if (px >= box.minX && px <= box.maxX && pz >= box.minZ && pz <= box.maxZ) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        targetX = px;
        targetZ = pz;
        break;
      }
    }
  }

  const flightDist = Math.hypot(targetX - seeker.x, targetZ - seeker.z);
  const durationMs = Math.max(180, Math.min(540, Math.round((flightDist / 26) * 1000)));

  const projectile: FruitProjectileEvent = {
    id: crypto.randomUUID(),
    throwerId: seeker.sessionId,
    throwerName: seeker.studentName,
    fruitKind,
    startX: Math.round(seeker.x * 100) / 100,
    startZ: Math.round(seeker.z * 100) / 100,
    targetX: Math.round(targetX * 100) / 100,
    targetZ: Math.round(targetZ * 100) / 100,
    hitTargetId: hitTarget?.sessionId,
    hitTargetName: hitTarget?.studentName,
    durationMs,
  };

  broadcastRaw(
    JSON.stringify({
      type: 'world:fruit_thrown',
      projectile,
    }),
  );

  if (hitTarget) {
    const capturedTargetId = hitTarget.sessionId;
    const capturedSeekerId = seeker.sessionId;
    const hitTimer = setTimeout(() => {
      pendingFruitTimers.delete(hitTimer);
      const liveSeeker = livePlayers.get(capturedSeekerId);
      const liveTarget = livePlayers.get(capturedTargetId);
      if (liveSeeker && liveTarget) {
        triggerCaughtByFruit(liveSeeker, liveTarget, fruitKind);
      }
    }, durationMs);
    pendingFruitTimers.add(hitTimer);
  }

  return true;
}

/**
 * When a player reaches Pohon PAL (center tree):
 * - Immediately awards +30 points (`HIDER_PAL_POINTS = 30`) and saves to disk.
 * - Assigns 3 Bonus Questions (`quizReason = 'pal_bonus'`, +5 correct / -2 wrong).
 * - Transitions player to safe Standby Mode View (`spectating`) while answering bonus questions.
 */
function triggerPalEscape(hider: RemotePlayerState): boolean {
  if (
    hider.participantStatus !== 'in_game' ||
    hider.role !== 'hider' ||
    hider.isCaught ||
    hider.hasEscapedPal
  ) {
    return false;
  }

  const distToTree = Math.hypot(hider.x, hider.z);
  if (distToTree > PAL_TREE_DISTANCE) return false;

  hider.hasEscapedPal = true;
  hider.isHiding = false;
  hider.hidingSpotId = null;
  hider.hidingSpotLabel = null;
  hider.speed = 0;
  hider.participantStatus = 'spectating';

  if (!roundState.palSessionIds.includes(hider.sessionId)) {
    roundState.palSessionIds.push(hider.sessionId);
  }

  let quizQuestions: ClientQuestion[] = [];
  const session = sessions.get(hider.sessionId);
  if (session) {
    session.palCount += 1;
    session.gamePoints += HIDER_PAL_POINTS;
    session.updatedAt = new Date().toISOString();
    hider.palCount = session.palCount;
    hider.gamePoints = session.gamePoints;

    const picked = pickRandomQuestions(QUIZ_BATCH_COUNT, session.answeredIds);
    session.pendingQuizReason = 'pal_bonus';
    session.pendingQuestionIds = picked.map((q) => q.id);
    session.pendingAnsweredCount = 0;
    quizQuestions = getPendingClientQuestions(session, {
      spotLabel: 'Pohon PAL Tengah (+30 Poin)',
    });
    scheduleSaveStore();
  } else {
    hider.palCount += 1;
    hider.gamePoints += HIDER_PAL_POINTS;
  }

  ensureBotSeeker();
  syncRoundCountsAndShuffle(false);

  roundState.lastEventText = `PAL! ${hider.studentName} menyentuh Pohon PAL (+${HIDER_PAL_POINTS} poin & 3 Soal Bonus +7/-2)!`;

  broadcastRaw(
    JSON.stringify({
      type: 'round:player_pal',
      sessionId: hider.sessionId,
      studentName: hider.studentName,
      pointsAwarded: HIDER_PAL_POINTS,
      gamePoints: hider.gamePoints,
      quizReason: 'pal_bonus',
      quizQuestions,
    }),
  );

  broadcastRoundSnapshot();
  broadcastPlayersSnapshot();
  broadcastState();
  return true;
}

/**
 * Comprehensive patrol waypoints covering Pohon PAL guard perimeter, all 4 house interiors,
 * bushes, bamboo groves, ox carts, barrels, guard posts, terracotta stacks, and haystacks.
 */
const BOT_PATROL_WAYPOINTS: ReadonlyArray<{ x: number; z: number; label: string }> = [
  // Pohon PAL Guard Points
  { x: 0, z: 3.2, label: 'Pohon PAL Tengah' },
  // Outdoor bushes, barrels & bamboo near plaza
  { x: -12.0, z: 10.5, label: 'Semak Bunga Sepatu Barat' },
  { x: -16.5, z: 7.5, label: 'Rumpun Bambu Kuning Barat' },
  { x: -13.5, z: -4.5, label: 'Pos Ronda Kentongan Barat' },
  // Inside Rumah 2 (Langghâr Bârâ')
  { x: -24.5, z: -3.2, label: 'Pintu Langghâr Bârâ' },
  { x: -28.0, z: -5.0, label: 'Dalam Langghâr Bârâ' },
  { x: -32.2, z: -9.5, label: 'Bilik Langghâr Bârâ' },
  // Back to PAL check
  { x: -2.8, z: -2.2, label: 'Jaga Pohon PAL Barat' },
  // Inside Rumah 1 (Roma Induk Tanean Lanjhang)
  { x: -2.5, z: -20.5, label: 'Teras Roma Induk' },
  { x: -4.2, z: -25.2, label: 'Ruang Tamu Roma Induk' },
  { x: 5.8, z: -27.8, label: 'Kamar Dalam Roma Induk' },
  { x: -17.5, z: -25.5, label: 'Rumpun Bambu Utara' },
  // Back to PAL check
  { x: 2.8, z: -2.5, label: 'Jaga Pohon PAL Timur' },
  // Inside Rumah 3 (Dâpor & Ghudhâng)
  { x: 23.5, z: -2.5, label: 'Pintu Dâpor & Ghudhâng' },
  { x: 28.5, z: -1.8, label: 'Dalam Dâpor Timur' },
  { x: 28.5, z: -7.5, label: 'Dalam Ghudhâng Lumbung' },
  { x: 34.0, z: -15.5, label: 'Tumpukan Jerami Timur' },
  // Back to PAL check
  { x: 0, z: 3.4, label: 'Jaga Pohon PAL Selatan' },
  // Inside Rumah 4 (Balè Pendhopo & Ruang Baca)
  { x: 14.5, z: 11.5, label: 'Pos Ronda Kentongan Timur' },
  { x: 20.5, z: 20.5, label: 'Pintu Balè Pendhopo' },
  { x: 20.2, z: 24.5, label: 'Dalam Balè Pendhopo' },
  { x: 26.8, z: 24.5, label: 'Ruang Baca Selatan' },
  // Southern & Western outdoor spots (carts, haystacks, bushes, gazebos)
  { x: 1.5, z: 27.5, label: 'Gerobak Sapi Selatan' },
  { x: -15.5, z: 24.5, label: 'Tumpukan Jerami Barat Daya' },
  { x: -24.5, z: 24.5, label: 'Balè-Balè Kayu Barat Daya' },
  { x: 0, z: 3.0, label: 'Pohon PAL Tengah' },
];

/**
 * Endless Server-Authoritative Bot Seeker Loop (Medium vs Hard):
 * - Guards Pohon PAL strictly according to difficulty level.
 * - Opens doors and searches inside houses, bushes, bamboo groves, barrels, carts, and haystacks.
 * - Throws fruit to catch active hiders.
 */
function startBotSeekerLoop(): void {
  if (botMoveTimer) clearInterval(botMoveTimer);

  botMoveTimer = setInterval(() => {
    const bot = ensureBotSeeker();
    const activeHiders = getActiveInGameHiders();
    const now = Date.now();
    const dt = 0.08;
    const isHard = teacherSettings.botDifficulty === 'hard';
    const openDoors = getOpenDoorSet();

    // Open any closed house door near the Bot so it can search inside houses seamlessly
    let doorsChanged = false;
    for (const door of worldDoors) {
      if (!door.isOpen && Math.hypot(door.x - bot.x, door.z - bot.z) < 3.4) {
        door.isOpen = true;
        openDoors.add(door.id);
        doorsChanged = true;
      }
    }
    if (doorsChanged) {
      broadcastDoorsSnapshot();
    }

    // If no active hiders are currently in the field, patrol around Pohon PAL guard ring
    if (activeHiders.length === 0) {
      const guardAngle = (now / 2200) % (Math.PI * 2);
      const gx = Math.cos(guardAngle) * 3.8;
      const gz = Math.sin(guardAngle) * 3.8;
      const dx = gx - bot.x;
      const dz = gz - bot.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        const speed = 3.6;
        const step = Math.min(dist, speed * dt);
        const resolved = resolveCircleWorldCollision(
          bot.x + (dx / dist) * step,
          bot.z + (dz / dist) * step,
          0.55,
          openDoors,
        );
        bot.x = Math.round(resolved.x * 100) / 100;
        bot.z = Math.round(resolved.z * 100) / 100;
        bot.yaw = Math.round(Math.atan2(dx, dz) * 1000) / 1000;
        bot.speed = speed;
        playersDirty = true;
      } else {
        bot.speed = 0;
      }
      return;
    }

    // Difficulty parameters
    const palGuardRadius = isHard ? 21.5 : 14.5;
    const openSightRadius = isHard ? 24.5 : 16.5;
    const hidingDetectRadius = isHard ? 8.8 : 5.2;
    const throwRange = isHard ? 14.5 : 11.2;
    const patrolSpeed = isHard ? 6.45 : 5.35;
    const chaseSpeed = isHard ? 7.45 : 6.05;

    let targetX = BOT_PATROL_WAYPOINTS[botWaypointIndex % BOT_PATROL_WAYPOINTS.length].x;
    let targetZ = BOT_PATROL_WAYPOINTS[botWaypointIndex % BOT_PATROL_WAYPOINTS.length].z;
    let lockedTarget: RemotePlayerState | null = null;

    // PRIORITY 1: Strict PAL Tree Guarding — intercept any hider approaching Pohon PAL (0,0)
    let closestToPal: RemotePlayerState | null = null;
    let minPalDist = Infinity;
    for (const h of activeHiders) {
      if (now < h.invulnerableUntil) continue;
      const distToPal = Math.hypot(h.x, h.z);
      if (distToPal <= palGuardRadius && distToPal < minPalDist) {
        minPalDist = distToPal;
        closestToPal = h;
      }
    }

    if (closestToPal) {
      lockedTarget = closestToPal;
      // Move to intercept between Pohon PAL (0,0) and the runner
      targetX = closestToPal.x * 0.78;
      targetZ = closestToPal.z * 0.78;
    }

    // PRIORITY 2: Direct line-of-sight or close-range bush/house detection
    if (!lockedTarget) {
      let bestScore = Infinity;
      for (const h of activeHiders) {
        if (now < h.invulnerableUntil) continue;
        const dist = Math.hypot(h.x - bot.x, h.z - bot.z);
        const wallBlocked = isBlockedBySolidWall(bot.x, bot.z, h.x, h.z, openDoors);

        const canDetectOpen = !h.isHiding && dist <= openSightRadius && !wallBlocked;
        const canDetectHiding = h.isHiding && dist <= hidingDetectRadius && (!wallBlocked || dist <= 4.2);

        if ((canDetectOpen || canDetectHiding) && dist < bestScore) {
          bestScore = dist;
          lockedTarget = h;
          targetX = h.x;
          targetZ = h.z;
        }
      }
    }

    // PRIORITY 3: In Hard mode (or periodically in Medium mode), actively inspect occupied bushes, houses, bamboo & objects
    if (!lockedTarget) {
      if (now > botInspectUntil || !botInspectSpotId) {
        const occupiedSpots = activeHiders
          .filter((h) => now >= h.invulnerableUntil)
          .map((h) => {
            if (h.hidingSpotId) {
              return HIDING_SPOTS.find((s) => s.id === h.hidingSpotId) ?? null;
            }
            return null;
          })
          .filter((s): s is NonNullable<typeof s> => Boolean(s));

        if (occupiedSpots.length > 0 && (isHard || Math.random() < 0.45)) {
          const chosenSpot = occupiedSpots[crypto.randomInt(0, occupiedSpots.length)];
          botInspectSpotId = chosenSpot.id;
          botInspectUntil = now + (isHard ? 7500 : 5500);
        } else {
          const randomSpot = HIDING_SPOTS[crypto.randomInt(0, HIDING_SPOTS.length)];
          botInspectSpotId = randomSpot.id;
          botInspectUntil = now + 4500;
        }
      }

      if (botInspectSpotId && (isHard || botWaypointIndex % 2 === 1)) {
        const spot = HIDING_SPOTS.find((s) => s.id === botInspectSpotId);
        if (spot) {
          targetX = spot.x;
          targetZ = spot.z;
        }
      }
    }

    const dx = targetX - bot.x;
    const dz = targetZ - bot.z;
    const distToTarget = Math.hypot(dx, dz);

    if (distToTarget < 1.65 && !lockedTarget) {
      botWaypointIndex = (botWaypointIndex + 1) % BOT_PATROL_WAYPOINTS.length;
      botInspectSpotId = null;
    } else if (distToTarget > 0.25) {
      const moveSpeed = lockedTarget ? chaseSpeed : patrolSpeed;
      const dirX = dx / Math.max(0.01, distToTarget);
      const dirZ = dz / Math.max(0.01, distToTarget);
      const step = moveSpeed * dt;

      let resolved = resolveCircleWorldCollision(
        bot.x + dirX * step,
        bot.z + dirZ * step,
        0.55,
        openDoors,
      );

      // Smart wall-sliding & doorway navigation around house walls
      if (Math.hypot(resolved.x - bot.x, resolved.z - bot.z) < step * 0.38) {
        const alt1 = resolveCircleWorldCollision(
          bot.x - dirZ * step,
          bot.z + dirX * step,
          0.55,
          openDoors,
        );
        const alt2 = resolveCircleWorldCollision(
          bot.x + dirZ * step,
          bot.z - dirX * step,
          0.55,
          openDoors,
        );
        const d1 = Math.hypot(targetX - alt1.x, targetZ - alt1.z);
        const d2 = Math.hypot(targetX - alt2.x, targetZ - alt2.z);
        resolved = d1 <= d2 ? alt1 : alt2;

        if (Math.hypot(resolved.x - bot.x, resolved.z - bot.z) < step * 0.18) {
          botWaypointIndex = (botWaypointIndex + 1) % BOT_PATROL_WAYPOINTS.length;
          botInspectSpotId = null;
        }
      }

      bot.x = Math.round(resolved.x * 100) / 100;
      bot.z = Math.round(resolved.z * 100) / 100;
      bot.yaw = Math.round(Math.atan2(dx, dz) * 1000) / 1000;
      bot.speed = moveSpeed;
      playersDirty = true;
    }

    // Check if any active hider is within fruit-throw range and line of sight
    const throwCandidate =
      lockedTarget ??
      activeHiders.find((h) => {
        if (now < h.invulnerableUntil) return false;
        const d = Math.hypot(h.x - bot.x, h.z - bot.z);
        if (d > (h.isHiding ? hidingDetectRadius : throwRange)) return false;
        return !isBlockedBySolidWall(bot.x, bot.z, h.x, h.z, openDoors);
      }) ??
      null;

    if (throwCandidate) {
      const d = Math.hypot(throwCandidate.x - bot.x, throwCandidate.z - bot.z);
      if (
        d <= throwRange &&
        !isBlockedBySolidWall(bot.x, bot.z, throwCandidate.x, throwCandidate.z, openDoors)
      ) {
        // Reveal hiding player if Bot caught them inside a bush/room/object
        if (throwCandidate.isHiding && d <= hidingDetectRadius) {
          throwCandidate.isHiding = false;
        }
        executeFruitThrow(
          bot,
          throwCandidate.x - bot.x,
          throwCandidate.z - bot.z,
          throwCandidate.sessionId,
        );
      }
    }
  }, 80);
}

startBotSeekerLoop();

/**
 * Picks a far-from-PAL spawn point, or if multiple players join simultaneously (within 6.5s),
 * places them together near Pohon PAL with temporary spawn invulnerability.
 */
function computeJoinSpawnPosition(sessionId: string): {
  x: number;
  z: number;
  yaw: number;
  spawnNearPal: boolean;
  invulnerableUntil: number;
} {
  const now = Date.now();
  const isSimultaneous =
    now - lastJoinTimestampMs <= SIMULTANEOUS_JOIN_WINDOW_MS &&
    recentBatchSessionIds.length > 0;

  lastJoinTimestampMs = now;
  if (!isSimultaneous) {
    recentBatchSessionIds = [sessionId];
    const farSlot = FAR_FROM_PAL_SPAWNS[farSpawnCursor % FAR_FROM_PAL_SPAWNS.length];
    const ringTier = Math.floor(farSpawnCursor / FAR_FROM_PAL_SPAWNS.length);
    farSpawnCursor += 1;
    // Slight deterministic offset if > 25 players spawn so 50 players never stack
    const offsetAngle = (farSpawnCursor * 1.37) % (Math.PI * 2);
    const offsetDist = ringTier > 0 ? 1.35 * (ringTier % 3) : 0;
    const clampedX = Math.max(
      -FIELD_HALF_SIZE + 2,
      Math.min(FIELD_HALF_SIZE - 2, Math.round((farSlot.x + Math.cos(offsetAngle) * offsetDist) * 100) / 100),
    );
    const clampedZ = Math.max(
      -FIELD_HALF_SIZE + 2,
      Math.min(FIELD_HALF_SIZE - 2, Math.round((farSlot.z + Math.sin(offsetAngle) * offsetDist) * 100) / 100),
    );
    return {
      x: clampedX,
      z: clampedZ,
      yaw: farSlot.yaw,
      spawnNearPal: false,
      invulnerableUntil: now + 3800,
    };
  }

  if (!recentBatchSessionIds.includes(sessionId)) {
    recentBatchSessionIds.push(sessionId);
  }

  // Also pull the first player of this simultaneous batch near PAL if they just joined moments ago
  recentBatchSessionIds.forEach((sid, idx) => {
    const existing = livePlayers.get(sid);
    if (existing && sid !== sessionId && existing.participantStatus === 'in_game') {
      const nearSlot = getNearPalSpawnSlot(idx);
      existing.x = nearSlot.x;
      existing.z = nearSlot.z;
      existing.yaw = nearSlot.yaw;
      existing.invulnerableUntil = now + 5500;
      lastPlayerTransform.set(sid, {
        x: nearSlot.x,
        z: nearSlot.z,
        yaw: nearSlot.yaw,
      });
    }
  });

  const mySlotIdx = Math.max(0, recentBatchSessionIds.indexOf(sessionId));
  const nearSlot = getNearPalSpawnSlot(mySlotIdx);
  return {
    x: nearSlot.x,
    z: nearSlot.z,
    yaw: nearSlot.yaw,
    spawnNearPal: true,
    invulnerableUntil: now + 5500,
  };
}

function spawnOrUpdateLivePlayer(
  session: StoredSession,
  existing?: RemotePlayerState,
  forceFarRespawn = false,
): { player: RemotePlayerState; spawnNearPal: boolean } {
  ensureBotSeeker();

  let spawnX = existing?.x ?? 0;
  let spawnZ = existing?.z ?? 28;
  let spawnYaw = existing?.yaw ?? Math.PI;
  let spawnNearPal = false;
  let invulnerableUntil = existing?.invulnerableUntil ?? Date.now() + 3500;

  if (!existing || forceFarRespawn) {
    if (forceFarRespawn) {
      const farSlot = FAR_FROM_PAL_SPAWNS[farSpawnCursor % FAR_FROM_PAL_SPAWNS.length];
      farSpawnCursor += 1;
      spawnX = farSlot.x;
      spawnZ = farSlot.z;
      spawnYaw = farSlot.yaw;
      spawnNearPal = false;
      invulnerableUntil = Date.now() + 3800;
    } else {
      const saved = lastPlayerTransform.get(session.sessionId);
      if (saved) {
        spawnX = saved.x;
        spawnZ = saved.z;
        spawnYaw = saved.yaw;
      } else {
        const computed = computeJoinSpawnPosition(session.sessionId);
        spawnX = computed.x;
        spawnZ = computed.z;
        spawnYaw = computed.yaw;
        spawnNearPal = computed.spawnNearPal;
        invulnerableUntil = computed.invulnerableUntil;
      }
    }
  }

  const hasPendingQuiz =
    session.pendingQuizReason !== null &&
    session.pendingQuestionIds.length > 0 &&
    session.pendingAnsweredCount < session.pendingQuestionIds.length;

  const participantStatus: ParticipantStatus =
    forceFarRespawn
      ? 'in_game'
      : hasPendingQuiz
        ? 'spectating'
        : existing?.participantStatus ?? 'in_game';

  const player: RemotePlayerState = {
    sessionId: session.sessionId,
    studentName: session.studentName,
    className: session.className,
    avatar: session.avatar,
    role: 'hider',
    participantStatus,
    x: spawnX,
    y: 0,
    z: spawnZ,
    yaw: spawnYaw,
    speed: 0,
    isHiding: participantStatus === 'in_game' && !forceFarRespawn ? (existing?.isHiding ?? false) : false,
    hidingSpotId:
      participantStatus === 'in_game' && !forceFarRespawn ? (existing?.hidingSpotId ?? null) : null,
    hidingSpotLabel:
      participantStatus === 'in_game' && !forceFarRespawn
        ? (existing?.hidingSpotLabel ?? null)
        : null,
    isCaught:
      participantStatus === 'spectating'
        ? session.pendingQuizReason === 'caught_penalty' || (existing?.isCaught ?? false)
        : false,
    hasEscapedPal:
      participantStatus === 'spectating'
        ? session.pendingQuizReason === 'pal_bonus' || (existing?.hasEscapedPal ?? false)
        : false,
    isAnswering: hasPendingQuiz,
    invulnerableUntil,
    score: session.score,
    gamePoints: session.gamePoints,
    foundCount: session.foundCount,
    palCount: session.palCount,
    status: session.status,
  };

  livePlayers.set(session.sessionId, player);
  lastPlayerTransform.set(session.sessionId, {
    x: player.x,
    z: player.z,
    yaw: player.yaw,
  });

  syncRoundCountsAndShuffle(false);
  playersDirty = true;
  broadcastRoundSnapshot();
  broadcastPlayersSnapshot();

  return { player, spawnNearPal };
}

function requireTeacherAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const token =
    header && header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : undefined;
  if (!verifyTeacherToken(token)) {
    res.status(401).json({ error: 'Sesi guru tidak valid atau telah berakhir.' });
    return;
  }
  next();
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function verifyStudentSession(req: Request): StoredSession | null {
  const session = sessions.get(req.params.id);
  const token = String(req.headers['x-session-token'] ?? '');
  if (!session || !token) return null;
  if (!timingSafeCompareHex(sha256Hex(token), session.sessionTokenHash)) {
    return null;
  }
  return session;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      questions: QUESTION_BANK.length,
      onlinePlayers: getRealOnlinePlayers().length,
      roundPhase: roundState.phase,
      settings: teacherSettings,
    });
  });

  app.get('/api/settings', (_req, res) => {
    res.json({ settings: teacherSettings });
  });

  app.get('/api/world/state', (_req, res) => {
    ensureBotSeeker();
    res.json({
      doors: worldDoors,
      players: Array.from(livePlayers.values()),
      round: { ...roundState },
      settings: teacherSettings,
    });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({
      leaderboard: getSortedLeaderboard(),
      totalQuestions: QUESTION_BANK.length,
      updatedAt: new Date().toISOString(),
    });
  });

  // Start student session -> immediately enters the 3D village (far from PAL, or near PAL if joining simultaneously)
  app.post('/api/sessions/start', (req, res) => {
    const studentName = sanitizeName(req.body?.studentName);
    const className = sanitizeClassName(req.body?.className);
    const avatar = sanitizeAvatar(req.body?.avatar);

    if (studentName.length < 2) {
      res.status(400).json({ error: 'Asmana Sampeyan minimal 2 huruf.' });
      return;
    }
    if (className.length < 1) {
      res.status(400).json({ error: 'Pilih kelasmu terlebih dahulu (misal: 4A).' });
      return;
    }

    // Enforce 50-player capacity on the single shared server room ( gracefully pruning oldest idle if full )
    const onlineReals = getRealOnlinePlayers();
    if (onlineReals.length >= MAX_SERVER_PLAYERS) {
      const spectatingOrOldest =
        onlineReals.find((p) => p.participantStatus === 'spectating') ?? onlineReals[0];
      if (spectatingOrOldest) {
        livePlayers.delete(spectatingOrOldest.sessionId);
      }
    }

    const sessionId = crypto.randomUUID();
    const sessionToken = crypto.randomBytes(24).toString('hex');
    const now = new Date().toISOString();

    const record: StoredSession = {
      sessionId,
      sessionTokenHash: sha256Hex(sessionToken),
      studentName,
      className,
      avatar,
      startedAt: now,
      updatedAt: now,
      finishedAt: null,
      status: 'playing',
      pendingQuizReason: null,
      pendingQuestionIds: [],
      pendingAnsweredCount: 0,
      answeredIds: [],
      correctCount: 0,
      score: 0,
      gamePoints: 0,
      foundCount: 0,
      palCount: 0,
      streak: 0,
      maxStreak: 0,
      answers: [],
    };

    sessions.set(sessionId, record);

    const { player: livePlayer, spawnNearPal } = spawnOrUpdateLivePlayer(record);
    scheduleSaveStore();
    broadcastState();

    res.status(201).json({
      sessionId,
      sessionToken,
      studentName: record.studentName,
      className: record.className,
      avatar: record.avatar,
      totalQuestions: QUESTION_BANK.length,
      participantStatus: livePlayer.participantStatus,
      spawnX: livePlayer.x,
      spawnZ: livePlayer.z,
      spawnYaw: livePlayer.yaw,
      spawnNearPal,
      answeredIds: record.answeredIds,
      doors: worldDoors,
      players: Array.from(livePlayers.values()),
      round: { ...roundState },
      settings: teacherSettings,
    });
  });

  app.post('/api/sessions/:id/resume', (req, res) => {
    const session = verifyStudentSession(req);
    if (!session) {
      res.status(401).json({ error: 'Sesi murid tidak ditemukan atau sudah berakhir.' });
      return;
    }

    let livePlayer = livePlayers.get(session.sessionId);
    let participantStatus: ParticipantStatus = 'in_game';
    if (session.status === 'playing') {
      const spawned = spawnOrUpdateLivePlayer(session, livePlayer);
      livePlayer = spawned.player;
      participantStatus = livePlayer.participantStatus;
    }

    const hasPendingQuiz =
      session.pendingQuizReason !== null &&
      session.pendingQuestionIds.length > 0 &&
      session.pendingAnsweredCount < session.pendingQuestionIds.length;

    const remainingPendingIds = hasPendingQuiz
      ? session.pendingQuestionIds.slice(session.pendingAnsweredCount)
      : [];
    const pendingQuestions: ClientQuestion[] = remainingPendingIds
      .map((qid, idx) => {
        const q = questionById.get(qid);
        return q
          ? toClientQuestion(q, session.pendingAnsweredCount + idx + 1, {
              quizReason: session.pendingQuizReason,
            })
          : null;
      })
      .filter((q): q is ClientQuestion => q !== null);

    res.json({
      sessionId: session.sessionId,
      studentName: session.studentName,
      className: session.className,
      avatar: session.avatar,
      totalQuestions: QUESTION_BANK.length,
      participantStatus,
      pendingQuizReason: hasPendingQuiz ? session.pendingQuizReason : null,
      pendingQuestions,
      answeredIds: session.answeredIds,
      answeredCount: session.answeredIds.length,
      correctCount: session.correctCount,
      score: session.score,
      gamePoints: session.gamePoints,
      foundCount: session.foundCount,
      palCount: session.palCount,
      streak: session.streak,
      maxStreak: session.maxStreak,
      status: session.status,
      spawnX: livePlayer?.x ?? FAR_FROM_PAL_SPAWNS[0].x,
      spawnZ: livePlayer?.z ?? FAR_FROM_PAL_SPAWNS[0].z,
      spawnYaw: livePlayer?.yaw ?? FAR_FROM_PAL_SPAWNS[0].yaw,
      doors: worldDoors,
      players: Array.from(livePlayers.values()),
      round: { ...roundState },
      settings: teacherSettings,
    });
  });

  /**
   * Submit 3-Question Quiz Answer (Caught Mandatory Quiz or PAL Bonus Quiz):
   * - Correct answer: +5 points (`QUIZ_CORRECT_POINTS = 5`)
   * - Wrong answer: -2 points (`QUIZ_WRONG_PENALTY = -2`)
   * - Immediately persisted and broadcast in real time to all devices, Leaderboard & Teacher Dashboard.
   */
  app.post('/api/sessions/:id/answer', (req, res) => {
    const session = verifyStudentSession(req);
    if (!session) {
      res.status(401).json({ error: 'Sesi murid tidak valid.' });
      return;
    }

    const questionId = typeof req.body?.questionId === 'string' ? req.body.questionId : '';
    const selectedOptionId =
      typeof req.body?.selectedOptionId === 'string' ? req.body.selectedOptionId : '';
    const responseTimeMs = Math.min(
      180000,
      Math.max(200, Math.round(Number(req.body?.responseTimeMs) || 0)),
    );

    const question = questionById.get(questionId);
    if (!question) {
      res.status(400).json({ error: 'Soal tidak valid.' });
      return;
    }

    const selectedOpt = question.options.find((o) => o.id === selectedOptionId);
    const correctOpt = question.options.find((o) => o.id === question.correctOptionId);
    if (!selectedOpt || !correctOpt) {
      res.status(400).json({ error: 'Pilihan jawaban tidak valid.' });
      return;
    }

    const isCorrect = selectedOptionId === question.correctOptionId;
    const now = new Date().toISOString();

    const alreadyAnsweredBefore = session.answeredIds.includes(questionId);
    const activeQuizReason: QuizTriggerReason =
      session.pendingQuizReason === 'pal_bonus' || req.body?.quizReason === 'pal_bonus'
        ? 'pal_bonus'
        : 'caught_penalty';
    const correctPointsForMode =
      activeQuizReason === 'pal_bonus' ? PAL_BONUS_CORRECT_POINTS : QUIZ_CORRECT_POINTS;
    let pointsAwarded = 0;

    if (isCorrect) {
      if (!alreadyAnsweredBefore) {
        session.correctCount += 1;
      }
      session.streak += 1;
      if (session.streak > session.maxStreak) {
        session.maxStreak = session.streak;
      }
      pointsAwarded = correctPointsForMode; // +7 points for PAL bonus, +5 points for caught quiz
      session.gamePoints = Math.max(0, session.gamePoints + pointsAwarded);
    } else {
      session.streak = 0;
      pointsAwarded = QUIZ_WRONG_PENALTY; // -2 points
      session.gamePoints = Math.max(0, session.gamePoints + pointsAwarded);
    }

    if (!alreadyAnsweredBefore) {
      session.answeredIds.push(questionId);
    }

    session.score = Math.min(
      100,
      Math.round((session.correctCount / Math.max(1, session.answeredIds.length)) * 100),
    );
    session.updatedAt = now;

    session.answers.push({
      questionId: question.id,
      topic: question.topic,
      difficulty: question.difficulty,
      prompt: question.prompt,
      selectedText: selectedOpt.text,
      correctText: correctOpt.text,
      isCorrect,
      responseTimeMs,
      answeredAt: now,
    });

    let quizCompleted = false;
    if (session.pendingQuestionIds.length > 0) {
      session.pendingAnsweredCount += 1;
      if (session.pendingAnsweredCount >= session.pendingQuestionIds.length) {
        quizCompleted = true;
        session.pendingQuizReason = null;
        session.pendingQuestionIds = [];
        session.pendingAnsweredCount = 0;
      }
    } else {
      quizCompleted = true;
    }

    const live = livePlayers.get(session.sessionId);
    if (live) {
      live.score = session.score;
      live.gamePoints = session.gamePoints;
      live.isAnswering = !quizCompleted;
      playersDirty = true;
    }

    scheduleSaveStore();
    broadcastState();
    broadcastPlayersSnapshot();
    broadcastRoundSnapshot();

    res.json({
      questionId,
      isCorrect,
      correctOptionId: question.correctOptionId,
      correctOptionText: correctOpt.text,
      explanation: question.explanation,
      difficulty: question.difficulty,
      answeredCount: session.answeredIds.length,
      correctCount: session.correctCount,
      score: session.score,
      gamePoints: session.gamePoints,
      pointsAwarded,
      streak: session.streak,
      maxStreak: session.maxStreak,
      status: session.status,
      rank: getStudentRank(session.sessionId),
      quizCompleted,
      participantStatus: live?.participantStatus ?? 'spectating',
      spawnX: live?.x,
      spawnZ: live?.z,
      spawnYaw: live?.yaw,
    });
  });

  // Respawn player from Standby Mode View back into active play far from Pohon PAL
  app.post('/api/sessions/:id/respawn', (req, res) => {
    const session = verifyStudentSession(req);
    if (!session) {
      res.status(401).json({ error: 'Sesi murid tidak valid.' });
      return;
    }
    session.pendingQuizReason = null;
    session.pendingQuestionIds = [];
    session.pendingAnsweredCount = 0;
    const existing = livePlayers.get(session.sessionId);
    const { player } = spawnOrUpdateLivePlayer(session, existing, true);
    roundState.caughtSessionIds = roundState.caughtSessionIds.filter(
      (id) => id !== session.sessionId,
    );
    roundState.palSessionIds = roundState.palSessionIds.filter(
      (id) => id !== session.sessionId,
    );
    scheduleSaveStore();
    broadcastRoundSnapshot();
    broadcastPlayersSnapshot();
    broadcastState();

    res.json({
      ok: true,
      participantStatus: player.participantStatus,
      spawnX: player.x,
      spawnZ: player.z,
      spawnYaw: player.yaw,
      players: Array.from(livePlayers.values()),
      round: { ...roundState },
    });
  });

  app.post('/api/sessions/:id/finish', (req, res) => {
    const session = verifyStudentSession(req);
    if (!session) {
      res.status(401).json({ error: 'Sesi murid tidak valid.' });
      return;
    }
    session.status = 'finished';
    session.finishedAt = session.finishedAt ?? new Date().toISOString();
    session.updatedAt = new Date().toISOString();
    livePlayers.delete(session.sessionId);
    syncRoundCountsAndShuffle(false);
    scheduleSaveStore();
    broadcastState();
    broadcastPlayersSnapshot();
    broadcastRoundSnapshot();
    res.json({
      ok: true,
      score: session.score,
      gamePoints: session.gamePoints,
      correctCount: session.correctCount,
      answeredCount: session.answeredIds.length,
      rank: getStudentRank(session.sessionId),
    });
  });

  // === Teacher Dashboard API ===
  app.post('/api/teacher/login', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!verifyTeacherPasscode(passcode)) {
      res.status(401).json({ error: 'Kode akses guru tidak sesuai.' });
      return;
    }

    resetLoginRateLimit(ip);
    const token = createTeacherToken();
    res.json({ token, dashboard: buildTeacherDashboard() });
  });

  app.get('/api/teacher/dashboard', requireTeacherAuth, (_req, res) => {
    res.json(buildTeacherDashboard());
  });

  app.patch('/api/teacher/settings', requireTeacherAuth, (req, res) => {
    const nextFeedback =
      typeof req.body?.showExplanationFeedback === 'boolean'
        ? req.body.showExplanationFeedback
        : teacherSettings.showExplanationFeedback;
    const nextDifficulty: BotDifficulty =
      req.body?.botDifficulty === 'hard'
        ? 'hard'
        : req.body?.botDifficulty === 'medium'
          ? 'medium'
          : teacherSettings.botDifficulty;

    teacherSettings = {
      showExplanationFeedback: nextFeedback,
      botDifficulty: nextDifficulty,
    };

    ensureBotSeeker();
    roundState.botDifficulty = teacherSettings.botDifficulty;
    roundState.lastEventText = `Penjaga aktif: ${roundState.seekerName} (Level ${
      teacherSettings.botDifficulty === 'hard' ? 'Sulit' : 'Sedang'
    }).`;

    scheduleSaveStore();
    broadcastRaw(
      JSON.stringify({
        type: 'settings:update',
        settings: teacherSettings,
      }),
    );
    broadcastRoundSnapshot();
    broadcastPlayersSnapshot();
    broadcastState();
    res.json({ settings: teacherSettings, dashboard: buildTeacherDashboard() });
  });

  // Teacher triggers "Kumpulkan Pemain Dekat PAL & Acak Nama" (simultaneous start near PAL!)
  app.post('/api/teacher/new-round', requireTeacherAuth, (_req, res) => {
    const realPlayers = getRealOnlinePlayers();
    roundState.roundNumber += 1;
    roundState.caughtSessionIds = [];
    roundState.palSessionIds = [];

    const now = Date.now();
    realPlayers.forEach((p, idx) => {
      const slot = getNearPalSpawnSlot(idx);
      p.participantStatus = 'in_game';
      p.role = 'hider';
      p.isCaught = false;
      p.hasEscapedPal = false;
      p.isAnswering = false;
      p.isHiding = false;
      p.hidingSpotId = null;
      p.hidingSpotLabel = null;
      p.x = slot.x;
      p.z = slot.z;
      p.yaw = slot.yaw;
      p.speed = 0;
      p.invulnerableUntil = now + 6000;
      lastPlayerTransform.set(p.sessionId, { x: p.x, z: p.z, yaw: p.yaw });
      const s = sessions.get(p.sessionId);
      if (s) {
        s.pendingQuizReason = null;
        s.pendingQuestionIds = [];
        s.pendingAnsweredCount = 0;
      }
    });

    const bot = ensureBotSeeker();
    bot.x = 0;
    bot.z = 2.8;
    bot.yaw = Math.PI;

    syncRoundCountsAndShuffle(true);
    roundState.lastEventText =
      realPlayers.length >= 1
        ? `${realPlayers.length} pemain berkumpul di dekat Pohon PAL! Urutan: ${roundState.shuffledPlayerNames.slice(0, 6).join(' · ')}`
        : `Pohon PAL dijaga oleh ${roundState.seekerName} (Level ${
            teacherSettings.botDifficulty === 'hard' ? 'Sulit' : 'Sedang'
          }).`;

    broadcastRoundSnapshot();
    broadcastPlayersSnapshot();
    broadcastState();
    res.json({ ok: true, round: { ...roundState }, dashboard: buildTeacherDashboard() });
  });

  app.delete('/api/teacher/sessions/:id', requireTeacherAuth, (req, res) => {
    const existed = sessions.delete(req.params.id);
    livePlayers.delete(req.params.id);
    lastPlayerTransform.delete(req.params.id);
    syncRoundCountsAndShuffle(false);
    if (existed) {
      scheduleSaveStore();
      broadcastState();
      broadcastPlayersSnapshot();
      broadcastRoundSnapshot();
    }
    res.json({ deleted: existed, dashboard: buildTeacherDashboard() });
  });

  app.post('/api/teacher/reset', requireTeacherAuth, (_req, res) => {
    for (const t of pendingFruitTimers) {
      clearTimeout(t);
    }
    pendingFruitTimers.clear();
    sessions.clear();
    livePlayers.clear();
    lastPlayerTransform.clear();
    ensureBotSeeker();
    roundState.roundNumber = 1;
    roundState.phase = 'seeking';
    roundState.caughtSessionIds = [];
    roundState.palSessionIds = [];
    roundState.shuffledPlayerNames = [];
    roundState.lastEventText = `Data permainan direset. Penjaga ${roundState.seekerName} siap menjaga Pohon PAL.`;
    syncRoundCountsAndShuffle(false);
    scheduleSaveStore();
    broadcastRoundSnapshot();
    broadcastState();
    broadcastPlayersSnapshot();
    res.json({ ok: true, dashboard: buildTeacherDashboard() });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket: TaggedWebSocket) => {
    socket.isAlive = true;
    socket.isTeacher = false;
    clients.add(socket);

    socket.on('pong', () => {
      socket.isAlive = true;
    });

    ensureBotSeeker();

    socket.send(
      JSON.stringify({
        type: 'leaderboard:snapshot',
        leaderboard: getSortedLeaderboard(),
        updatedAt: new Date().toISOString(),
      }),
    );
    socket.send(
      JSON.stringify({
        type: 'world:snapshot',
        doors: worldDoors,
        players: Array.from(livePlayers.values()),
        round: { ...roundState },
        settings: teacherSettings,
      }),
    );

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as {
          type?: string;
          token?: string;
          sessionId?: string;
          sessionToken?: string;
          x?: number;
          y?: number;
          z?: number;
          yaw?: number;
          speed?: number;
          doorId?: string;
          isHiding?: boolean;
          hidingSpotId?: string | null;
          hidingSpotLabel?: string | null;
          targetSessionId?: string;
          dirX?: number;
          dirZ?: number;
          fruitKind?: FruitKind;
        };

        if (msg.type === 'auth:teacher' && verifyTeacherToken(msg.token)) {
          socket.isTeacher = true;
          socket.send(
            JSON.stringify({
              type: 'teacher:snapshot',
              dashboard: buildTeacherDashboard(),
            }),
          );
          return;
        }

        if (msg.type === 'player:leave') {
          if (socket.sessionId && livePlayers.has(socket.sessionId)) {
            livePlayers.delete(socket.sessionId);
            syncRoundCountsAndShuffle(false);
            broadcastPlayersSnapshot();
            broadcastRoundSnapshot();
          }
          socket.sessionId = undefined;
          return;
        }

        if (
          msg.type === 'player:join' &&
          typeof msg.sessionId === 'string' &&
          typeof msg.sessionToken === 'string'
        ) {
          const s = sessions.get(msg.sessionId);
          if (
            s &&
            timingSafeCompareHex(sha256Hex(msg.sessionToken), s.sessionTokenHash)
          ) {
            socket.sessionId = s.sessionId;
            if (s.status === 'playing') {
              const existing = livePlayers.get(s.sessionId);
              if (!existing) {
                spawnOrUpdateLivePlayer(s);
              } else {
                syncRoundCountsAndShuffle(false);
                broadcastRoundSnapshot();
                broadcastPlayersSnapshot();
              }
            }
          }
          return;
        }

        if (msg.type === 'player:respawn' && socket.sessionId) {
          const s = sessions.get(socket.sessionId);
          if (!s || s.status !== 'playing') return;
          s.pendingQuizReason = null;
          s.pendingQuestionIds = [];
          s.pendingAnsweredCount = 0;
          const existing = livePlayers.get(s.sessionId);
          spawnOrUpdateLivePlayer(s, existing, true);
          roundState.caughtSessionIds = roundState.caughtSessionIds.filter(
            (id) => id !== s.sessionId,
          );
          roundState.palSessionIds = roundState.palSessionIds.filter(
            (id) => id !== s.sessionId,
          );
          scheduleSaveStore();
          broadcastRoundSnapshot();
          broadcastPlayersSnapshot();
          broadcastState();
          return;
        }

        if (msg.type === 'player:move' && socket.sessionId) {
          const player = livePlayers.get(socket.sessionId);
          if (!player || player.participantStatus !== 'in_game') return;

          const nx = Number(msg.x);
          const nz = Number(msg.z);
          const nyaw = Number(msg.yaw);
          const nspeed = Number(msg.speed);
          if (!Number.isFinite(nx) || !Number.isFinite(nz)) return;

          const clampedX = Math.max(-FIELD_HALF_SIZE, Math.min(FIELD_HALF_SIZE, nx));
          const clampedZ = Math.max(-FIELD_HALF_SIZE, Math.min(FIELD_HALF_SIZE, nz));
          player.x = Math.round(clampedX * 100) / 100;
          player.z = Math.round(clampedZ * 100) / 100;
          if (Number.isFinite(Number(msg.y))) {
            player.y = Math.max(0, Math.min(2.5, Math.round(Number(msg.y) * 100) / 100));
          }
          if (Number.isFinite(nyaw)) player.yaw = Math.round(nyaw * 1000) / 1000;
          if (Number.isFinite(nspeed)) {
            player.speed = Math.max(-8, Math.min(16, Math.round(nspeed * 100) / 100));
          }
          lastPlayerTransform.set(socket.sessionId, {
            x: player.x,
            z: player.z,
            yaw: player.yaw,
          });
          playersDirty = true;
          return;
        }

        if (
          msg.type === 'door:toggle' &&
          socket.sessionId &&
          typeof msg.doorId === 'string'
        ) {
          const player = livePlayers.get(socket.sessionId);
          if (!player || player.participantStatus !== 'in_game') return;
          const door = worldDoors.find((d) => d.id === msg.doorId);
          if (!door) return;
          if (Math.hypot(door.x - player.x, door.z - player.z) > 5.2) return;

          door.isOpen = !door.isOpen;
          broadcastDoorsSnapshot();
          return;
        }

        if (msg.type === 'player:hide' && socket.sessionId) {
          const player = livePlayers.get(socket.sessionId);
          if (
            !player ||
            player.participantStatus !== 'in_game' ||
            player.role !== 'hider' ||
            player.isCaught ||
            player.hasEscapedPal
          ) {
            return;
          }
          const nextHide = Boolean(msg.isHiding);
          if (nextHide && typeof msg.hidingSpotId === 'string') {
            const spot = HIDING_SPOTS.find((s) => s.id === msg.hidingSpotId);
            if (!spot) return;
            if (Math.hypot(spot.x - player.x, spot.z - player.z) > spot.radius + 2.8) {
              return;
            }
            player.isHiding = true;
            player.hidingSpotId = spot.id;
            player.hidingSpotLabel = spot.label;
            player.x = spot.x;
            player.z = spot.z;
            player.speed = 0;
          } else {
            player.isHiding = false;
            player.hidingSpotId = null;
            player.hidingSpotLabel = null;
          }
          playersDirty = true;
          broadcastPlayersSnapshot();
          return;
        }

        // Hider touches central Pohon PAL -> +30 points & 3 Bonus Questions!
        if (msg.type === 'player:pal' && socket.sessionId) {
          const player = livePlayers.get(socket.sessionId);
          if (player) {
            triggerPalEscape(player);
          }
          return;
        }
      } catch {
        // Ignore malformed frame
      }
    });

    const handleDisconnect = () => {
      clients.delete(socket);
      const sid = socket.sessionId;
      if (sid && livePlayers.has(sid)) {
        let stillConnected = false;
        for (const other of clients) {
          if (other.readyState === WebSocket.OPEN && other.sessionId === sid) {
            stillConnected = true;
            break;
          }
        }
        if (!stillConnected) {
          livePlayers.delete(sid);
          syncRoundCountsAndShuffle(false);
          broadcastPlayersSnapshot();
          broadcastRoundSnapshot();
        }
      }
    };

    socket.on('close', handleDisconnect);
    socket.on('error', handleDisconnect);
  });

  const positionBroadcastTimer = setInterval(() => {
    if (!playersDirty) return;
    playersDirty = false;
    broadcastPlayersSnapshot();
  }, 66);

  const heartbeat = setInterval(() => {
    for (const ws of clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        clients.delete(ws);
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(positionBroadcastTimer);
    clearInterval(heartbeat);
    if (botMoveTimer) clearInterval(botMoveTimer);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`rem èrreman (bherka' tor ngèteg pa sèlè') 3D server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
