import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  canPromptInstall,
  isAndroid,
  isInAppBrowser,
  isIOS,
  isIOSSafari,
  isMobile,
  isStandalone,
  looksInstalled,
  markInstalled,
  promptInstall,
  snooze,
  snoozed,
} from '@/lib/pwa';

import { colors } from './ui';

const SNOOZE_INSTALL = 'tf-aviso-instalar';
const SNOOZE_OPEN = 'tf-aviso-abrir-app';

type Mode = 'install' | 'open-app' | null;

/**
 * Faixa no topo do site, no celular (no app aberto pelo ícone ela nunca aparece):
 *  - ainda não instalou: "Baixe o app Tá Fechado" com botão Instalar (Android abre a janela do Chrome;
 *    iPhone e navegador do Instagram mostram o passo a passo);
 *  - já instalou: "O app já está neste aparelho. Abra o Tá Fechado pelo ícone".
 */
export function InstallBanner() {
  const [mode, setMode] = useState<Mode>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || isStandalone() || !isMobile) return;
    let alive = true;
    const decide = async () => {
      const installed = await looksInstalled();
      if (!alive) return;
      if (installed) setMode(snoozed(SNOOZE_OPEN) ? null : 'open-app');
      else setMode(snoozed(SNOOZE_INSTALL) ? null : 'install');
    };
    decide();
    // Instalou agora pela janela do Chrome: troca o aviso
    const onInstalled = () => {
      markInstalled();
      setHelp(false);
      setMode('open-app');
    };
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('tf-install-ready', decide);
    return () => {
      alive = false;
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('tf-install-ready', decide);
    };
  }, []);

  if (!mode) return null;

  const close = () => {
    snooze(mode === 'install' ? SNOOZE_INSTALL : SNOOZE_OPEN, mode === 'install' ? 3 : 1);
    setMode(null);
  };

  const install = async () => {
    if (canPromptInstall()) {
      await promptInstall();
      return;
    }
    setHelp(true);
  };

  return (
    <>
      <View style={styles.bar} accessibilityRole="banner">
        <View style={styles.iconBox}>
          <Text style={styles.iconText}>{mode === 'install' ? '⬇' : '📱'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{mode === 'install' ? 'Baixe o app Tá Fechado' : 'O app já está neste aparelho'}</Text>
          <Text style={styles.text}>
            {mode === 'install'
              ? 'Grátis, em tela cheia e com avisos de mensagem.'
              : 'Para usar sem o navegador, abra o Tá Fechado pelo ícone dele.'}
          </Text>
        </View>
        {mode === 'install' && (
          <Pressable onPress={install} style={styles.cta} accessibilityRole="button">
            <Text style={styles.ctaText}>Instalar</Text>
          </Pressable>
        )}
        <Pressable onPress={close} style={styles.close} accessibilityLabel="Fechar aviso" hitSlop={8}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>

      <Modal visible={help} transparent animationType="fade" onRequestClose={() => setHelp(false)}>
        <Pressable style={styles.backdrop} onPress={() => setHelp(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>Instalar o Tá Fechado</Text>
            <InstallSteps />
            <Pressable onPress={() => setHelp(false)} style={styles.sheetBtn} accessibilityRole="button">
              <Text style={styles.sheetBtnText}>Entendi</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/** Passo a passo de instalar, conforme o celular e o navegador. */
export function InstallSteps() {
  let steps: string[];
  if (isInAppBrowser) {
    steps = [
      isIOS
        ? 'Toque nos três pontinhos (⋯) no canto da tela.'
        : 'Toque nos três pontinhos (⋮) no canto de cima da tela.',
      isIOS ? 'Escolha "Abrir no navegador externo" (vai abrir no Safari).' : 'Escolha "Abrir no Chrome" ou "Abrir no navegador".',
      'No navegador, toque em Instalar na faixa azul do topo.',
    ];
  } else if (isIOS) {
    steps = [
      isIOSSafari
        ? 'Toque no botão Compartilhar (quadrado com seta para cima) na barra do Safari.'
        : 'Toque no botão Compartilhar (quadrado com seta para cima). Se não aparecer, abra tafechado.app no Safari.',
      'Role a lista e toque em "Adicionar à Tela de Início".',
      'Toque em "Adicionar". O ícone do Tá Fechado aparece junto dos seus apps.',
    ];
  } else if (isAndroid) {
    steps = [
      'Toque nos três pontinhos (⋮) do navegador, no canto de cima.',
      'Toque em "Instalar app" ou "Adicionar à tela inicial".',
      'Confirme em "Instalar". O ícone do Tá Fechado aparece junto dos seus apps.',
    ];
  } else {
    steps = ['No menu do navegador, escolha "Instalar Tá Fechado" ou "Adicionar à tela inicial".'];
  }
  return (
    <View style={{ gap: 12 }}>
      {steps.map((s, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <View style={styles.stepNum}>
            <Text style={styles.stepNumText}>{i + 1}</Text>
          </View>
          <Text style={styles.stepText}>{s}</Text>
        </View>
      ))}
      <Text style={[styles.stepText, { color: colors.muted, fontSize: 13 }]}>
        Depois é só abrir pelo ícone: o app abre em tela cheia, sem a barra do navegador.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0B1B33',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: { fontSize: 20, color: '#fff' },
  title: { color: '#fff', fontWeight: '800', fontSize: 15 },
  text: { color: '#C9D4E6', fontSize: 13, lineHeight: 18, marginTop: 2 },
  cta: { backgroundColor: '#1D5BFF', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  ctaText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    paddingBottom: 30,
    gap: 18,
  },
  sheetTitle: { color: colors.text, fontWeight: '800', fontSize: 20 },
  sheetBtn: { backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 14, alignItems: 'center' },
  sheetBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { color: colors.primaryText, fontWeight: '800' },
  stepText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
});
