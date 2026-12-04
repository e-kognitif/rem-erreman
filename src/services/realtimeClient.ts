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

async function parseJson<T>(res: Response): Promise<T> {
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

export async function apiStartSession(
  studentName: string,
  className: ClassRoom,
  avatar: AvatarConfig,
): Promise<StartSessionResponse> {
  const res = await fetch('/api/sessions/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ studentName, className, avatar }),
  });
  return parseJson<StartSessionResponse>(res);
}

export async function apiResumeSession(
  sessionId: string,
  sessionToken: string,
): Promise<ResumeSessionResponse> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/resume`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Token': sessionToken,
    },
  });
  return parseJson<ResumeSessionResponse>(res);
}

export async function apiSubmitAnswer(
  sessionId: string,
  sessionToken: string,
  payload: SubmitAnswerRequest,
): Promise<SubmitAnswerResponse> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/answer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Token': sessionToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJson<SubmitAnswerResponse>(res);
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
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/respawn`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Token': sessionToken,
    },
  });
  return parseJson(res);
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
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/finish`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Token': sessionToken,
    },
  });
  return parseJson(res);
}

export async function apiGetLeaderboard(): Promise<{
  leaderboard: LeaderboardEntry[];
  totalQuestions: number;
  updatedAt: string;
}> {
  const res = await fetch('/api/leaderboard');
  return parseJson(res);
}

export async function apiGetWorldState(): Promise<{
  doors: WorldDoorState[];
  players: RemotePlayerState[];
  round: RoundStateSnapshot;
  settings: TeacherSettings;
}> {
  const res = await fetch('/api/world/state');
  return parseJson(res);
}

export async function apiTeacherLogin(
  passcode: string,
): Promise<{ token: string; dashboard: TeacherDashboardPayload }> {
  const res = await fetch('/api/teacher/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  return parseJson(res);
}

export async function apiTeacherUpdateSettings(
  token: string,
  settings: Partial<TeacherSettings>,
): Promise<{ settings: TeacherSettings; dashboard: TeacherDashboardPayload }> {
  const res = await fetch('/api/teacher/settings', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(settings),
  });
  return parseJson(res);
}

export async function apiTeacherStartNewRound(
  token: string,
): Promise<{ ok: boolean; round: RoundStateSnapshot; dashboard: TeacherDashboardPayload }> {
  const res = await fetch('/api/teacher/new-round', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson(res);
}

export async function apiTeacherDeleteSession(
  token: string,
  sessionId: string,
): Promise<{ deleted: boolean; dashboard: TeacherDashboardPayload }> {
  const res = await fetch(`/api/teacher/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson(res);
}

export async function apiTeacherResetAll(
  token: string,
): Promise<{ ok: boolean; dashboard: TeacherDashboardPayload }> {
  const res = await fetch('/api/teacher/reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson(res);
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
  private teacherToken: string | null = null;
  private playerAuth: { sessionId: string; sessionToken: string } | null = null;
  private lastPose: { x: number; z: number; yaw: number } | null = null;
  private listeners: RealtimeListeners;

  constructor(listeners: RealtimeListeners) {
    this.listeners = listeners;
  }

  public connect(): void {
    this.closedManually = false;
    this.openSocket();
  }

  public setTeacherToken(token: string | null): void {
    this.teacherToken = token;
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
      if (this.playerAuth && this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'player:leave' }));
      }
      this.playerAuth = null;
      this.lastPose = null;
    }
  }

  public sendPlayerMove(x: number, z: number, yaw: number, speed: number): void {
    this.lastPose = { x, z, yaw };
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerAuth) {
      return;
    }
    this.ws.send(JSON.stringify({ type: 'player:move', x, z, yaw, speed }));
  }

  public sendToggleDoor(doorId: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerAuth) {
      return;
    }
    this.ws.send(JSON.stringify({ type: 'door:toggle', doorId }));
  }

  public sendHideState(isHiding: boolean, hidingSpotId: string | null): void {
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
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerAuth) {
      return;
    }
    this.ws.send(JSON.stringify({ type: 'player:pal' }));
  }

  public sendRespawn(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerAuth) {
      return;
    }
    this.ws.send(JSON.stringify({ type: 'player:respawn' }));
  }

  private openSocket(): void {
    if (typeof window === 'undefined' || this.closedManually) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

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
        this.listeners.onConnectionChange?.(false);
        this.ws = null;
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
    if (this.closedManually || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.retryDelay = Math.min(8000, Math.round(this.retryDelay * 1.6));
      this.openSocket();
    }, this.retryDelay);
  }

  public disconnect(): void {
    this.closedManually = true;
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
