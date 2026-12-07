import { Stack, useLocalSearchParams } from 'expo-router';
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

import { ReviewBox } from '@/components/review-box';
import { colors } from '@/components/ui';
import { useUserId } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { refreshUnread } from '@/lib/unread';

type Message = {
  id: number;
  sender_id: string;
  body: string;
  created_at: string;
  read_at?: string | null;
  // Só no aparelho de quem mandou, enquanto a mensagem ainda vai para o servidor
  status?: 'sending' | 'failed';
};

const FIELDS: string = 'id,sender_id,body,created_at,read_at';
const FIELDS_OLD: string = 'id,sender_id,body,created_at'; // se o banco ainda não tiver a coluna read_at

// Marca como vistas as mensagens da outra pessoa, só se a tela estiver aberta na frente
function markRead(conversationId: string) {
  if (AppState.currentState !== 'active') return;
  supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId }).then(() => refreshUnread());
}

// ✓ enviado · ✓✓ azul visto · relógio enviando · ! não enviada (estilo WhatsApp)
function Ticks({ msg }: { msg: Message }) {
  if (msg.status === 'sending') return <Text style={[styles.tick, styles.tickSent]}>🕓</Text>;
  if (msg.status === 'failed') return <Text style={[styles.tick, styles.tickFailed]}>!</Text>;
  if (msg.read_at) return <Text style={[styles.tick, styles.tickDouble, styles.tickRead]}>✓✓</Text>;
  return <Text style={[styles.tick, styles.tickSent]}>✓</Text>;
}

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useUserId();
  const [messages, setMessages] = useState<Message[]>([]);
  const [title, setTitle] = useState('Conversa');
  const [text, setText] = useState('');
  const listRef = useRef<FlatList<Message>>(null);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  useEffect(() => {
    supabase
      .from('conversations')
      .select('listing:listings(title)')
      .eq('id', id)
      .single()
      .then(({ data }) => {
        const listing = data?.listing as unknown as { title: string } | null;
        if (listing) setTitle(listing.title);
      });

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
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
        (payload) => {
          const msg = payload.new as Message;
          setMessages((list) => (list.some((m) => m.id === msg.id) ? list : [...list, msg]));
          if (msg.sender_id !== userIdRef.current) markRead(id);
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
        (payload) => {
          const msg = payload.new as Message;
          setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, read_at: msg.read_at } : m)));
        },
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
      { id: tempId, sender_id: userId, body, created_at: new Date().toISOString(), status: 'sending' },
    ]);
    deliver(tempId, body);
  }

  function retry(msg: Message) {
    setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, status: 'sending' as const } : m)));
    deliver(msg.id, msg.body);
  }

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
      <Stack.Screen options={{ title }} />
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
          renderItem={({ item }) => {
            const mine = item.sender_id === userId;
            return (
              <Pressable
                disabled={item.status !== 'failed'}
                onPress={() => retry(item)}
                style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                <Text style={{ color: mine ? '#fff' : colors.text, fontSize: 15 }}>{item.body}</Text>
                <View style={styles.meta}>
                  {item.status === 'failed' && (
                    <Text style={[styles.time, { color: '#fff', fontWeight: '700' }]}>Não enviada. Toque para tentar de novo</Text>
                  )}
                  <Text style={[styles.time, { color: mine ? 'rgba(255,255,255,0.8)' : colors.muted }]}>
                    {new Date(item.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                  {mine && <Ticks msg={item} />}
                </View>
              </Pressable>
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
          />
          <Pressable style={styles.send} onPress={send}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>Enviar</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '80%', padding: 10, borderRadius: 12 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  meta: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 4, marginTop: 4 },
  time: { fontSize: 10 },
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
  send: { backgroundColor: colors.primary, borderRadius: 20, paddingHorizontal: 16, justifyContent: 'center' },
});
