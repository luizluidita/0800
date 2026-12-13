// Mensagens não lidas: alimenta a bolinha do Chat, a lista de conversas,
// o título da aba do navegador e o número no ícone do app instalado (quando o celular deixa).
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';

type State = { total: number; byConversation: Record<string, number>; version: number };

let state: State = { total: 0, byConversation: {}, version: 0 };
const listeners = new Set<() => void>();
let currentUser: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
// Mensagens novas nas contas iniciais (só para o administrador): entram no título e no ícone do app
let extra = 0;

export function setExtraUnread(n: number) {
  if (n === extra) return;
  extra = n;
  showOnDevice(state.total);
}

function emit(next: Omit<State, 'version'>) {
  state = { ...next, version: state.version + 1 };
  listeners.forEach((l) => l());
  showOnDevice(next.total);
}

// "(2) Tá Fechado" na aba do navegador e número no ícone do app instalado
function showOnDevice(ownTotal: number) {
  const total = ownTotal + extra;
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const base = document.title.replace(/^\(\d+\+?\)\s*/, '');
  document.title = total > 0 ? `(${total > 99 ? '99+' : total}) ${base}` : base;
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    if (total > 0) nav.setAppBadge?.(total)?.catch(() => {});
    else nav.clearAppBadge?.()?.catch(() => {});
  } catch {}
}

export async function refreshUnread() {
  const me = currentUser;
  if (!me) return emit({ total: 0, byConversation: {} });
  // O banco só devolve mensagens das conversas da própria pessoa
  const { data, error } = await supabase
    .from('messages')
    .select('conversation_id')
    .is('read_at', null)
    .neq('sender_id', me)
    .limit(1000);
  if (error || me !== currentUser) return;
  const byConversation: Record<string, number> = {};
  for (const row of data ?? []) {
    byConversation[row.conversation_id] = (byConversation[row.conversation_id] ?? 0) + 1;
  }
  emit({ total: (data ?? []).length, byConversation });
}

// Junta várias mudanças seguidas numa consulta só
function refreshSoon() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(refreshUnread, 400);
}

// Liga a contagem ao vivo enquanto a pessoa está na conta (usar uma vez, nas abas)
export function useUnreadWatcher(userId: string | undefined) {
  useEffect(() => {
    currentUser = userId;
    refreshUnread();
    if (!userId) return;
    const channel = supabase
      .channel(`naolidas-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, refreshSoon)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, refreshSoon)
      .subscribe();
    // Ao voltar para a aba/app, confere de novo (o celular pode ter derrubado a conexão)
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refreshUnread();
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      supabase.removeChannel(channel);
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId]);
}

export function useUnread(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}
