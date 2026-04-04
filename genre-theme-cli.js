const readline = require("readline");

const GENRES = {
  Pop: { value: -4, preference: "mainstream" },
  Metal: { value: 2, preference: "edge" },
  Jazz: { value: 2, preference: "experimental" },
};

const THEMES = {
  Love: { value: -3, type: "mainstream" },
  Rebellion: { value: 1, type: "edge" },
  Existential: { value: 4, type: "experimental" },
};

const TAGS = {
  "Pop|Love": "Anthemic",
  "Pop|Rebellion": "Edgy Pop",
  "Pop|Existential": "Melancholic Pop",
  "Metal|Love": "Ironic Romance",
  "Metal|Rebellion": "Pure Aggression",
  "Metal|Existential": "Doom",
  "Jazz|Love": "Smooth",
  "Jazz|Rebellion": "Chaotic",
  "Jazz|Existential": "Abstract",
};

const ARTIST_TYPES = {
  Pop: {
    label: "Pop artist",
    genreWeights: { Pop: 70, Metal: 15, Jazz: 15 },
    spectrum: -3,
    startingFans: 100,
  },
  Metal: {
    label: "Metal artist",
    genreWeights: { Pop: 15, Metal: 70, Jazz: 15 },
    spectrum: 2,
    startingFans: 100,
  },
  Jazz: {
    label: "Jazz artist",
    genreWeights: { Pop: 15, Metal: 15, Jazz: 70 },
    spectrum: 3,
    startingFans: 100,
  },
};

const QUALITY_BANDS = [
  { min: 3, max: 20, label: "Poor", fanBonus: -8 },
  { min: 21, max: 35, label: "Decent", fanBonus: 2 },
  { min: 36, max: 50, label: "Strong", fanBonus: 8 },
  { min: 51, max: 60, label: "Great", fanBonus: 15 },
];

const EXPECTATION_MODIFIERS = {
  "strong match": 6,
  "mild deviation": -2,
  "major deviation": -10,
};

const MILD_SUBTYPE_ADJUSTMENTS = {
  close_mild: { Poor: -1, Decent: 0, Strong: 2, Great: 4 },
  medium_mild: { Poor: -2, Decent: 0, Strong: 1, Great: 2 },
  risky_mild: { Poor: -4, Decent: -1, Strong: 3, Great: 5 },
};

const SCORE_MIN = -5;
const SCORE_MAX = 5;
const GENRE_GAIN = 8;
const GENRE_LOSS = 4;
const GENRE_MEMORY_FLOOR = 6;
const HISTORY_LIMIT = 5;
const STARTING_CORE_RATIO = 0.3;
const ENABLE_MOMENTUM = true;
const MOMENTUM_MIN = -2;
const MOMENTUM_MAX = 2;
const ENABLE_FATIGUE = true;
const FATIGUE_WINDOW = 3;
const ENABLE_DICE_LAYER = true;
const ENABLE_DICE_PATTERNS = true;
const ENABLE_BREAKTHROUGHS = true;
const OVERPLAYED_BREAKTHROUGH_THRESHOLD = 15;
const OVERPLAYED_MOMENTUM_BREAKTHROUGH_THRESHOLD = 14;
const BREAKTHROUGH_THRESHOLD = 5;
const BREAKTHROUGH_CORE_RATIO = 0.2;
const QUALITY_DIE_SIDES = 20;
const QUALITY_CATEGORIES = ["Singing", "Lyrics", "Performance"];
const QUALITY_ASSIGNMENT_SLOTS = ["Singing", "Lyrics", "Performance", "Spare"];

const AUDIENCE_SPLIT_RULES = {
  "strong match": {
    positive: { core: 0.28, casual: 0.72 },
    negative: { core: 0.4, casual: 0.6 },
  },
  "mild deviation": {
    positive: { core: 0.62, casual: 0.38 },
    negative: { core: 0.28, casual: 0.72 },
  },
  "major deviation": {
    positive: { core: 0.72, casual: 0.28 },
    negative: { core: 0.18, casual: 0.82 },
  },
};

const MILD_AUDIENCE_SPLIT_OVERRIDES = {
  close_mild: {
    positive: { core: 0.56, casual: 0.44 },
    negative: { core: 0.34, casual: 0.66 },
  },
  medium_mild: {
    positive: { core: 0.68, casual: 0.32 },
    negative: { core: 0.26, casual: 0.74 },
  },
  risky_mild: {
    positive: { core: 0.78, casual: 0.22 },
    negative: { core: 0.22, casual: 0.78 },
  },
};

