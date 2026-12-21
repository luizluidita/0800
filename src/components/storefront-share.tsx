import { useMemo, useState } from 'react';
import { Linking, Platform, Share, StyleSheet, Text, View } from 'react-native';

import { Button, colors } from '@/components/ui';
import { makeStorefrontQr, storefrontUrl } from '@/lib/storefront-qr';

const MODULE = 5;

export function StorefrontShare({ id, name }: { id: string; name: string }) {
  const [showQr, setShowQr] = useState(false);
  const [message, setMessage] = useState('');
  const url = storefrontUrl(id);
  const qr = useMemo(() => (showQr ? makeStorefrontQr(id) : null), [id, showQr]);
  if (!url) return null;

  async function shareLink() {
    setMessage('');
    try {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(url!);
        setMessage('Link copiado!');
      } else {
        await Share.share({ message: `Confira a vitrine de ${name} no Tá Fechado!\n${url}` });
      }
    } catch {
      setMessage('Não foi possível compartilhar automaticamente. Selecione e copie o endereço acima.');
    }
  }

  async function shareWhatsApp() {
    setMessage('');
    const text = `Confira a vitrine de ${name} no Tá Fechado!\n${url}`;
    try {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
    } catch {
      setMessage('Não foi possível abrir o WhatsApp. Você ainda pode compartilhar o link.');
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Vitrine comercial</Text>
      <Text style={styles.text}>Um único endereço para todos os anúncios ativos e no prazo.</Text>
      <Text selectable style={styles.url}>{url}</Text>
      <Button title="Compartilhar pelo WhatsApp" onPress={shareWhatsApp} />
      <View style={styles.actions}>
        <Button
          title={Platform.OS === 'web' ? 'Copiar link' : 'Compartilhar link'}
          variant="outline"
          onPress={shareLink}
          style={{ flex: 1 }}
        />
        <Button title={showQr ? 'Ocultar QR Code' : 'Ver QR Code'} variant="outline" onPress={() => setShowQr(!showQr)} style={{ flex: 1 }} />
      </View>
      {!!message && <Text style={styles.text} accessibilityLiveRegion="polite">{message}</Text>}
      {qr && (
        <View style={styles.qrSection}>
          <View accessible accessibilityRole="image" accessibilityLabel="QR Code do endereço público da vitrine" style={styles.qr}>
            {qr.map((row, y) => {
              // Blocos contíguos reduzem o número de Views no React Native.
              const runs: { dark: boolean; start: number; length: number }[] = [];
              row.forEach((dark, x) => {
                const last = runs[runs.length - 1];
                if (last && dark === last.dark) last.length++;
                else runs.push({ dark, start: x, length: 1 });
              });
              return (
                <View key={y} style={{ flexDirection: 'row', height: MODULE }}>
                  {runs.map((run) => (
                    <View key={run.start} style={{ width: run.length * MODULE, height: MODULE, backgroundColor: run.dark ? '#000' : '#fff' }} />
                  ))}
                </View>
              );
            })}
          </View>
          <Text style={[styles.text, { textAlign: 'center' }]}>Escaneie para abrir a vitrine. Você pode salvar uma captura de tela para imprimir ou divulgar.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.card, padding: 14, gap: 10 },
  title: { fontSize: 17, fontWeight: '800', color: colors.text },
  text: { fontSize: 13, lineHeight: 19, color: colors.muted },
  url: { fontSize: 13, color: colors.primaryText },
  actions: { flexDirection: 'row', gap: 8 },
  qrSection: { alignItems: 'center', gap: 10 },
  qr: { padding: MODULE * 4, backgroundColor: '#ffffff', alignSelf: 'center' },
});
