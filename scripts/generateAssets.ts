import fs from 'fs';
import path from 'path';
import { FRANCHISES, type FranchiseConfig } from '../shared/franchises.js';
import { SEED_ROSTER, type SeedPlayer } from '../server/data/rosterData.js';

const PUBLIC_ASSETS = path.resolve(process.cwd(), 'public', 'assets');

const DIRS = [
  'teams',
  'players',
  'mascots',
  'jerseys',
  'stadiums',
  'pitches',
  'trophies',
  'icons',
  'backgrounds',
  'match-events',
  'achievements',
];

function writeAsset(relPath: string, content: string) {
  const fullPath = path.join(PUBLIC_ASSETS, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content.trim() + '\n', 'utf-8');
}

function teamEmblemShape(code: string, primary: string, accent: string): string {
  switch (code) {
    case 'CHE':
      return `<polygon points="60,26 52,58 64,58 54,94 76,52 62,52" fill="${primary}" stroke="${accent}" stroke-width="2.5"/>`;
    case 'MUM':
      return `<path d="M60 28 C44 46 38 66 60 88 C82 66 76 46 60 28 Z" fill="${primary}" stroke="${accent}" stroke-width="2.5"/><path d="M60 44 C52 55 50 68 60 79 C70 68 68 55 60 44 Z" fill="${accent}"/>`;
    case 'BLR':
      return `<path d="M38 78 Q42 38 60 32 Q78 38 82 78 Q70 62 60 82 Q50 62 38 78 Z" fill="${primary}" stroke="${accent}" stroke-width="2.5"/>`;
    case 'KOL':
      return `<circle cx="60" cy="60" r="24" fill="${primary}" stroke="${accent}" stroke-width="3"/><circle cx="68" cy="54" r="18" fill="#0F172A"/>`;
    case 'HYD':
      return `<path d="M30 56 L60 34 L90 56 L72 62 L60 88 L48 62 Z" fill="${primary}" stroke="${accent}" stroke-width="2.5"/>`;
    case 'RAJ':
      return `<polygon points="60,28 84,54 74,88 46,88 36,54" fill="${primary}" stroke="${accent}" stroke-width="2.5"/><polygon points="60,40 72,56 60,76 48,56" fill="${accent}"/>`;
    case 'DEL':
      return `<circle cx="60" cy="60" r="24" fill="none" stroke="${primary}" stroke-width="6"/><polygon points="60,34 68,60 60,86 52,60" fill="${accent}"/>`;
    case 'PUN':
      return `<path d="M38 40 L60 28 L82 40 L78 78 L60 92 L42 78 Z" fill="${primary}" stroke="${accent}" stroke-width="2.5"/><circle cx="51" cy="54" r="4" fill="${accent}"/><circle cx="69" cy="54" r="4" fill="${accent}"/>`;
    case 'GUJ':
      return `<path d="M36 32 H84 V64 C84 80 60 92 60 92 C60 92 36 80 36 64 Z" fill="${primary}" stroke="${accent}" stroke-width="2.5"/><path d="M48 46 H72 V62 C72 70 60 78 60 78 C60 78 48 70 48 62 Z" fill="${accent}" opacity="0.85"/>`;
    default:
      return `<circle cx="60" cy="60" r="24" fill="${primary}" stroke="${accent}" stroke-width="2.5"/><circle cx="50" cy="52" r="4" fill="#0F172A"/><circle cx="70" cy="52" r="4" fill="#0F172A"/><circle cx="60" cy="66" r="5" fill="${accent}"/>`;
  }
}

