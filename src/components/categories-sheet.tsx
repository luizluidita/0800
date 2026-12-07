import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SHEET_SECTIONS } from '@/lib/category-groups';
import type { Category } from '@/lib/types';

import { colors } from './ui';

type Props = {
  visible: boolean;
  categories: Category[];
  selectedId: number | null;
  onPick: (id: number | null) => void;
  onClose: () => void;
};

/** Folha que sobe de baixo com as 16 categorias em cartões com ícone. */
export function CategoriesSheet({ visible, categories, selectedId, onPick, onClose }: Props) {
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  // Categoria nova que não está em nenhuma seção também aparece
  const known = new Set<string>(SHEET_SECTIONS.flatMap((s) => [...s.slugs]));
  const extra = categories.filter((c) => !known.has(c.slug));

  const sections: { title: string; items: Category[] }[] = SHEET_SECTIONS.map((s) => ({
    title: s.title,
    items: s.slugs.map((slug) => bySlug.get(slug)).filter((c): c is Category => !!c),
  }));
  if (extra.length) sections.push({ title: 'Outras', items: extra });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fechar categorias" />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.head}>
          <Text style={styles.title}>Categorias</Text>
          <Pressable onPress={onClose} accessibilityLabel="Fechar" style={styles.close}>
            <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>✕</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 8 }}>
          {categories.length === 0 && (
            <Text style={{ color: colors.muted, paddingVertical: 24 }}>Não deu para carregar as categorias. Tente de novo.</Text>
          )}
          {sections.map((s) => (
            <View key={s.title} style={{ gap: 10, marginBottom: 8 }}>
              <Text style={styles.section}>{s.title.toUpperCase()}</Text>
              <View style={styles.grid}>
                {s.items.map((c) => (
                  <CatCard key={c.id} icon={c.icon} label={c.name} selected={selectedId === c.id} onPress={() => onPick(c.id)} />
                ))}
              </View>
            </View>
          ))}
          {categories.length > 0 && (
            <View style={styles.grid}>
              <CatCard icon="🗂️" label="Todas as categorias" selected={selectedId === null} onPress={() => onPick(null)} />
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

function CatCard({ icon, label, selected, onPress }: { icon: string; label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.card, selected && { borderColor: colors.primary, borderWidth: 2 }, pressed && { opacity: 0.7 }]}>
      <Text style={styles.icon}>{icon}</Text>
      <Text style={styles.label} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(5,10,20,0.55)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '88%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  title: { flex: 1, fontSize: 22, fontWeight: '800', color: colors.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  section: { fontSize: 12, fontWeight: '800', color: colors.muted, letterSpacing: 0.8, marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: {
    width: '48.4%',
    minHeight: 104,
    padding: 14,
    gap: 8,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'space-between',
  },
  icon: { fontSize: 34 },
  label: { fontSize: 15, fontWeight: '800', color: colors.text },
});
