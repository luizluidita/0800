import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';

import { ListingCard } from '@/components/listing-card';
import { Empty, Loading } from '@/components/ui';
import { listProps, useViewMode, ViewToggle } from '@/components/view-toggle';
import { supabase } from '@/lib/supabase';
import { LISTING_SUMMARY_FIELDS, type ListingSummary } from '@/lib/types';

export default function Favoritos() {
  const mode = useViewMode();
  const [items, setItems] = useState<ListingSummary[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      supabase
        .from('favorites')
        .select(`listing:listings(${LISTING_SUMMARY_FIELDS})`)
        .order('created_at', { ascending: false })
        .then(({ data }) => {
          const list = (data ?? [])
            .map((f) => f.listing as unknown as ListingSummary | null)
            .filter((l): l is ListingSummary => !!l);
          setItems(list);
        });
    }, []),
  );

  if (!items) return <Loading />;
  return (
    <FlatList
      {...listProps(mode)}
      data={items}
      keyExtractor={(i) => i.id}
      renderItem={({ item }) => <ListingCard item={item} mode={mode} />}
      ListHeaderComponent={items.length > 0 ? <View style={{ paddingBottom: 12 }}><ViewToggle count={items.length} label="favorito" /></View> : undefined}
      ListEmptyComponent={<Empty>Toque no ❤️ de um anúncio para guardar aqui.</Empty>}
      contentContainerStyle={{ paddingTop: 12 }}
    />
  );
}
