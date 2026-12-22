# Final Application Validation & QA Report (Week 14 — Sprint 12)

> **Aturan Validasi:** Checklist bukan pengganti pengujian. Centang status `PASS` **hanya setelah** skenario benar-benar dijalankan pada **production build (APK/AAB/IPA)** di perangkat target dan simpan bukti screenshot/rekam layar.

## 1. Informasi Build yang Diuji

| Item | Detail |
|---|---|
| Aplikasi | TemuBarang (`com.temubarang.app`) |
| Versi / Build | `1.0.0` (Android `versionCode: 1` / iOS `buildNumber: 1`) |
| Profile Build | `production-apk` / `production` |
| Tanggal Pengujian | *(isi tanggal uji)* |
| Perangkat Uji 1 (HP Kecil) | *(isi model & OS, mis. Android 5.5"–6.1")* |
| Perangkat Uji 2 (HP Besar) | *(isi model & OS, mis. Android 6.6"+)* |
| Perangkat Uji 3 (Tablet / Emulator Tablet) | *(isi model & resolusi tablet)* |

## 2. Final QA Checklist (8 Kriteria)

| No | Skenario QA | Jenis Uji | Status | Bukti / Catatan |
|---|---|---|---|---|
| 1 | Seluruh fitur utama (Login/Register, Daftar Barang, Buat/Edit/Hapus Laporan, Klaim & Pengembalian) berjalan end-to-end | Functional Test | `[ ] PASS / FAIL` | *(lampirkan screenshot)* |
| 2 | Navigasi antarhalaman (Beranda, Peta/Lokasi, Tambah Laporan, Tindak Lanjut, Profil, Pengaturan, Sensor) berjalan benar | Functional Test | `[ ] PASS / FAIL` | *(lampirkan screenshot)* |
| 3 | API dan konektivitas (termasuk offline banner, timeout, retry) teruji | Integration Test | `[ ] PASS / FAIL` | *(lampirkan screenshot)* |
| 4 | Permission perangkat (Lokasi, Kamera/Galeri, Notifikasi, Sensor Gerak) diminta sesuai konteks dan berfungsi | Permission & Device Test | `[ ] PASS / FAIL` | *(lampirkan screenshot)* |
| 5 | Notifikasi push & tap notifikasi menuju detail laporan teruji | Integration Test | `[ ] PASS / FAIL` | *(lampirkan screenshot)* |
| 6 | Lokasi (GPS, peta, geofence), kamera/upload foto, dan sensor Pengaman Meja teruji di perangkat nyata | Permission & Device Test | `[ ] PASS / FAIL` | *(lampirkan screenshot)* |
| 7 | Kompatibilitas Android/iOS, safe area (notch/status bar), orientasi portrait/landscape, serta layar HP kecil, HP besar, dan tablet teruji | Compatibility Test | `[ ] PASS / FAIL` | *(lampirkan screenshot)* |
| 8 | Tidak ada error kritis atau crash pada seluruh alur utama menggunakan binary production build | Release Build Test | `[ ] PASS / FAIL` | *(lampirkan screenshot)* |

## 3. Log Temuan Bug & Perbaikan

| ID | Layar / Fitur | Deskripsi Masalah | Severity | Status Perbaikan |
|---|---|---|---|---|
| BUG-01 | *(contoh: Daftar Laporan)* | *(isi jika ditemukan saat QA perangkat nyata)* | Low / Medium / High | Open / Fixed |
