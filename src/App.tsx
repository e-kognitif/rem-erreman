import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  EyeOff,
  Flag,
  HelpCircle,
  Home,
  Lock,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Trees,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { CelebrationLottie } from './components/CelebrationLottie';
import {
  HideAndSeekScene,
  type LocalPlayerTelemetry,
  type MovementInput,
  type ProximityTargets,
  type SceneMode,
} from './components/HideAndSeekScene';
import { LeaderboardModal } from './components/LeaderboardModal';
import { PlayControlsOverlay } from './components/PlayControlsOverlay';
import { PublicRoomCodeBanner } from './components/PublicRoomCodeBanner';
import { QuestionSheet } from './components/QuestionSheet';
import { RoughHighlight } from './components/RoughHighlight';
import { TeacherDashboard } from './components/TeacherDashboard';
import {
  apiFinishSession,
  apiGetLeaderboard,
  apiGetWorldState,
  apiRespawnSession,
  apiResumeSession,
  apiStartSession,
  apiSubmitAnswer,
  RealtimeConnection,
} from './services/realtimeClient';
import {
  normalizeRoomCode,
  peerMultiplayer,
  readRoomCodeFromUrl,
  type PublicActiveRoom,
} from './services/peerMultiplayer';
import {
  AVATAR_PRESETS,
  FACE_CATALOG,
  HEADGEAR_CATALOG,
  HIDER_PAL_POINTS,
  MAX_SERVER_PLAYERS,
  OUTFIT_CATALOG,
  PAL_BONUS_CORRECT_POINTS,
  QUIZ_CORRECT_POINTS,
  QUIZ_WRONG_PENALTY,
  SKIN_TONES,
  type AvatarConfig,
  type CameraMode,
  type ClassRoom,
  type ClientQuestion,
  type FruitProjectileEvent,
  type HidingSpotInfo,
  type LeaderboardEntry,
  type ParticipantStatus,
  type PlayerRole,
  type QuizTriggerReason,
  type RemotePlayerState,
  type RoundStateSnapshot,
  type SubmitAnswerResponse,
  type TeacherDashboardPayload,
  type TeacherSettings,
  type WorldDoorState,
} from './shared/types';
import { INITIAL_DOORS } from './shared/worldLayout';

type ScreenPhase = 'title' | 'playing' | 'question' | 'finished';
type StudioTab = 'preset' | 'style' | 'outfit';

interface ActiveSession {
  sessionId: string;
  sessionToken: string;
  studentName: string;
  className: ClassRoom;
  avatar: AvatarConfig;
  totalQuestions: number;
}

interface SavedSessionSnapshot {
  sessionId: string;
  sessionToken: string;
  studentName: string;
  className: ClassRoom;
  avatar: AvatarConfig;
  totalQuestions: number;
  answeredCount: number;
  score: number;
  gamePoints: number;
  roomCode?: string | null;
}

const CLASS_GRADES = ['1', '2', '3', '4', '5', '6'] as const;
const CLASS_SECTIONS = ['A', 'B', 'C', 'D', 'E'] as const;
const SAVED_SESSION_KEY = 'rem_erreman_madura_session_v3';

const DEFAULT_ROUND: RoundStateSnapshot = {
  roundNumber: 1,
  phase: 'seeking',
  activePlayerCount: 0,
  spectatingPlayerCount: 0,
  seekerSessionId: 'bot-seeker',
  seekerName: 'Zaura',
  seekerGender: 'female',
  isNpcSeeker: true,
  botDifficulty: 'medium',
  caughtSessionIds: [],
  palSessionIds: [],
  shuffledPlayerNames: [],
  lastEventText: null,
};

const DEFAULT_DOORS: WorldDoorState[] = INITIAL_DOORS.map((d) => ({
  id: d.id,
  label: d.label,
  houseId: d.houseId,
  x: d.x,
  z: d.z,
  isOpen: false,
}));

