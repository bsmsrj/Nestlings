import * as THREE from 'three';
import { HabitatId, SpeciesId } from '../core/rules';
import { createToonGradientMap, createOutlineMesh, getOutlineMaterial, enhanceAnimeToonMaterial } from './petModels';

// Env-only contour softening: world outlines render at half thickness; Flicker outlines in petModels.ts stay full.
const outlineEnv = (mesh: THREE.Mesh, thickness: number, mat: THREE.Material) => {
  // Flat slabs (roofs, decks, parapet caps): an inverted-hull outline hovers ~1mm over a huge plane
  // and z-fights at grazing angles -> thin black seams. Skip outlines on flat boxes entirely.
  mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox;
  if (bb) {
    const sy = bb.max.y - bb.min.y;
    const smax = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    if (smax > 0 && sy < 0.18 * smax) return mesh;
  }
  return createOutlineMesh(mesh, thickness * 0.55, mat);
};

// Organic silhouette: deterministic low-frequency radial noise breaks the perfect-sphere/box read
// on canopies, shrubs and hedges (painterly topiary look). Colliders unchanged.
const roughen = (geo: THREE.BufferGeometry, amp: number, seed: number): THREE.BufferGeometry => {
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const vv = new THREE.Vector3();
  for (let vi = 0; vi < posAttr.count; vi++) {
    vv.fromBufferAttribute(posAttr, vi);
    const nn = Math.sin(vv.x * 2.1 + seed) * Math.cos(vv.y * 1.7 + seed * 1.3)
      + Math.sin(vv.z * 2.6 + seed * 0.7) * 0.6
      + Math.sin((vv.x + vv.y + vv.z) * 3.7 + seed * 2.1) * 0.4;
    const ss = 1 + nn * amp;
    posAttr.setXYZ(vi, vv.x * ss, vv.y * ss, vv.z * ss);
  }
  posAttr.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
};

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number; // If <= 0.1, walkable ramp/ledge; if > 1.5, solid wall
}

export interface SpawnPoint {
  id: string;
  species: SpeciesId;
  habitat: HabitatId;
  position: THREE.Vector3;
  wanderRadius: number;
  elevationY: number;
}

export interface NestSpotInfo {
  id: string;
  index: number;
  position: THREE.Vector3;
  label: string;
}

export interface GymSpotInfo {
  id: string;
  position: THREE.Vector3;
  label: string;
}

export interface BuiltWorld {
  worldGroup: THREE.Group;
  occlusionFadeMeshes: THREE.Mesh[];
  colliders: BoxCollider[];
  spawnPoints: SpawnPoint[];
  nestSpots: NestSpotInfo[];
  gymSpot: GymSpotInfo;
  getGroundHeightAt: (x: number, z: number) => number;
  getHabitatAt: (x: number, z: number) => HabitatId;
}

/**
 * Builds the Expanded City Block Zone:
 * - Zone 1 (`city`): Warm Dusk City Street, glowing street lamps, building facades, and accessible wooden rooftop ramp to the Sunlit Rooftop Ledge (Y = 2.8m).
 * - Zone 2 (`park`): Lush Park Quarter (East & South) with multi-part stylised trees, bushes, stone path, pond, benches, and lanterns where Mossle dozes.
 * - Zone 3 (`alley`): Brick Alleyways (between buildings) with overhead warm string lights, crates, and shiny bottle caps where Rustle scurries.
 * - Extended natural outdoor perimeter (hedges, stone wall, distant skyline silhouettes) enclosing the new +/-30m playable bounds.
 */
const textureLoader = typeof document !== 'undefined' ? new THREE.TextureLoader() : null;

