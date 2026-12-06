import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { colors, isDark } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, loading } = useAuth();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null;

  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.primaryText,
        headerStyle: { backgroundColor: colors.card },
        headerTitleStyle: { color: colors.text, fontWeight: '800' },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
        headerBackTitle: 'Voltar',
      }}>
      {/* Só quem entrou na conta vê o app */}
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="anuncio/[id]" options={{ title: 'Anúncio' }} />
        <Stack.Screen name="chat/[id]" options={{ title: 'Conversa' }} />
        <Stack.Screen name="perfil/[id]" options={{ title: 'Perfil' }} />
        <Stack.Screen name="conta/meus-anuncios" options={{ title: 'Meus anúncios' }} />
        <Stack.Screen name="conta/editar/[id]" options={{ title: 'Editar anúncio' }} />
        <Stack.Screen name="conta/destacar/[id]" options={{ title: 'Destacar' }} />
        <Stack.Screen name="conta/desempenho" options={{ title: 'Desempenho' }} />
        <Stack.Screen name="conta/destaques" options={{ title: 'Meus destaques' }} />
        <Stack.Screen name="conta/buscas" options={{ title: 'Buscas salvas' }} />
        <Stack.Screen name="conta/tema" options={{ title: 'Tema' }} />
        <Stack.Screen name="conta/idioma" options={{ title: 'Idioma' }} />
        <Stack.Screen name="conta/minha-conta" options={{ title: 'Minha conta' }} />
        <Stack.Screen name="conta/notificacoes" options={{ title: 'Notificações' }} />
        <Stack.Screen name="conta/seguranca" options={{ title: 'Dicas de segurança' }} />
        <Stack.Screen name="conta/ajuda" options={{ title: 'Ajuda' }} />
        <Stack.Screen name="conta/privacidade" options={{ title: 'Privacidade' }} />
        <Stack.Screen name="conta/termos" options={{ title: 'Termos de uso' }} />
      </Stack.Protected>

      <Stack.Protected guard={!session}>
        <Stack.Screen name="entrar" options={{ headerShown: false }} />
        <Stack.Screen name="cadastro" options={{ title: 'Criar conta' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <RootNavigator />
    </AuthProvider>
  );
}
