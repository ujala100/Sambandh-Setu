/**
 * react-native-web 0.21 ignores `accessibilityState`, so on the web a control's state has to go
 * in ARIA props. React Native reads aria-checked, aria-selected, aria-expanded and aria-busy as
 * well, so those are used directly, and Pressable's `disabled` sets aria-disabled. aria-current
 * and aria-pressed exist only on the web: these helpers pair each with `accessibilityState` so
 * Android still announces the item as selected.
 */

/** The link or item the person is on now: a page in a menu, a step, or the row shown in detail. */
export function ariaCurrent(on: boolean, kind: 'page' | 'step' | 'true' = 'page') {
  return { 'aria-current': on ? kind : undefined, accessibilityState: { selected: on } };
}

/** A toggle button or a chip in a set of filters: pressed while it is on. */
export function ariaPressed(on: boolean) {
  return { 'aria-pressed': on, accessibilityState: { selected: on } };
}
