import { useState } from 'react';
import { ScrollView } from 'react-native';

import { MenuCard, Notice, OptionRow } from '@/components/ui';
import { getLangPref, setLangPref, type LangPref } from '@/lib/prefs';

export default function Idioma() {
  const [lang, setLang] = useState<LangPref>(getLangPref());
  const [tried, setTried] = useState(false);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <MenuCard>
        <OptionRow
          first
          label="Português"
          hint="Português do Brasil"
          selected={lang === 'pt'}
          onPress={() => {
            setLang('pt');
            setLangPref('pt');
          }}
        />
        <OptionRow label="Español" hint="Em breve" selected={false} onPress={() => setTried(true)} />
      </MenuCard>
      {tried && (
        <Notice tone="warn">
          A versão em espanhol está sendo preparada. Por enquanto o Tá Fechado funciona só em português.
        </Notice>
      )}
    </ScrollView>
  );
}
