import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  SpeciesId,
  HabitatId,
  SPECIES_LIST,
  SPECIES_BY_ID,
  HABITATS_BY_ID,
  ELEMENTS_BY_ID,
  TUNING,
  computeNormalizedRingRadius,
  evaluateRingTiming,
  resolveServerCatch,
  CatchResolution,
  applyBondGains,
  BOND_BRUSH_GAIN,
  BOND_FETCH_GAIN,
  msUntilDubaiMidnight,
  dubaiDayKey,
  OwnedPet,
  isPetEligibleToEvolve,
  CatchDifficultyClass,
  StartleStage,
  CATCH_DIFFICULTY_TIERS,
  STARTLE_STAGE_CONFIG,
  getNextStartleStage,
  generateEncounterCatchPlan,
  rollRandomRespawnDelaySeconds,
} from './core/rules';
import {
  SaveDataV2,
  saveStore,
  recordCatchInSave,
} from './core/saveStore';
import {
  createPetModel,
  createPlayerModel,
  createToonGradientMap,
  AnimatedPetRig,
  SPECIES_WORLD_SCALE,
} from './game/petModels';
import {
  FORAGE_SPOTS,
  FORAGE_ITEMS,
  create3DBush,
  Bush3DInstance,
  ActiveBaitTreat,
  ActiveToyBall,
} from './game/foraging';
import {
  createCompanionFollower,
  triggerHeartBurst,
  CompanionInstance,
  getBondLevel,
} from './game/companion';
import { rollRoyalVariant } from './core/rules';
import { SeededRNG } from './core/rng';
import { buildCityBlockWorld, SpawnPoint, NestSpotInfo, GymSpotInfo } from './game/worldBuilder';
import { soundEngine } from './audio/soundEngine';
import { EncyclopediaModal } from './components/EncyclopediaModal';
import { OwnerHandoffModal } from './components/OwnerHandoffModal';
import { CatchRevealModal } from './components/CatchRevealModal';
import { BreedingModal } from './components/BreedingModal';
import { TrainingModal } from './components/TrainingModal';
import { EvolutionModal } from './components/EvolutionModal';
import {
  calculatePlayerLevel,
  calculatePlayerLevelFromXp,
  isEggDueToHatch,
  TOTAL_PAIRING_TO_HATCH_SECONDS,
} from './core/genetics';
import { BackpackIcon, PawIcon, MenuIcon, CrouchIcon, CatchRingIcon } from './components/Icons';
import { Minimap } from './components/Minimap';
import { BagModal, PartyModal } from './components/PlaceholderModals';
import { GameMenuModal } from './components/GameMenuModal';
import { TopStatusBar } from './components/TopStatusBar';
import { QuickBerryHotbar } from './components/QuickBerryHotbar';

type GameShellState = 'title' | 'playing' | 'aiming' | 'ring_minigame' | 'catch_reveal' | 'encyclopedia' | 'breeding' | 'paused';

interface WildPetInstance {
  spawnId: string;
  species: SpeciesId;
  habitat: HabitatId;
  rig: AnimatedPetRig;
  homePos: THREE.Vector3;
  wanderTarget: THREE.Vector3;
  wanderTimer: number;
  mood: 'calm' | 'sleeping' | 'wary';
  startleProgress: number;
  reactionState: 'calm' | 'wary' | 'startled';
  reactionPopTimer: number;
  headBarEl: HTMLDivElement;
  headBadgeEl: HTMLDivElement;
  headBarFillEl: HTMLDivElement;
  isFleeing: boolean;
  fleeTimer: number;
  isRelocating: boolean;
  relocateTarget: THREE.Vector3;
  relocateTimer: number;
  startleStage: StartleStage;
  respawnTimer: number;
  active: boolean;
  encounterSeed: number;
}