function loadTexture(path: string): THREE.Texture {
  if (!textureLoader) {
    const dummy = new THREE.Texture();
    dummy.colorSpace = THREE.SRGBColorSpace;
    return dummy;
  }
  const tex = textureLoader.load(path);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

const texWallPlaster = loadTexture('/wall_plaster_v2.png');
const texRoofTerracotta = loadTexture('/7-roof_terracotta_v2.png');
const texGrassSoft = loadTexture('/grass_soft_v2.png');
const texFoliage = loadTexture('/foliage_v2.png');
texFoliage.repeat.set(2, 2);
const texWindowGlow = loadTexture('/window_glow.png');
const texWater = loadTexture('/water_v2.png');
texWater.repeat.set(2, 2);
const texPlazaPaving = loadTexture('/plaza_paving_v2.png');
texPlazaPaving.repeat.set(18, 18);

function applyBoxUVs(
  geometry: THREE.BufferGeometry,
  width: number,
  height: number,
  depth: number,
  scale = 0.5
): THREE.BufferGeometry {
  const uv = geometry.attributes.uv;
  if (!uv) return geometry;
  const arr = uv.array as Float32Array;

  const faceDims = [
    { w: depth, h: height }, // +X
    { w: depth, h: height }, // -X
    { w: width, h: depth },  // +Y
    { w: width, h: depth },  // -Y
    { w: width, h: height }, // +Z
    { w: width, h: height }, // -Z
  ];

  for (let f = 0; f < 6; f++) {
    const offset = f * 8;
    const { w, h } = faceDims[f];
    const uScale = Math.max(1, w * scale);
    const vScale = Math.max(1, h * scale);
    for (let v = 0; v < 4; v++) {
      arr[offset + v * 2] *= uScale;
      arr[offset + v * 2 + 1] *= vScale;
    }
  }
  uv.needsUpdate = true;
  return geometry;
}

export function buildCityBlockWorld(scene: THREE.Scene): BuiltWorld {
  const worldGroup = new THREE.Group();
  // Foliage canopy meshes registered here are faded out by the follow camera in App.tsx
  // whenever they block the line of sight to the player (tree-covering-player fix).
  const occlusionFadeMeshes: THREE.Mesh[] = [];
  const registerOcclusionFade = (mesh: THREE.Mesh, extraPad = 0.25): THREE.Mesh => {
    // Clone the (often shared) foliage material so one canopy can fade without affecting the rest
    mesh.material = (mesh.material as THREE.Material).clone();
    mesh.geometry.computeBoundingSphere();
    const bs = mesh.geometry.boundingSphere;
    const maxScale = Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z);
    mesh.userData.occlusionFade = true;
    mesh.userData.fadeRadius = (bs ? bs.radius : 1) * maxScale + extraPad;
    mesh.userData.fadeVal = 1;
    occlusionFadeMeshes.push(mesh);
    return mesh;
  };
  const colliders: BoxCollider[] = [];

  const gradientMap = createToonGradientMap();
  const buildingOutlineMat = getOutlineMaterial(0x2a1e17);

  // Procedural masonry & timber bump relief texture for high-contrast fantasy RPG 3D surface detail
  let worldBumpTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const bCanvas = document.createElement('canvas');
    bCanvas.width = 256;
    bCanvas.height = 256;
    const bCtx = bCanvas.getContext('2d');
    if (bCtx) {
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, 256, 256);
      // Chiselled stone / masonry courses & grain relief
      for (let row = 0; row < 16; row++) {
        const y = row * 16;
        bCtx.fillStyle = 'rgba(30, 30, 30, 0.38)';
        bCtx.fillRect(0, y, 256, 2);
        bCtx.fillStyle = 'rgba(235, 235, 235, 0.32)';
        bCtx.fillRect(0, y + 2, 256, 2);
        const offset = (row % 2) * 16;
        for (let col = 0; col < 8; col++) {
          const x = (col * 32 + offset) % 256;
          bCtx.fillStyle = 'rgba(35, 35, 35, 0.32)';
          bCtx.fillRect(x, y, 2, 16);
        }
      }
      for (let i = 0; i < 1600; i++) {
        const gx = (i * 73) % 256;
        const gy = (i * 139) % 256;
        bCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)';
        bCtx.fillRect(gx, gy, 3, 2);
      }
    }
    worldBumpTex = new THREE.CanvasTexture(bCanvas);
    worldBumpTex.wrapS = THREE.RepeatWrapping;
    worldBumpTex.wrapT = THREE.RepeatWrapping;
    worldBumpTex.repeat.set(4, 4);
  }

  const matRoad = new THREE.MeshToonMaterial({
    color: 0x353244,
    gradientMap,
    bumpMap: worldBumpTex,
    bumpScale: 0.025,
  });
  const matSidewalk = new THREE.MeshToonMaterial({
    map: texPlazaPaving,
    gradientMap,
    color: 0xfffdf8,
    bumpMap: worldBumpTex,
    bumpScale: 0.022,
  });
  // Saturated earthy green grass with warm golden-hour rim highlight
  const matGrass = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      map: texGrassSoft,
      gradientMap,
      color: 0x76ab3e,
      emissive: new THREE.Color(0x18300c),
      emissiveIntensity: 0.12,
    }),
    0xe2ff9c,
    0.42
  );
  const matAlleyFloor = new THREE.MeshToonMaterial({
    color: 0x5c4f4a,
    gradientMap,
    bumpMap: worldBumpTex,
    bumpScale: 0.03,
  });
  const matBrickWarm = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({ color: 0xc26342, gradientMap, bumpMap: worldBumpTex, bumpScale: 0.038 }),
    0xffd89b,
    0.34
  );
  const matBrickRose = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({ color: 0xcc7056, gradientMap, bumpMap: worldBumpTex, bumpScale: 0.038 }),
    0xffd89b,
    0.34
  );
  const matSandstone = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({ color: 0xebd2af, gradientMap, bumpMap: worldBumpTex, bumpScale: 0.03 }),
    0xffe4b5,
    0.35
  );
  const matSandstoneLight = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({ color: 0xf2dcc4, gradientMap, bumpMap: worldBumpTex, bumpScale: 0.025 }),
    0xffe4b5,
    0.35
  );
  const matRoofLedge = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({ map: texRoofTerracotta, gradientMap, color: 0xffffff, bumpMap: worldBumpTex, bumpScale: 0.035 }),
    0xffe0a8,
    0.36
  );
  const matRoofSlate = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({ color: 0x414959, gradientMap, bumpMap: worldBumpTex, bumpScale: 0.032 }),
    0xc7d8f8,
    0.30
  );
  const matTrimStone = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({ color: 0xe6d6c1, gradientMap, bumpMap: worldBumpTex, bumpScale: 0.028 }),
    0xffe8be,
    0.30
  );
  const matWood = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({ color: 0x915d38, gradientMap, bumpMap: worldBumpTex, bumpScale: 0.03 }),
    0xffd599,
    0.32
  );
  const matAwningRed = enhanceAnimeToonMaterial(new THREE.MeshToonMaterial({ color: 0xc84f2c, gradientMap }), 0xffdfaa, 0.38);
  const matAwningCream = enhanceAnimeToonMaterial(new THREE.MeshToonMaterial({ color: 0xfff5de, gradientMap }), 0xffdfaa, 0.34);
  const matWindowGlow = new THREE.MeshBasicMaterial({ color: 0xffe49e });
  const matLampBulb = new THREE.MeshBasicMaterial({ color: 0xffecaa });
  const matMetal = enhanceAnimeToonMaterial(new THREE.MeshToonMaterial({ color: 0x424d5e, gradientMap }), 0xdbeafe, 0.38);
  const matStone = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({ color: 0xa6b0a3, gradientMap, bumpMap: worldBumpTex, bumpScale: 0.035 }),
    0xffe4b5,
    0.28
  );
  const matWater = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      map: texWater,
      gradientMap,
      color: 0xdbf4ff,
      emissive: new THREE.Color(0x186485),
      emissiveIntensity: 0.36,
    }),
    0xbaf2ff,
    0.64
  );

  // Winding Dirt Path & Visible Ruts
  const matDirtPath = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      color: 0x9a6b40, // Rich warm sienna dirt
      gradientMap,
      bumpMap: worldBumpTex,
      bumpScale: 0.028,
    }),
    0xf5d398,
    0.32
  );
  const matDirtRut = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      color: 0x6e4726, // Darker recessed wagon/foot ruts
      gradientMap,
      bumpMap: worldBumpTex,
      bumpScale: 0.032,
    }),
    0xdeb27e,
    0.26
  );

  // Mossy Rock Materials
  const matGraniteRock = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      color: 0x76746e,
      gradientMap,
      bumpMap: worldBumpTex,
      bumpScale: 0.045,
    }),
    0xdcd8d0,
    0.32
  );
  const matMossCap = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      color: 0x4e702c,
      gradientMap,
      bumpMap: worldBumpTex,
      bumpScale: 0.03,
    }),
    0xa3e635,
    0.44
  );

  // White-water accents along the stream banks
  const matWhiteWater = new THREE.MeshToonMaterial({
    color: 0xffffff,
    gradientMap,
    transparent: true,
    opacity: 0.88,
    emissive: new THREE.Color(0xbfe8ff),
    emissiveIntensity: 0.50,
  });

  // Wildflower petals & grass blade sprigs
  const matFlowerYellow = new THREE.MeshToonMaterial({ color: 0xfacc15, gradientMap });
  const matFlowerLavender = new THREE.MeshToonMaterial({ color: 0xa78bfa, gradientMap });
  const matFlowerWhite = new THREE.MeshToonMaterial({ color: 0xf8fafc, gradientMap });
  const matFlowerCoral = new THREE.MeshToonMaterial({ color: 0xf87171, gradientMap });
  const matGrassBlade = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      color: 0x68a518,
      gradientMap,
      side: THREE.DoubleSide,
    }),
    0xbef264,
    0.40
  );

  // Cel-shaded textured materials with hand-painted maps + anime rim light
  const matWallPlaster = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      map: texWallPlaster,
      gradientMap,
      color: 0xffffff,
      bumpMap: worldBumpTex,
      bumpScale: 0.028,
    }),
    0xffe4b5,
    0.34
  );
  const matRoofTerracotta = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      map: texRoofTerracotta,
      gradientMap,
      color: 0xffffff,
      bumpMap: worldBumpTex,
      bumpScale: 0.038,
    }),
    0xffdca0,
    0.40
  );
  const foliageMat1 = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      map: texFoliage,
      gradientMap,
      color: 0x8cc97b,
      emissive: new THREE.Color(0x1f3d18),
      emissiveIntensity: 0.12,
    }),
    0xe6ff9c,
    0.48
  );
  const foliageMat2 = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      map: texFoliage,
      gradientMap,
      color: 0xa8de90,
      emissive: new THREE.Color(0x284d1e),
      emissiveIntensity: 0.14,
    }),
    0xf2ffad,
    0.52
  );
  const matWindowGlowTexture = new THREE.MeshToonMaterial({
    map: texWindowGlow,
    gradientMap,
    emissiveMap: texWindowGlow,
    emissive: new THREE.Color(0xffe49e),
    emissiveIntensity: 1.55,
    color: 0xffffff,
  });
  const matWindowDarkPlaster = new THREE.MeshToonMaterial({
    map: texWallPlaster,
    gradientMap,
    color: 0x483e39,
  });

  // 1. Extended dusk horizon ground plane (180x180 so no void is ever visible)
  const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), matRoad);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.02;
  outerGround.receiveShadow = true;
  worldGroup.add(outerGround);

  // 2. City Sidewalk Plaza (Expanded to enclose [-30..30] playable area)
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(66, 0.12, 66), matSidewalk);
  plaza.position.set(0, 0.04, 0);
  plaza.receiveShadow = true;
  worldGroup.add(plaza);

  // Street Asphalt Strip running along Z = 8..15 across full width
  const streetRoad = new THREE.Mesh(new THREE.BoxGeometry(66, 0.14, 7.5), matRoad);
  streetRoad.position.set(0, 0.05, 11.5);
  streetRoad.receiveShadow = true;
  worldGroup.add(streetRoad);

  // Crosswalk stripes (original central crossing + west crossing)
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe5e7eb });
  for (let i = -3; i <= 3; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.15, 2.8), stripeMat);
    stripe.position.set(i * 1.4, 0.06, 11.5);
    worldGroup.add(stripe);
  }
  for (let i = -2; i <= 2; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.15, 2.8), stripeMat);
    stripe.position.set(-21.0 + i * 1.4, 0.06, 11.5);
    worldGroup.add(stripe);
  }

  // 3. PARK QUARTER (Original Park Corner: X in [3..21], Z in [-18..6])
  const parkLawnGeo = applyBoxUVs(new THREE.BoxGeometry(19, 0.18, 25), 19, 0.18, 25, 0.35);
  const parkLawn = new THREE.Mesh(parkLawnGeo, matGrass);
  parkLawn.position.set(11.5, 0.08, -5.5);
  parkLawn.receiveShadow = true;
  worldGroup.add(parkLawn);

  // Extended East Park Lawn (X in [20..30], Z in [-18..7])
  const parkLawnEastGeo = applyBoxUVs(new THREE.BoxGeometry(10, 0.18, 25), 10, 0.18, 25, 0.35);
  const parkLawnEast = new THREE.Mesh(parkLawnEastGeo, matGrass);
  parkLawnEast.position.set(25.0, 0.08, -5.5);
  parkLawnEast.receiveShadow = true;
  worldGroup.add(parkLawnEast);

  // Extended South Meadow Lawn (X in [4..30], Z in [12.5..26.5])
  const parkLawnSouthGeo = applyBoxUVs(new THREE.BoxGeometry(26, 0.18, 14), 26, 0.18, 14, 0.35);
  const parkLawnSouth = new THREE.Mesh(parkLawnSouthGeo, matGrass);
  parkLawnSouth.position.set(17.0, 0.08, 19.5);
  parkLawnSouth.receiveShadow = true;
  worldGroup.add(parkLawnSouth);

  // Stepping stone path through the South Meadow
  const stoneCoords = [
    { x: 13.5, z: 14.5 },
    { x: 15.5, z: 16.0 },
    { x: 17.5, z: 17.5 },
    { x: 19.5, z: 19.0 },
    { x: 21.5, z: 20.5 },
    { x: 23.5, z: 22.0 },
  ];
  stoneCoords.forEach((sc) => {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.04, 10), matStone);
    stone.position.set(sc.x, 0.18, sc.z);
    stone.receiveShadow = true;
    worldGroup.add(stone);
  });

  // 3a. Tranquil Park Pond with Natural Organic Shoreline & Feathered Water Edge
  // (Eliminated hard terracotta rim; replaced with organic mossy river stones, gravel, and feathered alpha blend)
  const pondFeatherTex = (() => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 38, 64, 64, 63);
      grad.addColorStop(0.0, 'rgba(219, 244, 255, 0.98)');
      grad.addColorStop(0.65, 'rgba(255, 255, 255, 0.82)');
      grad.addColorStop(0.85, 'rgba(255, 255, 255, 0.40)');
      grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  const matPondFeather = new THREE.MeshBasicMaterial({
    map: pondFeatherTex ?? undefined,
    color: 0xffffff,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Base aquatic pond surface
  const pondWater = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.22, 32), matWater);
  pondWater.position.set(15.2, 0.125, -11.0);
  worldGroup.add(pondWater);

  // Soft feathered alpha shoreline disc that bleeds gently into the surrounding grassy bank
  const pondFeatherDisc = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 6.9), matPondFeather);
  pondFeatherDisc.rotation.x = -Math.PI / 2;
  pondFeatherDisc.position.set(15.2, 0.134, -11.0);
  worldGroup.add(pondFeatherDisc);

  // White-water froth contour ring along the inner bank
  const pondFoamRing = new THREE.Mesh(
    new THREE.RingGeometry(2.98, 3.22, 32),
    matWhiteWater
  );
  pondFoamRing.rotation.x = -Math.PI / 2;
  pondFoamRing.position.set(15.2, 0.136, -11.0);
  worldGroup.add(pondFoamRing);

  // Natural Organic Shoreline: ring of 22 irregular mossy river boulders & smooth pebbles
  for (let i = 0; i < 22; i++) {
    const angle = (i / 22) * Math.PI * 2 + (i % 3) * 0.08;
    const dist = 3.25 + ((i * 7) % 5) * 0.08;
    const px = 15.2 + Math.cos(angle) * dist;
    const pz = -11.0 + Math.sin(angle) * dist;
    const r = 0.26 + ((i * 11) % 4) * 0.09;

    const rockGroup = new THREE.Group();
    rockGroup.position.set(px, 0.12, pz);

    const bGeo = roughen(new THREE.DodecahedronGeometry(r, 1), 0.16, i * 1.9 + 5.1);
    const bMesh = new THREE.Mesh(bGeo, matGraniteRock);
    bMesh.position.y = r * 0.42;
    bMesh.scale.set(1.15, 0.72, 1.15);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    outlineEnv(bMesh, 0.018, buildingOutlineMat);
    rockGroup.add(bMesh);

    if (i % 2 === 0) {
      const mGeo = roughen(
        new THREE.SphereGeometry(r * 0.88, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
        0.12,
        i * 2.3 + 9.4
      );
      const mMesh = new THREE.Mesh(mGeo, matMossCap);
      mMesh.position.y = r * 0.52;
      mMesh.scale.set(1.1, 0.7, 1.1);
      rockGroup.add(mMesh);
    }
    worldGroup.add(rockGroup);
  }

  // 3b. Natural Winding Stream with Feathered Banks & White-Water Accents (connecting to pond)
  const streamWaypoints = [
    { x: 15.2, z: -11.0 },
    { x: 16.0, z: -7.5 },
    { x: 17.5, z: -3.0 },
    { x: 16.8, z: 1.5 },
    { x: 18.2, z: 6.0 },
  ];

  for (let i = 0; i < streamWaypoints.length - 1; i++) {
    const p1 = streamWaypoints[i];
    const p2 = streamWaypoints[i + 1];
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const segLen = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const midX = (p1.x + p2.x) * 0.5;
    const midZ = (p1.z + p2.z) * 0.5;

    // Recessed natural riverbed
    const riverbed = new THREE.Mesh(
      new THREE.BoxGeometry(2.7, 0.12, segLen + 0.4),
      matGraniteRock
    );
    riverbed.position.set(midX, 0.08, midZ);
    riverbed.rotation.y = angle;
    riverbed.receiveShadow = true;
    worldGroup.add(riverbed);

    // Stream water ribbon
    const streamSurface = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.08, segLen + 0.3),
      matWater
    );
    streamSurface.position.set(midX, 0.125, midZ);
    streamSurface.rotation.y = angle;
    worldGroup.add(streamSurface);

    // White-water froth ribbons along both stream banks
    for (const bankOffset of [-1.08, 1.08]) {
      const foamBank = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.02, segLen * 0.88),
        matWhiteWater
      );
      foamBank.position.set(
        midX + Math.cos(angle) * bankOffset,
        0.132,
        midZ - Math.sin(angle) * bankOffset
      );
      foamBank.rotation.y = angle;
      worldGroup.add(foamBank);
    }

    // White-water ripple wake oval in center of stream
    const ripple = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.46, 0.015, 12),
      matWhiteWater
    );
    ripple.position.set(midX, 0.13, midZ);
    worldGroup.add(ripple);

    // Natural pebble clusters along the stream bank
    for (let pb = -1; pb <= 1; pb += 2) {
      const pBank = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.18, 0),
        matStone
      );
      pBank.scale.set(1.2, 0.55, 1.2);
      pBank.position.set(
        midX + Math.cos(angle) * (pb * 1.35),
        0.14,
        midZ - Math.sin(angle) * (pb * 1.35)
      );
      pBank.receiveShadow = true;
      worldGroup.add(pBank);
    }
  }

  // Stepping stone ford crossing the natural stream at (17.0, 1.5)
  // Decorated with white-water foamy eddy rings around each stone
  const streamFordStones = [
    { x: 15.8, z: 1.5 },
    { x: 16.8, z: 1.5 },
    { x: 17.8, z: 1.5 },
  ];
  streamFordStones.forEach((sc) => {
    // Stepping stone
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.08, 10), matStone);
    stone.position.set(sc.x, 0.16, sc.z);
    stone.receiveShadow = true;
    outlineEnv(stone, 0.015, buildingOutlineMat);
    worldGroup.add(stone);

    // White-water eddy ring around stepping stone
    const eddyRing = new THREE.Mesh(
      new THREE.RingGeometry(0.50, 0.78, 16),
      matWhiteWater
    );
    eddyRing.rotation.x = -Math.PI / 2;
    eddyRing.position.set(sc.x, 0.132, sc.z);
    worldGroup.add(eddyRing);
  });

  // 3c. Winding Dirt Path with Visible Travel Ruts (connecting sidewalk to park & south meadow)
  const pathWaypoints = [
    { x: 3.8, z: 0.0 },
    { x: 6.2, z: 1.6 },
    { x: 9.0, z: 3.0 },
    { x: 12.2, z: 3.8 },
    { x: 15.0, z: 3.6 },
    { x: 18.2, z: 4.8 },
    { x: 19.8, z: 8.5 },
    { x: 20.4, z: 13.0 },
    { x: 21.6, z: 17.5 },
    { x: 23.2, z: 22.0 },
  ];

  for (let i = 0; i < pathWaypoints.length - 1; i++) {
    const p1 = pathWaypoints[i];
    const p2 = pathWaypoints[i + 1];
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const segLen = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const midX = (p1.x + p2.x) * 0.5;
    const midZ = (p1.z + p2.z) * 0.5;

    // Main warm sienna dirt path slab
    const pathSlab = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.06, segLen + 0.35),
      matDirtPath
    );
    pathSlab.position.set(midX, 0.10, midZ);
    pathSlab.rotation.y = angle;
    pathSlab.receiveShadow = true;
    worldGroup.add(pathSlab);

    // Twin visible parallel ruts (subtly recessed darker tracks)
    for (const offset of [-0.55, 0.55]) {
      const rut = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.03, segLen + 0.36),
        matDirtRut
      );
      const perpX = Math.cos(angle) * offset;
      const perpZ = -Math.sin(angle) * offset;
      rut.position.set(midX + perpX, 0.115, midZ + perpZ);
      rut.rotation.y = angle;
      rut.receiveShadow = true;
      worldGroup.add(rut);
    }

    // Border pebbles along the path edges
    const pebbleSide = i % 2 === 0 ? 1.25 : -1.25;
    const pebble = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.15, 0.05, 8),
      matStone
    );
    pebble.position.set(
      midX + Math.cos(angle) * pebbleSide,
      0.12,
      midZ - Math.sin(angle) * pebbleSide
    );
    pebble.receiveShadow = true;
    worldGroup.add(pebble);
  }

  // 3d. Mossy Rocks (Irregular boulders with moss caps & ink outlines along banks & paths)
  const mossyRockCoords = [
    // Along stream and pond
    { x: 13.0, z: -13.0, r: 0.75, s: 1.2 },
    { x: 17.8, z: -12.5, r: 0.65, s: 2.1 },
    { x: 14.5, z: -8.5, r: 0.55, s: 3.4 },
    { x: 17.5, z: -6.0, r: 0.60, s: 4.2 },
    { x: 15.5, z: -2.0, r: 0.70, s: 5.1 },
    { x: 19.2, z: -1.0, r: 0.50, s: 6.3 },
    { x: 15.2, z: 2.2, r: 0.58, s: 7.0 },
    { x: 19.5, z: 3.8, r: 0.68, s: 8.4 },
    // Along winding dirt path & meadow
    { x: 4.8, z: 2.8, r: 0.52, s: 9.1 },
    { x: 10.2, z: 1.8, r: 0.62, s: 10.2 },
    { x: 13.8, z: 5.6, r: 0.70, s: 11.5 },
    { x: 17.4, z: 7.5, r: 0.56, s: 12.3 },
    { x: 21.8, z: 10.5, r: 0.82, s: 13.1 },
    { x: 18.5, z: 15.8, r: 0.60, s: 14.4 },
    { x: 22.8, z: 19.0, r: 0.72, s: 15.2 },
    { x: 14.8, z: 22.5, r: 0.64, s: 16.0 },
  ];

  mossyRockCoords.forEach((rc) => {
    const rockGroup = new THREE.Group();
    rockGroup.position.set(rc.x, 0.12, rc.z);

    // Weathered granite base
    const baseGeo = roughen(new THREE.DodecahedronGeometry(rc.r, 1), 0.18, rc.s);
    const baseMesh = new THREE.Mesh(baseGeo, matGraniteRock);
    baseMesh.position.y = rc.r * 0.45;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    outlineEnv(baseMesh, 0.02, buildingOutlineMat);
    rockGroup.add(baseMesh);

    // Moss cap on upper surface
    const mossGeo = roughen(
      new THREE.SphereGeometry(rc.r * 0.94, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
      0.14,
      rc.s + 2.5
    );
    const mossMesh = new THREE.Mesh(mossGeo, matMossCap);
    mossMesh.position.y = rc.r * 0.55;
    rockGroup.add(mossMesh);

    worldGroup.add(rockGroup);
  });

  // 3e. Layered Ink-Outlined Foliage Clumps & Bushes
  const foliageClumpCoords = [
    // Flanking the winding dirt path
    { x: 4.8, z: -1.4, s: 1.05, seed: 1.1 },
    { x: 7.8, z: 4.4, s: 1.15, seed: 2.3 },
    { x: 11.0, z: 5.5, s: 1.25, seed: 3.7 },
    { x: 14.2, z: 1.8, s: 1.10, seed: 4.2 },
    { x: 18.5, z: 2.8, s: 1.20, seed: 5.8 },
    { x: 18.0, z: 11.5, s: 1.30, seed: 6.4 },
    { x: 22.2, z: 14.8, s: 1.15, seed: 7.1 },
    { x: 20.0, z: 20.5, s: 1.25, seed: 8.5 },
    // Along stream and pond banks
    { x: 12.2, z: -10.5, s: 1.10, seed: 9.2 },
    { x: 18.5, z: -11.5, s: 1.20, seed: 10.6 },
    { x: 18.2, z: -7.5, s: 1.15, seed: 11.3 },
    { x: 15.0, z: -5.0, s: 1.05, seed: 12.8 },
    { x: 19.4, z: 0.5, s: 1.25, seed: 13.5 },
    // Near trees & borders
    { x: 5.2, z: -13.0, s: 1.20, seed: 14.1 },
    { x: 19.5, z: -16.0, s: 1.30, seed: 15.4 },
    { x: 24.0, z: -8.0, s: 1.15, seed: 16.7 },
    { x: 27.0, z: 2.0, s: 1.25, seed: 17.2 },
    { x: 26.5, z: 16.5, s: 1.20, seed: 18.9 },
    { x: 8.5, z: 22.0, s: 1.35, seed: 19.6 },
    { x: 12.5, z: 25.5, s: 1.10, seed: 20.3 },
  ];

  foliageClumpCoords.forEach((fc) => {
    const clump = new THREE.Group();
    clump.position.set(fc.x, 0.15, fc.z);
    clump.scale.setScalar(fc.s);

    const subSpheres = [
      { x: 0, y: 0.45, z: 0, r: 0.65, mat: foliageMat1 },
      { x: 0.35, y: 0.40, z: 0.25, r: 0.52, mat: foliageMat2 },
      { x: -0.32, y: 0.38, z: -0.22, r: 0.48, mat: foliageMat1 },
      { x: 0.15, y: 0.65, z: -0.15, r: 0.42, mat: foliageMat2 },
    ];

    subSpheres.forEach((sp, idx) => {
      const geo = roughen(
        new THREE.SphereGeometry(sp.r, 14, 12),
        0.16,
        fc.seed + idx * 1.7
      );
      const mesh = new THREE.Mesh(geo, sp.mat);
      mesh.position.set(sp.x, sp.y, sp.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      outlineEnv(mesh, 0.024, buildingOutlineMat);
      registerOcclusionFade(mesh);
      clump.add(mesh);
    });

    worldGroup.add(clump);
  });

  // 3f. High-Density Ground Detail: Instanced Grass Tufts, River Pebbles & Wildflowers
  // (Fixes grazing angle reads with dense 3D tufts and natural clutter along path and water)
  const dummyMatrix = new THREE.Matrix4();
  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3();
  const dummyEuler = new THREE.Euler();

  // Helper to check if (x, z) is in an open grass zone
  const isLawnGrass = (x: number, z: number): boolean => {
    // Avoid pond interior
    if (Math.hypot(x - 15.2, z - (-11.0)) < 3.2) return false;
    // Avoid NestGym building footprint
    if (x >= 3.6 && x <= 8.4 && z >= -11.0 && z <= -6.0) return false;
    // Park lawn: x in [3.2..20.5], z in [-17.5..5.5]
    if (x >= 3.2 && x <= 20.5 && z >= -17.5 && z <= 5.5) return true;
    // East park lawn: x in [20.5..29.5], z in [-17.5..6.5]
    if (x >= 20.5 && x <= 29.5 && z >= -17.5 && z <= 6.5) return true;
    // South meadow lawn: x in [4.5..29.5], z in [13.0..26.5]
    if (x >= 4.5 && x <= 29.5 && z >= 13.0 && z <= 26.5) return true;
    return false;
  };

  // 1. Instanced Grass Blade Tufts (480 instances)
  const tuftPlane1 = new THREE.PlaneGeometry(0.36, 0.34);
  tuftPlane1.translate(0, 0.17, 0);
  const tuftPlane2 = tuftPlane1.clone().rotateY(Math.PI / 2);
  // Merge into a 4-triangle cross tuft
  const tuftGeo = tuftPlane1; // Keep clean plane, instanced mesh handles multi-instances
  const grassTuftCount = 480;
  const instancedGrass = new THREE.InstancedMesh(tuftGeo, matGrassBlade, grassTuftCount);
  instancedGrass.receiveShadow = true;

  let grassIdx = 0;
  // Dense grass along path borders
  for (let i = 0; i < pathWaypoints.length - 1; i++) {
    const p1 = pathWaypoints[i];
    const p2 = pathWaypoints[i + 1];
    for (let step = 0; step < 16; step++) {
      if (grassIdx >= grassTuftCount) break;
      const t = step / 16;
      const mx = p1.x + (p2.x - p1.x) * t;
      const mz = p1.z + (p2.z - p1.z) * t;
      const angle = Math.atan2(p2.x - p1.x, p2.z - p1.z);
      const side = (step % 2 === 0 ? 1 : -1) * (1.15 + ((step * 7) % 6) * 0.22);
      const px = mx + Math.cos(angle) * side;
      const pz = mz - Math.sin(angle) * side;
      if (isLawnGrass(px, pz)) {
        dummyPos.set(px, 0.17, pz);
        dummyEuler.set((Math.random() - 0.5) * 0.2, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.2);
        dummyQuat.setFromEuler(dummyEuler);
        const s = 0.85 + Math.random() * 0.45;
        dummyScale.set(s, s * 1.1, s);
        dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
        instancedGrass.setMatrixAt(grassIdx++, dummyMatrix);
      }
    }
  }

  // Dense grass along stream banks & pond shoreline
  for (let i = 0; i < streamWaypoints.length - 1; i++) {
    const p1 = streamWaypoints[i];
    const p2 = streamWaypoints[i + 1];
    for (let step = 0; step < 12; step++) {
      if (grassIdx >= grassTuftCount) break;
      const t = step / 12;
      const mx = p1.x + (p2.x - p1.x) * t;
      const mz = p1.z + (p2.z - p1.z) * t;
      const angle = Math.atan2(p2.x - p1.x, p2.z - p1.z);
      const side = (step % 2 === 0 ? 1 : -1) * (1.25 + ((step * 5) % 4) * 0.24);
      const px = mx + Math.cos(angle) * side;
      const pz = mz - Math.sin(angle) * side;
      if (isLawnGrass(px, pz)) {
        dummyPos.set(px, 0.17, pz);
        dummyEuler.set(0, Math.random() * Math.PI * 2, 0);
        dummyQuat.setFromEuler(dummyEuler);
        const s = 0.9 + Math.random() * 0.4;
        dummyScale.set(s, s * 1.15, s);
        dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
        instancedGrass.setMatrixAt(grassIdx++, dummyMatrix);
      }
    }
  }

  // Fill remaining grass tufts across open meadow & park lawns
  const grassSeeds = [
    { x: 5, z: -15, w: 14, d: 18 },
    { x: 21, z: -15, w: 8, d: 20 },
    { x: 5, z: 14, w: 24, d: 11 },
  ];
  let seedIdx = 0;
  while (grassIdx < grassTuftCount && seedIdx < 800) {
    seedIdx++;
    const zone = grassSeeds[seedIdx % grassSeeds.length];
    const px = zone.x + Math.random() * zone.w;
    const pz = zone.z + Math.random() * zone.d;
    if (isLawnGrass(px, pz)) {
      dummyPos.set(px, 0.17, pz);
      dummyEuler.set(0, Math.random() * Math.PI * 2, 0);
      dummyQuat.setFromEuler(dummyEuler);
      const s = 0.8 + Math.random() * 0.5;
      dummyScale.set(s, s * 1.05, s);
      dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
      instancedGrass.setMatrixAt(grassIdx++, dummyMatrix);
    }
  }
  instancedGrass.instanceMatrix.needsUpdate = true;
  worldGroup.add(instancedGrass);

  // 2. Instanced Smooth River Pebbles (140 instances)
  const pebbleGeo = new THREE.DodecahedronGeometry(0.12, 0);
  pebbleGeo.scale(1.2, 0.55, 1.1);
  const pebbleCount = 140;
  const instancedPebbles = new THREE.InstancedMesh(pebbleGeo, matStone, pebbleCount);
  instancedPebbles.receiveShadow = true;
  let pebbleIdx = 0;

  for (let i = 0; i < pathWaypoints.length - 1; i++) {
    const p1 = pathWaypoints[i];
    const p2 = pathWaypoints[i + 1];
    for (let step = 0; step < 8; step++) {
      if (pebbleIdx >= pebbleCount) break;
      const t = step / 8;
      const mx = p1.x + (p2.x - p1.x) * t;
      const mz = p1.z + (p2.z - p1.z) * t;
      const angle = Math.atan2(p2.x - p1.x, p2.z - p1.z);
      const side = (step % 2 === 0 ? 1 : -1) * (1.18 + ((step * 3) % 4) * 0.15);
      const px = mx + Math.cos(angle) * side;
      const pz = mz - Math.sin(angle) * side;
      dummyPos.set(px, 0.14, pz);
      dummyEuler.set(0, Math.random() * Math.PI * 2, 0);
      dummyQuat.setFromEuler(dummyEuler);
      const s = 0.75 + Math.random() * 0.5;
      dummyScale.set(s, s, s);
      dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
      instancedPebbles.setMatrixAt(pebbleIdx++, dummyMatrix);
    }
  }
  while (pebbleIdx < pebbleCount) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 3.3 + Math.random() * 0.8;
    dummyPos.set(15.2 + Math.cos(angle) * dist, 0.14, -11.0 + Math.sin(angle) * dist);
    dummyEuler.set(0, Math.random() * Math.PI * 2, 0);
    dummyQuat.setFromEuler(dummyEuler);
    const s = 0.7 + Math.random() * 0.5;
    dummyScale.set(s, s, s);
    dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
    instancedPebbles.setMatrixAt(pebbleIdx++, dummyMatrix);
  }
  instancedPebbles.instanceMatrix.needsUpdate = true;
  worldGroup.add(instancedPebbles);

  // 3. Instanced Wildflowers in 4 Anime Palette Colors (200 instances total)
  const flowerGeo = new THREE.CylinderGeometry(0.075, 0.06, 0.02, 6);
  const flowerMats = [matFlowerYellow, matFlowerLavender, matFlowerWhite, matFlowerCoral];
  const flowersPerColor = 50;
  flowerMats.forEach((fMat, colorIdx) => {
    const instancedFlowers = new THREE.InstancedMesh(flowerGeo, fMat, flowersPerColor);
    let fIdx = 0;
    while (fIdx < flowersPerColor) {
      const zone = grassSeeds[(fIdx + colorIdx) % grassSeeds.length];
      const px = zone.x + Math.random() * zone.w;
      const pz = zone.z + Math.random() * zone.d;
      if (isLawnGrass(px, pz)) {
        dummyPos.set(px, 0.18 + Math.random() * 0.04, pz);
        dummyEuler.set(0.12 * (Math.random() - 0.5), Math.random() * Math.PI * 2, 0.12 * (Math.random() - 0.5));
        dummyQuat.setFromEuler(dummyEuler);
        const s = 0.85 + Math.random() * 0.45;
        dummyScale.set(s, s, s);
        dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
        instancedFlowers.setMatrixAt(fIdx++, dummyMatrix);
      }
    }
    instancedFlowers.instanceMatrix.needsUpdate = true;
    worldGroup.add(instancedFlowers);
  });

  // Clustered Accent Wildflower Beds (Hand-placed hero flower groupings)
  const wildflowerMats = [matFlowerYellow, matFlowerLavender, matFlowerWhite, matFlowerCoral];
  const wildflowerCoords = [
    { x: 5.5, z: 1.2, count: 5 },
    { x: 8.5, z: 4.8, count: 6 },
    { x: 11.5, z: 2.2, count: 4 },
    { x: 14.2, z: 6.2, count: 6 },
    { x: 17.0, z: 8.8, count: 5 },
    { x: 19.8, z: 11.2, count: 7 },
    { x: 22.0, z: 16.5, count: 6 },
    { x: 15.5, z: 18.0, count: 5 },
    { x: 21.0, z: 22.5, count: 7 },
    { x: 11.8, z: -8.0, count: 4 },
    { x: 14.0, z: -3.5, count: 5 },
    { x: 18.5, z: -4.5, count: 6 },
    { x: 23.5, z: -10.0, count: 5 },
    { x: 26.0, z: 6.5, count: 6 },
  ];

  wildflowerCoords.forEach((wc, gIdx) => {
    const flowerGroup = new THREE.Group();
    flowerGroup.position.set(wc.x, 0.17, wc.z);

    const bladeGeo = new THREE.PlaneGeometry(0.38, 0.32);
    bladeGeo.translate(0, 0.16, 0);
    const blade1 = new THREE.Mesh(bladeGeo, matGrassBlade);
    const blade2 = new THREE.Mesh(bladeGeo, matGrassBlade);
    blade2.rotation.y = Math.PI / 2;
    flowerGroup.add(blade1);
    flowerGroup.add(blade2);

    for (let f = 0; f < wc.count; f++) {
      const angle = (f / wc.count) * Math.PI * 2 + (gIdx * 0.7);
      const dist = 0.25 + (f % 3) * 0.18;
      const fMat = wildflowerMats[(gIdx + f) % wildflowerMats.length];

      const flower = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.05, 0.02, 6),
        fMat
      );
      flower.position.set(
        Math.cos(angle) * dist,
        0.18 + (f % 2) * 0.04,
        Math.sin(angle) * dist
      );
      flower.rotation.x = 0.15;
      flower.rotation.z = (f % 2 === 0 ? 1 : -1) * 0.12;
      flowerGroup.add(flower);
    }
    worldGroup.add(flowerGroup);
  });

  // Stylised Multi-Part Trees in Park Quarter (Original 5 + 5 in expanded areas)

  const treeCoords = [
    { x: 6.5, z: -14.5, scale: 1.15 },
    { x: 17.5, z: -15.0, scale: 1.25 },
    { x: 18.2, z: -2.5, scale: 1.05 },
    { x: 6.2, z: 3.5, scale: 0.95 },
    { x: 16.5, z: 4.2, scale: 1.1 },
    // Extended park quarter trees
    { x: 25.5, z: -17.5, scale: 1.2 },
    { x: 26.0, z: -3.5, scale: 1.1 },
    { x: 25.0, z: 12.0, scale: 1.15 },
    { x: 18.0, z: 24.5, scale: 1.25 },
    { x: 7.5, z: 24.0, scale: 1.1 },
  ];

  treeCoords.forEach((tc) => {
    const tree = new THREE.Group();
    tree.position.set(tc.x, 0.15, tc.z);
    tree.scale.setScalar(tc.scale);

    // Per-tree tint jitter so repeated trees do not read as one stamp
    const tintSeed = (Math.abs(tc.x * 7.13 + tc.z * 3.71) % 1) - 0.5;
    const treeFoliage1 = foliageMat1.clone();
    treeFoliage1.color = foliageMat1.color.clone().offsetHSL(0, 0, tintSeed * 0.09);
    const treeFoliage2 = foliageMat2.clone();
    treeFoliage2.color = foliageMat2.color.clone().offsetHSL(0, 0, -tintSeed * 0.09);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.55, 2.2, 12), matWood);
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    outlineEnv(trunk, 0.02, buildingOutlineMat);
    tree.add(trunk);

    const canopy1 = new THREE.Mesh(roughen(new THREE.SphereGeometry(1.65, 20, 18), 0.13, tc.x * 0.7 + tc.z), treeFoliage1);
    canopy1.scale.set(1.18, 0.72, 1.1);
    canopy1.position.set(0, 2.42, 0);
    canopy1.castShadow = true;
    outlineEnv(canopy1, 0.02, buildingOutlineMat);
    registerOcclusionFade(canopy1);
    tree.add(canopy1);

    const canopy2 = new THREE.Mesh(roughen(new THREE.SphereGeometry(1.25, 18, 16), 0.15, tc.x * 1.3 - tc.z), treeFoliage2);
    canopy2.scale.set(0.95, 0.8, 0.95);
    canopy2.position.set(0.62, 3.5, 0.28);
    canopy2.castShadow = true;
    outlineEnv(canopy2, 0.02, buildingOutlineMat);
    registerOcclusionFade(canopy2);
    tree.add(canopy2);

    const canopy3 = new THREE.Mesh(roughen(new THREE.SphereGeometry(1.0, 16, 14), 0.16, tc.z * 1.9 + 4.2), treeFoliage2);
    canopy3.scale.set(0.9, 0.85, 0.9);
    canopy3.position.set(-0.62, 3.0, -0.42);
    canopy3.castShadow = true;
    outlineEnv(canopy3, 0.02, buildingOutlineMat);
    registerOcclusionFade(canopy3);
    tree.add(canopy3);

    const canopy4 = new THREE.Mesh(roughen(new THREE.SphereGeometry(0.7, 14, 12), 0.17, tc.x * 2.3 + 9.7), treeFoliage1);
    canopy4.position.set(0.12, 3.95, -0.12);
    canopy4.castShadow = true;
    outlineEnv(canopy4, 0.02, buildingOutlineMat);
    registerOcclusionFade(canopy4);
    tree.add(canopy4);

    worldGroup.add(tree);
    colliders.push({
      minX: tc.x - 0.65,
      maxX: tc.x + 0.65,
      minZ: tc.z - 0.65,
      maxZ: tc.z + 0.65,
      maxY: 4.0,
    });
  });

  // Park Benches (Original + 2 in expanded park areas)
  const benchCoords = [
    { x: 10.5, z: -13.5, rot: 0 },
    { x: 22.5, z: 2.0, rot: -Math.PI / 2 },
    { x: 13.5, z: 23.0, rot: Math.PI },
  ];
  benchCoords.forEach((bc) => {
    const bench = new THREE.Group();
    bench.position.set(bc.x, 0.18, bc.z);
    bench.rotation.y = bc.rot;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.7), matWood);
    seat.position.y = 0.45;
    seat.castShadow = true;
    bench.add(seat);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 0.1), matWood);
    backrest.position.set(0, 0.75, -0.3);
    backrest.castShadow = true;
    bench.add(backrest);
    worldGroup.add(bench);
    colliders.push({
      minX: bc.x - 1.3,
      maxX: bc.x + 1.3,
      minZ: bc.z - 0.5,
      maxZ: bc.z + 0.5,
      maxY: 1.2,
    });
  });

  // Park Lantern Posts in the park quarter
  const parkLanternCoords = [
    { x: 22.0, z: -11.0 },
    { x: 11.0, z: 19.0 },
  ];
  parkLanternCoords.forEach((plc) => {
    const pLantern = new THREE.Group();
    pLantern.position.set(plc.x, 0.18, plc.z);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.6, 8), matMetal);
    post.position.y = 1.3;
    post.castShadow = true;
    pLantern.add(post);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.12, 8), matRoofLedge);
    cap.position.y = 2.65;
    pLantern.add(cap);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), matLampBulb);
    bulb.position.y = 2.45;
    pLantern.add(bulb);

    worldGroup.add(pLantern);
  });

  // 2 Visible In-World Nest Spots in Park Corner (walkable interaction points)
  const matTwigNest = new THREE.MeshToonMaterial({ color: 0x7a4e2e, gradientMap });
  const matMossBedding = new THREE.MeshToonMaterial({ color: 0x568a3d, gradientMap });
  const matNestGlowRing = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.35 });
  const matNestBeacon = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  const nestSpotPositions = [
    { id: 'nest_spot_1', index: 0, x: 8.5, z: -1.0, label: 'Nest 1' },
    { id: 'nest_spot_2', index: 1, x: 12.0, z: -1.0, label: 'Nest 2' },
  ];

  const nestSpots: NestSpotInfo[] = [];

  nestSpotPositions.forEach((spot) => {
    const nestGroup = new THREE.Group();
    nestGroup.position.set(spot.x, 0.17, spot.z);

    // Glowing interaction ground disc
    const ringGeom = new THREE.RingGeometry(0.75, 0.95, 24);
    const ringMesh = new THREE.Mesh(ringGeom, matNestGlowRing);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.02;
    nestGroup.add(ringMesh);

    // Woven outer twig basin
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.52, 0.28, 18), matTwigNest);
    basin.position.y = 0.14;
    basin.castShadow = true;
    basin.receiveShadow = true;
    outlineEnv(basin, 0.02, buildingOutlineMat);
    nestGroup.add(basin);

    // Soft moss bedding
    const bedding = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.45, 0.18, 16), matMossBedding);
    bedding.position.y = 0.22;
    nestGroup.add(bedding);

    // Floating warm glow beacon indicator above nest
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), matNestBeacon);
    beacon.position.y = 0.85;
    nestGroup.add(beacon);

    worldGroup.add(nestGroup);

    nestSpots.push({
      id: spot.id,
      index: spot.index,
      position: new THREE.Vector3(spot.x, 0.17, spot.z),
      label: spot.label,
    });
  });

  // 3b. NESTGYM TRAINING BUILDING & INTERACTION SPOT (X in [3.8..8.2], Z in [-10.8..-6.2], Height = 3.2m)
  const gymGroup = new THREE.Group();
  gymGroup.position.set(6.0, 0, -8.5);

  // Foundation plinth
  const gymPlinth = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.2, 4.8), matRoofLedge);
  gymPlinth.position.y = 0.18;
  gymPlinth.receiveShadow = true;
  outlineEnv(gymPlinth, 0.012, buildingOutlineMat);
  gymGroup.add(gymPlinth);

  // Main sandstone gym walls
  const gymWalls = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.0, 4.4), matSandstone);
  gymWalls.position.y = 1.68;
  gymWalls.castShadow = true;
  gymWalls.receiveShadow = true;
  outlineEnv(gymWalls, 0.015, buildingOutlineMat);
  gymGroup.add(gymWalls);

  // Roof cornice & eaves
  const gymRoof = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.25, 4.8), matBrickWarm);
  gymRoof.position.y = 3.25;
  gymRoof.castShadow = true;
  gymRoof.receiveShadow = true;
  outlineEnv(gymRoof, 0.015, buildingOutlineMat);
  gymGroup.add(gymRoof);

  // Upper roof lantern cap
  const gymRoofCap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.45, 2.4), matRoofLedge);
  gymRoofCap.position.y = 3.55;
  gymRoofCap.castShadow = true;
  outlineEnv(gymRoofCap, 0.015, buildingOutlineMat);
  gymGroup.add(gymRoofCap);

  // Visible Gym Entrance doorway
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 0.16), matWood);
  doorFrame.position.set(0, 1.18, 2.22);
  doorFrame.castShadow = true;
  gymGroup.add(doorFrame);

  const doorInterior = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.95), matWindowGlow);
  doorInterior.position.set(0, 1.15, 2.29);
  gymGroup.add(doorInterior);

  // Awning canopy over entrance
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.9), matWood);
  awning.position.set(0, 2.38, 2.55);
  awning.rotation.x = 0.15;
  awning.castShadow = true;
  gymGroup.add(awning);

  // Dumbbell gym insignia sign above awning
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.65, 0.12), matRoofLedge);
  signBoard.position.set(0, 2.78, 2.28);
  gymGroup.add(signBoard);

  const dbBar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 8), matMetal);
  dbBar.rotation.z = Math.PI / 2;
  dbBar.position.set(0, 2.78, 2.36);
  gymGroup.add(dbBar);

  const dbWeightL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 12), matBrickWarm);
  dbWeightL.rotation.z = Math.PI / 2;
  dbWeightL.position.set(-0.5, 2.78, 2.36);
  gymGroup.add(dbWeightL);

  const dbWeightR = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 12), matBrickWarm);
  dbWeightR.rotation.z = Math.PI / 2;
  dbWeightR.position.set(0.5, 2.78, 2.36);
  gymGroup.add(dbWeightR);

  const dbStar = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), matNestBeacon);
  dbStar.position.set(0, 2.78, 2.38);
  gymGroup.add(dbStar);

  // Warm glowing windows on the sides
  const winEast = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), matWindowGlow);
  winEast.rotation.y = Math.PI / 2;
  winEast.position.set(2.11, 1.8, 0);
  gymGroup.add(winEast);

  const winWest = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), matWindowGlow);
  winWest.rotation.y = -Math.PI / 2;
  winWest.position.set(-2.11, 1.8, 0);
  gymGroup.add(winWest);

  worldGroup.add(gymGroup);

  colliders.push({
    minX: 3.8,
    maxX: 8.2,
    minZ: -10.8,
    maxZ: -6.2,
    maxY: 3.6,
  });

  const gymSpotPos = new THREE.Vector3(6.0, 0.17, -5.5);
  const gymRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.05, 24),
    matNestGlowRing
  );
  gymRingMesh.rotation.x = -Math.PI / 2;
  gymRingMesh.position.set(gymSpotPos.x, gymSpotPos.y + 0.02, gymSpotPos.z);
  worldGroup.add(gymRingMesh);

  const gymBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), matNestBeacon);
  gymBeacon.position.set(gymSpotPos.x, gymSpotPos.y + 0.9, gymSpotPos.z);
  worldGroup.add(gymBeacon);

  const gymSpot: GymSpotInfo = {
    id: 'gym_spot_main',
    position: gymSpotPos,
    label: 'NestGym',
  };

  // 3c. STARTING AREA & NESTGYM PAINTERLY TOON DRESSING (Visual-only, zero extra collision overhead)
  const matGrassTuft = new THREE.MeshToonMaterial({ color: 0x76a848, gradientMap });
  const matFlowerPetalYellow = new THREE.MeshToonMaterial({ color: 0xfde047, gradientMap });
  const matFlowerPetalBlue = new THREE.MeshToonMaterial({ color: 0x93c5fd, gradientMap });
  const matFlowerPetalPink = new THREE.MeshToonMaterial({ color: 0xf472b6, gradientMap });
  const matFlowerCore = new THREE.MeshBasicMaterial({ color: 0xffedd5 });
  const matStepStone = new THREE.MeshToonMaterial({ color: 0xcdbbaa, gradientMap });

  // 1. Warm curved stepping stone path connecting Sidewalk Plaza to NestGym entrance
  const gymPathCoords = [
    { x: 3.2, z: 3.6, rot: 0.1 },
    { x: 3.8, z: 2.0, rot: -0.12 },
    { x: 4.4, z: 0.4, rot: 0.08 },
    { x: 5.0, z: -1.2, rot: -0.05 },
    { x: 5.6, z: -2.8, rot: 0.15 },
    { x: 6.0, z: -4.4, rot: 0.0 },
  ];
  gymPathCoords.forEach((pt) => {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, 0.04, 10), matStepStone);
    stone.position.set(pt.x, 0.18, pt.z);
    stone.rotation.y = pt.rot;
    stone.receiveShadow = true;
    outlineEnv(stone, 0.02, buildingOutlineMat);
    worldGroup.add(stone);
  });

  // 2. Stylized painterly grass tufts (3-blade fanned clumps)
  const grassTuftGeo = new THREE.ConeGeometry(0.065, 0.32, 6);
  const grassTuftCoords = [
    // Sidewalk-to-Park soft border (in player view when spawning at (0, 12))
    { x: 2.7, z: 6.0, rot: 0.4 },
    { x: 2.9, z: 4.2, rot: -0.2 },
    { x: 2.6, z: 2.4, rot: 0.1 },
    { x: 2.8, z: 0.5, rot: 0.6 },
    { x: 2.7, z: -1.5, rot: -0.3 },
    { x: 2.9, z: -3.5, rot: 0.2 },
    { x: 3.4, z: -5.5, rot: -0.5 },
    // Near the NestGym plinth corners
    { x: 3.5, z: -6.0, rot: 0.3 },
    { x: 8.5, z: -6.0, rot: -0.4 },
    { x: 3.5, z: -11.0, rot: 0.8 },
    { x: 8.5, z: -11.0, rot: -0.2 },
    // Along South Meadow near street edge
    { x: 4.5, z: 12.8, rot: 0.1 },
    { x: 7.2, z: 12.8, rot: -0.3 },
    { x: 10.0, z: 12.8, rot: 0.4 },
    { x: 13.5, z: 12.8, rot: -0.1 },
    // Around Nest spots
    { x: 7.6, z: -0.8, rot: 0.2 },
    { x: 9.6, z: -1.4, rot: -0.4 },
    { x: 11.2, z: -0.8, rot: 0.5 },
    { x: 13.0, z: -1.4, rot: -0.2 },
  ];
  grassTuftCoords.forEach((tc) => {
    const tuft = new THREE.Group();
    tuft.position.set(tc.x, 0.17, tc.z);
    tuft.rotation.y = tc.rot;

    for (let b = -1; b <= 1; b++) {
      const blade = new THREE.Mesh(grassTuftGeo, matGrassTuft);
      blade.position.set(b * 0.05, 0.14, 0);
      blade.rotation.z = b * 0.28;
      blade.scale.set(0.9, 1.0 - Math.abs(b) * 0.15, 0.6);
      blade.castShadow = true;
      outlineEnv(blade, 0.03, buildingOutlineMat);
      tuft.add(blade);
    }
    worldGroup.add(tuft);
  });

  // 3. Delicate anime wildflower clusters
  const flowerPetalGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.02, 5);
  const flowerCoreGeo = new THREE.SphereGeometry(0.038, 8, 8);
  const flowerClusters = [
    { x: 3.4, z: 2.6, mat: matFlowerPetalYellow },
    { x: 4.6, z: 0.9, mat: matFlowerPetalBlue },
    { x: 5.3, z: -2.2, mat: matFlowerPetalPink },
    { x: 4.2, z: -5.8, mat: matFlowerPetalYellow },
    { x: 7.8, z: -5.8, mat: matFlowerPetalBlue },
    { x: 8.2, z: -2.0, mat: matFlowerPetalPink },
    { x: 11.4, z: -2.0, mat: matFlowerPetalYellow },
    { x: 5.2, z: 13.6, mat: matFlowerPetalBlue },
    { x: 8.5, z: 13.6, mat: matFlowerPetalPink },
  ];
  flowerClusters.forEach((fc) => {
    const cluster = new THREE.Group();
    cluster.position.set(fc.x, 0.18, fc.z);
    for (let f = 0; f < 3; f++) {
      const ang = (f / 3) * Math.PI * 2;
      const dist = 0.14;
      const petal = new THREE.Mesh(flowerPetalGeo, fc.mat);
      petal.position.set(Math.cos(ang) * dist, 0.01, Math.sin(ang) * dist);
      petal.rotation.y = ang + 0.3;
      cluster.add(petal);

      const core = new THREE.Mesh(flowerCoreGeo, matFlowerCore);
      core.position.set(Math.cos(ang) * dist, 0.03, Math.sin(ang) * dist);
      cluster.add(core);
    }
    worldGroup.add(cluster);
  });

  // 4. Pair of charming rounded ornamental park shrubs at the park gate
  const shrubConfigs = [
    { x: 3.6, z: 4.6, s: 0.65 },
    { x: 8.6, z: -5.0, s: 0.72 },
  ];
  shrubConfigs.forEach((sc) => {
    const shrub = new THREE.Mesh(roughen(new THREE.DodecahedronGeometry(sc.s, 2), 0.09, sc.x + sc.z), foliageMat2);
    shrub.position.set(sc.x, 0.17 + sc.s * 0.75, sc.z);
    shrub.scale.set(1.1, 0.85, 1.05);
    shrub.castShadow = true;
    shrub.receiveShadow = true;
    outlineEnv(shrub, 0.025, buildingOutlineMat);
    worldGroup.add(shrub);
    const shrubB = new THREE.Mesh(roughen(new THREE.DodecahedronGeometry(sc.s * 0.62, 2), 0.1, sc.x - sc.z + 2.2), foliageMat1);
    shrubB.position.set(sc.x + sc.s * 0.72, 0.15 + sc.s * 0.48, sc.z + sc.s * 0.38);
    shrubB.scale.set(1.05, 0.8, 1.0);
    shrubB.castShadow = true;
    shrubB.receiveShadow = true;
    outlineEnv(shrubB, 0.025, buildingOutlineMat);
    worldGroup.add(shrubB);
  });

  // 4. CITY BUILDINGS, ROOFTOP & BRICK ALLEYWAYS
  // Building A: Low Accessible Sunset Rooftop Pavilion (X in [-6..1], Z in [-15..-6], Height = 2.6m)
  // Applied wall_plaster.png with proportional box UVs
  const roofBuildingGeo = applyBoxUVs(new THREE.BoxGeometry(7.0, 2.6, 9.0), 7.0, 2.6, 9.0, 0.45);
  const roofBuilding = new THREE.Mesh(roofBuildingGeo, matWallPlaster);
  roofBuilding.position.set(-2.5, 1.3, -10.5);
  roofBuilding.castShadow = true;
  roofBuilding.receiveShadow = true;
  outlineEnv(roofBuilding, 0.015, buildingOutlineMat);
  worldGroup.add(roofBuilding);

  // Decorative roof cornice molding under deck with roof_terracotta.png
  const roofCorniceAGeo = applyBoxUVs(new THREE.BoxGeometry(7.4, 0.16, 9.4), 7.4, 0.16, 9.4, 0.45);
  const roofCorniceA = new THREE.Mesh(roofCorniceAGeo, matRoofTerracotta);
  roofCorniceA.position.set(-2.5, 2.52, -10.5);
  roofCorniceA.receiveShadow = true;
  outlineEnv(roofCorniceA, 0.012, buildingOutlineMat);
  worldGroup.add(roofCorniceA);

  // Plinth baseboard molding
  const roofPlinthAGeo = applyBoxUVs(new THREE.BoxGeometry(7.2, 0.35, 9.2), 7.2, 0.35, 9.2, 0.45);
  const roofPlinthA = new THREE.Mesh(roofPlinthAGeo, matTrimStone);
  roofPlinthA.position.set(-2.5, 0.20, -10.5);
  roofPlinthA.receiveShadow = true;
  worldGroup.add(roofPlinthA);

  // Rooftop Stone Ledge Rim (where Flicker perches at dusk!) with roof_terracotta.png
  const roofTopDeckGeo = applyBoxUVs(new THREE.BoxGeometry(7.4, 0.24, 9.4), 7.4, 0.24, 9.4, 0.45);
  const roofTopDeck = new THREE.Mesh(roofTopDeckGeo, matRoofTerracotta);
  roofTopDeck.position.set(-2.5, 2.62, -10.5);
  roofTopDeck.receiveShadow = true;
  outlineEnv(roofTopDeck, 0.015, buildingOutlineMat);
  worldGroup.add(roofTopDeck);

  // Windows on Building A: A few windows get window_glow.png (warm evening glow), rest stay dark plaster
  const winLitA = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), matWindowGlowTexture);
  winLitA.position.set(-0.8, 1.4, -5.98);
  outlineEnv(winLitA, 0.012, buildingOutlineMat);
  worldGroup.add(winLitA);

  const lintelA1 = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 0.10), matTrimStone);
  lintelA1.position.set(-0.8, 2.08, -5.94);
  worldGroup.add(lintelA1);
  const sillA1 = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 0.12), matTrimStone);
  sillA1.position.set(-0.8, 0.72, -5.94);
  worldGroup.add(sillA1);

  const winDarkA = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), matWindowDarkPlaster);
  winDarkA.position.set(-4.2, 1.4, -5.98);
  outlineEnv(winDarkA, 0.012, buildingOutlineMat);
  worldGroup.add(winDarkA);

  const lintelA2 = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 0.10), matTrimStone);
  lintelA2.position.set(-4.2, 2.08, -5.94);
  worldGroup.add(lintelA2);
  const sillA2 = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 0.12), matTrimStone);
  sillA2.position.set(-4.2, 0.72, -5.94);
  worldGroup.add(sillA2);

  // =========================================================================
  // STARTER ROOFTOP DRESSING (Starter rooftop only: y = 2.74, x in [-6.2..1.2], z in [-15.2..-5.8])
  // Ledge trim, AC unit, antenna, chimney, 3 potted plants, and warm string lights
  // Styled with toon materials and Flicker outline style (#2A1E17)
  // =========================================================================
  const rooftopGroup = new THREE.Group();
  const matLedgeTerracotta = new THREE.MeshToonMaterial({
    map: texRoofTerracotta,
    gradientMap,
    color: 0xffffff,
  });
  const matPotTerracotta = new THREE.MeshToonMaterial({
    map: texRoofTerracotta,
    gradientMap,
    color: 0xdf8458,
  });
  const matSoil = new THREE.MeshToonMaterial({
    color: 0x3d2817,
    gradientMap,
  });

  // 1. Ledge Trim (Parapet walls around outer roof edges, with opening for landing entrance)
  // South ledge (z = -5.8, x from -6.1 to 1.1)
  const parapetSouthGeo = applyBoxUVs(new THREE.BoxGeometry(7.2, 0.42, 0.22), 7.2, 0.42, 0.22, 0.45);
  const parapetSouth = new THREE.Mesh(parapetSouthGeo, matLedgeTerracotta);
  parapetSouth.position.set(-2.5, 2.74 + 0.21, -5.85);
  parapetSouth.castShadow = true;
  parapetSouth.receiveShadow = true;
  outlineEnv(parapetSouth, 0.015, buildingOutlineMat);
  rooftopGroup.add(parapetSouth);

  // West ledge (x = -6.15, z from -15.1 to -5.9)
  const parapetWestGeo = applyBoxUVs(new THREE.BoxGeometry(0.22, 0.56, 9.2), 0.22, 0.56, 9.2, 0.45);
  const parapetWest = new THREE.Mesh(parapetWestGeo, matLedgeTerracotta);
  parapetWest.position.set(-6.15, 2.74 + 0.28, -10.5);
  parapetWest.castShadow = true;
  parapetWest.receiveShadow = true;
  outlineEnv(parapetWest, 0.015, buildingOutlineMat);
  rooftopGroup.add(parapetWest);

  // North ledge (z = -15.15, x from -6.1 to 1.1)
  const parapetNorthGeo = applyBoxUVs(new THREE.BoxGeometry(7.2, 0.50, 0.22), 7.2, 0.50, 0.22, 0.45);
  const parapetNorth = new THREE.Mesh(parapetNorthGeo, matLedgeTerracotta);
  parapetNorth.position.set(-2.5, 2.74 + 0.25, -15.15);
  parapetNorth.castShadow = true;
  parapetNorth.receiveShadow = true;
  outlineEnv(parapetNorth, 0.015, buildingOutlineMat);
  rooftopGroup.add(parapetNorth);

  // East ledge - South section (x = 1.15, z from -5.9 to -11.0)
  const parapetEastSGeo = applyBoxUVs(new THREE.BoxGeometry(0.22, 0.42, 5.1), 0.22, 0.42, 5.1, 0.45);
  const parapetEastS = new THREE.Mesh(parapetEastSGeo, matLedgeTerracotta);
  parapetEastS.position.set(1.15, 2.74 + 0.21, -8.45);
  parapetEastS.castShadow = true;
  parapetEastS.receiveShadow = true;
  outlineEnv(parapetEastS, 0.015, buildingOutlineMat);
  rooftopGroup.add(parapetEastS);

  // East ledge - North section (x = 1.15, z from -13.8 to -15.1)
  const parapetEastNGeo = applyBoxUVs(new THREE.BoxGeometry(0.22, 0.42, 1.3), 0.22, 0.42, 1.3, 0.45);
  const parapetEastN = new THREE.Mesh(parapetEastNGeo, matLedgeTerracotta);
  parapetEastN.position.set(1.15, 2.74 + 0.21, -14.45);
  parapetEastN.castShadow = true;
  parapetEastN.receiveShadow = true;
  outlineEnv(parapetEastN, 0.015, buildingOutlineMat);
  rooftopGroup.add(parapetEastN);

  // 2. Rooftop AC Unit (near NW corner: x = -4.8, z = -13.6)
  const acGroup = new THREE.Group();
  acGroup.position.set(-4.8, 2.74, -13.6);

  const acRail1 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.12), matWood);
  acRail1.position.set(0, 0.04, -0.3);
  acGroup.add(acRail1);
  const acRail2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.12), matWood);
  acRail2.position.set(0, 0.04, 0.3);
  acGroup.add(acRail2);

  const acBody = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.82, 0.76), matMetal);
  acBody.position.y = 0.49;
  acBody.castShadow = true;
  acBody.receiveShadow = true;
  outlineEnv(acBody, 0.018, buildingOutlineMat);
  acGroup.add(acBody);

  const acFanRim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 16), matRoofSlate);
  acFanRim.position.set(0, 0.92, 0);
  outlineEnv(acFanRim, 0.012, buildingOutlineMat);
  acGroup.add(acFanRim);

  const acFanCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.06, 12), matTrimStone);
  acFanCenter.position.set(0, 0.94, 0);
  acGroup.add(acFanCenter);

  const acVent = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.04), matRoofSlate);
  acVent.position.set(0, 0.48, 0.39);
  acGroup.add(acVent);

  rooftopGroup.add(acGroup);
  colliders.push({
    minX: -5.5,
    maxX: -4.1,
    minZ: -14.1,
    maxZ: -13.1,
    maxY: 3.8,
  });

  // 3. Rooftop Antenna Mast (near SW corner: x = -5.2, z = -7.2)
  const antennaGroup = new THREE.Group();
  antennaGroup.position.set(-5.2, 2.74, -7.2);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 2.9, 8), matMetal);
  mast.position.y = 1.45;
  mast.castShadow = true;
  outlineEnv(mast, 0.012, buildingOutlineMat);
  antennaGroup.add(mast);

  for (let s = 0; s < 3; s++) {
    const ang = (s / 3) * Math.PI * 2;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.95, 6), matMetal);
    strut.position.set(Math.cos(ang) * 0.28, 0.42, Math.sin(ang) * 0.28);
    strut.rotation.x = Math.sin(ang) * 0.45;
    strut.rotation.z = -Math.cos(ang) * 0.45;
    outlineEnv(strut, 0.01, buildingOutlineMat);
    antennaGroup.add(strut);
  }

  const barConfigs = [
    { y: 2.75, len: 1.1 },
    { y: 2.45, len: 0.8 },
    { y: 2.15, len: 0.55 },
  ];
  barConfigs.forEach((b) => {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, b.len, 6), matMetal);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, b.y, 0);
    outlineEnv(bar, 0.01, buildingOutlineMat);
    antennaGroup.add(bar);
  });
  rooftopGroup.add(antennaGroup);

  // 4. Rooftop Chimney (along north ledge: x = -1.0, z = -14.4)
  const chimneyGroup = new THREE.Group();
  chimneyGroup.position.set(-1.0, 2.74, -14.4);

  const chimneyBodyGeo = applyBoxUVs(new THREE.BoxGeometry(0.9, 1.45, 0.8), 0.9, 1.45, 0.8, 0.5);
  const chimneyBody = new THREE.Mesh(chimneyBodyGeo, matBrickWarm);
  chimneyBody.position.y = 0.725;
  chimneyBody.castShadow = true;
  chimneyBody.receiveShadow = true;
  outlineEnv(chimneyBody, 0.015, buildingOutlineMat);
  chimneyGroup.add(chimneyBody);

  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.14, 0.95), matTrimStone);
  chimneyCap.position.y = 1.49;
  chimneyCap.castShadow = true;
  outlineEnv(chimneyCap, 0.015, buildingOutlineMat);
  chimneyGroup.add(chimneyCap);

  for (const fx of [-0.22, 0.22]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.38, 12), matRoofTerracotta);
    pot.position.set(fx, 1.72, 0);
    pot.castShadow = true;
    outlineEnv(pot, 0.012, buildingOutlineMat);
    chimneyGroup.add(pot);
  }
  rooftopGroup.add(chimneyGroup);
  colliders.push({
    minX: -1.5,
    maxX: -0.5,
    minZ: -14.9,
    maxZ: -13.9,
    maxY: 4.8,
  });

  // 5. 3 Potted Plants on the Rooftop
  const plantConfigs = [
    { x: -4.5, z: -6.5, s: 1.0 },
    { x: -0.6, z: -6.4, s: 0.9 },
    { x: -5.2, z: -11.0, s: 0.95 },
  ];
  plantConfigs.forEach((pc) => {
    const potGroup = new THREE.Group();
    potGroup.position.set(pc.x, 2.74, pc.z);
    potGroup.scale.setScalar(pc.s);

    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.20, 0.42, 14), matPotTerracotta);
    pot.position.y = 0.21;
    pot.castShadow = true;
    pot.receiveShadow = true;
    outlineEnv(pot, 0.015, buildingOutlineMat);
    potGroup.add(pot);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.08, 14), matPotTerracotta);
    rim.position.y = 0.40;
    rim.castShadow = true;
    outlineEnv(rim, 0.012, buildingOutlineMat);
    potGroup.add(rim);

    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 12), matSoil);
    soil.position.y = 0.40;
    potGroup.add(soil);

    const plantBush1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), foliageMat2);
    plantBush1.position.set(0, 0.58, 0);
    plantBush1.scale.set(1.1, 0.9, 1.05);
    plantBush1.castShadow = true;
    outlineEnv(plantBush1, 0.018, buildingOutlineMat);
    potGroup.add(plantBush1);

    const plantBush2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 1), foliageMat1);
    plantBush2.position.set(0.12, 0.72, 0.08);
    plantBush2.castShadow = true;
    outlineEnv(plantBush2, 0.015, buildingOutlineMat);
    potGroup.add(plantBush2);

    rooftopGroup.add(potGroup);
  });

  // 6. Rooftop String Lights with Warm-Emissive Bulbs
  const matRooftopBulb = new THREE.MeshBasicMaterial({ color: 0xffe17d });

  const lightPoleE = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.2, 8), matWood);
  lightPoleE.position.set(0.9, 2.74 + 1.1, -7.0);
  lightPoleE.castShadow = true;
  outlineEnv(lightPoleE, 0.012, buildingOutlineMat);
  rooftopGroup.add(lightPoleE);

  const lightPoleN = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.2, 8), matWood);
  lightPoleN.position.set(0.9, 2.74 + 1.1, -13.5);
  lightPoleN.castShadow = true;
  outlineEnv(lightPoleN, 0.012, buildingOutlineMat);
  rooftopGroup.add(lightPoleN);

  // Cable A: from Antenna top (-5.2, 5.0, -7.2) across to East Pole (0.9, 4.8, -7.0)
  const cableASegments = 10;
  for (let i = 0; i < cableASegments; i++) {
    const t0 = i / cableASegments;
    const t1 = (i + 1) / cableASegments;
    const x0 = THREE.MathUtils.lerp(-5.2, 0.9, t0);
    const z0 = THREE.MathUtils.lerp(-7.2, -7.0, t0);
    const y0 = THREE.MathUtils.lerp(5.0, 4.8, t0) - Math.sin(t0 * Math.PI) * 0.45;
    const x1 = THREE.MathUtils.lerp(-5.2, 0.9, t1);
    const z1 = THREE.MathUtils.lerp(-7.2, -7.0, t1);
    const y1 = THREE.MathUtils.lerp(5.0, 4.8, t1) - Math.sin(t1 * Math.PI) * 0.45;

    const p0 = new THREE.Vector3(x0, y0, z0);
    const p1 = new THREE.Vector3(x1, y1, z1);
    const dist = p0.distanceTo(p1);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, dist, 6), matMetal);
    seg.position.copy(p0).add(p1).multiplyScalar(0.5);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    rooftopGroup.add(seg);

    if (i > 0 && i < cableASegments && i % 2 === 0) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), matRooftopBulb);
      bulb.position.set(x0, y0 - 0.08, z0);
      rooftopGroup.add(bulb);
    }
  }

  // Cable B: from East Pole (0.9, 4.8, -7.0) to North Pole (0.9, 4.8, -13.5)
  const cableBSegments = 10;
  for (let i = 0; i < cableBSegments; i++) {
    const t0 = i / cableBSegments;
    const t1 = (i + 1) / cableBSegments;
    const x0 = 0.9;
    const z0 = THREE.MathUtils.lerp(-7.0, -13.5, t0);
    const y0 = 4.8 - Math.sin(t0 * Math.PI) * 0.42;
    const x1 = 0.9;
    const z1 = THREE.MathUtils.lerp(-7.0, -13.5, t1);
    const y1 = 4.8 - Math.sin(t1 * Math.PI) * 0.42;

    const p0 = new THREE.Vector3(x0, y0, z0);
    const p1 = new THREE.Vector3(x1, y1, z1);
    const dist = p0.distanceTo(p1);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, dist, 6), matMetal);
    seg.position.copy(p0).add(p1).multiplyScalar(0.5);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    rooftopGroup.add(seg);

    if (i > 0 && i < cableBSegments && i % 2 === 0) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), matRooftopBulb);
      bulb.position.set(x0, y0 - 0.08, z0);
      rooftopGroup.add(bulb);
    }
  }

  // Cable C: from North Pole (0.9, 4.8, -13.5) across to Chimney (-1.0, 4.4, -14.4)
  const cableCSegments = 6;
  for (let i = 0; i < cableCSegments; i++) {
    const t0 = i / cableCSegments;
    const t1 = (i + 1) / cableCSegments;
    const x0 = THREE.MathUtils.lerp(0.9, -1.0, t0);
    const z0 = THREE.MathUtils.lerp(-13.5, -14.4, t0);
    const y0 = THREE.MathUtils.lerp(4.8, 4.4, t0) - Math.sin(t0 * Math.PI) * 0.3;
    const x1 = THREE.MathUtils.lerp(0.9, -1.0, t1);
    const z1 = THREE.MathUtils.lerp(-13.5, -14.4, t1);
    const y1 = THREE.MathUtils.lerp(4.8, 4.4, t1) - Math.sin(t1 * Math.PI) * 0.3;

    const p0 = new THREE.Vector3(x0, y0, z0);
    const p1 = new THREE.Vector3(x1, y1, z1);
    const dist = p0.distanceTo(p1);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, dist, 6), matMetal);
    seg.position.copy(p0).add(p1).multiplyScalar(0.5);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    rooftopGroup.add(seg);

    if (i > 0 && i < cableCSegments && i % 2 === 0) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), matRooftopBulb);
      bulb.position.set(x0, y0 - 0.08, z0);
      rooftopGroup.add(bulb);
    }
  }

  worldGroup.add(rooftopGroup);

  // Charming Striped Storefront Awning in the Spawn Area (facing South into plaza)
  const awningGroup = new THREE.Group();
  awningGroup.position.set(-2.5, 2.2, -5.4);
  awningGroup.rotation.x = 0.24;

  const stripeCount = 6;
  const stripeWidth = 3.6 / stripeCount;
  for (let s = 0; s < stripeCount; s++) {
    const sMesh = new THREE.Mesh(
      new THREE.BoxGeometry(stripeWidth, 0.08, 1.3),
      s % 2 === 0 ? matAwningRed : matAwningCream
    );
    sMesh.position.set(-1.8 + (s + 0.5) * stripeWidth, 0, 0);
    sMesh.castShadow = true;
    awningGroup.add(sMesh);
  }
  // Awning scalloped front fringe
  const fringe = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 0.04), matAwningRed);
  fringe.position.set(0, -0.06, 0.65);
  awningGroup.add(fringe);

  worldGroup.add(awningGroup);

  // Entrance door under awning with window_glow.png
  const shopDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.1, 0.08), matWood);
  shopDoorFrame.position.set(-2.5, 1.05, -5.97);
  worldGroup.add(shopDoorFrame);

  const shopDoorGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.8), matWindowGlowTexture);
  shopDoorGlass.position.set(-2.5, 1.05, -5.92);
  worldGroup.add(shopDoorGlass);

  // Wide Walkable Wooden Ramp leading up to the Rooftop Ledge (X in [0.9..3.3], Z in [-13.5..-4.6])
  const rampGroup = new THREE.Group();
  const baseWedge = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 0.6), matWood);
  baseWedge.position.set(2.1, 0.08, -4.8);
  baseWedge.receiveShadow = true;
  rampGroup.add(baseWedge);

  const rampSteps = 18;
  for (let s = 0; s < rampSteps; s++) {
    const t = s / (rampSteps - 1);
    const stepZ = -5.4 - t * 6.0;
    const stepY = 0.14 + t * 2.56;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.42), matWood);
    plank.position.set(2.1, stepY, stepZ);
    plank.castShadow = true;
    plank.receiveShadow = true;
    rampGroup.add(plank);
  }
  const landing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 2.6), matWood);
  landing.position.set(2.1, 2.65, -12.4);
  landing.receiveShadow = true;
  rampGroup.add(landing);
  worldGroup.add(rampGroup);

  // Building B: Central Warm Brick Tower between Alleys (X in [-19.2..-11.8], Z in [-15..3])
  const brickTower = new THREE.Mesh(new THREE.BoxGeometry(7.0, 7.5, 18.0), matBrickWarm);
  brickTower.position.set(-15.5, 3.75, -6.0);
  brickTower.castShadow = true;
  brickTower.receiveShadow = true;
  worldGroup.add(brickTower);

  // Overhanging roof cornice eaves on Brick Tower
  const towerEaves = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.35, 18.6), matRoofSlate);
  towerEaves.position.set(-15.5, 7.55, -6.0);
  towerEaves.castShadow = true;
  towerEaves.receiveShadow = true;
  worldGroup.add(towerEaves);

