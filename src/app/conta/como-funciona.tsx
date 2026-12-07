import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/components/ui';

// Como a compra e venda funciona: tudo combinado direto entre as pessoas,
// entrega em mãos e pagamento na hora (Pix ou dinheiro). O app não fica com o dinheiro.
const STEPS = [
  {
    icon: '🔎',
    title: 'Encontre o que procura',
    text: 'Busque ou navegue pelas categorias. Veja fotos, descrição, preço e o perfil de quem vende.',
  },
  {
    icon: '🛒',
    title: 'Toque em Comprar',
    text: 'O vendedor recebe o pedido na hora. Se aceitar, o anúncio fica Reservado para você. Nada é cobrado pelo app.',
  },
  {
    icon: '💬',
    title: 'Combine pelo chat',
    text: 'Tire dúvidas, negocie o preço e combine local, dia e horário da entrega (tem botão para isso no chat). Tudo fica registrado.',
  },
  {
    icon: '📍',
    title: 'Encontre em local público',
    text: 'Shopping, posto, praça ou outro lugar movimentado, de dia. Se puder, vá acompanhado.',
  },
  {
    icon: '✅',
    title: 'Confira antes de pagar',
    text: 'Teste o produto, veja se funciona e confira documentos, nota e número de série.',
  },
  {
    icon: '💵',
    title: 'Pague na hora, em mãos',
    text: 'Pix ou dinheiro, direto para quem vende, no momento da entrega. Confira no app do banco se o Pix caiu de verdade.',
  },
  {
    icon: '⭐',
    title: 'Negócio concluído',
    text: 'Depois da entrega, os dois tocam em "Negócio concluído" no chat. O anúncio vai para Vendidos e vocês podem se avaliar.',
  },
];

export default function ComoFunciona() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>Comprar e vender é simples e direto</Text>
        <Text style={styles.heroText}>
          Quem compra e quem vende combinam tudo entre si. O app não cobra nada sobre a venda e não fica com o seu dinheiro.
        </Text>
      </View>

      {STEPS.map((s, i) => (
        <View key={s.title} style={styles.step}>
          <View style={styles.left}>
            <View style={styles.num}>
              <Text style={styles.numText}>{i + 1}</Text>
            </View>
            {i < STEPS.length - 1 && <View style={styles.line} />}
          </View>
          <View style={styles.card}>
            <Text style={{ fontSize: 30 }}>{s.icon}</Text>
            <Text style={styles.title}>{s.title}</Text>
            <Text style={styles.text}>{s.text}</Text>
          </View>
        </View>
      ))}

      <View style={styles.warn}>
        <Text style={styles.title}>🛡️ Fique atento</Text>
        <Text style={styles.text}>
          Nunca cobramos taxas por e-mail, WhatsApp ou telefone, e nunca pedimos senha ou código pelo chat. Não pague adiantado a
          quem você não conhece.
        </Text>
      </View>

      <Pressable onPress={() => router.push('/conta/seguranca' as never)} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
        <Text style={styles.linkText}>Ver todas as dicas de segurança ›</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 48, gap: 0 },
  hero: { backgroundColor: '#0F7A4B', borderRadius: 20, padding: 18, gap: 8, marginBottom: 18 },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', lineHeight: 27 },
  heroText: { color: '#FFFFFF', fontSize: 15, lineHeight: 21, fontWeight: '600', opacity: 0.95 },
  step: { flexDirection: 'row', gap: 12 },
  left: { width: 32, alignItems: 'center' },
  num: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.tag, alignItems: 'center', justifyContent: 'center' },
  numText: { color: colors.tagText, fontWeight: '900', fontSize: 15 },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 4 },
  card: {
    flex: 1,
    gap: 4,
    padding: 14,
    marginBottom: 12,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  text: { fontSize: 15, lineHeight: 21, color: colors.text },
  warn: { gap: 6, padding: 14, borderRadius: 16, backgroundColor: colors.warnSoft, marginTop: 6 },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { color: colors.primaryText, fontWeight: '800', fontSize: 15 },
});
