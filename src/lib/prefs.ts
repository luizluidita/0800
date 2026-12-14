import { Platform } from 'react-native';

/** Preferências guardadas no próprio aparelho (no navegador: localStorage). */
export type ThemePref = 'auto' | 'claro' | 'escuro';
export type LangPref = 'pt' | 'es';

const KEYS = { theme: '0800-tema', lang: '0800-idioma' } as const;

function read(key: string): string | null {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // modo anônimo sem espaço: ignora
  }
}

export function getThemePref(): ThemePref {
  const v = read(KEYS.theme);
  return v === 'claro' || v === 'escuro' ? v : 'auto';
}

/** Troca o tema e recarrega a página para aplicar as cores em todas as telas. */
export function setThemePref(v: ThemePref) {
  write(KEYS.theme, v);
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.reload();
}

export function getLangPref(): LangPref {
  return read(KEYS.lang) === 'es' ? 'es' : 'pt';
}

export function setLangPref(v: LangPref) {
  write(KEYS.lang, v);
}

export function systemIsDark(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-color-scheme: dark)').matches
  );
}

export const THEME_LABEL: Record<ThemePref, string> = { auto: 'Automático', claro: 'Claro', escuro: 'Escuro' };
export const LANG_LABEL: Record<LangPref, string> = { pt: 'Português', es: 'Español' };

/** Anúncios que a pessoa abriu por último neste aparelho (mais recente primeiro). */
const RECENT_KEY = '0800-vistos';
export function getRecentListings(): string[] {
  try {
    const v = JSON.parse(read(RECENT_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export function addRecentListing(id: string) {
  write(RECENT_KEY, JSON.stringify([id, ...getRecentListings().filter((x) => x !== id)].slice(0, 12)));
}

/** Como mostrar as listas de anúncios: grade (2 por linha) ou lista (foto ao lado do texto). */
export type ViewMode = 'grade' | 'lista';
const VIEW_KEY = '0800-exibicao';
export function getViewMode(): ViewMode {
  return read(VIEW_KEY) === 'lista' ? 'lista' : 'grade';
}
export function setViewMode(v: ViewMode) {
  write(VIEW_KEY, v);
}
