import { Platform, useWindowDimensions } from 'react-native';
import { breakpoints } from '../theme';
import { desktopSiteOnSmallScreen } from '../web/viewport';

/**
 * Responsive layout. "wide" switches to the desktop web layout from the Web designs
 * (top bar + left navigation + right rails). Narrow screens use the App designs. A phone showing the
 * "desktop site" (a page about 980 pixels wide, zoomed out) is fitted to its screen and laid out at its
 * own width, so it gets the App designs as in its normal mode (web/viewport.ts); a tablet showing the
 * desktop site gets the desktop design it asked for.
 */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const wide = isWeb && (width >= breakpoints.desktop || desktopSiteOnSmallScreen(width));
  const tablet = width >= breakpoints.tablet;
  return { width, height, isWeb, wide, tablet, gutter: wide ? 24 : 16 };
}
