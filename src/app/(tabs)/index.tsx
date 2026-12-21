import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { CategoriesSheet } from '@/components/categories-sheet';
import { HomeBanners } from '@/components/home-banners';
import { ListingCard } from '@/components/listing-card';
import { Chip, colors, Empty, Loading } from '@/components/ui';
import { listProps, useViewMode, ViewToggle } from '@/components/view-toggle';
import { useUserId } from '@/lib/auth';
import { GROUPS, groupIds, type GroupKey } from '@/lib/category-groups';
import { parsePrice } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { LISTING_SUMMARY_FIELDS, LISTING_TYPES, type Category, type ListingSummary, type ListingType } from '@/lib/types';

type Sort = 'recent' | 'cheap' | 'expensive';

const SORTS: { key: Sort; label: string }[] = [
  { key: 'recent', label: 'Mais recentes' },
  { key: 'cheap', label: 'Menor preço' },
  { key: 'expensive', label: 'Maior preço' },
];

type Params = { q?: string; cat?: string; cidade?: string; min?: string; max?: string; tipo?: string };

export default function Inicio() {
  const mode = useViewMode();
  const userId = useUserId();
  const params = useLocalSearchParams<Params>();
  const [saved, setSaved] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<ListingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [group, setGroup] = useState<GroupKey | null>(null);
  const [sheet, setSheet] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [city, setCity] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [listingType, setListingType] = useState<ListingType | null>(null);
  const canFilterPrice = listingType === null || listingType === 'sale';

  // Veio de uma busca salva: aplica os filtros dela
  useEffect(() => {
    if (params.q === undefined && params.cat === undefined) return;
    setText(params.q ?? '');
    setQuery(params.q ?? '');
    setCategoryId(params.cat ? Number(params.cat) : null);
    setGroup(null);
    const savedType = LISTING_TYPES.find((t) => t.value === params.tipo)?.value ?? null;
    setListingType(savedType);
    setSort('recent');
    setCity(params.cidade ?? '');
    setMinPrice(params.min ?? '');
    setMaxPrice(params.max ?? '');
    if (params.cidade || params.min || params.max) setShowFilters(true);
  }, [params.q, params.cat, params.cidade, params.min, params.max, params.tipo]);

  async function saveSearch() {
    if (!userId) return;
    const { error } = await supabase.from('saved_searches').insert({
      query: query.trim(),
      category_id: categoryId,
      listing_type: listingType ?? (sort !== 'recent' ? 'sale' : null),
      city: city.trim() || null,
      min_price: canFilterPrice ? parsePrice(minPrice) : null,
      max_price: canFilterPrice ? parsePrice(maxPrice) : null,
    });
    setSaved(error ? `Não deu para salvar: ${error.message}` : 'Busca salva! Veja em Conta › Buscas salvas.');
    setTimeout(() => setSaved(''), 4000);
  }

  useEffect(() => {
    supabase
      .from('categories')
      .select('id,name,slug,icon')
      .order('sort')
      .then(({ data }) => setCategories(data ?? []));
  }, []);

  const load = useCallback(async () => {
    setError('');
    const now = new Date().toISOString();
    const term = query.replace(/[,()%*]/g, ' ').trim();
    const min = canFilterPrice ? parsePrice(minPrice) : null;
    const max = canFilterPrice ? parsePrice(maxPrice) : null;

    // Mesmos filtros para a lista normal e para os destaques
    const base = () => {
      let q = supabase.from('listings').select(LISTING_SUMMARY_FIELDS).eq('status', 'active').gt('expires_at', now);
      // Busca simples por palavra no título ou descrição
      if (term) q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
      if (categoryId) q = q.eq('category_id', categoryId);
      else if (group) q = q.in('category_id', groupIds(group, categories));
      if (city.trim()) q = q.ilike('city', `%${city.trim()}%`);
      if (listingType) q = q.eq('listing_type', listingType);
      else if (min !== null || max !== null || sort !== 'recent') q = q.eq('listing_type', 'sale');
      if (min !== null) q = q.gte('price', min);
      if (max !== null) q = q.lte('price', max);
      return q;
    };

    const normal =
      sort === 'recent'
        ? base().order('bumped_at', { ascending: false })
        : base().order('price', { ascending: sort === 'cheap' });

    // Destaque pago fica sempre no topo (no início e nas buscas), enquanto estiver valendo
    const [res, feat] = await Promise.all([
      normal.limit(60),
      sort === 'recent'
        ? base().gt('featured_until', now).order('bumped_at', { ascending: false }).limit(10)
        : Promise.resolve({ data: [] as ListingSummary[], error: null }),
    ]);
    if (res.error) setError(res.error.message);
    const top = (feat.data as ListingSummary[] | null) ?? [];
    const topIds = new Set(top.map((l) => l.id));
    const rest = ((res.data as ListingSummary[] | null) ?? []).filter((l) => !topIds.has(l.id));
    setItems([...top, ...rest]);
    setLoading(false);
  }, [query, categoryId, group, categories, city, minPrice, maxPrice, sort, listingType, canFilterPrice]);

  // Recarrega ao voltar para a aba (ex.: depois de publicar um anúncio)
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const selectedCat = categoryId !== null ? categories.find((c) => c.id === categoryId) : undefined;
  const filtering = sort !== 'recent' || listingType !== null || !!query.trim() || categoryId !== null || group !== null || !!city.trim() || !!minPrice || !!maxPrice;

  function clearFilters() {
    setText('');
    setQuery('');
    setCategoryId(null);
    setGroup(null);
    setCity('');
    setMinPrice('');
    setMaxPrice('');
    setListingType(null);
    setSort('recent');
  }

  function pickListingType(type: ListingType | null) {
    setListingType(type);
    if (type && type !== 'sale') {
      setMinPrice('');
      setMaxPrice('');
      setSort('recent');
    }
  }

  function pickGroup(key: GroupKey | null) {
    setCategoryId(null);
    setGroup(key);
  }

  function pickCategory(id: number | null) {
    setGroup(null);
    setCategoryId(id);
    setSheet(false);
  }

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
        {!!text && (
          <Pressable
            style={styles.clearBtn}
            accessibilityLabel="Limpar busca"
            hitSlop={8}
            onPress={() => {
              setText('');
              setQuery('');
            }}>
            <Text style={{ color: colors.muted, fontSize: 16, fontWeight: '800' }}>✕</Text>
          </Pressable>
        )}
        <Pressable style={styles.filterBtn} onPress={() => setShowFilters((v) => !v)}>
          <Text style={{ fontSize: 18 }}>⚙️</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cats}>
        <Chip label="Tudo" selected={categoryId === null && group === null} onPress={() => pickGroup(null)} />
        {selectedCat && <Chip label={`${selectedCat.icon} ${selectedCat.name}  ✕`} selected onPress={() => pickCategory(null)} />}
        {GROUPS.map((g) => (
          <Chip key={g.key} label={g.label} selected={categoryId === null && group === g.key} onPress={() => pickGroup(group === g.key ? null : g.key)} />
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cats}>
        <Chip label="Todos os tipos" selected={listingType === null} onPress={() => pickListingType(null)} />
        {LISTING_TYPES.map((t) => (
          <Chip key={t.value} label={t.filterLabel} selected={listingType === t.value} onPress={() => pickListingType(t.value)} />
        ))}
      </ScrollView>

      {!filtering && (
        <>
          <HomeBanners />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shortcuts}>
            <Pressable
              onPress={() => setSheet(true)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.shortcut, pressed && { opacity: 0.7 }]}>
              <View style={styles.shapes}>
                <View style={[styles.shape, { backgroundColor: colors.chip, borderRadius: 4 }]} />
                <View style={[styles.shape, { backgroundColor: colors.primary, borderRadius: 9 }]} />
                <View style={[styles.shape, { backgroundColor: colors.tag, borderRadius: 3, transform: [{ rotate: '45deg' }, { scale: 0.85 }] }]} />
                <View style={[styles.shape, { backgroundColor: colors.chip, borderRadius: 4 }]} />
              </View>
              <Text style={styles.shortcutText}>Categorias</Text>
            </Pressable>
          </ScrollView>
        </>
      )}


      {showFilters && (
        <View style={styles.filters}>
          <TextInput style={styles.small} placeholderTextColor={colors.muted} placeholder="Cidade" value={city} onChangeText={setCity} />
          {canFilterPrice && <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[styles.small, { flex: 1 }]}
              placeholderTextColor={colors.muted}
              placeholder="Preço mín."
              keyboardType="numeric"
              value={minPrice}
              onChangeText={setMinPrice}
            />
            <TextInput
              style={[styles.small, { flex: 1 }]}
              placeholderTextColor={colors.muted}
              placeholder="Preço máx."
              keyboardType="numeric"
              value={maxPrice}
              onChangeText={setMaxPrice}
            />
          </View>}
          {canFilterPrice && listingType === null && <Text style={styles.filterHint}>Filtros e ordenação por preço se aplicam somente às vendas.</Text>}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {SORTS.filter((s) => canFilterPrice || s.key === 'recent').map((s) => (
              <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
            ))}
          </View>
        </View>
      )}
      {(sort !== 'recent' || listingType !== null || !!query.trim() || categoryId !== null || !!city.trim() || !!minPrice || !!maxPrice) && (
        <View style={styles.saveRow}>
          <Pressable onPress={saveSearch} style={styles.saveBtn}>
            <Text style={styles.saveText}>🔔 Salvar busca</Text>
          </Pressable>
          {!!saved && <Text style={{ color: colors.muted, flex: 1, fontSize: 13 }}>{saved}</Text>}
        </View>
      )}
      {!!error && <Text style={{ color: colors.danger, paddingHorizontal: 16 }}>Erro: {error}</Text>}
      {items.length > 0 && <ViewToggle count={filtering ? items.length : undefined} />}
    </View>
  );

  if (loading) return <Loading />;

  return (
    <>
    <FlatList
      {...listProps(mode)}
      data={items}
      keyExtractor={(i) => i.id}
      renderItem={({ item }) => <ListingCard item={item} mode={mode} />}
      ListHeaderComponent={header}
      ListEmptyComponent={
        filtering ? (
          <View style={{ gap: 12, alignItems: 'center' }}>
            <Empty>
              {query.trim() ? `Nada encontrado para "${query.trim()}".` : 'Nenhum anúncio com esses filtros.'} Tente outra
              palavra ou tire algum filtro.
            </Empty>
            <Pressable onPress={clearFilters} style={styles.saveBtn}>
              <Text style={styles.saveText}>Limpar busca e filtros</Text>
            </Pressable>
          </View>
        ) : (
          <Empty>Nenhum anúncio por aqui ainda. Que tal publicar o primeiro?</Empty>
        )
      }
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: 12, paddingBottom: 24 }}
    />
    <CategoriesSheet
      visible={sheet}
      categories={categories}
      selectedId={categoryId}
      onPick={pickCategory}
      onClose={() => setSheet(false)}
    />
    </>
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
    paddingLeft: 16,
    paddingRight: 36,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  clearBtn: { position: 'absolute', right: 68, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 6 },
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
  shortcuts: { gap: 10, paddingHorizontal: 16 },
  shortcut: {
    width: 104,
    height: 96,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shapes: { width: 40, height: 40, flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  shape: { width: 18, height: 18 },
  shortcutText: { color: colors.text, fontWeight: '700', fontSize: 14 },
  saveRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  saveBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
  },
  saveText: { color: colors.primaryText, fontWeight: '700', fontSize: 14 },
  filterHint: { color: colors.muted, fontSize: 12 },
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
