import type {
  AvatarConfig,
  ClassRoom,
  ClientQuestion,
  FruitKind,
  FruitProjectileEvent,
  LeaderboardEntry,
  ParticipantStatus,
  QuizTriggerReason,
  RemotePlayerState,
  ResumeSessionResponse,
  RoundStateSnapshot,
  StartSessionResponse,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
  TeacherDashboardPayload,
  TeacherSettings,
  WorldDoorState,
} from '../shared/types';
import { peerMultiplayer } from './peerMultiplayer';
import { staticFallbackEngine } from './staticFallbackEngine';

const RAW_API_BASE =
  (typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.VITE_API_BASE_URL === 'string' &&
    import.meta.env.VITE_API_BASE_URL.trim()) ||
  '';

const API_BASE = RAW_API_BASE.replace(/\/+$/, '');

export function isKnownStaticHost(): boolean {
  if (API_BASE.length > 0) return false;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.github.io') ||
    host === 'github.io' ||
    window.location.protocol === 'file:'
  );
}

let forceStaticMode = isKnownStaticHost();

export function isStaticModeActive(): boolean {
  return forceStaticMode || peerMultiplayer.isHostRunning();
}

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

function isStaticFallbackError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: number }).status;
  return status === 404 || status === 405 || status === 501 || status === 0;
}

async function parseJson<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const err = new Error('Endpoint API tidak tersedia pada host statis.') as Error & {
      status?: number;
    };
    err.status = res.status || 404;
    throw err;
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const err = new Error(
      data.error || 'Terjadi gangguan koneksi ke server.',
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

async function withServerOrStatic<T>(
  serverFn: () => Promise<T>,
  staticFn: () => T | Promise<T>,
  preferStatic = false,
): Promise<T> {
  if (preferStatic || forceStaticMode) {
    return staticFn();
  }
  try {
    return await serverFn();
  } catch (err) {
    if (isStaticFallbackError(err)) {
      forceStaticMode = true;
      return staticFn();
    }
    throw err;
  }
}

export async function apiStartSession(
  studentName: string,
  className: ClassRoom,
  avatar: AvatarConfig,
): Promise<StartSessionResponse> {
  if (peerMultiplayer.isClientConnected()) {
    return peerMultiplayer.clientStartSession(studentName, className, avatar);
  }
  return withServerOrStatic(
    async () => {
      const res = await fetch(apiUrl('/api/sessions/start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentName, className, avatar }),
      });
      return parseJson<StartSessionResponse>(res);
    },
    () => staticFallbackEngine.startSession(studentName, className, avatar),
    peerMultiplayer.isHostRunning(),
  );
}

export async function apiResumeSession(
  sessionId: string,
  sessionToken: string,
): Promise<ResumeSessionResponse> {
  if (peerMultiplayer.isClientConnected()) {
    return peerMultiplayer.clientResumeSession(sessionId);
  }
  return withServerOrStatic(
    async () => {
      const res = await fetch(
        apiUrl(`/api/sessions/${encodeURIComponent(sessionId)}/resume`),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Token': sessionToken,
          },
        },
      );
      return parseJson<ResumeSessionResponse>(res);
    },
    () => staticFallbackEngine.resumeSession(sessionId),
    peerMultiplayer.isHostRunning(),
  );
}

export async function apiSubmitAnswer(
  sessionId: string,
  sessionToken: string,
  payload: SubmitAnswerRequest,
): Promise<SubmitAnswerResponse> {
  if (peerMultiplayer.isClientConnected()) {
    return peerMultiplayer.clientSubmitAnswer(sessionId, payload);
  }
  return withServerOrStatic(
    async () => {
      const res = await fetch(
        apiUrl(`/api/sessions/${encodeURIComponent(sessionId)}/answer`),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Token': sessionToken,
          },
          body: JSON.stringify(payload),
        },
      );
      return parseJson<SubmitAnswerResponse>(res);
    },
    () => staticFallbackEngine.submitAnswer(sessionId, payload),
    peerMultiplayer.isHostRunning(),
  );
}

export async function apiRespawnSession(
  sessionId: string,
  sessionToken: string,
): Promise<{
  ok: boolean;
  participantStatus: ParticipantStatus;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  players: RemotePlayerState[];
  round: RoundStateSnapshot;
}> {
  if (peerMultiplayer.isClientConnected()) {
    return peerMultiplayer.clientRespawnSession(sessionId);
  }
  return withServerOrStatic(
    async () => {
      const res = await fetch(
        apiUrl(`/api/sessions/${encodeURIComponent(sessionId)}/respawn`),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Token': sessionToken,
          },
        },
      );
      return parseJson(res);
    },
    () => staticFallbackEngine.respawnSession(sessionId),
    peerMultiplayer.isHostRunning(),
  );
}

