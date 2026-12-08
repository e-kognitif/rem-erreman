import Peer, { type DataConnection } from 'peerjs';
import type {
  AvatarConfig,
  ClassRoom,
  FruitProjectileEvent,
  LeaderboardEntry,
  ParticipantStatus,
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
import type { FruitHitEvent, PlayerPalEvent, RealtimeListeners } from './realtimeClient';
import { staticFallbackEngine } from './staticFallbackEngine';

const PEER_PREFIX = 'rem-erreman-room-';
const BEACON_PREFIX = 'rem-erreman-beacon-';
const HOST_ROOM_STORAGE_KEY = 'rem_erreman_host_room_code_v1';
const HOST_ROOM_ACTIVE_KEY = 'rem_erreman_host_active_v1';
const PUBLIC_ROOM_STORAGE_KEY = 'rem_erreman_public_room_v1';
const PUBLIC_ROOM_CHANNEL = 'rem_erreman_public_room_v1';
const STUDENT_LB_CACHE_KEY = 'rem_erreman_student_lb_cache_v1';
const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_BEACON_WATCHERS = 150;

const PEER_ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export interface PeerHostStatus {
  state: 'idle' | 'starting' | 'open' | 'error';
  roomCode: string | null;
  connectedPeers: number;
  error: string | null;
}

export interface PeerClientStatus {
  state: 'idle' | 'connecting' | 'connected' | 'error';
  roomCode: string | null;
  error: string | null;
}

export interface PublicActiveRoom {
  roomCode: string;
  connectedPeers: number;
  source: 'local-host' | 'same-browser' | 'beacon' | 'url';
  updatedAt: number;
}

interface StoredPublicRoomRecord {
  active: boolean;
  roomCode: string | null;
  connectedPeers: number;
  updatedAt: number;
}

type BeaconPacket = {
  type: 'beacon:state';
  active: boolean;
  roomCode: string | null;
  connectedPeers: number;
};

function computeSiteBeaconPeerId(): string {
  if (typeof window === 'undefined') return `${BEACON_PREFIX}default`;
  const host = (window.location.host || 'local').toLowerCase();
  const segments = window.location.pathname
    .replace(/\/index\.html$/i, '')
    .split('/')
    .filter(Boolean);
  // Strip trailing /docs so GitHub Pages root and /docs share the exact same beacon ID
  if (segments.length > 0 && segments[segments.length - 1].toLowerCase() === 'docs') {
    segments.pop();
  }
  const key = `${host}/${segments.join('/')}`.toLowerCase();
  // FNV-1a 32-bit hash -> clean 8-char hex PeerJS-safe suffix
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `${BEACON_PREFIX}${hex}`;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function generateRoomCode(length = 5): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

export function getSavedHostRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(HOST_ROOM_STORAGE_KEY);
    return saved ? normalizeRoomCode(saved) : null;
  } catch {
    return null;
  }
}

export function buildRoomShareUrl(roomCode: string): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.searchParams.set('room', normalizeRoomCode(roomCode));
  return url.toString();
}

export function readRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    return normalizeRoomCode(params.get('room') ?? '');
  } catch {
    return '';
  }
}

function saveStudentLeaderboardCache(entries: LeaderboardEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STUDENT_LB_CACHE_KEY,
      JSON.stringify({ updatedAt: new Date().toISOString(), leaderboard: entries }),
    );
  } catch {
    // Ignore storage errors
  }
}

type HostRpcRequest =
  | {
      type: 'rpc:req';
      reqId: string;
      method: 'startSession';
      args: { studentName: string; className: ClassRoom; avatar: AvatarConfig };
    }
  | {
      type: 'rpc:req';
      reqId: string;
      method: 'resumeSession';
      args: { sessionId: string };
    }
  | {
      type: 'rpc:req';
      reqId: string;
      method: 'submitAnswer';
      args: { sessionId: string; payload: SubmitAnswerRequest };
    }
  | {
      type: 'rpc:req';
      reqId: string;
      method: 'respawnSession';
      args: { sessionId: string };
    }
  | {
      type: 'rpc:req';
      reqId: string;
      method: 'finishSession';
      args: { sessionId: string };
    }
  | {
      type: 'rpc:req';
      reqId: string;
      method: 'getWorldState';
    }
  | {
      type: 'rpc:req';
      reqId: string;
      method: 'getLeaderboard';
    };

type ClientActionEvent =
  | { type: 'player:move'; sessionId: string; x: number; z: number; yaw: number; speed: number }
  | { type: 'door:toggle'; sessionId: string; doorId: string }
  | { type: 'player:hide'; sessionId: string; isHiding: boolean; hidingSpotId: string | null }
  | { type: 'player:pal'; sessionId: string }
  | { type: 'player:respawn'; sessionId: string }
  | { type: 'player:leave'; sessionId: string };

type HostBroadcastPacket =
  | {
      type: 'world:snapshot';
      doors: WorldDoorState[];
      players: RemotePlayerState[];
      round: RoundStateSnapshot;
      settings: TeacherSettings;
    }
  | { type: 'leaderboard:update'; leaderboard: LeaderboardEntry[]; updatedAt: string }
  | { type: 'world:players'; players: RemotePlayerState[] }
  | { type: 'world:doors'; doors: WorldDoorState[] }
  | { type: 'round:update'; round: RoundStateSnapshot }
  | { type: 'world:fruit_thrown'; projectile: FruitProjectileEvent }
  | { type: 'world:fruit_hit'; event: FruitHitEvent }
  | { type: 'round:player_pal'; event: PlayerPalEvent }
  | { type: 'settings:update'; settings: TeacherSettings }
  | { type: 'rpc:res'; reqId: string; ok: boolean; data?: unknown; error?: string };

interface HostPeerSlot {
  conn: DataConnection;
  sessionId: string | null;
}

