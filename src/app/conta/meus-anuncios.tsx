import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { MyListingCard, type CardAction } from '@/components/my-listing-card';
import { colors, Empty, Loading } from '@/components/ui';
import { bucketOf, getMyBumps, getMyStats, type Bucket, type ListingStats } from '@/lib/account';
import { useUserId } from '@/lib/auth';
import { PHOTO_BUCKET, supabase } from '@/lib/supabase';
import { LISTING_SUMMARY_FIELDS, type ListingSummary } from '@/lib/types';

const TABS: { key: Bucket; label: string }[] = [
  { key: 'publicados', label: 'Publicados' },
  { key: 'expirados', label: 'Expirados' },
  { key: 'vendidos', label: 'Vendidos e pausados' },
];

export default function MeusAnuncios() {
  const userId = useUserId();
  const params = useLocalSearchParams<{ aba?: Bucket }>();
  const [tab, setTab] = useState<Bucket>(params.aba ?? 'publicados');
  const [items, setItems] = useState<ListingSummary[] | null>(null);
  const [stats, setStats] = useState<Record<string, ListingStats>>({});
  const [message, setMessage] = useState('');
  const [bumps, setBumps] = useState<Record<string, string>>({});
  const [renewing, setRenewing] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    const [{ data, error }, s, b] = await Promise.all([
      supabase
        .from('listings')
        .select(LISTING_SUMMARY_FIELDS)
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      getMyStats(),
      getMyBumps(),
    ]);
    setBumps(b);
    if (error) setMessage(`Não deu para carregar: ${error.message}`);
    setItems((data as ListingSummary[]) ?? []);
    setStats(s);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const groups = useMemo(() => {
    const g: Record<Bucket, ListingSummary[]> = { publicados: [], expirados: [], vendidos: [] };
    for (const l of items ?? []) g[bucketOf(l)].push(l);
    return g;
  }, [items]);

  async function onAction(action: CardAction, item: ListingSummary) {
    setMessage('');
    let error: { message: string } | null = null;
    if (action === 'relist') ({ error } = await supabase.rpc('relist_listing', { p_listing_id: item.id }));
    if (action === 'pause') ({ error } = await supabase.from('listings').update({ status: 'paused' }).eq('id', item.id));
    if (action === 'sold') ({ error } = await supabase.from('listings').update({ status: 'sold' }).eq('id', item.id));
    if (action === 'reactivate') {
      // Pausado e já vencido volta com 30 dias novos; senão só reativa
      ({ error } =
        new Date(item.expires_at).getTime() <= Date.now()
          ? await supabase.rpc('relist_listing', { p_listing_id: item.id })
          : await supabase.from('listings').update({ status: 'active' }).eq('id', item.id));
    }
    if (action === 'delete') {
      if (item.photos.length) await supabase.storage.from(PHOTO_BUCKET).remove(item.photos);
      ({ error } = await supabase.from('listings').delete().eq('id', item.id));
    }
    if (error) setMessage(`Não deu certo: ${error.message}`);
    else
      setMessage(
        {
          relist: 'Pronto! O anúncio voltou ao ar por mais 30 dias, grátis.',
          pause: 'Anúncio pausado. Ele está em "Vendidos e pausados".',
          sold: 'Parabéns pela venda! 🎉',
          reactivate: 'Anúncio reativado.',
          delete: 'Anúncio apagado.',
        }[action],
      );
    load();
  }

  // Renovar todos os expirados de uma vez (grátis, 1 toque)
  async function renewAll(list: ListingSummary[]) {
    if (renewing || !list.length) return;
    setRenewing(true);
    setMessage('');
    const results = await Promise.all(list.map((l) => supabase.rpc('relist_listing', { p_listing_id: l.id })));
    const failed = results.filter((r) => r.error).length;
    const ok = list.length - failed;
    setMessage(
      failed
        ? `Renovamos ${ok} de ${list.length}. Toque de novo para tentar os que faltaram.`
        : ok === 1
          ? 'Pronto! Seu anúncio voltou ao ar por mais 30 dias, grátis.'
          : `Pronto! ${ok} anúncios voltaram ao ar por mais 30 dias, grátis.`,
    );
    setRenewing(false);
    setTab('publicados');
    load();
  }

  if (!items) return <Loading />;

  const list = groups[tab];
  const expiredCount = groups.expirados.length;

  return (
    <FlatList
      data={list}
      keyExtractor={(i) => i.id}
      contentContainerStyle={styles.container}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 12 }}>
          <View style={styles.tabs} accessibilityRole="tablist">
            {TABS.map((t) => {
              const on = t.key === tab;
              return (
                <Pressable
                  key={t.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => setTab(t.key)}
                  style={[styles.tab, t.key === 'vendidos' && { flex: 1.4 }, on && styles.tabOn]}>
                  <Text style={[styles.tabText, on && { color: colors.text, fontWeight: '800' }]}>
                    {t.label} · {groups[t.key].length}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {tab === 'publicados' && expiredCount > 0 && (
            <View style={styles.warn}>
              <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>
                Você tem {expiredCount} {expiredCount === 1 ? 'anúncio expirado' : 'anúncios expirados'}. Renovar é grátis.
              </Text>
              <Pressable style={styles.renewBtn} onPress={() => renewAll(groups.expirados)} disabled={renewing}>
                <Text style={styles.renewText}>{renewing ? 'Renovando…' : expiredCount === 1 ? 'Renovar' : 'Renovar todos'}</Text>
              </Pressable>
            </View>
          )}
          {tab === 'expirados' && list.length > 0 && (
            <>
              <Text style={styles.hint}>Anúncio grátis fica 30 dias no ar. Renovar também é grátis: mais 30 dias com 1 toque.</Text>
              {list.length > 1 && (
                <Pressable style={[styles.renewBtn, styles.renewWide]} onPress={() => renewAll(list)} disabled={renewing}>
                  <Text style={styles.renewText}>{renewing ? 'Renovando…' : `Renovar todos (${list.length}) grátis`}</Text>
                </Pressable>
              )}
            </>
          )}
          {!!message && <Text style={{ color: colors.text, fontWeight: '600' }}>{message}</Text>}
        </View>
      }
      renderItem={({ item }) => <MyListingCard item={item} bucket={tab} stats={stats[item.id]} onAction={onAction} bumpedAt={bumps[item.id]} />}
      ListEmptyComponent={
        <Empty>
          {tab === 'publicados'
            ? 'Nenhum anúncio no ar. Toque em Anunciar, lá embaixo, para publicar grátis.'
            : tab === 'expirados'
              ? 'Nenhum anúncio expirado.'
              : 'Nada vendido ou pausado por enquanto.'}
        </Empty>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 40 },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: colors.chip },
  tab: { flex: 1, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabOn: { backgroundColor: colors.card },
  tabText: { color: colors.muted, fontWeight: '700', fontSize: 13, textAlign: 'center' },
  warn: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.warnSoft,
  },
  hint: { color: colors.muted, fontSize: 13 },
  renewBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  renewWide: { alignSelf: 'stretch' },
  renewText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
});
