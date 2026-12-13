import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, Empty, Loading } from '@/components/ui';
import { refreshSeedUnread, type SeedInboxRow, useAdmin } from '@/lib/admin';
import { timeAgo } from '@/lib/format';
import { photoUrl, supabase } from '@/lib/supabase';

/** Caixa de entrada das contas dos anúncios iniciais (só para o administrador). */
export default function SeedInbox() {
  const { unread } = useAdmin();
  const [rows, setRows] = useState<SeedInboxRow[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('admin_seed_inbox');
    if (err) return setError(err.message.includes('administradores') ? 'Esta tela é só para o administrador.' : err.message);
    setError('');
    setRows((data as SeedInboxRow[] | null) ?? []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      refreshSeedUnread({ silent: true });
      // Sem tempo real aqui: confere de novo a cada 15 s com a tela aberta
      const t = setInterval(load, 15_000);
      return () => clearInterval(t);
    }, [load]),
  );

  // A contagem geral mudou (chegou mensagem): recarrega a lista
  const [lastUnread, setLastUnread] = useState(unread);
  if (unread !== lastUnread) {
    setLastUnread(unread);
    load();
  }

  if (error) return <Empty>{error}</Empty>;
  if (!rows) return <Loading />;
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.conversation_id}
      ListHeaderComponent={
        <Text style={styles.intro}>
          Conversas de compradores com as contas dos anúncios iniciais. Você responde como o vendedor; o
          comprador vê a mensagem como se fosse dele.
        </Text>
      }
      ListEmptyComponent={<Empty>Ninguém chamou as contas iniciais ainda.</Empty>}
      renderItem={({ item }) => {
        const cover = photoUrl(item.listing_photo);
        return (
          <Pressable style={styles.row} onPress={() => router.push(`/admin/${item.conversation_id}`)}>
            {cover ? <Image source={{ uri: cover }} style={styles.thumb} /> : <View style={styles.thumb} />}
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.name, item.unread > 0 && styles.bold]} numberOfLines={1}>
                  {item.buyer_name || 'Comprador'}
                </Text>
                {!!item.open_order_status && (
                  <Text style={styles.order}>{item.open_order_status === 'pending' ? '🛒 Pedido' : '🔒 Reservado'}</Text>
                )}
              </View>
              <Text style={styles.sub} numberOfLines={1}>
                Para {item.seller_name}: {item.listing_title}
                {item.listing_status === 'sold' ? ' (vendido)' : item.listing_status === 'paused' ? ' (pausado)' : ''}
              </Text>
              {!!item.last_body && (
                <Text style={[styles.preview, item.unread > 0 && styles.previewUnread]} numberOfLines={1}>
                  {item.last_from_buyer ? '' : `${item.seller_name.split(' ')[0]}: `}
                  {item.last_body}
                </Text>
              )}
            </View>
            <View style={styles.right}>
              <Text style={[styles.sub, item.unread > 0 && styles.timeUnread]}>{timeAgo(item.last_at)}</Text>
              {item.unread > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{item.unread > 99 ? '99+' : item.unread}</Text>
                </View>
              )}
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  intro: { padding: 14, color: colors.muted, fontSize: 13, lineHeight: 18 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  thumb: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.border },
  name: { fontSize: 16, fontWeight: '600', color: colors.text, flexShrink: 1 },
  bold: { fontWeight: '800' },
  sub: { fontSize: 13, color: colors.muted },
  preview: { fontSize: 14, color: colors.muted, marginTop: 2 },
  previewUnread: { color: colors.text, fontWeight: '600' },
  order: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.tagText,
    backgroundColor: colors.tag,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    overflow: 'hidden',
  },
  timeUnread: { color: colors.primaryText, fontWeight: '700' },
  right: { alignItems: 'flex-end', gap: 6 },
  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
