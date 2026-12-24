import React from 'react';
import Svg, { Path } from 'react-native-svg';

/**
 * Pen's mark: a quill (feather pen). Drawn as an outline at the same weight as the other navigation
 * icons; `filled` is the selected state, where the shaft and barbs are cut out in `cutColor` (the
 * colour behind the icon).
 */
export function FeatherIcon({ size = 22, color = '#263B31', filled = false, cutColor = '#FFFFFF', label }: { size?: number; color?: string; filled?: boolean; cutColor?: string; label?: string }) {
  const inner = filled ? cutColor : color;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel={label} accessible={!!label}>
      {/* Vane: from the tip at the top right down to the base of the feather. */}
      <Path
        d="M20.4 3.6c-5.9.3-10.5 3.7-12.2 9.6l-.9 3.1 3.1-.9c5.9-1.7 9.3-6.3 9.6-12.2z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      {/* Shaft, ending in the nib at the bottom left. */}
      <Path d="M15.2 8.8 3.6 20.4" stroke={inner} strokeWidth={1.7} strokeLinecap="round" />
      {filled ? <Path d="M7.9 16.1 3.6 20.4" stroke={color} strokeWidth={1.7} strokeLinecap="round" /> : null}
      {/* Two barbs. */}
      <Path d="M12.2 11.8h3.9M10.3 13.7h2.9" stroke={inner} strokeWidth={1.4} strokeLinecap="round" />
    </Svg>
  );
}