const OFF_GENRE_FRICTION_RULES = {
  close_mild: { base: -1, strongIdentityPenalty: -1, veryStrongIdentityPenalty: 0 },
  medium_mild: { base: -1, strongIdentityPenalty: -1, veryStrongIdentityPenalty: -1 },
  risky_mild: { base: 0, strongIdentityPenalty: -1, veryStrongIdentityPenalty: -1 },
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatSigned(value) {
  return value >= 0 ? `+${value}` : `${value}`;
}

function askQuestion(rl, prompt) {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

function getTag(genreName, themeName) {
  return TAGS[`${genreName}|${themeName}`];
}

function getMismatchDetails(genreName, themeName, isMatch) {
  if (isMatch) {
    return {
      pairingKind: "strong match",
      mismatchShift: 0,
    };
  }

  const hardMismatchPairs = new Set(["Pop|Existential", "Metal|Love"]);
  const pairKey = `${genreName}|${themeName}`;

  if (hardMismatchPairs.has(pairKey)) {
    return {
      pairingKind: "hard mismatch",
      mismatchShift: 2,
    };
  }

  return {
    pairingKind: "soft mismatch",
    mismatchShift: 1,
  };
}

function calculateSongIdentity(genreName, themeName) {
  const genre = GENRES[genreName];
  const theme = THEMES[themeName];
  const baseScore = genre.value + theme.value;
  const isMatch = genre.preference === theme.type;
  const mismatchDetails = getMismatchDetails(genreName, themeName, isMatch);
  const finalScore = clamp(baseScore + mismatchDetails.mismatchShift, SCORE_MIN, SCORE_MAX);

  return {
    genreName,
    themeName,
    tag: getTag(genreName, themeName),
    genreContribution: genre.value,
    themeContribution: theme.value,
    baseScore,
    pairingKind: mismatchDetails.pairingKind,
    mismatchShift: mismatchDetails.mismatchShift,
    finalScore,
  };
}

function getSpectrumDescriptor(score) {
  if (score <= -4) {
    return {
      colorLabel: "Mainstream",
      identityRead: "locks into an immediate, crowd-friendly identity with almost no friction",
    };
  }

  if (score <= -1) {
    return {
      colorLabel: "Accessible",
      identityRead: "stays catchy and familiar, but carries enough bite to stand apart a little",
    };
  }

  if (score <= 1) {
    return {
      colorLabel: "Distinct",
      identityRead: "feels recognizable at first, then reveals a quirk that gives it a clearer personality",
    };
  }

  if (score <= 3) {
    return {
      colorLabel: "Art-Forward",
      identityRead: "pushes beyond genre comfort and starts to feel intentionally off-center",
    };
  }

  if (score === 4) {
    return {
      colorLabel: "Experimental",
      identityRead: "pushes to the edge of its genre identity and feels deliberately unstable or risky",
    };
  }

  return {
    colorLabel: "Extreme",
    identityRead: "leans fully into a niche identity and reads as bold, extreme, or uncompromising",
  };
}

function getTagFlavor(tag) {
  const tagFlavors = {
    Anthemic: "It reads like a big, direct hook built to connect fast and widely.",
    "Edgy Pop": "It feels polished on the surface, with a rebellious streak cutting through the gloss.",
    "Melancholic Pop": "It sounds like pop turned inward, with emotional weight pulling it into stranger territory.",
    "Ironic Romance": "It comes off as sincere and twisted at once, making the contrast the main attraction.",
    "Pure Aggression": "It lands with force first, prioritizing intensity over comfort or compromise.",
    Doom: "It feels crushing, deliberate, and oversized, like it was built for a smaller but devoted audience.",
    Smooth: "It glides easily, but the details keep it from feeling completely safe or disposable.",
    Chaotic: "It feels unstable by design, as if the tension is the point rather than a side effect.",
    Abstract: "It behaves like a true experiment, more interested in mood and ideas than immediate accessibility.",
  };

  return tagFlavors[tag] || "It carries a defined identity that feels easy to describe and remember.";
}

function buildSongDescriptor(song) {
  const spectrum = getSpectrumDescriptor(song.finalScore);

  return {
    colorLabel: spectrum.colorLabel,
    identityRead: spectrum.identityRead,
    tagFlavor: getTagFlavor(song.tag),
  };
}

function renderSpectrumBar(score) {
  const slots = 11;
  const markerIndex = clamp(score, SCORE_MIN, SCORE_MAX) - SCORE_MIN;
  const cells = Array.from({ length: slots }, (_, index) => (index === markerIndex ? "^" : "-"));
  return `Mainstream [${cells.join("")}] Experimental`;
}

function cloneWeights(weights) {
  return {
    Pop: weights.Pop,
    Metal: weights.Metal,
    Jazz: weights.Jazz,
  };
}

function createArtistProfile(artistKey) {
  const artistType = ARTIST_TYPES[artistKey];
  const coreFans = Math.round(artistType.startingFans * STARTING_CORE_RATIO);
  const casualFans = Math.max(0, artistType.startingFans - coreFans);

  return {
    artistKey,
    artistLabel: artistType.label,
    genreWeights: cloneWeights(artistType.genreWeights),
    spectrum: artistType.spectrum,
    fans: artistType.startingFans,
    coreFans,
    casualFans,
    momentum: 0,
    releaseHistory: [],
  };
}

function getDominantGenre(weights) {
  return Object.entries(weights)
    .sort((left, right) => {
      if (right[1] !== left[1]) {
        return right[1] - left[1];
      }

      return left[0].localeCompare(right[0]);
    })[0][0];
}

function rollDie(sides) {
  return Math.floor(Math.random() * sides) + 1;
}

function getEffectiveDieValue(rawRoll, sides) {
  return sides - rawRoll + 1;
}

function rollQualityDie(sides = QUALITY_DIE_SIDES) {
  const raw = rollDie(sides);

  return {
    sides,
    raw,
    value: getEffectiveDieValue(raw, sides),
  };
}

function createQualityDicePool() {
  return [
    { id: 1, label: "Die 1", sides: QUALITY_DIE_SIDES, discardEffect: null },
    { id: 2, label: "Die 2", sides: QUALITY_DIE_SIDES, discardEffect: null },
    { id: 3, label: "Die 3", sides: QUALITY_DIE_SIDES, discardEffect: null },
    { id: 4, label: "Nudge Die", sides: QUALITY_DIE_SIDES, discardEffect: "nudge" },
  ];
}

function formatQualityDie(die) {
  return `${die.label} (d${die.sides}${die.discardEffect ? `, discard: ${die.discardEffect}` : ""})`;
}

function getAutoDiceAssignment(dicePool) {
  return QUALITY_ASSIGNMENT_SLOTS.map((slotName, index) => ({
    slotName,
    die: dicePool[index],
    reason: "auto-sequential",
  }));
}

async function promptDiceAssignment(rl, dicePool) {
  const availableDice = [...dicePool];
  const assignments = [];

  console.log("\nDice Pool Assignment");

  for (const slotName of QUALITY_ASSIGNMENT_SLOTS) {
    while (true) {
      console.log(`\nAvailable dice for ${slotName}:`);
      availableDice.forEach((die, index) => {
        console.log(`${index + 1}. ${formatQualityDie(die)}`);
      });

      const answer = await askQuestion(rl, `Assign a die to ${slotName}: `);
      const choiceNumber = Number.parseInt(answer.trim(), 10);

      if (Number.isInteger(choiceNumber) && choiceNumber >= 1 && choiceNumber <= availableDice.length) {
        const [selectedDie] = availableDice.splice(choiceNumber - 1, 1);
        assignments.push({
          slotName,
          die: selectedDie,
          reason: "player-choice",
        });
        break;
      }

      console.log(`Please enter a number from 1 to ${availableDice.length}.`);
    }
  }

  return assignments;
}

function getQualityPattern(values) {
  if (!ENABLE_DICE_PATTERNS) {
    return { label: "none", bonus: 0 };
  }

  const sorted = [...values].sort((left, right) => left - right);
  const uniqueCount = new Set(values).size;

  if (uniqueCount === 1) {
    return { label: "Triple", bonus: 5 };
  }

  if (sorted[1] === sorted[0] + 1 && sorted[2] === sorted[1] + 1) {
    return { label: "Sequence", bonus: 3 };
  }

  if (uniqueCount === 2) {
    return { label: "Pair", bonus: 2 };
  }

  return { label: "none", bonus: 0 };
}

function getAutoRerollChoice(categoryResults, rerollDie) {
  const lowestCategory = [...categoryResults].sort((left, right) => left.value - right.value)[0];

  if (rerollDie.value > lowestCategory.value) {
    return {
      action: "reroll",
      categoryName: lowestCategory.name,
      reason: "auto-upgrade-lowest",
    };
  }

  return {
    action: "discard",
    categoryName: null,
    reason: "auto-keep",
  };
}

function getAutoDiscardEffect(categoryResults, spareDie) {
  if (spareDie.assignedDie.discardEffect !== "nudge") {
    return {
      effect: "none",
      categoryName: null,
      delta: 0,
      reason: "no-discard-effect",
    };
  }

  const target = [...categoryResults].sort((left, right) => left.value - right.value)[0];

  return {
    effect: "nudge",
    categoryName: target.name,
    delta: 1,
    reason: "auto-buff-lowest",
  };
}

async function promptDiscardEffect(rl, categoryResults, spareDie) {
  if (spareDie.assignedDie.discardEffect !== "nudge") {
    return {
      effect: "none",
      categoryName: null,
      delta: 0,
      reason: "no-discard-effect",
    };
  }

  console.log("\nDiscard Effect");
  console.log(`${spareDie.assignedDie.label} activates nudge: choose a slot and apply +1 or -1.`);
  categoryResults.forEach((entry, index) => {
    console.log(`${index + 1}. ${entry.name} (${entry.value})`);
  });

  while (true) {
    const slotAnswer = await askQuestion(rl, "Choose a slot to nudge: ");
    const slotNumber = Number.parseInt(slotAnswer.trim(), 10);

    if (Number.isInteger(slotNumber) && slotNumber >= 1 && slotNumber <= categoryResults.length) {
      const deltaAnswer = await askQuestion(rl, "Apply +1 or -1? ");
      const trimmedDelta = deltaAnswer.trim();

      if (trimmedDelta === "+1" || trimmedDelta === "1") {
        return {
          effect: "nudge",
          categoryName: categoryResults[slotNumber - 1].name,
          delta: 1,
          reason: "player-choice",
        };
      }

      if (trimmedDelta === "-1") {
        return {
          effect: "nudge",
          categoryName: categoryResults[slotNumber - 1].name,
          delta: -1,
          reason: "player-choice",
        };
      }
    }

    console.log("Please choose a slot number, then +1 or -1.");
  }
}

async function promptRerollChoice(rl, categoryResults, rerollDie) {
  console.log("\nQuality Rolls");
  categoryResults.forEach((entry) => {
    console.log(`${entry.name}: ${entry.assignedDie.label} raw ${entry.raw} on d${entry.sides} -> effective ${entry.value}`);
  });
  console.log(`\nSpare Die: ${rerollDie.assignedDie.label} is available as a hidden reroll or discard.`);
  console.log("1. Replace Singing");
  console.log("2. Replace Lyrics");
  console.log("3. Replace Performance");
  console.log("4. Discard spare die");

  while (true) {
    const answer = await askQuestion(rl, "Choose a reroll option: ");
    const trimmed = answer.trim();

    if (trimmed === "1" || trimmed === "2" || trimmed === "3") {
      return {
        action: "reroll",
        categoryName: categoryResults[Number.parseInt(trimmed, 10) - 1].name,
        reason: "player-choice",
      };
    }

    if (trimmed === "4") {
      return {
        action: "discard",
        categoryName: null,
        reason: "player-choice",
      };
    }

    console.log("Please enter 1, 2, 3, or 4.");
  }
}

async function resolveQuality(rl, options = {}) {
  if (!ENABLE_DICE_LAYER) {
    const rolls = [rollDie(20), rollDie(20), rollDie(20)];
    const total = rolls.reduce((sum, value) => sum + value, 0);
    const band = QUALITY_BANDS.find((entry) => total >= entry.min && total <= entry.max) || QUALITY_BANDS[QUALITY_BANDS.length - 1];

    return {
      rolls,
      total,
      band,
      categoryResults: [],
      reroll: null,
      pattern: { label: "none", bonus: 0 },
    };
  }

  const interactive = options.interactive === true;
  const dicePool = createQualityDicePool();
  const diceAssignments = interactive ? await promptDiceAssignment(rl, dicePool) : getAutoDiceAssignment(dicePool);
  const categoryResults = QUALITY_CATEGORIES.map((name) => {
    const assignedDie = diceAssignments.find((entry) => entry.slotName === name).die;

    return {
      name,
      assignedDie,
      ...rollQualityDie(assignedDie.sides),
      replaced: false,
      originalRaw: null,
      originalValue: null,
      nudged: false,
      nudgeDelta: 0,
    };
  });
  const spareDieAssignment = diceAssignments.find((entry) => entry.slotName === "Spare");
  const rerollDie = {
    assignedDie: spareDieAssignment.die,
    ...rollQualityDie(spareDieAssignment.die.sides),
  };
  const rerollChoice = interactive ? await promptRerollChoice(rl, categoryResults, rerollDie) : getAutoRerollChoice(categoryResults, rerollDie);

  if (rerollChoice.action === "reroll") {
    const target = categoryResults.find((entry) => entry.name === rerollChoice.categoryName);
    target.replaced = true;
    target.originalRaw = target.raw;
    target.originalValue = target.value;
    target.raw = rerollDie.raw;
    target.value = rerollDie.value;
  }

  const discardEffect =
    rerollChoice.action === "discard"
      ? interactive
        ? await promptDiscardEffect(rl, categoryResults, rerollDie)
        : getAutoDiscardEffect(categoryResults, rerollDie)
      : {
          effect: "none",
          categoryName: null,
          delta: 0,
          reason: "not-discarded",
        };

  if (discardEffect.effect === "nudge") {
    const target = categoryResults.find((entry) => entry.name === discardEffect.categoryName);
    target.nudged = true;
    target.nudgeDelta = discardEffect.delta;
    target.value = Math.max(1, target.value + discardEffect.delta);
  }

  const finalValues = categoryResults.map((entry) => entry.value);
  const pattern = getQualityPattern(finalValues);
  const total = finalValues.reduce((sum, value) => sum + value, 0) + pattern.bonus;
  const band = QUALITY_BANDS.find((entry) => total >= entry.min && total <= entry.max) || QUALITY_BANDS[QUALITY_BANDS.length - 1];

  return {
    rolls: categoryResults.map((entry) => entry.value),
    total,
    band,
    diceAssignments,
    categoryResults,
    reroll: {
      die: rerollDie,
      choice: rerollChoice,
    },
    discardEffect,
    pattern,
  };
}

function getFanChangeBand(fanChange) {
  if (fanChange >= 10) {
    return "very positive";
  }

  if (fanChange >= 4) {
    return "positive";
  }

  if (fanChange >= -3) {
    return "neutral/mixed";
  }

  if (fanChange >= -9) {
    return "negative";
  }

  return "strongly negative";
}

function getArtistIdentityDescriptor(dominantGenre, spectrum) {
  if (spectrum <= -4) {
    return `${dominantGenre.toLowerCase()} artist with a strongly mainstream identity`;
  }

  if (spectrum <= -2) {
    return `${dominantGenre.toLowerCase()} artist with mainstream instincts`;
  }

  if (spectrum <= 1) {
    return `genre-bending ${dominantGenre.toLowerCase()} artist`;
  }

  if (spectrum <= 3) {
    return `${dominantGenre.toLowerCase()} artist with experimental tendencies`;
  }

  return `experimental ${dominantGenre.toLowerCase()} act`;
}

function softenExpectation(baseOutcome, detail) {
  if (baseOutcome === "major deviation") {
    return "mild deviation";
  }

  if (baseOutcome === "mild deviation" && detail === "same-genre-medium-stretch") {
    return "mild deviation";
  }

  return baseOutcome;
}

function getExpectation(dominantGenre, songGenre, artistSpectrum, songSpectrum) {
  const sameGenre = dominantGenre === songGenre;
  const spectrumDistance = Math.abs(artistSpectrum - songSpectrum);
  const isFlexibleMiddle = artistSpectrum >= -1 && artistSpectrum <= 1;
  const artistLeansTowardSong = Math.abs(artistSpectrum - songSpectrum) <= 1;
  const anchoredCoreMatch = sameGenre && spectrumDistance === 2 && artistSpectrum <= -2 && songSpectrum <= -4;
  let detail = "medium_mild";
  let baseOutcome = "mild deviation";

  if (sameGenre && spectrumDistance <= 1) {
    detail = "same_genre_close";
    baseOutcome = "strong match";
  } else if (sameGenre && spectrumDistance === 2 && (artistLeansTowardSong || anchoredCoreMatch)) {
    detail = "same_genre_close";
    baseOutcome = "strong match";
  } else if ((!sameGenre && spectrumDistance <= 2) || (sameGenre && spectrumDistance === 3)) {
    detail = "close_mild";
    baseOutcome = "mild deviation";
  } else if (sameGenre && spectrumDistance === 2) {
    detail = "close_mild";
    baseOutcome = "mild deviation";
  } else if ((!sameGenre && spectrumDistance <= 4) || (sameGenre && spectrumDistance === 4)) {
    detail = "medium_mild";
    baseOutcome = "mild deviation";
  } else {
    detail = "true_major_deviation";
    baseOutcome = "major deviation";
  }

  const outcome = isFlexibleMiddle ? softenExpectation(baseOutcome, detail) : baseOutcome;
  const subtype = outcome === "mild deviation" && baseOutcome === "major deviation" && isFlexibleMiddle ? "risky_mild" : detail;

  return {
    baseOutcome,
    detail,
    subtype,
    outcome,
    sameGenre,
    spectrumDistance,
    isFlexibleMiddle,
    modifier: EXPECTATION_MODIFIERS[outcome],
  };
}

function normalizeGenreWeights(weights) {
  const genreNames = Object.keys(weights);
  const flooredWeights = {};

  genreNames.forEach((name) => {
    flooredWeights[name] = Math.max(weights[name], GENRE_MEMORY_FLOOR);
  });

  const total = genreNames.reduce((sum, name) => sum + flooredWeights[name], 0);
  const normalized = {};
  const remainders = [];
  let assigned = 0;

  genreNames.forEach((name) => {
    const exact = total === 0 ? 100 / genreNames.length : (flooredWeights[name] / total) * 100;
    const floored = Math.floor(exact);
    normalized[name] = floored;
    assigned += floored;
    remainders.push({ name, remainder: exact - floored });
  });

  remainders.sort((left, right) => {
    if (right.remainder !== left.remainder) {
      return right.remainder - left.remainder;
    }

    return left.name.localeCompare(right.name);
  });

  let remaining = 100 - assigned;
  let index = 0;

  while (remaining > 0) {
    normalized[remainders[index % remainders.length].name] += 1;
    remaining -= 1;
    index += 1;
  }

  return normalized;
}

function updateGenreWeights(currentWeights, releasedGenre) {
  const nextWeights = cloneWeights(currentWeights);

  Object.keys(nextWeights).forEach((genreName) => {
    if (genreName === releasedGenre) {
      nextWeights[genreName] += GENRE_GAIN;
    } else {
      nextWeights[genreName] = Math.max(0, nextWeights[genreName] - GENRE_LOSS);
    }
  });

  return normalizeGenreWeights(nextWeights);
}

function updateArtistSpectrum(currentSpectrum, songSpectrum) {
  return clamp(Math.round((currentSpectrum * 3 + songSpectrum) / 4), SCORE_MIN, SCORE_MAX);
}

function getSubtypeAdjustment(expectation, qualityBandLabel) {
  if (expectation.outcome !== "mild deviation") {
    return 0;
  }

  const table = MILD_SUBTYPE_ADJUSTMENTS[expectation.subtype];
  if (!table) {
    return 0;
  }

  return table[qualityBandLabel] ?? 0;
}

function getOffGenreFriction(expectation, dominantGenreWeight, qualityBandLabel) {
  if (expectation.sameGenre || expectation.outcome !== "mild deviation") {
    return {
      applied: false,
      adjustment: 0,
    };
  }

  const rule = OFF_GENRE_FRICTION_RULES[expectation.subtype];
  if (!rule) {
    return {
      applied: false,
      adjustment: 0,
    };
  }

  let adjustment = rule.base;

  if (dominantGenreWeight >= 60) {
    adjustment += rule.strongIdentityPenalty;
  }

  if (dominantGenreWeight >= 75) {
    adjustment += rule.veryStrongIdentityPenalty;
  }

  if (qualityBandLabel === "Great") {
    adjustment += 1;
  }

  return {
    applied: adjustment !== 0,
    adjustment,
  };
}

function getMomentumLabel(momentum) {
  if (momentum <= -2) {
    return "cold streak";
  }

  if (momentum === -1) {
    return "cooling off";
  }

  if (momentum === 1) {
    return "building heat";
  }

  if (momentum >= 2) {
    return "hot streak";
  }

  return "stable";
}

function getMomentumAdjustment(momentum, baseFanChangeBeforeMomentum, fatigueScore = 0) {
  if (!ENABLE_MOMENTUM || momentum === 0) {
    return 0;
  }

  if (baseFanChangeBeforeMomentum >= 4) {
    if (momentum >= 2) {
      if (ENABLE_FATIGUE && fatigueScore >= 2) {
        return 1;
      }

      return 2;
    }

    return momentum > 0 ? 1 : 0;
  }

  if (baseFanChangeBeforeMomentum <= -4) {
    if (momentum <= -2) {
      return -2;
    }

    return momentum < 0 ? -1 : 0;
  }

  if (baseFanChangeBeforeMomentum > 0) {
    return momentum > 0 ? 1 : 0;
  }

  if (baseFanChangeBeforeMomentum < 0) {
    return momentum < 0 ? -1 : 0;
  }

  return 0;
}

function getFatigueLabel(fatigueScore) {
  if (fatigueScore >= 2) {
    return "overplayed";
  }

  if (fatigueScore === 1) {
    return "familiar";
  }

  return "fresh";
}

function getReleaseFatigue(releaseHistory, genreName, themeName, songSpectrum) {
  const recentEntries = releaseHistory.slice(-FATIGUE_WINDOW);

  if (!ENABLE_FATIGUE || recentEntries.length === 0) {
    return {
      recentPattern: recentEntries.map((entry) => `${entry.genreName} + ${entry.themeName} (${formatSigned(entry.songScore)})`),
      exactRepetition: false,
      styleRepetition: false,
      exactMatches: 0,
      styleMatches: 0,
      fatigueScore: 0,
      label: getFatigueLabel(0),
    };
  }

  const exactMatches = recentEntries.filter((entry) => entry.genreName === genreName && entry.themeName === themeName).length;
  const styleMatches = recentEntries.filter(
    (entry) => entry.genreName === genreName && Math.abs(entry.songScore - songSpectrum) <= 1,
  ).length;

  let fatigueScore = 0;

  if (exactMatches >= 1) {
    fatigueScore = 1;
  }

  if (styleMatches >= 2) {
    fatigueScore = Math.max(fatigueScore, 1);
  }

  if (exactMatches >= 2 || styleMatches >= 3) {
    fatigueScore = 2;
  }

  return {
    recentPattern: recentEntries.map((entry) => `${entry.genreName} + ${entry.themeName} (${formatSigned(entry.songScore)})`),
    exactRepetition: exactMatches > 0,
    styleRepetition: styleMatches > 0,
    exactMatches,
    styleMatches,
    fatigueScore,
    label: getFatigueLabel(fatigueScore),
  };
}

function getCurrentFreshness(releaseHistory) {
  if (releaseHistory.length < 2) {
    return getFatigueLabel(0);
  }

  const recentEntries = releaseHistory.slice(-FATIGUE_WINDOW);
  const latest = recentEntries[recentEntries.length - 1];
  return getReleaseFatigue(recentEntries.slice(0, -1), latest.genreName, latest.themeName, latest.songScore).label;
}

function getFatigueAdjustment(fatigueScore, baseFanChangeBeforeFatigue) {
  if (!ENABLE_FATIGUE || fatigueScore === 0 || baseFanChangeBeforeFatigue <= 0) {
    return 0;
  }

  if (fatigueScore === 1) {
    return -1;
  }

  if (baseFanChangeBeforeFatigue >= OVERPLAYED_BREAKTHROUGH_THRESHOLD) {
    return -2;
  }

  return -3;
}

function getFatigueCoreBias(fatigueScore, fanChange) {
  if (!ENABLE_FATIGUE || fatigueScore === 0 || fanChange <= 0) {
    return 0;
  }

  return fatigueScore === 1 ? 0.06 : 0.18;
}

function getMomentumChange(fanChangeBand, momentumBefore, fatigueScore, totalFanChange = 0) {
  if (!ENABLE_MOMENTUM) {
    return 0;
  }

  if (fanChangeBand === "very positive") {
    if (ENABLE_FATIGUE && fatigueScore >= 2) {
      if (totalFanChange >= OVERPLAYED_MOMENTUM_BREAKTHROUGH_THRESHOLD) {
        return momentumBefore >= 2 ? 0 : 1;
      }

      if (momentumBefore >= 2) {
        return -1;
      }

      return momentumBefore === 0 ? 1 : 0;
    }

    return momentumBefore < MOMENTUM_MAX ? 1 : 0;
  }

  if (fanChangeBand === "positive") {
    if (momentumBefore < 0) {
      return 1;
    }

    if (ENABLE_FATIGUE && fatigueScore >= 2) {
      return momentumBefore >= 2 ? -1 : 0;
    }

    if (ENABLE_FATIGUE && fatigueScore >= 1) {
      return 0;
    }

    if (momentumBefore === 0) {
      return 1;
    }

    return 0;
  }

  if (fanChangeBand === "negative") {
    if (momentumBefore > 0) {
      return -1;
    }

    if (momentumBefore > MOMENTUM_MIN) {
      return -1;
    }

    return 0;
  }

  if (fanChangeBand === "strongly negative") {
    if (momentumBefore >= 2) {
      return -2;
    }

    return momentumBefore > MOMENTUM_MIN ? -1 : 0;
  }

  if (fanChangeBand === "neutral/mixed") {
    if (momentumBefore > 0) {
      return -1;
    }

    if (momentumBefore < 0) {
      return 1;
    }
  }

  return 0;
}

function splitSignedTotal(total, primaryRatio) {
  if (total === 0) {
    return { primary: 0, secondary: 0 };
  }

  const primary = total > 0 ? Math.round(total * primaryRatio) : Math.ceil(total * primaryRatio);
  return {
    primary,
    secondary: total - primary,
  };
}

function getAudienceSplitRule(expectation, fanChange, dominantGenreWeight) {
  const direction = fanChange >= 0 ? "positive" : "negative";
  let splitRule;

  if (expectation.outcome === "mild deviation") {
    splitRule = MILD_AUDIENCE_SPLIT_OVERRIDES[expectation.subtype]?.[direction] || AUDIENCE_SPLIT_RULES[expectation.outcome][direction];
  } else {
    splitRule = AUDIENCE_SPLIT_RULES[expectation.outcome][direction];
  }

  if (direction === "positive" && expectation.outcome === "mild deviation" && !expectation.sameGenre) {
    let coreBias = 0.08;

    if (expectation.subtype === "medium_mild") {
      coreBias += 0.04;
    }

    if (expectation.subtype === "risky_mild") {
      coreBias += 0.06;
    }

    if (dominantGenreWeight >= 60) {
      coreBias += 0.04;
    }

    if (dominantGenreWeight >= 75) {
      coreBias += 0.02;
    }

    return {
      core: clamp(splitRule.core + coreBias, 0.05, 0.9),
      casual: clamp(splitRule.casual - coreBias, 0.1, 0.95),
    };
  }

  return splitRule;
}

function applyAudienceSegmentation(artistProfile, expectation, fanChange, dominantGenreWeight, fatigueCoreBias) {
  const splitRule = getAudienceSplitRule(expectation, fanChange, dominantGenreWeight);
  const adjustedSplitRule =
    fanChange > 0 && fatigueCoreBias > 0
      ? {
          core: clamp(splitRule.core + fatigueCoreBias, 0.05, 0.9),
          casual: clamp(splitRule.casual - fatigueCoreBias, 0.1, 0.95),
        }
      : splitRule;
  const split = splitSignedTotal(fanChange, adjustedSplitRule.core);
  const coreFansBefore = artistProfile.coreFans;
  const casualFansBefore = artistProfile.casualFans;
  const coreFansAfter = Math.max(0, coreFansBefore + split.primary);
  const casualFansAfter = Math.max(0, casualFansBefore + split.secondary);
  const totalFansAfter = coreFansAfter + casualFansAfter;

  return {
    splitRule: adjustedSplitRule,
    coreFansBefore,
    casualFansBefore,
    coreFanChange: coreFansAfter - coreFansBefore,
    casualFanChange: casualFansAfter - casualFansBefore,
    coreFansAfter,
    casualFansAfter,
    totalFansAfter,
    totalFanChange: totalFansAfter - (coreFansBefore + casualFansBefore),
  };
}

function getBreakthroughOutcome(quality, momentumBefore, fatigue, expectation) {
  if (!ENABLE_BREAKTHROUGHS) {
    return { score: 0, triggered: false, blocked: true, blockedReason: "disabled" };
  }

  if (expectation.outcome === "major deviation") {
    return { score: 0, triggered: false, blocked: true, blockedReason: "major deviation" };
  }

  let score = 0;

  if (quality.band.label === "Strong") {
    score += 2;
  } else if (quality.band.label === "Great") {
    score += 3;
  }

  if (momentumBefore >= 2) {
    score += 2;
  } else if (momentumBefore >= 1) {
    score += 1;
  } else if (momentumBefore < 0) {
    score -= 2;
  }

  if (fatigue.fatigueScore === 0) {
    score += 2;
  } else if (fatigue.fatigueScore >= 2) {
    score -= 4;
  }

  if (expectation.outcome === "mild deviation") {
    score += 1;
  }

  if (fatigue.exactRepetition) {
    score -= 1;
  }

  if (fatigue.styleRepetition) {
    score -= 1;
  }

  return {
    score,
    triggered: score >= BREAKTHROUGH_THRESHOLD,
    blocked: false,
    blockedReason: null,
  };
}

function getBreakthroughFanBonus(quality, expectation) {
  let bonus = quality.band.label === "Great" ? 5 : 4;

  if (expectation.outcome === "mild deviation") {
    bonus += 1;
  }

  return bonus;
}

function applyBreakthroughBonus(audienceChange, bonus) {
  if (bonus <= 0) {
    return audienceChange;
  }

  const split = splitSignedTotal(bonus, BREAKTHROUGH_CORE_RATIO);
  const coreFansAfter = audienceChange.coreFansAfter + split.primary;
  const casualFansAfter = audienceChange.casualFansAfter + split.secondary;
  const totalFansAfter = coreFansAfter + casualFansAfter;

  return {
    ...audienceChange,
    coreFanChange: audienceChange.coreFanChange + split.primary,
    casualFanChange: audienceChange.casualFanChange + split.secondary,
    coreFansAfter,
    casualFansAfter,
    totalFansAfter,
    totalFanChange: totalFansAfter - (audienceChange.coreFansBefore + audienceChange.casualFansBefore),
  };
}

function getAudienceProfile(coreFans, casualFans) {
  const totalFans = coreFans + casualFans;

  if (totalFans === 0) {
    return {
      label: "No audience left",
      coreRatio: 0,
    };
  }

  const coreRatio = coreFans / totalFans;

  if (coreRatio < 0.22) {
    return {
      label: "Very casual-heavy audience",
      coreRatio,
    };
  }

  if (coreRatio < 0.34) {
    return {
      label: "Casual-heavy audience",
      coreRatio,
    };
  }

  if (coreRatio < 0.46) {
    return {
      label: "Broad audience",
      coreRatio,
    };
  }

  if (coreRatio < 0.58) {
    return {
      label: "Mixed audience",
      coreRatio,
    };
  }

  if (coreRatio < 0.72) {
    return {
      label: "Loyal audience",
      coreRatio,
    };
  }

  return {
    label: "Core-driven audience",
    coreRatio,
  };
}

function getAudienceNote(coreFans, casualFans) {
  return getAudienceProfile(coreFans, casualFans).label;
}

function formatPercent(value) {
  return `${Math.round(value * 100)}%`;
}

function getAudienceShiftText(coreFanChange, casualFanChange) {
  if (coreFanChange > 0 && casualFanChange > 0) {
    if (casualFanChange > coreFanChange) {
      return "Broad approval leaned casual.";
    }

    if (coreFanChange > casualFanChange) {
      return "Support leaned core.";
    }

    return "Both audience segments grew.";
  }

  if (coreFanChange >= 0 && casualFanChange < 0) {
    return "Core held while casuals pulled back.";
  }

  if (coreFanChange < 0 && casualFanChange >= 0) {
    return "Casuals held while core slipped.";
  }

  if (coreFanChange === 0 && casualFanChange === 0) {
    return "Both audience segments held steady.";
  }

  if (coreFanChange < 0 && casualFanChange < 0) {
    if (Math.abs(casualFanChange) > Math.abs(coreFanChange)) {
      return "Casual drop-off hit harder than core losses.";
    }

    if (Math.abs(coreFanChange) > Math.abs(casualFanChange)) {
      return "Core support softened more than the casual edge.";
    }

    return "Both audience segments pulled back.";
  }

  return "Audience response split across core and casual fans.";
}

function buildAudienceReactionTag(coreFanChange, casualFanChange) {
  if (coreFanChange > 0 && casualFanChange <= 0) {
    return "Your loyal listeners were the ones who stayed with it.";
  }

  if (coreFanChange >= 0 && casualFanChange < 0) {
    return "The casual edge dropped off first while your core mostly held.";
  }

  if (coreFanChange > casualFanChange && coreFanChange > 0) {
    return "The response was driven more by loyal listeners than by broad reach.";
  }

  if (casualFanChange > coreFanChange && casualFanChange > 0) {
    return "Most of the lift came from broader casual appeal.";
  }

  if (coreFanChange < 0 && casualFanChange < coreFanChange) {
    return "Casual listeners took the miss harder than your core did.";
  }

  return "";
}

function buildFanReaction(expectation, fanChange, audienceChange) {
  const band = getFanChangeBand(fanChange);
  let reaction;

  if (expectation.outcome === "strong match") {
    if (band === "strongly negative" || band === "negative") {
      reaction = "Your audience expected this to connect, so the weak response felt disappointing.";
    } else if (band === "neutral/mixed") {
      reaction = "This fit your lane, but it landed more softly than your audience expected.";
    } else if (band === "positive") {
      reaction = "Your audience responded well to a release that felt true to your identity.";
    } else {
      reaction = "Your audience loved this release and it reinforced exactly who you are.";
    }
  } else if (expectation.outcome === "mild deviation") {
    if (expectation.subtype === "close_mild") {
      if (band === "strongly negative" || band === "negative") {
        reaction = "This was close enough to your lane to feel plausible, which made the weak response more noticeable.";
      } else if (band === "neutral/mixed") {
        reaction = "Your audience mostly treated this as part of your range, even if the response stayed cautious.";
      } else if (band === "positive") {
        reaction = "Your audience treated this as part of your range, and it landed well.";
      } else {
        reaction = "Your audience accepted the variation easily and rewarded it like a natural extension of your sound.";
      }
    } else if (expectation.subtype === "medium_mild") {
      if (band === "strongly negative" || band === "negative") {
        reaction = "The detour felt noticeable, and the weak landing gave your audience reason to pull back.";
      } else if (band === "neutral/mixed") {
        reaction = "The detour was tolerated, but your audience still seems uncertain about it.";
      } else if (band === "positive") {
        reaction = "The detour worked better than expected, and your audience gave it some room.";
      } else {
        reaction = "A noticeable pivot landed cleanly enough that your audience was willing to follow it.";
      }
    } else if (expectation.subtype === "risky_mild") {
      if (band === "strongly negative" || band === "negative") {
        reaction = "Your audience accepted the risk in theory, but the release still lost them.";
      } else if (band === "neutral/mixed") {
        reaction = "The gamble stayed afloat, but your audience still sounds divided on the move.";
      } else if (band === "positive") {
        reaction = "The gamble paid off and your audience seemed willing to follow you.";
      } else {
        reaction = "You pushed hard against your established image, and the audience rewarded the risk.";
      }
    } else if (band === "strongly negative") {
      reaction = "Your audience tolerated the pivot in theory, but the release still lost them hard.";
    } else if (band === "negative") {
      reaction = "The variation felt shaky, and a noticeable part of your audience pulled back.";
    } else if (band === "neutral/mixed") {
      reaction = "The detour was tolerated, but your audience still seems uncertain about it.";
    } else if (band === "positive") {
      reaction = "The variation connected well enough that your audience seemed open to the shift.";
    } else {
      reaction = "The gamble paid off and your audience rewarded the range in your sound.";
    }
  } else if (band === "very positive" || band === "positive") {
    reaction = "This was a real gamble, but strong execution convinced more fans than expected.";
  } else if (band === "neutral/mixed") {
    reaction = "This release pushed against audience expectations, but the fallout stayed manageable.";
  } else {
    reaction = "This release challenged your audience's expectations and the backlash was real.";
  }

  const audienceTag = audienceChange
    ? buildAudienceReactionTag(audienceChange.coreFanChange, audienceChange.casualFanChange)
    : "";

  if (audienceTag) {
    return `${reaction} ${audienceTag}`;
  }

  return reaction;
}

async function simulateRelease(artistProfile, genreName, themeName, options = {}) {
  const song = calculateSongIdentity(genreName, themeName);
  const descriptor = buildSongDescriptor(song);
  const quality = await resolveQuality(options.rl, { interactive: options.interactive === true });
  const dominantGenreBefore = getDominantGenre(artistProfile.genreWeights);
  const dominantGenreWeightBefore = artistProfile.genreWeights[dominantGenreBefore];
  const spectrumBefore = artistProfile.spectrum;
  const fansBefore = artistProfile.fans;
  const coreFansBefore = artistProfile.coreFans;
  const casualFansBefore = artistProfile.casualFans;
  const momentumBefore = artistProfile.momentum;
  const expectation = getExpectation(dominantGenreBefore, genreName, spectrumBefore, song.finalScore);
  const fatigue = getReleaseFatigue(artistProfile.releaseHistory, genreName, themeName, song.finalScore);
  const subtypeAdjustment = getSubtypeAdjustment(expectation, quality.band.label);
  const offGenreFriction = getOffGenreFriction(expectation, dominantGenreWeightBefore, quality.band.label);
  const baseFanChangeBeforeFatigue = quality.band.fanBonus + expectation.modifier + subtypeAdjustment + offGenreFriction.adjustment;
  const fatigueAdjustment = getFatigueAdjustment(fatigue.fatigueScore, baseFanChangeBeforeFatigue);
  const fatigueCoreBias = getFatigueCoreBias(fatigue.fatigueScore, baseFanChangeBeforeFatigue + fatigueAdjustment);
  const baseFanChangeBeforeMomentum = baseFanChangeBeforeFatigue + fatigueAdjustment;
  const momentumAdjustment = getMomentumAdjustment(momentumBefore, baseFanChangeBeforeMomentum, fatigue.fatigueScore);
  const baseFanChange = baseFanChangeBeforeMomentum + momentumAdjustment;
  const audienceChange = applyAudienceSegmentation(
    artistProfile,
    expectation,
    baseFanChange,
    dominantGenreWeightBefore,
    fatigueCoreBias,
  );
  const breakthrough = getBreakthroughOutcome(quality, momentumBefore, fatigue, expectation);
  const breakthroughFanBonus = breakthrough.triggered ? getBreakthroughFanBonus(quality, expectation) : 0;
  const audienceChangeAfterBreakthrough = applyBreakthroughBonus(audienceChange, breakthroughFanBonus);
  const fanChangeBand = getFanChangeBand(audienceChangeAfterBreakthrough.totalFanChange);
  const fanReaction = buildFanReaction(expectation, audienceChangeAfterBreakthrough.totalFanChange, audienceChangeAfterBreakthrough);
  const fansAfter = audienceChangeAfterBreakthrough.totalFansAfter;
  const updatedWeights = updateGenreWeights(artistProfile.genreWeights, genreName);
  const updatedSpectrum = updateArtistSpectrum(spectrumBefore, song.finalScore);
  const dominantGenreAfter = getDominantGenre(updatedWeights);
  const rawMomentumChange = getMomentumChange(fanChangeBand, momentumBefore, 0, audienceChangeAfterBreakthrough.totalFanChange);
  const momentumChange = getMomentumChange(
    fanChangeBand,
    momentumBefore,
    fatigue.fatigueScore,
    audienceChangeAfterBreakthrough.totalFanChange,
  );
  const breakthroughMomentumBonus =
    breakthrough.triggered && momentumBefore >= 1 && momentumBefore + momentumChange < MOMENTUM_MAX ? 1 : 0;
  const momentumAfter = clamp(momentumBefore + momentumChange + breakthroughMomentumBonus, MOMENTUM_MIN, MOMENTUM_MAX);
  const momentumSuppressedByFatigue = momentumChange < rawMomentumChange;

  artistProfile.genreWeights = updatedWeights;
  artistProfile.spectrum = updatedSpectrum;
  artistProfile.fans = fansAfter;
  artistProfile.coreFans = audienceChangeAfterBreakthrough.coreFansAfter;
  artistProfile.casualFans = audienceChangeAfterBreakthrough.casualFansAfter;
  artistProfile.momentum = momentumAfter;
  artistProfile.releaseHistory.push({
    releaseNumber: artistProfile.releaseHistory.length + 1,
    genreName,
    themeName,
    tag: song.tag,
    songScore: song.finalScore,
    colorLabel: descriptor.colorLabel,
    qualityBand: quality.band.label,
    fanChange: audienceChangeAfterBreakthrough.totalFanChange,
    baseFanChange,
    baseFanChangeBeforeFatigue,
    baseFanChangeBeforeMomentum,
    fanChangeBand,
    subtypeAdjustment,
    offGenreFrictionApplied: offGenreFriction.applied,
    offGenreAdjustment: offGenreFriction.adjustment,
    fatigueRecentPattern: fatigue.recentPattern,
    fatigueExactRepetition: fatigue.exactRepetition,
    fatigueStyleRepetition: fatigue.styleRepetition,
    fatigueExactMatches: fatigue.exactMatches,
    fatigueStyleMatches: fatigue.styleMatches,
    fatigueScore: fatigue.fatigueScore,
    fatigueLabel: fatigue.label,
    fatigueAdjustment,
    fatigueCoreBias,
    breakthrough: breakthrough.triggered,
    breakthroughScore: breakthrough.score,
    breakthroughBlocked: breakthrough.blocked,
    breakthroughBlockedReason: breakthrough.blockedReason,
    breakthroughFanBonus,
    breakthroughMomentumBonus,
    momentumSuppressedByFatigue,
    dominantGenreWeightBefore,
    momentumBefore,
    momentumAdjustment,
    momentumChange,
    momentumAfter,
    fansAfter,
    coreFansBefore,
    casualFansBefore,
    coreFanChange: audienceChangeAfterBreakthrough.coreFanChange,
    casualFanChange: audienceChangeAfterBreakthrough.casualFanChange,
    coreFansAfter: audienceChangeAfterBreakthrough.coreFansAfter,
    casualFansAfter: audienceChangeAfterBreakthrough.casualFansAfter,
    dominantGenreBefore,
    dominantGenreAfter,
    spectrumBefore,
    spectrumAfter: updatedSpectrum,
    expectationOutcome: expectation.outcome,
    expectationDetail: expectation.detail,
    expectationSubtype: expectation.subtype,
  });

  return {
    song,
    descriptor,
    quality,
    dominantGenreBefore,
    spectrumBefore,
    expectation,
    fanChange: audienceChangeAfterBreakthrough.totalFanChange,
    baseFanChange,
    baseFanChangeBeforeFatigue,
    baseFanChangeBeforeMomentum,
    fanChangeBand,
    subtypeAdjustment,
    offGenreFrictionApplied: offGenreFriction.applied,
    offGenreAdjustment: offGenreFriction.adjustment,
    fatigueRecentPattern: fatigue.recentPattern,
    fatigueExactRepetition: fatigue.exactRepetition,
    fatigueStyleRepetition: fatigue.styleRepetition,
    fatigueExactMatches: fatigue.exactMatches,
    fatigueStyleMatches: fatigue.styleMatches,
    fatigueScore: fatigue.fatigueScore,
    fatigueLabel: fatigue.label,
    fatigueAdjustment,
    fatigueCoreBias,
    breakthrough: breakthrough.triggered,
    breakthroughScore: breakthrough.score,
    breakthroughBlocked: breakthrough.blocked,
    breakthroughBlockedReason: breakthrough.blockedReason,
    breakthroughFanBonus,
    breakthroughMomentumBonus,
    momentumSuppressedByFatigue,
    dominantGenreWeightBefore,
    momentumBefore,
    momentumAdjustment,
    momentumChange,
    momentumAfter,
    fanReaction,
    fansBefore,
    fansAfter,
    coreFansBefore,
    casualFansBefore,
    coreFanChange: audienceChangeAfterBreakthrough.coreFanChange,
    casualFanChange: audienceChangeAfterBreakthrough.casualFanChange,
    coreFansAfter: audienceChangeAfterBreakthrough.coreFansAfter,
    casualFansAfter: audienceChangeAfterBreakthrough.casualFansAfter,
    updatedWeights,
    updatedSpectrum,
    dominantGenreAfter,
  };
}

function printWeights(weights) {
  return `Pop ${weights.Pop} | Metal ${weights.Metal} | Jazz ${weights.Jazz}`;
}

function printReleaseHistory(releaseHistory) {
  console.log("\nRecent releases");

  if (releaseHistory.length === 0) {
    console.log("No releases yet.");
    return;
  }

  const recentEntries = releaseHistory.slice(-HISTORY_LIMIT);

  recentEntries.forEach((entry) => {
    console.log(
      `#${entry.releaseNumber} ${entry.genreName} + ${entry.themeName} | ${entry.tag} | score ${formatSigned(entry.songScore)} | ${entry.colorLabel} | ${entry.qualityBand} | fans ${formatSigned(entry.fanChange)} -> ${entry.fansAfter}`,
    );
    console.log(
      `   identity ${entry.dominantGenreBefore}/${formatSigned(entry.spectrumBefore)} -> ${entry.dominantGenreAfter}/${formatSigned(entry.spectrumAfter)} | ${entry.expectationOutcome} | ${entry.expectationSubtype || entry.expectationDetail} | ${entry.fanChangeBand}`,
    );
  });
}

function printArtistProfile(artistProfile) {
  const dominantGenre = getDominantGenre(artistProfile.genreWeights);
  const identityDescriptor = getArtistIdentityDescriptor(dominantGenre, artistProfile.spectrum);
  const audienceProfile = getAudienceProfile(artistProfile.coreFans, artistProfile.casualFans);

  console.log("\nArtist Profile");
  console.log(`Artist type: ${artistProfile.artistLabel}`);
  console.log(`Fans: ${artistProfile.fans}`);
  console.log(`Momentum: ${formatSigned(artistProfile.momentum)} (${getMomentumLabel(artistProfile.momentum)})`);
  console.log(`Freshness: ${getCurrentFreshness(artistProfile.releaseHistory)}`);
  console.log(`Audience note: ${audienceProfile.label} (${formatPercent(audienceProfile.coreRatio)} core)`);
  console.log(`Genre identity: ${printWeights(artistProfile.genreWeights)}`);
  console.log(`Artist identity read: ${identityDescriptor}`);
  console.log(`Artist spectrum: ${formatSigned(artistProfile.spectrum)}`);
  console.log(renderSpectrumBar(artistProfile.spectrum));
  printReleaseHistory(artistProfile.releaseHistory);
}

function printReleaseResult(result, artistProfile, options = {}) {
  const isDeveloperMode = options.developerMode === true;
  const audienceProfile = getAudienceProfile(result.coreFansAfter, result.casualFansAfter);

  console.log("\nRelease Result");
  console.log(`Genre: ${result.song.genreName}`);
  console.log(`Theme: ${result.song.themeName}`);
  console.log(`Tag: ${result.song.tag}`);
  console.log(`Song base score: ${formatSigned(result.song.baseScore)}`);
  console.log(`Mismatch: ${result.song.pairingKind} (${result.song.mismatchShift === 0 ? "no shift" : `${formatSigned(result.song.mismatchShift)} toward Experimental`})`);
  console.log(`Song spectrum score: ${formatSigned(result.song.finalScore)}`);
  console.log(`Color label: ${result.descriptor.colorLabel}`);
  console.log(renderSpectrumBar(result.song.finalScore));
  console.log(`Identity read: ${result.descriptor.identityRead}`);
  console.log(`Tag flavor: ${result.descriptor.tagFlavor}`);
  console.log(`Dice assignment: ${result.quality.diceAssignments.map((entry) => `${entry.slotName} ${entry.die.label} (d${entry.die.sides})`).join(" | ")}`);
  result.quality.categoryResults.forEach((entry) => {
    const replacementNote = entry.replaced ? ` (rerolled ${entry.originalRaw} -> ${entry.raw})` : "";
    const nudgeNote = entry.nudged ? ` (nudged ${formatSigned(entry.nudgeDelta)})` : "";
    console.log(`${entry.name}: ${entry.assignedDie.label} raw ${entry.raw} on d${entry.sides} -> ${entry.value}${replacementNote}${nudgeNote}`);
  });
  if (result.quality.reroll) {
    if (result.quality.reroll.choice.action === "reroll") {
      console.log(
        `Reroll: ${result.quality.reroll.die.assignedDie.label} raw ${result.quality.reroll.die.raw} on d${result.quality.reroll.die.sides} -> ${result.quality.reroll.die.value} (reroll ${result.quality.reroll.choice.categoryName})`,
      );
    } else {
      console.log(`Reroll: ${result.quality.reroll.die.assignedDie.label} discarded`);
    }
  }
  if (result.quality.discardEffect.effect === "nudge") {
    console.log(`Discard effect: nudge ${result.quality.discardEffect.categoryName} ${formatSigned(result.quality.discardEffect.delta)}`);
  }
  console.log(`Pattern: ${result.quality.pattern.label} (${formatSigned(result.quality.pattern.bonus)})`);
  console.log(`Quality total: ${result.quality.total}`);
  console.log(`Quality band: ${result.quality.band.label}`);
  console.log(`Artist dominant genre before release: ${result.dominantGenreBefore}`);
  console.log(`Artist spectrum before release: ${formatSigned(result.spectrumBefore)}`);
  console.log(renderSpectrumBar(result.spectrumBefore));
  console.log(`Expectation result: ${result.expectation.outcome}`);
  console.log(`Spectrum distance: ${result.expectation.spectrumDistance}`);
  console.log(`Fan change: ${formatSigned(result.fanChange)}`);
  console.log(`Base fan change: ${formatSigned(result.baseFanChangeBeforeFatigue)}`);
  console.log(
    `Freshness: ${result.fatigueLabel} (${formatSigned(result.fatigueAdjustment)}${result.fatigueCoreBias > 0 ? `, +${Math.round(result.fatigueCoreBias * 100)}% core` : ""})`,
  );
  console.log(`Momentum: ${formatSigned(result.momentumBefore)} ${formatSigned(result.momentumAdjustment)} -> ${formatSigned(result.momentumAfter)} (${getMomentumLabel(result.momentumAfter)})`);
  console.log(`Breakthrough score: ${formatSigned(result.breakthroughScore)}`);
  console.log(`Breakthrough: ${result.breakthrough ? "yes" : "no"}`);
  if (result.breakthroughBlocked) {
    console.log(`Breakthrough blocked by: ${result.breakthroughBlockedReason}`);
  }
  if (result.breakthrough) {
    console.log(`Breakthrough: this release cut through to a wider audience`);
  }
  console.log(`Fan change band: ${result.fanChangeBand}`);
  console.log(`Fan reaction: ${result.fanReaction}`);
  console.log(`Total fans: ${result.fansAfter}`);
  console.log(
    `Audience split: core ${result.coreFansBefore} ${formatSigned(result.coreFanChange)} -> ${result.coreFansAfter} | casual ${result.casualFansBefore} ${formatSigned(result.casualFanChange)} -> ${result.casualFansAfter}`,
  );
  console.log(`Audience shift: ${getAudienceShiftText(result.coreFanChange, result.casualFanChange)}`);
  console.log(`Audience note: ${audienceProfile.label} (${formatPercent(audienceProfile.coreRatio)} core)`);
  console.log(`Updated genre identity: ${printWeights(result.updatedWeights)}`);
  console.log(`Updated artist spectrum: ${formatSigned(result.updatedSpectrum)}`);
  console.log(renderSpectrumBar(result.updatedSpectrum));
  console.log(`Current dominant genre: ${result.dominantGenreAfter}`);
  console.log(`Current identity read: ${getArtistIdentityDescriptor(result.dominantGenreAfter, result.updatedSpectrum)}`);

  if (isDeveloperMode) {
    console.log(`Audience type: ${audienceProfile.label}`);
    console.log(`Core ratio: ${formatPercent(audienceProfile.coreRatio)}`);
    console.log(`Genre matched dominant genre: ${result.expectation.sameGenre ? "yes" : "no"}`);
    console.log(`Middle flexibility active: ${result.expectation.isFlexibleMiddle ? "yes" : "no"}`);
    console.log(`Internal expectation subtype: ${result.expectation.subtype}`);
    console.log(`Base expectation tier: ${result.expectation.baseOutcome}`);
    console.log(`Public expectation tier: ${result.expectation.outcome}`);
    console.log(`Subtype adjustment: ${formatSigned(result.subtypeAdjustment)}`);
    console.log(`Dominant genre weight before release: ${result.dominantGenreWeightBefore}`);
    console.log(`Genre friction applied: ${result.offGenreFrictionApplied ? "yes" : "no"}`);
    console.log(`Off-genre adjustment: ${formatSigned(result.offGenreAdjustment)}`);
    console.log(`Recent release pattern checked: ${result.fatigueRecentPattern.length > 0 ? result.fatigueRecentPattern.join(" | ") : "none"}`);
    console.log(`Dice assignment: ${result.quality.diceAssignments.map((entry) => `${entry.slotName} ${entry.die.label} (d${entry.die.sides}, ${entry.reason})`).join(" | ")}`);
    console.log(
      `Quality raw rolls: ${result.quality.categoryResults.map((entry) => `${entry.name} ${entry.replaced && entry.originalRaw !== null ? `${entry.originalRaw}->${entry.raw}` : entry.raw}`).join(" | ")}`,
    );
    console.log(
      `Quality effective values: ${result.quality.categoryResults.map((entry) => `${entry.name} ${entry.replaced && entry.originalValue !== null ? `${entry.originalValue}->${entry.value}` : entry.nudged ? `${entry.value - entry.nudgeDelta}->${entry.value}` : entry.value}`).join(" | ")}`,
    );
    console.log(
      `Reroll resolution: ${result.quality.reroll.choice.action === "reroll" ? `${result.quality.reroll.choice.categoryName} rerolled via ${result.quality.reroll.choice.reason}` : `discarded via ${result.quality.reroll.choice.reason}`}`,
    );
    console.log(
      `Discard resolution: ${result.quality.discardEffect.effect === "nudge" ? `${result.quality.discardEffect.categoryName} ${formatSigned(result.quality.discardEffect.delta)} via ${result.quality.discardEffect.reason}` : result.quality.discardEffect.reason}`,
    );
    console.log(`Quality pattern: ${result.quality.pattern.label}`);
    console.log(`Pattern bonus: ${formatSigned(result.quality.pattern.bonus)}`);
    console.log(`Final quality total before banding: ${result.quality.total}`);
    console.log(`Fatigue state: ${result.fatigueLabel} (${result.fatigueScore})`);
    console.log(`Exact repetition detected: ${result.fatigueExactRepetition ? "yes" : "no"} (${result.fatigueExactMatches})`);
    console.log(`Style repetition detected: ${result.fatigueStyleRepetition ? "yes" : "no"} (${result.fatigueStyleMatches})`);
    console.log(`Fatigue adjustment: ${formatSigned(result.fatigueAdjustment)}`);
    console.log(`Fatigue core-bias adjustment: ${result.fatigueCoreBias > 0 ? `+${Math.round(result.fatigueCoreBias * 100)}% core` : "none"}`);
    console.log(`Breakthrough score: ${formatSigned(result.breakthroughScore)}`);
    console.log(`Breakthrough: ${result.breakthrough ? "yes" : "no"}`);
    if (result.breakthroughBlocked) {
      console.log(`Breakthrough blocked by: ${result.breakthroughBlockedReason}`);
    }
    console.log(`Breakthrough fan bonus: ${formatSigned(result.breakthroughFanBonus)}`);
    console.log(`Breakthrough momentum bonus: ${formatSigned(result.breakthroughMomentumBonus)}`);
    console.log(`Momentum before release: ${formatSigned(result.momentumBefore)}`);
    console.log(`Core fans before release: ${result.coreFansBefore}`);
    console.log(`Casual fans before release: ${result.casualFansBefore}`);
    console.log(`Base fan change before fatigue: ${formatSigned(result.baseFanChangeBeforeFatigue)}`);
    console.log(`Base fan change before momentum: ${formatSigned(result.baseFanChangeBeforeMomentum)}`);
    console.log(`Momentum adjustment: ${formatSigned(result.momentumAdjustment)}`);
    console.log(`Base total fan change: ${formatSigned(result.baseFanChange)}`);
    console.log(`Core fan change: ${formatSigned(result.coreFanChange)}`);
    console.log(`Casual fan change: ${formatSigned(result.casualFanChange)}`);
    console.log(`Total final fan change: ${formatSigned(result.fanChange)}`);
    console.log(`Momentum suppressed by fatigue: ${result.momentumSuppressedByFatigue ? "yes" : "no"}`);
    console.log(`Momentum change after release: ${formatSigned(result.momentumChange)}`);
    console.log(`Momentum after release: ${formatSigned(result.momentumAfter)}`);
    console.log(`Core fans after release: ${result.coreFansAfter}`);
    console.log(`Casual fans after release: ${result.casualFansAfter}`);
  }

  printReleaseHistory(artistProfile.releaseHistory);
}

function normalizeChoice(value, options) {
  if (!value) {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  return options.find((option) => option.toLowerCase() === normalized) || null;
}

function parseCliArgs(argv) {
  if (argv.includes("--dev")) {
    const artistIndex = argv.indexOf("--artist");
    const artistKey = artistIndex !== -1 ? normalizeChoice(argv[artistIndex + 1], Object.keys(ARTIST_TYPES)) : null;

    return {
      mode: "dev",
      artistKey: artistKey || "Pop",
    };
  }

  const runIndex = argv.indexOf("--run");

  if (runIndex !== -1) {
    const artistIndex = argv.indexOf("--artist");
    const artistKey = artistIndex !== -1 ? normalizeChoice(argv[artistIndex + 1], Object.keys(ARTIST_TYPES)) : null;
    const genreName = normalizeChoice(argv[runIndex + 1], Object.keys(GENRES));
    const themeName = normalizeChoice(argv[runIndex + 2], Object.keys(THEMES));

    if (!genreName || !themeName) {
      throw new Error('Usage: node genre-theme-cli.js --run "<Genre>" "<Theme>" [--artist "<ArtistType>"]');
    }

    return {
      mode: "single",
      artistKey: artistKey || "Pop",
      genreName,
      themeName,
    };
  }

  return { mode: "interactive" };
}

function printSelectionList(title, names, dataMap, secondaryKey) {
  console.log(`\n${title}`);

  names.forEach((name, index) => {
    const item = dataMap[name];
    console.log(`${index + 1}. ${name} (${item.value}, ${secondaryKey} "${item[secondaryKey]}")`);
  });
}

async function promptForChoice(rl, title, names, dataMap, secondaryKey, label) {
  printSelectionList(title, names, dataMap, secondaryKey);

  while (true) {
    const answer = await askQuestion(rl, `Choose a ${label} by number: `);
    const choiceNumber = Number.parseInt(answer.trim(), 10);

    if (Number.isInteger(choiceNumber) && choiceNumber >= 1 && choiceNumber <= names.length) {
      return names[choiceNumber - 1];
    }

    console.log(`Please enter a number from 1 to ${names.length}.`);
  }
}

async function promptForArtistType(rl) {
  const artistKeys = Object.keys(ARTIST_TYPES);

  console.log("\nStarting Artist Types");
  artistKeys.forEach((artistKey, index) => {
    const artist = ARTIST_TYPES[artistKey];
    console.log(
      `${index + 1}. ${artist.label} (weights: ${printWeights(artist.genreWeights)}, spectrum ${formatSigned(artist.spectrum)}, fans ${artist.startingFans})`,
    );
  });

  while (true) {
    const answer = await askQuestion(rl, "Choose a starting artist by number: ");
    const choiceNumber = Number.parseInt(answer.trim(), 10);

    if (Number.isInteger(choiceNumber) && choiceNumber >= 1 && choiceNumber <= artistKeys.length) {
      return artistKeys[choiceNumber - 1];
    }

    console.log(`Please enter a number from 1 to ${artistKeys.length}.`);
  }
}

async function promptForMode(rl) {
  console.log("\nModes");
  console.log("1. Start career");
  console.log("2. Developer mode");
  console.log("3. Quit");

  while (true) {
    const answer = await askQuestion(rl, "Choose a mode: ");
    const trimmed = answer.trim();

    if (trimmed === "1") {
      return "play";
    }

    if (trimmed === "2") {
      return "dev";
    }

    if (trimmed === "3") {
      return "quit";
    }

    console.log("Please enter 1, 2, or 3.");
  }
}

async function promptReleaseAgain(rl) {
  while (true) {
    const answer = await askQuestion(rl, "\nRelease another song? (y/n): ");
    const normalized = answer.trim().toLowerCase();

    if (normalized === "y" || normalized === "yes") {
      return true;
    }

    if (normalized === "n" || normalized === "no") {
      return false;
    }

    console.log("Please enter y or n.");
  }
}

async function promptRunAgain(rl) {
  while (true) {
    const answer = await askQuestion(rl, "\nReturn to main menu? (y/n): ");
    const normalized = answer.trim().toLowerCase();

    if (normalized === "y" || normalized === "yes") {
      return true;
    }

    if (normalized === "n" || normalized === "no") {
      return false;
    }

    console.log("Please enter y or n.");
  }
}

async function runCareerLoop(rl, artistKey) {
  const artistProfile = createArtistProfile(artistKey);
  const genreNames = Object.keys(GENRES);
  const themeNames = Object.keys(THEMES);
  let keepReleasing = true;

  console.log(`\nCareer started as ${artistProfile.artistLabel}.`);

  while (keepReleasing) {
    printArtistProfile(artistProfile);
    const genreName = await promptForChoice(rl, "Genres", genreNames, GENRES, "preference", "genre");
    const themeName = await promptForChoice(rl, "Themes", themeNames, THEMES, "type", "theme");
    const result = await simulateRelease(artistProfile, genreName, themeName, { rl, interactive: true });

    printReleaseResult(result, artistProfile);
    keepReleasing = await promptReleaseAgain(rl);
  }
}

async function printDeveloperMode(artistKey) {
  const artistProfile = createArtistProfile(artistKey);

  console.log(`\nDeveloper Mode: ${artistProfile.artistLabel}`);
  printArtistProfile(artistProfile);

  for (const genreName of Object.keys(GENRES)) {
    for (const themeName of Object.keys(THEMES)) {
      const result = await simulateRelease(artistProfile, genreName, themeName);
      printReleaseResult(result, artistProfile, { developerMode: true });
    }
  }
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2));

  if (cliArgs.mode === "dev") {
    console.log("Music Career Identity Prototype");
    await printDeveloperMode(cliArgs.artistKey);
    return;
  }

  if (cliArgs.mode === "single") {
    const artistProfile = createArtistProfile(cliArgs.artistKey);
    const result = await simulateRelease(artistProfile, cliArgs.genreName, cliArgs.themeName);

    console.log("Music Career Identity Prototype");
    printArtistProfile(createArtistProfile(cliArgs.artistKey));
    printReleaseResult(result, artistProfile);
    return;
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log("Music Career Identity Prototype");

  try {
    let keepRunning = true;

    while (keepRunning) {
      const mode = await promptForMode(rl);

      if (mode === "quit") {
        keepRunning = false;
        continue;
      }

      const artistKey = await promptForArtistType(rl);

      if (mode === "dev") {
        await printDeveloperMode(artistKey);
      } else {
        await runCareerLoop(rl, artistKey);
      }

      keepRunning = await promptRunAgain(rl);
    }
  } finally {
    rl.close();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exitCode = 1;
});
