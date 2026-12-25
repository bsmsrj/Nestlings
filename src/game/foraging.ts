import {sculpture,dice} from './art/palette';
import * as THREE from 'three';
import { ElementId } from '../core/rules';
import { createToonMaterial, createOutlineMesh } from './petModels';

export interface ForageItemDef {
  id: string;
  name: string;
  element?: ElementId;
  hexColor: string;
  badgeBg: string;
  icon: string;
  description: string;
  scentRadiusMeters: number;
}

export const FORAGE_ITEMS: Record<string, ForageItemDef> = {
  ember_berry: {
    id: 'ember_berry',
    name: 'Ember Berry',
    element: 'Ember',
    hexColor: '#EF4444',
    badgeBg: 'rgba(239, 68, 68, 0.2)',
    icon: '🍓',
    description: 'Warm spicy berry glowing with Ember heat. Toss near wild pets to lure them and freeze their startle meter.',
    scentRadiusMeters: 7.5,
  },
  tide_plum: {
    id: 'tide_plum',
    name: 'Tide Plum',
    element: 'Tide',
    hexColor: '#3B82F6',
    badgeBg: 'rgba(59, 130, 246, 0.2)',
    icon: '🫐',
    description: 'Crisp juicy plum radiating oceanic mist. Lures wild pets and reduces wariness significantly.',
    scentRadiusMeters: 7.5,
  },
  moss_nut: {
    id: 'moss_nut',
    name: 'Moss Nut',
    element: 'Moss',
    hexColor: '#10B981',
    badgeBg: 'rgba(16, 185, 129, 0.2)',
    icon: '🌰',
    description: 'Earthy, nutrient-dense seed favored by park critters. Keeps wild pets calmly snacking while you sneak up.',
    scentRadiusMeters: 7.0,
  },
  spark_currant: {
    id: 'spark_currant',
    name: 'Spark Currant',
    element: 'Spark',
    hexColor: '#A855F7',
    badgeBg: 'rgba(168, 85, 247, 0.2)',
    icon: '🍇',
    description: 'Zesty berry crackling with gentle static electricity. Entices curious Flickers from afar.',
    scentRadiusMeters: 8.0,
  },
  dust_acorn: {
    id: 'dust_acorn',
    name: 'Dust Acorn',
    element: 'Dust',
    hexColor: '#F59E0B',
    badgeBg: 'rgba(245, 158, 11, 0.2)',
    icon: '🥜',
    description: 'Golden grounded acorn with a sweet sandy aroma. A reliable universal treat loved by all species.',
    scentRadiusMeters: 7.2,
  },
  bouncy_ball: {
    id: 'bouncy_ball',
    name: 'Bouncy Star Ball',
    hexColor: '#FBBF24',
    badgeBg: 'rgba(251, 191, 36, 0.2)',
    icon: '🎾',
    description: 'A soft colorful rubber ball. Toss it in the 3D world to play fetch with your companion and boost bond XP!',
    scentRadiusMeters: 0,
  },
};

export interface ForageBushSpot {
  id: string;
  label: string;
  x: number;
  z: number;
  elevationY: number;
  possibleItems: string[];
}

export const FORAGE_SPOTS: ForageBushSpot[] = [
  {
    id: 'spot_pond_edge',
    label: 'Pondside Shrub',
    x: 8.5,
    z: -4.5,
    elevationY: 0.17,
    possibleItems: ['tide_plum', 'moss_nut'],
  },
  {
    id: 'spot_park_grove',
    label: 'Park Grove Bush',
    x: 18.86,
    z: -9.5,
    elevationY: 0.17,
    possibleItems: ['moss_nut', 'dust_acorn', 'ember_berry'],
  },
  {
    id: 'spot_south_lawn',
    label: 'Sunlit Lawn Shrub',
    x: 14.0,
    z: 2.0,
    elevationY: 0.17,
    possibleItems: ['dust_acorn', 'ember_berry', 'spark_currant'],
  },
  {
    id: 'spot_brick_alley',
    label: 'Alley Moss Cache',
    x: -11.0,
    z: -3.5,
    elevationY: 0.1,
    possibleItems: ['spark_currant', 'dust_acorn'],
  },
  {
    id: 'spot_plaza_planter',
    label: 'Plaza Stone Planter',
    x: -3.5,
    z: 3.5,
    elevationY: 0.1,
    possibleItems: ['ember_berry', 'tide_plum'],
  },
];

export interface Bush3DInstance {
  spot: ForageBushSpot;
  group: THREE.Group;
  foliageMeshes: THREE.Mesh[];
  berrySprites: THREE.Mesh[];
  sparkleGroup: THREE.Group;
  harvested: boolean;
  respawnTimer: number;
  rustleTimer: number;
}

/**
 * Creates a procedural 3D foraging bush with stylized leafy clusters, glowing berry dots, and ambient sparkle.
 */
