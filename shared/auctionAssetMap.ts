import fs from 'fs';
import path from 'path';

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
    `/assets/auction-import/teams/${file}`,
  ])
);

export const AUCTION_TEAM_LOGO_BY_FRANCHISE_ID: Record<string, string> = {
  'franchise-che': '/assets/auction-import/teams/CT.png',
  'franchise-mum': '/assets/auction-import/teams/MP.png',
  'franchise-blr': '/assets/auction-import/teams/BV.png',
  'franchise-kol': '/assets/auction-import/teams/KE.png',
  'franchise-hyd': '/assets/auction-import/teams/FH.png',
  'franchise-raj': '/assets/auction-import/teams/RD.png',
  'franchise-del': '/assets/auction-import/teams/DD.png',
  'franchise-pun': '/assets/auction-import/teams/PP.png',
  'franchise-guj': '/assets/auction-import/teams/GG.png',
  'franchise-lko': '/assets/auction-import/teams/LL.png',
};

export const FALLBACK_PLAYER_PORTRAIT = '/assets/icons/avatar-default.svg';

/**
 * Resolves an Auction player photoPath (e.g. "/assets/players/virat-kohli.png")
 * directly to the local asset in public/assets/auction-import/players/.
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
      portraitUrl: `/assets/auction-import/players/${fileName}`,
      assetVerified: true,
    };
  }

  return { portraitUrl: FALLBACK_PLAYER_PORTRAIT, assetVerified: false };
}

export function resolveAuctionTeamLogo(franchiseCode: string): string {
  const upper = franchiseCode.trim().toUpperCase();
  const file = TEAM_LOGO_FILENAME_BY_CODE[upper];
  if (!file) return '/assets/teams/che-logo.svg';
  return `/assets/auction-import/teams/${file}`;
}
