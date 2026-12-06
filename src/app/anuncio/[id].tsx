import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Dimensions, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { Button, Chip, colors, Empty, Loading, PriceTag } from '@/components/ui';
import { useUserId } from '@/lib/auth';
import { formatPrice, timeAgo } from '@/lib/format';
import { photoUrl, PHOTO_BUCKET, supabase } from '@/lib/supabase';
import { daysLeft, type ListingStatus } from '@/lib/types';

type Listing = {
  id: string;
  user_id: string;
  title: string;
  description: string;
  price: number;
  condition: 'new' | 'used';
  city: string;
  neighborhood: string | null;
  photos: string[];
  status: ListingStatus;
  created_at: string;
  expires_at: string;
  seller: { name: string; created_at: string } | null;
  category: { name: string; icon: string } | null;
};

const REASONS = ['Golpe ou fraude', 'Produto proibido', 'Conteúdo ofensivo', 'Anúncio repetido', 'Outro'];
const WIDTH = Dimensions.get('window').width;

export default function Anuncio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useUserId();
  const [item, setItem] = useState<Listing | null | undefined>(undefined);
  const [favorite, setFavorite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [reporting, setReporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('listings')
      .select(
        'id,user_id,title,description,price,condition,city,neighborhood,photos,status,created_at,expires_at,' +
          'seller:profiles(name,created_at),category:categories(name,icon)',
      )
      .eq('id', id)
      .maybeSingle();
    setItem(data as unknown as Listing | null);
    const fav = await supabase.from('favorites').select('listing_id').eq('listing_id', id).maybeSingle();
    setFavorite(!!fav.data);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Conta uma visita (o banco ignora as visitas do próprio dono)
  useEffect(() => {
    if (id) supabase.rpc('count_view', { p_listing_id: id }).then(() => {});
  }, [id]);

  if (item === undefined) return <Loading />;
  if (item === null)
    return (
      <View style={{ flex: 1 }}>
        <Empty>Este anúncio não existe mais.</Empty>
        <View style={{ padding: 16 }}>
          <Button title="Ver outros anúncios no 0800" variant="outline" onPress={goHome} />
        </View>
      </View>
    );

  const isOwner = item.user_id === userId;
  const listing = item;

  async function share() {
    const url = adLink(id);
    const text = `${listing.title} por ${formatPrice(listing.price)} no 0800`;
    if (Platform.OS !== 'web') {
      await Share.share({ message: `${text}\n${url}`, url });
      return;
    }
    // No celular abre a lista do sistema (WhatsApp, Instagram...); no PC copia o link
    if (navigator.share) {
      try {
        await navigator.share({ title: listing.title, text, url });
      } catch {
        // pessoa fechou a lista sem escolher
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Link copiado! Cole no WhatsApp, Instagram ou onde quiser.');
    } catch {
      setMessage(`Copie o link: ${url}`);
    }
  }

  function needLogin() {
    if (typeof localStorage !== 'undefined') localStorage.setItem('voltar', `/anuncio/${id}`);
    router.push('/entrar' as never);
  }

  async function toggleFavorite() {
    if (!userId) return needLogin();
    if (favorite) await supabase.from('favorites').delete().eq('listing_id', id);
    else await supabase.from('favorites').insert({ listing_id: id });
    setFavorite(!favorite);
  }

  async function openChat() {
    if (!userId) return needLogin();
    setBusy(true);
    const { data, error } = await supabase.rpc('start_conversation', { p_listing_id: id });
    setBusy(false);
    if (error) setMessage(error.message);
    else router.push(`/chat/${data}`);
  }

  async function setStatus(status: ListingStatus) {
    await supabase.from('listings').update({ status }).eq('id', id);
    load();
  }

  async function remove() {
    if (!item) return;
    if (item.photos.length) await supabase.storage.from(PHOTO_BUCKET).remove(item.photos);
    await supabase.from('listings').delete().eq('id', id);
    router.back();
  }

  async function report(reason: string) {
    if (!userId) return needLogin();
    const { error } = await supabase.from('reports').insert({ listing_id: id, reason });
    setReporting(false);
    setMessage(error ? error.message : 'Denúncia enviada. Obrigado por avisar!');
  }

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      {item.photos.length ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {item.photos.map((p) => (
            <Image key={p} source={{ uri: photoUrl(p) }} style={{ width: WIDTH, height: WIDTH * 0.75 }} contentFit="cover" />
          ))}
        </ScrollView>
      ) : (
        <View style={[styles.noPhoto, { width: WIDTH, height: WIDTH * 0.5 }]}>
          <Text style={{ fontSize: 40 }}>📷</Text>
        </View>
      )}

      <View style={styles.body}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <PriceTag size={24}>{formatPrice(item.price)}</PriceTag>
          {!isOwner && (
            <Text onPress={toggleFavorite} style={{ fontSize: 28 }}>
              {favorite ? '❤️' : '🤍'}
            </Text>
          )}
        </View>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.meta}>
          {item.category ? `${item.category.icon} ${item.category.name} · ` : ''}
          {item.condition === 'new' ? 'Novo' : 'Usado'} · {timeAgo(item.created_at)}
        </Text>
        <Text style={styles.meta}>📍 {[item.neighborhood, item.city].filter(Boolean).join(', ')}</Text>
        {item.status !== 'active' && (
          <Text style={styles.status}>{item.status === 'sold' ? 'Vendido' : 'Pausado'}</Text>
        )}

        {!!item.description && <Text style={styles.desc}>{item.description}</Text>}

        <Pressable style={styles.seller} onPress={() => (userId ? router.push(`/perfil/${item.user_id}` as never) : needLogin())}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>{item.seller?.name || 'Vendedor'}</Text>
            {item.seller && (
              <Text style={styles.meta}>
                No 0800 desde {new Date(item.seller.created_at).toLocaleDateString('pt-BR')}
              </Text>
            )}
          </View>
          <Text style={{ color: colors.primaryText, fontWeight: '700' }}>Ver perfil ›</Text>
        </Pressable>

        <Button title="🔗 Compartilhar anúncio" variant="outline" onPress={share} />

        {!!message && <Text style={{ color: colors.text }}>{message}</Text>}

        {isOwner ? (
          <View style={{ gap: 10 }}>
            <Text style={styles.meta}>
              {new Date(item.expires_at).getTime() > Date.now()
                ? `Seu anúncio fica no ar por mais ${daysLeft(item.expires_at)} dias.`
                : 'Seu anúncio expirou. Anuncie de novo em Conta › Meus anúncios.'}
            </Text>
            <Button title="✏️ Editar anúncio" variant="outline" onPress={() => router.push(`/conta/editar/${id}` as never)} />
            {item.status !== 'sold' && <Button title="Marcar como vendido" onPress={() => setStatus('sold')} />}
            {item.status === 'active' ? (
              <Button title="Pausar anúncio" variant="outline" onPress={() => setStatus('paused')} />
            ) : (
              <Button title="Reativar anúncio" variant="outline" onPress={() => setStatus('active')} />
            )}
            <Button
              title={confirmDelete ? 'Toque de novo para apagar de vez' : 'Apagar anúncio'}
              variant="danger"
              onPress={() => (confirmDelete ? remove() : setConfirmDelete(true))}
            />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Button
              title={userId ? '💬 Conversar com o vendedor' : '💬 Entrar para conversar com o vendedor'}
              onPress={openChat}
              loading={busy}
            />
            {reporting ? (
              <View style={styles.wrap}>
                {REASONS.map((r) => (
                  <Chip key={r} label={r} onPress={() => report(r)} />
                ))}
                <Chip label="Cancelar" onPress={() => setReporting(false)} />
              </View>
            ) : (
              <Text style={styles.report} onPress={() => setReporting(true)}>
                ⚠️ Denunciar este anúncio
              </Text>
            )}
          </View>
        )}
        {!router.canGoBack() && (
          <Button title="🏠 Ver mais anúncios no 0800" variant="outline" onPress={goHome} />
        )}
      </View>
    </ScrollView>
  );
}

// Endereço do anúncio para mandar a outras pessoas (ex.: https://luizluidita.github.io/0800/anuncio/abc)
function adLink(id: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const base = window.location.pathname.replace(/\/anuncio\/.*$/, '');
    return `${window.location.origin}${base}/anuncio/${id}`;
  }
  return `https://luizluidita.github.io/0800/anuncio/${id}`;
}

function goHome() {
  router.replace('/' as never);
}

const styles = StyleSheet.create({
  noPhoto: { backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16, gap: 10 },
  price: { fontSize: 26, fontWeight: '800', color: colors.text },
  title: { fontSize: 18, color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
  status: { color: colors.accent, fontWeight: '700' },
  desc: { fontSize: 15, color: colors.text, lineHeight: 22, marginTop: 6 },
  seller: {
    padding: 12,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 6,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  report: { color: colors.danger, textAlign: 'center', padding: 8 },
});
