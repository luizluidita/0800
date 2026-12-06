import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { MyListingCard } from '@/components/my-listing-card';
import { Button, colors, Loading, Notice, PriceTag } from '@/components/ui';
import { getMyStats, type ListingStats } from '@/lib/account';
import { useUserId } from '@/lib/auth';
import { formatPrice } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { BUMP_PRICE, FEATURE_PLANS, isExpired, isFeatured, LISTING_SUMMARY_FIELDS, type ListingSummary } from '@/lib/types';

export default function MeusDestaques() {
  const userId = useUserId();
  const [items, setItems] = useState<ListingSummary[] | null>(null);
  const [stats, setStats] = useState<Record<string, ListingStats>>({});

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      Promise.all([
        supabase.from('listings').select(LISTING_SUMMARY_FIELDS).eq('user_id', userId).eq('status', 'active'),
        getMyStats(),
      ]).then(([{ data }, s]) => {
        setItems(((data as ListingSummary[]) ?? []).filter((l) => !isExpired(l)));
        setStats(s);
      });
    }, [userId]),
  );

  if (!items) return <Loading />;
  const featured = items.filter(isFeatured);
  const others = items.filter((l) => !isFeatured(l));

  return (
    <FlatList
      data={others}
      keyExtractor={(i) => i.id}
      contentContainerStyle={styles.container}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 12 }}>
          <Text style={styles.h2}>Destaques ativos</Text>
          {featured.length ? (
            featured.map((l) => (
              <MyListingCard key={l.id} item={l} bucket="publicados" stats={stats[l.id]} onAction={() => {}} hideMenu />
            ))
          ) : (
            <Notice>Nenhum destaque ativo. Escolha um anúncio abaixo para aparecer no início e no topo das buscas.</Notice>
          )}

          <Text style={styles.h2}>Preços</Text>
          <View style={styles.prices}>
            {FEATURE_PLANS.map((p) => (
              <View key={p.days} style={styles.priceRow}>
                <Text style={styles.priceLabel}>Destaque {p.days} dias</Text>
                <PriceTag style={{ alignSelf: 'center' }}>{formatPrice(p.price)}</PriceTag>
              </View>
            ))}
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Subir para o topo</Text>
              <PriceTag style={{ alignSelf: 'center' }}>{formatPrice(BUMP_PRICE)}</PriceTag>
            </View>
          </View>

          <Text style={styles.h2}>Escolha um anúncio</Text>
        </View>
      }
      renderItem={({ item }) => (
        <MyListingCard item={item} bucket="publicados" stats={stats[item.id]} onAction={() => {}} hideMenu />
      )}
      ListEmptyComponent={
        <View style={{ gap: 12 }}>
          <Text style={{ color: colors.muted }}>Você não tem anúncios no ar para destacar.</Text>
          <Button title="Anunciar grátis" onPress={() => router.push('/anunciar')} />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 40 },
  h2: { fontSize: 17, fontWeight: '800', color: colors.text, marginTop: 4 },
  prices: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 6 },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10 },
  priceLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
});