function generateFranchiseAssets(f: FranchiseConfig) {
  const codeLower = f.code.toLowerCase();

  // 1. Logo
  writeAsset(
    `teams/${codeLower}-logo.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <defs>
        <linearGradient id="g-${codeLower}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${f.secondaryColor}"/>
          <stop offset="100%" stop-color="#090D16"/>
        </linearGradient>
      </defs>
      <path d="M60 6 L108 24 V64 C108 92 60 114 60 114 C60 114 12 92 12 64 V24 Z" fill="url(#g-${codeLower})" stroke="${f.primaryColor}" stroke-width="4"/>
      <path d="M60 14 L100 29 V63 C100 85 60 104 60 104 C60 104 20 85 20 63 V29 Z" fill="none" stroke="${f.accentColor}" stroke-width="1.5" opacity="0.6"/>
      ${teamEmblemShape(f.code, f.primaryColor, f.accentColor)}
      <rect x="34" y="88" width="52" height="16" rx="4" fill="${f.primaryColor}"/>
      <text x="60" y="99.5" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-weight="800" font-size="11" fill="#090D16">${f.code}</text>
    </svg>`
  );

  // 2. Mascot
  writeAsset(
    `mascots/${codeLower}-mascot.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
      <rect width="160" height="160" rx="24" fill="${f.secondaryColor}"/>
      <circle cx="80" cy="80" r="62" fill="${f.primaryColor}" opacity="0.18"/>
      <circle cx="80" cy="80" r="46" fill="none" stroke="${f.accentColor}" stroke-width="2" stroke-dasharray="6 4"/>
      <g transform="translate(20, 18)">
        ${teamEmblemShape(f.code, f.primaryColor, f.accentColor)}
      </g>
      <rect x="20" y="122" width="120" height="24" rx="12" fill="#090D16" stroke="${f.primaryColor}" stroke-width="1.5"/>
      <text x="80" y="138" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-weight="700" font-size="11" fill="#F8FAFC">${f.mascotName.toUpperCase()}</text>
    </svg>`
  );

  // 3. Jersey
  writeAsset(
    `jerseys/${codeLower}-jersey.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 160">
      <path d="M44 20 L20 40 L32 64 L44 56 V142 H96 V56 L108 64 L120 40 L96 20 L82 28 C75 34 65 34 58 28 Z" fill="${f.secondaryColor}" stroke="${f.primaryColor}" stroke-width="3"/>
      <path d="M44 56 L70 74 L96 56 V92 L70 110 L44 92 Z" fill="${f.primaryColor}" opacity="0.9"/>
      <path d="M58 28 C65 36 75 36 82 28" fill="none" stroke="${f.accentColor}" stroke-width="3"/>
      <text x="70" y="88" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-weight="900" font-size="14" fill="#090D16">${f.code}</text>
      <rect x="52" y="114" width="36" height="4" rx="2" fill="${f.accentColor}"/>
    </svg>`
  );

  // 4. Banner
  writeAsset(
    `teams/${codeLower}-banner.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 200">
      <defs>
        <linearGradient id="b-${codeLower}" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stop-color="${f.secondaryColor}"/>
          <stop offset="65%" stop-color="#0B1120"/>
          <stop offset="100%" stop-color="${f.primaryColor}" stop-opacity="0.35"/>
        </linearGradient>
      </defs>
      <rect width="800" height="200" rx="16" fill="url(#b-${codeLower})"/>
      <path d="M0 175 L800 120 L800 200 L0 200 Z" fill="${f.primaryColor}" opacity="0.14"/>
      <path d="M0 190 L800 155 L800 200 L0 200 Z" fill="${f.accentColor}" opacity="0.18"/>
      <rect x="28" y="32" width="6" height="136" rx="3" fill="${f.primaryColor}"/>
      <text x="54" y="86" font-family="Inter,system-ui,sans-serif" font-weight="900" font-size="38" fill="#F8FAFC">${f.name.toUpperCase()}</text>
      <text x="54" y="122" font-family="Inter,system-ui,sans-serif" font-weight="600" font-size="17" fill="${f.accentColor}">${f.motto} • ${f.homeStadium}</text>
      <g transform="translate(650, 40)">${teamEmblemShape(f.code, f.primaryColor, f.accentColor)}</g>
    </svg>`
  );

  // 5. Background
  writeAsset(
    `backgrounds/${codeLower}-bg.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 600">
      <rect width="1200" height="600" fill="#090D16"/>
      <circle cx="1000" cy="120" r="340" fill="${f.primaryColor}" opacity="0.06"/>
      <circle cx="200" cy="520" r="280" fill="${f.accentColor}" opacity="0.05"/>
      <path d="M0 500 L1200 250 L1200 600 L0 600 Z" fill="${f.secondaryColor}" opacity="0.25"/>
    </svg>`
  );
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SKIN_TONES = ['#F3C6A5', '#E5AD84', '#D29268', '#B8774E', '#8D5534', '#F7D8C0'];
const HAIR_COLORS = ['#18181B', '#27201C', '#3F2E21', '#1E293B', '#523A28', '#78350F'];

function generatePlayerPortrait(p: SeedPlayer, f: FranchiseConfig) {
  const h = hashStr(p.id + p.name);
  const skin = SKIN_TONES[h % SKIN_TONES.length];
  const hair = HAIR_COLORS[(h >> 3) % HAIR_COLORS.length];
  const hairStyle = (h >> 6) % 5;
  const hasBeard = p.age >= 24 && ((h >> 9) % 3 === 0);
  const hasHeadband = (h >> 11) % 4 === 0;
  const eyeColor = '#0F172A';

  const hairPaths = [
    // Spiky anime hair
    `<path d="M34 52 C32 28 46 18 60 18 C74 18 88 28 86 52 L82 40 L74 34 L68 42 L60 32 L52 42 L44 34 L38 42 Z" fill="${hair}"/>`,
    // Swept side-part
    `<path d="M33 54 C31 26 48 16 64 18 C80 20 89 32 86 54 C80 38 66 32 48 38 C40 41 36 48 33 54 Z" fill="${hair}"/>`,
    // Short crop
    `<path d="M35 50 C35 26 47 20 60 20 C73 20 85 26 85 50 C81 38 72 34 60 34 C48 34 39 38 35 50 Z" fill="${hair}"/>`,
    // Flowing locks
    `<path d="M30 64 C28 28 44 16 60 16 C76 16 92 28 90 64 L84 46 L72 36 L60 40 L48 36 L36 46 Z" fill="${hair}"/>`,
    // High fade
    `<path d="M36 48 C36 24 48 17 60 17 C72 17 84 24 84 48 L80 35 H40 Z" fill="${hair}"/>`,
  ];

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="bg-${p.id}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${f.secondaryColor}"/>
        <stop offset="100%" stop-color="#0B1120"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="16" fill="url(#bg-${p.id})"/>
    <circle cx="60" cy="48" r="40" fill="${f.primaryColor}" opacity="0.16"/>
    <!-- Shoulders & Franchise Jersey -->
    <path d="M18 120 C22 92 38 84 60 84 C82 84 98 92 102 120 Z" fill="${f.secondaryColor}" stroke="${f.primaryColor}" stroke-width="2.5"/>
    <path d="M44 86 L60 104 L76 86" fill="${f.primaryColor}"/>
    <!-- Neck -->
    <rect x="51" y="72" width="18" height="16" rx="6" fill="${skin}"/>
    <!-- Ears -->
    <ellipse cx="36" cy="56" rx="4" ry="7" fill="${skin}"/>
    <ellipse cx="84" cy="56" rx="4" ry="7" fill="${skin}"/>
    <!-- Anime Face -->
    <path d="M38 44 C38 30 82 30 82 44 V60 C82 74 70 82 60 82 C50 82 38 74 38 60 Z" fill="${skin}"/>
    <!-- Eyes & Brows -->
    <path d="M44 49 L54 48" stroke="${hair}" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M66 48 L76 49" stroke="${hair}" stroke-width="2.2" stroke-linecap="round"/>
    <ellipse cx="49" cy="55" rx="4.2" ry="3.2" fill="#FFFFFF"/>
    <ellipse cx="71" cy="55" rx="4.2" ry="3.2" fill="#FFFFFF"/>
    <circle cx="49.5" cy="55" r="2.2" fill="${eyeColor}"/>
    <circle cx="71.5" cy="55" r="2.2" fill="${eyeColor}"/>
    <circle cx="50.5" cy="54" r="0.8" fill="#FFFFFF"/>
    <circle cx="72.5" cy="54" r="0.8" fill="#FFFFFF"/>
    <!-- Nose & Mouth -->
    <path d="M60 56 L58.5 63 L61.5 63" fill="none" stroke="#9A6B4C" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M53 70 Q60 73 67 70" fill="none" stroke="#7C4A33" stroke-width="1.8" stroke-linecap="round"/>
    ${hasBeard ? `<path d="M41 64 C43 77 52 82 60 82 C68 82 77 77 79 64 C75 72 68 75 60 75 C52 75 45 72 41 64 Z" fill="${hair}" opacity="0.75"/>` : ''}
    ${hairPaths[hairStyle]}
    ${hasHeadband ? `<rect x="37" y="34" width="46" height="5.5" rx="2.5" fill="${f.primaryColor}" stroke="${f.accentColor}" stroke-width="1"/>` : ''}
    <!-- Team Badge -->
    <circle cx="98" cy="102" r="11" fill="#090D16" stroke="${f.primaryColor}" stroke-width="1.5"/>
    <text x="98" y="105.5" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-weight="800" font-size="7.5" fill="${f.primaryColor}">${f.code}</text>
  </svg>`;

  writeAsset(`players/${p.id}.svg`, svg);
}

function generateEnvironmentAndUIAssets() {
  // Stadiums
  const stadiums: Array<{ key: string; skyTop: string; skyBot: string; floodlights: boolean; rain: boolean; roof: boolean }> = [
    { key: 'day', skyTop: '#0EA5E9', skyBot: '#BAE6FD', floodlights: false, rain: false, roof: false },
    { key: 'night', skyTop: '#090D16', skyBot: '#1E293B', floodlights: true, rain: false, roof: false },
    { key: 'rain', skyTop: '#1E293B', skyBot: '#475569', floodlights: true, rain: true, roof: false },
    { key: 'covered', skyTop: '#0F172A', skyBot: '#334155', floodlights: true, rain: false, roof: true },
  ];

  for (const s of stadiums) {
    writeAsset(
      `stadiums/${s.key}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 240">
        <defs><linearGradient id="sky-${s.key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${s.skyTop}"/><stop offset="100%" stop-color="${s.skyBot}"/></linearGradient></defs>
        <rect width="640" height="240" rx="14" fill="url(#sky-${s.key})"/>
        ${s.roof ? `<path d="M40 70 Q320 10 600 70 L580 95 Q320 40 60 95 Z" fill="#64748B" opacity="0.8"/>` : ''}
        ${s.floodlights ? `<rect x="85" y="38" width="6" height="82" fill="#94A3B8"/><rect x="70" y="32" width="36" height="14" rx="3" fill="#F8FAFC"/><rect x="549" y="38" width="6" height="82" fill="#94A3B8"/><rect x="534" y="32" width="36" height="14" rx="3" fill="#F8FAFC"/>` : `<circle cx="540" cy="52" r="24" fill="#FDE047" opacity="0.9"/>`}
        <path d="M40 165 Q320 110 600 165 V200 H40 Z" fill="#1E293B"/>
        <ellipse cx="320" cy="198" rx="280" ry="42" fill="#15803D"/>
        <rect x="292" y="176" width="56" height="36" rx="4" fill="#D4B483" opacity="0.85"/>
        ${s.rain ? `<g stroke="#93C5FD" stroke-width="1.5" opacity="0.65"><line x1="120" y1="20" x2="105" y2="90"/><line x1="220" y1="40" x2="205" y2="110"/><line x1="340" y1="15" x2="325" y2="85"/><line x1="460" y1="30" x2="445" y2="100"/><line x1="560" y1="25" x2="545" y2="95"/></g>` : ''}
      </svg>`
    );
  }

  // Pitches
  const pitches: Array<{ key: string; base: string; crack: string; grass: string }> = [
    { key: 'batting-friendly', base: '#D6B88D', crack: '#C4A275', grass: '#A3B18A' },
    { key: 'balanced', base: '#CBB084', crack: '#B09266', grass: '#84A98C' },
    { key: 'pace-friendly', base: '#B5A87E', crack: '#9A8C62', grass: '#65A30D' },
    { key: 'spin-friendly', base: '#D9AE7E', crack: '#78350F', grass: '#B09C70' },
    { key: 'dry', base: '#DFC196', crack: '#92400E', grass: '#C2B280' },
    { key: 'slow', base: '#BFA782', crack: '#78716C', grass: '#7F9172' },
    { key: 'green', base: '#9BB079', crack: '#65804D', grass: '#4D7C0F' },
  ];
  for (const p of pitches) {
    writeAsset(
      `pitches/${p.key}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120">
        <rect width="240" height="120" rx="10" fill="#166534"/>
        <rect x="30" y="18" width="180" height="84" rx="4" fill="${p.base}"/>
        <rect x="30" y="18" width="180" height="12" fill="${p.grass}" opacity="0.45"/>
        <rect x="30" y="90" width="180" height="12" fill="${p.grass}" opacity="0.45"/>
        <line x1="52" y1="18" x2="52" y2="102" stroke="#F8FAFC" stroke-width="2"/>
        <line x1="188" y1="18" x2="188" y2="102" stroke="#F8FAFC" stroke-width="2"/>
        <path d="M90 42 L106 46 L114 43 M140 72 L158 76" stroke="${p.crack}" stroke-width="1.5" fill="none"/>
      </svg>`
    );
  }

  // Trophies
  const trophies = [
    { file: 'trophies/ipl-trophy.svg', color: '#FACC15', label: 'IPL CUP' },
    { file: 'trophies/championship-trophy.svg', color: '#F59E0B', label: 'CHAMPION' },
    { file: 'trophies/orange-cap.svg', color: '#EA580C', label: 'ORANGE CAP' },
    { file: 'trophies/purple-cap.svg', color: '#7C3AED', label: 'PURPLE CAP' },
    { file: 'trophies/mvp-award.svg', color: '#38BDF8', label: 'MVP' },
  ];
  for (const t of trophies) {
    writeAsset(
      t.file,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
        <rect width="120" height="120" rx="18" fill="#0F172A"/>
        <path d="M36 26 H84 V52 C84 70 60 80 60 80 C60 80 36 70 36 52 Z" fill="${t.color}"/>
        <rect x="55" y="78" width="10" height="16" fill="${t.color}"/>
        <rect x="42" y="94" width="36" height="10" rx="3" fill="#CBD5E1"/>
        <text x="60" y="114" text-anchor="middle" font-family="Inter,sans-serif" font-weight="800" font-size="9" fill="#94A3B8">${t.label}</text>
      </svg>`
    );
  }

  // Icons
  writeAsset(
    'icons/avatar-default.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="16" fill="#1E293B"/><circle cx="50" cy="38" r="16" fill="#64748B"/><path d="M22 86 C26 66 74 66 78 86 Z" fill="#64748B"/></svg>`
  );
  writeAsset(
    'icons/bat.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="28" y="8" width="8" height="16" rx="2" fill="#94A3B8"/><rect x="24" y="24" width="16" height="32" rx="4" fill="#EAB308"/></svg>`
  );
  writeAsset(
    'icons/ball.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" fill="#DC2626"/><path d="M18 18 Q32 32 18 46 M46 18 Q32 32 46 46" stroke="#F8FAFC" stroke-width="2" fill="none" stroke-dasharray="3 2"/></svg>`
  );
  writeAsset(
    'icons/wicket.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="18" y="16" width="5" height="40" fill="#FACC15"/><rect x="29.5" y="16" width="5" height="40" fill="#FACC15"/><rect x="41" y="16" width="5" height="40" fill="#FACC15"/><rect x="17" y="13" width="14" height="3" fill="#F8FAFC"/><rect x="33" y="13" width="14" height="3" fill="#F8FAFC"/></svg>`
  );
  for (const w of ['clear', 'cloudy', 'humid', 'rain']) {
    const c = w === 'clear' ? '#FACC15' : w === 'cloudy' ? '#94A3B8' : w === 'humid' ? '#38BDF8' : '#60A5FA';
    writeAsset(
      `icons/weather-${w}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="18" fill="${c}" opacity="0.25"/><circle cx="32" cy="32" r="10" fill="${c}"/></svg>`
    );
  }

  // Match Events & Achievements
  const events = [
    { file: 'match-events/four.svg', bg: '#0284C7', txt: '4' },
    { file: 'match-events/six.svg', bg: '#7C3AED', txt: '6' },
    { file: 'match-events/wicket.svg', bg: '#DC2626', txt: 'OUT' },
    { file: 'match-events/fifty.svg', bg: '#D97706', txt: '50' },
    { file: 'match-events/hundred.svg', bg: '#EAB308', txt: '100' },
    { file: 'match-events/victory.svg', bg: '#16A34A', txt: 'WIN' },
  ];
  for (const e of events) {
    writeAsset(
      e.file,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="16" fill="${e.bg}"/><text x="40" y="50" text-anchor="middle" font-family="Inter,sans-serif" font-weight="900" font-size="26" fill="#FFFFFF">${e.txt}</text></svg>`
    );
  }

  const achievements = [
    { file: 'achievements/champion.svg', color: '#FACC15', label: 'CHAMP' },
    { file: 'achievements/unbeaten.svg', color: '#38BDF8', label: 'STREAK' },
    { file: 'achievements/centurion.svg', color: '#F97316', label: '100*' },
    { file: 'achievements/five-fer.svg', color: '#A855F7', label: '5-FER' },
  ];
  for (const a of achievements) {
    writeAsset(
      a.file,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><polygon points="40,6 72,24 72,56 40,74 8,56 8,24" fill="#0F172A" stroke="${a.color}" stroke-width="4"/><text x="40" y="45" text-anchor="middle" font-family="Inter,sans-serif" font-weight="800" font-size="14" fill="${a.color}">${a.label}</text></svg>`
    );
  }
}

function main() {
  for (const d of DIRS) {
    fs.mkdirSync(path.join(PUBLIC_ASSETS, d), { recursive: true });
  }
  FRANCHISES.forEach(generateFranchiseAssets);
  generateEnvironmentAndUIAssets();
  const franchiseMap = Object.fromEntries(FRANCHISES.map((f) => [f.id, f]));
  SEED_ROSTER.forEach((p) => {
    const f = franchiseMap[p.defaultFranchiseId];
    if (f) generatePlayerPortrait(p, f);
  });
  console.log(`Generated original SVG assets for ${FRANCHISES.length} franchises and ${SEED_ROSTER.length} players.`);
}

main();
