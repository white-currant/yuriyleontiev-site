const test = require('node:test');
const assert = require('node:assert/strict');
const { breedingBalance, balancedCrossChance, balancedDustFactor } = require(process.env.BALANCE_JS);
test('weak farms receive stronger chances and dust mutations', () => {
  const weak = breedingBalance(90), strong = breedingBalance(1200);
  assert.equal(weak.chance, .65);
  assert.ok(Math.abs(strong.chance - .30) < 1e-12);
  assert.ok(weak.dustMin > strong.dustMin && weak.dustMax > strong.dustMax);
  assert.ok(weak.dustJump > strong.dustJump);
});
test('smooth nonincreasing bonuses and bounded chances', () => {
  let prev = breedingBalance(0);
  for (let p = 0; p <= 3000; p++) {
    const current = breedingBalance(p);
    for (const k of Object.keys(prev)) assert.ok(current[k] <= prev[k] + 1e-12);
    assert.ok(balancedCrossChance(true, false, current) <= 1);
    prev = current;
  }
});
test('wind and odd crosses', () => {
  const weak = breedingBalance(90);
  assert.equal(balancedCrossChance(true, false, weak), 1);
  assert.equal(balancedCrossChance(false, true, weak), .1);
  assert.equal(balancedCrossChance(true, true, weak), .2);
  assert.equal(balancedCrossChance(false, false), .4);
});
test('legacy dust factor, endpoints and invalid input', () => {
  assert.equal(balancedDustFactor(0), .85);
  assert.equal(balancedDustFactor(1), 1.25);
  assert.equal(balancedDustFactor(0, breedingBalance(90)), 1.1);
  assert.equal(balancedDustFactor(1, breedingBalance(90)), 1.55);
  assert.deepEqual(breedingBalance(NaN), breedingBalance(90));
});
