import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, PriceTag } from '@/components/ui';
import { refreshSeedUnread, type SeedInboxRow } from '@/lib/admin';
import { formatPrice } from '@/lib/format';
import { photoUrl, supabase } from '@/lib/supabase';

type Message = {
  id: number;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
  kind: 'text' | 'order';
  status?: 'sending' | 'failed';
};

// Respostas prontas: um toque e já vai
const QUICK = [
  'Oi! Infelizmente já vendi, desculpa 😕',
  'Oi! Não está mais disponível. Obrigado pelo interesse!',
  'Oi! Já foi reservado para outra pessoa, desculpa.',
];

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Hoje';
  if (d.toDateString() === yesterday.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

/** Conversa de uma conta inicial: o administrador responde como o vendedor. */
export default function SeedChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SeedInboxRow | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const listRef = useRef<FlatList<Message>>(null);

  const loadInfo = useCallback(async () => {
    const { data } = await supabase.rpc('admin_seed_inbox');
    setInfo(((data as SeedInboxRow[] | null) ?? []).find((r) => r.conversation_id === id) ?? null);
  }, [id]);

  const loadMessages = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_seed_messages', { p_conversation_id: id });
    if (error) return setNote(error.message);
    setMessages((list) => {
      const fresh = (data as Message[] | null) ?? [];
      // Mantém na tela as que ainda estão indo
      return [...fresh, ...list.filter((m) => m.status && !fresh.some((f) => f.body === m.body && f.id > 0))];
    });
    // Abriu a conversa: o comprador vê ✓✓ azul
    await supabase.rpc('admin_seed_mark_read', { p_conversation_id: id });
    refreshSeedUnread({ silent: true });
  }, [id]);

  useEffect(() => {
    loadInfo();
    loadMessages();
    const t = setInterval(() => {
      loadMessages();
      loadInfo();
    }, 8_000);
    return () => clearInterval(t);
  }, [loadInfo, loadMessages]);

  async function send(body: string) {
    const clean = body.trim();
    if (!clean) return;
    setText('');
    const tempId = -Date.now();
    setMessages((list) => [
      ...list,
      { id: tempId, sender_id: info?.seller_id ?? '', body: clean, created_at: new Date().toISOString(), read_at: null, kind: 'text', status: 'sending' },
    ]);
    const { data, error } = await supabase.rpc('admin_seed_send', { p_conversation_id: id, p_body: clean });
    const sent = ((data as Message[] | null) ?? [])[0];
    setMessages((list) =>
      error || !sent ? list.map((m) => (m.id === tempId ? { ...m, status: 'failed' as const } : m)) : [...list.filter((m) => m.id !== tempId), sent],
    );
    refreshSeedUnread({ silent: true });
    loadInfo();
  }

  async function act(kind: 'decline' | 'sold' | 'active') {
    if (!info) return;
    setBusy(true);
    setNote('');
    const { error } =
      kind === 'decline'
        ? await supabase.rpc('admin_seed_decline_order', { p_conversation_id: id })
        : await supabase.rpc('admin_seed_listing_status', { p_listing_id: info.listing_id, p_status: kind });
    setBusy(false);
    if (error) return setNote(error.message);
    setNote(kind === 'decline' ? 'Pedido recusado. O comprador foi avisado no chat.' : kind === 'sold' ? 'Anúncio marcado como vendido (saiu da busca).' : 'Anúncio ativo de novo.');
    loadInfo();
    loadMessages();
  }

  const sellerId = info?.seller_id;
  const cover = photoUrl(info?.listing_photo);

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
      <Stack.Screen options={{ title: info?.buyer_name || 'Conversa' }} />
      {info && (
        <View style={styles.top}>
          <Pressable style={styles.listing} onPress={() => router.push(`/anuncio/${info.listing_id}`)} accessibilityRole="button">
            {cover ? <Image source={{ uri: cover }} style={styles.photo} contentFit="cover" /> : <View style={styles.photo} />}
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={styles.title} numberOfLines={1}>
                {info.listing_title}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <PriceTag size={13}>{formatPrice(info.listing_price)}</PriceTag>
                {info.listing_status !== 'active' && (
                  <Text style={styles.status}>{info.listing_status === 'sold' ? 'Vendido' : 'Pausado'}</Text>
                )}
              </View>
            </View>
          </Pressable>
          <Text style={styles.as}>
            Você está respondendo como <Text style={{ fontWeight: '800', color: colors.text }}>{info.seller_name}</Text> (conta inicial).
          </Text>
          <View style={styles.actions}>
            {!!info.open_order_status && (
              <Pressable style={[styles.action, styles.actionDanger]} disabled={busy} onPress={() => act('decline')}>
                <Text style={[styles.actionText, { color: '#fff' }]}>Recusar pedido</Text>
              </Pressable>
            )}
            {info.listing_status === 'active' ? (
              <Pressable style={styles.action} disabled={busy} onPress={() => act('sold')}>
                <Text style={styles.actionText}>Marcar como vendido</Text>
              </Pressable>
            ) : (
              <Pressable style={styles.action} disabled={busy} onPress={() => act('active')}>
                <Text style={styles.actionText}>Reativar anúncio</Text>
              </Pressable>
            )}
          </View>
          {!!note && <Text style={styles.note}>{note}</Text>}
        </View>
      )}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 12, gap: 6 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          renderItem={({ item, index }) => {
            const mine = item.sender_id === sellerId;
            const isOrder = item.kind === 'order';
            const prev = messages[index - 1];
            const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(item.created_at).toDateString();
            return (
              <View style={{ gap: 6 }}>
                {newDay && <Text style={styles.day}>{dayLabel(item.created_at)}</Text>}
                <View style={[styles.bubble, mine ? styles.mine : styles.theirs, isOrder && styles.orderBubble]}>
                  {isOrder && <Text style={styles.orderLabel}>PEDIDO DE COMPRA</Text>}
                  <Text style={{ color: mine && !isOrder ? '#fff' : colors.text, fontSize: 15 }}>{item.body}</Text>
                  <Text style={[styles.time, { color: mine && !isOrder ? 'rgba(255,255,255,0.8)' : colors.muted }]}>
                    {item.status === 'sending'
                      ? 'enviando…'
                      : item.status === 'failed'
                        ? 'não enviada'
                        : new Date(item.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) +
                          (mine && !isOrder ? (item.read_at ? ' ✓✓ visto' : ' ✓') : '')}
                  </Text>
                </View>
              </View>
            );
          }}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.quick} keyboardShouldPersistTaps="handled">
          {QUICK.map((q) => (
            <Pressable key={q} style={styles.chip} onPress={() => send(q)}>
              <Text style={styles.chipText}>{q}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder={info ? `Responder como ${info.seller_name.split(' ')[0]}` : 'Escreva uma mensagem'}
            placeholderTextColor={colors.muted}
            multiline
            onKeyPress={(e) => {
              const ev = e.nativeEvent as { key: string; shiftKey?: boolean };
              if (Platform.OS === 'web' && ev.key === 'Enter' && !ev.shiftKey) {
                (e as unknown as { preventDefault: () => void }).preventDefault();
                send(text);
              }
            }}
          />
          <Pressable style={[styles.send, !text.trim() && { opacity: 0.5 }]} onPress={() => send(text)} disabled={!text.trim()}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>Enviar</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 10 },
  listing: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 8 },
  photo: { width: 44, height: 44, borderRadius: 8, backgroundColor: colors.border },
  title: { fontSize: 14, fontWeight: '700', color: colors.text },
  status: { fontSize: 12, fontWeight: '800', color: colors.accent },
  as: { marginHorizontal: 12, marginTop: 8, color: colors.muted, fontSize: 13 },
  actions: { flexDirection: 'row', gap: 8, marginHorizontal: 12, marginTop: 8, flexWrap: 'wrap' },
  action: { borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.bg },
  actionDanger: { backgroundColor: colors.danger, borderColor: colors.danger },
  actionText: { fontWeight: '700', fontSize: 13, color: colors.text },
  note: { marginHorizontal: 12, marginTop: 8, color: colors.ok, fontWeight: '700', fontSize: 13 },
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
  bubble: { maxWidth: '80%', padding: 10, borderRadius: 12 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  orderBubble: { backgroundColor: colors.warnSoft, borderWidth: 1, borderColor: colors.tag, maxWidth: '88%' },
  orderLabel: { fontSize: 10, fontWeight: '900', color: colors.warn, letterSpacing: 0.5, marginBottom: 3 },
  time: { fontSize: 10, alignSelf: 'flex-end', marginTop: 4 },
  quick: { gap: 8, paddingHorizontal: 8, paddingVertical: 8 },
  chip: { alignSelf: 'center', backgroundColor: colors.primarySoft, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { color: colors.primaryText, fontWeight: '700', fontSize: 13 },
  inputRow: { flexDirection: 'row', gap: 8, padding: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card },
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
  send: { backgroundColor: colors.primary, borderRadius: 20, paddingHorizontal: 16, justifyContent: 'center' },
});
