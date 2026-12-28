const SCRYFALL_HEADERS = {
  Accept: "application/json",
};
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
let gamemode = "daily";

const query = encodeURIComponent(
        "prefer:oldest (edhrec<2500 edhrec>100 layout:normal is:default) and ((t:land otag:utility-land) or (-t:land))"
    );

function getTodayUTC() {
  return new Date().toISOString().split("T")[0];
}

function hashString(str) {
  let hash = 2166936261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRandom(seed) {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

let todaysCards = [];
let currentIndex;
let currentRandomCard;
let nextRandomCard;

async function loadDailyCards() {
  const today = getTodayUTC();
  document.getElementById("date-label").textContent = `Daily Challenge - ${today} (UTC)`;
  let randomHash = hashString(`1000cards-${today}`);

  const urlStart = "https://api.scryfall.com/cards/search?q=";

  try {
    
    const firstRes = await fetch(`${urlStart}${query}&page=1`, { headers: SCRYFALL_HEADERS });
    const firstData = await firstRes.json();
    const totalCards = firstData.total_cards;

    const chosenCardsIndices = new Set();
    let offset = 0;
    while (chosenCardsIndices.size < 7) {
        chosenCardsIndices.add(Math.floor(createSeededRandom(randomHash + ++offset) * totalCards));
    }

    const pageCache = { 1: firstData.data };

    for (const globalIndex of chosenCardsIndices) {
        const pageNum = Math.floor(globalIndex/175) + 1;
        const indexOnPage = globalIndex % 175;

        if (!pageCache[pageNum]) {
            await delay(100);
            const pageRes = await fetch(`${urlStart}${query}&page=${pageNum}`, { headers: SCRYFALL_HEADERS });
            const pageData = await pageRes.json();
            pageCache[pageNum] = pageData.data;
        }

        todaysCards.push(pageCache[pageNum][indexOnPage]);
    }

    todaysCards.sort((a, b) => a.oracle_text.length - b.oracle_text.length);

    currentIndex = 0;

    const state = getDailyState(today);
    if (state.roundTotals.length >= todaysCards.length) {
        showFinalScore(state);
    } else {
        currentIndex = state.roundTotals.length;
    }

    updateCard();

  } catch (err) {
        document.getElementById("loading-text").textContent =
            "Failed to load card from Scryfall. Please refresh.";
        console.error(err);
  }
}

async function getRandomCard() {
    const urlStart = "https://api.scryfall.com/cards/random?q=";

    try {

        const res = await fetch(`${urlStart}${query}`, { headers: SCRYFALL_HEADERS });
        const data = await res.json();
        nextRandomCard = data;

    } catch (err) {
        document.getElementById("loading-text").textContent =
            "Failed to load card from Scryfall. Please refresh.";
        console.error(err);
    }
}

function updateCard() {
    let card;
    if (gamemode == "daily") {
        card = todaysCards[currentIndex];
        document.getElementById("card-number").innerText = `${currentIndex + 1}/7`
    } else if (gamemode == "infinite") {
        document.getElementById("card-number").style.display = "none";
        currentRandomCard = nextRandomCard;
        card = currentRandomCard;
    }
    resetGuessFields();
    renderCard(card);
    switchInputsEnable(true);
}

function renderCard(card) {
    const img = document.getElementById("card-art");
    img.src = card.image_uris.art_crop;
    img.onload = () => {
        document.getElementById("loading-text").style.display = "none";
        img.style.display = "block";
    };
}

function resetGuessFields() {
    document.getElementById("guess-name").value = "";
    document.getElementById("guess-mana").value = "";
    document.getElementById("guess-type").value = "";
    document.getElementById("guess-oracle").value = "";
    document.getElementById("resultsContainer").style.display = "none";
}

function readGuesses() {
    return {
        name: document.getElementById("guess-name").value.trim(),
        mana: document.getElementById("guess-mana").value.trim(),
        type: document.getElementById("guess-type").value.trim(),
        oracle: document.getElementById("guess-oracle").value.trim(),
    };
}

function switchInputsEnable(enabled) {
    document.getElementById("guess-name").readOnly = !enabled;
    document.getElementById("guess-mana").readOnly = !enabled;
    document.getElementById("guess-type").readOnly = !enabled;
    document.getElementById("guess-oracle").readOnly = !enabled;
    document.getElementById("submit-button").disabled = !enabled;
}

function showResults(nameRes, manaRes, typeRes, rulesRes) {
    document.getElementById("resultsContainer").style.display = "flex";
    setResult(document.getElementById("nameResult"), nameRes);
    setResult(document.getElementById("manaResult"), manaRes);
    setResult(document.getElementById("typelineResult"), typeRes);
    setResult(document.getElementById("rulestextResult"), rulesRes);
    setResult(document.getElementById("totalResult"), Math.round((nameRes + manaRes + typeRes + rulesRes)/4));
}

function setResult(element, result) {
    element.innerText = `${result}%`;
    element.style.color = getResultColor(result);
}

function getResultColor(result) {
    let hue = Math.round((result/100) * 120);
    if (result == 100) hue = 200;
    return `hsl(${hue}, 80%, 45%)`;
}

function submitGuess() {
    switchInputsEnable(false);
    const img = document.getElementById("card-art");
    if (gamemode == "daily") {
        img.src = todaysCards[currentIndex].image_uris.normal;
    } else if (gamemode == "infinite") {
        img.src = currentRandomCard.image_uris.normal;
    }
    const guesses = readGuesses();
    let currentCard;
    if (gamemode == "daily") {
        currentCard = todaysCards[currentIndex];
    } else if (gamemode == "infinite") {
        currentCard = currentRandomCard;
        getRandomCard();
    }
    const nameResult = getStringSimilarity(normalizeOracleText(guesses.name), normalizeOracleText(currentCard.name));
    const manaResult = getManaCostSimilarity(guesses.mana, currentCard.mana_cost);
    const typeResult = getStringSimilarity(normalizeTypeline(guesses.type), normalizeTypeline(currentCard.type_line));
    const rulesResult = getStringSimilarity(normalizeOracleText(guesses.oracle, currentCard.name), normalizeOracleText(currentCard.oracle_text, currentCard.name));
    showResults(nameResult, manaResult, typeResult, rulesResult);
    if (gamemode == "daily") {
        const totalScore = Math.round((nameResult + manaResult + typeResult + rulesResult) / 4);
        const today = getTodayUTC();
        const state = getDailyState(today);
    
        if (state.roundTotals.length === currentIndex) {
            state.roundTotals.push(totalScore);
            state.roundResults.push([nameResult, manaResult, typeResult, rulesResult]);
            saveDailyState(state);
        }
    }
}

async function next() {
    if (gamemode == "daily") {
        if (currentIndex < 6) {
            currentIndex++;
            updateCard();
        } else {
            showFinalScore();
        }
    } else if (gamemode == "infinite") {
        updateCard();
    }
}

function getDailyState(today) {
    const saved = localStorage.getItem(`1000cards-${today}`);
    if (saved) {
        return JSON.parse(saved);
    }
    else {
        return {
            date: today,
            roundTotals: [],
            roundResults: [],
        };
    }
}

function saveDailyState(state) {
    localStorage.setItem(`1000cards-${state.date}`, JSON.stringify(state));
}

function normalizeOracleText(text, cardName) {
    let clean = text.toLowerCase();

    // Replace full card name with '~' so players aren't penalized for shorthand
    if (cardName) {
    const escapedName = cardName.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(escapedName, 'g'), '~');
    }

    clean = clean.replace(/\bthis\s+\w+\b/g, '~');

    // Remove reminder text in parentheses, e.g. "(This creature can't be blocked...)"
    clean = clean.replace(/\([^)]*\)/g, '');

    // Remove curly braces around symbols like {T} -> t, {W} -> w
    clean = clean.replace(/[{}]/g, '');

    // Remove punctuation except '~' and numbers/letters, then collapse whitespace
    clean = clean.replace(/[^a-z0-9~\-+\s]/g, '').trim();

    return clean;
}

