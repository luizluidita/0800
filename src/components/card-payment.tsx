import { useEffect, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { colors, isDark, Notice } from '@/components/ui';

const PUBLIC_KEY = process.env.EXPO_PUBLIC_MP_PUBLIC_KEY ?? '';
const SDK_URL = 'https://sdk.mercadopago.com/js/v2';

export type CardData = {
  token: string;
  payment_method_id: string;
  payment_type: string;
  email?: string;
  identification?: { type: string; number: string };
};

declare global {
  interface Window {
    MercadoPago?: any;
  }
}

function loadSdk(): Promise<void> {
  if (window.MercadoPago) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SDK_URL}"]`);
    const s = existing ?? document.createElement('script');
    s.addEventListener('load', () => resolve());
    s.addEventListener('error', () => reject(new Error('sdk')));
    if (!existing) {
      s.src = SDK_URL;
      document.head.appendChild(s);
    }
  });
}

/**
 * Formulário de cartão do próprio Mercado Pago (Card Payment Brick).
 * O número do cartão é digitado num campo do Mercado Pago: o Tá Fechado só recebe um token.
 * Só funciona no navegador (o app hoje é web).
 */
export function CardPayment({
  amount,
  email,
  onPay,
}: {
  amount: number;
  email?: string;
  /** Recebe o token e cobra. Deve lançar erro com a mensagem para mostrar se o cartão for recusado. */
  onPay: (data: CardData) => Promise<void>;
}) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const controller = useRef<any>(null);
  const onPayRef = useRef(onPay);
  onPayRef.current = onPay;
  const containerId = 'mp-card-brick';

  useEffect(() => {
    if (Platform.OS !== 'web' || !PUBLIC_KEY) return;
    let cancelled = false;
    loadSdk()
      .then(async () => {
        if (cancelled) return;
        const mp = new window.MercadoPago(PUBLIC_KEY, { locale: 'pt-BR' });
        controller.current = await mp.bricks().create('cardPayment', containerId, {
          initialization: { amount, payer: email ? { email } : undefined },
          customization: {
            visual: { style: { theme: isDark ? 'dark' : 'default' }, texts: { formSubmit: 'Pagar' } },
            paymentMethods: { maxInstallments: 1 },
          },
          callbacks: {
            onReady: () => !cancelled && setState('ready'),
            onError: (e: unknown) => console.warn('Mercado Pago', e),
            onSubmit: (form: any, extra: any) =>
              onPayRef.current({
                token: form.token,
                payment_method_id: form.payment_method_id,
                payment_type: extra?.paymentTypeId ?? 'credit_card',
                email: form.payer?.email,
                identification: form.payer?.identification,
              }),
          },
        });
      })
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
      controller.current?.unmount?.();
      controller.current = null;
    };
  }, [amount, email]);

  if (Platform.OS !== 'web') return <Notice>Pagamento com cartão disponível pelo navegador.</Notice>;
  if (!PUBLIC_KEY) return <Notice tone="warn">Cartão ainda não configurado.</Notice>;

  return (
    <View style={{ gap: 8 }}>
      {state === 'loading' && <Text style={{ color: colors.muted }}>Carregando formulário seguro do Mercado Pago…</Text>}
      {state === 'error' && (
        <Notice tone="warn">Não foi possível abrir o formulário do cartão. Confira a internet ou pague com Pix.</Notice>
      )}
      <View nativeID={containerId} />
    </View>
  );
}
