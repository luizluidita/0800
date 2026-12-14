import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { getThemePref, systemIsDark } from '@/lib/prefs';

// Cores do visual "Etiqueta de preço" (claro e escuro).
// O tema é lido uma vez ao abrir o app; ao trocar, a página recarrega.
const LIGHT = {
  primary: '#1D5BFF',
  primaryDark: '#1446CC',
  primaryText: '#1D5BFF',
  primarySoft: '#E7EEFF',
  accent: '#B54708',
  bg: '#F5F7FC',
  card: '#FFFFFF',
  chip: '#E3E9F6',
  text: '#0B1B33',
  muted: '#56657C',
  border: '#DCE3EE',
  danger: '#C4320A',
  tag: '#FFC83D',
  tagText: '#0B1B33',
  ok: '#0F7A4B',
  okSoft: '#E3F5EC',
  warn: '#B54708',
  warnSoft: '#FEF3E2',
};
const DARK: typeof LIGHT = {
  primary: '#2A66FF',
  primaryDark: '#1D5BFF',
  primaryText: '#8CAEFF',
  primarySoft: '#1A2A4D',
  accent: '#F5B451',
  bg: '#0A111E',
  card: '#151F31',
  chip: '#1E2A40',
  text: '#EEF3FA',
  muted: '#A1AEC3',
  border: '#26334B',
  danger: '#FF8A80',
  tag: '#FFC83D',
  tagText: '#0B1B33',
  ok: '#5BD69A',
  okSoft: '#143325',
  warn: '#F5B451',
  warnSoft: '#2E2414',
};

const pref = getThemePref();
export const isDark = pref === 'escuro' || (pref === 'auto' && systemIsDark());
export const colors = isDark ? DARK : LIGHT;

if (typeof document !== 'undefined') {
  document.body.style.backgroundColor = colors.bg;
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
};

export function Button({ title, onPress, variant = 'primary', loading, disabled, style }: ButtonProps) {
  const outline = variant === 'outline';
  const bg = outline ? 'transparent' : variant === 'danger' ? colors.danger : colors.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: outline ? colors.primaryText : bg },
        (pressed || disabled) && { opacity: 0.6 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={outline ? colors.primaryText : '#fff'} />
      ) : (
        <Text style={[styles.buttonText, { color: outline ? colors.primaryText : '#fff' }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={styles.input} {...props} />
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
      <Text style={{ color: selected ? '#fff' : colors.text, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

/** Preço em forma de etiqueta amarela com furinho. */
export function PriceTag({ children, size = 15, style }: { children: ReactNode; size?: number; style?: ViewStyle }) {
  return (
    <View style={[styles.tag, size < 18 && styles.tagSmall, style]}>
      <View style={[styles.tagHole, size < 18 && { width: 5, height: 5 }]} />
      <Text style={{ color: colors.tagText, fontSize: size, fontWeight: '900' }}>{children}</Text>
    </View>
  );
}

/** Título pequeno em maiúsculas para separar grupos (VENDER, COMPRAR...). */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

/** Caixa branca com linhas de menu dentro. */
export function MenuCard({ children }: { children: ReactNode }) {
  return <View style={styles.menuCard}>{children}</View>;
}

export function MenuRow({
  label,
  value,
  onPress,
  danger,
  first,
}: {
  label: string;
  value?: string;
  onPress: () => void;
  danger?: boolean;
  first?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.menuRow, !first && styles.menuLine, pressed && { opacity: 0.6 }]}>
      <Text style={[styles.menuLabel, danger && { color: colors.danger }]}>{label}</Text>
      {!!value && <Text style={styles.menuValue}>{value}</Text>}
      <Text style={[styles.menuArrow, danger && { color: colors.danger }]}>›</Text>
    </Pressable>
  );
}

/** Opção marcável (tema, idioma, avisos). */
export function OptionRow({
  label,
  hint,
  selected,
  onPress,
  first,
  check = 'radio',
}: {
  label: string;
  hint?: string;
  selected: boolean;
  onPress: () => void;
  first?: boolean;
  check?: 'radio' | 'switch';
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={check === 'switch' ? 'switch' : 'radio'}
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [styles.menuRow, { minHeight: 56 }, !first && styles.menuLine, pressed && { opacity: 0.6 }]}>
      <View style={{ flex: 1, gap: 2, paddingVertical: 8 }}>
        <Text style={styles.menuLabel}>{label}</Text>
        {!!hint && <Text style={{ color: colors.muted, fontSize: 13 }}>{hint}</Text>}
      </View>
      {check === 'radio' ? (
        <View style={[styles.radio, selected && { borderColor: colors.primary }]}>
          {selected && <View style={styles.radioDot} />}
        </View>
      ) : (
        <View style={[styles.switch, selected && { backgroundColor: colors.primary }]}>
          <View style={[styles.switchKnob, selected && { alignSelf: 'flex-end' }]} />
        </View>
      )}
    </Pressable>
  );
}

/** Aviso em caixa colorida. */
export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'ok' }) {
  const bg = tone === 'warn' ? colors.warnSoft : tone === 'ok' ? colors.okSoft : colors.primarySoft;
  return (
    <View style={{ backgroundColor: bg, borderRadius: 14, padding: 14 }}>
      <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{children}</Text>
    </View>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <View style={{ padding: 32, alignItems: 'center' }}>
      <Text style={{ color: colors.muted, textAlign: 'center', fontSize: 15 }}>{children}</Text>
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 }}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.tag,
    paddingLeft: 10,
    paddingRight: 12,
    paddingVertical: 4,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    borderTopLeftRadius: 14,
    borderBottomLeftRadius: 14,
  },
  // Etiqueta menor nos cartões (proporção mais leve, como nos apps de anúncios)
  tagSmall: { gap: 6, paddingLeft: 8, paddingRight: 9, paddingVertical: 2 },
  tagHole: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.card },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: colors.muted,
    paddingHorizontal: 4,
    marginTop: 8,
  },
  menuCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  menuRow: { minHeight: 50, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  menuLine: { borderTopWidth: 1, borderTopColor: colors.border },
  menuLabel: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  menuValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
    backgroundColor: colors.chip,
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  menuArrow: { fontSize: 24, color: colors.muted, marginTop: -2 },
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
  switch: { width: 46, height: 28, borderRadius: 14, backgroundColor: colors.chip, padding: 3 },
  switchKnob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  button: {
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '600', color: colors.text },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
});
