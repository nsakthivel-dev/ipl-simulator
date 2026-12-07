import { FRANCHISES } from '../../shared/franchises.js';
import type { BattingHand, BowlingStyle, PlayerAttributes, PlayerRole } from '../../shared/types.js';

export interface SeedPlayer {
  id: string;
  externalPlayerId: string;
  name: string;
  nationality: string;
  isOverseas: boolean;
  age: number;
  role: PlayerRole;
  battingHand: BattingHand;
  bowlingStyle: BowlingStyle;
  defaultFranchiseId: string;
  portraitUrl: string;
  battingRating: number;
  bowlingRating: number;
  fieldingRating: number;
  overallRating: number;
  basePrice: number;
  attributes: PlayerAttributes;
}

const INDIAN_FIRST = [
  'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Reyansh', 'Sai', 'Krishna',
  'Ishaan', 'Shaurya', 'Rohan', 'Karthik', 'Nikhil', 'Pranav', 'Siddharth', 'Varun',
  'Harsh', 'Yash', 'Dev', 'Kunal', 'Manish', 'Rishabh', 'Shubham', 'Tanmay',
  'Anirudh', 'Deepak', 'Gaurav', 'Hemant', 'Jayesh', 'Kiran', 'Lakshay', 'Mayank',
  'Naveen', 'Omkar', 'Parth', 'Rahul', 'Saurabh', 'Tushar', 'Uday', 'Vikram',
  'Akash', 'Bhavesh', 'Chetan', 'Darshan', 'Eshan', 'Farhan', 'Gautam', 'Hitesh',
];

const INDIAN_LAST = [
  'Sharma', 'Verma', 'Patel', 'Reddy', 'Nair', 'Iyer', 'Menon', 'Kulkarni',
  'Deshmukh', 'Joshi', 'Chopra', 'Malhotra', 'Kapoor', 'Singhania', 'Rathore', 'Chauhan',
  'Yadav', 'Tiwari', 'Mishra', 'Pandey', 'Bhat', 'Shetty', 'Rao', 'Gowda',
  'Agarwal', 'Bansal', 'Gupta', 'Mehta', 'Shah', 'Parekh', 'Srinivasan', 'Subramanian',
  'Chatterjee', 'Mukherjee', 'Sen', 'Das', 'Biswas', 'Gill', 'Sandhu', 'Dhillon',
];

const OVERSEAS_POOLS: Array<{ nationality: string; first: string[]; last: string[] }> = [
  {
    nationality: 'Australia',
    first: ['Liam', 'Mitchell', 'Lachlan', 'Callum', 'Cooper', 'Hamish', 'Riley', 'Declan'],
    last: ['Marsh', 'Thornton', 'McAllister', 'vance', 'Sinclair', 'Bannister', 'Kerr', 'Hollis'],
  },
  {
    nationality: 'England',
    first: ['Oliver', 'Harry', 'Ben', 'George', 'Theo', 'alfie', 'Jude', 'Marcus'],
    last: ['Whitaker', 'Bramwell', 'Lancaster', 'Fletcher', 'Aldridge', 'Cromwell', 'Houghton', 'Finch'],
  },
  {
    nationality: 'South Africa',
    first: ['Kagiso', 'Rassie', 'Janneman', 'Dewald', 'Tristan', 'Heinrich', 'Marco', 'Lungi'],
    last: ['Van Der Berg', 'Pretorius', 'Coetzee', 'Malan', 'Nortje', 'du Plessis', 'Bavuma', 'Hendricks'],
  },
  {
    nationality: 'New Zealand',
    first: ['Kane', 'Devon', 'Finn', 'Rachin', 'Lockie', 'Trent', 'Glenn', 'Mitchell'],
    last: ['Caldwell', 'Blackwood', 'Sutherland', 'McBride', 'Kerrigan', 'Elliot', 'Bracewell', 'Neesham'],
  },
  {
    nationality: 'West Indies',
    first: ['Nicholas', 'Shimron', 'Shai', 'Alzarri', 'Akeal', 'Romario', 'Rovman', 'Jason'],
    last: ['Baptiste', 'Cummings', 'griffith', 'Callender', 'Seales', 'Joseph', 'Hosein', 'Holder'],
  },
  {
    nationality: 'Afghanistan',
    first: ['Rashid', 'Rahmanullah', 'Noor', 'Fazalhaq', 'Azmatullah', 'Ibrahim', 'Naveen', 'Mujeeb'],
    last: ['Zadran', 'Omarzai', 'Gurbaz', 'Farooqi', 'Ahmad', 'Khan', 'Stanikzai', 'Shahidi'],
  },
  {
    nationality: 'Sri Lanka',
    first: ['Wanindu', 'Pathum', 'Charith', 'Matheesha', 'Maheesh', 'Kusal', 'Dunith', 'Dasun'],
    last: ['Perera', 'Silva', 'Fernando', 'Mendis', 'Asalanka', 'Wellalage', 'Theekshana', 'Shanaka'],
  },
];

