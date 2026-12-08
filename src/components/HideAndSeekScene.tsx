import { useEffect, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  AvatarConfig,
  CameraMode,
  FruitKind,
  FruitProjectileEvent,
  HidingSpotInfo,
  ParticipantStatus,
  PlayerRole,
  RemotePlayerState,
  RoundPhase,
  WorldDoorState,
} from '../shared/types';
import {
  findNearestDoor,
  findNearestHidingSpot,
  getHouseContainingPoint,
  HIDING_SPOTS,
  resolveCircleWorldCollision,
} from '../shared/worldLayout';
import {
  animateRobloxAvatar,
  avatarConfigKey,
  createRobloxNusantaraAvatar,
  disposeRobloxAvatar,
  type RobloxAvatarRig,
} from '../three/robloxAvatar';
import { buildMaduraVillageWorld } from '../three/villageWorld';

export type SceneMode = 'title' | 'playing' | 'question' | 'finished';

export interface MovementInput {
  moveX: number; // -1..1 (right positive)
  moveY: number; // -1..1 (forward positive)
  sprint?: boolean;
}

export interface LocalPlayerTelemetry {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  insideHouseId: string | null;
}

export interface ProximityTargets {
  nearDoor: WorldDoorState | null;
  nearHidingSpot: HidingSpotInfo | null;
  nearPalTree: boolean;
  aimedFruitTarget: RemotePlayerState | null;
  seekerDistance: number | null;
}

interface HideAndSeekSceneProps {
  mode: SceneMode;
  paused: boolean;
  cameraMode: CameraMode;
  spectateTargetId?: string | null;
  localSessionId: string | null;
  localStudentName: string;
  localAvatar: AvatarConfig;
  localRole: PlayerRole;
  localParticipantStatus: ParticipantStatus;
  localIsHiding: boolean;
  localHidingSpotId: string | null;
  roundPhase: RoundPhase;
  seekerSessionId: string | null;
  spawnPosition: { x: number; z: number; yaw: number; nonce?: number } | null;
  doors: WorldDoorState[];
  remotePlayers: RemotePlayerState[];
  fruitQueueRef: MutableRefObject<FruitProjectileEvent[]>;
  inputRef: MutableRefObject<MovementInput>;
  telemetryRef: MutableRefObject<LocalPlayerTelemetry>;
  onLocalMove: (x: number, z: number, yaw: number, speed: number) => void;
  onProximityChange: (targets: ProximityTargets) => void;
}

interface RemoteRigEntry {
  rig: RobloxAvatarRig;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  speed: number;
  role: PlayerRole;
  participantStatus: ParticipantStatus;
  isHiding: boolean;
  hidingSpotId: string | null;
  isCaught: boolean;
  hasEscapedPal: boolean;
  studentName: string;
  configKey: string;
}

interface ActiveFruitFlight {
  id: string;
  mesh: THREE.Group;
  fruitKind: FruitKind;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  startMs: number;
  durationMs: number;
  arcHeight: number;
  hitTarget: boolean;
}

interface SplashDroplet {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const FRUIT_AIM_RANGE = 15.8;
const PAL_CLIENT_RANGE = 4.8;

const FRUIT_COLORS: Record<FruitKind, { body: string; accent: string }> = {
  mangga: { body: '#F59E0B', accent: '#65A30D' },
  salak: { body: '#7C2D12', accent: '#B45309' },
  jeruk: { body: '#F97316', accent: '#16A34A' },
  jambu: { body: '#E11D48', accent: '#22C55E' },
};

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /swiftshader|llvmpipe|mesa offscreen|software|microsoft basic render|angle.+warp/i.test(
      renderer,
    );
  } catch {
    return false;
  }
}

function isSmallMobile(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < 480;
}

function createInteractiveRingMesh(colorHex: string): THREE.Mesh {
  const geo = new THREE.RingGeometry(0.85, 1.14, 32);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.06;
  mesh.visible = false;
  return mesh;
}

