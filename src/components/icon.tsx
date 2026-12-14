import { createElement } from 'react';
import { Platform, Text } from 'react-native';

// Ícones simples em linha (no site usa SVG; no app nativo, um caractere parecido)
const PATHS = {
  back: 'M19 12H5M11 6l-6 6 6 6',
  heart:
    'M12 20.5s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 7.5 2.8c0 5.5-7.5 10.1-7.5 10.1z',
  share: 'M8.6 13.5l6.8 4M15.4 6.5l-6.8 4M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  list: 'M4 5h4v4H4zM4 15h4v4H4zM12 7h8M12 17h8',
} as const;
const FALLBACK = { back: '←', heart: '♡', share: '⇪', grid: '▦', list: '☰' } as const;

export function Icon({
  name,
  size = 24,
  color,
  filled,
}: {
  name: keyof typeof PATHS;
  size?: number;
  color: string;
  filled?: boolean;
}) {
  if (Platform.OS !== 'web') return <Text style={{ fontSize: size, color }}>{filled ? '♥' : FALLBACK[name]}</Text>;
  return createElement(
    'svg',
    { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
    createElement('path', {
      d: PATHS[name],
      stroke: color,
      strokeWidth: 2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      fill: filled ? color : 'none',
    }),
  );
}