// Deterministic PRNG for consistent seed data
function mulberry32(seed: number) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min = 25, max = 98): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// 25-slot squad blueprint per franchise (7 overseas, 18 Indian)
const SQUAD_BLUEPRINT: Array<{
  role: PlayerRole;
  overseas: boolean;
  tier: 'marquee' | 'starter' | 'squad';
  bowlingType: 'none' | 'pace' | 'medium' | 'offspin' | 'legspin' | 'orthodox' | 'wristspin';
}> = [
  { role: 'Opening Batter', overseas: false, tier: 'marquee', bowlingType: 'none' },
  { role: 'Opening Batter', overseas: true, tier: 'marquee', bowlingType: 'none' },
  { role: 'Top-order Batter', overseas: false, tier: 'marquee', bowlingType: 'none' },
  { role: 'Wicketkeeper Batter', overseas: false, tier: 'starter', bowlingType: 'none' },
  { role: 'Middle-order Batter', overseas: true, tier: 'starter', bowlingType: 'offspin' },
  { role: 'Finisher', overseas: false, tier: 'starter', bowlingType: 'none' },
  { role: 'Batting All-rounder', overseas: true, tier: 'marquee', bowlingType: 'medium' },
  { role: 'Bowling All-rounder', overseas: false, tier: 'starter', bowlingType: 'orthodox' },
  { role: 'Spin Bowler', overseas: true, tier: 'marquee', bowlingType: 'legspin' },
  { role: 'Fast Bowler', overseas: false, tier: 'marquee', bowlingType: 'pace' },
  { role: 'Death Bowler', overseas: true, tier: 'starter', bowlingType: 'pace' },
  // Bench / Squad depth (14 players)
  { role: 'Opening Batter', overseas: false, tier: 'squad', bowlingType: 'none' },
  { role: 'Top-order Batter', overseas: true, tier: 'starter', bowlingType: 'none' },
  { role: 'Middle-order Batter', overseas: false, tier: 'squad', bowlingType: 'none' },
  { role: 'Wicketkeeper Batter', overseas: false, tier: 'squad', bowlingType: 'none' },
  { role: 'Wicketkeeper Batter', overseas: true, tier: 'squad', bowlingType: 'none' },
  { role: 'Finisher', overseas: false, tier: 'squad', bowlingType: 'medium' },
  { role: 'All-rounder', overseas: false, tier: 'starter', bowlingType: 'medium' },
  { role: 'Batting All-rounder', overseas: false, tier: 'squad', bowlingType: 'offspin' },
  { role: 'Bowling All-rounder', overseas: false, tier: 'squad', bowlingType: 'pace' },
  { role: 'Fast Bowler', overseas: false, tier: 'starter', bowlingType: 'pace' },
  { role: 'Medium Pacer', overseas: false, tier: 'squad', bowlingType: 'medium' },
  { role: 'Death Bowler', overseas: false, tier: 'squad', bowlingType: 'pace' },
  { role: 'Spin Bowler', overseas: false, tier: 'starter', bowlingType: 'legspin' },
  { role: 'Spin Bowler', overseas: false, tier: 'squad', bowlingType: 'orthodox' },
];

