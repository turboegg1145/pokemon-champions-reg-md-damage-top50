const { Dex, Battle, TeamValidator } = require('./pokemon-showdown/dist/sim');
const fs = require('fs');

const dex = Dex.mod('champions');
const validator = new TeamValidator('gen9championsvgc2026regmd');

console.log('Headlong Rush flags:', dex.moves.get('headlongrush').flags);
console.log('Focus Punch flags:', dex.moves.get('focuspunch').flags);
console.log('Steel Beam recoil/mindBlown:', dex.moves.get('steelbeam').recoil, dex.moves.get('steelbeam').mindBlownRecoil);
console.log('Meteor Assault BP & flags:', dex.moves.get('meteorassault').basePower, dex.moves.get('meteorassault').flags);

function calcStat50(base, sp = 32, nature = 1.1) {
  let s = base + sp + 20;
  if (nature > 1) s = Math.floor(s * 110 / 100);
  else if (nature < 1) s = Math.floor(s * 90 / 100);
  return s;
}

function getLearnsetMoves(species) {
  let base = species;
  if (species.isMega || species.battleOnly) {
    base = dex.species.get(species.changesFrom || species.baseSpecies);
  }
  let ls = dex.species.getLearnsetData(base.id);
  if (!ls || !ls.learnset) {
    ls = dex.species.getLearnsetData(dex.toID(base.baseSpecies));
  }
  if (!ls || !ls.learnset) return [];
  return Object.keys(ls.learnset).filter(mId => {
    const m = dex.moves.get(mId);
    return m.exists && !m.isNonstandard && m.category !== 'Status';
  });
}

const EXCLUDED_MOVES = new Set([
  'explosion', 'selfdestruct', 'mistyexplosion',
  'lastrespects', 'ragefist', 'flail', 'reversal', 'lastresort',
  'heavyslam', 'heatcrash', 'lowkick', 'grassknot', 'gyroball', 'electroball',
  'foulplay', 'beatup', 'spitup', 'endeavor', 'counter', 'mirrorcoat', 'metalburst',
  'bide', 'superfang', 'naturesmadness', 'ruination', 'nightshade', 'seismictoss',
  'sonicboom', 'dragonrage', 'finalgambit', 'sheercold', 'fissure', 'guillotine', 'horndrill',
  'belch', 'dreameater', 'synchronoise', 'storedpower', 'powertrip', 'punishment',
  'trumpcard', 'wringout', 'naturalgift', 'fling', 'present',
  'skyattack', 'bounce', 'fly', 'dig', 'dive', 'phantomforce', 'shadowforce',
  'skullbash', 'razorwind', 'meteorbeam', 'electroshot', 'geomancy', 'freezeshock', 'iceburn',
  'futuresight', 'doomdesire', // 2-turn delayed attack (also checked max ~223 dmg, below Top 50)
]);

function getCanonicalFormName(species) {
  if (species.baseSpecies === 'Squawkabilly') return 'Squawkabilly';
  if (species.baseSpecies === 'Tatsugiri' && species.isMega) return 'Tatsugiri-Mega';
  if (species.baseSpecies === 'Tatsugiri' && !species.isMega) return 'Tatsugiri';
  if (species.baseSpecies === 'Maushold') return 'Maushold';
  if (species.baseSpecies === 'Toxtricity') return 'Toxtricity';
  if (species.baseSpecies === 'Florges') return 'Florges';
  if (species.baseSpecies === 'Vivillon') return 'Vivillon';
  if (species.baseSpecies === 'Sinistcha') return 'Sinistcha';
  if (species.baseSpecies === 'Furfrou') return 'Furfrou';
  if (species.baseSpecies === 'Alcremie') return 'Alcremie';
  return species.name;
}

const allForms = [];
for (const s of dex.species.all()) {
  if (s.isNonstandard || s.tier === 'Illegal') continue;
  const tags = s.tags || [];
  if (tags.includes('Mythical') || tags.includes('Restricted Legendary')) continue;
  if (['Castform-Sunny', 'Castform-Rainy', 'Castform-Snowy', 'Mimikyu-Busted', 'Morpeko-Hangry'].includes(s.name)) continue;
  const moves = getLearnsetMoves(s);
  if (!moves.length) continue;
  allForms.push({ species: s, moves });
}

const bestByFormMove = new Map();

