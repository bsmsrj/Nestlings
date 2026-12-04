/**
 * Pure deterministic Seeded RNG (Mulberry32) for nestlings-core.
 * Zero engine imports; produces identical sequences in TypeScript (Mobile/Web) and Luau (Roblox).
 */
export class SeededRNG {
  private state: number;
  public readonly initialSeed: number;

  constructor(seed: number) {
    this.initialSeed = seed >>> 0;
    this.state = seed >>> 0;
  }

  /**
   * Returns a deterministic float in [0, 1)
   */
  public nextFloat(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Returns a deterministic integer in [min, max] inclusive
   */
  public nextInt(min: number, max: number): number {
    return Math.floor(this.nextFloat() * (max - min + 1)) + min;
  }

  /**
   * Creates a child RNG forked with a numeric salt
   */
  public fork(salt: number): SeededRNG {
    const combined = ((this.state ^ (salt >>> 0)) + 0x9e3779b9) >>> 0;
    return new SeededRNG(combined);
  }

  public getState(): number {
    return this.state >>> 0;
  }
}