function normalizeTypeline(text) {
    let clean = text.toLowerCase();
    clean = clean.replace(/[^a-z0-9]/g, '').trim();
    return clean;
}

function parseManaSymbols(manaStr) {
  if (!manaStr) return [];
  let clean = manaStr.toLowerCase()
  clean = clean.trim();

  // If the user typed braces like "{2}{U}{R}" or "{W/U}", extract each "{...}" block
  const bracedMatches = clean.match(/\{[^}]+\}/g);
  if (bracedMatches) {
    return bracedMatches.map((s) => s.replace(/[{}]/g, "")).sort();
  }

  // Otherwise split unbraced input (e.g., "10ug" -> ["10", "u", "g"], "w/u" -> ["w/u"])
  const tokens = clean.match(/\d+|[wubrgcxyzps]\/[wubrgcxyzps]|[wubrgcxyzps]/g);
  return tokens ? tokens.sort() : [];
}

function getManaCostSimilarity(guess, actualManaCost) {
  const guessSymbols = parseManaSymbols(guess);
  const actualSymbols = parseManaSymbols(actualManaCost);

  // Handle 0-cost cards (like Ornithopter or lands with empty mana_cost)
  if (guessSymbols.length === 0 && actualSymbols.length === 0) return 100;
  if (guessSymbols.length === 0 || actualSymbols.length === 0) return 0;

  // Count matching symbols (multiset intersection so {U}{U} vs {U} is 50%, not 100%)
  const remaining = [...actualSymbols];
  let matches = 0;

  for (const sym of guessSymbols) {
    const idx = remaining.indexOf(sym);
    if (idx !== -1) {
      matches++;
      remaining.splice(idx, 1); // Remove matched symbol so duplicates aren't double-counted
    }
  }

  const totalSymbols = Math.max(guessSymbols.length, actualSymbols.length);
  return Math.round((matches / totalSymbols) * 100);
}


