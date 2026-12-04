# Week 11 — Task 03: Handle Notification Response

## Tujuan

Menangani notifikasi TemuBarang pada tiga kondisi aplikasi — **foreground**, **background**, dan **cold start** (aplikasi dibuka dari notifikasi setelah prosesnya dihentikan) — lalu mengarahkan pengguna ke halaman **detail barang** sesuai payload notifikasi.

## Ringkasan implementasi

| Ketentuan | Implementasi | Lokasi |
| --- | --- | --- |
| `Notifications.setNotificationHandler()` | `configureForegroundNotificationHandler()` menampilkan banner, list, dan suara saat aplikasi terbuka. Dipanggil sekali pada level modul `App.js`. | `services/notifications.js`, `App.js` |
| `addNotificationReceivedListener()` | Dipasang di `subscribeToNotificationEvents()`; `App.js` menampilkan pesan in-app sesuai `type` dan memperbarui daftar laporan tanpa memindahkan layar. | `services/notifications.js`, `App.js` |
| `addNotificationResponseReceivedListener()` | Menangani tap notifikasi ketika aplikasi masih berjalan (background/foreground). | `services/notifications.js`, `App.js` |
| `getLastNotificationResponseAsync()` | `getColdStartNotificationResponse()` membaca respons yang membuka aplikasi setelah proses dihentikan. | `services/notifications.js`, `App.js` |
| Membaca payload `type` dan `barangId` | `parseNotificationPayload()` menormalisasi data (termasuk data berbentuk string JSON). | `utils/notificationRouting.mjs` |
| Navigasi ke detail barang | `resolveNotificationTarget()` menghasilkan aksi `detail`/`home`/`wait-auth`/`ignore`; `App.js` mengambil laporan terbaru lalu membuka `screen='detail'`. | `utils/notificationRouting.mjs`, `App.js` |
| Cleanup listener | Fungsi cleanup dari `subscribeToNotificationEvents()` memanggil `.remove()` pada kedua subscription saat `AppContent` unmount. | `services/notifications.js`, `App.js` |

## Payload notifikasi

Backend (Task 02) mengirim payload berikut pada `content.data`:

| `type` | Field penting | Tujuan navigasi |
| --- | --- | --- |
| `barang_match` | `barangId` (laporan temuan), `relatedLostReportId`, `recipientUserId` | Detail laporan temuan yang mungkin cocok |
| `claim_update` | `barangId`, `relatedLostReportId`, `recipientUserId` | Detail laporan temuan yang diklaim |
| `return_completed` | `barangId`, `relatedLostReportId`, `recipientUserId` | Detail laporan temuan yang sudah dikembalikan |
| `push_test` | `recipientUserId` | Beranda + pesan konfirmasi |

Payload yang tidak valid, tipe yang tidak dikenal, `barangId` kosong, atau `recipientUserId` milik akun lain **diabaikan** sehingga notifikasi tidak dapat membuka data akun lain.

## Alur per kondisi aplikasi

```mermaid
flowchart TD
  N["Notifikasi diterima perangkat"] --> S{"Kondisi aplikasi"}
  S -->|Foreground| F["setNotificationHandler menampilkan banner"]
  F --> R["addNotificationReceivedListener: pesan in-app + refresh daftar"]
  R --> T["Pengguna mengetuk banner"]
  S -->|Background| T
  T --> L["addNotificationResponseReceivedListener"]
  S -->|"Terminated / proses dihentikan"| C["Aplikasi diluncurkan ulang"]
  C --> G["getLastNotificationResponseAsync (cold start)"]
  L --> H["handleNotificationResponse: dedup + baca type & barangId"]
  G --> H
  H --> A{"Sesi sudah pulih?"}
  A -->|Belum| P["Simpan di pendingNotificationRef, proses setelah login/hydration"]
  A -->|Sudah| D["Ambil laporan terbaru, buka halaman detail barang"]
```

### 1. Foreground

- `setNotificationHandler` memastikan notifikasi tetap tampil walaupun aplikasi sedang dibuka.
- `addNotificationReceivedListener` menampilkan pesan in-app, misalnya *"Ada kemungkinan barang cocok dengan laporan kehilanganmu…"*, lalu memuat ulang daftar laporan di belakang layar. Pengguna tidak dipindahkan paksa dari layar yang sedang dibuka.
- Jika pengguna mengetuk banner, alurnya sama dengan kondisi background.

