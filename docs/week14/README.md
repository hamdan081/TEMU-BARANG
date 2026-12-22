# Week 14 — Production Readiness & Release Engineering (Sprint 12)

Implementasi tahap akhir **TemuBarang** dari aplikasi yang sudah dioptimalkan (Sprint 11) menjadi **Release Candidate** yang konsisten, aman, tervalidasi, dan siap dibuild via Expo EAS.

## Ringkasan Implementasi

| Aspek Week 14 | Penerapan di TemuBarang | File Utama |
|---|---|---|
| Responsive UI & Safe Area | Beralih ke `SafeAreaProvider` & `SafeAreaView` dari `react-native-safe-area-context`, konsistensi layout portrait/landscape & tablet (`supportsTablet: true`, `useWindowDimensions`), serta UI states lengkap (loading, empty, success, error) | `App.js`, `app.json` |
| Error Handling & Stability | Klasifikasi 4 skenario error (`Network Timeout`, `API Failure`, `Invalid Response`, `Unexpected State`), `AppErrorBoundary` untuk pemulihan crash tak terduga, dan panel **Demo Error Handling & Recovery** di Pengaturan Aplikasi | `utils/releaseConfig.mjs`, `components/AppErrorBoundary.js`, `services/api.js`, `App.js` |
| Environment & Security Audit | Pemisahan konfigurasi `development` vs `production`, proteksi `console.log`/`console.warn` dengan `__DEV__`, redaksi token/JWT pada log, validasi HTTPS production, serta audit variabel `EXPO_PUBLIC_*` | `.env.example`, `app.config.js`, `utils/releaseConfig.mjs`, `services/api.js`, `hooks/useAccelerometer.js` |
| EAS Build & App Identity | Penambahan `eas.json` (`development`, `preview` APK, `production-apk`, `production` AAB), `android.package` (`com.temubarang.app`), `android.versionCode`, `ios.bundleIdentifier`, `ios.buildNumber`, icon & splash screen | `eas.json`, `app.json`, `app.config.js` |
| Final QA & Final Demo | Panel **Production Readiness & Release Check (Week 14)** di Pengaturan Aplikasi, unit test `test:week14`, serta dokumen checklist QA dan panduan Final Demo | `App.js`, `tests/week14.release.test.mjs`, `docs/week14/` |

## Lokasi Menu Demo di Aplikasi

Buka **Lainnya → Pengaturan Aplikasi**:
- **Production Readiness & Release Check (Week 14):** menampilkan status environment, debug mode, App ID, versi/build number, API endpoint, dan 6 kriteria audit keamanan rilis.
- **Demo Error Handling & Recovery (Week 14):** memilih salah satu dari 4 skenario error (Network Timeout, API Failure, Invalid Response, Unexpected State) dan mendemonstrasikan pemulihannya secara langsung.

## Menjalankan Pengujian Otomatis

```bash
npm run test:week14
npm run test:all
```

## Referensi Dokumen Sprint 12

- [Release & Security Checklist](./release-checklist.md)
- [Final QA Validation Report](./qa-validation-report.md)
- [Final Demo & Definition of Done Guide](./final-demo-guide.md)
