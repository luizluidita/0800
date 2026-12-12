import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text } from 'react-native';

import { Button, colors, Field } from '@/components/ui';
import { supabase } from '@/lib/supabase';

export default function Cadastro() {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function signUp() {
    setMessage('');
    if (password.length < 6) {
      setMessage('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { name: name.trim(), city: city.trim() },
        // O link de confirmação do e-mail volta para o mesmo endereço do site (ex.: https://tafechado.app/)
        emailRedirectTo: Platform.OS === 'web' && typeof window !== 'undefined' ? `${window.location.origin}/` : undefined,
      },
    });
    setLoading(false);
    if (error) setMessage(`Não deu para criar a conta: ${error.message}`);
    else if (!data.session) setMessage('Conta criada! Confira seu e-mail para confirmar e depois entre.');
    // Com sessão, o app troca sozinho para a tela inicial.
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Field label="Seu nome" value={name} onChangeText={setName} placeholder="Como quer aparecer" />
      <Field label="Cidade" value={city} onChangeText={setCity} placeholder="Ex.: Campinas" />
      <Field
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="voce@email.com"
      />
      <Field
        label="Senha"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        placeholder="Mínimo 6 caracteres"
      />
      {!!message && <Text style={{ color: colors.text }}>{message}</Text>}
      <Button
        title="Criar conta"
        onPress={signUp}
        loading={loading}
        disabled={!name || !email || !password}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({ container: { padding: 24, gap: 14 } });
