import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ListingCard } from '@/components/listing-card';
import { StorefrontShare } from '@/components/storefront-share';
import { Button, colors, Empty, Loading, SectionTitle } from '@/components/ui';
import { listProps, useViewMode } from '@/components/view-toggle';
import { getProfileSummary, ratingText, type ProfileSummary } from '@/lib/account';
import { timeAgo } from '@/lib/format';
import { storefrontUrl } from '@/lib/storefront-qr';
import { supabase } from '@/lib/supabase';
import { LISTING_SUMMARY_FIELDS, type ListingSummary } from '@/lib/types';

type Review = {
  id: number;
  rating: number;
  comment: string | null;
  created_at: string;
  reviewer: { name: string } | null;
};

type Profile = { name: string; city: string | null; created_at: string };

export default function Perfil() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const profileId = typeof id === 'string' && storefrontUrl(id) ? id.toLowerCase() : null;
  if (!profileId) return (
    <View style={{ flex: 1, padding: 16 }}>
      <Stack.Screen options={{ title: 'Vitrine comercial' }} />
      <Empty>O endereço desta vitrine não é válido.</Empty>
    </View>
  );
  return <StorefrontProfile key={profileId} profileId={profileId} />;
}

function StorefrontProfile({ profileId }: { profileId: string }) {
  const mode = useViewMode();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [summary, setSummary] = useState<ProfileSummary | null>(null);
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [items, setItems] = useState<ListingSummary[] | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;

    // Apenas dados públicos do perfil; nenhum e-mail, telefone ou endereço privado.
    Promise.all([
      supabase.from('profiles').select('name,city,created_at').eq('id', profileId).maybeSingle(),
      supabase.from('listings')
        .select(LISTING_SUMMARY_FIELDS)
        .eq('user_id', profileId)
        .eq('status', 'active')
        .gt('expires_at', new Date().toISOString())
        .order('bumped_at', { ascending: false }),
    ]).then(([profileResult, listingsResult]) => {
      if (cancelled) return;
      if (profileResult.error || listingsResult.error) {
        setError('Não foi possível carregar a vitrine. Tente novamente.');
      } else if (!profileResult.data) {
        setError('Esta vitrine não está disponível.');
      } else {
        setProfile(profileResult.data);
        setItems((listingsResult.data as ListingSummary[]) ?? []);
      }
    }).catch(() => {
      if (!cancelled) setError('Não foi possível carregar a vitrine. Tente novamente.');
    });

    getProfileSummary(profileId).then((data) => {
      if (!cancelled) setSummary(data);
    }).catch(() => {});
    supabase
      .from('reviews')
      .select('id,rating,comment,created_at,reviewer:profiles!reviews_reviewer_id_fkey(name)')
      .eq('reviewed_id', profileId)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data, error: reviewsError }) => {
        if (!cancelled && !reviewsError) setReviews((data as unknown as Review[]) ?? []);
      });

    return () => { cancelled = true; };
  }, [profileId, retry]);

  if (error) return (
    <View style={{ flex: 1, padding: 16, gap: 10 }}>
      <Stack.Screen options={{ title: 'Vitrine comercial' }} />
      <Empty>{error}</Empty>
      <Button title="Tentar novamente" onPress={() => {
        setError('');
        setProfile(null);
        setItems(null);
        setSummary(null);
        setReviews(null);
        setRetry((n) => n + 1);
      }} />
    </View>
  );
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
          <Stack.Screen options={{ title: `Vitrine de ${name}` }} />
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
          <StorefrontShare key={profileId} id={profileId} name={name} />
          <SectionTitle>CATÁLOGO ({items.length})</SectionTitle>
        </View>
      }
      ListEmptyComponent={<Empty>Nenhum anúncio no ar agora.</Empty>}
      ListFooterComponent={
        <View style={styles.header}>
          <SectionTitle>AVALIAÇÕES</SectionTitle>
          {reviews === null ? (
            <Text style={styles.muted}>Avaliações indisponíveis no momento.</Text>
          ) : reviews.length === 0 ? (
            <Text style={styles.muted}>
              Ainda sem avaliações. Elas aparecem depois que um negócio é concluído e os participantes avaliam.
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
        </View>
      }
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