function getStringSimilarity(str1, str2) {
    str1 = str1.toLowerCase();
    str2 = str2.toLowerCase();
    if (str1 === str2) return 100;
    if (!str1 || !str2) return 0;

    const matrix = Array.from({ length: str1.length + 1 }, () =>
        new Array(str2.length + 1).fill(0)
    );

    for (let i = 0; i <= str1.length; i++) matrix[i][0] = i;
    for (let j = 0; j <= str2.length; j++) matrix[0][j] = j;

    for (let i = 1; i <= str1.length; i++) {
    for (let j = 1; j <= str2.length; j++) {
            const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
            matrix[i][j] = Math.min(
            matrix[i - 1][j] + 1,      // deletion
            matrix[i][j - 1] + 1,      // insertion
            matrix[i - 1][j - 1] + cost // substitution
            );
        }
    }

    const distance = matrix[str1.length][str2.length];
    const maxLength = Math.max(str1.length, str2.length);
    return Math.round(((maxLength - distance) / maxLength) * 100);
}

function showOracle() {
    const oracleModal = document.getElementById("oraclemodal")
    oracleModal.style.display = "block";
    document.getElementById("close").onclick = function() {
        oracleModal.style.display = "none";
    };
    window.onclick = function(event) {
        if (event.target == oracleModal) {
            oracleModal.style.display = "none";
        }
    };

    let card;
    if (gamemode == "daily") {
        card = todaysCards[currentIndex];
    } else if (gamemode == "infinite") {
        card = currentRandomCard;
    }

    document.getElementById("actual-oracle-text").innerText = normalizeOracleText(card.oracle_text, card.name);

    const guessOracleText = document.getElementById("guess-oracle-text")
    const enteredOracleText = document.getElementById("guess-oracle").value.trim();
    guessOracleText.innerText = normalizeOracleText(enteredOracleText, card.name);
}

