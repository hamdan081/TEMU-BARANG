# Week 13 — Performance Optimization & Memory Management (Sprint 11)

Implementasi ini mengikuti tiga tugas Sprint 11 pada materi Week 13: **Monitor Performance**, **Optimize Application Rendering**, dan **Prevent Memory Leak**.

## Ringkasan implementasi

| Task | Penerapan TemuBarang | File utama |
|---|---|---|
| 01 — Monitor Performance | React `<Profiler>` (`AppMainContent`), `createPerformanceTracker` untuk memantau jumlah & durasi render (serta deteksi render lambat >16.67 ms), dan panel **Performance & Memory Monitor** di Pengaturan Aplikasi | `utils/performanceMonitor.mjs`, `App.js`, `docs/week13/task1.md` |
| 02 — Optimize Application Rendering | `React.memo` pada komponen UI (`ItemCard`, `LatestItems`, `Header`, `SearchBar`, `ActionMenu`, `CategoryList`, `BottomNav`), `useCallback` & `useMemo` di `App.js`, tuning `FlatList` + pagination bertahap (`DEFAULT_PAGE_SIZE = 12`), serta `expo-image` dengan `memory-disk` cache | `App.js`, `components/ItemCard.js`, `components/LatestItems.js`, `components/Header.js`, `components/SearchBar.js`, `components/ActionMenu.js`, `components/CategoryList.js`, `components/BottomNav.js`, `docs/week13/task2.md` |
| 03 — Prevent Memory Leak | Audit & pembersihan listener (`NetInfo`, `Notifications`, `Accelerometer`, `AppState`, `Location.watchPositionAsync`), timer & `AbortController` pada `handleTestConnection` dengan `isMountedRef`, serta pembatasan ukuran `handledNotificationIdsRef` menggunakan `addBoundedItem` | `App.js`, `utils/performanceMonitor.mjs`, `hooks/useAccelerometer.js`, `hooks/useShakeDetection.js`, `hooks/useAppLifecycle.js`, `components/LocationScreen.js`, `docs/week13/task3.md` |

## Lokasi menu demo

**Lainnya → Pengaturan Aplikasi → Performance & Memory Monitor (Week 13)** untuk melihat metrik render sesi aktif (`Total render`, `Render lambat`, `Rata-rata`, `Maks`, `Terakhir`), menyegarkan metrik, atau mereset metrik sebelum pengujian ulang.

## Menjalankan pengujian

```bash
npm run test:week13
npm run test:all
```

Test Week 13 memverifikasi pencatatan profiler & deteksi render lambat, pagination daftar barang, serta pembatasan kapasitas `Set` agar tidak tumbuh tanpa batas. Pengujian performa **FPS, CPU, dan RAM** sebelum vs. sesudah optimasi tetap dijalankan langsung pada perangkat fisik atau emulator menggunakan React Native DevTools / Android Studio Profiler / Xcode Instruments.

## Referensi file

- [Task 01 — Monitor Performance](./task1.md)
- [Task 02 — Optimize Application Rendering](./task2.md)
- [Task 03 — Prevent Memory Leak](./task3.md)
