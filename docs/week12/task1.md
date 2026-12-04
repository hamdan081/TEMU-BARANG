# Week 12 — Task 01: Implement Global State

## Tujuan sesuai materi

Bagikan data pengguna ke Home, Profile, dan Settings melalui satu sumber state. Materi menjelaskan bahwa `useState` cocok untuk state lokal, Context API untuk membagikan nilai dalam component tree, dan Zustand dapat dipertimbangkan ketika global state makin kompleks.

## Penerapan di TemuBarang

- `contexts/AuthContext.js` membuat `AuthContext`, `AuthProvider`, dan hook `useAuth()`.
- `App.js` membungkus `AppContent` dengan `AuthProvider` dan membaca `authUser` serta `displayName` dari context.
- `components/Header.js` membaca `displayName` dari context sehingga nama di Beranda berubah ketika nama tampilan disimpan dari Profil.
- Halaman Profil dan Pengaturan membaca sumber context yang sama.
- State yang hanya dipakai satu komponen (misalnya modal, input form, dan filter) tetap memakai `useState` lokal.

## Catatan penting

`authUser.name` adalah nama akun dari backend. `displayName` merupakan nama tampilan lokal yang dibagikan secara global; mengubahnya tidak mengubah data akun pada server. Pemisahan ini menjaga perilaku aplikasi tetap jujur dan tidak mengklaim ada endpoint edit profil yang belum tersedia.

## Demo

1. Login ke TemuBarang.
2. Buka **Lainnya → Profil & Notifikasi**.
3. Ubah **Nama yang ditampilkan di aplikasi**, lalu tekan **Simpan Nama Tampilan**.
4. Kembali ke Beranda. Sapaan pada Header harus menggunakan nama baru.
5. Buka **Pengaturan Aplikasi**. Nama yang sama harus terlihat di sana.

## Bukti kode

- `contexts/AuthContext.js`: provider dan global state.
- `App.js`: `useAuth()`, penyimpanan nama tampilan, dan provider root.
- `components/Header.js`: komponen Home membaca context tanpa menerima prop nama.
