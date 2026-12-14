import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { colors, Loading, MenuCard, Notice, OptionRow } from '@/components/ui';
import { InstallSteps } from '@/components/install-banner';
import { useUserId } from '@/lib/auth';
import { enablePush, isIOS, pushState, type PushState } from '@/lib/pwa';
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
  const [device, setDevice] = useState<PushState>(pushState());
  const [busy, setBusy] = useState(false);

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
      <DeviceCard
        state={device}
        busy={busy}
        onEnable={async () => {
          if (!userId) return;
          setBusy(true);
          setDevice(await enablePush(userId));
          setBusy(false);
        }}
      />
    </ScrollView>
  );
}

/** Situação dos avisos neste celular (a permissão é do aparelho, não da conta). */
function DeviceCard({ state, busy, onEnable }: { state: PushState; busy: boolean; onEnable: () => void }) {
  if (state === 'granted')
    return <Notice tone="ok">Avisos ligados neste aparelho. As escolhas acima valem para todos os seus aparelhos.</Notice>;
  if (state === 'default')
    return (
      <View style={{ backgroundColor: colors.primarySoft, borderRadius: 14, padding: 14, gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>
          Os avisos ainda estão desligados neste aparelho. Ligue para saber na hora quando chegar mensagem.
        </Text>
        <Pressable
          onPress={onEnable}
          disabled={busy}
          style={{ backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 12, alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>{busy ? 'Ativando…' : 'Ativar avisos'}</Text>
        </Pressable>
      </View>
    );
  if (state === 'denied')
    return (
      <Notice tone="warn">
        Os avisos estão bloqueados neste aparelho. Para liberar:{' '}
        {isIOS
          ? 'Ajustes do iPhone › Notificações › Tá Fechado › Permitir Notificações.'
          : 'segure o ícone do Tá Fechado › Informações do app › Notificações › Permitir.'}
      </Notice>
    );
  if (state === 'needs-install')
    return (
      <View style={{ backgroundColor: colors.primarySoft, borderRadius: 14, padding: 14, gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '700' }}>
          No iPhone, os avisos só funcionam com o app instalado na tela de início:
        </Text>
        <InstallSteps />
      </View>
    );
  return <Notice>Este navegador não recebe avisos. Os avisos continuam aparecendo dentro do app, no Chat.</Notice>;
}
