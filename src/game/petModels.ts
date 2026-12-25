import {royalFlourish} from './art/royal';
import * as THREE from 'three';
import {goldcrest, scout} from './starterRigs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  SpeciesId,
  EyeColourId,
  PetVariant,
  ELEMENTS_BY_ID,
  EYE_TO_ELEMENT,
} from '../core/rules';

// Per-species world size calibration: pet heights vs the ~1.8-unit player avatar (an average
// adult ~1.7m). Flicker is oversized for readability at the starting camera distance.
// Mossle ~30cm (sitting cat), Rustle ~37cm (raccoon). Evolution stages add growth on top.
export const SPECIES_WORLD_SCALE: Record<string, number> = {
  flicker: 0.39,
  mossle: 0.23,
  rustle: 0.27,
};

export interface AnimatedPetRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftWingOrArm: THREE.Object3D;
  rightWingOrArm: THREE.Object3D;
  tailGroup: THREE.Group;
  leftFoot: THREE.Object3D;
  rightFoot: THREE.Object3D;
  eyeIrisMeshes: THREE.Mesh[];
  sparkleGroup: THREE.Group;
  royalAuraGroup: THREE.Group;
  moodIndicatorGroup: THREE.Group;
  species: SpeciesId;
  setEyeColour: (eyeColour: EyeColourId, eyeColour2?: EyeColourId) => void;
  setVariant: (variant: PetVariant) => void;
  setMoodState: (mood: 'calm' | 'sleeping' | 'wary' | 'caught') => void;
  updateAnimation: (
    elapsed: number,
    speed: number,
    isStartled: boolean,
    startleProgress?: number
  ) => void;
}

export interface PlayerRig {
  group: THREE.Group;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  wristRing: THREE.Object3D;
  updateAnimation: (
    elapsed: number,
    moveSpeed: number,
    isSneaking: boolean,
    throwAnimProgress: number
  ) => void;
}

// Cached procedural textures so we never recreate CanvasTextures per instance
let _cachedGlowSpriteTex: THREE.CanvasTexture | null = null;
let _cachedFlickerBodyTex: THREE.CanvasTexture | null = null;
let _cachedFeatherGradTex: THREE.CanvasTexture | null = null;
let _cachedMossleBodyTex: THREE.CanvasTexture | null = null;
let _cachedRustleBodyTex: THREE.CanvasTexture | null = null;
let _cachedMicroBumpTex: THREE.CanvasTexture | null = null;

// Cached GLTF model scene for optional custom Flicker override
let _cachedFlickerGlbScene: THREE.Group | null = null;
let _flickerGlbLoadingPromise: Promise<THREE.Group | null> | null = null;

export function loadFlickerGlb(): Promise<THREE.Group | null> {
  if (_cachedFlickerGlbScene) {
    return Promise.resolve(_cachedFlickerGlbScene);
  }
  if (_flickerGlbLoadingPromise) {
    return _flickerGlbLoadingPromise;
  }
  _flickerGlbLoadingPromise = Promise.resolve(null);
  return _flickerGlbLoadingPromise;
}

/**
 * Procedural subtle micro-relief bump texture (plumage barbules / fine fur / woven cloth grain)
 * Gives 3D sculpted models tactile surface catchlights under high-contrast fantasy RPG lighting.
 */
