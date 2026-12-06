import { ScrollView } from 'react-native';

import { MenuCard, Notice, OptionRow } from '@/components/ui';
import { getThemePref, setThemePref, type ThemePref } from '@/lib/prefs';

const OPTIONS: { key: ThemePref; label: string; hint: string }[] = [
  { key: 'auto', label: 'Automático', hint: 'Segue o modo claro ou escuro do celular' },
  { key: 'claro', label: 'Claro', hint: 'Fundo claro sempre' },
  { key: 'escuro', label: 'Escuro', hint: 'Fundo escuro, melhor à noite' },
];

export default function Tema() {
  const current = getThemePref();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <MenuCard>
        {OPTIONS.map((o, i) => (
          <OptionRow
            key={o.key}
            first={i === 0}
            label={o.label}
            hint={o.hint}
            selected={current === o.key}
            onPress={() => o.key !== current && setThemePref(o.key)}
          />
        ))}
      </MenuCard>
      <Notice>O app recarrega rapidinho para aplicar as cores. A escolha fica salva neste aparelho.</Notice>
    </ScrollView>
  );
}
