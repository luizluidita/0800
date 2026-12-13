import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, colors, Field, Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { signOut } from '@/lib/pwa';
import { supabase } from '@/lib/supabase';

export default function MinhaConta() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [step, setStep] = useState(0); // 0 nada, 1 perguntou, 2 apagando
  const [deleteError, setDeleteError] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      supabase
        .from('profiles')
        .select('name,city,phone')
        .eq('id', userId)
        .maybeSingle()
        .then(({ data }) => {
          setName(data?.name ?? '');
          setCity(data?.city ?? '');
          setPhone(data?.phone ?? '');
          setLoaded(true);
        });
    }, [userId]),
  );

  async function save() {
    if (!userId) return;
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({ name: name.trim(), city: city.trim() || null, phone: phone.trim() || null })
      .eq('id', userId);
    setSaving(false);
    setMsg(error ? `Não deu para salvar: ${error.message}` : 'Salvo ✓');
    setTimeout(() => setMsg(''), 2500);
  }

  async function deleteAccount() {
    setStep(2);
    const { error } = await supabase.rpc('delete_my_account');
    if (error) {
      setDeleteError(`Não deu para excluir: ${error.message}`);
      setStep(1);
      return;
    }
    await supabase.auth.signOut();
  }

  if (!loaded) return <Loading />;
  const provider = session?.user.app_metadata?.provider === 'google' ? 'Google' : 'e-mail e senha';

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.box}>
        <Text style={styles.label}>E-mail</Text>
        <Text style={styles.value}>{session?.user.email}</Text>
        <Text style={styles.muted}>Você entra com {provider}.</Text>
      </View>

      <Field label="Nome" value={name} onChangeText={setName} placeholder="Como quer aparecer nos anúncios" />
      <Field label="Cidade" value={city} onChangeText={setCity} placeholder="Ex.: Ciudad del Este" />
      <Field
        label="Telefone / WhatsApp (opcional)"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        placeholder="Só aparece se você colocar no anúncio"
      />
      <Button title={msg || 'Salvar'} onPress={save} loading={saving} />
      <Button title="Sair da conta" variant="outline" onPress={signOut} />

      <View style={[styles.box, { marginTop: 20 }]}>
        <Text style={[styles.value, { color: colors.danger }]}>Excluir conta</Text>
        <Text style={styles.muted}>
          Apaga seu perfil, seus anúncios, favoritos, buscas e conversas. Não dá para desfazer.
        </Text>
        {step === 0 ? (
          <Button title="Excluir minha conta" variant="outline" onPress={() => setStep(1)} />
        ) : (
          <View style={{ gap: 8 }}>
            <Text style={[styles.value, { fontSize: 15 }]}>Tem certeza? Tudo será apagado.</Text>
            <Button title="Sim, excluir tudo" variant="danger" onPress={deleteAccount} loading={step === 2} />
            <Button title="Cancelar" variant="outline" onPress={() => setStep(0)} />
          </View>
        )}
        {!!deleteError && <Text style={{ color: colors.danger }}>{deleteError}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 48 },
  box: { gap: 6, padding: 14, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted },
  value: { fontSize: 17, fontWeight: '700', color: colors.text },
  muted: { fontSize: 14, color: colors.muted, lineHeight: 20 },
});
