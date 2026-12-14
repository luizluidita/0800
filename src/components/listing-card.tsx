import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatPrice, timeAgo } from '@/lib/format';
import { photoUrl } from '@/lib/supabase';
import type { ViewMode } from '@/lib/prefs';
import { isExpired, isFeatured, type ListingSummary } from '@/lib/types';

import { colors, PriceTag } from './ui';

const STATUS_LABEL = { active: '', paused: 'Pausado', sold: 'Vendido' } as const;

export function ListingCard({ item, mode = 'lista' }: { item: ListingSummary; mode?: ViewMode }) {
  const grid = mode === 'grade';
  const cover = photoUrl(item.photos[0]);
  // Ex.: nos Favoritos, um anúncio que já foi vendido, pausado ou venceu
  const badge =
    item.status !== 'active' ? STATUS_LABEL[item.status] : isExpired(item) ? 'Expirado' : item.reserved_at ? 'Reservado' : '';
  const featured = !badge && isFeatured(item);
  const place = item.neighborhood || item.city;
  return (
    <Pressable
      onPress={() => router.push(`/anuncio/${item.id}`)}
      style={({ pressed }) => [grid ? styles.cardGrid : styles.card, pressed && { opacity: 0.8 }]}>
      <View style={grid ? styles.photoGrid : styles.photo}>
        {cover ? (
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.noPhoto]}>
            <Text style={{ fontSize: grid ? 28 : 22 }}>📷</Text>
          </View>
        )}
        {/* Etiquetas por cima da foto, como nos apps de anúncios */}
        {featured && <Text style={[styles.onPhoto, styles.featured]}>Destaque</Text>}
        {!!badge && <Text style={[styles.onPhoto, styles.badge]}>{badge}</Text>}
      </View>
      <View style={grid ? styles.infoGrid : styles.info}>
        <Text numberOfLines={2} style={styles.title}>
          {item.title}
        </Text>
        <PriceTag size={14}>{formatPrice(item.price)}</PriceTag>
        <Text style={styles.meta} numberOfLines={1}>
          {place} · {timeAgo(item.created_at)}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Lista: foto pequena à esquerda e texto ao lado
  card: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderRadius: 12,
    overflow: 'hidden',
    marginHorizontal: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  // Grade: dois por linha, foto quadrada em cima e texto solto embaixo (a FlatList põe 2 colunas)
  cardGrid: { flex: 1, maxWidth: '50%' },
  photo: { width: 104, height: 104, backgroundColor: colors.border, overflow: 'hidden' },
  photoGrid: { width: '100%', aspectRatio: 1, borderRadius: 12, backgroundColor: colors.border, overflow: 'hidden' },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 5 },
  infoGrid: { paddingTop: 8, paddingHorizontal: 2, gap: 5 },
  title: { fontSize: 14, fontWeight: '500', lineHeight: 19, color: colors.text },
  onPhoto: {
    position: 'absolute',
    left: 8,
    top: 8,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
  },
  featured: { backgroundColor: colors.primary, color: '#FFFFFF' },
  meta: { fontSize: 12, color: colors.muted },
  badge: { backgroundColor: colors.accent, color: '#FFFFFF' },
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
      <View style={{ paddingTop: 8, paddingHorizontal: 2, gap: 5 }}>
        <Text numberOfLines={2} style={mini.title}>
          {item.title}
        </Text>
        <PriceTag size={14}>{formatPrice(item.price)}</PriceTag>
        <Text numberOfLines={1} style={styles.meta}>
          {item.neighborhood || item.city}
        </Text>
      </View>
    </Pressable>
  );
}

const mini = StyleSheet.create({
  card: { width: 148 },
  photo: { width: 148, height: 148, borderRadius: 12, backgroundColor: colors.border },
  title: { fontSize: 14, fontWeight: '500', lineHeight: 19, color: colors.text, minHeight: 38 },
});
