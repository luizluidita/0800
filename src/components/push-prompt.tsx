import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { enablePush, isStandalone, pushState, saveSubscription, snooze, snoozed } from '@/lib/pwa';

import { colors } from './ui';

const SNOOZE_PUSH = 'tf-aviso-notificacoes';

/**
 * No app aberto pelo ícone: pede uma vez para ligar os avisos no celular
 * ("Fulano te mandou mensagem"). Se a pessoa já deixou, só confere que o aparelho está registrado.
 */
export function PushPrompt({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const s = pushState();
    if (s === 'granted') {
      saveSubscription(userId);
      return;
    }
    if (s !== 'default' || !isStandalone() || snoozed(SNOOZE_PUSH)) return;
    // Espera o app abrir antes de perguntar
    const t = setTimeout(() => setOpen(true), 2500);
    return () => clearTimeout(t);
  }, [userId]);

  if (!open) return null;

  const later = () => {
    snooze(SNOOZE_PUSH, 7);
    setOpen(false);
  };
  const allow = async () => {
    setBusy(true);
    const r = await enablePush(userId);
    setBusy(false);
    if (r !== 'granted') snooze(SNOOZE_PUSH, 30);
    setOpen(false);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={later}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.bell}>
            <Text style={{ fontSize: 28 }}>🔔</Text>
          </View>
          <Text style={styles.title}>Ativar os avisos?</Text>
          <Text style={styles.text}>
            Saiba na hora quando alguém te chamar no chat ou responder sobre um anúncio, mesmo com o app fechado.
          </Text>
          <Pressable onPress={allow} disabled={busy} style={styles.primary} accessibilityRole="button">
            <Text style={styles.primaryText}>{busy ? 'Ativando…' : 'Ativar avisos'}</Text>
          </Pressable>
          <Pressable onPress={later} style={styles.secondary} accessibilityRole="button">
            <Text style={styles.secondaryText}>Agora não</Text>
          </Pressable>
          <Text style={styles.small}>Você pode mudar quando quiser em Conta › Notificações.</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    paddingBottom: 30,
    gap: 12,
  },
  bell: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: colors.text, fontWeight: '800', fontSize: 22 },
  text: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  primary: { backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  primaryText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  secondary: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 999, paddingVertical: 13, alignItems: 'center' },
  secondaryText: { color: colors.text, fontWeight: '800', fontSize: 16 },
  small: { color: colors.muted, fontSize: 12, textAlign: 'center' },
});
