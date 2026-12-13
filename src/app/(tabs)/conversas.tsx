import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, Empty, Loading } from '@/components/ui';
import { useAdmin } from '@/lib/admin';
import { useUserId } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import { OPEN_STATUSES, ORDER_LABEL, type OrderStatus } from '@/lib/orders';
import { photoUrl, supabase } from '@/lib/supabase';
import { refreshUnread, useUnread } from '@/lib/unread';

type Row = {
  id: string;
  last_message_at: string;
  buyer_id: string;
  listing: { title: string; photos: string[] } | null;
  buyer: { name: string } | null;
  seller: { name: string } | null;
};

export default function Conversas() {
  const userId = useUserId();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [last, setLast] = useState<Record<string, { body: string; mine: boolean }>>({});
  // Conversas com pedido de compra em andamento: etiqueta "Pedido" ou "Reservado"
  const [orders, setOrders] = useState<Record<string, OrderStatus>>({});

  const { byConversation, total } = useUnread();
  const admin = useAdmin();
  const focused = useRef(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('conversations')
      .select(
        'id,last_message_at,buyer_id,listing:listings(title,photos),' +
          'buyer:profiles!conversations_buyer_id_fkey(name),seller:profiles!conversations_seller_id_fkey(name)',
      )
      .order('last_message_at', { ascending: false });
    const list = (data as unknown as Row[]) ?? [];
    setRows(list);
    if (!list.length) return;

    supabase
      .from('orders')
      .select('conversation_id,status')
      .in('status', OPEN_STATUSES)
      .then(({ data: open }) => {
        const map: Record<string, OrderStatus> = {};
        for (const o of (open as { conversation_id: string; status: OrderStatus }[] | null) ?? []) map[o.conversation_id] = o.status;
        setOrders(map);
      });

    // Última mensagem de cada conversa, para mostrar um trecho na lista (como no WhatsApp)
    const { data: msgs } = await supabase
      .from('messages')
      .select('conversation_id,body,sender_id')
      .in(
        'conversation_id',
        list.slice(0, 100).map((r) => r.id),
      )
      .order('created_at', { ascending: false })
      .limit(1000);
    const map: Record<string, { body: string; mine: boolean }> = {};
    for (const m of msgs ?? []) {
      if (!map[m.conversation_id]) map[m.conversation_id] = { body: m.body, mine: m.sender_id === userId };
    }
    setLast(map);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      load();
      refreshUnread();
      return () => {
        focused.current = false;
      };
    }, [load]),
  );

  // Chegou mensagem com a lista aberta: reordena (conversa mais recente em cima)
  useEffect(() => {
    if (focused.current) load();
  }, [total, load]);

  if (!rows) return <Loading />;
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.id}
      ListHeaderComponent={
        admin.isAdmin ? (
          // Só o administrador vê: conversas das contas dos anúncios iniciais
          <Pressable style={[styles.row, styles.adminRow]} onPress={() => router.push('/admin')}>
            <Text style={{ fontSize: 26 }}>📥</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, admin.unread > 0 && styles.bold]}>Contas iniciais</Text>
              <Text style={styles.sub}>Responder como os vendedores dos anúncios iniciais</Text>
            </View>
            {admin.unread > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{admin.unread > 99 ? '99+' : admin.unread}</Text>
              </View>
            )}
            <Text style={{ color: colors.muted, fontSize: 18 }}>›</Text>
          </Pressable>
        ) : undefined
      }
      ListEmptyComponent={<Empty>Suas conversas com compradores e vendedores aparecem aqui.</Empty>}
      renderItem={({ item }) => {
        const iAmBuyer = item.buyer_id === userId;
        const other = (iAmBuyer ? item.seller?.name : item.buyer?.name) || 'Usuário';
        const cover = photoUrl(item.listing?.photos[0]);
        const unread = byConversation[item.id] ?? 0;
        return (
          <Pressable style={styles.row} onPress={() => router.push(`/chat/${item.id}`)}>
            {cover ? <Image source={{ uri: cover }} style={styles.thumb} /> : <View style={styles.thumb} />}
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.name, unread > 0 && styles.bold]} numberOfLines={1}>
                  {other}
                </Text>
                {!!orders[item.id] && (
                  <Text style={styles.order}>{orders[item.id] === 'pending' ? '🛒 Pedido' : `🔒 ${ORDER_LABEL.accepted}`}</Text>
                )}
              </View>
              <Text style={styles.sub} numberOfLines={1}>
                {iAmBuyer ? 'Comprando: ' : 'Vendendo: '}
                {item.listing?.title ?? 'anúncio indisponível'}
              </Text>
              {!!last[item.id] && (
                <Text style={[styles.preview, unread > 0 && styles.subUnread]} numberOfLines={1}>
                  {last[item.id].mine ? 'Você: ' : ''}
                  {last[item.id].body}
                </Text>
              )}
            </View>
            <View style={styles.right}>
              <Text style={[styles.sub, unread > 0 && styles.timeUnread]}>{timeAgo(item.last_message_at)}</Text>
              {unread > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  adminRow: { backgroundColor: colors.primarySoft },
  thumb: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.border },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 13, color: colors.muted },
  preview: { fontSize: 14, color: colors.muted, marginTop: 2 },
  bold: { fontWeight: '800' },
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
  subUnread: { color: colors.text, fontWeight: '600' },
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
