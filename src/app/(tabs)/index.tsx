import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ListingCard } from '@/components/listing-card';
import { Chip, colors, Empty, Loading } from '@/components/ui';
import { parsePrice } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { LISTING_SUMMARY_FIELDS, type Category, type ListingSummary } from '@/lib/types';

type Sort = 'recent' | 'cheap' | 'expensive';

const SORTS: { key: Sort; label: string }[] = [
  { key: 'recent', label: 'Mais recentes' },
  { key: 'cheap', label: 'Menor preço' },
  { key: 'expensive', label: 'Maior preço' },
];

export default function Inicio() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<ListingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [city, setCity] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState<Sort>('recent');

  useEffect(() => {
    supabase
      .from('categories')
      .select('id,name,slug,icon')
      .order('sort')
      .then(({ data }) => setCategories(data ?? []));
  }, []);

  const load = useCallback(async () => {
    setError('');
    let q = supabase.from('listings').select(LISTING_SUMMARY_FIELDS).eq('status', 'active');

    // Busca simples por palavra no título ou descrição
    const term = query.replace(/[,()%*]/g, ' ').trim();
    if (term) q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
    if (categoryId) q = q.eq('category_id', categoryId);
    if (city.trim()) q = q.ilike('city', `%${city.trim()}%`);
    const min = parsePrice(minPrice);
    const max = parsePrice(maxPrice);
    if (min !== null) q = q.gte('price', min);
    if (max !== null) q = q.lte('price', max);

    q =
      sort === 'recent'
        ? q.order('created_at', { ascending: false })
        : q.order('price', { ascending: sort === 'cheap' });

    const { data, error } = await q.limit(60);
    if (error) setError(error.message);
    setItems((data as ListingSummary[]) ?? []);
    setLoading(false);
  }, [query, categoryId, city, minPrice, maxPrice, sort]);

  // Recarrega ao voltar para a aba (ex.: depois de publicar um anúncio)
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const header = (
    <View style={{ gap: 12, paddingBottom: 12 }}>
      <View style={styles.searchRow}>
        <TextInput
          style={styles.search}
          placeholder="Buscar: bicicleta, iPhone, sofá..."
          placeholderTextColor={colors.muted}
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => setQuery(text)}
          returnKeyType="search"
        />
        <Pressable style={styles.filterBtn} onPress={() => setShowFilters((v) => !v)}>
          <Text style={{ fontSize: 18 }}>⚙️</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cats}>
        <Chip label="Todas" selected={categoryId === null} onPress={() => setCategoryId(null)} />
        {categories.map((c) => (
          <Chip
            key={c.id}
            label={`${c.icon} ${c.name}`}
            selected={categoryId === c.id}
            onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
          />
        ))}
      </ScrollView>

      {showFilters && (
        <View style={styles.filters}>
          <TextInput style={styles.small} placeholder="Cidade" value={city} onChangeText={setCity} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[styles.small, { flex: 1 }]}
              placeholder="Preço mín."
              keyboardType="numeric"
              value={minPrice}
              onChangeText={setMinPrice}
            />
            <TextInput
              style={[styles.small, { flex: 1 }]}
              placeholder="Preço máx."
              keyboardType="numeric"
              value={maxPrice}
              onChangeText={setMaxPrice}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {SORTS.map((s) => (
              <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
            ))}
          </View>
        </View>
      )}
      {!!error && <Text style={{ color: colors.danger, paddingHorizontal: 16 }}>Erro: {error}</Text>}
    </View>
  );

  if (loading) return <Loading />;

  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.id}
      renderItem={({ item }) => <ListingCard item={item} />}
      ListHeaderComponent={header}
      ListEmptyComponent={<Empty>Nenhum anúncio encontrado. Que tal publicar o primeiro?</Empty>}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: 12, paddingBottom: 24 }}
    />
  );
}

const styles = StyleSheet.create({
  searchRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  search: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  filterBtn: {
    width: 44,
    borderRadius: 22,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cats: { gap: 8, paddingHorizontal: 16 },
  filters: { gap: 8, marginHorizontal: 16, padding: 12, backgroundColor: colors.card, borderRadius: 12 },
  small: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    color: colors.text,
  },
});
