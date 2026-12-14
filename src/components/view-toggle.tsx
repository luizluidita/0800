import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getViewMode, setViewMode, type ViewMode } from '@/lib/prefs';

import { Icon } from './icon';
import { colors } from './ui';

// Todas as listas de anúncios abertas usam o mesmo modo (grade ou lista)
const listeners = new Set<(v: ViewMode) => void>();
let current: ViewMode = getViewMode();

export function useViewMode(): ViewMode {
  const [mode, setMode] = useState(current);
  useEffect(() => {
    listeners.add(setMode);
    setMode(current);
    return () => {
      listeners.delete(setMode);
    };
  }, []);
  return mode;
}

function change(v: ViewMode) {
  current = v;
  setViewMode(v);
  listeners.forEach((l) => l(v));
}

/** Linha "N anúncios" + botões para ver em grade ou em lista. */
export function ViewToggle({ count, label = 'anúncio' }: { count?: number; label?: string }) {
  const mode = useViewMode();
  return (
    <View style={styles.row}>
      <Text style={styles.count}>
        {count === undefined ? '' : `${count} ${label}${count === 1 ? '' : 's'}`}
      </Text>
      <View style={styles.group}>
        {(['grade', 'lista'] as const).map((m) => {
          const on = mode === m;
          return (
            <Pressable
              key={m}
              onPress={() => change(m)}
              accessibilityRole="button"
              accessibilityLabel={m === 'grade' ? 'Ver em grade' : 'Ver em lista'}
              accessibilityState={{ selected: on }}
              hitSlop={6}
              style={[styles.btn, on && styles.btnOn]}>
              <Icon name={m === 'grade' ? 'grid' : 'list'} size={18} color={on ? '#FFFFFF' : colors.muted} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  count: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  group: {
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btn: { width: 36, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  btnOn: { backgroundColor: colors.primary },
});

/** Propriedades da FlatList para cada modo (a lista é recriada ao trocar de modo). */
export function listProps(mode: ViewMode) {
  return mode === 'grade'
    ? ({ key: 'grade', numColumns: 2, columnWrapperStyle: { gap: 14, paddingHorizontal: 16, marginBottom: 20 } } as const)
    : ({ key: 'lista', numColumns: 1 } as const);
}
