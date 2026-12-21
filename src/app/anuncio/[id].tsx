import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { BuySheet } from '@/components/buy-sheet';
import { Icon } from '@/components/icon';
import { MiniCard } from '@/components/listing-card';
import { Button, Chip, colors, Empty, Loading, PriceTag } from '@/components/ui';
import { getProfileSummary, type ProfileSummary } from '@/lib/account';
import { useUserId } from '@/lib/auth';
import { formatListingPrice, plural } from '@/lib/format';
import { buyVerb, createOrder, OPEN_STATUSES, type OrderStatus } from '@/lib/orders';
import { addRecentListing, getRecentListings } from '@/lib/prefs';
import { photoUrl, PHOTO_BUCKET, supabase } from '@/lib/supabase';
import { daysLeft, LISTING_SUMMARY_FIELDS, listingClosedLabel, listingTypeLabel, type ListingStatus, type ListingSummary, type ListingType } from '@/lib/types';

type Listing = {
  id: string;
  user_id: string;
  category_id: number;
  title: string;
  description: string;
  price: number;
  listing_type: ListingType;
  condition: 'new' | 'used';
  city: string;
  neighborhood: string | null;
  photos: string[];
  status: ListingStatus;
  created_at: string;
  expires_at: string;
  reserved_at: string | null;
  seller: { name: string; city: string | null; created_at: string } | null;
  category: { name: string; icon: string; slug: string } | null;
};

const REASONS = ['Golpe ou fraude', 'Produto proibido', 'Conteúdo ofensivo', 'Anúncio repetido', 'Outro'];
const MAX_WIDTH = 640;

