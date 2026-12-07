import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';

import { colors } from './ui';

type Banner = {
  key: string;
  badge?: string;
  title: string;
  highlight?: string;
  text: string;
  cta: string;
  to: string;
  bg: string;
  fg: string;
  accent: string;
  art: string;
  artLabel?: string;
  /** Passos ilustrados no lugar do desenho (banner "Como funciona"). */
  steps?: { icon: string; label: string }[];
};

// Textos genéricos (o app ainda não tem nome definitivo).
// O desconto do destaque vale no Pix (calculado na função "pagamento" do Supabase).
const BANNERS: Banner[] = [
  {
    key: 'como-funciona',
    badge: 'COMO FUNCIONA',
    title: 'Comprar é simples',
    highlight: 'e direto',
    text: 'Combine pelo chat, encontre em local público e pague na hora, em mãos.',
    cta: 'Ver o passo a passo',
    to: '/conta/como-funciona',
    bg: '#0F7A4B',
    fg: '#FFFFFF',
    accent: '#FFC83D',
    art: '🤝',
    steps: [
      { icon: '💬', label: 'Combine' },
      { icon: '📍', label: 'Encontre' },
      { icon: '💵', label: 'Pague' },
    ],
  },
  {
    key: 'renovar',
    badge: 'NOVIDADE',
    title: 'Renovar também',
    highlight: 'é grátis',
    text: 'Anunciar já era grátis. Renove com 1 toque, sem custo, até vender!',
    cta: 'Ver meus anúncios',
    to: '/conta/meus-anuncios',
    bg: '#1D5BFF',
    fg: '#FFFFFF',
    accent: '#FFC83D',
    art: '♻️',
    artLabel: 'R$ 0',
  },
  {
    key: 'taxas',
    badge: 'SEGURANÇA',
    title: 'Nunca cobramos taxas',
    text: 'Não pedimos pagamento por e-mail, WhatsApp ou telefone. Desconfie de quem pedir.',
    cta: 'Dicas de segurança',
    to: '/conta/seguranca',
    bg: '#0B1B33',
    fg: '#FFFFFF',
    accent: '#5BD69A',
    art: '🛡️',
  },
  {
    key: 'destaque',
    badge: '20% OFF',
    title: 'Fique no topo',
    text: 'Destaque seu anúncio na tela inicial e venda mais rápido. Pagando com Pix, 20% de desconto.',
    cta: 'Destacar anúncio',
    to: '/conta/destaques',
    bg: '#FFC83D',
    fg: '#0B1B33',
    accent: '#1D5BFF',
    art: '🚀',
    artLabel: 'Destaque',
  },
];

const AUTO_MS = 6000;

/** Carrossel de avisos do próprio app, com bolinhas e troca automática. */
export function HomeBanners() {
  const ref = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const touched = useRef(false);

  useEffect(() => {
    if (!width) return;
    const t = setInterval(() => {
      if (touched.current) return;
      setIndex((i) => {
        const next = (i + 1) % BANNERS.length;
        ref.current?.scrollTo({ x: next * width, animated: true });
        return next;
      });
    }, AUTO_MS);
    return () => clearInterval(t);
  }, [width]);

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!width) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index && i >= 0 && i < BANNERS.length) setIndex(i);
  }

  function go(i: number) {
    touched.current = true;
    setIndex(i);
    ref.current?.scrollTo({ x: i * width, animated: true });
  }

  return (
    <View style={{ gap: 8 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        onTouchStart={() => (touched.current = true)}
        scrollEventThrottle={32}>
        {BANNERS.map((b) => (
          <View key={b.key} style={{ width, paddingHorizontal: 16 }}>
            <Pressable
              onPress={() => router.push(b.to as never)}
              accessibilityRole="button"
              accessibilityLabel={`${b.title} ${b.highlight ?? ''}. ${b.text}`}
              style={({ pressed }) => [styles.banner, { backgroundColor: b.bg }, pressed && { opacity: 0.9 }]}>
              <View style={{ flex: 1, gap: 6 }}>
                {!!b.badge && (
                  <Text style={[styles.badge, { backgroundColor: b.accent, color: b.bg === '#FFC83D' ? '#FFFFFF' : '#0B1B33' }]}>
                    {b.badge}
                  </Text>
                )}
                <Text style={[styles.title, { color: b.fg }]}>
                  {b.title}
                  {b.highlight ? <Text style={{ color: b.accent }}>{`\n${b.highlight}`}</Text> : null}
                </Text>
                <Text style={[styles.text, { color: b.fg }]} numberOfLines={3}>
                  {b.text}
                </Text>
                <Text style={[styles.cta, { color: b.fg }]}>{b.cta} ›</Text>
              </View>
              {b.steps ? (
                <View style={styles.steps}>
                  {b.steps.map((st, i) => (
                    <View key={st.label} style={styles.step}>
                      <View style={styles.stepNum}>
                        <Text style={styles.stepNumText}>{i + 1}</Text>
                      </View>
                      <Text style={{ fontSize: 16 }}>{st.icon}</Text>
                      <Text style={styles.stepLabel}>{st.label}</Text>
                    </View>
                  ))}
                </View>
              ) : (
              <View style={styles.art}>
                <Text style={{ fontSize: 46 }}>{b.art}</Text>
                {!!b.artLabel && (
                  <View style={[styles.tag, { backgroundColor: b.key === 'destaque' ? '#1D5BFF' : '#FFC83D' }]}>
                    <View style={[styles.tagHole, { backgroundColor: b.bg }]} />
                    <Text style={{ color: b.key === 'destaque' ? '#FFFFFF' : '#0B1B33', fontWeight: '900', fontSize: 14 }}>
                      {b.artLabel}
                    </Text>
                  </View>
                )}
              </View>
              )}
            </Pressable>
          </View>
        ))}
      </ScrollView>
      <View style={styles.dots}>
        {BANNERS.map((b, i) => (
          <Pressable key={b.key} onPress={() => go(i)} accessibilityLabel={`Aviso ${i + 1} de ${BANNERS.length}`} hitSlop={8}>
            <View style={[styles.dot, i === index && { width: 22, backgroundColor: colors.primary }]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 18, minHeight: 172 },
  badge: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  title: { fontSize: 22, lineHeight: 26, fontWeight: '900' },
  text: { fontSize: 13, lineHeight: 18, fontWeight: '600', opacity: 0.92 },
  cta: { fontSize: 14, fontWeight: '800', marginTop: 2, textDecorationLine: 'underline' },
  art: { width: 96, alignItems: 'center', gap: 8 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 8,
    paddingRight: 10,
    paddingVertical: 4,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    borderTopLeftRadius: 4,
    borderBottomLeftRadius: 4,
    transform: [{ rotate: '-8deg' }],
  },
  tagHole: { width: 6, height: 6, borderRadius: 3 },
  steps: { width: 126, gap: 6 },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  stepNum: {
    width: 20,
    height: 20,
    flexShrink: 0,
    borderRadius: 10,
    backgroundColor: '#FFC83D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { color: '#0B1B33', fontSize: 11, fontWeight: '900' },
  stepLabel: { color: '#0B1B33', fontSize: 13, fontWeight: '800', flexShrink: 1 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
});
