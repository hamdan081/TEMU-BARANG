# Final Demo & Definition of Done Guide (Week 14 — Sprint 12)

## Agenda Final Demo (6 Poin Wajib)

1. **Run Production App:** Buka aplikasi **TemuBarang** langsung dari hasil instalasi **production build** (APK/AAB/IPA) di HP fisik—bukan dari Expo Go.
2. **Show Navigation & Responsive UI:** Tunjukkan alur navigasi antar-tab (Beranda, Peta, Tambah, Tindak Lanjut, Profil), konsistensi UI, safe area, serta perubahan orientasi / tampilan di ukuran layar berbeda.
3. **Demonstrate Error Handling & Recovery:**
   - Cara 1 (Live network): Matikan Wi-Fi/data untuk menunjukkan banner offline & error state, lalu nyalakan kembali dan tekan **Coba Lagi**.
   - Cara 2 (Panel Demo): Buka **Lainnya → Pengaturan Aplikasi → Demo Error Handling & Recovery (Week 14)**, pilih salah satu skenario (**Network Timeout / API Failure / Invalid Response / Unexpected State**), tunjukkan pesan ramah tanpa detail internal, lalu klik tombol pemulihan hingga kembali normal.
4. **Show Validation Result:** Tampilkan hasil `npm run test:week14` / `npm run test:all` serta dokumen `docs/week14/qa-validation-report.md` beserta screenshot bukti uji di perangkat nyata.
5. **Show Release Configuration:** Buka **Lainnya → Pengaturan Aplikasi → Production Readiness & Release Check (Week 14)** serta file `eas.json`, `app.json`, `app.config.js`, dan `.env.example` untuk menjelaskan pemisahan environment, permission, dan security review.
6. **Present Build Artifact:** Tunjukkan link/file build artifact (`.apk` / `.aab` / `.ipa`) dari dashboard Expo EAS dan buktikan aplikasi terpasang serta berjalan di perangkat.

## Definition of Done — Sprint 12 (8 Kriteria)

- [x] UI final konsisten, responsif, dan terlindungi `SafeAreaProvider` / `SafeAreaView`.
- [x] Error handling (4 skenario + `AppErrorBoundary`) terimplementasi dan lulus unit test.
- [x] Production config (`eas.json`, `app.config.js`, `.env.example`) dan security audit telah ditinjau.
- [x] Application ID (`com.temubarang.app`) dan versioning (`1.0.0`, build `1`) terkonfigurasi.
- [ ] Final validation (QA) di perangkat fisik selesai dan bukti dicatat di `qa-validation-report.md`.
- [ ] Production build berhasil dibuat melalui `npx eas-cli build`.
- [ ] Build diinstal dan dijalankan pada perangkat nyata.
- [ ] Demo dan bukti pengujian siap dipresentasikan.
