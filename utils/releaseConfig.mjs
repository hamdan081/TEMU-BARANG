/**
 * Week 14 (Sprint 12) — Production Readiness, Environment Separation,
 * Security Audit, and Error Classification utilities for TemuBarang.
 */

const SECRET_KEY_PATTERN = /(secret|private[_-]?key|password|access[_-]?token|refresh[_-]?token|service[_-]?role)/i;
const TECHNICAL_LEAK_PATTERN = /(at\s+[\w.$]+\s+\(|syntaxerror|typeerror|referenceerror|sqlite|postgres|mysql|sql\b|select\s+.+\s+from|column\s+|relation\s+|stack:|econnrefused|undefined is not)/i;

export function resolveAppEnvironment(env = {}, isDev = false) {
  const rawEnv = String(env.EXPO_PUBLIC_APP_ENV || env.APP_ENV || '').trim().toLowerCase();
  const appEnv = rawEnv === 'production' || rawEnv === 'prod'
    ? 'production'
    : rawEnv === 'development' || rawEnv === 'dev'
      ? 'development'
      : isDev
        ? 'development'
        : 'production';

  const rawDebug = String(env.EXPO_PUBLIC_DEBUG_MODE || env.DEBUG_MODE || '').trim().toLowerCase();
  const debugMode = appEnv === 'production'
    ? false
    : rawDebug === 'false'
      ? false
      : rawDebug === 'true' || Boolean(isDev);

  return {
    appEnv,
    isProduction: appEnv === 'production',
    debugMode,
  };
}

export function isHttpsUrl(url) {
  if (typeof url !== 'string') return false;
  return /^https:\/\/[^\s/$.?#].[^\s]*$/i.test(url.trim());
}

export function redactSensitiveText(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    .replace(/((?:access_token|refresh_token|password|secret|api[_-]?key|authorization)\s*[:=]\s*["']?)([^"'\s,&}]+)/gi, '$1[REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_JWT]');
}

export const RELEASE_DEMO_ERROR_SCENARIOS = [
  {
    id: 'network_timeout',
    label: 'Network Timeout',
    error: {
      type: 'TIMEOUT_ERROR',
      status: 0,
      isNetworkError: true,
      isTimeout: true,
      isRetryable: true,
      message: 'Koneksi bermasalah. Periksa jaringan lalu coba lagi.',
    },
  },
  {
    id: 'api_failure',
    label: 'API Failure',
    error: {
      type: 'SERVER_ERROR',
      status: 503,
      isServerError: true,
      isRetryable: true,
      message: 'Layanan sedang bermasalah. Silakan coba kembali.',
    },
  },
  {
    id: 'invalid_response',
    label: 'Invalid Response',
    error: {
      type: 'INVALID_RESPONSE',
      status: 200,
      isRetryable: true,
      message: 'Data belum dapat ditampilkan. Coba muat ulang.',
    },
  },
  {
    id: 'unexpected_state',
    label: 'Unexpected State',
    error: {
      type: 'UNEXPECTED_STATE',
      status: 0,
      isRetryable: true,
      message: 'Terjadi kendala. Silakan kembali atau coba lagi.',
    },
  },
];

export function classifyAppError(error, { isOffline = false } = {}) {
  const rawMessage = typeof error?.message === 'string' ? error.message.trim() : '';
  const safeCustomMessage = rawMessage && !TECHNICAL_LEAK_PATTERN.test(rawMessage)
    ? redactSensitiveText(rawMessage)
    : '';

  if (isOffline) {
    return {
      code: 'NETWORK_TIMEOUT',
      title: 'Tidak Ada Koneksi Internet',
      message: 'Koneksi bermasalah. Periksa jaringan lalu coba lagi.',
      retryable: true,
      recoveryAction: 'Coba Lagi',
    };
  }

  if (error?.isTimeout || error?.type === 'TIMEOUT_ERROR') {
    return {
      code: 'NETWORK_TIMEOUT',
      title: 'Koneksi Waktu Habis',
      message: 'Koneksi bermasalah. Periksa jaringan lalu coba lagi.',
      retryable: true,
      recoveryAction: 'Coba Lagi',
    };
  }

  if (error?.type === 'INVALID_RESPONSE') {
    return {
      code: 'INVALID_RESPONSE',
      title: 'Format Data Tidak Sesuai',
      message: 'Data belum dapat ditampilkan. Coba muat ulang.',
      retryable: true,
      recoveryAction: 'Muat Ulang',
    };
  }

  if (error?.type === 'UNEXPECTED_STATE') {
    return {
      code: 'UNEXPECTED_STATE',
      title: 'Terjadi Kendala Aplikasi',
      message: 'Terjadi kendala. Silakan kembali atau coba lagi.',
      retryable: true,
      recoveryAction: 'Pulihkan Tampilan',
    };
  }

  if (error?.isNetworkError || error?.type === 'NETWORK_ERROR') {
    return {
      code: 'NETWORK_TIMEOUT',
      title: 'Server Tidak Terjangkau',
      message: safeCustomMessage || 'Koneksi bermasalah. Periksa jaringan lalu coba lagi.',
      retryable: true,
      recoveryAction: 'Coba Lagi',
    };
  }

  if (Number(error?.status) >= 500 || error?.type === 'SERVER_ERROR') {
    return {
      code: 'API_FAILURE',
      title: 'Gangguan Server',
      message: safeCustomMessage || 'Layanan sedang bermasalah. Silakan coba kembali.',
      retryable: true,
      recoveryAction: 'Coba Lagi',
    };
  }

  if (Number(error?.status) >= 400 || error?.type === 'CLIENT_ERROR') {
    return {
      code: 'API_FAILURE',
      title: 'Permintaan Gagal',
      message: safeCustomMessage || 'Permintaan tidak dapat diproses. Silakan periksa kembali data Anda.',
      retryable: Boolean(error?.isRetryable),
      recoveryAction: 'Coba Lagi',
    };
  }

  return {
    code: 'UNEXPECTED_STATE',
    title: 'Terjadi Kendala Aplikasi',
    message: 'Terjadi kendala. Silakan kembali atau coba lagi.',
    retryable: true,
    recoveryAction: 'Coba Lagi',
  };
}

export function findExposedPublicSecretKeys(envKeys = []) {
  return envKeys.filter(key => typeof key === 'string' && key.startsWith('EXPO_PUBLIC_') && SECRET_KEY_PATTERN.test(key));
}

export function evaluateReleaseReadiness({
  appEnv = 'development',
  debugMode = true,
  apiBaseUrl = '',
  expoConfig = {},
  envKeys = [],
} = {}) {
  const isProd = appEnv === 'production';
  const exposedSecrets = findExposedPublicSecretKeys(envKeys);
  const androidPkg = expoConfig?.android?.package || '';
  const iosBundle = expoConfig?.ios?.bundleIdentifier || '';
  const version = expoConfig?.version || '';
  const versionCode = expoConfig?.android?.versionCode;
  const buildNumber = expoConfig?.ios?.buildNumber;
  const hasIcon = Boolean(expoConfig?.icon);
  const hasSplash = Array.isArray(expoConfig?.plugins) && expoConfig.plugins.some(p =>
    p === 'expo-splash-screen' || (Array.isArray(p) && p[0] === 'expo-splash-screen')
  );

  const checks = [
    {
      id: 'no_public_secrets',
      label: 'Tidak ada secret di variabel EXPO_PUBLIC_*',
      passed: exposedSecrets.length === 0,
      detail: exposedSecrets.length === 0
        ? 'Aman: tidak ditemukan key sensitif yang dibundel ke client.'
        : `Ditemukan variabel sensitif publik: ${exposedSecrets.join(', ')}`,
    },
    {
      id: 'debug_mode_policy',
      label: 'Debug mode nonaktif pada environment production',
      passed: !isProd || debugMode === false,
      detail: isProd
        ? (debugMode ? 'Bahaya: debug mode masih aktif di production.' : 'Aman: debug mode nonaktif pada build production.')
        : 'Mode development: debug aktif hanya untuk pengembangan lokal.',
    },
    {
      id: 'https_endpoint',
      label: 'API production menggunakan HTTPS',
      passed: !isProd || isHttpsUrl(apiBaseUrl),
      detail: isHttpsUrl(apiBaseUrl)
        ? `Aman: endpoint menggunakan HTTPS (${apiBaseUrl}).`
        : isProd
          ? `Perhatian: endpoint production belum HTTPS (${apiBaseUrl || 'kosong'}).`
          : `Development URL aktif (${apiBaseUrl || 'belum diatur'}). Wajib HTTPS saat production build.`,
    },
    {
      id: 'app_identity',
      label: 'Application ID Android & Bundle Identifier iOS terisi',
      passed: Boolean(androidPkg && iosBundle),
      detail: androidPkg && iosBundle
        ? `Android: ${androidPkg} • iOS: ${iosBundle}`
        : 'Application ID atau Bundle Identifier belum lengkap di app.json.',
    },
    {
      id: 'app_versioning',
      label: 'Versi aplikasi dan build number terkonfigurasi',
      passed: Boolean(version && Number(versionCode) >= 1 && String(buildNumber || '').trim().length > 0),
      detail: `Version ${version || '-'} • Android versionCode ${versionCode ?? '-'} • iOS build ${buildNumber || '-'}`,
    },
    {
      id: 'brand_assets',
      label: 'App icon dan splash screen tersedia',
      passed: hasIcon && hasSplash,
      detail: hasIcon && hasSplash
        ? 'Icon aplikasi dan konfigurasi expo-splash-screen aktif.'
        : 'Periksa kembali konfigurasi icon dan splash screen di app.json.',
    },
  ];

  const passedCount = checks.filter(item => item.passed).length;
  return {
    appEnv,
    isProduction: isProd,
    debugMode,
    passedCount,
    totalCount: checks.length,
    ready: passedCount === checks.length,
    checks,
  };
}