for (const { species, moves } of allForms) {
  const abils = Object.values(species.abilities);
  const isMega = !!species.isMega;
  const canonName = getCanonicalFormName(species);

  for (const mId of moves) {
    if (EXCLUDED_MOVES.has(mId)) continue;
    const move = dex.moves.get(mId);
    if (move.ohko || move.damage) continue;

    for (const abilName of abils) {
      const abilId = dex.toID(abilName);
      const hasSun = abilId === 'drought' || abilId === 'megasol';
      const hasRain = abilId === 'drizzle';
      const hasElecTerrain = abilId === 'electricsurge';
      const hasPsyTerrain = abilId === 'psychicsurge';
      const hasGrassTerrain = abilId === 'grassysurge';
      const hasAnyTerrain = hasElecTerrain || hasPsyTerrain || hasGrassTerrain;

      if ((mId === 'solarbeam' || mId === 'solarblade') && !hasSun) continue;
      if (mId === 'steelroller' && !hasAnyTerrain) continue;

      const itemCandidates = [];
      if (isMega) {
        itemCandidates.push(species.requiredItem || 'Mega Stone');
      } else {
        if (mId === 'bodypress') {
          itemCandidates.push('Life Orb');
        } else if (move.category === 'Physical') {
          itemCandidates.push('Choice Band');
          if (species.baseSpecies === 'Pikachu') itemCandidates.push('Light Ball');
          if (abilId === 'toxicboost') itemCandidates.push('Toxic Orb');
          if (abilId === 'guts') itemCandidates.push('Flame Orb');
          if (mId === 'facade') itemCandidates.push('Flame Orb', 'Toxic Orb');
          if (mId === 'acrobatics') itemCandidates.push('');
        } else {
          itemCandidates.push('Choice Specs');
          if (species.baseSpecies === 'Pikachu') itemCandidates.push('Light Ball');
          if (abilId === 'flareboost') itemCandidates.push('Flame Orb');
        }
      }

      for (const itemName of itemCandidates) {
        let moveType = move.type;
        let bp = move.basePower;
        if (mId === 'crushgrip') bp = 120;
        else if (mId === 'hardpress') bp = 100;
        else if (mId === 'weatherball') {
          if (hasSun) { bp = 100; moveType = 'Fire'; }
          else if (hasRain) { bp = 100; moveType = 'Water'; }
          else if (abilId === 'sandstream') { bp = 100; moveType = 'Rock'; }
          else if (abilId === 'snowwarning') { bp = 100; moveType = 'Ice'; }
        } else if (mId === 'terrainpulse') {
          if (hasElecTerrain) { bp = 100; moveType = 'Electric'; }
          else if (hasPsyTerrain) { bp = 100; moveType = 'Psychic'; }
          else if (hasGrassTerrain) { bp = 100; moveType = 'Grass'; }
        } else if (mId === 'risingvoltage' && hasElecTerrain) bp = 140;
        else if (mId === 'expandingforce' && hasPsyTerrain) bp = 120;
        else if (mId === 'acrobatics' && itemName === '') bp = 110;
        else if (mId === 'facade' && (itemName === 'Flame Orb' || itemName === 'Toxic Orb')) bp = 140;

        if (bp <= 0) continue;

        let hits = 1;
        if (mId === 'tripleaxel') bp = 120;
        else if (mId === 'populationbomb') hits = 10;
        else if (Array.isArray(move.multihit)) hits = abilId === 'skilllink' ? move.multihit[1] : 3;
        else if (typeof move.multihit === 'number') hits = move.multihit;

        let mult = 1.0;
        if (moveType === 'Normal' && !['weatherball', 'terrainpulse'].includes(mId)) {
          if (abilId === 'aerilate') { moveType = 'Flying'; mult *= 1.2; }
          else if (abilId === 'pixilate') { moveType = 'Fairy'; mult *= 1.2; }
          else if (abilId === 'refrigerate') { moveType = 'Ice'; mult *= 1.2; }
          else if (abilId === 'dragonize') { moveType = 'Dragon'; mult *= 1.2; }
        }
        if (abilId === 'liquidvoice' && move.flags['sound']) moveType = 'Water';
        if (abilId === 'parentalbond' && hits === 1 && mId !== 'tripleaxel' && !move.flags['noparentalbond'] && move.target !== 'allAdjacent' && move.target !== 'allAdjacentFoes') {
          mult *= 1.25;
        }

        let cat = move.category;
        let baseStatVal;
        if (mId === 'bodypress') baseStatVal = species.baseStats.def;
        else if (mId === 'shellsidearm') {
          if (species.baseStats.atk > species.baseStats.spa) { cat = 'Physical'; baseStatVal = species.baseStats.atk; }
          else { cat = 'Special'; baseStatVal = species.baseStats.spa; }
        } else baseStatVal = cat === 'Physical' ? species.baseStats.atk : species.baseStats.spa;

        const stat = calcStat50(baseStatVal, 32, 1.1);
        if ((abilId === 'specialorder' || abilId === 'download') && cat === 'Special') mult *= 1.5;
        if (abilId === 'toxicboost' && itemName === 'Toxic Orb' && cat === 'Physical') mult *= 2.0;
        if (abilId === 'flareboost' && itemName === 'Flame Orb' && cat === 'Special') mult *= 1.5;
        if (abilId === 'toughclaws' && move.flags['contact']) mult *= 1.3;
        if (abilId === 'sheerforce' && (move.secondaries || move.secondary || move.hasSheerForceBoost)) mult *= 1.3;
        if (abilId === 'sharpness' && move.flags['slicing']) mult *= 1.5;
        if (abilId === 'strongjaw' && move.flags['bite']) mult *= 1.5;
        if (abilId === 'megalauncher' && move.flags['pulse']) mult *= 1.5;
        if (abilId === 'punkrock' && move.flags['sound']) mult *= 1.3;
        if (abilId === 'reckless' && (move.recoil || move.hasCrashDamage)) mult *= 1.2;
        if (abilId === 'ironfist' && move.flags['punch']) mult *= 1.2;
        if (abilId === 'steelyspirit' && moveType === 'Steel') mult *= 1.5;
        if (abilId === 'fairyaura' && moveType === 'Fairy') mult *= 1.33;
        if (abilId === 'technician' && (mId === 'tripleaxel' || move.basePower <= 60)) mult *= 1.5;
        const isGrounded = !species.types.includes('Flying') && abilId !== 'levitate' && abilId !== 'eelevate';
        if (isGrounded) {
          if (hasElecTerrain && moveType === 'Electric') mult *= 1.3;
          if (hasPsyTerrain && moveType === 'Psychic') mult *= 1.3;
          if (hasGrassTerrain && moveType === 'Grass') mult *= 1.3;
        }
        if ((abilId === 'hugepower' || abilId === 'purepower') && cat === 'Physical' && mId !== 'bodypress') mult *= 2.0;
        if (abilId === 'waterbubble' && moveType === 'Water') mult *= 2.0;
        if (abilId === 'dragonsmaw' && moveType === 'Dragon') mult *= 1.5;
        if (abilId === 'transistor' && moveType === 'Electric') mult *= 1.3;
        if (abilId === 'firemane' && moveType === 'Fire') mult *= 1.5;
        if (abilId === 'hustle' && cat === 'Physical' && mId !== 'bodypress') mult *= 1.5;
        if (abilId === 'guts' && itemName === 'Flame Orb' && cat === 'Physical' && mId !== 'bodypress') mult *= 1.5;
        if (abilId === 'slowstart' && cat === 'Physical' && mId !== 'bodypress') mult *= 0.5;
        if (itemName === 'Choice Band' && cat === 'Physical' && mId !== 'bodypress') mult *= 1.5;
        if (itemName === 'Choice Specs' && cat === 'Special') mult *= 1.5;
        if (itemName === 'Light Ball') mult *= 2.0;
        if (itemName === 'Life Orb') mult *= 1.3;
        if (itemName === 'Flame Orb' && cat === 'Physical' && abilId !== 'guts' && mId !== 'facade') mult *= 0.5;
        if (hasSun && moveType === 'Fire') mult *= 1.5;
        if (hasSun && moveType === 'Water') mult *= 0.5;
        if (hasRain && moveType === 'Water') mult *= 1.5;
        if (hasRain && moveType === 'Fire') mult *= 0.5;
        if (move.willCrit) mult *= (abilId === 'sniper' ? 2.25 : 1.5);
        const isSTAB = species.types.includes(moveType) || abilId === 'protean' || abilId === 'libero';
        if (isSTAB) mult *= (abilId === 'adaptability' ? 2.0 : 1.5);

        const firepowerIndex = Math.round(stat * bp * hits * mult);
        const estScore = firepowerIndex + (hits > 1 ? hits * 1000 : 0);
        const key = `${canonName}||${mId}`;
        const prev = bestByFormMove.get(key);
        // Tie-breaker: prefer Choice Band over Flame Orb for Guts if equal (Turn 1 immediate), prefer non-drawback ability if equal
        const preferNew = !prev || estScore > prev.estScore || (estScore === prev.estScore && itemName !== 'Flame Orb' && prev.item === 'Flame Orb');
        if (preferNew) {
          bestByFormMove.set(key, {
            canonName,
            speciesName: species.name,
            baseSpeciesName: (species.isMega || species.battleOnly) ? (species.changesFrom || species.baseSpecies) : species.name,
            isMega,
            isBattleOnly: !!species.battleOnly && !species.isMega,
            moveId: mId,
            moveName: move.name,
            moveType,
            baseBP: move.basePower,
            effTotalBP: bp * hits,
            category: cat,
            ability: abilName,
            item: itemName,
            firepowerIndex,
            estScore,
          });
        }
      }
    }
  }
}