export default function Anuncio() {
  const { id, novo } = useLocalSearchParams<{ id: string; novo?: string }>();
  const userId = useUserId();
  const insets = useSafeAreaInsets();
  const width = Math.min(useWindowDimensions().width, MAX_WIDTH);
  const photoHeight = Math.round(width * 0.8);

  const [item, setItem] = useState<Listing | null | undefined>(undefined);
  const [summary, setSummary] = useState<ProfileSummary | null>(null);
  const [similar, setSimilar] = useState<ListingSummary[]>([]);
  const [recent, setRecent] = useState<ListingSummary[]>([]);
  const [favorite, setFavorite] = useState(false);
  const [busy, setBusy] = useState(false);
  // Acabou de publicar: avisa que deu certo
  const [message, setMessage] = useState(
    novo ? '🎉 Anúncio publicado! Ele já aparece na busca. Compartilhe o link com outras pessoas.' : '',
  );
  const [reporting, setReporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [fullDesc, setFullDesc] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // Botão Comprar: pedido aberto desta pessoa neste anúncio (ou, para o dono, quantos pedidos esperam resposta)
  const [myOrder, setMyOrder] = useState<{
    conversation_id: string;
    status: OrderStatus;
  } | null>(null);
  const [ownerOrders, setOwnerOrders] = useState(0);
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState('');

  const load = useCallback(async () => {
    // Busca o anúncio sozinho e depois o anunciante e a categoria, em consultas separadas:
    // juntar tudo numa consulta só falhava no banco (mais de uma ligação entre anúncios e perfis).
    const { data, error } = await supabase
      .from('listings')
      .select(
        'id,user_id,category_id,title,description,price,listing_type,condition,city,neighborhood,photos,status,created_at,expires_at,reserved_at',
      )
      .eq('id', id)
      .maybeSingle();
    if (error) {
      console.warn('Anúncio:', error.message);
      setItem(undefined);
      setLoadError(true);
      return;
    }
    setLoadError(false);
    if (!data) {
      setItem(null);
      return;
    }
    const [seller, category] = await Promise.all([
      supabase.from('profiles').select('name,city,created_at').eq('id', data.user_id).maybeSingle(),
      supabase.from('categories').select('name,icon,slug').eq('id', data.category_id).maybeSingle(),
    ]);
    const listing = {
      ...data,
      seller: seller.data,
      category: category.data,
    } as Listing;
    setItem(listing);

    getProfileSummary(listing.user_id).then(setSummary);

    // Também podem te interessar: mesma categoria, os da mesma cidade primeiro
    supabase
      .from('listings')
      .select(LISTING_SUMMARY_FIELDS)
      .eq('category_id', listing.category_id)
      .eq('status', 'active')
      .gt('expires_at', new Date().toISOString())
      .neq('id', listing.id)
      .order('bumped_at', { ascending: false })
      .limit(20)
      .then(({ data: rows }) => {
        const list = (rows as ListingSummary[]) ?? [];
        const near = list.filter((l) => l.city === listing.city);
        const far = list.filter((l) => l.city !== listing.city);
        setSimilar([...near, ...far].slice(0, 10));
      });

    // Vistos recentemente: guardados neste aparelho
    const ids = getRecentListings()
      .filter((x) => x !== listing.id)
      .slice(0, 10);
    addRecentListing(listing.id);
    if (ids.length) {
      supabase
        .from('listings')
        .select(LISTING_SUMMARY_FIELDS)
        .in('id', ids)
        .then(({ data: rows }) => {
          const byId = new Map(((rows as ListingSummary[]) ?? []).map((r) => [r.id, r]));
          setRecent(ids.map((x) => byId.get(x)).filter((x): x is ListingSummary => !!x));
        });
    } else setRecent([]);

    if (userId && listing.listing_type === 'sale') {
      supabase
        .from('orders')
        .select('conversation_id,status,buyer_id')
        .eq('listing_id', listing.id)
        .in('status', OPEN_STATUSES)
        .then(({ data: rows }) => {
          const list =
            (rows as
              | {
                  conversation_id: string;
                  status: OrderStatus;
                  buyer_id: string;
                }[]
              | null) ?? [];
          setMyOrder(list.find((r) => r.buyer_id === userId) ?? null);
          setOwnerOrders(listing.user_id === userId ? list.filter((r) => r.status === 'pending').length : 0);
        });
    } else {
      setMyOrder(null);
      setOwnerOrders(0);
    }
    if (userId) {
      const fav = await supabase.from('favorites').select('listing_id').eq('listing_id', id).maybeSingle();
      setFavorite(!!fav.data);
    }
  }, [id, userId]);

  useEffect(() => {
    setPhotoIndex(0);
    setFullDesc(false);
    load();
  }, [load]);

  // Conta uma visita (o banco ignora as visitas do próprio dono)
  useEffect(() => {
    if (id) supabase.rpc('count_view', { p_listing_id: id }).then(() => {});
  }, [id]);

  if (loadError)
    return (
      <View style={{ flex: 1, paddingTop: insets.top + 40 }}>
        <Empty>Não deu para abrir o anúncio agora. Confira a internet e tente de novo.</Empty>
        <View style={{ padding: 16, gap: 10 }}>
          <Button title="Tentar de novo" onPress={load} />
          <Button title="Voltar" variant="outline" onPress={() => (router.canGoBack() ? router.back() : goHome())} />
        </View>
      </View>
    );
  if (item === undefined) return <Loading />;
  if (item === null)
    return (
      <View style={{ flex: 1, paddingTop: insets.top + 40 }}>
        <Empty>Este anúncio não existe mais.</Empty>
        <View style={{ padding: 16 }}>
          <Button title="Ver outros anúncios no Tá Fechado" variant="outline" onPress={goHome} />
        </View>
      </View>
    );

  const listing = item;
  const isOwner = listing.user_id === userId;
  const isSale = listing.listing_type === 'sale';
  const closedLabel = listingClosedLabel(listing.listing_type);
  const sellerName = listing.seller?.name || 'Usuário do Tá Fechado';
  const sellerSince = listing.seller
    ? new Date(listing.seller.created_at).toLocaleDateString('pt-BR', {
        month: 'long',
        year: 'numeric',
      })
    : '';
  const longDesc = (listing.description || '').length > 280;
  const expired = new Date(listing.expires_at).getTime() <= Date.now();
  // Comprador abriu um anúncio que não está mais à venda (ex.: pelos Favoritos ou por um link antigo)
  const unavailable =
    listing.status === 'sold'
      ? `Este anúncio já foi ${closedLabel.toLowerCase()}.`
      : listing.status === 'paused'
        ? 'O anunciante pausou este anúncio por enquanto.'
        : expired
          ? 'Este anúncio expirou e não está mais na busca.'
          : '';

  function needLogin() {
    if (typeof localStorage !== 'undefined') localStorage.setItem('voltar', `/anuncio/${id}`);
    router.push('/entrar' as never);
  }

  function back() {
    if (router.canGoBack()) router.back();
    else goHome();
  }

  function openProfile() {
    if (!userId) return needLogin();
    router.push(`/perfil/${listing.user_id}` as never);
  }

  async function share() {
    const url = adLink(id);
    const text = `${listing.title} · ${formatListingPrice(listing)} no Tá Fechado`;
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

  async function toggleFavorite() {
    if (!userId) return needLogin();
    if (favorite) await supabase.from('favorites').delete().eq('listing_id', id);
    else await supabase.from('favorites').insert({ listing_id: id });
    setFavorite(!favorite);
  }

  async function openChat() {
    if (!userId) return needLogin();
    setBusy(true);
    const { data, error } = await supabase.rpc('start_conversation', {
      p_listing_id: id,
    });
    setBusy(false);
    if (error) setMessage(error.message);
    else router.push(`/chat/${data}`);
  }

  function startBuy() {
    if (!isSale) return;
    if (!userId) return needLogin();
    if (myOrder) return router.push(`/chat/${myOrder.conversation_id}`);
    setBuyError('');
    setBuying(true);
  }

  async function sendOrder() {
    if (!isSale) return;
    setBusy(true);
    const { data, error } = await createOrder(id);
    setBusy(false);
    if (error || !data) {
      setBuyError(error ?? 'Não deu certo. Tente de novo.');
      return;
    }
    setBuying(false);
    router.push(`/chat/${data.conversation_id}${data.existing ? '' : '?pedido=1'}` as never);
  }

  async function setStatus(status: ListingStatus) {
    setMessage('');
    // Reativar um anúncio já vencido volta com mais 30 dias grátis
    const { error } =
      status === 'active' && expired
        ? await supabase.rpc('relist_listing', { p_listing_id: id })
        : await supabase.from('listings').update({ status }).eq('id', id);
    setMessage(
      error
        ? `Não deu certo: ${error.message}`
        : status === 'sold'
          ? `Anúncio marcado como ${closedLabel.toLowerCase()}! 🎉 Ele saiu da busca.`
          : status === 'paused'
            ? 'Anúncio pausado. Ele não aparece na busca até você reativar.'
            : 'Anúncio reativado. Ele já aparece na busca de novo.',
    );
    load();
  }

  async function remove() {
    const { error } = await supabase.from('listings').delete().eq('id', id);
    if (error) {
      setConfirmDelete(false);
      setMessage(`Não deu para apagar: ${error.message}`);
      return;
    }
    if (listing.photos.length) await supabase.storage.from(PHOTO_BUCKET).remove(listing.photos);
    back();
  }

  async function report(reason: string) {
    if (!userId) return needLogin();
    const { error } = await supabase.from('reports').insert({ listing_id: id, reason });
    setReporting(false);
    setMessage(error ? error.message : 'Denúncia enviada. Obrigado por avisar!');
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const s = e.nativeEvent.contentOffset.y > photoHeight - 70;
    if (s !== scrolled) setScrolled(s);
  }

  function onPhotoScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== photoIndex) setPhotoIndex(i);
  }

  const created = new Date(listing.created_at);
  const verb = buyVerb(listing.category?.slug);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{
          paddingBottom: isOwner ? 40 : 130 + insets.bottom,
        }}>
        <View style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>
          {/* Fotos */}
          {listing.photos.length ? (
            <View>
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onScroll={onPhotoScroll}
                scrollEventThrottle={32}>
                {listing.photos.map((p) => (
                  <Image
                    key={p}
                    source={{ uri: photoUrl(p) }}
                    style={{
                      width,
                      height: photoHeight,
                      backgroundColor: colors.border,
                    }}
                    contentFit="cover"
                  />
                ))}
              </ScrollView>
              {listing.photos.length > 1 && (
                <Text style={styles.counter}>
                  📷 {photoIndex + 1}/{listing.photos.length}
                </Text>
              )}
            </View>
          ) : (
            <View style={[styles.noPhoto, { width, height: Math.round(width * 0.6) }]}>
              <Text style={{ fontSize: 40 }}>📷</Text>
            </View>
          )}

          <View style={styles.body}>
            {/* Preço, título e anunciante */}
            <PriceTag size={24}>{formatListingPrice(listing)}</PriceTag>
            <Text style={styles.title}>{listing.title}</Text>
            <Text style={styles.meta}>📍 {[listing.neighborhood, listing.city].filter(Boolean).join(', ')}</Text>
            {!unavailable && !!listing.reserved_at && (
              <View style={[styles.unavailable, { backgroundColor: colors.warnSoft }]}>
                <Text style={[styles.unavailableText, { color: colors.warn }]}>
                  {myOrder?.status === 'accepted'
                    ? '✅ Reservado para você. Combine a entrega no chat.'
                    : isOwner
                      ? '🔒 Reservado: um comprador está combinando a entrega com você.'
                      : '🔒 Reservado para outra pessoa. Você ainda pode conversar com o vendedor.'}
                </Text>
              </View>
            )}
            {!!unavailable && (
              <View style={styles.unavailable}>
                <Text style={styles.unavailableText}>
                  {isOwner
                    ? listing.status === 'sold'
                      ? closedLabel
                      : listing.status === 'paused'
                        ? 'Pausado: não aparece na busca'
                        : 'Expirado: não aparece na busca'
                    : unavailable}
                </Text>
              </View>
            )}

            <Pressable style={styles.sellerRow} onPress={openProfile} accessibilityRole="button">
              <Avatar name={sellerName} size={48} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.sellerName} numberOfLines={1}>
                  {sellerName}
                </Text>
                {!!sellerSince && <Text style={styles.meta}>No Tá Fechado desde {sellerSince}</Text>}
              </View>
              <View style={styles.ratingBox}>
                {summary?.rating != null && summary.reviews > 0 ? (
                  <Text style={styles.ratingText}>
                    {summary.rating.toFixed(1).replace('.', ',')} <Text style={styles.star}>★</Text>
                  </Text>
                ) : (
                  <Text style={[styles.meta, { textAlign: 'center' }]}>Sem{'\n'}avaliações</Text>
                )}
              </View>
            </Pressable>

            {!!message && <Text style={styles.message}>{message}</Text>}

            {/* Ações do dono */}
            {isOwner && (
              <View style={{ gap: 10 }}>
                <Text style={styles.meta}>
                  {new Date(listing.expires_at).getTime() > Date.now()
                    ? `Seu anúncio fica no ar por mais ${daysLeft(listing.expires_at)} dias.`
                    : 'Seu anúncio expirou. Anuncie de novo em Conta › Meus anúncios.'}
                </Text>
                {ownerOrders > 0 && (
                  <Button
                    title={`🛒 ${ownerOrders} ${ownerOrders === 1 ? 'pedido de compra esperando' : 'pedidos de compra esperando'} resposta`}
                    onPress={() => router.push('/conta/pedidos?aba=vendas' as never)}
                  />
                )}
                <Button title="🔗 Compartilhar anúncio" onPress={share} />
                {listing.status === 'active' && !expired && (
                  <Button
                    title="⭐ Destacar ou subir"
                    variant="outline"
                    onPress={() => router.push(`/conta/destacar/${id}?modo=destacar` as never)}
                  />
                )}
                <Button
                  title="✏️ Editar anúncio"
                  variant="outline"
                  onPress={() => router.push(`/conta/editar/${id}` as never)}
                />
                {listing.status !== 'sold' && (
                  <Button title={`Marcar como ${closedLabel.toLowerCase()}`} variant="outline" onPress={() => setStatus('sold')} />
                )}
                {listing.status === 'active' && !expired ? (
                  <Button title="Pausar anúncio" variant="outline" onPress={() => setStatus('paused')} />
                ) : (
                  <Button
                    title={expired ? 'Renovar grátis por 30 dias' : 'Reativar anúncio'}
                    variant="outline"
                    onPress={() => setStatus('active')}
                  />
                )}
                <Button
                  title={confirmDelete ? 'Toque de novo para apagar de vez' : 'Apagar anúncio'}
                  variant="danger"
                  onPress={() => (confirmDelete ? remove() : setConfirmDelete(true))}
                />
              </View>
            )}

            {/* Descrição */}
            {!!listing.description && (
              <View style={styles.section}>
                <Text style={styles.h2}>Descrição</Text>
                <Text style={styles.desc} numberOfLines={fullDesc || !longDesc ? undefined : 6}>
                  {listing.description}
                </Text>
                {longDesc && (
                  <Text style={styles.link} onPress={() => setFullDesc(!fullDesc)}>
                    {fullDesc ? 'Mostrar menos' : 'Ver descrição completa'}
                  </Text>
                )}
              </View>
            )}

            {/* Detalhes */}
            <View style={styles.section}>
              <Text style={styles.h2}>Detalhes</Text>
              <Detail
                label="Categoria"
                value={listing.category ? `${listing.category.icon} ${listing.category.name}` : '—'}
              />
              <Detail label="Tipo de anúncio" value={listingTypeLabel(listing.listing_type)} />
              <Detail label="Condição" value={listing.condition === 'new' ? 'Novo' : 'Usado'} />
              <Detail label="Bairro" value={listing.neighborhood || '—'} />
              <Detail label="Cidade" value={listing.city} />
            </View>
          </View>

          {/* Também podem te interessar */}
          {similar.length > 0 && <Shelf title="Também podem te interessar" items={similar} />}

          <View style={styles.body}>
            {/* Sobre o anunciante */}
            <View style={styles.section}>
              <Text style={styles.h2}>Sobre o anunciante</Text>
              <View style={styles.aboutCard}>
                <View
                  style={{
                    flexDirection: 'row',
                    gap: 14,
                    alignItems: 'center',
                  }}>
                  <Avatar name={sellerName} size={64} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.verified}>✓ E-MAIL CONFIRMADO</Text>
                    <Text style={[styles.sellerName, { fontSize: 18 }]}>{sellerName}</Text>
                  </View>
                </View>

                <View style={{ gap: 8 }}>
                  {!!sellerSince && <Text style={styles.aboutLine}>📅 No Tá Fechado desde {sellerSince}</Text>}
                  <Text style={styles.aboutLine}>📍 {listing.seller?.city || listing.city}</Text>
                </View>

                <Button title="Ver perfil do anunciante" variant="outline" onPress={openProfile} />

                <View style={styles.divider} />

                <Text style={styles.h3}>Histórico no Tá Fechado</Text>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}>
                  {summary?.rating != null && summary.reviews > 0 ? (
                    <>
                      <Text style={[styles.sellerName, { fontSize: 18 }]}>
                        {summary.rating.toFixed(1).replace('.', ',')}
                      </Text>
                      <Text style={[styles.star, { fontSize: 18 }]}>{stars(summary.rating)}</Text>
                      <Text style={styles.link} onPress={openProfile}>
                        {plural(summary.reviews, 'avaliação', 'avaliações')}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.meta}>Ainda sem avaliações</Text>
                  )}
                </View>
                <View style={styles.stats}>
                  <Stat value={summary?.sold ?? 0} label={'Negócios\nconcluídos'} />
                  <Stat value={summary?.active ?? 0} label={'Anúncios\nno ar'} />
                </View>
              </View>
            </View>

            {/* Segurança */}
            <View style={styles.tip}>
              <Text style={[styles.h3, { marginBottom: 4 }]}>🛡️ Dica de segurança</Text>
              <Text style={styles.tipText}>
                {isSale ? 'Combine a entrega em um lugar público e movimentado. Veja o produto antes de pagar e nunca pague adiantado.' : listing.listing_type === 'donation' ? 'Combine a retirada em um lugar público. Não pague taxas para receber uma doação.' : 'Combine a troca em um lugar público e confira os itens antes de entregá-los.'}
              </Text>
            </View>
          </View>

          {/* Vistos recentemente */}
          {recent.length > 0 && <Shelf title="Vistos recentemente" items={recent} />}

          <View style={styles.body}>
            {!isOwner &&
              (reporting ? (
                <View style={styles.wrap}>
                  {REASONS.map((r) => (
                    <Chip key={r} label={r} onPress={() => report(r)} />
                  ))}
                  <Chip label="Cancelar" onPress={() => setReporting(false)} />
                </View>
              ) : (
                <Text style={styles.meta}>
                  Algo errado com este anúncio?{' '}
                  <Text style={{ color: colors.danger, fontWeight: '700' }} onPress={() => setReporting(true)}>
                    Denunciar
                  </Text>
                </Text>
              ))}
            <Text style={styles.meta}>
              Publicado em {created.toLocaleDateString('pt-BR')} às{' '}
              {created.toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Barra do topo, sempre visível: discreta sobre a foto, sólida ao descer */}
      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + 8 },
          scrolled && {
            backgroundColor: colors.card,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          },
        ]}>
        <RoundButton label="Voltar" onPress={back} solid={scrolled}>
          <Icon name="back" color={scrolled ? colors.text : '#fff'} />
        </RoundButton>
        <Text style={[styles.topTitle, { opacity: scrolled ? 1 : 0 }]} numberOfLines={1}>
          {listing.title}
        </Text>
        {!isOwner && (
          <RoundButton label={favorite ? 'Tirar dos favoritos' : 'Favoritar'} onPress={toggleFavorite} solid={scrolled}>
            <Icon name="heart" color={favorite ? '#FF4D6D' : scrolled ? colors.text : '#fff'} filled={favorite} />
          </RoundButton>
        )}
        <RoundButton label="Compartilhar" onPress={share} solid={scrolled}>
          <Icon name="share" color={scrolled ? colors.text : '#fff'} />
        </RoundButton>
      </View>

      {/* Barra de baixo fixa para quem quer comprar */}
      {isSale && <BuySheet
        visible={buying}
        verb={verb}
        title={listing.title}
        price={listing.price}
        photo={listing.photos[0]}
        sellerName={sellerName}
        busy={busy}
        error={buyError}
        onClose={() => setBuying(false)}
        onConfirm={sendOrder}
      />}

      {!isOwner && (
        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
          <View style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>
            {unavailable ? (
              <Button
                title={listing.status === 'sold' ? `Anúncio ${closedLabel.toLowerCase()}` : 'Anúncio indisponível'}
                onPress={openChat}
                disabled
              />
            ) : !isSale ? (
              <Button title={listing.listing_type === 'donation' ? '💬 Conversar sobre a doação' : '💬 Propor troca pelo chat'} onPress={openChat} loading={busy} />
            ) : (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button
                  title={userId ? '💬 Chat' : '💬 Conversar'}
                  variant="outline"
                  onPress={openChat}
                  loading={busy && !buying}
                  style={{ flex: 1 }}
                />
                <Button
                  title={
                    myOrder
                      ? myOrder.status === 'accepted'
                        ? '✅ Minha reserva'
                        : '🛒 Meu pedido'
                      : listing.reserved_at
                        ? '🔒 Reservado'
                        : `🛒 ${verb}`
                  }
                  onPress={startBuy}
                  disabled={!myOrder && !!listing.reserved_at}
                  style={{ flex: 1.4 }}
                />
              </View>
            )}
            {isSale && !unavailable && !myOrder && !listing.reserved_at && (
              <Text style={styles.payHint}>Pagamento na entrega, em mãos. Nada é cobrado pelo app.</Text>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function RoundButton({
  children,
  onPress,
  label,
  solid,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
  solid: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.round,
        solid ? { backgroundColor: 'transparent' } : { backgroundColor: 'rgba(11,27,51,0.45)' },
        pressed && { opacity: 0.6 },
      ]}>
      {children}
    </Pressable>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={[styles.meta, { fontSize: 15, flex: 1 }]}>{label}</Text>
      <Text style={[styles.detailValue, { flex: 1 }]}>{value}</Text>
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ fontSize: 24, fontWeight: '900', color: colors.text }}>{value}</Text>
      <Text style={styles.meta}>{label}</Text>
    </View>
  );
}

