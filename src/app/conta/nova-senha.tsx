import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { Button, colors, Field, Notice } from '@/components/ui';
import { supabase } from '@/lib/supabase';

/** Aberta quando a pessoa chega pelo link "Esqueci minha senha" do e-mail. */
export default function NovaSenha() {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function salvar() {
    setError('');
    if (password.length < 6) {
      setError('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) setError(`Não deu para trocar a senha: ${error.message}`);
    else setDone(true);
  }

  if (done)
    return (
      <ScrollView contentContainerStyle={{ padding: 24, gap: 14 }}>
        <Notice tone="ok">Pronto! Sua senha nova foi salva.</Notice>
        <Button title="Ir para o início" onPress={() => router.replace('/')} />
      </ScrollView>
    );

  return (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Notice>Você entrou pelo link do e-mail. Escolha uma senha nova para as próximas vezes.</Notice>
      <Field
        label="Senha nova"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        placeholder="Mínimo 6 caracteres"
        autoFocus
        onSubmitEditing={salvar}
      />
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
      <Button title="Salvar senha" onPress={salvar} loading={loading} disabled={!password} />
    </ScrollView>
  );
}
