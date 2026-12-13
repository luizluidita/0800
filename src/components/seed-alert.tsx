import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dismissSeedAlert, useAdmin } from '@/lib/admin';

import { colors } from './ui';

/** Aviso no topo (só para o administrador) quando chega mensagem nas contas dos anúncios iniciais. */
export function SeedAlert() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { alert, isAdmin } = useAdmin();
  const onAdmin = pathname.startsWith('/admin');

  useEffect(() => {
    if (!alert) return;
    if (onAdmin) return dismissSeedAlert();
    const t = setTimeout(dismissSeedAlert, 12000);
    return () => clearTimeout(t);
  }, [alert, onAdmin]);

  if (!isAdmin || !alert || onAdmin) return null;
  return (
    <View style={[styles.wrap, { top: insets.top + 8 }]} pointerEvents="box-none">
      <Pressable
        style={styles.card}
        accessibilityRole="button"
        onPress={() => {
          dismissSeedAlert();
          router.push('/admin');
        }}>
        <Text style={styles.text}>📥 Contas iniciais: {alert}. Toque para responder.</Text>
        <Pressable onPress={dismissSeedAlert} hitSlop={10} accessibilityLabel="Fechar aviso">
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 12, zIndex: 1001 },
  card: {
    width: '100%',
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.primary,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  text: { flex: 1, color: colors.text, fontWeight: '700', fontSize: 14, lineHeight: 19 },
  close: { color: colors.muted, fontSize: 16, fontWeight: '800' },
});
