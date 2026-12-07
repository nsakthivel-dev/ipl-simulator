# IPL Captaincy — Multiplayer T20 Cricket Strategy & Management Game

A production-quality, browser-based multiplayer IPL Cricket Strategy & Management game inspired by the tactical depth of cricket management sims. Built with React, TypeScript, Vite, Tailwind CSS, Node.js, Express, Socket.IO, Drizzle ORM, and PostgreSQL (with automatic local PGlite persistence when `DATABASE_URL` is not configured).

## Features

- **10 Original Fictional Franchises**: Chennai Thunder (`CHE`), Mumbai Phoenix (`MUM`), Bengaluru Vipers (`BLR`), Kolkata Eclipse (`KOL`), Hyderabad Falcons (`HYD`), Rajasthan Dunes (`RAJ`), Delhi Dynamos (`DEL`), Punjab Panthers (`PUN`), Gujarat Guardians (`GUJ`), and Lucknow Leopards (`LKO`), with original SVG logos, mascots, jerseys, banners, stadiums, pitch illustrations, and 250 anime-inspired player portraits.
- **Server-Side T20 Cricket Simulation Engine**: Deterministic, seed-based ball-by-ball simulation factoring batter/bowler skills, matchups (vs pace/vs spin), batting aggression, bowling plans, delivery strategies, 2D field placements, pitch type, weather, dew, ground dimensions, fatigue, form, and chase pressure.
- **Deep Squad & Match Management**: 25-player squads (max 8 overseas), Playing XI selection with server-side validation (11 players, max 4 overseas, min 1 wicketkeeper, min 5 bowling options), batting order, captain/VC/WK designation, and interactive 2D top-down field placement with T20 Powerplay restrictions.
- **Single-Player Career & Multiplayer Leagues**: Play solo against 9 distinct AI managers or host private multiplayer leagues (async or live head-to-head via Socket.IO) with room codes, invitation links, duplicate-join prevention, and reconnection recovery.
- **Full IPL Season & Playoffs**: 70 league matches (14 per franchise), accurate Net Run Rate (NRR) calculation, Qualifier 1, Eliminator, Qualifier 2, Final, Orange Cap, Purple Cap, MVP, Trophy Room, Season History, and downloadable Match Result Posters.
- **Auction Import Module**: Independent integration contracts (`POST /api/auction/import`, `GET /api/auction/import/:auctionId`, `GET /api/auction/import/:auctionId/squads`, `POST /api/auction/import/:auctionId/confirm`) with sample auction JSON support.

## Setup & Local Development

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Generate original SVG assets** (already generated in `public/assets/`)
   ```bash
   npm run assets:generate
   ```
3. **Configure environment**
   Copy `.env.example` to `.env`. If `DATABASE_URL` is omitted, the server automatically uses PostgreSQL via in-process PGlite persisted to `./data/pgdata`.
4. **Run in development or production**
   ```bash
   # Production build + start
   npm run build
   npm start
   ```
5. **Run tests**
   ```bash
   npm test
   ```

## Simulation Formula Summary

Each delivery is simulated deterministically using `SeededRNG(seed + ":seq:" + sequence)`:
- **Effective Batting Rating** = `(0.6 * battingRating + 0.4 * againstPaceOrSpin) / 75 * formMod * fitnessMod * pitchBattingEase`
- **Effective Bowling Rating** = `(bowlingRating / 75) * formMod * fatigueMod * pitchBowlAssist`
- **Matchup Ratio** = `batEffective / max(0.45, bowlEffective)`
- **Outcome Probabilities** scale `pWicket`, `pSix`, `pFour`, `pTwo`, `pOne`, `pWide`, and `pNoBall` with:
  - Team phase approach (`Defensive`, `Balanced`, `Aggressive`, `Very Aggressive`) & individual batter approach
  - Bowling plan & bowler-type-validated delivery strategy (`Yorker`, `Slower ball`, `Bouncer`, `Swing`, `Spin variation`, `Good length`)
  - 2D Field placement impact (`boundarySuppression`, `singleGapFactor`, `catchBonus`)
  - Ground boundary dimensions, dew factor in 2nd innings, and chase required-run-rate pressure.
