# Task 03 — Prevent Memory Leak & Resource Cleanup

## Tujuan
Memastikan seluruh *listener*, *subscription*, *timer*, *network request*, dan referensi data di memori dibersihkan ketika komponen tidak lagi digunakan.

## Audit & perbaikan yang diterapkan
1. **Cleanup `handleTestConnection` & status *mount* di `App.js`:**
   - Menambahkan `isMountedRef`, `testConnectionAbortRef`, dan `testConnectionTimerRef`.
   - Saat komponen utama *unmount* atau pengujian koneksi dipanggil ulang, `clearTimeout` dan `AbortController.abort()` dijalankan serta `setState` tidak dipanggil jika komponen sudah tidak aktif.
2. **Pembatasan pertumbuhan cache ID notifikasi di memori:**
   - `handledNotificationIdsRef` di `App.js` kini menggunakan `addBoundedItem(..., 200)` dari `utils/performanceMonitor.mjs` agar ukuran `Set` tidak tumbuh tanpa batas selama sesi aplikasi berjalan.
3. **Verifikasi cleanup resource pada modul lain:**
   - `App.js`: `NetInfo.addEventListener` memanggil `unsubscribe()` saat *unmount*; `Notifications` listener memanggil `.remove()`.
   - `hooks/useAccelerometer.js`: `Accelerometer.addListener` memanggil `subscription?.remove()` pada cleanup `useEffect`.
   - `hooks/useShakeDetection.js`: `clearTimeout` dan `Vibration.cancel()` dijalankan pada cleanup *unmount*.
   - `hooks/useAppLifecycle.js` & `components/LocationScreen.js`: `AppState` listener dan `Location.watchPositionAsync` (`watchRef.current?.remove?.()`) dibersihkan saat *unmount* atau pindah ke *background*.

## Cara verifikasi saat demo
Buka dan tutup layar **Peta (`LocationScreen`)**, **Pengaman Meja (`SensorScreen`)**, dan **Detail Barang** secara berulang (3–5 kali) sambil memantau grafik **RAM** pada Android Studio Profiler / Xcode Instruments untuk memastikan memori tidak terus menanjak setelah layar ditinggalkan.