export function create3DBush(spot: ForageBushSpot): Bush3DInstance {
  const group = new THREE.Group();
  group.position.set(spot.x, spot.elevationY, spot.z);

  const foliageMeshes: THREE.Mesh[] = [];
  const berrySprites: THREE.Mesh[] = [];
  const sparkleGroup = new THREE.Group();

  const foliageTex = typeof document !== 'undefined' ? new THREE.TextureLoader().load('/foliage_v2.png') : null;
  if (foliageTex) {
    foliageTex.colorSpace = THREE.SRGBColorSpace;
    foliageTex.wrapS = THREE.RepeatWrapping;
    foliageTex.wrapT = THREE.RepeatWrapping;
    foliageTex.repeat.set(2, 2);
  }
  const leafMat = createToonMaterial('#b6ec81', foliageTex ? { map: foliageTex } : undefined);
  const stemMat = createToonMaterial('#6e4c34');

  // Base stem
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.5, 8), stemMat);
  stem.position.y = 0.25;
  stem.castShadow = true;
  group.add(stem);
  createOutlineMesh(stem, 0.04);

  // 3-part leafy cluster
  const clusterConfigs = [
    { x: 0, y: 0.58, z: 0, r: 0.48 },
    { x: -0.22, y: 0.46, z: 0.15, r: 0.36 },
    { x: 0.24, y: 0.48, z: -0.12, r: 0.38 },
  ];

  clusterConfigs.forEach((c) => {
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(c.r, 1), leafMat);
    mesh.position.set(c.x, c.y, c.z);
    mesh.scale.set(1.05, 0.88, 1.05);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    createOutlineMesh(mesh, 0.04);
    foliageMeshes.push(mesh);
  });

  const {place,finish}=sculpture(group), rng=dice(31427);
  if(spot.id==='spot_plaza_planter'){
    place(new THREE.CylinderGeometry(.43,.32,.39,12),0xaa5536,0,.2,0);
    place(new THREE.CylinderGeometry(.46,.46,.08,12),0xf1a670,0,.345,0);
    place(new THREE.CylinderGeometry(.39,.39,.025,12),0x41261e,0,.392,0);
  }
  for(let i=0;i<120;i++){
    const y=rng()*1.61-.61, a=i*2.4, r=.46*Math.sqrt(1-y*y);
    place(new THREE.OctahedronGeometry(.126).scale(.65,.21,1.37).rotateZ(a).rotateX(-y*.62).rotateY(a),
      [0x669532,0x408349,0x89b31e,0x337548][i%4],r*Math.sin(a),.577+y*.409,r*Math.cos(a));
  }
  finish();
  // Little colored berry dots peeking out
  const berryGeo = new THREE.SphereGeometry(0.089, 8, 8);
  const berryMat = createToonMaterial('#f59e0b', {
    emissive: '#ea580c',
    emissiveIntensity: 0.36,
  });

  const berryOffsets = [
    { x: .39, y: .59, z: .326 },
    { x: -.32, y: .68, z: .421 },
    { x: -.09, y: .803, z: .44 },
    { x: .18, y: .51, z: -.519 },
    { x: -.34, y: .81, z: -.28 },
    { x: .19, y: .952, z: .17 },
  ];

  berryOffsets.forEach((pos) => {
    const bMesh = new THREE.Mesh(berryGeo, berryMat);
    bMesh.position.set(pos.x*1.116, pos.y+.04, pos.z*1.116);
    const calyx=new THREE.Mesh(new THREE.OctahedronGeometry(.047).scale(1,.4,1),leafMat);
    calyx.position.y=.085;bMesh.add(calyx);
    group.add(bMesh);
    berrySprites.push(bMesh);
  });

  // Ambient harvest sparkle particles
  const sparkGeo = new THREE.OctahedronGeometry(0.035, 0);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0x6ee7b7, transparent: true, opacity: 0.8 });
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(sparkGeo, sparkMat);
    const ang = (i / 4) * Math.PI * 2;
    sp.position.set(Math.cos(ang) * 0.4, 0.65 + (i % 2) * 0.18, Math.sin(ang) * 0.4);
    sparkleGroup.add(sp);
  }
  group.add(sparkleGroup);

  return {
    spot,
    group,
    foliageMeshes,
    berrySprites,
    sparkleGroup,
    harvested: false,
    respawnTimer: 0,
    rustleTimer: 0,
  };
}

export interface ActiveBaitTreat {
  id: string;
  itemId: string;
  position: THREE.Vector3;
  groundY: number;
  meshGroup: THREE.Group;
  scentRingMesh: THREE.Mesh;
  durationRemaining: number;
  scentRadius: number;
  consumed: boolean;
  attractedPetSpawnId: string | null;
}

export interface ActiveToyBall {
  id: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  meshGroup: THREE.Group;
  bounces: number;
  isRetrieved: boolean;
  fetchTimer: number;
}