function getMicroDetailBumpTexture(): THREE.CanvasTexture | null {
  if (_cachedMicroBumpTex) return _cachedMicroBumpTex;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    // Fine vertical/diagonal directional strokes for subtle fur/feather/cloth micro-relief
    for (let i = 0; i < 1400; i++) {
      const x = (i * 73) % 256;
      const y = (i * 137) % 256;
      const lum = i % 2 === 0 ? 148 : 108;
      ctx.strokeStyle = `rgb(${lum},${lum},${lum})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + ((i % 5) - 2), y + 7 + (i % 6));
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  _cachedMicroBumpTex = tex;
  return tex;
}

/**
 * Creates a soft radial golden glow texture for Pixar-like magical crest/feather sparkles
 */
function getRadialGlowTexture(): THREE.CanvasTexture {
  if (_cachedGlowSpriteTex) return _cachedGlowSpriteTex;
  if (typeof document === 'undefined') {
    _cachedGlowSpriteTex = new THREE.CanvasTexture({} as any);
    return _cachedGlowSpriteTex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(255, 252, 225, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 230, 140, 0.85)');
    grad.addColorStop(0.55, 'rgba(255, 175, 60, 0.32)');
    grad.addColorStop(1.0, 'rgba(255, 140, 30, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  _cachedGlowSpriteTex = tex;
  return tex;
}

/**
 * Procedural high-contrast fantasy RPG plumage texture for Flicker's 3D sculpted body:
 * Rich sunset-amber &crimson-orange back feathers blending into a luminous golden-cream breast
 * with layered painted feather scallops.
 */
function getFlickerBodyTexture(): THREE.CanvasTexture {
  if (_cachedFlickerBodyTex) return _cachedFlickerBodyTex;
  if (typeof document === 'undefined') {
    _cachedFlickerBodyTex = new THREE.CanvasTexture({} as any);
    return _cachedFlickerBodyTex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich sunset-orange to deep ember-russet vertical gradient
    const baseGrad = ctx.createLinearGradient(0, 0, 0, 512);
    baseGrad.addColorStop(0.0, '#F58A2A'); // Bright crown orange
    baseGrad.addColorStop(0.38, '#E6681C'); // Vibrant mid-back tangerine
    baseGrad.addColorStop(0.76, '#C84B14'); // Deep russet-orange flank
    baseGrad.addColorStop(1.0, '#8E2F0C'); // Deep shadow under-tail
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle painted feather scallop arcs across the back and flanks
    for (let row = 40; row < 460; row += 26) {
      for (let col = 0; col < 512; col += 32) {
        const offset = (row / 26) % 2 === 0 ? 0 : 16;
        ctx.strokeStyle = 'rgba(255, 215, 130, 0.16)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(col + offset, row, 14, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(110, 32, 8, 0.20)';
        ctx.beginPath();
        ctx.arc(col + offset, row + 2, 14, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
    }

    const paintBellyGlow = (cx: number, cy: number, rx: number, ry: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx, ry);
      const rad = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1.0);
      rad.addColorStop(0.0, 'rgba(255, 242, 178, 0.98)');
      rad.addColorStop(0.45, 'rgba(253, 216, 125, 0.92)');
      rad.addColorStop(0.75, 'rgba(245, 165, 66, 0.48)');
      rad.addColorStop(1.0, 'rgba(234, 115, 40, 0.0)');
      ctx.fillStyle = rad;
      ctx.beginPath();
      ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Breast & throat golden-cream airbrush (centered on front +Z face & wrapped edges)
    paintBellyGlow(256, 265, 145, 175);
    paintBellyGlow(256, 170, 150, 100);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  _cachedFlickerBodyTex = tex;
  return tex;
}

/**
 * Procedural feather gradient texture: deep ember-orange base transitioning to royal gold
 * with central rachis shaft and luminous sparkle specks near the tip.
 */
function getFeatherGradientTexture(): THREE.CanvasTexture {
  if (_cachedFeatherGradTex) return _cachedFeatherGradTex;
  if (typeof document === 'undefined') {
    _cachedFeatherGradTex = new THREE.CanvasTexture({} as any);
    return _cachedFeatherGradTex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // V=1 is top/tip of plume/feather, V=0 is base
    const grad = ctx.createLinearGradient(0, 256, 0, 0);
    grad.addColorStop(0.0, '#B83E10'); // Deep ember root
    grad.addColorStop(0.38, '#E66B1F'); // Vibrant sunset orange
    grad.addColorStop(0.68, '#F7A93B'); // Rich amber-gold transition
    grad.addColorStop(0.88, '#FFE37A'); // Luminous gold edge
    grad.addColorStop(1.0, '#FFFBE0'); // Bright starlight tip
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle feather barb lines radiating upward
    ctx.strokeStyle = 'rgba(255, 248, 205, 0.22)';
    ctx.lineWidth = 1.5;
    for (let y = 20; y < 240; y += 12) {
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.lineTo(24, y - 18);
      ctx.moveTo(128, y);
      ctx.lineTo(232, y - 18);
      ctx.stroke();
    }

    // Subtle pinpoint light specks in the upper golden half
    const specks = [
      [60, 42, 3.8],
      [130, 28, 4.5],
      [190, 52, 3.2],
      [95, 68, 3.0],
      [165, 36, 3.8],
      [42, 74, 2.8],
      [212, 64, 3.4],
    ];
    for (const [x, y, r] of specks) {
      const sg = ctx.createRadialGradient(x, y, 0, x, y, r * 2.5);
      sg.addColorStop(0, 'rgba(255, 255, 240, 0.95)');
      sg.addColorStop(0.5, 'rgba(255, 232, 145, 0.5)');
      sg.addColorStop(1, 'rgba(255, 200, 80, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  _cachedFeatherGradTex = tex;
  return tex;
}

/**
 * Procedural moss-green fur texture with darker botanical leaf markings and sunlit moss flecks for Mossle
 */
function getMossleBodyTexture(): THREE.CanvasTexture {
  if (_cachedMossleBodyTex) return _cachedMossleBodyTex;
  if (typeof document === 'undefined') {
    _cachedMossleBodyTex = new THREE.CanvasTexture({} as any);
    return _cachedMossleBodyTex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#96B56F');
    grad.addColorStop(0.48, '#769650');
    grad.addColorStop(0.82, '#587538');
    grad.addColorStop(1.0, '#3F5726');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Fine fur brush strokes
    for (let i = 0; i < 900; i++) {
      const fx = (i * 97) % 512;
      const fy = (i * 151) % 512;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(182, 216, 132, 0.22)' : 'rgba(46, 68, 28, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + ((i % 5) - 2), fy + 12);
      ctx.stroke();
    }

    // Paint darker botanical leaf markings along the flanks/back
    ctx.fillStyle = 'rgba(48, 72, 29, 0.62)';
    const leaves = [
      [110, 240, 28, 14, 0.4],
      [85, 290, 34, 16, 0.6],
      [135, 320, 24, 12, 0.3],
      [400, 240, 28, 14, -0.4],
      [425, 290, 34, 16, -0.6],
      [375, 320, 24, 12, -0.3],
      [70, 210, 22, 10, 0.2],
      [440, 210, 22, 10, -0.2],
    ];
    for (const [lx, ly, rx, ry, rot] of leaves) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  _cachedMossleBodyTex = tex;
  return tex;
}

/**
 * Procedural brindled grey-umber raccoon coat texture for Rustle
 */
function getRustleBodyTexture(): THREE.CanvasTexture {
  if (_cachedRustleBodyTex) return _cachedRustleBodyTex;
  if (typeof document === 'undefined') {
    _cachedRustleBodyTex = new THREE.CanvasTexture({} as any);
    return _cachedRustleBodyTex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#968881');
    grad.addColorStop(0.5, '#7E6F68');
    grad.addColorStop(0.85, '#5E514B');
    grad.addColorStop(1.0, '#423834');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle brindle fur streaks
    for (let i = 0; i < 1100; i++) {
      const fx = (i * 89) % 512;
      const fy = (i * 163) % 512;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(218, 206, 194, 0.18)' : 'rgba(42, 34, 31, 0.24)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + ((i % 7) - 3), fy + 14);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  _cachedRustleBodyTex = tex;
  return tex;
}

// Cached 5-step high-contrast fantasy RPG cel/sculpted gradient map texture
let _cachedToonGradientMap: THREE.DataTexture | null = null;

export function createToonGradientMap(): THREE.DataTexture {
  if (_cachedToonGradientMap) return _cachedToonGradientMap;
  const colors = new Uint8Array([
    68, 56, 92, 255,     // Deep indigo-violet RPG core shadow
    124, 110, 140, 255,  // Rich cool-umber mid-shadow
    194, 184, 192, 255,  // Sculpted mid-tone
    240, 232, 224, 255,  // Warm sunlit highlight
    255, 252, 240, 255,  // Luminous golden zenith
  ]);
  const tex = new THREE.DataTexture(colors, 5, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  _cachedToonGradientMap = tex;
  return tex;
}

// Inverted Hull Outline Material: rich dark espresso-ink (#231812)
export const OUTLINE_COLOR = 0x231812;
let _cachedOutlineMat: THREE.MeshBasicMaterial | null = null;

export function getOutlineMaterial(color: number = OUTLINE_COLOR): THREE.MeshBasicMaterial {
  if (color === OUTLINE_COLOR && _cachedOutlineMat) return _cachedOutlineMat;
  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
  });
  if (color === OUTLINE_COLOR) _cachedOutlineMat = mat;
  return mat;
}

/**
 * Creates and attaches an inverted hull outline to a mesh.
 * Clones geometry and renders back-faces slightly scaled outward with dark warm brown basic material.
 */
export function createOutlineMesh(
  mesh: THREE.Mesh,
  thickness: number = 0.022,
  customMat?: THREE.Material
): THREE.Mesh {
  const mat = customMat || getOutlineMaterial();
  const outline = new THREE.Mesh(mesh.geometry, mat);
  outline.name = (mesh.name || 'mesh') + '_outline';
  outline.userData.isOutline = true;
  const s = 1.0 + thickness;
  outline.scale.set(s, s, s);
  outline.castShadow = false;
  outline.receiveShadow = false;
  mesh.add(outline);
  return outline;
}

/**
 * Injects High-Contrast Fantasy RPG 3D sculptural shading into MeshToonMaterial:
 * - Crisp golden-sun Fresnel silhouette rim highlight
 * - Specular key-light sheen & deep indigo-umber vertical sculptural contrast so 3D geometry pops
 */
export function enhanceAnimeToonMaterial(
  mat: THREE.MeshToonMaterial,
  rimHex: number = 0xffe4b5,
  rimStrength: number = 0.48
): THREE.MeshToonMaterial {
  const rimColor = new THREE.Color(rimHex);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimStrength;\n` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        #ifdef USE_NORMAL
          vec3 animeViewDir = normalize(vViewPosition);
          vec3 animeNormal = normalize(normal);
          float fresnel = 1.0 - max(0.0, abs(dot(animeViewDir, animeNormal)));
          // Crisp fantasy RPG rim light + top key specular kick
          float rimBand = smoothstep(0.58, 0.85, fresnel) * max(0.20, animeNormal.y * 0.55 + 0.55);
          vec3 keyDir = normalize(vec3(0.45, 0.78, 0.42));
          float specHit = pow(max(0.0, dot(reflect(-keyDir, animeNormal), animeViewDir)), 18.0) * 0.22;
          outgoingLight += uRimColor * (rimBand * uRimStrength + specHit);
          // High-contrast vertical sculptural grade (cool indigo nadir -> warm golden zenith)
          outgoingLight *= mix(vec3(0.86, 0.84, 0.98), vec3(1.10, 1.05, 0.97), clamp(animeNormal.y * 0.5 + 0.5, 0.0, 1.0));
        #endif
        #include <opaque_fragment>
        `
      );
  };
  mat.customProgramCacheKey = () => `fantasy_rpg_toon_${rimHex}_${rimStrength}`;
  return mat;
}

/**
 * High-contrast fantasy RPG 3D material with stepped gradient map, micro-detail bump texture, and Fresnel rim highlight
 */
export function createToonMaterial(
  hexColor: string | number,
  options: {
    roughness?: number;
    metalness?: number;
    emissive?: string | number;
    emissiveIntensity?: number;
    sheen?: number;
    clearcoat?: number;
    map?: THREE.Texture | null;
    bumpMap?: THREE.Texture | null;
    bumpScale?: number;
    vertexColors?: boolean;
    rimColor?: number;
    rimStrength?: number;
  } = {}
): THREE.MeshToonMaterial {
  const gradientMap = createToonGradientMap();
  const bumpTex = options.bumpMap !== undefined ? options.bumpMap : getMicroDetailBumpTexture();
  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(hexColor),
    map: options.map ?? null,
    bumpMap: bumpTex ?? null,
    bumpScale: options.bumpScale ?? 0.012,
    gradientMap,
    emissive: options.emissive ? new THREE.Color(options.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: options.emissiveIntensity ?? (options.emissive ? 0.35 : 0),
    vertexColors: options.vertexColors ?? false,
  });
  return enhanceAnimeToonMaterial(mat, options.rimColor ?? 0xffe4b5, options.rimStrength ?? 0.48);
}

// Backwards-compatible alias for existing callers
export const createPixarMaterial = createToonMaterial;

/**
 * Builds the glossy anime eye pair matching the approved concept art:
 * - Subtle off-white sclera crescent visible at the outer edge
 * - Deep glossy dark-brown (or rolled element) iris with warm lower amber reflection
 * - Crisp large top-left white highlight + secondary lower-right catchlight
 * - Optional sleepy half-closed eyelids for Mossle
 */
function createGlossyEyePair(
  eyeSpacing: number,
  eyeY: number,
  eyeZ: number,
  eyeRadius: number,
  initialEyeColour: EyeColourId,
  sleepyEyelids: boolean = false,
  eyelidHex: string = '#7A9956'
): {
  eyeGroup: THREE.Group;
  irisMeshes: THREE.Mesh[];
} {
  const eyeGroup = new THREE.Group();
  const irisMeshes: THREE.Mesh[] = [];

  const elementId = EYE_TO_ELEMENT[initialEyeColour] || 'Dust';
  const elCfg = ELEMENTS_BY_ID[elementId];

  const scleraMat = createToonMaterial(0xfcf8f2);

  const irisMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(elCfg.eyeHex),
    emissive: new THREE.Color(elCfg.eyeIrisHex),
    emissiveIntensity: initialEyeColour === 'dark_brown' ? 0.14 : 0.38,
    roughness: 0.05,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });

  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0d0604 });
  const eyelidMat = createToonMaterial(eyelidHex);

  const scleraGeo = new THREE.SphereGeometry(eyeRadius * 1.04, 22, 20);
  const eyeGeo = new THREE.SphereGeometry(eyeRadius, 24, 22);
  const pupilGeo = new THREE.SphereGeometry(eyeRadius * 0.62, 16, 16);
  const highlightBigGeo = new THREE.SphereGeometry(eyeRadius * 0.31, 14, 14);
  const highlightSmallGeo = new THREE.SphereGeometry(eyeRadius * 0.13, 10, 10);

  for (const side of [-1, 1]) {
    const socket = new THREE.Group();
    socket.position.set(side * eyeSpacing, eyeY, eyeZ);
    // Slight outward convergence matching 3/4 Pixar character design
    socket.rotation.y = side * 0.18;

    // Subtle white sclera backing (shifted slightly outward so a crescent shows on the outer rim)
    const scleraMesh = new THREE.Mesh(scleraGeo, scleraMat);
    scleraMesh.scale.set(1.04, 1.06, 0.78);
    scleraMesh.position.set(side * eyeRadius * 0.08, -eyeRadius * 0.02, -eyeRadius * 0.06);
    socket.add(scleraMesh);

    // Main glossy eyeball / iris
    const irisMesh = new THREE.Mesh(eyeGeo, irisMat.clone());
    irisMesh.scale.set(1.0, 1.08, 0.86);
    irisMesh.castShadow = true;
    socket.add(irisMesh);
    irisMeshes.push(irisMesh);

    // Deep dark pupil core
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(-side * eyeRadius * 0.03, 0.02 * eyeRadius, eyeRadius * 0.38);
    pupil.scale.set(0.95, 1.02, 0.55);
    socket.add(pupil);

    // Primary large white catchlight (top-left on both eyes, just like the concept art!)
    const hi1 = new THREE.Mesh(highlightBigGeo, highlightMat);
    hi1.position.set(-0.22 * eyeRadius, 0.34 * eyeRadius, eyeRadius * 0.76);
    hi1.scale.set(1.05, 1.15, 0.5);
    socket.add(hi1);

    // Secondary crisp pinpoint catchlight (bottom-right)
    const hi2 = new THREE.Mesh(highlightSmallGeo, highlightMat);
    hi2.position.set(0.24 * eyeRadius, -0.28 * eyeRadius, eyeRadius * 0.79);
    socket.add(hi2);

    if (sleepyEyelids) {
      // Heavy droopy sleepy upper eyelid for Mossle
      const lidGeo = new THREE.SphereGeometry(
        eyeRadius * 1.12,
        18,
        14,
        0,
        Math.PI * 2,
        0,
        Math.PI * 0.52
      );
      const lid = new THREE.Mesh(lidGeo, eyelidMat);
      lid.rotation.x = 0.28;
      lid.rotation.z = -side * 0.12;
      lid.scale.set(1.06, 1.08, 0.95);
      socket.add(lid);
    }

    eyeGroup.add(socket);
  }

  return { eyeGroup, irisMeshes };
}

/**
 * Helper to build a smooth curved organic feather/plume along a 3D CatmullRomCurve3
 * with tapered radius from root to rounded glowing tip.
 */
function createCurvedPlumeGeometry(
  curvePoints: THREE.Vector3[],
  maxRadius: number,
  widthScale: number = 1.0,
  thicknessScale: number = 0.62,
  tubularSegments: number = 20,
  radialSegments: number = 14
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const v = i / tubularSegments; // 0 at root, 1 at tip
    const pt = curve.getPointAt(v);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    // Plump teardrop profile: swells in the upper-middle (v ~ 0.6) and rounds smoothly to tip (v = 1)
    const profile =
      v < 0.85
        ? Math.sin(Math.pow(v / 0.85, 0.75) * Math.PI * 0.72)
        : Math.cos(((v - 0.85) / 0.15) * (Math.PI * 0.5)) * Math.sin(Math.PI * 0.72);
    const r = Math.max(0.004, maxRadius * profile);

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta) * widthScale;
      const sinT = Math.sin(theta) * thicknessScale;

      const vx = pt.x + r * (cosT * N.x + sinT * B.x);
      const vy = pt.y + r * (cosT * N.y + sinT * B.y);
      const vz = pt.z + r * (cosT * N.z + sinT * B.z);

      positions.push(vx, vy, vz);
      uvs.push(u, v);
    }
  }

  const rowStride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * rowStride + j;
      const b = (i + 1) * rowStride + j;
      const c = (i + 1) * rowStride + (j + 1);
      const d = i * rowStride + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface FlickerGlbInstance {
  root: THREE.Group;
  irisMeshes: THREE.Mesh[]; // [leftIris (Eye1_iris), rightIris (Eye0_iris)]
  setVariantPlumage: (variant: PetVariant) => void;
}

function instantiateFlickerGlb(
  sourceScene: THREE.Group,
  initialEyeColour: EyeColourId,
  initialVariant: PetVariant,
  initialEyeColour2?: EyeColourId
): FlickerGlbInstance {
  const container = new THREE.Group();
  container.name = 'FlickerGlbModel';

  const clone = sourceScene.clone(true);
  // Orient loaded model inside container to face +Z (forward movement direction), feet resting at Y=0
  clone.rotation.y = -0.9424778;
  container.add(clone);

  const isRoyal = initialVariant === 'Royal';
  // 1. Show baked paint on Normal variant via vertexColors:true with white base color (#FFFFFF)
  const orangeBodyMat = createPixarMaterial(
    isRoyal ? '#FFFBE8' : '#FFFFFF',
    {
      roughness: 0.42,
      sheen: 0.6,
      clearcoat: 0.1,
      emissive: isRoyal ? '#F59E0B' : '#C2450C',
      emissiveIntensity: isRoyal ? 0.38 : 0.12,
      vertexColors: !isRoyal,
    }
  );

  const lidMat = createToonMaterial('#C25B28', {
    roughness: 0.42,
  });

  const highlightMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });

  const elId1 = EYE_TO_ELEMENT[initialEyeColour] || 'Dust';
  const elCfg1 = ELEMENTS_BY_ID[elId1];
  const elId2 = initialEyeColour2 ? (EYE_TO_ELEMENT[initialEyeColour2] || 'Dust') : elId1;
  const elCfg2 = ELEMENTS_BY_ID[elId2];

  let leftIrisMesh: THREE.Mesh | null = null;
  let rightIrisMesh: THREE.Mesh | null = null;

  // Collect original GLB meshes in a list first so outline children are never traversed or re-flipped
  const glbMeshes: THREE.Mesh[] = [];
  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh && !(child.userData && child.userData.isOutline)) {
      glbMeshes.push(child as THREE.Mesh);
    }
  });

  // Pass 1: Clone geometry, reverse triangle winding order, and negate normals
  for (const mesh of glbMeshes) {
    mesh.geometry = mesh.geometry.clone();
    const geo = mesh.geometry;

    // 1. Swap 2nd and 3rd index of each triangle in geometry.index
    if (geo.index) {
      const indexArr = geo.index.array;
      for (let i = 0; i < indexArr.length; i += 3) {
        const temp = indexArr[i + 1];
        indexArr[i + 1] = indexArr[i + 2];
        indexArr[i + 2] = temp;
      }
      geo.index.needsUpdate = true;
    }

    // 2. Negate every vector in the NORMAL attribute (multiply by -1)
    if (geo.attributes.normal) {
      const normArr = geo.attributes.normal.array;
      for (let i = 0; i < normArr.length; i++) {
        normArr[i] = -normArr[i];
      }
      geo.attributes.normal.needsUpdate = true;
    }
  }

  // 2. BIGGER EYES: Scale each eye's three meshes uniformly by 1.35 around that eye's own center
  const scaleEyeGroup = (meshNames: string[], scaleFactor: number) => {
    const meshes = meshNames
      .map((name) => clone.getObjectByName(name) as THREE.Mesh | undefined)
      .filter((m): m is THREE.Mesh => Boolean(m && m.isMesh));
    if (meshes.length === 0) return;

    const box = new THREE.Box3();
    meshes.forEach((m) => box.expandByObject(m));
    const center = box.getCenter(new THREE.Vector3());

    meshes.forEach((m) => {
      m.geometry.translate(-center.x, -center.y, -center.z);
      m.geometry.scale(scaleFactor, scaleFactor, scaleFactor);
      m.geometry.translate(center.x, center.y, center.z);
    });
  };

  scaleEyeGroup(['Eye0_lid', 'Eye0_iris', 'Eye0_highlight'], 1.35);
  scaleEyeGroup(['Eye1_lid', 'Eye1_iris', 'Eye1_highlight'], 1.35);

  // Pass 2: Configure materials, shadows, and attach inverted-hull outlines
  for (const mesh of glbMeshes) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    if (mesh.name === 'Body') {
      mesh.material = orangeBodyMat;
      createOutlineMesh(mesh, 0.022);
    } else if (mesh.name === 'Eye0_lid' || mesh.name === 'Eye1_lid') {
      mesh.material = lidMat;
      createOutlineMesh(mesh, 0.015);
    } else if (mesh.name === 'Eye0_highlight' || mesh.name === 'Eye1_highlight') {
      mesh.material = highlightMat;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    } else if (mesh.name === 'Eye1_iris') {
      // Eye1 = Left eye
      const irisMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(elCfg1.eyeHex),
        emissive: new THREE.Color(elCfg1.eyeIrisHex),
        emissiveIntensity: initialEyeColour === 'dark_brown' ? 0.14 : 0.42,
        roughness: 0.15,
        metalness: 0.1,
        clearcoat: 0.8,
      });
      mesh.material = irisMat;
      leftIrisMesh = mesh;
    } else if (mesh.name === 'Eye0_iris') {
      // Eye0 = Right eye
      const irisMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(elCfg2.eyeHex),
        emissive: new THREE.Color(elCfg2.eyeIrisHex),
        emissiveIntensity: (initialEyeColour2 ?? initialEyeColour) === 'dark_brown' ? 0.14 : 0.42,
        roughness: 0.15,
        metalness: 0.1,
        clearcoat: 0.8,
      });
      mesh.material = irisMat;
      rightIrisMesh = mesh;
    }
  }

  // 3. ADD A SMALL BEAK: Small rounded cone pointing forward (+Z), at 58% of body height, centered horizontally
  const beakGeo = new THREE.ConeGeometry(0.067, 0.121, 28);
  beakGeo.rotateX(Math.PI / 2);
  const beakMat = createToonMaterial('#E8912D', {
    roughness: 0.38,
    clearcoat: 0.15,
  });
  const beakMesh = new THREE.Mesh(beakGeo, beakMat);
  beakMesh.name = 'FlickerBeak';
  beakMesh.scale.set(1.10, 0.82, 1.0);
  beakMesh.position.set(0, 0.58, 0.50);
  beakMesh.castShadow = true;
  beakMesh.receiveShadow = true;
  createOutlineMesh(beakMesh, 0.022);
  container.add(beakMesh);

  const irisMeshes: THREE.Mesh[] = [];
  if (leftIrisMesh) irisMeshes.push(leftIrisMesh);
  if (rightIrisMesh) irisMeshes.push(rightIrisMesh);

  const setVariantPlumage = (v: PetVariant) => {
    if (v === 'Royal') {
      orangeBodyMat.vertexColors = false;
      orangeBodyMat.color.set('#FFFBE8');
      orangeBodyMat.emissive.set('#F59E0B');
      orangeBodyMat.emissiveIntensity = 0.38;
      orangeBodyMat.needsUpdate = true;
    } else {
      orangeBodyMat.vertexColors = true;
      orangeBodyMat.color.set('#FFFFFF');
      orangeBodyMat.emissive.set('#C2450C');
      orangeBodyMat.emissiveIntensity = 0.12;
      orangeBodyMat.needsUpdate = true;
    }
  };

  return {
    root: container,
    irisMeshes,
    setVariantPlumage,
  };
}

interface ProceduralFlickerResult {
  holder: THREE.Group;
  leftWingOrArm: THREE.Object3D;
  rightWingOrArm: THREE.Object3D;
  leftFoot: THREE.Object3D;
  rightFoot: THREE.Object3D;
  feet: THREE.Object3D[];
  eyeIrisMeshes: THREE.Mesh[];
  applyVariantPlumage: (v: PetVariant) => void;
}

function buildProceduralFlicker(
  bodyGroup: THREE.Group,
  headGroup: THREE.Group,
  tailGroup: THREE.Group,
  group: THREE.Group,
  initialEyeColour: EyeColourId,
  initialVariant: PetVariant,
  _initialEyeColour2?: EyeColourId
): ProceduralFlickerResult {
  const holder = new THREE.Group();
  holder.name = 'SculptedFlicker3DHolder';
  bodyGroup.add(holder);

  const flickerBodyTex = getFlickerBodyTexture();
  const featherGradTex = getFeatherGradientTexture();

  const orangeBodyMat = createPixarMaterial('#FFFFFF', {
    map: flickerBodyTex,
    roughness: 0.38,
    sheen: 0.65,
    clearcoat: 0.14,
    emissive: '#B83D0A',
    emissiveIntensity: 0.16,
    rimColor: 0xffe099,
    rimStrength: 0.55,
  });

  const orangeSolidMat = createPixarMaterial('#EB7020', {
    roughness: 0.38,
    sheen: 0.62,
    clearcoat: 0.12,
    emissive: '#B83D0A',
    emissiveIntensity: 0.16,
    rimColor: 0xffe099,
    rimStrength: 0.52,
  });

  const featherPlumeMat = createPixarMaterial('#FFFFFF', {
    map: featherGradTex,
    roughness: 0.32,
    sheen: 0.7,
    emissive: '#D95B16',
    emissiveIntensity: 0.24,
    rimColor: 0xfff0b3,
    rimStrength: 0.58,
  });

  const creamBellyMat = createPixarMaterial('#FDE49E', {
    roughness: 0.42,
    sheen: 0.58,
    clearcoat: 0.1,
    emissive: '#F59E0B',
    emissiveIntensity: 0.18,
  });

  const goldEdgeMat = createPixarMaterial('#FFE478', {
    roughness: 0.2,
    emissive: '#FFAF1E',
    emissiveIntensity: 0.72,
    sheen: 0.6,
  });

  const applyVariantPlumage = (v: PetVariant) => {
    if (v === 'Royal') {
      orangeBodyMat.color.set('#FFFDF2');
      orangeBodyMat.emissive.set('#F59E0B');
      orangeBodyMat.emissiveIntensity = 0.42;
      orangeSolidMat.color.set('#FFF8DC');
      orangeSolidMat.emissive.set('#F59E0B');
      orangeSolidMat.emissiveIntensity = 0.38;
      featherPlumeMat.color.set('#FFFBEB');
      featherPlumeMat.emissive.set('#FBBF24');
      featherPlumeMat.emissiveIntensity = 0.48;
      creamBellyMat.color.set('#FEF08A');
      creamBellyMat.emissive.set('#D97706');
      creamBellyMat.emissiveIntensity = 0.32;
    } else {
      orangeBodyMat.color.set('#FFFFFF');
      orangeBodyMat.emissive.set('#B83D0A');
      orangeBodyMat.emissiveIntensity = 0.16;
      orangeSolidMat.color.set('#EB7020');
      orangeSolidMat.emissive.set('#B83D0A');
      orangeSolidMat.emissiveIntensity = 0.16;
      featherPlumeMat.color.set('#FFFFFF');
      featherPlumeMat.emissive.set('#D95B16');
      featherPlumeMat.emissiveIntensity = 0.24;
      creamBellyMat.color.set('#FDE49E');
      creamBellyMat.emissive.set('#F59E0B');
      creamBellyMat.emissiveIntensity = 0.18;
    }
  };

  const upperBeakMat = createPixarMaterial('#E8912D', {
    roughness: 0.28,
    clearcoat: 0.35,
    emissive: '#9A3412',
    emissiveIntensity: 0.12,
  });
  const lowerBeakMat = createPixarMaterial('#8E3B13', {
    roughness: 0.36,
    clearcoat: 0.22,
  });
  const footMat = createPixarMaterial('#B44D1E', {
    roughness: 0.42,
    clearcoat: 0.18,
  });
  const clawMat = createPixarMaterial('#3A1608', {
    roughness: 0.28,
    clearcoat: 0.38,
  });

  // 1. Sculpted 3D Avian Body using LatheGeometry (proud puffed breast, sleek tapered rump)
  const lathePoints: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.08),
    new THREE.Vector2(0.22, 0.11),
    new THREE.Vector2(0.39, 0.20),
    new THREE.Vector2(0.49, 0.34),
    new THREE.Vector2(0.53, 0.50),
    new THREE.Vector2(0.51, 0.66),
    new THREE.Vector2(0.43, 0.80),
    new THREE.Vector2(0.30, 0.90),
    new THREE.Vector2(0.001, 0.94),
  ];
  const torsoLatheGeo = new THREE.LatheGeometry(lathePoints, 32);
  torsoLatheGeo.rotateY(Math.PI * 0.5);
  const torsoMesh = new THREE.Mesh(torsoLatheGeo, orangeBodyMat);
  torsoMesh.scale.set(0.98, 1.02, 1.14);
  torsoMesh.position.set(0, 0.02, 0.02);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  holder.add(torsoMesh);
  createOutlineMesh(torsoMesh, 0.022);

  // 2. Sculpted Golden-Cream Puffed Breast Shield & 3D Layered Chest Feather Tufting
  const breastShield = new THREE.Mesh(new THREE.SphereGeometry(0.46, 28, 24), creamBellyMat);
  breastShield.scale.set(0.84, 0.88, 0.78);
  breastShield.position.set(0, 0.52, 0.24);
  breastShield.castShadow = true;
  holder.add(breastShield);

  // 5 sculpted overlapping 3D chest plumage tufts across the collar/gorget
  const gorgetTufts = [
    { x: 0.0, y: 0.68, z: 0.55, rx: 2.35, rz: 0.0, s: 1.15 },
    { x: -0.13, y: 0.66, z: 0.52, rx: 2.30, rz: 0.26, s: 0.98 },
    { x: 0.13, y: 0.66, z: 0.52, rx: 2.30, rz: -0.26, s: 0.98 },
    { x: -0.24, y: 0.62, z: 0.45, rx: 2.20, rz: 0.48, s: 0.84 },
    { x: 0.24, y: 0.62, z: 0.45, rx: 2.20, rz: -0.48, s: 0.84 },
  ];
  gorgetTufts.forEach((gt) => {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.088 * gt.s, 0.20 * gt.s, 12), creamBellyMat);
    tuft.position.set(gt.x, gt.y, gt.z);
    tuft.rotation.set(gt.rx, 0, gt.rz);
    tuft.scale.set(1.15, 1.0, 0.52);
    tuft.castShadow = true;
    holder.add(tuft);
  });

  // Sculpted dorsal mantle feathers between shoulders
  for (let m = -1; m <= 1; m++) {
    const mantleFeather = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 12), featherPlumeMat);
    mantleFeather.position.set(m * 0.12, 0.72, -0.28);
    mantleFeather.rotation.set(-2.15, 0, -m * 0.22);
    mantleFeather.scale.set(1.1, 1.0, 0.42);
    holder.add(mantleFeather);
  }

  // 3. Sculpted 3D Head with Cheek Ruffs & Noble Brow Ridges
  headGroup.position.set(0, 0.92, 0.08);
  const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.43, 32, 28), orangeBodyMat);
  headSphere.scale.set(1.04, 0.96, 1.04);
  headSphere.castShadow = true;
  headSphere.receiveShadow = true;
  headGroup.add(headSphere);
  createOutlineMesh(headSphere, 0.022);

  // Warm golden-cream facial disc
  const faceMask = new THREE.Mesh(new THREE.SphereGeometry(0.39, 28, 24), creamBellyMat);
  faceMask.scale.set(0.92, 0.78, 0.80);
  faceMask.position.set(0, -0.05, 0.14);
  headGroup.add(faceMask);

  // Sculpted 3D Cheek Feather Ruffs (3 swept feather blades on each side of the face)
  for (const side of [-1, 1]) {
    for (let c = 0; c < 3; c++) {
      const ruffGeo = createCurvedPlumeGeometry(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(side * 0.09, -0.02 + c * 0.02, -0.04),
          new THREE.Vector3(side * 0.19, 0.01 + c * 0.03, -0.12),
        ],
        0.068 - c * 0.008,
        1.25,
        0.52,
        12,
        10
      );
      const ruffMesh = new THREE.Mesh(ruffGeo, c === 0 ? creamBellyMat : featherPlumeMat);
      ruffMesh.position.set(side * 0.32, -0.08 + c * 0.07, 0.10 - c * 0.04);
      ruffMesh.castShadow = true;
      headGroup.add(ruffMesh);
      createOutlineMesh(ruffMesh, 0.018);
    }

    // Expressive sculpted golden-amber superciliary brow plume above each eye
    const browPlumeGeo = createCurvedPlumeGeometry(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.11, 0.05, -0.02),
        new THREE.Vector3(side * 0.22, 0.11, -0.10),
      ],
      0.048,
      1.3,
      0.55,
      12,
      10
    );
    const browPlume = new THREE.Mesh(browPlumeGeo, goldEdgeMat);
    browPlume.position.set(side * 0.09, 0.16, 0.34);
    browPlume.castShadow = true;
    headGroup.add(browPlume);
    createOutlineMesh(browPlume, 0.016);
  }

  // 4. Swept 5-Plume Royal Goldcrest Crown (3D CatmullRomCurve3 Plumes)
  const crestGroup = new THREE.Group();
  const crownPlumeConfigs = [
    // Center tall royal plume sweeping up and gracefully arching back
    {
      pts: [
        new THREE.Vector3(0, 0.32, 0.08),
        new THREE.Vector3(0, 0.52, 0.02),
        new THREE.Vector3(0, 0.72, -0.12),
        new THREE.Vector3(0, 0.86, -0.30),
      ],
      radius: 0.115,
      mat: featherPlumeMat,
      tipPos: new THREE.Vector3(0, 0.86, -0.30),
    },
    // Forward golden forelock plume
    {
      pts: [
        new THREE.Vector3(0, 0.33, 0.18),
        new THREE.Vector3(0, 0.48, 0.19),
        new THREE.Vector3(0, 0.62, 0.11),
      ],
      radius: 0.088,
      mat: goldEdgeMat,
      tipPos: new THREE.Vector3(0, 0.62, 0.11),
    },
    // Left inner crown plume
    {
      pts: [
        new THREE.Vector3(-0.08, 0.32, 0.04),
        new THREE.Vector3(-0.15, 0.50, -0.05),
        new THREE.Vector3(-0.22, 0.68, -0.22),
      ],
      radius: 0.092,
      mat: featherPlumeMat,
      tipPos: new THREE.Vector3(-0.22, 0.68, -0.22),
    },
    // Right inner crown plume
    {
      pts: [
        new THREE.Vector3(0.08, 0.32, 0.04),
        new THREE.Vector3(0.15, 0.50, -0.05),
        new THREE.Vector3(0.22, 0.68, -0.22),
      ],
      radius: 0.092,
      mat: featherPlumeMat,
      tipPos: new THREE.Vector3(0.22, 0.68, -0.22),
    },
    // Rear trailing nape plume
    {
      pts: [
        new THREE.Vector3(0, 0.28, -0.06),
        new THREE.Vector3(0, 0.44, -0.22),
        new THREE.Vector3(0, 0.56, -0.40),
      ],
      radius: 0.085,
      mat: featherPlumeMat,
      tipPos: new THREE.Vector3(0, 0.56, -0.40),
    },
  ];

  crownPlumeConfigs.forEach((cp) => {
    const plumeGeo = createCurvedPlumeGeometry(cp.pts, cp.radius, 1.15, 0.65, 18, 14);
    const plumeMesh = new THREE.Mesh(plumeGeo, cp.mat);
    plumeMesh.castShadow = true;
    crestGroup.add(plumeMesh);
    createOutlineMesh(plumeMesh, 0.02);

    // Luminous golden teardrop bead at each plume apex
    const tipGem = new THREE.Mesh(new THREE.SphereGeometry(cp.radius * 0.48, 12, 10), goldEdgeMat);
    tipGem.position.copy(cp.tipPos);
    crestGroup.add(tipGem);
  });
  headGroup.add(crestGroup);

  // 5. Sculpted 2-Part Avian Beak with Culmen Ridge & Cere
  const beakGroup = new THREE.Group();
  beakGroup.position.set(0, -0.02, 0.40);

  const upperBeakGeo = createCurvedPlumeGeometry(
    [
      new THREE.Vector3(0, 0.025, -0.02),
      new THREE.Vector3(0, 0.020, 0.07),
      new THREE.Vector3(0, -0.008, 0.15),
    ],
    0.082,
    1.15,
    0.82,
    12,
    12
  );
  const upperBeak = new THREE.Mesh(upperBeakGeo, upperBeakMat);
  upperBeak.castShadow = true;
  beakGroup.add(upperBeak);
  createOutlineMesh(upperBeak, 0.02);

  const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.115, 16), lowerBeakMat);
  lowerBeak.rotation.x = Math.PI * 0.47;
  lowerBeak.scale.set(1.06, 1.0, 0.65);
  lowerBeak.position.set(0, -0.022, 0.04);
  beakGroup.add(lowerBeak);
  createOutlineMesh(lowerBeak, 0.018);
  headGroup.add(beakGroup);

  // 6. Big Glossy 3D Elemental Eyes
  const eyes = createGlossyEyePair(0.20, 0.045, 0.34, 0.122, initialEyeColour, false);
  headGroup.add(eyes.eyeGroup);
  const eyeIrisMeshes = eyes.irisMeshes;
  holder.add(headGroup);

  // 7. Articulated Multi-Feather 3D Wings (Shoulder Coverts + 4 Secondary Coverts + 5 Swept Primary Flight Blades)
  let leftWingOrArm: THREE.Object3D = new THREE.Group();
  let rightWingOrArm: THREE.Object3D = new THREE.Group();
  for (const side of [-1, 1]) {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(side * 0.45, 0.58, 0.05);

    // Sculpted upper wing shoulder covert cap
    const shoulderCovert = new THREE.Mesh(new THREE.SphereGeometry(0.24, 22, 18), orangeSolidMat);
    shoulderCovert.scale.set(0.45, 1.05, 0.96);
    shoulderCovert.position.set(side * 0.03, -0.04, -0.04);
    shoulderCovert.rotation.set(0.22, 0, -side * 0.16);
    shoulderCovert.castShadow = true;
    wingPivot.add(shoulderCovert);
    createOutlineMesh(shoulderCovert, 0.022);

    // 4 overlapping secondary covert feathers
    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const secFeather = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.24, 12), featherPlumeMat);
      secFeather.position.set(
        side * (0.06 + sIdx * 0.012),
        -0.08 - sIdx * 0.045,
        -0.04 - sIdx * 0.055
      );
      secFeather.rotation.set(-Math.PI * 0.64 - sIdx * 0.06, 0, -side * (0.18 + sIdx * 0.04));
      secFeather.scale.set(0.52, 1.0, 1.08);
      secFeather.castShadow = true;
      wingPivot.add(secFeather);
    }

    // 5 long swept 3D primary flight feathers with glowing golden tips
    for (let pIdx = 0; pIdx < 5; pIdx++) {
      const t = pIdx / 4;
      const primGeo = createCurvedPlumeGeometry(
        [
          new THREE.Vector3(side * 0.04, -0.06 - t * 0.12, -0.06 - t * 0.08),
          new THREE.Vector3(side * (0.09 + t * 0.04), -0.18 - t * 0.10, -0.22 - t * 0.10),
          new THREE.Vector3(side * (0.06 + t * 0.03), -0.26 - t * 0.06, -0.38 - t * 0.08),
        ],
        0.064 - t * 0.008,
        0.55,
        1.15,
        14,
        10
      );
      const primMesh = new THREE.Mesh(primGeo, pIdx >= 2 ? goldEdgeMat : featherPlumeMat);
      primMesh.castShadow = true;
      wingPivot.add(primMesh);
      createOutlineMesh(primMesh, 0.018);
    }

    if (side === -1) leftWingOrArm = wingPivot;
    else rightWingOrArm = wingPivot;
    holder.add(wingPivot);
  }

  // 8. Sculpted 5-Feather Fanned 3D Tail (CatmullRomCurve3 Plumes)
  tailGroup.position.set(0, 0.46, -0.42);
  const fanAngles = [-0.46, -0.23, 0.0, 0.23, 0.46];
  fanAngles.forEach((ang, idx) => {
    const isCenter = idx === 2;
    const len = isCenter ? 0.52 : idx === 1 || idx === 3 ? 0.45 : 0.38;
    const spreadX = Math.sin(ang) * len * 0.72;
    const liftY = (isCenter ? 0.30 : 0.22) + Math.cos(ang) * 0.08;
    const backZ = -Math.cos(ang) * len;

    const tailPlumeGeo = createCurvedPlumeGeometry(
      [
        new THREE.Vector3(spreadX * 0.15, 0.02, -0.02),
        new THREE.Vector3(spreadX * 0.55, liftY * 0.55, backZ * 0.55),
        new THREE.Vector3(spreadX, liftY, backZ),
      ],
      isCenter ? 0.115 : 0.095,
      1.35,
      0.48,
      16,
      12
    );
    const tailPlume = new THREE.Mesh(tailPlumeGeo, featherPlumeMat);
    tailPlume.castShadow = true;
    tailGroup.add(tailPlume);
    createOutlineMesh(tailPlume, 0.02);

    // Golden-tip accent on each tail rectrix
    const tailTipBead = new THREE.Mesh(
      new THREE.SphereGeometry(isCenter ? 0.055 : 0.045, 10, 10),
      goldEdgeMat
    );
    tailTipBead.scale.set(1.2, 0.7, 1.2);
    tailTipBead.position.set(spreadX, liftY, backZ);
    tailGroup.add(tailTipBead);
  });
  holder.add(tailGroup);

  // 9. Articulated Avian Legs & 4-Toed Taloned Feet (3 forward + 1 rear hallux)
  const feet: THREE.Object3D[] = [];
  let leftFoot: THREE.Object3D = new THREE.Group();
  let rightFoot: THREE.Object3D = new THREE.Group();
  for (const side of [-1, 1]) {
    const foot = new THREE.Group();
    foot.position.set(side * 0.17, 0.05, 0.04);

    // Feathered drumstick cuff at top of leg
    const thighCuff = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.12, 12), orangeSolidMat);
    thighCuff.rotation.x = Math.PI;
    thighCuff.position.y = 0.13;
    foot.add(thighCuff);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.040, 0.15, 12), footMat);
    leg.position.y = 0.065;
    foot.add(leg);
    createOutlineMesh(leg, 0.02);

    for (const toeAngle of [-0.32, 0.0, 0.32]) {
      const toeGroup = new THREE.Group();
      toeGroup.rotation.y = -side * 0.05 + toeAngle;

      const toe = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.095, 6, 10), footMat);
      toe.rotation.x = Math.PI / 2;
      toe.scale.set(1.05, 1.0, 0.82);
      toe.position.set(0, -0.012, 0.058);
      toeGroup.add(toe);

      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.042, 8), clawMat);
      claw.rotation.x = Math.PI * 0.58;
      claw.position.set(0, -0.018, 0.124);
      toeGroup.add(claw);

      foot.add(toeGroup);
    }

    // Rear hallux talon
    const rearToe = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.055, 6, 8), footMat);
    rearToe.rotation.x = -Math.PI / 2;
    rearToe.position.set(0, -0.012, -0.045);
    foot.add(rearToe);

    if (side === -1) leftFoot = foot;
    else rightFoot = foot;
    feet.push(foot);
    group.add(foot);
  }

  return {
    holder,
    leftWingOrArm,
    rightWingOrArm,
    leftFoot,
    rightFoot,
    feet,
    eyeIrisMeshes,
    applyVariantPlumage,
  };
}

/**
 * Builds the 3D sculpted composite model for Flicker, Mossle, or Rustle.
 * Grounded at Y=0 so it sits flush on rooftops, streets, grass, or alleys.
 */
export function createPetModel(
  species: SpeciesId,
  initialEyeColour: EyeColourId = 'dark_brown',
  initialVariant: PetVariant = 'Normal',
  initialEyeColour2?: EyeColourId,
  stage=0
): AnimatedPetRig {
  if(species==='flicker' && stage===0) {
    const rig=goldcrest(initialEyeColour,initialVariant,initialEyeColour2);
    if(rig) return rig;
  }
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  const tailGroup = new THREE.Group();
  const sparkleGroup = new THREE.Group();
  const royalAuraGroup = new THREE.Group();
  const moodIndicatorGroup = new THREE.Group();

  let leftWingOrArm: THREE.Object3D = new THREE.Group();
  let rightWingOrArm: THREE.Object3D = new THREE.Group();
  let leftFoot: THREE.Object3D = new THREE.Group();
  let rightFoot: THREE.Object3D = new THREE.Group();
  let eyeIrisMeshes: THREE.Mesh[] = [];

  // Soft contact shadow disc under the pet
  const shadowGeo = new THREE.CircleGeometry(0.66, 28);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x08060e,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.015;
  group.add(contactShadow);

  let applyVariantPlumage: ((v: PetVariant) => void) | null = null;

  if (species === 'flicker') {
    // =========================================================================
    // FLICKER: Newly Sculpted 3D Articulated Avian Phoenix-Goldcrest Model
    // =========================================================================
    const glowSpriteTex = getRadialGlowTexture();
    const goldEdgeMat = createPixarMaterial('#FFE066', {
      roughness: 0.22,
      emissive: '#FFAF1E',
      emissiveIntensity: 0.68,
      sheen: 0.5,
    });

    // Warm Halo & Floating Sparkle Particles Around Crest, Wings & Tail
    const sparkleLocations = [
      // Around crest
      { x: 0.0, y: 1.08, z: -0.06, r: 0.16, speed: 1.4, size: 0.024 },
      { x: -0.14, y: 1.00, z: -0.04, r: 0.14, speed: 1.7, size: 0.020 },
      { x: 0.14, y: 0.98, z: -0.08, r: 0.16, speed: 1.2, size: 0.022 },
      { x: 0.0, y: 1.14, z: -0.16, r: 0.12, speed: 1.9, size: 0.018 },
      // Around wings
      { x: -0.42, y: 0.48, z: -0.08, r: 0.12, speed: 1.6, size: 0.018 },
      { x: 0.42, y: 0.48, z: -0.08, r: 0.12, speed: 1.6, size: 0.018 },
      // Around tail
      { x: 0.0, y: 0.56, z: -0.56, r: 0.16, speed: 1.3, size: 0.024 },
      { x: -0.16, y: 0.48, z: -0.48, r: 0.14, speed: 1.8, size: 0.018 },
      { x: 0.16, y: 0.50, z: -0.50, r: 0.14, speed: 1.5, size: 0.019 },
    ];
    sparkleLocations.forEach((sp, idx) => {
      const spHolder = new THREE.Group();
      spHolder.position.set(sp.x, sp.y, sp.z);
      spHolder.userData = {
        baseX: sp.x,
        baseY: sp.y,
        baseZ: sp.z,
        orbitRadius: sp.r,
        baseAngle: idx * 1.1,
        speed: sp.speed,
      };

      const coreSphere = new THREE.Mesh(
        new THREE.SphereGeometry(sp.size, 8, 8),
        goldEdgeMat
      );
      spHolder.add(coreSphere);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowSpriteTex,
          color: 0xfff0a8,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.scale.setScalar(sp.size * 5.4);
      spHolder.add(halo);

      sparkleGroup.add(spHolder);
    });
    group.add(sparkleGroup);

    const sculptedFlicker = buildProceduralFlicker(
      bodyGroup,
      headGroup,
      tailGroup,
      group,
      initialEyeColour,
      initialVariant,
      initialEyeColour2
    );
    leftWingOrArm = sculptedFlicker.leftWingOrArm;
    rightWingOrArm = sculptedFlicker.rightWingOrArm;
    leftFoot = sculptedFlicker.leftFoot;
    rightFoot = sculptedFlicker.rightFoot;
    eyeIrisMeshes = sculptedFlicker.eyeIrisMeshes;
    applyVariantPlumage = sculptedFlicker.applyVariantPlumage;
  } else if (species === 'mossle') {
    // =========================================================================
    // MOSSLE: 3D Sculpted Botanical Park Fox-Cat
    // =========================================================================
    const mossBodyTex = getMossleBodyTexture();
    const mossMat = createPixarMaterial('#FFFFFF', {
      map: mossBodyTex,
      roughness: 0.56,
      sheen: 0.52,
      rimColor: 0xd9f99d,
      rimStrength: 0.5,
    });
    const mossSolidMat = createPixarMaterial('#789A52', {
      roughness: 0.56,
      sheen: 0.48,
      rimColor: 0xd9f99d,
      rimStrength: 0.48,
    });
    const creamMat = createPixarMaterial('#F7F1E1', { roughness: 0.54, sheen: 0.45 });
    const darkLeafMat = createPixarMaterial('#3F6228', {
      roughness: 0.42,
      rimColor: 0xbef264,
      rimStrength: 0.52,
    });
    const dryLeafMat = createPixarMaterial('#CA9A3E', {
      roughness: 0.42,
      emissive: '#92400E',
      emissiveIntensity: 0.15,
    });
    const blossomMat = createPixarMaterial('#FDE047', {
      emissive: '#F59E0B',
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    const noseMat = createPixarMaterial('#523A2B', { roughness: 0.35 });
    const pawPadMat = createPixarMaterial('#B68F7C', { roughness: 0.48 });

    applyVariantPlumage = (v: PetVariant) => {
      if (v === 'Royal') {
        mossSolidMat.color.set('#A7F3D0');
        mossSolidMat.emissive.set('#10B981');
        mossSolidMat.emissiveIntensity = 0.28;
        darkLeafMat.color.set('#FDE68A');
        darkLeafMat.emissive.set('#D97706');
        darkLeafMat.emissiveIntensity = 0.35;
      } else {
        mossSolidMat.color.set('#789A52');
        mossSolidMat.emissive.set('#000000');
        mossSolidMat.emissiveIntensity = 0;
        darkLeafMat.color.set('#3F6228');
        darkLeafMat.emissive.set('#000000');
        darkLeafMat.emissiveIntensity = 0;
      }
    };

    // 1. Sculpted 3D Pear-Shaped Seated Fox-Cat Body (LatheGeometry)
    const mossLathePts: THREE.Vector2[] = [
      new THREE.Vector2(0.001, 0.06),
      new THREE.Vector2(0.36, 0.09),
      new THREE.Vector2(0.55, 0.22),
      new THREE.Vector2(0.59, 0.42),
      new THREE.Vector2(0.54, 0.62),
      new THREE.Vector2(0.44, 0.78),
      new THREE.Vector2(0.28, 0.88),
      new THREE.Vector2(0.001, 0.92),
    ];
    const mossTorsoGeo = new THREE.LatheGeometry(mossLathePts, 30);
    mossTorsoGeo.rotateY(Math.PI * 0.5);
    const torso = new THREE.Mesh(mossTorsoGeo, mossMat);
    torso.scale.set(1.04, 1.0, 1.10);
    torso.position.set(0, 0.02, -0.04);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyGroup.add(torso);
    createOutlineMesh(torso, 0.036);

    // Sculpted 3D Botanical Leaf Saddle / Mantle on Mossle's Back
    for (const side of [-1, 1]) {
      for (let lIdx = 0; lIdx < 2; lIdx++) {
        const backLeafGeo = createCurvedPlumeGeometry(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(side * 0.16, -0.04, -0.06),
            new THREE.Vector3(side * 0.30, -0.12, -0.14),
          ],
          0.11 - lIdx * 0.02,
          1.45,
          0.36,
          12,
          10
        );
        const backLeaf = new THREE.Mesh(backLeafGeo, darkLeafMat);
        backLeaf.position.set(side * 0.14, 0.68 - lIdx * 0.14, -0.16 - lIdx * 0.12);
        backLeaf.castShadow = true;
        bodyGroup.add(backLeaf);
        createOutlineMesh(backLeaf, 0.022);
      }
    }

    // 2. Fluffy Cream Chest Mane with 5 Sculpted Fur Tufts
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 20), creamMat);
    chest.scale.set(0.86, 0.88, 0.76);
    chest.position.set(0, 0.52, 0.24);
    bodyGroup.add(chest);

    for (let i = -2; i <= 2; i++) {
      const furTuft = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 12), creamMat);
      furTuft.rotation.x = Math.PI * 0.86;
      furTuft.rotation.z = i * 0.20;
      furTuft.position.set(i * 0.095, 0.48 - Math.abs(i) * 0.035, 0.52 - Math.abs(i) * 0.04);
      furTuft.castShadow = true;
      bodyGroup.add(furTuft);
    }

    // 3. Sculpted 3D Head with Cheek Ruffs, Cat Muzzle & Crown Dew-Bud
    headGroup.position.set(0, 0.96, 0.14);
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.46, 28, 24), mossSolidMat);
    headMesh.scale.set(1.14, 0.95, 0.98);
    headMesh.castShadow = true;
    headGroup.add(headMesh);
    createOutlineMesh(headMesh, 0.036);

    // Wide cream cheek puffs + sculpted side fur spikes
    for (const side of [-1, 1]) {
      const cheekPuff = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 16), creamMat);
      cheekPuff.scale.set(1.25, 0.78, 0.88);
      cheekPuff.position.set(side * 0.24, -0.11, 0.22);
      headGroup.add(cheekPuff);

      for (let k = 0; k < 2; k++) {
        const cheekTuft = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 10), creamMat);
        cheekTuft.rotation.z = -side * (1.35 + k * 0.22);
        cheekTuft.position.set(side * 0.45, -0.08 - k * 0.07, 0.16 - k * 0.03);
        headGroup.add(cheekTuft);
      }

      // Cream oval eyebrow spots
      const browSpot = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), creamMat);
      browSpot.scale.set(1.38, 0.78, 0.62);
      browSpot.position.set(side * 0.16, 0.17, 0.38);
      browSpot.rotation.z = -side * 0.25;
      headGroup.add(browSpot);
    }

    // Plump W-shaped cat mouth pads (:3)
    for (const side of [-1, 1]) {
      const mouthPad = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 12), creamMat);
      mouthPad.scale.set(1.18, 0.80, 0.88);
      mouthPad.position.set(side * 0.066, -0.09, 0.41);
      headGroup.add(mouthPad);
    }

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), noseMat);
    nose.scale.set(1.35, 0.85, 0.9);
    nose.position.set(0, -0.04, 0.47);
    headGroup.add(nose);

    // 4. Sculpted 3D Forehead Leaf Crown + Glowing Golden Dew-Bud Sprout
    for (let l = -1; l <= 1; l++) {
      const leafGeo = createCurvedPlumeGeometry(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(l * 0.06, 0.12, 0.04),
          new THREE.Vector3(l * 0.13, 0.22, -0.02),
        ],
        0.065,
        1.35,
        0.38,
        12,
        10
      );
      const leaf = new THREE.Mesh(leafGeo, darkLeafMat);
      leaf.position.set(l * 0.04, 0.24, 0.30);
      leaf.castShadow = true;
      headGroup.add(leaf);
      createOutlineMesh(leaf, 0.02);
    }
    const crownBud = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 1), blossomMat);
    crownBud.scale.set(0.85, 1.35, 0.85);
    crownBud.position.set(0, 0.44, 0.22);
    headGroup.add(crownBud);

    const fallenLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), dryLeafMat);
    fallenLeaf.scale.set(1.45, 0.26, 0.88);
    fallenLeaf.position.set(0.16, 0.34, 0.26);
    fallenLeaf.rotation.set(0.3, 0.4, -0.35);
    headGroup.add(fallenLeaf);

    // 5. Sculpted Floppy Fox-Cat Ears with Fluffy Cream Inner Tuft
    for (const side of [-1, 1]) {
      const earGroup = new THREE.Group();
      earGroup.position.set(side * 0.32, 0.28, 0.04);
      earGroup.rotation.set(0.22, side * 0.15, -side * 0.82);

      const earMain = new THREE.Mesh(new THREE.SphereGeometry(0.19, 18, 16), mossSolidMat);
      earMain.scale.set(0.88, 1.58, 0.44);
      earMain.position.y = 0.14;
      earMain.castShadow = true;
      earGroup.add(earMain);
      createOutlineMesh(earMain, 0.036);

      const earInnerTuft = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.18, 10), creamMat);
      earInnerTuft.position.set(0, 0.10, 0.06);
      earInnerTuft.scale.set(0.9, 1.0, 0.45);
      earGroup.add(earInnerTuft);

      headGroup.add(earGroup);
    }

    // 6. Big Sleepy Glossy 3D Eyes with Heavy Upper Eyelids
    const eyes = createGlossyEyePair(0.19, -0.01, 0.35, 0.112, initialEyeColour, true, '#789A52');
    headGroup.add(eyes.eyeGroup);
    eyeIrisMeshes = eyes.irisMeshes;
    bodyGroup.add(headGroup);

    // 7. Huge Sculpted 3D Bushy Tail (Curved Plume + Jagged Cream Tip + Leaf Accents)
    tailGroup.position.set(0.10, 0.36, -0.50);
    const tailBaseGeo = createCurvedPlumeGeometry(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.06, 0.32, -0.22),
        new THREE.Vector3(0.12, 0.72, -0.30),
      ],
      0.34,
      1.05,
      0.95,
      18,
      16
    );
    const tailBase = new THREE.Mesh(tailBaseGeo, mossSolidMat);
    tailBase.castShadow = true;
    tailGroup.add(tailBase);
    createOutlineMesh(tailBase, 0.032);

    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.62, 18), creamMat);
    tailTip.scale.set(0.95, 1.0, 0.88);
    tailTip.position.set(0.14, 0.88, -0.28);
    tailTip.rotation.set(-0.18, 0, -0.14);
    tailGroup.add(tailTip);
    createOutlineMesh(tailTip, 0.032);
    bodyGroup.add(tailGroup);

    // 8. Seated Front Legs & Hind Paws with Sculpted 3D Toe Beans
    for (const side of [-1, 1]) {
      const frontLegGroup = new THREE.Group();
      frontLegGroup.position.set(side * 0.19, 0.22, 0.32);

      const frontLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.118, 0.28, 10, 14), mossSolidMat);
      frontLeg.rotation.x = -0.12;
      frontLeg.castShadow = true;
      frontLegGroup.add(frontLeg);
      createOutlineMesh(frontLeg, 0.036);

      const frontPaw = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), creamMat);
      frontPaw.scale.set(1.05, 0.68, 1.18);
      frontPaw.position.set(0, -0.14, 0.05);
      frontLegGroup.add(frontPaw);
      createOutlineMesh(frontPaw, 0.03);

      if (side === -1) leftWingOrArm = frontLegGroup;
      else rightWingOrArm = frontLegGroup;
      group.add(frontLegGroup);

      const backPawGroup = new THREE.Group();
      backPawGroup.position.set(side * 0.38, 0.12, 0.14);
      const backPaw = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 14), mossSolidMat);
      backPaw.scale.set(0.95, 0.78, 1.15);
      backPawGroup.add(backPaw);
      createOutlineMesh(backPaw, 0.036);

      const mainPad = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), pawPadMat);
      mainPad.scale.set(1.1, 0.7, 0.5);
      mainPad.position.set(0, -0.02, 0.15);
      backPawGroup.add(mainPad);

      for (let b = -1; b <= 1; b++) {
        const toeBean = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), pawPadMat);
        toeBean.position.set(b * 0.042, 0.025, 0.16);
        backPawGroup.add(toeBean);
      }

      if (side === -1) leftFoot = backPawGroup;
      else rightFoot = backPawGroup;
      group.add(backPawGroup);
    }

    // Sleepy floating dew/spore orbs
    const dewMat = createPixarMaterial('#A7F3D0', {
      emissive: '#4ADE80',
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });
    for (let s = 0; s < 5; s++) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.032 + s * 0.005, 10, 10), dewMat);
      const angle = (s / 5) * Math.PI * 2;
      orb.position.set(Math.cos(angle) * 0.5, 1.1 + s * 0.12, Math.sin(angle) * 0.5);
      orb.userData = {
        baseX: orb.position.x,
        baseY: orb.position.y,
        baseZ: orb.position.z,
        orbitRadius: 0.12,
        baseAngle: angle,
        speed: 0.85,
      };
      sparkleGroup.add(orb);
    }
    group.add(sparkleGroup);
  } else {
    // =========================================================================
    // RUSTLE: 3D Sculpted Alley Raccoon Bandit
    // =========================================================================
    const rustleTex = getRustleBodyTexture();
    const furMat = createPixarMaterial('#FFFFFF', {
      map: rustleTex,
      roughness: 0.52,
      sheen: 0.44,
      rimColor: 0xfde68a,
      rimStrength: 0.48,
    });
    const furSolidMat = createPixarMaterial('#857770', {
      roughness: 0.54,
      sheen: 0.42,
      rimColor: 0xfde68a,
      rimStrength: 0.46,
    });
    const creamMat = createPixarMaterial('#F2EAE0', { roughness: 0.5, sheen: 0.38 });
    const maskMat = createPixarMaterial('#332724', { roughness: 0.58 });
    const capRedMat = createToonMaterial('#C2410C', {
      emissive: '#7C2D12',
      emissiveIntensity: 0.2,
    });
    const capGoldMat = createToonMaterial('#F59E0B', {
      emissive: '#D97706',
      emissiveIntensity: 0.38,
    });

    applyVariantPlumage = (v: PetVariant) => {
      if (v === 'Royal') {
        furSolidMat.color.set('#E2E8F0');
        furSolidMat.emissive.set('#F59E0B');
        furSolidMat.emissiveIntensity = 0.25;
        maskMat.color.set('#475569');
      } else {
        furSolidMat.color.set('#857770');
        furSolidMat.emissive.set('#000000');
        furSolidMat.emissiveIntensity = 0;
        maskMat.color.set('#332724');
      }
    };

    // 1. Sculpted 3D Agile Bandit Torso (LatheGeometry)
    const rustleLathePts: THREE.Vector2[] = [
      new THREE.Vector2(0.001, 0.08),
      new THREE.Vector2(0.28, 0.12),
      new THREE.Vector2(0.41, 0.26),
      new THREE.Vector2(0.42, 0.46),
      new THREE.Vector2(0.37, 0.68),
      new THREE.Vector2(0.29, 0.86),
      new THREE.Vector2(0.001, 0.96),
    ];
    const rustleTorsoGeo = new THREE.LatheGeometry(rustleLathePts, 28);
    rustleTorsoGeo.rotateY(Math.PI * 0.5);
    const torso = new THREE.Mesh(rustleTorsoGeo, furMat);
    torso.scale.set(0.98, 1.04, 0.94);
    torso.position.set(0, 0.02, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyGroup.add(torso);
    createOutlineMesh(torso, 0.036);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.34, 22, 18), creamMat);
    belly.scale.set(0.88, 1.14, 0.70);
    belly.position.set(0, 0.50, 0.16);
    bodyGroup.add(belly);

    // Fluffy chest V-tuft
    const chestTuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 12), creamMat);
    chestTuft.rotation.x = Math.PI * 0.85;
    chestTuft.position.set(0, 0.68, 0.34);
    bodyGroup.add(chestTuft);

    // 2. Sculpted 3D Head with Bandit Mask Relief, Pointed Cheek Tufts & Whiskers
    headGroup.position.set(0, 1.04, 0.05);
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.41, 28, 24), furSolidMat);
    headMesh.scale.set(1.16, 0.94, 0.96);
    headMesh.castShadow = true;
    headGroup.add(headMesh);
    createOutlineMesh(headMesh, 0.036);

    // Pointed 3D cheek fur tufts on left & right (3 layered blades per side)
    for (const side of [-1, 1]) {
      for (let t = 0; t < 3; t++) {
        const cheekTuft = new THREE.Mesh(
          new THREE.ConeGeometry(0.105 - t * 0.012, 0.25 - t * 0.02, 10),
          t === 1 ? creamMat : furSolidMat
        );
        cheekTuft.rotation.z = -side * (1.22 + t * 0.18);
        cheekTuft.position.set(side * 0.44, -0.02 - t * 0.06, 0.06 + t * 0.03);
        cheekTuft.castShadow = true;
        headGroup.add(cheekTuft);
      }
    }

    // Dark bandit mask across eyes with sculpted outer flare
    for (const side of [-1, 1]) {
      const maskPatch = new THREE.Mesh(new THREE.SphereGeometry(0.225, 18, 16), maskMat);
      maskPatch.scale.set(1.30, 0.80, 0.74);
      maskPatch.position.set(side * 0.17, 0.01, 0.22);
      maskPatch.rotation.z = -side * 0.15;
      headGroup.add(maskPatch);
    }

    // Sculpted tapered cream snout & wet black nose
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.20, 18, 16), creamMat);
    snout.scale.set(1.18, 0.76, 1.02);
    snout.position.set(0, -0.09, 0.31);
    headGroup.add(snout);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.050, 12, 12), maskMat);
    nose.scale.set(1.25, 0.9, 0.95);
    nose.position.set(0, -0.04, 0.48);
    headGroup.add(nose);

    // Cream eyebrow arches & sculpted 3D notched bandit ears
    for (const side of [-1, 1]) {
      const brow = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 10), creamMat);
      brow.scale.set(1.58, 0.56, 0.64);
      brow.position.set(side * 0.17, 0.15, 0.32);
      brow.rotation.z = -side * 0.24;
      headGroup.add(brow);

      const ear = new THREE.Group();
      ear.position.set(side * 0.31, 0.29, -0.02);
      ear.rotation.z = -side * 0.38;
      const earOuter = new THREE.Mesh(new THREE.ConeGeometry(0.165, 0.34, 14), furSolidMat);
      earOuter.scale.set(1, 1, 0.55);
      earOuter.castShadow = true;
      ear.add(earOuter);
      createOutlineMesh(earOuter, 0.036);

      const earRim = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.26, 12), creamMat);
      earRim.position.set(0, -0.01, 0.025);
      earRim.scale.set(1, 1, 0.5);
      ear.add(earRim);

      const earInner = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.21, 10), maskMat);
      earInner.position.set(0, -0.02, 0.045);
      ear.add(earInner);
      headGroup.add(ear);
    }

    // 3. Big Glossy 3D Elemental Eyes
    const eyes = createGlossyEyePair(0.17, 0.02, 0.33, 0.11, initialEyeColour, false);
    headGroup.add(eyes.eyeGroup);
    eyeIrisMeshes = eyes.irisMeshes;
    bodyGroup.add(headGroup);

    // 4. Sculpted Front Paws with Fingers Clutching a Gleaming 3D Crimped Bottle-Cap Treasure
    const armsGroup = new THREE.Group();
    armsGroup.position.set(0, 0.60, 0.28);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.22, 8, 12), furSolidMat);
      arm.position.set(side * 0.16, 0.02, -0.04);
      arm.rotation.set(0.85, -side * 0.48, 0);
      arm.castShadow = true;
      armsGroup.add(arm);
      createOutlineMesh(arm, 0.036);

      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.064, 12, 10), maskMat);
      paw.position.set(side * 0.09, -0.02, 0.07);
      armsGroup.add(paw);
    }
    const bottleCap = new THREE.Group();
    bottleCap.position.set(0, -0.02, 0.085);
    bottleCap.rotation.x = 0.25;
    bottleCap.rotation.y = 0.2;
    const capDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.138, 0.042, 24), capRedMat);
    capDisc.rotation.x = Math.PI / 2;
    bottleCap.add(capDisc);
    const capRim = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.022, 12, 20), capGoldMat);
    bottleCap.add(capRim);
    armsGroup.add(bottleCap);

    leftWingOrArm = armsGroup;
    bodyGroup.add(armsGroup);

    // 5. Lush 7-Segment Ringed 3D Raccoon Tail
    tailGroup.position.set(0.10, 0.28, -0.34);
    for (let seg = 0; seg < 7; seg++) {
      const segMat = seg % 2 === 0 ? maskMat : furSolidMat;
      const radius = 0.17 + Math.sin((seg / 6) * Math.PI) * 0.12;
      const band = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 16), segMat);
      band.scale.set(0.98, 0.84, 1.06);
      band.position.set(seg * 0.026, seg * 0.12, -seg * 0.095);
      band.castShadow = true;
      tailGroup.add(band);
      createOutlineMesh(band, 0.03);
    }
    bodyGroup.add(tailGroup);

    // 6. Dark Nimble Feet Grounded at Y=0
    for (const side of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.076, 0.155, 8, 12), maskMat);
      foot.rotation.x = Math.PI / 2;
      foot.position.set(side * 0.18, 0.07, 0.05);
      foot.castShadow = true;
      if (side === -1) leftFoot = foot;
      else rightFoot = foot;
      group.add(foot);
      createOutlineMesh(foot, 0.04);
    }
  }

  // Royal Variant golden shimmer halo (hidden when Normal, revealed when Royal)
  const royalRingGeo = new THREE.TorusGeometry(0.65, 0.025, 12, 36);
  royalRingGeo.rotateX(Math.PI / 2);
  const royalMat = new THREE.MeshBasicMaterial({
    color: 0xffdf6b,
    transparent: true,
    opacity: 0.85,
  });
  const royalRing = new THREE.Mesh(royalRingGeo, royalMat);
  royalRing.position.y = 0.12;
  royalAuraGroup.add(royalRing);

  const mantle=royalFlourish(royalAuraGroup,initialEyeColour,initialEyeColour2);
  royalAuraGroup.visible = initialVariant === 'Royal';
  group.add(royalAuraGroup);

  // World-space mood cue above pet (subtle floating ring / alert gem)
  moodIndicatorGroup.position.set(0, 1.72, 0);
  const moodGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.085, 0),
    new THREE.MeshBasicMaterial({ color: 0xfcd34d })
  );
  moodIndicatorGroup.add(moodGem);
  group.add(moodIndicatorGroup);

  group.add(bodyGroup);

  const setEyeColour = (eyeColour: EyeColourId, eyeColour2?: EyeColourId) => {
    mantle.colour(eyeColour,eyeColour2);
    const elId1 = EYE_TO_ELEMENT[eyeColour] || 'Dust';
    const elCfg1 = ELEMENTS_BY_ID[elId1];
    const elId2 = eyeColour2 ? (EYE_TO_ELEMENT[eyeColour2] || 'Dust') : elId1;
    const elCfg2 = ELEMENTS_BY_ID[elId2];

    if (eyeIrisMeshes.length >= 2) {
      // Left eye (index 0)
      const mat0 = eyeIrisMeshes[0].material as THREE.MeshPhysicalMaterial;
      mat0.color.set(elCfg1.eyeHex);
      mat0.emissive.set(elCfg1.eyeIrisHex);
      mat0.emissiveIntensity = eyeColour === 'dark_brown' ? 0.14 : 0.42;

      // Right eye (index 1)
      const mat1 = eyeIrisMeshes[1].material as THREE.MeshPhysicalMaterial;
      mat1.color.set(elCfg2.eyeHex);
      mat1.emissive.set(elCfg2.eyeIrisHex);
      mat1.emissiveIntensity = (eyeColour2 ?? eyeColour) === 'dark_brown' ? 0.14 : 0.42;
    } else {
      for (const mesh of eyeIrisMeshes) {
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        mat.color.set(elCfg1.eyeHex);
        mat.emissive.set(elCfg1.eyeIrisHex);
        mat.emissiveIntensity = eyeColour === 'dark_brown' ? 0.14 : 0.42;
      }
    }
  };

  if (initialEyeColour2) {
    setEyeColour(initialEyeColour, initialEyeColour2);
  }

  const setVariant = (variant: PetVariant) => {
    royalAuraGroup.visible = variant === 'Royal';
    if (applyVariantPlumage) {
      applyVariantPlumage(variant);
    }
  };

  // Initialize variant appearance: Normal strictly gets standard plumage; Royal strictly gets royal styling
  setVariant(initialVariant);

  const setMoodState = (_mood: 'calm' | 'sleeping' | 'wary' | 'caught') => {
    // Overhead 2D-projected '?' / '!' badge + startle bar now handles clear visual state above the pet's head
    moodIndicatorGroup.visible = false;
  };

  const updateAnimation = (
    elapsed: number,
    speed: number,
    isStartled: boolean,
    startleProgress: number = 0
  ) => {
    const isMoving = speed > 0.15;
    const freq = isMoving ? (species === 'rustle' ? 14 : 10) : 2.4;
    const clampedWariness = THREE.MathUtils.clamp(startleProgress, 0, 1);

    if (isMoving) {
      // Run / hop animation
      const bounce = Math.abs(Math.sin(elapsed * freq)) * 0.14;
      bodyGroup.position.x = 0;
      bodyGroup.position.y = bounce;
      bodyGroup.rotation.z = Math.sin(elapsed * freq * 0.5) * 0.08;
      bodyGroup.rotation.x = 0.12;
      headGroup.position.y = 0.90;
      headGroup.rotation.x = 0;

      leftFoot.position.z = 0.05 + Math.sin(elapsed * freq) * 0.14;
      rightFoot.position.z = 0.05 - Math.sin(elapsed * freq) * 0.14;

      if (species === 'flicker') {
        leftWingOrArm.rotation.z = 0.32 + Math.sin(elapsed * 18) * 0.32;
        rightWingOrArm.rotation.z = -0.32 - Math.sin(elapsed * 18) * 0.32;
      }
    } else {
      // Dampen relaxed breathing as pet becomes wary/alert
      const calmFactor = Math.max(0, 1 - clampedWariness * 1.35);
      const breath = Math.sin(elapsed * freq) * 0.028 * calmFactor;

      // Subtle nervous tremor when wariness is high (>= 65%)
      const tremorStrength =
        clampedWariness >= 0.65 ? ((clampedWariness - 0.65) / 0.35) * 0.018 : 0;
      const tremorX = tremorStrength > 0 ? Math.sin(elapsed * 38) * tremorStrength : 0;

      // Perk body and head upright as wariness increases
      bodyGroup.position.x = tremorX;
      bodyGroup.position.y = breath + clampedWariness * 0.035;
      bodyGroup.rotation.z = Math.sin(elapsed * 1.2) * 0.02 * calmFactor;
      bodyGroup.rotation.x = -clampedWariness * 0.06;

      headGroup.position.y = 0.90 + clampedWariness * 0.045;
      headGroup.rotation.x = -clampedWariness * 0.1;
      headGroup.rotation.y = isStartled
        ? Math.sin(elapsed * 12) * 0.25
        : clampedWariness >= 0.2
        ? Math.sin(elapsed * 6.5) * 0.06 * clampedWariness
        : Math.sin(elapsed * 1.1) * 0.12;
      headGroup.rotation.z =
        clampedWariness >= 0.2
          ? 0.08 * Math.min(1, clampedWariness * 1.5)
          : Math.cos(elapsed * 1.4) * 0.045;

      if (species === 'flicker') {
        // Flare wings slightly at attention when wary
        const alertWing = clampedWariness * 0.18;
        leftWingOrArm.rotation.z =
          alertWing + Math.sin(elapsed * (2.8 + clampedWariness * 8)) * (0.045 + clampedWariness * 0.04);
        rightWingOrArm.rotation.z =
          -alertWing - Math.sin(elapsed * (2.8 + clampedWariness * 8)) * (0.045 + clampedWariness * 0.04);
      } else if (species === 'rustle') {
        leftWingOrArm.position.y = 0.60 + Math.sin(elapsed * 4.5) * 0.025 * calmFactor;
      }
    }

    tailGroup.rotation.y = Math.sin(elapsed * (isMoving ? 10 : 2.6)) * 0.14;

    // Gentle floating sparkle drift around crest & tail
    sparkleGroup.children.forEach((child) => {
      const u = child.userData as {
        baseX: number;
        baseY: number;
        baseZ: number;
        orbitRadius: number;
        baseAngle: number;
        speed: number;
      };
      if (u && typeof u.baseAngle === 'number') {
        const a = u.baseAngle + elapsed * u.speed;
        child.position.x = u.baseX + Math.cos(a) * u.orbitRadius * 0.35;
        child.position.z = u.baseZ + Math.sin(a) * u.orbitRadius * 0.35;
        child.position.y = u.baseY + Math.sin(elapsed * 2.6 + u.baseAngle) * 0.045;
      }
    });

    if (royalAuraGroup.visible) {
      mantle.step(elapsed);
    }

    moodIndicatorGroup.position.y = 1.72 + Math.sin(elapsed * 3.2) * 0.06;
    moodIndicatorGroup.rotation.y = elapsed * 1.8;
  };

  return {
    group,
    bodyGroup,
    headGroup,
    leftWingOrArm,
    rightWingOrArm,
    tailGroup,
    leftFoot,
    rightFoot,
    eyeIrisMeshes,
    sparkleGroup,
    royalAuraGroup,
    moodIndicatorGroup,
    species,
    setEyeColour,
    setVariant,
    setMoodState,
    updateAnimation,
  };
}

/**
 * Creates the 3D Sculpted Fantasy RPG Player Character:
 * A properly proportioned anime-style adventurer youth (~1.72m tall)
 * with sculpted fantasy explorer coat, shoulder pauldrons, cross-body leather baldric,
 * brass buckles, rucksack with glowing amber lantern, forearm bracers, cuffed explorer boots,
 * and an ornate glowing Resonance Ring gauntlet on the right wrist.
 */
export function createPlayerModel(): PlayerRig {
  const rig=scout(); if(rig) return rig;
  const group = new THREE.Group();
  const torso = new THREE.Group();
  const head = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();

  // Dark ink outline material for crisp 3D anime RPG line-art
  const inkOutlineMat = getOutlineMaterial(0x161210);

  // High-contrast fantasy RPG materials with Fresnel rim highlights
  const skinMat = enhanceAnimeToonMaterial(
    createToonMaterial('#F7CFA8', { roughness: 0.52, bumpScale: 0.004 }),
    0xffe2c4,
    0.42
  );
  const hairMat = enhanceAnimeToonMaterial(
    createToonMaterial('#221914', { roughness: 0.55 }),
    0x9c7254,
    0.38
  );
  // Fantasy Explorer Coat: deep midnight-slate navy with warm sunlit rim
  const jacketMat = enhanceAnimeToonMaterial(
    createToonMaterial('#247e78', { roughness: 0.42 }),
    0x93b4db,
    0.44
  );
  const pauldronMat = enhanceAnimeToonMaterial(
    createToonMaterial('#296368', { roughness: 0.36 }),
    0xbad4f5,
    0.48
  );
  const trimMat = enhanceAnimeToonMaterial(
    createToonMaterial('#e2e8f0', { roughness: 0.35 }),
    0xffffff,
    0.35
  );
  const brassMat = enhanceAnimeToonMaterial(
    createToonMaterial('#eab308', { roughness: 0.28, emissive: '#b45309', emissiveIntensity: 0.28 }),
    0xfef08a,
    0.55
  );
  const shirtMat = enhanceAnimeToonMaterial(
    createToonMaterial('#f5efe2', { roughness: 0.5 }),
    0xfff7eb,
    0.32
  );
  const pantsMat = enhanceAnimeToonMaterial(
    createToonMaterial('#384960', { roughness: 0.55 }),
    0x7e92b0,
    0.36
  );
  const shoeMat = enhanceAnimeToonMaterial(
    createToonMaterial('#28221e', { roughness: 0.44 }),
    0xa89078,
    0.35
  );
  const soleMat = enhanceAnimeToonMaterial(
    createToonMaterial('#eaeef4', { roughness: 0.38 }),
    0xffffff,
    0.28
  );
  const gumSoleMat = enhanceAnimeToonMaterial(
    createToonMaterial('#b88758', { roughness: 0.42 }),
    0xf5d0a6,
    0.32
  );
  const capMat = enhanceAnimeToonMaterial(
    createToonMaterial('#c45a32', { roughness: 0.42 }),
    0x93b4db,
    0.4
  );
  const packMat = enhanceAnimeToonMaterial(
    createToonMaterial('#b35629', { roughness: 0.5 }),
    0xc7ae8c,
    0.38
  );
  const packBedrollMat = enhanceAnimeToonMaterial(
    createToonMaterial('#edb747', { roughness: 0.48 }),
    0xb0d18a,
    0.4
  );
  const strapMat = enhanceAnimeToonMaterial(
    createToonMaterial('#673f2b', { roughness: 0.46 }),
    0x8c6d53,
    0.34
  );
  const lanternGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffedd5,
  });
  const lanternGlassMat = createToonMaterial('#fbbf24', {
    emissive: '#f59e0b',
    emissiveIntensity: 0.95,
  });
  // Glowing Resonance Ring on right wrist
  const ringMat = new THREE.MeshToonMaterial({
    color: new THREE.Color('#4ade80'),
    gradientMap: createToonGradientMap(),
    emissive: new THREE.Color('#22c55e'),
    emissiveIntensity: 1.35,
  });

  // Soft painted ground contact shadow
  const shadowGeo = new THREE.CircleGeometry(0.52, 24);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      color: 0x06060a,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  shadowMesh.position.y = 0.032;
  group.add(shadowMesh);

  // 1. Sculpted 3D Torso & Adventurer Coat (~0.52m height, pivots around hips at y = 0.88m)
  torso.position.set(0, 0.88, 0);

  // Sculpted 3D Shoulder Pauldrons with Brass Trim Rims
  for (const s of [-0.215, 0.215]) {
    const sign = Math.sign(s);
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.078, 16, 14), pauldronMat);
    shoulderCap.position.set(s, 0.385, 0);
    shoulderCap.scale.set(1.08, 0.86, 1.02);
    shoulderCap.castShadow = true;
    torso.add(shoulderCap);
    createOutlineMesh(shoulderCap, 0.022, inkOutlineMat);

    const pauldronRim = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.011, 8, 16), brassMat);
    pauldronRim.position.set(s * 1.03, 0.365, 0);
    pauldronRim.rotation.x = Math.PI / 2;
    pauldronRim.rotation.y = sign * 0.28;
    torso.add(pauldronRim);
  }

  // Sculpted Lathe Torso (athletic V-taper chest into waist and flared adventurer coat hem)
  const torsoLathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.172, -0.06), // Flared lower coat skirt hem
    new THREE.Vector2(0.156, 0.01),  // Belt line
    new THREE.Vector2(0.142, 0.10),  // Tapered waist
    new THREE.Vector2(0.162, 0.24),  // Ribcage
    new THREE.Vector2(0.184, 0.38),  // Broad chest
    new THREE.Vector2(0.135, 0.43),  // Collar base
  ];
  const sculptedTorsoGeo = new THREE.LatheGeometry(torsoLathePts, 20);
  const chestMesh = new THREE.Mesh(sculptedTorsoGeo, jacketMat);
  chestMesh.scale.set(1.04, 1.0, 0.88);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  torso.add(chestMesh);
  createOutlineMesh(chestMesh, 0.024, inkOutlineMat);

  // Dark leather adventurer hip belt + brass buckle + side utility pouch
  const beltMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.164, 0.052, 18), strapMat);
  beltMesh.scale.set(1.04, 1.0, 0.90);
  beltMesh.position.y = 0.015;
  torso.add(beltMesh);
  createOutlineMesh(beltMesh, 0.018, inkOutlineMat);

  const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.058, 0.024), brassMat);
  beltBuckle.position.set(0, 0.015, 0.146);
  torso.add(beltBuckle);

  const hipPouch = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.085, 0.055), packMat);
  hipPouch.position.set(-0.165, -0.01, 0.04);
  hipPouch.rotation.z = 0.12;
  hipPouch.castShadow = true;
  torso.add(hipPouch);
  createOutlineMesh(hipPouch, 0.018, inkOutlineMat);

  // Cross-body leather baldric strap across chest with brass emblem clasp
  const baldric = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.42, 0.028), strapMat);
  baldric.position.set(0.01, 0.21, 0.145);
  baldric.rotation.z = 0.56;
  torso.add(baldric);

  const chestClasp = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.016, 12), brassMat);
  chestClasp.rotation.x = Math.PI / 2;
  chestClasp.position.set(-0.03, 0.26, 0.155);
  torso.add(chestClasp);

  // Front coat trim strip
  const zipTrim = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.44, 0.036), trimMat);
  zipTrim.position.set(0, 0.19, 0.142);
  torso.add(zipTrim);

  // High fantasy adventurer collar revealing cream undershirt
  const collarMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.162, 0.105, 16), jacketMat);
  collarMesh.position.set(0, 0.435, 0.01);
  torso.add(collarMesh);
  createOutlineMesh(collarMesh, 0.02, inkOutlineMat);

  const innerShirt = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.116, 0.12, 12), shirtMat);
  innerShirt.position.set(0, 0.435, 0.02);
  torso.add(innerShirt);

  // Sculpted 3D Explorer Rucksack with Top Flap, Straps, Bedroll & Glowing Field Lantern
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.16), packMat);
  backpack.position.set(0, 0.25, -0.17);
  backpack.castShadow = true;
  torso.add(backpack);
  createOutlineMesh(backpack, 0.022, inkOutlineMat);

  const packFlap = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.285, 12), strapMat);
  packFlap.rotation.z = Math.PI / 2;
  packFlap.position.set(0, 0.38, -0.17);
  torso.add(packFlap);

  for (const bx of [-0.075, 0.075]) {
    const packStrap = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.24, 0.02), strapMat);
    packStrap.position.set(bx, 0.26, -0.252);
    torso.add(packStrap);

    const packBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.032, 0.024), brassMat);
    packBuckle.position.set(bx, 0.20, -0.254);
    torso.add(packBuckle);
  }

  // Rolled explorer bedroll strapped to top of rucksack
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.33, 14), packBedrollMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.455, -0.17);
  bedroll.castShadow = true;
  torso.add(bedroll);
  createOutlineMesh(bedroll, 0.02, inkOutlineMat);

  // Warm Glowing Fantasy Field Lantern hanging from right side of rucksack
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(0.165, 0.22, -0.18);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.035, 8), brassMat);
  lanternCap.position.y = 0.038;
  lanternGroup.add(lanternCap);
  const lanternCore = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.055, 8), lanternGlassMat);
  lanternGroup.add(lanternCore);
  const lanternInnerSpark = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), lanternGlowMat);
  lanternGroup.add(lanternInnerSpark);
  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.032, 0.016, 8), brassMat);
  lanternBase.position.y = -0.032;
  lanternGroup.add(lanternBase);
  torso.add(lanternGroup);

  // Shoulder straps over jacket chest
  for (const s of [-0.10, 0.10]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.03), strapMat);
    strap.position.set(s, 0.27, 0.13);
    strap.rotation.x = -0.10;
    torso.add(strap);
  }

  // 2. Neck & Sculpted 3D Head with Expressive Anime Face, Ears & Layered Hair
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.10, 12), skinMat);
  neck.position.set(0, 0.48, 0.01);
  neck.castShadow = true;
  torso.add(neck);

  head.position.set(0, 0.61, 0.01);

  const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 22), skinMat);
  headSphere.scale.set(0.96, 1.05, 0.98);
  headSphere.castShadow = true;
  head.add(headSphere);
  createOutlineMesh(headSphere, 0.024, inkOutlineMat);

  // Tapered anime jaw/chin cone
  const jawMesh = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.10, 12), skinMat);
  jawMesh.position.set(0, -0.09, 0.04);
  jawMesh.rotation.x = Math.PI;
  head.add(jawMesh);

  // Sculpted 3D ears on left & right of head
  for (const s of [-1, 1]) {
    const earMesh = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), skinMat);
    earMesh.scale.set(0.48, 1.15, 0.75);
    earMesh.position.set(s * 0.142, 0.0, 0.01);
    earMesh.rotation.y = -s * 0.25;
    head.add(earMesh);
    createOutlineMesh(earMesh, 0.016, inkOutlineMat);
  }

  // --- Real Anime Facial Features ---
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyePupilMat = new THREE.MeshBasicMaterial({ color: 0x1c2536 });
  const eyeLashMat = new THREE.MeshBasicMaterial({ color: 0x161311 });
  const browMat = new THREE.MeshBasicMaterial({ color: 0x1f1915 });
  const noseMat = new THREE.MeshBasicMaterial({ color: 0xc49b79 });
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x783a2c });
  const eyeHighlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // Large expressive anime eyes (Left & Right)
  for (const s of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(s * 0.052, 0.018, 0.152);

    const sclera = new THREE.Mesh(
      new THREE.SphereGeometry(0.030, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      eyeWhiteMat
    );
    sclera.scale.set(0.85, 1.25, 0.35);
    sclera.rotation.x = Math.PI / 2;
    eyeGroup.add(sclera);

    const iris = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.006, 14), eyePupilMat);
    iris.rotation.x = Math.PI / 2;
    iris.position.set(0, 0.002, 0.012);
    eyeGroup.add(iris);

    const hlMajor = new THREE.Mesh(new THREE.SphereGeometry(0.0068, 8, 8), eyeHighlightMat);
    hlMajor.position.set(-0.006, 0.009, 0.016);
    eyeGroup.add(hlMajor);

    const hlMinor = new THREE.Mesh(new THREE.SphereGeometry(0.0036, 8, 8), eyeHighlightMat);
    hlMinor.position.set(0.006, -0.006, 0.016);
    eyeGroup.add(hlMinor);

    const upperLash = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.007, 0.012), eyeLashMat);
    upperLash.position.set(0, 0.027, 0.011);
    upperLash.rotation.z = -s * 0.08;
    eyeGroup.add(upperLash);

    head.add(eyeGroup);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.006, 0.008), browMat);
    brow.position.set(s * 0.054, 0.058, 0.140);
    brow.rotation.z = -s * 0.14;
    brow.rotation.x = 0.10;
    head.add(brow);
  }

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.020, 4), noseMat);
  nose.position.set(0, -0.012, 0.148);
  nose.rotation.x = 0.35;
  head.add(nose);

  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.005, 0.006), mouthMat);
  mouth.position.set(0, -0.052, 0.138);
  head.add(mouth);

  // --- Sculpted 3D Hair under Cap: Bangs, Sideburn Locks, and Layered Nape Spikes ---
  const frontBangs = [
    { x: -0.075, y: 0.055, z: 0.125, rz: 0.22, s: 0.050 },
    { x: -0.025, y: 0.065, z: 0.135, rz: 0.08, s: 0.055 },
    { x: 0.030, y: 0.062, z: 0.132, rz: -0.18, s: 0.052 },
    { x: 0.080, y: 0.050, z: 0.122, rz: -0.32, s: 0.048 },
  ];
  frontBangs.forEach((bc) => {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(bc.s, bc.s * 2.3, 8), hairMat);
    tuft.position.set(bc.x, bc.y, bc.z);
    tuft.rotation.z = bc.rz;
    tuft.rotation.x = 0.35;
    head.add(tuft);
  });

  for (const s of [-1, 1]) {
    const sideHairUpper = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 8), hairMat);
    sideHairUpper.position.set(s * 0.138, 0.01, 0.05);
    sideHairUpper.rotation.z = -s * 0.35;
    sideHairUpper.rotation.x = 0.15;
    head.add(sideHairUpper);

    const sideHairLower = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 8), hairMat);
    sideHairLower.position.set(s * 0.132, -0.05, 0.02);
    sideHairLower.rotation.z = -s * 0.20;
    head.add(sideHairLower);
  }

  const backHairCoords = [
    { x: -0.085, y: -0.03, z: -0.128, rz: 0.20 },
    { x: -0.042, y: -0.05, z: -0.136, rz: 0.08 },
    { x: 0.00, y: -0.06, z: -0.140, rz: 0.00 },
    { x: 0.042, y: -0.05, z: -0.136, rz: -0.08 },
    { x: 0.085, y: -0.03, z: -0.128, rz: -0.20 },
  ];
  backHairCoords.forEach((bh) => {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.14, 8), hairMat);
    tuft.position.set(bh.x, bh.y, bh.z);
    tuft.rotation.z = bh.rz;
    tuft.rotation.x = -0.34;
    head.add(tuft);
  });

  // Trainer Cap Dome with Golden Crest Emblem
  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    capMat
  );
  capDome.position.set(0, 0.035, -0.01);
  capDome.rotation.x = -0.08;
  head.add(capDome);
  createOutlineMesh(capDome, 0.024, inkOutlineMat);

  const capFrontPanel = new THREE.Mesh(
    new THREE.SphereGeometry(0.158, 14, 10, -0.55, 1.1, 0.1, 0.52),
    trimMat
  );
  capFrontPanel.position.set(0, 0.035, -0.01);
  capFrontPanel.rotation.x = -0.08;
  head.add(capFrontPanel);

  const capBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.012, 12), brassMat);
  capBadge.rotation.x = Math.PI / 2 + 0.12;
  capBadge.position.set(0, 0.09, 0.152);
  head.add(capBadge);

  const capVisor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.165, 0.022, 18, 1, false, -0.85, 1.7),
    capMat
  );
  capVisor.position.set(0, 0.05, 0.09);
  capVisor.rotation.x = 0.20;
  head.add(capVisor);
  createOutlineMesh(capVisor, 0.02, inkOutlineMat);

  torso.add(head);

  // 3. Articulated Arms with Tapered Sleeves, Sculpted Leather Bracers & Hands
  leftArm.position.set(-0.23, 0.38, 0);
  const lUpperSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.052, 0.22, 12), jacketMat);
  lUpperSleeve.position.y = -0.11;
  lUpperSleeve.castShadow = true;
  leftArm.add(lUpperSleeve);
  createOutlineMesh(lUpperSleeve, 0.022, inkOutlineMat);

  const lElbow = new THREE.Mesh(new THREE.SphereGeometry(0.050, 10, 8), jacketMat);
  lElbow.position.y = -0.22;
  leftArm.add(lElbow);

  const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.042, 0.20, 12), jacketMat);
  lForearm.position.y = -0.32;
  lForearm.castShadow = true;
  leftArm.add(lForearm);
  createOutlineMesh(lForearm, 0.02, inkOutlineMat);

  const lBracer = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.046, 0.09, 12), strapMat);
  lBracer.position.y = -0.35;
  leftArm.add(lBracer);

  const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.062, 0.032), skinMat);
  lHand.position.y = -0.44;
  leftArm.add(lHand);
  createOutlineMesh(lHand, 0.016, inkOutlineMat);

  const lThumb = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.026, 0.018), skinMat);
  lThumb.position.set(0.024, -0.43, 0.010);
  leftArm.add(lThumb);

  torso.add(leftArm);

  // Right Arm + Ornate Resonance Ring Gauntlet
  rightArm.position.set(0.23, 0.38, 0);
  const rUpperSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.052, 0.22, 12), jacketMat);
  rUpperSleeve.position.y = -0.11;
  rUpperSleeve.castShadow = true;
  rightArm.add(rUpperSleeve);
  createOutlineMesh(rUpperSleeve, 0.022, inkOutlineMat);

  const rElbow = new THREE.Mesh(new THREE.SphereGeometry(0.050, 10, 8), jacketMat);
  rElbow.position.y = -0.22;
  rightArm.add(rElbow);

  const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.042, 0.20, 12), jacketMat);
  rForearm.position.y = -0.32;
  rForearm.castShadow = true;
  rightArm.add(rForearm);
  createOutlineMesh(rForearm, 0.02, inkOutlineMat);

  const rGauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.047, 0.10, 12), strapMat);
  rGauntlet.position.y = -0.35;
  rightArm.add(rGauntlet);

  const rHand = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.062, 0.032), skinMat);
  rHand.position.y = -0.44;
  rightArm.add(rHand);
  createOutlineMesh(rHand, 0.016, inkOutlineMat);

  const rThumb = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.026, 0.018), skinMat);
  rThumb.position.set(-0.024, -0.43, 0.010);
  rightArm.add(rThumb);

  // Glowing Resonance Ring on right wrist with 4 emerald crystal nodes
  const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.019, 12, 28), ringMat);
  wristRing.position.set(0, -0.38, 0.02);
  wristRing.rotation.x = Math.PI / 2;
  for (let n = 0; n < 4; n++) {
    const ang = (n / 4) * Math.PI * 2;
    const runeNode = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), ringMat);
    runeNode.position.set(Math.cos(ang) * 0.076, Math.sin(ang) * 0.076, 0);
    wristRing.add(runeNode);
  }
  rightArm.add(wristRing);
  torso.add(rightArm);

  group.add(torso);

  // 4. Sculpted Legs with Tapered Thighs, Knee Guards, Cuffed Adventurer Boots & Brass Buckles
  for (const [side, legGroup] of [
    [-1, leftLeg],
    [1, rightLeg],
  ] as const) {
    legGroup.position.set(side * 0.10, 0.88, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.058, 0.42, 12), pantsMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    legGroup.add(thigh);
    createOutlineMesh(thigh, 0.022, inkOutlineMat);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.059, 12, 10), pauldronMat);
    knee.position.y = -0.42;
    legGroup.add(knee);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.047, 0.36, 12), pantsMat);
    calf.position.y = -0.57;
    calf.castShadow = true;
    legGroup.add(calf);
    createOutlineMesh(calf, 0.02, inkOutlineMat);

    // Folded leather adventurer boot cuff + brass buckle
    const bootCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.11, 12), strapMat);
    bootCuff.position.y = -0.71;
    bootCuff.castShadow = true;
    legGroup.add(bootCuff);
    createOutlineMesh(bootCuff, 0.018, inkOutlineMat);

    const bootBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.032, 0.032), brassMat);
    bootBuckle.position.set(side * 0.052, -0.71, 0.015);
    legGroup.add(bootBuckle);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.110, 0.088, 0.22), shoeMat);
    shoe.position.set(0, -0.80, 0.03);
    shoe.castShadow = true;
    legGroup.add(shoe);
    createOutlineMesh(shoe, 0.018, inkOutlineMat);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.053, 12, 10), soleMat);
    toeCap.scale.set(0.95, 0.65, 0.85);
    toeCap.position.set(0, -0.81, 0.12);
    legGroup.add(toeCap);
    createOutlineMesh(toeCap, 0.015, inkOutlineMat);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.120, 0.036, 0.240), gumSoleMat);
    sole.position.set(0, -0.85, 0.03);
    legGroup.add(sole);

    group.add(legGroup);
  }

  // Animation controller
  const updateAnimation = (
    elapsed: number,
    moveSpeed: number,
    isSneaking: boolean,
    throwAnimProgress: number
  ) => {
    const isMoving = moveSpeed > 0.12;
    const freq = isSneaking ? 6.5 : 10.5;
    const stride = isMoving ? (isSneaking ? 0.34 : 0.65) : 0;

    if (isMoving) {
      leftLeg.rotation.x = Math.sin(elapsed * freq) * stride;
      rightLeg.rotation.x = -Math.sin(elapsed * freq) * stride;
      leftArm.rotation.x = -Math.sin(elapsed * freq) * stride * 0.75;
      rightArm.rotation.x = Math.sin(elapsed * freq) * stride * 0.75;

      torso.position.y = (isSneaking ? 0.78 : 0.88) + Math.abs(Math.sin(elapsed * freq)) * 0.05;
      torso.rotation.x = isSneaking ? 0.26 : 0.07;
      torso.rotation.y = Math.sin(elapsed * freq) * 0.05;
    } else {
      leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, 0, 0.15);
      rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0, 0.15);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0, 0.15);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0, 0.15);

      torso.position.y = (isSneaking ? 0.78 : 0.88) + Math.sin(elapsed * 2.2) * 0.015;
      torso.rotation.x = THREE.MathUtils.lerp(torso.rotation.x, isSneaking ? 0.20 : 0, 0.15);
      torso.rotation.y = THREE.MathUtils.lerp(torso.rotation.y, 0, 0.15);
    }

    if (throwAnimProgress > 0) {
      rightArm.rotation.x = -1.85 + Math.sin(throwAnimProgress * Math.PI) * 1.25;
    }
  };

  return {
    group,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    wristRing,
    updateAnimation,
  };
}

