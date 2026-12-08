import { GlassView } from 'expo-glass-effect';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DriveNavigationRole, GlassNavigation } from '../../contracts/src/drive-glass-navigation';

type Props = {
  menu: GlassNavigation;
  role: DriveNavigationRole;
  dark: boolean;
  reduceMotion: boolean;
  onNavigate: (key: GlassNavigation['items'][number]['key']) => void;
};

export default function DriveGlassNavigation({ menu, role, dark, reduceMotion, onNavigate }: Props) {
  const { left, top, width, height } = menu.bounds;
  const capsuleWidth = Math.min(width - 16, 500);
  const icons = role === 'RIDER'
    ? (['house', 'list.bullet.rectangle', 'person.crop.circle'] as const)
    : (['car', 'chart.bar', 'person.crop.circle'] as const);
  return <View pointerEvents="box-none" style={[styles.position, {
    left: left + (width - capsuleWidth) / 2, top: Math.max(0, top - 4), width: capsuleWidth, height,
  }]}>
    <GlassView accessibilityRole="tablist" style={styles.glass} glassEffectStyle="regular"
      colorScheme={dark ? 'dark' : 'light'} isInteractive={!reduceMotion}>
      {menu.items.map(({ key, label }, index) => {
        const selected = menu.selected === key;
        const color = selected ? (dark ? '#a8c6ff' : '#094fca') : (dark ? '#f2f5fc' : '#1c2837');
        return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label}
          accessibilityState={{ selected }} onPress={() => onNavigate(key)}
          style={({ pressed }) => [styles.tab, selected && (dark ? styles.darkSelected : styles.lightSelected),
            pressed && (dark ? styles.darkPressed : styles.lightPressed)]}>
          <SymbolView name={icons[index]!} size={22} tintColor={color} accessible={false}/>
          <Text style={[styles.label, { color }]} numberOfLines={2}>{label}</Text>
        </Pressable>;
      })}
    </GlassView>
  </View>;
}

const styles = StyleSheet.create({
  position: { position: 'absolute', zIndex: 1 },
  glass: { flex: 1, flexDirection: 'row', padding: 4, borderRadius: 32, gap: 3 },
  tab: { flex: 1, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 28, paddingHorizontal: 4 },
  label: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
  lightSelected: { backgroundColor: 'rgba(10, 86, 221, 0.12)' },
  darkSelected: { backgroundColor: 'rgba(133, 179, 255, 0.20)' },
  lightPressed: { backgroundColor: 'rgba(10, 86, 221, 0.19)' },
  darkPressed: { backgroundColor: 'rgba(133, 179, 255, 0.27)' },
});
