const { Dex, Battle } = require('./pokemon-showdown/dist/sim');
const fs = require('fs');

const dex = Dex.mod('champions');
const verified = JSON.parse(fs.readFileSync('./verified_final.json', 'utf8'));

function simulateRoll(cand, rollPercent) {
  const baseSpecies = dex.species.get(cand.baseSpeciesName);
  let nature = 'Adamant';
  let evs = { hp: 32, atk: 32, def: 2, spa: 0, spd: 0, spe: 0 };
  if (cand.moveId === 'bodypress') {
    nature = 'Impish';
    evs = { hp: 32, atk: 0, def: 32, spa: 0, spd: 2, spe: 0 };
  } else if (cand.category === 'Special') {
    nature = 'Modest';
    evs = { hp: 32, atk: 0, def: 2, spa: 32, spd: 0, spe: 0 };
  }
  let setAbility = cand.ability;
  if (cand.isMega) {
    setAbility = Object.values(baseSpecies.abilities).find(a => !['Download', 'Drought', 'Drizzle', 'Electric Surge', 'Psychic Surge', 'Grassy Surge', 'Intimidate'].includes(a)) || baseSpecies.abilities[0];
  } else if (cand.isBattleOnly) {
    setAbility = baseSpecies.abilities[0];
  }
  const p1Set = {
    name: baseSpecies.name, species: baseSpecies.name, item: cand.item,
    ability: setAbility, moves: [cand.moveName], nature, evs, level: 50,
  };
  const p2Set = {
    name: 'Dummy', species: 'Glalie', item: 'Leftovers', ability: 'Inner Focus',
    moves: ['Splash'], nature: 'Serious', evs: { hp: 32, atk: 0, def: 32, spa: 0, spd: 2, spe: 0 }, level: 50,
  };
  const battle = new Battle({ formatid: 'gen9championsbssregmd' });
  battle.randomizer = (baseDamage) => Math.floor(baseDamage * rollPercent / 100);
  battle.setPlayer('p1', { name: 'Attacker', team: [p1Set] });
  battle.setPlayer('p2', { name: 'Target', team: [p2Set] });
  battle.makeChoices('team 1', 'team 1');

  const p1 = battle.p1.active[0];
  const p2 = battle.p2.active[0];
  p2.types = ['???'];
  p2.gender = 'N';
  p2.storedStats.def = 120;
  p2.storedStats.spd = 120;
  p2.storedStats.spe = 1;
  p2.maxhp = 10000; p2.baseMaxhp = 10000; p2.hp = 10000;
  p2.trySetStatus = () => false;
  p2.addVolatile = () => false;
  battle.residualEvent = () => {};

  if (cand.ability === 'Download') { p1.boosts.atk = 0; p1.boosts.spa = 1; }
  if (cand.speciesName === 'Palafin-Hero') p1.formeChange('Palafin-Hero', null, true);
  if (cand.item === 'Flame Orb') p1.status = 'brn';
  else if (cand.item === 'Toxic Orb') p1.status = 'tox';

  battle.randomChance = (num, den) => {
    if (den === 24 || den === 8 || den === 2) return false;
    return true;
  };
  const origSample = battle.sample.bind(battle);
  battle.sample = (items) => {
    if (Array.isArray(items) && items.length === 20 && items[0] === 2 && items[19] === 5) return 3;
    return origSample(items);
  };

  let dmg = 0;
  const origSpreadDamage = battle.spreadDamage.bind(battle);
  battle.spreadDamage = function (damage, targets, source, effect, instafaint) {
    const res = origSpreadDamage(damage, targets, source, effect, instafaint);
    if (effect && effect.effectType === 'Move' && source === p1) {
      for (let i = 0; i < targets.length; i++) {
        if (targets[i] === p2 && typeof res[i] === 'number') dmg += res[i];
      }
    }
    return res;
  };

  battle.makeChoices(cand.isMega ? 'move 1 mega' : 'move 1', 'move 1');

  // Assert Mega & Ability actually took effect
  if (cand.isMega && !p1.species.isMega) {
    throw new Error(`Mega failed for ${cand.speciesName}: got ${p1.species.name}`);
  }
  return dmg;
}

// Compute exact 16 rolls for Top 120 (covers Top 50, Top 25 practical, Top 15 Mega, Top 25 deduped)
const enriched = verified.slice(0, 140).map(entry => {
  const rolls = [];
  for (let r = 85; r <= 100; r++) {
    rolls.push(simulateRoll(entry, r));
  }
  const avg = rolls.reduce((a, b) => a + b, 0) / 16;
  return {
    ...entry,
    minDmg: rolls[0],
    maxDmg: rolls[15],
    avgDmg: Number(avg.toFixed(2)),
    rolls,
  };
});

// Re-sort strictly by Showdown exact maxDmg desc, then avgDmg desc, then minDmg desc, then firepowerIndex desc
enriched.sort((a, b) => b.maxDmg - a.maxDmg || b.avgDmg - a.avgDmg || b.minDmg - a.minDmg || b.firepowerIndex - a.firepowerIndex);

// Assign competition ranks (ties on maxDmg + avgDmg + minDmg get same rank!)
let curRank = 1;
for (let i = 0; i < enriched.length; i++) {
  if (i > 0) {
    const p = enriched[i - 1];
    const c = enriched[i];
    if (!(c.maxDmg === p.maxDmg && c.avgDmg === p.avgDmg && c.minDmg === p.minDmg)) {
      curRank = i + 1;
    }
  }
  enriched[i].rank = curRank;
}

// Check Regigigas without Slow Start (benchmark)
const regiMax = (() => {
  const s = dex.species.get('Regigigas');
  const atk = Math.floor((160 + 52) * 1.1); // 233
  const cbAtk = Math.floor((atk * 6144 + 2047) / 4096); // 349
  const base = Math.floor(Math.floor(22 * 150 * cbAtk / 120) / 50) + 2; // 193
  return Math.floor((base * 6144 + 2047) / 4096); // 289
})();
console.log('Regigigas (Slow Start ended) CB Giga Impact max dmg:', regiMax);

console.log('\n=== EXACT 16-ROLL VERIFIED TOP 55 ===');
enriched.slice(0, 55).forEach((r, idx) => {
  console.log(`#${String(r.rank).padStart(2, ' ')} (row ${String(idx + 1).padStart(2, ' ')}) | ${r.canonName.padEnd(18)} | ${r.moveName.padEnd(16)} | ${r.ability.padEnd(14)} | ${(r.item || '无').padEnd(14)} | ${r.minDmg}-${r.maxDmg} (avg ${r.avgDmg.toFixed(2)}) | Idx=${r.firepowerIndex}`);
});

fs.writeFileSync('./enriched_top140.json', JSON.stringify(enriched, null, 2));
console.log('\nWrote enriched_top140.json successfully.');
