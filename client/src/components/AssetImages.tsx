import React, { useEffect, useState } from 'react';
import {
  FALLBACK_PLAYER_AVATAR,
  FALLBACK_TEAM_LOGO,
  getPlayerImageUrl,
  getTeamLogoUrl,
} from '../lib/localAssets';

interface PlayerAvatarProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  playerId?: string;
  alt?: string;
}

export function PlayerAvatar({ src, alt = '', className = '', ...rest }: PlayerAvatarProps) {
  const [imgSrc, setImgSrc] = useState(() => getPlayerImageUrl(src));

  useEffect(() => {
    setImgSrc(getPlayerImageUrl(src));
  }, [src]);

  return (
    <img
      src={imgSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => {
        if (imgSrc !== FALLBACK_PLAYER_AVATAR) {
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
  const [imgSrc, setImgSrc] = useState(() => getTeamLogoUrl(franchiseId, src || undefined));

  useEffect(() => {
    setImgSrc(getTeamLogoUrl(franchiseId, src || undefined));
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
          setImgSrc(FALLBACK_TEAM_LOGO);
        }
      }}
      {...rest}
    />
  );
}
