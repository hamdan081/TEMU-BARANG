# TemuBarang UI/UX Redesign — Indigo Lembut (v2)

## Tujuan

Menyempurnakan antarmuka dan pengalaman pengguna (UI/UX) aplikasi **TemuBarang** agar terasa modern, hangat, nyaman dioperasikan satu tangan, memiliki kontras baca yang ramah mata (WCAG AA ≥ 4,5:1), dilengkapi micro-interactions ringan berbasis `Animated` bawaan (`useNativeDriver: true`), serta menggunakan bahasa Indonesia yang singkat dan mudah dipahami mahasiswa baru.

Seluruh logika bisnis, integrasi REST API (`services/api.js`, `server/server.js`), autentikasi JWT & SecureStore, model data & nilai status (`Hilang`, `Ditemukan`, `Belum Ditemukan`, `Menunggu Pemilik`, `Menunggu Pengambilan`, `Selesai Dikembalikan`), sensor gerak, GPS/geofencing, dan seluruh test suite (`tests/` Week 7–14 & `server/server.test.js`) dipertahankan 100%.

## Sistem Desain (`theme.js`)

- **Palet Warna ("Indigo Lembut" — Mode Terang):**
  - Brand: `primary #4C5FD5`, `primaryDark #3B4BB8`, `primarySoft #EEF0FD`, `accent #F2A541`, `accentSoft #FEF4E6`
  - Netral: `background #F6F7FB`, `surface #FFFFFF`, `surfaceMuted #F1F3F9`, `border #E3E6F0`, `text #1E2340`, `textMuted #5E6483`, `textSubtle #9096B0`
  - Semantik laporan & status: `lost #C23B52` (`#FDECEF`), `found / success #157A52` (`#E6F5EE`), `warning #9A6210` (`#FDF4E3`), `info #2E6FCC` (`#EAF2FD`), `violet #7451C2` (`#F2EDFB`), `danger #C23B52` (`#FDECEF`)
- **Skala Tipografi:** `display 26/32`, `h1 22/28`, `h2 18/24`, `h3 16/22`, `body 15/22`, `bodySm 14/20`, `caption 12/16`, `overline 11/14`.
- **Spacing, Radius & Ukuran Sentuh:** skala 4 (`4, 8, 12, 16, 20, 24, 32`), radius `10 / 14 / 18 / 24 / pill`, tinggi tombol & input `52 dp`, chip `40 dp`, target sentuh minimum `44 dp`.
- **Motion & Haptic:** durasi `150 / 220 / 320 ms` dengan `Easing.out(Easing.cubic)`, menghormati pengaturan aksesibilitas **Reduce Motion** (`AccessibilityInfo.isReduceMotionEnabled`), ditambah umpan balik getar ringan (`Vibration`).

## Komponen Reusable Baru (`components/ui/`)

| File | Kegunaan |
|---|---|
| `components/ui/motion.js` | Hook `useReduceMotion()` dan helper haptic ringan `lightHaptic()` |
| `components/ui/PressableScale.js` | Efek tekan tombol/kartu (`scale 0.97` + opacity) menggunakan native driver |
| `components/ui/FadeIn.js` | Animasi muncul daftar item bertahap (stagger 40 ms pada 8 item pertama) |
| `components/ui/Skeleton.js` | Placeholder skeleton loading berdenyut (`SkeletonCard`) untuk Beranda & Jelajahi |
| `components/ui/BottomSheet.js` | Modal/sheet dengan overlay fade terpisah & panel slide-up |
| `components/ui/Toast.js` | `ToastProvider` & `useToast()` untuk umpan balik aksi non-blocking di seluruh layar |
| `components/ui/Collapsible.js` | Panel lipat 1-ketukan untuk menempatkan panel **Info Teknis (Demo Praktikum)** |
| `components/ui/ScreenTransition.js` | Transisi halus (`fade` + `translateY 8px`) antar-layar |

## Area yang Diperbarui

| Area | File | Ringkasan Perubahan |
|---|---|---|
| Design tokens | `theme.js` | Palet Indigo Lembut, pemetaan warna `status` & `reportType`, tipografi, spacing, ukuran kontrol, motion |
| Header adaptif | `components/Header.js` | Sapaan penuh di Beranda, bar ringkas + tombol `← Kembali` di sub-layar, avatar membuka Profil |
| Navigasi bawah | `components/BottomNav.js` | Tab `Beranda · Jelajahi · Lapor · Peta · Akun` dengan FAB tengah `Lapor` yang menonjol & animasi pegas |
| Pencarian | `components/SearchBar.js` | Placeholder jelas, highlight fokus, tombol hapus (`×`), dukungan `onSubmitEditing` |
| CTA utama | `components/ActionMenu.js` | Kartu `Saya Kehilangan` (`Lapor hilang`) & `Saya Menemukan` (`Lapor temuan`) dengan tombol pil kontras |
| Kategori | `components/CategoryList.js` | Judul `Telusuri Kategori` + jumlah laporan aktif per kategori |
| Kartu laporan | `components/ItemCard.js` | Token warna terpusat, tanggal relatif (`Hari ini`, `Kemarin`, dst.), badge `Milikku`, animasi `FadeIn` |
| Laporan terbaru | `components/LatestItems.js` | Integrasi `SkeletonCard` saat memuat & empty state dengan CTA `Buat laporan` |
| Pemilih titik peta | `components/ReportLocationPicker.js` | SafeArea, Ionicons konsisten, ringkasan koordinat/alamat lebih jelas |
| Error boundary | `components/AppErrorBoundary.js` | Ikon Ionicons & keselarasan token `theme` |
| Peta laporan | `components/LocationScreen.js` | Penamaan ramah pengguna (`Peta Laporan`, `Lokasi Saya`, `Pantau Area Kampus`) + bagian lipat 1-ketukan `Info Teknis (Demo Praktikum)` |
| Pengaman meja | `components/sensors/SensorScreen.js`, `SensorDashboard.js`, `SensorInteraction.js` | Penamaan `Pengaman Meja`, `Grafik Gerakan`, `Alarm Gerakan`, ikon Ionicons, animasi pulse saat alarm aktif |
| Layar utama & alur | `App.js` | Proteksi draf laporan, validasi inline + animasi getar + auto-scroll error, `BackHandler` Android & riwayat layar, pull-to-refresh Beranda, BottomSheet Filter & Urutkan + chip `Laporan saya`, hero + sticky CTA di Detail, segmen `Milik saya / Semua` di Tindak Lanjut, Switch `Tampilan ringkas`, serta bagian lipat `Info Teknis (Demo Praktikum)` untuk seluruh fitur demo Week 5 & Week 11–14 |

## Perilaku & Fitur Praktikum yang Dipertahankan

- Seluruh fitur demo praktikum (**AuthContext**, **AsyncStorage & SecureStore**, **Simulasi Refresh Token**, **Push Notification Week 11**, **AppState Lifecycle Week 12**, **Profiler & FlatList Pagination Week 13**, **Release Readiness & Error Recovery Week 14**, **Reverse Geocoding & Simulasi Geofence Week 10**, serta **Accelerometer & Shake Detection Week 7**) tetap utuh 100% dan dapat dibuka dalam **1 ketukan** pada panel `Info Teknis (Demo Praktikum)`.
- Seluruh endpoint REST API, penyimpanan sesi, pencocokan skor laporan, klaim ciri rahasia, edit/hapus pemilik, dan pelaporan moderasi berjalan tanpa perubahan kontrak data.
