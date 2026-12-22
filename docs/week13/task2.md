# Task 02 — Optimize Application Rendering & Data/Image

## Tujuan
Mengurangi *re-render* yang tidak diperlukan serta mengoptimalkan pemrosesan daftar dan gambar pada **TemuBarang** tanpa mengubah fungsionalitas aplikasi.

## Perubahan yang diterapkan
1. **Memoization komponen UI (`React.memo`):**
   - `components/ItemCard.js`, `components/LatestItems.js`, `components/Header.js`, `components/SearchBar.js`, `components/ActionMenu.js`, `components/CategoryList.js`, dan `components/BottomNav.js` dibungkus `React.memo`.
   - `ItemCard` menerima `onPress` stabil (`onPress(item)`) sehingga tidak memicu pembuatan fungsi baru di setiap baris daftar.
2. **Stabilisasi callback & komputasi (`useCallback` & `useMemo`) di `App.js`:**
   - Handler navigasi dan daftar (`navigate`, `selectItem`, `startReport`, `handleLostAction`, `handleFoundAction`, `handleBottomNavSelect`, `chooseCategory`, `renderListItem`, `renderFollowUpItem`, `handleLoadMore`) memakai `useCallback`.
   - Ringkasan status (`pendingConfirmCount`, `otherFoundCount`) dan hasil pagination (`paginatedList`) dipindahkan ke `useMemo` agar tidak dihitung ulang saat render tidak relevan.
3. **Optimasi `FlatList` & Pagination:**
   - `FlatList` pada layar **Daftar Barang** dan **Tindak Lanjut** menggunakan `keyExtractor` stabil (`itemKeyExtractor`), `initialNumToRender={8}`, `maxToRenderPerBatch={6}`, `windowSize={5}`, serta `removeClippedSubviews` di Android.
   - Layar **Daftar Barang** memuat item secara bertahap (`DEFAULT_PAGE_SIZE = 12`) melalui `paginateItems` dan `onEndReached`.
4. **Optimasi Gambar (`expo-image`):**
   - `ItemCard.js` serta preview/detail gambar di `App.js` menggunakan `expo-image` dengan `cachePolicy="memory-disk"` dan `contentFit="cover"` untuk caching gambar yang lebih efisien dibanding `<Image>` standar.
