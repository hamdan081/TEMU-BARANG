# Task 01 — Monitor Performance (Baseline & Profiling)

## Tujuan
Mengukur kondisi awal (*baseline*) performa aplikasi **TemuBarang** sebelum dilakukan optimasi, menggunakan React Native DevTools / React Profiler serta profiler perangkat (Android Studio Profiler atau Xcode Instruments).

## Instrumen yang ditambahkan di kode
- `utils/performanceMonitor.mjs`: menyediakan `createPerformanceTracker` untuk merekam jumlah render, durasi rata-rata, durasi maksimum, dan mendeteksi *slow render* (`> 16.67 ms`).
- `App.js`: membungkus UI utama dengan `<Profiler id="AppMainContent" onRender={onProfilerRender}>`, mencatat *slow render* di `__DEV__`, dan menampilkan ringkasan metrik di **Lainnya → Pengaturan Aplikasi → Performance & Memory Monitor (Week 13)**.

## Langkah pengukuran saat demo (perangkat / emulator)
1. Jalankan server dan aplikasi (`npm run start`).
2. Buka React Native DevTools (`j` pada terminal Expo) → tab **Profiler** atau **Performance**, serta buka **Android Studio Profiler** / **Xcode Instruments** untuk memantau CPU & RAM.
3. Uji alur yang sama sebelum & sesudah optimasi:
   - Buka **Beranda**, ketik pencarian, lalu buka **Daftar Barang** dan gulir daftar.
   - Buka **Detail Barang**, **Peta (`LocationScreen`)**, dan **Pengaman Meja (`SensorScreen`)**, lalu kembali ke Beranda.
   - Buka **Lainnya → Pengaturan Aplikasi** untuk melihat statistik render dari Profiler sesi aktif.
4. Catat hasil pengujian pada tabel di bawah ini.

## Tabel catatan Before vs. After (isi saat demo perangkat)

| Metrik | Before (Baseline) | After (Optimized) | Catatan |
|---|---|---|---|
| **FPS** (saat scroll Daftar Barang) | `_... FPS_` | `_... FPS_` | Target mendekati 60 FPS |
| **CPU Usage** (rata-rata / puncak) | `_... %_` | `_... %_` | Amati saat filter & scroll |
| **RAM Usage** (awal / setelah navigasi) | `_... MB_` | `_... MB_` | Pastikan stabil setelah kembali ke Beranda |
| **Slow Renders (>16.7 ms)** | `_..._` | `_..._` | Dari panel Profiler di Pengaturan Aplikasi |
