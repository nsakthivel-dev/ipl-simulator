export const FALLBACK_PLAYER_AVATAR = '/assets/icons/avatar-default.svg';
export const FALLBACK_TEAM_LOGO = '/assets/teams/che-logo.svg';

const SUPPORTED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
const loggedMissingAssets = new Set<string>();

export const TEAM_LOGO_FILES: Record<string, string> = {
  CHE: 'CT.png',
  'franchise-che': 'CT.png',
  MUM: 'MP.png',
  'franchise-mum': 'MP.png',
  BLR: 'BV.png',
  'franchise-blr': 'BV.png',
  KOL: 'KE.png',
  'franchise-kol': 'KE.png',
  HYD: 'FH.png',
  'franchise-hyd': 'FH.png',
  RAJ: 'RD.png',
  'franchise-raj': 'RD.png',
  DEL: 'DD.png',
  'franchise-del': 'DD.png',
  PUN: 'PP.png',
  'franchise-pun': 'PP.png',
  GUJ: 'GG.png',
  'franchise-guj': 'GG.png',
  LKO: 'LL.png',
  'franchise-lko': 'LL.png',
};

function getSupabasePublicBaseUrl(): string {
  const env = (import.meta as any).env || {};
  const explicitBase = (env.VITE_ASSET_BASE_URL || '').trim().replace(/\/+$/, '');
  if (explicitBase) return explicitBase;

  const supabaseUrl = (env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const bucket = (env.VITE_SUPABASE_STORAGE_BUCKET || 'ipl-assets').trim().replace(/^\/+|\/+$/g, '');
  if (supabaseUrl && bucket) {
    return `${supabaseUrl}/storage/v1/object/public/${bucket}`;
  }
  return '';
}

function encodeStoragePath(relativePath: string): string {
  return relativePath
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function hasSupportedExtension(filePath: string): boolean {
  const clean = filePath.split('?')[0].toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot === -1) return false;
  return SUPPORTED_EXTENSIONS.has(clean.slice(dot));
}

export function buildSupabaseStorageUrl(relativePath: string): string {
  const cleanRel = relativePath.replace(/^\/+/, '');
  const base = getSupabasePublicBaseUrl();
  if (!base) {
    return `/assets/auction-import/${cleanRel}`;
  }
  if (cleanRel.startsWith('http://') || cleanRel.startsWith('https://')) {
    return cleanRel;
  }
  return `${base}/${encodeStoragePath(cleanRel)}`;
}

/**
 * Resolves a player photograph URL from Supabase Storage.
 * Handles full URLs (avoiding duplicate prefixes), relative bucket paths ("players/name.png"),
 * legacy auction paths ("/assets/players/name.png"), or local SVGs ("/assets/players/plr-che-01.svg").
 */
export function getPlayerImageUrl(imageRef?: string | null, playerId?: string): string {
  if (!imageRef || imageRef.includes('placeholder') || imageRef.includes('avatar-default')) {
    return FALLBACK_PLAYER_AVATAR;
  }

  const trimmed = imageRef.trim();

  // Already a full URL (e.g. already resolved from Supabase Storage)
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  // Local seeded SVG portraits (e.g. /assets/players/plr-che-01.svg)
  if (trimmed.endsWith('.svg') && trimmed.startsWith('/assets/players/plr-')) {
    return trimmed;
  }

  // Extract relative path under players/
  let relativePath = trimmed.replace(/^\/+/, '');
  if (relativePath.startsWith('assets/auction-import/')) {
    relativePath = relativePath.slice('assets/auction-import/'.length);
  } else if (relativePath.startsWith('assets/players/')) {
    relativePath = `players/${relativePath.slice('assets/players/'.length)}`;
  } else if (!relativePath.includes('/')) {
    relativePath = `players/${relativePath}`;
  }

  if (!hasSupportedExtension(relativePath)) {
    logMissingImage('player', playerId || trimmed, 'Unsupported or missing file extension');
    return FALLBACK_PLAYER_AVATAR;
  }

  return buildSupabaseStorageUrl(relativePath);
}

/**
 * Resolves a franchise logo URL from Supabase Storage using stable franchise ID or code.
 */
export function getTeamLogoUrl(franchiseIdOrCode?: string | null, fallbackUrl?: string): string {
  if (!franchiseIdOrCode) return fallbackUrl || FALLBACK_TEAM_LOGO;
  const trimmed = franchiseIdOrCode.trim();

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  const file =
    TEAM_LOGO_FILES[trimmed] ||
    TEAM_LOGO_FILES[trimmed.toUpperCase()] ||
    TEAM_LOGO_FILES[trimmed.toLowerCase()];

  if (file) {
    return buildSupabaseStorageUrl(`teams/${file}`);
  }

  if (fallbackUrl) {
    return fallbackUrl;
  }

  logMissingImage('team', trimmed, 'No franchise logo mapping found');
  return FALLBACK_TEAM_LOGO;
}

export function logMissingImage(kind: 'player' | 'team', identifier: string, reason: string) {
  const key = `${kind}:${identifier}`;
  if (loggedMissingAssets.has(key)) return;
  loggedMissingAssets.add(key);
  if (typeof console !== 'undefined') {
    console.warn(`[SupabaseStorage] Missing ${kind} image for "${identifier}": ${reason}`);
  }
}
