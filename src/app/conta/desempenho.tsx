import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, Empty, Loading, SectionTitle } from '@/components/ui';
import { getMyStats, type ListingStats } from '@/lib/account';
import { useUserId } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { isExpired, LISTING_SUMMARY_FIELDS, type ListingSummary } from '@/lib/types';

type Row = ListingSummary & ListingStats;

export default function Desempenho() {
  const userId = useUserId();
  const [rows, setRows] = useState<Row[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      Promise.all([supabase.from('listings').select(LISTING_SUMMARY_FIELDS).eq('user_id', userId), getMyStats()]).then(
        ([{ data }, s]) => {
          const list = ((data as ListingSummary[]) ?? []).map((l) => ({
            ...l,
            ...(s[l.id] ?? { views: 0, favorites: 0, contacts: 0 }),
          }));
          list.sort((a, b) => b.views - a.views);
          setRows(list);
        },
      );
    }, [userId]),
  );

  if (!rows) return <Loading />;

  const total = rows.reduce(
    (t, r) => ({ views: t.views + r.views, favorites: t.favorites + r.favorites, contacts: t.contacts + r.contacts }),
    { views: 0, favorites: 0, contacts: 0 },
  );
  const active = rows.filter((r) => r.status === 'active' && !isExpired(r)).length;
  const sold = rows.filter((r) => r.status === 'sold').length;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.grid}>
        <Stat label="Visitas" value={total.views} />
        <Stat label="Contatos no chat" value={total.contacts} />
        <Stat label="Favoritaram" value={total.favorites} />
        <Stat label="No ar · encerrados" value={`${active} · ${sold}`} />
      </View>
      <Text style={styles.hint}>Contamos desde que cada anúncio foi publicado. Visitas suas não contam.</Text>

      <SectionTitle>POR ANÚNCIO</SectionTitle>
      {rows.length === 0 ? (
        <Empty>Publique um anúncio para ver os números aqui.</Empty>
      ) : (
        <View style={styles.table}>
          {rows.map((r, i) => (
            <Pressable
              key={r.id}
              onPress={() => router.push(`/anuncio/${r.id}`)}
              style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {r.title}
              </Text>
              <Text style={styles.rowStats}>
                👁 {r.views}   💬 {r.contacts}   ❤️ {r.favorites}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  statValue: { fontSize: 26, fontWeight: '900', color: colors.text },
  statLabel: { fontSize: 13, fontWeight: '600', color: colors.muted },
  hint: { color: colors.muted, fontSize: 13 },
  table: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { padding: 14, gap: 4 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  rowStats: { fontSize: 14, color: colors.muted },
});
