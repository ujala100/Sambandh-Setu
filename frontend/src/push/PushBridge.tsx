import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useLinkTo } from '@react-navigation/native';
import { useToast } from '../ui';
import * as WebPush from './webPush';

/**
 * Connects the push worker (public/push-sw.js) to the open app: a tapped notification opens its page
 * here, and a push that arrived while this page was focused (so no notification was shown) appears
 * as a short note, unless the member is already on that page. Rendered inside the navigation.
 */
export function PushBridge({ signedIn }: { signedIn: boolean }) {
  const linkTo = useLinkTo();
  const toast = useToast();
  useEffect(() => {
    if (!signedIn || Platform.OS !== 'web') return undefined;
    return WebPush.listen({
      open: (path) => {
        try { linkTo(path); } catch { window.location.assign(path); }
      },
      arrived: (title, path) => {
        const here = `${window.location.pathname}${window.location.search}`;
        if (title && here !== path) toast.show(title, 'info');
      },
    });
  }, [signedIn, linkTo, toast]);
  return null;
}
