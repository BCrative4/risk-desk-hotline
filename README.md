# Risk Desk Hotline

A voice hotline that checks the risk of a Solana token over a phone call, built for the Twilio Voice AI Hackathon.

Callers say a token symbol and hear a plain language report with a risk score, pool liquidity, estimated price slippage, a safe size cap, and a simple verdict. It measures risk only and never gives buy or sell advice.

## Status

Live. Call +15075411812 and say DCAT for the demo sample, or say BONK for a live pool check. The number was bought with hackathon promo credit only, and its voice webhook points at a deployed Twilio Function, `twilio-function-voice.js` in this repo. Demo symbols answer from sample data so the demo never breaks. Any other symbol is checked against the highest liquidity Solana pool with that exact symbol from live DexScreener data, and the hotline says plainly that a spoken symbol alone cannot prove token identity. Sample mode also works offline with no keys.

## Try it

Run the spoken style report as text:

```bash
python3 app.py demo DCAT
```

Run the voice webhook server:

```bash
python3 app.py
```

Then open `/health` for a status check or `/voice` for the TwiML speech gather that asks for a token symbol. The `/check` route reads the heard symbol and speaks the risk report.

## How it works

The first version uses plain TwiML speech gather, so it can be tested as soon as a Twilio number exists. Conversation Relay can replace the gather step later for a smoother two way voice flow, while the risk logic stays the same.

The risk logic in `risk_desk.py` scores pool liquidity depth, volume against liquidity, liquidity against fully diluted valuation, pool age, and 24 hour price movement. The safe size cap is 1 percent of pool liquidity. Scores under 30 mean OK to check, 30 to 59 mean caution, and 60 or above mean avoid.

## License

MIT. See `LICENSE`.
