# Week 10 — Task 03: Location Intelligence & Battery Optimization

Dokumen ini merangkum implementasi **Task 03 Week 11** pada aplikasi **TemuBarang** (`branch: week10/task-3-geofence`).

## 1. Reverse Geocoding (Cached & On-Demand)

- Menggunakan `Location.reverseGeocodeAsync({ latitude, longitude })` di `services/location.js`.
- Memformat komponen alamat (jalan, nomor jalan, distrik/kelurahan, kota/kabupaten, provinsi, kode pos, negara) via `formatGeocodedAddress` di `utils/locationMath.mjs`, dengan fallback `place.name` (mengabaikan Plus Code) bila `street` tidak tersedia.
- **Caching & Hemat Kuota**:
  - `createReverseGeocodeCache` mengkuantisasi koordinat hingga 4 desimal (~11 meter) dengan TTL 15 menit dan kapasitas LRU 50 titik.
  - Permintaan paralel ke titik yang sama ter-deduplikasi menjadi satu pemanggilan geocoder.
  - Hasil gagal tidak di-cache, dan UI menampilkan indikator *Dari Cache* vs *Live Geocoder* beserta opsi *Bypass Cache* bila pengguna ingin menyegarkan alamat.
- **On-Demand**:
  - Reverse geocoding tidak dipanggil di loop `watchPositionAsync` maupun otomatis saat mounting tab Peta bila alamat sudah tersedia di preset atau `AsyncStorage`.

## 2. Geofencing Area Kampus

- **Titik Pusat Default Kampus**: `Latitude -7.9467`, `Longitude 112.6156` (`DEFAULT_CAMPUS_GEOFENCE`).
- **Pilihan Radius**: `150m`, `300m`, atau `500m` (`GEOFENCE_RADIUS_OPTIONS`).
- **Kalkulasi Jarak**: Menggunakan `haversineDistanceMeters` dengan radius bumi 6.371.000 meter.
- **Deteksi Enter & Exit + Hysteresis (8–20 meter)**:
  - `getDefaultHysteresisMeters` menghitung buffer 8–20 meter (`150m` → `12m`, `300m` → `20m`, `500m` → `20m`).
  - `calculateGeofenceTransition` mencegah alarm palsu (*flapping*) di perbatasan radius akibat drift sinyal GPS.
- **Persistensi AsyncStorage**:
  - Preferensi pusat area, radius, nama area, dan alamat pusat disimpan ke `AsyncStorage` dan divalidasi dengan `parseGeofenceSettings` / `serializeGeofenceSettings`.

## 3. Battery Optimization & Lifecycle Cleanup

- `Location.watchPositionAsync` dijalankan dengan:
  - `accuracy: Location.Accuracy.Balanced`
  - `timeInterval: 10000` ms (10 detik; batas minimum tervalidasi 4–10 detik)
  - `distanceInterval: 25` meter (batas minimum tervalidasi 10–25 meter)
  - Filter akurasi rendah (`accuracy > 100m` diabaikan)
- Listener dibersihkan (`subscription.remove()`) saat:
  - Pengguna menghentikan pemantauan,
  - Komponen di-*unmount* / keluar dari halaman Peta (termasuk membatalkan in-flight `startTracking` melalui session guard),
  - Aplikasi berpindah ke background (`AppState` listener).

## 4. Pengujian

Jalankan seluruh unit test dengan:

```bash
npm run test:all
```
