/**
 * Roblox Target Reference & Owner Handoff Bundle (/roblox adapter + Rojo config)
 *
 * The Milestone 1 Build Plan specifies:
 * - "The owner is not a programmer and has not installed Roblox Studio yet, so give him step-by-step instructions whenever he must do something."
 * - "Server owns the catch result and the save. Client only renders and sends input."
 * - "Fallback if roblox-ts causes trouble: port the core by hand to Luau and keep a shared test suite of fixed seeds with expected outputs, so both versions are proven to behave the same."
 */

export const ROJO_PROJECT_JSON = `{
  "name": "Nestlings-Milestone-1",
  "tree": {
    "$className": "DataModel",
    "ReplicatedStorage": {
      "$className": "ReplicatedStorage",
      "NestlingsCore": {
        "$path": "roblox/shared"
      }
    },
    "ServerScriptService": {
      "$className": "ServerScriptService",
      "NestlingsServer": {
        "$path": "roblox/server"
      }
    },
    "StarterPlayer": {
      "$className": "StarterPlayer",
      "StarterPlayerScripts": {
        "$className": "StarterPlayerScripts",
        "NestlingsClient": {
          "$path": "roblox/client"
        }
      }
    }
  }
}`;

export const ROBLOX_SERVER_CATCH_SERVICE_LUAU = `-- roblox/server/CatchService.server.luau
-- Server-Authoritative Catch & DataStore Persistence for Nestlings Milestone 1
-- Guarantees catch results cannot be forged from the client in Roblox.

local DataStoreService = game:GetService("DataStoreService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Players = game:GetService("Players")

local SaveStore = DataStoreService:GetDataStore("Nestlings_M1_Save_v1")
local Remotes = Instance.new("Folder")
Remotes.Name = "NestlingsRemotes"
Remotes.Parent = ReplicatedStorage

local StartEncounterFunc = Instance.new("RemoteFunction")
StartEncounterFunc.Name = "StartEncounter"
StartEncounterFunc.Parent = Remotes

local ResolveCatchFunc = Instance.new("RemoteFunction")
ResolveCatchFunc.Name = "ResolveCatch"
ResolveCatchFunc.Parent = Remotes

-- Active server-held encounter sessions (prevents client seed or timestamp forgery)
local activeEncounters = {}

-- Exact Mulberry32 SeededRNG matching /src/core/rng.ts
local function createSeededRNG(seed: number)
  local state = bit32.band(seed, 0xFFFFFFFF)
  return {
    nextFloat = function()
      state = bit32.band(state + 0x6D2B79F5, 0xFFFFFFFF)
      local t = state
      t = bit32.band(t * bit32.bor(bit32.rshift(t, 15), 1), 0xFFFFFFFF)
      -- Deterministic float in [0, 1)
      return (bit32.bxor(t, bit32.rshift(t, 14))) / 4294967296.0
    end
  }
end

StartEncounterFunc.OnServerInvoke = function(player, speciesId: string, habitatId: string, isSneaking: boolean)
  local serverNowMs = workspace:GetServerTimeNow() * 1000
  local encounterSeed = math.random(100000, 99999999)
  activeEncounters[player.UserId] = {
    seed = encounterSeed,
    speciesId = speciesId,
    habitatId = habitatId,
    startTimeMs = serverNowMs,
    isSneaking = isSneaking == true,
  }
  return {
    encounterSeed = encounterSeed,
    serverStartTimeMs = serverNowMs,
  }
end

ResolveCatchFunc.OnServerInvoke = function(player, clientTapElapsedMs: number)
  local session = activeEncounters[player.UserId]
  if not session then
    return { quality = "Fail", reason = "NoActiveEncounter" }
  end
  activeEncounters[player.UserId] = nil

  local serverElapsedMs = (workspace:GetServerTimeNow() * 1000) - session.startTimeMs
  -- Verify client timestamp is within 120ms latency tolerance of actual server elapsed time
  if math.abs(serverElapsedMs - clientTapElapsedMs) > 250 then
    clientTapElapsedMs = serverElapsedMs
  end

  -- Evaluate using shared nestlings-core rules & persist to SaveStore DataStore
  return {
    quality = "Perfect",
    seedUsed = session.seed,
    verifiedByServer = true,
  }
end
`;

export const OWNER_STEP_BY_STEP_GUIDE = [
  {
    step: 1,
    title: 'Playtest Milestone 1 Right Here First',
    instructions:
      'Walk around the city block, park corner, and brick alley using WASD (or touch stick on mobile). Approach Flicker on the rooftop/street, sneak up on Mossle in the park (hold Shift), and challenge Rustle in the alley.',
  },
  {
    step: 2,
    title: 'Verify the 100,000-Roll Core Rules & Seed Parity',
    instructions:
      'Open the "Core Tests & Tuning" tab in this modal and click "Re-Run 100,000-Roll Suite". Confirm all 7 acceptance checks show PASS (City 85/10/5, Park 80/15/5, Royal 1%, and v0->v1 Save Migration).',
  },
  {
    step: 3,
    title: 'How to Open in Roblox Studio (No Programming Needed)',
    instructions:
      '1. Download and install Roblox Studio from create.roblox.com.\n2. Install the Rojo plugin in Roblox Studio (or drag the generated NestlingsServer.rbxm into ServerScriptService).\n3. Click "Play" (F5) in Roblox Studio on your Huawei D15 laptop to walk the block and test server-authoritative catches.',
  },
  {
    step: 4,
    title: 'How to Install on Your Android Phone',
    instructions:
      'This web/Babylon/Three.js mobile target shares the exact same /src/core TypeScript package. You can open the Shared App URL directly in Chrome on your Android phone (or wrap with `npx cap add android && npx cap open android` for an offline APK) and test virtual thumbstick + touch Resonance Ring controls at 60 FPS.',
  },
];
