# Week 12 — Task 02: Implement Persistence

## Tujuan sesuai materi

Data pilihan yang perlu dipertahankan harus disimpan, dimuat kembali ketika aplikasi dimulai (hydration), lalu dipulihkan ke UI. Materi menggunakan AsyncStorage sebagai penyimpanan lokal key-value di React Native.

## Penerapan di TemuBarang

Preferensi yang disimpan:

- `compactMode`: mengatur tampilan kartu laporan.
- `displayName` dan `displayNameUserId`: nama tampilan lokal untuk akun tertentu, agar preferensi satu akun tidak muncul pada akun lain.

File utama:

- `utils/preferences.mjs`: nilai default, normalisasi data, dan pemeriksaan pemilik nama tampilan.
- `storage/session.js`: `savePreference()` menulis ke AsyncStorage dan `getPreference()` membaca serta memvalidasi data.
- `App.js`: `restoreSession()` melakukan hydration sebelum aplikasi selesai booting; halaman Pengaturan mengubah preferensi dan memperbarui UI setelah penyimpanan berhasil.

Access Token dan Refresh Token **tidak** disimpan di AsyncStorage. Keduanya tetap menggunakan Expo SecureStore sesuai implementasi keamanan sesi yang sudah ada.

## Demo

1. Login ke TemuBarang.
2. Buka **Lainnya → Pengaturan Aplikasi**.
3. Aktifkan atau nonaktifkan **Mode ringkas**.
4. Tutup aplikasi sepenuhnya, lalu buka kembali dan login jika diminta.
5. Buka Pengaturan Aplikasi. Nilai Mode ringkas harus kembali ke pilihan terakhir.
6. Pada demo Task 01, nama tampilan yang disimpan juga dipulihkan untuk akun yang sama.

## Penanganan data tidak valid

`getPreference()` menangani JSON yang rusak dengan menghapus nilai preferensi yang tidak dapat dibaca dan mengembalikan default. Kerusakan preferensi tidak boleh menyebabkan sesi autentikasi ikut terhapus.