class PeerMultiplayerManager {
  // === Teacher Host State ===
  private hostPeer: Peer | null = null;
  private hostConnections = new Map<string, HostPeerSlot>();
  private hostStatus: PeerHostStatus = {
    state: 'idle',
    roomCode: null,
    connectedPeers: 0,
    error: null,
  };
  private hostStatusListeners = new Set<(status: PeerHostStatus) => void>();
  private hostDashboardListeners = new Set<(dashboard: TeacherDashboardPayload) => void>();
  private hostEngineSub: RealtimeListeners | null = null;

  // === Student Client State ===
  private clientPeer: Peer | null = null;
  private clientConn: DataConnection | null = null;
  private clientStatus: PeerClientStatus = {
    state: 'idle',
    roomCode: null,
    error: null,
  };
  private clientStatusListeners = new Set<(status: PeerClientStatus) => void>();
  private clientEventListeners = new Set<RealtimeListeners>();
  private pendingRpcs = new Map<
    string,
    {
      resolve: (val: unknown) => void;
      reject: (err: Error) => void;
      timer: number;
    }
  >();

  // === Public Active Room Discovery (Cross-Device Beacon + Same-Browser Sync) ===
  private beaconPeer: Peer | null = null;
  private beaconConns = new Map<string, DataConnection>();
  private beaconHeartbeatTimer: number | null = null;
  private beaconRetryTimer: number | null = null;
  private publicChannel: BroadcastChannel | null = null;
  private publicRoomListeners = new Set<(room: PublicActiveRoom | null) => void>();
  private sameBrowserRoom: PublicActiveRoom | null = null;
  private beaconDiscoveredRoom: PublicActiveRoom | null = null;
  private urlRoomCode: string | null =
    typeof window !== 'undefined' ? readRoomCodeFromUrl() || null : null;
  private lastEmittedPublicKey = '';

  // Watcher state (only runs while front page is visible & not hosting)
  private isWatchingPublicRoom = false;
  private watcherPeer: Peer | null = null;
  private watcherConn: DataConnection | null = null;
  private watcherRetryTimer: number | null = null;
  private watcherRetryDelayMs = 3000;
  private storageListenerBound: ((e: StorageEvent) => void) | null = null;
  private visibilityListenerBound: (() => void) | null = null;
  private onlineListenerBound: (() => void) | null = null;