function Shelf({ title, items }: { title: string; items: ListingSummary[] }) {
  return (
    <View style={{ gap: 12, marginTop: 24 }}>
      <Text style={[styles.h2, { paddingHorizontal: 16 }]}>{title}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
        {items.map((i) => (
          <MiniCard key={i.id} item={i} />
        ))}
      </ScrollView>
    </View>
  );
}

function stars(rating: number) {
  const full = Math.round(rating);
  return '★'.repeat(full) + '☆'.repeat(5 - full);
}

// Endereço do anúncio para mandar a outras pessoas (ex.: https://tafechado.app/anuncio/abc)
function adLink(id: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const base = window.location.pathname.replace(/\/anuncio\/.*$/, '');
    return `${window.location.origin}${base}/anuncio/${id}`;
  }
  return `https://tafechado.app/anuncio/${id}`;
}

function goHome() {
  router.replace('/' as never);
}

const styles = StyleSheet.create({
  noPhoto: {
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    backgroundColor: 'rgba(11,27,51,0.6)',
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  body: { paddingHorizontal: 16, paddingTop: 16, gap: 10 },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 28,
  },
  meta: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  unavailable: {
    backgroundColor: colors.warnSoft,
    padding: 12,
    borderRadius: 12,
  },
  unavailableText: { color: colors.warn, fontWeight: '800', fontSize: 15 },
  message: {
    color: colors.text,
    backgroundColor: colors.primarySoft,
    padding: 12,
    borderRadius: 12,
    overflow: 'hidden',
  },
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    marginTop: 4,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  sellerName: { fontSize: 16, fontWeight: '800', color: colors.text },
  ratingBox: {
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
    paddingLeft: 12,
    minWidth: 64,
    alignItems: 'center',
  },
  ratingText: { fontSize: 16, fontWeight: '800', color: colors.text },
  star: { color: '#F5A623' },
  section: { gap: 10, marginTop: 14 },
  h2: { fontSize: 20, fontWeight: '800', color: colors.text },
  h3: { fontSize: 16, fontWeight: '800', color: colors.text },
  desc: { fontSize: 15, color: colors.text, lineHeight: 22 },
  link: { color: colors.primaryText, fontWeight: '700', fontSize: 15 },
  detail: { flexDirection: 'row', paddingVertical: 4 },
  detailValue: { fontSize: 15, fontWeight: '700', color: colors.text },
  aboutCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 14,
  },
  verified: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.ok,
    letterSpacing: 0.5,
  },
  aboutLine: { fontSize: 15, color: colors.text },
  divider: { height: 1, backgroundColor: colors.border },
  stats: { flexDirection: 'row', gap: 12 },
  tip: {
    backgroundColor: colors.warnSoft,
    borderRadius: 14,
    padding: 14,
    marginTop: 14,
  },
  tipText: { color: colors.text, fontSize: 14, lineHeight: 20 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  topTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: colors.text },
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payHint: {
    marginTop: 6,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
