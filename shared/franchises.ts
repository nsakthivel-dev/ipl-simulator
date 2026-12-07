export type AIPersonality =
  | 'aggressive'
  | 'defensive'
  | 'balanced'
  | 'spin-focused'
  | 'pace-focused'
  | 'youth-focused';

export type PitchType =
  | 'batting-friendly'
  | 'balanced'
  | 'pace-friendly'
  | 'spin-friendly'
  | 'dry'
  | 'slow'
  | 'green';

export interface FranchiseConfig {
  id: string;
  code: 'CHE' | 'MUM' | 'BLR' | 'KOL' | 'HYD' | 'RAJ' | 'DEL' | 'PUN' | 'GUJ' | 'LKO';
  name: string;
  shortName: string;
  city: string;
  motto: string;
  mascotName: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  homeStadium: string;
  stadiumShort: string;
  defaultPitch: PitchType;
  boundaryDimensions: {
    straight: number;
    square: number;
    label: 'Small' | 'Medium' | 'Large';
  };
  aiPersonality: AIPersonality;
  assets: {
    logo: string;
    mascot: string;
    jersey: string;
    banner: string;
    background: string;
  };
}

function resolveFranchiseAssetBase(): string {
  const viteEnv = typeof import.meta !== 'undefined' ? (import.meta as any).env || {} : {};
  const nodeEnv = typeof process !== 'undefined' ? process.env || {} : {};

  const explicit = (viteEnv.VITE_ASSET_BASE_URL || nodeEnv.ASSET_BASE_URL || '').trim().replace(/\/+$/, '');
  if (explicit) return explicit;

  const supaUrl = (viteEnv.VITE_SUPABASE_URL || nodeEnv.SUPABASE_URL || nodeEnv.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const bucket = (viteEnv.VITE_SUPABASE_STORAGE_BUCKET || nodeEnv.SUPABASE_STORAGE_BUCKET || nodeEnv.VITE_SUPABASE_STORAGE_BUCKET || 'ipl-assets')
    .trim()
    .replace(/^\/+|\/+$/g, '');

  if (supaUrl && bucket) {
    return `${supaUrl}/storage/v1/object/public/${bucket}`;
  }
  return '/assets/auction-import';
}

export const FRANCHISE_ASSET_BASE = resolveFranchiseAssetBase();

export const FRANCHISES: FranchiseConfig[] = [
  {
    id: 'franchise-che',
    code: 'CHE',
    name: 'Chennai Thunder',
    shortName: 'Thunder',
    city: 'Chennai',
    motto: 'Roar of the Coast',
    mascotName: 'Vajra Lion',
    primaryColor: '#EAB308',
    secondaryColor: '#1E293B',
    accentColor: '#38BDF8',
    homeStadium: 'Marina Bay Cricket Ground',
    stadiumShort: 'Marina Ground',
    defaultPitch: 'spin-friendly',
    boundaryDimensions: { straight: 74, square: 68, label: 'Medium' },
    aiPersonality: 'spin-focused',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/CT.png`,
      mascot: '/assets/mascots/che-mascot.svg',
      jersey: '/assets/jerseys/che-jersey.svg',
      banner: '/assets/teams/che-banner.svg',
      background: '/assets/backgrounds/che-bg.svg',
    },
  },
  {
    id: 'franchise-mum',
    code: 'MUM',
    name: 'Mumbai Phoenix',
    shortName: 'Phoenix',
    city: 'Mumbai',
    motto: 'Rise From the Tide',
    mascotName: 'Agni Phoenix',
    primaryColor: '#2563EB',
    secondaryColor: '#0F172A',
    accentColor: '#F59E0B',
    homeStadium: 'Arabian Sea Arena',
    stadiumShort: 'Sea Arena',
    defaultPitch: 'batting-friendly',
    boundaryDimensions: { straight: 69, square: 64, label: 'Small' },
    aiPersonality: 'aggressive',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/MP.png`,
      mascot: '/assets/mascots/mum-mascot.svg',
      jersey: '/assets/jerseys/mum-jersey.svg',
      banner: '/assets/teams/mum-banner.svg',
      background: '/assets/backgrounds/mum-bg.svg',
    },
  },
  {
    id: 'franchise-blr',
    code: 'BLR',
    name: 'Bengaluru Vipers',
    shortName: 'Vipers',
    city: 'Bengaluru',
    motto: 'Strike Without Warning',
    mascotName: 'Crimson Viper',
    primaryColor: '#DC2626',
    secondaryColor: '#111827',
    accentColor: '#FACC15',
    homeStadium: 'Garden City Oval',
    stadiumShort: 'Garden Oval',
    defaultPitch: 'batting-friendly',
    boundaryDimensions: { straight: 66, square: 62, label: 'Small' },
    aiPersonality: 'aggressive',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/BV.png`,
      mascot: '/assets/mascots/blr-mascot.svg',
      jersey: '/assets/jerseys/blr-jersey.svg',
      banner: '/assets/teams/blr-banner.svg',
      background: '/assets/backgrounds/blr-bg.svg',
    },
  },
  {
    id: 'franchise-kol',
    code: 'KOL',
    name: 'Kolkata Eclipse',
    shortName: 'Eclipse',
    city: 'Kolkata',
    motto: 'Shadow Over the Pitch',
    mascotName: 'Solaris Raven',
    primaryColor: '#7C3AED',
    secondaryColor: '#1E1B4B',
    accentColor: '#FBBF24',
    homeStadium: 'Hooghly Heritage Stadium',
    stadiumShort: 'Hooghly Stadium',
    defaultPitch: 'balanced',
    boundaryDimensions: { straight: 75, square: 70, label: 'Large' },
    aiPersonality: 'balanced',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/KE.png`,
      mascot: '/assets/mascots/kol-mascot.svg',
      jersey: '/assets/jerseys/kol-jersey.svg',
      banner: '/assets/teams/kol-banner.svg',
      background: '/assets/backgrounds/kol-bg.svg',
    },
  },
  {
    id: 'franchise-hyd',
    code: 'HYD',
    name: 'Hyderabad Falcons',
    shortName: 'Falcons',
    city: 'Hyderabad',
    motto: 'Swift, Sharp, Relentless',
    mascotName: 'Deccan Falcon',
    primaryColor: '#EA580C',
    secondaryColor: '#18181B',
    accentColor: '#FDBA74',
    homeStadium: 'Deccan Plateau Park',
    stadiumShort: 'Deccan Park',
    defaultPitch: 'pace-friendly',
    boundaryDimensions: { straight: 76, square: 71, label: 'Large' },
    aiPersonality: 'pace-focused',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/FH.png`,
      mascot: '/assets/mascots/hyd-mascot.svg',
      jersey: '/assets/jerseys/hyd-jersey.svg',
      banner: '/assets/teams/hyd-banner.svg',
      background: '/assets/backgrounds/hyd-bg.svg',
    },
  },
  {
    id: 'franchise-raj',
    code: 'RAJ',
    name: 'Rajasthan Dunes',
    shortName: 'Dunes',
    city: 'Jaipur',
    motto: 'Forged in Desert Sand',
    mascotName: 'Royal Camel',
    primaryColor: '#DB2777',
    secondaryColor: '#1E293B',
    accentColor: '#38BDF8',
    homeStadium: 'Amber Fortress Oval',
    stadiumShort: 'Amber Oval',
    defaultPitch: 'dry',
    boundaryDimensions: { straight: 77, square: 72, label: 'Large' },
    aiPersonality: 'youth-focused',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/RD.png`,
      mascot: '/assets/mascots/raj-mascot.svg',
      jersey: '/assets/jerseys/raj-jersey.svg',
      banner: '/assets/teams/raj-banner.svg',
      background: '/assets/backgrounds/raj-bg.svg',
    },
  },
  {
    id: 'franchise-del',
    code: 'DEL',
    name: 'Delhi Dynamos',
    shortName: 'Dynamos',
    city: 'New Delhi',
    motto: 'Power of the Capital',
    mascotName: 'Iron Stag',
    primaryColor: '#0284C7',
    secondaryColor: '#0F172A',
    accentColor: '#EF4444',
    homeStadium: 'Yamuna Citadel Ground',
    stadiumShort: 'Yamuna Ground',
    defaultPitch: 'slow',
    boundaryDimensions: { straight: 70, square: 65, label: 'Medium' },
    aiPersonality: 'balanced',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/DD.png`,
      mascot: '/assets/mascots/del-mascot.svg',
      jersey: '/assets/jerseys/del-jersey.svg',
      banner: '/assets/teams/del-banner.svg',
      background: '/assets/backgrounds/del-bg.svg',
    },
  },
  {
    id: 'franchise-pun',
    code: 'PUN',
    name: 'Punjab Panthers',
    shortName: 'Panthers',
    city: 'Chandigarh',
    motto: 'Fearless on Every Front',
    mascotName: 'Silver Panther',
    primaryColor: '#E11D48',
    secondaryColor: '#27272A',
    accentColor: '#E2E8F0',
    homeStadium: 'Five Rivers Stadium',
    stadiumShort: 'Five Rivers',
    defaultPitch: 'pace-friendly',
    boundaryDimensions: { straight: 73, square: 68, label: 'Medium' },
    aiPersonality: 'pace-focused',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/PP.png`,
      mascot: '/assets/mascots/pun-mascot.svg',
      jersey: '/assets/jerseys/pun-jersey.svg',
      banner: '/assets/teams/pun-banner.svg',
      background: '/assets/backgrounds/pun-bg.svg',
    },
  },
  {
    id: 'franchise-guj',
    code: 'GUJ',
    name: 'Gujarat Guardians',
    shortName: 'Guardians',
    city: 'Ahmedabad',
    motto: 'Hold the Line',
    mascotName: 'Bastion Titan',
    primaryColor: '#0D9488',
    secondaryColor: '#0F172A',
    accentColor: '#FBBF24',
    homeStadium: 'Sabarmati Grand Bowl',
    stadiumShort: 'Sabarmati Bowl',
    defaultPitch: 'green',
    boundaryDimensions: { straight: 78, square: 74, label: 'Large' },
    aiPersonality: 'defensive',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/GG.png`,
      mascot: '/assets/mascots/guj-mascot.svg',
      jersey: '/assets/jerseys/guj-jersey.svg',
      banner: '/assets/teams/guj-banner.svg',
      background: '/assets/backgrounds/guj-bg.svg',
    },
  },
  {
    id: 'franchise-lko',
    code: 'LKO',
    name: 'Lucknow Leopards',
    shortName: 'Leopards',
    city: 'Lucknow',
    motto: 'Precision & Poise',
    mascotName: 'Gomti Leopard',
    primaryColor: '#059669',
    secondaryColor: '#064E3B',
    accentColor: '#FDE047',
    homeStadium: 'Gomti Greens Arena',
    stadiumShort: 'Gomti Arena',
    defaultPitch: 'slow',
    boundaryDimensions: { straight: 75, square: 70, label: 'Large' },
    aiPersonality: 'defensive',
    assets: {
      logo: `${FRANCHISE_ASSET_BASE}/teams/LL.png`,
      mascot: '/assets/mascots/lko-mascot.svg',
      jersey: '/assets/jerseys/lko-jersey.svg',
      banner: '/assets/teams/lko-banner.svg',
      background: '/assets/backgrounds/lko-bg.svg',
    },
  },
];

export const FRANCHISE_BY_ID = Object.fromEntries(FRANCHISES.map((f) => [f.id, f]));
export const FRANCHISE_BY_CODE = Object.fromEntries(FRANCHISES.map((f) => [f.code, f]));