function readSavedSession(): SavedSessionSnapshot | null {
  try {
    const raw = window.localStorage.getItem(SAVED_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSessionSnapshot>;
    if (
      typeof parsed.sessionId === 'string' &&
      typeof parsed.sessionToken === 'string' &&
      typeof parsed.studentName === 'string' &&
      typeof parsed.className === 'string' &&
      parsed.className.trim().length > 0 &&
      parsed.avatar
    ) {
      return {
        sessionId: parsed.sessionId,
        sessionToken: parsed.sessionToken,
        studentName: parsed.studentName,
        className: parsed.className.trim().slice(0, 16),
        avatar: parsed.avatar,
        totalQuestions:
          typeof parsed.totalQuestions === 'number' ? parsed.totalQuestions : 45,
        answeredCount:
          typeof parsed.answeredCount === 'number' ? parsed.answeredCount : 0,
        score: typeof parsed.score === 'number' ? parsed.score : 0,
        gamePoints: typeof parsed.gamePoints === 'number' ? parsed.gamePoints : 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function persistSavedSession(snapshot: SavedSessionSnapshot | null): void {
  try {
    if (!snapshot) {
      window.localStorage.removeItem(SAVED_SESSION_KEY);
    } else {
      window.localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(snapshot));
    }
  } catch {
    // Ignore storage errors
  }
}

export function App() {
  const [phase, setPhase] = useState<ScreenPhase>('title');
  const [paused, setPaused] = useState(false);

  // Title Screen & Roblox Nusantara Character Customizer
  const [studentNameInput, setStudentNameInput] = useState('');
  const [selectedGrade, setSelectedGrade] = useState<(typeof CLASS_GRADES)[number]>('4');
  const [selectedSection, setSelectedSection] = useState<'' | (typeof CLASS_SECTIONS)[number]>('');
  const [roomCodeInput, setRoomCodeInput] = useState<string>(() =>
    typeof window !== 'undefined' ? readRoomCodeFromUrl() : '',
  );
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [publicActiveRoom, setPublicActiveRoom] = useState<PublicActiveRoom | null>(() =>
    peerMultiplayer.getPublicActiveRoom(),
  );
  const [selectedAvatar, setSelectedAvatar] = useState<AvatarConfig>({
    ...AVATAR_PRESETS[0].defaultConfig,
  });
  const [studioTab, setStudioTab] = useState<StudioTab>('preset');
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [savedSession, setSavedSession] = useState<SavedSessionSnapshot | null>(() =>
    typeof window !== 'undefined' ? readSavedSession() : null,
  );

  // Active session & live stats
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [score, setScore] = useState(0);
  const [gamePoints, setGamePoints] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [foundCount, setFoundCount] = useState(0);
  const [palCount, setPalCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [finalRank, setFinalRank] = useState<number | null>(null);

  // Multiplayer Hide-and-Seek World State
  const [doors, setDoors] = useState<WorldDoorState[]>(DEFAULT_DOORS);
  const [remotePlayers, setRemotePlayers] = useState<RemotePlayerState[]>([]);
  const [round, setRound] = useState<RoundStateSnapshot>(DEFAULT_ROUND);
  const [spawnPosition, setSpawnPosition] = useState<{
    x: number;
    z: number;
    yaw: number;
    nonce?: number;
  } | null>(null);
  const [localIsHiding, setLocalIsHiding] = useState(false);
  const [localHidingSpotId, setLocalHidingSpotId] = useState<string | null>(null);
  const [localHidingSpotLabel, setLocalHidingSpotLabel] = useState<string | null>(null);
  const [eventBanner, setEventBanner] = useState<string | null>(null);
  const [spectateTargetId, setSpectateTargetId] = useState<string | null>(null);

  const [proximity, setProximity] = useState<ProximityTargets>({
    nearDoor: null,
    nearHidingSpot: null,
    nearPalTree: false,
    aimedFruitTarget: null,
    seekerDistance: null,
  });

  // 3-Question Quiz State (Caught Mandatory Quiz or PAL Bonus Quiz)
  const [quizReason, setQuizReason] = useState<QuizTriggerReason | null>(null);
  const [quizQueue, setQuizQueue] = useState<ClientQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [answerResult, setAnswerResult] = useState<SubmitAnswerResponse | null>(null);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);

  // Controls, 2 View Modes ('medium' | 'far'), audio, modals & teacher state
  const [cameraMode, setCameraMode] = useState<CameraMode>('medium');
  const [muted, setMuted] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showTeacher, setShowTeacher] = useState(false);
  const [celebrateBurst, setCelebrateBurst] = useState(false);
  const [connected, setConnected] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [teacherSettings, setTeacherSettings] = useState<TeacherSettings>({
    showExplanationFeedback: true,
    botDifficulty: 'medium',
  });
  const [teacherToken, setTeacherToken] = useState<string | null>(null);
  const [teacherDashboard, setTeacherDashboard] =
    useState<TeacherDashboardPayload | null>(null);

  // Refs shared with 3D scene loop
  const inputRef = useRef<MovementInput>({ moveX: 0, moveY: 0 });
  const telemetryRef = useRef<LocalPlayerTelemetry>({
    x: 0,
    z: 28,
    yaw: Math.PI,
    speed: 0,
    insideHouseId: null,
  });
  const fruitQueueRef = useRef<FruitProjectileEvent[]>([]);
  const realtimeRef = useRef<RealtimeConnection | null>(null);
  const sessionRef = useRef<ActiveSession | null>(null);
  const phaseRef = useRef<ScreenPhase>('title');
  const eventTimerRef = useRef<number | null>(null);
  const lastStatusRef = useRef<ParticipantStatus>('in_game');
  const lastRoundNumRef = useRef<number>(1);
  const userManuallyClearedRoomRef = useRef<boolean>(false);
  const lastAutoFilledRoomRef = useRef<string | null>(null);

  sessionRef.current = session;
  phaseRef.current = phase;

  const pushEventBanner = useCallback((text: string) => {
    setEventBanner(text);
    if (eventTimerRef.current !== null) {
      window.clearTimeout(eventTimerRef.current);
    }
    eventTimerRef.current = window.setTimeout(() => {
      setEventBanner(null);
    }, 4200);
  }, []);

  const triggerCelebration = useCallback((durationMs = 2000) => {
    setCelebrateBurst(true);
    window.setTimeout(() => setCelebrateBurst(false), durationMs);
  }, []);

  // Derive local player's authoritative record, role, and participantStatus from server
  const serverMe = useMemo(() => {
    if (!session) return null;
    return remotePlayers.find((p) => p.sessionId === session.sessionId) ?? null;
  }, [session, remotePlayers]);

  const localParticipantStatus: ParticipantStatus = useMemo(() => {
    if (!session) return 'in_game';
    return serverMe?.participantStatus ?? 'in_game';
  }, [session, serverMe]);

  const localRole: PlayerRole = useMemo(() => {
    if (!session) return 'hider';
    return serverMe?.role ?? 'hider';
  }, [session, serverMe]);

  const needsFullscreenRestoreRef = useRef<boolean>(true);

  const tryEnterFullscreen = useCallback(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    try {
      // Avoid triggering iframe Permissions Policy violation in embedded preview frames;
      // in standalone mobile/desktop browsers (window.self === window.top), enter native fullscreen.
      let isEmbeddedIframe = false;
      try {
        isEmbeddedIframe = window.self !== window.top;
      } catch {
        isEmbeddedIframe = true;
      }
      if (isEmbeddedIframe) {
        needsFullscreenRestoreRef.current = false;
        return;
      }

      const docWithWebkit = document as Document & {
        webkitFullscreenEnabled?: boolean;
        webkitFullscreenElement?: Element | null;
      };
      const isEnabled =
        document.fullscreenEnabled ?? docWithWebkit.webkitFullscreenEnabled ?? false;
      if (!isEnabled) {
        needsFullscreenRestoreRef.current = false;
        return;
      }
      const isAlreadyFullscreen = Boolean(
        document.fullscreenElement || docWithWebkit.webkitFullscreenElement,
      );
      if (!isAlreadyFullscreen) {
        const docEl = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        if (typeof docEl.requestFullscreen === 'function') {
          const res = docEl.requestFullscreen();
          if (res && typeof res.catch === 'function') {
            res.catch(() => {});
          }
        } else if (typeof docEl.webkitRequestFullscreen === 'function') {
          docEl.webkitRequestFullscreen();
        }
      }
      needsFullscreenRestoreRef.current = false;
    } catch {
      needsFullscreenRestoreRef.current = false;
    }
  }, []);

  // Auto-fullscreen on screen touch / click interaction & auto-pause when leaving browser
  useEffect(() => {
    let blurTimer: number | null = null;

    const handleUserGesture = (e: Event) => {
      soundEngine.startSoundscape();
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (!isTextInput && needsFullscreenRestoreRef.current && !document.fullscreenElement) {
        tryEnterFullscreen();
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        needsFullscreenRestoreRef.current = true;
        soundEngine.setPaused(true);
        if (phaseRef.current === 'playing' && sessionRef.current) {
          setPaused(true);
        }
      } else {
        needsFullscreenRestoreRef.current = true;
        if (phaseRef.current === 'title' || !sessionRef.current) {
          soundEngine.setPaused(false);
        }
      }
    };

    const handleWindowBlur = () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        if (
          (document.hidden || !document.hasFocus()) &&
          phaseRef.current === 'playing' &&
          sessionRef.current
        ) {
          needsFullscreenRestoreRef.current = true;
          soundEngine.setPaused(true);
          setPaused(true);
        }
      }, 100);
    };

    window.addEventListener('click', handleUserGesture, { passive: true });
    window.addEventListener('touchend', handleUserGesture, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      window.removeEventListener('click', handleUserGesture);
      window.removeEventListener('touchend', handleUserGesture);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [tryEnterFullscreen]);

  // Sync authoritative server points & teleport on round/status transitions
  useEffect(() => {
    if (!serverMe) return;
    setGamePoints(serverMe.gamePoints);
    setScore(serverMe.score);
    setFoundCount(serverMe.foundCount);
    setPalCount(serverMe.palCount);

    const statusChanged = lastStatusRef.current !== serverMe.participantStatus;
    const roundChanged = lastRoundNumRef.current !== round.roundNumber;

    if (
      (statusChanged || roundChanged) &&
      serverMe.participantStatus === 'in_game'
    ) {
      setSpawnPosition({
        x: serverMe.x,
        z: serverMe.z,
        yaw: serverMe.yaw,
        nonce: Date.now(),
      });
    }

    lastStatusRef.current = serverMe.participantStatus;
    lastRoundNumRef.current = round.roundNumber;
  }, [serverMe, round.roundNumber]);

  // Clear local hiding state whenever player enters spectating Mode View
  useEffect(() => {
    if (localParticipantStatus !== 'in_game') {
      setLocalIsHiding(false);
      setLocalHidingSpotId(null);
      setLocalHidingSpotLabel(null);
    }
  }, [localParticipantStatus]);

  // Real-time WebSocket + Initial World/Leaderboard Bootstrap
  useEffect(() => {
    let active = true;

    apiGetLeaderboard()
      .then((res) => {
        if (!active) return;
        setLeaderboard(res.leaderboard);
        setSavedSession((prev) => {
          if (!prev) return null;
          const stillActive = res.leaderboard.some(
            (entry) => entry.sessionId === prev.sessionId && entry.status === 'playing',
          );
          if (!stillActive) {
            persistSavedSession(null);
            return null;
          }
          return prev;
        });
      })
      .catch(() => {});

    apiGetWorldState()
      .then((res) => {
        if (!active) return;
        setDoors(res.doors);
        setRemotePlayers(res.players);
        setRound(res.round);
        setTeacherSettings(res.settings);
      })
      .catch(() => {});

    const conn = new RealtimeConnection({
      onLeaderboard: (entries) => setLeaderboard(entries),
      onWorldSnapshot: (d, players, rnd, settings) => {
        setDoors(d);
        setRemotePlayers(players);
        if (rnd) setRound(rnd);
        if (settings) setTeacherSettings(settings);
      },
      onWorldPlayers: (players) => setRemotePlayers(players),
      onDoorsUpdate: (d) => setDoors(d),
      onRoundUpdate: (rnd) => {
        setRound(rnd);
        if (rnd.lastEventText && phaseRef.current !== 'title') {
          pushEventBanner(rnd.lastEventText);
        }
      },
      onFruitThrown: (projectile) => {
        fruitQueueRef.current.push(projectile);
        if (phaseRef.current !== 'title') {
          soundEngine.playFruitThrow();
        }
      },
      onFruitHit: (evt) => {
        const myId = sessionRef.current?.sessionId;
        if (phaseRef.current !== 'title') {
          soundEngine.playFruitHit();
        }
        if (myId && evt.targetId === myId) {
          setLocalIsHiding(false);
          setLocalHidingSpotId(null);
          setLocalHidingSpotLabel(null);
          soundEngine.playCaughtAlert();
          pushEventBanner(
            `Kamu terkena buah ${evt.fruitKind} dari ${evt.seekerName}! Masuk Mode View & wajib jawab 3 soal!`,
          );
          if (evt.quizQuestions && evt.quizQuestions.length > 0) {
            setQuizReason(evt.quizReason ?? 'caught_penalty');
            setQuizQueue(evt.quizQuestions);
            setQuizIndex(0);
            setAnswerResult(null);
            soundEngine.setDucked(true);
            setPhase('question');
          }
        } else if (phaseRef.current !== 'title') {
          pushEventBanner(
            `${evt.seekerName} menangkap ${evt.targetName} dengan buah ${evt.fruitKind} di ${evt.spotLabel}!`,
          );
        }
      },
      onPlayerPal: (evt) => {
        const myId = sessionRef.current?.sessionId;
        if (phaseRef.current !== 'title') {
          soundEngine.playPalSuccess();
        }
        if (myId && evt.sessionId === myId) {
          setLocalIsHiding(false);
          setLocalHidingSpotId(null);
          setLocalHidingSpotLabel(null);
          if (typeof evt.gamePoints === 'number') {
            setGamePoints(evt.gamePoints);
          }
          triggerCelebration(2600);
          pushEventBanner(
            `PAL! Kamu berhasil menyentuh Pohon PAL! +${evt.pointsAwarded} Poin & 3 Soal Bonus!`,
          );
          if (evt.quizQuestions && evt.quizQuestions.length > 0) {
            setQuizReason(evt.quizReason ?? 'pal_bonus');
            setQuizQueue(evt.quizQuestions);
            setQuizIndex(0);
            setAnswerResult(null);
            soundEngine.setDucked(true);
            setPhase('question');
          }
        } else if (phaseRef.current !== 'title') {
          pushEventBanner(
            `PAL! ${evt.studentName} berhasil menyentuh Pohon PAL (+${evt.pointsAwarded} pt & 3 Soal Bonus)!`,
          );
        }
      },
      onSettingsUpdate: (settings) => setTeacherSettings(settings),
      onTeacherDashboard: (dash) => {
        setTeacherDashboard(dash);
        setTeacherSettings(dash.settings);
      },
      onConnectionChange: (isConn) => setConnected(isConn),
    });

    conn.connect();
    realtimeRef.current = conn;

    peerMultiplayer.autoRestoreHostIfActive();

    const unsubPublicRoom = peerMultiplayer.subscribePublicRoom((room) => {
      setPublicActiveRoom(room);
    });
    const unsubHostDash = peerMultiplayer.subscribeHostDashboard((dash) => {
      setTeacherDashboard(dash);
      setTeacherSettings(dash.settings);
    });

    return () => {
      active = false;
      unsubPublicRoom();
      unsubHostDash();
      conn.disconnect();
      realtimeRef.current = null;
      if (eventTimerRef.current !== null) {
        window.clearTimeout(eventTimerRef.current);
      }
    };
  }, [pushEventBanner, triggerCelebration]);

  // Watch for active class Room Code only while on the public front page
  useEffect(() => {
    if (phase !== 'title') {
      peerMultiplayer.stopPublicRoomWatch();
      return;
    }
    peerMultiplayer.startPublicRoomWatch();
    return () => {
      peerMultiplayer.stopPublicRoomWatch();
    };
  }, [phase]);

  // Automatically fill active public Room Code for students (1 code for all classes & devices)
  useEffect(() => {
    if (!publicActiveRoom) {
      if (
        lastAutoFilledRoomRef.current &&
        roomCodeInput === lastAutoFilledRoomRef.current
      ) {
        setRoomCodeInput('');
      }
      lastAutoFilledRoomRef.current = null;
      userManuallyClearedRoomRef.current = false;
      return;
    }

    // Teacher's own host tab already joins its local authoritative room directly without loopback
    if (publicActiveRoom.source === 'local-host') return;
    if (userManuallyClearedRoomRef.current) return;

    const activeCode = publicActiveRoom.roomCode;
    if (
      roomCodeInput.trim().length === 0 ||
      roomCodeInput === lastAutoFilledRoomRef.current
    ) {
      if (roomCodeInput !== activeCode) {
        setRoomCodeInput(activeCode);
      }
      lastAutoFilledRoomRef.current = activeCode;
    }
  }, [publicActiveRoom, roomCodeInput]);

  // Persist active session locally for accidental refresh recovery
  useEffect(() => {
    if (!session || phase === 'title' || phase === 'finished') return;
    const snapshot: SavedSessionSnapshot = {
      sessionId: session.sessionId,
      sessionToken: session.sessionToken,
      studentName: session.studentName,
      className: session.className,
      avatar: session.avatar,
      totalQuestions: session.totalQuestions,
      answeredCount,
      score,
      gamePoints,
      roomCode: activeRoomCode,
    };
    persistSavedSession(snapshot);
    setSavedSession(snapshot);
  }, [session, phase, answeredCount, score, gamePoints, activeRoomCode]);

  useEffect(() => {
    soundEngine.setPaused(paused);
  }, [paused]);

  const handleSelectPreset = (presetId: AvatarConfig['presetId']) => {
    const preset = AVATAR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    soundEngine.playUiClick();
    setSelectedAvatar({ ...preset.defaultConfig });
  };

  const handleCyclePreset = (dir: -1 | 1) => {
    soundEngine.playUiClick();
    const curIdx = AVATAR_PRESETS.findIndex((p) => p.id === selectedAvatar.presetId);
    const nextIdx = (curIdx + dir + AVATAR_PRESETS.length) % AVATAR_PRESETS.length;
    const preset = AVATAR_PRESETS[nextIdx] ?? AVATAR_PRESETS[0];
    setSelectedAvatar({ ...preset.defaultConfig });
  };

  const handleCycleOutfit = (dir: -1 | 1) => {
    soundEngine.playUiClick();
    const curIdx = OUTFIT_CATALOG.findIndex((o) => o.id === selectedAvatar.outfitId);
    const nextIdx = (curIdx + dir + OUTFIT_CATALOG.length) % OUTFIT_CATALOG.length;
    const outfit = OUTFIT_CATALOG[nextIdx] ?? OUTFIT_CATALOG[0];
    setSelectedAvatar((prev) => ({
      ...prev,
      outfitId: outfit.id,
      accentColor: outfit.secondaryColor,
    }));
  };

  const handleCycleHeadgear = (dir: -1 | 1) => {
    soundEngine.playUiClick();
    const curIdx = HEADGEAR_CATALOG.findIndex((h) => h.id === selectedAvatar.headgearId);
    const nextIdx = (curIdx + dir + HEADGEAR_CATALOG.length) % HEADGEAR_CATALOG.length;
    const hg = HEADGEAR_CATALOG[nextIdx] ?? HEADGEAR_CATALOG[0];
    setSelectedAvatar((prev) => ({
      ...prev,
      headgearId: hg.id,
    }));
  };

  const handleCycleFace = (dir: -1 | 1) => {
    soundEngine.playUiClick();
    const curIdx = FACE_CATALOG.findIndex((f) => f.id === selectedAvatar.faceId);
    const nextIdx = (curIdx + dir + FACE_CATALOG.length) % FACE_CATALOG.length;
    const face = FACE_CATALOG[nextIdx] ?? FACE_CATALOG[0];
    setSelectedAvatar((prev) => ({
      ...prev,
      faceId: face.id,
    }));
  };

  const handleRandomizeAvatar = () => {
    soundEngine.playUiClick();
    const randomPreset =
      AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)] ??
      AVATAR_PRESETS[0];
    const randomSkin =
      SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)] ?? SKIN_TONES[0];
    const randomFace =
      FACE_CATALOG[Math.floor(Math.random() * FACE_CATALOG.length)] ??
      FACE_CATALOG[0];
    const randomOutfit =
      OUTFIT_CATALOG[Math.floor(Math.random() * OUTFIT_CATALOG.length)] ??
      OUTFIT_CATALOG[0];
    const randomHeadgear =
      HEADGEAR_CATALOG[Math.floor(Math.random() * HEADGEAR_CATALOG.length)] ??
      HEADGEAR_CATALOG[0];

    setSelectedAvatar({
      ...randomPreset.defaultConfig,
      skinTone: randomSkin.hex,
      faceId: randomFace.id,
      outfitId: randomOutfit.id,
      accentColor: randomOutfit.secondaryColor,
      headgearId: randomHeadgear.id,
    });
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  // Toggle strictly between the 2 View Modes: Sedang ('medium') and Jauh ('far')
  const handleToggleCameraMode = useCallback(() => {
    soundEngine.playUiClick();
    setCameraMode((prev) => (prev === 'medium' ? 'far' : 'medium'));
  }, []);

  const handleCycleSpectateTarget = useCallback(() => {
    soundEngine.playUiClick();
    const candidates = remotePlayers.filter(
      (rp) =>
        rp.sessionId !== sessionRef.current?.sessionId &&
        rp.participantStatus === 'in_game',
    );
    if (candidates.length === 0) {
      setSpectateTargetId(null);
      return;
    }
    const currentIdx = candidates.findIndex((c) => c.sessionId === spectateTargetId);
    const next = candidates[(currentIdx + 1) % candidates.length];
    setSpectateTargetId(next ? next.sessionId : null);
  }, [remotePlayers, spectateTargetId]);

  const computedClassName = `${selectedGrade}${selectedSection}`;

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = studentNameInput.trim();
    const cleanedClass = computedClassName.trim();
    if (cleanedName.length < 2) {
      setStartError('Isi Asmana Sampeyan minimal 2 huruf.');
      return;
    }
    if (starting) return;

    setStartError(null);
    setStarting(true);
    tryEnterFullscreen();
    soundEngine.startSoundscape();
    soundEngine.playUiClick();

    const cleanedRoom = normalizeRoomCode(roomCodeInput);

    try {
      if (cleanedRoom.length > 0) {
        if (cleanedRoom.length < 4) {
          throw new Error('Kode Room minimal 4 huruf/angka, atau kosongkan untuk main sendiri.');
        }
        await peerMultiplayer.connectToRoom(cleanedRoom);
        realtimeRef.current?.enablePeerClientMode();
        setActiveRoomCode(cleanedRoom);
      } else {
        peerMultiplayer.disconnectClient();
        realtimeRef.current?.disablePeerClientMode();
        setActiveRoomCode(null);
      }

      const res = await apiStartSession(cleanedName, cleanedClass, selectedAvatar);
      const nextSession: ActiveSession = {
        sessionId: res.sessionId,
        sessionToken: res.sessionToken,
        studentName: res.studentName,
        className: res.className,
        avatar: res.avatar,
        totalQuestions: res.totalQuestions,
      };
      setSession(nextSession);
      setScore(0);
      setGamePoints(0);
      setCorrectCount(0);
      setAnsweredCount(0);
      setFoundCount(0);
      setPalCount(0);
      setStreak(0);
      setMaxStreak(0);
      setFinalRank(null);
      setDoors(res.doors);
      setRemotePlayers(res.players);
      setRound(res.round);
      setTeacherSettings(res.settings);
      setSpawnPosition({
        x: res.spawnX,
        z: res.spawnZ,
        yaw: res.spawnYaw,
        nonce: Date.now(),
      });
      setPaused(false);
      setQuizQueue([]);
      setQuizReason(null);
      setAnswerResult(null);

      realtimeRef.current?.joinPlayerSession(res.sessionId, res.sessionToken, {
        x: res.spawnX,
        z: res.spawnZ,
        yaw: res.spawnYaw,
      });

      setPhase('playing');
      pushEventBanner(
        cleanedRoom
          ? `Terhubung ke Room ${cleanedRoom}! ${
              res.spawnNearPal
                ? `Berpencar dari ${res.round.seekerName || 'Zaura'}!`
                : 'Sembunyi atau sentuh Pohon PAL (+30 poin)!'
            }`
          : res.spawnNearPal
            ? `Masuk bersamaan di dekat Pohon PAL — berpencar dari ${res.round.seekerName || 'Zaura'}!`
            : 'Kamu berada jauh dari Pohon PAL — sembunyi atau sentuh Pohon PAL (+30 poin)!',
      );
    } catch (err) {
      if (cleanedRoom) {
        peerMultiplayer.disconnectClient();
        realtimeRef.current?.disablePeerClientMode();
        setActiveRoomCode(null);
      }
      setStartError(
        err instanceof Error ? err.message : 'Gagal masuk ke lapangan desa.',
      );
    } finally {
      setStarting(false);
    }
  };

  const handleResumeSaved = async () => {
    if (!savedSession || resuming) return;
    setResuming(true);
    setStartError(null);
    soundEngine.startSoundscape();
    soundEngine.playUiClick();

    try {
      if (savedSession.roomCode) {
        await peerMultiplayer.connectToRoom(savedSession.roomCode);
        realtimeRef.current?.enablePeerClientMode();
        setActiveRoomCode(savedSession.roomCode);
      }
      const res = await apiResumeSession(
        savedSession.sessionId,
        savedSession.sessionToken,
      );
      if (res.status === 'finished') {
        persistSavedSession(null);
        setSavedSession(null);
        setStartError('Sesi sebelumnya sudah selesai. Silakan mulai sesi baru.');
        return;
      }
      const resumed: ActiveSession = {
        sessionId: res.sessionId,
        sessionToken: savedSession.sessionToken,
        studentName: res.studentName,
        className: res.className,
        avatar: res.avatar,
        totalQuestions: res.totalQuestions,
      };
      setSession(resumed);
      setSelectedAvatar(res.avatar);
      setScore(res.score);
      setGamePoints(res.gamePoints);
      setCorrectCount(res.correctCount);
      setAnsweredCount(res.answeredCount);
      setFoundCount(res.foundCount);
      setPalCount(res.palCount);
      setStreak(res.streak);
      setMaxStreak(res.maxStreak);
      setDoors(res.doors);
      setRemotePlayers(res.players);
      setRound(res.round);
      setTeacherSettings(res.settings);
      setSpawnPosition({
        x: res.spawnX,
        z: res.spawnZ,
        yaw: res.spawnYaw,
        nonce: Date.now(),
      });
      setPaused(false);

      realtimeRef.current?.joinPlayerSession(
        res.sessionId,
        savedSession.sessionToken,
        { x: res.spawnX, z: res.spawnZ, yaw: res.spawnYaw },
      );

      if (res.pendingQuizReason && res.pendingQuestions.length > 0) {
        setQuizReason(res.pendingQuizReason);
        setQuizQueue(res.pendingQuestions);
        setQuizIndex(0);
        setAnswerResult(null);
        soundEngine.setDucked(true);
        setPhase('question');
      } else {
        setPhase('playing');
      }
    } catch {
      persistSavedSession(null);
      setSavedSession(null);
      setStartError('Sesi lama sudah tidak tersedia. Silakan masuk sebagai pemain baru.');
    } finally {
      setResuming(false);
    }
  };

  const handleRespawnPlayAgain = useCallback(async () => {
    const activeSess = sessionRef.current;
    if (!activeSess) return;
    soundEngine.playUiClick();
    try {
      const res = await apiRespawnSession(activeSess.sessionId, activeSess.sessionToken);
      setRemotePlayers(res.players);
      setRound(res.round);
      setSpawnPosition({
        x: res.spawnX,
        z: res.spawnZ,
        yaw: res.spawnYaw,
        nonce: Date.now(),
      });
      setLocalIsHiding(false);
      setLocalHidingSpotId(null);
      setLocalHidingSpotLabel(null);
      pushEventBanner(
        'Kamu kembali bermain jauh dari Pohon PAL! Sembunyi atau kejar Pohon PAL (+30 poin)!',
      );
    } catch {
      realtimeRef.current?.sendRespawn();
    }
  }, [pushEventBanner]);

  const handleLocalMove = useCallback(
    (x: number, z: number, yaw: number, speed: number) => {
      realtimeRef.current?.sendPlayerMove(x, z, yaw, speed);
    },
    [],
  );

  const handleToggleDoor = useCallback((door: WorldDoorState) => {
    soundEngine.playDoorToggle(!door.isOpen);
    realtimeRef.current?.sendToggleDoor(door.id);
  }, []);

  const handleToggleHide = useCallback(
    (spot: HidingSpotInfo | null) => {
      soundEngine.playHideRustle();
      if (spot) {
        setLocalIsHiding(true);
        setLocalHidingSpotId(spot.id);
        setLocalHidingSpotLabel(spot.label);
        realtimeRef.current?.sendHideState(true, spot.id);
        pushEventBanner(`Bersembunyi di ${spot.label}`);
      } else {
        setLocalIsHiding(false);
        setLocalHidingSpotId(null);
        setLocalHidingSpotLabel(null);
        realtimeRef.current?.sendHideState(false, null);
      }
    },
    [pushEventBanner],
  );

  const handlePalTree = useCallback(() => {
    realtimeRef.current?.sendPalTree();
  }, []);

  const activeQuestion = quizQueue[quizIndex] ?? null;

  const handleSelectOption = async (
    optionId: string,
    responseTimeMs: number,
  ): Promise<boolean> => {
    if (!session || !activeQuestion || submittingAnswer) return false;
    setSubmittingAnswer(true);
    try {
      const res = await apiSubmitAnswer(session.sessionId, session.sessionToken, {
        questionId: activeQuestion.id,
        selectedOptionId: optionId,
        responseTimeMs,
        quizReason: quizReason ?? 'caught_penalty',
      });
      setAnswerResult(res);
      setScore(res.score);
      setGamePoints(res.gamePoints);
      setCorrectCount(res.correctCount);
      setAnsweredCount(res.answeredCount);
      setStreak(res.streak);
      setMaxStreak(res.maxStreak);
      setFinalRank(res.rank);

      if (res.isCorrect) {
        soundEngine.playCorrect();
        if (res.streak >= 3 || quizIndex + 1 >= quizQueue.length) {
          triggerCelebration(1700);
        }
      } else {
        soundEngine.playWrong();
      }
      return true;
    } catch {
      return false;
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handleContinueAfterAnswer = useCallback(() => {
    soundEngine.playUiClick();
    if (quizIndex + 1 < quizQueue.length) {
      setQuizIndex((prev) => prev + 1);
      setAnswerResult(null);
      return;
    }

    // Completed all 3 questions -> stay in Standby Mode View watching the game (with "Main Lagi" button ready)
    soundEngine.setDucked(false);
    const finishedReason = quizReason;
    setQuizQueue([]);
    setQuizIndex(0);
    setQuizReason(null);
    setAnswerResult(null);
    setPhase('playing');
    pushEventBanner(
      finishedReason === 'pal_bonus'
        ? '3 Soal Bonus PAL selesai! Kamu di Mode View — klik "Main Lagi" untuk beraksi kembali!'
        : '3 Soal Wajib selesai! Kamu di Mode View melihat permainan — klik "Main Lagi" kapan saja!',
    );
  }, [quizIndex, quizQueue.length, quizReason, pushEventBanner]);

  const handleFinishNow = async () => {
    if (!session) return;
    setPaused(false);
    soundEngine.setDucked(false);
    try {
      const res = await apiFinishSession(session.sessionId, session.sessionToken);
      setScore(res.score);
      setGamePoints(res.gamePoints);
      setCorrectCount(res.correctCount);
      setAnsweredCount(res.answeredCount);
      setFinalRank(res.rank);
    } catch {
      // Keep local stats
    }
    persistSavedSession(null);
    setSavedSession(null);
    realtimeRef.current?.joinPlayerSession(null, null);
    if (peerMultiplayer.isClientConnected()) {
      peerMultiplayer.disconnectClient();
      realtimeRef.current?.disablePeerClientMode();
    }
    setActiveRoomCode(null);
    soundEngine.playVictory();
    setCelebrateBurst(true);
    setPhase('finished');
  };

  const handleReturnToTitle = () => {
    setPaused(false);
    soundEngine.setDucked(false);
    realtimeRef.current?.joinPlayerSession(null, null);
    if (peerMultiplayer.isClientConnected()) {
      peerMultiplayer.disconnectClient();
      realtimeRef.current?.disablePeerClientMode();
    }
    setActiveRoomCode(null);
    setSession(null);
    setQuizQueue([]);
    setQuizIndex(0);
    setQuizReason(null);
    setAnswerResult(null);
    setLocalIsHiding(false);
    setLocalHidingSpotId(null);
    setLocalHidingSpotLabel(null);
    setCelebrateBurst(false);
    setPhase('title');
  };

  const sceneMode: SceneMode = phase;

  const statusLabel =
    localParticipantStatus === 'spectating'
      ? serverMe?.hasEscapedPal
        ? 'Mode View · Lolos PAL (+30 pt)'
        : 'Mode View · Standby Pantau'
      : localIsHiding
        ? `Sembunyi · ${localHidingSpotLabel || 'Aman'}`
        : `Bermain · Kejar Pohon PAL (+${HIDER_PAL_POINTS} pt)`;

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#9ED8F6] font-sans text-[#111827]">
      {/* Persistent Full-Viewport 3D Sunlit Madura Village + Roblox Nusantara Characters */}
      <HideAndSeekScene
        mode={sceneMode}
        paused={paused}
        cameraMode={cameraMode}
        spectateTargetId={spectateTargetId}
        localSessionId={session?.sessionId ?? null}
        localStudentName={session?.studentName ?? studentNameInput}
        localAvatar={session?.avatar ?? selectedAvatar}
        localRole={localRole}
        localParticipantStatus={localParticipantStatus}
        localIsHiding={localIsHiding}
        localHidingSpotId={localHidingSpotId}
        roundPhase={round.phase}
        seekerSessionId={round.seekerSessionId}
        spawnPosition={spawnPosition}
        doors={doors}
        remotePlayers={remotePlayers}
        fruitQueueRef={fruitQueueRef}
        inputRef={inputRef}
        telemetryRef={telemetryRef}
        onLocalMove={handleLocalMove}
        onProximityChange={setProximity}
      />

      {/* Confetti Celebration Burst */}
      <AnimatePresence>
        {celebrateBurst && <CelebrationLottie />}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* SCREEN 1: TITLE STUDIO & NUSANTARA CHARACTER CREATOR              */}
      {/* ================================================================= */}
      {phase === 'title' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col gap-1.5 p-2.5 sm:gap-3 sm:p-5 lg:gap-4 lg:p-6">
          {/* Row 1: Dedicated Non-Overlapping Top Bar (Header + Slim Mobile Room Strip strictly above 3D Canvas) */}
          <div className="relative z-30 flex shrink-0 flex-col gap-1.5">
            <header className="pointer-events-auto flex items-center justify-between gap-2 sm:gap-3">
              {/* World-Class Game Title & Subtitle Crest: rem èrreman / bherka' tor ngèteg pa sèlè' */}
              <div className="relative min-w-0 overflow-hidden rounded-2xl border border-[#F2B84B]/55 bg-[#0B182E]/95 px-3 py-1.5 text-white shadow-2xl ring-1 ring-black/40 sm:px-5 sm:py-2.5">
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 shrink-0 rotate-45 bg-[#C83E2B] ring-1 ring-[#F2B84B]" />
                  <h1 className="truncate font-display text-xl leading-none font-bold tracking-tight text-[#FAF6EE] sm:text-2xl lg:text-3xl">
                    rem <span className="text-[#F2B84B]">èrreman</span>
                  </h1>
                </div>
                <div className="mt-1 flex items-center gap-2 border-t border-[#F2B84B]/25 pt-0.5 sm:pt-1">
                  <p className="truncate font-display text-[11px] leading-none font-semibold tracking-wide text-[#FDE047] italic sm:text-xs lg:text-[13px]">
                    bherka&apos; tor ngèteg pa sèlè&apos;
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setShowHowToPlay(true);
                  }}
                  aria-label="Petunjuk Cara Bermain"
                  title="Petunjuk Cara Bermain"
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#C83E2B] px-3 text-xs font-bold whitespace-nowrap text-[#FEF08A] shadow-lg ring-1 ring-[#F2B84B]/50 transition-colors hover:bg-[#AE3220] sm:h-11 sm:px-3.5"
                >
                  <HelpCircle className="h-4 w-4 shrink-0" />
                  <span className="hidden md:inline">Cara Main</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setShowLeaderboard(true);
                  }}
                  aria-label="Buka Papan Peringkat"
                  title="Papan Peringkat"
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#0B182E]/92 px-3 text-xs font-bold whitespace-nowrap text-[#F2B84B] shadow-lg ring-1 ring-white/15 transition-colors hover:bg-[#142747] sm:h-11 sm:px-3.5"
                >
                  <Trophy className="h-4 w-4 shrink-0" />
                  <span className="hidden md:inline">Peringkat</span>
                </button>
                {/* Icon-only Teacher Dashboard Button */}
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setShowTeacher(true);
                  }}
                  aria-label="Dashboard Guru"
                  title="Dashboard Guru"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B182E]/92 text-white shadow-lg ring-1 ring-white/15 transition-colors hover:bg-[#142747] sm:h-11 sm:w-11"
                >
                  <Lock className="h-4 w-4 text-[#F2B84B]" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
                  title={muted ? 'Nyalakan suara' : 'Matikan suara'}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B182E]/92 text-white shadow-lg ring-1 ring-white/15 transition-colors hover:bg-[#142747] sm:h-11 sm:w-11"
                >
                  {muted ? (
                    <VolumeX className="h-4 w-4 text-[#F87171]" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-[#F2B84B]" />
                  )}
                </button>
              </div>
            </header>

            {/* Slim Single-Row Mobile Room Strip strictly above the 3D character canvas */}
            <AnimatePresence>
              {publicActiveRoom && (
                <PublicRoomCodeBanner
                  room={publicActiveRoom}
                  currentInputCode={roomCodeInput}
                  variant="mobile"
                  onApplyCode={(code) => {
                    const normalized = normalizeRoomCode(code);
                    userManuallyClearedRoomRef.current = false;
                    lastAutoFilledRoomRef.current = normalized;
                    setRoomCodeInput(normalized);
                  }}
                  onOpenTeacherDashboard={() => setShowTeacher(true)}
                />
              )}
            </AnimatePresence>
          </div>

          {/* Row 2: Main Responsive Workspace strictly BELOW header & mobile strip */}
          <div className="pointer-events-none flex min-h-0 flex-1 flex-col justify-end gap-2 md:flex-row md:items-stretch md:justify-between md:gap-5 lg:gap-6">
            {/* Left Zone: Open 3D Character Stage + Desktop/Projector Large Active Room Code */}
            <div className="pointer-events-none hidden min-h-0 flex-1 flex-col justify-end md:flex">
              <div className="pointer-events-none flex flex-col items-start gap-2.5">
                <AnimatePresence>
                  {publicActiveRoom && (
                    <PublicRoomCodeBanner
                      room={publicActiveRoom}
                      currentInputCode={roomCodeInput}
                      variant="desktop"
                      onApplyCode={(code) => {
                        const normalized = normalizeRoomCode(code);
                        userManuallyClearedRoomRef.current = false;
                        lastAutoFilledRoomRef.current = normalized;
                        setRoomCodeInput(normalized);
                      }}
                      onOpenTeacherDashboard={() => setShowTeacher(true)}
                    />
                  )}
                </AnimatePresence>
                <div className="rounded-xl bg-[#0B182E]/84 px-3.5 py-2 text-xs font-semibold text-white/90 shadow-md ring-1 ring-white/15">
                  Geser karakter 360° · Penjaga:{' '}
                  <span className="text-[#F2B84B]">
                    {teacherSettings.botDifficulty === 'hard'
                      ? 'Keenan (Level Sulit)'
                      : 'Zaura (Level Sedang)'}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Zone: Easy-Fill Identity & Character Creator Card (strictly bounded inside Row 2) */}
            <div className="pointer-events-auto flex min-h-0 w-full shrink-0 flex-col md:h-full md:w-[360px] lg:w-[410px] xl:w-[435px]">
              <form
                onSubmit={handleStartSession}
                className="flex max-h-[49dvh] min-h-0 w-full flex-col overflow-hidden rounded-3xl bg-[#FAF6EE]/97 text-[#111827] shadow-2xl ring-1 ring-[#D99B26]/50 sm:max-h-[50dvh] md:h-full md:max-h-full"
              >
              {/* Saved Session Resume Strip */}
              {savedSession && (
                <div className="flex items-center justify-between gap-2 border-b border-[#D99B26]/30 bg-[#0B182E] px-4 py-2.5 text-white">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#F2B84B]">
                      Lanjutkan {savedSession.studentName} (Kelas {savedSession.className})
                    </p>
                    <p className="text-[11px] text-white/75 tabular-nums">
                      {savedSession.gamePoints} pt
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={resuming}
                    onClick={handleResumeSaved}
                    className="shrink-0 rounded-xl bg-[#F2B84B] px-3 py-1.5 text-xs font-bold text-[#0B182E] hover:bg-[#E5A935] disabled:opacity-60"
                  >
                    {resuming ? '...' : 'Lanjut'}
                  </button>
                </div>
              )}

              {/* Scrollable Identity + Character Builder Body */}
              <div className="clean-scroll flex-1 space-y-3 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">
                {/* 1. Asmana Sampeyan & Compact Kelas Picker */}
                <div className="rounded-2xl border border-[#0B182E]/10 bg-white p-3">
                  <label
                    htmlFor="student-name"
                    className="block text-xs font-bold text-[#0B182E]"
                  >
                    Asmana Sampeyan
                  </label>
                  <input
                    id="student-name"
                    type="text"
                    maxLength={32}
                    value={studentNameInput}
                    onChange={(e) => setStudentNameInput(e.target.value)}
                    placeholder="Tulis asmana sampeyan..."
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#0B182E]/15 bg-[#FAF6EE]/60 px-3 text-sm font-semibold text-[#0B182E] outline-none transition-colors focus:border-[#C83E2B] focus:bg-white"
                  />

                  {/* Kelas 1-6 + Optional Rombel A-E */}
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#525B6B]">
                      Pilih Kelas
                    </span>
                    <span className="font-mono text-xs font-bold text-[#C83E2B]">
                      Kelas {computedClassName}
                    </span>
                  </div>
                  <div className="mt-1 grid grid-cols-6 gap-1">
                    {CLASS_GRADES.map((grade) => {
                      const active = selectedGrade === grade;
                      return (
                        <button
                          key={grade}
                          type="button"
                          onClick={() => {
                            soundEngine.playUiClick();
                            setSelectedGrade(grade);
                          }}
                          className={`h-8 rounded-lg font-mono text-xs font-bold transition-colors ${
                            active
                              ? 'bg-[#0B182E] text-[#F2B84B]'
                              : 'bg-[#F2ECE0] text-[#374151] hover:bg-[#E5DEC9]'
                          }`}
                        >
                          {grade}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-1.5 flex items-center gap-1">
                    <span className="mr-1 shrink-0 text-[10px] font-semibold text-[#525B6B]">
                      Rombel:
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        setSelectedSection('');
                      }}
                      className={`h-7 rounded-lg px-2 text-[11px] font-bold transition-colors ${
                        selectedSection === ''
                          ? 'bg-[#C83E2B] text-white'
                          : 'bg-[#F2ECE0] text-[#525B6B] hover:text-[#0B182E]'
                      }`}
                    >
                      -
                    </button>
                    {CLASS_SECTIONS.map((sec) => {
                      const active = selectedSection === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => {
                            soundEngine.playUiClick();
                            setSelectedSection((prev) => (prev === sec ? '' : sec));
                          }}
                          className={`h-7 flex-1 rounded-lg font-mono text-xs font-bold transition-colors ${
                            active
                              ? 'bg-[#C83E2B] text-white'
                              : 'bg-[#F2ECE0] text-[#374151] hover:bg-[#E5DEC9]'
                          }`}
                        >
                          {sec}
                        </button>
                      );
                    })}
                  </div>

                  {/* PeerJS Room Code Input (1 Active Code for All Classes & Devices, Auto-Filled) */}
                  <div className="mt-2.5 border-t border-[#0B182E]/10 pt-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="room-code-input"
                        className="flex items-center gap-1.5 text-[11px] font-bold text-[#0B182E]"
                      >
                        <Wifi className="h-3.5 w-3.5 text-[#0D8A5F]" />
                        <span>Kode Room Guru</span>
                      </label>
                      {publicActiveRoom &&
                      roomCodeInput.trim().toUpperCase() !== publicActiveRoom.roomCode ? (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playUiClick();
                            userManuallyClearedRoomRef.current = false;
                            lastAutoFilledRoomRef.current = publicActiveRoom.roomCode;
                            setRoomCodeInput(publicActiveRoom.roomCode);
                          }}
                          className="font-mono text-[11px] font-bold text-[#0D8A5F] transition-colors hover:text-[#065F46] hover:underline"
                        >
                          Pakai {publicActiveRoom.roomCode}
                        </button>
                      ) : (
                        <span className="text-[10px] font-semibold text-[#0D8A5F]">
                          {publicActiveRoom &&
                          roomCodeInput.trim().toUpperCase() === publicActiveRoom.roomCode
                            ? 'Terisi Otomatis · Semua Kelas'
                            : roomCodeInput.trim()
                              ? 'Mode Kelas P2P'
                              : 'Kosongkan = Main Sendiri'}
                        </span>
                      )}
                    </div>
                    <input
                      id="room-code-input"
                      type="text"
                      maxLength={8}
                      value={roomCodeInput}
                      onChange={(e) => {
                        const next = normalizeRoomCode(e.target.value);
                        userManuallyClearedRoomRef.current = next.length === 0;
                        setRoomCodeInput(next);
                      }}
                      placeholder={
                        publicActiveRoom
                          ? `Masukkan ${publicActiveRoom.roomCode} (Room Aktif)`
                          : 'Contoh: MDR4K (dari Guru)'
                      }
                      className="mt-1 h-10 w-full rounded-xl border border-[#0B182E]/15 bg-[#FAF6EE]/70 px-3 font-mono text-base font-bold tracking-[0.24em] text-[#0B182E] uppercase outline-none transition-colors placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:tracking-normal placeholder:normal-case focus:border-[#0D8A5F] focus:bg-white"
                    />
                  </div>
                </div>

                {/* 2.Redesigned Intuitive Character Creator: Tokoh Adat, Busana & Topi, Ekspresi */}
                <div className="rounded-2xl border border-[#0B182E]/10 bg-white p-3">
                  {/* Top Quick-Cycle Tokoh Adat Bar + Acak Button */}
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 flex-1 items-center gap-1 rounded-xl bg-[#FAF6EE] p-1 ring-1 ring-[#0B182E]/10">
                      <button
                        type="button"
                        onClick={() => handleCyclePreset(-1)}
                        aria-label="Tokoh Adat Sebelumnya"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[#0B182E] shadow-2xs hover:bg-[#0B182E] hover:text-[#F2B84B]"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <div className="min-w-0 flex-1 text-center">
                        <p className="truncate text-xs font-bold text-[#0B182E]">
                          {AVATAR_PRESETS.find((p) => p.id === selectedAvatar.presetId)?.name ?? 'Sakèra Madhurâ'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCyclePreset(1)}
                        aria-label="Tokoh Adat Berikutnya"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[#0B182E] shadow-2xs hover:bg-[#0B182E] hover:text-[#F2B84B]"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleRandomizeAvatar}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#0B182E] px-3 text-xs font-bold text-[#F2B84B] transition-colors hover:bg-[#172D52]"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      <span>Acak</span>
                    </button>
                  </div>

                  {/* Always-Visible Gender + Skin Tone Bar */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#0B182E]/8 pt-2.5">
                    <div className="inline-flex rounded-xl bg-[#F2ECE0] p-0.5">
                      {(
                        [
                          { id: 'male', label: 'Putra' },
                          { id: 'female', label: 'Putri' },
                        ] as const
                      ).map((g) => {
                        const active = selectedAvatar.gender === g.id;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => {
                              soundEngine.playUiClick();
                              setSelectedAvatar((prev) => ({
                                ...prev,
                                gender: g.id,
                              }));
                            }}
                            className={`h-7 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                              active
                                ? 'bg-[#0B182E] text-[#F2B84B]'
                                : 'text-[#374151] hover:text-[#0B182E]'
                            }`}
                          >
                            {g.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {SKIN_TONES.map((tone) => {
                        const active =
                          selectedAvatar.skinTone.toLowerCase() ===
                          tone.hex.toLowerCase();
                        return (
                          <button
                            key={tone.id}
                            type="button"
                            title={tone.label}
                            aria-label={tone.label}
                            onClick={() => {
                              soundEngine.playUiClick();
                              setSelectedAvatar((prev) => ({
                                ...prev,
                                skinTone: tone.hex,
                              }));
                            }}
                            className={`flex h-7 w-7 items-center justify-center rounded-full border transition-transform ${
                              active
                                ? 'scale-110 border-[#0B182E] ring-2 ring-[#F2B84B]'
                                : 'border-black/15'
                            }`}
                            style={{ backgroundColor: tone.hex }}
                          >
                            {active && <Check className="h-3.5 w-3.5 text-[#0B182E]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category Tabs: Tokoh Adat | Busana & Topi | Ekspresi */}
                  <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-[#F2ECE0] p-1">
                    {(
                      [
                        { id: 'preset', label: 'Tokoh Adat' },
                        { id: 'outfit', label: 'Busana & Topi' },
                        { id: 'style', label: 'Ekspresi' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playUiClick();
                          setStudioTab(t.id);
                        }}
                        className={`h-8 rounded-lg text-xs font-bold transition-colors ${
                          studioTab === t.id
                            ? 'bg-[#0B182E] text-[#F2B84B]'
                            : 'text-[#374151] hover:text-[#0B182E]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {/* TAB 1: Tokoh Adat (12 Nusantara Presets with 1-tap visual cards) */}
                  {studioTab === 'preset' && (
                    <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                      {AVATAR_PRESETS.map((preset) => {
                        const active = selectedAvatar.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectPreset(preset.id)}
                            className={`flex flex-col justify-between rounded-xl border p-2 text-left transition-all ${
                              active
                                ? 'border-[#C83E2B] bg-[#0B182E] text-white shadow-xs ring-1 ring-[#F2B84B]/50'
                                : 'border-[#0B182E]/10 bg-[#FAF6EE]/70 text-[#0B182E] hover:border-[#D99B26]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/60"
                                style={{ backgroundColor: preset.defaultConfig.accentColor }}
                              />
                              <span
                                className={`text-[10px] font-semibold ${
                                  active ? 'text-[#F2B84B]' : 'text-[#525B6B]'
                                }`}
                              >
                                {preset.origin}
                              </span>
                            </div>
                            <p className="mt-1.5 truncate text-xs font-bold">
                              {preset.shortName}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* TAB 2: Busana & Topi (with quick prev/next cycle bars + 2-column grid) */}
                  {studioTab === 'outfit' && (
                    <div className="mt-2.5 space-y-2.5">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-[#0B182E]">
                            1. Pilih Busana Adat
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCycleOutfit(-1)}
                              aria-label="Busana Sebelumnya"
                              className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F2ECE0] text-[#0B182E] hover:bg-[#0B182E] hover:text-[#F2B84B]"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCycleOutfit(1)}
                              aria-label="Busana Berikutnya"
                              className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F2ECE0] text-[#0B182E] hover:bg-[#0B182E] hover:text-[#F2B84B]"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-1 grid grid-cols-2 gap-1.5">
                          {OUTFIT_CATALOG.map((o) => {
                            const active = selectedAvatar.outfitId === o.id;
                            return (
                              <button
                                key={o.id}
                                type="button"
                                onClick={() => {
                                  soundEngine.playUiClick();
                                  setSelectedAvatar((prev) => ({
                                    ...prev,
                                    outfitId: o.id,
                                    accentColor: o.secondaryColor,
                                  }));
                                }}
                                className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold transition-colors ${
                                  active
                                    ? 'border-[#C83E2B] bg-[#0B182E] text-white'
                                    : 'border-[#0B182E]/10 bg-[#FAF6EE]/70 text-[#1F2937] hover:border-[#D99B26]'
                                }`}
                              >
                                <span
                                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/40"
                                  style={{ backgroundColor: o.primaryColor }}
                                />
                                <span className="truncate">{o.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-[#0B182E]">
                            2. Pilih Topi &amp; Mahkota
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCycleHeadgear(-1)}
                              aria-label="Topi Sebelumnya"
                              className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F2ECE0] text-[#0B182E] hover:bg-[#0B182E] hover:text-[#F2B84B]"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCycleHeadgear(1)}
                              aria-label="Topi Berikutnya"
                              className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F2ECE0] text-[#0B182E] hover:bg-[#0B182E] hover:text-[#F2B84B]"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-1 grid grid-cols-2 gap-1.5">
                          {HEADGEAR_CATALOG.map((hg) => {
                            const active = selectedAvatar.headgearId === hg.id;
                            return (
                              <button
                                key={hg.id}
                                type="button"
                                onClick={() => {
                                  soundEngine.playUiClick();
                                  setSelectedAvatar((prev) => ({
                                    ...prev,
                                    headgearId: hg.id,
                                  }));
                                }}
                                className={`truncate rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold transition-colors ${
                                  active
                                    ? 'border-[#C83E2B] bg-[#0B182E] text-[#F2B84B]'
                                    : 'border-[#0B182E]/10 bg-[#FAF6EE]/70 text-[#1F2937] hover:border-[#D99B26]'
                                }`}
                              >
                                {hg.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: Ekspresi Wajah (with quick prev/next cycle + 3-column grid) */}
                  {studioTab === 'style' && (
                    <div className="mt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-[#0B182E]">
                          Pilih Ekspresi Wajah
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCycleFace(-1)}
                            aria-label="Ekspresi Sebelumnya"
                            className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F2ECE0] text-[#0B182E] hover:bg-[#0B182E] hover:text-[#F2B84B]"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCycleFace(1)}
                            aria-label="Ekspresi Berikutnya"
                            className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F2ECE0] text-[#0B182E] hover:bg-[#0B182E] hover:text-[#F2B84B]"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                        {FACE_CATALOG.map((f) => {
                          const active = selectedAvatar.faceId === f.id;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => {
                                soundEngine.playUiClick();
                                setSelectedAvatar((prev) => ({
                                  ...prev,
                                  faceId: f.id,
                                }));
                              }}
                              className={`h-10 rounded-xl border text-xs font-bold transition-colors ${
                                active
                                  ? 'border-[#C83E2B] bg-[#0B182E] text-[#F2B84B]'
                                  : 'border-[#0B182E]/10 bg-[#FAF6EE]/70 text-[#374151] hover:border-[#D99B26]'
                              }`}
                            >
                              {f.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {startError && (
                  <p className="text-xs font-semibold text-[#C83E2B]" role="alert">
                    {startError}
                  </p>
                )}
              </div>

              {/* Sticky Primary CTA Footer */}
              <div className="border-t border-[#D99B26]/25 bg-[#F4EEE0] px-4 py-3 sm:px-5">
                <button
                  type="submit"
                  disabled={starting}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C83E2B] px-5 py-2.5 font-display text-base font-bold text-white shadow-lg transition-colors hover:bg-[#AE3220] active:scale-[0.99] disabled:opacity-60"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {starting ? 'Masuk ke Desa 3D...' : 'Mulai Bermain'}
                  </span>
                </button>
              </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SCREEN 2: ACTIVE GAMEPLAY & STANDBY MODE VIEW                     */}
      {/* ================================================================= */}
      {(phase === 'playing' || phase === 'question') && session && (
        <>
          {/* Compact Top Gameplay HUD Bar */}
          <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-1.5 p-2.5 sm:gap-2 sm:p-4">
            {/* Left: Identity & Live Role/Status */}
            <div className="pointer-events-auto flex min-w-0 shrink items-center gap-2 rounded-2xl bg-[#0B182E]/92 px-2.5 py-1.5 text-white shadow-lg ring-1 ring-[#F2B84B]/35 sm:gap-2.5 sm:px-3 sm:py-2">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                  localParticipantStatus === 'spectating'
                    ? 'bg-[#D97706] text-white'
                    : 'bg-[#0D8A5F] text-white'
                }`}
              >
                {localParticipantStatus === 'spectating' ? (
                  <Eye className="h-4 w-4" />
                ) : (
                  <EyeOff className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-bold sm:text-sm">
                    {session.studentName}
                  </span>
                  <span className="hidden text-[11px] font-semibold text-white/65 sm:inline">
                    · {session.className}
                  </span>
                </div>
                <p className="truncate text-[10px] font-semibold text-[#F2B84B] sm:text-[11px]">
                  {statusLabel}
                </p>
              </div>
            </div>

            {/* Center: Live Poin, PAL, Bot Level & Online Count */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-2xl bg-[#0B182E]/92 px-2.5 py-2 text-xs font-bold text-white shadow-lg ring-1 ring-white/15 sm:gap-3 sm:px-4">
              <span className="flex items-center gap-1 whitespace-nowrap text-[#F2B84B] tabular-nums">
                <Trophy className="h-3.5 w-3.5 shrink-0" />
                {gamePoints} pt
              </span>
              <span className="hidden text-white/30 sm:inline">·</span>
              <span className="hidden items-center gap-1 whitespace-nowrap text-[#34D399] tabular-nums sm:flex">
                <Trees className="h-3.5 w-3.5 shrink-0" />
                {palCount} PAL
              </span>
              <span className="hidden text-white/30 md:inline">·</span>
              <span
                className={`hidden items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap uppercase md:flex ${
                  round.botDifficulty === 'hard'
                    ? 'bg-[#C83E2B] text-[#FEF08A]'
                    : 'bg-[#1E3A68] text-[#F2B84B]'
                }`}
              >
                <ShieldAlert className="h-3 w-3 shrink-0" />
                {round.seekerName || 'Keenan'} · {round.botDifficulty === 'hard' ? 'Sulit' : 'Sedang'}
              </span>
            </div>

            {/* Right: 2 Mode View Toggle (Sedang/Jauh) & Utility Icons */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={handleToggleCameraMode}
                aria-label="Ubah Mode View Kamera (Sedang / Jauh)"
                title={`Mode View: ${cameraMode === 'far' ? 'Jauh' : 'Sedang'}`}
                className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#0B182E]/92 px-2.5 text-xs font-bold whitespace-nowrap text-white shadow-lg ring-1 ring-[#F2B84B]/40 hover:bg-[#142747]"
              >
                <Camera className="h-4 w-4 shrink-0 text-[#F2B84B]" />
                <span className="hidden lg:inline">
                  View: {cameraMode === 'far' ? 'Jauh' : 'Sedang'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setShowLeaderboard(true);
                }}
                aria-label="Papan Peringkat"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B182E]/92 text-[#F2B84B] shadow-lg ring-1 ring-white/15 hover:bg-[#142747]"
              >
                <Trophy className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B182E]/92 text-white shadow-lg ring-1 ring-white/15 hover:bg-[#142747]"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4 text-[#F87171]" />
                ) : (
                  <Volume2 className="h-4 w-4 text-[#F2B84B]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPause();
                  setPaused(true);
                }}
                aria-label="Menu Jeda"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B182E]/92 text-white shadow-lg ring-1 ring-white/15 hover:bg-[#142747]"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Active Players Strip (PeerJS Room or Shared Server) */}
          {phase === 'playing' && (activeRoomCode || round.shuffledPlayerNames.length >= 1) && (
            <div className="pointer-events-none fixed top-18 left-3 z-25 hidden max-w-xs rounded-xl border border-[#F2B84B]/40 bg-[#0B182E]/88 px-3 py-1.5 text-[11px] text-white shadow-md lg:block">
              <div className="flex items-center gap-1.5 font-bold text-[#F2B84B]">
                <Users className="h-3.5 w-3.5" />
                <span>
                  {activeRoomCode ? `Room ${activeRoomCode}` : 'Arena Bersama'} (
                  {round.shuffledPlayerNames.length}/{MAX_SERVER_PLAYERS} Pemain):
                </span>
              </div>
              <p className="mt-0.5 truncate text-white/85">
                {round.shuffledPlayerNames.join(' · ') || session.studentName}
              </p>
            </div>
          )}

          {/* Active Event Banner Strip (compact, non-blocking) */}
          <AnimatePresence>
            {eventBanner && phase === 'playing' && (
              <motion.div
                initial={{ y: -16, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -16, opacity: 0 }}
                className="pointer-events-none fixed inset-x-0 top-16 z-25 mx-auto flex max-w-lg justify-center px-4 sm:top-20"
              >
                <div className="rounded-xl border border-[#F2B84B]/55 bg-[#0B182E]/94 px-4 py-2 text-center text-xs font-semibold text-[#FAF6EE] shadow-lg">
                  {eventBanner}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Mobile Analog Joystick, Village Mini-Map, Standby Mode View Deck & PAL Action Button */}
          {phase === 'playing' && !paused && (
            <PlayControlsOverlay
              participantStatus={localParticipantStatus}
              role={localRole}
              roundPhase={round.phase}
              cameraMode={cameraMode}
              spectateTargetId={spectateTargetId}
              isHiding={localIsHiding}
              hidingSpotLabel={localHidingSpotLabel}
              localSessionId={session.sessionId}
              proximity={proximity}
              doors={doors}
              remotePlayers={remotePlayers}
              inputRef={inputRef}
              telemetryRef={telemetryRef}
              onToggleCameraMode={handleToggleCameraMode}
              onCycleSpectateTarget={handleCycleSpectateTarget}
              onRespawnPlayAgain={handleRespawnPlayAgain}
              onToggleDoor={handleToggleDoor}
              onToggleHide={handleToggleHide}
              onPalTree={handlePalTree}
            />
          )}

          {/* 3-QUESTION QUIZ SHEET (Caught by Fruit Mandatory 3 Questions or PAL Bonus 3 Questions) */}
          <AnimatePresence>
            {phase === 'question' && activeQuestion && (
              <QuestionSheet
                question={activeQuestion}
                quizReason={quizReason}
                stepIndex={quizIndex + 1}
                stepTotal={Math.max(1, quizQueue.length)}
                currentScore={score}
                currentPoints={gamePoints}
                streak={streak}
                showExplanationFeedback={teacherSettings.showExplanationFeedback}
                submitting={submittingAnswer}
                result={answerResult}
                onSelectOption={handleSelectOption}
                onContinue={handleContinueAfterAnswer}
              />
            )}
          </AnimatePresence>
        </>
      )}

      {/* ================================================================= */}
      {/* CONCISE HOW-TO-PLAY MODAL (FRONT PAGE ICON BUTTON)                */}
      {/* ================================================================= */}
      <AnimatePresence>
        {showHowToPlay && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#070F1E]/80 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Cara Bermain"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-[#FAF6EE] text-[#111827] shadow-2xl ring-2 ring-[#D99B26]/55"
            >
              <div className="flex items-center justify-between bg-[#0B182E] px-5 py-4 text-white">
                <div>
                  <h2 className="font-display text-lg leading-tight font-bold text-white">
                    Cara Main · rem èrreman
                  </h2>
                  <p className="mt-0.5 font-display text-xs font-semibold text-[#F2B84B] italic">
                    bherka&apos; tor ngèteg pa sèlè&apos;
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHowToPlay(false)}
                  aria-label="Tutup panduan"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="clean-scroll space-y-2.5 overflow-y-auto p-5 text-xs leading-relaxed text-[#374151] sm:text-sm">
                <div className="rounded-2xl border border-[#0B182E]/10 bg-white p-3.5">
                  <p className="font-display font-bold text-[#0B182E]">
                    1. Gabung Room Kelas (Kode Room Guru)
                  </p>
                  <p className="mt-1">
                    Masukkan <strong>Kode Room 5 huruf</strong> dari Guru untuk bermain bersama teman sekelas secara langsung (hingga {MAX_SERVER_PLAYERS} pemain), atau kosongkan untuk berlatih sendiri.
                  </p>
                </div>

                <div className="rounded-2xl border border-[#0B182E]/10 bg-white p-3.5">
                  <p className="font-display font-bold text-[#C83E2B]">
                    2. Penjaga Zaura (Sedang) &amp; Keenan (Sulit)
                  </p>
                  <p className="mt-1">
                    <strong>Zaura</strong> (Level Sedang) atau <strong>Keenan</strong> (Level
                    Sulit) menjaga Pohon PAL dan mencari pemain ke rumah, semak, bambu, dan
                    gerobak.
                  </p>
                </div>

                <div className="rounded-2xl border border-[#0D8A5F]/25 bg-[#EBF7F2] p-3.5">
                  <p className="font-display font-bold text-[#065F46]">
                    3. Sentuh Pohon PAL (+{HIDER_PAL_POINTS} Poin &amp; 3 Soal Bonus)
                  </p>
                  <p className="mt-1 text-[#064E3B]">
                    Menyentuh <strong>Pohon PAL</strong> mendapat{' '}
                    <strong>+{HIDER_PAL_POINTS} Poin</strong> dan <strong>3 Soal Bonus</strong>{' '}
                    (Benar <strong>+{PAL_BONUS_CORRECT_POINTS} Poin</strong>, Salah{' '}
                    <strong>{QUIZ_WRONG_PENALTY} Poin</strong>).
                  </p>
                </div>

                <div className="rounded-2xl border border-[#D99B26]/35 bg-[#FFFBEB] p-3.5">
                  <p className="font-display font-bold text-[#92400E]">
                    4. Kena Buah → Mode View &amp; 3 Soal
                  </p>
                  <p className="mt-1 text-[#78350F]">
                    Terkena buah masuk <strong>Mode View (Sedang / Jauh)</strong> dan menjawab{' '}
                    <strong>3 Soal</strong> (Benar <strong>+{QUIZ_CORRECT_POINTS} Poin</strong>,
                    Salah <strong>{QUIZ_WRONG_PENALTY} Poin</strong>).
                  </p>
                </div>
              </div>

              <div className="border-t border-[#D99B26]/25 bg-[#F4EEE0] px-5 py-3">
                <button
                  type="button"
                  onClick={() => setShowHowToPlay(false)}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-2xl bg-[#0B182E] px-4 text-sm font-bold text-[#F2B84B] hover:bg-[#162C50]"
                >
                  Siap Bermain
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* PAUSE MODAL                                                       */}
      {/* ================================================================= */}
      <AnimatePresence>
        {paused && session && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-[#070F1E]/78 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Menu Jeda"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="w-full max-w-sm rounded-3xl bg-[#FAF6EE] p-6 text-[#111827] shadow-2xl ring-1 ring-[#D99B26]/45"
            >
              <h2 className="font-display text-xl font-bold text-[#0B182E]">
                Permainan Dijeda
              </h2>
              <p className="mt-1 text-xs text-[#525B6B]">
                {session.studentName} · Kelas {session.className} · {gamePoints} pt ·{' '}
                {palCount} PAL
              </p>

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    tryEnterFullscreen();
                    soundEngine.playUiClick();
                    setPaused(false);
                  }}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0B182E] px-4 text-sm font-bold text-white hover:bg-[#162C50]"
                >
                  <Play className="h-4 w-4 text-[#F2B84B]" />
                  <span>Lanjutkan Bermain</span>
                </button>
                <button
                  type="button"
                  onClick={handleFinishNow}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0D8A5F] px-4 text-sm font-bold text-white hover:bg-[#0A724E]"
                >
                  <Flag className="h-4 w-4" />
                  <span>Selesai &amp; Simpan Poin</span>
                </button>
                <button
                  type="button"
                  onClick={handleReturnToTitle}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[#0B182E]/15 bg-white px-4 text-sm font-bold text-[#374151] hover:bg-[#F3EDE0]"
                >
                  <Home className="h-4 w-4" />
                  <span>Kembali ke Studio Karakter</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* SCREEN 3: FINISHED SUMMARY                                        */}
      {/* ================================================================= */}
      <AnimatePresence>
        {phase === 'finished' && session && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-[#070F1E]/82 p-4"
          >
            <motion.div
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="w-full max-w-md overflow-hidden rounded-3xl bg-[#FAF6EE] text-[#111827] shadow-2xl ring-1 ring-[#D99B26]/50"
            >
              <div className="bg-[#0B182E] px-6 py-5 text-center text-white">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F2B84B]/20 text-[#F2B84B]">
                  <Crown className="h-6 w-6" />
                </div>
                <h2 className="mt-3 font-display text-2xl font-bold">
                  <RoughHighlight type="underline" color="#F2B84B" strokeWidth={3}>
                    Bhâghus Sekalè!
                  </RoughHighlight>
                </h2>
                <p className="mt-1 text-xs text-white/75">
                  {session.studentName} · Kelas {session.className}
                  {finalRank ? ` · Peringkat #${finalRank}` : ''}
                </p>
              </div>

              <div className="p-6">
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-2xl border border-[#0B182E]/10 bg-white p-3">
                    <p className="text-[11px] font-semibold text-[#525B6B]">Total Poin</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#D97706] tabular-nums">
                      {gamePoints}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#0B182E]/10 bg-white p-3">
                    <p className="text-[11px] font-semibold text-[#525B6B]">Lolos PAL</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#0D8A5F] tabular-nums">
                      {palCount}x
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#0B182E]/10 bg-white p-3">
                    <p className="text-[11px] font-semibold text-[#525B6B]">Soal Benar</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#0B182E] tabular-nums">
                      {correctCount}/{answeredCount}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between rounded-2xl bg-[#F2EBDC] px-4 py-2.5 text-xs font-semibold text-[#374151]">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-[#D97706]" />
                    Kombo Terbaik: {maxStreak}x
                  </span>
                  <span>Nilai Kuis: {score}</span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      setShowLeaderboard(true);
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-[#0B182E]/15 bg-white px-4 text-sm font-bold text-[#0B182E] hover:bg-[#F3EDE0]"
                  >
                    <Trophy className="h-4 w-4 text-[#D97706]" />
                    <span>Peringkat</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReturnToTitle}
                    className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#C83E2B] px-4 text-sm font-bold text-white hover:bg-[#AE3220]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Main Lagi</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* REAL-TIME LEADERBOARD MODAL                                       */}
      {/* ================================================================= */}
      <AnimatePresence>
        {showLeaderboard && (
          <LeaderboardModal
            entries={leaderboard}
            currentSessionId={session?.sessionId ?? null}
            connected={connected}
            onClose={() => setShowLeaderboard(false)}
          />
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* REAL-TIME TEACHER DASHBOARD MODAL                                 */}
      {/* ================================================================= */}
      <AnimatePresence>
        {showTeacher && (
          <TeacherDashboard
            token={teacherToken}
            dashboard={teacherDashboard}
            connected={connected}
            onAuthenticated={(tok, dash) => {
              setTeacherToken(tok);
              setTeacherDashboard(dash);
              setTeacherSettings(dash.settings);
              realtimeRef.current?.setTeacherToken(tok);
            }}
            onDashboardUpdate={(dash) => {
              setTeacherDashboard(dash);
              setTeacherSettings(dash.settings);
            }}
            onLogout={() => {
              setTeacherToken(null);
              setTeacherDashboard(null);
              realtimeRef.current?.setTeacherToken(null);
            }}
            onClose={() => setShowTeacher(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
