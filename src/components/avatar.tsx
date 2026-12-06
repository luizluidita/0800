import { Text, View } from 'react-native';

import { initials } from '@/lib/format';

import { colors } from './ui';

export function Avatar({ name, size = 64 }: { name: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: colors.primaryText, fontSize: size * 0.34, fontWeight: '800' }}>{initials(name)}</Text>
    </View>
  );
}