const candidates = [...bestByFormMove.values()].sort((a, b) => b.estScore - a.estScore).slice(0, 260);

// === SHOWDOWN SIMULATOR EXACT VERIFICATION (PURE MOVE DAMAGE, ZERO RESIDUAL NOISE) ===
function simulateShowdownDamage(cand, rollPercent = 100) {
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
    name: baseSpecies.name,
    species: baseSpecies.name,
    item: cand.item,
    ability: setAbility,
    moves: [cand.moveName],
    nature,
    evs,
    level: 50,
  };

  const p2Set = {
    name: 'Dummy',
    species: 'Glalie',
    item: '',
    ability: 'Inner Focus',
    moves: ['Splash'],
    nature: 'Serious',
    evs: { hp: 32, atk: 0, def: 32, spa: 0, spd: 2, spe: 0 },
    level: 50,
  };

  const battle = new Battle({ formatid: 'gen9championsbssregmd' });
  battle.randomizer = (baseDamage) => Math.floor(baseDamage * rollPercent / 100);

  battle.setPlayer('p1', { name: 'Attacker', team: [p1Set] });
  battle.setPlayer('p2', { name: 'Target', team: [p2Set] });
  battle.makeChoices('team 1', 'team 1');

  const p1 = battle.p1.active[0];
  const p2 = battle.p2.active[0];

  // Configure neutral standard Lv.50 target (Base 100, 0 SP, neutral = 120 Def & 120 SpD; Typeless = 1.0x neutral to ALL types; Genderless = no Rivalry RNG)
  p2.types = ['???'];
  p2.gender = 'N';
  p2.storedStats.def = 120;
  p2.storedStats.spd = 120;
  p2.storedStats.spe = 1;
  p2.maxhp = 10000;
  p2.baseMaxhp = 10000;
  p2.hp = 10000;

  // Prevent secondary statuses/confusion/residual damage on Dummy
  p2.trySetStatus = () => false;
  p2.addVolatile = () => false;
  battle.residualEvent = () => {};

  if (cand.ability === 'Download') {
    p1.boosts.atk = 0;
    p1.boosts.spa = 1; // Def (120) >= SpD (120) triggers +1 SpA!
  }

  if (cand.speciesName === 'Palafin-Hero') {
    p1.formeChange('Palafin-Hero', null, true);
  }

  if (cand.item === 'Flame Orb') {
    p1.status = 'brn';
  } else if (cand.item === 'Toxic Orb') {
    p1.status = 'tox';
  }

  // Deterministic RNG: always hit, no random crit (unless move.willCrit), exact 3 hits for non-Skill-Link 2-5 moves
  battle.randomChance = (num, den) => {
    // Crits have den=24 (stage 0), den=8 (stage 1), den=2 (stage 2) -> false so no accidental random crits
    if (den === 24 || den === 8 || den === 2) return false;
    // Secondary effect chances (10/100, 20/100, 30/100) don't matter because p2 ignores status/volatiles
    // Accuracy checks (e.g. 90/100, 80/100, 85/100, 70/100, 50/100) -> true!
    return true;
  };
  const origSample = battle.sample.bind(battle);
  battle.sample = (items) => {
    if (Array.isArray(items) && items.length === 20 && items[0] === 2 && items[19] === 5) {
      return 3;
    }
    return origSample(items);
  };

  // Capture EXACT move damage from spreadDamage directly!
  let directMoveDamage = 0;
  const origSpreadDamage = battle.spreadDamage.bind(battle);
  battle.spreadDamage = function (damage, targets, source, effect, instafaint) {
    const res = origSpreadDamage(damage, targets, source, effect, instafaint);
    if (effect && effect.effectType === 'Move' && source === p1) {
      for (let i = 0; i < targets.length; i++) {
        if (targets[i] === p2 && typeof res[i] === 'number') {
          directMoveDamage += res[i];
        }
      }
    }
    return res;
  };

  const p1Choice = cand.isMega ? 'move 1 mega' : 'move 1';
  battle.makeChoices(p1Choice, 'move 1');

  const finalStat = cand.moveId === 'bodypress' ? p1.storedStats.def :
    (cand.category === 'Special' ? p1.storedStats.spa : p1.storedStats.atk);

  return {
    dmg: directMoveDamage,
    finalStat,
    finalSpecies: p1.species.name,
    finalAbility: p1.getAbility().name,
    finalTypes: [...p1.types],
  };
}