export async function apiFinishSession(
  sessionId: string,
  sessionToken: string,
): Promise<{
  ok: boolean;
  score: number;
  gamePoints: number;
  correctCount: number;
  answeredCount: number;
  rank: number;
}> {
  if (peerMultiplayer.isClientConnected()) {
    return peerMultiplayer.clientFinishSession(sessionId);
  }
  return withServerOrStatic(
    async () => {
      const res = await fetch(
        apiUrl(`/api/sessions/${encodeURIComponent(sessionId)}/finish`),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Token': sessionToken,
          },
        },
      );
      return parseJson(res);
    },
    () => staticFallbackEngine.finishSession(sessionId),
    peerMultiplayer.isHostRunning(),
  );
}

export async function apiGetLeaderboard(): Promise<{
  leaderboard: LeaderboardEntry[];
  totalQuestions: number;
  updatedAt: string;
}> {
  if (peerMultiplayer.isClientConnected()) {
    return peerMultiplayer.rpcCall('getLeaderboard');
  }
  return withServerOrStatic(
    async () => {
      const res = await fetch(apiUrl('/api/leaderboard'));
      return parseJson(res);
    },
    () => staticFallbackEngine.getLeaderboard(),
    peerMultiplayer.isHostRunning(),
  );
}

export async function apiGetWorldState(): Promise<{
  doors: WorldDoorState[];
  players: RemotePlayerState[];
  round: RoundStateSnapshot;
  settings: TeacherSettings;
}> {
  if (peerMultiplayer.isClientConnected()) {
    return peerMultiplayer.rpcCall('getWorldState');
  }
  return withServerOrStatic(
    async () => {
      const res = await fetch(apiUrl('/api/world/state'));
      return parseJson(res);
    },
    () => staticFallbackEngine.getWorldState(),
    peerMultiplayer.isHostRunning(),
  );
}

