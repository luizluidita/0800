import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CardPayment, type CardData } from '@/components/card-payment';
import { Button, Chip, colors, Notice, PriceTag } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatPrice } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { BUMP_PRICE, FEATURE_PLANS, pixFeaturePrice } from '@/lib/types';

type Payment = {
  id: string;
  status: 'pending' | 'paid' | 'failed' | 'expired';
  method: 'pix' | 'card';
  amount: number;
  pix_code: string | null;
  pix_qr_base64: string | null;
  pix_url: string | null;
  expires_at: string | null;
};

async function callPayment(body: Record<string, unknown>): Promise<Payment> {
  const { data, error } = await supabase.functions.invoke('pagamento', { body });
  if (error) {
    let msg = 'Não foi possível falar com o pagamento. Tente de novo.';
    try {
      const j = await (error as { context?: Response }).context?.json();
      if (j?.error) msg = j.error;
    } catch {}
    throw new Error(msg);
  }
  return data.payment as Payment;
}

/** Escolha do destaque (7, 15 ou 30 dias) ou da subida, e pagamento por Pix. */
export default function Destacar() {
  const { id, modo } = useLocalSearchParams<{ id: string; modo?: 'destacar' | 'subir' }>();
  const bump = modo === 'subir';
  const [title, setTitle] = useState('');
  const [plan, setPlan] = useState<number>(7);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [method, setMethod] = useState<'pix' | 'card'>('pix');
  const email = useAuth().session?.user.email;

  useEffect(() => {
    supabase
      .from('listings')
      .select('title')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setTitle(data?.title ?? ''));
  }, [id]);

  // Enquanto o Pix está aberto, confere a cada 5 segundos se já caiu
  useEffect(() => {
    if (!payment || payment.status !== 'pending') return;
    const t = setInterval(() => {
      callPayment({ acao: 'verificar', payment_id: payment.id })
        .then(setPayment)
        .catch(() => {});
    }, 5000);
    return () => clearInterval(t);
  }, [payment]);

  const pay = async () => {
    setLoading(true);
    setError('');
    try {
      setPayment(await callPayment({ acao: 'criar', listing_id: id, modo: bump ? 'subir' : 'destacar', dias: plan }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro no pagamento.');
    } finally {
      setLoading(false);
    }
  };

  const payCard = async (card: CardData) => {
    setError('');
    try {
      setPayment(await callPayment({ acao: 'cartao', listing_id: id, modo: bump ? 'subir' : 'destacar', dias: plan, ...card }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro no pagamento.');
      throw e;
    }
  };

  const copy = async () => {
    if (!payment?.pix_code) return;
    try {
      if (Platform.OS === 'web') await navigator.clipboard.writeText(payment.pix_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {}
  };

  const price = bump ? BUMP_PRICE : FEATURE_PLANS.find((p) => p.days === plan)!.price;
  // Destaque com Pix: 20% de desconto
  const pixPrice = bump ? price : pixFeaturePrice(price);

  if (payment?.status === 'paid') {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.big}>✅</Text>
        <Text style={[styles.h1, { textAlign: 'center' }]}>Pagamento recebido!</Text>
        <Text style={[styles.label, { textAlign: 'center' }]}>
          {bump
            ? 'Seu anúncio já voltou para o topo da busca e da categoria.'
            : `Seu anúncio está em destaque por ${plan} dias, na tela inicial e no topo das buscas.`}
        </Text>
        <Button title="Ver meus destaques" onPress={() => router.replace('/conta/destaques' as never)} />
        <Button title="Voltar" variant="outline" onPress={() => router.back()} />
      </ScrollView>
    );
  }

  if (payment?.method === 'card' && payment.status === 'pending') {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.h1}>Pagamento em análise</Text>
        <Notice>O Mercado Pago está conferindo o pagamento com o cartão. Esta tela muda sozinha quando terminar.</Notice>
        <Button title="Voltar" variant="outline" onPress={() => router.back()} />
      </ScrollView>
    );
  }

  if (payment) {
    const over = payment.status !== 'pending';
    const discounted = !bump && payment.method === 'pix' && price > Number(payment.amount);
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.h1}>Pague com Pix</Text>
        <View style={styles.payLine}>
          <Text style={styles.muted}>{bump ? 'Subir anúncio' : `Destaque ${plan} dias`} ·</Text>
          {discounted && <Text style={styles.strike}>{formatPrice(price)}</Text>}
          <Text style={[styles.muted, { color: colors.text, fontWeight: '800' }]}>{formatPrice(payment.amount)}</Text>
          {discounted && <Text style={styles.off}>20% OFF no Pix</Text>}
        </View>
        {over ? (
          <Notice tone="warn">
            {payment.status === 'expired' ? 'Este Pix venceu.' : 'Este pagamento não foi concluído.'} Gere um novo para tentar de
            novo.
          </Notice>
        ) : (
          <>
            {!!payment.pix_qr_base64 && (
              <View style={styles.qrBox}>
                <Image
                  accessibilityLabel="QR Code do Pix"
                  source={{ uri: `data:image/png;base64,${payment.pix_qr_base64}` }}
                  style={styles.qr}
                />
              </View>
            )}
            <Text style={styles.label}>
              Abra o app do seu banco, escolha Pix e leia o QR Code. Se estiver pagando pelo mesmo celular, copie o código abaixo
              e use &quot;Pix copia e cola&quot;.
            </Text>
            <View style={styles.box}>
              <Text selectable numberOfLines={3} style={styles.code}>
                {payment.pix_code}
              </Text>
            </View>
            <Button title={copied ? 'Código copiado!' : 'Copiar código Pix'} onPress={copy} />
            <Notice>Assim que o pagamento cair, esta tela muda sozinha. Pode levar alguns segundos.</Notice>
          </>
        )}
        {over && <Button title="Gerar novo Pix" onPress={() => setPayment(null)} />}
        <Button title="Voltar" variant="outline" onPress={() => router.back()} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.h1}>{bump ? 'Subir anúncio' : 'Destacar anúncio'}</Text>
      {!!title && <Text style={styles.muted}>{title}</Text>}

      {bump ? (
        <View style={styles.box}>
          <Text style={styles.label}>Volta para o topo da busca e da categoria, como se tivesse acabado de ser publicado.</Text>
          <PriceTag size={18}>{formatPrice(BUMP_PRICE)}</PriceTag>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={styles.label}>
            Seu anúncio aparece na tela inicial e no topo das buscas, com a etiqueta "Destaque".
          </Text>
          <View style={styles.promo}>
            <Text style={styles.promoText}>🏷️ Pagando com Pix, o destaque sai com 20% de desconto.</Text>
          </View>
          {FEATURE_PLANS.map((p) => {
            const on = p.days === plan;
            return (
              <Pressable
                key={p.days}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setPlan(p.days)}
                style={[styles.plan, on && { borderColor: colors.primary, borderWidth: 2 }]}>
                <Text style={styles.planDays}>{p.days} dias</Text>
                {method === 'pix' ? (
                  <View style={styles.planPrice}>
                    <Text style={styles.strike}>{formatPrice(p.price)}</Text>
                    <PriceTag>{formatPrice(pixFeaturePrice(p.price))}</PriceTag>
                  </View>
                ) : (
                  <PriceTag style={{ alignSelf: 'center' }}>{formatPrice(p.price)}</PriceTag>
                )}
              </Pressable>
            );
          })}
        </View>
      )}

      <Text style={styles.label}>Como você quer pagar?</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Pix" selected={method === 'pix'} onPress={() => setMethod('pix')} />
        <Chip label="Cartão" selected={method === 'card'} onPress={() => setMethod('card')} />
      </View>
      {!!error && <Notice tone="warn">{error}</Notice>}

      {method === 'pix' ? (
        <>
          <Notice>
            {bump
              ? 'Pix direto no app, sem taxa extra. O QR Code aparece na próxima tela.'
              : `Com Pix você paga ${formatPrice(pixPrice)} em vez de ${formatPrice(price)} (20% de desconto). O QR Code aparece na próxima tela.`}
          </Notice>
          <Button title={`Pagar ${formatPrice(pixPrice)} com Pix`} onPress={pay} loading={loading} />
        </>
      ) : (
        <>
          <Notice>À vista, em crédito ou débito. Os dados do cartão vão direto para o Mercado Pago; o Tá Fechado não vê nem guarda.</Notice>
          <CardPayment amount={price} email={email} onPay={payCard} />
        </>
      )}
      <Button title="Voltar" variant="outline" onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  h1: { fontSize: 22, fontWeight: '800', color: colors.text },
  muted: { color: colors.muted, fontSize: 15 },
  payLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  strike: { color: colors.muted, fontSize: 14, fontWeight: '600', textDecorationLine: 'line-through' },
  off: {
    backgroundColor: colors.okSoft,
    color: colors.ok,
    fontSize: 12,
    fontWeight: '900',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  planPrice: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center' },
  promo: { padding: 12, borderRadius: 12, backgroundColor: colors.okSoft },
  promoText: { color: colors.ok, fontWeight: '800', fontSize: 14 },
  label: { color: colors.text, fontSize: 15, lineHeight: 21 },
  box: { gap: 12, padding: 16, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  plan: {
    minHeight: 60,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  big: { fontSize: 56, textAlign: 'center', marginTop: 24 },
  qrBox: { alignSelf: 'center', padding: 12, borderRadius: 16, backgroundColor: '#FFFFFF' },
  qr: { width: 220, height: 220 },
  code: { color: colors.text, fontSize: 13, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined },
  planDays: { fontSize: 17, fontWeight: '800', color: colors.text },
});
