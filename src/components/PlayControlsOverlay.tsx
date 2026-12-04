import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  AlertTriangle,
  Camera,
  DoorClosed,
  DoorOpen,
  Eye,
  EyeOff,
  LogOut,
  Play,
  RefreshCw,
  Trees,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import {
  HIDER_PAL_POINTS,
  type CameraMode,
  type HidingSpotInfo,
  type ParticipantStatus,
  type PlayerRole,
  type RemotePlayerState,
  type RoundPhase,
  type WorldDoorState,
} from '../shared/types';
import { FIELD_HALF_SIZE, HIDING_SPOTS, HOUSES } from '../shared/worldLayout';
import type {
  LocalPlayerTelemetry,
  MovementInput,
  ProximityTargets,
} from './HideAndSeekScene';

interface PlayControlsOverlayProps {
  participantStatus: ParticipantStatus;
  role: PlayerRole;
  roundPhase: RoundPhase;
  cameraMode: CameraMode;
  spectateTargetId: string | null;
  isHiding: boolean;
  hidingSpotLabel: string | null;
  localSessionId: string | null;
  proximity: ProximityTargets;
  doors: WorldDoorState[];
  remotePlayers: RemotePlayerState[];
  inputRef: MutableRefObject<MovementInput>;
  telemetryRef: MutableRefObject<LocalPlayerTelemetry>;
  onToggleCameraMode: () => void;
  onCycleSpectateTarget: () => void;
  onRespawnPlayAgain: () => void;
  onToggleDoor: (door: WorldDoorState) => void;
  onToggleHide: (spot: HidingSpotInfo | null) => void;
  onPalTree: () => void;
}

const MAX_STICK_RADIUS = 38;

