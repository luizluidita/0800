import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OrderPanel } from '@/components/order-panel';
import { ReviewBox } from '@/components/review-box';
import { colors, PriceTag } from '@/components/ui';
import { useUserId } from '@/lib/auth';
import { formatPrice } from '@/lib/format';
import { photoUrl, supabase } from '@/lib/supabase';
import { isExpired, type ListingStatus } from '@/lib/types';
import { refreshUnread } from '@/lib/unread';

type Message = {
  id: number;
  sender_id: string;
  body: string;
  created_at: string;
  read_at?: string | null;
  kind?: 'text' | 'order';
  // Só no aparelho de quem mandou, enquanto a mensagem ainda vai para o servidor
  status?: 'sending' | 'failed';
};

const FIELDS: string = 'id,sender_id,body,created_at,read_at,kind';
const FIELDS_OLD: string = 'id,sender_id,body,created_at'; // se o banco ainda não tiver as colunas novas

// Marca como vistas as mensagens da outra pessoa, só se a tela estiver aberta na frente
function markRead(conversationId: string) {
  if (AppState.currentState !== 'active') return;
  supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId }).then(() => refreshUnread());
}

type ChatListing = {
  id: string;
  title: string;
  price: number;
  photos: string[];
  status: ListingStatus;
  expires_at: string;
  reserved_at?: string | null;
  is_seed?: boolean;
};

// "Hoje", "Ontem" ou a data, para separar as mensagens por dia
function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Hoje';
  if (d.toDateString() === yesterday.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}

// ✓ enviado · ✓✓ azul visto · relógio enviando · ! não enviada (estilo WhatsApp)
function Ticks({ msg }: { msg: Message }) {
  if (msg.status === 'sending') return <Text style={[styles.tick, styles.tickSent]}>🕓</Text>;
  if (msg.status === 'failed') return <Text style={[styles.tick, styles.tickFailed]}>!</Text>;
  if (msg.read_at) return <Text style={[styles.tick, styles.tickDouble, styles.tickRead]}>✓✓</Text>;
  return <Text style={[styles.tick, styles.tickSent]}>✓</Text>;
}

