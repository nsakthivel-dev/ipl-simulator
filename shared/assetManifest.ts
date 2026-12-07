import { FRANCHISES } from './franchises.js';

export const ASSET_MANIFEST = {
  fallbacks: {
    playerPortrait: '/assets/icons/avatar-default.svg',
    teamLogo: '/assets/auction-import/teams/CT.png',
    stadium: '/assets/stadiums/night.svg',
    pitch: '/assets/pitches/balanced.svg',
  },
  stadiums: {
    day: '/assets/stadiums/day.svg',
    night: '/assets/stadiums/night.svg',
    rain: '/assets/stadiums/rain.svg',
    covered: '/assets/stadiums/covered.svg',
  },
  pitches: {
    'batting-friendly': '/assets/pitches/batting-friendly.svg',
    balanced: '/assets/pitches/balanced.svg',
    'pace-friendly': '/assets/pitches/pace-friendly.svg',
    'spin-friendly': '/assets/pitches/spin-friendly.svg',
    dry: '/assets/pitches/dry.svg',
    slow: '/assets/pitches/slow.svg',
    green: '/assets/pitches/green.svg',
  },
  trophies: {
    iplTrophy: '/assets/trophies/ipl-trophy.svg',
    championshipTrophy: '/assets/trophies/championship-trophy.svg',
    orangeCap: '/assets/trophies/orange-cap.svg',
    purpleCap: '/assets/trophies/purple-cap.svg',
    mvpAward: '/assets/trophies/mvp-award.svg',
  },
  icons: {
    bat: '/assets/icons/bat.svg',
    ball: '/assets/icons/ball.svg',
    wicket: '/assets/icons/wicket.svg',
    weatherClear: '/assets/icons/weather-clear.svg',
    weatherCloudy: '/assets/icons/weather-cloudy.svg',
    weatherHumid: '/assets/icons/weather-humid.svg',
    weatherRain: '/assets/icons/weather-rain.svg',
    avatarDefault: '/assets/icons/avatar-default.svg',
  },
  matchEvents: {
    four: '/assets/match-events/four.svg',
    six: '/assets/match-events/six.svg',
    wicket: '/assets/match-events/wicket.svg',
    fifty: '/assets/match-events/fifty.svg',
    hundred: '/assets/match-events/hundred.svg',
    victory: '/assets/match-events/victory.svg',
  },
  achievements: {
    champion: '/assets/achievements/champion.svg',
    unbeaten: '/assets/achievements/unbeaten.svg',
    centurion: '/assets/achievements/centurion.svg',
    fiveFer: '/assets/achievements/five-fer.svg',
  },
  teams: Object.fromEntries(FRANCHISES.map((f) => [f.id, f.assets])),
} as const;
