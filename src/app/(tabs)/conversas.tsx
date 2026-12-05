import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, Empty, Loading } from '@/components/ui';
import { useUserId } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import { photoUrl, supabase } from '@/lib/supabase';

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

  useFocusEffect(
    useCallback(() => {
      supabase
        .from('conversations')
        .select(
          'id,last_message_at,buyer_id,listing:listings(title,photos),' +
            'buyer:profiles!conversations_buyer_id_fkey(name),seller:profiles!conversations_seller_id_fkey(name)',
        )
        .order('last_message_at', { ascending: false })
        .then(({ data }) => setRows((data as unknown as Row[]) ?? []));
    }, []),
  );

  if (!rows) return <Loading />;
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.id}
      ListEmptyComponent={<Empty>Suas conversas com compradores e vendedores aparecem aqui.</Empty>}
      renderItem={({ item }) => {
        const iAmBuyer = item.buyer_id === userId;
        const other = (iAmBuyer ? item.seller?.name : item.buyer?.name) || 'Usuário';
        const cover = photoUrl(item.listing?.photos[0]);
        return (
          <Pressable style={styles.row} onPress={() => router.push(`/chat/${item.id}`)}>
            {cover ? <Image source={{ uri: cover }} style={styles.thumb} /> : <View style={styles.thumb} />}
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{other}</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {iAmBuyer ? 'Comprando: ' : 'Vendendo: '}
                {item.listing?.title ?? 'anúncio indisponível'}
              </Text>
            </View>
            <Text style={styles.sub}>{timeAgo(item.last_message_at)}</Text>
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
  thumb: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.border },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 13, color: colors.muted },
});
