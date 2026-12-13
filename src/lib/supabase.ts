import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, processLock } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';

/**
 * Endereço do Supabase.
 * - Se EXPO_PUBLIC_SUPABASE_URL estiver preenchido no .env, usa ele (ex.: Supabase na nuvem).
 * - Se não, usa o mesmo PC que está rodando o Expo, na porta 54321 (Supabase local).
 *   Assim o celular na mesma rede Wi-Fi acha o banco sozinho, sem digitar IP.
 */
function resolveSupabaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  if (fromEnv) return fromEnv;

  let host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (!host && Platform.OS === 'web' && typeof window !== 'undefined') {
    host = window.location.hostname;
  }
  return `http://${host || '127.0.0.1'}:54321`;
}

export const SUPABASE_URL = resolveSupabaseUrl();
// Sem chave o app ainda abre (só não consegue entrar nem carregar anúncios).
export const HAS_SUPABASE_KEY = !!process.env.EXPO_PUBLIC_SUPABASE_KEY;
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sem-chave';

if (!HAS_SUPABASE_KEY) {
  console.warn('Falta EXPO_PUBLIC_SUPABASE_KEY no arquivo .env. Rode: npm run configurar');
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
    autoRefreshToken: true,
    persistSession: true,
    // No navegador, lê a sessão que volta na URL depois do login com Google
    detectSessionInUrl: Platform.OS === 'web',
    lock: processLock,
  },
});

// Renova a sessão só com o app aberto (recomendação do Supabase para apps móveis)
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export const PHOTO_BUCKET = 'listing-photos';

export function photoUrl(path?: string | null): string | undefined {
  if (!path) return undefined;
  // Fotos dos anúncios iniciais ficam no próprio site (endereço completo), não no Supabase
  if (/^https?:\/\//.test(path)) return path;
  return supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}
