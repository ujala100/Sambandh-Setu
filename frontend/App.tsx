import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display';
import { AuthProvider } from './src/context/AuthContext';
import { LiveProvider } from './src/context/LiveContext';
import { CareersProvider } from './src/careers/CareersContext';
import RootNavigator from './src/navigation/RootNavigator';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { GlobalErrors } from './src/diagnostics/GlobalErrors';
import { reportClientError } from './src/diagnostics/report';
import { useFontsWithRetry } from './src/diagnostics/fonts';
import { ToastProvider } from './src/ui';
import { colors } from './src/theme';

/**
 * The brand fonts are not worth a frozen page: the app starts when they have loaded, when loading
 * them fails, or after this long, with the system's fonts until the brand fonts arrive.
 */
const FONT_WAIT_MS = 2500;
/** The brand faces and the icon font, loaded up front and tried again when a download fails (src/diagnostics/fonts.ts). */
const FONTS = { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, PlayfairDisplay_700Bold, ...Ionicons.font };

export default function App() {
  const [fontsLoaded, fontError] = useFontsWithRetry(FONTS);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), FONT_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (fontError) reportClientError({ kind: 'resource', message: `Fonts did not load: ${fontError.message || fontError.name || 'unknown error'}` });
  }, [fontError]);

  if (!fontsLoaded && !fontError && !waited) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}><ActivityIndicator color={colors.primary} /></View>;
  }
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AuthProvider>
          <CareersProvider>
            <LiveProvider>
              <ToastProvider>
                <GlobalErrors />
                <StatusBar style="dark" />
                <RootNavigator />
              </ToastProvider>
            </LiveProvider>
          </CareersProvider>
        </AuthProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
