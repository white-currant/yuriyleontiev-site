// Proposed global catch-up curve. All players use the same rules.
// Power is a monotonic high-water mark of dust/harvest or dust/hour.
export function breedingBalance(power: number) {
  const p = Math.max(0, Math.min(1, (Math.max(90, Number.isFinite(power) ? power : 90) - 90) / (1200 - 90)));
  const lerp = (low: number, high: number) => low + (high - low) * p;
  return { chance: lerp(.65, .30), dustMin: lerp(1.10, .85), dustMax: lerp(1.55, 1.12), dustJump: lerp(1.7, 1.3) };
}
export type BreedingBalance = ReturnType<typeof breedingBalance>;
export function balancedCrossChance(wind: boolean, odd: boolean, balance?: BreedingBalance) {
  return Math.min(1, (odd ? .4 * .25 : balance?.chance ?? .4) * (wind ? 2 : 1));
}
export function balancedDustFactor(random: number, balance?: BreedingBalance) {
  return balance ? balance.dustMin + random * (balance.dustMax - balance.dustMin) : .85 + random * .4;
}
