import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, Empty, Loading, PriceTag } from '@/components/ui';
import { useUserId } from '@/lib/auth';
import { formatPrice, timeAgo } from '@/lib/format';
import { meetingText, OFFER_ORDER_FIELDS, ORDER_FIELDS, ORDER_LABEL, proposer, type Order } from '@/lib/orders';
import { photoUrl, supabase } from '@/lib/supabase';

type Aba = 'compras' | 'vendas';
type Row = Order & {
  listing: { title: string; photos: string[] } | null;
  buyer: { name: string } | null;
  seller: { name: string } | null;
};

const TABS: { key: Aba; label: string }[] = [
  { key: 'compras', label: 'Minhas compras' },
  { key: 'vendas', label: 'Recebidos' },
];

/** Pedidos de compra: os que fiz (compras) e os que recebi nos meus anúncios (vendas). */
export default function Pedidos() {
  const userId = useUserId();
  const params = useLocalSearchParams<{ aba?: Aba }>();
  const [tab, setTab] = useState<Aba>(params.aba === 'vendas' ? 'vendas' : 'compras');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!userId) return;
    const query = (fields: string) => supabase.from('orders').select(
      `${fields},listing:listings(title,photos),` +
        'buyer:profiles!orders_buyer_id_fkey(name),seller:profiles!orders_seller_id_fkey(name)',
    ).order('updated_at', { ascending: false }).limit(200);
    let result = await query(OFFER_ORDER_FIELDS);
    if (result.error) result = await query(ORDER_FIELDS);
    setError(result.error ? 'Não deu para carregar os pedidos agora.' : '');
    setRows((result.data as unknown as Row[]) ?? []);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!rows) return <Loading />;
  const mine = rows.filter((r) => (tab === 'compras' ? r.buyer_id === userId : r.seller_id === userId));
  const waiting = (r: Row) => r.status === 'pending' && proposer(r) !== userId;
  const pendingSales = rows.filter((r) => r.seller_id === userId && waiting(r)).length;
  const pendingPurchases = rows.filter((r) => r.buyer_id === userId && waiting(r)).length;

  return (
    <FlatList
      data={mine}
      keyExtractor={(r) => r.id}
      contentContainerStyle={styles.container}
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 12 }}>
          <View style={styles.tabs} accessibilityRole="tablist">
            {TABS.map((t) => {
              const on = t.key === tab;
              return (
                <Pressable
                  key={t.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => setTab(t.key)}
                  style={[styles.tab, on && styles.tabOn]}>
                  <Text style={[styles.tabText, on && { color: colors.text, fontWeight: '800' }]}>
                    {t.label}
                    {(() => {
                      const n = t.key === 'vendas' ? pendingSales : pendingPurchases;
                      return n > 0 ? ` · ${n} a responder` : '';
                    })()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>
            💵 O pagamento é sempre na entrega, em mãos. Toque num pedido para abrir o chat.
          </Text>
          {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
        </View>
      }
      renderItem={({ item }) => {
        const other = (tab === 'compras' ? item.seller?.name : item.buyer?.name) || 'Usuário do Tá Fechado';
        const cover = photoUrl(item.listing?.photos[0]);
        const meet = item.status === 'accepted' || item.status === 'pending' ? meetingText(item) : '';
        const open = item.status === 'pending' || item.status === 'accepted';
        return (
          <Pressable
            style={({ pressed }) => [styles.card, !open && { opacity: 0.75 }, pressed && { opacity: 0.6 }]}
            onPress={() => router.push(`/chat/${item.conversation_id}`)}>
            {cover ? (
              <Image source={{ uri: cover }} style={styles.photo} contentFit="cover" />
            ) : (
              <View style={styles.photo} />
            )}
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.status, statusStyle(item.status)]}>
                  {item.status === 'pending' ? (waiting(item) ? 'Responder' : 'Aguardando resposta') : ORDER_LABEL[item.status]}
                </Text>
                <Text style={styles.meta}>{timeAgo(item.updated_at)}</Text>
              </View>
              <Text style={styles.title} numberOfLines={1}>
                {item.listing?.title ?? 'Anúncio removido'}
              </Text>
              <PriceTag size={13}>{formatPrice(item.price)}</PriceTag>
              <Text style={styles.meta} numberOfLines={1}>
                {tab === 'compras' ? 'Vendedor: ' : 'Comprador: '}
                {other}
              </Text>
              {!!meet && (
                <Text style={styles.meet} numberOfLines={2}>
                  📍 {meet}
                </Text>
              )}
            </View>
            <Text style={{ color: colors.muted, fontSize: 18 }}>›</Text>
          </Pressable>
        );
      }}
      ListEmptyComponent={
        <Empty>
          {tab === 'compras'
            ? 'Você ainda não fez pedidos. Toque em "Comprar" num anúncio para pedir.'
            : 'Quando alguém tocar em "Comprar" num anúncio seu, o pedido aparece aqui.'}
        </Empty>
      }
    />
  );
}

function statusStyle(s: Order['status']) {
  if (s === 'pending') return { backgroundColor: colors.tag, color: colors.tagText };
  if (s === 'accepted') return { backgroundColor: colors.primary, color: '#FFFFFF' };
  if (s === 'done') return { backgroundColor: colors.okSoft, color: colors.ok };
  return { backgroundColor: colors.chip, color: colors.muted };
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 40 },
  tabs: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.chip,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tabOn: { backgroundColor: colors.card },
  tabText: {
    color: colors.muted,
    fontWeight: '700',
    fontSize: 13,
    textAlign: 'center',
  },
  hint: { color: colors.muted, fontSize: 13 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  photo: {
    width: 72,
    height: 72,
    borderRadius: 10,
    backgroundColor: colors.border,
  },
  status: {
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12, color: colors.muted },
  meet: { fontSize: 13, fontWeight: '700', color: colors.text },
});
