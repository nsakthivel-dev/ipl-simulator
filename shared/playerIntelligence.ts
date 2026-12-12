import intelligenceData from './playerIntelligence.json' with { type: 'json' };

export interface BattingProfile {
  battingPower: number;
  sixHittingAbility: number;
  fourHittingAbility: number;
  boundaryFrequency: number;
  strikeRotation: number;
  strikeRatePotential: number;
  timing: number;
  shotPlacement: number;
  defensiveTechnique: number;
  paceHandling: number;
  spinHandling: number;
  shortBallHandling: number;
  yorkerHandling: number;
  swingHandling: number;
  powerplayPerformance: number;
  middleOverPerformance: number;
  deathOverPerformance: number;
  pressureHandling: number;
  consistency: number;
}

export interface BowlingProfile {
  pace: number;
  accuracy: number;
  lineControl: number;
  lengthControl: number;
  swing: number;
  seamMovement: number;
  spin: number;
  turn: number;
  bounce: number;
  yorkerExecution: number;
  bouncerExecution: number;
  slowerBallExecution: number;
  variation: number;
  powerplayEffectiveness: number;
  middleOverEffectiveness: number;
  deathOverEffectiveness: number;
  wicketTakingAbility: number;
  economyControl: number;
  pressureHandling: number;
}

export interface CareerStatsSummary {
  iplMatches: number;
  iplRuns: number;
  iplStrikeRate: number | null;
  t20iMatches: number;
  t20iRuns: number;
  t20iStrikeRate: number | null;
  dataSource: string;
}

export interface PlayerIntelligenceRecord {
  playerId: string;
  playerName: string;
  role: string;
  nationality: string;
  battingStyle: string | null;
  bowlingStyle: string | null;
  ovr: number;
  ratingConfidence: 'High' | 'Medium' | 'Low';
  primaryTrait: string;
  secondaryTrait: string;
  weakness: string;
  traitConfidence: 'High' | 'Medium' | 'Low';
  traitEvidence: string;
  gameplayImpact: string;
  careerStats?: CareerStatsSummary;
  battingProfile?: BattingProfile;
  bowlingProfile?: BowlingProfile;
}

const RECORDS: Record<string, PlayerIntelligenceRecord> =
  (intelligenceData as unknown as { records: Record<string, PlayerIntelligenceRecord> }).records || {};

function normalizeLookupName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const RECORDS_BY_NAME: Record<string, PlayerIntelligenceRecord> = {};
for (const rec of Object.values(RECORDS)) {
  if (rec?.playerName) {
    const key = normalizeLookupName(rec.playerName);
    if (!RECORDS_BY_NAME[key]) RECORDS_BY_NAME[key] = rec;
  }
}

export function getPlayerIntelligence(
  playerId?: string | null,
  playerNameFallback?: string | null
): PlayerIntelligenceRecord | null {
  if (playerId && RECORDS[playerId]) return RECORDS[playerId];
  if (playerId) {
    const stripped = playerId.replace(/^legend-/, '');
    if (RECORDS[stripped]) return RECORDS[stripped];
    const byIdName = RECORDS_BY_NAME[normalizeLookupName(stripped)];
    if (byIdName) return byIdName;
  }
  if (playerNameFallback) {
    const byName = RECORDS_BY_NAME[normalizeLookupName(playerNameFallback)];
    if (byName) return byName;
  }
  return null;
}

export function getAllPlayerIntelligence(): Record<string, PlayerIntelligenceRecord> {
  return RECORDS;
}

