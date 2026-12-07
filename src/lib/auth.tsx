import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { supabase } from './supabase';

type AuthState = { session: Session | null; loading: boolean; recovery?: boolean };

const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setState({ session: data.session, loading: false });
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // PASSWORD_RECOVERY: entrou pelo link do e-mail "Esqueci minha senha"
      setState(() => ({ session, loading: false, recovery: event === 'PASSWORD_RECOVERY' }));
      // Garante que quem entrou tem perfil (anúncios e chat dependem dele).
      // Fora do callback, como o Supabase recomenda, para não travar a sessão.
      if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
        const meta = session.user.user_metadata ?? {};
        setTimeout(() => {
          supabase
            .from('profiles')
            .upsert(
              { id: session.user.id, name: meta.full_name ?? meta.name ?? '' },
              { onConflict: 'id', ignoreDuplicates: true },
            )
            .then(({ error }) => error && console.warn('Perfil:', error.message));
        }, 0);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function useUserId(): string | undefined {
  return useAuth().session?.user.id;
}
