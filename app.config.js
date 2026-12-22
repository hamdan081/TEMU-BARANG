// Expo dynamic config: separate development vs production settings and keep secrets out of source files.
// Set GOOGLE_MAPS_API_KEY in the build environment (or EAS Secrets) before creating a native build.
const appJson = require('./app.json');

module.exports = ({ config }) => {
  const expo = appJson.expo;
  const appEnv = (process.env.EXPO_PUBLIC_APP_ENV || process.env.APP_ENV || 'development').toLowerCase() === 'production'
    ? 'production'
    : 'development';
  const debugMode = appEnv === 'production'
    ? false
    : String(process.env.EXPO_PUBLIC_DEBUG_MODE || 'true').toLowerCase() !== 'false';
  const appId = process.env.EXPO_PUBLIC_APP_ID || expo.android?.package || 'com.temubarang.app';
  const mapsApiKey = process.env.GOOGLE_MAPS_API_KEY || '';
  const easProjectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || expo.extra?.eas?.projectId || '';

  return {
    ...config,
    ...expo,
    extra: {
      ...expo.extra,
      release: {
        appEnv,
        debugMode,
        appId,
        version: expo.version,
        androidVersionCode: expo.android?.versionCode || 1,
        iosBuildNumber: expo.ios?.buildNumber || '1',
      },
      ...(easProjectId ? { eas: { ...expo.extra?.eas, projectId: easProjectId } } : {}),
    },
    android: {
      ...expo.android,
      package: appId,
      ...(mapsApiKey
        ? { config: { ...expo.android?.config, googleMaps: { apiKey: mapsApiKey } } }
        : {}),
    },
    ios: {
      ...expo.ios,
      bundleIdentifier: appId,
      ...(mapsApiKey
        ? { config: { ...expo.ios?.config, googleMapsApiKey: mapsApiKey } }
        : {}),
    },
  };
};
