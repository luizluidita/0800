import { router } from 'expo-router';
import { createElement, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, colors, Field, isDark } from '@/components/ui';
import { SUPABASE_URL, supabase } from '@/lib/supabase';

// Endereço desta página (ex.: https://luizluidita.github.io/0800/), para onde o Google e o e-mail de senha voltam
function siteUrl() {
  return window.location.origin + window.location.pathname;
}

/** "G" colorido oficial do Google. */
function GoogleG({ size = 20 }: { size?: number }) {
  if (Platform.OS !== 'web') return <Text style={{ fontSize: size, fontWeight: '800', color: '#4285F4' }}>G</Text>;
  const p = (d: string, fill: string) => createElement('path', { d, fill });
  return createElement(
    'svg',
    { width: size, height: size, viewBox: '0 0 48 48', 'aria-hidden': true },
    p('M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z', '#FFC107'),
    p('M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z', '#FF3D00'),
    p('M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z', '#4CAF50'),
    p('M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z', '#1976D2'),
  );
}

export default function Entrar() {
  const [comEmail, setComEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function signIn() {
    setError('');
    setInfo('');
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) {
      setError(
        error.message.includes('Invalid login')
          ? 'E-mail ou senha incorretos.'
          : error.message.includes('Email not confirmed')
            ? 'Confirme seu e-mail antes de entrar (veja a caixa de entrada e o spam).'
            : `Não deu para entrar: ${error.message}`,
      );
    }
  }

  async function signInWithGoogle() {
    setError('');
    setGoogleLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: siteUrl() } });
    if (error) {
      setGoogleLoading(false);
      setError(`Não deu para entrar com o Google: ${error.message}`);
    }
  }

  async function esqueciSenha() {
    setError('');
    setInfo('');
    const e = email.trim();
    if (!e.includes('@')) {
      setError('Escreva seu e-mail acima e toque de novo em "Esqueci minha senha".');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(e, { redirectTo: siteUrl() });
    setLoading(false);
    if (error) setError(`Não deu para enviar: ${error.message}`);
    else setInfo(`Enviamos um link para ${e}. Abra o e-mail (veja também o spam) para criar uma senha nova.`);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.top}>
            {/* Logo em etiqueta azul, como no resto do app */}
            <View style={styles.logoTag}>
              <View style={styles.logoHole} />
              <Text style={styles.logo}>0800</Text>
            </View>
            <Text style={styles.title}>Compre e venda perto de você</Text>
            <Text style={styles.subtitle}>Anunciar é grátis. Sem taxas.</Text>
          </View>

          <View style={styles.actions}>
            {Platform.OS === 'web' && (
              <Pressable
                onPress={signInWithGoogle}
                disabled={googleLoading}
                accessibilityRole="button"
                style={({ pressed }) => [styles.google, pressed && { opacity: 0.7 }]}>
                {googleLoading ? (
                  <ActivityIndicator color="#1F1F1F" />
                ) : (
                  <>
                    <GoogleG />
                    <Text style={styles.googleText}>Continuar com Google</Text>
                  </>
                )}
              </Pressable>
            )}

            {!comEmail ? (
              <Pressable
                onPress={() => setComEmail(true)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.emailBtn, pressed && { opacity: 0.6 }]}>
                <Text style={styles.emailBtnText}>Entrar com e-mail</Text>
              </Pressable>
            ) : (
              <View style={styles.emailBox}>
                <Field
                  label="E-mail"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoComplete="email"
                  placeholder="voce@email.com"
                  autoFocus
                />
                <Field
                  label="Senha"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="password"
                  placeholder="Sua senha"
                  onSubmitEditing={() => email && password && signIn()}
                />
                <Pressable onPress={esqueciSenha} accessibilityRole="button" style={{ alignSelf: 'flex-end' }}>
                  <Text style={styles.link}>Esqueci minha senha</Text>
                </Pressable>
                <Button title="Entrar" onPress={signIn} loading={loading} disabled={!email || !password} style={{ borderRadius: 26 }} />
              </View>
            )}

            {!!error && <Text style={styles.error}>{error}</Text>}
            {!!info && <Text style={styles.info}>{info}</Text>}
          </View>

          <Pressable onPress={() => router.push('/cadastro')} accessibilityRole="button" style={styles.bottom}>
            <Text style={styles.bottomText}>
              Não tem conta? <Text style={styles.link}>Criar conta</Text>
            </Text>
          </Pressable>

          {__DEV__ && <Text style={styles.server}>Servidor: {SUPABASE_URL}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    flexGrow: 1,
    justifyContent: 'center',
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  top: { alignItems: 'center', marginBottom: 40, gap: 6 },
  logoTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.primary,
    paddingLeft: 14,
    paddingRight: 18,
    paddingVertical: 6,
    borderTopLeftRadius: 22,
    borderBottomLeftRadius: 22,
    borderTopRightRadius: 12,
    borderBottomRightRadius: 12,
    marginBottom: 18,
  },
  logoHole: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.bg },
  logo: { fontSize: 34, fontWeight: '900', color: '#FFFFFF', letterSpacing: 1 },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, textAlign: 'center' },
  subtitle: { fontSize: 15, color: colors.muted, textAlign: 'center' },
  actions: { gap: 12 },
  google: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: isDark ? '#FFFFFF' : '#DADCE0',
  },
  googleText: { fontSize: 16, fontWeight: '600', color: '#1F1F1F' },
  emailBtn: {
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.chip,
  },
  emailBtnText: { fontSize: 16, fontWeight: '600', color: colors.text },
  emailBox: { gap: 12, marginTop: 4 },
  link: { color: colors.primaryText, fontWeight: '700', fontSize: 15 },
  error: { color: colors.danger, textAlign: 'center' },
  info: { color: colors.ok, textAlign: 'center' },
  bottom: { marginTop: 36, alignItems: 'center', padding: 8 },
  bottomText: { color: colors.muted, fontSize: 15 },
  server: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 16 },
});
