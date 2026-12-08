import { QUESTION_BANK, type ServerQuestion } from '../../server/questionBank';
import {
  AVATAR_PRESETS,
  HIDER_PAL_POINTS,
  MAX_SERVER_PLAYERS,
  PAL_BONUS_CORRECT_POINTS,
  QUIZ_BATCH_COUNT,
  QUIZ_CORRECT_POINTS,
  QUIZ_WRONG_PENALTY,
  SEEKER_CATCH_POINTS,
  type AvatarConfig,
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
  type ResumeSessionResponse,
  type RoundStateSnapshot,
  type StartSessionResponse,
  type StudentAnswerLog,
  type SubmitAnswerRequest,
  type SubmitAnswerResponse,
  type TeacherDashboardPayload,
  type TeacherSettings,
  type TeacherStudentRecord,
  type WorldDoorState,
} from '../shared/types';
import {
  FAR_FROM_PAL_SPAWNS,
  FIELD_HALF_SIZE,
  HIDING_SPOTS,
  INITIAL_DOORS,
  WORLD_COLLIDERS,
  getNearPalSpawnSlot,
  resolveCircleWorldCollision,
} from '../shared/worldLayout';
import type { FruitHitEvent, PlayerPalEvent, RealtimeListeners } from './realtimeClient';

const STORAGE_KEY = 'rem_erreman_static_store_v1';
const TEACHER_PIN_HASH_KEY = 'rem_erreman_static_teacher_pin_hash_v1';
const BOT_SEEKER_ID = 'bot-seeker';
const OPTION_LABELS: readonly ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
const FRUIT_KINDS: readonly FruitKind[] = ['mangga', 'salak', 'jeruk', 'jambu'];
const FRUIT_MAX_RANGE = 16.5;
const PAL_TREE_DISTANCE = 5.2;
const SIMULTANEOUS_JOIN_WINDOW_MS = 6500;

