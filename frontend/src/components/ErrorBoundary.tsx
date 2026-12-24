import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Platform, View, Text, Pressable, StyleSheet } from 'react-native';
import { colors, fonts, radius, spacing } from '../theme';
import { navigationRef } from '../navigation/navRef';
import { reportClientError } from '../diagnostics/report';

interface Props {
  children: ReactNode;
  /** Route name when the boundary wraps one screen (RootNavigator screenLayout); sent with the report. */
  screen?: string;
  /** When this changes while the error is shown (the screen got new params), the screen is tried again. */
  resetKey?: unknown;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

const CLEAR: State = { hasError: false, errorMessage: '' };

/** The component stack React gives, kept short: the first 20 lines. */
const trimStack = (stack?: string | null) =>
  (stack || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 20).join('\n').slice(0, 4000);

/**
 * Shows a calm notice instead of a blank or frozen page when something fails to draw. One wraps the
 * whole app (App.tsx) and one wraps every screen, so a fault in one screen leaves the rest usable.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = CLEAR;

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error?.message || 'An unexpected error occurred' };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    reportClientError({
      kind: 'render',
      message: error?.message || String(error),
      stack: trimStack(errorInfo?.componentStack),
      screen: this.props.screen,
    });
  }

  componentDidUpdate(prev: Props) {
    if (this.state.hasError && prev.resetKey !== this.props.resetKey) this.resetError();
  }

  resetError = () => {
    this.setState(CLEAR);
  };

  /** The first screen of the current sign-in state (Main for members, Landing for visitors). */
  goHome = () => {
    try {
      const first = navigationRef.isReady() ? navigationRef.getRootState()?.routeNames?.[0] : undefined;
      if (first) {
        this.setState(CLEAR);
        navigationRef.resetRoot({ index: 0, routes: [{ name: first }] });
        return;
      }
    } catch {
      /* fall through to a fresh start */
    }
    // The app's navigation is not running (the fault was outside the screens).
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.assign('/');
      return;
    }
    this.setState(CLEAR);
  };

  reload = () => {
    if (typeof window !== 'undefined') window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <View style={styles.card}>
            <Text style={styles.title}>Something went wrong</Text>
            <Text style={styles.subtitle}>
              {this.state.errorMessage}
            </Text>
            <Pressable style={styles.button} onPress={this.resetError} accessibilityRole="button">
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
            <View style={styles.links}>
              <Pressable onPress={this.goHome} accessibilityRole="button" hitSlop={6} style={styles.link}>
                <Text style={styles.linkText}>Go to home</Text>
              </Pressable>
              {Platform.OS === 'web' ? (
                <Pressable onPress={this.reload} accessibilityRole="button" hitSlop={6} style={styles.link}>
                  <Text style={styles.linkText}>Reload page</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: Platform.OS === 'web' ? '#F8FAFC' : colors.bgTint,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
    marginBottom: spacing.lg,
    lineHeight: 20,
  },
  button: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
  },
  buttonText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: '#fff',
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.lg,
    marginTop: spacing.md,
  },
  link: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  linkText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryText,
  },
});
