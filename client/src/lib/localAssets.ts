export const FALLBACK_PLAYER_AVATAR = '/assets/icons/avatar-default.svg';
export const FALLBACK_TEAM_LOGO = '/assets/teams/che-logo.svg';

const SUPPORTED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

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

function hasSupportedExtension(filePath: string): boolean {
  const clean = filePath.split('?')[0].toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot === -1) return false;
  return SUPPORTED_EXTENSIONS.has(clean.slice(dot));
}

export function getPlayerImageUrl(imageRef?: string | null): string {
  if (!imageRef || imageRef.includes('placeholder') || imageRef.includes('avatar-default')) {
    return FALLBACK_PLAYER_AVATAR;
  }

  const trimmed = imageRef.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.endsWith('.svg') && trimmed.startsWith('/assets/players/plr-')) {
    return trimmed;
  }

  let relativePath = trimmed.replace(/^\/+/, '');
  if (relativePath.startsWith('assets/auction-import/')) {
    relativePath = relativePath.slice('assets/auction-import/'.length);
  } else if (relativePath.startsWith('assets/players/')) {
    relativePath = `players/${relativePath.slice('assets/players/'.length)}`;
  } else if (!relativePath.includes('/')) {
    relativePath = `players/${relativePath}`;
  }

  if (!hasSupportedExtension(relativePath)) {
    return FALLBACK_PLAYER_AVATAR;
  }

  return `/assets/auction-import/${relativePath}`;
}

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
    return `/assets/auction-import/teams/${file}`;
  }

  return fallbackUrl || FALLBACK_TEAM_LOGO;
}
