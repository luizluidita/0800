import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Bucket, ListingStats } from '@/lib/account';
import { dayTime, formatPrice } from '@/lib/format';
import { photoUrl } from '@/lib/supabase';
import { BUMP_PRICE, daysLeft, isFeatured, type ListingSummary } from '@/lib/types';

import { colors, PriceTag } from './ui';

export type CardAction = 'relist' | 'pause' | 'reactivate' | 'sold' | 'delete';

type Props = {
  item: ListingSummary;
  bucket: Bucket;
  stats?: ListingStats;
  onAction: (action: CardAction, item: ListingSummary) => void;
  /** Esconde o botão de mais opções (ex.: na tela de destaques). */
  hideMenu?: boolean;
  /** Quando o dono pagou a última subida para o topo. */
  bumpedAt?: string;
};

/** Cartão de "Meus anúncios": foto, etiqueta de preço, números e botões. */
export function MyListingCard({ item, bucket, stats, onAction, hideMenu, bumpedAt }: Props) {
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const cover = photoUrl(item.photos[0]);
  const featured = bucket === 'publicados' && isFeatured(item);

  const statsLine = [
    bucket === 'publicados'
      ? `Faltam ${daysLeft(item.expires_at)} ${daysLeft(item.expires_at) === 1 ? 'dia' : 'dias'}`
      : bucket === 'expirados'
        ? 'Expirou'
        : item.status === 'sold'
          ? 'Vendido'
          : 'Pausado',
    bucket === 'publicados' && item.reserved_at ? '🔒 Reservado' : null,
    stats ? `${stats.views} ${stats.views === 1 ? 'visita' : 'visitas'}` : null,
    stats ? `${stats.contacts} ${stats.contacts === 1 ? 'contato' : 'contatos'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const paid = (mode: 'destacar' | 'subir') => router.push(`/conta/destacar/${item.id}?modo=${mode}` as never);

  return (
    <View style={[styles.card, featured && { borderColor: colors.primary, borderWidth: 2 }]}>
      <Pressable style={styles.top} onPress={() => router.push(`/anuncio/${item.id}`)}>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.photo} contentFit="cover" />
        ) : (
          <View style={[styles.photo, styles.noPhoto]}>
            <Text style={{ fontSize: 24 }}>📷</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
          {featured && (
            <Text style={styles.featured}>
              Destaque · faltam {daysLeft(item.featured_until!)} {daysLeft(item.featured_until!) === 1 ? 'dia' : 'dias'}
            </Text>
          )}
          <Text style={styles.title} numberOfLines={2}>
            {item.title}
          </Text>
          <PriceTag>{formatPrice(item.price)}</PriceTag>
          <Text style={styles.stats}>{statsLine}</Text>
          {bucket === 'publicados' && !!bumpedAt && (
            <View style={styles.bumped}>
              <Text style={styles.bumpedText}>⬆️ Subiu para o topo {dayTime(bumpedAt)}</Text>
            </View>
          )}
        </View>
      </Pressable>

      <View style={styles.actions}>
        {bucket === 'publicados' && (
          <>
            <Btn primary label={featured ? 'Estender' : 'Destacar'} onPress={() => paid('destacar')} />
            <Btn label={`Subir · ${formatPrice(BUMP_PRICE)}`} onPress={() => paid('subir')} />
          </>
        )}
        {bucket === 'expirados' && <Btn primary label="Renovar grátis" onPress={() => onAction('relist', item)} />}
        {bucket === 'vendidos' && item.status === 'paused' && (
          <Btn primary label="Reativar" onPress={() => onAction('reactivate', item)} />
        )}
        {bucket === 'vendidos' && item.status === 'sold' && (
          <Btn label="Anunciar de novo" onPress={() => onAction('relist', item)} />
        )}
        {!hideMenu && (
        <Pressable
          accessibilityLabel="Mais opções"
          onPress={() => {
            setMenu((m) => !m);
            setConfirmDelete(false);
          }}
          style={[styles.btn, styles.more, menu && { backgroundColor: colors.chip }]}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '900', marginTop: -6 }}>…</Text>
        </Pressable>
        )}
      </View>

      {menu && (
        <View style={styles.menu}>
          <MenuItem label="✏️  Editar anúncio" onPress={() => router.push(`/conta/editar/${item.id}` as never)} />
          {item.status === 'active' && bucket === 'publicados' && (
            <MenuItem label="⏸️  Pausar" onPress={() => onAction('pause', item)} />
          )}
          {item.status !== 'sold' && <MenuItem label="✅  Marcar como vendido" onPress={() => onAction('sold', item)} />}
          <MenuItem
            danger
            label={confirmDelete ? 'Toque de novo para apagar de vez' : '🗑️  Apagar anúncio'}
            onPress={() => (confirmDelete ? onAction('delete', item) : setConfirmDelete(true))}
          />
        </View>
      )}
    </View>
  );
}

function Btn({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        { flex: 1 },
        primary ? { backgroundColor: colors.primary, borderColor: colors.primary } : null,
        pressed && { opacity: 0.7 },
      ]}>
      <Text style={{ color: primary ? '#FFFFFF' : colors.text, fontSize: 15, fontWeight: primary ? '800' : '700' }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function MenuItem({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.menuItem, pressed && { opacity: 0.6 }]}>
      <Text style={{ color: danger ? colors.danger : colors.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  top: { flexDirection: 'row', gap: 12 },
  photo: { width: 80, height: 80, borderRadius: 12, backgroundColor: colors.chip },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  featured: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primary,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    overflow: 'hidden',
  },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  stats: { fontSize: 12, color: colors.muted, fontWeight: '500' },
  bumped: {
    alignSelf: 'flex-start',
    backgroundColor: colors.okSoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  bumpedText: { color: colors.ok, fontSize: 12, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 8 },
  btn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  more: { width: 44 },
  menu: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 4 },
  menuItem: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
});
