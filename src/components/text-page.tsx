import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors } from './ui';

/** Página de texto simples: blocos com título e parágrafos/itens. */
export type Block = { title?: string; text?: string; items?: string[] };

export function TextPage({ intro, blocks, footer }: { intro?: string; blocks: Block[]; footer?: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      {!!intro && <Text style={styles.intro}>{intro}</Text>}
      {blocks.map((b, i) => (
        <View key={i} style={styles.block}>
          {!!b.title && <Text style={styles.title}>{b.title}</Text>}
          {!!b.text && <Text style={styles.text}>{b.text}</Text>}
          {b.items?.map((it, j) => (
            <View key={j} style={styles.item}>
              <Text style={styles.bullet}>•</Text>
              <Text style={[styles.text, { flex: 1 }]}>{it}</Text>
            </View>
          ))}
        </View>
      ))}
      {footer}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 48 },
  intro: { fontSize: 16, color: colors.text, lineHeight: 23 },
  block: { gap: 6, padding: 14, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  text: { fontSize: 15, color: colors.text, lineHeight: 22 },
  item: { flexDirection: 'row', gap: 8 },
  bullet: { fontSize: 15, color: colors.muted, lineHeight: 22 },
});
