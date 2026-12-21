import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatPrice } from '@/lib/format';
import {
  answerOrder,
  answerOffer,
  withdrawOffer,
  counterOffer,
  createOffer,
  cancelOrder,
  confirmDone,
  createOrder,
  isoDay,
  meetDayLabel,
  meetingText,
  ORDER_FIELDS,
  OFFER_ORDER_FIELDS,
  parseOfferPrice,
  proposer,
  setMeeting,
  type Order,
} from '@/lib/orders';
import { supabase } from '@/lib/supabase';

import { Button, Chip, colors } from './ui';

const PLACES = ['Shopping', 'Praça', 'Posto de gasolina', 'Supermercado', 'Estação / rodoviária'];
const TIMES = ['09:00', '12:00', '15:00', '17:00', '18:00', '19:00', '20:00'];

type Props = {
  conversationId: string;
  userId: string | undefined;
  otherName: string;
  isBuyer: boolean;
  canNegotiate: boolean;
  /** Muda sempre que chega um aviso de pedido no chat: recarrega o pedido */
  refreshKey: number;
  onChanged?: () => void;
};

/** Caixa do pedido de compra no topo do chat: aceitar/recusar, combinar entrega, negócio concluído. */
export function OrderPanel({ conversationId, userId, otherName, isBuyer, canNegotiate, refreshKey, onChanged }: Props) {
  const [order, setOrder] = useState<Order | null>(null);
  const [offersReady, setOffersReady] = useState(false);
  const [offerDraft, setOfferDraft] = useState<{ orderId?: string; revision?: number; price?: number } | null>(null);
  const [declineTarget, setDeclineTarget] = useState<{ id: string; revision?: number; price: number } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [meeting, setMeetingOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | 'cancel' | 'done' | 'decline' | 'withdraw'>(null);
  // null = automático: aberto quando falta algo da pessoa, fechado (uma linha) quando está tudo combinado
  const [expanded, setExpanded] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    const query = (fields: string) => supabase.from('orders').select(fields)
      .eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(1).maybeSingle();
    const fresh = await query(OFFER_ORDER_FIELDS);
    setOffersReady(!fresh.error);
    const result = fresh.error ? await query(ORDER_FIELDS) : fresh;
    if (!result.error) setOrder((result.data as unknown as Order | null) ?? null);
  }, [conversationId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function saveOffer(amount: number) {
    if (!offerDraft) return 'Abra a proposta novamente.';
    const err = offerDraft.orderId
      ? await counterOffer(offerDraft.orderId, offerDraft.revision ?? 0, amount)
      : await createOffer(conversationId, amount);
    if (!err) setOfferDraft(null);
    await load();
    onChanged?.();
    return err;
  }
  const offerSheet = (
    <OfferSheet draft={offerDraft} onClose={() => setOfferDraft(null)} onSave={saveOffer} />
  );
  const startOffer = () => setOfferDraft({});
  if (!userId) return null;
  if (!order) {
    if (!isBuyer || !canNegotiate || !offersReady) return null;
    return (
      <View style={[styles.box, styles.closed]}>
        <Button title="Fazer oferta" variant="outline" onPress={startOffer} />
        {offerSheet}
      </View>
    );
  }
  const o = order;
  const iAmBuyer = o.buyer_id === userId;
  const price = formatPrice(o.price);
  const isMine = proposer(o) === userId;
  const negotiated = (o.offer_revision ?? 0) > 0;
  const canRespond = o.status === 'pending' && !isMine;
  const canWithdraw = o.status === 'pending' && isMine && negotiated;
  const respond = (id: string, revision: number | undefined, accept: boolean) =>
    revision === undefined ? answerOrder(id, accept) : answerOffer(id, revision, accept);

  async function run(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setError('');
    try {
      const err = await fn();
      if (err) setError(err);
      await load();
      onChanged?.();
    } catch {
      setError('Não deu para concluir. Confira a conexão e a proposta atual.');
    } finally {
      setBusy('');
      setConfirm(null);
    }
  }

  const closed = o.status === 'declined' || o.status === 'canceled' || o.status === 'done';
  if (closed) {
    const text =
      o.status === 'done'
        ? '🤝 Tá fechado! Negócio concluído'
        : o.status === 'declined'
          ? 'Proposta recusada'
          : 'Pedido cancelado';
    return (
      <View style={[styles.box, styles.closed]}>
        <Text style={styles.closedText}>
          {text} · {price}
        </Text>
        {iAmBuyer && o.status !== 'done' && (
          <Pressable
            disabled={!!busy}
            onPress={() =>
              run('again', async () => {
                const r = await createOrder(o.listing_id);
                return r.error ?? '';
              })
            }
            hitSlop={8}>
            <Text style={styles.link}>{busy === 'again' ? 'Enviando…' : 'Pedir de novo'}</Text>
          </Pressable>
        )}
        {isBuyer && canNegotiate && offersReady && o.status !== 'done' && (
          <Button title="Fazer oferta" variant="outline" onPress={startOffer} disabled={!!busy} />
        )}
        {offerSheet}
        {!!error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  const myDone = iAmBuyer ? o.buyer_done_at : o.seller_done_at;
  const otherDone = iAmBuyer ? o.seller_done_at : o.buyer_done_at;
  const meet = meetingText(o);

  let title = '';
  let text = '';
  if (o.status === 'pending') {
    title = isMine ? `${negotiated ? '💬 Proposta' : '🛒 Pedido'} enviado · ${price}`
      : `${otherName} enviou ${negotiated ? 'uma proposta' : 'um pedido'} · ${price}`;
    text = isMine
      ? `Esperando a resposta de ${otherName}.`
      : 'Ao aceitar, o anúncio é reservado para o comprador pelo valor acima. O pagamento é na entrega.';
  } else {
    title = iAmBuyer ? `✅ Reservado para você · ${price}` : `✅ Reservado para ${otherName} · ${price}`;
    text =
      otherDone && !myDone
        ? `${otherName} confirmou que o negócio foi feito. Confirme você também.`
        : myDone
          ? `Você confirmou. Esperando ${otherName} confirmar.`
          : iAmBuyer
            ? 'Confira o produto na entrega e pague na hora. Depois toque em Negócio concluído.'
            : 'Entregue o produto, receba o pagamento e depois toque em Negócio concluído.';
  }

  const needsMe = canRespond || !meet || (!!otherDone && !myDone);
  const isOpen = expanded ?? needsMe;

  return (
    <View style={styles.box}>
      <Pressable
        onPress={() => setExpanded(!isOpen)}
        style={styles.head}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}>
        <Text style={[styles.title, { flex: 1 }]}>{title}</Text>
        <Text style={styles.toggle}>{isOpen ? 'Fechar ˄' : 'Ver ˅'}</Text>
      </Pressable>
      {!isOpen && !!meet && (
        <Text style={styles.meetText} numberOfLines={1}>
          📍 {meet}
        </Text>
      )}
      {isOpen && (
        <>
          <Text style={styles.pay}>💵 Pagamento na entrega, em mãos (Pix ou dinheiro). Nada é pago pelo Tá Fechado.</Text>
          <Pressable onPress={() => setMeetingOpen(true)} style={styles.meet} accessibilityRole="button">
            <Text style={[styles.meetText, !meet && { color: colors.warn }]} numberOfLines={2}>
              📍 {meet || 'Falta combinar local, dia e horário'}
            </Text>
            <Text style={styles.link}>{meet ? 'Mudar' : 'Combinar'}</Text>
          </Pressable>
          <Text style={styles.text}>{text}</Text>

          {canRespond && (
            <View style={styles.row}>
              <Button
                title={`Aceitar ${price}`}
                onPress={() => run('accept', () => respond(o.id, o.offer_revision, true))}
                disabled={!!busy}
                loading={busy === 'accept'}
                style={{ flex: 1 }}
              />
              <Button title="Recusar" variant="outline" disabled={!!busy} onPress={() => {
                setDeclineTarget({ id: o.id, revision: o.offer_revision, price: o.price });
                setConfirm('decline');
              }} style={{ flex: 0.6 }} />
            </View>
          )}
          {canRespond && canNegotiate && offersReady && (
            <Button title="Fazer contraproposta" variant="outline" disabled={!!busy}
              onPress={() => setOfferDraft({ orderId: o.id, revision: o.offer_revision ?? 0, price: o.price })} />
          )}
          {o.status === 'accepted' && !myDone && (
            <Button title="🤝 Negócio concluído" onPress={() => setConfirm('done')} loading={busy === 'done'} />
          )}
          {canWithdraw && (
            <Pressable disabled={!!busy} onPress={() => {
              setDeclineTarget({ id: o.id, revision: o.offer_revision, price: o.price });
              setConfirm('withdraw');
            }} hitSlop={8} style={{ alignSelf: 'center' }}>
              <Text style={styles.cancel}>Retirar proposta</Text>
            </Pressable>
          )}
          {!canWithdraw && !myDone && (iAmBuyer || o.status === 'accepted') && (
            <Pressable onPress={() => setConfirm('cancel')} hitSlop={8} style={{ alignSelf: 'center' }}>
              <Text style={styles.cancel}>{iAmBuyer ? 'Desistir da compra' : 'Cancelar a reserva'}</Text>
            </Pressable>
          )}
        </>
      )}
      {!!error && <Text style={styles.error}>{error}</Text>}

      <MeetingSheet
        visible={meeting}
        order={o}
        onClose={() => setMeetingOpen(false)}
        onSave={async (place, day, time) => {
          const err = await setMeeting(o.id, place, day, time);
          if (!err) {
            setMeetingOpen(false);
            await load();
            onChanged?.();
          }
          return err;
        }}
      />

      <ConfirmSheet
        visible={confirm !== null}
        title={
          confirm === 'done'
            ? 'O negócio foi feito?'
            : confirm === 'decline'
              ? `Recusar a proposta de ${formatPrice(declineTarget?.price ?? o.price)}?`
              : confirm === 'withdraw'
                ? 'Retirar a proposta?'
                : iAmBuyer
                ? 'Desistir da compra?'
                : 'Cancelar a reserva?'
        }
        text={
          confirm === 'done'
            ? iAmBuyer
              ? 'Confirme só depois de receber o produto e pagar. Quando vocês dois confirmarem, o anúncio vai para Vendidos e vocês podem se avaliar.'
              : 'Confirme só depois de entregar e receber o pagamento. Quando vocês dois confirmarem, o anúncio vai para Vendidos e vocês podem se avaliar.'
            : confirm === 'decline'
              ? `${otherName} verá a recusa no chat.`
              : confirm === 'withdraw'
                ? 'A outra pessoa verá que você retirou a proposta.'
                : iAmBuyer
                ? 'O vendedor vai ver no chat, e o anúncio volta a ficar livre para outras pessoas.'
                : 'O comprador vai ver no chat, e o anúncio volta a ficar livre para outras pessoas.'
        }
        reasons={
          confirm === 'cancel'
            ? iAmBuyer
              ? ['Mudei de ideia', 'Achei outro', 'Não deu para combinar']
              : ['Comprador não apareceu', 'Não deu para combinar', 'Vendi para outra pessoa']
            : undefined
        }
        okLabel={confirm === 'done' ? 'Sim, tá fechado!' : confirm === 'decline' ? 'Recusar' : confirm === 'withdraw' ? 'Retirar' : 'Sim, cancelar'}
        danger={confirm !== 'done'}
        busy={!!busy}
        onClose={() => setConfirm(null)}
        onOk={(reason) => {
          if (confirm === 'done')
            run('done', async () => {
              const r = await confirmDone(o.id);
              return r.error ?? '';
            });
          else if (confirm === 'decline') {
            if (declineTarget) run('decline', () => respond(declineTarget.id, declineTarget.revision, false));
          }
          else if (confirm === 'withdraw') {
            if (declineTarget?.revision !== undefined) run('withdraw', () => withdrawOffer(declineTarget.id, declineTarget.revision!));
          }
          else run('cancel', () => cancelOrder(o.id, reason));
        }}
      />
      {offerSheet}
    </View>
  );
}

function OfferSheet({ draft, onClose, onSave }: {
  draft: { orderId?: string; revision?: number; price?: number } | null;
  onClose: () => void;
  onSave: (price: number) => Promise<string>;
}) {
  const insets = useSafeAreaInsets();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { setValue(''); setError(''); }, [draft]);
  const amount = parseOfferPrice(value);
  async function save() {
    if (amount === null) return;
    setSaving(true);
    try { setError(await onSave(amount)); }
    catch { setError('Não deu para enviar. Confira sua conexão e o valor atual.'); }
    finally { setSaving(false); }
  }
  return (
    <Modal visible={draft !== null} transparent animationType="slide" onRequestClose={() => { if (!saving) onClose(); }}>
      <Pressable style={sheet.backdrop} onPress={() => { if (!saving) onClose(); }} />
      <View style={[sheet.card, { paddingBottom: insets.bottom + 16, gap: 12 }]}>
        <Text style={sheet.title}>{draft?.orderId ? 'Fazer contraproposta' : 'Fazer oferta'}</Text>
        {draft?.price !== undefined && <Text style={sheet.hint}>Proposta atual: {formatPrice(draft.price)}</Text>}
        <Text style={sheet.hint}>O valor só será combinado se a outra pessoa aceitar. Pagamento na entrega.</Text>
        <TextInput value={value} onChangeText={setValue} placeholder="Valor em R$ (ex.: 1500,00)"
          accessibilityLabel="Valor da proposta em reais" placeholderTextColor={colors.muted}
          keyboardType="decimal-pad" maxLength={12} editable={!saving} style={sheet.input} />
        {value.trim() !== '' && amount === null && <Text style={styles.error}>Informe um valor positivo com até duas casas decimais.</Text>}
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Button title={amount === null ? 'Enviar proposta' : `Enviar ${formatPrice(amount)}`}
          onPress={save} disabled={amount === null || amount === draft?.price} loading={saving} />
        <Button title="Voltar" variant="outline" onPress={onClose} disabled={saving} />
      </View>
    </Modal>
  );
}

function MeetingSheet({
  visible,
  order,
  onClose,
  onSave,
}: {
  visible: boolean;
  order: Order;
  onClose: () => void;
  onSave: (place: string, day: string, time: string) => Promise<string>;
}) {
  const insets = useSafeAreaInsets();
  const [place, setPlace] = useState(order.meet_place ?? '');
  const [day, setDay] = useState(order.meet_day ?? '');
  const [time, setTime] = useState(order.meet_time ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const days = Array.from({ length: 7 }, (_, i) => isoDay(i));
  const timeOk = /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

  useEffect(() => {
    if (!visible) return;
    setPlace(order.meet_place ?? '');
    setDay(order.meet_day ?? '');
    setTime(order.meet_time ?? '');
    setError('');
  }, [visible, order]);

  async function save() {
    if (!place.trim() || !day || !timeOk) {
      setError('Escolha o local, o dia e o horário.');
      return;
    }
    setSaving(true);
    const err = await onSave(place.trim(), day, time);
    setSaving(false);
    setError(err);
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={sheet.backdrop} onPress={onClose} />
      <View style={[sheet.card, { paddingBottom: insets.bottom + 16 }]}>
        <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text style={sheet.title}>Combinar a entrega</Text>
          <Text style={sheet.hint}>
            A outra pessoa recebe a proposta no chat. Prefira um lugar público e movimentado, de dia.
          </Text>

          <Text style={sheet.label}>Local</Text>
          <TextInput
            value={place}
            onChangeText={setPlace}
            placeholder="Ex.: Shopping China, na entrada principal"
            placeholderTextColor={colors.muted}
            maxLength={200}
            style={sheet.input}
          />
          <View style={sheet.wrap}>
            {PLACES.map((p) => (
              <Chip key={p} label={p} selected={place === p} onPress={() => setPlace(p)} />
            ))}
          </View>

          <Text style={sheet.label}>Dia</Text>
          <View style={sheet.wrap}>
            {days.map((d) => (
              <Chip key={d} label={meetDayLabel(d)} selected={day === d} onPress={() => setDay(d)} />
            ))}
          </View>

          <Text style={sheet.label}>Horário</Text>
          <View style={sheet.wrap}>
            {TIMES.map((t) => (
              <Chip key={t} label={t} selected={time === t} onPress={() => setTime(t)} />
            ))}
          </View>
          <TextInput
            value={TIMES.includes(time) ? '' : time}
            onChangeText={(v) => {
              // Monta 17:45 sozinho enquanto digita 1745
              const digits = v.replace(/\D/g, '').slice(0, 4);
              setTime(digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits);
            }}
            placeholder="Outro horário (ex.: 17:45)"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            style={sheet.input}
          />

          {!!error && <Text style={styles.error}>{error}</Text>}
          <Button title="Enviar proposta no chat" onPress={save} loading={saving} />
          <Button title="Fechar" variant="outline" onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

function ConfirmSheet({
  visible,
  title,
  text,
  reasons,
  okLabel,
  danger,
  busy,
  onClose,
  onOk,
}: {
  visible: boolean;
  title: string;
  text: string;
  reasons?: string[];
  okLabel: string;
  danger?: boolean;
  busy?: boolean;
  onClose: () => void;
  onOk: (reason?: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<string | undefined>();
  useEffect(() => {
    if (visible) setReason(undefined);
  }, [visible]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={sheet.backdrop} onPress={onClose} />
      <View style={[sheet.card, { paddingBottom: insets.bottom + 16, gap: 12 }]}>
        <Text style={sheet.title}>{title}</Text>
        <Text style={sheet.hint}>{text}</Text>
        {reasons && (
          <>
            <Text style={sheet.label}>Motivo (opcional)</Text>
            <View style={sheet.wrap}>
              {reasons.map((r) => (
                <Chip
                  key={r}
                  label={r}
                  selected={reason === r}
                  onPress={() => setReason(reason === r ? undefined : r)}
                />
              ))}
            </View>
          </>
        )}
        <Button title={okLabel} variant={danger ? 'danger' : 'primary'} onPress={() => onOk(reason)} loading={busy} />
        <Button title="Voltar" variant="outline" onPress={onClose} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: 12,
    marginTop: 10,
    padding: 12,
    gap: 8,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  closed: {
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  closedText: { color: colors.muted, fontWeight: '700', fontSize: 13 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggle: { color: colors.primaryText, fontWeight: '700', fontSize: 13 },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  pay: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ok,
    backgroundColor: colors.okSoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  meet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  meetText: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.text },
  text: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 8 },
  link: { color: colors.primaryText, fontWeight: '800', fontSize: 14 },
  cancel: {
    color: colors.danger,
    fontWeight: '700',
    fontSize: 13,
    paddingVertical: 2,
  },
  error: { color: colors.danger, fontSize: 13 },
});

const sheet = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  card: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '88%',
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  title: { fontSize: 19, fontWeight: '800', color: colors.text },
  hint: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '800', color: colors.text, marginTop: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    color: colors.text,
  },
});
