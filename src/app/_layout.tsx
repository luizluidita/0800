import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';

import { InstallBanner } from '@/components/install-banner';
import { OrderAlerts } from '@/components/order-alerts';
import { PushPrompt } from '@/components/push-prompt';
import { SeedAlert } from '@/components/seed-alert';
import { colors, isDark } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, loading, recovery } = useAuth();

  useEffect(() => {
    if (!loading) {
      SplashScreen.hideAsync();
      // No site/app instalado: some a tela de abertura animada (criada em scripts/pwa.js)
      if (typeof window !== 'undefined') (window as { __tfSplashHide?: () => void }).__tfSplashHide?.();
    }
  }, [loading]);

  // Quem abriu um link de anúncio sem estar na conta volta para ele depois de entrar
  useEffect(() => {
    if (!session || typeof localStorage === 'undefined') return;
    const voltar = localStorage.getItem('voltar');
    if (!voltar) return;
    localStorage.removeItem('voltar');
    setTimeout(() => router.push(voltar as never), 50);
  }, [session]);

  // Quem chegou pelo link "Esqueci minha senha" vai direto escolher a senha nova
  useEffect(() => {
    if (session && recovery) setTimeout(() => router.push('/conta/nova-senha'), 50);
  }, [session, recovery]);

  if (loading) return null;

  return (
    <View style={{ flex: 1 }}>
      {/* No site pelo celular: "Baixe o app" ou "O app já está neste aparelho" */}
      <InstallBanner />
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
          <Stack.Screen name="chat/[id]" options={{ title: 'Conversa' }} />
          <Stack.Screen name="conta/meus-anuncios" options={{ title: 'Meus anúncios' }} />
          <Stack.Screen name="conta/editar/[id]" options={{ title: 'Editar anúncio' }} />
          <Stack.Screen name="conta/destacar/[id]" options={{ title: 'Destacar' }} />
          <Stack.Screen name="conta/desempenho" options={{ title: 'Desempenho' }} />
          <Stack.Screen name="conta/destaques" options={{ title: 'Meus destaques' }} />
          <Stack.Screen name="conta/buscas" options={{ title: 'Buscas salvas' }} />
          <Stack.Screen name="conta/pedidos" options={{ title: 'Pedidos de compra' }} />
          <Stack.Screen name="conta/tema" options={{ title: 'Tema' }} />
          <Stack.Screen name="conta/idioma" options={{ title: 'Idioma' }} />
          <Stack.Screen name="conta/minha-conta" options={{ title: 'Minha conta' }} />
          <Stack.Screen name="conta/notificacoes" options={{ title: 'Notificações' }} />
          <Stack.Screen name="conta/seguranca" options={{ title: 'Dicas de segurança' }} />
          <Stack.Screen name="conta/ajuda" options={{ title: 'Ajuda' }} />
          <Stack.Screen name="conta/fale-conosco" options={{ title: 'Fale conosco' }} />
          <Stack.Screen name="conta/como-funciona" options={{ title: 'Como funciona' }} />
          <Stack.Screen name="conta/privacidade" options={{ title: 'Privacidade' }} />
          <Stack.Screen name="conta/termos" options={{ title: 'Termos de uso' }} />
          <Stack.Screen name="conta/nova-senha" options={{ title: 'Senha nova' }} />
          <Stack.Screen name="admin/index" options={{ title: 'Contas iniciais' }} />
          <Stack.Screen name="admin/[id]" options={{ title: 'Conversa' }} />
        </Stack.Protected>

        {/* Link de anúncio abre para qualquer pessoa, mesmo sem conta */}
        <Stack.Screen name="anuncio/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="perfil/[id]" options={{ title: 'Vitrine comercial' }} />

        <Stack.Protected guard={!session}>
          <Stack.Screen name="entrar" options={{ headerShown: false }} />
          <Stack.Screen name="cadastro" options={{ title: 'Criar conta' }} />
        </Stack.Protected>
      </Stack>
      {/* Aviso no topo quando um pedido de compra muda */}
      {!!session && <OrderAlerts userId={session.user.id} />}
      {/* No app instalado: pede para ligar os avisos no celular */}
      {!!session && <PushPrompt userId={session.user.id} />}
      {/* Só para o administrador: mensagem nova numa conta inicial */}
      {!!session && <SeedAlert />}
    </View>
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