export function PlayControlsOverlay({
  participantStatus,
  role,
  cameraMode,
  spectateTargetId,
  isHiding,
  hidingSpotLabel,
  localSessionId,
  proximity,
  doors,
  remotePlayers,
  inputRef,
  telemetryRef,
  onToggleCameraMode,
  onCycleSpectateTarget,
  onRespawnPlayAgain,
  onToggleDoor,
  onToggleHide,
  onPalTree,
}: PlayControlsOverlayProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [radarPos, setRadarPos] = useState({ x: 0, z: 0, yaw: 0 });
  const [sprintActive, setSprintActive] = useState(false);
  const [stamina, setStamina] = useState(100);

  const isActiveInGame = participantStatus === 'in_game';
  const isSpectating = participantStatus === 'spectating';

  // Reset stick & sprint if player leaves in_game status
  useEffect(() => {
    if (!isActiveInGame) {
      pointerIdRef.current = null;
      setKnobOffset({ x: 0, y: 0 });
      setSprintActive(false);
      inputRef.current.moveX = 0;
      inputRef.current.moveY = 0;
      inputRef.current.sprint = false;
    }
  }, [isActiveInGame, inputRef]);

  // Sprint stamina drain & smooth automatic recharge
  useEffect(() => {
    if (!isActiveInGame) return;
    const timer = window.setInterval(() => {
      setStamina((prev) => {
        if (sprintActive && !isHiding) {
          const next = Math.max(0, prev - 7);
          if (next <= 0) {
            setSprintActive(false);
            inputRef.current.sprint = false;
          }
          return next;
        }
        return Math.min(100, prev + 5);
      });
    }, 150);
    return () => window.clearInterval(timer);
  }, [isActiveInGame, sprintActive, isHiding, inputRef]);

  useEffect(() => {
    inputRef.current.sprint = sprintActive && !isHiding && stamina > 0;
  }, [sprintActive, isHiding, stamina, inputRef]);

  // Lightweight radar update that skips React re-renders when player stands still
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = telemetryRef.current;
      setRadarPos((prev) => {
        if (
          Math.abs(prev.x - t.x) < 0.08 &&
          Math.abs(prev.z - t.z) < 0.08
        ) {
          return prev;
        }
        return { x: t.x, z: t.z, yaw: t.yaw };
      });
    }, 140);
    return () => window.clearInterval(id);
  }, [telemetryRef]);

  // Keyboard shortcuts: E = Door, Space / F = PAL! / Sembunyi, V = Toggle View Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (typeof e.key !== 'string') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.repeat) return;

      const k = e.key.toLowerCase();
      if (k === 'v') {
        e.preventDefault();
        onToggleCameraMode();
        return;
      }

      if (!isActiveInGame) return;

      if (k === 'e' && proximity.nearDoor) {
        e.preventDefault();
        onToggleDoor(proximity.nearDoor);
      } else if (k === ' ' || k === 'f') {
        if (proximity.nearPalTree && !isHiding) {
          e.preventDefault();
          onPalTree();
        } else if (isHiding) {
          e.preventDefault();
          onToggleHide(null);
        } else if (proximity.nearHidingSpot) {
          e.preventDefault();
          onToggleHide(proximity.nearHidingSpot);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isActiveInGame,
    isHiding,
    proximity,
    onToggleCameraMode,
    onToggleDoor,
    onToggleHide,
    onPalTree,
  ]);

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(MAX_STICK_RADIUS, dist);
    const angle = Math.atan2(dy, dx);
    const ox = Math.cos(angle) * clampedDist;
    const oy = Math.sin(angle) * clampedDist;
    setKnobOffset({ x: ox, y: oy });

    inputRef.current.moveX = ox / MAX_STICK_RADIUS;
    inputRef.current.moveY = -oy / MAX_STICK_RADIUS;
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    inputRef.current.moveX = 0;
    inputRef.current.moveY = 0;
  };

  const toMapCoord = (v: number) => ((v + FIELD_HALF_SIZE) / (FIELD_HALF_SIZE * 2)) * 100;

  const activeWatchTargets = remotePlayers.filter(
    (rp) => rp.sessionId !== localSessionId && rp.participantStatus === 'in_game',
  );
  const currentWatchedTarget =
    (spectateTargetId
      ? activeWatchTargets.find((rp) => rp.sessionId === spectateTargetId)
      : null) ??
    activeWatchTargets.find((rp) => rp.role === 'seeker') ??
    activeWatchTargets[0] ??
    null;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Bot Seeker Proximity Heartbeat / Danger Alert for Hiders */}
      {isActiveInGame &&
        role === 'hider' &&
        proximity.seekerDistance !== null && (
          <div className="pointer-events-none fixed inset-x-0 top-24 flex justify-center px-4 sm:top-26">
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-bold text-white shadow-lg ${
                proximity.seekerDistance <= 8
                  ? 'border-[#FDE047] bg-[#C83E2B]/95'
                  : 'border-[#F2B84B]/70 bg-[#0B182E]/92'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 text-[#FDE047]" />
              <span>
                {proximity.seekerDistance <= 8
                  ? `Awas! ${remotePlayers.find((rp) => rp.role === 'seeker')?.studentName || 'Keenan'} sangat dekat (${proximity.seekerDistance}m)`
                  : `${remotePlayers.find((rp) => rp.role === 'seeker')?.studentName || 'Keenan'} mendekat di sekitar (${proximity.seekerDistance}m)`}
              </span>
            </div>
          </div>
        )}

      {/* Bottom-Right Corner: Compact 2D Village Mini-Map */}
      <div className="pointer-events-none fixed right-4 bottom-4 pb-safe sm:right-6 sm:bottom-6">
        <div className="relative h-24 w-24 overflow-hidden rounded-2xl border border-[#F2B84B]/55 bg-[#12263A]/90 shadow-lg sm:h-28 sm:w-28">
          <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
            <rect x="0" y="0" width="100" height="100" fill="#2A5B36" opacity="0.55" />

            {/* Central Pohon PAL target */}
            <circle
              cx="50"
              cy="50"
              r="7.5"
              fill="none"
              stroke="#34D399"
              strokeWidth="1.6"
              strokeDasharray="3 2"
            />
            <circle cx="50" cy="50" r="3.8" fill="#F2B84B" />

            {/* Houses */}
            {HOUSES.map((h) => {
              const x = toMapCoord(h.centerX - h.width / 2);
              const y = toMapCoord(h.centerZ - h.depth / 2);
              const w = (h.width / (FIELD_HALF_SIZE * 2)) * 100;
              const d = (h.depth / (FIELD_HALF_SIZE * 2)) * 100;
              return (
                <rect
                  key={h.id}
                  x={x}
                  y={y}
                  width={w}
                  height={d}
                  rx="1.5"
                  fill="#B8432A"
                  stroke="#FAF6EE"
                  strokeWidth="0.9"
                />
              );
            })}

            {/* Open/Closed Doors */}
            {doors.map((d) => (
              <circle
                key={d.id}
                cx={toMapCoord(d.x)}
                cy={toMapCoord(d.z)}
                r="1.4"
                fill={d.isOpen ? '#34D399' : '#FCD34D'}
              />
            ))}

            {/* Hiding spots */}
            {HIDING_SPOTS.map((spot) => (
              <circle
                key={spot.id}
                cx={toMapCoord(spot.x)}
                cy={toMapCoord(spot.z)}
                r="1.15"
                fill="#93C5FD"
                opacity="0.7"
              />
            ))}

            {/* Active In-Game Players & Bot Seeker */}
            {remotePlayers.map((rp) => {
              if (rp.sessionId === localSessionId) return null;
              if (rp.participantStatus !== 'in_game') return null;
              const isSeeker = rp.role === 'seeker';
              return (
                <circle
                  key={rp.sessionId}
                  cx={toMapCoord(rp.x)}
                  cy={toMapCoord(rp.z)}
                  r={isSeeker ? 3.1 : 2.2}
                  fill={isSeeker ? '#EF4444' : '#38BDF8'}
                  stroke="#FFFFFF"
                  strokeWidth="0.8"
                />
              );
            })}

            {/* Local Player dot (or currently spectated target dot) */}
            <circle
              cx={toMapCoord(radarPos.x)}
              cy={toMapCoord(radarPos.z)}
              r="3.2"
              fill={isSpectating ? '#F2B84B' : '#10B981'}
              stroke="#FFFFFF"
              strokeWidth="1.2"
            />
          </svg>
          <span className="absolute bottom-1 left-1.5 font-mono text-[9px] font-bold tracking-wide text-white/85">
            {isSpectating ? 'VIEW' : 'PAL ★'}
          </span>
        </div>
      </div>

      {/* === MODE VIEW (STANDBY SPECTATING DECK) === */}
      {isSpectating && (
        <div className="pointer-events-auto fixed inset-x-0 bottom-4 flex justify-center px-4 pb-safe sm:bottom-6">
          <div className="flex w-full max-w-xl flex-col gap-2.5 rounded-3xl border-2 border-[#F2B84B]/80 bg-[#0B182E]/95 p-3.5 text-white shadow-2xl sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F2B84B]/20 text-[#F2B84B]">
                <Eye className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-[#F2B84B] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0B182E] uppercase">
                    Mode View · Standby
                  </span>
                  <span className="text-xs font-semibold text-white/75">
                    Geser layar 360°
                  </span>
                </div>
                <p className="mt-0.5 truncate font-display text-sm font-bold text-[#FAF6EE]">
                  Memantau:{' '}
                  <span className="text-[#FDE047]">
                    {currentWatchedTarget
                      ? currentWatchedTarget.studentName
                      : 'Pohon PAL Tengah'}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeWatchTargets.length > 1 && (
                <button
                  type="button"
                  onClick={onCycleSpectateTarget}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-white/20 active:scale-95"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#F2B84B]" />
                  <span>Ganti Pantauan</span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleCameraMode}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#F2B84B]/50 bg-[#142747] px-3 py-2 text-xs font-bold text-[#FAF6EE] transition-colors hover:bg-[#1E3A68] active:scale-95"
              >
                <Camera className="h-3.5 w-3.5 text-[#F2B84B]" />
                <span>View: {cameraMode === 'far' ? 'Jauh' : 'Sedang'}</span>
              </button>

              <button
                type="button"
                onClick={onRespawnPlayAgain}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#059669] px-3.5 py-2 text-xs font-bold text-white shadow-md transition-colors hover:bg-[#047857] active:scale-95"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Main Lagi (Jauh dari PAL)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === ACTIVE IN-GAME CONTROLS === */}
      {isActiveInGame && (
        <>
          {/* Bottom-Left: 360° Mobile Analog Thumb Joystick */}
          <div className="pointer-events-auto fixed bottom-5 left-4 pb-safe sm:bottom-7 sm:left-7">
            <div
              ref={padRef}
              onPointerDown={(e) => {
                if (isHiding) return;
                pointerIdRef.current = e.pointerId;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                updateStickFromClient(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (pointerIdRef.current !== e.pointerId) return;
                updateStickFromClient(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (pointerIdRef.current === e.pointerId) resetStick();
              }}
              onPointerCancel={(e) => {
                if (pointerIdRef.current === e.pointerId) resetStick();
              }}
              className={`relative flex h-28 w-28 touch-none items-center justify-center rounded-full border-2 shadow-xl transition-opacity sm:h-32 sm:w-32 ${
                isHiding
                  ? 'border-white/20 bg-[#0B182E]/35 opacity-55'
                  : 'border-[#F2B84B]/55 bg-[#0B182E]/62'
              }`}
              aria-label="Kontrol gerak karakter"
            >
              <span className="pointer-events-none absolute top-2 text-[9px] font-bold text-white/45">
                ▲
              </span>
              <span className="pointer-events-none absolute bottom-2 text-[9px] font-bold text-white/45">
                ▼
              </span>
              <span className="pointer-events-none absolute left-2.5 text-[9px] font-bold text-white/45">
                ◀
              </span>
              <span className="pointer-events-none absolute right-2.5 text-[9px] font-bold text-white/45">
                ▶
              </span>

              <div
                className="pointer-events-none flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#FAF6EE] bg-[#F2B84B] shadow-md sm:h-14 sm:w-14"
                style={{
                  transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
                }}
              >
                <div className="h-4 w-4 rounded-full bg-[#0B182E]/25" />
              </div>
            </div>
            <p className="mt-1.5 hidden text-center text-[10px] font-semibold text-white drop-shadow sm:block">
              WASD · Shift Lari · Spasi Aksi · E Pintu · V View
            </p>
          </div>

          {/* Above Bottom-Right Mini-Map: Contextual Action Deck + Sprint Boost */}
          <div className="pointer-events-auto fixed right-4 bottom-32 flex flex-col items-end gap-2.5 pb-safe sm:right-6 sm:bottom-38">
            {/* 0. Tactical Sprint / Dash Boost ("Lari Cepat") */}
            {!isHiding && (
              <button
                type="button"
                disabled={stamina < 15 && !sprintActive}
                onPointerDown={() => {
                  if (stamina >= 15) {
                    soundEngine.playSprintBoost();
                    setSprintActive(true);
                  }
                }}
                onPointerUp={() => setSprintActive(false)}
                onPointerLeave={() => setSprintActive(false)}
                onPointerCancel={() => setSprintActive(false)}
                onClick={() => {
                  if (!sprintActive && stamina >= 20) {
                    soundEngine.playSprintBoost();
                    setSprintActive(true);
                    window.setTimeout(() => setSprintActive(false), 1800);
                  }
                }}
                className={`flex min-h-[46px] items-center gap-2.5 rounded-2xl border-2 px-4 py-2 text-left text-white shadow-xl transition-transform active:scale-95 disabled:opacity-50 ${
                  sprintActive
                    ? 'border-[#FDE047] bg-[#D97706]'
                    : 'border-[#F2B84B]/80 bg-[#0B182E]/94 hover:bg-[#142747]'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                    sprintActive
                      ? 'bg-[#FDE047] text-[#0B182E]'
                      : 'bg-[#F2B84B]/20 text-[#F2B84B]'
                  }`}
                >
                  <Zap className="h-4 w-4" />
                </span>
                <div className="min-w-[82px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs leading-tight font-bold">
                      {sprintActive ? 'Lari Cepat!' : 'Lari Cepat'}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-[#F2B84B] tabular-nums">
                      {stamina}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-white/15">
                    <div
                      className="h-full bg-[#F2B84B] transition-all duration-150"
                      style={{ width: `${stamina}%` }}
                    />
                  </div>
                </div>
              </button>
            )}

            {/* 1. Open / Close House Door Button */}
            {proximity.nearDoor && (
              <button
                type="button"
                onClick={() => onToggleDoor(proximity.nearDoor!)}
                className="flex min-h-[54px] items-center gap-2.5 rounded-2xl border-2 border-[#F2B84B] bg-[#0B182E]/94 px-4 py-2.5 text-left text-white shadow-xl transition-transform active:scale-95"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2B84B] text-[#0B182E]">
                  {proximity.nearDoor.isOpen ? (
                    <DoorClosed className="h-5 w-5" />
                  ) : (
                    <DoorOpen className="h-5 w-5" />
                  )}
                </span>
                <div className="pr-1">
                  <span className="block font-display text-sm leading-tight font-bold">
                    {proximity.nearDoor.isOpen ? 'Tutup Pintu' : 'Buka Pintu'}
                  </span>
                  <span className="block max-w-[140px] truncate text-[11px] text-white/75">
                    {proximity.nearDoor.label}
                  </span>
                </div>
              </button>
            )}

            {/* 2. Hider PAL! Action when touching Central Pohon PAL (+30 Poin & 3 Soal Bonus) */}
            {!isHiding && proximity.nearPalTree && (
              <button
                type="button"
                onClick={onPalTree}
                className="flex min-h-[64px] items-center gap-3 rounded-2xl border-2 border-[#FDE047] bg-[#059669] px-6 py-3 text-left text-white shadow-2xl transition-transform hover:bg-[#047857] active:scale-95"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDE047] text-[#064E3B]">
                  <Trees className="h-6 w-6" />
                </span>
                <div>
                  <span className="block font-display text-base leading-tight font-bold tracking-wide">
                    PAL! Pegang Pohon
                  </span>
                  <span className="block text-xs font-semibold text-[#FEF08A]">
                    +{HIDER_PAL_POINTS} Poin &amp; 3 Soal Bonus!
                  </span>
                </div>
              </button>
            )}

            {/* 3. Hider Hide / Exit Hiding Spot */}
            {isHiding && (
              <button
                type="button"
                onClick={() => onToggleHide(null)}
                className="flex min-h-[58px] items-center gap-2.5 rounded-2xl border-2 border-[#FAF6EE] bg-[#D97706] px-5 py-3 text-left text-white shadow-2xl transition-transform active:scale-95"
              >
                <LogOut className="h-5 w-5 shrink-0" />
                <div>
                  <span className="block font-display text-sm leading-tight font-bold">
                    Keluar Sembunyi
                  </span>
                  <span className="block max-w-[155px] truncate text-[11px] text-white/85">
                    {hidingSpotLabel || 'Tempat sembunyi'}
                  </span>
                </div>
              </button>
            )}

            {!isHiding && proximity.nearHidingSpot && (
              <button
                type="button"
                onClick={() => onToggleHide(proximity.nearHidingSpot)}
                className="flex min-h-[58px] items-center gap-2.5 rounded-2xl border-2 border-[#FAF6EE] bg-[#0D8A5F] px-5 py-3 text-left text-white shadow-2xl transition-transform active:scale-95"
              >
                <EyeOff className="h-5 w-5 shrink-0" />
                <div>
                  <span className="block font-display text-sm leading-tight font-bold">
                    Sembunyi di Sini
                  </span>
                  <span className="block max-w-[155px] truncate text-[11px] text-white/85">
                    {proximity.nearHidingSpot.label}
                  </span>
                </div>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