export function HideAndSeekScene({
  mode,
  paused,
  cameraMode,
  spectateTargetId,
  localSessionId,
  localStudentName,
  localAvatar,
  localRole,
  localParticipantStatus,
  localIsHiding,
  localHidingSpotId,
  roundPhase,
  seekerSessionId,
  spawnPosition,
  doors,
  remotePlayers,
  fruitQueueRef,
  inputRef,
  telemetryRef,
  onLocalMove,
  onProximityChange,
}: HideAndSeekSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Reactive props stored in ref for steady 60fps loop without tearing down WebGL
  const propsRef = useRef({
    mode,
    paused,
    cameraMode,
    spectateTargetId,
    localSessionId,
    localStudentName,
    localAvatar,
    localRole,
    localParticipantStatus,
    localIsHiding,
    localHidingSpotId,
    roundPhase,
    seekerSessionId,
    doors,
    remotePlayers,
    onLocalMove,
    onProximityChange,
  });

  propsRef.current = {
    mode,
    paused,
    cameraMode,
    spectateTargetId,
    localSessionId,
    localStudentName,
    localAvatar,
    localRole,
    localParticipantStatus,
    localIsHiding,
    localHidingSpotId,
    roundPhase,
    seekerSessionId,
    doors,
    remotePlayers,
    onLocalMove,
    onProximityChange,
  };

  // Explicit spawn teleport ref
  const pendingTeleportRef = useRef<{ x: number; z: number; yaw: number } | null>(
    null,
  );
  const lastSpawnKeyRef = useRef<string>('');

  useEffect(() => {
    if (!spawnPosition) return;
    const key = `${spawnPosition.x.toFixed(2)}:${spawnPosition.z.toFixed(2)}:${spawnPosition.yaw.toFixed(2)}:${spawnPosition.nonce ?? 0}`;
    if (key !== lastSpawnKeyRef.current) {
      lastSpawnKeyRef.current = key;
      pendingTeleportRef.current = {
        x: spawnPosition.x,
        z: spawnPosition.z,
        yaw: spawnPosition.yaw,
      };
    }
  }, [spawnPosition]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Renderer with Software WebGL Guard & Lightweight Mobile Pixel Ratio Cap
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSmallMobile(),
      powerPreference: 'high-performance',
      alpha: false,
    });
    const glCtx = renderer.getContext();
    const isSoftwareGl = detectSoftwareWebGL(glCtx);
    const mobileScreen = typeof window !== 'undefined' && window.innerWidth < 768;
    renderer.setPixelRatio(
      isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio || 1, mobileScreen ? 1.25 : 1.5),
    );
    renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = !isSoftwareGl;
    if (!isSoftwareGl) {
      renderer.shadowMap.type = mobileScreen
        ? THREE.PCFShadowMap
        : THREE.PCFSoftShadowMap;
    }

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 2. Scene, Sunlit Madura Sky & Atmospheric Horizon Fog
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#9ED8F6');
    scene.fog = new THREE.Fog('#BDE3F7', 58, 142);

    // 3. PBR Reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 4. Camera
    const camera = new THREE.PerspectiveCamera(
      48,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      240,
    );
    camera.position.set(0, 3.2, 14.5);

    // 5. Three-Point Sunlit Tropical Lighting
    const hemiLight = new THREE.HemisphereLight('#D4EEFF', '#618F49', 0.96);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#FFF3DA', 2.05);
    sunLight.position.set(32, 48, 26);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      const shadowRes = isSmallMobile() ? 512 : 1024;
      sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      sunLight.shadow.camera.near = 8;
      sunLight.shadow.camera.far = 140;
      const d = 48;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0004;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#FFE2B3', 0.45);
    rimLight.position.set(-28, 18, -24);
    scene.add(rimLight);

    // 6. Build 3D Sunlit Madura Village World
    const maxAniso = isSoftwareGl
      ? 1
      : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const world = buildMaduraVillageWorld(maxAniso);
    scene.add(world.worldGroup);

    // Subtle ground highlight rings for interactive spot & fruit aim lock-on
    const spotRing = createInteractiveRingMesh('#F2B84B');
    const catchRing = createInteractiveRingMesh('#EF4444');
    scene.add(spotRing);
    scene.add(catchRing);

    // Shared geometries & materials for 3D spinning tropical fruits and juice splash particles
    const fruitSphereGeo = new THREE.SphereGeometry(0.24, 14, 12);
    const fruitLeafGeo = new THREE.ConeGeometry(0.09, 0.22, 6);
    const splashDropGeo = new THREE.SphereGeometry(0.08, 8, 8);
    const fruitBodyMats: Record<FruitKind, THREE.MeshStandardMaterial> = {
      mangga: new THREE.MeshStandardMaterial({
        color: FRUIT_COLORS.mangga.body,
        roughness: 0.32,
        metalness: 0.04,
      }),
      salak: new THREE.MeshStandardMaterial({
        color: FRUIT_COLORS.salak.body,
        roughness: 0.55,
        metalness: 0.08,
      }),
      jeruk: new THREE.MeshStandardMaterial({
        color: FRUIT_COLORS.jeruk.body,
        roughness: 0.36,
        metalness: 0.02,
      }),
      jambu: new THREE.MeshStandardMaterial({
        color: FRUIT_COLORS.jambu.body,
        roughness: 0.26,
        metalness: 0.04,
      }),
    };
    const fruitLeafMat = new THREE.MeshStandardMaterial({
      color: '#22C55E',
      roughness: 0.55,
    });
    const splashMats: Record<FruitKind, THREE.MeshBasicMaterial> = {
      mangga: new THREE.MeshBasicMaterial({ color: '#FDE047', transparent: true, opacity: 0.9 }),
      salak: new THREE.MeshBasicMaterial({ color: '#F59E0B', transparent: true, opacity: 0.9 }),
      jeruk: new THREE.MeshBasicMaterial({ color: '#FB923C', transparent: true, opacity: 0.9 }),
      jambu: new THREE.MeshBasicMaterial({ color: '#FB7185', transparent: true, opacity: 0.9 }),
    };

    const createFruitGroup = (kind: FruitKind): THREE.Group => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(fruitSphereGeo, fruitBodyMats[kind]);
      if (kind === 'mangga') {
        body.scale.set(0.92, 1.28, 0.88);
      } else if (kind === 'salak') {
        body.scale.set(0.95, 1.12, 0.95);
      } else if (kind === 'jambu') {
        body.scale.set(0.96, 1.15, 0.96);
      }
      g.add(body);

      const leaf = new THREE.Mesh(fruitLeafGeo, fruitLeafMat);
      leaf.position.set(0.06, 0.26, 0);
      leaf.rotation.z = -0.55;
      g.add(leaf);
      return g;
    };

    const activeFruits: ActiveFruitFlight[] = [];
    const seenFruitIds = new Set<string>();
    const splashDroplets: SplashDroplet[] = [];

    const spawnFruitSplash = (x: number, y: number, z: number, kind: FruitKind, isHit: boolean) => {
      const count = isHit ? 12 : 7;
      for (let i = 0; i < count; i++) {
        const drop = new THREE.Mesh(splashDropGeo, splashMats[kind]);
        drop.position.set(x, y, z);
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const speed = (isHit ? 3.8 : 2.4) + Math.random() * 2.2;
        scene.add(drop);
        splashDroplets.push({
          mesh: drop,
          vx: Math.cos(angle) * speed,
          vy: 2.2 + Math.random() * 2.8,
          vz: Math.sin(angle) * speed,
          life: 0,
          maxLife: isHit ? 0.55 : 0.42,
        });
      }
    };

    // 7. Local Player Roblox Avatar Rig
    let localRig: RobloxAvatarRig = createRobloxNusantaraAvatar(
      propsRef.current.localAvatar,
      {
        labelName: propsRef.current.localStudentName || undefined,
        isSeeker:
          propsRef.current.localParticipantStatus === 'in_game' &&
          propsRef.current.localRole === 'seeker',
      },
    );
    scene.add(localRig.root);

    const remoteRigMap = new Map<string, RemoteRigEntry>();

    // Local player physics state
    const localState = {
      x: 0,
      y: 0,
      z: 21.5,
      yaw: Math.PI,
      speed: 0,
      camYaw: 0,
      camPitch: 0.34,
      showcaseYaw: 0,
    };

    // Keyboard WASD / Arrow / Shift state
    const keys = {
      w: false,
      a: false,
      s: false,
      d: false,
      up: false,
      down: false,
      left: false,
      right: false,
      shift: false,
    };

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
      const k = e.key.toLowerCase();
      if (k === 'w') keys.w = true;
      else if (k === 's') keys.s = true;
      else if (k === 'a') keys.a = true;
      else if (k === 'd') keys.d = true;
      else if (e.key === 'ArrowUp') keys.up = true;
      else if (e.key === 'ArrowDown') keys.down = true;
      else if (e.key === 'ArrowLeft') keys.left = true;
      else if (e.key === 'ArrowRight') keys.right = true;
      else if (e.key === 'Shift') keys.shift = true;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (typeof e.key !== 'string') return;
      const k = e.key.toLowerCase();
      if (k === 'w') keys.w = false;
      else if (k === 's') keys.s = false;
      else if (k === 'a') keys.a = false;
      else if (k === 'd') keys.d = false;
      else if (e.key === 'ArrowUp') keys.up = false;
      else if (e.key === 'ArrowDown') keys.down = false;
      else if (e.key === 'ArrowLeft') keys.left = false;
      else if (e.key === 'ArrowRight') keys.right = false;
      else if (e.key === 'Shift') keys.shift = false;
    };

    // Pointer drag orbit for both Showcase Avatar spin and 3rd-person camera orbit
    let activeDragPointerId: number | null = null;
    let lastPointerX = 0;
    let lastPointerY = 0;

    const domEl = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      if (activeDragPointerId !== null) return;
      activeDragPointerId = e.pointerId;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      try {
        domEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activeDragPointerId !== e.pointerId) return;
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;

      if (propsRef.current.mode === 'title') {
        localState.showcaseYaw += dx * 0.011;
      } else {
        localState.camYaw -= dx * 0.0068;
        localState.camPitch = THREE.MathUtils.clamp(
          localState.camPitch + dy * 0.0048,
          0.14,
          0.88,
        );
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activeDragPointerId === e.pointerId) {
        activeDragPointerId = null;
        try {
          domEl.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onPointerUp);

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    domEl.addEventListener('webglcontextlost', onContextLost, false);
    domEl.addEventListener('webglcontextrestored', onContextRestored, false);

    // Pre-allocated vectors & sets for zero-GC render loop
    const tmpCamTarget = new THREE.Vector3();
    const tmpDesiredCamPos = new THREE.Vector3();
    const tmpPrevPos = new THREE.Vector3();
    const openDoorSet = new Set<string>();
    const activeRemoteIds = new Set<string>();

    let lastFrameMs = performance.now();
    let elapsed = 0;
    let lastNetEmitMs = 0;
    let lastProxKey = '';
    let lastHidingSpotSeen: string | null = null;
    let disposed = false;
    let rafHandle = 0;
    let timeoutHandle = 0;

    // Pre-compile shaders once on hardware WebGL to prevent first-frame hitch
    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Ignore optional precompile error
      }
    }

    const gl2 = glCtx instanceof WebGL2RenderingContext ? glCtx : null;

    const scheduleNext = (cb: () => void) => {
      if (disposed) return;
      if (isSoftwareGl && gl2) {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!sync) {
          timeoutHandle = window.setTimeout(() => {
            if (!disposed) rafHandle = requestAnimationFrame(cb);
          }, 80);
          return;
        }
        gl2.flush();
        const pollFence = () => {
          if (disposed) {
            gl2.deleteSync(sync);
            return;
          }
          if (gl2.getSyncParameter(sync, gl2.SYNC_STATUS) === gl2.UNSIGNALED) {
            timeoutHandle = window.setTimeout(pollFence, 16);
          } else {
            gl2.deleteSync(sync);
            timeoutHandle = window.setTimeout(() => {
              if (!disposed) rafHandle = requestAnimationFrame(cb);
            }, 80);
          }
        };
        timeoutHandle = window.setTimeout(pollFence, 16);
      } else if (isSoftwareGl) {
        timeoutHandle = window.setTimeout(() => {
          if (!disposed) rafHandle = requestAnimationFrame(cb);
        }, 80);
      } else {
        rafHandle = requestAnimationFrame(cb);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMs) / 1000));
      lastFrameMs = now;

      const p = propsRef.current;

      if (contextLost) {
        scheduleNext(tick);
        return;
      }

      if (!p.paused) {
        elapsed += dt;
      }

      // 1. Rebuild local avatar rig only when avatar customization changes
      const desiredLocalKey = avatarConfigKey(p.localAvatar);
      if (localRig.configKey !== desiredLocalKey) {
        tmpPrevPos.copy(localRig.root.position);
        const prevRotY = localRig.root.rotation.y;
        scene.remove(localRig.root);
        disposeRobloxAvatar(localRig);
        localRig = createRobloxNusantaraAvatar(p.localAvatar, {
          labelName: p.mode === 'title' ? undefined : p.localStudentName || undefined,
          isSeeker: p.localParticipantStatus === 'in_game' && p.localRole === 'seeker',
        });
        localRig.root.position.copy(tmpPrevPos);
        localRig.root.rotation.y = prevRotY;
        scene.add(localRig.root);
      }

      localRig.crownGroup.visible =
        p.mode !== 'title' &&
        p.localParticipantStatus === 'in_game' &&
        p.localRole === 'seeker';
      if (localRig.nametagSprite) {
        localRig.nametagSprite.visible = false;
      }

      // 2. Sync open doors set & smoothly animate 3D hinged doors
      openDoorSet.clear();
      for (const doorState of p.doors) {
        if (doorState.isOpen) openDoorSet.add(doorState.id);
        const handle = world.doors.get(doorState.id);
        if (handle) {
          handle.targetAngle = doorState.isOpen
            ? handle.spec.openDir * (Math.PI * 0.56)
            : 0;
          handle.currentAngle = THREE.MathUtils.damp(
            handle.currentAngle,
            handle.targetAngle,
            8.5,
            dt,
          );
          handle.pivot.rotation.y = handle.currentAngle;
        }
      }

      // 2b. Animate central Pohon Jaga "PAL!" beacon during seeking phase
      const showPalBeacon = p.mode !== 'title' && p.roundPhase === 'seeking';
      world.palBeaconGroup.visible = showPalBeacon;
      if (showPalBeacon) {
        world.palBeaconGroup.rotation.y = elapsed * 0.7;
        const pulse = 1 + Math.sin(elapsed * 4.2) * 0.045;
        world.palBeaconGroup.scale.set(pulse, 1, pulse);
      }

      // 3. Apply pending server teleport (on join / round start / lobby return)
      if (pendingTeleportRef.current && p.mode !== 'title') {
        localState.x = pendingTeleportRef.current.x;
        localState.z = pendingTeleportRef.current.z;
        localState.yaw = pendingTeleportRef.current.yaw;
        localState.camYaw = pendingTeleportRef.current.yaw + Math.PI;
        pendingTeleportRef.current = null;
      }

      // 4. Mode Branch: Title Showcase vs Standby Mode View (Spectating) vs Active Gameplay
      if (p.mode === 'title') {
        localRig.root.visible = true;
        world.pedestalGroup.visible = true;
        spotRing.visible = false;
        catchRing.visible = false;

        for (const roof of world.houseRoofs.values()) {
          roof.visible = true;
        }

        const idleSway =
          activeDragPointerId === null && !p.paused ? Math.sin(elapsed * 0.85) * 0.12 : 0;
        localRig.root.position.set(0, 0.28, 8.5);
        localRig.root.rotation.y = localState.showcaseYaw + idleSway;
        animateRobloxAvatar(localRig, elapsed, dt, {
          speed: 0,
          isHiding: false,
          isCounting: false,
          isShowcase: true,
        });

        const vw = container.clientWidth || window.innerWidth;
        if (vw >= 1024) {
          tmpDesiredCamPos.set(1.28, 2.02, 8.5 + 6.55);
          tmpCamTarget.set(1.28, 1.54, 8.5);
        } else if (vw >= 768) {
          tmpDesiredCamPos.set(1.36, 1.98, 8.5 + 7.15);
          tmpCamTarget.set(1.36, 1.48, 8.5);
        } else {
          tmpDesiredCamPos.set(0, 1.95, 8.5 + 8.65);
          tmpCamTarget.set(0, 0.22, 8.5);
        }
        camera.position.lerp(tmpDesiredCamPos, 1 - Math.exp(-5.5 * dt));
        camera.lookAt(tmpCamTarget);
      } else {
        world.pedestalGroup.visible = false;

        const isSpectating = p.localParticipantStatus === 'spectating';

        if (isSpectating) {
          // Standby Mode View: hide local avatar and follow the chosen spectate target (Bot Seeker or active friend)
          localRig.root.visible = false;
          localState.speed = 0;

          const activeTargets = p.remotePlayers.filter(
            (rp) =>
              rp.sessionId !== p.localSessionId &&
              rp.participantStatus === 'in_game',
          );
          const watchedTarget =
            (p.spectateTargetId
              ? activeTargets.find((rp) => rp.sessionId === p.spectateTargetId)
              : null) ??
            activeTargets.find((rp) => rp.role === 'seeker' || rp.sessionId === p.seekerSessionId) ??
            activeTargets[0] ??
            null;

          const focusX = watchedTarget ? watchedTarget.x : 0;
          const focusZ = watchedTarget ? watchedTarget.z : 0;
          localState.x = THREE.MathUtils.damp(localState.x, focusX, 9, dt);
          localState.z = THREE.MathUtils.damp(localState.z, focusZ, 9, dt);

          const spectatedHouseId = getHouseContainingPoint(localState.x, localState.z);
          for (const [houseId, roofGroup] of world.houseRoofs.entries()) {
            roofGroup.visible = houseId !== spectatedHouseId;
          }

          const baseDist = p.cameraMode === 'far' ? 16.5 : 8.4;
          const camDist = spectatedHouseId ? Math.min(baseDist, 6.2) : baseDist;
          const pitch = spectatedHouseId
            ? Math.max(localState.camPitch, 0.58)
            : p.cameraMode === 'far'
              ? Math.max(localState.camPitch, 0.42)
              : localState.camPitch;

          const horizDist = Math.cos(pitch) * camDist;
          const vertOffset =
            Math.sin(pitch) * camDist + (p.cameraMode === 'far' ? 2.8 : 1.9);

          tmpDesiredCamPos.set(
            localState.x + Math.sin(localState.camYaw) * horizDist,
            Math.max(1.8, vertOffset),
            localState.z + Math.cos(localState.camYaw) * horizDist,
          );
          tmpCamTarget.set(localState.x, 1.5, localState.z);
          camera.position.lerp(tmpDesiredCamPos, 1 - Math.exp(-7.5 * dt));
          camera.lookAt(tmpCamTarget);

          telemetryRef.current.x = localState.x;
          telemetryRef.current.z = localState.z;
          telemetryRef.current.yaw = localState.yaw;
          telemetryRef.current.speed = 0;
          telemetryRef.current.insideHouseId = spectatedHouseId;

          spotRing.visible = false;
          catchRing.visible = false;
          if (lastProxKey !== 'spectating') {
            lastProxKey = 'spectating';
            p.onProximityChange({
              nearDoor: null,
              nearHidingSpot: null,
              nearPalTree: false,
              aimedFruitTarget: null,
              seekerDistance: null,
            });
          }
        } else {
          localRig.root.visible = true;

          if (p.localIsHiding && p.localHidingSpotId) {
            const spot = HIDING_SPOTS.find((s) => s.id === p.localHidingSpotId);
            if (spot) {
              localState.x = THREE.MathUtils.damp(localState.x, spot.x, 12, dt);
              localState.z = THREE.MathUtils.damp(localState.z, spot.z, 12, dt);
            }
            localState.speed = 0;

            if (lastHidingSpotSeen !== p.localHidingSpotId) {
              lastHidingSpotSeen = p.localHidingSpotId;
              const bush = world.bushes.get(p.localHidingSpotId);
              if (bush) bush.rustleEnergy = 1;
            }
          } else {
            lastHidingSpotSeen = null;

            let rawX = inputRef.current.moveX;
            let rawY = inputRef.current.moveY;
            if (keys.d || keys.right) rawX += 1;
            if (keys.a || keys.left) rawX -= 1;
            if (keys.w || keys.up) rawY += 1;
            if (keys.s || keys.down) rawY -= 1;

            const mag = Math.hypot(rawX, rawY);
            const allowMove = !p.paused && p.mode === 'playing';

            if (allowMove && mag > 0.08) {
              const normX = rawX / Math.max(1, mag);
              const normY = rawY / Math.max(1, mag);
              const clampedMag = Math.min(1, mag);

              const forwardX = -Math.sin(localState.camYaw);
              const forwardZ = -Math.cos(localState.camYaw);
              const rightX = Math.cos(localState.camYaw);
              const rightZ = -Math.sin(localState.camYaw);

              const dirX = forwardX * normY + rightX * normX;
              const dirZ = forwardZ * normY + rightZ * normX;

              const isSprinting = Boolean(inputRef.current.sprint || keys.shift);
              const baseMaxSpeed = 7.15;
              const maxSpeed = isSprinting ? baseMaxSpeed * 1.28 : baseMaxSpeed;
              const moveSpeed = maxSpeed * clampedMag;
              localState.speed = THREE.MathUtils.damp(localState.speed, moveSpeed, 11, dt);

              const nextX = localState.x + dirX * localState.speed * dt;
              const nextZ = localState.z + dirZ * localState.speed * dt;

              const resolved = resolveCircleWorldCollision(
                nextX,
                nextZ,
                0.52,
                openDoorSet,
              );
              localState.x = resolved.x;
              localState.z = resolved.z;

              const desiredYaw = Math.atan2(dirX, dirZ);
              let diff = desiredYaw - localState.yaw;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              localState.yaw += diff * (1 - Math.exp(-12 * dt));
            } else {
              localState.speed = THREE.MathUtils.damp(localState.speed, 0, 12, dt);
            }
          }

          localRig.root.position.set(localState.x, localState.y, localState.z);
          localRig.root.rotation.y = localState.yaw;
          animateRobloxAvatar(localRig, elapsed, dt, {
            speed: localState.speed,
            isHiding: p.localIsHiding,
            isCounting: false,
          });

          // Auto-hide roof of the house the local player is currently inside
          const currentHouseId = getHouseContainingPoint(localState.x, localState.z);
          for (const [houseId, roofGroup] of world.houseRoofs.entries()) {
            roofGroup.visible = houseId !== currentHouseId;
          }

          // Smooth Third-Person Camera with 2 View Modes: Sedang ('medium') & Jauh ('far')
          const baseDist = p.cameraMode === 'far' ? 14.2 : 7.6;
          const camDist = currentHouseId ? Math.min(baseDist, 5.4) : baseDist;
          const pitch = currentHouseId
            ? Math.max(localState.camPitch, 0.56)
            : p.cameraMode === 'far'
              ? Math.max(localState.camPitch, 0.38)
              : localState.camPitch;

          const horizDist = Math.cos(pitch) * camDist;
          const vertOffset =
            Math.sin(pitch) * camDist + (p.cameraMode === 'far' ? 2.65 : 1.85);

          tmpDesiredCamPos.set(
            localState.x + Math.sin(localState.camYaw) * horizDist,
            Math.max(1.4, vertOffset),
            localState.z + Math.cos(localState.camYaw) * horizDist,
          );
          tmpCamTarget.set(
            localState.x,
            p.localIsHiding ? 1.1 : 1.55,
            localState.z,
          );

          camera.position.lerp(tmpDesiredCamPos, 1 - Math.exp(-9 * dt));
          camera.lookAt(tmpCamTarget);

          telemetryRef.current.x = localState.x;
          telemetryRef.current.z = localState.z;
          telemetryRef.current.yaw = localState.yaw;
          telemetryRef.current.speed = localState.speed;
          telemetryRef.current.insideHouseId = currentHouseId;

          // Network pose emit (~15 Hz)
          if (now - lastNetEmitMs >= 68 && p.mode === 'playing') {
            lastNetEmitMs = now;
            p.onLocalMove(
              localState.x,
              localState.z,
              localState.yaw,
              localState.speed,
            );
          }

          // Proximity detection for Door, Hiding Spot, and Central PAL Tree
          const nearDoor = findNearestDoor(localState.x, localState.z, p.doors, 3.4);

          const nearHidingSpot = !p.localIsHiding
            ? findNearestHidingSpot(localState.x, localState.z, 1.65)
            : null;

          const nearPalTree =
            !p.localIsHiding &&
            Math.hypot(localState.x, localState.z) <= PAL_CLIENT_RANGE;

          // Visual world ring feedback
          if (nearHidingSpot) {
            spotRing.visible = true;
            spotRing.position.set(nearHidingSpot.x, 0.08, nearHidingSpot.z);
            const pulse = 1 + Math.sin(elapsed * 5.2) * 0.07;
            spotRing.scale.setScalar(pulse * (nearHidingSpot.radius * 0.82));
          } else if (nearDoor) {
            spotRing.visible = true;
            spotRing.position.set(nearDoor.x, 0.08, nearDoor.z);
            spotRing.scale.setScalar(0.95 + Math.sin(elapsed * 5) * 0.06);
          } else {
            spotRing.visible = false;
          }

          catchRing.visible = false;

          // Compute quantized Bot Seeker distance for Hider proximity warning radar
          let seekerDistance: number | null = null;
          const seekerPlayer = p.remotePlayers.find(
            (rp) =>
              rp.participantStatus === 'in_game' &&
              (rp.role === 'seeker' || rp.sessionId === p.seekerSessionId),
          );
          if (seekerPlayer) {
            const rawDist = Math.hypot(
              seekerPlayer.x - localState.x,
              seekerPlayer.z - localState.z,
            );
            if (rawDist <= 18) {
              seekerDistance = Math.round(rawDist);
            }
          }

          const proxKey = `${nearDoor?.id ?? ''}:${nearDoor?.isOpen ? '1' : '0'}|${nearHidingSpot?.id ?? ''}|${nearPalTree ? '1' : '0'}||${seekerDistance ?? ''}`;
          if (proxKey !== lastProxKey) {
            lastProxKey = proxKey;
            p.onProximityChange({
              nearDoor,
              nearHidingSpot,
              nearPalTree,
              aimedFruitTarget: null,
              seekerDistance,
            });
          }
        }
      }

      // 5. Drain & Animate 3D Thrown Tropical Fruit Projectiles + Splash Bursts
      if (fruitQueueRef.current.length > 0) {
        const queued = fruitQueueRef.current.splice(0, fruitQueueRef.current.length);
        for (const evt of queued) {
          if (seenFruitIds.has(evt.id)) continue;
          seenFruitIds.add(evt.id);
          if (seenFruitIds.size > 120) {
            const first = seenFruitIds.values().next().value;
            if (first) seenFruitIds.delete(first);
          }
          const mesh = createFruitGroup(evt.fruitKind);
          mesh.position.set(evt.startX, 1.35, evt.startZ);
          scene.add(mesh);
          const dist = Math.hypot(evt.targetX - evt.startX, evt.targetZ - evt.startZ);
          activeFruits.push({
            id: evt.id,
            mesh,
            fruitKind: evt.fruitKind,
            startX: evt.startX,
            startZ: evt.startZ,
            targetX: evt.targetX,
            targetZ: evt.targetZ,
            startMs: now,
            durationMs: Math.max(180, evt.durationMs || 380),
            arcHeight: 0.75 + Math.min(2.1, dist * 0.13),
            hitTarget: Boolean(evt.hitTargetId),
          });
        }
      }

      for (let i = activeFruits.length - 1; i >= 0; i--) {
        const f = activeFruits[i];
        const t = Math.min(1, (now - f.startMs) / f.durationMs);
        const fx = THREE.MathUtils.lerp(f.startX, f.targetX, t);
        const fz = THREE.MathUtils.lerp(f.startZ, f.targetZ, t);
        const fy =
          THREE.MathUtils.lerp(1.35, 1.15, t) + Math.sin(t * Math.PI) * f.arcHeight;
        f.mesh.position.set(fx, fy, fz);
        f.mesh.rotation.x += dt * 15;
        f.mesh.rotation.z += dt * 11;

        if (t >= 1) {
          scene.remove(f.mesh);
          spawnFruitSplash(f.targetX, 1.18, f.targetZ, f.fruitKind, f.hitTarget);
          activeFruits.splice(i, 1);
        }
      }

      for (let i = splashDroplets.length - 1; i >= 0; i--) {
        const d = splashDroplets[i];
        d.life += dt;
        if (d.life >= d.maxLife) {
          scene.remove(d.mesh);
          splashDroplets.splice(i, 1);
          continue;
        }
        d.vy -= 11.5 * dt;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y = Math.max(0.08, d.mesh.position.y + d.vy * dt);
        d.mesh.position.z += d.vz * dt;
        const scale = Math.max(0.01, 1 - d.life / d.maxLife);
        d.mesh.scale.setScalar(scale);
      }

      // 6. Sync & Animate All Remote Players (Classmates + Bot Seeker)
      activeRemoteIds.clear();
      for (const rp of p.remotePlayers) {
        if (rp.sessionId === p.localSessionId) continue;
        activeRemoteIds.add(rp.sessionId);

        const cfgKey = avatarConfigKey(rp.avatar);
        let entry = remoteRigMap.get(rp.sessionId);
        if (!entry || entry.configKey !== cfgKey) {
          if (entry) {
            scene.remove(entry.rig.root);
            disposeRobloxAvatar(entry.rig);
          }
          const rig = createRobloxNusantaraAvatar(rp.avatar, {
            labelName: rp.studentName,
            className: rp.className,
            isSeeker: rp.participantStatus === 'in_game' && rp.role === 'seeker',
          });
          rig.root.position.set(rp.x, rp.y, rp.z);
          rig.root.rotation.y = rp.yaw;
          scene.add(rig.root);
          entry = {
            rig,
            targetX: rp.x,
            targetY: rp.y,
            targetZ: rp.z,
            targetYaw: rp.yaw,
            speed: rp.speed,
            role: rp.role,
            participantStatus: rp.participantStatus,
            isHiding: rp.isHiding,
            hidingSpotId: rp.hidingSpotId,
            isCaught: rp.isCaught,
            hasEscapedPal: rp.hasEscapedPal,
            studentName: rp.studentName,
            configKey: cfgKey,
          };
          remoteRigMap.set(rp.sessionId, entry);
        } else {
          if (
            rp.isHiding &&
            rp.hidingSpotId &&
            entry.hidingSpotId !== rp.hidingSpotId
          ) {
            const bush = world.bushes.get(rp.hidingSpotId);
            if (bush) bush.rustleEnergy = 1;
          }
          entry.targetX = rp.x;
          entry.targetY = rp.y;
          entry.targetZ = rp.z;
          entry.targetYaw = rp.yaw;
          entry.speed = rp.speed;
          entry.role = rp.role;
          entry.participantStatus = rp.participantStatus;
          entry.isHiding = rp.isHiding;
          entry.hidingSpotId = rp.hidingSpotId;
          entry.isCaught = rp.isCaught;
          entry.hasEscapedPal = rp.hasEscapedPal;
        }

        const root = entry.rig.root;
        // Hide remote players who are currently in Standby Mode View ('spectating')
        root.visible = entry.participantStatus === 'in_game';

        root.position.x = THREE.MathUtils.damp(root.position.x, entry.targetX, 11, dt);
        root.position.y = THREE.MathUtils.damp(root.position.y, entry.targetY, 11, dt);
        root.position.z = THREE.MathUtils.damp(root.position.z, entry.targetZ, 11, dt);

        let yawDiff = entry.targetYaw - root.rotation.y;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        root.rotation.y += yawDiff * (1 - Math.exp(-11 * dt));

        entry.rig.crownGroup.visible =
          entry.participantStatus === 'in_game' && entry.role === 'seeker';

        const distFromCam = Math.hypot(
          root.position.x - camera.position.x,
          root.position.z - camera.position.z,
        );

        if (entry.rig.nametagSprite) {
          entry.rig.nametagSprite.visible =
            p.mode !== 'title' &&
            entry.participantStatus === 'in_game' &&
            (entry.role === 'seeker' || distFromCam <= 32);
        }

        // Distance-aware animation LOD so up to 50 concurrent players run silky-smooth on mobile
        if (distFromCam <= 42 || entry.speed > 0.1) {
          animateRobloxAvatar(entry.rig, elapsed, dt, {
            speed: entry.speed,
            isHiding: entry.isHiding,
            isCounting: false,
          });
        }
      }

      for (const [sid, entry] of remoteRigMap.entries()) {
        if (!activeRemoteIds.has(sid)) {
          scene.remove(entry.rig.root);
          disposeRobloxAvatar(entry.rig);
          remoteRigMap.delete(sid);
        }
      }

      // 7. Animate dynamic 3D cats, birds, and rustling bushes
      if (!p.paused) {
        world.updateWildlife(elapsed, dt);
      }

      for (const bush of world.bushes.values()) {
        if (bush.rustleEnergy > 0.005) {
          bush.rustleEnergy = Math.max(0, bush.rustleEnergy - dt * 1.4);
          bush.group.rotation.z =
            Math.sin(elapsed * 26) * 0.08 * bush.rustleEnergy;
          bush.group.scale.y =
            1 + Math.sin(elapsed * 22) * 0.04 * bush.rustleEnergy;
        } else if (bush.group.rotation.z !== 0) {
          bush.group.rotation.z = 0;
          bush.group.scale.y = 1;
        }
      }

      renderer.render(scene, camera);
      scheduleNext(tick);
    };

    scheduleNext(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafHandle);
      window.clearTimeout(timeoutHandle);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', handleResize);
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);
      domEl.removeEventListener('webglcontextlost', onContextLost);
      domEl.removeEventListener('webglcontextrestored', onContextRestored);

      for (const f of activeFruits) scene.remove(f.mesh);
      for (const d of splashDroplets) scene.remove(d.mesh);
      fruitSphereGeo.dispose();
      fruitLeafGeo.dispose();
      splashDropGeo.dispose();
      fruitLeafMat.dispose();
      for (const m of Object.values(fruitBodyMats)) m.dispose();
      for (const m of Object.values(splashMats)) m.dispose();

      disposeRobloxAvatar(localRig);
      for (const entry of remoteRigMap.values()) {
        disposeRobloxAvatar(entry.rig);
      }
      remoteRigMap.clear();
      spotRing.geometry.dispose();
      (spotRing.material as THREE.Material).dispose();
      catchRing.geometry.dispose();
      (catchRing.material as THREE.Material).dispose();
      world.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, [fruitQueueRef, inputRef, telemetryRef]);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 z-0 h-[100dvh] w-screen touch-none select-none overflow-hidden bg-[#9ED8F6]"
      aria-label="Dunia 3D Permainan Petak Umpet Desa Madura"
    />
  );
}
