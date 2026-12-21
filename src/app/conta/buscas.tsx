import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, Empty, Loading, Notice } from '@/components/ui';
import { countNew, describeSearch, type SavedSearch } from '@/lib/searches';
import { supabase } from '@/lib/supabase';

export default function BuscasSalvas() {
  const [items, setItems] = useState<(SavedSearch & { fresh: number })[] | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('saved_searches')
      .select('id,query,category_id,listing_type,city,min_price,max_price,alert,last_seen_at,category:categories(name,icon)')
      .order('created_at', { ascending: false });
    const list = (data as unknown as SavedSearch[]) ?? [];
    const fresh = await Promise.all(list.map((s) => (s.alert ? countNew(s) : Promise.resolve(0))));
    setItems(list.map((s, i) => ({ ...s, fresh: fresh[i] })));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function open(s: SavedSearch) {
    await supabase.from('saved_searches').update({ last_seen_at: new Date().toISOString() }).eq('id', s.id);
    router.push({
      pathname: '/',
      params: {
        q: s.query,
        cat: s.category_id ? String(s.category_id) : '',
        cidade: s.city ?? '',
        tipo: s.listing_type ?? '',
        min: s.min_price != null ? String(s.min_price) : '',
        max: s.max_price != null ? String(s.max_price) : '',
      },
    });
  }

  async function toggleAlert(s: SavedSearch) {
    await supabase.from('saved_searches').update({ alert: !s.alert }).eq('id', s.id);
    load();
  }

  async function remove(id: number) {
    await supabase.from('saved_searches').delete().eq('id', id);
    setConfirm(null);
    load();
  }

  if (!items) return <Loading />;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Notice>
        Salve uma busca no Início (botão "Salvar busca"). Com o alerta ligado, mostramos aqui quantos anúncios novos apareceram.
      </Notice>
      {items.length === 0 && <Empty>Você ainda não salvou nenhuma busca.</Empty>}
      {items.map((s) => (
        <View key={s.id} style={styles.card}>
          <Pressable onPress={() => open(s)} style={{ gap: 4 }}>
            <Text style={styles.title}>{describeSearch(s)}</Text>
            <Text style={[styles.fresh, s.fresh > 0 && { color: colors.ok }]}>
              {!s.alert
                ? 'Alerta desligado'
                : s.fresh > 0
                  ? `${s.fresh} ${s.fresh === 1 ? 'anúncio novo' : 'anúncios novos'} · toque para ver`
                  : 'Nada novo por enquanto · toque para buscar'}
            </Text>
          </Pressable>
          <View style={styles.row}>
            <Pressable onPress={() => toggleAlert(s)} style={styles.btn}>
              <Text style={styles.btnText}>{s.alert ? '🔔 Alerta ligado' : '🔕 Ligar alerta'}</Text>
            </Pressable>
            <Pressable onPress={() => (confirm === s.id ? remove(s.id) : setConfirm(s.id))} style={styles.btn}>
              <Text style={[styles.btnText, { color: colors.danger }]}>
                {confirm === s.id ? 'Toque para apagar' : 'Apagar'}
              </Text>
            </Pressable>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { padding: 14, gap: 12, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  fresh: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8 },
  btn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: colors.text, fontWeight: '700', fontSize: 14 },
});