const verified = [];
for (const c of candidates) {
  const baseSpecies = dex.species.get(c.baseSpeciesName);
  const setAbility = c.isMega ? baseSpecies.abilities[0] : (c.isBattleOnly ? baseSpecies.abilities[0] : c.ability);
  const valProblems = validator.validateSet({
    name: baseSpecies.name,
    species: baseSpecies.name,
    item: c.item,
    ability: setAbility,
    moves: [c.moveName],
    nature: c.category === 'Special' ? 'Modest' : 'Adamant',
    evs: { hp: 32, atk: 32, def: 2, spa: 0, spd: 0, spe: 0 },
    level: 50,
  });
  if (valProblems && valProblems.length) {
    console.log('VALIDATION FAILED:', c.speciesName, c.moveName, c.item, valProblems);
    continue;
  }

  const maxRes = simulateShowdownDamage(c, 100);
  const minRes = simulateShowdownDamage(c, 85);

  if (maxRes.dmg === 0) {
    console.log('ZERO DMG:', c.speciesName, c.moveName);
    continue;
  }

  const m = dex.moves.get(c.moveId);
  const flags = [];
  if (m.flags.recharge) flags.push('硬直');
  if (c.moveId === 'focuspunch') flags.push('受击失败');
  if (c.moveId === 'populationbomb') flags.push('满10段(CB概率34.9%)');
  if (c.moveId === 'tripleaxel') flags.push('3段全中(72.9%)');
  if (m.target === 'allAdjacent' || m.target === 'allAdjacentFoes') flags.push('单体1.0x(双打AOE×0.75)');
  if (['eruption', 'waterspout', 'dragonenergy'].includes(c.moveId)) flags.push('满HP');
  if (c.ability === 'Download') flags.push('下载(双防相等+1特攻)');
  if (c.ability === 'Special Order') flags.push('特上(Mega+1特攻)');
  if (c.ability === 'Toxic Boost') flags.push('毒珠触发(宝冠军2x)');
  if (c.ability === 'Guts' && c.item === 'Flame Orb') flags.push('火珠触发');
  if (c.ability === 'Hustle') flags.push('活力命中×0.8');
  if (c.speciesName === 'Palafin-Hero') flags.push('需轮转一次触发全能');
  if (c.moveId === 'highjumpkick' || c.moveId === 'axekick') flags.push('落空反伤');
  if (c.moveId === 'headsmash' || c.moveId === 'flareblitz' || c.moveId === 'wavecrash' || c.moveId === 'woodhammer' || c.moveId === 'doubleedge' || c.moveId === 'bravebird' || c.moveId === 'lightofruin' || c.moveId === 'steelbeam') flags.push('反伤');

  const isPractical = !m.flags.recharge && c.moveId !== 'focuspunch';

  verified.push({
    ...c,
    finalStat: maxRes.finalStat,
    finalTypes: maxRes.finalTypes,
    minDmg: minRes.dmg,
    maxDmg: maxRes.dmg,
    flags,
    isPractical,
  });
}

