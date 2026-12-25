const SCRYFALL_HEADERS = {
  Accept: "application/json",
};
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

function getTodayUTC() {
  return new Date().toISOString().split("T")[0];
}

function hashString(str) {
  let hash = 2166136261;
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

async function loadDailyCard() {
  const today = getTodayUTC();
  document.getElementById("date-label").textContent = `Daily Challenge • ${today} (UTC)`;
  let randomHash = hashString(`1000cards-${today}`);

  const query = encodeURIComponent(
    "(edhrec<2500 edhrec>100 layout:normal game:paper) and ((t:land otag:utility-land) or (-t:land))"
  );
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
    const dailyCards = [];

    for (const globalIndex of chosenCardsIndices) {
        const pageNum = Math.floor(globalIndex/175) + 1;
        const indexOnPage = globalIndex % 175;

        if (!pageCache[pageNum]) {
            await delay(100);
            const pageRes = await fetch(`${urlStart}${query}&page=${pageNum}`, { headers: SCRYFALL_HEADERS });
            const pageData = await pageRes.json();
            pageCache[pageNum] = pageData.data;
        }

        dailyCards.push(pageCache[pageNum][indexOnPage]);
    }

    dailyCards.sort((a, b) => a.oracle_text.length - b.oracle_text.length);
    dailyCards.forEach((card) => {
        console.log(card.name);
    })

  } catch (err) {
    document.getElementById("loading-text").textContent =
      "Failed to load card from Scryfall. Please refresh.";
    console.error(err);
  }
}

function renderCard(card) {
    const img = document.getElementById("card-art");
    img.src = card.image_uris.art_crop;
    img.onload = () => {
        document.getElementById("loading-text").style.display = "none";
        img.style.display = "block";
    };
}

loadDailyCard();