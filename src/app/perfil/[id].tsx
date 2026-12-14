import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ListingCard } from '@/components/listing-card';
import { colors, Empty, Loading, SectionTitle } from '@/components/ui';
import { listProps, useViewMode } from '@/components/view-toggle';
import { getProfileSummary, ratingText, type ProfileSummary } from '@/lib/account';
import { timeAgo } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { LISTING_SUMMARY_FIELDS, type ListingSummary } from '@/lib/types';

type Review = {
  id: number;
  rating: number;
  comment: string | null;
  created_at: string;
  reviewer: { name: string } | null;
};

export default function Perfil() {
  const mode = useViewMode();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [profile, setProfile] = useState<{ name: string; city: string | null; created_at: string } | null>(null);
  const [summary, setSummary] = useState<ProfileSummary | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [items, setItems] = useState<ListingSummary[] | null>(null);

  useEffect(() => {
    supabase
      .from('profiles')
      .select('name,city,created_at')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setProfile(data));
    getProfileSummary(id).then(setSummary);
    supabase
      .from('reviews')
      .select('id,rating,comment,created_at,reviewer:profiles!reviews_reviewer_id_fkey(name)')
      .eq('reviewed_id', id)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setReviews((data as unknown as Review[]) ?? []));
    supabase
      .from('listings')
      .select(LISTING_SUMMARY_FIELDS)
      .eq('user_id', id)
      .eq('status', 'active')
      .gt('expires_at', new Date().toISOString())
      .order('bumped_at', { ascending: false })
      .then(({ data }) => setItems((data as ListingSummary[]) ?? []));
  }, [id]);

  if (!profile || !items) return <Loading />;
  const name = profile.name || 'Usuário do Tá Fechado';

  return (
    <FlatList
      {...listProps(mode)}
      data={items}
      keyExtractor={(i) => i.id}
      renderItem={({ item }) => <ListingCard item={item} mode={mode} />}
      contentContainerStyle={{ paddingBottom: 40 }}
      ListHeaderComponent={
        <View style={styles.header}>
          <Stack.Screen options={{ title: name }} />
          <View style={styles.top}>
            <Avatar name={name} size={72} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.name}>{name}</Text>
              {!!summary && <Text style={styles.muted}>{ratingText(summary)}</Text>}
              <Text style={styles.muted}>
                {profile.city ? `📍 ${profile.city} · ` : ''}No Tá Fechado desde{' '}
                {new Date(profile.created_at).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
              </Text>
            </View>
          </View>

          <SectionTitle>AVALIAÇÕES</SectionTitle>
          {reviews.length === 0 ? (
            <Text style={styles.muted}>
              Ainda sem avaliações. Elas aparecem depois que um anúncio é marcado como vendido e quem conversou no chat avalia.
            </Text>
          ) : (
            reviews.map((r) => (
              <View key={r.id} style={styles.review}>
                <Text style={{ color: '#F5A524', fontSize: 16 }}>
                  {'★'.repeat(r.rating)}
                  <Text style={{ color: colors.border }}>{'★'.repeat(5 - r.rating)}</Text>
                </Text>
                {!!r.comment && <Text style={styles.reviewText}>{r.comment}</Text>}
                <Text style={styles.small}>
                  {r.reviewer?.name || 'Alguém'} · {timeAgo(r.created_at)}
                </Text>
              </View>
            ))
          )}

          <SectionTitle>ANÚNCIOS NO AR ({items.length})</SectionTitle>
        </View>
      }
      ListEmptyComponent={<Empty>Nenhum anúncio no ar agora.</Empty>}
    />
  );
}

const styles = StyleSheet.create({
  header: { padding: 16, gap: 10 },
  top: { flexDirection: 'row', gap: 14, alignItems: 'center', marginBottom: 6 },
  name: { fontSize: 21, fontWeight: '800', color: colors.text },
  muted: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  review: { padding: 12, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, gap: 4 },
  reviewText: { color: colors.text, fontSize: 15 },
  small: { color: colors.muted, fontSize: 12 },
});
