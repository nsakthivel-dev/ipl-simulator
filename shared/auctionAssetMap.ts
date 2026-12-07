import fs from 'fs';
import path from 'path';

export function getAuctionAssetBaseUrl(): string {
  const envUrl =
    (typeof process !== 'undefined' ? process.env?.ASSET_BASE_URL : undefined) || '';
  return envUrl ? envUrl.replace(/\/+$/, '') : '/assets/auction-import';
}

export const TEAM_LOGO_FILENAME_BY_CODE: Record<string, string> = {
  CHE: 'CT.png',
  MUM: 'MP.png',
  BLR: 'BV.png',
  KOL: 'KE.png',
  HYD: 'FH.png',
  RAJ: 'RD.png',
  DEL: 'DD.png',
  PUN: 'PP.png',
  GUJ: 'GG.png',
  LKO: 'LL.png',
};

export const AUCTION_TEAM_LOGO_BY_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(TEAM_LOGO_FILENAME_BY_CODE).map(([code, file]) => [
    code,
    `${getAuctionAssetBaseUrl()}/teams/${file}`,
  ])
);

export const AUCTION_TEAM_LOGO_BY_FRANCHISE_ID: Record<string, string> = {
  'franchise-che': `${getAuctionAssetBaseUrl()}/teams/CT.png`,
  'franchise-mum': `${getAuctionAssetBaseUrl()}/teams/MP.png`,
  'franchise-blr': `${getAuctionAssetBaseUrl()}/teams/BV.png`,
  'franchise-kol': `${getAuctionAssetBaseUrl()}/teams/KE.png`,
  'franchise-hyd': `${getAuctionAssetBaseUrl()}/teams/FH.png`,
  'franchise-raj': `${getAuctionAssetBaseUrl()}/teams/RD.png`,
  'franchise-del': `${getAuctionAssetBaseUrl()}/teams/DD.png`,
  'franchise-pun': `${getAuctionAssetBaseUrl()}/teams/PP.png`,
  'franchise-guj': `${getAuctionAssetBaseUrl()}/teams/GG.png`,
  'franchise-lko': `${getAuctionAssetBaseUrl()}/teams/LL.png`,
};

export const FALLBACK_PLAYER_PORTRAIT = '/assets/icons/avatar-default.svg';

/**
 * Resolves an Auction player photoPath (e.g. "/assets/players/virat-kohli.png")
 * to either the configured ASSET_BASE_URL (e.g. Supabase Storage) or the local
 * copied asset in IPL Game ("/assets/auction-import/players/virat-kohli.png").
 */
export function resolveAuctionPlayerPortrait(photoPath?: string | null): {
  portraitUrl: string;
  assetVerified: boolean;
} {
  if (!photoPath || photoPath.includes('placeholder')) {
    return { portraitUrl: FALLBACK_PLAYER_PORTRAIT, assetVerified: false };
  }

  const fileName = path.basename(photoPath.split('?')[0]);
  if (!fileName) {
    return { portraitUrl: FALLBACK_PLAYER_PORTRAIT, assetVerified: false };
  }

  const baseUrl = getAuctionAssetBaseUrl();
  if (baseUrl.startsWith('http://') || baseUrl.startsWith('https://')) {
    return {
      portraitUrl: `${baseUrl}/players/${fileName}`,
      assetVerified: true,
    };
  }

  const localPath = path.resolve(
    process.cwd(),
    'public',
    'assets',
    'auction-import',
    'players',
    fileName
  );

  if (fs.existsSync(localPath)) {
    return {
      portraitUrl: `${baseUrl}/players/${fileName}`,
      assetVerified: true,
    };
  }

  return { portraitUrl: FALLBACK_PLAYER_PORTRAIT, assetVerified: false };
}

export function resolveAuctionTeamLogo(franchiseCode: string): string {
  const upper = franchiseCode.trim().toUpperCase();
  const file = TEAM_LOGO_FILENAME_BY_CODE[upper];
  if (!file) return '/assets/teams/che-logo.svg';
  return `${getAuctionAssetBaseUrl()}/teams/${file}`;
}
