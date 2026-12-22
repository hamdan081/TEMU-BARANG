# Release Configuration, Security Audit & EAS Build Checklist (Week 14)

## 1. App Identity & Versioning

| Field | Nilai TemuBarang | Lokasi |
|---|---|---|
| App Name | `TemuBarang` | `app.json` |
| Android Application ID | `com.temubarang.app` | `app.json`, `app.config.js` |
| iOS Bundle Identifier | `com.temubarang.app` | `app.json`, `app.config.js` |
| App Version | `1.0.0` | `app.json` |
| Android Version Code | `1` | `app.json` |
| iOS Build Number | `1` | `app.json` |
| App Icon | `./assets/images/icon.png` + adaptive icon Android | `app.json` |
| Splash Screen | `expo-splash-screen` (`./assets/images/splash-icon.png`) | `app.json` |

## 2. Pemisahan Environment

- **Development (`EXPO_PUBLIC_APP_ENV=development`):**
  - `EXPO_PUBLIC_DEBUG_MODE=true`
  - Endpoint dapat memakai IP LAN lokal (mis. `http://192.168.1.5:4000`) untuk pengujian dengan server lokal.
- **Production (`EXPO_PUBLIC_APP_ENV=production`):**
  - `EXPO_PUBLIC_DEBUG_MODE=false` (otomatis dipaksa `false` oleh `app.config.js` dan `resolveAppEnvironment`).
  - Endpoint wajib menggunakan **HTTPS** (mis. `https://api.temubarang.example.com`).
  - Log diagnostik di `App.js`, `services/api.js`, dan `hooks/useAccelerometer.js` hanya aktif saat `__DEV__`.

## 3. Security Release Audit

- [x] Tidak ada API secret atau private key di source code maupun di variabel `EXPO_PUBLIC_*`.
- [x] Debug mode dinonaktifkan pada profile `production` dan `production-apk` di `eas.json`.
- [x] Permission perangkat dibatasi sesuai fitur (`expo-location` when-in-use, `expo-sensors` motion, `expo-notifications`, `expo-image-picker`).
- [x] Log tidak menampilkan token, password, atau stack trace internal (tervalidasi lewat `redactSensitiveText` & `classifyAppError`).
- [x] Validasi HTTPS tersedia pada `evaluateReleaseReadiness` dan panel Release Check.
- [ ] Pastikan `EXPO_PUBLIC_API_BASE_URL` pada EAS Environment / `.env` sudah diisi URL HTTPS server production aktif sebelum menjalankan build final.

## 4. Perintah Expo EAS Build (Jalankan di Laptop)

1. Login ke akun Expo dan inisialisasi project (sekali saja):
   ```bash
   npx eas-cli login
   npx eas-cli project:init
   ```
2. Set environment variable production di Expo Dashboard atau CLI (jangan taruh secret di `EXPO_PUBLIC_*`):
   ```bash
   npx eas-cli env:create --name EXPO_PUBLIC_API_BASE_URL --value https://api-production-anda.com --environment production --visibility plaintext
   ```
3. Build **Android APK** (praktis untuk instalasi langsung & uji di HP fisik saat Final Demo):
   ```bash
   npx eas-cli build --platform android --profile production-apk
   ```
4. Build **Android AAB** (format distribusi Google Play):
   ```bash
   npx eas-cli build --platform android --profile production
   ```
5. Build **iOS IPA** (membutuhkan akun Apple Developer):
   ```bash
   npx eas-cli build --platform ios --profile production
   ```
