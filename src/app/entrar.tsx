import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, colors, Field } from '@/components/ui';
import { SUPABASE_URL, supabase } from '@/lib/supabase';

export default function Entrar() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function signIn() {
    setError('');
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) {
      setError(
        error.message.includes('Invalid login')
          ? 'E-mail ou senha incorretos.'
          : `Não deu para entrar: ${error.message}`,
      );
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', marginBottom: 24 }}>
            <Text style={styles.logo}>APPVENDAS</Text>
            <Text style={{ color: colors.muted }}>Compre e venda perto de você</Text>
          </View>

          <Field
            label="E-mail"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            placeholder="voce@email.com"
          />
          <Field
            label="Senha"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            placeholder="Sua senha"
          />

          {!!error && <Text style={styles.error}>{error}</Text>}

          <Button title="Entrar" onPress={signIn} loading={loading} disabled={!email || !password} />

          <Button title="Criar conta" variant="outline" onPress={() => router.push('/cadastro')} />

          <Text style={styles.server}>Servidor: {SUPABASE_URL}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 14, flexGrow: 1, justifyContent: 'center' },
  logo: { fontSize: 32, fontWeight: '800', color: colors.primary, letterSpacing: 1 },
  error: { color: colors.danger },
  server: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 16 },
});
