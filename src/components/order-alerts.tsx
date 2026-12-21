import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OFFER_ORDER_FIELDS, ORDER_FIELDS, proposer, type Order } from '@/lib/orders';
import { supabase } from '@/lib/supabase';

import { colors } from './ui';

type Alert = { text: string; conversationId: string };
type Seen = Pick<Order, 'status' | 'meet_place' | 'meet_day' | 'meet_time' | 'buyer_done_at' | 'seller_done_at' | 'offer_revision'>;

/**
 * Aviso no topo do app quando acontece algo num pedido de compra (com o app aberto):
 * pedido novo para o vendedor; aceito, recusado, entrega proposta, cancelado ou concluído para a outra pessoa.
 * O chat também ganha uma mensagem não lida, então a bolinha do Chat acende junto.
 */
export function OrderAlerts({ userId }: { userId: string }) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const [alert, setAlert] = useState<Alert | null>(null);
  const seen = useRef(new Map<string, Seen>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    // O que já existia ao abrir o app não vira aviso; só o que mudar daqui pra frente
    const seed = async () => {
      const query = (fields: string) => supabase.from('orders').select(fields).in('status', ['pending', 'accepted']);
      let result = await query(OFFER_ORDER_FIELDS);
      if (result.error) result = await query(ORDER_FIELDS);
      for (const o of (result.data as unknown as Order[] | null) ?? []) {
        if (!seen.current.has(o.id)) seen.current.set(o.id, o);
      }
    };
    seed();

    const handle = (o: Order) => {
      // Uma ação no banco pode mudar o pedido mais de uma vez: espera assentar
      const t = timers.current.get(o.id);
      if (t) clearTimeout(t);
      timers.current.set(
        o.id,
        setTimeout(() => {
          timers.current.delete(o.id);
          notify(o);
        }, 700),
      );
    };

    const notify = async (o: Order) => {
      const before = seen.current.get(o.id);
      seen.current.set(o.id, o);
      if (!o.last_actor || o.last_actor === userId) return;
      const iAmBuyer = o.buyer_id === userId;
      const { data: l } = await supabase.from('listings').select('title').eq('id', o.listing_id).maybeSingle();
      const title = l?.title ? `"${l.title}"` : 'seu anúncio';

      let text = '';
      if (o.status === 'pending' && proposer(o) !== userId &&
          (!before || (o.offer_revision ?? 0) !== (before.offer_revision ?? 0)))
        text = `💬 Nova proposta: ${title}. Toque para responder.`;
      else if (o.status === 'accepted' && before?.status === 'pending')
        text = `✅ Proposta aceita! Combine a entrega de ${title}.`;
      else if (o.status === 'declined') text = `Proposta recusada: ${title}.`;
      else if (o.status === 'canceled')
        text = before?.status === 'pending' ? `🚫 Proposta encerrada: ${title}.` : iAmBuyer ? `🚫 O vendedor cancelou a reserva de ${title}.` : `🚫 O comprador desistiu de ${title}.`;
      else if (o.status === 'done') text = `🤝 Tá fechado! Negócio concluído: ${title}. Avalie no chat.`;
      else if (
        (iAmBuyer ? o.seller_done_at : o.buyer_done_at) &&
        !(iAmBuyer ? before?.seller_done_at : before?.buyer_done_at)
      )
        text = `🤝 ${iAmBuyer ? 'O vendedor' : 'O comprador'} confirmou o negócio de ${title}. Confirme você também.`;
      else if (
        o.meet_place &&
        (o.meet_place !== before?.meet_place || o.meet_day !== before?.meet_day || o.meet_time !== before?.meet_time)
      )
        text = `📍 Nova proposta de entrega para ${title}.`;
      if (!text) return;
      // Já está com essa conversa aberta: a caixa do pedido mostra tudo
      if (pathRef.current === `/chat/${o.conversation_id}`) return;
      setAlert({ text, conversationId: o.conversation_id });
    };

    const channel = supabase
      .channel(`pedidos-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (p) => handle(p.new as Order))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, (p) => handle(p.new as Order))
      .subscribe();
    const pending = timers.current;
    return () => {
      supabase.removeChannel(channel);
      pending.forEach((t) => clearTimeout(t));
      pending.clear();
    };
  }, [userId]);

  useEffect(() => {
    if (!alert) return;
    const t = setTimeout(() => setAlert(null), 9000);
    return () => clearTimeout(t);
  }, [alert]);

  if (!alert) return null;
  return (
    <View style={[styles.wrap, { top: insets.top + 8 }]} pointerEvents="box-none">
      <Pressable
        style={styles.card}
        accessibilityRole="button"
        onPress={() => {
          setAlert(null);
          router.push(`/chat/${alert.conversationId}`);
        }}>
        <Text style={styles.text}>{alert.text}</Text>
        <Pressable onPress={() => setAlert(null)} hitSlop={10} accessibilityLabel="Fechar aviso">
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 12,
    zIndex: 1000,
  },
  card: {
    width: '100%',
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.tag,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  text: {
    flex: 1,
    color: colors.text,
    fontWeight: '700',
    fontSize: 14,
    lineHeight: 19,
  },
  close: { color: colors.muted, fontSize: 16, fontWeight: '800' },
});
