import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, colors, Notice, PriceTag } from '@/components/ui';
import { formatPrice } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { BUMP_PRICE, FEATURE_PLANS } from '@/lib/types';

/** Escolha do destaque (7, 15 ou 30 dias) ou da subida. O pagamento entra na próxima etapa. */
export default function Destacar() {
  const { id, modo } = useLocalSearchParams<{ id: string; modo?: 'destacar' | 'subir' }>();
  const bump = modo === 'subir';
  const [title, setTitle] = useState('');
  const [plan, setPlan] = useState<number>(7);
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    supabase
      .from('listings')
      .select('title')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setTitle(data?.title ?? ''));
  }, [id]);

  const price = bump ? BUMP_PRICE : FEATURE_PLANS.find((p) => p.days === plan)!.price;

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
                <PriceTag style={{ alignSelf: 'center' }}>{formatPrice(p.price)}</PriceTag>
              </Pressable>
            );
          })}
        </View>
      )}

      {asked ? (
        <Notice tone="warn">
          O pagamento por Pix e cartão ainda está sendo ligado. Durante os testes, destacar e subir ficam desativados. Avisamos
          assim que estiver pronto!
        </Notice>
      ) : (
        <Notice>Pagamento por Pix ou cartão, direto no app, sem taxa extra.</Notice>
      )}

      <Button title={`Pagar ${formatPrice(price)}`} onPress={() => setAsked(true)} />
      <Button title="Voltar" variant="outline" onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  h1: { fontSize: 22, fontWeight: '800', color: colors.text },
  muted: { color: colors.muted, fontSize: 15 },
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
  planDays: { fontSize: 17, fontWeight: '800', color: colors.text },
});
