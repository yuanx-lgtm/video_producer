import { createSquareArena } from "../../component/index.js";
import { DUELIST_DEFS, createDuelist } from "./characters.js";

export function createInitialState({ seed, duration, random }) {
  const arena = createSquareArena({ x: 360, y: 684, size: 622, safePadding: 24 });
  const state = {
    status: "running",
    seed,
    duration,
    elapsed: 0,
    endedAt: null,
    endReason: null,
    winner: null,
    arena,
    fighters: [],
    neutralBlades: [],
    projectiles: [],
    effects: [],
    particles: [],
    events: [],
    spawnClock: 0,
    nextSpawnIn: random.range(0.65, 1.25),
    bladeCounter: 0,
    recentBladeTypes: [],
    pendingRingout: null,
    shake: 0,
  };

  state.fighters = [
    createDuelist(DUELIST_DEFS[0], random, arena, Math.PI),
    createDuelist(DUELIST_DEFS[1], random, arena, 0),
  ];

  return state;
}
