# Week 12 — Task 03: Handle App Lifecycle

## Tujuan sesuai materi

Gunakan React Native `AppState` untuk mendeteksi perubahan kondisi aplikasi. Polanya adalah subscribe ke event `change`, menerima status terbaru, merespons status yang relevan, lalu melakukan cleanup listener ketika sudah tidak digunakan.

## Ringkasan implementasi

| Ketentuan | Implementasi | Lokasi |
| --- | --- | --- |
| `AppState` dari `react-native` | Diimpor dan dipakai di hook lifecycle. | `hooks/useAppLifecycle.js` |
| `AppState.addEventListener('change', ...)` | Dipasang sekali di `useEffect`. | `hooks/useAppLifecycle.js` |
| Deteksi `active`, `inactive`, `background` | `APP_STATES`, `getAppStateTransition()` dan `normalizeAppState()`. | `utils/appLifecycle.mjs` |
| Simpan status pada React state | `useState` menyimpan `appState`, `previousAppState`, dan `lastChangedAt`. | `hooks/useAppLifecycle.js` |
| Cek internet saat kembali `active` | `refreshOnForeground` memanggil `NetInfo.fetch()` dan `isOnlineNetworkState()`. | `App.js`, `utils/appLifecycle.mjs` |
| Refresh laporan jika login & online | `getForegroundRefreshDecision()` menentukan apakah `refreshItems()` dipanggil. | `App.js`, `utils/appLifecycle.mjs` |
| Cleanup `subscription.remove()` | Return function pada `useEffect`. | `hooks/useAppLifecycle.js` |
| Status di Pengaturan Aplikasi | Status saat ini, status sebelumnya, waktu perubahan, koneksi, dan hasil sinkronisasi foreground. | `App.js` |
| `terminated` bukan event `change` | Nilai di luar `active/inactive/background` tidak memicu transisi. | `utils/appLifecycle.mjs` |

## Alur lifecycle

```mermaid
stateDiagram-v2
  [*] --> active: aplikasi diluncurkan
  active --> inactive: transisi sistem / panggilan masuk (iOS)
  active --> background: tombol Home / pindah aplikasi
  inactive --> background
  inactive --> active: onForeground
  background --> active: onForeground
  background --> [*]: proses dihentikan (tidak ada event change)
```

Ketika transisi `inactive/background → active` terjadi, `useAppLifecycle` memanggil `onForeground`. `App.js` kemudian:

1. Memeriksa koneksi dengan `NetInfo.fetch()`.
2. Memperbarui indikator online/offline.
3. Memanggil `getForegroundRefreshDecision({ authenticated, online, loading })`:
   - `not-authenticated`: pengguna belum login, laporan tidak dimuat.
   - `offline`: pembaruan ditunda.
   - `already-loading`: request ganda dicegah.
   - `refreshed`: `refreshItems()` memuat ulang daftar laporan.
4. Menyimpan hasilnya agar terlihat di halaman Pengaturan Aplikasi.

Transisi `unknown → active` saat peluncuran pertama **tidak** dianggap kembali ke foreground karena data awal sudah dimuat oleh alur hydration dan Week 9.

## Catatan lifecycle: terminated

`AppState` hanya melaporkan status seperti `active`, `inactive`, dan `background`. **Terminated bukan status `change` yang dapat diandalkan**: saat proses dihentikan, JavaScript dan listener ikut berhenti. Karena itu:

- `getAppStateTransition('background', 'terminated')` menghasilkan `changed: false`.
- Pemulihan setelah aplikasi dibuka kembali dilakukan melalui hydration sesi dan preferensi (Week 12 Task 02).
- Notifikasi yang membuka aplikasi setelah terminated dibaca melalui `getLastNotificationResponseAsync()` (Week 11 Task 03).

## Demo

1. Login dan buka **Lainnya → Pengaturan Aplikasi**.
2. Perhatikan status **Aktif (foreground)**.
3. Tekan tombol Home atau pindah ke aplikasi lain. Status berubah menjadi `background` (atau `inactive` pada transisi sistem tertentu, terutama iOS).
4. Kembali ke TemuBarang. Status kembali `active`, **Status sebelumnya** menunjukkan `background`, dan **Perubahan terakhir** menampilkan jam transisi.
5. Baris **Sinkronisasi foreground** menunjukkan bahwa daftar laporan diperbarui. Ulangi dengan mode pesawat aktif untuk melihat status *Offline — pembaruan ditunda*.
6. Jelaskan bahwa listener dibersihkan melalui `subscription.remove()` pada cleanup `useEffect`.

## Pengujian otomatis

```bash
npm run test:week12
npm run test:all
```

`tests/week12.state.test.mjs` menguji transisi foreground/background, status yang sama tidak memicu event, normalisasi status, penolakan `terminated`, peluncuran `unknown → active`, aturan koneksi NetInfo, keputusan refresh (login/online/loading), serta label dan format waktu untuk halaman Pengaturan.

## File terkait

- `hooks/useAppLifecycle.js`
- `utils/appLifecycle.mjs`
- `App.js` (integrasi lifecycle dan halaman Pengaturan Aplikasi)
- `tests/week12.state.test.mjs`
