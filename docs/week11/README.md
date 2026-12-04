# Week 11 — Push Notification

Implementasi Push Notification pada TemuBarang menggunakan **Expo Notifications + Expo Push Service**. Integrasi dibuat untuk Android/iOS dan tetap memakai autentikasi JWT yang sudah ada.

## Task 01 — Register Device

- Library `expo-notifications` mengambil permission dan Expo Push Token pada perangkat fisik.
- Android membuat notification channel `temubarang-updates` sebelum meminta izin/token.
- `services/notifications.js` mengambil `Constants.easConfig.projectId` atau `Constants.expoConfig.extra.eas.projectId`.
- Token perangkat dikirim ke endpoint terproteksi `POST /push/register` bersama platform `android`/`ios`.
- Backend memvalidasi format token dan menyimpannya pada `server/data/database.json` di `pushTokens`, dengan relasi ke akun pengguna.
- Token tidak pernah dikirimkan ke akun pengguna lain. `POST /push/unregister` menghapus registrasi token milik akun aktif.

File utama: `services/notifications.js`, `storage/session.js`, `services/api.js`, `server/server.js`, `app.json`, `app.config.js`.

## Task 02 — Send Push Notification

- Backend mengirim payload melalui Expo Push Service (`https://exp.host/--/api/v2/push/send`).
- Endpoint demonstrasi `POST /push/test` hanya mengirim notifikasi uji ke perangkat yang terdaftar untuk akun yang sedang login; klien tidak bisa memasukkan token tujuan milik pengguna lain.
- Ketika laporan barang **Ditemukan** baru dibuat, backend membandingkannya dengan laporan **Hilang** yang masih aktif. Jika skor kecocokan minimal 30, pemilik laporan kehilangan menerima notifikasi.
- Saat klaim berhasil dan saat pengembalian dikonfirmasi, pemilik laporan temuan juga menerima pembaruan.
- Token yang mendapat respons `DeviceNotRegistered` dari Expo dihapus dari daftar registrasi.
- Pengiriman event otomatis dijalankan asynchronous agar request pembuatan laporan tidak perlu menunggu Expo Push Service.

File utama: `server/server.js`, `tests/week11.notifications.test.mjs`.

## Task 03 — Handle Notification Response

- `Notifications.setNotificationHandler` menampilkan notifikasi saat aplikasi berada di foreground.
- `addNotificationReceivedListener` menangani notifikasi yang diterima saat aplikasi berjalan.
- `addNotificationResponseReceivedListener` menangani tindakan pengguna saat mengetuk notifikasi.
- `getLastNotificationResponseAsync` menangani aplikasi yang dibuka melalui notifikasi saat cold start/terminated.
- Payload `type` dan `barangId` dipakai untuk memuat ulang daftar dan membuka halaman detail laporan yang terkait.
- Listener dilepas dengan `.remove()` ketika komponen utama unmount.
- Detail lengkap: [Task 03 — Handle Notification Response](./task3.md).

File utama: `App.js`, `services/notifications.js`, `utils/notificationRouting.mjs`.

## Konfigurasi sebelum pengujian perangkat

1. Install dependency sesuai Expo SDK 58:

   ```bash
   npx expo install expo-notifications
   ```

   Perintah tersebut juga menyelaraskan `package-lock.json` dengan registry npm. File lock pada ZIP ini belum dapat diregenerasi di lingkungan pembuatan karena registry npm tidak dapat dijangkau; jalankan perintah ini sebelum memakai `npm ci`.

2. Login ke akun Expo dan hubungkan project ke EAS:

   ```bash
   npx eas-cli login
   npx eas-cli project:init
   ```

3. Salin EAS Project ID dari dashboard/hasil perintah ke `.env`:

   ```env
   EXPO_PUBLIC_EAS_PROJECT_ID=isi_project_id_eas_milik_project_ini
   ```

   Project ID tidak dibuat otomatis oleh kode ini; gunakan ID project EAS yang benar. Script `npm run dev` akan memperbarui URL API tanpa menghapus nilai ini.

4. Pastikan `android.package` dan `ios.bundleIdentifier` di `app.json` sudah memakai identifier aplikasi yang unik (jika belum, tetapkan sebelum build). Siapkan kredensial push pada EAS: Android memakai Firebase FCM v1 dan iOS memakai APNs sesuai akun Apple Developer. Ikuti panduan Expo Push Notifications Setup.
5. Buat **development build** setelah menambahkan config plugin:

   ```bash
   npx eas-cli build --profile development --platform android
   ```

   Pasang hasil build pada perangkat fisik, kemudian jalankan Metro:

   ```bash
   npm run start:expo -- --dev-client
   ```

6. Jalankan backend di terminal lain:

   ```bash
   npm run server
   ```

7. Login TemuBarang, buka **Lainnya → Profil & Pengaturan**, lalu tekan **Aktifkan Notifikasi**. Setelah status aktif, tekan **Kirim Notifikasi Uji**.

> Catatan: Remote push notification tidak didukung oleh Expo Go di Android sejak SDK 53. Gunakan development build pada perangkat fisik. Expo Go masih dapat dipakai untuk fitur lain, tetapi bukan untuk membuktikan remote push di Android.

## Alur demo tiga task

1. **Task 01:** buka Profil → Aktifkan Notifikasi → setujui permission → token perangkat didaftarkan di backend.
2. **Task 02:** tekan Kirim Notifikasi Uji → backend memanggil Expo Push Service → perangkat menerima notifikasi.
3. **Task 03:** ketuk notifikasi → listener membaca `data.type` dan `data.barangId` → TemuBarang membuka detail laporan.
4. Demo otomatis: login akun A dan aktifkan notifikasi, buat laporan Hilang. Login akun B dari perangkat lain, aktifkan notifikasi, lalu buat laporan Ditemukan dengan detail yang mirip. Akun A menerima notifikasi kecocokan.

## Pengujian otomatis

```bash
npm run test:week11
npm run test:all
```

Pengujian otomatis memakai `pushSender` mock untuk memverifikasi endpoint, autentikasi, penyimpanan token, event pencocokan, dan payload tanpa mengirim push sungguhan. Penerimaan notifikasi sungguhan tetap harus diuji pada development build dan perangkat yang memiliki kredensial push.

## Catatan keamanan dan batasan

- `EXPO_ACCESS_TOKEN` bersifat opsional untuk Enhanced Push Security dan harus disimpan sebagai environment variable backend, bukan di source code. Saat memakai `npm run dev`, nilai dari `.env` diteruskan ke proses backend; bila menjalankan `npm run server` langsung, atur environment variable di terminal.
- Jangan commit `.env`, token, atau `server/data/database.json`.
- Push Token adalah identifier perangkat; access/refresh token tetap berada di Expo SecureStore.
- Endpoint uji hanya mengirim notifikasi ke perangkat akun yang sedang login.
- Pengiriman push bersifat best effort. Expo menerima pesan tidak berarti OS pasti menampilkan notifikasi; periksa ticket/receipt Expo dan permission perangkat bila tidak tampil.
- Demo menggunakan file JSON lokal. Untuk deployment multi-instance/produksi, pindahkan registry token ke database persisten dan gunakan antrean pekerjaan.