interface LocalStoredSession {
  sessionId: string;
  sessionToken: string;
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

interface PersistedStaticData {
  sessions: LocalStoredSession[];
  settings: TeacherSettings;
}

const BOT_PATROL_WAYPOINTS: ReadonlyArray<{ x: number; z: number }> = [
  { x: 0, z: 3.2 },
  { x: -12.0, z: 10.5 },
  { x: -16.5, z: 7.5 },
  { x: -13.5, z: -4.5 },
  { x: -24.5, z: -3.2 },
  { x: -28.0, z: -5.0 },
  { x: -2.8, z: -2.2 },
  { x: -2.5, z: -20.5 },
  { x: -4.2, z: -25.2 },
  { x: 5.8, z: -27.8 },
  { x: 2.8, z: -2.5 },
  { x: 23.5, z: -2.5 },
  { x: 28.5, z: -1.8 },
  { x: 0, z: 3.4 },
  { x: 14.5, z: 11.5 },
  { x: 20.5, z: 20.5 },
  { x: 1.5, z: 27.5 },
  { x: -15.5, z: 24.5 },
];

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `loc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

async function sha256Text(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function getSeekerPersona(difficulty: BotDifficulty): 'Zaura' | 'Keenan' {
  return difficulty === 'hard' ? 'Keenan' : 'Zaura';
}

function getSeekerAvatar(persona: 'Zaura' | 'Keenan'): AvatarConfig {
  if (persona === 'Zaura') {
    const marlena = AVATAR_PRESETS.find((p) => p.id === 'marlena') ?? AVATAR_PRESETS[1];
    return {
      ...marlena.defaultConfig,
      gender: 'female',
      outfitId: 'kebaya_marlena',
      headgearId: 'konde_melati',
      faceId: 'ceria',
    };
  }
  const sakera = AVATAR_PRESETS[0];
  return {
    ...sakera.defaultConfig,
    gender: 'male',
    outfitId: 'pesaan_sakera',
    headgearId: 'odheng_madura',
    faceId: 'semangat',
  };
}

export function hasLocalTeacherPin(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.localStorage.getItem(TEACHER_PIN_HASH_KEY));
  } catch {
    return false;
  }
}

class StaticFallbackEngine {
  private sessions = new Map<string, LocalStoredSession>();
  private settings: TeacherSettings = {
    showExplanationFeedback: true,
    botDifficulty: 'medium',
  };
  private doors: WorldDoorState[] = INITIAL_DOORS.map((d) => ({
    id: d.id,
    label: d.label,
    houseId: d.houseId,
    x: d.x,
    z: d.z,
    isOpen: false,
  }));
  private players = new Map<string, RemotePlayerState>();
  private listeners = new Set<RealtimeListeners>();
  private questionById = new Map<string, ServerQuestion>(
    QUESTION_BANK.map((q) => [q.id, q]),
  );
  private roundState: RoundStateSnapshot = {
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
    lastEventText:
      'Penjaga Zaura (Level Sedang) menjaga Pohon PAL & berkeliling desa! Sentuh Pohon PAL (+30 poin & 3 soal bonus)!',
  };

  private activeSessionId: string | null = null;
  private botTimer: number | null = null;
  private broadcastTimer: number | null = null;
  private playersDirty = false;
  private botWaypointIndex = 0;
  private botInspectSpotId: string | null = null;
  private botInspectUntil = 0;
  private lastBotThrowAt = 0;
  private farSpawnCursor = 0;
  private lastJoinTimestampMs = 0;
  private recentBatchSessionIds: string[] = [];
  private loaded = false;
  private localTeacherToken: string | null = null;
  private hostActive = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedStaticData>;
        if (Array.isArray(parsed.sessions)) {
          for (const s of parsed.sessions) {
            if (s && typeof s.sessionId === 'string') {
              this.sessions.set(s.sessionId, s);
            }
          }
        }
        if (parsed.settings) {
          this.settings = {
            showExplanationFeedback:
              typeof parsed.settings.showExplanationFeedback === 'boolean'
                ? parsed.settings.showExplanationFeedback
                : true,
            botDifficulty: parsed.settings.botDifficulty === 'hard' ? 'hard' : 'medium',
          };
        }
      }
    } catch {
      // Ignore storage errors
    }
    this.ensureBotSeeker();
  }

  private persist(): void {
    try {
      const payload: PersistedStaticData = {
        sessions: Array.from(this.sessions.values()),
        settings: this.settings,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }

  public setHostActive(active: boolean): void {
    this.ensureLoaded();
    this.hostActive = active;
    if (active) {
      this.startLoops();
    } else {
      this.stopLoopsIfIdle();
    }
  }

  public getTeacherDashboard(): TeacherDashboardPayload {
    this.ensureLoaded();
    return this.buildTeacherDashboard();
  }

  private ensureBotSeeker(): RemotePlayerState {
    const seekerName = getSeekerPersona(this.settings.botDifficulty);
    const seekerAvatar = getSeekerAvatar(seekerName);
    let bot = this.players.get(BOT_SEEKER_ID);
    if (!bot) {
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
      this.players.set(BOT_SEEKER_ID, bot);
    } else {
      bot.studentName = seekerName;
      bot.avatar = seekerAvatar;
    }
    this.roundState.seekerSessionId = BOT_SEEKER_ID;
    this.roundState.seekerName = seekerName;
    this.roundState.seekerGender = seekerAvatar.gender;
    this.roundState.botDifficulty = this.settings.botDifficulty;
    return bot;
  }

  private getOpenDoorSet(): Set<string> {
    const s = new Set<string>();
    for (const d of this.doors) {
      if (d.isOpen) s.add(d.id);
    }
    return s;
  }

  private isBlockedBySolidWall(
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

  private toClientQuestion(
    q: ServerQuestion,
    number: number,
    extra?: { caughtBy?: string; spotLabel?: string; quizReason?: QuizTriggerReason | null },
  ): ClientQuestion {
    const shuffledOptions = fisherYatesShuffle(q.options).map((opt, idx) => ({
      id: opt.id,
      label: OPTION_LABELS[idx],
      text: opt.text,
    }));
    const item: ClientQuestion = {
      id: q.id,
      number,
      topic: q.topic,
      difficulty: q.difficulty,
      basePoints:
        extra?.quizReason === 'pal_bonus' ? PAL_BONUS_CORRECT_POINTS : QUIZ_CORRECT_POINTS,
      prompt: q.prompt,
      options: shuffledOptions,
    };
    if (q.poemLines) item.poemLines = q.poemLines;
    if (q.highlightTerm) item.highlightTerm = q.highlightTerm;
    if (extra?.caughtBy) item.caughtBy = extra.caughtBy;
    if (extra?.spotLabel) item.spotLabel = extra.spotLabel;
    return item;
  }

  private pickRandomQuestions(
    count: number,
    excludeIds: readonly string[],
  ): ServerQuestion[] {
    const exclude = new Set(excludeIds);
    const shuffled = fisherYatesShuffle(QUESTION_BANK);
    const fresh = shuffled.filter((q) => !exclude.has(q.id));
    if (fresh.length >= count) return fresh.slice(0, count);
    return [...fresh, ...shuffled.filter((q) => exclude.has(q.id))].slice(0, count);
  }

  private getPendingQuestions(
    session: LocalStoredSession,
    extra?: { caughtBy?: string; spotLabel?: string },
  ): ClientQuestion[] {
    const remaining = session.pendingQuestionIds.slice(session.pendingAnsweredCount);
    return remaining
      .map((qid, idx) => {
        const q = this.questionById.get(qid);
        return q
          ? this.toClientQuestion(q, session.pendingAnsweredCount + idx + 1, {
              ...extra,
              quizReason: session.pendingQuizReason,
            })
          : null;
      })
      .filter((q): q is ClientQuestion => q !== null);
  }

  private toLeaderboardEntry(s: LocalStoredSession): LeaderboardEntry {
    const start = new Date(s.startedAt).getTime();
    const end = s.finishedAt
      ? new Date(s.finishedAt).getTime()
      : new Date(s.updatedAt).getTime();
    return {
      sessionId: s.sessionId,
      studentName: s.studentName,
      className: s.className,
      avatarPresetId: s.avatar?.presetId ?? 'sakera',
      score: s.score,
      gamePoints: s.gamePoints,
      correctCount: s.correctCount,
      answeredCount: s.answeredIds.length,
      totalQuestions: QUESTION_BANK.length,
      foundCount: s.foundCount,
      palCount: s.palCount,
      streak: s.streak,
      maxStreak: s.maxStreak,
      status: s.status,
      elapsedSeconds: Math.max(0, Math.round((end - start) / 1000)),
      updatedAt: s.updatedAt,
    };
  }

  private getSortedLeaderboard(): LeaderboardEntry[] {
    return Array.from(this.sessions.values())
      .map((s) => this.toLeaderboardEntry(s))
      .sort((a, b) => {
        if (b.gamePoints !== a.gamePoints) return b.gamePoints - a.gamePoints;
        if (b.score !== a.score) return b.score - a.score;
        if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
        return a.elapsedSeconds - b.elapsedSeconds;
      });
  }

  private getRank(sessionId: string): number {
    const board = this.getSortedLeaderboard();
    const idx = board.findIndex((e) => e.sessionId === sessionId);
    return idx >= 0 ? idx + 1 : board.length + 1;
  }

  private getRealOnlinePlayers(): RemotePlayerState[] {
    return Array.from(this.players.values()).filter((p) => !p.isNpc);
  }

  private syncRoundCounts(): void {
    this.ensureBotSeeker();
    const reals = this.getRealOnlinePlayers();
    this.roundState.activePlayerCount = reals.filter(
      (p) => p.participantStatus === 'in_game',
    ).length;
    this.roundState.spectatingPlayerCount = reals.filter(
      (p) => p.participantStatus === 'spectating',
    ).length;
    this.roundState.shuffledPlayerNames = reals.map((p) => p.studentName);
  }

  private emitPlayers(): void {
    const list = Array.from(this.players.values()).map((p) => ({ ...p }));
    this.listeners.forEach((l) => l.onWorldPlayers?.(list));
  }

  private emitDoors(): void {
    const list = this.doors.map((d) => ({ ...d }));
    this.listeners.forEach((l) => l.onDoorsUpdate?.(list));
  }

  private emitRound(): void {
    const snap = { ...this.roundState };
    this.listeners.forEach((l) => l.onRoundUpdate?.(snap));
  }

  private emitLeaderboardAndTeacher(): void {
    const board = this.getSortedLeaderboard();
    const now = new Date().toISOString();
    const dash = this.buildTeacherDashboard();
    this.listeners.forEach((l) => {
      l.onLeaderboard(board, now);
      if (this.localTeacherToken || this.hostActive) {
        l.onTeacherDashboard?.(dash);
      }
    });
  }

  private startLoops(): void {
    if (typeof window === 'undefined') return;
    if (this.botTimer === null) {
      this.botTimer = window.setInterval(() => this.tickBot(), 80);
    }
    if (this.broadcastTimer === null) {
      this.broadcastTimer = window.setInterval(() => {
        if (!this.playersDirty) return;
        this.playersDirty = false;
        this.emitPlayers();
      }, 66);
    }
  }

  private stopLoopsIfIdle(): void {
    if (this.listeners.size === 0 && !this.hostActive) {
      if (this.botTimer !== null) {
        window.clearInterval(this.botTimer);
        this.botTimer = null;
      }
      if (this.broadcastTimer !== null) {
        window.clearInterval(this.broadcastTimer);
        this.broadcastTimer = null;
      }
    }
  }

  private tickBot(): void {
    const bot = this.ensureBotSeeker();
    const now = Date.now();
    const dt = 0.08;
    const isHard = this.settings.botDifficulty === 'hard';
    const openDoors = this.getOpenDoorSet();

    // Open nearby closed doors for Bot patrol
    let doorOpened = false;
    for (const door of this.doors) {
      if (!door.isOpen && Math.hypot(door.x - bot.x, door.z - bot.z) < 3.4) {
        door.isOpen = true;
        openDoors.add(door.id);
        doorOpened = true;
      }
    }
    if (doorOpened) this.emitDoors();

    const activeHiders = Array.from(this.players.values()).filter(
      (p) =>
        !p.isNpc &&
        p.participantStatus === 'in_game' &&
        p.role === 'hider' &&
        !p.isCaught &&
        !p.hasEscapedPal,
    );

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
        this.playersDirty = true;
      }
      return;
    }

    const palGuardRadius = isHard ? 21.5 : 14.5;
    const openSightRadius = isHard ? 24.5 : 16.5;
    const hidingDetectRadius = isHard ? 8.8 : 5.2;
    const throwRange = isHard ? 14.5 : 11.2;
    const patrolSpeed = isHard ? 6.45 : 5.35;
    const chaseSpeed = isHard ? 7.45 : 6.05;

    let targetX = BOT_PATROL_WAYPOINTS[this.botWaypointIndex % BOT_PATROL_WAYPOINTS.length].x;
    let targetZ = BOT_PATROL_WAYPOINTS[this.botWaypointIndex % BOT_PATROL_WAYPOINTS.length].z;
    let lockedTarget: RemotePlayerState | null = null;

    // Priority 1: Guard Pohon PAL
    let minPalDist = Infinity;
    for (const h of activeHiders) {
      if (now < h.invulnerableUntil) continue;
      const dPal = Math.hypot(h.x, h.z);
      if (dPal <= palGuardRadius && dPal < minPalDist) {
        minPalDist = dPal;
        lockedTarget = h;
        targetX = h.x * 0.78;
        targetZ = h.z * 0.78;
      }
    }

    // Priority 2: Direct line of sight or close bush/house detection
    if (!lockedTarget) {
      let bestDist = Infinity;
      for (const h of activeHiders) {
        if (now < h.invulnerableUntil) continue;
        const dist = Math.hypot(h.x - bot.x, h.z - bot.z);
        const blocked = this.isBlockedBySolidWall(bot.x, bot.z, h.x, h.z, openDoors);
        const seenOpen = !h.isHiding && dist <= openSightRadius && !blocked;
        const seenHiding =
          h.isHiding && dist <= hidingDetectRadius && (!blocked || dist <= 4.2);
        if ((seenOpen || seenHiding) && dist < bestDist) {
          bestDist = dist;
          lockedTarget = h;
          targetX = h.x;
          targetZ = h.z;
        }
      }
    }

    // Priority 3: Inspect hiding spots
    if (!lockedTarget) {
      if (now > this.botInspectUntil || !this.botInspectSpotId) {
        const occupied = activeHiders
          .filter((h) => now >= h.invulnerableUntil && h.hidingSpotId)
          .map((h) => HIDING_SPOTS.find((s) => s.id === h.hidingSpotId) ?? null)
          .filter((s): s is NonNullable<typeof s> => Boolean(s));
        if (occupied.length > 0 && (isHard || Math.random() < 0.45)) {
          const spot = occupied[Math.floor(Math.random() * occupied.length)];
          this.botInspectSpotId = spot.id;
          this.botInspectUntil = now + (isHard ? 7500 : 5500);
        } else {
          const spot = HIDING_SPOTS[Math.floor(Math.random() * HIDING_SPOTS.length)];
          this.botInspectSpotId = spot.id;
          this.botInspectUntil = now + 4500;
        }
      }
      if (this.botInspectSpotId && (isHard || this.botWaypointIndex % 2 === 1)) {
        const spot = HIDING_SPOTS.find((s) => s.id === this.botInspectSpotId);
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
      this.botWaypointIndex = (this.botWaypointIndex + 1) % BOT_PATROL_WAYPOINTS.length;
      this.botInspectSpotId = null;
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
      if (Math.hypot(resolved.x - bot.x, resolved.z - bot.z) < step * 0.35) {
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
        resolved =
          Math.hypot(targetX - alt1.x, targetZ - alt1.z) <=
          Math.hypot(targetX - alt2.x, targetZ - alt2.z)
            ? alt1
            : alt2;
      }
      bot.x = Math.round(resolved.x * 100) / 100;
      bot.z = Math.round(resolved.z * 100) / 100;
      bot.yaw = Math.round(Math.atan2(dx, dz) * 1000) / 1000;
      bot.speed = moveSpeed;
      this.playersDirty = true;
    }

    // Throw fruit if target is in range & line of sight
    const cooldownMs = isHard ? 1250 : 1950;
    if (lockedTarget && now - this.lastBotThrowAt >= cooldownMs) {
      const dist = Math.hypot(lockedTarget.x - bot.x, lockedTarget.z - bot.z);
      if (
        dist <= Math.min(throwRange, FRUIT_MAX_RANGE) &&
        !this.isBlockedBySolidWall(bot.x, bot.z, lockedTarget.x, lockedTarget.z, openDoors)
      ) {
        this.lastBotThrowAt = now;
        const fruitKind = FRUIT_KINDS[Math.floor(Math.random() * FRUIT_KINDS.length)];
        const durationMs = Math.max(180, Math.min(540, Math.round((dist / 26) * 1000)));
        const projectile: FruitProjectileEvent = {
          id: randomId(),
          throwerId: bot.sessionId,
          throwerName: bot.studentName,
          fruitKind,
          startX: bot.x,
          startZ: bot.z,
          targetX: lockedTarget.x,
          targetZ: lockedTarget.z,
          hitTargetId: lockedTarget.sessionId,
          hitTargetName: lockedTarget.studentName,
          durationMs,
        };
        this.listeners.forEach((l) => l.onFruitThrown?.(projectile));

        const capturedId = lockedTarget.sessionId;
        window.setTimeout(() => {
          const liveTarget = this.players.get(capturedId);
          const liveBot = this.players.get(BOT_SEEKER_ID);
          if (!liveTarget || !liveBot) return;
          if (
            liveTarget.participantStatus !== 'in_game' ||
            liveTarget.isCaught ||
            liveTarget.hasEscapedPal ||
            Date.now() < liveTarget.invulnerableUntil
          ) {
            return;
          }
          const spotLabel = liveTarget.hidingSpotLabel || 'Lapangan Desa';
          liveTarget.isCaught = true;
          liveTarget.isHiding = false;
          liveTarget.hidingSpotId = null;
          liveTarget.hidingSpotLabel = null;
          liveTarget.speed = 0;
          liveTarget.participantStatus = 'spectating';
          liveBot.foundCount += 1;

          const sess = this.sessions.get(liveTarget.sessionId);
          let quizQuestions: ClientQuestion[] = [];
          if (sess) {
            const picked = this.pickRandomQuestions(QUIZ_BATCH_COUNT, sess.answeredIds);
            sess.pendingQuizReason = 'caught_penalty';
            sess.pendingQuestionIds = picked.map((q) => q.id);
            sess.pendingAnsweredCount = 0;
            sess.updatedAt = new Date().toISOString();
            quizQuestions = this.getPendingQuestions(sess, {
              caughtBy: liveBot.studentName,
              spotLabel,
            });
            this.persist();
          }

          this.syncRoundCounts();
          this.roundState.lastEventText = `${liveBot.studentName} menangkap ${liveTarget.studentName} dengan buah ${fruitKind} di ${spotLabel}!`;
          const evt: FruitHitEvent = {
            seekerId: liveBot.sessionId,
            seekerName: liveBot.studentName,
            targetId: liveTarget.sessionId,
            targetName: liveTarget.studentName,
            fruitKind,
            spotLabel,
            pointsAwarded: SEEKER_CATCH_POINTS,
            quizReason: 'caught_penalty',
            quizQuestions,
          };
          this.listeners.forEach((l) => l.onFruitHit?.(evt));
          this.emitRound();
          this.emitPlayers();
          this.emitLeaderboardAndTeacher();
        }, durationMs);
      }
    }
  }

  public subscribe(listener: RealtimeListeners): void {
    this.ensureLoaded();
    this.listeners.add(listener);
    this.startLoops();
    window.setTimeout(() => {
      listener.onConnectionChange?.(true);
      listener.onLeaderboard(this.getSortedLeaderboard(), new Date().toISOString());
      listener.onWorldSnapshot?.(
        this.doors.map((d) => ({ ...d })),
        Array.from(this.players.values()).map((p) => ({ ...p })),
        { ...this.roundState },
        { ...this.settings },
      );
    }, 0);
  }

  public unsubscribe(listener: RealtimeListeners): void {
    this.listeners.delete(listener);
    this.stopLoopsIfIdle();
  }

  public getLeaderboard() {
    this.ensureLoaded();
    return {
      leaderboard: this.getSortedLeaderboard(),
      totalQuestions: QUESTION_BANK.length,
      updatedAt: new Date().toISOString(),
    };
  }

  public getWorldState() {
    this.ensureLoaded();
    this.ensureBotSeeker();
    return {
      doors: this.doors.map((d) => ({ ...d })),
      players: Array.from(this.players.values()).map((p) => ({ ...p })),
      round: { ...this.roundState },
      settings: { ...this.settings },
    };
  }

  private computeJoinSpawn(sessionId: string): {
    x: number;
    z: number;
    yaw: number;
    spawnNearPal: boolean;
    invulnerableUntil: number;
  } {
    const now = Date.now();
    const isSimultaneous =
      now - this.lastJoinTimestampMs <= SIMULTANEOUS_JOIN_WINDOW_MS &&
      this.recentBatchSessionIds.length > 0;
    this.lastJoinTimestampMs = now;

    if (!isSimultaneous) {
      this.recentBatchSessionIds = [sessionId];
      const slot = FAR_FROM_PAL_SPAWNS[this.farSpawnCursor % FAR_FROM_PAL_SPAWNS.length];
      const tier = Math.floor(this.farSpawnCursor / FAR_FROM_PAL_SPAWNS.length);
      this.farSpawnCursor += 1;
      const offsetAngle = (this.farSpawnCursor * 1.37) % (Math.PI * 2);
      const offsetDist = tier > 0 ? 1.35 * (tier % 3) : 0;
      const x = Math.max(
        -FIELD_HALF_SIZE + 2,
        Math.min(
          FIELD_HALF_SIZE - 2,
          Math.round((slot.x + Math.cos(offsetAngle) * offsetDist) * 100) / 100,
        ),
      );
      const z = Math.max(
        -FIELD_HALF_SIZE + 2,
        Math.min(
          FIELD_HALF_SIZE - 2,
          Math.round((slot.z + Math.sin(offsetAngle) * offsetDist) * 100) / 100,
        ),
      );
      return {
        x,
        z,
        yaw: slot.yaw,
        spawnNearPal: false,
        invulnerableUntil: now + 3800,
      };
    }

    if (!this.recentBatchSessionIds.includes(sessionId)) {
      this.recentBatchSessionIds.push(sessionId);
    }

    this.recentBatchSessionIds.forEach((sid, idx) => {
      const existing = this.players.get(sid);
      if (existing && sid !== sessionId && existing.participantStatus === 'in_game') {
        const nearSlot = getNearPalSpawnSlot(idx);
        existing.x = nearSlot.x;
        existing.z = nearSlot.z;
        existing.yaw = nearSlot.yaw;
        existing.invulnerableUntil = now + 5500;
      }
    });

    const myIdx = Math.max(0, this.recentBatchSessionIds.indexOf(sessionId));
    const nearSlot = getNearPalSpawnSlot(myIdx);
    return {
      x: nearSlot.x,
      z: nearSlot.z,
      yaw: nearSlot.yaw,
      spawnNearPal: true,
      invulnerableUntil: now + 5500,
    };
  }

  public startSession(
    studentName: string,
    className: ClassRoom,
    avatar: AvatarConfig,
    isLocalSolo = true,
  ): StartSessionResponse {
    this.ensureLoaded();
    const cleanedName = studentName.trim().slice(0, 60);
    const cleanedClass = className.trim().slice(0, 16).toUpperCase();
    if (cleanedName.length < 2) {
      throw new Error('Asmana Sampeyan minimal 2 huruf.');
    }

    // Enforce 50-player cap cleanly
    const onlineReals = this.getRealOnlinePlayers();
    if (onlineReals.length >= MAX_SERVER_PLAYERS) {
      const toPrune =
        onlineReals.find((p) => p.participantStatus === 'spectating') ?? onlineReals[0];
      if (toPrune) this.players.delete(toPrune.sessionId);
    }

    const sessionId = randomId();
    const sessionToken = randomId();
    const now = new Date().toISOString();

    const record: LocalStoredSession = {
      sessionId,
      sessionToken,
      studentName: cleanedName,
      className: cleanedClass || '4',
      avatar: { ...avatar },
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
    this.sessions.set(sessionId, record);

    const spawn = this.computeJoinSpawn(sessionId);

    const live: RemotePlayerState = {
      sessionId,
      studentName: record.studentName,
      className: record.className,
      avatar: record.avatar,
      role: 'hider',
      participantStatus: 'in_game',
      x: spawn.x,
      y: 0,
      z: spawn.z,
      yaw: spawn.yaw,
      speed: 0,
      isHiding: false,
      hidingSpotId: null,
      hidingSpotLabel: null,
      isCaught: false,
      hasEscapedPal: false,
      isAnswering: false,
      invulnerableUntil: spawn.invulnerableUntil,
      score: 0,
      gamePoints: 0,
      foundCount: 0,
      palCount: 0,
      status: 'playing',
    };

    if (isLocalSolo) {
      this.activeSessionId = sessionId;
    }
    this.players.set(sessionId, live);
    this.syncRoundCounts();
    this.persist();
    this.emitRound();
    this.emitPlayers();
    this.emitLeaderboardAndTeacher();

    return {
      sessionId,
      sessionToken,
      studentName: record.studentName,
      className: record.className,
      avatar: record.avatar,
      totalQuestions: QUESTION_BANK.length,
      participantStatus: 'in_game',
      spawnX: live.x,
      spawnZ: live.z,
      spawnYaw: live.yaw,
      spawnNearPal: spawn.spawnNearPal,
      answeredIds: [],
      doors: this.doors.map((d) => ({ ...d })),
      players: Array.from(this.players.values()).map((p) => ({ ...p })),
      round: { ...this.roundState },
      settings: { ...this.settings },
    };
  }

  public resumeSession(sessionId: string, isLocalSolo = true): ResumeSessionResponse {
    this.ensureLoaded();
    const record = this.sessions.get(sessionId);
    if (!record) {
      throw new Error('Sesi lama sudah tidak tersedia.');
    }
    const slot = FAR_FROM_PAL_SPAWNS[0];
    let live = this.players.get(sessionId);
    const hasPending =
      record.pendingQuizReason !== null &&
      record.pendingQuestionIds.length > 0 &&
      record.pendingAnsweredCount < record.pendingQuestionIds.length;

    if (!live && record.status === 'playing') {
      live = {
        sessionId: record.sessionId,
        studentName: record.studentName,
        className: record.className,
        avatar: record.avatar,
        role: 'hider',
        participantStatus: hasPending ? 'spectating' : 'in_game',
        x: slot.x,
        y: 0,
        z: slot.z,
        yaw: slot.yaw,
        speed: 0,
        isHiding: false,
        hidingSpotId: null,
        hidingSpotLabel: null,
        isCaught: record.pendingQuizReason === 'caught_penalty',
        hasEscapedPal: record.pendingQuizReason === 'pal_bonus',
        isAnswering: hasPending,
        invulnerableUntil: Date.now() + 3500,
        score: record.score,
        gamePoints: record.gamePoints,
        foundCount: record.foundCount,
        palCount: record.palCount,
        status: record.status,
      };
      this.players.set(sessionId, live);
    }
    if (isLocalSolo) {
      this.activeSessionId = sessionId;
    }
    this.syncRoundCounts();
    this.emitPlayers();

    return {
      sessionId: record.sessionId,
      studentName: record.studentName,
      className: record.className,
      avatar: record.avatar,
      totalQuestions: QUESTION_BANK.length,
      participantStatus: live?.participantStatus ?? 'in_game',
      pendingQuizReason: hasPending ? record.pendingQuizReason : null,
      pendingQuestions: hasPending ? this.getPendingQuestions(record) : [],
      answeredIds: record.answeredIds,
      answeredCount: record.answeredIds.length,
      correctCount: record.correctCount,
      score: record.score,
      gamePoints: record.gamePoints,
      foundCount: record.foundCount,
      palCount: record.palCount,
      streak: record.streak,
      maxStreak: record.maxStreak,
      status: record.status,
      spawnX: live?.x ?? slot.x,
      spawnZ: live?.z ?? slot.z,
      spawnYaw: live?.yaw ?? slot.yaw,
      doors: this.doors.map((d) => ({ ...d })),
      players: Array.from(this.players.values()).map((p) => ({ ...p })),
      round: { ...this.roundState },
      settings: { ...this.settings },
    };
  }

  public submitAnswer(
    sessionId: string,
    payload: SubmitAnswerRequest,
  ): SubmitAnswerResponse {
    this.ensureLoaded();
    const session = this.sessions.get(sessionId);
    const question = this.questionById.get(payload.questionId);
    if (!session || !question) {
      throw new Error('Soal atau sesi tidak ditemukan.');
    }
    const selectedOpt = question.options.find((o) => o.id === payload.selectedOptionId);
    const correctOpt = question.options.find((o) => o.id === question.correctOptionId);
    if (!selectedOpt || !correctOpt) {
      throw new Error('Pilihan jawaban tidak valid.');
    }

    const isCorrect = payload.selectedOptionId === question.correctOptionId;
    const alreadyAnswered = session.answeredIds.includes(question.id);
    const activeReason: QuizTriggerReason =
      session.pendingQuizReason === 'pal_bonus' || payload.quizReason === 'pal_bonus'
        ? 'pal_bonus'
        : 'caught_penalty';
    const correctPts =
      activeReason === 'pal_bonus' ? PAL_BONUS_CORRECT_POINTS : QUIZ_CORRECT_POINTS;
    let pointsAwarded = 0;

    if (isCorrect) {
      if (!alreadyAnswered) session.correctCount += 1;
      session.streak += 1;
      if (session.streak > session.maxStreak) session.maxStreak = session.streak;
      pointsAwarded = correctPts;
      session.gamePoints = Math.max(0, session.gamePoints + pointsAwarded);
    } else {
      session.streak = 0;
      pointsAwarded = QUIZ_WRONG_PENALTY;
      session.gamePoints = Math.max(0, session.gamePoints + pointsAwarded);
    }

    if (!alreadyAnswered) session.answeredIds.push(question.id);
    session.score = Math.min(
      100,
      Math.round((session.correctCount / Math.max(1, session.answeredIds.length)) * 100),
    );
    const now = new Date().toISOString();
    session.updatedAt = now;
    session.answers.push({
      questionId: question.id,
      topic: question.topic,
      difficulty: question.difficulty,
      prompt: question.prompt,
      selectedText: selectedOpt.text,
      correctText: correctOpt.text,
      isCorrect,
      responseTimeMs: payload.responseTimeMs,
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

    const live = this.players.get(sessionId);
    if (live) {
      live.score = session.score;
      live.gamePoints = session.gamePoints;
      live.isAnswering = !quizCompleted;
    }

    this.persist();
    this.emitPlayers();
    this.emitLeaderboardAndTeacher();

    return {
      questionId: question.id,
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
      rank: this.getRank(sessionId),
      participantStatus: live?.participantStatus ?? 'spectating',
    };
  }

  public respawnSession(sessionId: string) {
    this.ensureLoaded();
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error('Sesi tidak ditemukan.');
    session.pendingQuizReason = null;
    session.pendingQuestionIds = [];
    session.pendingAnsweredCount = 0;

    const slot = FAR_FROM_PAL_SPAWNS[this.farSpawnCursor % FAR_FROM_PAL_SPAWNS.length];
    this.farSpawnCursor += 1;
    const live: RemotePlayerState = {
      sessionId: session.sessionId,
      studentName: session.studentName,
      className: session.className,
      avatar: session.avatar,
      role: 'hider',
      participantStatus: 'in_game',
      x: slot.x,
      y: 0,
      z: slot.z,
      yaw: slot.yaw,
      speed: 0,
      isHiding: false,
      hidingSpotId: null,
      hidingSpotLabel: null,
      isCaught: false,
      hasEscapedPal: false,
      isAnswering: false,
      invulnerableUntil: Date.now() + 3800,
      score: session.score,
      gamePoints: session.gamePoints,
      foundCount: session.foundCount,
      palCount: session.palCount,
      status: session.status,
    };
    this.players.set(sessionId, live);
    this.syncRoundCounts();
    this.persist();
    this.emitRound();
    this.emitPlayers();

    return {
      ok: true,
      participantStatus: 'in_game' as ParticipantStatus,
      spawnX: live.x,
      spawnZ: live.z,
      spawnYaw: live.yaw,
      players: Array.from(this.players.values()).map((p) => ({ ...p })),
      round: { ...this.roundState },
    };
  }

  public finishSession(sessionId: string) {
    this.ensureLoaded();
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error('Sesi tidak ditemukan.');
    session.status = 'finished';
    session.finishedAt = session.finishedAt ?? new Date().toISOString();
    session.updatedAt = new Date().toISOString();
    this.players.delete(sessionId);
    if (this.activeSessionId === sessionId) this.activeSessionId = null;
    this.syncRoundCounts();
    this.persist();
    this.emitPlayers();
    this.emitRound();
    this.emitLeaderboardAndTeacher();

    return {
      ok: true,
      score: session.score,
      gamePoints: session.gamePoints,
      correctCount: session.correctCount,
      answeredCount: session.answeredIds.length,
      rank: this.getRank(sessionId),
    };
  }

  public removeLivePlayer(sessionId: string): void {
    if (!this.players.has(sessionId)) return;
    this.players.delete(sessionId);
    if (this.activeSessionId === sessionId) {
      this.activeSessionId = null;
    }
    this.syncRoundCounts();
    this.emitPlayers();
    this.emitRound();
    this.emitLeaderboardAndTeacher();
  }

  public joinOrLeavePlayer(sessionId: string | null): void {
    this.ensureLoaded();
    if (!sessionId) {
      if (this.activeSessionId) {
        this.removeLivePlayer(this.activeSessionId);
      }
      return;
    }
    this.activeSessionId = sessionId;
  }

  public movePlayer(
    sessionId: string | null,
    x: number,
    z: number,
    yaw: number,
    speed: number,
  ): void {
    const sid = sessionId ?? this.activeSessionId;
    if (!sid) return;
    const p = this.players.get(sid);
    if (!p || p.participantStatus !== 'in_game') return;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    p.x = Math.max(-FIELD_HALF_SIZE, Math.min(FIELD_HALF_SIZE, Math.round(x * 100) / 100));
    p.z = Math.max(-FIELD_HALF_SIZE, Math.min(FIELD_HALF_SIZE, Math.round(z * 100) / 100));
    if (Number.isFinite(yaw)) p.yaw = Math.round(yaw * 1000) / 1000;
    if (Number.isFinite(speed)) {
      p.speed = Math.max(-8, Math.min(16, Math.round(speed * 100) / 100));
    }
    this.playersDirty = true;
  }

  public moveLocalPlayer(x: number, z: number, yaw: number, speed: number): void {
    this.movePlayer(this.activeSessionId, x, z, yaw, speed);
  }

  public toggleDoor(doorId: string, sessionId?: string | null): void {
    const door = this.doors.find((d) => d.id === doorId);
    if (!door) return;
    if (sessionId) {
      const p = this.players.get(sessionId);
      if (!p || p.participantStatus !== 'in_game') return;
      if (Math.hypot(door.x - p.x, door.z - p.z) > 5.4) return;
    }
    door.isOpen = !door.isOpen;
    this.emitDoors();
  }

  public setHideState(
    isHiding: boolean,
    spotId: string | null,
    sessionId?: string | null,
  ): void {
    const sid = sessionId ?? this.activeSessionId;
    if (!sid) return;
    const p = this.players.get(sid);
    if (!p || p.participantStatus !== 'in_game') return;
    if (isHiding && spotId) {
      const spot = HIDING_SPOTS.find((s) => s.id === spotId);
      if (!spot) return;
      if (Math.hypot(spot.x - p.x, spot.z - p.z) > spot.radius + 3.0) return;
      p.isHiding = true;
      p.hidingSpotId = spot.id;
      p.hidingSpotLabel = spot.label;
      p.x = spot.x;
      p.z = spot.z;
      p.speed = 0;
    } else {
      p.isHiding = false;
      p.hidingSpotId = null;
      p.hidingSpotLabel = null;
    }
    this.playersDirty = true;
    this.emitPlayers();
  }

  public triggerPalTree(sessionId?: string | null): void {
    const sid = sessionId ?? this.activeSessionId;
    if (!sid) return;
    const p = this.players.get(sid);
    if (!p || p.participantStatus !== 'in_game' || p.isCaught || p.hasEscapedPal) return;
    if (Math.hypot(p.x, p.z) > PAL_TREE_DISTANCE) return;

    p.hasEscapedPal = true;
    p.isHiding = false;
    p.hidingSpotId = null;
    p.hidingSpotLabel = null;
    p.speed = 0;
    p.participantStatus = 'spectating';

    const session = this.sessions.get(p.sessionId);
    let quizQuestions: ClientQuestion[] = [];
    if (session) {
      session.palCount += 1;
      session.gamePoints += HIDER_PAL_POINTS;
      session.updatedAt = new Date().toISOString();
      p.palCount = session.palCount;
      p.gamePoints = session.gamePoints;

      const picked = this.pickRandomQuestions(QUIZ_BATCH_COUNT, session.answeredIds);
      session.pendingQuizReason = 'pal_bonus';
      session.pendingQuestionIds = picked.map((q) => q.id);
      session.pendingAnsweredCount = 0;
      quizQuestions = this.getPendingQuestions(session, {
        spotLabel: 'Pohon PAL Tengah (+30 Poin)',
      });
      this.persist();
    }

    this.syncRoundCounts();
    this.roundState.lastEventText = `PAL! ${p.studentName} menyentuh Pohon PAL (+${HIDER_PAL_POINTS} poin & 3 Soal Bonus +7/-2)!`;
    const evt: PlayerPalEvent = {
      sessionId: p.sessionId,
      studentName: p.studentName,
      pointsAwarded: HIDER_PAL_POINTS,
      gamePoints: p.gamePoints,
      quizReason: 'pal_bonus',
      quizQuestions,
    };
    this.listeners.forEach((l) => l.onPlayerPal?.(evt));
    this.emitRound();
    this.emitPlayers();
    this.emitLeaderboardAndTeacher();
  }

  public async teacherLogin(
    passcode: string,
  ): Promise<{ token: string; dashboard: TeacherDashboardPayload }> {
    this.ensureLoaded();
    const cleaned = passcode.trim();
    if (cleaned.length < 4) {
      throw new Error('Masukkan minimal 4 karakter kode akses guru.');
    }
    const hashed = await sha256Text(`rem-erreman-local:${cleaned}`);
    const savedHash = window.localStorage.getItem(TEACHER_PIN_HASH_KEY);
    if (!savedHash) {
      window.localStorage.setItem(TEACHER_PIN_HASH_KEY, hashed);
    } else if (savedHash !== hashed) {
      throw new Error('Kode akses guru lokal tidak sesuai.');
    }
    const token = `static-teacher-${randomId()}`;
    this.localTeacherToken = token;
    return { token, dashboard: this.buildTeacherDashboard() };
  }

  public teacherUpdateSettings(
    partial: Partial<TeacherSettings>,
  ): { settings: TeacherSettings; dashboard: TeacherDashboardPayload } {
    this.ensureLoaded();
    this.settings = {
      showExplanationFeedback:
        typeof partial.showExplanationFeedback === 'boolean'
          ? partial.showExplanationFeedback
          : this.settings.showExplanationFeedback,
      botDifficulty:
        partial.botDifficulty === 'hard'
          ? 'hard'
          : partial.botDifficulty === 'medium'
            ? 'medium'
            : this.settings.botDifficulty,
    };
    this.ensureBotSeeker();
    this.roundState.lastEventText = `Penjaga aktif: ${this.roundState.seekerName} (Level ${
      this.settings.botDifficulty === 'hard' ? 'Sulit' : 'Sedang'
    }).`;
    this.persist();
    this.listeners.forEach((l) => l.onSettingsUpdate?.({ ...this.settings }));
    this.emitRound();
    this.emitPlayers();
    this.emitLeaderboardAndTeacher();
    return { settings: { ...this.settings }, dashboard: this.buildTeacherDashboard() };
  }

  public teacherNewRound() {
    this.ensureLoaded();
    const realPlayers = this.getRealOnlinePlayers();
    this.roundState.roundNumber += 1;
    this.roundState.caughtSessionIds = [];
    this.roundState.palSessionIds = [];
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
      const s = this.sessions.get(p.sessionId);
      if (s) {
        s.pendingQuizReason = null;
        s.pendingQuestionIds = [];
        s.pendingAnsweredCount = 0;
      }
    });

    const bot = this.ensureBotSeeker();
    bot.x = 0;
    bot.z = 2.8;
    bot.yaw = Math.PI;
    this.syncRoundCounts();
    this.roundState.shuffledPlayerNames = fisherYatesShuffle(
      realPlayers.map((p) => p.studentName),
    );
    this.roundState.lastEventText =
      realPlayers.length > 0
        ? `${realPlayers.length} pemain berkumpul di dekat Pohon PAL! Urutan: ${this.roundState.shuffledPlayerNames.slice(0, 6).join(' · ')}`
        : `Pohon PAL dijaga oleh ${this.roundState.seekerName}.`;
    this.emitRound();
    this.emitPlayers();
    this.emitLeaderboardAndTeacher();
    return { ok: true, round: { ...this.roundState }, dashboard: this.buildTeacherDashboard() };
  }

  public teacherDeleteSession(sessionId: string) {
    this.ensureLoaded();
    const deleted = this.sessions.delete(sessionId);
    this.players.delete(sessionId);
    this.syncRoundCounts();
    this.persist();
    this.emitPlayers();
    this.emitLeaderboardAndTeacher();
    return { deleted, dashboard: this.buildTeacherDashboard() };
  }

  public teacherResetAll() {
    this.ensureLoaded();
    this.sessions.clear();
    this.players.clear();
    this.ensureBotSeeker();
    this.roundState.roundNumber = 1;
    this.roundState.caughtSessionIds = [];
    this.roundState.palSessionIds = [];
    this.syncRoundCounts();
    this.persist();
    this.emitRound();
    this.emitPlayers();
    this.emitLeaderboardAndTeacher();
    return { ok: true, dashboard: this.buildTeacherDashboard() };
  }

  private buildTeacherDashboard(): TeacherDashboardPayload {
    const all = Array.from(this.sessions.values());
    const students: TeacherStudentRecord[] = all
      .map((s) => ({
        ...this.toLeaderboardEntry(s),
        startedAt: s.startedAt,
        finishedAt: s.finishedAt,
        answers: s.answers,
      }))
      .sort((a, b) => b.gamePoints - a.gamePoints || b.score - a.score);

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
      const grp = students.filter((s) => s.className === cls);
      return {
        className: cls,
        totalStudents: grp.length,
        activeStudents: grp.filter((s) => s.status === 'playing').length,
        finishedStudents: grp.filter((s) => s.status === 'finished').length,
        averageScore:
          grp.length > 0
            ? Math.round((grp.reduce((sum, s) => sum + s.score, 0) / grp.length) * 10) / 10
            : 0,
        highestScore: grp.length > 0 ? Math.max(...grp.map((s) => s.score)) : 0,
        topStudentName: grp[0]?.studentName ?? null,
      };
    });

    const stats = new Map<string, { attempts: number; correct: number }>();
    for (const s of all) {
      for (const a of s.answers) {
        const cur = stats.get(a.questionId) ?? { attempts: 0, correct: 0 };
        cur.attempts += 1;
        if (a.isCorrect) cur.correct += 1;
        stats.set(a.questionId, cur);
      }
    }

    const questionAnalytics: QuestionAnalyticsItem[] = QUESTION_BANK.map((q) => {
      const st = stats.get(q.id) ?? { attempts: 0, correct: 0 };
      const correctOpt = q.options.find((o) => o.id === q.correctOptionId);
      return {
        questionId: q.id,
        order: q.order,
        topic: q.topic,
        difficulty: q.difficulty,
        prompt: q.prompt,
        correctText: correctOpt?.text ?? '',
        totalAttempts: st.attempts,
        correctAttempts: st.correct,
        accuracyPercent:
          st.attempts > 0 ? Math.round((st.correct / st.attempts) * 100) : 0,
      };
    });

    return {
      updatedAt: new Date().toISOString(),
      totalQuestions: QUESTION_BANK.length,
      settings: { ...this.settings },
      round: { ...this.roundState },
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
}

export const staticFallbackEngine = new StaticFallbackEngine();
