import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { colors, Loading, MenuCard, Notice, OptionRow } from '@/components/ui';
import { useUserId } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Prefs = { notify_messages: boolean; notify_searches: boolean; notify_tips: boolean };

const ROWS: { key: keyof Prefs; label: string; hint: string }[] = [
  { key: 'notify_messages', label: 'Mensagens no chat', hint: 'Quando alguém te escrever sobre um anúncio' },
  { key: 'notify_searches', label: 'Buscas salvas', hint: 'Quando aparecer anúncio novo numa busca com alerta' },
  { key: 'notify_tips', label: 'Dicas e novidades', hint: 'Novidades do Tá Fechado e dicas para vender mais' },
];

export default function Notificacoes() {
  const userId = useUserId();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      supabase
        .from('profiles')
        .select('notify_messages,notify_searches,notify_tips')
        .eq('id', userId)
        .maybeSingle()
        .then(({ data }) => setPrefs(data ?? { notify_messages: true, notify_searches: true, notify_tips: false }));
    }, [userId]),
  );

  async function toggle(key: keyof Prefs) {
    if (!prefs || !userId) return;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    const { error } = await supabase.from('profiles').update({ [key]: next[key] }).eq('id', userId);
    if (error) {
      setError(`Não deu para salvar: ${error.message}`);
      setPrefs(prefs);
    } else setError('');
  }

  if (!prefs) return <Loading />;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <MenuCard>
        {ROWS.map((r, i) => (
          <OptionRow
            key={r.key}
            first={i === 0}
            check="switch"
            label={r.label}
            hint={r.hint}
            selected={prefs[r.key]}
            onPress={() => toggle(r.key)}
          />
        ))}
      </MenuCard>
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
      <Notice>
        Por enquanto os avisos aparecem dentro do app (no Chat e em Buscas salvas). Os avisos na tela do celular chegam em
        breve e vão seguir estas escolhas.
      </Notice>
    </ScrollView>
  );
}