export async function apiTeacherLogin(
  passcode: string,
): Promise<{ token: string; dashboard: TeacherDashboardPayload }> {
  return withServerOrStatic(
    async () => {
      const res = await fetch(apiUrl('/api/teacher/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      return parseJson(res);
    },
    () => staticFallbackEngine.teacherLogin(passcode),
    peerMultiplayer.isHostRunning(),
  );
}

export async function apiTeacherUpdateSettings(
  token: string,
  settings: Partial<TeacherSettings>,
): Promise<{ settings: TeacherSettings; dashboard: TeacherDashboardPayload }> {
  return withServerOrStatic(
    async () => {
      const res = await fetch(apiUrl('/api/teacher/settings'), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(settings),
      });
      return parseJson(res);
    },
    () => staticFallbackEngine.teacherUpdateSettings(settings),
    peerMultiplayer.isHostRunning() || token.startsWith('static-teacher-'),
  );
}

export async function apiTeacherStartNewRound(
  token: string,
): Promise<{ ok: boolean; round: RoundStateSnapshot; dashboard: TeacherDashboardPayload }> {
  return withServerOrStatic(
    async () => {
      const res = await fetch(apiUrl('/api/teacher/new-round'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      return parseJson(res);
    },
    () => staticFallbackEngine.teacherNewRound(),
    peerMultiplayer.isHostRunning() || token.startsWith('static-teacher-'),
  );
}

export async function apiTeacherDeleteSession(
  token: string,
  sessionId: string,
): Promise<{ deleted: boolean; dashboard: TeacherDashboardPayload }> {
  return withServerOrStatic(
    async () => {
      const res = await fetch(
        apiUrl(`/api/teacher/sessions/${encodeURIComponent(sessionId)}`),
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      return parseJson(res);
    },
    () => staticFallbackEngine.teacherDeleteSession(sessionId),
    peerMultiplayer.isHostRunning() || token.startsWith('static-teacher-'),
  );
}

export async function apiTeacherResetAll(
  token: string,
): Promise<{ ok: boolean; dashboard: TeacherDashboardPayload }> {
  return withServerOrStatic(
    async () => {
      const res = await fetch(apiUrl('/api/teacher/reset'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      return parseJson(res);
    },
    () => staticFallbackEngine.teacherResetAll(),
    peerMultiplayer.isHostRunning() || token.startsWith('static-teacher-'),
  );
}

export interface FruitHitEvent {
  seekerId: string;
  seekerName: string;
  targetId: string;
  targetName: string;
  fruitKind: FruitKind;
  spotLabel: string;
  pointsAwarded: number;
  quizReason?: QuizTriggerReason;
  quizQuestions?: ClientQuestion[];
}

export interface PlayerPalEvent {
  sessionId: string;
  studentName: string;
  pointsAwarded: number;
  gamePoints?: number;
  quizReason?: QuizTriggerReason;
  quizQuestions?: ClientQuestion[];
}

export interface RealtimeListeners {
  onLeaderboard: (entries: LeaderboardEntry[], updatedAt: string) => void;
  onWorldSnapshot?: (
    doors: WorldDoorState[],
    players: RemotePlayerState[],
    round?: RoundStateSnapshot,
    settings?: TeacherSettings,
  ) => void;
  onWorldPlayers?: (players: RemotePlayerState[]) => void;
  onDoorsUpdate?: (doors: WorldDoorState[]) => void;
  onRoundUpdate?: (round: RoundStateSnapshot) => void;
  onFruitThrown?: (projectile: FruitProjectileEvent) => void;
  onFruitHit?: (event: FruitHitEvent) => void;
  onPlayerPal?: (event: PlayerPalEvent) => void;
  onSettingsUpdate?: (settings: TeacherSettings) => void;
  onTeacherDashboard?: (dashboard: TeacherDashboardPayload) => void;
  onConnectionChange?: (connected: boolean) => void;
}

export class RealtimeConnection {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private retryDelay = 1000;
  private closedManually = false;
  private usingStatic = false;
  private usingPeerClient = false;
  private unsubPeerClient: (() => void) | null = null;
  private teacherToken: string | null = null;
  private playerAuth: { sessionId: string; sessionToken: string } | null = null;
  private lastPose: { x: number; z: number; yaw: number } | null = null;
  private listeners: RealtimeListeners;

  constructor(listeners: RealtimeListeners) {
    this.listeners = listeners;
  }

  public connect(): void {
    this.closedManually = false;
    if (peerMultiplayer.isClientConnected()) {
      this.enablePeerClientMode();
      return;
    }
    if (forceStaticMode) {
      this.activateStaticMode();
      return;
    }
    this.openSocket();
  }

  public enablePeerClientMode(): void {
    if (this.usingStatic) {
      staticFallbackEngine.unsubscribe(this.listeners);
      this.usingStatic = false;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    if (!this.usingPeerClient) {
      this.usingPeerClient = true;
      this.unsubPeerClient = peerMultiplayer.subscribeClientEvents(this.listeners);
    }
    this.listeners.onConnectionChange?.(peerMultiplayer.isClientConnected());
  }

  public disablePeerClientMode(): void {
    if (this.unsubPeerClient) {
      this.unsubPeerClient();
      this.unsubPeerClient = null;
    }
    this.usingPeerClient = false;
    if (!this.closedManually) {
      if (forceStaticMode) {
        this.activateStaticMode();
      } else if (!this.ws) {
        this.openSocket();
      }
    }
  }

  private activateStaticMode(): void {
    if (this.usingStatic || this.usingPeerClient) return;
    this.usingStatic = true;
    forceStaticMode = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    staticFallbackEngine.subscribe(this.listeners);
    if (this.playerAuth) {
      staticFallbackEngine.joinOrLeavePlayer(this.playerAuth.sessionId);
    }
  }

  public setTeacherToken(token: string | null): void {
    this.teacherToken = token;
    if (this.usingStatic || this.usingPeerClient) return;
    if (token && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'auth:teacher', token }));
    }
  }

  public joinPlayerSession(
    sessionId: string | null,
    sessionToken: string | null,
    initialPose?: { x: number; z: number; yaw: number },
  ): void {
    if (sessionId && sessionToken) {
      this.playerAuth = { sessionId, sessionToken };
      if (initialPose) this.lastPose = { ...initialPose };
      if (this.usingPeerClient || peerMultiplayer.isClientConnected()) {
        this.enablePeerClientMode();
        if (this.lastPose) {
          peerMultiplayer.sendClientEvent({
            type: 'player:move',
            sessionId,
            x: this.lastPose.x,
            z: this.lastPose.z,
            yaw: this.lastPose.yaw,
            speed: 0,
          });
        }
        return;
      }
      if (this.usingStatic || forceStaticMode || peerMultiplayer.isHostRunning()) {
        this.activateStaticMode();
        staticFallbackEngine.joinOrLeavePlayer(sessionId);
        return;
      }
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'player:join',
            sessionId,
            sessionToken,
            ...(this.lastPose ?? {}),
          }),
        );
      }
    } else {
      if (this.usingPeerClient) {
        if (this.playerAuth) {
          peerMultiplayer.sendClientEvent({
            type: 'player:leave',
            sessionId: this.playerAuth.sessionId,
          });
        }
      } else if (this.usingStatic) {
        staticFallbackEngine.joinOrLeavePlayer(null);
      } else if (this.playerAuth && this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'player:leave' }));
      }
      this.playerAuth = null;
      this.lastPose = null;
    }
  }

  public sendPlayerMove(x: number, z: number, yaw: number, speed: number): void {
    this.lastPose = { x, z, yaw };
    if (this.usingPeerClient && this.playerAuth) {
      peerMultiplayer.sendClientEvent({
        type: 'player:move',
        sessionId: this.playerAuth.sessionId,
        x,
        z,
        yaw,
        speed,
      });
      return;
    }
    if (this.usingStatic) {
      staticFallbackEngine.moveLocalPlayer(x, z, yaw, speed);
      return;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerAuth) {
      return;
    }
    this.ws.send(JSON.stringify({ type: 'player:move', x, z, yaw, speed }));
  }

  public sendToggleDoor(doorId: string): void {
    if (this.usingPeerClient && this.playerAuth) {
      peerMultiplayer.sendClientEvent({
        type: 'door:toggle',
        sessionId: this.playerAuth.sessionId,
        doorId,
      });
      return;
    }
    if (this.usingStatic) {
      staticFallbackEngine.toggleDoor(doorId);
      return;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerAuth) {
      return;
    }
    this.ws.send(JSON.stringify({ type: 'door:toggle', doorId }));
  }

  public sendHideState(isHiding: boolean, hidingSpotId: string | null): void {
    if (this.usingPeerClient && this.playerAuth) {
      peerMultiplayer.sendClientEvent({
        type: 'player:hide',
        sessionId: this.playerAuth.sessionId,
        isHiding,
        hidingSpotId,
      });
      return;
    }
    if (this.usingStatic) {
      staticFallbackEngine.setHideState(isHiding, hidingSpotId);
      return;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerAuth) {
      return;
    }
    this.ws.send(
      JSON.stringify({
        type: 'player:hide',
        isHiding,
        hidingSpotId,
      }),
    );
  }

  public sendPalTree(): void {
    if (this.usingPeerClient && this.playerAuth) {
      peerMultiplayer.sendClientEvent({
        type: 'player:pal',
        sessionId: this.playerAuth.sessionId,
      });
      return;
    }
    if (this.usingStatic) {
      staticFallbackEngine.triggerPalTree();
      return;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerAuth) {
      return;
    }
    this.ws.send(JSON.stringify({ type: 'player:pal' }));
  }

  public sendRespawn(): void {
    if (this.usingPeerClient && this.playerAuth) {
      peerMultiplayer.sendClientEvent({
        type: 'player:respawn',
        sessionId: this.playerAuth.sessionId,
      });
      return;
    }
    if (this.usingStatic) {
      if (this.playerAuth) {
        staticFallbackEngine.respawnSession(this.playerAuth.sessionId);
      }
      return;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerAuth) {
      return;
    }
    this.ws.send(JSON.stringify({ type: 'player:respawn' }));
  }

  private getWsUrl(): string {
    if (API_BASE.length > 0) {
      try {
        const parsed = new URL(API_BASE);
        const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${wsProto}//${parsed.host}/ws`;
      } catch {
        // Fallback to window host
      }
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  private openSocket(): void {
    if (typeof window === 'undefined' || this.closedManually || this.usingPeerClient) return;
    if (forceStaticMode) {
      this.activateStaticMode();
      return;
    }
    const url = this.getWsUrl();

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        this.retryDelay = 1000;
        this.listeners.onConnectionChange?.(true);
        if (this.teacherToken) {
          socket.send(
            JSON.stringify({ type: 'auth:teacher', token: this.teacherToken }),
          );
        }
        if (this.playerAuth) {
          socket.send(
            JSON.stringify({
              type: 'player:join',
              sessionId: this.playerAuth.sessionId,
              sessionToken: this.playerAuth.sessionToken,
              ...(this.lastPose ?? {}),
            }),
          );
        }
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            leaderboard?: LeaderboardEntry[];
            updatedAt?: string;
            doors?: WorldDoorState[];
            players?: RemotePlayerState[];
            round?: RoundStateSnapshot;
            seekerId?: string;
            seekerName?: string;
            targetId?: string;
            targetName?: string;
            spotLabel?: string;
            fruitKind?: FruitKind;
            pointsAwarded?: number;
            gamePoints?: number;
            quizReason?: QuizTriggerReason;
            quizQuestions?: ClientQuestion[];
            sessionId?: string;
            studentName?: string;
            projectile?: FruitProjectileEvent;
            settings?: TeacherSettings;
            dashboard?: TeacherDashboardPayload;
          };

          if (
            (msg.type === 'leaderboard:snapshot' ||
              msg.type === 'leaderboard:update') &&
            Array.isArray(msg.leaderboard)
          ) {
            this.listeners.onLeaderboard(
              msg.leaderboard,
              msg.updatedAt ?? new Date().toISOString(),
            );
          } else if (
            msg.type === 'world:snapshot' &&
            Array.isArray(msg.doors) &&
            Array.isArray(msg.players)
          ) {
            this.listeners.onWorldSnapshot?.(
              msg.doors,
              msg.players,
              msg.round,
              msg.settings,
            );
          } else if (msg.type === 'world:players' && Array.isArray(msg.players)) {
            this.listeners.onWorldPlayers?.(msg.players);
          } else if (msg.type === 'world:doors' && Array.isArray(msg.doors)) {
            this.listeners.onDoorsUpdate?.(msg.doors);
          } else if (msg.type === 'round:update' && msg.round) {
            this.listeners.onRoundUpdate?.(msg.round);
          } else if (msg.type === 'world:fruit_thrown' && msg.projectile) {
            this.listeners.onFruitThrown?.(msg.projectile);
          } else if (
            msg.type === 'world:fruit_hit' &&
            msg.targetId &&
            msg.targetName
          ) {
            this.listeners.onFruitHit?.({
              seekerId: msg.seekerId ?? '',
              seekerName: msg.seekerName ?? '',
              targetId: msg.targetId,
              targetName: msg.targetName,
              fruitKind: msg.fruitKind ?? 'mangga',
              spotLabel: msg.spotLabel ?? 'Lapangan Desa',
              pointsAwarded: msg.pointsAwarded ?? 5,
              quizReason: msg.quizReason,
              quizQuestions: Array.isArray(msg.quizQuestions)
                ? msg.quizQuestions
                : undefined,
            });
          } else if (
            msg.type === 'round:player_pal' &&
            msg.sessionId &&
            msg.studentName
          ) {
            this.listeners.onPlayerPal?.({
              sessionId: msg.sessionId,
              studentName: msg.studentName,
              pointsAwarded: msg.pointsAwarded ?? 30,
              gamePoints: msg.gamePoints,
              quizReason: msg.quizReason,
              quizQuestions: Array.isArray(msg.quizQuestions)
                ? msg.quizQuestions
                : undefined,
            });
          } else if (msg.type === 'settings:update' && msg.settings) {
            this.listeners.onSettingsUpdate?.(msg.settings);
          } else if (
            (msg.type === 'teacher:snapshot' || msg.type === 'teacher:update') &&
            msg.dashboard
          ) {
            this.listeners.onTeacherDashboard?.(msg.dashboard);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.ws = null;
        if (this.usingPeerClient) return;
        if (forceStaticMode) {
          this.activateStaticMode();
          return;
        }
        this.listeners.onConnectionChange?.(false);
        if (!this.closedManually) {
          this.scheduleReconnect();
        }
      };

      socket.onerror = () => {
        socket.close();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.closedManually || this.reconnectTimer !== null || this.usingPeerClient) return;
    if (forceStaticMode) {
      this.activateStaticMode();
      return;
    }
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.retryDelay = Math.min(8000, Math.round(this.retryDelay * 1.6));
      this.openSocket();
    }, this.retryDelay);
  }

  public disconnect(): void {
    this.closedManually = true;
    if (this.unsubPeerClient) {
      this.unsubPeerClient();
      this.unsubPeerClient = null;
    }
    this.usingPeerClient = false;
    if (this.usingStatic) {
      staticFallbackEngine.unsubscribe(this.listeners);
      this.usingStatic = false;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
