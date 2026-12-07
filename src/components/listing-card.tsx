import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatPrice, timeAgo } from '@/lib/format';
import { photoUrl } from '@/lib/supabase';
import { isExpired, isFeatured, type ListingSummary } from '@/lib/types';

import { colors, PriceTag } from './ui';

const STATUS_LABEL = { active: '', paused: 'Pausado', sold: 'Vendido' } as const;

export function ListingCard({ item }: { item: ListingSummary }) {
  const cover = photoUrl(item.photos[0]);
  // Ex.: nos Favoritos, um anúncio que já foi vendido, pausado ou venceu
  const badge =
    item.status !== 'active' ? STATUS_LABEL[item.status] : isExpired(item) ? 'Expirado' : item.reserved_at ? 'Reservado' : '';
  return (
    <Pressable
      onPress={() => router.push(`/anuncio/${item.id}`)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}>
      {cover ? (
        <Image source={{ uri: cover }} style={styles.photo} contentFit="cover" transition={150} />
      ) : (
        <View style={[styles.photo, styles.noPhoto]}>
          <Text style={{ fontSize: 28 }}>📷</Text>
        </View>
      )}
      <View style={styles.info}>
        {!badge && isFeatured(item) && <Text style={styles.featured}>Destaque</Text>}
        <Text numberOfLines={2} style={styles.title}>
          {item.title}
        </Text>
        <PriceTag>{formatPrice(item.price)}</PriceTag>
        <Text style={styles.meta} numberOfLines={1}>
          {[item.neighborhood, item.city].filter(Boolean).join(', ')} · {timeAgo(item.created_at)}
        </Text>
        {!!badge && <Text style={styles.badge}>{badge}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderRadius: 12,
    overflow: 'hidden',
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  photo: { width: 120, height: 120, backgroundColor: colors.border },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, padding: 12, gap: 4 },
  title: { fontSize: 15, fontWeight: '600', color: colors.text },
  featured: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primary,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    overflow: 'hidden',
  },
  price: { fontSize: 18, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12, color: colors.muted },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
});

/** Cartão pequeno para listas na horizontal (Também podem te interessar, Vistos recentemente). */
export function MiniCard({ item }: { item: ListingSummary }) {
  const cover = photoUrl(item.photos[0]);
  return (
    <Pressable
      onPress={() => router.push(`/anuncio/${item.id}`)}
      style={({ pressed }) => [mini.card, pressed && { opacity: 0.8 }]}>
      {cover ? (
        <Image source={{ uri: cover }} style={mini.photo} contentFit="cover" transition={150} />
      ) : (
        <View style={[mini.photo, styles.noPhoto]}>
          <Text style={{ fontSize: 28 }}>📷</Text>
        </View>
      )}
      <View style={{ padding: 10, gap: 6 }}>
        <Text numberOfLines={2} style={mini.title}>
          {item.title}
        </Text>
        <PriceTag size={14}>{formatPrice(item.price)}</PriceTag>
        <Text numberOfLines={1} style={styles.meta}>
          {item.city}
        </Text>
      </View>
    </Pressable>
  );
}

const mini = StyleSheet.create({
  card: {
    width: 160,
    backgroundColor: colors.card,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  photo: { width: 160, height: 130, backgroundColor: colors.border },
  title: { fontSize: 14, color: colors.text, minHeight: 36 },
});
