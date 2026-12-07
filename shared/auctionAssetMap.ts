import fs from 'fs';
import path from 'path';

export const AUCTION_TEAM_LOGO_BY_CODE: Record<string, string> = {
  CHE: '/assets/auction-import/teams/CT.png',
  MUM: '/assets/auction-import/teams/MP.png',
  BLR: '/assets/auction-import/teams/BV.png',
  KOL: '/assets/auction-import/teams/KE.png',
  HYD: '/assets/auction-import/teams/FH.png',
  RAJ: '/assets/auction-import/teams/RD.png',
  DEL: '/assets/auction-import/teams/DD.png',
  PUN: '/assets/auction-import/teams/PP.png',
  GUJ: '/assets/auction-import/teams/GG.png',
  LKO: '/assets/auction-import/teams/LL.png',
};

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
 * to the local copied asset in IPL Game ("/assets/auction-import/players/virat-kohli.png"),
 * validating on disk that the file exists and falling back to avatar-default.svg otherwise.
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
  return AUCTION_TEAM_LOGO_BY_CODE[upper] || '/assets/teams/che-logo.svg';
}
