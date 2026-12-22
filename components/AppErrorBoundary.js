import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme';
import { classifyAppError, redactSensitiveText } from '../utils/releaseConfig.mjs';

const IS_DEV = typeof __DEV__ !== 'undefined' && __DEV__;

/**
 * Week 14 (Sprint 12) — Application Stability Error Boundary.
 * Menangkap unexpected state / render error agar aplikasi tidak langsung crash,
 * menampilkan pesan ramah tanpa detail teknis sensitif, dan menyediakan jalur pemulihan.
 */
export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorInfo: classifyAppError({ type: 'UNEXPECTED_STATE', message: error?.message }),
    };
  }

  componentDidCatch(error) {
    if (IS_DEV) {
      console.warn('[AppErrorBoundary]', redactSensitiveText(error?.message || 'Unexpected render error'));
    }
  }

  handleRecover = () => {
    this.setState({ hasError: false, errorInfo: null });
    this.props.onRecover?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const info = this.state.errorInfo || classifyAppError({ type: 'UNEXPECTED_STATE' });

    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.card} accessibilityLiveRegion="polite">
          <View style={styles.iconWrap}>
            <Ionicons name="shield-checkmark-outline" size={32} color={theme.colors.primary} />
          </View>
          <Text style={styles.title} accessibilityRole="header">{info.title}</Text>
          <Text style={styles.message}>{info.message}</Text>
          <Pressable
            onPress={this.handleRecover}
            accessibilityRole="button"
            accessibilityLabel="Pulihkan Aplikasi"
            style={styles.button}
          >
            <Text style={styles.buttonText}>{info.recoveryAction || 'Pulihkan Aplikasi'}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 24,
    alignItems: 'center',
    ...theme.shadow.sm,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    ...theme.type.h2,
    color: theme.colors.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    ...theme.type.bodySm,
    color: theme.colors.textMuted,
    textAlign: 'center',
    marginBottom: 20,
  },
  button: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    minHeight: theme.size.button,
    minWidth: 180,
    paddingHorizontal: 22,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: theme.colors.onPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
});
