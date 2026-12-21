import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { colors, MenuCard, MenuRow, SectionTitle } from '@/components/ui';
import { countFeatured, getProfileSummary, ratingText, type ProfileSummary } from '@/lib/account';
import { useAdmin } from '@/lib/admin';
import { useAuth } from '@/lib/auth';
import { proposer } from '@/lib/orders';
import { getLangPref, getThemePref, LANG_LABEL, THEME_LABEL } from '@/lib/prefs';
import { signOut } from '@/lib/pwa';
import { supabase } from '@/lib/supabase';
import { isExpired, LISTING_SUMMARY_FIELDS, type ListingSummary } from '@/lib/types';

type Counts = { active: number; featured: number; favorites: number; alerts: number; buying: number; toAnswer: number; counterToAnswer: number };

export default function Conta() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [name, setName] = useState('');
  const [summary, setSummary] = useState<ProfileSummary | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const admin = useAdmin();

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      supabase
        .from('profiles')
        .select('name')
        .eq('id', userId)
        .maybeSingle()
        .then(({ data }) => setName(data?.name || session?.user.user_metadata?.full_name || ''));
      getProfileSummary(userId).then(setSummary);
      const ordersQuery = async () => {
        const result = await supabase.from('orders').select('buyer_id,seller_id,status,proposed_by').in('status', ['pending', 'accepted']);
        if (result.error) {
          const legacy = await supabase.from('orders').select('buyer_id,seller_id,status').in('status', ['pending', 'accepted']);
          return legacy.data as { buyer_id: string; seller_id: string; status: string; proposed_by?: string | null }[] | null;
        }
        return result.data as { buyer_id: string; seller_id: string; status: string; proposed_by?: string | null }[] | null;
      };
      Promise.all([
        supabase.from('listings').select(LISTING_SUMMARY_FIELDS).eq('user_id', userId),
        supabase.from('favorites').select('listing_id', { count: 'exact', head: true }),
        supabase.from('saved_searches').select('id', { count: 'exact', head: true }).eq('alert', true),
        ordersQuery(),
      ]).then(([mine, favs, alerts, orders]) => {
        const open = orders ?? [];
        const list = (mine.data as ListingSummary[] | null) ?? [];
        setCounts({
          active: list.filter((l) => l.status === 'active' && !isExpired(l)).length,
          featured: countFeatured(list),
          favorites: favs.count ?? 0,
          alerts: alerts.count ?? 0,
          buying: open.filter((o) => o.buyer_id === userId).length,
          toAnswer: open.filter((o) => o.seller_id === userId && o.status === 'pending' && proposer(o) !== userId).length,
          counterToAnswer: open.filter((o) => o.buyer_id === userId && o.status === 'pending' && proposer(o) !== userId).length,
        });
      });
    }, [userId, session]),
  );

  const go = (path: string) => () => router.push(path as never);
  const displayName = name || session?.user.email?.split('@')[0] || 'Você';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.profile}>
        <Avatar name={displayName} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name} numberOfLines={1}>
            {displayName}
          </Text>
          <Text style={styles.muted}>{summary ? ratingText(summary) : ' '}</Text>
        </View>
        <Pressable onPress={go(`/perfil/${userId}`)} hitSlop={8} style={styles.link}>
          <Text style={styles.linkText}>Ver perfil</Text>
        </Pressable>
      </View>

      <View style={styles.promo}>
        <View style={styles.promoHole} />
        <View style={styles.promoPrice}>
          <Text style={styles.promoPriceText}>R$ 3,92</Text>
        </View>
        <Text style={styles.promoTitle}>Destaque seu anúncio</Text>
        <Text style={styles.promoText}>Apareça no início e no topo das buscas. A partir de R$ 3,92 por 7 dias pagando com Pix (20% de desconto).</Text>
        <Pressable onPress={go('/conta/destaques')} style={styles.promoBtn}>
          <Text style={styles.promoBtnText}>Escolher anúncio</Text>
        </Pressable>
      </View>

      <SectionTitle>VENDER</SectionTitle>
      <MenuCard>
        <MenuRow first label="Meus anúncios" value={counts ? String(counts.active) : ''} onPress={go('/conta/meus-anuncios')} />
        <MenuRow
          label="Pedidos recebidos"
          value={counts?.toAnswer ? `🛒 ${counts.toAnswer} para responder` : ''}
          onPress={go('/conta/pedidos?aba=vendas')}
        />
        <MenuRow label="Desempenho" onPress={go('/conta/desempenho')} />
        <MenuRow
          label="Meus destaques"
          value={counts?.featured ? `${counts.featured} ${counts.featured === 1 ? 'ativo' : 'ativos'}` : ''}
          onPress={go('/conta/destaques')}
        />
      </MenuCard>

      <SectionTitle>COMPRAR</SectionTitle>
      <MenuCard>
        <MenuRow
          first
          label="Minhas compras"
          value={counts?.counterToAnswer ? `${counts.counterToAnswer} para responder` : counts?.buying ? `${counts.buying} em andamento` : ''}
          onPress={go('/conta/pedidos?aba=compras')}
        />
        <MenuRow label="Favoritos" value={counts ? String(counts.favorites) : ''} onPress={go('/favoritos')} />
        <MenuRow
          label="Buscas salvas"
          value={counts?.alerts ? `${counts.alerts} ${counts.alerts === 1 ? 'alerta' : 'alertas'}` : ''}
          onPress={go('/conta/buscas')}
        />
      </MenuCard>

      {admin.isAdmin && (
        <>
          <SectionTitle>ADMINISTRAÇÃO</SectionTitle>
          <MenuCard>
            <MenuRow
              first
              label="Contas iniciais (chats)"
              value={admin.unread ? `${admin.unread} ${admin.unread === 1 ? 'nova' : 'novas'}` : ''}
              onPress={go('/admin')}
            />
          </MenuCard>
        </>
      )}

      <SectionTitle>CONFIGURAÇÕES</SectionTitle>
      <MenuCard>
        <MenuRow first label="Tema" value={THEME_LABEL[getThemePref()]} onPress={go('/conta/tema')} />
        <MenuRow label="Idioma" value={LANG_LABEL[getLangPref()]} onPress={go('/conta/idioma')} />
        <MenuRow label="Minha conta" onPress={go('/conta/minha-conta')} />
        <MenuRow label="Notificações" onPress={go('/conta/notificacoes')} />
        <MenuRow label="Como funciona a compra e venda" onPress={go('/conta/como-funciona')} />
        <MenuRow label="Dicas de segurança" onPress={go('/conta/seguranca')} />
        <MenuRow label="Ajuda" onPress={go('/conta/ajuda')} />
        <MenuRow label="Fale conosco" onPress={go('/conta/fale-conosco')} />
        <MenuRow label="Privacidade" onPress={go('/conta/privacidade')} />
        <MenuRow label="Termos de uso" onPress={go('/conta/termos')} />
        <MenuRow
          label={confirmExit ? 'Toque de novo para sair da conta' : 'Sair'}
          danger
          onPress={() => (confirmExit ? signOut() : setConfirmExit(true))}
        />
      </MenuCard>

      <Text style={[styles.muted, { textAlign: 'center', marginTop: 8 }]}>Tá Fechado · versão 1.0</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10, paddingBottom: 40 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 8 },
  name: { fontSize: 19, fontWeight: '800', color: colors.text },
  muted: { fontSize: 13, color: colors.muted, fontWeight: '500' },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.primaryText, fontWeight: '700', fontSize: 14 },
  promo: {
    backgroundColor: colors.primary,
    borderTopLeftRadius: 28,
    borderBottomLeftRadius: 28,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    padding: 16,
    paddingLeft: 44,
    gap: 6,
    marginBottom: 4,
  },
  promoHole: {
    position: 'absolute',
    left: 18,
    top: '50%',
    marginTop: -7,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.bg,
  },
  promoPrice: {
    position: 'absolute',
    right: 14,
    top: 14,
    backgroundColor: colors.tag,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    transform: [{ rotate: '4deg' }],
  },
  promoPriceText: { color: colors.tagText, fontSize: 12, fontWeight: '900' },
  promoTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  promoText: { color: '#FFFFFF', fontSize: 13, lineHeight: 18, maxWidth: 230 },
  promoBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  promoBtnText: { color: '#1D5BFF', fontSize: 14, fontWeight: '700' },
});
