// App instalável (site que vira app): saber se está aberto pelo ícone, instalar e avisos no celular.
import { Platform } from 'react-native';

import { supabase, SUPABASE_URL } from './supabase';

const web = Platform.OS === 'web' && typeof window !== 'undefined';
const ua = web ? navigator.userAgent : '';

export const isIOS = web && (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1));
export const isAndroid = web && /Android/i.test(ua);
export const isMobile = isIOS || isAndroid;
/** Navegador de dentro do Instagram/Facebook/TikTok: não deixa instalar, precisa abrir no navegador de verdade. */
export const isInAppBrowser = web && /Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|musical_ly|Snapchat/i.test(ua);
/** No iPhone, só o Safari instala (os outros navegadores mostram o mesmo menu "Compartilhar" nas versões novas). */
export const isIOSSafari = isIOS && !isInAppBrowser && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);

/** Aberto pelo ícone do app (tela cheia, sem barra do navegador). */
export function isStandalone(): boolean {
  if (!web) return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const INSTALLED_KEY = 'tf-app-instalado';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type W = Window & { __tfInstall?: InstallEvent | null };

/** O Chrome/Android guarda aqui o pedido de instalação (pego no index.html, antes do app carregar). */
export function canPromptInstall(): boolean {
  return web && !!(window as W).__tfInstall;
}

/** Abre a janela "Instalar app" do Android. Devolve true se a pessoa aceitou. */
export async function promptInstall(): Promise<boolean> {
  const ev = web ? (window as W).__tfInstall : null;
  if (!ev) return false;
  (window as W).__tfInstall = null;
  await ev.prompt();
  const { outcome } = await ev.userChoice;
  if (outcome === 'accepted') markInstalled();
  return outcome === 'accepted';
}

export function markInstalled() {
  try {
    localStorage.setItem(INSTALLED_KEY, '1');
  } catch {}
}

/** O app já foi instalado neste aparelho? (lembrado ao abrir pelo ícone, e o Chrome do Android também confere) */
export async function looksInstalled(): Promise<boolean> {
  if (!web) return false;
  if (isStandalone()) {
    markInstalled();
    return true;
  }
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  if (nav.getInstalledRelatedApps) {
    try {
      const apps = await nav.getInstalledRelatedApps();
      if (apps.length > 0) return true;
      // O Chrome diz com certeza que não está (ex.: a pessoa desinstalou): esquece o que estava lembrado
      if (isAndroid && /Chrome\//.test(ua) && !/SamsungBrowser|EdgA|OPR\//.test(ua)) {
        try {
          localStorage.removeItem(INSTALLED_KEY);
        } catch {}
        return false;
      }
    } catch {}
  }
  try {
    return localStorage.getItem(INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
}

// Escolhas da pessoa: fechar o aviso de instalar, "agora não" nos avisos
export function snoozed(key: string): boolean {
  try {
    const until = Number(localStorage.getItem(key) || 0);
    return until > Date.now();
  } catch {
    return false;
  }
}
export function snooze(key: string, days: number) {
  try {
    localStorage.setItem(key, String(Date.now() + days * 86400000));
  } catch {}
}

// ===== Avisos no celular (notificações) =====

// A chave pública dos avisos vem do servidor (a função "avisos" cria o par de chaves sozinha, no próprio Supabase)
let vapidKey: Promise<string> | undefined;
function getVapidKey(): Promise<string> {
  vapidKey ??= fetch(`${SUPABASE_URL}/functions/v1/avisos`)
    .then((r) => (r.ok ? r.json() : {}))
    .then((j: { publicKey?: string }) => j.publicKey || '')
    .catch(() => '');
  return vapidKey.then((k) => {
    if (!k) vapidKey = undefined; // tenta de novo na próxima vez
    return k;
  });
}

export type PushState = 'unsupported' | 'needs-install' | 'default' | 'granted' | 'denied';

export function pushState(): PushState {
  if (!web || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    // No iPhone os avisos só existem com o app instalado na tela de início
    return isIOS && !isStandalone() ? 'needs-install' : 'unsupported';
  }
  return Notification.permission as PushState;
}

function keyToBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Guarda no banco o "endereço" de avisos deste aparelho, para o servidor mandar mensagens novas. */
export async function saveSubscription(userId: string): Promise<boolean> {
  if (pushState() !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const key = await getVapidKey();
      if (!key) return false;
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) });
    }
    const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return false;
    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: userId,
        endpoint: j.endpoint,
        p256dh: j.keys.p256dh,
        auth: j.keys.auth,
        device: isIOS ? 'iphone' : isAndroid ? 'android' : 'computador',
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: 'endpoint' },
    );
    return !error;
  } catch {
    return false;
  }
}

/** Pede a permissão do celular e já liga os avisos. Devolve o resultado. */
export async function enablePush(userId: string): Promise<PushState> {
  if (pushState() === 'unsupported' || pushState() === 'needs-install') return pushState();
  const result = await Notification.requestPermission();
  if (result === 'granted') await saveSubscription(userId);
  return result as PushState;
}

/** Ao sair da conta: este aparelho para de receber avisos daquela pessoa. */
export async function removeSubscription() {
  if (!web || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  } catch {}
}

/** Sair da conta e parar os avisos deste aparelho. */
export async function signOut() {
  await removeSubscription();
  await supabase.auth.signOut();
}
