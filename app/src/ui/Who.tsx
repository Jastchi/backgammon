import type { ReactNode } from 'react';
import { View } from 'react-native';
import { space } from '../theme';
import { Avatar } from './Avatar';
import { T } from './text';

/** Somebody, and a word or two about them. `children` go to the right. */
export function Who({ name, detail, lines, size, children }: { name: string; detail: ReactNode; lines?: number; size?: number; children?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Avatar name={name} size={size} />
      <View style={{ flex: 1 }}>
        <T v="strong" numberOfLines={1}>{name}</T>
        <T v="small" dim numberOfLines={lines}>{detail}</T>
      </View>
      {children}
    </View>
  );
}
