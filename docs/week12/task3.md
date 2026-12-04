# Week 12 — Task 03: Handle App Lifecycle

## Tujuan sesuai materi

Gunakan React Native `AppState` untuk mendeteksi perubahan kondisi aplikasi. Polanya adalah subscribe ke event `change`, menerima status terbaru, merespons status yang relevan, lalu melakukan cleanup listener ketika sudah tidak digunakan.

## Penerapan di TemuBarang

- `hooks/useAppLifecycle.js` memasang `AppState.addEventListener('change', ...)`.
- Hook menyimpan status aplikasi saat ini dan mendeteksi transisi ke foreground atau background/inactive.
- Ketika aplikasi kembali menjadi `active`, `App.js` memeriksa koneksi melalui NetInfo. Jika online dan pengguna sudah login, daftar laporan dimuat ulang.
- Cleanup menggunakan `subscription.remove()` ketika `AppContent` dilepas.
- `utils/appLifecycle.mjs` berisi helper transisi status dan label status yang mudah diuji.
- Halaman **Pengaturan Aplikasi** menampilkan status AppState saat ini untuk membantu demonstrasi.

## Demo

1. Login dan buka **Lainnya → Pengaturan Aplikasi**.
2. Perhatikan status **Aktif (foreground)**.
3. Tekan tombol Home atau pindah ke aplikasi lain. Status akan berubah menjadi `background` (atau `inactive` pada transisi sistem tertentu).
4. Kembali ke TemuBarang. Status kembali menjadi `active`.
5. Ketika kembali aktif, aplikasi memeriksa koneksi dan memperbarui daftar laporan jika memungkinkan.
6. Jelaskan bahwa listener dibersihkan melalui `subscription.remove()` pada cleanup `useEffect`.

## Catatan lifecycle

`AppState` melaporkan status seperti `active`, `inactive`, dan `background`. `Terminated` bukan status `change` yang dapat diandalkan untuk diterima oleh listener yang prosesnya sudah dihentikan. Pemulihan setelah aplikasi diluncurkan kembali dilakukan melalui proses hydration pada Task 02.
