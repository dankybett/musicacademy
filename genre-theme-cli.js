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

const SCORE_MIN = -5;
const SCORE_MAX = 5;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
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
      mismatchShift: 3,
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
  const mismatchShift = mismatchDetails.mismatchShift;
  const finalScore = clamp(baseScore + mismatchShift, SCORE_MIN, SCORE_MAX);

  return {
    genreName,
    themeName,
    tag: getTag(genreName, themeName),
    genreContribution: genre.value,
    themeContribution: theme.value,
    baseScore,
    isMatch,
    pairingKind: mismatchDetails.pairingKind,
    mismatchShift,
    finalScore,
  };
}

function getSpectrumDescriptor(score) {
  if (score <= -4) {
    return {
      colorLabel: "Mainstream",
      interpretation: "locks into an immediate, crowd-friendly identity with almost no friction",
    };
  }

  if (score <= -1) {
    return {
      colorLabel: "Accessible",
      interpretation: "stays catchy and familiar, but carries enough bite to stand apart a little",
    };
  }

  if (score <= 1) {
    return {
      colorLabel: "Distinct",
      interpretation: "feels recognizable at first, then reveals a quirk that gives it a clearer personality",
    };
  }

  if (score <= 3) {
    return {
      colorLabel: "Art-Forward",
      interpretation: "pushes beyond genre comfort and starts to feel intentionally off-center",
    };
  }

  if (score === 4) {
    return {
      colorLabel: "Experimental",
      interpretation: "pushes to the edge of its genre identity and feels deliberately unstable or risky",
    };
  }

  return {
    colorLabel: "Extreme",
    interpretation: "leans fully into a niche identity and reads as bold, extreme, or uncompromising",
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

function buildInterpretation(result) {
  const descriptor = getSpectrumDescriptor(result.finalScore);
  const flavor = getTagFlavor(result.tag);

  return {
    colorLabel: descriptor.colorLabel,
    identityRead: descriptor.interpretation,
    tagFlavor: flavor,
  };
}

function renderSpectrumBar(score) {
  const slots = 11;
  const markerIndex = score - SCORE_MIN;
  const cells = Array.from({ length: slots }, (_, index) => (index === markerIndex ? "^" : "-"));
  return `Cohesive [${cells.join("")}] Unique`;
}

function printSelectionList(title, entries, valueKey, labelKey) {
  console.log(`\n${title}`);

  entries.forEach((name, index) => {
    const item = valueKey === "genre" ? GENRES[name] : THEMES[name];
    const secondaryLabel = labelKey === "preference" ? item.preference : item.type;
    console.log(`${index + 1}. ${name} (${item.value}, ${labelKey} "${secondaryLabel}")`);
  });
}

async function promptForChoice(rl, title, names, kind) {
  const labelKey = kind === "genre" ? "preference" : "type";
  printSelectionList(title, names, kind, labelKey);

  while (true) {
    const answer = await askQuestion(rl, `Choose a ${kind} by number: `);
    const choiceNumber = Number.parseInt(answer.trim(), 10);

    if (Number.isInteger(choiceNumber) && choiceNumber >= 1 && choiceNumber <= names.length) {
      return names[choiceNumber - 1];
    }

    console.log(`Please enter a number from 1 to ${names.length}.`);
  }
}

function printResult(result) {
  const matchLabel = result.isMatch ? "match" : "mismatch";
  const shiftLabel = result.mismatchShift === 0 ? "no shift applied" : `+${result.mismatchShift} toward Unique`;
  const descriptor = buildInterpretation(result);

  console.log("\nSong Identity");
  console.log(`Genre: ${result.genreName}`);
  console.log(`Theme: ${result.themeName}`);
  console.log(`Tag: ${result.tag}`);
  console.log(`Genre contribution: ${formatSigned(result.genreContribution)}`);
  console.log(`Theme contribution: ${formatSigned(result.themeContribution)}`);
  console.log(`Pairing: ${matchLabel} (${result.pairingKind})`);
  console.log(`Base spectrum score: ${formatSigned(result.baseScore)}`);
  console.log(`Mismatch shift: ${shiftLabel}`);
  console.log(`Final spectrum score: ${formatSigned(result.finalScore)}`);
  console.log(`Color label: ${descriptor.colorLabel}`);
  console.log(renderSpectrumBar(result.finalScore));
  console.log(`Identity read: ${descriptor.identityRead}`);
  console.log(`Tag flavor: ${descriptor.tagFlavor}`);
}

function formatSigned(value) {
  return value >= 0 ? `+${value}` : `${value}`;
}

function askQuestion(rl, prompt) {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

function printDeveloperMatrix() {
  console.log("\nDeveloper Mode: All Genre + Theme Pairings");

  for (const genreName of Object.keys(GENRES)) {
    for (const themeName of Object.keys(THEMES)) {
      const result = calculateSongIdentity(genreName, themeName);
      const descriptor = buildInterpretation(result);
      console.log(
        [
          `${genreName} + ${themeName}`,
          `Tag: ${result.tag}`,
          `Base: ${formatSigned(result.baseScore)}`,
          `Score: ${formatSigned(result.finalScore)}`,
          `Color: ${descriptor.colorLabel}`,
          result.isMatch ? "strong match" : `${result.pairingKind} (+${result.mismatchShift})`,
          `Identity: ${descriptor.identityRead}`,
          `Flavor: ${descriptor.tagFlavor}`,
        ].join(" | "),
      );
      console.log(`  ${renderSpectrumBar(result.finalScore)}`);
    }
  }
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
    return { mode: "dev" };
  }

  const runIndex = argv.indexOf("--run");

  if (runIndex !== -1) {
    const genreName = normalizeChoice(argv[runIndex + 1], Object.keys(GENRES));
    const themeName = normalizeChoice(argv[runIndex + 2], Object.keys(THEMES));

    if (!genreName || !themeName) {
      throw new Error('Usage: node genre-theme-cli.js --run "<Genre>" "<Theme>"');
    }

    return {
      mode: "single",
      genreName,
      themeName,
    };
  }

  return { mode: "interactive" };
}

async function promptForMode(rl) {
  console.log("\nModes");
  console.log("1. Play");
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

async function promptReplay(rl) {
  while (true) {
    const answer = await askQuestion(rl, "\nRun again? (y/n): ");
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

async function runPlayMode(rl) {
  const genreNames = Object.keys(GENRES);
  const themeNames = Object.keys(THEMES);
  const genreName = await promptForChoice(rl, "Genres", genreNames, "genre");
  const themeName = await promptForChoice(rl, "Themes", themeNames, "theme");
  const result = calculateSongIdentity(genreName, themeName);

  printResult(result);
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2));

  if (cliArgs.mode === "dev") {
    console.log("Genre + Theme Identity Prototype");
    printDeveloperMatrix();
    return;
  }

  if (cliArgs.mode === "single") {
    console.log("Genre + Theme Identity Prototype");
    printResult(calculateSongIdentity(cliArgs.genreName, cliArgs.themeName));
    return;
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log("Genre + Theme Identity Prototype");

  try {
    let shouldContinue = true;

    while (shouldContinue) {
      const mode = await promptForMode(rl);

      if (mode === "quit") {
        shouldContinue = false;
        continue;
      }

      if (mode === "dev") {
        printDeveloperMatrix();
      } else {
        await runPlayMode(rl);
      }

      shouldContinue = await promptReplay(rl);
    }
  } finally {
    rl.close();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exitCode = 1;
});
