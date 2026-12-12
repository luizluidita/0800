import { Image } from 'expo-image';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatPrice } from '@/lib/format';
import { photoUrl } from '@/lib/supabase';

import { Button, colors, PriceTag } from './ui';

type Props = {
  visible: boolean;
  verb: string; // Comprar, Pedir ou Contratar
  title: string;
  price: number;
  photo?: string;
  sellerName: string;
  busy: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
};

/** Confirmação do botão Comprar: deixa claro que o pagamento é na entrega, em mãos. */
export function BuySheet({ visible, verb, title, price, photo, sellerName, busy, error, onClose, onConfirm }: Props) {
  const insets = useSafeAreaInsets();
  const cover = photoUrl(photo);
  const steps = [
    `Você envia o pedido e ${sellerName} é avisado na hora.`,
    'Se aceitar, o anúncio fica Reservado para você.',
    'Vocês combinam no chat o local, o dia e o horário.',
    'Na entrega você confere, paga em mãos e os dois tocam em "Negócio concluído".',
  ];
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.card, { paddingBottom: insets.bottom + 16 }]}>
        <ScrollView contentContainerStyle={{ gap: 14 }}>
          <Text style={styles.h1}>{verb} este anúncio</Text>
          <View style={styles.item}>
            {cover ? (
              <Image source={{ uri: cover }} style={styles.photo} contentFit="cover" />
            ) : (
              <View style={[styles.photo, { alignItems: 'center', justifyContent: 'center' }]}>
                <Text>📷</Text>
              </View>
            )}
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.itemTitle} numberOfLines={2}>
                {title}
              </Text>
              <PriceTag size={16}>{formatPrice(price)}</PriceTag>
            </View>
          </View>

          <View style={styles.pay}>
            <Text style={styles.payTitle}>💵 Pagamento na entrega</Text>
            <Text style={styles.payText}>
              Você paga direto para {sellerName}, em mãos (Pix ou dinheiro), só quando receber. Nada é cobrado agora e o
              Tá Fechado não recebe o seu dinheiro.
            </Text>
          </View>

          <View style={{ gap: 10 }}>
            {steps.map((s, i) => (
              <View key={s} style={styles.step}>
                <View style={styles.num}>
                  <Text style={styles.numText}>{i + 1}</Text>
                </View>
                <Text style={styles.stepText}>{s}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.safety}>
            🛡️ Nunca pague antes de ver o produto. Encontre em lugar público e movimentado.
          </Text>

          {!!error && <Text style={styles.error}>{error}</Text>}
          <Button title={`🛒 Enviar pedido de compra`} onPress={onConfirm} loading={busy} />
          <Button title="Agora não" variant="outline" onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  card: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '92%',
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  h1: { fontSize: 20, fontWeight: '800', color: colors.text },
  item: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  photo: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: colors.border,
  },
  itemTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  pay: {
    backgroundColor: colors.okSoft,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  payTitle: { fontSize: 16, fontWeight: '800', color: colors.ok },
  payText: { fontSize: 14, color: colors.text, lineHeight: 20 },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  num: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.tag,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { color: colors.tagText, fontWeight: '900', fontSize: 13 },
  stepText: { flex: 1, fontSize: 14, color: colors.text, lineHeight: 20 },
  safety: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  error: { color: colors.danger, fontSize: 14 },
});