### 2. Background

- Pengguna mengetuk notifikasi saat aplikasi berada di latar belakang.
- `addNotificationResponseReceivedListener` menerima respons, membaca `type` dan `barangId`, kemudian membuka halaman detail barang.

### 3. Cold start (aplikasi sudah dihentikan)

- Saat proses aplikasi dihentikan, listener belum terpasang ketika pengguna mengetuk notifikasi.
- Setelah aplikasi diluncurkan, `getLastNotificationResponseAsync()` membaca respons tersebut.
- Pada saat ini sesi biasanya **belum** dipulihkan. Payload disimpan pada `pendingNotificationRef` (aksi `wait-auth`) dan diproses otomatis setelah hydration sesi (Week 12 Task 02) selesai atau setelah pengguna login.

## Pencegahan pemrosesan ganda dan stale listener

- Satu tap dapat diterima oleh response listener **dan** `getLastNotificationResponseAsync()`. Kunci `identifier:actionIdentifier` disimpan pada `handledNotificationIdsRef` sehingga respons hanya diproses sekali.
- Setelah ditangani, `clearLastNotificationResponseAsync()` dipanggil agar respons lama tidak membuka detail lagi pada peluncuran berikutnya.
- Hanya tap utama (`DEFAULT_ACTION_IDENTIFIER`) yang membuka detail; aksi lain seperti dismiss diabaikan.
- Listener dipasang **sekali** (`useEffect` dengan dependency kosong). Handler terbaru dibaca melalui `notificationHandlersRef`, sehingga listener tidak dilepas/dipasang ulang setiap kali state berubah.
- Detail laporan diambil langsung dengan `fetchBarang()` melalui `guarded()` agar tidak dibatalkan oleh refresh lain, misalnya refresh AppState saat aplikasi kembali aktif. Error 401 tetap ditangani oleh mekanisme sesi yang sudah ada.

## Cara demo

1. Siapkan development build dan backend sesuai [README Week 11](./README.md#konfigurasi-sebelum-pengujian-perangkat).
2. Login akun A, aktifkan notifikasi di **Lainnya → Profil & Notifikasi**, lalu buat laporan **Hilang**.
3. Login akun B di perangkat lain, lalu buat laporan **Ditemukan** yang mirip.
4. **Foreground:** biarkan akun A membuka aplikasi. Banner tampil dan pesan in-app muncul.
5. **Background:** tekan Home pada perangkat A, lalu ketuk notifikasi. Detail laporan temuan terbuka.
6. **Cold start:** tutup paksa aplikasi A dari recent apps, kirim notifikasi lagi (mis. klaim/pengembalian atau notifikasi uji), lalu ketuk notifikasi. Aplikasi dibuka, sesi dipulihkan, dan detail laporan ditampilkan.
7. Buka **Profil & Notifikasi**. Baris **Respons notifikasi terakhir** menampilkan sumber (foreground/background/cold start), tipe, dan waktu.

## Pengujian otomatis

```bash
npm run test:week11
npm run test:all
```

`tests/week11.notifications.test.mjs` menguji parsing payload, routing ke detail, penundaan cold start sebelum login, penolakan payload akun lain, deduplikasi respons, filter aksi tap, pesan foreground, serta payload `barang_match` dari backend yang dapat langsung dirutekan ke `barangId` yang benar.

> Catatan: penerimaan dan tap notifikasi sungguhan tetap perlu diuji pada perangkat fisik dengan development build. Expo Go Android tidak mendukung remote push.

## File terkait

- `App.js` — integrasi listener, cold start, pending navigation, dan status di Profil.
- `services/notifications.js` — `configureForegroundNotificationHandler`, `subscribeToNotificationEvents`, `getColdStartNotificationResponse`, `clearHandledNotificationResponse`.
- `utils/notificationRouting.mjs` — helper murni untuk payload dan routing.
- `tests/week11.notifications.test.mjs` — pengujian Task 03.
