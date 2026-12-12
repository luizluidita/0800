import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Chip, colors, Notice } from '@/components/ui';
import { formatPrice, timeAgo } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Kind = 'reclamacao' | 'sugestao' | 'pagamento' | 'problema' | 'outro';

const KINDS: { value: Kind; label: string; hint: string }[] = [
  { value: 'pagamento', label: 'Problema com pagamento', hint: 'Ex.: paguei o destaque e o anúncio não subiu.' },
  { value: 'problema', label: 'Algo não funciona', hint: 'Conte o que você tentou fazer e o que aconteceu.' },
  { value: 'reclamacao', label: 'Reclamação', hint: 'Conte o que aconteceu. Vamos ler com atenção.' },
  { value: 'sugestao', label: 'Sugestão', hint: 'O que deixaria o Tá Fechado melhor para você?' },
  { value: 'outro', label: 'Outro assunto', hint: 'Escreva sua mensagem.' },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label])) as Record<Kind, string>;

type Payment = {
  id: string;
  kind: 'destacar' | 'subir';
  days: number;
  amount: number;
  method: string;
  status: 'pending' | 'paid' | 'failed' | 'expired';
  created_at: string;
  listings: { title: string } | null;
};
const PAY_STATUS: Record<Payment['status'], string> = {
  pending: 'aguardando',
  paid: 'pago',
  failed: 'recusado',
  expired: 'vencido',
};

type Sent = {
  id: string;
  kind: Kind;
  message: string;
  status: 'novo' | 'lido' | 'respondido';
  reply: string | null;
  replied_at: string | null;
  created_at: string;
};

function paymentText(p: Payment) {
  const what = p.kind === 'destacar' ? `Destaque ${p.days} dias` : 'Subir';
  const how = p.method === 'pix' ? 'Pix' : 'cartão';
  return `${what} · ${formatPrice(p.amount)} no ${how} · ${PAY_STATUS[p.status]}`;
}

export default function FaleConosco() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [kind, setKind] = useState<Kind | null>(null);
  const [message, setMessage] = useState('');
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const load = useCallback(() => {
    if (!userId) return;
    supabase
      .from('payments')
      .select('id,kind,days,amount,method,status,created_at,listings(title)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(5)
      .then(({ data }) => setPayments((data as unknown as Payment[] | null) ?? []));
    supabase
      .from('contact_messages')
      .select('id,kind,message,status,reply,replied_at,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setSent((data as Sent[] | null) ?? []));
  }, [userId]);

  useFocusEffect(load);

  async function send() {
    if (!userId || !kind) return;
    const text = message.trim();
    if (text.length < 5) {
      setError('Escreva um pouco mais para a gente entender.');
      return;
    }
    setSending(true);
    setError('');
    const { error: err } = await supabase.from('contact_messages').insert({
      user_id: userId,
      kind,
      message: text,
      payment_id: kind === 'pagamento' ? paymentId : null,
      email: session?.user.email ?? null,
      device: Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 300) : Platform.OS,
    });
    setSending(false);
    if (err) {
      setError(`Não deu para enviar: ${err.message}`);
      return;
    }
    setDone(true);
    setKind(null);
    setMessage('');
    setPaymentId(null);
    load();
  }

  const current = KINDS.find((k) => k.value === kind);

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {done ? (
        <Notice tone="ok">
          Mensagem enviada ✓ Vamos ler e responder por aqui. A resposta aparece em “Suas mensagens”, logo abaixo.
        </Notice>
      ) : (
        <Text style={styles.intro}>
          Reclamação, sugestão ou algum problema? Escolha o assunto e escreva. A equipe do Tá Fechado lê todas as mensagens.
        </Text>
      )}

      <Text style={styles.label}>Assunto</Text>
      <View style={styles.chips}>
        {KINDS.map((k) => (
          <Chip
            key={k.value}
            label={k.label}
            selected={kind === k.value}
            onPress={() => {
              setKind(k.value);
              setDone(false);
              setError('');
            }}
          />
        ))}
      </View>

      {kind === 'pagamento' && (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Qual pagamento?</Text>
          {payments.length === 0 ? (
            <Text style={styles.muted}>Não achamos pagamentos na sua conta. Conte na mensagem como e quando pagou.</Text>
          ) : (
            <View style={styles.card}>
              {payments.map((p, i) => {
                const selected = paymentId === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setPaymentId(selected ? null : p.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    style={[styles.payRow, i > 0 && styles.line]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.payTitle} numberOfLines={1}>
                        {p.listings?.title ?? 'Anúncio apagado'}
                      </Text>
                      <Text style={styles.muted}>
                        {paymentText(p)} · {timeAgo(p.created_at)}
                      </Text>
                    </View>
                    <View style={[styles.radio, selected && { borderColor: colors.primary }]}>
                      {selected && <View style={styles.radioDot} />}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      )}

      {!!current && (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Mensagem</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder={current.hint}
            placeholderTextColor={colors.muted}
            multiline
            maxLength={2000}
            style={styles.textarea}
          />
          <Text style={[styles.muted, { textAlign: 'right' }]}>{message.length}/2000</Text>
          {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
          <Button title="Enviar mensagem" onPress={send} loading={sending} disabled={!message.trim()} />
        </View>
      )}

      {sent.length > 0 && (
        <View style={{ gap: 8, marginTop: 12 }}>
          <Text style={styles.section}>SUAS MENSAGENS</Text>
          {sent.map((m) => (
            <View key={m.id} style={[styles.card, { padding: 14, gap: 6 }]}>
              <View style={styles.sentHead}>
                <Text style={styles.payTitle}>{KIND_LABEL[m.kind]}</Text>
                <Text
                  style={[
                    styles.badge,
                    m.status === 'respondido'
                      ? { backgroundColor: colors.okSoft, color: colors.ok }
                      : { backgroundColor: colors.chip, color: colors.muted },
                  ]}>
                  {m.status === 'respondido' ? 'Respondida' : m.status === 'lido' ? 'Lida' : 'Enviada'}
                </Text>
              </View>
              <Text style={styles.text}>{m.message}</Text>
              <Text style={styles.muted}>{timeAgo(m.created_at)}</Text>
              {!!m.reply && (
                <View style={styles.reply}>
                  <Text style={[styles.label, { color: colors.primaryText }]}>Resposta do Tá Fechado</Text>
                  <Text style={styles.text}>{m.reply}</Text>
                </View>
              )}
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 48 },
  intro: { fontSize: 15, color: colors.text, lineHeight: 22 },
  label: { fontSize: 14, fontWeight: '700', color: colors.text },
  section: { fontSize: 13, fontWeight: '800', letterSpacing: 0.8, color: colors.muted, paddingHorizontal: 4 },
  muted: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  text: { fontSize: 15, color: colors.text, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  payTitle: { fontSize: 15, fontWeight: '700', color: colors.text, flexShrink: 1 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  textarea: {
    minHeight: 130,
    textAlignVertical: 'top',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
  },
  sentHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  reply: { marginTop: 4, padding: 12, borderRadius: 12, backgroundColor: colors.primarySoft, gap: 4 },
});
