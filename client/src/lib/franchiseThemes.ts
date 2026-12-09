import { FRANCHISE_BY_ID, type FranchiseConfig } from '@shared/franchises';

export interface FranchiseThemeTokens {
  id: string;
  code: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  textOnDark: string;
  badgeBg: string;
  badgeText: string;
  borderSubtle: string;
  borderStrong: string;
  surfaceTint: string;
  barFill: string;
}

const THEME_OVERRIDES: Record<string, Omit<FranchiseThemeTokens, 'id' | 'code' | 'name'>> = {
  'franchise-che': {
    primary: '#EAB308',
    secondary: '#0F172A',
    accent: '#FACC15',
    textOnDark: '#FDE047',
    badgeBg: 'rgba(234, 179, 8, 0.16)',
    badgeText: '#FDE047',
    borderSubtle: 'rgba(234, 179, 8, 0.28)',
    borderStrong: 'rgba(234, 179, 8, 0.55)',
    surfaceTint: 'rgba(234, 179, 8, 0.06)',
    barFill: '#EAB308',
  },
  'franchise-mum': {
    primary: '#2563EB',
    secondary: '#0F172A',
    accent: '#F59E0B',
    textOnDark: '#60A5FA',
    badgeBg: 'rgba(37, 99, 235, 0.18)',
    badgeText: '#93C5FD',
    borderSubtle: 'rgba(37, 99, 235, 0.32)',
    borderStrong: 'rgba(245, 158, 11, 0.55)',
    surfaceTint: 'rgba(37, 99, 235, 0.07)',
    barFill: '#3B82F6',
  },
  'franchise-blr': {
    primary: '#DC2626',
    secondary: '#111827',
    accent: '#F59E0B',
    textOnDark: '#F87171',
    badgeBg: 'rgba(220, 38, 38, 0.18)',
    badgeText: '#FCA5A5',
    borderSubtle: 'rgba(220, 38, 38, 0.32)',
    borderStrong: 'rgba(220, 38, 38, 0.6)',
    surfaceTint: 'rgba(220, 38, 38, 0.07)',
    barFill: '#EF4444',
  },
  'franchise-kol': {
    primary: '#7C3AED',
    secondary: '#1E1B4B',
    accent: '#FBBF24',
    textOnDark: '#C4B5FD',
    badgeBg: 'rgba(124, 58, 237, 0.2)',
    badgeText: '#DDD6FE',
    borderSubtle: 'rgba(124, 58, 237, 0.35)',
    borderStrong: 'rgba(251, 191, 36, 0.55)',
    surfaceTint: 'rgba(124, 58, 237, 0.07)',
    barFill: '#8B5CF6',
  },
  'franchise-hyd': {
    primary: '#EA580C',
    secondary: '#18181B',
    accent: '#FB923C',
    textOnDark: '#FDBA74',
    badgeBg: 'rgba(234, 88, 12, 0.18)',
    badgeText: '#FED7AA',
    borderSubtle: 'rgba(234, 88, 12, 0.32)',
    borderStrong: 'rgba(234, 88, 12, 0.6)',
    surfaceTint: 'rgba(234, 88, 12, 0.07)',
    barFill: '#F97316',
  },
  'franchise-raj': {
    primary: '#EC4899',
    secondary: '#1E3A8A',
    accent: '#F472B6',
    textOnDark: '#F9A8D4',
    badgeBg: 'rgba(236, 72, 153, 0.18)',
    badgeText: '#FBCFE8',
    borderSubtle: 'rgba(236, 72, 153, 0.32)',
    borderStrong: 'rgba(236, 72, 153, 0.58)',
    surfaceTint: 'rgba(236, 72, 153, 0.06)',
    barFill: '#EC4899',
  },
  'franchise-del': {
    primary: '#1D4ED8',
    secondary: '#1E293B',
    accent: '#EF4444',
    textOnDark: '#93C5FD',
    badgeBg: 'rgba(29, 78, 216, 0.2)',
    badgeText: '#BFDBFE',
    borderSubtle: 'rgba(29, 78, 216, 0.34)',
    borderStrong: 'rgba(239, 68, 68, 0.55)',
    surfaceTint: 'rgba(29, 78, 216, 0.07)',
    barFill: '#3B82F6',
  },
  'franchise-pun': {
    primary: '#E11D48',
    secondary: '#1F2937',
    accent: '#CBD5E1',
    textOnDark: '#FDA4AF',
    badgeBg: 'rgba(225, 29, 72, 0.18)',
    badgeText: '#FECDD3',
    borderSubtle: 'rgba(225, 29, 72, 0.32)',
    borderStrong: 'rgba(203, 213, 225, 0.5)',
    surfaceTint: 'rgba(225, 29, 72, 0.07)',
    barFill: '#F43F5E',
  },
  'franchise-guj': {
    primary: '#14B8A6',
    secondary: '#0F172A',
    accent: '#F59E0B',
    textOnDark: '#5EEAD4',
    badgeBg: 'rgba(20, 184, 166, 0.18)',
    badgeText: '#99F6E4',
    borderSubtle: 'rgba(20, 184, 166, 0.3)',
    borderStrong: 'rgba(20, 184, 166, 0.58)',
    surfaceTint: 'rgba(20, 184, 166, 0.06)',
    barFill: '#14B8A6',
  },
  'franchise-lko': {
    primary: '#0EA5E9',
    secondary: '#0F172A',
    accent: '#F97316',
    textOnDark: '#7DD3FC',
    badgeBg: 'rgba(14, 165, 233, 0.18)',
    badgeText: '#BAE6FD',
    borderSubtle: 'rgba(14, 165, 233, 0.3)',
    borderStrong: 'rgba(14, 165, 233, 0.58)',
    surfaceTint: 'rgba(14, 165, 233, 0.06)',
    barFill: '#0EA5E9',
  },
};

export function getFranchiseTheme(franchiseId?: string | null): FranchiseThemeTokens {
  const f: FranchiseConfig | undefined = franchiseId ? FRANCHISE_BY_ID[franchiseId] : undefined;
  const override = franchiseId ? THEME_OVERRIDES[franchiseId] : undefined;

  if (f && override) {
    return {
      id: f.id,
      code: f.code,
      name: f.name,
      ...override,
    };
  }

  const fallbackPrimary = f?.primaryColor || '#F59E0B';
  return {
    id: f?.id || 'default',
    code: f?.code || 'IPL',
    name: f?.name || 'Franchise',
    primary: fallbackPrimary,
    secondary: f?.secondaryColor || '#0F172A',
    accent: f?.accentColor || '#38BDF8',
    textOnDark: '#FCD34D',
    badgeBg: 'rgba(245, 158, 11, 0.16)',
    badgeText: '#FDE68A',
    borderSubtle: 'rgba(148, 163, 184, 0.25)',
    borderStrong: 'rgba(245, 158, 11, 0.5)',
    surfaceTint: 'rgba(245, 158, 11, 0.05)',
    barFill: fallbackPrimary,
  };
}
