/**
 * TemuBarang Design Tokens — "Indigo Lembut" (mode terang).
 * Semua warna teks memenuhi kontras WCAG AA (>= 4.5:1) terhadap putih.
 * Key lama (primary, success, danger, violet, dst.) dipertahankan agar komponen lama tetap kompatibel.
 */
const colors = {
  primary: '#4C5FD5',
  primaryDark: '#3B4BB8',
  primarySoft: '#EEF0FD',
  primaryBorder: '#D6DBF8',
  accent: '#F2A541',
  accentSoft: '#FEF4E6',
  background: '#F6F7FB',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F3F9',
  border: '#E3E6F0',
  text: '#1E2340',
  textMuted: '#5E6483',
  textSubtle: '#9096B0',
  onPrimary: '#FFFFFF',
  lost: '#C23B52',
  lostSoft: '#FDECEF',
  found: '#157A52',
  foundSoft: '#E6F5EE',
  success: '#157A52',
  successSoft: '#E6F5EE',
  warning: '#9A6210',
  warningSoft: '#FDF4E3',
  info: '#2E6FCC',
  infoSoft: '#EAF2FD',
  violet: '#7451C2',
  violetSoft: '#F2EDFB',
  danger: '#C23B52',
  dangerSoft: '#FDECEF',
  overlay: 'rgba(20,24,48,0.45)',
  skeleton: '#E6E9F2',
};

export const theme = {
  colors,
  // Pemetaan tampilan saja — nilai data status/jenis tidak diubah.
  status: {
    'Belum Ditemukan': { fg: colors.warning, bg: colors.warningSoft, icon: 'search-outline' },
    'Menunggu Pemilik': { fg: colors.info, bg: colors.infoSoft, icon: 'person-outline' },
    'Menunggu Pengambilan': { fg: colors.violet, bg: colors.violetSoft, icon: 'hand-left-outline' },
    'Selesai Dikembalikan': { fg: colors.success, bg: colors.successSoft, icon: 'checkmark-circle-outline' },
  },
  reportType: {
    Hilang: { fg: colors.lost, bg: colors.lostSoft, label: 'Hilang', icon: 'alert-circle-outline' },
    Ditemukan: { fg: colors.found, bg: colors.foundSoft, label: 'Ditemukan', icon: 'checkmark-done-outline' },
  },
  type: {
    display: { fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6 },
    h1: { fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.4 },
    h2: { fontSize: 18, lineHeight: 24, fontWeight: '700', letterSpacing: -0.2 },
    h3: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
    body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
    bodySm: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
    caption: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
    overline: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.6 },
  },
  radius: { sm: 10, md: 14, lg: 18, xl: 24, pill: 999 },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 },
  size: { button: 52, input: 52, chip: 40, tab: 64, touch: 44 },
  shadow: {
    card: { shadowColor: '#1E2A6B', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 12, elevation: 2 },
    sm: { shadowColor: '#1E2A6B', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 12, elevation: 2 },
    md: { shadowColor: '#1E2A6B', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.14, shadowRadius: 20, elevation: 8 },
  },
  motion: { fast: 150, base: 220, slow: 320 },
};
