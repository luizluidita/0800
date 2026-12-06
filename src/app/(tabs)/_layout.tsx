import { Tabs } from 'expo-router/tabs';
import { Text } from 'react-native';

import { colors } from '@/components/ui';

function icon(emoji: string) {
  return ({ focused }: { focused: boolean }) => (
    <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primaryText,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        headerStyle: { backgroundColor: colors.card },
        headerTitleStyle: { color: colors.text, fontWeight: '800' },
        headerShadowVisible: false,
        headerTintColor: colors.text,
        sceneStyle: { backgroundColor: colors.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Início', tabBarIcon: icon('🏠') }} />
      <Tabs.Screen name="favoritos" options={{ title: 'Favoritos', tabBarIcon: icon('❤️') }} />
      <Tabs.Screen name="anunciar" options={{ title: 'Anunciar', tabBarIcon: icon('➕') }} />
      <Tabs.Screen name="conversas" options={{ title: 'Chat', tabBarIcon: icon('💬') }} />
      <Tabs.Screen name="conta" options={{ title: 'Conta', tabBarIcon: icon('👤') }} />
    </Tabs>
  );
}