// Setback upper tier for a stepped silhouette (visual only, above all walkable surfaces)
const towerUpper = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.0, 11.5), matBrickWarm);
towerUpper.position.set(-15.5, 8.70, -7.0);
towerUpper.castShadow = true;
towerUpper.receiveShadow = true;
outlineEnv(towerUpper, 0.015, buildingOutlineMat);
worldGroup.add(towerUpper);
const towerUpperCap = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.3, 12.1), matRoofSlate);
towerUpperCap.position.set(-15.5, 9.83, -7.0);
towerUpperCap.castShadow = true;
outlineEnv(towerUpperCap, 0.012, buildingOutlineMat);
worldGroup.add(towerUpperCap);

  // Mid-level decorative stringcourse molding
  const towerBand = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.18, 18.2), matTrimStone);
  towerBand.position.set(-15.5, 3.85, -6.0);
  towerBand.receiveShadow = true;
  worldGroup.add(towerBand);

  // Plinth baseboard molding
  const towerPlinth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.40, 18.2), matTrimStone);
  towerPlinth.position.set(-15.5, 0.22, -6.0);
  towerPlinth.receiveShadow = true;
  worldGroup.add(towerPlinth);

  colliders.push({
    minX: -19.0,
    maxX: -12.0,
    minZ: -15.0,
    maxZ: 3.0,
    maxY: 7.5,
  });

  // Glowing apartment windows on Brick Tower facing East Alley & West Alley with sills
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const winE = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.4), matWindowGlow);
      winE.rotation.y = Math.PI / 2;
      winE.position.set(-11.98, 2.4 + row * 2.6, -12 + col * 4.2);
      worldGroup.add(winE);

      const sillE = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 1.28), matTrimStone);
      sillE.position.set(-11.95, 1.65 + row * 2.6, -12 + col * 4.2);
      worldGroup.add(sillE);

      const winW = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.4), matWindowGlow);
      winW.rotation.y = -Math.PI / 2;
      winW.position.set(-19.02, 2.4 + row * 2.6, -12 + col * 4.2);
      worldGroup.add(winW);

      const sillW = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 1.28), matTrimStone);
      sillW.position.set(-19.05, 1.65 + row * 2.6, -12 + col * 4.2);
      worldGroup.add(sillW);
    }
  }

  // Building C: West City Building Facade (X in [-30..-24.4], Z in [-15..3])
  // Antique rose/ochre brick for distinct color variation
  const buildingC = new THREE.Mesh(new THREE.BoxGeometry(5.6, 7.5, 18.0), matBrickRose);
  buildingC.position.set(-27.2, 3.75, -6.0);
  buildingC.castShadow = true;
  buildingC.receiveShadow = true;
  worldGroup.add(buildingC);

  // Overhanging roof cornice eaves on Building C
  const buildingCEaves = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.35, 18.6), matRoofSlate);
  buildingCEaves.position.set(-27.2, 7.55, -6.0);
  buildingCEaves.castShadow = true;
  buildingCEaves.receiveShadow = true;
  worldGroup.add(buildingCEaves);

  // Mid-level decorative stringcourse molding
  const buildingCBand = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.18, 18.2), matTrimStone);
  buildingCBand.position.set(-27.2, 3.85, -6.0);
  buildingCBand.receiveShadow = true;
  worldGroup.add(buildingCBand);

  // Plinth baseboard molding
  const buildingCPlinth = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.40, 18.2), matTrimStone);
  buildingCPlinth.position.set(-27.2, 0.22, -6.0);
  buildingCPlinth.receiveShadow = true;
  worldGroup.add(buildingCPlinth);

  colliders.push({
    minX: -30.0,
    maxX: -24.4,
    minZ: -15.0,
    maxZ: 3.0,
    maxY: 7.5,
  });

  // Windows on Building C facing East into the new West Alley
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const winC = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.4), matWindowGlow);
      winC.rotation.y = Math.PI / 2;
      winC.position.set(-24.38, 2.4 + row * 2.6, -12 + col * 4.2);
      worldGroup.add(winC);

      const sillC = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 1.28), matTrimStone);
      sillC.position.set(-24.35, 1.65 + row * 2.6, -12 + col * 4.2);
      worldGroup.add(sillC);
    }
  }

  // North City Facades (North of Alleyways and Rooftop along Z in [-27..-19])
  const northNWGeo = applyBoxUVs(new THREE.BoxGeometry(15.0, 8.0, 8.0), 15.0, 8.0, 8.0, 0.45);
  const matSandstoneTextured = new THREE.MeshToonMaterial({ map: texWallPlaster, gradientMap, color: 0xfff3de });
  const northBuildingNW = new THREE.Mesh(northNWGeo, matSandstoneTextured);
  northBuildingNW.position.set(-21.5, 4.0, -23.0);
  northBuildingNW.castShadow = true;
  northBuildingNW.receiveShadow = true;
  worldGroup.add(northBuildingNW);

  // Overhanging roof cornice on North NW
  const northNWEaves = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.35, 8.6), matRoofSlate);
  northNWEaves.position.set(-21.5, 8.05, -23.0);
  northNWEaves.castShadow = true;
  worldGroup.add(northNWEaves);

  colliders.push({
    minX: -29.0,
    maxX: -14.0,
    minZ: -27.0,
    maxZ: -19.0,
    maxY: 8.0,
  });

  const northNCGeo = applyBoxUVs(new THREE.BoxGeometry(10.0, 6.5, 7.0), 10.0, 6.5, 7.0, 0.45);
  const northBuildingNC = new THREE.Mesh(northNCGeo, matWallPlaster);
  northBuildingNC.position.set(-2.5, 3.25, -22.5);
  northBuildingNC.castShadow = true;
  northBuildingNC.receiveShadow = true;
  outlineEnv(northBuildingNC, 0.015, buildingOutlineMat);
  worldGroup.add(northBuildingNC);

  // Overhanging roof cornice on North NC
  const northNCEavesGeo = applyBoxUVs(new THREE.BoxGeometry(10.6, 0.30, 7.6), 10.6, 0.30, 7.6, 0.45);
  const northNCEaves = new THREE.Mesh(northNCEavesGeo, matRoofTerracotta);
  northNCEaves.position.set(-2.5, 6.55, -22.5);
  northNCEaves.castShadow = true;
  outlineEnv(northNCEaves, 0.015, buildingOutlineMat);
  worldGroup.add(northNCEaves);

