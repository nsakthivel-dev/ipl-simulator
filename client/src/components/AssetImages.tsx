import React, { useEffect, useState } from 'react';
import {
  FALLBACK_PLAYER_AVATAR,
  FALLBACK_TEAM_LOGO,
  getPlayerImageUrl,
  getTeamLogoUrl,
  logMissingImage,
} from '../lib/supabaseStorage';

interface PlayerAvatarProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  playerId?: string;
  alt?: string;
}

export function PlayerAvatar({ src, playerId, alt = '', className = '', ...rest }: PlayerAvatarProps) {
  const resolved = getPlayerImageUrl(src, playerId);
  const [imgSrc, setImgSrc] = useState(resolved);

  useEffect(() => {
    setImgSrc(getPlayerImageUrl(src, playerId));
  }, [src, playerId]);

  return (
    <img
      src={imgSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => {
        if (imgSrc !== FALLBACK_PLAYER_AVATAR) {
          logMissingImage('player', playerId || src || 'unknown', `Failed to load ${imgSrc}`);
          setImgSrc(FALLBACK_PLAYER_AVATAR);
        }
      }}
      {...rest}
    />
  );
}

interface TeamLogoProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  franchiseId?: string | null;
  src?: string | null;
  alt?: string;
}

export function TeamLogo({ franchiseId, src, alt = '', className = '', ...rest }: TeamLogoProps) {
  const resolved = src && src.startsWith('http') ? src : getTeamLogoUrl(franchiseId, src || undefined);
  const [imgSrc, setImgSrc] = useState(resolved);

  useEffect(() => {
    setImgSrc(src && src.startsWith('http') ? src : getTeamLogoUrl(franchiseId, src || undefined));
  }, [franchiseId, src]);

  return (
    <img
      src={imgSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => {
        if (imgSrc !== FALLBACK_TEAM_LOGO) {
          logMissingImage('team', franchiseId || src || 'unknown', `Failed to load ${imgSrc}`);
          setImgSrc(FALLBACK_TEAM_LOGO);
        }
      }}
      {...rest}
    />
  );
}