  // Persistent no-timeout host keep-alive state
  private hostKeepAliveTimer: number | null = null;
  private hostOnlineListenerBound: (() => void) | null = null;
  private hostShouldStayOpen = false;
  private autoRestoreAttempted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.sameBrowserRoom = this.readFreshSameBrowserRoom();
    }
  }

  // =========================================================================
  // TEACHER HOST MODE (Authoritative Room Host via PeerJS WebRTC)
  // =========================================================================

  public getHostStatus(): PeerHostStatus {
    return { ...this.hostStatus };
  }

  public isHostRunning(): boolean {
    return this.hostStatus.state === 'open' && Boolean(this.hostPeer);
  }

  public subscribeHostStatus(cb: (status: PeerHostStatus) => void): () => void {
    this.hostStatusListeners.add(cb);
    cb({ ...this.hostStatus });
    return () => {
      this.hostStatusListeners.delete(cb);
    };
  }

  public subscribeHostDashboard(cb: (dash: TeacherDashboardPayload) => void): () => void {
    this.hostDashboardListeners.add(cb);
    return () => {
      this.hostDashboardListeners.delete(cb);
    };
  }

  private updateHostStatus(partial: Partial<PeerHostStatus>): void {
    this.hostStatus = {
      ...this.hostStatus,
      ...partial,
      connectedPeers: this.hostConnections.size,
    };
    const snap = { ...this.hostStatus };
    this.hostStatusListeners.forEach((cb) => cb(snap));
    this.syncPublicRoomFromHost();
  }

  private broadcastToStudents(packet: HostBroadcastPacket): void {
    for (const slot of this.hostConnections.values()) {
      if (slot.conn.open) {
        try {
          slot.conn.send(packet);
        } catch {
          // Ignore broken channel until close event cleans it
        }
      }
    }
  }

  private ensureHostEngineSubscription(): void {
    if (this.hostEngineSub) return;
    this.hostEngineSub = {
      onLeaderboard: (entries, updatedAt) => {
        this.broadcastToStudents({
          type: 'leaderboard:update',
          leaderboard: entries,
          updatedAt,
        });
      },
      onWorldPlayers: (players) => {
        this.broadcastToStudents({ type: 'world:players', players });
      },
      onDoorsUpdate: (doors) => {
        this.broadcastToStudents({ type: 'world:doors', doors });
      },
      onRoundUpdate: (round) => {
        this.broadcastToStudents({ type: 'round:update', round });
      },
      onFruitThrown: (projectile) => {
        this.broadcastToStudents({ type: 'world:fruit_thrown', projectile });
      },
      onFruitHit: (event) => {
        this.broadcastToStudents({ type: 'world:fruit_hit', event });
      },
      onPlayerPal: (event) => {
        this.broadcastToStudents({ type: 'round:player_pal', event });
      },
      onSettingsUpdate: (settings) => {
        this.broadcastToStudents({ type: 'settings:update', settings });
      },
      onTeacherDashboard: (dashboard) => {
        this.hostDashboardListeners.forEach((cb) => cb(dashboard));
      },
    };
    staticFallbackEngine.setHostActive(true);
    staticFallbackEngine.subscribe(this.hostEngineSub);
  }

  public autoRestoreHostIfActive(): void {
    if (typeof window === 'undefined' || this.autoRestoreAttempted) return;
    this.autoRestoreAttempted = true;
    try {
      const wasActive = window.localStorage.getItem(HOST_ROOM_ACTIVE_KEY) === '1';
      const savedCode = getSavedHostRoomCode();
      if (wasActive && savedCode && !this.isHostRunning() && this.hostStatus.state === 'idle') {
        void this.startHost(savedCode).catch(() => {
          // Retry silently on network recovery if initial startup attempt failed
        });
      }
    } catch {
      // Ignore storage access errors
    }
  }

  public async startHost(requestedCode?: string): Promise<string> {
    this.stopHost(false);
    const isCustom = Boolean(requestedCode && normalizeRoomCode(requestedCode).length >= 4);
    const code = isCustom
      ? normalizeRoomCode(requestedCode!)
      : getSavedHostRoomCode() || generateRoomCode(5);

    this.hostShouldStayOpen = true;
    this.updateHostStatus({
      state: 'starting',
      roomCode: code,
      error: null,
    });

    return this.openHostPeer(code, !isCustom, 0);
  }

  private openHostPeer(
    code: string,
    allowRetryWithNewCode: boolean,
    attempt: number,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const peerId = `${PEER_PREFIX}${code}`;
      let settled = false;

      const peer = new Peer(peerId, {
        debug: 0,
        config: PEER_ICE_CONFIG,
      });
      this.hostPeer = peer;

      const timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          peer.destroy();
        } catch {
          // Ignore
        }
        const msg = 'Gagal menghubungi server sinyal PeerJS. Periksa koneksi internet Anda.';
        this.updateHostStatus({ state: 'error', roomCode: null, error: msg });
        reject(new Error(msg));
      }, 12000);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        try {
          window.localStorage.setItem(HOST_ROOM_STORAGE_KEY, code);
          window.localStorage.setItem(HOST_ROOM_ACTIVE_KEY, '1');
        } catch {
          // Ignore
        }
        this.hostShouldStayOpen = true;
        this.ensureHostEngineSubscription();
        this.updateHostStatus({
          state: 'open',
          roomCode: code,
          error: null,
        });
        this.startPublicBeacon();
        this.startHostKeepAlive();
        resolve(code);
      });

      peer.on('connection', (conn) => {
        this.attachIncomingStudentConnection(conn);
      });

      peer.on('disconnected', () => {
        if (this.hostPeer === peer && !peer.destroyed) {
          try {
            peer.reconnect();
          } catch {
            // Ignore reconnect errors
          }
        }
      });

      peer.on('error', (err: Error & { type?: string }) => {
        const errType = err?.type ?? '';
        if (!settled) {
          window.clearTimeout(timeout);
          if (errType === 'unavailable-id' && allowRetryWithNewCode && attempt < 3) {
            settled = true;
            try {
              peer.destroy();
            } catch {
              // Ignore
            }
            const freshCode = generateRoomCode(5);
            this.openHostPeer(freshCode, true, attempt + 1)
              .then(resolve)
              .catch(reject);
            return;
          }
          settled = true;
          const msg =
            errType === 'unavailable-id'
              ? `Kode Room ${code} sedang dipakai perangkat lain. Klik Acak Kode.`
              : 'Koneksi Host P2P terganggu. Pastikan internet aktif lalu coba lagi.';
          this.updateHostStatus({ state: 'error', roomCode: null, error: msg });
          reject(new Error(msg));
        } else if (errType === 'network' || errType === 'server-error') {
          this.updateHostStatus({
            error: 'Sinyal PeerJS sempat putus, mencoba menyambung ulang...',
          });
        }
      });
    });
  }

  private attachIncomingStudentConnection(conn: DataConnection): void {
    const connKey = conn.connectionId || conn.peer;
    const slot: HostPeerSlot = { conn, sessionId: null };
    this.hostConnections.set(connKey, slot);
    this.updateHostStatus({});

    conn.on('open', () => {
      const world = staticFallbackEngine.getWorldState();
      const lb = staticFallbackEngine.getLeaderboard();
      try {
        conn.send({
          type: 'world:snapshot',
          doors: world.doors,
          players: world.players,
          round: world.round,
          settings: world.settings,
        } satisfies HostBroadcastPacket);
        conn.send({
          type: 'leaderboard:update',
          leaderboard: lb.leaderboard,
          updatedAt: lb.updatedAt,
        } satisfies HostBroadcastPacket);
      } catch {
        // Ignore send errors on closing channel
      }
      this.updateHostStatus({});
    });

    conn.on('data', (raw) => {
      this.handleHostIncomingMessage(slot, raw);
    });

    const cleanup = () => {
      if (!this.hostConnections.has(connKey)) return;
      this.hostConnections.delete(connKey);
      if (slot.sessionId) {
        staticFallbackEngine.removeLivePlayer(slot.sessionId);
      }
      this.updateHostStatus({});
    };

    conn.on('close', cleanup);
    conn.on('error', cleanup);
  }

  private handleHostIncomingMessage(slot: HostPeerSlot, raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as HostRpcRequest | ClientActionEvent;

    if (msg.type === 'rpc:req' && typeof msg.reqId === 'string') {
      try {
        let data: unknown;
        switch (msg.method) {
          case 'startSession': {
            const res = staticFallbackEngine.startSession(
              msg.args.studentName,
              msg.args.className,
              msg.args.avatar,
              false,
            );
            slot.sessionId = res.sessionId;
            data = res;
            break;
          }
          case 'resumeSession': {
            const res = staticFallbackEngine.resumeSession(msg.args.sessionId, false);
            slot.sessionId = res.sessionId;
            data = res;
            break;
          }
          case 'submitAnswer': {
            data = staticFallbackEngine.submitAnswer(msg.args.sessionId, msg.args.payload);
            break;
          }
          case 'respawnSession': {
            data = staticFallbackEngine.respawnSession(msg.args.sessionId);
            break;
          }
          case 'finishSession': {
            data = staticFallbackEngine.finishSession(msg.args.sessionId);
            if (slot.sessionId === msg.args.sessionId) {
              slot.sessionId = null;
            }
            break;
          }
          case 'getWorldState': {
            data = staticFallbackEngine.getWorldState();
            break;
          }
          case 'getLeaderboard': {
            data = staticFallbackEngine.getLeaderboard();
            break;
          }
          default:
            throw new Error('Perintah room tidak dikenali.');
        }
        slot.conn.send({
          type: 'rpc:res',
          reqId: msg.reqId,
          ok: true,
          data,
        } satisfies HostBroadcastPacket);
      } catch (err) {
        slot.conn.send({
          type: 'rpc:res',
          reqId: msg.reqId,
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal memproses permintaan room.',
        } satisfies HostBroadcastPacket);
      }
      return;
    }

    // Fire-and-forget live game events from student
    const sid = slot.sessionId || ('sessionId' in msg ? msg.sessionId : null);
    if (!sid) return;

    if (msg.type === 'player:move') {
      staticFallbackEngine.movePlayer(sid, msg.x, msg.z, msg.yaw, msg.speed);
    } else if (msg.type === 'door:toggle' && typeof msg.doorId === 'string') {
      staticFallbackEngine.toggleDoor(msg.doorId, sid);
    } else if (msg.type === 'player:hide') {
      staticFallbackEngine.setHideState(Boolean(msg.isHiding), msg.hidingSpotId ?? null, sid);
    } else if (msg.type === 'player:pal') {
      staticFallbackEngine.triggerPalTree(sid);
    } else if (msg.type === 'player:respawn') {
      try {
        staticFallbackEngine.respawnSession(sid);
      } catch {
        // Ignore if session missing
      }
    } else if (msg.type === 'player:leave') {
      staticFallbackEngine.removeLivePlayer(sid);
      slot.sessionId = null;
    }
  }

  private startHostKeepAlive(): void {
    if (typeof window === 'undefined') return;
    this.stopHostKeepAlive();

    const ensureAlive = () => {
      if (!this.hostShouldStayOpen) return;
      if (this.hostPeer && !this.hostPeer.destroyed) {
        if (this.hostPeer.disconnected) {
          try {
            this.hostPeer.reconnect();
          } catch {
            // Ignore reconnect errors
          }
        }
      } else if (this.hostStatus.roomCode) {
        void this.openHostPeer(this.hostStatus.roomCode, false, 0).catch(() => {});
      }

      if (this.isHostRunning()) {
        if (this.beaconPeer && !this.beaconPeer.destroyed) {
          if (this.beaconPeer.disconnected) {
            try {
              this.beaconPeer.reconnect();
            } catch {
              // Ignore
            }
          }
        } else {
          this.startPublicBeacon(0);
        }
      }
    };

    this.hostKeepAliveTimer = window.setInterval(ensureAlive, 18_000);
    this.hostOnlineListenerBound = ensureAlive;
    window.addEventListener('online', ensureAlive);
    document.addEventListener('visibilitychange', ensureAlive);
  }

  private stopHostKeepAlive(): void {
    if (this.hostKeepAliveTimer !== null) {
      window.clearInterval(this.hostKeepAliveTimer);
      this.hostKeepAliveTimer = null;
    }
    if (this.hostOnlineListenerBound && typeof window !== 'undefined') {
      window.removeEventListener('online', this.hostOnlineListenerBound);
      document.removeEventListener('visibilitychange', this.hostOnlineListenerBound);
      this.hostOnlineListenerBound = null;
    }
  }

  public stopHost(explicitClose = true): void {
    if (explicitClose) {
      this.hostShouldStayOpen = false;
      try {
        window.localStorage.removeItem(HOST_ROOM_ACTIVE_KEY);
      } catch {
        // Ignore
      }
    }
    this.stopHostKeepAlive();

    for (const slot of this.hostConnections.values()) {
      try {
        slot.conn.close();
      } catch {
        // Ignore
      }
    }
    this.hostConnections.clear();

    if (this.hostEngineSub) {
      staticFallbackEngine.unsubscribe(this.hostEngineSub);
      this.hostEngineSub = null;
    }
    staticFallbackEngine.setHostActive(false);

    this.stopPublicBeacon();

    if (this.hostPeer) {
      try {
        this.hostPeer.destroy();
      } catch {
        // Ignore
      }
      this.hostPeer = null;
    }

    this.updateHostStatus({
      state: 'idle',
      roomCode: null,
      error: null,
    });
  }

  // =========================================================================
  // STUDENT CLIENT MODE (Joins Teacher Host Room via Room Code)
  // =========================================================================

  public getClientStatus(): PeerClientStatus {
    return { ...this.clientStatus };
  }

  public isClientConnected(): boolean {
    return (
      this.clientStatus.state === 'connected' &&
      Boolean(this.clientConn && this.clientConn.open)
    );
  }

  public getJoinedRoomCode(): string | null {
    return this.isClientConnected() ? this.clientStatus.roomCode : null;
  }

  public subscribeClientStatus(cb: (status: PeerClientStatus) => void): () => void {
    this.clientStatusListeners.add(cb);
    cb({ ...this.clientStatus });
    return () => {
      this.clientStatusListeners.delete(cb);
    };
  }

  public subscribeClientEvents(listener: RealtimeListeners): () => void {
    this.clientEventListeners.add(listener);
    return () => {
      this.clientEventListeners.delete(listener);
    };
  }

  private updateClientStatus(partial: Partial<PeerClientStatus>): void {
    this.clientStatus = { ...this.clientStatus, ...partial };
    const snap = { ...this.clientStatus };
    this.clientStatusListeners.forEach((cb) => cb(snap));
  }

  public async connectToRoom(rawRoomCode: string): Promise<void> {
    const code = normalizeRoomCode(rawRoomCode);
    if (code.length < 4) {
      throw new Error('Kode Room minimal 4 huruf/angka.');
    }

    // Reuse existing open connection if already connected to the same room
    if (
      this.clientStatus.state === 'connected' &&
      this.clientStatus.roomCode === code &&
      this.clientConn?.open
    ) {
      return;
    }

    this.disconnectClient();
    this.updateClientStatus({ state: 'connecting', roomCode: code, error: null });

    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer({
        debug: 0,
        config: PEER_ICE_CONFIG,
      });
      this.clientPeer = peer;

      const timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.disconnectClient();
        const msg = `Room ${code} tidak merespons. Pastikan Guru sudah klik "Buka Room Kelas" di Dashboard Guru.`;
        this.updateClientStatus({ state: 'error', roomCode: null, error: msg });
        reject(new Error(msg));
      }, 12000);

      peer.on('open', () => {
        const conn = peer.connect(`${PEER_PREFIX}${code}`, {
          reliable: true,
        });
        this.clientConn = conn;

        conn.on('open', () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          this.updateClientStatus({
            state: 'connected',
            roomCode: code,
            error: null,
          });
          this.clientEventListeners.forEach((l) => l.onConnectionChange?.(true));
          resolve();
        });

        conn.on('data', (raw) => {
          this.handleClientIncomingPacket(raw);
        });

        conn.on('close', () => {
          if (this.clientConn !== conn) return;
          this.rejectAllPendingRpcs('Koneksi ke Room Guru terputus.');
          this.clientConn = null;
          this.updateClientStatus({
            state: 'idle',
            roomCode: null,
            error: 'Koneksi ke Room Guru berakhir.',
          });
          this.clientEventListeners.forEach((l) => l.onConnectionChange?.(false));
        });

        conn.on('error', () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            this.disconnectClient();
            const msg = `Tidak dapat terhubung ke Room ${code}. Periksa kembali Kode Room dari Guru.`;
            this.updateClientStatus({ state: 'error', roomCode: null, error: msg });
            reject(new Error(msg));
          }
        });
      });

      peer.on('error', (err: Error & { type?: string }) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          this.disconnectClient();
          const msg =
            err?.type === 'peer-unavailable'
              ? `Room ${code} tidak ditemukan. Pastikan Guru sudah membuka Room Kelas.`
              : 'Gagal menyambung PeerJS P2P. Periksa koneksi internet perangkat.';
          this.updateClientStatus({ state: 'error', roomCode: null, error: msg });
          reject(new Error(msg));
        }
      });
    });
  }

  private handleClientIncomingPacket(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const packet = raw as HostBroadcastPacket;

    if (packet.type === 'rpc:res') {
      const pending = this.pendingRpcs.get(packet.reqId);
      if (!pending) return;
      this.pendingRpcs.delete(packet.reqId);
      window.clearTimeout(pending.timer);
      if (packet.ok) {
        pending.resolve(packet.data);
      } else {
        pending.reject(new Error(packet.error || 'Gagal memproses data di Room Guru.'));
      }
      return;
    }

    if (packet.type === 'world:snapshot') {
      this.clientEventListeners.forEach((l) =>
        l.onWorldSnapshot?.(packet.doors, packet.players, packet.round, packet.settings),
      );
    } else if (packet.type === 'leaderboard:update') {
      saveStudentLeaderboardCache(packet.leaderboard);
      this.clientEventListeners.forEach((l) =>
        l.onLeaderboard(packet.leaderboard, packet.updatedAt),
      );
    } else if (packet.type === 'world:players') {
      this.clientEventListeners.forEach((l) => l.onWorldPlayers?.(packet.players));
    } else if (packet.type === 'world:doors') {
      this.clientEventListeners.forEach((l) => l.onDoorsUpdate?.(packet.doors));
    } else if (packet.type === 'round:update') {
      this.clientEventListeners.forEach((l) => l.onRoundUpdate?.(packet.round));
    } else if (packet.type === 'world:fruit_thrown') {
      this.clientEventListeners.forEach((l) => l.onFruitThrown?.(packet.projectile));
    } else if (packet.type === 'world:fruit_hit') {
      this.clientEventListeners.forEach((l) => l.onFruitHit?.(packet.event));
    } else if (packet.type === 'round:player_pal') {
      this.clientEventListeners.forEach((l) => l.onPlayerPal?.(packet.event));
    } else if (packet.type === 'settings:update') {
      this.clientEventListeners.forEach((l) => l.onSettingsUpdate?.(packet.settings));
    }
  }

  private rejectAllPendingRpcs(reason: string): void {
    for (const [id, item] of this.pendingRpcs.entries()) {
      window.clearTimeout(item.timer);
      item.reject(new Error(reason));
      this.pendingRpcs.delete(id);
    }
  }

  public rpcCall<T>(
    method: HostRpcRequest['method'],
    args?: Record<string, unknown>,
  ): Promise<T> {
    if (!this.clientConn || !this.clientConn.open) {
      return Promise.reject(new Error('Belum terhubung ke Room Guru.'));
    }
    const reqId = `rpc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pendingRpcs.delete(reqId);
        reject(new Error('Permintaan ke Room Guru melewati batas waktu.'));
      }, 10000);

      this.pendingRpcs.set(reqId, {
        resolve: resolve as (val: unknown) => void,
        reject,
        timer,
      });

      try {
        this.clientConn!.send({
          type: 'rpc:req',
          reqId,
          method,
          ...(args ? { args } : {}),
        });
      } catch (err) {
        window.clearTimeout(timer);
        this.pendingRpcs.delete(reqId);
        reject(err instanceof Error ? err : new Error('Gagal mengirim data ke Room Guru.'));
      }
    });
  }

  public sendClientEvent(event: ClientActionEvent): void {
    if (!this.clientConn || !this.clientConn.open) return;
    try {
      this.clientConn.send(event);
    } catch {
      // Ignore transient send errors
    }
  }

  public disconnectClient(): void {
    this.rejectAllPendingRpcs('Keluar dari Room.');
    if (this.clientConn) {
      try {
        this.clientConn.close();
      } catch {
        // Ignore
      }
      this.clientConn = null;
    }
    if (this.clientPeer) {
      try {
        this.clientPeer.destroy();
      } catch {
        // Ignore
      }
      this.clientPeer = null;
    }
    this.updateClientStatus({ state: 'idle', roomCode: null, error: null });
  }

  // Typed RPC shortcuts for realtimeClient.ts
  public clientStartSession(
    studentName: string,
    className: ClassRoom,
    avatar: AvatarConfig,
  ): Promise<StartSessionResponse> {
    return this.rpcCall<StartSessionResponse>('startSession', {
      studentName,
      className,
      avatar,
    });
  }

  public clientResumeSession(sessionId: string): Promise<ResumeSessionResponse> {
    return this.rpcCall<ResumeSessionResponse>('resumeSession', { sessionId });
  }

  public clientSubmitAnswer(
    sessionId: string,
    payload: SubmitAnswerRequest,
  ): Promise<SubmitAnswerResponse> {
    return this.rpcCall<SubmitAnswerResponse>('submitAnswer', { sessionId, payload });
  }

  public clientRespawnSession(sessionId: string): Promise<{
    ok: boolean;
    participantStatus: ParticipantStatus;
    spawnX: number;
    spawnZ: number;
    spawnYaw: number;
    players: RemotePlayerState[];
    round: RoundStateSnapshot;
  }> {
    return this.rpcCall('respawnSession', { sessionId });
  }

  public clientFinishSession(sessionId: string): Promise<{
    ok: boolean;
    score: number;
    gamePoints: number;
    correctCount: number;
    answeredCount: number;
    rank: number;
  }> {
    return this.rpcCall('finishSession', { sessionId });
  }

  // =========================================================================
  // PUBLIC ACTIVE ROOM DISCOVERY (Auto-show active Room Code on Front Page)
  // =========================================================================

  public getPublicActiveRoom(): PublicActiveRoom | null {
    if (this.hostStatus.state === 'open' && this.hostStatus.roomCode) {
      return {
        roomCode: this.hostStatus.roomCode,
        connectedPeers: this.hostStatus.connectedPeers,
        source: 'local-host',
        updatedAt: Date.now(),
      };
    }
    if (this.sameBrowserRoom) {
      return { ...this.sameBrowserRoom };
    }
    if (this.beaconDiscoveredRoom) {
      return { ...this.beaconDiscoveredRoom };
    }
    if (this.urlRoomCode) {
      return {
        roomCode: this.urlRoomCode,
        connectedPeers: 0,
        source: 'url',
        updatedAt: Date.now(),
      };
    }
    return null;
  }

  public subscribePublicRoom(
    cb: (room: PublicActiveRoom | null) => void,
  ): () => void {
    this.publicRoomListeners.add(cb);
    cb(this.getPublicActiveRoom());
    return () => {
      this.publicRoomListeners.delete(cb);
    };
  }

  private notifyPublicRoomListeners(): void {
    const current = this.getPublicActiveRoom();
    const key = current
      ? `${current.roomCode}|${current.connectedPeers}|${current.source}`
      : 'none';
    if (key === this.lastEmittedPublicKey) return;
    this.lastEmittedPublicKey = key;
    this.publicRoomListeners.forEach((cb) => cb(current ? { ...current } : null));
  }

  private ensurePublicChannel(): BroadcastChannel | null {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return null;
    }
    if (!this.publicChannel) {
      try {
        this.publicChannel = new BroadcastChannel(PUBLIC_ROOM_CHANNEL);
        this.publicChannel.onmessage = (evt: MessageEvent<StoredPublicRoomRecord>) => {
          const data = evt.data;
          if (!data || typeof data !== 'object') return;
          if (data.active && typeof data.roomCode === 'string' && data.roomCode.length >= 4) {
            this.sameBrowserRoom = {
              roomCode: normalizeRoomCode(data.roomCode),
              connectedPeers: Number(data.connectedPeers) || 0,
              source: 'same-browser',
              updatedAt: Date.now(),
            };
          } else {
            this.sameBrowserRoom = null;
          }
          this.notifyPublicRoomListeners();
        };
      } catch {
        this.publicChannel = null;
      }
    }
    return this.publicChannel;
  }

  private readFreshSameBrowserRoom(): PublicActiveRoom | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(PUBLIC_ROOM_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<StoredPublicRoomRecord>;
      if (
        parsed.active &&
        typeof parsed.roomCode === 'string' &&
        parsed.roomCode.length >= 4
      ) {
        return {
          roomCode: normalizeRoomCode(parsed.roomCode),
          connectedPeers: Number(parsed.connectedPeers) || 0,
          source: 'same-browser',
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        };
      }
    } catch {
      // Ignore storage read errors
    }
    return null;
  }

  private writeSameBrowserRoom(
    active: boolean,
    roomCode: string | null,
    connectedPeers: number,
  ): void {
    if (typeof window === 'undefined') return;
    const record: StoredPublicRoomRecord = {
      active,
      roomCode,
      connectedPeers,
      updatedAt: Date.now(),
    };
    try {
      if (active && roomCode) {
        window.localStorage.setItem(PUBLIC_ROOM_STORAGE_KEY, JSON.stringify(record));
      } else {
        window.localStorage.removeItem(PUBLIC_ROOM_STORAGE_KEY);
      }
    } catch {
      // Ignore storage write errors
    }
    const ch = this.ensurePublicChannel();
    if (ch) {
      try {
        ch.postMessage(record);
      } catch {
        // Ignore broadcast errors
      }
    }
  }

  private syncPublicRoomFromHost(): void {
    const isOpen = this.hostStatus.state === 'open' && Boolean(this.hostStatus.roomCode);
    if (isOpen && this.hostStatus.roomCode) {
      this.writeSameBrowserRoom(true, this.hostStatus.roomCode, this.hostStatus.connectedPeers);
      this.broadcastPublicBeacon({
        type: 'beacon:state',
        active: true,
        roomCode: this.hostStatus.roomCode,
        connectedPeers: this.hostStatus.connectedPeers,
      });
    } else if (this.hostStatus.state === 'idle' || this.hostStatus.state === 'error') {
      this.writeSameBrowserRoom(false, null, 0);
      this.broadcastPublicBeacon({
        type: 'beacon:state',
        active: false,
        roomCode: null,
        connectedPeers: 0,
      });
    }
    this.notifyPublicRoomListeners();
  }

  private broadcastPublicBeacon(packet: BeaconPacket): void {
    for (const conn of this.beaconConns.values()) {
      if (conn.open) {
        try {
          conn.send(packet);
        } catch {
          // Ignore closing channel
        }
      }
    }
  }

  private startPublicBeacon(retryAttempt = 0): void {
    if (typeof window === 'undefined' || !this.isHostRunning()) return;

    // Keep same-browser storage heartbeat fresh every 12 seconds
    if (this.beaconHeartbeatTimer !== null) {
      window.clearInterval(this.beaconHeartbeatTimer);
    }
    this.beaconHeartbeatTimer = window.setInterval(() => {
      if (this.isHostRunning() && this.hostStatus.roomCode) {
        this.writeSameBrowserRoom(true, this.hostStatus.roomCode, this.hostStatus.connectedPeers);
      }
    }, 12_000);

    // If beacon peer is already alive & open, just broadcast the latest room code
    if (this.beaconPeer && !this.beaconPeer.destroyed && this.beaconPeer.open) {
      this.syncPublicRoomFromHost();
      return;
    }

    if (this.beaconRetryTimer !== null) {
      window.clearTimeout(this.beaconRetryTimer);
      this.beaconRetryTimer = null;
    }

    const beaconId = computeSiteBeaconPeerId();
    const peer = new Peer(beaconId, {
      debug: 0,
      config: PEER_ICE_CONFIG,
    });
    this.beaconPeer = peer;

    peer.on('open', () => {
      if (this.beaconPeer !== peer) {
        try {
          peer.destroy();
        } catch {
          // Ignore
        }
        return;
      }
      this.syncPublicRoomFromHost();
    });

    peer.on('connection', (conn) => {
      if (this.beaconPeer !== peer) return;
      const key = conn.connectionId || conn.peer;
      // Enforce lightweight watcher cap
      if (this.beaconConns.size >= MAX_BEACON_WATCHERS) {
        const oldestKey = this.beaconConns.keys().next().value;
        if (oldestKey) {
          const old = this.beaconConns.get(oldestKey);
          this.beaconConns.delete(oldestKey);
          try {
            old?.close();
          } catch {
            // Ignore
          }
        }
      }
      this.beaconConns.set(key, conn);

      conn.on('open', () => {
        const isOpen = this.hostStatus.state === 'open' && Boolean(this.hostStatus.roomCode);
        try {
          conn.send({
            type: 'beacon:state',
            active: isOpen,
            roomCode: isOpen ? this.hostStatus.roomCode : null,
            connectedPeers: isOpen ? this.hostStatus.connectedPeers : 0,
          } satisfies BeaconPacket);
        } catch {
          // Ignore
        }
      });

      const removeConn = () => {
        this.beaconConns.delete(key);
      };
      conn.on('close', removeConn);
      conn.on('error', removeConn);
    });

    peer.on('disconnected', () => {
      if (this.beaconPeer === peer && !peer.destroyed && this.isHostRunning()) {
        try {
          peer.reconnect();
        } catch {
          // Ignore
        }
      }
    });

    peer.on('error', (err: Error & { type?: string }) => {
      // Best-effort non-blocking beacon: never disturb the main host room
      if (this.beaconPeer !== peer) return;
      if (err?.type === 'unavailable-id' && retryAttempt < 2 && this.isHostRunning()) {
        try {
          peer.destroy();
        } catch {
          // Ignore
        }
        this.beaconPeer = null;
        this.beaconRetryTimer = window.setTimeout(() => {
          this.beaconRetryTimer = null;
          this.startPublicBeacon(retryAttempt + 1);
        }, 1600);
      }
    });
  }

  private stopPublicBeacon(): void {
    if (this.beaconHeartbeatTimer !== null) {
      window.clearInterval(this.beaconHeartbeatTimer);
      this.beaconHeartbeatTimer = null;
    }
    if (this.beaconRetryTimer !== null) {
      window.clearTimeout(this.beaconRetryTimer);
      this.beaconRetryTimer = null;
    }
    this.broadcastPublicBeacon({
      type: 'beacon:state',
      active: false,
      roomCode: null,
      connectedPeers: 0,
    });
    for (const conn of this.beaconConns.values()) {
      try {
        conn.close();
      } catch {
        // Ignore
      }
    }
    this.beaconConns.clear();
    if (this.beaconPeer) {
      try {
        this.beaconPeer.destroy();
      } catch {
        // Ignore
      }
      this.beaconPeer = null;
    }
    this.writeSameBrowserRoom(false, null, 0);
  }

  public startPublicRoomWatch(): void {
    if (typeof window === 'undefined' || this.isWatchingPublicRoom) return;
    this.isWatchingPublicRoom = true;
    this.watcherRetryDelayMs = 3500;
    this.ensurePublicChannel();

    // Sync from localStorage across same-browser tabs
    this.sameBrowserRoom = this.readFreshSameBrowserRoom();
    this.notifyPublicRoomListeners();

    if (!this.storageListenerBound) {
      this.storageListenerBound = (e: StorageEvent) => {
        if (e.key !== PUBLIC_ROOM_STORAGE_KEY) return;
        this.sameBrowserRoom = this.readFreshSameBrowserRoom();
        this.notifyPublicRoomListeners();
      };
      window.addEventListener('storage', this.storageListenerBound);
    }

    if (!this.visibilityListenerBound) {
      this.visibilityListenerBound = () => {
        if (
          document.visibilityState === 'visible' &&
          this.isWatchingPublicRoom &&
          !this.isHostRunning() &&
          (!this.watcherConn || !this.watcherConn.open)
        ) {
          this.watcherRetryDelayMs = 2500;
          this.attemptConnectBeacon();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListenerBound);
    }

    if (!this.onlineListenerBound) {
      this.onlineListenerBound = () => {
        if (this.isWatchingPublicRoom && !this.isHostRunning()) {
          this.watcherRetryDelayMs = 2000;
          this.attemptConnectBeacon();
        }
      };
      window.addEventListener('online', this.onlineListenerBound);
    }

    // Start cross-device PeerJS beacon watch (skipped if this tab is already host)
    if (!this.isHostRunning()) {
      this.attemptConnectBeacon();
    }
  }

  public stopPublicRoomWatch(): void {
    this.isWatchingPublicRoom = false;
    if (this.watcherRetryTimer !== null) {
      window.clearTimeout(this.watcherRetryTimer);
      this.watcherRetryTimer = null;
    }
    if (this.storageListenerBound && typeof window !== 'undefined') {
      window.removeEventListener('storage', this.storageListenerBound);
      this.storageListenerBound = null;
    }
    if (this.visibilityListenerBound && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListenerBound);
      this.visibilityListenerBound = null;
    }
    if (this.onlineListenerBound && typeof window !== 'undefined') {
      window.removeEventListener('online', this.onlineListenerBound);
      this.onlineListenerBound = null;
    }
    this.teardownWatcherPeer();
  }

  private teardownWatcherPeer(): void {
    if (this.watcherConn) {
      try {
        this.watcherConn.close();
      } catch {
        // Ignore
      }
      this.watcherConn = null;
    }
    if (this.watcherPeer) {
      try {
        this.watcherPeer.destroy();
      } catch {
        // Ignore
      }
      this.watcherPeer = null;
    }
  }

  private scheduleWatcherRetry(): void {
    if (!this.isWatchingPublicRoom || this.isHostRunning()) return;
    if (this.watcherRetryTimer !== null) return;
    const delay = this.watcherRetryDelayMs;
    this.watcherRetryDelayMs = Math.min(6_500, Math.round(this.watcherRetryDelayMs * 1.25));
    this.watcherRetryTimer = window.setTimeout(() => {
      this.watcherRetryTimer = null;
      if (!this.isWatchingPublicRoom || this.isHostRunning()) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        this.scheduleWatcherRetry();
        return;
      }
      this.attemptConnectBeacon();
    }, delay);
  }

  private attemptConnectBeacon(): void {
    if (!this.isWatchingPublicRoom || this.isHostRunning()) return;
    if (this.watcherConn?.open) return;

    if (this.watcherRetryTimer !== null) {
      window.clearTimeout(this.watcherRetryTimer);
      this.watcherRetryTimer = null;
    }

    this.teardownWatcherPeer();

    const beaconId = computeSiteBeaconPeerId();
    const peer = new Peer({
      debug: 0,
      config: PEER_ICE_CONFIG,
    });
    this.watcherPeer = peer;

    let failed = false;
    const handleFailure = () => {
      if (failed || this.watcherPeer !== peer) return;
      failed = true;
      this.teardownWatcherPeer();
      this.scheduleWatcherRetry();
    };

    const connectTimeout = window.setTimeout(() => {
      if (!this.watcherConn?.open) {
        handleFailure();
      }
    }, 6500);

    peer.on('open', () => {
      if (this.watcherPeer !== peer || !this.isWatchingPublicRoom) {
        window.clearTimeout(connectTimeout);
        this.teardownWatcherPeer();
        return;
      }
      const conn = peer.connect(beaconId, { reliable: true });
      this.watcherConn = conn;

      conn.on('open', () => {
        window.clearTimeout(connectTimeout);
        this.watcherRetryDelayMs = 3500;
      });

      conn.on('data', (raw) => {
        if (!raw || typeof raw !== 'object') return;
        const pkt = raw as Partial<BeaconPacket>;
        if (pkt.type !== 'beacon:state') return;
        if (pkt.active && typeof pkt.roomCode === 'string' && pkt.roomCode.length >= 4) {
          this.beaconDiscoveredRoom = {
            roomCode: normalizeRoomCode(pkt.roomCode),
            connectedPeers: Number(pkt.connectedPeers) || 0,
            source: 'beacon',
            updatedAt: Date.now(),
          };
        } else {
          this.beaconDiscoveredRoom = null;
        }
        this.notifyPublicRoomListeners();
      });

      conn.on('close', () => {
        window.clearTimeout(connectTimeout);
        if (this.watcherConn === conn) {
          this.watcherConn = null;
        }
        if (this.beaconDiscoveredRoom) {
          this.beaconDiscoveredRoom = null;
          this.notifyPublicRoomListeners();
        }
        handleFailure();
      });

      conn.on('error', () => {
        window.clearTimeout(connectTimeout);
        handleFailure();
      });
    });

    peer.on('error', () => {
      window.clearTimeout(connectTimeout);
      handleFailure();
    });
  }
}

export const peerMultiplayer = new PeerMultiplayerManager();