// Setback attic tier + terracotta cap for a stepped roofline (visual only)
const northNCAtticGeo = applyBoxUVs(new THREE.BoxGeometry(6.4, 1.8, 4.6), 6.4, 1.8, 4.6, 0.45);
const northNCAttic = new THREE.Mesh(northNCAtticGeo, matWallPlaster);
northNCAttic.position.set(-2.5, 7.55, -23.0);
northNCAttic.castShadow = true;
northNCAttic.receiveShadow = true;
outlineEnv(northNCAttic, 0.015, buildingOutlineMat);
worldGroup.add(northNCAttic);
const northNCAtticCapGeo = applyBoxUVs(new THREE.BoxGeometry(7.0, 0.26, 5.2), 7.0, 0.26, 5.2, 0.45);
const northNCAtticCap = new THREE.Mesh(northNCAtticCapGeo, matRoofTerracotta);
northNCAtticCap.position.set(-2.5, 8.55, -23.0);
northNCAtticCap.castShadow = true;
outlineEnv(northNCAtticCap, 0.012, buildingOutlineMat);
worldGroup.add(northNCAtticCap);

  colliders.push({
    minX: -7.5,
    maxX: 2.5,
    minZ: -26.0,
    maxZ: -19.0,
    maxY: 6.5,
  });

  // Windows on North buildings facing South with stone sills
  // wx = 0 (starter block) and one upper NW window get window_glow.png; rest stay dark plaster
  const northFacadeRows: Array<{ wx: number; wy: number; lit: boolean }> = [];
  for (const wx of [-26, -22, -18]) {
    northFacadeRows.push({ wx, wy: 2.5, lit: false }, { wx, wy: 4.75, lit: wx === -22 }, { wx, wy: 6.35, lit: false });
  }
  for (const wx of [-5, 0]) {
    northFacadeRows.push({ wx, wy: 2.5, lit: wx === 0 }, { wx, wy: 4.6, lit: false });
  }
  for (const w of northFacadeRows) {
    const winMat = w.lit ? matWindowGlowTexture : matWindowDarkPlaster;
    const frameN = new THREE.Mesh(new THREE.BoxGeometry(1.44, 1.64, 0.06), matTrimStone);
    frameN.position.set(w.wx, w.wy, -18.97);
    worldGroup.add(frameN);
    const winN = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.4), winMat);
    winN.position.set(w.wx, w.wy, -18.93);
    outlineEnv(winN, 0.012, buildingOutlineMat);
    worldGroup.add(winN);
    const sillN = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.12), matTrimStone);
    sillN.position.set(w.wx, w.wy - 0.75, -18.94);
    worldGroup.add(sillN);
  }

  // Stringcourse bands + corner pilasters break up the tall blank south facades
  const bandNW = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.18, 0.10), matTrimStone);
  bandNW.position.set(-21.5, 3.68, -18.96);
  bandNW.castShadow = true;
  worldGroup.add(bandNW);
  const bandNC = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.18, 0.10), matTrimStone);
  bandNC.position.set(-2.5, 3.62, -18.96);
  bandNC.castShadow = true;
  worldGroup.add(bandNC);
  const pilasterSpecs: Array<[number, number, number]> = [
    [-28.85, 8.0, 4.0],
    [-14.15, 8.0, 4.0],
    [-7.35, 6.5, 3.25],
    [2.35, 6.5, 3.25],
  ];
  for (const [px, ph, py] of pilasterSpecs) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.34, ph, 0.12), matTrimStone);
    pil.position.set(px, py, -18.95);
    pil.castShadow = true;
    worldGroup.add(pil);
  }

  // 5. BRICK ALLEYWAYS
  // Alleyway 1 (East Alley between Building B and Building A, X in [-12..-6])
  const alleyFloor1 = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.15, 19.0), matAlleyFloor);
  alleyFloor1.position.set(-9.0, 0.06, -5.5);
  alleyFloor1.receiveShadow = true;
  worldGroup.add(alleyFloor1);

  // Overhead warm string lights across Alley 1
  for (let sz = -13; sz <= 1; sz += 3.5) {
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 6.0, 6), matMetal);
    wire.rotation.z = Math.PI / 2;
    wire.position.set(-9.0, 3.4, sz);
    worldGroup.add(wire);

    for (const bx of [-10.8, -9.0, -7.2]) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), matLampBulb);
      bulb.position.set(bx, 3.3, sz);
      worldGroup.add(bulb);
    }
  }

  // Wooden crates in Alley 1
  const cratePositions1 = [
    { x: -11.1, z: -11.5, s: 0.9 },
    { x: -6.8, z: -8.2, s: 0.85 },
    { x: -11.2, z: -2.0, s: 0.95 },
  ];
  cratePositions1.forEach((cp) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(cp.s, cp.s, cp.s), matWood);
    crate.position.set(cp.x, 0.1 + cp.s / 2, cp.z);
    crate.castShadow = true;
    crate.receiveShadow = true;
    outlineEnv(crate, 0.02, buildingOutlineMat);
    worldGroup.add(crate);
  });

  // Alleyway 2 (Second West Alley between Building C and Building B, X in [-24.4..-19.2])
  const alleyFloor2 = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.15, 18.0), matAlleyFloor);
  alleyFloor2.position.set(-21.8, 0.06, -6.0);
  alleyFloor2.receiveShadow = true;
  worldGroup.add(alleyFloor2);

  // Overhead warm string lights across Alley 2
  for (let sz = -13; sz <= 0; sz += 4) {
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 5.2, 6), matMetal);
    wire.rotation.z = Math.PI / 2;
    wire.position.set(-21.8, 3.4, sz);
    worldGroup.add(wire);

    for (const bx of [-23.4, -21.8, -20.2]) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), matLampBulb);
      bulb.position.set(bx, 3.3, sz);
      worldGroup.add(bulb);
    }
  }

  // Wooden crates in Alley 2
  const cratePositions2 = [
    { x: -23.5, z: -11.5, s: 0.9 },
    { x: -20.0, z: -2.5, s: 0.85 },
    { x: -23.6, z: 0.5, s: 0.95 },
  ];
  cratePositions2.forEach((cp) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(cp.s, cp.s, cp.s), matWood);
    crate.position.set(cp.x, 0.1 + cp.s / 2, cp.z);
    crate.castShadow = true;
    crate.receiveShadow = true;
    outlineEnv(crate, 0.02, buildingOutlineMat);
    worldGroup.add(crate);
  });

  // Procedural radial glow sprite texture for anime lantern halos
  const makeLanternHaloTexture = () => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0.0, 'rgba(255, 250, 210, 0.95)');
      grad.addColorStop(0.28, 'rgba(255, 218, 120, 0.58)');
      grad.addColorStop(0.65, 'rgba(255, 165, 65, 0.18)');
      grad.addColorStop(1.0, 'rgba(255, 130, 35, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const lanternHaloTex = makeLanternHaloTexture();
  const lanternHaloMat = lanternHaloTex
    ? new THREE.SpriteMaterial({
        map: lanternHaloTex,
        color: 0xffe49e,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    : null;

  // Add soft halo to Park Lanterns as well
  if (lanternHaloMat) {
    parkLanternCoords.forEach((plc) => {
      const pHalo = new THREE.Sprite(lanternHaloMat);
      pHalo.position.set(plc.x, 2.63, plc.z);
      pHalo.scale.setScalar(1.45);
      worldGroup.add(pHalo);
    });
  }

  // 6. Dusk Street Lamp Posts (Original 5 + expanded street lamps)
  const lampPositions = [
    { x: -4.5, z: 6.8 },
    { x: 3.5, z: 6.8 },
    { x: 10.5, z: 6.8 },
    { x: -4.5, z: 15.8 },
    { x: 6.5, z: 15.8 },
    // Expanded street lamps
    { x: -22.0, z: 6.8 },
    { x: -14.5, z: 6.8 },
    { x: -22.0, z: 15.8 },
    { x: -14.5, z: 15.8 },
    { x: 18.5, z: 15.8 },
    { x: 26.0, z: 15.8 },
  ];
  lampPositions.forEach((lp) => {
    const lamp = new THREE.Group();
    lamp.position.set(lp.x, 0.1, lp.z);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.6, 12), matMetal);
    pole.position.y = 1.8;
    pole.castShadow = true;
    lamp.add(pole);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), matMetal);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.35, 3.5, 0);
    lamp.add(arm);

    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), matLampBulb);
    lantern.position.set(0.7, 3.35, 0);
    lamp.add(lantern);

    if (lanternHaloMat) {
      const halo = new THREE.Sprite(lanternHaloMat);
      halo.position.set(0.7, 3.35, 0);
      halo.scale.setScalar(1.65);
      lamp.add(halo);
    }

    worldGroup.add(lamp);
  });

  // 7. Layered Anime Forest Enclosure & Building Back Integration
  // Depth Layer 1 (Radius 30-36m): Perimeter forest tree line & dense undergrowth thickets
  // Depth Layer 2 (Radius 42-58m): Mid-distance forest canopy ridges in rich deeper green
  // Depth Layer 3 (Radius 68-98m): Distant mountain forest ridges in soft atmospheric teal-green
  // Building Back Integration: Clustered climbing ivy & tall foliage scaling bare walls of Building A and North Building

  // Materials for the layered forest depths
  const matMidForest = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      color: 0x325d26,
      gradientMap,
      emissive: new THREE.Color(0x0f240a),
      emissiveIntensity: 0.14,
    }),
    0x8fd66b,
    0.35
  );

  const matDistantMountainForest = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      color: 0x2e5244,
      gradientMap,
      emissive: new THREE.Color(0x10261f),
      emissiveIntensity: 0.16,
    }),
    0x82d8c0,
    0.28
  );

  // --- 7a. BUILDING BACK INTEGRATION (Soften & visually integrate bare walls facing the park) ---
  // Building A East wall (facing park, x ~ 1.15, z in [-15..-6])
  const buildingAIvyCoords = [
    { x: 1.25, y: 1.1, z: -6.8, r: 0.65, mat: foliageMat1 },
    { x: 1.28, y: 1.8, z: -7.5, r: 0.58, mat: foliageMat2 },
    { x: 1.24, y: 0.9, z: -8.8, r: 0.72, mat: foliageMat1 },
    { x: 1.30, y: 2.1, z: -9.5, r: 0.62, mat: foliageMat2 },
    { x: 1.25, y: 1.3, z: -10.8, r: 0.68, mat: foliageMat1 },
    { x: 1.28, y: 2.0, z: -12.2, r: 0.55, mat: foliageMat2 },
    { x: 1.25, y: 1.0, z: -13.5, r: 0.74, mat: foliageMat1 },
    { x: 1.29, y: 2.2, z: -14.2, r: 0.60, mat: foliageMat2 },
  ];
  buildingAIvyCoords.forEach((ic, idx) => {
    const geo = roughen(new THREE.DodecahedronGeometry(ic.r, 2), 0.14, idx * 3.7 + 1.2);
    const ivy = new THREE.Mesh(geo, ic.mat);
    ivy.position.set(ic.x, ic.y, ic.z);
    ivy.scale.set(0.65, 1.2, 1.15); // Flattened against wall
    ivy.castShadow = true;
    outlineEnv(ivy, 0.02, buildingOutlineMat);
    registerOcclusionFade(ivy);
    worldGroup.add(ivy);
  });

  // Tall slender cypress/poplar trees planted right along the east wall of Building A
  const buildingATreeCoords = [
    { x: 1.75, z: -8.2, h: 5.6 },
    { x: 1.80, z: -13.8, h: 6.2 },
  ];
  buildingATreeCoords.forEach((btc) => {
    const bTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 2.2, 10), matWood);
    bTrunk.position.set(btc.x, 1.1, btc.z);
    bTrunk.castShadow = true;
    outlineEnv(bTrunk, 0.015, buildingOutlineMat);
    worldGroup.add(bTrunk);

    const bCanopy1 = new THREE.Mesh(
      roughen(new THREE.ConeGeometry(1.2, btc.h * 0.75, 12), 0.15, btc.x * 2.1 + btc.z),
      foliageMat1
    );
    bCanopy1.position.set(btc.x, 1.8 + btc.h * 0.35, btc.z);
    bCanopy1.castShadow = true;
    outlineEnv(bCanopy1, 0.02, buildingOutlineMat);
    registerOcclusionFade(bCanopy1);
    worldGroup.add(bCanopy1);

    const bCanopy2 = new THREE.Mesh(
      roughen(new THREE.SphereGeometry(0.9, 12, 10), 0.14, btc.z * 1.7),
      foliageMat2
    );
    bCanopy2.position.set(btc.x + 0.12, 1.5 + btc.h * 0.65, btc.z - 0.1);
    bCanopy2.scale.set(0.85, 1.15, 0.85);
    outlineEnv(bCanopy2, 0.018, buildingOutlineMat);
    registerOcclusionFade(bCanopy2);
    worldGroup.add(bCanopy2);
  });

  // North Building NC East corner facing the park (x ~ 2.4, z ~ -19..-22)
  const northIvyCoords = [
    { x: 2.35, y: 1.2, z: -19.4, r: 0.75, mat: foliageMat1 },
    { x: 2.45, y: 2.2, z: -20.2, r: 0.65, mat: foliageMat2 },
    { x: 2.38, y: 1.5, z: -21.4, r: 0.72, mat: foliageMat1 },
    { x: 2.42, y: 3.0, z: -20.8, r: 0.58, mat: foliageMat2 },
  ];
  northIvyCoords.forEach((ic, idx) => {
    const geo = roughen(new THREE.DodecahedronGeometry(ic.r, 2), 0.15, idx * 2.9 + 7.4);
    const ivy = new THREE.Mesh(geo, ic.mat);
    ivy.position.set(ic.x, ic.y, ic.z);
    ivy.scale.set(0.68, 1.25, 1.1);
    ivy.castShadow = true;
    outlineEnv(ivy, 0.02, buildingOutlineMat);
    registerOcclusionFade(ivy);
    worldGroup.add(ivy);
  });

  // --- 7b. DEPTH LAYER 1: Perimeter Forest Line & Continuous Dense Undergrowth (Radius 30-36m) ---
  // Thick continuous undergrowth mounds (height 3.2m - 4.5m) to ensure zero low-angle void peeking
  const perimeterThicketSpecs = [
    // North perimeter thickets (z = -31.5)
    { x: -28, z: -31.5, rx: 7.5, rz: 3.0, h: 3.4 },
    { x: -14, z: -31.5, rx: 8.5, rz: 3.2, h: 3.8 },
    { x: 0, z: -31.5, rx: 9.0, rz: 3.5, h: 4.2 },
    { x: 14, z: -31.5, rx: 8.5, rz: 3.2, h: 3.9 },
    { x: 28, z: -31.5, rx: 7.5, rz: 3.0, h: 3.5 },
    // South perimeter thickets (z = 31.5)
    { x: -28, z: 31.5, rx: 7.5, rz: 3.0, h: 3.5 },
    { x: -14, z: 31.5, rx: 8.5, rz: 3.2, h: 4.0 },
    { x: 0, z: 31.5, rx: 9.0, rz: 3.4, h: 4.2 },
    { x: 14, z: 31.5, rx: 8.5, rz: 3.2, h: 3.8 },
    { x: 28, z: 31.5, rx: 7.5, rz: 3.0, h: 3.6 },
    // East perimeter thickets (x = 31.5)
    { x: 31.5, z: -26, rx: 3.2, rz: 8.0, h: 3.8 },
    { x: 31.5, z: -10, rx: 3.4, rz: 9.0, h: 4.2 },
    { x: 31.5, z: 6, rx: 3.4, rz: 9.0, h: 4.1 },
    { x: 31.5, z: 22, rx: 3.2, rz: 8.5, h: 3.9 },
    // West perimeter thickets (x = -31.5)
    { x: -31.5, z: -26, rx: 3.2, rz: 8.0, h: 3.6 },
    { x: -31.5, z: 22, rx: 3.2, rz: 8.5, h: 3.7 },
  ];
  perimeterThicketSpecs.forEach((th, idx) => {
    const geo = roughen(new THREE.DodecahedronGeometry(1, 2), 0.12, idx * 4.3 + 2.1);
    const thicket = new THREE.Mesh(geo, idx % 2 === 0 ? foliageMat1 : foliageMat2);
    thicket.position.set(th.x, th.h * 0.45, th.z);
    thicket.scale.set(th.rx, th.h * 0.55, th.rz);
    thicket.castShadow = true;
    outlineEnv(thicket, 0.02, buildingOutlineMat);
    worldGroup.add(thicket);
  });

  // Perimeter Tall Anime Trees (32 trees around playable perimeter)
  const perimeterTreeCoords: Array<{ x: number; z: number; h: number; r: number }> = [
    // East perimeter tree line (dense, facing park & meadow)
    { x: 33.0, z: -28.0, h: 10.2, r: 2.8 },
    { x: 32.5, z: -22.5, h: 11.5, r: 3.1 },
    { x: 33.2, z: -16.8, h: 12.2, r: 3.3 },
    { x: 32.8, z: -11.0, h: 10.8, r: 2.9 },
    { x: 33.5, z: -5.5, h: 12.0, r: 3.2 },
    { x: 32.6, z: 0.5, h: 11.2, r: 3.0 },
    { x: 33.2, z: 6.2, h: 12.5, r: 3.4 },
    { x: 32.8, z: 12.0, h: 11.0, r: 3.0 },
    { x: 33.4, z: 17.5, h: 12.2, r: 3.3 },
    { x: 32.5, z: 23.0, h: 10.5, r: 2.8 },
    { x: 33.0, z: 28.5, h: 11.6, r: 3.1 },
    // South perimeter tree line (dense, facing south meadow)
    { x: -28.0, z: 33.0, h: 10.5, r: 2.8 },
    { x: -22.5, z: 32.5, h: 11.2, r: 3.0 },
    { x: -16.5, z: 33.2, h: 12.0, r: 3.2 },
    { x: -11.0, z: 32.6, h: 10.8, r: 2.9 },
    { x: -5.0, z: 33.4, h: 12.4, r: 3.3 },
    { x: 1.0, z: 32.8, h: 11.5, r: 3.1 },
    { x: 7.0, z: 33.2, h: 12.2, r: 3.2 },
    { x: 13.0, z: 32.5, h: 10.9, r: 2.9 },
    { x: 19.0, z: 33.5, h: 12.5, r: 3.4 },
    { x: 25.0, z: 32.8, h: 11.2, r: 3.0 },
    // North perimeter tree line (dense behind north buildings)
    { x: -28.0, z: -33.0, h: 10.8, r: 2.9 },
    { x: -21.0, z: -33.5, h: 11.6, r: 3.1 },
    { x: -14.0, z: -32.8, h: 12.2, r: 3.3 },
    { x: -7.0, z: -33.2, h: 11.0, r: 2.9 },
    { x: 0.0, z: -33.5, h: 12.5, r: 3.4 },
    { x: 7.0, z: -32.8, h: 11.4, r: 3.1 },
    { x: 14.0, z: -33.2, h: 12.0, r: 3.2 },
    { x: 21.0, z: -32.6, h: 11.1, r: 3.0 },
    { x: 28.0, z: -33.4, h: 12.4, r: 3.3 },
    // West perimeter framing trees
    { x: -33.0, z: -28.0, h: 11.2, r: 3.0 },
    { x: -33.2, z: 26.0, h: 11.8, r: 3.2 },
  ];

  perimeterTreeCoords.forEach((ptc, idx) => {
    const pTree = new THREE.Group();
    pTree.position.set(ptc.x, 0, ptc.z);

    // Trunk
    const trunkH = ptc.h * 0.42;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.72, trunkH, 10), matWood);
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;
    outlineEnv(trunk, 0.02, buildingOutlineMat);
    pTree.add(trunk);

    // Multi-sphere roughened canopy
    const matA = idx % 2 === 0 ? foliageMat1 : foliageMat2;
    const matB = idx % 2 === 0 ? foliageMat2 : foliageMat1;

    const c1 = new THREE.Mesh(roughen(new THREE.SphereGeometry(ptc.r, 16, 14), 0.14, ptc.x * 1.3 + ptc.z), matA);
    c1.scale.set(1.2, 0.85, 1.15);
    c1.position.set(0, trunkH + ptc.r * 0.5, 0);
    c1.castShadow = true;
    outlineEnv(c1, 0.02, buildingOutlineMat);
    pTree.add(c1);

    const c2 = new THREE.Mesh(roughen(new THREE.SphereGeometry(ptc.r * 0.82, 14, 12), 0.15, ptc.z * 1.5), matB);
    c2.scale.set(0.95, 0.85, 0.95);
    c2.position.set(ptc.r * 0.35, trunkH + ptc.r * 1.1, ptc.r * 0.2);
    outlineEnv(c2, 0.02, buildingOutlineMat);
    pTree.add(c2);

    const c3 = new THREE.Mesh(roughen(new THREE.SphereGeometry(ptc.r * 0.72, 12, 10), 0.16, ptc.x * 2.1), matA);
    c3.scale.set(0.9, 0.8, 0.9);
    c3.position.set(-ptc.r * 0.35, trunkH + ptc.r * 0.95, -ptc.r * 0.25);
    outlineEnv(c3, 0.02, buildingOutlineMat);
    pTree.add(c3);

    worldGroup.add(pTree);
  });

  // --- 7c. DEPTH LAYER 2: Mid-Distance Forest Canopy Ridges (Radius 44-58m) ---
  // Taller dense canopy mounds in rich deeper green (heights 15m - 24m)
  const midForestCount = 26;
  for (let i = 0; i < midForestCount; i++) {
    const angle = (i / midForestCount) * Math.PI * 2 + ((i * 7) % 5) * 0.04;
    const dist = 45.0 + ((i * 11) % 6) * 2.2;
    const mx = Math.cos(angle) * dist;
    const mz = Math.sin(angle) * dist;
    const r = 6.5 + ((i * 13) % 5) * 0.85;
    const h = 16.0 + ((i * 17) % 7) * 1.2;

    const crownGeo = roughen(new THREE.SphereGeometry(r, 16, 12), 0.15, i * 3.4 + 5.2);
    const crown = new THREE.Mesh(crownGeo, matMidForest);
    crown.scale.set(1.25, 0.9, 1.2);
    crown.position.set(mx, h * 0.55, mz);
    crown.castShadow = true;
    worldGroup.add(crown);
  }

  // --- 7d. DEPTH LAYER 3: Distant Mountain Forest Ridges (Radius 70-98m) ---
  // Massive rolling forested mountain crests in atmospheric soft teal-green (heights 28m - 44m)
  const mountainCount = 18;
  for (let i = 0; i < mountainCount; i++) {
    const angle = (i / mountainCount) * Math.PI * 2 + (i % 3) * 0.06;
    const dist = 76.0 + ((i * 13) % 7) * 3.2;
    const mx = Math.cos(angle) * dist;
    const mz = Math.sin(angle) * dist;
    const w = 26.0 + ((i * 7) % 5) * 5.0;
    const h = 30.0 + ((i * 11) % 6) * 2.5;

    const mountainGeo = roughen(new THREE.SphereGeometry(w * 0.5, 18, 14), 0.12, i * 4.9 + 11.7);
    const mountain = new THREE.Mesh(mountainGeo, matDistantMountainForest);
    mountain.scale.set(1.6, (h / (w * 0.5)) * 0.85, 1.4);
    mountain.position.set(mx, h * 0.42, mz);
    worldGroup.add(mountain);
  }

  // 8. Genshin / 2.5D Anime Golden-Hour Sunbeams (Volumetric Light Shafts)
  if (typeof document !== 'undefined') {
    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 64;
    beamCanvas.height = 256;
    const bCtx = beamCanvas.getContext('2d');
    if (bCtx) {
      const bGrad = bCtx.createLinearGradient(0, 0, 0, 256);
      bGrad.addColorStop(0.0, 'rgba(255, 232, 165, 0.0)');
      bGrad.addColorStop(0.25, 'rgba(255, 224, 150, 0.16)');
      bGrad.addColorStop(0.65, 'rgba(255, 210, 130, 0.09)');
      bGrad.addColorStop(1.0, 'rgba(255, 195, 110, 0.0)');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(0, 0, 64, 256);
    }
    const beamTex = new THREE.CanvasTexture(beamCanvas);
    beamTex.colorSpace = THREE.SRGBColorSpace;
    const beamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    const sunBeams = [
      { x: -3.2, y: 7.2, z: -8.8, r: 2.1, h: 11.5 },
      { x: 9.5, y: 6.8, z: -6.5, r: 2.4, h: 12.0 },
      { x: 15.2, y: 6.5, z: -11.0, r: 2.0, h: 11.0 },
      { x: -1.5, y: 6.4, z: 3.5, r: 2.2, h: 11.0 },
    ];
    sunBeams.forEach((sb) => {
      const beamCone = new THREE.Mesh(
        new THREE.CylinderGeometry(sb.r * 0.45, sb.r, sb.h, 14, 1, true),
        beamMat
      );
      beamCone.position.set(sb.x, sb.y, sb.z);
      // Tilt along the golden-hour sun direction (-22, 16, 20)
      beamCone.rotation.z = -0.38;
      beamCone.rotation.x = 0.28;
      worldGroup.add(beamCone);
    });
  }

  // ============================================================================
  // 9. 3D SCULPTED FANTASY RPG MAP ARCHITECTURE & TERRAIN LANDMARKS
  // ============================================================================
  const matTimberDark = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      color: 0x4a2f1d,
      gradientMap,
      bumpMap: worldBumpTex,
      bumpScale: 0.035,
    }),
    0xf5c284,
    0.32
  );
  const matBrassAccent = enhanceAnimeToonMaterial(
    new THREE.MeshToonMaterial({
      color: 0xd99b26,
      gradientMap,
      emissive: new THREE.Color(0x452704),
      emissiveIntensity: 0.22,
    }),
    0xfff0b3,
    0.48
  );
  const matCrystalCyan = new THREE.MeshToonMaterial({
    color: 0x38bdf8,
    gradientMap,
    emissive: new THREE.Color(0x0284c7),
    emissiveIntensity: 0.72,
  });
  const matCrystalEmerald = new THREE.MeshToonMaterial({
    color: 0x34d399,
    gradientMap,
    emissive: new THREE.Color(0x059669),
    emissiveIntensity: 0.68,
  });
  const matCrystalAmber = new THREE.MeshToonMaterial({
    color: 0xfbbf24,
    gradientMap,
    emissive: new THREE.Color(0xd97706),
    emissiveIntensity: 0.85,
  });

  // 9A. CITY & ROOFTOP QUARTER: Half-Timbered Fantasy Beams, Stone Quoins & Rooftop Balustrade Finials
  const addBuildingQuoinsAndTimber = (
    cx: number,
    cz: number,
    w: number,
    h: number,
    d: number
  ) => {
    const detailGroup = new THREE.Group();
    detailGroup.position.set(cx, 0, cz);

    // Horizontal timber tie-beams along front & back facades
    const midBeamFront = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.14, 0.12), matTimberDark);
    midBeamFront.position.set(0, h * 0.52, d / 2 + 0.03);
    detailGroup.add(midBeamFront);

    const topBeamFront = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.16, 0.14), matTimberDark);
    topBeamFront.position.set(0, h - 0.12, d / 2 + 0.04);
    detailGroup.add(topBeamFront);

    // Vertical timber studs on front facade
    const studCount = Math.max(3, Math.floor(w / 2.2));
    for (let s = 0; s <= studCount; s++) {
      const sx = -w / 2 + (s / studCount) * w;
      const stud = new THREE.Mesh(new THREE.BoxGeometry(0.11, h - 0.2, 0.1), matTimberDark);
      stud.position.set(sx, h * 0.5, d / 2 + 0.02);
      detailGroup.add(stud);
    }

    // Alternating sculpted stone corner quoins on all 4 vertical edges
    const quoinCount = Math.floor(h / 0.52);
    const corners = [
      { x: -w / 2, z: d / 2 },
      { x: w / 2, z: d / 2 },
      { x: -w / 2, z: -d / 2 },
      { x: w / 2, z: -d / 2 },
    ];
    for (let q = 0; q < quoinCount; q++) {
      const qy = 0.28 + q * 0.52;
      const isLongX = q % 2 === 0;
      const qW = isLongX ? 0.36 : 0.24;
      const qD = isLongX ? 0.24 : 0.36;
      const qGeo = new THREE.BoxGeometry(qW, 0.36, qD);
      corners.forEach((c) => {
        const quoin = new THREE.Mesh(qGeo, matTrimStone);
        quoin.position.set(c.x, qy, c.z);
        detailGroup.add(quoin);
      });
    }
    worldGroup.add(detailGroup);
  };

  // Apply half-timber & stone quoins to Building A (Starter Rooftop), Building B (NestGym), and Building C
  addBuildingQuoinsAndTimber(-2.5, -10.5, 7.6, 2.7, 9.8);
  addBuildingQuoinsAndTimber(-15.4, -0.5, 6.2, 4.2, 9.8);
  addBuildingQuoinsAndTimber(-26.8, -0.5, 4.2, 4.6, 9.8);

  // Starter Rooftop Sculpted Stone Corner Pillars with Glowing Amber Resonance Orbs
  const rooftopPillars = [
    { x: -6.05, z: -15.15 },
    { x: 1.05, z: -15.15 },
    { x: -6.05, z: -5.85 },
    { x: 0.45, z: -5.85 },
  ];
  rooftopPillars.forEach((rp) => {
    const pillarGroup = new THREE.Group();
    pillarGroup.position.set(rp.x, 2.74, rp.z);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.42), matTrimStone);
    plinth.position.y = 0.09;
    pillarGroup.add(plinth);

    const shaft = outlineEnv(
      new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.56, 8), matSandstone),
      0.015,
      buildingOutlineMat
    );
    shaft.position.y = 0.44;
    pillarGroup.add(shaft);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.36), matTrimStone);
    cap.position.y = 0.76;
    pillarGroup.add(cap);

    const brassCradle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 8, 16), matBrassAccent);
    brassCradle.rotation.x = Math.PI / 2;
    brassCradle.position.y = 0.84;
    pillarGroup.add(brassCradle);

    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 1), matCrystalAmber);
    orb.position.y = 0.94;
    pillarGroup.add(orb);

    worldGroup.add(pillarGroup);
  });

  // 9B. PARK & STREAM QUARTER: Sculpted 3D Stone-and-Timber Footbridge, Crystal Outcrops & Tree Root Buttresses
  // Walkable bridge railings flanking the stepping-stone crossing at (16.8, 1.5)
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(16.8, 0.16, 1.5);

  // Subtle cambered timber deck planks flush with the path so walking across (16.8, 1.5) feels like a 3D bridge
  for (let p = -6; p <= 6; p++) {
    const px = p * 0.34;
    const archLift = Math.cos((p / 7) * (Math.PI * 0.5)) * 0.05;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 2.1), matWood);
    plank.position.set(px, archLift, 0);
    plank.receiveShadow = true;
    bridgeGroup.add(plank);
  }

  // North & South sculpted stone bridge parapets + curved timber handrails (outside the walking lane)
  [-1.18, 1.18].forEach((sideZ) => {
    [-2.1, 0, 2.1].forEach((postX, idx) => {
      const postH = idx === 1 ? 0.82 : 0.72;
      const stonePost = outlineEnv(
        new THREE.Mesh(new THREE.BoxGeometry(0.28, postH, 0.28), matTrimStone),
        0.014,
        buildingOutlineMat
      );
      stonePost.position.set(postX, postH * 0.5, sideZ);
      stonePost.castShadow = true;
      bridgeGroup.add(stonePost);

      const postCap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 4), matRoofSlate);
      postCap.rotation.y = Math.PI / 4;
      postCap.position.set(postX, postH + 0.08, sideZ);
      bridgeGroup.add(postCap);

      if (idx === 1) {
        // Glowing emerald lantern finial on the central bridge pillar
        const lanternGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matCrystalEmerald);
        lanternGem.position.set(postX, postH + 0.26, sideZ);
        bridgeGroup.add(lanternGem);
      }
    });

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.09, 0.12), matTimberDark);
    topRail.position.set(0, 0.64, sideZ);
    bridgeGroup.add(topRail);

    const midRail = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.07, 0.09), matWood);
    midRail.position.set(0, 0.38, sideZ);
    bridgeGroup.add(midRail);
  });
  worldGroup.add(bridgeGroup);

  // Sculpted 3D Crystal-Moss Outcrops along the Pond & Stream Banks
  const crystalClusters = [
    { x: 13.6, z: -9.8, scale: 1.0, mat: matCrystalCyan },
    { x: 19.2, z: -12.6, scale: 1.15, mat: matCrystalEmerald },
    { x: 15.1, z: -2.8, scale: 0.9, mat: matCrystalCyan },
    { x: 18.6, z: 5.8, scale: 1.05, mat: matCrystalEmerald },
    { x: 12.8, z: 14.2, scale: 0.95, mat: matCrystalCyan },
  ];
  crystalClusters.forEach((cc, cIdx) => {
    const cGroup = new THREE.Group();
    cGroup.position.set(cc.x, 0.16, cc.z);
    cGroup.rotation.y = cIdx * 1.1;

    const baseRock = new THREE.Mesh(
      roughen(new THREE.DodecahedronGeometry(0.34 * cc.scale, 1), 0.18, cIdx + 31),
      matGraniteRock
    );
    baseRock.scale.set(1.2, 0.65, 1.1);
    baseRock.position.y = 0.12;
    cGroup.add(baseRock);

    const mossPad = new THREE.Mesh(
      roughen(new THREE.SphereGeometry(0.28 * cc.scale, 8, 6), 0.15, cIdx + 71),
      matMossCap
    );
    mossPad.scale.set(1.15, 0.42, 1.1);
    mossPad.position.y = 0.22;
    cGroup.add(mossPad);

    // 3 angled hexagonal crystal spires
    const spireAngles = [
      { rx: 0.18, rz: -0.22, h: 0.58, r: 0.09, ox: -0.08, oz: 0.04 },
      { rx: -0.12, rz: 0.15, h: 0.76, r: 0.11, ox: 0.05, oz: -0.03 },
      { rx: 0.28, rz: 0.24, h: 0.44, r: 0.075, ox: 0.12, oz: 0.09 },
    ];
    spireAngles.forEach((sp) => {
      const spire = outlineEnv(
        new THREE.Mesh(new THREE.ConeGeometry(sp.r * cc.scale, sp.h * cc.scale, 6), cc.mat),
        0.012,
        buildingOutlineMat
      );
      spire.position.set(sp.ox * cc.scale, 0.22 + (sp.h * cc.scale) * 0.42, sp.oz * cc.scale);
      spire.rotation.set(sp.rx, 0, sp.rz);
      cGroup.add(spire);
    });

    worldGroup.add(cGroup);
  });

  // 9C. BRICK ALLEYWAYS: Overhead Brick-and-Timber Gothic Archways, Wrought-Iron Lanterns & Hooped Barrels
  const addAlleyArchway = (centerX: number, zPos: number, spanWidth: number) => {
    const archGroup = new THREE.Group();
    archGroup.position.set(centerX, 0, zPos);

    // Overhead timber crossbeam at Y = 3.85m (well above player & camera)
    const crossBeam = outlineEnv(
      new THREE.Mesh(new THREE.BoxGeometry(spanWidth, 0.26, 0.34), matTimberDark),
      0.016,
      buildingOutlineMat
    );
    crossBeam.position.set(0, 3.85, 0);
    crossBeam.castShadow = true;
    archGroup.add(crossBeam);

    // Left & right angled timber knee braces anchored to the brick walls
    [-1, 1].forEach((dir) => {
      const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.75, 0.32), matTrimStone);
      corbel.position.set(dir * (spanWidth * 0.5 - 0.16), 3.35, 0);
      archGroup.add(corbel);

      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 0.22), matTimberDark);
      brace.position.set(dir * (spanWidth * 0.5 - 0.52), 3.45, 0);
      brace.rotation.z = dir * 0.62;
      archGroup.add(brace);
    });

    // Centralstone keystone & hanging wrought-iron amber lantern
    const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.42), matTrimStone);
    keystone.position.set(0, 3.88, 0);
    archGroup.add(keystone);

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 6), matMetal);
    chain.position.set(0, 3.52, 0);
    archGroup.add(chain);

    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 6), matMetal);
    lanternCap.position.set(0, 3.28, 0);
    archGroup.add(lanternCap);

    const lanternCore = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.26, 6), matCrystalAmber);
    lanternCore.position.set(0, 3.12, 0);
    archGroup.add(lanternCore);

    worldGroup.add(archGroup);
  };

  // Span Alley 1 (x = -9.0) and Alley 2 (x = -21.8) with overhead fantasy RPG archways
  addAlleyArchway(-9.0, 2.2, 5.8);
  addAlleyArchway(-9.0, -3.2, 5.8);
  addAlleyArchway(-21.8, 2.2, 5.8);
  addAlleyArchway(-21.8, -3.2, 5.8);

  // Sculpted 3D Hooped Wooden Barrels tucked against the alley walls
  const barrelSpots = [
    { x: -6.9, z: -0.4, ry: 0.2 },
    { x: -11.3, z: 1.6, ry: -0.4 },
    { x: -19.2, z: 0.8, ry: 0.35 },
    { x: -24.1, z: -2.1, ry: -0.25 },
  ];
  barrelSpots.forEach((bs) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bs.x, 0.1, bs.z);
    bGroup.rotation.y = bs.ry;

    // Bulged barrel stave body using LatheGeometry
    const barrelPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.22, 0.0),
      new THREE.Vector2(0.27, 0.22),
      new THREE.Vector2(0.28, 0.36),
      new THREE.Vector2(0.26, 0.52),
      new THREE.Vector2(0.22, 0.68),
      new THREE.Vector2(0.0, 0.68),
    ];
    const barrelBody = outlineEnv(
      new THREE.Mesh(new THREE.LatheGeometry(barrelPts, 12), matWood),
      0.014,
      buildingOutlineMat
    );
    barrelBody.castShadow = true;
    barrelBody.receiveShadow = true;
    bGroup.add(barrelBody);

    // Iron barrel hoops
    [0.14, 0.54].forEach((hy) => {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.258, 0.018, 6, 16), matMetal);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      bGroup.add(hoop);
    });

    worldGroup.add(bGroup);
  });

  scene.add(worldGroup);

  /**
   * Computes exact ground or rooftop height at (x, z) so the player and pets walk smoothly
   */
  const getGroundHeightAt = (x: number, z: number): number => {
    // Rooftop Deck of Building A: X in [-6.2..1.2], Z in [-15.2..-5.8]
    if (x >= -6.2 && x <= 1.2 && z >= -15.2 && z <= -5.8) {
      return 2.74;
    }
    // Top Landing Platform connecting Ramp to Rooftop: X in [0.6..3.6], Z in [-13.7..-11.2]
    if (x >= 0.6 && x <= 3.6 && z >= -13.7 && z <= -11.2) {
      return 2.74;
    }
    // Walkable Wooden Ramp: X in [0.6..3.6], Z in [-11.2..-4.6]
    if (x >= 0.6 && x <= 3.6 && z >= -11.2 && z <= -4.6) {
      const t = (-4.6 - z) / 6.6; // Smooth 0 at sidewalk z=-4.6, 1 at top landing z=-11.2
      return 0.10 + THREE.MathUtils.clamp(t, 0, 1) * 2.64;
    }
    // Park Corner Lawn & extended park quarter (east & south meadow)
    if (
      (x >= 2.0 && z <= 6.5) ||
      (x >= 4.0 && z > 6.5 && z <= 28.5) ||
      (x >= 19.5 && z >= -28.5 && z <= 28.5)
    ) {
      return 0.17;
    }
    return 0.1;
  };

  /**
   * Returns which habitat zone (`city`, `park`, `alley`) a world coordinate belongs to.
   */
  const getHabitatAt = (x: number, z: number): HabitatId => {
    // Brick Alleys in the city quarter (East alley & West alley)
    if ((x <= -5.8 && x >= -12.2 && z < 4.5) || (x <= -18.8 && x >= -24.8 && z < 4.5)) {
      return 'alley';
    }
    // Park Corner & expanded park quarter (East lawn & South meadow)
    if ((x > 2.8 && z < 6.5) || (x > 4.0 && z >= 6.5 && z <= 28.5) || (x > 19.5 && z >= -28.5 && z <= 28.5)) {
      return 'park';
    }
    return 'city';
  };

  // Exactly 3 spawns per species (9 total) across the expanded world
  const spawnPoints: SpawnPoint[] = [
    // Flicker 1: Perched right on the accessible Sunset Rooftop Ledge!
    {
      id: 'spawn_flicker_rooftop',
      species: 'flicker',
      habitat: 'city',
      position: new THREE.Vector3(-2.2, 2.74, -8.5),
      wanderRadius: 2.2,
      elevationY: 2.74,
    },
    // Flicker 2: Near the warm street lamp post on the City Sidewalk
    {
      id: 'spawn_flicker_lamp',
      species: 'flicker',
      habitat: 'city',
      position: new THREE.Vector3(-3.8, 0.1, 5.5),
      wanderRadius: 2.6,
      elevationY: 0.1,
    },
    // Flicker 3: Perched near the new street lamp post in the expanded west street area
    {
      id: 'spawn_flicker_lamp2',
      species: 'flicker',
      habitat: 'city',
      position: new THREE.Vector3(-22.0, 0.1, 5.5),
      wanderRadius: 2.5,
      elevationY: 0.1,
    },
    // Mossle 1: Dozing under the mossy oak trees in the Park Corner
    {
      id: 'spawn_mossle_park_trees',
      species: 'mossle',
      habitat: 'park',
      position: new THREE.Vector3(11.2, 0.17, -4.5),
      wanderRadius: 2.4,
      elevationY: 0.17,
    },
    // Mossle 2: Resting near the tranquil Park Pond
    {
      id: 'spawn_mossle_pond',
      species: 'mossle',
      habitat: 'park',
      position: new THREE.Vector3(10.8, 0.17, -10.5),
      wanderRadius: 2.2,
      elevationY: 0.17,
    },
    // Mossle 3: Dozing in the new extended park meadow
    {
      id: 'spawn_mossle_meadow',
      species: 'mossle',
      habitat: 'park',
      position: new THREE.Vector3(20.5, 0.17, 14.0),
      wanderRadius: 2.4,
      elevationY: 0.17,
    },
    // Rustle 1: Scurrying in the warm string-lit Brick Alleyway
    {
      id: 'spawn_rustle_alley_south',
      species: 'rustle',
      habitat: 'alley',
      position: new THREE.Vector3(-9.0, 0.1, -3.5),
      wanderRadius: 2.3,
      elevationY: 0.1,
    },
    // Rustle 2: Deep in the Brick Alleyway near the wooden crates
    {
      id: 'spawn_rustle_alley_north',
      species: 'rustle',
      habitat: 'alley',
      position: new THREE.Vector3(-8.8, 0.1, -10.8),
      wanderRadius: 2.2,
      elevationY: 0.1,
    },
    // Rustle 3: Scurrying in the new west brick alley lane
    {
      id: 'spawn_rustle_alley_west',
      species: 'rustle',
      habitat: 'alley',
      position: new THREE.Vector3(-21.8, 0.1, -6.5),
      wanderRadius: 1.8,
      elevationY: 0.1,
    },
  ];

  return {
    worldGroup,
    occlusionFadeMeshes,
    colliders,
    spawnPoints,
    nestSpots,
    gymSpot,
    getGroundHeightAt,
    getHabitatAt,
  };
}
