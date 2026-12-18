// Risk Desk Hotline, Twilio Function version.
// One public endpoint: first call asks for a token symbol by speech,
// the gather posts back to the same URL with SpeechResult and the
// function speaks the risk report. Demo symbols answer from sample
// data so the demo never breaks. Any other symbol looks up the
// highest liquidity Solana pool with that exact symbol on the free
// DexScreener API, no key needed, and says plainly that a spoken
// symbol alone cannot prove which token it is.

const TOKENS = [
  { symbol: "DCAT", name: "Desk Cat", liquidity: 210000, volume: 180000, fdv: 4200000, ageHours: 960, change24h: 18.2 },
  { symbol: "QFROG", name: "Quiet Frog", liquidity: 88000, volume: 61000, fdv: 1900000, ageHours: 300, change24h: 12.5 },
  { symbol: "MRT", name: "Moon Rocket Turbo", liquidity: 9000, volume: 480000, fdv: 28000000, ageHours: 2, change24h: 640 },
  { symbol: "SBEAR", name: "Sleepy Bear", liquidity: 150000, volume: 18000, fdv: 3100000, ageHours: 2400, change24h: -18.9 },
];

function assess(t) {
  let score = 0;
  const liq = t.liquidity;
  if (liq >= 250000) score += 0;
  else if (liq >= 100000) score += 10;
  else if (liq >= 50000) score += 20;
  else if (liq >= 20000) score += 35;
  else score += 50;

  const ratio = liq > 0 ? t.volume / liq : 0;
  if (ratio > 5) score += 20;
  else if (ratio > 2) score += 12;
  else if (ratio >= 0.3) score += 0;
  else score += 15;

  if (t.fdv > 0) {
    const backing = liq / t.fdv;
    if (backing < 0.02) score += 15;
    else if (backing < 0.05) score += 8;
  }

  if (t.ageHours < 24) score += 15;
  else if (t.ageHours < 72) score += 8;

  const move = Math.abs(t.change24h);
  if (move > 100) score += 10;
  else if (move > 50) score += 5;

  score = Math.min(score, 100);
  const verdict = score < 30 ? "OK to check" : score < 60 ? "Careful" : "Avoid";
  const reserve = liq / 2;
  const impact100 = reserve > 0 ? (100 * 100) / (reserve + 100) : 100;
  return { score, verdict, impact100, safeMax: liq * 0.01 };
}

function money(v) {
  return Math.round(v).toLocaleString("en-US") + " dollars";
}

function findToken(query) {
  const q = (query || "").trim().toLowerCase().replace(/[^a-z0-9 ]/g, "");
  if (!q) return null;
  return (
    TOKENS.find((t) => q === t.symbol.toLowerCase() || q === t.name.toLowerCase()) ||
    TOKENS.find((t) => q.includes(t.symbol.toLowerCase()) || t.name.toLowerCase().includes(q)) ||
    null
  );
}

async function findLiveToken(query) {
  const symbol = (query || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!symbol || symbol.length > 12) return null;
  try {
    const res = await fetch(
      "https://api.dexscreener.com/latest/dex/search?q=" + encodeURIComponent(symbol)
    );
    if (!res.ok) return null;
    const data = await res.json();
    const pairs = (data.pairs || []).filter(
      (p) =>
        p.chainId === "solana" &&
        p.baseToken &&
        (p.baseToken.symbol || "").toUpperCase() === symbol &&
        p.liquidity &&
        p.liquidity.usd > 0
    );
    if (!pairs.length) return null;
    pairs.sort((a, b) => b.liquidity.usd - a.liquidity.usd);
    const p = pairs[0];
    return {
      symbol,
      name: p.baseToken.name || symbol,
      liquidity: p.liquidity.usd,
      volume: (p.volume && p.volume.h24) || 0,
      fdv: p.fdv || 0,
      ageHours: p.pairCreatedAt
        ? Math.max(0, (Date.now() - p.pairCreatedAt) / 3600000)
        : 9999,
      change24h: (p.priceChange && p.priceChange.h24) || 0,
      live: true,
    };
  } catch (e) {
    return null;
  }
}

exports.handler = async function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();
  const heard = event.SpeechResult || "";

  if (!heard) {
    const gather = twiml.gather({ input: "speech", speechTimeout: "auto" });
    gather.say(
      "Welcome to Risk Desk Hotline. Say a Solana token symbol to check its pool risk. This measures risk only, not financial advice."
    );
    twiml.say("No token heard. Goodbye.");
    return callback(null, twiml);
  }

  const token = findToken(heard) || (await findLiveToken(heard));
  if (!token) {
    twiml.say(
      "I could not find a Solana pool for that symbol. Try one of these demo symbols. " +
        TOKENS.map((t) => t.symbol).join(", ") +
        ". This measures risk only. It is not financial advice."
    );
  } else {
    const r = assess(token);
    twiml.say(
      token.symbol +
        (token.live
          ? ". Live check of the highest liquidity Solana pool with that symbol. A spoken symbol alone cannot prove the token identity. "
          : ". Demo sample. ") +
        "Risk score " + r.score + " out of 100. " +
        "Verdict, " + r.verdict + ". " +
        "Pool liquidity is " + money(token.liquidity) + ". " +
        "A 100 dollar buy could move the price about " + r.impact100.toFixed(2) + " percent. " +
        "The safe size cap is " + money(r.safeMax) + ", which is 1 percent of liquidity. " +
        "This measures risk only. It is not financial advice."
    );
  }

  const again = twiml.gather({ input: "speech", speechTimeout: "auto" });
  again.say("Say another token symbol, or hang up to finish.");
  return callback(null, twiml);
};