interface NearbyWildPetInfo {
  spawnId: string;
  species: SpeciesId;
  habitat: HabitatId;
  distance: number;
  mood: 'calm' | 'sleeping' | 'wary';
  startleProgress: number;
  startleStage: StartleStage;
  difficultyClass: CatchDifficultyClass;
  isFleeing: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

// Pre-allocated math helpers at module scope (zero GC in render loop)
const _tempVecA = new THREE.Vector3();
const _tempVecB = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _camOcclusionRay = new THREE.Raycaster();
const _camOcclusionOrigin = new THREE.Vector3();
const _camOcclusionDir = new THREE.Vector3();

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);

  // Persistent Save State
  const [saveData, setSaveData] = useState<SaveDataV2>(() => {
    const loaded = saveStore.load();
    if (!loaded.partySlots) {
      loaded.partySlots = loaded.party || [loaded.activeCompanionId ?? null, null, null];
    }
    if (!loaded.party) {
      loaded.party = loaded.partySlots;
    }
    return loaded;
  });
  const saveDataRef = useRef<SaveDataV2>(saveData);
  saveDataRef.current = saveData;

  // Game Shell State
  const [shellState, setShellState] = useState<GameShellState>('title');
  const shellStateRef = useRef<GameShellState>(shellState);
  shellStateRef.current = shellState;

  // HUD & Movement State
  const [currentHabitat, setCurrentHabitat] = useState<HabitatId>('city');
  const [nearbyPet, setNearbyPet] = useState<NearbyWildPetInfo | null>(null);
  const [nearbyNest, setNearbyNest] = useState<NestSpotInfo | null>(null);
  
  // HUD UI Rearrangement State
  const [isBagOpen, setIsBagOpen] = useState<boolean>(false);
  const isBagOpenRef = useRef<boolean>(false);
  isBagOpenRef.current = isBagOpen;

  const [isPartyOpen, setIsPartyOpen] = useState<boolean>(false);
  const isPartyOpenRef = useRef<boolean>(false);
  isPartyOpenRef.current = isPartyOpen;

  const [isGameMenuOpen, setIsGameMenuOpen] = useState<boolean>(false);
  const isGameMenuOpenRef = useRef<boolean>(false);
  isGameMenuOpenRef.current = isGameMenuOpen;

  const [evolutionModalPet, setEvolutionModalPet] = useState<OwnedPet | null>(null);
  const evolutionModalPetRef = useRef<OwnedPet | null>(null);
  evolutionModalPetRef.current = evolutionModalPet;

  const [isEvolutionModalOpen, setIsEvolutionModalOpen] = useState<boolean>(false);
  const isEvolutionModalOpenRef = useRef<boolean>(false);
  isEvolutionModalOpenRef.current = isEvolutionModalOpen;

  const [isAltHeld, setIsAltHeld] = useState<boolean>(false);
  const isAltHeldRef = useRef<boolean>(false);
  isAltHeldRef.current = isAltHeld;

  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(false);
  useEffect(() => {
    const checkTouch = () => {
      const hasTouch =
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia('(pointer: coarse)').matches;
      setIsTouchDevice(hasTouch);
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, []);

  const [playerCoords, setPlayerCoords] = useState<{ x: number; z: number; yaw: number }>({
    x: 0,
    z: 0,
    yaw: 0,
  });
  const [wildPetMapData, setWildPetMapData] = useState<
    Array<{ id: string; x: number; z: number; active: boolean; isFleeing: boolean }>
  >([]);
  const nearbyNestRef = useRef<NestSpotInfo | null>(null);
  nearbyNestRef.current = nearbyNest;
  const [isSneakingUI, setIsSneakingUI] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [cameraSubjectMode, setCameraSubjectMode] = useState<'player' | 'pet'>('player');
  const [royalTestBoost, setRoyalTestBoost] = useState<boolean>(false);
  const royalTestBoostRef = useRef<boolean>(false);
  royalTestBoostRef.current = royalTestBoost;
  const [catchDifficultyOverride, setCatchDifficultyOverride] = useState<CatchDifficultyClass>('common');
  const catchDifficultyOverrideRef = useRef<CatchDifficultyClass>('common');
  catchDifficultyOverrideRef.current = catchDifficultyOverride;
  const [instantHatchTest, setInstantHatchTestState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('nestlings_test_instant_hatch') === '1';
    } catch {
      return false;
    }
  });
  const setInstantHatchTest = (enabled: boolean) => {
    setInstantHatchTestState(enabled);
    try {
      window.localStorage.setItem('nestlings_test_instant_hatch', enabled ? '1' : '0');
    } catch {
      // storage unavailable; toggle still works for this session
    }
  };

  const [timeOfDay, setTimeOfDay] = useState<'day' | 'sunset' | 'night' | 'dawn'>(() => {
    const saved = (saveData as any).timeOfDay;
    return saved === 'night' || saved === 'dawn' ? saved : 'day'; // legacy sunset saves migrate to the new daylight default
  });
  const timeOfDayRef = useRef<'day' | 'sunset' | 'night' | 'dawn'>(timeOfDay);
  timeOfDayRef.current = timeOfDay;

  const [nearbyBush, setNearbyBush] = useState<{ id: string; label: string } | null>(null);
  const nearbyBushRef = useRef<{ id: string; label: string } | null>(null);
  nearbyBushRef.current = nearbyBush;

  const [nearbyGym, setNearbyGym] = useState<GymSpotInfo | null>(null);
  const nearbyGymRef = useRef<GymSpotInfo | null>(null);
  nearbyGymRef.current = nearbyGym;

  const [isTrainingOpen, setIsTrainingOpen] = useState<boolean>(false);
  const isTrainingOpenRef = useRef<boolean>(false);
  isTrainingOpenRef.current = isTrainingOpen;

  const [bushMapData, setBushMapData] = useState<Array<{ id: string; x: number; z: number; harvested: boolean }>>([]);
  const [companionMapPos, setCompanionMapPos] = useState<{ x: number; z: number } | null>(null);

  const activeBaitRef = useRef<ActiveBaitTreat | null>(null);
  const activeToyBallRef = useRef<ActiveToyBall | null>(null);
  const companionInstanceRef = useRef<CompanionInstance | null>(null);
  const bushInstancesRef = useRef<Bush3DInstance[]>([]);
  const updateSkyAndLightingRef = useRef<((tod: 'day' | 'sunset' | 'night' | 'dawn') => void) | null>(null);
  const spawnCompanionInSceneRef = useRef<((petId: string) => void) | null>(null);

  const [dualElement50Test, setDualElement50TestState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('nestlings_dev_dual_element_50') === '1';
    } catch {
      return false;
    }
  });
  const setDualElement50Test = (enabled: boolean) => {
    setDualElement50TestState(enabled);
    try {
      window.localStorage.setItem('nestlings_dev_dual_element_50', enabled ? '1' : '0');
    } catch {
      // storage unavailable; toggle still works for this session
    }
  };

  // Quality of Life: Sprint & Companion Stay/Follow States
  const [isSprinting, setIsSprinting] = useState<boolean>(false);
  const isSprintingRef = useRef<boolean>(false);
  isSprintingRef.current = isSprinting;

  const [companionStayMode, setCompanionStayMode] = useState<boolean>(false);
  const companionStayModeRef = useRef<boolean>(false);
  companionStayModeRef.current = companionStayMode;

  // Quality of Life: Egg Ready audio chime & notification
  const prevReadyEggCountRef = useRef<number>(-1);
  useEffect(() => {
    const readyCount = (saveData.nestSlots || []).filter(
      (s) => s.egg && (instantHatchTest || isEggDueToHatch(s.egg.conceivedAt, TOTAL_PAIRING_TO_HATCH_SECONDS))
    ).length;
    if (prevReadyEggCountRef.current >= 0 && readyCount > prevReadyEggCountRef.current) {
      soundEngine.playCatchSuccess('Perfect', false);
      showToast('🪺 An egg in your nest is ready to hatch!', 'gold');
    }
    prevReadyEggCountRef.current = readyCount;
  }, [saveData.nestSlots, instantHatchTest]);

  // Active Encounter & Resonance Ring State
  const [activeEncounter, setActiveEncounter] = useState<{
    spawnId: string;
    speciesId: SpeciesId;
    habitatId: HabitatId;
    encounterSeed: number;
    isSneaking: boolean;
    isStartled: boolean;
    startleStage: StartleStage;
    difficultyClass: CatchDifficultyClass;
    requiredHits: number;
    currentHitIndex: number;
    targetRadii: number[];
    currentTargetRadius: number;
    ringStartTimestampMs: number;
  } | null>(null);
  const activeEncounterRef = useRef(activeEncounter);
  activeEncounterRef.current = activeEncounter;

  const [ringRadiusUI, setRingRadiusUI] = useState<number>(1.0);
  const [aimDragProgress, setAimDragProgress] = useState<number>(0);
  const [lastCatchResolution, setLastCatchResolution] = useState<CatchResolution | null>(null);
  const [toastBanner, setToastBanner] = useState<{ text: string; tone: 'gold' | 'green' | 'rose' } | null>(null);

  // Mutable refs for 3D simulation communication
  const simControlsRef = useRef<{
    teleportPlayerTo: (x: number, z: number, targetYaw?: number) => void;
    startHoldingThrow: () => void;
    releaseHeldThrow: () => void;
    cancelHeldThrow: () => void;
    setSneakToggle: (sneak: boolean) => void;
    setVirtualStick: (dx: number, dz: number) => void;
    respawnAllPets: () => void;
    panCamera: (deltaYaw: number, deltaPitch?: number) => void;
    zoomCamera: (deltaDist: number) => void;
    resetCamera: () => void;
    setCameraSubject: (subject: 'player' | 'pet') => void;
    harvestBush: (bushId?: string) => void;
    tossBait: (itemId: string) => void;
    playFetch: () => void;
    petCompanion: () => void;
    selectCompanion: (petId: string) => void;
    toggleTimeOfDay: () => void;
    toggleCompanionStay: () => void;
    setQuickBerrySlots: (slots: [string | null, string | null, string | null]) => void;
  } | null>(null);

  // Virtual thumbstick state for mobile touch
  const [stickOffset, setStickOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickTouchIdRef = useRef<number | null>(null);
  const stickOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const showToast = useCallback((text: string, tone: 'gold' | 'green' | 'rose' = 'gold') => {
    setToastBanner({ text, tone });
  }, []);

  useEffect(() => {
    if (!toastBanner) return;
    const timer = window.setTimeout(() => setToastBanner(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastBanner]);

  // Track user gesture for AudioContext unlocking
  const handleUserGesture = useCallback(() => {
    soundEngine.notifyUserGesture();
  }, []);

  // Initialize Three.js Scene & 60fps Game Loop Once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();

    // Procedural Sunny Anime Afternoon Sky Dome Texture (Azure sky with warm horizon haze & soft clouds)
    const createSunnyDaySkyTexture = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Vertical gradient: top is high azure sky, bottom is warm golden horizon haze
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0.0, '#388fe8'); // High zenith anime blue
        grad.addColorStop(0.35, '#5cb8f8'); // Mid-sky azure
        grad.addColorStop(0.60, '#98d8fd'); // Soft light blue
        grad.addColorStop(0.78, '#cdeefe'); // Pale sky
        grad.addColorStop(0.90, '#fff4e6'); // Warm luminous golden afternoon horizon haze
        grad.addColorStop(1.0, '#fedcb2'); // Soft peach ground line
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 512);

        // Soft painted anime cumulus clouds along lower sky
        ctx.fillStyle = 'rgba(255, 255, 255, 0.76)';
        const clouds: Array<[number, number, number, number]> = [
          [50, 420, 60, 20],
          [105, 410, 75, 26],
          [170, 425, 55, 18],
          [280, 415, 70, 24],
          [350, 405, 85, 28],
          [420, 420, 65, 22],
          [485, 412, 50, 18],
          [210, 440, 50, 16],
          [380, 442, 55, 16],
        ];
        for (const [cx, cy, rx, ry] of clouds) {
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      return tex;
    };

    const sunnyDaySkyTex = createSunnyDaySkyTexture();
    const skyLoader = new THREE.TextureLoader();
    const skyDuskTex = skyLoader.load('/sky_dusk.png');
    skyDuskTex.colorSpace = THREE.SRGBColorSpace;
    skyDuskTex.wrapS = THREE.RepeatWrapping;
    skyDuskTex.wrapT = THREE.ClampToEdgeWrapping;

    // Sky Dome: large BackSide sphere using sunnyDaySkyTex
    const skyDomeGeo = new THREE.SphereGeometry(125, 36, 24);
    const skyDomeMat = new THREE.MeshBasicMaterial({
      map: sunnyDaySkyTex,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
    skyDome.position.set(0, -10, 0);
    scene.add(skyDome);
    scene.background = null;
    scene.fog = new THREE.FogExp2(0xd0e8f8, 0.0048); // Soft warm light-blue atmospheric haze

    // Low Third-Person Anime Camera: immersive third-person adventure framing (FOV 52)
    // positioned just behind and slightly above the player's head, looking forward down the path
    const camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 160);
    camera.position.set(0, 2.2, 16);

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();
    const isHeadless = isSoftwareGl || navigator.webdriver || /HeadlessChrome/i.test(navigator.userAgent);
    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isHeadless ? 1 : Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isHeadless;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Genshin-style Post-Processing: Soft Dreamy Bloom + ACES Output Pass (GPU only, skipped on software WebGL)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isHeadless) {
      try {
        const rt = new THREE.WebGLRenderTarget(width, height, {
          samples: 2,
          type: THREE.HalfFloatType,
        });
        composer = new EffectComposer(renderer, rt);
        composer.addPass(new RenderPass(scene, camera));
        bloomPass = new UnrealBloomPass(
          new THREE.Vector2(width, height),
          0.32, // Soft anime bloom strength
          0.55, // Smooth dreamy halo radius
          0.84  // Only bright highlights, windows, lanterns, and sparkles bloom
        );
        composer.addPass(bloomPass);
        composer.addPass(new OutputPass());
      } catch {
        composer = null;
      }
    }

    const renderScene = () => {
      if (composer && !isHeadless) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Context loss / restoration listeners
    let isContextLost = false;
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      isContextLost = true;
      console.warn('WebGL context lost, pausing rendering.');
    };
    const handleContextRestored = () => {
      isContextLost = false;
      console.log('WebGL context restored.');
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Studio Environment Map for glossy eyes & reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // 3-Point High-Contrast Fantasy RPG Key + Cool Indigo Shadow Fill + Golden Rim Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xffebd2, 0x3b4262, 0.92);
    hemiLight.position.set(0, 40, 0);
    scene.add(hemiLight);

    const sunKeyLight = new THREE.DirectionalLight(0xffe6b8, 3.25);
    sunKeyLight.position.set(-22, 18, 20);
    sunKeyLight.castShadow = !isHeadless;
    sunKeyLight.shadow.mapSize.width = 2048;
    sunKeyLight.shadow.mapSize.height = 2048;
    const d = 26;
    sunKeyLight.shadow.camera.left = -d;
    sunKeyLight.shadow.camera.right = d;
    sunKeyLight.shadow.camera.top = d;
    sunKeyLight.shadow.camera.bottom = -d;
    sunKeyLight.shadow.camera.near = 1;
    sunKeyLight.shadow.camera.far = 75;
    // Crisp sculpted shadow bias & normalBias for 3D fantasy RPG relief
    sunKeyLight.shadow.bias = -0.0003;
    sunKeyLight.shadow.normalBias = 0.012;
    sunKeyLight.shadow.radius = 1.6;
    scene.add(sunKeyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(16, 15, -18);
    scene.add(rimLight);

    // Warm streetlamp spotlights for night mode
    const streetLampGroup = new THREE.Group();
    const streetLampLight1 = new THREE.PointLight(0xf59e0b, 0, 18, 1.8);
    streetLampLight1.position.set(-6, 4.2, 8);
    streetLampGroup.add(streetLampLight1);
    const streetLampLight2 = new THREE.PointLight(0xf59e0b, 0, 18, 1.8);
    streetLampLight2.position.set(8, 4.2, 8);
    streetLampGroup.add(streetLampLight2);
    scene.add(streetLampGroup);

    // Dynamic Time-of-Day High-Contrast Fantasy RPG Lighting Controller
    const updateSkyAndLighting = (tod: 'day' | 'sunset' | 'night' | 'dawn') => {
      if (tod === 'night') {
        skyDomeMat.map = skyDuskTex;
        skyDomeMat.color.setHex(0x1e2b4a);
        skyDomeMat.needsUpdate = true;
        hemiLight.color.setHex(0x283858);
        hemiLight.groundColor.setHex(0x111827);
        hemiLight.intensity = 0.52;
        sunKeyLight.color.setHex(0x93c5fd);
        sunKeyLight.intensity = 1.25;
        rimLight.color.setHex(0x60a5fa);
        rimLight.intensity = 0.92;
        streetLampLight1.intensity = 2.8;
        streetLampLight2.intensity = 2.8;
        (scene.fog as THREE.FogExp2).color.setHex(0x0f172a);
        (scene.fog as THREE.FogExp2).density = 0.010;
      } else if (tod === 'dawn') {
        skyDomeMat.map = skyDuskTex;
        skyDomeMat.color.setHex(0xffddcc);
        skyDomeMat.needsUpdate = true;
        hemiLight.color.setHex(0xffe4c4);
        hemiLight.groundColor.setHex(0x3b4259);
        hemiLight.intensity = 0.88;
        sunKeyLight.color.setHex(0xffedd5);
        sunKeyLight.intensity = 2.75;
        rimLight.color.setHex(0xd8b4fe);
        rimLight.intensity = 1.05;
        streetLampLight1.intensity = 0;
        streetLampLight2.intensity = 0;
        (scene.fog as THREE.FogExp2).color.setHex(0x64496e);
        (scene.fog as THREE.FogExp2).density = 0.0072;
      } else if (tod === 'sunset') {
        skyDomeMat.map = skyDuskTex;
        skyDomeMat.color.setHex(0xffffff);
        skyDomeMat.needsUpdate = true;
        hemiLight.color.setHex(0xffebd2);
        hemiLight.groundColor.setHex(0x434c6e);
        hemiLight.intensity = 0.92;
        sunKeyLight.color.setHex(0xffdca8);
        sunKeyLight.position.set(-22, 16, 20);
        sunKeyLight.intensity = 3.10;
        rimLight.color.setHex(0xa5c4f7);
        rimLight.intensity = 1.12;
        streetLampLight1.intensity = 0;
        streetLampLight2.intensity = 0;
        (scene.fog as THREE.FogExp2).color.setHex(0xe29b7e);
        (scene.fog as THREE.FogExp2).density = 0.0060;
      } else {
        // High-Contrast Fantasy RPG Daylight (Default - Radiant Golden Sun + Rich Sculpted Shadows)
        skyDomeMat.map = sunnyDaySkyTex;
        skyDomeMat.color.setHex(0xffffff);
        skyDomeMat.needsUpdate = true;
        hemiLight.color.setHex(0xb8e2ff); // Crisp azure sky bounce
        hemiLight.groundColor.setHex(0x3a5234); // Deep forest-slate shadow bounce for high 3D contrast
        hemiLight.intensity = 1.05;
        sunKeyLight.color.setHex(0xfff4d6); // Radiant warm golden-white key sunlight
        sunKeyLight.position.set(-20, 24, 18); // Sculpting afternoon sun angle
        sunKeyLight.intensity = 3.35;
        rimLight.color.setHex(0xbae6fd); // Crisp sky-blue rim highlight on 3D contours
        rimLight.intensity = 1.15;
        streetLampLight1.intensity = 0;
        streetLampLight2.intensity = 0;
        (scene.fog as THREE.FogExp2).color.setHex(0xcce6f8);
        (scene.fog as THREE.FogExp2).density = 0.0046;
      }
    };
    updateSkyAndLightingRef.current = updateSkyAndLighting;
    updateSkyAndLighting(timeOfDayRef.current);

    // Build City Block World
    const world = buildCityBlockWorld(scene);

    // Static world meshes that can block the follow camera (trees, buildings, props).
    // Instanced grass / pebbles / flowers are excluded so tiny ground cover never yanks the camera.
    const cameraOccluders = world.worldGroup.children.filter(
      (obj) => !(obj as THREE.InstancedMesh).isInstancedMesh
    );
    // Precompute world-space fade radii for registered foliage canopies (group scales applied by now)
    world.occlusionFadeMeshes.forEach((fm) => {
      fm.getWorldScale(_tempVecA);
      fm.userData.fadeRadiusWorld =
        (fm.userData.fadeRadius || 1.5) * Math.max(_tempVecA.x, _tempVecA.y, _tempVecA.z);
    });

    // Genshin-style Floating Golden-Hour Anime Dust Motes & Leaf Petals
    const moteCount = 65;
    const moteGeo = new THREE.OctahedronGeometry(0.048, 0);
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.72,
    });
    const moteInstanced = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    moteInstanced.frustumCulled = false;
    const moteSeeds: Array<{ x: number; y: number; z: number; speed: number; phase: number; drift: number }> = [];
    const _moteDummy = new THREE.Object3D();
    const _moteColor = new THREE.Color();
    for (let i = 0; i < moteCount; i++) {
      const mx = ((i * 17.3) % 52) - 26;
      const mz = ((i * 29.7) % 52) - 26;
      const my = 0.8 + ((i * 7.1) % 6.2);
      moteSeeds.push({
        x: mx,
        y: my,
        z: mz,
        speed: 0.45 + (i % 5) * 0.14,
        phase: i * 1.37,
        drift: 0.6 + (i % 4) * 0.25,
      });
      _moteDummy.position.set(mx, my, mz);
      _moteDummy.updateMatrix();
      moteInstanced.setMatrixAt(i, _moteDummy.matrix);
      _moteColor.setHex(i % 3 === 0 ? 0xfffae0 : i % 3 === 1 ? 0xffdf80 : 0xd9f99d);
      moteInstanced.setColorAt(i, _moteColor);
    }
    moteInstanced.instanceMatrix.needsUpdate = true;
    if (moteInstanced.instanceColor) moteInstanced.instanceColor.needsUpdate = true;
    scene.add(moteInstanced);

    // Build Player Explorer Avatar
    const playerRig = createPlayerModel();
    const initialSavedPos = saveDataRef.current.playerPosition || { x: 0, y: 0.1, z: 12 };
    playerRig.group.position.set(
      initialSavedPos.x,
      world.getGroundHeightAt(initialSavedPos.x, initialSavedPos.z),
      initialSavedPos.z
    );
    scene.add(playerRig.group);

    // 3D Thrown Resonance Ring Mesh in the World
    const thrownRingGroup = new THREE.Group();
    const thrownRingMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.055, 14, 36),
      new THREE.MeshToonMaterial({
        color: 0x4ade80,
        gradientMap: createToonGradientMap(),
        emissive: 0x22c55e,
        emissiveIntensity: 0.95,
      })
    );
    thrownRingMesh.rotation.x = Math.PI / 2;
    thrownRingGroup.add(thrownRingMesh);
    thrownRingGroup.visible = false;
    scene.add(thrownRingGroup);

    // 3D World-Space Expanding & Shrinking Resonance Ring around target pet while holding Throw
    const worldResonanceRingMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.95,
    });
    const worldResonanceRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.045, 14, 52),
      worldResonanceRingMat
    );
    worldResonanceRing.rotation.x = Math.PI / 2;
    worldResonanceRing.visible = false;
    scene.add(worldResonanceRing);

    const worldSweetSpotRingMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.82,
    });
    const worldSweetSpotRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.03, 12, 44),
      worldSweetSpotRingMat
    );
    worldSweetSpotRing.rotation.x = Math.PI / 2;
    worldSweetSpotRing.visible = false;
    scene.add(worldSweetSpotRing);

    // Pooled Catch Burst Particles
    const burstParticles: BurstParticle[] = [];
    const particleGeo = new THREE.OctahedronGeometry(0.08, 0);
    for (let i = 0; i < 28; i++) {
      const pMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfde047 : 0x34d399,
        transparent: true,
        opacity: 0,
      });
      const pMesh = new THREE.Mesh(particleGeo, pMat);
      pMesh.visible = false;
      scene.add(pMesh);
      burstParticles.push({
        mesh: pMesh,
        velocity: new THREE.Vector3(),
        life: 0,
        maxLife: 0.75,
      });
    }

    const triggerParticleBurst = (origin: THREE.Vector3, isRoyal: boolean) => {
      burstParticles.forEach((p, idx) => {
        p.mesh.position.copy(origin);
        p.mesh.position.y += 0.6;
        const angle = (idx / burstParticles.length) * Math.PI * 2;
        const upSpeed = 2.2 + (idx % 4) * 0.9;
        const outSpeed = 1.8 + (idx % 3) * 0.85;
        p.velocity.set(Math.cos(angle) * outSpeed, upSpeed, Math.sin(angle) * outSpeed);
        p.life = 0.001;
        p.maxLife = 0.7 + (idx % 3) * 0.15;
        (p.mesh.material as THREE.MeshBasicMaterial).color.set(
          isRoyal ? 0xffe066 : idx % 2 === 0 ? 0xfde047 : 0x4ade80
        );
        p.mesh.visible = true;
      });
    };

    const headBarsOverlay = document.createElement('div');
    headBarsOverlay.style.cssText =
      'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5;';
    container.appendChild(headBarsOverlay);

    // Initialize 3D Foraging Bushes
    const bushInstances: Bush3DInstance[] = FORAGE_SPOTS.map((spot) => {
      const bush = create3DBush(spot);
      scene.add(bush.group);
      return bush;
    });
    bushInstancesRef.current = bushInstances;

    // Active Companion Follower in 3D
    let companionInstance: CompanionInstance | null = null;
    const spawnCompanionInScene = (petId: string) => {
      if (companionInstance) {
        scene.remove(companionInstance.rig.group);
        companionInstance.heartParticles.forEach((p) => scene.remove(p.mesh));
        companionInstance = null;
      }
      const pet =
        saveDataRef.current.ownedPets.find((p) => p.id === petId) ||
        (saveDataRef.current.partySlots?.[0]
          ? saveDataRef.current.ownedPets.find((p) => p.id === saveDataRef.current.partySlots![0])
          : null) ||
        (saveDataRef.current.party?.[0]
          ? saveDataRef.current.ownedPets.find((p) => p.id === saveDataRef.current.party![0])
          : null) ||
        saveDataRef.current.ownedPets[0];
      if (!pet) return;

      const bondData = (saveDataRef.current.companionBonds || {})[pet.id] || { bondXp: 15, bondLevel: 1 };
      const startPos = playerRig.group.position.clone().add(new THREE.Vector3(-1.2, 0, 1.2));
      startPos.y = world.getGroundHeightAt(startPos.x, startPos.z);
      companionInstance = createCompanionFollower(pet, startPos, scene, bondData.bondXp);
      companionInstanceRef.current = companionInstance;
    };
    spawnCompanionInSceneRef.current = spawnCompanionInScene;

    const initialCompanionId =
      saveDataRef.current.partySlots?.[0] ||
      saveDataRef.current.party?.[0] ||
      saveDataRef.current.activeCompanionId ||
      saveDataRef.current.ownedPets[0]?.id;
    if (initialCompanionId) {
      spawnCompanionInScene(initialCompanionId);
    }

    const wildPets: WildPetInstance[] = world.spawnPoints.map((sp: SpawnPoint, idx: number) => {
      const isNight = timeOfDayRef.current === 'night';
      const initialMood: 'calm' | 'sleeping' | 'wary' = (isNight && idx === 0) ? 'sleeping' : 'calm';

      // Wild pets in the world are standard Normal encounters; Royal is rolled at catch time or during breeding
      const rig = createPetModel(sp.species, 'dark_brown', 'Normal');
      rig.group.scale.setScalar(SPECIES_WORLD_SCALE[sp.species] ?? 1);
      rig.group.position.copy(sp.position);
      rig.group.rotation.y = (idx * 1.7) % (Math.PI * 2);
      rig.setMoodState(initialMood);
      scene.add(rig.group);

      const headBarEl = document.createElement('div');
      headBarEl.style.cssText =
        'position:absolute;left:0;top:0;display:none;flex-direction:column;align-items:center;gap:3px;pointer-events:none;will-change:transform;';

      const headBadgeEl = document.createElement('div');
      headBadgeEl.style.cssText =
        'display:none;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;border-radius:9999px;font-weight:900;font-size:12px;line-height:1;color:#0f172a;background:#fbbf24;border:1.5px solid rgba(255,255,255,0.92);box-shadow:0 2px 8px rgba(0,0,0,0.65);transform-origin:bottom center;transition:background-color 120ms ease,color 120ms ease;';
      headBadgeEl.textContent = '?';

      const headBarTrackEl = document.createElement('div');
      headBarTrackEl.style.cssText =
        'width:40px;height:5px;border-radius:9999px;background:rgba(15,23,42,0.88);border:1px solid rgba(255,255,255,0.32);overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.7);';

      const headBarFillEl = document.createElement('div');
      headBarFillEl.style.cssText =
        'height:100%;width:0%;border-radius:9999px;background:#34d399;transition:background-color 120ms ease;';

      headBarTrackEl.appendChild(headBarFillEl);
      headBarEl.appendChild(headBadgeEl);
      headBarEl.appendChild(headBarTrackEl);
      headBarsOverlay.appendChild(headBarEl);

      return {
        spawnId: sp.id,
        species: sp.species,
        habitat: sp.habitat,
        rig,
        homePos: sp.position.clone(),
        wanderTarget: sp.position.clone(),
        wanderTimer: 2 + idx * 1.5,
        mood: 'calm',
        startleProgress: 0,
        reactionState: 'calm',
        reactionPopTimer: 0,
        headBarEl,
        headBadgeEl,
        headBarFillEl,
        isFleeing: false,
        fleeTimer: 0,
        isRelocating: false,
        relocateTarget: sp.position.clone(),
        relocateTimer: 0,
        startleStage: 0,
        respawnTimer: 0,
        active: true,
        encounterSeed: 100000 + idx * 7919 + (Date.now() % 10000),
      };
    });

    // Pre-warm shaders
    renderer.compile(scene, camera);

    // Input & Simulation State
    const heldKeys: Record<string, boolean> = {};
    let manualSneakToggle = false;
    let virtualStick = { dx: 0, dz: 0 };
    let playerYaw = 0;
    let throwAnimProgress = 0;
    let ringFlightProgress = 0;
    let isRingFlying = false;
    let cameraShakeIntensity = 0;
    let hitstopTimer = 0;
    let stepSoundTimer = 0;

    // Camera Orbit / Pan State Around Subject (Low third-person anime adventure framing)
    let camOrbitYaw = 0;
    let camOrbitPitch = 0.16; // Low angle looking forward down the path at eye level
    let camOrbitDistance = 3.8; // Positioned just behind and slightly above player head
    let camSubject: 'player' | 'pet' = 'player';
    let isCamDragging = false;
    let camDragPointerId: number | null = null;
    let prevCamX = 0;
    let prevCamY = 0;
    let hasLastMousePos = false;
    let lastMouseX = 0;
    let lastMouseY = 0;

    // Begin holding the Throw button in-world (without switching to a separate minigame screen!)
    const startHoldingThrowOnPet = (wp: WildPetInstance) => {
      if (!wp.active || wp.isFleeing || wp.isRelocating) return;
      if (activeEncounterRef.current) return; // Already in an active encounter or multi-hit chain
      const dist = wp.rig.group.position.distanceTo(playerRig.group.position);
      if (dist > TUNING.catchRangeMeters) {
        showToast(`Sneak closer to ${SPECIES_BY_ID[wp.species]?.name ?? 'the pet'} (within ${TUNING.catchRangeMeters}m) to hold Throw!`, 'gold');
        return;
      }

      soundEngine.notifyUserGesture();
      const newSeed = ((Date.now() & 0xfffffff) ^ (wp.encounterSeed + 12345)) >>> 0;
      wp.encounterSeed = newSeed;

      // Face the pet
      const dx = wp.rig.group.position.x - playerRig.group.position.x;
      const dz = wp.rig.group.position.z - playerRig.group.position.z;
      playerYaw = Math.atan2(dx, dz);
      playerRig.group.rotation.y = playerYaw;

      const spCfg = SPECIES_BY_ID[wp.species];
      const effectiveDifficulty: CatchDifficultyClass =
        catchDifficultyOverrideRef.current !== 'common'
          ? catchDifficultyOverrideRef.current
          : spCfg?.difficultyClass ?? 'common';
      const catchPlan = generateEncounterCatchPlan(newSeed, effectiveDifficulty);

      const startNow = performance.now();
      const newEnc = {
        spawnId: wp.spawnId,
        speciesId: wp.species,
        habitatId: wp.habitat,
        encounterSeed: newSeed,
        isSneaking: true,
        isStartled: wp.startleStage > 0,
        startleStage: wp.startleStage,
        difficultyClass: effectiveDifficulty,
        requiredHits: catchPlan.requiredHits,
        currentHitIndex: 0,
        targetRadii: catchPlan.targetRadii,
        currentTargetRadius: catchPlan.targetRadii[0],
        ringStartTimestampMs: startNow,
      };
      activeEncounterRef.current = newEnc;
      setActiveEncounter(newEnc);
      setRingRadiusUI(1.0);
    };

    const cancelHeldThrow = () => {
      activeEncounterRef.current = null;
      setActiveEncounter(null);
      worldResonanceRing.visible = false;
      worldSweetSpotRing.visible = false;
      thrownRingGroup.visible = false;
    };

    // Release the held Throw button -> evaluate current sweetspot hit or complete multi-hit catch
    const releaseHeldThrow = () => {
      const enc = activeEncounterRef.current;
      if (!enc || shellStateRef.current !== 'playing') return;

      const releaseTime = performance.now();
      const heldMs = releaseTime - enc.ringStartTimestampMs;

      const targetWild = wildPets.find((w) => w.spawnId === enc.spawnId);
      if (!targetWild || !targetWild.active || targetWild.isFleeing || targetWild.isRelocating) {
        cancelHeldThrow();
        return;
      }

      // If tapped for less than 70ms by accident on first hit, ensure it's at least evaluated cleanly
      const effectiveTapTime = heldMs < 70 ? enc.ringStartTimestampMs + 70 : releaseTime;
      const spCfg = SPECIES_BY_ID[enc.speciesId];
      const elapsedRingMs = Math.max(0, effectiveTapTime - enc.ringStartTimestampMs);
      const normRadius = computeNormalizedRingRadius(
        elapsedRingMs,
        spCfg,
        enc.isStartled,
        enc.difficultyClass,
        enc.startleStage
      );
      const latencyToleranceNormalized =
        (TUNING.latencyToleranceMs / spCfg.ringDurationMs) * 0.35;
      const stepTiming = evaluateRingTiming(
        normRadius,
        spCfg,
        enc.isSneaking,
        latencyToleranceNormalized,
        {
          targetRadius: enc.currentTargetRadius,
          difficultyClass: enc.difficultyClass,
          startleStage: enc.startleStage,
        }
      );

      // Multi-hit chain check: if this hit succeeded and more hits remain in the chain, advance to next random sweetspot!
      if (
        (stepTiming.quality === 'Perfect' || stepTiming.quality === 'Good') &&
        enc.currentHitIndex + 1 < enc.requiredHits
      ) {
        const nextHitIndex = enc.currentHitIndex + 1;
        const nextTargetRadius = enc.targetRadii[nextHitIndex] ?? enc.currentTargetRadius;
        const nowMs = performance.now();
        const nextEnc = {
          ...enc,
          currentHitIndex: nextHitIndex,
          currentTargetRadius: nextTargetRadius,
          ringStartTimestampMs: nowMs,
        };
        activeEncounterRef.current = nextEnc;
        setActiveEncounter(nextEnc);
        setRingRadiusUI(1.0);

        soundEngine.notifyUserGesture();
        soundEngine.playCatchSuccess(stepTiming.quality, false);
        triggerParticleBurst(targetWild.rig.group.position, false);
        cameraShakeIntensity = 0.06;
        showToast(
          `✨ Sweetspot Hit ${nextHitIndex}/${enc.requiredHits} (${stepTiming.quality})! Release on Green for Hit ${nextHitIndex + 1}/${enc.requiredHits}!`,
          'green'
        );
        return;
      }

      // Clear active hold state immediately so final resolution fires once
      activeEncounterRef.current = null;
      setActiveEncounter(null);
      worldResonanceRing.visible = false;
      worldSweetSpotRing.visible = false;

      soundEngine.notifyUserGesture();
      soundEngine.playThrowWhoosh();
      throwAnimProgress = 0.01;
      ringFlightProgress = 0.01;
      isRingFlying = true;
      thrownRingGroup.visible = true;

      const resolution = resolveServerCatch(
        {
          encounterSeed: enc.encounterSeed,
          speciesId: enc.speciesId,
          habitatId: enc.habitatId,
          ringStartTimestampMs: enc.ringStartTimestampMs,
          tapTimestampMs: effectiveTapTime,
          isSneaking: enc.isSneaking,
          isStartled: enc.isStartled,
          startleStage: enc.startleStage,
          difficultyClass: enc.difficultyClass,
          targetRadiusOverride: enc.currentTargetRadius,
          royalOddsOverride: royalTestBoostRef.current ? 0.25 : undefined,
        },
        saveDataRef.current.encyclopedia
      );

      // Update & autosave in SaveStore immediately
      const updatedSave = recordCatchInSave(
        {
          ...saveDataRef.current,
          playerPosition: {
            x: Math.round(playerRig.group.position.x * 100) / 100,
            y: Math.round(playerRig.group.position.y * 100) / 100,
            z: Math.round(playerRig.group.position.z * 100) / 100,
          },
        },
        enc.speciesId,
        resolution.quality,
        resolution.pet
      );
      saveStore.save(updatedSave);
      setSaveData(updatedSave);

      if (resolution.quality === 'Perfect' || resolution.quality === 'Good') {
        const isRoyal = resolution.pet?.variant === 'Royal';
        soundEngine.playCatchSuccess(resolution.quality, isRoyal);
        hitstopTimer = 0.06; // 60ms hitstop
        cameraShakeIntensity = isRoyal ? 0.24 : 0.14;

        if (targetWild) {
          triggerParticleBurst(targetWild.rig.group.position, isRoyal);
          targetWild.active = false;
          targetWild.isFleeing = false;
          targetWild.isRelocating = false;
          targetWild.startleStage = 0;
          targetWild.rig.group.visible = false;
          targetWild.respawnTimer = rollRandomRespawnDelaySeconds();
        }

        setLastCatchResolution(resolution);
        setShellState('catch_reveal');
      } else {
        // Failed catch always triggers Stage 3: pet runs far away from the player and disappears (50m respawn timer)
        soundEngine.playCatchFail();
        cameraShakeIntensity = 0.09;
        if (targetWild) {
          targetWild.startleStage = 3;
          targetWild.isRelocating = false;
          targetWild.isFleeing = true;
          targetWild.fleeTimer = 2.2;
          targetWild.mood = 'wary';
          targetWild.rig.setMoodState('wary');
        }
        showToast(
          `Missed the sweet spot! ${SPECIES_BY_ID[enc.speciesId]?.name ?? 'The pet'} broke free and fled far away!`,
          'rose'
        );
      }
    };

    // Ensures a companion is present in the scene; respawns it from the active save after a save or dev-mode switch.
    const ensureCompanionSpawned = (): boolean => {
      if (companionInstanceRef.current) return true;
      const fallbackId =
        saveDataRef.current.partySlots?.[0] ||
        saveDataRef.current.party?.[0] ||
        saveDataRef.current.activeCompanionId ||
        saveDataRef.current.ownedPets[0]?.id;
      if (fallbackId && spawnCompanionInSceneRef.current) {
        spawnCompanionInSceneRef.current(fallbackId);
      }
      return companionInstanceRef.current != null;
    };

    simControlsRef.current = {
      teleportPlayerTo: (x: number, z: number, targetYaw?: number) => {
        cancelHeldThrow();
        const y = world.getGroundHeightAt(x, z);
        playerRig.group.position.set(x, y, z);
        if (typeof targetYaw === 'number') {
          playerYaw = targetYaw;
          playerRig.group.rotation.y = targetYaw;
        }
        setShellState('playing');
      },
      startHoldingThrow: () => {
        let best: WildPetInstance | null = null;
        let bestDist = TUNING.catchRangeMeters;
        for (const wp of wildPets) {
          if (!wp.active || wp.isFleeing) continue;
          const d = wp.rig.group.position.distanceTo(playerRig.group.position);
          if (d <= bestDist) {
            bestDist = d;
            best = wp;
          }
        }
        if (best) startHoldingThrowOnPet(best);
      },
      releaseHeldThrow,
      cancelHeldThrow,
      setSneakToggle: (sneak: boolean) => {
        manualSneakToggle = sneak;
        setIsSneakingUI(sneak);
      },
      setVirtualStick: (dx: number, dz: number) => {
        virtualStick = { dx, dz };
      },
      respawnAllPets: () => {
        cancelHeldThrow();
        wildPets.forEach((wp) => {
          wp.active = true;
          wp.isFleeing = false;
          wp.fleeTimer = 0;
          wp.isRelocating = false;
          wp.relocateTimer = 0;
          wp.startleStage = 0;
          wp.respawnTimer = 0;
          wp.rig.group.position.copy(wp.homePos);
          wp.rig.group.scale.setScalar(SPECIES_WORLD_SCALE[wp.species] ?? 1);
          wp.rig.group.visible = true;
          wp.mood = 'calm';
          wp.startleProgress = 0;
          wp.reactionState = 'calm';
          wp.reactionPopTimer = 0;
          wp.rig.setMoodState('calm');
        });
        showToast('All wild pets respawned (Startle stages reset)!', 'green');
      },
      panCamera: (deltaYaw: number, deltaPitch: number = 0) => {
        camOrbitYaw += deltaYaw;
        camOrbitPitch = THREE.MathUtils.clamp(camOrbitPitch + deltaPitch, 0.12, 1.25);
      },
      zoomCamera: (deltaDist: number) => {
        camOrbitDistance = THREE.MathUtils.clamp(camOrbitDistance + deltaDist, 4.2, 19.0);
      },
      resetCamera: () => {
        camOrbitYaw = 0;
        camOrbitPitch = 0.46;
        camOrbitDistance = 10.6;
      },
      setCameraSubject: (subject: 'player' | 'pet') => {
        camSubject = subject;
        setCameraSubjectMode(subject);
      },
      harvestBush: (bushId?: string) => {
        const targetId = bushId || nearbyBushRef.current?.id;
        const bush = bushInstancesRef.current.find((b) => b.spot.id === targetId && !b.harvested);
        if (!bush) return;

        bush.harvested = true;
        bush.respawnTimer = 35.0;
        bush.foliageMeshes.forEach((m) => (m.material as THREE.MeshStandardMaterial).color.setHex(0x274320));
        bush.berrySprites.forEach((m) => (m.visible = false));
        bush.sparkleGroup.visible = false;

        soundEngine.playHarvestBerrySound();

        const possible = bush.spot.possibleItems;
        const pickedKey = possible[Math.floor(Math.random() * possible.length)];
        const itemDef = FORAGE_ITEMS[pickedKey] || FORAGE_ITEMS.ember_berry;

        const nextInv = { ...(saveDataRef.current.inventory || {}) };
        nextInv[pickedKey] = (nextInv[pickedKey] || 0) + 1;
        const nextSave: SaveDataV2 = {
          ...saveDataRef.current,
          inventory: nextInv,
          lastSavedAt: new Date().toISOString(),
        };
        saveStore.save(nextSave);
        setSaveData(nextSave);
        showToast(`Harvested +1 ${itemDef.name}! ${itemDef.icon}`, 'green');
      },
      tossBait: (itemId: string) => {
        const itemDef = FORAGE_ITEMS[itemId];
        if (!itemDef) return;

        const curInv = { ...(saveDataRef.current.inventory || {}) };
        if ((curInv[itemId] || 0) <= 0) {
          showToast(`No ${itemDef.name} remaining in your bag!`, 'rose');
          return;
        }

        curInv[itemId] = (curInv[itemId] || 0) - 1;
        const nextSave: SaveDataV2 = {
          ...saveDataRef.current,
          inventory: curInv,
          lastSavedAt: new Date().toISOString(),
        };
        saveStore.save(nextSave);
        setSaveData(nextSave);

        soundEngine.playTreatTossSound();

        const forwardDir = new THREE.Vector3(0, 0, -3.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerRig.group.rotation.y);
        const treatPos = playerRig.group.position.clone().add(forwardDir);
        treatPos.y = world.getGroundHeightAt(treatPos.x, treatPos.z) + 0.12;

        const treatGroup = new THREE.Group();
        treatGroup.position.copy(treatPos);

        const treatMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 12, 12),
          new THREE.MeshToonMaterial({
            color: new THREE.Color(itemDef.hexColor),
            gradientMap: createToonGradientMap(),
            emissive: new THREE.Color(itemDef.hexColor),
            emissiveIntensity: 0.65,
          })
        );
        treatGroup.add(treatMesh);

        const scentRingGeo = new THREE.RingGeometry(0.2, 0.28, 24);
        scentRingGeo.rotateX(-Math.PI / 2);
        const scentRingMesh = new THREE.Mesh(
          scentRingGeo,
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(itemDef.hexColor),
            transparent: true,
            opacity: 0.6,
            side: THREE.DoubleSide,
          })
        );
        scentRingMesh.position.y = 0.02;
        treatGroup.add(scentRingMesh);
        scene.add(treatGroup);

        activeBaitRef.current = {
          id: `bait_${Date.now()}`,
          itemId,
          position: treatPos,
          groundY: treatPos.y,
          meshGroup: treatGroup,
          scentRingMesh,
          durationRemaining: 15.0,
          scentRadius: itemDef.scentRadiusMeters,
          consumed: false,
          attractedPetSpawnId: null,
        };

        showToast(`Tossed ${itemDef.name}! Scent is spreading in the air... 🍓`, 'gold');
      },
      playFetch: () => {
        ensureCompanionSpawned();
        soundEngine.playTreatTossSound();
        const forwardDir = new THREE.Vector3(0, 1.2, -5.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerRig.group.rotation.y);
        const ballPos = playerRig.group.position.clone().add(new THREE.Vector3(0, 1.2, 0));

        const ballGroup = new THREE.Group();
        ballGroup.position.copy(ballPos);
        const ballMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.15, 14, 14),
          new THREE.MeshToonMaterial({
            color: 0xfbbf24,
            gradientMap: createToonGradientMap(),
            emissive: 0xd97706,
            emissiveIntensity: 0.45,
          })
        );
        ballGroup.add(ballMesh);
        scene.add(ballGroup);

        activeToyBallRef.current = {
          id: `ball_${Date.now()}`,
          position: ballPos,
          velocity: forwardDir.multiplyScalar(1.4),
          meshGroup: ballGroup,
          bounces: 0,
          isRetrieved: false,
          fetchTimer: 0,
        };

        showToast('Tossed Bouncy Ball! Companion is running to fetch it! 🎾', 'gold');
      },
      petCompanion: () => {
        if (!ensureCompanionSpawned()) return;
        if (companionInstanceRef.current) {
          triggerHeartBurst(companionInstanceRef.current);
        }
        soundEngine.playPetBondJoySound();

        const { nextSave, granted, cappedFlags } = applyBondGains(saveDataRef.current, BOND_BRUSH_GAIN);
        saveStore.save(nextSave);
        setSaveData(nextSave);

        const totalGranted = granted[0] + granted[1] + granted[2];
        if (totalGranted > 0) {
          if (cappedFlags.some(Boolean)) {
            showToast(`💖 Bond +${totalGranted.toFixed(1)} (capped by creature level)`, 'gold');
          } else {
            showToast(`💖 Bond +${totalGranted.toFixed(1)} across the party`, 'gold');
          }
        } else if (cappedFlags.some(Boolean)) {
          showToast('Bond capped for creature level (Level up to expand bond cap)', 'gold');
        } else {
          const ms = msUntilDubaiMidnight();
          const totalMins = Math.floor(Math.max(0, ms) / 60000);
          const hours = Math.floor(totalMins / 60);
          const mins = totalMins % 60;
          const timeStr = `${hours}:${String(mins).padStart(2, '0')}`;
          showToast(
            `Bond allowance filled for today - resets at midnight UAE time (in ${timeStr})`,
            'gold'
          );
        }
      },
      selectCompanion: (petId: string) => {
        const curSlots: [string | null, string | null, string | null] = saveDataRef.current.partySlots
          ? [...saveDataRef.current.partySlots]
          : saveDataRef.current.party
          ? [...saveDataRef.current.party]
          : [saveDataRef.current.activeCompanionId ?? null, null, null];

        const nextSlots: [string | null, string | null, string | null] = [
          petId,
          curSlots[1] === petId ? null : curSlots[1],
          curSlots[2] === petId ? null : curSlots[2],
        ];

        const nextSave: SaveDataV2 = {
          ...saveDataRef.current,
          activeCompanionId: petId,
          partySlots: nextSlots,
          party: nextSlots,
          lastSavedAt: new Date().toISOString(),
        };
        saveStore.save(nextSave);
        setSaveData(nextSave);
        if (spawnCompanionInSceneRef.current) {
          spawnCompanionInSceneRef.current(petId);
        }
        showToast('Selected new active traveling companion! 🐾', 'gold');
      },
      toggleTimeOfDay: () => {
        const current = timeOfDayRef.current;
        const next = current === 'sunset' ? 'night' : current === 'night' ? 'dawn' : current === 'dawn' ? 'day' : 'sunset';
        timeOfDayRef.current = next;
        setTimeOfDay(next);
        if (updateSkyAndLightingRef.current) {
          updateSkyAndLightingRef.current(next);
        }
        const nextSave: SaveDataV2 = {
          ...saveDataRef.current,
          timeOfDay: next,
          lastSavedAt: new Date().toISOString(),
        };
        saveStore.save(nextSave);
        setSaveData(nextSave);
        showToast(`Sky atmosphere shifted to ${next === 'night' ? '🌙 Night' : next === 'dawn' ? '🌅 Dawn' : next === 'day' ? '☀️ Daylight' : '🌇 Sunset'}!`, 'gold');
      },
      toggleCompanionStay: () => {
        if (!ensureCompanionSpawned()) return;
        const nextStay = !companionStayModeRef.current;
        setCompanionStayMode(nextStay);
        companionStayModeRef.current = nextStay;
        if (companionInstanceRef.current) {
          triggerHeartBurst(companionInstanceRef.current);
        }
        soundEngine.playPetBondJoySound();
        showToast(
          nextStay ? '🛑 Companion: Sitting & staying here!' : '🐾 Companion: Following you!',
          'gold'
        );
      },
      setQuickBerrySlots: (slots: [string | null, string | null, string | null]) => {
        const nextSave: SaveDataV2 = {
          ...saveDataRef.current,
          quickBerrySlots: slots,
          lastSavedAt: new Date().toISOString(),
        };
        saveStore.save(nextSave);
        setSaveData(nextSave);
        showToast('⚡ Quick Berry slots updated!', 'gold');
      },
    };

    // Keyboard & Pointer Listeners
    const onKeyDown = (e: KeyboardEvent) => {
      soundEngine.notifyUserGesture();
      if (isTrainingOpenRef.current) {
        return;
      }
      heldKeys[e.code] = true;

      if (e.code === 'AltLeft' || e.code === 'AltRight' || e.key === 'Alt') {
        e.preventDefault();
        setIsAltHeld(true);
        isAltHeldRef.current = true;
        hasLastMousePos = false;
        return;
      }

      if (e.code === 'KeyB') {
        if (shellStateRef.current === 'playing') {
          setIsBagOpen((prev) => !prev);
          cancelHeldThrow();
        }
        return;
      }

      if (e.code === 'KeyP') {
        if (shellStateRef.current === 'playing') {
          setIsPartyOpen((prev) => !prev);
          cancelHeldThrow();
        }
        return;
      }

      if (e.code === 'Digit1') {
        const slot0 = saveDataRef.current.quickBerrySlots?.[0];
        if (slot0 && (saveDataRef.current.inventory?.[slot0] || 0) > 0) {
          simControlsRef.current?.tossBait(slot0);
        }
        return;
      }
      if (e.code === 'Digit2') {
        const slot1 = saveDataRef.current.quickBerrySlots?.[1];
        if (slot1 && (saveDataRef.current.inventory?.[slot1] || 0) > 0) {
          simControlsRef.current?.tossBait(slot1);
        }
        return;
      }
      if (e.code === 'Digit3') {
        const slot2 = saveDataRef.current.quickBerrySlots?.[2];
        if (slot2 && (saveDataRef.current.inventory?.[slot2] || 0) > 0) {
          simControlsRef.current?.tossBait(slot2);
        }
        return;
      }

      if (e.code === 'KeyF') {
        if (shellStateRef.current === 'playing' && companionInstanceRef.current) {
          simControlsRef.current?.toggleCompanionStay();
        }
        return;
      }

      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        setIsSprinting(true);
        isSprintingRef.current = true;
      }
      if (e.code === 'KeyC') {
        manualSneakToggle = !manualSneakToggle;
        setIsSneakingUI(manualSneakToggle);
        showToast(manualSneakToggle ? 'Sneak Mode: Locked ON' : 'Sneak Mode: OFF', 'gold');
      } else if (e.code === 'KeyM') {
        const muted = soundEngine.toggleMute();
        setIsMuted(muted);
      } else if (e.code === 'KeyH') {
        setDockCollapsed((c) => !c);
      } else if (e.code === 'Escape') {
        if (isEvolutionModalOpenRef.current) {
          setIsEvolutionModalOpen(false);
          setEvolutionModalPet(null);
          return;
        }
        if (isBagOpenRef.current) {
          setIsBagOpen(false);
          return;
        }
        if (isPartyOpenRef.current) {
          setIsPartyOpen(false);
          return;
        }
        if (isGameMenuOpenRef.current) {
          setIsGameMenuOpen(false);
          return;
        }
        if (activeEncounterRef.current) {
          cancelHeldThrow();
        } else if (shellStateRef.current === 'playing') {
          setIsGameMenuOpen(true);
          cancelHeldThrow();
        } else if (
          shellStateRef.current === 'paused' ||
          shellStateRef.current === 'encyclopedia' ||
          shellStateRef.current === 'breeding'
        ) {
          setShellState('playing');
        }
      } else if (e.code === 'Tab') {
        e.preventDefault();
        if (shellStateRef.current === 'playing') {
          cancelHeldThrow();
          setShellState('encyclopedia');
        } else if (shellStateRef.current === 'encyclopedia') {
          setShellState('playing');
        }
      } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') {
        if (shellStateRef.current === 'title') {
          e.preventDefault();
          setShellState('playing');
        } else if (shellStateRef.current === 'playing') {
          // If player presses E, Space, or Enter while near NestGym, open TrainingModal
          if (nearbyGymRef.current && !activeEncounterRef.current) {
            e.preventDefault();
            for (const k of Object.keys(heldKeys)) heldKeys[k] = false;
            setIsTrainingOpen(true);
            return;
          }
          // If player presses E while near a rustling forage bush, harvest it!
          if (e.code === 'KeyE' && nearbyBushRef.current && !activeEncounterRef.current) {
            e.preventDefault();
            simControlsRef.current?.harvestBush(nearbyBushRef.current.id);
            return;
          }
          // If player presses E while near a walkable nest spot, open Breeding
          if (e.code === 'KeyE' && nearbyNestRef.current && !activeEncounterRef.current) {
            e.preventDefault();
            setShellState('breeding');
            return;
          }
          if (e.code === 'Space' || e.code === 'KeyE') {
            e.preventDefault();
            if (!e.repeat && !activeEncounterRef.current) {
              simControlsRef.current?.startHoldingThrow();
            }
          }
        } else if (shellStateRef.current === 'catch_reveal' && (e.code === 'Space' || e.code === 'Enter')) {
          e.preventDefault();
          setActiveEncounter(null);
          setShellState('playing');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      heldKeys[e.code] = false;
      if (e.code === 'AltLeft' || e.code === 'AltRight' || e.key === 'Alt') {
        e.preventDefault();
        setIsAltHeld(false);
        isAltHeldRef.current = false;
        hasLastMousePos = false;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        setIsSprinting(false);
        isSprintingRef.current = false;
      }
      if ((e.code === 'Space' || e.code === 'KeyE') && activeEncounterRef.current) {
        e.preventDefault();
        releaseHeldThrow();
      }
    };

    const onWindowPointerMove = (e: PointerEvent) => {
      if (
        shellStateRef.current !== 'playing' ||
        isAltHeldRef.current ||
        isGameMenuOpenRef.current ||
        isBagOpenRef.current ||
        isPartyOpenRef.current ||
        isTrainingOpenRef.current
      ) {
        hasLastMousePos = false;
        return;
      }
      // Touch / pen drag support
      if (isCamDragging && (camDragPointerId === null || e.pointerId === camDragPointerId)) {
        const dx = e.clientX - prevCamX;
        const dy = e.clientY - prevCamY;
        prevCamX = e.clientX;
        prevCamY = e.clientY;
        camOrbitYaw -= dx * 0.0075;
        camOrbitPitch = THREE.MathUtils.clamp(camOrbitPitch + dy * 0.0055, -0.08, 0.75);
        return;
      }
      // Mouse panning without needing to hold a mouse button down
      if (e.pointerType === 'mouse' || !e.pointerType) {
        const targetEl = e.target as HTMLElement | null;
        const isOverInteractiveHud = targetEl
          ? Boolean(targetEl.closest('button, input, select, textarea, [role="dialog"]'))
          : false;
        if (isOverInteractiveHud) {
          hasLastMousePos = false;
          return;
        }
        if (!hasLastMousePos) {
          hasLastMousePos = true;
          lastMouseX = e.clientX;
          lastMouseY = e.clientY;
          return;
        }
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        camOrbitYaw -= dx * 0.0065;
        camOrbitPitch = THREE.MathUtils.clamp(camOrbitPitch + dy * 0.005, -0.08, 0.75);
      }
    };

    const onWindowPointerUp = (e: PointerEvent) => {
      if (isCamDragging && (camDragPointerId === null || e.pointerId === camDragPointerId)) {
        isCamDragging = false;
        camDragPointerId = null;
      }
      if (activeEncounterRef.current) {
        releaseHeldThrow();
      }
    };

    const onBlur = () => {
      for (const k of Object.keys(heldKeys)) heldKeys[k] = false;
      virtualStick = { dx: 0, dz: 0 };
      isCamDragging = false;
      camDragPointerId = null;
      hasLastMousePos = false;
      setIsAltHeld(false);
      isAltHeldRef.current = false;
      setIsSneakingUI(manualSneakToggle);
      cancelHeldThrow();
    };

    // Raycast press-and-hold on wild pet in 3D scene, or touch-drag canvas to pan camera around subject
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const onCanvasPointerDown = (e: PointerEvent) => {
      soundEngine.notifyUserGesture();
      if (
        shellStateRef.current !== 'playing' ||
        isAltHeldRef.current ||
        isGameMenuOpenRef.current ||
        isBagOpenRef.current ||
        isPartyOpenRef.current ||
        isTrainingOpenRef.current
      ) {
        return;
      }

      if (e.button === 0) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);

        for (const wp of wildPets) {
          if (!wp.active || wp.isFleeing) continue;
          const hits = raycaster.intersectObject(wp.rig.group, true);
          if (hits.length > 0) {
            const dist = wp.rig.group.position.distanceTo(playerRig.group.position);
            if (dist <= TUNING.catchRangeMeters) {
              startHoldingThrowOnPet(wp);
              return;
            } else {
              showToast(`Sneak closer to ${SPECIES_BY_ID[wp.species]?.name ?? 'the pet'} without startling it to hold Throw!`, 'gold');
            }
            break;
          }
        }
      }

      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        isCamDragging = true;
        camDragPointerId = e.pointerId;
        prevCamX = e.clientX;
        prevCamY = e.clientY;
      } else {
        hasLastMousePos = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
      }
    };

    const onCanvasWheel = (e: WheelEvent) => {
      if (shellStateRef.current !== 'playing') return;
      camOrbitDistance = THREE.MathUtils.clamp(camOrbitDistance + e.deltaY * 0.005, 2.4, 7.5);
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.resolution.set(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
    renderer.domElement.addEventListener('wheel', onCanvasWheel, { passive: true });

    // Main 60fps Clock & Simulation Loop
    const clock = new THREE.Clock();
    let animFrameId = 0;
    let hudUpdateCounter = 0;
    let pausedRenderFrame = 0;

    const tick = () => {
      animFrameId = requestAnimationFrame(tick);
      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05); // Clamped frame delta time
      const elapsed = clock.getElapsedTime();

      if (hitstopTimer > 0) {
        hitstopTimer -= dt;
        renderScene();
        return;
      }

      const mode = shellStateRef.current;

      // World collision checking helper (so player and fleeing pets stay in walkable space)
      const checkBlocked = (posX: number, posZ: number): boolean => {
        for (const col of world.colliders) {
          if (
            posX > col.minX - 0.45 &&
            posX < col.maxX + 0.45 &&
            posZ > col.minZ - 0.45 &&
            posZ < col.maxZ + 0.45
          ) {
            return true;
          }
        }
        const groundY = world.getGroundHeightAt(posX, posZ);
        const isAtRooftop = groundY >= 2.45 || playerRig.group.position.y >= 2.45;
        // Ramp and landing corridor: X in [0.70..3.6], Z in [-14.0..-4.4]
        const isOnRampOrLanding = posX >= 0.70 && posX <= 3.6 && posZ <= -4.4 && posZ >= -14.0;
        // Building A wall collision: blocks only ground-level entry into building interior
        if (!isAtRooftop && !isOnRampOrLanding && posX > -6.3 && posX <= 0.85 && posZ > -15.3 && posZ < -5.7) {
          return true;
        }
        return false;
      };

      // Picks a valid unblocked coordinate in the pet's habitat away from the player (for startle relocation & random respawns)
      const pickRandomHabitatSpot = (
        wp: WildPetInstance,
        avoidPos: THREE.Vector3 | null,
        minAvoidDist: number
      ): THREE.Vector3 => {
        const isRooftopPet = wp.spawnId === 'spawn_flicker_rooftop';
        const candidates: Array<[number, number]> =
          wp.habitat === 'park'
            ? [
                [11.2, -4.5],
                [10.8, -10.5],
                [16.5, -7.0],
                [15.5, 2.5],
                [9.5, 8.5],
                [14.0, 15.0],
                [20.5, 14.0],
                [22.0, 4.0],
                [18.0, -14.0],
              ]
            : wp.habitat === 'alley'
            ? [
                [-9.0, -3.5],
                [-8.8, -10.8],
                [-9.2, -14.5],
                [-21.8, -6.5],
                [-21.8, -12.5],
                [-21.5, -1.5],
                [-15.0, 4.8],
              ]
            : isRooftopPet
            ? [
                [-4.8, -13.4],
                [-0.8, -13.6],
                [-4.8, -7.2],
                [-2.2, -8.5],
                [2.1, -6.2],
                [-3.8, 5.5],
                [-11.5, 6.2],
              ]
            : [
                [-3.8, 5.5],
                [-11.5, 6.2],
                [-18.5, 5.8],
                [-22.0, 5.5],
                [0.5, 7.5],
                [-6.5, 14.0],
                [-16.0, 15.0],
                [-2.2, -8.5],
              ];

        const validSpots: Array<{ pos: THREE.Vector3; distFromAvoid: number }> = [];
        for (let attempt = 0; attempt < 24; attempt++) {
          const base = candidates[attempt % candidates.length];
          const jitter = isRooftopPet && attempt < 4 ? 0.65 : 1.65;
          const cx = THREE.MathUtils.clamp(base[0] + (Math.random() - 0.5) * jitter * 2, -26.5, 26.5);
          const cz = THREE.MathUtils.clamp(base[1] + (Math.random() - 0.5) * jitter * 2, -26.5, 26.5);
          if (checkBlocked(cx, cz)) continue;
          const cy = world.getGroundHeightAt(cx, cz);
          const candidateVec = new THREE.Vector3(cx, cy, cz);
          const distFromCurrent = candidateVec.distanceTo(wp.rig.group.position);
          if (distFromCurrent < 3.4) continue;
          const distFromAvoid = avoidPos ? candidateVec.distanceTo(avoidPos) : 999;
          validSpots.push({ pos: candidateVec, distFromAvoid });
        }

        if (validSpots.length > 0) {
          const farEnough = validSpots.filter((s) => s.distFromAvoid >= minAvoidDist);
          const pool = farEnough.length > 0 ? farEnough : validSpots.sort((a, b) => b.distFromAvoid - a.distFromAvoid);
          const chosen = pool[Math.floor(Math.random() * Math.min(pool.length, 4))];
          return chosen.pos;
        }

        return wp.homePos.clone();
      };

      // 1. Update Player Movement & Sneak Status (locked in place while actively holding Throw)
      let currentSpeed = 0;
      const isSneaking =
        heldKeys['ShiftLeft'] ||
        heldKeys['ShiftRight'] ||
        manualSneakToggle ||
        (Math.hypot(virtualStick.dx, virtualStick.dz) > 0.05 &&
          Math.hypot(virtualStick.dx, virtualStick.dz) <= 0.52);

      const isPausedByMenu =
        isGameMenuOpenRef.current ||
        isBagOpenRef.current ||
        isPartyOpenRef.current ||
        isTrainingOpenRef.current;
      if (mode === 'playing' && !activeEncounterRef.current && !isPausedByMenu) {
        let moveX = virtualStick.dx;
        let moveZ = virtualStick.dz;

        if (heldKeys['KeyW'] || heldKeys['ArrowUp']) moveZ -= 1;
        if (heldKeys['KeyS'] || heldKeys['ArrowDown']) moveZ += 1;
        if (heldKeys['KeyA'] || heldKeys['ArrowLeft']) moveX -= 1;
        if (heldKeys['KeyD'] || heldKeys['ArrowRight']) moveX += 1;

        if (heldKeys['KeyQ'] || heldKeys['BracketLeft']) {
          camOrbitYaw += 1.8 * dt;
        }
        if (heldKeys['KeyR'] || heldKeys['BracketRight']) {
          camOrbitYaw -= 1.8 * dt;
        }

        const len = Math.hypot(moveX, moveZ);
        if (len > 0.05) {
          const normX = moveX / Math.max(1, len);
          const normZ = moveZ / Math.max(1, len);
          // Rotate movement vector by horizontal camera yaw so forward is always away from camera
          const cosYaw = Math.cos(camOrbitYaw);
          const sinYaw = Math.sin(camOrbitYaw);
          moveX = normX * cosYaw + normZ * sinYaw;
          moveZ = -normX * sinYaw + normZ * cosYaw;
          const isSprintingActive = !isSneaking && isSprintingRef.current;
          const maxSpeed = isSneaking
            ? TUNING.sneakSpeed
            : isSprintingActive
            ? TUNING.normalSpeed * 1.45
            : TUNING.normalSpeed;
          currentSpeed = maxSpeed * Math.min(1, len);

          const nextX = THREE.MathUtils.clamp(
            playerRig.group.position.x + moveX * currentSpeed * dt,
            -30.0,
            30.0
          );
          const nextZ = THREE.MathUtils.clamp(
            playerRig.group.position.z + moveZ * currentSpeed * dt,
            -30.0,
            30.0
          );

          let canMoveX = true;
          let canMoveZ = true;

          if (checkBlocked(nextX, nextZ)) {
            // Sliding collision: if full diagonal move is blocked, check each axis independently
            const freeZ = !checkBlocked(playerRig.group.position.x, nextZ);
            const freeX = !checkBlocked(nextX, playerRig.group.position.z);
            if (freeZ) {
              canMoveX = false;
              canMoveZ = true;
            } else if (freeX) {
              canMoveX = true;
              canMoveZ = false;
            } else {
              canMoveX = false;
              canMoveZ = false;
            }
          }

          if (canMoveX) playerRig.group.position.x = nextX;
          if (canMoveZ) playerRig.group.position.z = nextZ;

          if (canMoveX || canMoveZ) {
            const targetY = world.getGroundHeightAt(playerRig.group.position.x, playerRig.group.position.z);
            // Snap upward immediately on slope/steps so the player never sinks or catches on stair lips at sneak speed (3 m/s)
            if (targetY > playerRig.group.position.y) {
              playerRig.group.position.y = targetY;
            } else {
              playerRig.group.position.y = THREE.MathUtils.damp(
                playerRig.group.position.y,
                targetY,
                16,
                dt
              );
            }
          }

          playerYaw = Math.atan2(moveX, moveZ);
          playerRig.group.rotation.y = THREE.MathUtils.lerp(
            playerRig.group.rotation.y,
            playerYaw,
            0.22
          );

          stepSoundTimer -= dt;
          if (stepSoundTimer <= 0) {
            const hab = world.getHabitatAt(playerRig.group.position.x, playerRig.group.position.z);
            soundEngine.playFootstep(isSneaking, hab === 'park' ? 'park' : hab === 'alley' ? 'alley' : 'city');
            stepSoundTimer = isSneaking ? 0.48 : (isSprintingActive ? 0.17 : 0.26);
          }
        }
      }

      if (throwAnimProgress > 0) {
        throwAnimProgress += dt * 3.4;
        if (throwAnimProgress >= 1) throwAnimProgress = 0;
      }

      playerRig.updateAnimation(elapsed, currentSpeed, isSneaking, throwAnimProgress);

      // --- 3D Forage Bushes Update ---
      for (const bush of bushInstancesRef.current) {
        if (bush.harvested) {
          bush.respawnTimer -= dt;
          if (bush.respawnTimer <= 0) {
            bush.harvested = false;
            bush.foliageMeshes.forEach((m) => (m.material as THREE.MeshStandardMaterial).color.setHex(0x38662e));
            bush.berrySprites.forEach((m) => (m.visible = true));
            bush.sparkleGroup.visible = true;
          }
        } else {
          bush.sparkleGroup.rotation.y = elapsed * 1.5;
        }
      }

      // --- 3D Active Bait Treat Update & Wild Pet Luring ---
      if (activeBaitRef.current) {
        const bait = activeBaitRef.current;
        bait.durationRemaining -= dt;
        const ringScale = 1.0 + ((15.0 - bait.durationRemaining) % 2.5) * (bait.scentRadius / 2.5);
        bait.scentRingMesh.scale.set(ringScale, ringScale, 1);
        (bait.scentRingMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.65 - (ringScale / bait.scentRadius) * 0.65);

        for (const wp of wildPets) {
          if (!wp.active || wp.isFleeing) continue;
          const distToBait = wp.rig.group.position.distanceTo(bait.position);
          if (distToBait <= bait.scentRadius) {
            wp.mood = 'calm';
            wp.startleProgress = Math.max(0, wp.startleProgress - dt * 0.5);
            wp.reactionState = 'calm';

            if (distToBait > 0.65 && !bait.consumed) {
              wp.rig.group.position.lerp(new THREE.Vector3(bait.position.x, wp.rig.group.position.y, bait.position.z), dt * 1.6);
              const ang = Math.atan2(bait.position.x - wp.rig.group.position.x, bait.position.z - wp.rig.group.position.z);
              wp.rig.group.rotation.y = ang;
              wp.rig.updateAnimation(elapsed, 1.6, false);
            } else if (!bait.consumed) {
              bait.consumed = true;
              showToast(`Wild ${SPECIES_BY_ID[wp.species]?.name ?? 'pet'} is calmly enjoying the treat! ✨`, 'green');
            }
          }
        }

        if (bait.durationRemaining <= 0) {
          scene.remove(bait.meshGroup);
          activeBaitRef.current = null;
        }
      }

      // --- 3D Active Toy Ball Physics ---
      if (activeToyBallRef.current) {
        const ball = activeToyBallRef.current;
        if (!ball.isRetrieved) {
          ball.velocity.y -= 9.8 * dt;
          ball.position.addScaledVector(ball.velocity, dt);
          const gY = world.getGroundHeightAt(ball.position.x, ball.position.z) + 0.15;
          if (ball.position.y <= gY) {
            ball.position.y = gY;
            if (ball.bounces < 3) {
              ball.velocity.y = -ball.velocity.y * 0.55;
              ball.velocity.x *= 0.7;
              ball.velocity.z *= 0.7;
              ball.bounces++;
            } else {
              ball.velocity.set(0, 0, 0);
            }
          }
          ball.meshGroup.position.copy(ball.position);
          ball.meshGroup.rotation.x += dt * 6;
        }
      }

      // --- 3D Active Companion Follower Update ---
      if (companionInstanceRef.current) {
        const comp = companionInstanceRef.current;
        const pPos = playerRig.group.position;
        // Companion trails BEHIND player heading (negative Z in player local space)
        const backDir = new THREE.Vector3(-0.6, 0, -1.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerRig.group.rotation.y);
        const followTarget = pPos.clone().add(backDir);
        followTarget.y = world.getGroundHeightAt(followTarget.x, followTarget.z);

        const distToFollowTarget = comp.rig.group.position.distanceTo(followTarget);

        if (activeToyBallRef.current && !activeToyBallRef.current.isRetrieved) {
          // Fetch mode: companion runs to the ball!
          const bPos = activeToyBallRef.current.position;
          comp.rig.group.position.lerp(new THREE.Vector3(bPos.x, bPos.y, bPos.z), dt * 3.6);
          comp.rig.group.lookAt(bPos.x, comp.rig.group.position.y, bPos.z);
          comp.rig.updateAnimation(elapsed, 4.0, false);
          if (comp.rig.group.position.distanceTo(bPos) < 0.6) {
            activeToyBallRef.current.isRetrieved = true;
            scene.remove(activeToyBallRef.current.meshGroup);
            activeToyBallRef.current = null;
            triggerHeartBurst(comp);
            soundEngine.playPetBondJoySound();

            const { nextSave, granted, cappedFlags } = applyBondGains(saveDataRef.current, BOND_FETCH_GAIN);
            saveStore.save(nextSave);
            setSaveData(nextSave);

            const totalGranted = granted[0] + granted[1] + granted[2];
            if (totalGranted > 0) {
              if (cappedFlags.some(Boolean)) {
                showToast(`💖 Bond +${totalGranted.toFixed(1)} (capped by creature level)`, 'gold');
              } else {
                showToast(`💖 Bond +${totalGranted.toFixed(1)} across the party`, 'gold');
              }
            } else if (cappedFlags.some(Boolean)) {
              showToast('Bond capped for creature level (Level up to expand bond cap)', 'gold');
            } else {
              const ms = msUntilDubaiMidnight();
              const totalMins = Math.floor(Math.max(0, ms) / 60000);
              const hours = Math.floor(totalMins / 60);
              const mins = totalMins % 60;
              const timeStr = `${hours}:${String(mins).padStart(2, '0')}`;
              showToast(
                `Bond allowance filled for today - resets at midnight UAE time (in ${timeStr})`,
                'gold'
              );
            }
          }
        } else if (companionStayModeRef.current) {
          // Stay mode: companion sits and stays in place, gently watching player
          const angleToPlayer = Math.atan2(pPos.x - comp.rig.group.position.x, pPos.z - comp.rig.group.position.z);
          comp.rig.group.rotation.y = THREE.MathUtils.lerp(comp.rig.group.rotation.y, angleToPlayer, dt * 1.6);
          comp.rig.updateAnimation(elapsed, 0, false);
        } else if (distToFollowTarget > 0.45) {
          const moveSpeed = Math.min(5.8, distToFollowTarget * 2.8);
          comp.rig.group.position.lerp(followTarget, dt * 3.4);
          comp.rig.group.position.y = world.getGroundHeightAt(comp.rig.group.position.x, comp.rig.group.position.z);
          const moveAngle = Math.atan2(followTarget.x - comp.rig.group.position.x, followTarget.z - comp.rig.group.position.z);
          comp.rig.group.rotation.y = THREE.MathUtils.lerp(comp.rig.group.rotation.y, moveAngle, 0.25);
          comp.rig.updateAnimation(elapsed, moveSpeed, false);
        } else {
          comp.rig.group.rotation.y = THREE.MathUtils.lerp(comp.rig.group.rotation.y, playerRig.group.rotation.y + 0.15, dt * 2.2);
          comp.rig.updateAnimation(elapsed, 0, false);
        }

        // Heart particles
        comp.heartParticles.forEach((p) => {
          if (p.life > 0) {
            p.life += dt;
            p.mesh.position.addScaledVector(p.velocity, dt);
            const a = Math.max(0, 1 - p.life / p.maxLife);
            (p.mesh.material as THREE.MeshBasicMaterial).opacity = a;
            if (p.life >= p.maxLife) {
              p.life = 0;
              p.mesh.visible = false;
            }
          }
        });
      }

      // 2. Real Normal-Walk vs Sneak Startle Detection & 3-Stage Relocation System
      let closestPetInfo: NearbyWildPetInfo | null = null;
      let closestDist = 999;

      for (const wp of wildPets) {
        const effectivePetDiffClass: CatchDifficultyClass =
          catchDifficultyOverrideRef.current !== 'common'
            ? catchDifficultyOverrideRef.current
            : SPECIES_BY_ID[wp.species]?.difficultyClass ?? 'common';

        if (!wp.active) {
          wp.respawnTimer -= dt;
          if (wp.respawnTimer <= 0) {
            const randomSpawnPos = pickRandomHabitatSpot(wp, playerRig.group.position, 10.0);
            wp.homePos.copy(randomSpawnPos);
            wp.wanderTarget.copy(randomSpawnPos);
            wp.active = true;
            wp.isFleeing = false;
            wp.isRelocating = false;
            wp.startleStage = 0;
            wp.startleProgress = 0;
            wp.reactionState = 'calm';
            wp.reactionPopTimer = 0;
            wp.rig.group.position.copy(wp.homePos);
            wp.rig.group.scale.setScalar(SPECIES_WORLD_SCALE[wp.species] ?? 1);
            wp.rig.group.visible = true;
            wp.mood = 'calm';
            wp.rig.setMoodState('calm');
          }
          continue;
        }

        if (wp.reactionPopTimer > 0) {
          wp.reactionPopTimer = Math.max(0, wp.reactionPopTimer - dt);
        }

        const distToPlayer = wp.rig.group.position.distanceTo(playerRig.group.position);

        // Stage 1 / Stage 2 Relocation: pet runs to a different spot away from the player without disappearing!
        if (wp.isRelocating) {
          wp.relocateTimer -= dt;
          wp.reactionState = 'startled';
          _tempVecA.subVectors(wp.relocateTarget, wp.rig.group.position).setY(0);
          const distToTarget = _tempVecA.length();
          if (distToTarget > 0.45 && wp.relocateTimer > 0) {
            _tempVecA.normalize();
            const stepDist = Math.min(distToTarget, 6.4 * dt);
            const targetX = wp.rig.group.position.x + _tempVecA.x * stepDist;
            const targetZ = wp.rig.group.position.z + _tempVecA.z * stepDist;
            if (!checkBlocked(targetX, targetZ)) {
              wp.rig.group.position.x = targetX;
              wp.rig.group.position.z = targetZ;
            } else if (!checkBlocked(targetX, wp.rig.group.position.z)) {
              wp.rig.group.position.x = targetX;
            } else if (!checkBlocked(wp.rig.group.position.x, targetZ)) {
              wp.rig.group.position.z = targetZ;
            } else {
              // Path blocked: snap cleanly to the new habitat spot so it never gets stuck on a wall
              wp.rig.group.position.copy(wp.relocateTarget);
            }
            wp.rig.group.position.y = world.getGroundHeightAt(
              wp.rig.group.position.x,
              wp.rig.group.position.z
            );
            wp.rig.group.rotation.y = Math.atan2(_tempVecA.x, _tempVecA.z);
            wp.rig.group.scale.setScalar(SPECIES_WORLD_SCALE[wp.species] ?? 1);
            wp.rig.updateAnimation(elapsed, 6.4, true, 1);
          } else {
            // Reached new spot away from player: settle down at the current Startle Stage (Stage 1 or Stage 2)
            wp.homePos.copy(wp.rig.group.position);
            wp.wanderTarget.copy(wp.homePos);
            wp.isRelocating = false;
            wp.startleProgress = 0;
            wp.reactionState = 'wary';
            wp.mood = 'wary';
            wp.rig.setMoodState('wary');
            wp.rig.group.scale.setScalar(SPECIES_WORLD_SCALE[wp.species] ?? 1);
          }

          if (distToPlayer < closestDist) {
            closestDist = distToPlayer;
            closestPetInfo = {
              spawnId: wp.spawnId,
              species: wp.species,
              habitat: wp.habitat,
              distance: distToPlayer,
              mood: wp.mood,
              startleProgress: 1,
              startleStage: wp.startleStage,
              difficultyClass: effectivePetDiffClass,
              isFleeing: true,
            };
          }
          continue;
        }

        // Stage 3 Flee & Despawn: pet runs far away from the player and disappears
        if (wp.isFleeing) {
          wp.startleProgress = 1;
          wp.reactionState = 'startled';
          wp.fleeTimer -= dt;
          // Run away from player, respecting collision so wild pets don't wander/flee through walls into enclosed spaces
          _tempVecA.subVectors(wp.rig.group.position, playerRig.group.position).setY(0).normalize();
          const stepDist = 6.5 * dt;
          const targetX = wp.rig.group.position.x + _tempVecA.x * stepDist;
          const targetZ = wp.rig.group.position.z + _tempVecA.z * stepDist;
          if (!checkBlocked(targetX, targetZ)) {
            wp.rig.group.position.x = targetX;
            wp.rig.group.position.z = targetZ;
          } else if (!checkBlocked(targetX, wp.rig.group.position.z)) {
            wp.rig.group.position.x = targetX;
          } else if (!checkBlocked(wp.rig.group.position.x, targetZ)) {
            wp.rig.group.position.z = targetZ;
          }
          wp.rig.group.position.y = world.getGroundHeightAt(
            wp.rig.group.position.x,
            wp.rig.group.position.z
          );
          wp.rig.group.rotation.y = Math.atan2(_tempVecA.x, _tempVecA.z);
          wp.rig.group.scale.setScalar(Math.max(0.01, (wp.fleeTimer / 2.2) * (SPECIES_WORLD_SCALE[wp.species] ?? 1)));
          wp.rig.updateAnimation(elapsed, 6.5, true, 1);

          if (distToPlayer < closestDist) {
            closestDist = distToPlayer;
            closestPetInfo = {
              spawnId: wp.spawnId,
              species: wp.species,
              habitat: wp.habitat,
              distance: distToPlayer,
              mood: wp.mood,
              startleProgress: 1,
              startleStage: wp.startleStage,
              difficultyClass: effectivePetDiffClass,
              isFleeing: true,
            };
          }

          if (wp.fleeTimer <= 0) {
            wp.active = false;
            wp.isFleeing = false;
            wp.isRelocating = false;
            wp.startleStage = 0;
            wp.rig.group.visible = false;
            wp.respawnTimer = rollRandomRespawnDelaySeconds();
          }
          continue;
        }

        // STARTLE & WARINESS RULES (Expanded 7.5m detection radius):
        // - Normal walking (moving without sneak) fills startle rapidly (~1.0s - 1.2s).
        // - Sneak walking slowly creeps wariness upward all the way to 100% if the player never pauses (~4.5s).
        // - Standing still (or moving outside 7.5m) slowly decays the bar (~5s from full to calm).
        const isMovingInPlay = mode === 'playing' && currentSpeed > 0.05;
        const isNormalWalking = isMovingInPlay && !isSneaking;
        const isSneakWalking = isMovingInPlay && isSneaking;

        if (distToPlayer <= TUNING.startleDistanceMeters) {
          const closeness = Math.max(0, 1 - distToPlayer / TUNING.startleDistanceMeters);

          if (isNormalWalking || isSneakWalking) {
            // Normal walk fills in ~1.1s; Sneak walk creeps up slowly (~4.5s if never pausing)
            const fillRate = isNormalWalking
              ? 0.85 + closeness * 0.65
              : 0.16 + closeness * 0.12;

            wp.startleProgress = Math.min(1, wp.startleProgress + fillRate * dt);
          } else {
            // Standing still inside detection range: slow calm-down decay (~5s from 100% to 0%)
            wp.startleProgress = Math.max(0, wp.startleProgress - 0.20 * dt);
          }
        } else {
          // Outside 7.5m detection range: steady decay (~3.5s)
          wp.startleProgress = Math.max(0, wp.startleProgress - 0.28 * dt);
        }

        // Evaluate state transitions ('calm' -> 'wary' [?] -> 'startled' [!])
        if (wp.startleProgress >= 1) {
          wp.startleProgress = 1;
          const nextStage = getNextStartleStage(wp.startleStage, effectivePetDiffClass, false);
          wp.startleStage = nextStage;
          wp.mood = 'wary';
          wp.reactionState = 'startled';
          wp.reactionPopTimer = 0.38;
          wp.rig.setMoodState('wary');
          soundEngine.playPetStartledSqueak();

          if (activeEncounterRef.current?.spawnId === wp.spawnId) {
            cancelHeldThrow();
          }

          const spName = SPECIES_BY_ID[wp.species]?.name ?? 'Wild pet';
          if (nextStage === 1 || nextStage === 2) {
            // Stage 1 or Stage 2: run away to a different spot away from the player without disappearing!
            wp.isRelocating = true;
            wp.relocateTimer = 2.8;
            wp.relocateTarget.copy(pickRandomHabitatSpot(wp, playerRig.group.position, 8.5));
            showToast(
              nextStage === 1
                ? `❗ ${spName} was startled (Stage 1)! It ran to a new spot — sweet spot is smaller!`
                : `❗❗ ${spName} is on high alert (Stage 2)! It ran away — sweet spot is tiny & ring is very fast!`,
              'gold'
            );
          } else {
            // Stage 3: runs far away from the player and disappears
            wp.isFleeing = true;
            wp.isRelocating = false;
            wp.fleeTimer = 2.2;
            showToast(
              `💨 ${spName} was startled too much (Stage 3) and fled far away!`,
              'rose'
            );
          }

          if (distToPlayer < closestDist) {
            closestDist = distToPlayer;
            closestPetInfo = {
              spawnId: wp.spawnId,
              species: wp.species,
              habitat: wp.habitat,
              distance: distToPlayer,
              mood: wp.mood,
              startleProgress: 1,
              startleStage: wp.startleStage,
              difficultyClass: effectivePetDiffClass,
              isFleeing: true,
            };
          }
          continue;
        } else if (wp.startleProgress >= 0.2) {
          if (wp.reactionState === 'calm') {
            wp.reactionState = 'wary';
            wp.reactionPopTimer = 0.35;
            soundEngine.playPetWaryChirp();
          }
          wp.mood = 'wary';
          wp.rig.setMoodState('wary');
        } else if (wp.startleProgress <= 0.12) {
          wp.reactionState = wp.startleStage > 0 ? 'wary' : 'calm';
          wp.mood = wp.startleStage > 0 ? 'wary' : 'calm';
          wp.rig.setMoodState(wp.startleStage > 0 ? 'wary' : 'calm');
        }

        // Head/body tracking when Wary (?) or actively targeted
        const isBeingTargeted = activeEncounterRef.current?.spawnId === wp.spawnId;
        if (isBeingTargeted || wp.reactionState === 'wary' || wp.startleStage > 0) {
          const lookAngle = Math.atan2(
            playerRig.group.position.x - wp.rig.group.position.x,
            playerRig.group.position.z - wp.rig.group.position.z
          );
          const turnSpeed = isBeingTargeted ? 0.16 : 0.08 + wp.startleProgress * 0.1;
          wp.rig.group.rotation.y = THREE.MathUtils.lerp(
            wp.rig.group.rotation.y,
            lookAngle,
            turnSpeed
          );
        }

        wp.rig.updateAnimation(elapsed, 0, false, wp.startleProgress);

        if (distToPlayer < closestDist) {
          closestDist = distToPlayer;
          closestPetInfo = {
            spawnId: wp.spawnId,
            species: wp.species,
            habitat: wp.habitat,
            distance: distToPlayer,
            mood: wp.mood,
            startleProgress: wp.startleProgress,
            startleStage: wp.startleStage,
            difficultyClass: effectivePetDiffClass,
            isFleeing: wp.isFleeing || wp.isRelocating,
          };
        }
      }

      // 3. In-World Expanding & Shrinking Resonance Ring While Holding Throw
      const enc = activeEncounterRef.current;
      const targetWild = enc ? wildPets.find((w) => w.spawnId === enc.spawnId) : null;

      if (isRingFlying) {
        ringFlightProgress += dt * 4.2;
        const t = Math.min(1, ringFlightProgress);
        _tempVecA.copy(playerRig.group.position).add(new THREE.Vector3(0, 1.1, 0));
        _tempVecB.set(-2.2, 3.6, -8.5);
        thrownRingGroup.position.lerpVectors(_tempVecA, _tempVecB, t);
        thrownRingGroup.position.y += Math.sin(t * Math.PI) * 1.1;
        thrownRingGroup.rotation.y = elapsed * 12;
        if (t >= 1) {
          isRingFlying = false;
          thrownRingGroup.visible = false;
        }
      }

      if (
        mode === 'playing' &&
        enc &&
        targetWild &&
        targetWild.active &&
        !targetWild.isFleeing &&
        !targetWild.isRelocating
      ) {
        const spCfg = SPECIES_BY_ID[enc.speciesId];
        const elapsedRingMs = performance.now() - enc.ringStartTimestampMs;
        const normRadius = computeNormalizedRingRadius(
          elapsedRingMs,
          spCfg,
          enc.isStartled,
          enc.difficultyClass,
          enc.startleStage
        );
        setRingRadiusUI(normRadius);

        const latencyToleranceNormalized =
          (TUNING.latencyToleranceMs / spCfg.ringDurationMs) * 0.35;
        const timing = evaluateRingTiming(normRadius, spCfg, true, latencyToleranceNormalized, {
          targetRadius: enc.currentTargetRadius,
          difficultyClass: enc.difficultyClass,
          startleStage: enc.startleStage,
        });

        // Chime audio pulse
        soundEngine.playRingPulse(spCfg.ringTone, normRadius, enc.isStartled);

        // Position 3D world rings directly around the target pet in the live world
        worldResonanceRing.visible = true;
        worldSweetSpotRing.visible = true;
        worldResonanceRing.position
          .copy(targetWild.rig.group.position)
          .add(new THREE.Vector3(0, 0.58, 0));
        worldSweetSpotRing.position.copy(worldResonanceRing.position);
        worldResonanceRing.scale.setScalar(Math.max(0.06, normRadius * 1.45));
        worldSweetSpotRing.scale.setScalar(Math.max(0.06, enc.currentTargetRadius * 1.45));

        // Turn bright GREEN in the sweet spot!
        if (timing.quality === 'Perfect') {
          worldResonanceRingMat.color.setHex(0x22c55e); // Vivid Emerald Green Sweet Spot
        } else if (timing.quality === 'Good') {
          worldResonanceRingMat.color.setHex(0x86efac); // Soft Light Green Good Zone
        } else {
          worldResonanceRingMat.color.setHex(0xf59e0b); // Amber Outside Zone
        }
      } else {
        worldResonanceRing.visible = false;
        worldSweetSpotRing.visible = false;
      }

      // 4. Update Burst Particles & Ambient Anime Wind Motes
      for (const p of burstParticles) {
        if (p.life > 0) {
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.life = 0;
            p.mesh.visible = false;
          } else {
            p.velocity.y -= 6.5 * dt;
            p.mesh.position.addScaledVector(p.velocity, dt);
            p.mesh.rotation.x += 5 * dt;
            p.mesh.rotation.y += 5 * dt;
            (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - p.life / p.maxLife;
          }
        }
      }

      for (let i = 0; i < moteCount; i++) {
        const ms = moteSeeds[i];
        const t = elapsed * ms.speed + ms.phase;
        _moteDummy.position.set(
          ms.x + Math.sin(t) * ms.drift,
          ms.y + Math.sin(t * 1.3) * 0.45,
          ms.z + Math.cos(t * 0.85) * ms.drift
        );
        _moteDummy.rotation.set(t * 1.4, t * 1.8, 0);
        const pulse = 0.7 + 0.35 * Math.sin(t * 2.2);
        _moteDummy.scale.setScalar(pulse);
        _moteDummy.updateMatrix();
        moteInstanced.setMatrixAt(i, _moteDummy.matrix);
      }
      moteInstanced.instanceMatrix.needsUpdate = true;

      // 5. Camera Follow, Orbit Pan Around Subject & Shake
      if (mode === 'title') {
        const panAngle = elapsed * 0.22;
        _camTargetPos.set(
          -2.2 + Math.cos(panAngle) * 9.2,
          5.0 + Math.sin(elapsed * 0.5) * 0.6,
          -8.5 + Math.sin(panAngle) * 9.2
        );
        _camLookAt.set(-2.2, 3.1, -8.5);
        camera.position.lerp(_camTargetPos, 0.06);
        camera.lookAt(_camLookAt);
      } else {
        // Determine subject center: either the nearby wild pet (if subject mode is 'pet' and pet is active) or the player
        const focusedWildPet =
          camSubject === 'pet' && closestPetInfo
            ? wildPets.find((w) => w.spawnId === closestPetInfo?.spawnId && w.active)
            : null;

        if (focusedWildPet) {
          _camLookAt.set(
            focusedWildPet.rig.group.position.x,
            focusedWildPet.rig.group.position.y + 0.65,
            focusedWildPet.rig.group.position.z
          );
        } else {
          // Low third-person adventure camera: looks forward at eye level down the path
          // The player character appears centered low in frame with the world stretching ahead
          // Fade the forward look-ahead out as the camera pitches up so the camera keeps facing the player instead of rising away from them
          const fwdLookDist = 14.0 * THREE.MathUtils.clamp(1 - (camOrbitPitch - 0.16) / 0.3, 0, 1);
          _camLookAt.set(
            playerRig.group.position.x - Math.sin(camOrbitYaw) * fwdLookDist,
            playerRig.group.position.y + 1.45,
            playerRig.group.position.z - Math.cos(camOrbitYaw) * fwdLookDist
          );
        }

        const horizDist = camOrbitDistance * Math.cos(camOrbitPitch);
        const vertDist = camOrbitDistance * Math.sin(camOrbitPitch);

        const subjectOriginX = focusedWildPet ? focusedWildPet.rig.group.position.x : playerRig.group.position.x;
        const subjectOriginY = focusedWildPet ? focusedWildPet.rig.group.position.y + 0.65 : playerRig.group.position.y + 1.48;
        const subjectOriginZ = focusedWildPet ? focusedWildPet.rig.group.position.z : playerRig.group.position.z;

        _camTargetPos.set(
          subjectOriginX + Math.sin(camOrbitYaw) * horizDist,
          subjectOriginY + vertDist,
          subjectOriginZ + Math.cos(camOrbitYaw) * horizDist
        );

        // Camera occlusion handling: pull the camera in front of the first world object
        // (tree canopies, buildings) blocking the line of sight to the subject, so they
        // never hide the player. Only the position target is clamped - the player's orbit
        // yaw / pitch / distance inputs are untouched, and the camera glides back out
        // through the existing damping as soon as the line of sight clears.
        _camOcclusionOrigin.set(subjectOriginX, subjectOriginY, subjectOriginZ);
        _camOcclusionDir.copy(_camTargetPos).sub(_camOcclusionOrigin);
        const camSightDist = _camOcclusionDir.length();
        if (camSightDist > 0.001) {
          _camOcclusionDir.divideScalar(camSightDist);
          _camOcclusionRay.set(_camOcclusionOrigin, _camOcclusionDir);
          _camOcclusionRay.far = camSightDist;
          _camOcclusionRay.camera = camera;
          const camHits = _camOcclusionRay.intersectObjects(cameraOccluders, true);
          // Sprites (lantern glows), inverted-hull outlines and registered foliage canopies must
          // never pull the camera in - foliage is handled by the fade below - so find the nearest
          // solid mesh hit.
          let blockDist = Infinity;
          for (let h = 0; h < camHits.length; h++) {
            const hitObj = camHits[h].object;
            if ((hitObj as THREE.Sprite).isSprite) continue;
            if (hitObj.userData.isOutline || hitObj.userData.occlusionFade) continue;
            if (hitObj.parent && hitObj.parent.userData.occlusionFade) continue;
            blockDist = camHits[h].distance;
            break;
          }
          if (blockDist < Infinity) {
            const clampedDist = Math.max(blockDist - 0.35, 1.1);
            _camTargetPos.copy(_camOcclusionOrigin).addScaledVector(_camOcclusionDir, clampedDist);
          }
        }

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, 9.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, 9.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, 9.5, dt);
        camera.lookAt(_camLookAt);

        // Foliage occlusion fade: any registered canopy whose volume crosses the line from the
        // followed subject to the actual camera melts to 18% opacity (its outline hides) so a
        // tree can never hide the player - even when the player walks under the canopy itself.
        // Foliage is skipped by the pull-in raycast above; this handles the volumetric case it misses.
        for (let f = 0; f < world.occlusionFadeMeshes.length; f++) {
          const fm = world.occlusionFadeMeshes[f];
          fm.getWorldPosition(_tempVecA);
          _tempVecB.set(
            camera.position.x - subjectOriginX,
            camera.position.y - subjectOriginY,
            camera.position.z - subjectOriginZ
          );
          const segLenSq = Math.max(_tempVecB.lengthSq(), 1e-6);
          let segT =
            ((_tempVecA.x - subjectOriginX) * _tempVecB.x +
              (_tempVecA.y - subjectOriginY) * _tempVecB.y +
              (_tempVecA.z - subjectOriginZ) * _tempVecB.z) /
            segLenSq;
          segT = THREE.MathUtils.clamp(segT, 0, 1);
          const fdx = _tempVecA.x - (subjectOriginX + _tempVecB.x * segT);
          const fdy = _tempVecA.y - (subjectOriginY + _tempVecB.y * segT);
          const fdz = _tempVecA.z - (subjectOriginZ + _tempVecB.z * segT);
          const fRadius = fm.userData.fadeRadiusWorld || 2;
          const shouldFade = fdx * fdx + fdy * fdy + fdz * fdz < fRadius * fRadius;
          const fadeCur = typeof fm.userData.fadeVal === "number" ? fm.userData.fadeVal : 1;
          const fadeNext = THREE.MathUtils.damp(fadeCur, shouldFade ? 0.18 : 1, 8, dt);
          fm.userData.fadeVal = fadeNext;
          const fadeMat = fm.material as THREE.Material;
          if (fadeNext < 0.999) {
            fadeMat.transparent = true;
            fadeMat.opacity = fadeNext;
          } else if (fadeMat.transparent) {
            fadeMat.opacity = 1;
            fadeMat.transparent = false;
          }
          const fmOutline = fm.children.find((c) => c.userData && c.userData.isOutline);
          if (fmOutline) fmOutline.visible = fadeNext > 0.55;
        }
      }

      if (cameraShakeIntensity > 0.001) {
        camera.position.x += Math.sin(elapsed * 55) * cameraShakeIntensity;
        camera.position.y += Math.cos(elapsed * 48) * cameraShakeIntensity;
        cameraShakeIntensity = THREE.MathUtils.damp(cameraShakeIntensity, 0, 10, dt);
      }

      camera.updateMatrixWorld();

      // Project tiny individual startle indicator + '?' / '!' reaction icon directly over each pet's head
      const viewW = container.clientWidth || window.innerWidth;
      const viewH = container.clientHeight || window.innerHeight;
      for (const wp of wildPets) {
        if (mode !== 'playing' || !wp.active) {
          wp.headBarEl.style.display = 'none';
          continue;
        }
        const distToPlayer = wp.rig.group.position.distanceTo(playerRig.group.position);
        const showBar =
          distToPlayer <= TUNING.startleDistanceMeters || wp.startleProgress > 0.005 || wp.isFleeing;
        if (!showBar) {
          wp.headBarEl.style.display = 'none';
          continue;
        }
        _tempVecA.copy(wp.rig.group.position);
        _tempVecA.y += 1.05 * wp.rig.group.scale.y;
        _tempVecA.project(camera);
        if (_tempVecA.z > 1) {
          wp.headBarEl.style.display = 'none';
          continue;
        }
        const screenX = (_tempVecA.x * 0.5 + 0.5) * viewW;
        const screenY = (-_tempVecA.y * 0.5 + 0.5) * viewH;
        wp.headBarEl.style.display = 'flex';
        wp.headBarEl.style.transform = `translate3d(${screenX.toFixed(1)}px, ${screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;

        const pct = wp.isFleeing
          ? 100
          : Math.round(Math.min(1, Math.max(0, wp.startleProgress)) * 100);
        wp.headBarFillEl.style.width = `${pct}%`;
        wp.headBarFillEl.style.backgroundColor =
          wp.isFleeing || pct >= 70 ? '#fb7185' : pct >= 30 ? '#fbbf24' : '#34d399';

        // Update floating '?' (wary) or '!' (startled / stage badge) icon above the bar
        if (wp.isFleeing || wp.isRelocating || wp.reactionState === 'startled') {
          wp.headBadgeEl.style.display = 'flex';
          wp.headBadgeEl.textContent = wp.startleStage === 2 ? '!!' : '!';
          wp.headBadgeEl.style.backgroundColor = '#f43f5e';
          wp.headBadgeEl.style.color = '#ffffff';
          const popScale =
            wp.reactionPopTimer > 0
              ? 1 + Math.sin((wp.reactionPopTimer / 0.38) * Math.PI) * 0.45
              : 1.08;
          wp.headBadgeEl.style.transform = `scale(${popScale.toFixed(2)})`;
        } else if (wp.reactionState === 'wary' || wp.startleStage > 0) {
          wp.headBadgeEl.style.display = 'flex';
          wp.headBadgeEl.textContent =
            wp.startleStage === 2 ? '!! Lv2' : wp.startleStage === 1 ? '! Lv1' : '?';
          const isHighAlert = pct >= 70 || wp.startleStage === 2;
          wp.headBadgeEl.style.backgroundColor =
            wp.startleStage === 2 ? '#f43f5e' : isHighAlert || wp.startleStage === 1 ? '#fb923c' : '#fbbf24';
          wp.headBadgeEl.style.color = wp.startleStage === 2 ? '#ffffff' : '#0f172a';
          const popScale =
            wp.reactionPopTimer > 0
              ? 1 + Math.sin((wp.reactionPopTimer / 0.35) * Math.PI) * 0.38
              : isHighAlert
              ? 1 + Math.sin(elapsed * 14) * 0.08
              : 1;
          wp.headBadgeEl.style.transform = `scale(${popScale.toFixed(2)})`;
        } else {
          wp.headBadgeEl.style.display = 'none';
        }
      }

      // Smooth HUD update (~30Hz for startle bar, ~10Hz for habitat/nest)
      hudUpdateCounter++;
      if (hudUpdateCounter % 2 === 0) {
        setNearbyPet(closestPetInfo ? { ...closestPetInfo } : null);
        setPlayerCoords({
          x: playerRig.group.position.x,
          z: playerRig.group.position.z,
          yaw: playerYaw,
        });
        setWildPetMapData(
          wildPets.map((wp) => ({
            id: wp.spawnId,
            x: wp.rig.group.position.x,
            z: wp.rig.group.position.z,
            active: wp.active,
            isFleeing: wp.isFleeing,
          }))
        );
      }
      if (hudUpdateCounter % 6 === 0) {
        const hab = world.getHabitatAt(playerRig.group.position.x, playerRig.group.position.z);
        setCurrentHabitat(hab);
        setIsSneakingUI(isSneaking);

        // Detect proximity to in-world nest spots in Park Corner
        let closeNest: NestSpotInfo | null = null;
        for (const spot of world.nestSpots) {
          const distToNest = playerRig.group.position.distanceTo(spot.position);
          if (distToNest <= 2.8) {
            closeNest = spot;
            break;
          }
        }
        setNearbyNest(closeNest);

        // Detect proximity to NestGym in Park Center
        if (world.gymSpot) {
          const distToGym = playerRig.group.position.distanceTo(world.gymSpot.position);
          setNearbyGym(distToGym <= 2.8 ? world.gymSpot : null);
        } else {
          setNearbyGym(null);
        }

        // Detect proximity to foraging bushes
        let closeBush: { id: string; label: string } | null = null;
        for (const b of bushInstancesRef.current) {
          if (!b.harvested) {
            const dist = playerRig.group.position.distanceTo(b.group.position);
            if (dist <= 2.6) {
              closeBush = { id: b.spot.id, label: b.spot.label };
              break;
            }
          }
        }
        setNearbyBush(closeBush);

        // Update minimap foraging bush markers
        setBushMapData(
          bushInstancesRef.current.map((b) => ({
            id: b.spot.id,
            x: b.spot.x,
            z: b.spot.z,
            harvested: b.harvested,
          }))
        );

        // Update companion position on minimap
        if (companionInstanceRef.current) {
          setCompanionMapPos({
            x: companionInstanceRef.current.rig.group.position.x,
            z: companionInstanceRef.current.rig.group.position.z,
          });
        }
      }

      if (!isContextLost) {
        try {
          if (isPausedByMenu) {
            if (pausedRenderFrame % 30 === 0) {
              renderScene();
            }
            pausedRenderFrame++;
          } else {
            pausedRenderFrame = 0;
            renderScene();
          }
        } catch {
          // Guard against transient rendering or WebGL context errors
        }
      }
    };

    tick();

    return () => {
      cancelAnimationFrame(animFrameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      renderer.domElement.removeEventListener('wheel', onCanvasWheel);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      try {
        if (composer) composer.dispose();
        renderer.forceContextLoss();
        renderer.dispose();
      } catch {
        // Ignored
      }
      if (container && container.contains(headBarsOverlay)) {
        container.removeChild(headBarsOverlay);
      }
      if (container && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [showToast]);

  // Touch Virtual Joystick Handlers
  const handleStickTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    soundEngine.notifyUserGesture();
    if (stickTouchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    stickTouchIdRef.current = touch.identifier;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    stickOriginRef.current = { x: cx, y: cy };
    updateStickFromPoint(touch.clientX, touch.clientY);
  };

  const handleStickTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === stickTouchIdRef.current) {
        updateStickFromPoint(t.clientX, t.clientY);
        break;
      }
    }
  };

  const handleStickTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === stickTouchIdRef.current) {
        stickTouchIdRef.current = null;
        setStickOffset({ x: 0, y: 0 });
        simControlsRef.current?.setVirtualStick(0, 0);
        break;
      }
    }
  };

  const updateStickFromPoint = (clientX: number, clientY: number) => {
    const maxRadius = 42;
    const rawDx = clientX - stickOriginRef.current.x;
    const rawDy = clientY - stickOriginRef.current.y;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(rawDy, rawDx);
    const ox = Math.cos(angle) * clampedDist;
    const oy = Math.sin(angle) * clampedDist;
    setStickOffset({ x: ox, y: oy });
    simControlsRef.current?.setVirtualStick(ox / maxRadius, oy / maxRadius);
  };

  const handleSetPartySlot = useCallback((slotIndex: number, petId: string | null) => {
    const curSlots: [string | null, string | null, string | null] = saveDataRef.current.partySlots
      ? [...saveDataRef.current.partySlots]
      : saveDataRef.current.party
      ? [...saveDataRef.current.party]
      : [saveDataRef.current.activeCompanionId ?? null, null, null];

    const nextSlots: [string | null, string | null, string | null] = [...curSlots];
    nextSlots[slotIndex] = petId;
    const nextLeadId = nextSlots[0] || (slotIndex === 0 ? petId : saveDataRef.current.activeCompanionId);

    const nextSave: SaveDataV2 = {
      ...saveDataRef.current,
      partySlots: nextSlots,
      party: nextSlots,
      activeCompanionId: nextLeadId,
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    setSaveData(nextSave);

    if (slotIndex === 0 && nextLeadId && spawnCompanionInSceneRef.current) {
      spawnCompanionInSceneRef.current(nextLeadId);
    }
  }, []);

  const handleAdvanceBondDay = useCallback(() => {
    const nextSave: SaveDataV2 = {
      ...saveDataRef.current,
      dailyBond: { dayKey: dubaiDayKey(), used: [0, 0, 0] },
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    setSaveData(nextSave);
    showToast('Dev: Advanced bond day — dailyBond reset to [0, 0, 0]!', 'gold');
  }, [showToast]);

  const handleCloseEvolutionModal = useCallback(() => {
    setIsEvolutionModalOpen(false);
    setEvolutionModalPet(null);
  }, []);

  const handleEvolvePet = useCallback((petId: string) => {
    const currentPet = saveDataRef.current.ownedPets.find((p) => p.id === petId);
    if (!currentPet) return;
    const currentStage = currentPet.evolutionStage ?? 0;
    const newStage = currentStage + 1;
    const bondXp = (saveDataRef.current.companionBonds || {})[petId]?.bondXp ?? 0;

    // Check if pet would immediately be eligible for yet another stage due to excess XP
    const nextPetCandidate: OwnedPet = {
      ...currentPet,
      evolutionStage: newStage,
    };
    const wouldImmediatelyBeEligibleAgain = isPetEligibleToEvolve(nextPetCandidate, bondXp);

    const nextPets = saveDataRef.current.ownedPets.map((p) => {
      if (p.id === petId) {
        return {
          ...p,
          evolutionStage: newStage,
          evolutionDeclinedStage: wouldImmediatelyBeEligibleAgain ? newStage : undefined,
        };
      }
      return p;
    });
    const nextSave: SaveDataV2 = {
      ...saveDataRef.current,
      ownedPets: nextPets,
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    setSaveData(nextSave);
    showToast('✨ Pet evolved successfully!', 'green');
  }, [showToast]);

  const handleDeclineEvolution = useCallback((petId: string) => {
    const nextPets = saveDataRef.current.ownedPets.map((p) => {
      if (p.id === petId) {
        return {
          ...p,
          evolutionDeclinedStage: p.evolutionStage ?? 0,
        };
      }
      return p;
    });
    const nextSave: SaveDataV2 = {
      ...saveDataRef.current,
      ownedPets: nextPets,
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    setSaveData(nextSave);
    handleCloseEvolutionModal();
  }, [handleCloseEvolutionModal]);

  const handleOpenEvolutionModal = useCallback((petId: string) => {
    const target = saveDataRef.current.ownedPets.find((p) => p.id === petId);
    if (target) {
      setEvolutionModalPet(target);
      setIsEvolutionModalOpen(true);
    }
  }, []);

  // Automatic one-time evolution offer prompt (does not re-prompt if player declined current stage)
  useEffect(() => {
    if (
      shellState !== 'playing' ||
      isEvolutionModalOpen ||
      isTrainingOpen ||
      isGameMenuOpen ||
      isPartyOpen ||
      isBagOpen
    ) {
      return;
    }
    const eligiblePet = (saveData.ownedPets || []).find((p) => {
      const stage = p.evolutionStage ?? 0;
      const bondXp = (saveData.companionBonds || {})[p.id]?.bondXp ?? 0;
      const isEligible = isPetEligibleToEvolve(p, bondXp);
      const isDeclined = p.evolutionDeclinedStage === stage;
      return isEligible && !isDeclined;
    });

    if (eligiblePet) {
      setEvolutionModalPet(eligiblePet);
      setIsEvolutionModalOpen(true);
    }
  }, [
    shellState,
    isEvolutionModalOpen,
    isTrainingOpen,
    isGameMenuOpen,
    isPartyOpen,
    isBagOpen,
    saveData.ownedPets,
    saveData.companionBonds,
  ]);

  const flickerOwnedCount = saveData.ownedPets.filter((p) => p.species === 'flicker').length;
  const isFlickerUnlocked = Boolean(saveData.encyclopedia.flicker?.unlocked);
  const unlockedSpeciesCount = SPECIES_LIST.filter((s) => saveData.encyclopedia[s.id]?.unlocked).length;
  // Level formula: driven by player XP
  const playerLevel = calculatePlayerLevelFromXp(saveData.xp || 0);
  const currentHabitatCfg = HABITATS_BY_ID[currentHabitat];

  const encounterSpecies = activeEncounter ? SPECIES_BY_ID[activeEncounter.speciesId] : null;
  const ringTimingEval =
    activeEncounter && encounterSpecies
      ? evaluateRingTiming(
          ringRadiusUI,
          encounterSpecies,
          activeEncounter.isSneaking,
          (TUNING.latencyToleranceMs / encounterSpecies.ringDurationMs) * 0.35,
          {
            targetRadius: activeEncounter.currentTargetRadius,
            difficultyClass: activeEncounter.difficultyClass,
            startleStage: activeEncounter.startleStage,
          }
        )
      : null;

  return (
    <div
      onClick={handleUserGesture}
      className="relative w-screen h-screen overflow-hidden bg-[#13101D] select-none font-['Plus_Jakarta_Sans']"
    >
      {/* Isolated 3D WebGL Canvas */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* =====================================================================
          1. TITLE SCREEN OVERLAY
         ===================================================================== */}
      {shellState === 'title' && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 md:p-14 bg-gradient-to-t from-[#0D0A14]/92 via-[#0D0A14]/30 to-transparent pointer-events-auto">
          <div className="flex items-center justify-between gap-3 pt-[env(safe-area-inset-top,0px)]">
            <span className="text-[11px] sm:text-xs font-mono text-amber-200/80 tracking-wide">
              MILESTONE 1 · FLICKER ROOFTOP PROTOTYPE
            </span>
            <button
              onClick={() => {
                const m = soundEngine.toggleMute();
                setIsMuted(m);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#181524]/90 border border-white/15 text-xs font-medium text-amber-100 hover:bg-[#231E34] transition-colors"
            >
              {isTouchDevice ? (isMuted ? 'Audio: Muted' : 'Audio: On') : isMuted ? 'Audio: Muted (M)' : 'Audio: On (M)'}
            </button>
          </div>

          <div className="max-w-xl my-auto">
            <svg
              viewBox="0 0 460 115"
              className="w-full max-w-sm sm:max-w-md h-auto drop-shadow-[0_6px_24px_rgba(245,158,11,0.35)]"
              role="img"
              aria-label="Nestlings Title Lockup"
            >
              <defs>
                <linearGradient id="nestGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFFBEB" />
                  <stop offset="45%" stopColor="#FDE047" />
                  <stop offset="100%" stopColor="#EA580C" />
                </linearGradient>
              </defs>
              <circle
                cx="52"
                cy="58"
                r="36"
                fill="none"
                stroke="url(#nestGoldGrad)"
                strokeWidth="5"
                strokeDasharray="180 30"
              />
              <circle
                cx="52"
                cy="58"
                r="21"
                fill="none"
                stroke="#FDE68A"
                strokeWidth="2.5"
                opacity="0.8"
              />
              <path
                d="M40 66 C38 48, 52 36, 66 42 C60 46, 63 54, 68 56 C58 64, 46 68, 40 66 Z"
                fill="url(#nestGoldGrad)"
              />
              <circle cx="56" cy="50" r="3" fill="#181524" />
              <circle cx="57" cy="49" r="1.2" fill="#FFFFFF" />
              <text
                x="104"
                y="72"
                fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
                fontSize="58"
                fontWeight="700"
                fill="url(#nestGoldGrad)"
                letterSpacing="1"
              >
                NESTLINGS
              </text>
              <text
                x="107"
                y="98"
                fontFamily="Plus Jakarta Sans, sans-serif"
                fontSize="13"
                fontWeight="600"
                fill="#FDE68A"
                letterSpacing="3.5"
              >
                RESONANCE RING · FLICKER (M1)
              </text>
            </svg>

            <p className="text-sm md:text-base text-amber-50/90 mt-3 leading-relaxed max-w-lg">
              Explore the city block at dusk. Sneak near <strong className="text-amber-300">Flicker</strong> on the
              rooftop ledge (within 3.8m), <strong className="text-emerald-300">{isTouchDevice ? 'hold the Catch button' : 'hold the Throw button'}</strong> as the
              Resonance Ring expands and shrinks, and release when the ring turns <strong className="text-emerald-400">GREEN</strong> for a Perfect Catch!
            </p>

            <div className="flex flex-wrap items-center gap-3 mt-6">
              <button
                onClick={() => setShellState('playing')}
                className="px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shadow-lg transition-transform active:scale-95 whitespace-nowrap shrink-0"
              >
                {flickerOwnedCount > 0
                  ? `Continue (${flickerOwnedCount} Flicker${flickerOwnedCount > 1 ? 's' : ''} Caught)`
                  : isTouchDevice ? 'Start Exploring' : 'Start Exploring (Enter / Space)'}
              </button>
              <button
                onClick={() => setShellState('encyclopedia')}
                className="px-4 py-3 rounded-xl bg-[#181524]/90 hover:bg-[#231F32] border border-amber-200/25 text-amber-100 font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
              >
                Encyclopedia ({unlockedSpeciesCount}/{SPECIES_LIST.length})
              </button>
              <button
                onClick={() => setShellState('breeding')}
                className="px-4 py-3 rounded-xl bg-[#181524]/90 hover:bg-[#231F32] border border-amber-400/30 text-amber-300 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <span>🪺 Nests (Lvl {playerLevel})</span>
              </button>
              <button
                onClick={() => setShellState('paused')}
                className="px-4 py-3 rounded-xl bg-[#181524]/90 hover:bg-[#231F32] border border-white/15 text-slate-300 hover:text-white font-medium text-xs transition-colors whitespace-nowrap shrink-0"
              >
                Core Tests / Timing Tools
              </button>
            </div>
          </div>

          <div className="text-[11px] sm:text-xs text-amber-100/75 font-mono tracking-wide pb-[env(safe-area-inset-bottom,0px)]">
            {isTouchDevice
              ? 'Drag Joystick to Move · Small Push to Sneak · Hold Catch Button & Release on Green'
              : 'WASD Move · Shift/C Sneak · Hold Space/Throw to Expand & Shrink Ring · Release on Green'}
          </div>
        </div>
      )}

      {/* =====================================================================
          2. CLEAN GAMEPLAY-FIRST HUD & IN-WORLD RESONANCE RING (Playing State)
         ===================================================================== */}
      {shellState !== 'title' && (
        <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-2 sm:p-4 pt-[max(env(safe-area-inset-top),10px)] pb-[max(env(safe-area-inset-bottom),10px)] pl-[max(env(safe-area-inset-left),10px)] pr-[max(env(safe-area-inset-right),10px)]">
          {/* Top Perimeter Row: Minimap (Top-Left) & Bag, Party, Menu (Top-Right) */}
          <div className="flex flex-wrap items-start justify-between gap-3 w-full">
            {/* Top-Left: Functional Expandable Minimap showing real X/Z and heading */}
            <Minimap
              playerX={playerCoords.x}
              playerZ={playerCoords.z}
              playerYaw={playerCoords.yaw}
              habitatName={currentHabitat === 'park' && playerCoords.z >= 12.5 && playerCoords.z <= 26.5 && playerCoords.x > 4.0 && playerCoords.x <= 29.5 ? 'Park Meadow' : currentHabitatCfg.name}
              isSneaking={isSneakingUI}
              wildPetPositions={wildPetMapData}
              companionPos={companionMapPos}
              bushPositions={bushMapData}
              timeOfDay={timeOfDay}
              onToggleTimeOfDay={() => simControlsRef.current?.toggleTimeOfDay()}
            />

            {/* Top-Center: Player Level & Quick Nest Look */}
            <div className="mx-auto flex pointer-events-auto order-first w-full justify-center pb-1 sm:order-none sm:w-auto sm:pt-0 sm:pb-0">
              <TopStatusBar
                saveData={saveData}
                onOpenNests={() => {
                  simControlsRef.current?.cancelHeldThrow();
                  setShellState('breeding');
                }}
                instantHatchTest={instantHatchTest}
              />
            </div>

            {/* Top-Right: Loose group of three small circular outline-icon buttons */}
            <div className="flex items-center gap-2 pointer-events-auto shrink-0 ml-auto">
              <button
                onClick={() => {
                  setIsBagOpen(true);
                  simControlsRef.current?.cancelHeldThrow();
                }}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center bg-[#14111F]/80 hover:bg-[#1E192E]/95 border border-white/20 hover:border-amber-400/50 shadow-xl backdrop-blur-md text-amber-100 transition-all active:scale-95"
                title="Bag & Inventory (B)"
                aria-label="Open Bag & Inventory"
              >
                <BackpackIcon className="w-5 h-5" />
              </button>

              <button
                onClick={() => {
                  setIsPartyOpen(true);
                  simControlsRef.current?.cancelHeldThrow();
                }}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center bg-[#14111F]/80 hover:bg-[#1E192E]/95 border border-white/20 hover:border-amber-400/50 shadow-xl backdrop-blur-md text-amber-100 transition-all active:scale-95"
                title="Party & Companions (P)"
                aria-label="Open Party & Companions"
              >
                <PawIcon className="w-5 h-5" />
              </button>

              <button
                onClick={() => {
                  setIsGameMenuOpen(true);
                  simControlsRef.current?.cancelHeldThrow();
                }}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center bg-[#14111F]/80 hover:bg-[#1E192E]/95 border border-white/20 hover:border-amber-400/50 shadow-xl backdrop-blur-md text-amber-100 transition-all active:scale-95"
                title="Pause Menu & Settings (Esc)"
                aria-label="Open Pause Menu & Settings"
              >
                <MenuIcon className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Toast Notification (Top-anchored so it never blocks the middle of the screen) */}
          {toastBanner && (
            <div
              className={`fixed top-16 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-xl text-xs font-semibold shadow-2xl text-center max-w-sm pointer-events-none ${
                toastBanner.tone === 'rose'
                  ? 'bg-rose-950/95 border border-rose-400 text-rose-100'
                  : toastBanner.tone === 'green'
                  ? 'bg-emerald-950/95 border border-emerald-400 text-emerald-100'
                  : 'bg-[#14111F]/95 border border-amber-400 text-amber-100'
              }`}
            >
              {toastBanner.text}
            </div>
          )}

          {/* Single Compact Side Resonance Bar (Right Side Only during active throw) */}
          {shellState === 'playing' && activeEncounter && encounterSpecies && ringTimingEval && (() => {
            const targetR = ringTimingEval.targetRadius;
            const sweetCenterPct = (1 - targetR) * 100;
            const perfectTopPct = Math.max(0, (1 - (targetR + ringTimingEval.effectivePerfectHalfWidth)) * 100);
            const perfectHeightPct = Math.min(100 - perfectTopPct, ringTimingEval.effectivePerfectHalfWidth * 2 * 100);
            const goodTopPct = Math.max(0, (1 - (targetR + ringTimingEval.effectiveGoodHalfWidth)) * 100);
            const goodHeightPct = Math.min(100 - goodTopPct, ringTimingEval.effectiveGoodHalfWidth * 2 * 100);
            const markerTopPct = Math.max(2, Math.min(98, (1 - ringRadiusUI) * 100));
            const isPerfect = ringTimingEval.quality === 'Perfect';
            const isGood = ringTimingEval.quality === 'Good';
            const tierMeta = CATCH_DIFFICULTY_TIERS[activeEncounter.difficultyClass];
            const startleMeta = STARTLE_STAGE_CONFIG[activeEncounter.startleStage];

            return (
              <div className="fixed top-1/2 -translate-y-1/2 right-[max(env(safe-area-inset-right),14px)] sm:right-6 pointer-events-none flex items-center gap-2 z-20">
                <div className="flex flex-col items-end gap-1">
                  {/* Difficulty Tier & Multi-Hit Counter Badge */}
                  <div className="px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide bg-[#14111F]/92 border border-amber-400/40 text-amber-200 shadow-lg flex items-center gap-1.5">
                    <span>{tierMeta.label}</span>
                    <span className="text-emerald-300 font-mono font-extrabold">
                      Hit {activeEncounter.currentHitIndex + 1}/{activeEncounter.requiredHits}
                    </span>
                  </div>

                  {/* Startle Stage Badge when startled */}
                  {activeEncounter.startleStage > 0 && (
                    <div className="px-2 py-0.5 rounded-md text-[9px] font-extrabold tracking-wide bg-rose-950/90 border border-rose-400/60 text-rose-200 shadow">
                      {startleMeta.label}
                    </div>
                  )}

                  <div
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold tracking-wider uppercase border shadow-lg ${
                      isPerfect
                        ? 'bg-emerald-500 text-slate-950 border-white'
                        : isGood
                        ? 'bg-emerald-950/90 text-emerald-300 border-emerald-400/60'
                        : 'bg-[#14111F]/90 text-amber-300 border-white/15'
                    }`}
                  >
                    {isPerfect ? '★ RELEASE!' : isGood ? 'GOOD' : 'HOLD'}
                  </div>
                </div>

                <div
                  className={`relative w-3.5 sm:w-4 h-44 sm:h-52 rounded-full bg-[#14111F]/90 border overflow-hidden shadow-2xl transition-colors ${
                    isPerfect
                      ? 'border-emerald-400 shadow-[0_0_16px_rgba(34,197,94,0.65)]'
                      : isGood
                      ? 'border-emerald-400/60'
                      : 'border-white/20'
                  }`}
                >
                  {/* Good Timing Band */}
                  <div
                    style={{
                      top: `${goodTopPct}%`,
                      height: `${goodHeightPct}%`,
                    }}
                    className="absolute inset-x-0 bg-emerald-400/20"
                  />

                  {/* Green Sweet-Spot Band */}
                  <div
                    style={{
                      top: `${perfectTopPct}%`,
                      height: `${perfectHeightPct}%`,
                    }}
                    className="absolute inset-x-0 bg-emerald-500/75 border-y border-emerald-300"
                  />

                  {/* Sweet-Spot Center Hairline */}
                  <div
                    style={{ top: `${sweetCenterPct}%` }}
                    className="absolute inset-x-0 h-[2px] -translate-y-1/2 bg-white/90"
                  />

                  {/* Moving Ring Indicator Bar */}
                  <div
                    style={{ top: `${markerTopPct}%` }}
                    className={`absolute inset-x-0 h-2.5 -translate-y-1/2 rounded-full transition-colors ${
                      isPerfect
                        ? 'bg-emerald-300 ring-2 ring-white shadow-[0_0_12px_#22c55e]'
                        : isGood
                        ? 'bg-emerald-300'
                        : 'bg-amber-400'
                    }`}
                  />
                </div>
              </div>
            );
          })()}

          {/* Proximity Prompt for Rustling Forage Bush */}
          {shellState === 'playing' && nearbyBush && !activeEncounter && (
            <div className="mt-auto mx-auto mb-[calc(max(env(safe-area-inset-bottom),16px)+118px)] pointer-events-auto max-w-md w-full px-2 animate-in fade-in duration-150 sm:mb-2">
              <button
                onClick={() => simControlsRef.current?.harvestBush(nearbyBush.id)}
                className="w-full rounded-2xl px-4 py-2.5 shadow-2xl flex items-center justify-between gap-3 border bg-gradient-to-r from-emerald-950/95 via-[#181426] to-[#14111F]/95 border-emerald-400 text-left hover:border-emerald-300 transition-all active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">🌿</span>
                  <div>
                    <div className="text-xs font-bold text-emerald-200 flex items-center gap-1.5">
                      <span>{nearbyBush.label} · Forage Shrub</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-emerald-400/25 text-emerald-200">
                        HARVEST
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Press <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-emerald-300 font-bold">E</kbd> or tap to harvest elemental berries
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-400 text-slate-950 shadow-md">
                  Harvest
                </span>
              </button>
            </div>
          )}

          {/* Milestone 2: Proximity Prompt for Walkable Nest Spots in Park Corner */}
          {shellState === 'playing' && nearbyNest && !activeEncounter && (
            <div className="mt-auto mx-auto mb-[calc(max(env(safe-area-inset-bottom),16px)+118px)] pointer-events-auto max-w-md w-full px-2 animate-in fade-in duration-150 sm:mb-2">
              <button
                onClick={() => setShellState('breeding')}
                className="w-full rounded-2xl px-4 py-2.5 shadow-2xl flex items-center justify-between gap-3 border bg-gradient-to-r from-amber-950/95 via-[#181426] to-[#14111F]/95 border-amber-400 text-left hover:border-amber-300 transition-all active:scale-[0.99]"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">🪺</span>
                  <div>
                    <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <span>{nearbyNest.label} · Park Corner</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-amber-400/25 text-amber-200">
                        INTERACT
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Press <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-amber-300 font-bold">E</kbd> or tap to open Breeding
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-400 text-slate-950 shadow-md">
                  Open Nests
                </span>
              </button>
            </div>
          )}

          {/* Proximity Prompt for NestGym Training */}
          {shellState === 'playing' && nearbyGym && !activeEncounter && !isTrainingOpen && (
            <div className="mt-auto mx-auto mb-[calc(max(env(safe-area-inset-bottom),16px)+118px)] pointer-events-auto max-w-md w-full px-2 animate-in fade-in duration-150 sm:mb-2">
              <button
                onClick={() => setIsTrainingOpen(true)}
                className="w-full rounded-2xl px-4 py-2.5 shadow-2xl flex items-center justify-between gap-3 border bg-gradient-to-r from-amber-950/95 via-[#181426] to-[#14111F]/95 border-amber-400 text-left hover:border-amber-300 transition-all active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">🥊</span>
                  <div>
                    <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <span>{nearbyGym.label} · Park Center</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-amber-400/25 text-amber-200">
                        TRAINING
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300">
                      NestGym - Press <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-amber-300 font-bold">E</kbd> to train
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-400 text-slate-950 shadow-md">
                  Train
                </span>
              </button>
            </div>
          )}

          {/* Dedicated Touch Controls for Mobile (Rendered ONLY on touch devices, no PC crosshair/buttons) */}
          {shellState === 'playing' && isTouchDevice && (
            <div className="pointer-events-none fixed inset-x-0 bottom-0 top-0">
              {/* Left Side: Virtual Joystick (Faint outline while idle, clearer while dragged, no text label) */}
              <div
                onTouchStart={handleStickTouchStart}
                onTouchMove={handleStickTouchMove}
                onTouchEnd={handleStickTouchEnd}
                className={`absolute left-[max(env(safe-area-inset-left),16px)] bottom-[max(env(safe-area-inset-bottom),16px)] w-24 h-24 rounded-full border flex items-center justify-center pointer-events-auto touch-none shadow-2xl z-20 transition-all duration-150 ${
                  stickTouchIdRef.current !== null
                    ? 'bg-amber-400/10 border-amber-400/50 shadow-amber-400/20'
                    : 'bg-white/5 border-white/15'
                }`}
                aria-label="Virtual joystick"
              >
                <div
                  style={{
                    transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)`,
                  }}
                  className={`w-9 h-9 rounded-full pointer-events-none transition-colors duration-150 ${
                    stickTouchIdRef.current !== null
                      ? 'bg-amber-400 shadow-md ring-2 ring-white'
                      : 'bg-white/30'
                  }`}
                />
              </div>

              {/* Right Side: Quick Berries & Action Controls */}
              <div className="absolute right-[max(env(safe-area-inset-right),16px)] bottom-[max(env(safe-area-inset-bottom),16px)] flex flex-col items-end gap-2.5 pointer-events-auto z-20">
                {/* 3 Quick-Use Berry Slots */}
                {!activeEncounter && (
                  <QuickBerryHotbar
                    saveData={saveData}
                    onTossBerry={(itemId) => simControlsRef.current?.tossBait(itemId)}
                    onOpenBag={() => {
                      setIsBagOpen(true);
                      simControlsRef.current?.cancelHeldThrow();
                    }}
                  />
                )}

                {/* Contextual Target Catch Button: ONLY appears when a valid wild pet is in catch range */}
                {nearbyPet && !nearbyPet.isFleeing && nearbyPet.distance <= TUNING.catchRangeMeters && (
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      simControlsRef.current?.startHoldingThrow();
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      simControlsRef.current?.releaseHeldThrow();
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      simControlsRef.current?.releaseHeldThrow();
                    }}
                    className={`min-w-[48px] min-h-[48px] px-4 py-2.5 rounded-2xl font-bold text-xs shadow-2xl flex items-center gap-2 border touch-none select-none backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                      activeEncounter
                        ? ringTimingEval?.quality === 'Perfect'
                          ? 'bg-emerald-500/80 text-white border-white scale-105 shadow-emerald-500/40 ring-2 ring-emerald-300'
                          : 'bg-amber-400/70 text-slate-950 border-amber-200'
                        : 'bg-emerald-600/40 hover:bg-emerald-600/60 text-emerald-100 border-emerald-400/50'
                    }`}
                    aria-label="Hold to throw catch ring"
                  >
                    <CatchRingIcon className="w-5 h-5" />
                    <span className="font-extrabold whitespace-nowrap">
                      {activeEncounter
                        ? ringTimingEval?.quality === 'Perfect'
                          ? 'RELEASE!'
                          : 'HOLDING...'
                        : 'Catch'}
                    </span>
                  </button>
                )}

                <div className="flex items-center gap-2">
                  {/* Sprint Dash Toggle Button */}
                  <button
                    onClick={() => {
                      const next = !isSprinting;
                      setIsSprinting(next);
                      isSprintingRef.current = next;
                      showToast(next ? '⚡ Sprinting: ON' : 'Sprint: OFF', 'gold');
                    }}
                    className={`min-w-[44px] min-h-[44px] w-12 h-12 rounded-full shadow-2xl flex items-center justify-center border transition-all active:scale-95 backdrop-blur-md cursor-pointer ${
                      isSprinting
                        ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-amber-500/30'
                        : 'bg-[#181524]/80 text-amber-200 border-white/20'
                    }`}
                    title="Toggle Sprint Dash (Shift)"
                    aria-label="Toggle Sprint Dash"
                  >
                    <span className="text-base select-none">⚡</span>
                  </button>

                  {/* Companion Stay/Follow Toggle Button */}
                  {companionInstanceRef.current && (
                    <button
                      onClick={() => simControlsRef.current?.toggleCompanionStay()}
                      className={`min-w-[44px] min-h-[44px] w-12 h-12 rounded-full shadow-2xl flex items-center justify-center border transition-all active:scale-95 backdrop-blur-md cursor-pointer ${
                        companionStayMode
                          ? 'bg-rose-500/40 text-rose-200 border-rose-400 shadow-rose-500/20'
                          : 'bg-[#181524]/80 text-amber-200 border-white/20'
                      }`}
                      title={
                        companionStayMode
                          ? 'Companion: Sitting (Click to follow)'
                          : 'Companion: Following (Click to sit & stay)'
                      }
                      aria-label="Toggle Companion Stay/Follow (F)"
                    >
                      <span className="text-base select-none">{companionStayMode ? '🛑' : '🐾'}</span>
                    </button>
                  )}

                  {/* Compact Crouch / Sneak Toggle Icon */}
                  <button
                    onClick={() => simControlsRef.current?.setSneakToggle(!isSneakingUI)}
                    className={`min-w-[44px] min-h-[44px] w-12 h-12 rounded-full shadow-2xl flex items-center justify-center border transition-all active:scale-95 backdrop-blur-md cursor-pointer ${
                      isSneakingUI
                        ? 'bg-emerald-500/40 text-emerald-200 border-emerald-400 shadow-emerald-500/20'
                        : 'bg-[#181524]/80 text-amber-200 border-white/20'
                    }`}
                    title="Toggle Sneak Mode (C)"
                    aria-label="Toggle Sneak Mode"
                  >
                    <CrouchIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          3. HONEST PLACEHOLDER & REARRANGED MENU MODALS
         ===================================================================== */}
      <BagModal
        isOpen={isBagOpen}
        onClose={() => setIsBagOpen(false)}
        saveData={saveData}
        onTossBait={(itemId) => simControlsRef.current?.tossBait(itemId)}
        onPlayFetch={() => simControlsRef.current?.playFetch()}
        onSetQuickSlots={(slots) => simControlsRef.current?.setQuickBerrySlots(slots)}
      />

      <PartyModal
        isOpen={isPartyOpen}
        onClose={() => setIsPartyOpen(false)}
        saveData={saveData}
        onSelectCompanion={(petId) => simControlsRef.current?.selectCompanion(petId)}
        onSetPartySlot={handleSetPartySlot}
        onPetCompanion={() => simControlsRef.current?.petCompanion()}
        onPlayFetch={() => simControlsRef.current?.playFetch()}
        onOpenRoster={() => setShellState('encyclopedia')}
        onTriggerEvolution={handleOpenEvolutionModal}
      />

      <GameMenuModal
        isOpen={isGameMenuOpen}
        saveData={saveData}
        isMuted={isMuted}
        cameraSubjectMode={cameraSubjectMode}
        royalTestBoost={royalTestBoost}
        instantHatchTest={instantHatchTest}
        catchDifficultyOverride={catchDifficultyOverride}
        onSetCatchDifficultyOverride={(tier) => {
          setCatchDifficultyOverride(tier);
          catchDifficultyOverrideRef.current = tier;
          showToast(
            `Catch Difficulty Tier set to ${CATCH_DIFFICULTY_TIERS[tier].label}!`,
            'gold'
          );
        }}
        onToggleMute={() => {
          const m = soundEngine.toggleMute();
          setIsMuted(m);
        }}
        onSetCameraSubject={(mode) => {
          setCameraSubjectMode(mode);
          simControlsRef.current?.setCameraSubject(mode);
        }}
        onResetCamera={() => simControlsRef.current?.resetCamera()}
        onPanCamera={(deltaYaw) => simControlsRef.current?.panCamera(deltaYaw)}
        onTeleportPlayer={(x, z, targetYaw) => simControlsRef.current?.teleportPlayerTo(x, z, targetYaw)}
        onRespawnAllPets={() => simControlsRef.current?.respawnAllPets()}
        onResume={() => setIsGameMenuOpen(false)}
        onOpenEncyclopedia={() => setShellState('encyclopedia')}
        onOpenBreeding={() => setShellState('breeding')}
        onOpenDevTools={() => setShellState('paused')}
        onUpdateSave={(next) => {
          saveStore.save(next);
          setSaveData(next);
        }}
        onTriggerEvolutionForPet={handleOpenEvolutionModal}
      />

      <EvolutionModal
        isOpen={isEvolutionModalOpen}
        pet={evolutionModalPet}
        bondXp={
          evolutionModalPet
            ? (saveData.companionBonds || {})[evolutionModalPet.id]?.bondXp ?? 0
            : 0
        }
        onEvolve={handleEvolvePet}
        onDecline={handleDeclineEvolution}
        onClose={handleCloseEvolutionModal}
      />

      {/* =====================================================================
          4. MODALS: CATCH REVEAL, ENCYCLOPEDIA, OWNER HANDOFF / PAUSE
         ===================================================================== */}
      {shellState === 'catch_reveal' && lastCatchResolution && (
        <CatchRevealModal
          isTouchDevice={isTouchDevice}
          resolution={lastCatchResolution}
          speciesHistory={
            lastCatchResolution.pet
              ? saveData.attemptHistoryBySpecies[lastCatchResolution.pet.species]
              : []
          }
          onContinue={() => {
            setActiveEncounter(null);
            setShellState('playing');
          }}
          onOpenEncyclopedia={() => {
            setActiveEncounter(null);
            setShellState('encyclopedia');
          }}
        />
      )}

      {shellState === 'encyclopedia' && (
        <EncyclopediaModal
          saveData={saveData}
          onClose={() => setShellState('playing')}
        />
      )}

      {shellState === 'breeding' && (
        <BreedingModal
          saveData={saveData}
          instantHatchTest={instantHatchTest}
          onToggleInstantHatchTest={setInstantHatchTest}
          dualElement50Test={dualElement50Test}
          onToggleDualElement50Test={setDualElement50Test}
          onUpdateSave={(next) => {
            saveStore.save(next);
            setSaveData(next);
          }}
          onClose={() => setShellState('playing')}
        />
      )}

      {shellState === 'paused' && (
        <OwnerHandoffModal
          saveData={saveData}
          onUpdateSave={(next) => {
            saveStore.save(next);
            setSaveData(next);
          }}
          royalTestBoost={royalTestBoost}
          onToggleRoyalTestBoost={setRoyalTestBoost}
          instantHatchTest={instantHatchTest}
          onToggleInstantHatchTest={setInstantHatchTest}
          catchDifficultyOverride={catchDifficultyOverride}
          onSetCatchDifficultyOverride={(tier) => {
            setCatchDifficultyOverride(tier);
            catchDifficultyOverrideRef.current = tier;
          }}
          onAdvanceBondDay={handleAdvanceBondDay}
          onResetSave={() => {
            const fresh = saveStore.reset();
            setSaveData(fresh);
          }}
          onSimulateLegacyV0Load={(migrated) => {
            saveStore.save(migrated);
            setSaveData(migrated);
          }}
          onClose={() => setShellState('playing')}
        />
      )}

      {/* NestGym Training Mini-Game Modal */}
      <TrainingModal
        isOpen={isTrainingOpen}
        onClose={() => setIsTrainingOpen(false)}
        saveData={saveData}
        onUpdateSave={(next) => {
          saveStore.save(next);
          setSaveData(next);
        }}
      />
    </div>
  );
}
