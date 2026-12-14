// Administrador (Luiz): lê e responde os chats das contas dos anúncios iniciais.
// Não há tempo real para essas conversas (o admin não participa delas), então confere a cada 20 s
// e sempre que o app volta para a frente.
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';
import { setExtraUnread } from './unread';

export type SeedInboxRow = {
  conversation_id: string;
  listing_id: string;
  listing_title: string;
  listing_photo: string | null;
  listing_price: number;
  listing_status: 'active' | 'paused' | 'sold';
  seller_id: string;
  seller_name: string;
  buyer_id: string;
  buyer_name: string;
  last_body: string | null;
  last_at: string;
  last_from_buyer: boolean | null;
  unread: number;
  open_order_id: string | null;
  open_order_status: 'pending' | 'accepted' | null;
};

type State = { isAdmin: boolean; unread: number; alert: string | null; version: number };

let state: State = { isAdmin: false, unread: 0, alert: null, version: 0 };
const listeners = new Set<() => void>();
let currentUser: string | undefined;

function set(next: Partial<State>) {
  state = { ...state, ...next, version: state.version + 1 };
  listeners.forEach((l) => l());
}

/** Confere de novo quantas mensagens novas chegaram nas contas iniciais. */
export async function refreshSeedUnread(opts: { silent?: boolean } = {}) {
  const me = currentUser;
  if (!me || !state.isAdmin) return;
  const { data, error } = await supabase.rpc('admin_seed_unread');
  if (error || me !== currentUser) return;
  const n = Number(data) || 0;
  const grew = n > state.unread;
  set({ unread: n, alert: grew && !opts.silent ? (n === 1 ? '1 mensagem nova' : `${n} mensagens novas`) : state.alert });
  setExtraUnread(n);
}

export function dismissSeedAlert() {
  set({ alert: null });
}

// Usar uma vez, nas abas
export function useAdminWatcher(userId: string | undefined) {
  useEffect(() => {
    currentUser = userId;
    set({ isAdmin: false, unread: 0, alert: null });
    setExtraUnread(0);
    if (!userId) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    supabase.rpc('is_admin').then(({ data }) => {
      if (userId !== currentUser || data !== true) return;
      set({ isAdmin: true });
      refreshSeedUnread({ silent: true });
      timer = setInterval(() => refreshSeedUnread(), 20_000);
    });
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refreshSeedUnread();
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer) clearInterval(timer);
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId]);
}

export function useAdmin(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}