const PRIMARY_DESCRIPTIONS: Record<string, string> = {
  'Explosive Opener': 'Naturally attacks during the Powerplay and looks to score boundaries early.',
  'Powerplay Batter': 'Takes proactive scoring options against the new ball inside the first six overs.',
  'Aggressive Top-Order Batter': 'Applies early pressure from No. 1–3 with fluent boundary-seeking strokes.',
  'Innings Builder': 'Prioritizes crease occupation and structured partnerships before accelerating.',
  'Middle-Order Stabilizer': 'Absorbs pressure after early wickets and anchors the middle-overs tempo.',
  'Death-Over Finisher': 'Thrives in the final five overs, targeting boundaries under high-pressure chases.',
  'Chase Specialist': 'Adjusts scoring tempo intelligently to pace second-innings run chases.',
  'Power Hitter': 'Generates high bat speed to clear boundaries against pace and spin.',
  'Strike Rotator': 'Finds gaps consistently to keep the scoreboard moving and minimize dot balls.',
  'Spin-Dominant Batter': 'Reads spin early and scores fluently against slow bowling in the middle overs.',
  'Pace-Dominant Batter': 'Comfortable against high-velocity pace and scores cleanly off fast deliveries.',
  '360-Degree Shot-Maker': 'Manipulates field placements with inventive scoring angles behind square.',
  'Left-Hand Matchup Batter': 'Creates left-hand batting angle disruption against off-spin and leg-spin.',
  'Counterattacking Batter': 'Shifts momentum quickly with bold strokeplay when the bowling side is on top.',
  'Pull Shot Dominator': 'Punishes short-pitched pace bowling with authoritative pull and hook shots.',
  'Powerplay Enforcer': 'Dominates Powerplay attacks with powerful straight and leg-side hitting, then accelerates once set.',
  'Explosive Opening Keeper': 'Combines agile wicketkeeping with aggressive Powerplay boundary hitting.',
  'Powerplay Keeper-Batter': 'Offers wicketkeeping utility paired with brisk early-over strokeplay.',
  'Middle-Order Keeper-Batter': 'Provides reliable glovework alongside adaptable middle-order batting.',
  'Death-Over Finishing Keeper': 'Pairs sharp wicketkeeping with late-innings boundary striking.',
  'Safe Hands Specialist': 'Offers dependable wicketkeeping and steady lower-middle order support.',
  'Wicket-Taking Leg Spinner': 'Attacks middle-order batters with turn, drift, and wicket-taking flight.',
  'Mystery Spinner': 'Deceives batters with subtle finger/wrist variations and disguised release.',
  'Powerplay Swing Bowler': 'Generates early lateral movement with the new ball in the first six overs.',
  'Death-Over Yorker Specialist': 'Targets the blockhole reliably under pressure in the final four overs.',
  'Middle-Over Controller': 'Maintains tight lines and disciplined lengths to choke scoring in overs 7–15.',
  'Seam Movement Specialist': 'Hits an upright seam to extract movement and awkward bounce off the pitch.',
  'Left-Arm Angle Seamer': 'Uses natural left-arm across-the-batter angles to challenge batters.',
  'Express Pace Bowler': 'Attacks batters with high-velocity pace and steep bounce.',
  'Slower-Ball Deceiver': 'Disguises pace-off cutters and back-of-the-hand variations effectively.',
  'Economical Finger Spinner': 'Controls run rates with stump-to-stump accuracy and subtle pace changes.',
  'Attacking Wrist Spinner': 'Flights the ball with sharp wrist-spin turn to force false strokes.',
  'New-Ball Strike Bowler': 'Hunts early top-order breakthroughs with pace and movement.',
  'All-Round Match Winner': 'Impacts matches across both batting and bowling phases.',
  'Power-Hitting Seam All-Rounder': 'Combines heavy middle-to-death hitting with useful seam overs.',
  'Spin-Bowling All-Rounder': 'Balances middle-over spin control with adaptable batting depth.',
  'Bowling-First Seam All-Rounder': 'Leads with seam-bowling overs while contributing lower-order runs.',
  'Batting-First All-Rounder': 'Contributes primarily with top/middle-order batting plus support overs.',
  'Finishing All-Rounder': 'Provides late-innings boundary power alongside situational bowling.',
  'Economical Spin All-Rounder': 'Restricts scoring through the middle overs and rotates strike cleanly.',
  'Middle-Order Utility All-Rounder': 'Offers flexible squad balance across batting and support bowling roles.',
  'Athletic Boundary Fielder': 'Saves crucial runs in the outfield and adds dynamic middle-order energy.',
};

const SECONDARY_DESCRIPTIONS: Record<string, string> = {
  'Strong Leg-Side Hitting': 'Particularly effective when playing deliveries towards the leg side.',
  'Cover-Drive Specialist': 'Times full deliveries outside off cleanly through the cover region.',
  'Strong Off-Side Hitting': 'Finds gaps fluently through point, cover, and extra cover.',
  'Pull-Shot Specialist': 'Punishes short and back-of-a-length deliveries into the leg-side boundary.',
  'Excellent Against Spin': 'Reads length early and scores comfortably against turning deliveries.',
  'Excellent Against Fast Bowling': 'Handles high-pace deliveries with composure and crisp bat speed.',
  'Yorker Hitter': 'Capable of digging out or lofting full yorker-length deliveries at the death.',
  'Short-Ball Attacker': 'Takes on short-pitched bowling proactively with pulls and hooks.',
  'Late-Innings Acceleration': 'Raises scoring tempo sharply in the final four to five overs.',
  'Consistent Strike Rotation': 'Works singles and twos reliably to prevent pressure build-up.',
  'Strong Back-Foot Play': 'Adjusts quickly onto the back foot against rising deliveries.',
  'Swing Bowling': 'Generates lateral air movement with the new or semi-new ball.',
  'Accurate Yorker Execution': 'Maintains control when aiming for the base of the stumps.',
  'Effective Slower Balls': 'Varies pace subtly to disrupt batter timing in middle and death overs.',
  'Leg-Break Variation': 'Adds turning leg-break options to challenge set batters.',
  'Googly Specialist': 'Disguises the wrong-un effectively to beat batters expecting turn away.',
  'Excellent Catching': 'Reliable under high catches and sharp chances behind or inside the ring.',
  'Athletic Ground Fielding': 'Covers ground quickly to cut off boundaries and convert half-chances.',
  'Lower-Order Pinch Hitting': 'Capable of quick boundary cameos when batting in the lower order.',
  'Powerplay Containment': 'Keeps scoring quiet when bowling inside the fielding restrictions.',
  'Powerplay Pinch Hitting': 'Provides aggressive boundary intent when used at the top in Powerplay.',
  'Left-Arm Angle Variation': 'Creates awkward angles across right-handed batters.',
  'Stump-to-Stump Accuracy': 'Targets the stumps relentlessly to punish any miss.',
  'Pressure Performer': 'Counter-attacks decisively when the bowling side builds dot-ball or wicket pressure.',
  'Spin-Sweeper': 'Uses authoritative sweep shots to disrupt spin bowlers and find leg-side boundaries.',
  'Middle-Over Controller': 'Controls middle overs with calm defence, strike rotation, and calculated boundary selection.',
};

export function getTraitDescription(
  traitName: string,
  kind: 'primary' | 'secondary' | 'weakness'
): string {
  if (kind === 'primary') {
    return (
      PRIMARY_DESCRIPTIONS[traitName] ||
      'Defines the player’s primary tactical role and phase strength.'
    );
  }
  if (kind === 'secondary') {
    return (
      SECONDARY_DESCRIPTIONS[traitName] ||
      'Provides supporting tactical value in matching game situations.'
    );
  }
  if (traitName === 'No Clearly Established Weakness') {
    return 'Insufficient verified IPL/T20I match evidence to assign a specific vulnerability.';
  }
  return `May face elevated scoring pressure or risk when opponents target ${traitName.toLowerCase()}.`;
}
