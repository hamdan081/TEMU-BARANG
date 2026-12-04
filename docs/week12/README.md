# Week 12 — State Management & App Lifecycle

Implementasi ini mengikuti tiga tugas Sprint 10 pada materi Week 12: Global State, Persistence, dan App Lifecycle.

## Ringkasan implementasi

| Task | Penerapan TemuBarang | File utama |
|---|---|---|
| 01 — Implement Global State | Context API membagikan data akun dan nama tampilan ke Header/Home, Profile, dan Settings | `contexts/AuthContext.js`, `App.js`, `components/Header.js` |
| 02 — Implement Persistence | AsyncStorage menyimpan `compactMode` dan nama tampilan per akun; data dipulihkan saat startup | `storage/session.js`, `utils/preferences.mjs`, `App.js` |
| 03 — Handle App Lifecycle | AppState mendeteksi transisi; saat kembali active, aplikasi memeriksa koneksi dan refresh laporan; listener dibersihkan | `hooks/useAppLifecycle.js`, `utils/appLifecycle.mjs`, `App.js` |

## Keputusan arsitektur

- **Context API** dipilih karena kebutuhan global saat ini terbatas pada data akun/nama tampilan yang dibaca oleh beberapa bagian UI. Zustand tidak ditambahkan karena akan menjadi abstraksi tambahan yang belum diperlukan.
- State lokal seperti modal, form laporan, pencarian, dan filter tetap menggunakan `useState` di komponen utama.
- Data laporan tetap merupakan server state karena sumber kebenarannya adalah backend REST API.
- `displayName` adalah nama tampilan lokal untuk demonstrasi global state; nama akun `authUser.name` di backend tidak diubah.
- `compactMode` dan `displayName` disimpan sebagai preferensi UI di AsyncStorage. Token autentikasi tetap berada di Expo SecureStore.
- Saat kembali dari background/inactive ke active, aplikasi hanya memuat ulang laporan jika pengguna sudah login dan koneksi tersedia.

## Lokasi menu demo

**Lainnya → Profil & Notifikasi** untuk mengubah nama tampilan dan melihat nama akun.

**Lainnya → Pengaturan Aplikasi** untuk melihat nama global yang sama, mengubah Mode ringkas, dan memeriksa status AppState.

## Menjalankan pengujian

```bash
npm run test:week12
npm run test:all
```

Test Week 12 memeriksa normalisasi preferensi, pembatasan nama tampilan berdasarkan ID akun, pemetaan transisi AppState, dan label status. Pengujian di perangkat tetap diperlukan untuk membuktikan AsyncStorage setelah restart dan transisi AppState dari sistem operasi.

## Referensi file

- [Task 01 — Global State](./task1.md)
- [Task 02 — Persistence](./task2.md)
- [Task 03 — App Lifecycle](./task3.md)