function showFinalScore() {
    document.getElementById("finalmodal").style.display = "block";
    const today = getTodayUTC();
    const todayState = getDailyState(today);
    const averageScore = Math.round(
        todayState.roundTotals.reduce((sum, val) => sum + val, 0) / todayState.roundTotals.length
    );
    for (i = 0; i < 7; i++) {
        document.getElementById(`finalmodal-image-${i}`).src = todaysCards[i].image_uris.normal;

        document.getElementById(`finalmodal-results-name-${i}`).innerText = `${todayState.roundResults[i][0]}%`;
        document.getElementById(`finalmodal-results-name-${i}`).style.color = getResultColor(todayState.roundResults[i][0]);
        document.getElementById(`finalmodal-results-mana-${i}`).innerText = `${todayState.roundResults[i][1]}%`;
        document.getElementById(`finalmodal-results-mana-${i}`).style.color = getResultColor(todayState.roundResults[i][1]);
        document.getElementById(`finalmodal-results-type-${i}`).innerText = `${todayState.roundResults[i][2]}%`;
        document.getElementById(`finalmodal-results-type-${i}`).style.color = getResultColor(todayState.roundResults[i][2]);
        document.getElementById(`finalmodal-results-oracle-${i}`).innerText = `${todayState.roundResults[i][3]}%`;
        document.getElementById(`finalmodal-results-oracle-${i}`).style.color = getResultColor(todayState.roundResults[i][2]);
        document.getElementById(`finalmodal-results-total-${i}`).innerText = `${todayState.roundTotals[i]}%`;
        document.getElementById(`finalmodal-results-total-${i}`).style.color = getResultColor(todayState.roundTotals[i]);
    }
    document.getElementById("finalmodal-results-final").innerText = `${averageScore}%`;
    document.getElementById("finalmodal-results-final").style.color = getResultColor(averageScore);
}

function getScoreEmoji(percentage) {
    if (percentage == 100) return "🟦";
    if (percentage >= 75) return "🟩";
    if (percentage >= 50) return "🟨";
    if (percentage >= 25) return "🟧";
    return "🟥";
}

function buildShareableText(state) {
    const averageScore = Math.round(
        state.roundTotals.reduce((sum, val) => sum + val, 0) / state.roundTotals.length
    );

    /*const lines = state.roundTotals.map( 
        (percentage, index) => `Card #${index+1}: ${getScoreEmoji(percentage)} ${percentage}%`
    );*/

    let lines = [];

    for (i = 0; i < 7; i++) {
        const nameResult = getScoreEmoji(state.roundResults[i][0]);
        const manaResult = getScoreEmoji(state.roundResults[i][1]);
        const typeResult = getScoreEmoji(state.roundResults[i][2]);
        const oracleResult = getScoreEmoji(state.roundResults[i][3]);
        lines.push(`${nameResult} ${manaResult} ${typeResult} ${oracleResult} Total: ${getScoreEmoji(state.roundTotals[i])} ${state.roundTotals[i]}%`);
    }

    return [
        `1000 Cards - ${state.date}`,
        "https://bean-ie.github.io/1000cards/",
        "Name, Mana, Type, Oracle",
        ...lines,
        `Final Score: ${getScoreEmoji(averageScore)} ${averageScore}%`,
    ].join("\n");
}

async function copyResultsToClipboard() {
    const today = getTodayUTC();
    const state = getDailyState(today);
    const shareText = buildShareableText(state);
    
    await navigator.clipboard.writeText(shareText);

    const btn = document.getElementById("share-button");
    btn.innerText = "Copied!";
    setTimeout(() => (btn.innerText = "Share Results"), 2000);
}

async function switchToInfinite() {
    document.getElementById("finalmodal").style.display = "none";
    document.getElementById("date-label").textContent = `Infinite Mode`;
    gamemode = "infinite";
    await getRandomCard();
    updateCard();
}

loadDailyCards();