export function generateSeedRoster(): SeedPlayer[] {
  const rng = mulberry32(20260401);
  const usedNames = new Set<string>();
  const players: SeedPlayer[] = [];

  FRANCHISES.forEach((franchise, fIdx) => {
    SQUAD_BLUEPRINT.forEach((slot, sIdx) => {
      const playerIndex = fIdx * 25 + sIdx + 1;
      const id = `plr-${franchise.code.toLowerCase()}-${String(sIdx + 1).padStart(2, '0')}`;
      const externalPlayerId = `EXT-${String(playerIndex).padStart(4, '0')}`;

      let nationality = 'India';
      let name = '';
      for (let attempt = 0; attempt < 30; attempt++) {
        if (slot.overseas) {
          const pool = OVERSEAS_POOLS[Math.floor(rng() * OVERSEAS_POOLS.length)];
          nationality = pool.nationality;
          const fn = capitalize(pool.first[Math.floor(rng() * pool.first.length)]);
          const ln = capitalize(pool.last[Math.floor(rng() * pool.last.length)]);
          name = `${fn} ${ln}`;
        } else {
          nationality = 'India';
          const fn = INDIAN_FIRST[Math.floor(rng() * INDIAN_FIRST.length)];
          const ln = INDIAN_LAST[Math.floor(rng() * INDIAN_LAST.length)];
          name = `${fn} ${ln}`;
        }
        if (!usedNames.has(name)) {
          usedNames.add(name);
          break;
        }
      }

      const age = slot.tier === 'marquee'
        ? Math.floor(23 + rng() * 9)
        : slot.tier === 'starter'
          ? Math.floor(21 + rng() * 11)
          : Math.floor(19 + rng() * 12);

      const battingHand: BattingHand = rng() < 0.34 ? 'Left' : 'Right';
      let bowlingStyle: BowlingStyle = 'None';
      if (slot.bowlingType === 'pace') bowlingStyle = rng() < 0.25 ? 'Left-arm Fast' : 'Right-arm Fast';
      else if (slot.bowlingType === 'medium') bowlingStyle = rng() < 0.25 ? 'Left-arm Medium' : 'Right-arm Medium';
      else if (slot.bowlingType === 'offspin') bowlingStyle = 'Right-arm Offbreak';
      else if (slot.bowlingType === 'legspin') bowlingStyle = 'Right-arm Legbreak';
      else if (slot.bowlingType === 'orthodox') bowlingStyle = 'Left-arm Orthodox';
      else if (slot.bowlingType === 'wristspin') bowlingStyle = 'Left-arm Wrist-spin';

      const tierBase = slot.tier === 'marquee' ? 83 : slot.tier === 'starter' ? 74 : 65;
      const jitter = () => (rng() - 0.5) * 14;

      const isBatter =
        slot.role.includes('Batter') || slot.role === 'Finisher' || slot.role === 'Wicketkeeper Batter';
      const isAllRounder = slot.role.includes('All-rounder');
      const isBowler =
        slot.role === 'Fast Bowler' ||
        slot.role === 'Medium Pacer' ||
        slot.role === 'Death Bowler' ||
        slot.role === 'Spin Bowler';

      const batBase = isBatter ? tierBase + 4 : isAllRounder ? tierBase - 2 : 42;
      const bowlBase = isBowler ? tierBase + 4 : isAllRounder ? tierBase - 3 : slot.bowlingType === 'none' ? 22 : 52;

      const isPace = bowlingStyle.includes('Fast') || bowlingStyle.includes('Medium');
      const isSpin = bowlingStyle.includes('Offbreak') || bowlingStyle.includes('Legbreak') || bowlingStyle.includes('Orthodox') || bowlingStyle.includes('Wrist-spin');

      const attributes: PlayerAttributes = {
        battingTechnique: clamp(batBase + jitter()),
        power: clamp(batBase + (slot.role === 'Finisher' ? 9 : 0) + jitter()),
        timing: clamp(batBase + jitter()),
        againstPace: clamp(batBase + jitter()),
        againstSpin: clamp(batBase + jitter()),
        runningBetweenWickets: clamp(62 + rng() * 28),
        boundaryAbility: clamp(batBase + (slot.role === 'Opening Batter' || slot.role === 'Finisher' ? 6 : 0) + jitter()),
        finishingAbility: clamp(batBase + (slot.role === 'Finisher' ? 11 : -4) + jitter()),
        composure: clamp(tierBase - 2 + jitter()),

        pace: isPace ? clamp(bowlBase + (bowlingStyle.includes('Fast') ? 8 : -5) + jitter()) : 20,
        swing: isPace ? clamp(bowlBase - 2 + jitter()) : 20,
        seam: isPace ? clamp(bowlBase + jitter()) : 20,
        spin: isSpin ? clamp(bowlBase + 4 + jitter()) : 20,
        control: slot.bowlingType === 'none' ? 22 : clamp(bowlBase + jitter()),
        accuracy: slot.bowlingType === 'none' ? 22 : clamp(bowlBase + jitter()),
        variations: slot.bowlingType === 'none' ? 20 : clamp(bowlBase - 3 + jitter()),
        yorkerSkill: isPace ? clamp(bowlBase + (slot.role === 'Death Bowler' ? 12 : -4) + jitter()) : 25,
        slowerBallSkill: slot.bowlingType === 'none' ? 20 : clamp(bowlBase + (slot.role === 'Death Bowler' ? 9 : 0) + jitter()),
        deathOverSkill: slot.bowlingType === 'none' ? 20 : clamp(bowlBase + (slot.role === 'Death Bowler' ? 12 : -5) + jitter()),

        catching: clamp(65 + rng() * 28 + (slot.role === 'Wicketkeeper Batter' ? 10 : 0)),
        groundFielding: clamp(62 + rng() * 30),
        throwing: clamp(60 + rng() * 32),
        reflexes: clamp(64 + rng() * 28 + (slot.role === 'Wicketkeeper Batter' ? 12 : 0)),

        fitness: clamp(84 + rng() * 14, 70, 99),
        stamina: clamp(78 + rng() * 18, 65, 98),
        confidence: clamp(68 + rng() * 22, 55, 95),
        form: clamp(64 + rng() * 26, 50, 95),
        pressureHandling: clamp(tierBase - 3 + jitter()),
      };

      const battingRating = clamp(
        (attributes.battingTechnique + attributes.power + attributes.timing + attributes.boundaryAbility + attributes.againstPace + attributes.againstSpin) / 6
      );
      const bowlingRating = slot.bowlingType === 'none'
        ? 22
        : clamp(
            ((isPace ? attributes.pace + attributes.seam : attributes.spin + attributes.variations) +
              attributes.control +
              attributes.accuracy +
              attributes.deathOverSkill) /
              5
          );
      const fieldingRating = clamp(
        (attributes.catching + attributes.groundFielding + attributes.throwing + attributes.reflexes) / 4
      );
      const overallRating = isAllRounder
        ? clamp(battingRating * 0.48 + bowlingRating * 0.42 + fieldingRating * 0.1)
        : isBatter
          ? clamp(battingRating * 0.85 + fieldingRating * 0.15)
          : clamp(bowlingRating * 0.82 + fieldingRating * 0.1 + battingRating * 0.08);

      const basePrice =
        slot.tier === 'marquee'
          ? Math.round((800 + rng() * 1000) / 25) * 25
          : slot.tier === 'starter'
            ? Math.round((300 + rng() * 450) / 25) * 25
            : Math.round((50 + rng() * 200) / 25) * 25;

      players.push({
        id,
        externalPlayerId,
        name,
        nationality,
        isOverseas: slot.overseas,
        age,
        role: slot.role,
        battingHand,
        bowlingStyle,
        defaultFranchiseId: franchise.id,
        portraitUrl: `/assets/players/${id}.svg`,
        battingRating,
        bowlingRating,
        fieldingRating,
        overallRating,
        basePrice,
        attributes,
      });
    });
  });

  return players;
}

export const SEED_ROSTER: SeedPlayer[] = generateSeedRoster();
