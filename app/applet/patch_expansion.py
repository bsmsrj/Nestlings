import re

with open('src/App.tsx', 'r') as f:
    text = f.read()

# 1. Imports
import_insert = """import {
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
"""
text = text.replace("import { buildCityBlockWorld, SpawnPoint, NestSpotInfo } from './game/worldBuilder';", import_insert + "import { buildCityBlockWorld, SpawnPoint, NestSpotInfo } from './game/worldBuilder';")

# 2. Add state inside App component
state_find = "  const [dualElement50Test, setDualElement50TestState] = useState<boolean>(() => {"
state_insert = """  const [timeOfDay, setTimeOfDay] = useState<'sunset' | 'night' | 'dawn'>(() => {
    return (saveData as any).timeOfDay || 'sunset';
  });
  const timeOfDayRef = useRef<'sunset' | 'night' | 'dawn'>(timeOfDay);
  timeOfDayRef.current = timeOfDay;

  const [nearbyBush, setNearbyBush] = useState<{ id: string; label: string } | null>(null);
  const nearbyBushRef = useRef<{ id: string; label: string } | null>(null);
  nearbyBushRef.current = nearbyBush;

  const [bushMapData, setBushMapData] = useState<Array<{ id: string; x: number; z: number; harvested: boolean }>>([]);
  const [companionMapPos, setCompanionMapPos] = useState<{ x: number; z: number } | null>(null);

  const activeBaitRef = useRef<ActiveBaitTreat | null>(null);
  const activeToyBallRef = useRef<ActiveToyBall | null>(null);
  const companionInstanceRef = useRef<CompanionInstance | null>(null);
  const bushInstancesRef = useRef<Bush3DInstance[]>([]);
  const updateSkyAndLightingRef = useRef<((tod: 'sunset' | 'night' | 'dawn') => void) | null>(null);
  const spawnCompanionInSceneRef = useRef<((petId: string) => void) | null>(null);

"""
text = text.replace(state_find, state_insert + state_find)

# 3. Add methods to simControlsRef
sim_find = """    resetCamera: () => void;
    setCameraSubject: (subject: 'player' | 'pet') => void;
  } | null>(null);"""
sim_replace = """    resetCamera: () => void;
    setCameraSubject: (subject: 'player' | 'pet') => void;
    harvestBush: (bushId?: string) => void;
    tossBait: (itemId: string) => void;
    playFetch: () => void;
    petCompanion: () => void;
    selectCompanion: (petId: string) => void;
    toggleTimeOfDay: () => void;
  } | null>(null);"""
text = text.replace(sim_find, sim_replace)

with open('src/App.tsx', 'w') as f:
    f.write(text)

print("Patch step 1 applied successfully")
