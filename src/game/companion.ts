import {applyForm} from './formDetails';
import {growth} from '../core/forms';
import * as THREE from 'three';
import { OwnedPet } from '../core/rules';
import { AnimatedPetRig, createPetModel, SPECIES_WORLD_SCALE } from './petModels';

export interface BondLevelInfo {
  level: number;
  title: string;
  minXp: number;
  maxXp: number;
  perkDescription: string;
}

export const BOND_LEVELS: BondLevelInfo[] = [
  {
    level: 1,
    title: 'Acquaintance',
    minXp: 0,
    maxXp: 50,
    perkDescription: 'Your companion is getting to know you. Follows curiously behind you.',
  },
  {
    level: 2,
    title: 'Companion',
    minXp: 50,
    maxXp: 150,
    perkDescription: 'Calm synergy: Expands the Resonance Ring sweet spot by +5%.',
  },
  {
    level: 3,
    title: 'Trusted Friend',
    minXp: 150,
    maxXp: 300,
    perkDescription: 'Keen Scent: Companion chirps and hops alertly when foraging bushes are nearby.',
  },
  {
    level: 4,
    title: 'Soulbound Partner',
    minXp: 300,
    maxXp: 500,
    perkDescription: 'Soothing Aura: Nearby wild pet startle rate slows by 25%.',
  },
  {
    level: 5,
    title: 'Legendary Bond',
    minXp: 500,
    maxXp: 1000,
    perkDescription: 'Master Harmony: Grants permanent companionship warmth.',
  },
];

export function getBondLevel(bondXp: number): BondLevelInfo {
  for (let i = BOND_LEVELS.length - 1; i >= 0; i--) {
    if (bondXp >= BOND_LEVELS[i].minXp) {
      return BOND_LEVELS[i];
    }
  }
  return BOND_LEVELS[0];
}

export interface CompanionInstance {
  pet: OwnedPet;
  rig: AnimatedPetRig;
  currentPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  velocity: THREE.Vector3;
  bondXp: number;
  bondLevel: number;
  state: 'following' | 'sitting' | 'alert' | 'fetching' | 'celebrating';
  stateTimer: number;
  heartParticles: {
    mesh: THREE.Mesh;
    velocity: THREE.Vector3;
    life: number;
    maxLife: number;
  }[];
}

/**
 * Creates an active companion follower pet instance.
 */
export function createCompanionFollower(
  pet: OwnedPet,
  initialPos: THREE.Vector3,
  scene: THREE.Scene,
  initialBondXp: number = 0
): CompanionInstance {
  const rig = createPetModel(pet.species, pet.eyeColour, pet.variant, pet.eyeColour2,pet.evolutionStage);
  applyForm(rig,pet.evolutionStage,pet.gender);
  rig.group.position.copy(initialPos);
  rig.group.scale.setScalar(growth(pet) * (SPECIES_WORLD_SCALE[pet.species] ?? 1)); // Companion factor on the per-species world scale
  scene.add(rig.group);

  const heartGeo = new THREE.OctahedronGeometry(0.08, 0);
  const heartMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0 });
  const heartParticles: CompanionInstance['heartParticles'] = [];

  for (let i = 0; i < 14; i++) {
    const mesh = new THREE.Mesh(heartGeo, heartMat.clone());
    mesh.visible = false;
    scene.add(mesh);
    heartParticles.push({
      mesh,
      velocity: new THREE.Vector3(),
      life: 0,
      maxLife: 1.0,
    });
  }

  const bondInfo = getBondLevel(initialBondXp);

  return {
    pet,
    rig,
    currentPos: initialPos.clone(),
    targetPos: initialPos.clone(),
    velocity: new THREE.Vector3(),
    bondXp: initialBondXp,
    bondLevel: bondInfo.level,
    state: 'following',
    stateTimer: 0,
    heartParticles,
  };
}

/**
 * Spawns floating heart bursts above the companion upon petting or successful fetch.
 */
export function triggerHeartBurst(companion: CompanionInstance): void {
  companion.heartParticles.forEach((p, idx) => {
    p.mesh.position.copy(companion.rig.group.position);
    p.mesh.position.y += 0.85 + (idx % 3) * 0.12;
    const ang = (idx / companion.heartParticles.length) * Math.PI * 2;
    const spd = 0.5 + (idx % 3) * 0.4;
    p.velocity.set(Math.cos(ang) * spd, 1.4 + (idx % 2) * 0.6, Math.sin(ang) * spd);
    p.life = 0.001;
    p.maxLife = 0.85 + (idx % 3) * 0.15;
    (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.95;
    p.mesh.visible = true;
  });
}
