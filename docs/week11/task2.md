# Week 11 — Task 02: Send Push Notification

## Ringkasan Implementasi

Backend TemuBarang mengirim push notification melalui **Expo Push Service** (`https://exp.host/--/api/v2/push/send`) secara terpusat di `server/server.js`.

## Ketentuan yang Diimplementasikan

1. **Expo Push Service (`sendExpoPushMessages`)**:
   - Mengirim batch pesan (maksimal 100 token per batch) ke `EXPO_PUSH_ENDPOINT`.
   - Mendukung `EXPO_ACCESS_TOKEN` opsional jika Enhanced Push Security diaktifkan.
2. **Endpoint Demonstrasi (`POST /push/test`)**:
   - Dilindungi autentikasi Bearer JWT.
   - Mengirim notifikasi uji (`type: 'push_test'`) **hanya** ke perangkat milik akun yang sedang login (`registrationsForUser(auth.user.id)`).
   - Mengembalikan HTTP `409` jika akun belum memiliki perangkat terdaftar, dan dibatasi rate limit maksimal 3 kali per menit per akun (`429`).
3. **Notifikasi Event Otomatis (Asynchronous)**:
   - `barang_match`: dikirim ke pemilik laporan kehilangan ketika ada laporan barang ditemukan yang cocok (`scheduleMatchNotifications`).
   - `claim_update`: dikirim ke pemilik laporan barang temuan ketika klaim berhasil diverifikasi (`POST /barang/:id/claim`).
   - `return_completed`: dikirim ke pemilik laporan barang temuan ketika pemilik laporan kehilangan mengonfirmasi pengembalian (`PATCH /barang/:id/status`).
   - Pengiriman otomatis dijalankan melalui `scheduleUserNotification` menggunakan `setImmediate()` agar tidak memblokir respons HTTP utama.
4. **Penanganan Token Tidak Valid (`DeviceNotRegistered`)**:
   - `sendUserNotification` memeriksa tiket respons dari Expo Push Service. Token yang mengembalikan error `DeviceNotRegistered` otomatis dihapus dari `db.pushTokens` dan disimpan kembali ke `database.json`.

## File Terkait

- `server/server.js` — endpoint `/push/test`, `sendExpoPushMessages`, `sendUserNotification`, `scheduleUserNotification`, dan trigger event `barang_match`, `claim_update`, `return_completed`.
- `services/api.js` — helper `sendTestPushNotification` untuk memanggil `POST /push/test`.
- `tests/week11.notifications.test.mjs` — pengujian unit/integrasi untuk `/push/test`, isolasi akun, `DeviceNotRegistered`, `barang_match`, `claim_update`, dan `return_completed`.

## Pengujian

```bash
npm run test:week11
```

Lihat juga [dokumentasi Week 11](./README.md#task-02--send-push-notification) untuk detail arsitektur lengkap.