export default function Chat() {
  const { id, pedido } = useLocalSearchParams<{
    id: string;
    pedido?: string;
  }>();
  const userId = useUserId();
  const [messages, setMessages] = useState<Message[]>([]);
  const [title, setTitle] = useState('Conversa');
  const [listing, setListing] = useState<ChatListing | null>(null);
  const [buyerId, setBuyerId] = useState('');
  const [text, setText] = useState('');
  const [otherName, setOtherName] = useState('');
  // Muda quando chega um aviso de pedido: a caixa do pedido recarrega
  const [orderKey, setOrderKey] = useState(0);
  // Acabou de tocar em Comprar no anúncio
  const [sent, setSent] = useState(pedido === '1');
  const listRef = useRef<FlatList<Message>>(null);
  const reloadListing = useRef<() => void>(() => {});
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  useEffect(() => {
    // Nome da outra pessoa no topo e o anúncio logo abaixo (toque para abrir)
    const loadHeader = async () => {
      const query = (seedField: string) => supabase.from('conversations')
        .select(`buyer_id,listing:listings(id,title,price,photos,status,expires_at,reserved_at${seedField}),` +
          'buyer:profiles!conversations_buyer_id_fkey(name),seller:profiles!conversations_seller_id_fkey(name)')
        .eq('id', id).maybeSingle();
      let result = await query(',is_seed');
      // Compatibilidade com banco anterior aos anúncios iniciais: chat normal continua,
      // mas canNegotiate exige is_seed=false confirmado.
      if (result.error) result = await query('');
      const c = result.data as unknown as {
        buyer_id: string;
        listing: ChatListing | null;
        buyer: { name: string } | null;
        seller: { name: string } | null;
      } | null;
      if (!c) return;
      const iAmBuyer = c.buyer_id === userIdRef.current;
      const other = iAmBuyer ? c.seller?.name : c.buyer?.name;
      setTitle(other || c.listing?.title || 'Conversa');
      setOtherName(other || (iAmBuyer ? 'o vendedor' : 'o comprador'));
      setListing(c.listing);
      setBuyerId(c.buyer_id);
    };
    loadHeader();
    reloadListing.current = loadHeader;

    const load = async () => {
      let res = await supabase.from('messages').select(FIELDS).eq('conversation_id', id).order('created_at');
      if (res.error) {
        res = await supabase.from('messages').select(FIELDS_OLD).eq('conversation_id', id).order('created_at');
      }
      setMessages((res.data as Message[] | null) ?? []);
      markRead(id);
    };
    load();

    // Recebe mensagens novas e o "visto" na hora
    const channel = supabase
      .channel(`chat-${id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${id}`,
        },
        (payload) => {
          const msg = payload.new as Message;
          setMessages((list) => (list.some((m) => m.id === msg.id) ? list : [...list, msg]));
          if (msg.sender_id !== userIdRef.current) markRead(id);
          if (msg.kind === 'order') setOrderKey((k) => k + 1);
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${id}`,
        },
        (payload) => {
          const msg = payload.new as Message;
          setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, read_at: msg.read_at } : m)));
        },
      )
      // Pedido mudou (aceito, cancelado, entrega combinada...)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `conversation_id=eq.${id}`,
        },
        () => { setOrderKey((k) => k + 1); reloadListing.current(); },
      )
      .subscribe();

    // Voltou para o app/aba com a conversa aberta: marca como visto
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') markRead(id);
    });

    return () => {
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [id]);

  async function deliver(tempId: number, body: string) {
    let res = await supabase.from('messages').insert({ conversation_id: id, body }).select(FIELDS).single();
    if (res.error) {
      // Banco ainda sem a coluna read_at: o pedido falha inteiro (nada é gravado), então manda de novo sem ela
      res = await supabase.from('messages').insert({ conversation_id: id, body }).select(FIELDS_OLD).single();
    }
    const data = res.data as Message | null;
    setMessages((list) => {
      if (!data) return list.map((m) => (m.id === tempId ? { ...m, status: 'failed' as const } : m));
      const withoutTemp = list.filter((m) => m.id !== tempId);
      return withoutTemp.some((m) => m.id === data.id) ? withoutTemp : [...withoutTemp, data];
    });
  }

  function send() {
    const body = text.trim();
    if (!body || !userId) return;
    setText('');
    const tempId = -Date.now();
    setMessages((list) => [
      ...list,
      {
        id: tempId,
        sender_id: userId,
        body,
        created_at: new Date().toISOString(),
        status: 'sending',
      },
    ]);
    deliver(tempId, body);
  }

  function retry(msg: Message) {
    setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, status: 'sending' as const } : m)));
    deliver(msg.id, msg.body);
  }

  const listingNote = !listing
    ? ''
    : listing.status === 'sold'
      ? 'Vendido'
      : listing.status === 'paused'
        ? 'Pausado'
        : isExpired(listing)
          ? 'Expirado'
          : listing.reserved_at
            ? 'Reservado'
            : '';

  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => setSent(false), 8000);
    return () => clearTimeout(t);
  }, [sent]);

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
      <Stack.Screen options={{ title }} />
      {listing && (
        <Pressable
          style={({ pressed }) => [styles.listing, pressed && { opacity: 0.7 }]}
          onPress={() => router.push(`/anuncio/${listing.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`Abrir anúncio ${listing.title}`}>
          {photoUrl(listing.photos[0]) ? (
            <Image source={{ uri: photoUrl(listing.photos[0]) }} style={styles.listingPhoto} contentFit="cover" />
          ) : (
            <View style={[styles.listingPhoto, { alignItems: 'center', justifyContent: 'center' }]}>
              <Text>📷</Text>
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text style={styles.listingTitle} numberOfLines={1}>
              {listing.title}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <PriceTag size={13}>{formatPrice(listing.price)}</PriceTag>
              {!!listingNote && <Text style={styles.listingNote}>{listingNote}</Text>}
            </View>
          </View>
          <Text style={{ color: colors.muted, fontSize: 18 }}>›</Text>
        </Pressable>
      )}
      {sent && (
        <Text style={styles.sent} onPress={() => setSent(false)}>
          ✅ Pedido enviado! {otherName ? `${otherName} foi avisado` : 'O vendedor foi avisado'} e vai responder aqui.
        </Text>
      )}
      <OrderPanel
        key={id}
        conversationId={id}
        userId={userId}
        isBuyer={!!userId && userId === buyerId}
        canNegotiate={!!listing && listing.is_seed === false && listing.status === 'active' && !isExpired(listing) && !listing.reserved_at}
        otherName={otherName || 'a outra pessoa'}
        refreshKey={orderKey}
        onChanged={() => reloadListing.current()}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 12, gap: 6 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <Text style={styles.empty}>Mande a primeira mensagem. Ex.: "Olá! Ainda está disponível?"</Text>
          }
          renderItem={({ item, index }) => {
            const mine = item.sender_id === userId;
            const isOrder = item.kind === 'order';
            const prev = messages[index - 1];
            const newDay =
              !prev || new Date(prev.created_at).toDateString() !== new Date(item.created_at).toDateString();
            return (
              <View style={{ gap: 6 }}>
                {newDay && <Text style={styles.day}>{dayLabel(item.created_at)}</Text>}
                <Pressable
                  disabled={item.status !== 'failed'}
                  onPress={() => retry(item)}
                  style={[styles.bubble, mine ? styles.mine : styles.theirs, isOrder && styles.orderBubble]}>
                  {isOrder && <Text style={styles.orderLabel}>PEDIDO DE COMPRA</Text>}
                  <Text
                    style={{
                      color: mine && !isOrder ? '#fff' : colors.text,
                      fontSize: 15,
                    }}>
                    {item.body}
                  </Text>
                  <View style={styles.meta}>
                    {item.status === 'failed' && (
                      <Text style={[styles.time, { color: '#fff', fontWeight: '700' }]}>
                        Não enviada. Toque para tentar de novo
                      </Text>
                    )}
                    <Text
                      style={[
                        styles.time,
                        {
                          color: mine && !isOrder ? 'rgba(255,255,255,0.8)' : colors.muted,
                        },
                      ]}>
                      {new Date(item.created_at).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                    {mine && !isOrder && <Ticks msg={item} />}
                  </View>
                </Pressable>
              </View>
            );
          }}
        />
        <ReviewBox conversationId={id} />
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="Escreva uma mensagem"
            placeholderTextColor={colors.muted}
            multiline
            onKeyPress={(e) => {
              // No computador: Enter envia, Shift+Enter pula linha (como no WhatsApp Web)
              const ev = e.nativeEvent as { key: string; shiftKey?: boolean };
              if (Platform.OS === 'web' && ev.key === 'Enter' && !ev.shiftKey) {
                (e as unknown as { preventDefault: () => void }).preventDefault();
                send();
              }
            }}
          />
          <Pressable style={[styles.send, !text.trim() && { opacity: 0.5 }]} onPress={send} disabled={!text.trim()}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>Enviar</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  listing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  listingPhoto: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: colors.border,
  },
  listingTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  listingNote: { fontSize: 12, fontWeight: '800', color: colors.accent },
  day: {
    alignSelf: 'center',
    marginVertical: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.chip,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  sent: {
    marginHorizontal: 12,
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.okSoft,
    color: colors.ok,
    fontWeight: '700',
    fontSize: 14,
  },
  // Aviso automático do pedido: etiqueta amarela, dos dois lados
  orderBubble: {
    backgroundColor: colors.warnSoft,
    borderWidth: 1,
    borderColor: colors.tag,
    maxWidth: '88%',
  },
  orderLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: colors.warn,
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  empty: {
    textAlign: 'center',
    color: colors.muted,
    fontSize: 14,
    marginTop: 24,
    paddingHorizontal: 24,
  },
  bubble: { maxWidth: '80%', padding: 10, borderRadius: 12 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 4,
    marginTop: 4,
  },
  time: { fontSize: 11 },
  tick: { fontSize: 14, fontWeight: '700', lineHeight: 16 },
  tickDouble: { letterSpacing: -4, paddingRight: 4 },
  tickSent: { color: 'rgba(255,255,255,0.85)', fontSize: 13 },
  // Azul-claro bem vivo para aparecer sobre o balão azul (no WhatsApp o fundo é verde)
  tickRead: { color: '#7CF3FF' },
  tickFailed: { color: '#FFC83D', fontSize: 14 },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    padding: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.bg,
    borderRadius: 20,
    fontSize: 15,
    color: colors.text,
  },
  send: {
    backgroundColor: colors.primary,
    borderRadius: 20,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
});