// Sort by Showdown exact Max Damage desc, then Min Damage desc, then firepowerIndex desc
verified.sort((a, b) => b.maxDmg - a.maxDmg || b.minDmg - a.minDmg || b.firepowerIndex - a.firepowerIndex);

console.log('\n=== SHOWDOWN-VERIFIED TOP 60 (REG M-D, SINGLE-TARGET, ALL ALLOWED MOVES) ===');
verified.slice(0, 60).forEach((r, i) => {
  console.log(`${String(i + 1).padStart(2, ' ')}. ${r.canonName.padEnd(18)} | ${r.moveName.padEnd(16)} | ${r.ability.padEnd(14)} | ${(r.item || '无').padEnd(15)} | Stat=${String(r.finalStat).padStart(3)} | Dmg=${String(r.minDmg).padStart(3)}-${String(r.maxDmg).padStart(3)} | Idx=${String(r.firepowerIndex).padStart(6)} | ${r.flags.join(', ')}`);
});

// Also check special comparison benchmarks (Porygon-Z Adaptability Hyper Beam, Maushold Wide Lens Population Bomb, Regigigas post-Slow Start)
console.log('\n=== BENCHMARK COMPARISONS ===');
const benchmarks = [
  { canonName: 'Porygon-Z (Adaptability)', speciesName: 'Porygon-Z', baseSpeciesName: 'Porygon-Z', isMega: false, isBattleOnly: false, moveId: 'hyperbeam', moveName: 'Hyper Beam', category: 'Special', ability: 'Adaptability', item: 'Choice Specs' },
  { canonName: 'Maushold (Wide Lens 10-hit)', speciesName: 'Maushold', baseSpeciesName: 'Maushold', isMega: false, isBattleOnly: false, moveId: 'populationbomb', moveName: 'Population Bomb', category: 'Physical', ability: 'Technician', item: 'Wide Lens' },
  { canonName: 'Tatsugiri-Mega', speciesName: 'Tatsugiri-Curly-Mega', baseSpeciesName: 'Tatsugiri', isMega: true, isBattleOnly: false, moveId: 'dracometeor', moveName: 'Draco Meteor', category: 'Special', ability: 'Special Order', item: 'Tatsugirinite' },
  { canonName: 'Heatran-Mega', speciesName: 'Heatran-Mega', baseSpeciesName: 'Heatran', isMega: true, isBattleOnly: false, moveId: 'steelbeam', moveName: 'Steel Beam', category: 'Special', ability: 'Water Compaction', item: 'Heatranite' },
  { canonName: 'Pyroar-Mega', speciesName: 'Pyroar-Mega', baseSpeciesName: 'Pyroar', isMega: true, isBattleOnly: false, moveId: 'overheat', moveName: 'Overheat', category: 'Special', ability: 'Fire Mane', item: 'Pyroarite' },
  { canonName: 'Latios-Mega', speciesName: 'Latios-Mega', baseSpeciesName: 'Latios', isMega: true, isBattleOnly: false, moveId: 'dracometeor', moveName: 'Draco Meteor', category: 'Special', ability: 'Levitate', item: 'Latiosite' },
  { canonName: 'Latios (Specs)', speciesName: 'Latios', baseSpeciesName: 'Latios', isMega: false, isBattleOnly: false, moveId: 'dracometeor', moveName: 'Draco Meteor', category: 'Special', ability: 'Levitate', item: 'Choice Specs' },
  { canonName: 'Regieleki (Specs Thunder)', speciesName: 'Regieleki', baseSpeciesName: 'Regieleki', isMega: false, isBattleOnly: false, moveId: 'thunder', moveName: 'Thunder', category: 'Special', ability: 'Transistor', item: 'Choice Specs' },
  { canonName: 'Regieleki (Specs Zap Cannon)', speciesName: 'Regieleki', baseSpeciesName: 'Regieleki', isMega: false, isBattleOnly: false, moveId: 'zapcannon', moveName: 'Zap Cannon', category: 'Special', ability: 'Transistor', item: 'Choice Specs' },
  { canonName: 'Mawile-Mega (Focus Punch)', speciesName: 'Mawile-Mega', baseSpeciesName: 'Mawile', isMega: true, isBattleOnly: false, moveId: 'focuspunch', moveName: 'Focus Punch', category: 'Physical', ability: 'Huge Power', item: 'Mawilite' },
  { canonName: 'Starmie-Mega (Giga Impact)', speciesName: 'Starmie-Mega', baseSpeciesName: 'Starmie', isMega: true, isBattleOnly: false, moveId: 'gigaimpact', moveName: 'Giga Impact', category: 'Physical', ability: 'Huge Power', item: 'Starminite' },
];
for (const b of benchmarks) {
  const maxR = simulateShowdownDamage(b, 100);
  const minR = simulateShowdownDamage(b, 85);
  console.log(`  ${b.canonName.padEnd(28)} | ${b.moveName.padEnd(16)} | Stat=${maxR.finalStat} | Dmg=${minR.dmg}-${maxR.dmg}`);
}

fs.writeFileSync('./verified_final.json', JSON.stringify(verified, null, 2));
