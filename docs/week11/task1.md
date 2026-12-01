# Week 11 — Task 01: Implement GPS Location

Dokumen ini merangkum implementasi **Task 01 Week 11** pada aplikasi **TemuBarang** (`branch: week11/task-1-gps`).

## 1. Layanan GPS Perangkat (`expo-location`)

- Menggunakan `expo-location` pada [services/location.js](../../services/location.js) (`getGPSCoordinates` dan `getCurrentLocationWithAddress`).
- Memeriksa status layanan lokasi perangkat (`Location.hasServicesEnabledAsync()`).
- Meminta izin lokasi foreground secara eksplisit dengan `Location.requestForegroundPermissionsAsync()`.
- Mengambil koordinat GPS aktual perangkat menggunakan `Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: true })` tanpa nilai koordinat yang di-hardcode.
- Memvalidasi dan menormalisasi hasil koordinat melalui `normalizeGpsPosition` di [utils/locationMath.mjs](../../utils/locationMath.mjs).

## 2. Tampilan Presisi Koordinat di UI

- **Tab Peta / Lokasi** ([components/LocationScreen.js](../../components/LocationScreen.js)):
  - Menampilkan **Latitude (Desimal)** dan **Longitude (Desimal)** dalam derajat desimal 6 angka di belakang koma via `formatCoordinate`.
  - Menampilkan **Toleransi Akurasi GPS** dalam satuan meter (`±X meter`) beserta indikator kualitas sinyal via `formatAccuracy`.
- **Form Pelaporan Barang** ([App.js](../../App.js)):
  - Pelapor/penemu dapat menekan tombol **📍 Ambil Lokasi GPS** untuk menyematkan `latitude`, `longitude`, `accuracy`, dan alamat secara otomatis ke dalam formulir dan payload `POST /barang` / `PATCH /barang/:id`.
  - Koordinat tersimpan ditampilkan presisi dalam derajat desimal dan toleransi akurasi meter, serta dapat dihapus atau disesuaikan melalui [components/ReportLocationPicker.js](../../components/ReportLocationPicker.js).

## 3. Penanganan Izin Ditolak & Fallback

- Status izin diklasifikasikan seragam oleh `classifyLocationPermission` dan `buildLocationErrorFallback` di [utils/locationMath.mjs](../../utils/locationMath.mjs):
  - **Izin ditolak sementara (`canAskAgain: true`)**: menampilkan pesan instruktif agar pengguna mencoba lagi atau menggunakan input lokasi manual / memilih titik pada peta.
  - **Izin ditolak permanen (`canAskAgain: false`) atau GPS nonaktif**: menampilkan tombol **Buka Pengaturan** (`Linking.openSettings()`) serta fallback langsung untuk **Pilih Titik di Peta** atau pengisian lokasi teks manual.

## 4. Pengujian

Jalankan seluruh unit test dengan:

```bash
npm run test:all
```
