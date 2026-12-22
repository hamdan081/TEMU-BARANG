import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  RELEASE_DEMO_ERROR_SCENARIOS,
  classifyAppError,
  evaluateReleaseReadiness,
  findExposedPublicSecretKeys,
  isHttpsUrl,
  redactSensitiveText,
  resolveAppEnvironment,
} from '../utils/releaseConfig.mjs';

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

test('Week 14: pemisahan environment development vs production menonaktifkan debug mode di production', () => {
  const devEnv = resolveAppEnvironment({ EXPO_PUBLIC_APP_ENV: 'development', EXPO_PUBLIC_DEBUG_MODE: 'true' }, true);
  assert.equal(devEnv.appEnv, 'development');
  assert.equal(devEnv.isProduction, false);
  assert.equal(devEnv.debugMode, true);

  const prodEnv = resolveAppEnvironment({ EXPO_PUBLIC_APP_ENV: 'production', EXPO_PUBLIC_DEBUG_MODE: 'true' }, false);
  assert.equal(prodEnv.appEnv, 'production');
  assert.equal(prodEnv.isProduction, true);
  assert.equal(prodEnv.debugMode, false);
});

test('Week 14: validasi HTTPS dan audit keamanan mendeteksi secret pada variabel EXPO_PUBLIC_*', () => {
  assert.equal(isHttpsUrl('https://api.temubarang.example.com'), true);
  assert.equal(isHttpsUrl('http://192.168.1.5:4000'), false);
  assert.equal(isHttpsUrl(''), false);

  const exposed = findExposedPublicSecretKeys([
    'EXPO_PUBLIC_API_BASE_URL',
    'EXPO_PUBLIC_APP_ENV',
    'EXPO_PUBLIC_JWT_SECRET',
    'EXPO_PUBLIC_PRIVATE_KEY',
    'EXPO_ACCESS_TOKEN',
  ]);
  assert.deepEqual(exposed, ['EXPO_PUBLIC_JWT_SECRET', 'EXPO_PUBLIC_PRIVATE_KEY']);
});

test('Week 14: redactSensitiveText menyamarkan Bearer token, JWT, dan password pada log diagnostik', () => {
  const sample = 'Authorization: Bearer abc123xyz password=rahasia jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig123';
  const safe = redactSensitiveText(sample);
  assert.doesNotMatch(safe, /abc123xyz/);
  assert.doesNotMatch(safe, /rahasia/);
  assert.doesNotMatch(safe, /eyJhbGciOiJIUzI1NiJ9/);
  assert.match(safe, /\[REDACTED\]/);
  assert.match(safe, /\[REDACTED_JWT\]/);
});

test('Week 14: klasifikasi 4 skenario error (timeout, API failure, invalid response, unexpected state) aman tanpa bocor stack trace', () => {
  assert.equal(RELEASE_DEMO_ERROR_SCENARIOS.length, 4);

  const timeout = classifyAppError({ isTimeout: true, type: 'TIMEOUT_ERROR' });
  assert.equal(timeout.code, 'NETWORK_TIMEOUT');
  assert.equal(timeout.retryable, true);

  const apiFail = classifyAppError({ status: 500, message: 'SQLITE_ERROR: syntax error at table users' });
  assert.equal(apiFail.code, 'API_FAILURE');
  assert.doesNotMatch(apiFail.message, /SQLITE_ERROR|table users/i);

  const invalidResp = classifyAppError({ type: 'INVALID_RESPONSE', status: 200 });
  assert.equal(invalidResp.code, 'INVALID_RESPONSE');
  assert.equal(invalidResp.retryable, true);

  const unexpected = classifyAppError({ type: 'UNEXPECTED_STATE', message: 'TypeError: undefined is not a function at App.js (10:2)' });
  assert.equal(unexpected.code, 'UNEXPECTED_STATE');
  assert.doesNotMatch(unexpected.message, /TypeError|App\.js/i);
});

test('Week 14: app.json, app.config.js, dan eas.json memenuhi App Identity, Versioning, dan Production Build profile', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'app.json'), 'utf8'));
  const easJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'eas.json'), 'utf8'));
  const appConfigFn = require(path.join(rootDir, 'app.config.js'));

  assert.equal(appJson.expo.android.package, 'com.temubarang.app');
  assert.equal(appJson.expo.android.versionCode, 1);
  assert.equal(appJson.expo.ios.bundleIdentifier, 'com.temubarang.app');
  assert.equal(appJson.expo.ios.buildNumber, '1');
  assert.ok(appJson.expo.icon);

  assert.equal(easJson.build.preview.android.buildType, 'apk');
  assert.equal(easJson.build['production-apk'].android.buildType, 'apk');
  assert.equal(easJson.build.production.android.buildType, 'app-bundle');
  assert.equal(easJson.build.production.env.EXPO_PUBLIC_APP_ENV, 'production');
  assert.equal(easJson.build.production.env.EXPO_PUBLIC_DEBUG_MODE, 'false');

  const resolvedConfig = appConfigFn({ config: {} });
  const readiness = evaluateReleaseReadiness({
    appEnv: 'production',
    debugMode: false,
    apiBaseUrl: 'https://api.temubarang.example.com',
    expoConfig: resolvedConfig,
    envKeys: ['EXPO_PUBLIC_APP_ENV', 'EXPO_PUBLIC_API_BASE_URL', 'EXPO_PUBLIC_DEBUG_MODE'],
  });

  assert.equal(readiness.ready, true);
  assert.equal(readiness.passedCount, 6);
  assert.equal(readiness.totalCount, 6);
});
