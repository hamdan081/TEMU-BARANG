/**
 * TemuBarang — project terpadu Mobile Programming Week 1–7 dan Week 9–14.
 * Week 1–3: perancangan aplikasi, React Native UI, autentikasi dan keamanan sesi.
 * Week 4–5: Barang DTO, REST API, JWT, protected endpoint, refresh token dan logout.
 * Week 6: error state, loading, retry dan penanganan koneksi offline.
 * Week 7: sensor gerak untuk fitur keamanan meja.
 * Week 11: registrasi Expo Push Token, pengiriman push dari backend, dan respons tap notifikasi.
 * Week 12: global state dengan Context API, preferensi persisten, dan AppState lifecycle.
 * Week 9: GET, POST, PATCH, loading, error handling dan refresh pada laporan barang.
 * Week 10: GPS, peta laporan, reverse geocoding, geofencing dan optimasi baterai.
 * Week 13: React Profiler, React.memo/useCallback/useMemo, FlatList pagination, expo-image cache, dan pencegahan memory leak.
 * Week 14: SafeAreaProvider, AppErrorBoundary, 4 skenario error & recovery, pemisahan env dev/prod, security audit, App Identity, dan EAS Build.
 */
import React, { Profiler, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image as ExpoImage } from 'expo-image';
import {
  DEFAULT_PAGE_SIZE,
  addBoundedItem,
  createPerformanceTracker,
  formatProfilerLog,
  paginateItems,
} from './utils/performanceMonitor.mjs';
import Constants from 'expo-constants';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AppErrorBoundary from './components/AppErrorBoundary';
import {
  RELEASE_DEMO_ERROR_SCENARIOS,
  classifyAppError,
  evaluateReleaseReadiness,
  resolveAppEnvironment,
} from './utils/releaseConfig.mjs';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import useAppLifecycle from './hooks/useAppLifecycle';
import { getDisplayNameForUser } from './utils/preferences.mjs';
import { getAppStateLabel } from './utils/appLifecycle.mjs';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';
import { theme } from './theme';
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import NetInfo from '@react-native-community/netinfo';
import Header from './components/Header';
import SearchBar from './components/SearchBar';
import ActionMenu from './components/ActionMenu';
import CategoryList from './components/CategoryList';
import LatestItems from './components/LatestItems';
import BottomNav from './components/BottomNav';
import ItemCard, { formatRelativeDate } from './components/ItemCard';
import SensorScreen from './components/sensors/SensorScreen';
import LocationScreen from './components/LocationScreen';
import ReportLocationPicker from './components/ReportLocationPicker';
import CoordinationPanel from './components/CoordinationPanel';
import {
  BottomSheet,
  Collapsible,
  PressableScale,
  ScreenTransition,
  SkeletonCard,
  ToastProvider,
  lightHaptic,
  useReduceMotion,
  useToast,
} from './components/ui';
import { findPotentialMatches } from './utils/barangMatching.mjs';
import { getCurrentLocationWithAddress } from './services/location';
import { categories, handlingStatuses, reportTypes } from './models/Barang';
import {
  API_BASE_URL,
  registerUser,
  loginWithAPI,
  getProfile,
  logoutAPI,
  fetchBarang,
  createBarang,
  claimFoundBarang,
  updateBarang,
  deleteBarang,
  reportBarang,
  markReturned,
  fetchManualClaims,
  submitManualClaim,
  respondManualClaim,
  notifyFoundLostBarang,
  uploadPhoto,
  resolveImageUrl,
  refreshAccessToken,
  setApiBaseUrl,
  getApiBaseUrl,
  getAutoDetectedHost,
} from './services/api';
import {
  clearSession,
  getToken,
  saveSession,
  savePreference,
  getPreference,
  saveApiUrl,
  getSavedApiUrl,
} from './storage/session';
import {
  registerForPushNotifications,
  syncSavedPushRegistration,
  sendTestPushNotification,
} from './services/notifications';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

const primary = theme.colors.primary;
const IS_DEV = typeof __DEV__ !== 'undefined' && __DEV__;
const itemKeyExtractor = item => String(item.id);
const blankForm = {
  nama: '',
  kategori: 'Elektronik',
  lokasi: '',
  deskripsi: '',
  jenisLaporan: 'Hilang',
  image: '',
  verificationSecret: '',
  kontak: '',
  latitude: null,
  longitude: null,
  accuracy: null,
  alamat: '',
};

const SCREEN_TITLES = {
  home: 'TemuBarang',
  list: 'Jelajahi Laporan',
  report: 'Buat Laporan',
  map: 'Peta Laporan',
  more: 'Akun & Lainnya',
  followup: 'Tindak Lanjut',
  sensor: 'Pengaman Meja',
  profile: 'Profil & Notifikasi',
  settings: 'Pengaturan',
  detail: 'Detail Laporan',
  status: 'Status Laporan',
  verify: 'Klaim Barang Ini',
};

function UIButton({
  title,
  onPress,
  secondary = false,
  outline = false,
  danger = false,
  dangerOutline = false,
  disabled = false,
  loading = false,
  icon = null,
  style,
  accessibilityLabel,
  accessibilityHint,
}) {
  const isOutline = secondary || outline;
  const fgColor = dangerOutline
    ? theme.colors.danger
    : isOutline
    ? primary
    : theme.colors.onPrimary;

  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[
        styles.button,
        isOutline && styles.outline,
        danger && styles.danger,
        dangerOutline && styles.dangerOutline,
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      <View style={styles.buttonInner}>
        {loading ? (
          <ActivityIndicator size="small" color={fgColor} />
        ) : icon ? (
          <Ionicons name={icon} size={18} color={fgColor} />
        ) : null}
        <Text
          style={[
            styles.buttonText,
            isOutline && styles.outlineText,
            dangerOutline && styles.dangerOutlineText,
          ]}
        >
          {title}
        </Text>
      </View>
    </PressableScale>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secret = false,
  multiline = false,
  autoCapitalize = 'sentences',
  keyboardType = 'default',
  required = false,
  errorText = '',
  helperText = '',
  maxLength,
  countHint = '',
}) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const reduce = useReduceMotion();
  const shakeX = useRef(new Animated.Value(0)).current;
  const prevErrorRef = useRef('');

  useEffect(() => {
    if (errorText && errorText !== prevErrorRef.current && !reduce) {
      Animated.sequence([
        Animated.timing(shakeX, { toValue: -6, duration: 45, useNativeDriver: true }),
        Animated.timing(shakeX, { toValue: 6, duration: 45, useNativeDriver: true }),
        Animated.timing(shakeX, { toValue: -5, duration: 45, useNativeDriver: true }),
        Animated.timing(shakeX, { toValue: 5, duration: 45, useNativeDriver: true }),
        Animated.timing(shakeX, { toValue: 0, duration: 45, useNativeDriver: true }),
      ]).start();
    }
    prevErrorRef.current = errorText;
  }, [errorText, reduce]);

  const len = (value || '').length;

  return (
    <Animated.View style={[styles.field, { transform: [{ translateX: shakeX }] }]}>
      <View style={styles.fieldLabelRow}>
        <Text style={styles.label}>
          {label}
          {required ? <Text style={styles.requiredMark}> *</Text> : null}
        </Text>
        {(maxLength || countHint) && (
          <Text style={styles.counterText}>
            {maxLength ? `${len}/${maxLength}` : `${len} karakter${countHint ? ` · ${countHint}` : ''}`}
          </Text>
        )}
      </View>
      <View
        style={[
          styles.inputRow,
          focused && styles.inputRowFocused,
          Boolean(errorText) && styles.inputRowError,
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          placeholder={placeholder || label}
          placeholderTextColor={theme.colors.textSubtle}
          style={[styles.input, multiline && styles.multiline]}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          secureTextEntry={secret && !visible}
          multiline={multiline}
          maxLength={maxLength}
          autoCapitalize={autoCapitalize}
          keyboardType={keyboardType}
          autoCorrect={!secret}
        />
        {secret && (
          <Pressable
            onPress={() => setVisible(!visible)}
            accessibilityRole="button"
            accessibilityLabel={visible ? `Sembunyikan ${label}` : `Tampilkan ${label}`}
            style={styles.eye}
          >
            <Ionicons
              name={visible ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={theme.colors.textMuted}
            />
          </Pressable>
        )}
      </View>
      {Boolean(errorText) ? (
        <View style={styles.fieldFeedbackRow}>
          <Ionicons name="alert-circle" size={14} color={theme.colors.danger} />
          <Text accessibilityLiveRegion="polite" style={styles.fieldErrorText}>
            {errorText}
          </Text>
        </View>
      ) : Boolean(helperText) ? (
        <Text style={styles.fieldHelperText}>{helperText}</Text>
      ) : null}
    </Animated.View>
  );
}

function StatusMessage({ message, error = false }) {
  if (!message) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.messageBox, error ? styles.errorBox : styles.successBox]}
    >
      <Ionicons
        name={error ? 'alert-circle' : 'checkmark-circle'}
        size={18}
        color={error ? theme.colors.danger : theme.colors.success}
      />
      <Text style={[styles.messageText, error ? styles.errorText : styles.successText]}>
        {message}
      </Text>
    </View>
  );
}

function Choice({ label, selected, onPress, disabled = false, icon = null }) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      style={[styles.choice, selected && styles.choiceOn, disabled && styles.disabled]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={15}
          color={selected ? theme.colors.primaryDark : theme.colors.textMuted}
          style={{ marginRight: 5 }}
        />
      ) : null}
      <Text style={[styles.choiceText, selected && styles.choiceTextOn]}>{label}</Text>
    </PressableScale>
  );
}

function SegmentedControl({ options, value, onChange }) {
  return (
    <View style={styles.segmentWrap} accessibilityRole="tablist">
      {options.map(opt => {
        const active = value === opt.value;
        return (
          <Pressable
            key={String(opt.value)}
            onPress={() => {
              if (!active) {
                lightHaptic('tap');
                onChange(opt.value);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.segmentBtn, active && styles.segmentBtnActive]}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]} numberOfLines={1}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function getFollowUpInfo(item, currentUserId) {
  const isOwner = Number(item.ownerId) === Number(currentUserId);
  if (isOwner && item.jenisLaporan === 'Hilang' && item.status === 'Menunggu Pengambilan')
    return {
      title: 'Konfirmasi barang sudah diterima',
      description:
        'Ciri barang sudah terverifikasi. Konfirmasi setelah barang benar-benar kembali ke tanganmu.',
      button: 'Barang sudah saya terima',
      kind: 'confirm',
    };
  if (isOwner && item.status === 'Belum Ditemukan')
    return {
      title: 'Menunggu kecocokan temuan',
      description:
        'Laporanmu masih aktif. Pantau jika ada barang temuan baru yang mirip dengan barangmu.',
      button: 'Lihat detail',
      kind: 'detail',
    };
  if (isOwner && item.status === 'Menunggu Pemilik')
    return {
      title: 'Menunggu klaim pemilik',
      description:
        'Laporan temuanmu sudah tampil. Pemilik akan mengajukan verifikasi ciri rahasia.',
      button: 'Lihat detail',
      kind: 'detail',
    };
  if (!isOwner && item.status === 'Menunggu Pemilik')
    return {
      title: 'Mungkin ini barangmu?',
      description:
        'Buka detail laporan dan cocokkan ciri rahasia jika barang temuan ini milikmu.',
      button: 'Periksa & klaim',
      kind: 'verify',
    };
  if (!isOwner && item.status === 'Belum Ditemukan')
    return {
      title: 'Dicari oleh warga kampus',
      description:
        'Jika kamu menemukan barang serupa, buat laporan temuan agar pemiliknya ternotifikasi.',
      button: 'Lihat detail',
      kind: 'detail',
    };
  return {
    title: 'Menunggu serah terima',
    description:
      'Verifikasi berhasil. Menunggu pemilik mengonfirmasi bahwa barang telah diterima.',
    button: 'Lihat detail',
    kind: 'detail',
  };
}

function getHandlingDescription(item) {
  switch (item.status) {
    case 'Belum Ditemukan':
      return 'Laporan kehilangan tercatat dan sedang menunggu informasi barang temuan yang cocok.';
    case 'Menunggu Pemilik':
      return 'Barang temuan sudah tercatat dan menunggu pemiliknya memverifikasi ciri rahasia.';
    case 'Menunggu Pengambilan':
      return 'Ciri rahasia cocok! Silakan lakukan serah terima lalu konfirmasi di aplikasi.';
    case 'Selesai Dikembalikan':
      return 'Barang telah dikonfirmasi kembali ke pemiliknya. Laporan selesai.';
    default:
      return 'Status laporan akan diperbarui saat ada perkembangan berikutnya.';
  }
}

function LoadingStateView({ message = 'Memuat laporan...', skeletonCount = 3 }) {
  return (
    <View style={{ marginVertical: 8 }} accessibilityLabel={message}>
      <SkeletonCard count={skeletonCount} />
    </View>
  );
}

// Week 6 & Week 14: Error State & Offline State terpadu (Detect -> Classify -> Inform -> Recover)
function ErrorStateView({ error, onRetry, retrying = false, isOffline = false }) {
  const classified = classifyAppError(error, { isOffline });
  const iconMap = {
    NETWORK_TIMEOUT: isOffline ? 'cloud-offline-outline' : error?.isTimeout ? 'time-outline' : 'wifi-outline',
    API_FAILURE: Number(error?.status) >= 500 ? 'server-outline' : 'alert-circle-outline',
    INVALID_RESPONSE: 'extension-puzzle-outline',
    UNEXPECTED_STATE: 'shield-checkmark-outline',
  };
  const iconName = iconMap[classified.code] || 'alert-circle-outline';
  const actionLabel = retrying ? 'Memproses...' : classified.recoveryAction || 'Coba lagi';

  return (
    <View style={styles.stateContainer} accessibilityLiveRegion="polite">
      <View style={[styles.stateIconBadge, { backgroundColor: theme.colors.dangerSoft }]}>
        <Ionicons name={iconName} size={28} color={theme.colors.danger} />
      </View>
      <Text style={styles.stateTitle} accessibilityRole="header">
        {classified.title}
      </Text>
      <Text style={styles.stateMessage}>{classified.message}</Text>
      {onRetry && (
        <UIButton
          title={actionLabel}
          onPress={onRetry}
          disabled={retrying}
          loading={retrying}
          icon="refresh-outline"
          accessibilityLabel={actionLabel}
          accessibilityHint="Mencoba memulihkan tampilan atau mengambil data kembali"
          style={styles.retryBtn}
        />
      )}
    </View>
  );
}

// Week 6 Task 02: Empty State yang dibedakan dari Error State + CTA
function EmptyStateView({
  title = 'Belum ada laporan',
  message = 'Laporan barang hilang dan temuan akan muncul di sini.',
  icon = 'cube-outline',
  actionLabel = '',
  onAction = null,
}) {
  return (
    <View style={styles.stateContainer}>
      <View style={styles.stateIconBadge}>
        <Ionicons name={icon} size={28} color={theme.colors.primary} />
      </View>
      <Text style={styles.stateTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.stateMessage}>{message}</Text>
      {Boolean(actionLabel) && onAction && (
        <UIButton title={actionLabel} onPress={onAction} style={styles.retryBtn} />
      )}
    </View>
  );
}

function AppContent() {
  const { width } = useWindowDimensions();
  const { authUser, setAuthUser, displayName, setDisplayName } = useAuth();
  const toast = useToast();
  const wide = width >= 760;

  const [screen, setScreen] = useState('login');
  const historyRef = useRef([]);
  const mainScrollRef = useRef(null);
  const listFlatListRef = useRef(null);

  const [booting, setBooting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flagBusy, setFlagBusy] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const [items, setItems] = useState([]);
  const [itemsLoadedOnce, setItemsLoadedOnce] = useState(false);
  const itemsRequestIdRef = useRef(0);
  const [loadingItems, setLoadingItems] = useState(false);
  const [itemsError, setItemsError] = useState('');
  const [itemsErrorObj, setItemsErrorObj] = useState(null);
  const [isOnline, setIsOnline] = useState(true);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState('Semua');
  const [typeFilter, setTypeFilter] = useState('Semua');
  const [sortOrder, setSortOrder] = useState('newest');
  const [mineOnly, setMineOnly] = useState(false);
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const [followUpScope, setFollowUpScope] = useState('mine');

  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(blankForm);
  const [editingReportId, setEditingReportId] = useState(null);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [claimLostReportId, setClaimLostReportId] = useState(null);
  const [showFlagModal, setShowFlagModal] = useState(false);
  const [flagTarget, setFlagTarget] = useState(null);
  const [flagReason, setFlagReason] = useState('Informasi palsu');
  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedImageBase64, setSelectedImageBase64] = useState(null);
  const [claimAnswer, setClaimAnswer] = useState('');
  const [claimFailedOnce, setClaimFailedOnce] = useState(false);
  const [showManualProofBox, setShowManualProofBox] = useState(false);
  const [manualProofText, setManualProofText] = useState('');
  const [manualContactText, setManualContactText] = useState('');
  const [manualClaimBusy, setManualClaimBusy] = useState(false);
  const [manualClaims, setManualClaims] = useState([]);
  const [respondingClaimId, setRespondingClaimId] = useState(null);
  const [assistedLostItem, setAssistedLostItem] = useState(null);
  const [showFoundNotifySheet, setShowFoundNotifySheet] = useState(false);
  const [foundNotifyNote, setFoundNotifyNote] = useState('');
  const [foundNotifyKontak, setFoundNotifyKontak] = useState('');
  const [foundNotifyBusy, setFoundNotifyBusy] = useState(false);
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [compactMode, setCompactMode] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [customApiUrl, setCustomApiUrl] = useState(getApiBaseUrl() || '');
  const [testingConnection, setTestingConnection] = useState(false);
  const [testStatus, setTestStatus] = useState('');
  const [pushStatus, setPushStatus] = useState('Belum diaktifkan');
  const [pushMode, setPushMode] = useState('none'); // 'none' | 'remote' | 'local'
  const [pushTechNote, setPushTechNote] = useState('');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState('');

  const pendingNotificationRef = useRef(null);
  const handledNotificationIdsRef = useRef(new Set());
  const isMountedRef = useRef(true);
  const testConnectionAbortRef = useRef(null);
  const testConnectionTimerRef = useRef(null);
  const perfTrackerRef = useRef(null);
  if (!perfTrackerRef.current) perfTrackerRef.current = createPerformanceTracker();

  const [visibleCount, setVisibleCount] = useState(DEFAULT_PAGE_SIZE);
  const [perfSummary, setPerfSummary] = useState(() => ({
    totalRenders: 0,
    slowRenders: 0,
    avgDurationMs: 0,
    maxDurationMs: 0,
    lastDurationMs: 0,
  }));
  const [demoErrorScenario, setDemoErrorScenario] = useState(null);
  const [demoRecoveryNotice, setDemoRecoveryNotice] = useState('');

  const releaseEnv = useMemo(() => resolveAppEnvironment(process.env, IS_DEV), []);
  const releaseReport = useMemo(
    () =>
      evaluateReleaseReadiness({
        appEnv: releaseEnv.appEnv,
        debugMode: releaseEnv.debugMode,
        apiBaseUrl: getApiBaseUrl(),
        expoConfig: Constants?.expoConfig || {},
        envKeys: Object.keys(process.env || {}),
      }),
    [releaseEnv, customApiUrl, showSettings, screen]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (testConnectionTimerRef.current) {
        clearTimeout(testConnectionTimerRef.current);
        testConnectionTimerRef.current = null;
      }
      if (testConnectionAbortRef.current) {
        testConnectionAbortRef.current.abort();
        testConnectionAbortRef.current = null;
      }
    };
  }, []);

  const notifyMessage = useCallback(
    (msg, kind = 'success') => {
      setMessage(msg);
      if (msg) toast.show(msg, kind);
    },
    [toast]
  );

  const onProfilerRender = useCallback((id, phase, actualDuration, baseDuration) => {
    const entry = perfTrackerRef.current.recordRender({ id, phase, actualDuration, baseDuration });
    if (IS_DEV && entry.isSlow) {
      console.log(formatProfilerLog(entry));
    }
  }, []);

  const refreshPerfSummary = useCallback(() => {
    setPerfSummary(perfTrackerRef.current.getSummary());
  }, []);

  const resetPerfSummary = useCallback(() => {
    perfTrackerRef.current.reset();
    setPerfSummary(perfTrackerRef.current.getSummary());
    toast.show('Metrik performa direset.', 'info');
  }, [toast]);

  useEffect(() => {
    setDisplayNameDraft(displayName || authUser?.name || '');
  }, [displayName, authUser?.name]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
    });
    NetInfo.fetch()
      .then(state => {
        const online = Boolean(state.isConnected && state.isInternetReachable !== false);
        setIsOnline(online);
      })
      .catch(() => {});
    return () => unsubscribe();
  }, []);

  const hasReportDraft = useMemo(
    () =>
      Boolean(
        form.nama.trim() ||
          form.lokasi.trim() ||
          form.deskripsi.trim() ||
          form.verificationSecret.trim() ||
          selectedImage ||
          editingReportId
      ),
    [form, selectedImage, editingReportId]
  );

  const clearReportDraft = useCallback((jenisLaporan = 'Hilang') => {
    setEditingReportId(null);
    setAssistedLostItem(null);
    setForm({ ...blankForm, jenisLaporan });
    setSelectedImage(null);
    setSelectedImageBase64(null);
    setFieldErrors({});
  }, []);

  const navigate = useCallback((target, { recordHistory = true } = {}) => {
    setScreen(prev => {
      if (recordHistory && prev && prev !== target && !['login', 'register'].includes(prev)) {
        const stack = historyRef.current;
        if (stack[stack.length - 1] !== prev) {
          historyRef.current = [...stack.slice(-14), prev];
        }
      }
      return target;
    });
    setError('');
    setMessage('');
    setFieldErrors({});
    if (target === 'settings' && perfTrackerRef.current) {
      setPerfSummary(perfTrackerRef.current.getSummary());
    }
  }, []);

  const confirmLeaveReportIfDirty = useCallback(
    onConfirm => {
      if (screen !== 'report' || !hasReportDraft || busy) {
        onConfirm();
        return;
      }
      Alert.alert(
        'Buang draf laporan?',
        'Isian laporan yang belum dikirim akan dihapus jika kamu meninggalkan halaman ini.',
        [
          { text: 'Lanjut mengisi', style: 'cancel' },
          {
            text: 'Buang draf',
            style: 'destructive',
            onPress: () => {
              clearReportDraft('Hilang');
              onConfirm();
            },
          },
        ]
      );
    },
    [screen, hasReportDraft, busy, clearReportDraft]
  );

  const requestNavigate = useCallback(
    target => {
      if (target === screen) return;
      confirmLeaveReportIfDirty(() => navigate(target));
    },
    [screen, confirmLeaveReportIfDirty, navigate]
  );

  const handleBack = useCallback(() => {
    if (showFilterSheet) {
      setShowFilterSheet(false);
      return true;
    }
    if (showFlagModal) {
      setShowFlagModal(false);
      return true;
    }
    if (showSettings) {
      setShowSettings(false);
      return true;
    }
    if (showLocationPicker) {
      setShowLocationPicker(false);
      return true;
    }
    if (screen === 'register') {
      setError('');
      setMessage('');
      setScreen('login');
      return true;
    }
    if (screen === 'login') {
      return false;
    }
    if (screen === 'verify' || screen === 'status') {
      navigate('detail', { recordHistory: false });
      return true;
    }
    const goPrevious = () => {
      const stack = historyRef.current;
      if (stack.length > 0) {
        const prev = stack[stack.length - 1];
        historyRef.current = stack.slice(0, -1);
        navigate(prev, { recordHistory: false });
        return;
      }
      if (screen !== 'home') {
        navigate('home', { recordHistory: false });
      }
    };
    if (screen === 'report' && hasReportDraft && !busy) {
      confirmLeaveReportIfDirty(goPrevious);
      return true;
    }
    if (historyRef.current.length > 0 || screen !== 'home') {
      goPrevious();
      return true;
    }
    if (Platform.OS === 'android') {
      Alert.alert('Keluar dari TemuBarang?', 'Apakah kamu ingin menutup aplikasi?', [
        { text: 'Batal', style: 'cancel' },
        { text: 'Keluar', style: 'destructive', onPress: () => BackHandler.exitApp() },
      ]);
      return true;
    }
    return false;
  }, [
    showFilterSheet,
    showFlagModal,
    showSettings,
    showLocationPicker,
    screen,
    hasReportDraft,
    busy,
    navigate,
    confirmLeaveReportIfDirty,
  ]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [handleBack]);

  const pickFromGallery = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Izin Galeri Ditolak', 'Aplikasi memerlukan izin galeri untuk memilih foto barang.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.6,
        base64: true,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        setSelectedImage(result.assets[0].uri);
        setSelectedImageBase64(result.assets[0].base64 || null);
        setError('');
        toast.show('Foto barang dipilih.', 'info');
      }
    } catch (e) {
      setError('Gagal membuka galeri: ' + (e.message || 'Kesalahan sistem'));
    }
  };

  const takePhoto = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Izin Kamera Ditolak', 'Aplikasi memerlukan izin kamera untuk mengambil foto barang.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.6,
        base64: true,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        setSelectedImage(result.assets[0].uri);
        setSelectedImageBase64(result.assets[0].base64 || null);
        setError('');
        toast.show('Foto kamera tersimpan.', 'info');
      }
    } catch (e) {
      setError('Gagal membuka kamera: ' + (e.message || 'Kesalahan sistem'));
    }
  };

  const changePhotoChoice = () => {
    Alert.alert('Ganti Foto Barang', 'Pilih sumber foto baru:', [
      { text: 'Pilih dari Galeri', onPress: pickFromGallery },
      { text: 'Ambil Foto (Kamera)', onPress: takePhoto },
      { text: 'Batal', style: 'cancel' },
    ]);
  };

  const authenticated = Boolean(authUser);
  const handleUnauthorized = useCallback(async () => {
    await clearSession().catch(() => {});
    historyRef.current = [];
    setAuthUser(null);
    setItems([]);
    setItemsLoadedOnce(false);
    setSelected(null);
    setLoadingItems(false);
    setScreen('login');
    setError('Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.');
  }, []);

  const guarded = useCallback(
    async promise => {
      try {
        return await promise();
      } catch (e) {
        if (e.status === 401) await handleUnauthorized();
        throw e;
      }
    },
    [handleUnauthorized]
  );

  const refreshItems = useCallback(
    async ({ signal, notifyOnError = false } = {}) => {
      const requestId = ++itemsRequestIdRef.current;
      setLoadingItems(true);
      setItemsError('');
      setItemsErrorObj(null);
      try {
        const list = await guarded(() => fetchBarang({ signal }));
        if (signal?.aborted || requestId !== itemsRequestIdRef.current) return [];
        setItems(list);
        return list;
      } catch (e) {
        if (signal?.aborted || e?.name === 'AbortError' || requestId !== itemsRequestIdRef.current)
          return [];
        if (e.status !== 401) {
          const errorMessage = e.message || 'Gagal mengambil data barang. Silakan coba lagi.';
          setItemsError(errorMessage);
          setItemsErrorObj(e);
          if (notifyOnError) Alert.alert('Gagal Memuat Laporan', errorMessage);
        }
        return [];
      } finally {
        if (requestId === itemsRequestIdRef.current && !signal?.aborted) {
          setLoadingItems(false);
          setItemsLoadedOnce(true);
        }
      }
    },
    [guarded]
  );

  const refreshOnForeground = useCallback(async () => {
    if (!authenticated || loadingItems) return;
    try {
      const networkState = await NetInfo.fetch();
      const online = Boolean(networkState.isConnected && networkState.isInternetReachable !== false);
      setIsOnline(online);
      if (online) await refreshItems();
    } catch {}
  }, [authenticated, loadingItems, refreshItems]);

  const { appState } = useAppLifecycle({ onForeground: refreshOnForeground });

  const handleRetry = useCallback(async () => {
    if (loadingItems) return;
    try {
      const state = await NetInfo.fetch();
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (!online) {
        toast.show('Kamu sedang offline. Periksa koneksi internet.', 'warning');
        return;
      }
    } catch {}
    await refreshItems({ notifyOnError: true });
  }, [loadingItems, refreshItems, toast]);

  const checkSession = useCallback(async () => {
    try {
      const token = await getToken();
      if (!token) return null;
      const profile = await getProfile();
      return profile?.user || null;
    } catch (e) {
      if (e.status === 401) {
        await clearSession().catch(() => {});
      }
      return null;
    }
  }, []);

  const restoreSession = useCallback(async () => {
    try {
      const autoHost = getAutoDetectedHost();
      const autoUrl = autoHost ? `http://${autoHost}:4000` : null;
      const savedUrl = await getSavedApiUrl();
      const targetUrl = autoUrl || savedUrl || getApiBaseUrl();
      if (targetUrl) {
        setApiBaseUrl(targetUrl);
        setCustomApiUrl(targetUrl);
      }
      const preferences = await getPreference();
      setCompactMode(Boolean(preferences.compactMode));
      const validUser = await checkSession();
      if (validUser) {
        const restoredDisplayName = getDisplayNameForUser(preferences, validUser);
        setAuthUser(validUser);
        setDisplayName(restoredDisplayName);
        setDisplayNameDraft(restoredDisplayName);
        setScreen('home');
      } else {
        setAuthUser(null);
        setScreen('login');
      }
    } catch {
      await clearSession().catch(() => {});
      setAuthUser(null);
      setScreen('login');
      setError('Tidak dapat memeriksa sesi. Hubungkan kembali ke server dan masuk.');
    } finally {
      setBooting(false);
    }
  }, [checkSession]);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    if (!authenticated) return undefined;
    const controller = new AbortController();
    refreshItems({ signal: controller.signal });
    return () => controller.abort();
  }, [authenticated, refreshItems]);

  // Pantau perubahan status laporan secara berkala (setiap 7 detik) agar persetujuan klaim
  // langsung memunculkan notifikasi banner & toast di Expo Go sekalipun tanpa Remote FCM.
  const prevApprovedIdsRef = useRef(null);
  useEffect(() => {
    if (!authenticated || !items.length) return;
    const approvedNow = new Set(
      items
        .filter(i => i.status === 'Menunggu Pengambilan' || i.verificationStatus === 'Terverifikasi')
        .map(i => Number(i.id))
    );
    if (prevApprovedIdsRef.current === null) {
      prevApprovedIdsRef.current = approvedNow;
      return;
    }
    for (const id of approvedNow) {
      if (!prevApprovedIdsRef.current.has(id)) {
        const target = items.find(i => Number(i.id) === id);
        if (target && Number(target.ownerId) === Number(authUser?.id)) {
          lightHaptic('success');
          toast.show(`Klaim "${target.nama}" disetujui! Ruang kontak & chat sudah dibuka.`, 'success');
          if (Platform.OS !== 'web') {
            Notifications.scheduleNotificationAsync({
              content: {
                title: 'Bukti kepemilikan disetujui!',
                body: `Laporan "${target.nama}" siap dikoordinasikan. Ketuk untuk membuka kontak & chat.`,
                sound: true,
                data: { type: 'claim_update', barangId: Number(target.id) },
              },
              trigger: null,
            }).catch(() => {});
          }
        }
      }
    }
    prevApprovedIdsRef.current = approvedNow;
  }, [authenticated, items, authUser?.id, toast]);

  useEffect(() => {
    if (!authenticated || !isOnline) return undefined;
    const timer = setInterval(() => {
      if (!loadingItems) {
        refreshItems();
      }
    }, 7000);
    return () => clearInterval(timer);
  }, [authenticated, isOnline, loadingItems, refreshItems]);

  useEffect(() => {
    if (!authenticated) {
      setPushStatus('Belum diaktifkan');
      setPushMode('none');
      setPushTechNote('');
      return undefined;
    }
    let active = true;
    syncSavedPushRegistration()
      .then(result => {
        if (!active) return;
        if (result.status === 'registered') {
          setPushStatus('Aktif');
          setPushMode('remote');
          setPushTechNote('Terdaftar pada Expo Push Service & backend (/push/register).');
        } else if (result.status === 'permission-denied') {
          setPushStatus('Izin tidak aktif');
          setPushMode('none');
        } else {
          setPushStatus('Belum diaktifkan');
          setPushMode('none');
        }
      })
      .catch(() => {
        if (active) setPushStatus('Belum diaktifkan');
      });
    return () => {
      active = false;
    };
  }, [authenticated]);

  const handleNotificationData = useCallback(
    async data => {
      if (!data || typeof data !== 'object') return;
      if (!authUser) {
        pendingNotificationRef.current = data;
        return;
      }
      if (data.recipientUserId && Number(data.recipientUserId) !== Number(authUser.id)) return;
      if (data.type === 'push_test') {
        setScreen('home');
        notifyMessage('Notifikasi uji dari server berhasil dibuka.', 'info');
        return;
      }
      if (!['barang_match', 'claim_update', 'return_completed'].includes(data.type)) return;
      const targetId = Number(data.barangId);
      if (!Number.isInteger(targetId) || targetId <= 0) return;
      try {
        const latestItems = await refreshItems();
        const target = latestItems.find(item => Number(item.id) === targetId);
        if (target) {
          setSelected(target);
          navigate('detail');
          notifyMessage('Laporan dibuka dari notifikasi.', 'info');
        } else {
          navigate('list');
          notifyMessage('Laporan dari notifikasi sudah tidak tersedia.', 'warning');
        }
      } catch {
        navigate('list');
        setError('Tidak dapat membuka laporan dari notifikasi. Periksa koneksi dan coba lagi.');
      }
    },
    [authUser, refreshItems, navigate, notifyMessage]
  );

  const handleNotificationResponse = useCallback(
    async response => {
      const identifier = response?.notification?.request?.identifier;
      if (identifier && handledNotificationIdsRef.current.has(identifier)) return;
      if (identifier) addBoundedItem(handledNotificationIdsRef.current, identifier, 200);
      const data = response?.notification?.request?.content?.data;
      await handleNotificationData(data);
      Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
    },
    [handleNotificationData]
  );

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const receivedSubscription = Notifications.addNotificationReceivedListener(notification => {
      const data = notification?.request?.content?.data;
      if (data?.type === 'barang_match') {
        notifyMessage('Ada barang temuan yang mungkin cocok dengan laporanmu!', 'info');
      }
    });
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(
      handleNotificationResponse
    );
    Notifications.getLastNotificationResponseAsync()
      .then(response => {
        if (response) handleNotificationResponse(response);
      })
      .catch(() => {});
    return () => {
      receivedSubscription.remove();
      responseSubscription.remove();
    };
  }, [handleNotificationResponse, notifyMessage]);

  useEffect(() => {
    if (authenticated && pendingNotificationRef.current) {
      const pending = pendingNotificationRef.current;
      pendingNotificationRef.current = null;
      handleNotificationData(pending);
    }
  }, [authenticated, handleNotificationData]);

  const changeAuth = (key, value) => {
    setAuthForm(current => ({ ...current, [key]: value }));
    setError('');
  };

  const handleSaveApiUrl = async () => {
    const trimmed = customApiUrl.trim().replace(/\/$/, '');
    if (!trimmed) {
      Alert.alert('URL Kosong', 'Masukkan URL server API (contoh: http://192.168.1.10:4000)');
      return;
    }
    setApiBaseUrl(trimmed);
    await saveApiUrl(trimmed);
    setShowSettings(false);
    setError('');
    notifyMessage('Alamat server API diperbarui.');
  };

  const handleTestConnection = async () => {
    const target = (customApiUrl || '').trim().replace(/\/$/, '');
    if (!target) {
      setTestStatus('Masukkan URL server terlebih dahulu.');
      return;
    }
    if (testConnectionTimerRef.current) {
      clearTimeout(testConnectionTimerRef.current);
      testConnectionTimerRef.current = null;
    }
    if (testConnectionAbortRef.current) {
      testConnectionAbortRef.current.abort();
      testConnectionAbortRef.current = null;
    }
    setTestingConnection(true);
    setTestStatus('Menguji koneksi...');
    const controller = new AbortController();
    testConnectionAbortRef.current = controller;
    testConnectionTimerRef.current = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(`${target}/barang`, { signal: controller.signal });
      if (!isMountedRef.current) return;
      if (res.status === 401 || res.status === 200 || res.ok) {
        setTestStatus('OK: Berhasil terhubung ke server TemuBarang.');
      } else {
        setTestStatus(`Server merespons (HTTP ${res.status})`);
      }
    } catch {
      if (!isMountedRef.current) return;
      setTestStatus('Gagal terhubung. Pastikan ponsel & server di jaringan Wi-Fi yang sama.');
    } finally {
      if (testConnectionTimerRef.current) {
        clearTimeout(testConnectionTimerRef.current);
        testConnectionTimerRef.current = null;
      }
      if (testConnectionAbortRef.current === controller) testConnectionAbortRef.current = null;
      if (isMountedRef.current) setTestingConnection(false);
    }
  };

  const doRegister = async () => {
    const { name, email, password, confirm } = authForm;
    if (!name.trim() || !email.trim() || !password) {
      setError('Nama, email, dan password wajib diisi.');
      lightHaptic('error');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Format email belum valid.');
      lightHaptic('error');
      return;
    }
    if (password.length < 8) {
      setError('Password minimal 8 karakter.');
      lightHaptic('error');
      return;
    }
    if (password !== confirm) {
      setError('Konfirmasi password tidak cocok.');
      lightHaptic('error');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await registerUser(name.trim(), email.trim().toLowerCase(), password);
      setAuthForm({ name: '', email: email.trim().toLowerCase(), password: '', confirm: '' });
      setScreen('login');
      notifyMessage('Akun berhasil dibuat. Silakan masuk.');
    } catch (e) {
      setError(e.message);
      lightHaptic('error');
    } finally {
      setBusy(false);
    }
  };

  const doLogin = async () => {
    if (!authForm.email.trim() || !authForm.password) {
      setError('Email dan password wajib diisi.');
      lightHaptic('error');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await loginWithAPI(authForm.email.trim().toLowerCase(), authForm.password);
      if (!result.access_token || !result.user)
        throw new Error('Server tidak memberikan token dan profil yang valid.');
      await saveSession(result.access_token, result.user, result.refresh_token);
      const preferences = await getPreference();
      const nextDisplayName = getDisplayNameForUser(preferences, result.user);
      historyRef.current = [];
      setAuthForm({ name: '', email: '', password: '', confirm: '' });
      setAuthUser(result.user);
      setDisplayName(nextDisplayName);
      setDisplayNameDraft(nextDisplayName);
      setScreen('home');
      toast.show(`Selamat datang, ${nextDisplayName || result.user.name}!`, 'success');
    } catch (e) {
      setError(e.message || 'Gagal masuk.');
      lightHaptic('error');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoRefresh = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await refreshAccessToken();
      notifyMessage('Access token berhasil diperbarui & dirotasi di SecureStore.');
    } catch (e) {
      setError(e.message || 'Gagal memperbarui token.');
      toast.show(e.message || 'Gagal memperbarui token.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const triggerLocalDemoNotification = async () => {
    const sampleMatch = matchAlerts[0]?.item || items[0] || null;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: sampleMatch
          ? 'Barang Temuan Mungkin Cocok!'
          : 'Notifikasi TemuBarang Aktif',
        body: sampleMatch
          ? `"${sampleMatch.nama}" di ${sampleMatch.lokasi}. Ketuk untuk membuka detail laporan.`
          : 'Notifikasi perangkat berfungsi. Ketuk untuk kembali ke Beranda TemuBarang.',
        sound: true,
        data: sampleMatch
          ? {
              type: 'barang_match',
              barangId: sampleMatch.id,
              recipientUserId: authUser?.id,
            }
          : {
              type: 'push_test',
              recipientUserId: authUser?.id,
            },
      },
      trigger: null,
    });
  };

  const activateLocalFallbackIfPermitted = async noteReason => {
    if (Platform.OS === 'web') return false;
    let perm = await Notifications.getPermissionsAsync();
    let granted = Boolean(perm?.granted || perm?.status === 'granted');
    if (!granted) {
      perm = await Notifications.requestPermissionsAsync();
      granted = Boolean(perm?.granted || perm?.status === 'granted');
    }
    if (!granted) return false;
    setPushStatus('Aktif');
    setPushMode('local');
    setPushError('');
    setPushTechNote(
      noteReason ||
        'Mode Notifikasi Perangkat (Expo Go) aktif. Untuk Remote Push lintas-perangkat via Expo Push Service, isi EXPO_PUBLIC_EAS_PROJECT_ID pada .env dan gunakan EAS development build.'
    );
    toast.show('Notifikasi berhasil diaktifkan!', 'success');
    return true;
  };

  const handlePushAction = async () => {
    setPushBusy(true);
    setPushError('');
    try {
      if (pushStatus === 'Aktif') {
        if (pushMode === 'remote') {
          const result = await sendTestPushNotification();
          toast.show(
            `${result.message || 'Notifikasi uji dikirim.'} (${result.registeredDevices || 0} perangkat)`,
            'success'
          );
        } else {
          await triggerLocalDemoNotification();
          toast.show('Notifikasi uji dikirim! Ketuk banner di atas layar untuk membuka laporan.', 'info');
        }
      } else {
        const result = await registerForPushNotifications({ requestPermission: true });
        if (result.status === 'registered') {
          setPushStatus('Aktif');
          setPushMode('remote');
          setPushTechNote('Remote Push aktif (Expo Push Token tersimpan di backend).');
          toast.show('Notifikasi berhasil diaktifkan!', 'success');
        } else if (result.status === 'permission-denied') {
          setPushStatus('Izin ditolak');
          setPushMode('none');
          setPushError(
            result.canAskAgain === false
              ? 'Izin notifikasi dimatikan di pengaturan ponsel. Aktifkan izin notifikasi untuk menerima pemberitahuan.'
              : 'Izin notifikasi belum diberikan. Ketuk lagi lalu pilih Izinkan.'
          );
        } else if (result.status === 'missing-project-id') {
          const activated = await activateLocalFallbackIfPermitted(
            'Mode Notifikasi Perangkat (Expo Go) aktif karena EXPO_PUBLIC_EAS_PROJECT_ID belum diisi. Notifikasi lokal & respons ketuk (Task 03) siap diuji.'
          );
          if (!activated) {
            setPushError('Izin notifikasi perangkat belum diberikan.');
          }
        } else {
          setPushError('Notifikasi memerlukan ponsel fisik Android atau iOS.');
        }
      }
    } catch (notificationError) {
      const msg = String(notificationError?.message || '');
      // Expo Go SDK 53+ menolak getExpoPushTokenAsync remote tetapi mendukung penuh notifikasi perangkat lokal
      const fallbackOk = await activateLocalFallbackIfPermitted(
        'Berjalan di Expo Go (Mode Notifikasi Perangkat Lokal). Untuk Remote Push FCM/APNs, gunakan EAS development build.'
      ).catch(() => false);
      if (!fallbackOk) {
        setPushError(msg || 'Gagal mengaktifkan notifikasi perangkat.');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleSaveDisplayName = async () => {
    const nextName = displayNameDraft.trim().slice(0, 60);
    if (!nextName) {
      setError('Nama tampilan tidak boleh kosong.');
      toast.show('Nama tampilan tidak boleh kosong.', 'error');
      return;
    }
    setPreferenceBusy(true);
    setError('');
    try {
      const currentPreferences = await getPreference();
      await savePreference({
        ...currentPreferences,
        compactMode,
        displayName: nextName,
        displayNameUserId: authUser?.id ?? null,
      });
      setDisplayName(nextName);
      notifyMessage('Nama tampilan tersimpan.');
    } catch {
      setError('Gagal menyimpan nama tampilan. Silakan coba lagi.');
    } finally {
      setPreferenceBusy(false);
    }
  };

  const handleToggleCompactMode = async () => {
    const next = !compactMode;
    setPreferenceBusy(true);
    setError('');
    try {
      const currentPreferences = await getPreference();
      await savePreference({ ...currentPreferences, compactMode: next });
      setCompactMode(next);
      notifyMessage(`Tampilan ringkas ${next ? 'diaktifkan' : 'dinonaktifkan'}.`, 'info');
    } catch {
      setError('Gagal menyimpan preferensi tampilan.');
    } finally {
      setPreferenceBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    setError('');
    let remoteFailed = false;
    try {
      await logoutAPI();
    } catch {
      remoteFailed = true;
    }
    try {
      await clearSession();
    } catch {
      setError('Gagal menghapus sesi lokal. Coba kembali.');
      setBusy(false);
      return;
    }
    historyRef.current = [];
    setAuthUser(null);
    setItems([]);
    setItemsLoadedOnce(false);
    setSelected(null);
    setLoadingItems(false);
    clearReportDraft('Hilang');
    setScreen('login');
    setAuthForm({ name: '', email: '', password: '', confirm: '' });
    notifyMessage(
      remoteFailed
        ? 'Keluar dari perangkat ini; token lama akan kedaluwarsa di server.'
        : 'Kamu telah keluar dari akun.',
      'info'
    );
    setBusy(false);
  };

  const selectItem = useCallback(
    item => {
      confirmLeaveReportIfDirty(() => {
        setSelected(item);
        navigate('detail');
      });
    },
    [confirmLeaveReportIfDirty, navigate]
  );

  const startReport = useCallback(
    jenisLaporan => {
      const openFresh = () => {
        clearReportDraft(jenisLaporan);
        setError('');
        setMessage('');
        navigate('report');
      };
      if (screen === 'report' && hasReportDraft) {
        if (form.jenisLaporan === jenisLaporan && !editingReportId) return;
        confirmLeaveReportIfDirty(openFresh);
        return;
      }
      openFresh();
    },
    [screen, hasReportDraft, form.jenisLaporan, editingReportId, clearReportDraft, navigate, confirmLeaveReportIfDirty]
  );

  const handleLostAction = useCallback(() => startReport('Hilang'), [startReport]);
  const handleFoundAction = useCallback(() => startReport('Ditemukan'), [startReport]);

  const startFoundForLostItem = useCallback(lostItem => {
    if (!lostItem) return;
    setFoundNotifyNote('');
    setFoundNotifyKontak('');
    setFieldErrors(prev => ({ ...prev, foundNotifyNote: '' }));
    setShowFoundNotifySheet(true);
  }, []);

  const handleSubmitFoundNotify = async () => {
    if (!selected?.id || foundNotifyBusy) return;
    if (foundNotifyNote.trim().length < 5) {
      setFieldErrors(prev => ({
        ...prev,
        foundNotifyNote: 'Tuliskan pesan singkat minimal 5 karakter (misal: lokasi atau titik temu).',
      }));
      lightHaptic('error');
      return;
    }
    if (!isOnline) {
      toast.show('Kamu sedang offline. Periksa koneksi internet.', 'warning');
      return;
    }
    setFoundNotifyBusy(true);
    try {
      const res = await guarded(() =>
        notifyFoundLostBarang(selected.id, {
          note: foundNotifyNote.trim(),
          kontak: foundNotifyKontak.trim(),
        })
      );
      setShowFoundNotifySheet(false);
      if (res?.data) setSelected(res.data);
      await refreshItems();
      notifyMessage(res?.message || 'Kabar terkirim ke pemilik! Chat koordinasi dibuka.', 'success');
    } catch (e) {
      if (e.status !== 401) {
        toast.show(e?.message || 'Gagal mengirim kabar ke pemilik.', 'error');
      }
    } finally {
      setFoundNotifyBusy(false);
    }
  };

  const handleBottomNavSelect = useCallback(
    target => {
      if (target === 'report') {
        if (screen === 'report') return; // Jangan pernah menghapus isian saat sudah di layar Lapor!
        if (hasReportDraft) {
          navigate('report');
        } else {
          startReport('Hilang');
        }
        return;
      }
      requestNavigate(target);
    },
    [screen, hasReportDraft, navigate, startReport, requestNavigate]
  );

  const changeReport = (key, value) => {
    setFieldErrors(prev => (prev[key] ? { ...prev, [key]: '' } : prev));
    setForm(previous =>
      key === 'lokasi'
        ? { ...previous, lokasi: value, alamat: '', latitude: null, longitude: null, accuracy: null }
        : key === 'jenisLaporan'
        ? {
            ...previous,
            jenisLaporan: value,
            verificationSecret: value === 'Ditemukan' ? '' : previous.verificationSecret,
          }
        : { ...previous, [key]: value }
    );
  };

  const startEditReport = target => {
    if (
      !target ||
      Number(target.ownerId) !== Number(authUser?.id) ||
      target.matchedReportId ||
      target.status === 'Selesai Dikembalikan'
    )
      return;
    setEditingReportId(target.id);
    setForm({
      ...blankForm,
      nama: target.nama,
      kategori: target.kategori,
      deskripsi: target.deskripsi,
      lokasi: target.lokasi,
      jenisLaporan: target.jenisLaporan,
      image: target.image || '',
      latitude: target.latitude ?? null,
      longitude: target.longitude ?? null,
      accuracy: target.accuracy ?? null,
      alamat: target.alamat || '',
    });
    setSelectedImage(null);
    setSelectedImageBase64(null);
    setFieldErrors({});
    setError('');
    setMessage('');
    navigate('report');
  };

  const captureReportLocation = async () => {
    setLocationBusy(true);
    setError('');
    try {
      const location = await getCurrentLocationWithAddress();
      const readableAddress =
        location.address ||
        `Koordinat ${Number(location.latitude).toFixed(6)}, ${Number(location.longitude).toFixed(6)}`;
      setForm(previous => ({
        ...previous,
        lokasi: readableAddress,
        alamat: location.address || '',
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy: location.accuracy,
      }));
      setFieldErrors(prev => ({ ...prev, lokasi: '' }));
      const accuracyMeters = Number.isFinite(location.accuracy)
        ? Math.round(location.accuracy)
        : null;
      if (accuracyMeters !== null && accuracyMeters > 100) {
        notifyMessage(
          `Lokasi diambil (±${accuracyMeters} m). Kamu bisa menyempurnakan titik lewat peta.`,
          'warning'
        );
      } else {
        notifyMessage(
          `Lokasi saya ditandai${accuracyMeters !== null ? ` (±${accuracyMeters} m)` : ''}.`,
          'success'
        );
      }
    } catch (locationError) {
      const msg = locationError?.message || 'Lokasi perangkat tidak dapat diambil.';
      setError(msg);
      Alert.alert('Gagal Mengambil Lokasi', msg);
    } finally {
      setLocationBusy(false);
    }
  };

  const submitReport = async () => {
    const requiresSecret = !editingReportId && form.jenisLaporan === 'Hilang';
    const nextErrors = {};
    if (!form.nama.trim()) nextErrors.nama = 'Masukkan nama barang terlebih dahulu.';
    if (!form.lokasi.trim())
      nextErrors.lokasi =
        form.jenisLaporan === 'Hilang'
          ? 'Isi lokasi terakhir barang terlihat.'
          : 'Isi lokasi tempat barang ditemukan.';
    if (!form.deskripsi.trim()) nextErrors.deskripsi = 'Tuliskan ciri-ciri barang agar mudah dikenali.';
    if (requiresSecret && form.verificationSecret.trim().length < 4) {
      nextErrors.verificationSecret = 'Ciri rahasia wajib diisi minimal 4 karakter.';
    }
    if (editingReportId && form.jenisLaporan === 'Hilang' && form.verificationSecret.trim().length > 0 && form.verificationSecret.trim().length < 4) {
      nextErrors.verificationSecret = 'Ciri rahasia baru minimal 4 karakter (atau kosongkan).';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError('Periksa kembali kolom yang ditandai merah.');
      lightHaptic('error');
      mainScrollRef.current?.scrollTo?.({ y: 0, animated: true });
      return;
    }

    try {
      const netState = await NetInfo.fetch();
      const online = Boolean(netState.isConnected && netState.isInternetReachable !== false);
      setIsOnline(online);
      if (!online) {
        const offlineMsg =
          'Kamu sedang offline. Draf dan foto tetap tersimpan; periksa koneksi lalu kirim ulang.';
        setError(offlineMsg);
        toast.show(offlineMsg, 'warning');
        mainScrollRef.current?.scrollTo?.({ y: 0, animated: true });
        return;
      }
    } catch {}

    const wasEditing = Boolean(editingReportId);
    setBusy(true);
    setError('');
    setFieldErrors({});
    setMessage(selectedImage || selectedImageBase64 ? 'Mengunggah foto...' : 'Menyimpan laporan...');
    try {
      let uploadedUrl = '';
      if (selectedImage || selectedImageBase64) {
        uploadedUrl = await guarded(() => uploadPhoto(selectedImage, selectedImageBase64));
      }
      setMessage('Menyimpan laporan...');
      const payload = { ...form, image: uploadedUrl || form.image || '' };
      const saved = wasEditing
        ? await guarded(() => updateBarang(editingReportId, payload))
        : await guarded(() => createBarang(payload));
      await refreshItems();
      clearReportDraft('Hilang');
      setSelected(saved);
      navigate('detail', { recordHistory: false });
      notifyMessage(
        wasEditing
          ? 'Perubahan laporan tersimpan.'
          : uploadedUrl
          ? 'Laporan dan foto berhasil dikirim!'
          : 'Laporan berhasil dikirim!',
        'success'
      );
    } catch (e) {
      if (e.status !== 401) {
        const errorMessage =
          !isOnline || e.isNetworkError
            ? 'Gagal mengirim karena gangguan jaringan. Draf dan foto tetap aman tersimpan.'
            : e.message || 'Gagal mengirim laporan.';
        setError(errorMessage);
        Alert.alert('Gagal Mengirim Laporan', errorMessage);
      }
    } finally {
      setBusy(false);
    }
  };

  const submitClaim = async () => {
    const nextErrors = {};
    if (!claimLostReportId) {
      setError('Pilih salah satu laporan kehilangan milikmu terlebih dahulu.');
      lightHaptic('error');
      return;
    }
    if (!claimAnswer.trim()) {
      nextErrors.claimAnswer = 'Masukkan ciri rahasia dari laporan kehilanganmu.';
      setFieldErrors(nextErrors);
      lightHaptic('error');
      return;
    }
    if (!isOnline) {
      toast.show('Kamu sedang offline. Periksa koneksi internet.', 'warning');
      return;
    }
    setBusy(true);
    setError('');
    setFieldErrors({});
    setMessage('');
    try {
      const result = await guarded(() =>
        claimFoundBarang(selected.id, claimLostReportId, claimAnswer)
      );
      setSelected(result.lostItem);
      setClaimAnswer('');
      setClaimLostReportId(null);
      setClaimFailedOnce(false);
      setShowManualProofBox(false);
      await refreshItems();
      navigate('detail', { recordHistory: false });
      notifyMessage(result.message || 'Verifikasi cocok! Kontak & chat koordinasi dibuka.', 'success');
    } catch (e) {
      if (e.status !== 401) {
        const errorMessage =
          e.message || 'Klaim belum berhasil. Pastikan ciri rahasia sesuai dan coba lagi.';
        setError(errorMessage);
        setClaimFailedOnce(true);
        setShowManualProofBox(true);
        lightHaptic('error');
      }
    } finally {
      setBusy(false);
    }
  };

  const loadManualClaimsForSelected = useCallback(
    async targetId => {
      if (!targetId) return;
      try {
        const list = await guarded(() => fetchManualClaims(targetId));
        setManualClaims(list);
      } catch {
        setManualClaims([]);
      }
    },
    [guarded]
  );

  useEffect(() => {
    if (
      authenticated &&
      screen === 'detail' &&
      selected?.id &&
      selected?.jenisLaporan === 'Ditemukan' &&
      !selected?.matchedReportId
    ) {
      loadManualClaimsForSelected(selected.id);
    } else if (screen !== 'verify') {
      setManualClaims([]);
    }
  }, [authenticated, screen, selected?.id, selected?.jenisLaporan, selected?.matchedReportId, loadManualClaimsForSelected]);

  // Sinkronkan objek `selected` dengan data terbaru dari `items` setiap kali daftar diperbarui
  useEffect(() => {
    if (!selected?.id || !items.length) return;
    const latest = items.find(i => Number(i.id) === Number(selected.id));
    if (
      latest &&
      (latest.status !== selected.status ||
        latest.verificationStatus !== selected.verificationStatus ||
        latest.matchedReportId !== selected.matchedReportId)
    ) {
      setSelected(latest);
    }
  }, [items, selected]);

  // Saat layar Detail dibuka, segarkan data terbaru dari server di latar belakang
  useEffect(() => {
    if (authenticated && screen === 'detail' && selected?.id) {
      refreshItems();
    }
  }, [authenticated, screen, selected?.id]);

  const handleSubmitManualClaim = async () => {
    if (manualProofText.trim().length < 10) {
      setFieldErrors(prev => ({
        ...prev,
        manualProof: 'Tuliskan bukti detail minimal 10 karakter agar penemu yakin itu barangmu.',
      }));
      lightHaptic('error');
      return;
    }
    if (!isOnline) {
      toast.show('Kamu sedang offline. Periksa koneksi internet.', 'warning');
      return;
    }
    setManualClaimBusy(true);
    setError('');
    setFieldErrors({});
    try {
      const res = await guarded(() =>
        submitManualClaim(selected.id, {
          lostReportId: claimLostReportId,
          proofMessage: manualProofText.trim(),
          kontak: manualContactText.trim(),
        })
      );
      setManualProofText('');
      setShowManualProofBox(false);
      await loadManualClaimsForSelected(selected.id);
      navigate('detail', { recordHistory: false });
      notifyMessage(
        res?.message || 'Bukti kepemilikan terkirim ke penemu barang.',
        'success'
      );
    } catch (e) {
      if (e.status !== 401) {
        setError(e.message || 'Gagal mengirim bukti manual.');
        lightHaptic('error');
      }
    } finally {
      setManualClaimBusy(false);
    }
  };

  const handleRespondManualClaim = async (claim, decision) => {
    if (!selected?.id || !claim?.id || respondingClaimId) return;
    setRespondingClaimId(claim.id);
    try {
      const res = await guarded(() =>
        respondManualClaim(selected.id, claim.id, { decision })
      );
      if (decision === 'approve' && res.foundItem) {
        setSelected(res.foundItem);
      }
      await refreshItems();
      await loadManualClaimsForSelected(selected.id);
      notifyMessage(
        res?.message ||
          (decision === 'approve'
            ? 'Klaim disetujui! Kontak & chat koordinasi dibuka.'
            : 'Pengajuan klaim ditolak.'),
        decision === 'approve' ? 'success' : 'info'
      );
    } catch (e) {
      if (e.status !== 401) {
        toast.show(e?.message || 'Gagal memproses pengajuan klaim.', 'error');
      }
    } finally {
      setRespondingClaimId(null);
    }
  };

  const handleDeleteReport = async target => {
    if (!target?.id) return;
    setBusy(true);
    setError('');
    try {
      await guarded(() => deleteBarang(target.id));
      await refreshItems();
      setSelected(null);
      navigate('list', { recordHistory: false });
      notifyMessage('Laporan berhasil dihapus.', 'success');
    } catch (e) {
      if (e.status !== 401) {
        const errorMessage = e.message || 'Laporan tidak dapat dihapus.';
        setError(errorMessage);
        Alert.alert('Gagal Menghapus Laporan', errorMessage);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFlagReport = async (target, reason) => {
    if (!target?.id || flagBusy) return;
    setFlagBusy(true);
    try {
      const result = await guarded(() => reportBarang(target.id, reason));
      setShowFlagModal(false);
      notifyMessage(result.message || 'Laporan masalah terkirim untuk ditinjau.', 'success');
    } catch (e) {
      if (e.status !== 401) {
        toast.show(e.message || 'Tidak dapat mengirim laporan masalah.', 'error');
      }
    } finally {
      setFlagBusy(false);
    }
  };

  const promptFlagReport = target => {
    setFlagTarget(target);
    setFlagReason('Informasi palsu');
    setShowFlagModal(true);
  };

  const completeReturn = async (target = selected) => {
    if (!target?.id) return;
    if (!isOnline) {
      toast.show('Kamu sedang offline. Periksa koneksi internet.', 'warning');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await guarded(() => markReturned(target.id));
      if (selected?.id === target.id) setSelected(updated);
      await refreshItems();
      notifyMessage('Barang dikonfirmasi kembali ke pemilik. Laporan selesai!', 'success');
    } catch (e) {
      if (e.status !== 401) {
        const errorMessage =
          e.message || 'Status laporan belum berhasil diperbarui. Silakan coba lagi.';
        setError(errorMessage);
        Alert.alert('Konfirmasi Gagal', errorMessage);
      }
    } finally {
      setBusy(false);
    }
  };

  const categoryCounts = useMemo(() => {
    const map = {};
    categories.forEach(c => {
      map[c] = 0;
    });
    items.forEach(item => {
      if (map[item.kategori] !== undefined) map[item.kategori] += 1;
      else map.Lainnya = (map.Lainnya || 0) + 1;
    });
    return map;
  }, [items]);

  const activeFilterCount = useMemo(
    () =>
      (category !== 'Semua' ? 1 : 0) +
      (statusFilter !== 'Semua' ? 1 : 0) +
      (mineOnly ? 1 : 0) +
      (sortOrder !== 'newest' ? 1 : 0),
    [category, statusFilter, mineOnly, sortOrder]
  );

  const resetAllFilters = useCallback(() => {
    setSearch('');
    setCategory('Semua');
    setStatusFilter('Semua');
    setTypeFilter('Semua');
    setMineOnly(false);
    setSortOrder('newest');
  }, []);

  // Sumber data terurut konsisten: laporan terbaru (ID terbesar) selalu di posisi paling atas.
  const newestFirstItems = useMemo(
    () => [...items].sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0)),
    [items]
  );

  const filtered = useMemo(() => {
    const text = search.trim().toLocaleLowerCase('id');
    const list = newestFirstItems.filter(item => {
      const match =
        !text ||
        [item.nama, item.kategori, item.lokasi, item.deskripsi, item.jenisLaporan, item.status].some(
          v => String(v || '').toLocaleLowerCase('id').includes(text)
        );
      const mineMatch = !mineOnly || Number(item.ownerId) === Number(authUser?.id);
      return (
        match &&
        mineMatch &&
        (category === 'Semua' || item.kategori === category) &&
        (typeFilter === 'Semua' || item.jenisLaporan === typeFilter) &&
        (statusFilter === 'Semua' || item.status === statusFilter)
      );
    });
    if (sortOrder === 'oldest') {
      return [...list].reverse();
    }
    return list;
  }, [newestFirstItems, search, mineOnly, authUser?.id, category, typeFilter, statusFilter, sortOrder]);

  // Di Beranda, Laporan Terbaru memakai urutan terbaru-di-atas yang sama persis dengan Jelajahi tab "Semua".
  const homeLatestSource = useMemo(() => {
    const text = search.trim().toLocaleLowerCase('id');
    if (!text) return newestFirstItems;
    return newestFirstItems.filter(item =>
      [item.nama, item.kategori, item.lokasi, item.deskripsi].some(v =>
        String(v || '').toLocaleLowerCase('id').includes(text)
      )
    );
  }, [newestFirstItems, search]);

  const allFollowUpItems = useMemo(
    () => items.filter(item => item.status !== 'Selesai Dikembalikan'),
    [items]
  );

  const followUpItems = useMemo(
    () =>
      followUpScope === 'mine'
        ? allFollowUpItems.filter(item => Number(item.ownerId) === Number(authUser?.id))
        : allFollowUpItems,
    [allFollowUpItems, followUpScope, authUser?.id]
  );

  const myActiveCount = useMemo(
    () => allFollowUpItems.filter(item => Number(item.ownerId) === Number(authUser?.id)).length,
    [allFollowUpItems, authUser?.id]
  );

  const potentialMatches = useMemo(
    () =>
      selected
        ? findPotentialMatches(selected, items, { viewerId: authUser?.id, threshold: 30, limit: 5 })
        : [],
    [selected, items, authUser?.id]
  );

  const claimableLostReports = useMemo(
    () =>
      items.filter(
        item =>
          item.jenisLaporan === 'Hilang' &&
          Number(item.ownerId) === Number(authUser?.id) &&
          item.status === 'Belum Ditemukan' &&
          !item.matchedReportId
      ),
    [items, authUser?.id]
  );

  const matchAlerts = useMemo(
    () =>
      claimableLostReports
        .flatMap(report =>
          findPotentialMatches(report, items, {
            viewerId: authUser?.id,
            threshold: 30,
            limit: 3,
          }).map(match => ({ lostReport: report, ...match }))
        )
        .slice(0, 5),
    [claimableLostReports, items, authUser?.id]
  );

  const pairedReport = useMemo(
    () =>
      selected?.matchedReportId
        ? items.find(item => Number(item.id) === Number(selected.matchedReportId)) || null
        : null,
    [selected?.matchedReportId, items]
  );

  const chooseCategory = useCallback(
    cat => {
      setCategory(cat);
      setStatusFilter('Semua');
      setTypeFilter('Semua');
      navigate('list');
    },
    [navigate]
  );

  const pendingConfirmCount = useMemo(
    () =>
      items.filter(
        item =>
          Number(item.ownerId) === Number(authUser?.id) &&
          item.jenisLaporan === 'Hilang' &&
          item.status === 'Menunggu Pengambilan'
      ).length,
    [items, authUser?.id]
  );

  const otherFoundCount = useMemo(
    () =>
      items.filter(
        item =>
          item.jenisLaporan === 'Ditemukan' &&
          Number(item.ownerId) !== Number(authUser?.id) &&
          item.status === 'Menunggu Pemilik'
      ).length,
    [items, authUser?.id]
  );

  const paginatedList = useMemo(
    () => paginateItems(filtered, visibleCount),
    [filtered, visibleCount]
  );

  useEffect(() => {
    setVisibleCount(DEFAULT_PAGE_SIZE);
    requestAnimationFrame(() => {
      listFlatListRef.current?.scrollToOffset?.({ offset: 0, animated: false });
    });
  }, [screen, search, category, typeFilter, statusFilter, mineOnly, sortOrder]);

  const handleLoadMore = useCallback(() => {
    setVisibleCount(prev => (prev < filtered.length ? prev + DEFAULT_PAGE_SIZE : prev));
  }, [filtered.length]);

  const renderListItem = useCallback(
    ({ item, index }) => (
      <ItemCard
        item={item}
        index={index}
        isMine={Number(item.ownerId) === Number(authUser?.id)}
        compact={compactMode}
        onPress={selectItem}
      />
    ),
    [compactMode, selectItem, authUser?.id]
  );

  const renderFollowUpItem = useCallback(
    ({ item }) => {
      const info = getFollowUpInfo(item, authUser?.id);
      const statusToken = theme.status[item.status] || theme.status['Belum Ditemukan'];
      const typeToken = theme.reportType[item.jenisLaporan] || theme.reportType.Hilang;
      return (
        <View style={styles.followUpCard}>
          <View style={styles.followUpCardTop}>
            <Text style={styles.followUpItemName} numberOfLines={1}>
              {item.nama}
            </Text>
            <View style={[styles.inlineBadge, { backgroundColor: typeToken.bg }]}>
              <Text style={[styles.inlineBadgeText, { color: typeToken.fg }]}>
                {typeToken.label}
              </Text>
            </View>
          </View>
          <View style={[styles.inlineBadge, { backgroundColor: statusToken.bg, marginTop: 6 }]}>
            <Text style={[styles.inlineBadgeText, { color: statusToken.fg }]}>{item.status}</Text>
          </View>
          <Text style={styles.followUpActionTitle}>{info.title}</Text>
          <Text style={styles.followUpDescription}>{info.description}</Text>
          <View style={styles.followUpMetaRow}>
            <Ionicons name="location-outline" size={14} color={theme.colors.textMuted} />
            <Text style={styles.followUpMeta} numberOfLines={1}>
              {item.lokasi} · {item.pelapor}
            </Text>
          </View>
          <UIButton
            title={busy && info.kind === 'confirm' ? 'Memproses...' : info.button}
            disabled={busy}
            loading={busy && info.kind === 'confirm'}
            secondary={info.kind !== 'confirm'}
            onPress={() => {
              if (info.kind === 'confirm') {
                Alert.alert(
                  'Barang sudah diterima?',
                  'Pastikan barang benar-benar sudah kembali ke tanganmu sebelum menyelesaikan laporan.',
                  [
                    { text: 'Belum', style: 'cancel' },
                    { text: 'Ya, sudah diterima', onPress: () => completeReturn(item) },
                  ]
                );
              } else {
                setSelected(item);
                navigate('detail');
              }
            }}
          />
        </View>
      );
    },
    [authUser?.id, busy, completeReturn, navigate]
  );

  const cover = useCallback(
    child => (
      <View
        style={[
          styles.pageContent,
          { maxWidth: wide ? 860 : 600, paddingHorizontal: wide ? 28 : 20 },
        ]}
      >
        {child}
      </View>
    ),
    [wide]
  );

  if (booting) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={primary} />
        <Text style={styles.muted}>Memulihkan sesi...</Text>
      </SafeAreaView>
    );
  }

  if (!authenticated) {
    const registering = screen === 'register';
    return (
      <SafeAreaView style={styles.page}>
        <StatusBar barStyle="dark-content" />
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.authScroll}
            keyboardShouldPersistTaps="handled"
          >
            <View style={[styles.authBox, { maxWidth: wide ? 500 : 440 }]}>
              <PressableScale
                onPress={() => {
                  setTestStatus('');
                  setShowSettings(true);
                }}
                style={styles.settingsBtn}
                accessibilityRole="button"
                accessibilityLabel="Pengaturan Alamat Server API"
              >
                <Ionicons name="settings-outline" size={20} color={primary} />
              </PressableScale>
              <View style={styles.logo}>
                <Ionicons name="cube" size={34} color={primary} />
              </View>
              <Text style={styles.appTitle}>TemuBarang</Text>
              <Text style={styles.authSubtitle}>
                {registering
                  ? 'Daftar akun kampus untuk mulai melapor dan membantu sesama'
                  : 'Temukan & laporkan barang hilang di kampus'}
              </Text>
              {!API_BASE_URL && (
                <StatusMessage
                  error
                  message="Server API belum diatur. Ketuk ikon pengaturan di kanan atas atau periksa file .env."
                />
              )}
              <StatusMessage message={error} error />
              <StatusMessage message={message} />
              {registering && (
                <Field
                  label="Nama lengkap"
                  required
                  value={authForm.name}
                  onChangeText={v => changeAuth('name', v)}
                  placeholder="Contoh: Budi Santoso"
                />
              )}
              <Field
                label="Email kampus"
                required
                value={authForm.email}
                onChangeText={v => changeAuth('email', v)}
                placeholder="nama@kampus.ac.id"
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <Field
                label="Password"
                required
                value={authForm.password}
                onChangeText={v => changeAuth('password', v)}
                placeholder="Minimal 8 karakter"
                secret
                autoCapitalize="none"
              />
              {registering && (
                <Field
                  label="Ulangi password"
                  required
                  value={authForm.confirm}
                  onChangeText={v => changeAuth('confirm', v)}
                  placeholder="Ketik ulang password"
                  secret
                  autoCapitalize="none"
                />
              )}
              <UIButton
                title={busy ? 'Memproses...' : registering ? 'Daftar Akun' : 'Masuk'}
                loading={busy}
                disabled={busy || !API_BASE_URL}
                onPress={registering ? doRegister : doLogin}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setError('');
                  setMessage('');
                  setScreen(registering ? 'login' : 'register');
                }}
                style={styles.switch}
              >
                <Text style={styles.link}>
                  {registering ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar sekarang'}
                </Text>
              </Pressable>
              <Text style={styles.authNote}>
                Gunakan akun demo pada README untuk pengujian praktikum.
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>

        <BottomSheet
          visible={showSettings}
          onClose={() => setShowSettings(false)}
          variant="center"
          maxWidth={wide ? 500 : 420}
          title="Pengaturan Server API"
          subtitle="Sesuaikan alamat server backend jika perangkat berpindah jaringan Wi-Fi."
          footer={
            <>
              <UIButton
                title={testingConnection ? 'Menguji...' : 'Tes Koneksi'}
                secondary
                loading={testingConnection}
                disabled={testingConnection}
                onPress={handleTestConnection}
                style={{ flex: 1, marginVertical: 0 }}
              />
              <UIButton
                title="Simpan"
                onPress={handleSaveApiUrl}
                style={{ flex: 1, marginVertical: 0 }}
              />
            </>
          }
        >
          <TextInput
            value={customApiUrl}
            onChangeText={setCustomApiUrl}
            placeholder="http://192.168.1.10:4000"
            placeholderTextColor={theme.colors.textSubtle}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.modalInput}
          />
          {IS_DEV && (
            <PressableScale
              onPress={() => setCustomApiUrl('http://192.168.31.52:4000')}
              style={styles.quickIpBtn}
            >
              <Ionicons name="flash-outline" size={15} color={primary} />
              <Text style={styles.quickIpText}>Gunakan IP dev lokal (192.168.31.52:4000)</Text>
            </PressableScale>
          )}
          {!!testStatus && (
            <Text
              style={[
                styles.testStatusText,
                testStatus.startsWith('OK:') ? styles.testSuccess : styles.testFail,
              ]}
            >
              {testStatus}
            </Text>
          )}
        </BottomSheet>
      </SafeAreaView>
    );
  }

  const activeTab = ['home', 'list', 'report', 'map'].includes(screen)
    ? screen
    : ['more', 'followup', 'sensor', 'profile', 'settings'].includes(screen)
    ? 'more'
    : 'list';

  const subScreensWithBack = ['detail', 'status', 'verify', 'followup', 'sensor', 'profile', 'settings'];
  const showBackInHeader = subScreensWithBack.includes(screen);
  const headerTitle =
    screen === 'report' && editingReportId
      ? 'Edit Laporan'
      : SCREEN_TITLES[screen] || 'TemuBarang';

  // Penentuan CTA utama sticky di layar Detail
  const isSelectedOwner = selected && Number(selected.ownerId) === Number(authUser?.id);
  const canConfirmReturn =
    selected?.verificationStatus === 'Terverifikasi' &&
    selected?.status === 'Menunggu Pengambilan' &&
    ((isSelectedOwner && selected?.jenisLaporan === 'Hilang') ||
      (selected?.jenisLaporan === 'Ditemukan' && !selected?.matchedReportId && !isSelectedOwner));
  const canClaimFound =
    selected &&
    selected.jenisLaporan === 'Ditemukan' &&
    !selected.matchedReportId &&
    selected.status === 'Menunggu Pemilik' &&
    !isSelectedOwner;
  const canReportFoundForLost =
    selected &&
    selected.jenisLaporan === 'Hilang' &&
    !selected.matchedReportId &&
    selected.status === 'Belum Ditemukan' &&
    !isSelectedOwner;
  const isPairedViewer =
    selected &&
    (Boolean(selected.matchedReportId) || selected.status === 'Menunggu Pengambilan' || selected.status === 'Selesai Dikembalikan') &&
    (isSelectedOwner ||
      (pairedReport && Number(pairedReport.ownerId) === Number(authUser?.id)) ||
      selected.status === 'Menunggu Pengambilan' ||
      selected.status === 'Selesai Dikembalikan');
  const hasDetailStickyCta =
    canConfirmReturn || canClaimFound || canReportFoundForLost;

  return (
    <Profiler id="AppMainContent" onRender={onProfilerRender}>
      <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
        <StatusBar barStyle="dark-content" />
        <Header
          compact={screen !== 'home'}
          title={headerTitle}
          onBack={showBackInHeader ? handleBack : null}
          onPressProfile={() => requestNavigate('profile')}
          hideProfileButton={screen === 'more' || screen === 'profile'}
        />
        {!isOnline && (
          <View
            style={styles.offlineBanner}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <Ionicons name="cloud-offline-outline" size={16} color={theme.colors.warning} />
            <Text style={styles.offlineBannerText}>
              Kamu sedang offline. Data mungkin belum terbaru.
            </Text>
          </View>
        )}

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScreenTransition screenKey={screen}>
            {screen === 'map' ? (
              <View style={[styles.flex, { alignItems: 'center' }]}>
                <View
                  style={{
                    flex: 1,
                    width: '100%',
                    maxWidth: wide ? 860 : 600,
                    paddingHorizontal: wide ? 28 : 20,
                    paddingTop: 14,
                  }}
                >
                  <LocationScreen
                    items={items}
                    focusItem={selected}
                    userId={authUser?.id}
                    onSelectItem={selectItem}
                  />
                </View>
              </View>
            ) : screen === 'followup' ? (
              <View style={styles.flex}>
                {cover(
                  <>
                    <Text style={styles.muted}>
                      Pantau pencocokan barang, klaim ciri rahasia, hingga konfirmasi serah terima.
                    </Text>
                    <View style={styles.followUpSummary}>
                      <View style={styles.followUpSummaryCell}>
                        <Text style={styles.followUpCount}>{myActiveCount}</Text>
                        <Text style={styles.followUpSummaryLabel}>Milik saya</Text>
                      </View>
                      <View style={styles.summaryDivider} />
                      <View style={styles.followUpSummaryCell}>
                        <Text style={styles.followUpCount}>{pendingConfirmCount}</Text>
                        <Text style={styles.followUpSummaryLabel}>Perlu konfirmasi</Text>
                      </View>
                      <View style={styles.summaryDivider} />
                      <View style={styles.followUpSummaryCell}>
                        <Text style={styles.followUpCount}>{otherFoundCount}</Text>
                        <Text style={styles.followUpSummaryLabel}>Temuan kampus</Text>
                      </View>
                    </View>

                    <SegmentedControl
                      value={followUpScope}
                      onChange={setFollowUpScope}
                      options={[
                        { value: 'mine', label: `Milik saya (${myActiveCount})` },
                        { value: 'all', label: `Semua (${allFollowUpItems.length})` },
                      ]}
                    />

                    {matchAlerts.length > 0 && (
                      <View style={styles.matchPanel}>
                        <View style={styles.matchPanelHeader}>
                          <Ionicons name="sparkles" size={16} color={primary} />
                          <Text style={styles.matchPanelTitle}>Mungkin cocok dengan laporanmu</Text>
                        </View>
                        {matchAlerts.map(match => (
                          <View
                            key={`${match.lostReport.id}-${match.item.id}`}
                            style={styles.matchRow}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.matchItemName}>{match.item.nama}</Text>
                              <Text style={styles.matchItemMeta}>
                                Mirip dengan: {match.lostReport.nama}
                              </Text>
                              <View style={styles.scoreBadge}>
                                <Text style={styles.scoreBadgeText}>{match.score}% mirip</Text>
                              </View>
                            </View>
                            <UIButton
                              title="Periksa"
                              secondary
                              onPress={() => selectItem(match.item)}
                              style={styles.matchAction}
                            />
                          </View>
                        ))}
                      </View>
                    )}
                  </>
                )}

                {(loadingItems || !itemsLoadedOnce) && items.length === 0 && !itemsError ? (
                  cover(<LoadingStateView message="Memuat tindak lanjut..." />)
                ) : itemsError ? (
                  cover(
                    <ErrorStateView
                      error={itemsErrorObj}
                      isOffline={!isOnline}
                      onRetry={handleRetry}
                      retrying={loadingItems}
                    />
                  )
                ) : followUpItems.length === 0 ? (
                  cover(
                    <EmptyStateView
                      icon="checkmark-done-circle-outline"
                      title={
                        followUpScope === 'mine'
                          ? 'Belum ada laporan aktif milikmu'
                          : 'Semua laporan selesai'
                      }
                      message={
                        followUpScope === 'mine'
                          ? 'Laporan yang kamu buat dan masih berjalan akan muncul di sini.'
                          : 'Belum ada laporan aktif yang perlu ditindaklanjuti saat ini.'
                      }
                      actionLabel={
                        followUpScope === 'mine' && allFollowUpItems.length > 0
                          ? 'Lihat semua laporan kampus'
                          : 'Buat laporan'
                      }
                      onAction={() =>
                        followUpScope === 'mine' && allFollowUpItems.length > 0
                          ? setFollowUpScope('all')
                          : startReport('Hilang')
                      }
                    />
                  )
                ) : (
                  <FlatList
                    style={styles.flex}
                    data={followUpItems}
                    keyExtractor={itemKeyExtractor}
                    contentContainerStyle={[
                      styles.listContent,
                      { maxWidth: wide ? 860 : 600, paddingHorizontal: wide ? 28 : 20 },
                    ]}
                    refreshing={loadingItems}
                    onRefresh={handleRetry}
                    renderItem={renderFollowUpItem}
                    initialNumToRender={8}
                    maxToRenderPerBatch={6}
                    windowSize={7}
                    removeClippedSubviews={false}
                  />
                )}
              </View>
            ) : screen === 'list' ? (
              <View style={styles.flex}>
                <View
                  style={[
                    styles.listHeaderWrap,
                    { maxWidth: wide ? 860 : 600, paddingHorizontal: wide ? 28 : 20 },
                  ]}
                >
                  <SearchBar value={search} onChangeText={setSearch} style={{ marginTop: 2, marginBottom: 10 }} />
                  <SegmentedControl
                    value={typeFilter}
                    onChange={setTypeFilter}
                    options={[
                      { value: 'Semua', label: 'Semua' },
                      { value: 'Hilang', label: 'Hilang' },
                      { value: 'Ditemukan', label: 'Ditemukan' },
                    ]}
                  />

                  <View style={styles.filterToolbar}>
                    <View style={styles.filterLeftRow}>
                      <Choice
                        label="Laporan saya"
                        icon="person-outline"
                        selected={mineOnly}
                        onPress={() => setMineOnly(v => !v)}
                      />
                      <PressableScale
                        onPress={() => setShowFilterSheet(true)}
                        accessibilityRole="button"
                        accessibilityLabel="Buka filter dan urutan"
                        style={[
                          styles.filterBtn,
                          activeFilterCount > 0 && styles.filterBtnActive,
                        ]}
                      >
                        <Ionicons
                          name="options-outline"
                          size={16}
                          color={activeFilterCount > 0 ? theme.colors.primaryDark : theme.colors.text}
                        />
                        <Text
                          style={[
                            styles.filterBtnText,
                            activeFilterCount > 0 && styles.filterBtnTextActive,
                          ]}
                        >
                          Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                        </Text>
                      </PressableScale>
                    </View>

                    <View style={styles.countRefreshRow}>
                      <Text style={styles.countLabel}>
                        {loadingItems ? 'Memuat...' : `${filtered.length} laporan`}
                      </Text>
                      <PressableScale
                        onPress={handleRetry}
                        disabled={loadingItems}
                        accessibilityRole="button"
                        accessibilityLabel="Muat ulang daftar laporan"
                        style={styles.iconRefreshBtn}
                      >
                        {loadingItems ? (
                          <ActivityIndicator size="small" color={primary} />
                        ) : (
                          <Ionicons name="refresh" size={18} color={primary} />
                        )}
                      </PressableScale>
                    </View>
                  </View>

                  {(category !== 'Semua' || statusFilter !== 'Semua' || sortOrder !== 'newest') && (
                    <View style={styles.activeFilterBar}>
                      <Text style={styles.activeFilterText} numberOfLines={1}>
                        {[
                          category !== 'Semua' ? category : null,
                          statusFilter !== 'Semua' ? statusFilter : null,
                          sortOrder === 'oldest' ? 'Terlama' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                      <Pressable onPress={resetAllFilters} hitSlop={8}>
                        <Text style={styles.resetInlineText}>Reset</Text>
                      </Pressable>
                    </View>
                  )}
                </View>

                {(loadingItems || !itemsLoadedOnce) && items.length === 0 && !itemsError ? (
                  cover(<LoadingStateView message="Memuat daftar laporan..." skeletonCount={4} />)
                ) : itemsError ? (
                  cover(
                    <ErrorStateView
                      error={itemsErrorObj}
                      isOffline={!isOnline}
                      onRetry={handleRetry}
                      retrying={loadingItems}
                    />
                  )
                ) : filtered.length === 0 ? (
                  cover(
                    search.trim() ||
                      category !== 'Semua' ||
                      typeFilter !== 'Semua' ||
                      statusFilter !== 'Semua' ||
                      mineOnly ? (
                      <EmptyStateView
                        icon="search-outline"
                        title="Tidak ada yang cocok"
                        message="Coba kata kunci lain atau atur ulang filter pencarianmu."
                        actionLabel="Reset filter"
                        onAction={resetAllFilters}
                      />
                    ) : (
                      <EmptyStateView
                        icon="document-text-outline"
                        title="Belum ada laporan"
                        message="Laporan barang hilang dan temuan akan muncul di sini."
                        actionLabel="Buat laporan"
                        onAction={() => startReport('Hilang')}
                      />
                    )
                  )
                ) : (
                  <FlatList
                    ref={listFlatListRef}
                    style={styles.flex}
                    data={paginatedList.visibleItems}
                    keyExtractor={itemKeyExtractor}
                    renderItem={renderListItem}
                    contentContainerStyle={[
                      styles.listContent,
                      { maxWidth: wide ? 860 : 600, paddingHorizontal: wide ? 28 : 20 },
                    ]}
                    refreshing={loadingItems}
                    onRefresh={handleRetry}
                    onEndReached={handleLoadMore}
                    onEndReachedThreshold={0.4}
                    initialNumToRender={10}
                    maxToRenderPerBatch={8}
                    windowSize={7}
                    removeClippedSubviews={false}
                    ListFooterComponent={
                      <Text style={styles.listFooterText}>
                        {paginatedList.hasMore
                          ? `Menampilkan ${paginatedList.visibleItems.length} dari ${paginatedList.totalCount} laporan · gulir untuk memuat lagi`
                          : `${paginatedList.totalCount} laporan ditampilkan`}
                      </Text>
                    }
                  />
                )}
              </View>
            ) : (
              <View style={styles.flex}>
                <ScrollView
                  ref={mainScrollRef}
                  style={styles.flex}
                  keyboardShouldPersistTaps="handled"
                  refreshControl={
                    screen === 'home' ? (
                      <RefreshControl
                        refreshing={loadingItems}
                        onRefresh={handleRetry}
                        colors={[primary]}
                        tintColor={primary}
                      />
                    ) : undefined
                  }
                  contentContainerStyle={{
                    paddingBottom: screen === 'detail' && hasDetailStickyCta ? 104 : 32,
                  }}
                >
                  {cover(
                    <>
                      {screen === 'home' && (
                        <>
                          <SearchBar
                            value={search}
                            onChangeText={setSearch}
                            onSubmitEditing={() => navigate('list')}
                          />
                          {Boolean(search.trim()) && (
                            <PressableScale
                              onPress={() => navigate('list')}
                              accessibilityRole="button"
                              style={styles.searchJumpBar}
                            >
                              <Ionicons name="search" size={16} color={primary} />
                              <Text style={styles.searchJumpText} numberOfLines={1}>
                                Lihat semua hasil untuk "{search.trim()}" ({homeLatestSource.length})
                              </Text>
                              <Ionicons name="arrow-forward" size={16} color={primary} />
                            </PressableScale>
                          )}

                          <ActionMenu onLost={handleLostAction} onFound={handleFoundAction} />

                          {matchAlerts.length > 0 && (
                            <PressableScale
                              onPress={() => navigate('followup')}
                              accessibilityRole="button"
                              style={styles.matchAlertBanner}
                            >
                              <View style={styles.matchAlertIcon}>
                                <Ionicons name="sparkles" size={20} color={theme.colors.accent} />
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.matchAlertTitle}>
                                  {matchAlerts.length} barang temuan mungkin cocok!
                                </Text>
                                <Text style={styles.matchAlertDesc}>
                                  Ketuk untuk memeriksa kecocokan dengan laporan kehilanganmu.
                                </Text>
                              </View>
                              <Ionicons name="chevron-forward" size={18} color={primary} />
                            </PressableScale>
                          )}

                          <PressableScale
                            onPress={() => navigate('sensor')}
                            accessibilityRole="button"
                            accessibilityLabel="Pengaman Meja"
                            style={styles.guardBanner}
                          >
                            <View style={styles.guardIconWrap}>
                              <Ionicons name="shield-checkmark-outline" size={22} color={primary} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.guardBannerTitle}>Pengaman Meja</Text>
                              <Text style={styles.guardBannerDesc}>
                                Alarm getar saat barangmu digeser di perpustakaan atau kantin
                              </Text>
                            </View>
                            <Ionicons name="chevron-forward" size={18} color={theme.colors.textSubtle} />
                          </PressableScale>

                          <CategoryList onSelect={chooseCategory} counts={categoryCounts} />

                          {itemsError && items.length === 0 ? (
                            <ErrorStateView
                              error={itemsErrorObj}
                              isOffline={!isOnline}
                              onRetry={handleRetry}
                              retrying={loadingItems}
                            />
                          ) : (
                          <LatestItems
                            items={homeLatestSource}
                            loading={(loadingItems || !itemsLoadedOnce) && items.length === 0}
                            currentUserId={authUser?.id}
                            onOpen={selectItem}
                            onViewAll={() => navigate('list')}
                            onCreateReport={() => startReport('Hilang')}
                          />
                          )}
                        </>
                      )}

                      {screen === 'report' && (
                        <>
                          {assistedLostItem && form.jenisLaporan === 'Ditemukan' ? (
                            <View style={styles.assistedBanner}>
                              <Ionicons name="hand-left" size={19} color={theme.colors.found} />
                              <View style={{ flex: 1 }}>
                                <Text style={styles.assistedTitle}>
                                  Bantu kembalikan: {assistedLostItem.nama}
                                </Text>
                                <Text style={styles.assistedDesc}>
                                  Isi lokasi dan ciri barang yang kamu temukan. Setelah terkirim, sistem otomatis memberi tahu pelapor barang hilang tersebut.
                                </Text>
                              </View>
                            </View>
                          ) : (
                            <Text style={styles.muted}>
                              Isi detail barang dengan jelas agar lebih cepat dikenali dan kembali ke pemiliknya.
                            </Text>
                          )}

                          {!editingReportId && (
                            <View style={{ marginBottom: 14 }}>
                              <Text style={styles.label}>Jenis laporan</Text>
                              <SegmentedControl
                                value={form.jenisLaporan}
                                onChange={v => changeReport('jenisLaporan', v)}
                                options={[
                                  { value: 'Hilang', label: 'Saya kehilangan' },
                                  { value: 'Ditemukan', label: 'Saya menemukan' },
                                ]}
                              />
                            </View>
                          )}

                          <StatusMessage message={error} error />

                          <Field
                            label="Nama barang"
                            required
                            maxLength={60}
                            value={form.nama}
                            onChangeText={v => changeReport('nama', v)}
                            placeholder="Contoh: Dompet kulit cokelat"
                            errorText={fieldErrors.nama}
                          />

                          <View style={styles.field}>
                            <Text style={styles.label}>Kategori</Text>
                            <View style={styles.wrap}>
                              {categories.map(cat => (
                                <Choice
                                  key={cat}
                                  label={cat}
                                  selected={form.kategori === cat}
                                  onPress={() => changeReport('kategori', cat)}
                                />
                              ))}
                            </View>
                          </View>

                          <Field
                            label={
                              form.jenisLaporan === 'Hilang'
                                ? 'Terakhir terlihat di'
                                : 'Ditemukan di'
                            }
                            required
                            value={form.lokasi}
                            onChangeText={v => changeReport('lokasi', v)}
                            placeholder="Contoh: Perpustakaan lt. 2, Kantin Gedung A"
                            errorText={fieldErrors.lokasi}
                            helperText="Gunakan nama area umum kampus dan hindari alamat rumah pribadi."
                          />

                          <View style={styles.photoPickerRow}>
                            <View style={{ flex: 1 }}>
                              <UIButton
                                title={locationBusy ? 'Mengambil...' : 'Pakai lokasi saya'}
                                secondary
                                icon="navigate-outline"
                                loading={locationBusy}
                                onPress={captureReportLocation}
                                disabled={locationBusy || busy}
                                style={{ marginVertical: 0 }}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <UIButton
                                title="Pilih di peta"
                                secondary
                                icon="map-outline"
                                onPress={() => setShowLocationPicker(true)}
                                disabled={busy || locationBusy}
                                style={{ marginVertical: 0 }}
                              />
                            </View>
                          </View>

                          {form.latitude !== null && form.longitude !== null && (
                            <View style={styles.locationCaptureBox}>
                              <View style={styles.locationCaptureHeader}>
                                <View style={styles.locationBadgeRow}>
                                  <Ionicons name="checkmark-circle" size={18} color={primary} />
                                  <Text style={styles.locationCaptureTitle}>
                                    Lokasi ditandai
                                    {Number.isFinite(form.accuracy)
                                      ? ` · ±${Math.round(form.accuracy)} m (${
                                          form.accuracy <= 30
                                            ? 'Sangat baik'
                                            : form.accuracy <= 100
                                            ? 'Cukup'
                                            : 'Perlu dicek'
                                        })`
                                      : ''}
                                  </Text>
                                </View>
                                <View style={{ flexDirection: 'row', gap: 12 }}>
                                  <Pressable
                                    onPress={() => setShowLocationPicker(true)}
                                    accessibilityRole="button"
                                    hitSlop={8}
                                  >
                                    <Text style={styles.locationActionLink}>Ubah</Text>
                                  </Pressable>
                                  <Pressable
                                    onPress={() =>
                                      setForm(prev => ({
                                        ...prev,
                                        latitude: null,
                                        longitude: null,
                                        accuracy: null,
                                        alamat: '',
                                      }))
                                    }
                                    accessibilityRole="button"
                                    accessibilityLabel="Hapus titik koordinat"
                                    hitSlop={8}
                                  >
                                    <Text style={styles.locationDeleteLink}>Hapus</Text>
                                  </Pressable>
                                </View>
                              </View>
                              {form.alamat ? (
                                <Text style={styles.locationCaptureText}>{form.alamat}</Text>
                              ) : null}
                              <Text style={styles.locationCoordMeta}>
                                {Number(form.latitude).toFixed(5)}, {Number(form.longitude).toFixed(5)}
                              </Text>
                            </View>
                          )}

                          <Field
                            label="Ciri-ciri barang"
                            required
                            multiline
                            countHint="disarankan ≥ 10"
                            value={form.deskripsi}
                            onChangeText={v => changeReport('deskripsi', v)}
                            placeholder="Warna, merek, ukuran, stiker, atau tanda pengenal umum..."
                            errorText={fieldErrors.deskripsi}
                          />

                          <View style={styles.field}>
                            <Text style={styles.label}>Foto barang (opsional)</Text>
                            {!selectedImage && !form.image ? (
                              <View style={styles.photoPickerRow}>
                                <PressableScale
                                  onPress={pickFromGallery}
                                  accessibilityRole="button"
                                  accessibilityLabel="Pilih foto barang dari galeri"
                                  style={styles.pickerBtn}
                                >
                                  <Ionicons name="images-outline" size={20} color={primary} />
                                  <Text style={styles.pickerBtnText}>Dari galeri</Text>
                                </PressableScale>
                                <PressableScale
                                  onPress={takePhoto}
                                  accessibilityRole="button"
                                  accessibilityLabel="Ambil foto barang dengan kamera"
                                  style={styles.pickerBtn}
                                >
                                  <Ionicons name="camera-outline" size={20} color={primary} />
                                  <Text style={styles.pickerBtnText}>Ambil foto</Text>
                                </PressableScale>
                              </View>
                            ) : (
                              <View style={styles.previewContainer}>
                                <ExpoImage
                                  source={{ uri: selectedImage || resolveImageUrl(form.image) }}
                                  style={styles.previewImage}
                                  contentFit="cover"
                                  cachePolicy="memory-disk"
                                  transition={120}
                                  accessibilityLabel="Pratinjau foto barang"
                                />
                                <View style={styles.previewActions}>
                                  <PressableScale
                                    onPress={changePhotoChoice}
                                    accessibilityRole="button"
                                    style={[styles.previewBtn, styles.previewBtnChange]}
                                  >
                                    <Ionicons name="camera-reverse-outline" size={16} color={primary} />
                                    <Text style={styles.previewBtnChangeText}>Ganti foto</Text>
                                  </PressableScale>
                                  <PressableScale
                                    onPress={() => {
                                      setSelectedImage(null);
                                      setSelectedImageBase64(null);
                                      setForm(previous => ({ ...previous, image: '' }));
                                    }}
                                    accessibilityRole="button"
                                    style={[styles.previewBtn, styles.previewBtnDelete]}
                                  >
                                    <Ionicons name="trash-outline" size={16} color={theme.colors.danger} />
                                    <Text style={styles.previewBtnDeleteText}>Hapus</Text>
                                  </PressableScale>
                                </View>
                              </View>
                            )}
                          </View>

                          {!editingReportId && form.jenisLaporan === 'Hilang' && (
                            <Field
                              label="Ciri rahasia untuk verifikasi"
                              required
                              secret
                              value={form.verificationSecret}
                              onChangeText={v => changeReport('verificationSecret', v)}
                              placeholder="Gunakan 1–2 kata singkat (contoh: doraemon / 4821)"
                              errorText={fieldErrors.verificationSecret}
                              helperText="Tulis 1–2 kata atau angka unik yang mudah kamu ingat (min. 4 karakter). Disimpan terenkripsi sebagai PIN klaim."
                            />
                          )}

                          {form.jenisLaporan === 'Ditemukan' && (
                            <View style={styles.infoCallout}>
                              <Ionicons name="shield-checkmark-outline" size={18} color={theme.colors.found} />
                              <Text style={styles.infoCalloutText}>
                                Laporan temuan tidak memerlukan ciri rahasia. Pemilik asli akan memverifikasi ciri rahasia atau mengirim bukti kepemilikan kepadamu.
                              </Text>
                            </View>
                          )}

                          {editingReportId && form.jenisLaporan === 'Hilang' && (
                            <Field
                              label="Ganti ciri rahasia (opsional)"
                              secret
                              value={form.verificationSecret}
                              onChangeText={v => changeReport('verificationSecret', v)}
                              placeholder="Ketik kata singkat baru, atau kosongkan"
                              errorText={fieldErrors.verificationSecret}
                              helperText="Isi jika kamu lupa ciri rahasia sebelumnya dan ingin menggantinya dengan yang baru."
                            />
                          )}

                          <Field
                            label="Kontak koordinasi / titik penitipan (opsional)"
                            maxLength={140}
                            value={form.kontak || ''}
                            onChangeText={v => changeReport('kontak', v)}
                            placeholder="Contoh: WA 0812xxxx atau Titip di Pos Satpam Gedung A"
                            helperText="Aman & privat: tidak pernah ditampilkan ke publik, hanya dibuka kepada pasanganmu setelah klaim terverifikasi."
                          />

                          <UIButton
                            title={
                              busy
                                ? message || 'Mengirim...'
                                : editingReportId
                                ? 'Simpan perubahan'
                                : 'Kirim laporan'
                            }
                            icon="paper-plane-outline"
                            onPress={submitReport}
                            disabled={busy}
                            loading={busy}
                          />
                        </>
                      )}

                      {screen === 'detail' && selected && (
                        <>
                          {/* Hero Foto / Placeholder & Badge Utama */}
                          <View style={styles.detailHeroCard}>
                            {Boolean(selected.image) ? (
                              <ExpoImage
                                source={{ uri: resolveImageUrl(selected.image) }}
                                style={styles.detailImage}
                                contentFit="cover"
                                cachePolicy="memory-disk"
                                transition={120}
                                accessibilityLabel={`Foto ${selected.nama}`}
                              />
                            ) : (
                              <View
                                style={[
                                  styles.detailPlaceholderHero,
                                  {
                                    backgroundColor:
                                      (theme.reportType[selected.jenisLaporan] || theme.reportType.Hilang).bg,
                                  },
                                ]}
                              >
                                <Ionicons
                                  name={
                                    (theme.reportType[selected.jenisLaporan] || theme.reportType.Hilang).icon
                                  }
                                  size={40}
                                  color={
                                    (theme.reportType[selected.jenisLaporan] || theme.reportType.Hilang).fg
                                  }
                                />
                              </View>
                            )}

                            <View style={styles.detailHeroBody}>
                              <View style={styles.detailBadgeRow}>
                                <View
                                  style={[
                                    styles.inlineBadge,
                                    {
                                      backgroundColor:
                                        (theme.reportType[selected.jenisLaporan] || theme.reportType.Hilang).bg,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.inlineBadgeText,
                                      {
                                        color:
                                          (theme.reportType[selected.jenisLaporan] || theme.reportType.Hilang).fg,
                                      },
                                    ]}
                                  >
                                    Barang {selected.jenisLaporan}
                                  </Text>
                                </View>
                                <View
                                  style={[
                                    styles.inlineBadge,
                                    {
                                      backgroundColor:
                                        (theme.status[selected.status] || theme.status['Belum Ditemukan']).bg,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.inlineBadgeText,
                                      {
                                        color:
                                          (theme.status[selected.status] || theme.status['Belum Ditemukan']).fg,
                                      },
                                    ]}
                                  >
                                    {selected.status}
                                  </Text>
                                </View>
                              </View>

                              <Text style={styles.detailHeroTitle}>{selected.nama}</Text>
                              <Text style={styles.detailHeroSub}>
                                {selected.kategori} · {formatRelativeDate(selected.tanggal)} ({selected.tanggal})
                              </Text>
                            </View>
                          </View>

                          <StatusMessage message={error} error />

                          {/* Kartu Informasi Utama */}
                          <View style={styles.detailSectionCard}>
                            <View style={styles.detailInfoBlock}>
                              <Text style={styles.detailSectionLabel}>Ciri-ciri barang</Text>
                              <Text style={styles.detailBodyCopy}>{selected.deskripsi}</Text>
                            </View>

                            <View style={styles.detailDivider} />

                            {[
                              ['Lokasi', selected.lokasi],
                              ...(selected.alamat ? [['Alamat peta', selected.alamat]] : []),
                              ...(selected.latitude !== null &&
                              selected.latitude !== undefined &&
                              selected.longitude !== null &&
                              selected.longitude !== undefined
                                ? [
                                    [
                                      selected.locationPrecision === 'approximate'
                                        ? 'Koordinat (perkiraan)'
                                        : 'Koordinat GPS',
                                      `${Number(selected.latitude).toFixed(6)}, ${Number(
                                        selected.longitude
                                      ).toFixed(6)}`,
                                    ],
                                    ...(selected.locationPrecision === 'approximate'
                                      ? []
                                      : [
                                          [
                                            'Akurasi GPS',
                                            Number.isFinite(selected.accuracy)
                                              ? `±${Math.round(selected.accuracy)} meter`
                                              : 'Tidak tersedia',
                                          ],
                                        ]),
                                  ]
                                : []),
                              ['Pelapor', selected.pelapor],
                              ['Verifikasi', selected.verificationStatus],
                            ].map(([key, value]) => (
                              <View key={key} style={styles.detailRow}>
                                <Text style={styles.detailLabel}>{key}</Text>
                                <Text style={styles.detailValue}>{value}</Text>
                              </View>
                            ))}

                            <View style={styles.detailQuickActions}>
                              <UIButton
                                title="Lacak status"
                                secondary
                                icon="git-commit-outline"
                                onPress={() => navigate('status')}
                                style={{ flex: 1, marginVertical: 0 }}
                              />
                              {selected.latitude !== null &&
                              selected.latitude !== undefined &&
                              selected.longitude !== null &&
                              selected.longitude !== undefined ? (
                                <UIButton
                                  title="Lihat di peta"
                                  secondary
                                  icon="map-outline"
                                  onPress={() => navigate('map')}
                                  style={{ flex: 1, marginVertical: 0 }}
                                />
                              ) : null}
                            </View>
                          </View>

                          {(selected.matchedReportId || selected.status === 'Menunggu Pengambilan' || selected.status === 'Selesai Dikembalikan') && (
                            <>
                              {selected.matchedReportId && (
                                <View style={styles.matchNotice}>
                                  <View style={styles.matchPanelHeader}>
                                    <Ionicons name="link" size={18} color={theme.colors.success} />
                                    <Text style={styles.matchNoticeTitle}>Laporan sudah terpasang</Text>
                                  </View>
                                  <Text style={styles.matchNoticeText}>
                                    Terhubung dengan laporan #{selected.matchedReportId}. Status kedua laporan diperbarui bersama saat pengembalian dikonfirmasi.
                                  </Text>
                                  {pairedReport && (
                                    <Text style={[styles.matchNoticeText, { fontWeight: '700' }]}>
                                      Pasangan: {pairedReport.nama} ({pairedReport.jenisLaporan})
                                    </Text>
                                  )}
                                </View>
                              )}

                              {isPairedViewer && (
                                <CoordinationPanel
                                  barangId={selected.id}
                                  itemName={selected.nama}
                                  currentUserId={authUser?.id}
                                  isCompleted={selected.status === 'Selesai Dikembalikan'}
                                />
                              )}
                            </>
                          )}

                          {/* PENGAJUAN BUKTI MANUAL: Tampil bagi Penemu (untuk Setujui/Tolak) & Pengklaim (untuk cek status) */}
                          {!selected.matchedReportId &&
                            selected.jenisLaporan === 'Ditemukan' &&
                            manualClaims.length > 0 && (
                              <View style={styles.manualClaimPanel}>
                                <View style={styles.matchPanelHeader}>
                                  <Ionicons
                                    name="document-lock-outline"
                                    size={18}
                                    color={primary}
                                  />
                                  <Text style={styles.matchPanelTitle}>
                                    {isSelectedOwner
                                      ? 'Pengajuan Bukti Kepemilikan Masuk'
                                      : 'Status Pengajuan Buktimu'}
                                  </Text>
                                </View>
                                <Text style={styles.matchPanelHint}>
                                  {isSelectedOwner
                                    ? 'Periksa apakah bukti ciri yang ditulis pengklaim cocok dengan barang yang kamu pegang.'
                                    : 'Bukti manualmu dikirim ke penemu untuk dicocokkan langsung.'}
                                </Text>
                                {manualClaims.map(claim => {
                                  const isPending = claim.status === 'Menunggu Persetujuan';
                                  const isBusyThis = respondingClaimId === claim.id;
                                  return (
                                    <View key={claim.id} style={styles.manualClaimCard}>
                                      <View style={styles.manualClaimTop}>
                                        <Text style={styles.matchItemName}>
                                          {isSelectedOwner
                                            ? `${claim.claimantName} · ${claim.lostReportName}`
                                            : claim.lostReportName}
                                        </Text>
                                        <View
                                          style={[
                                            styles.inlineBadge,
                                            {
                                              backgroundColor:
                                                claim.status === 'Disetujui'
                                                  ? theme.colors.successSoft
                                                  : claim.status === 'Ditolak'
                                                  ? theme.colors.dangerSoft
                                                  : theme.colors.warningSoft,
                                            },
                                          ]}
                                        >
                                          <Text
                                            style={[
                                              styles.inlineBadgeText,
                                              {
                                                color:
                                                  claim.status === 'Disetujui'
                                                    ? theme.colors.success
                                                    : claim.status === 'Ditolak'
                                                    ? theme.colors.danger
                                                    : theme.colors.warning,
                                              },
                                            ]}
                                          >
                                            {claim.status}
                                          </Text>
                                        </View>
                                      </View>
                                      <Text style={styles.manualProofBody}>
                                        "{claim.proofMessage}"
                                      </Text>
                                      {Boolean(claim.reviewerNote) && (
                                        <Text style={styles.matchReasons}>
                                          Catatan penemu: {claim.reviewerNote}
                                        </Text>
                                      )}
                                      {isSelectedOwner && isPending && (
                                        <View style={[styles.ownerActionRow, { marginTop: 10 }]}>
                                          <UIButton
                                            title={isBusyThis ? '...' : 'Tolak'}
                                            dangerOutline
                                            disabled={Boolean(respondingClaimId)}
                                            onPress={() =>
                                              Alert.alert(
                                                'Tolak klaim ini?',
                                                'Pengklaim akan diberi tahu bahwa bukti belum sesuai.',
                                                [
                                                  { text: 'Batal', style: 'cancel' },
                                                  {
                                                    text: 'Tolak',
                                                    style: 'destructive',
                                                    onPress: () =>
                                                      handleRespondManualClaim(claim, 'reject'),
                                                  },
                                                ]
                                              )
                                            }
                                            style={{ flex: 1, marginVertical: 0 }}
                                          />
                                          <UIButton
                                            title={isBusyThis ? 'Memproses...' : 'Setujui Klaim'}
                                            icon="checkmark-circle-outline"
                                            loading={isBusyThis}
                                            disabled={Boolean(respondingClaimId)}
                                            onPress={() =>
                                              Alert.alert(
                                                'Setujui bukti kepemilikan?',
                                                'Kedua laporan akan dipasangkan dan kontak/chat koordinasi akan dibuka untuk kalian berdua.',
                                                [
                                                  { text: 'Batal', style: 'cancel' },
                                                  {
                                                    text: 'Setujui',
                                                    onPress: () =>
                                                      handleRespondManualClaim(claim, 'approve'),
                                                  },
                                                ]
                                              )
                                            }
                                            style={{ flex: 1.4, marginVertical: 0 }}
                                          />
                                        </View>
                                      )}
                                    </View>
                                  );
                                })}
                              </View>
                            )}

                          {!selected.matchedReportId &&
                            selected.status !== 'Selesai Dikembalikan' &&
                            potentialMatches.length > 0 && (
                              <View style={styles.matchPanel}>
                                <View style={styles.matchPanelHeader}>
                                  <Ionicons name="sparkles" size={17} color={primary} />
                                  <Text style={styles.matchPanelTitle}>Mungkin cocok</Text>
                                </View>
                                <Text style={styles.matchPanelHint}>
                                  Rekomendasi otomatis berdasarkan kemiripan nama, kategori, ciri, lokasi, dan tanggal.
                                </Text>
                                {potentialMatches.map(match => {
                                  const canClaim =
                                    selected.jenisLaporan === 'Ditemukan' &&
                                    match.item.jenisLaporan === 'Hilang' &&
                                    Number(match.item.ownerId) === Number(authUser.id);
                                  return (
                                    <View key={match.item.id} style={styles.matchRow}>
                                      <View style={{ flex: 1 }}>
                                        <Text style={styles.matchItemName}>{match.item.nama}</Text>
                                        <Text style={styles.matchItemMeta}>
                                          {match.item.jenisLaporan} · {match.item.lokasi}
                                        </Text>
                                        <View style={styles.scoreBadge}>
                                          <Text style={styles.scoreBadgeText}>{match.score}% mirip</Text>
                                        </View>
                                        <Text style={styles.matchReasons}>
                                          {match.reasons.join(' · ')}
                                        </Text>
                                      </View>
                                      <UIButton
                                        title={canClaim ? 'Klaim' : 'Lihat'}
                                        secondary
                                        onPress={() => {
                                          if (canClaim) {
                                            setClaimLostReportId(match.item.id);
                                            setClaimAnswer('');
                                            navigate('verify');
                                          } else {
                                            selectItem(match.item);
                                          }
                                        }}
                                        style={styles.matchAction}
                                      />
                                    </View>
                                  );
                                })}
                              </View>
                            )}

                          {/* Aksi Sekunder: Edit/Hapus untuk Pemilik, Laporkan Masalah untuk Pengguna Lain */}
                          <View style={styles.secondaryActionGroup}>
                            {isSelectedOwner &&
                              !selected.matchedReportId &&
                              selected.status !== 'Selesai Dikembalikan' && (
                                <View style={styles.ownerActionRow}>
                                  <UIButton
                                    title="Edit"
                                    secondary
                                    icon="create-outline"
                                    onPress={() => startEditReport(selected)}
                                    style={{ flex: 1, marginVertical: 0 }}
                                  />
                                  <UIButton
                                    title="Hapus"
                                    dangerOutline
                                    icon="trash-outline"
                                    disabled={busy}
                                    onPress={() =>
                                      Alert.alert(
                                        'Hapus laporan ini?',
                                        'Laporan yang dihapus tidak dapat dikembalikan.',
                                        [
                                          { text: 'Batal', style: 'cancel' },
                                          {
                                            text: 'Hapus',
                                            style: 'destructive',
                                            onPress: () => handleDeleteReport(selected),
                                          },
                                        ]
                                      )
                                    }
                                    style={{ flex: 1, marginVertical: 0 }}
                                  />
                                </View>
                              )}

                            {!isSelectedOwner && (
                              <PressableScale
                                onPress={() => promptFlagReport(selected)}
                                accessibilityRole="button"
                                style={styles.reportIssueLink}
                              >
                                <Ionicons
                                  name="flag-outline"
                                  size={16}
                                  color={theme.colors.textMuted}
                                />
                                <Text style={styles.reportIssueText}>Laporkan masalah</Text>
                              </PressableScale>
                            )}
                          </View>
                        </>
                      )}

                      {screen === 'status' && selected && (
                        <>
                          <Text style={styles.detailName}>{selected.nama}</Text>
                          <View style={styles.statusBox}>
                            <Text style={styles.statusBoxTitle}>Barang {selected.jenisLaporan}</Text>
                            <Text style={styles.statusCurrent}>{selected.status}</Text>
                            <Text style={styles.muted}>{getHandlingDescription(selected)}</Text>

                            {[
                              {
                                title: 'Laporan tercatat',
                                desc: 'Informasi barang sudah tersimpan di TemuBarang.',
                                state: 'done',
                              },
                              {
                                title:
                                  selected.jenisLaporan === 'Hilang'
                                    ? 'Mencari kecocokan barang'
                                    : 'Menunggu klaim pemilik',
                                desc:
                                  selected.jenisLaporan === 'Hilang'
                                    ? 'Sistem memantau laporan barang temuan yang serupa.'
                                    : 'Pemilik asli dapat mengajukan verifikasi ciri rahasia.',
                                state:
                                  selected.status === 'Belum Ditemukan' ||
                                  selected.status === 'Menunggu Pemilik'
                                    ? 'active'
                                    : 'done',
                              },
                              {
                                title: 'Menunggu serah terima',
                                desc: 'Ciri rahasia cocok dan menunggu konfirmasi barang diterima.',
                                state:
                                  selected.status === 'Menunggu Pengambilan'
                                    ? 'active'
                                    : selected.status === 'Selesai Dikembalikan'
                                    ? 'done'
                                    : 'pending',
                              },
                              {
                                title: 'Selesai dikembalikan',
                                desc: 'Pemilik mengonfirmasi barang sudah kembali.',
                                state:
                                  selected.status === 'Selesai Dikembalikan' ? 'done' : 'pending',
                              },
                            ].map((step, idx) => (
                              <View key={idx} style={styles.timelineRow}>
                                <Ionicons
                                  name={
                                    step.state === 'done'
                                      ? 'checkmark-circle'
                                      : step.state === 'active'
                                      ? 'radio-button-on'
                                      : 'ellipse-outline'
                                  }
                                  size={21}
                                  color={
                                    step.state === 'done'
                                      ? theme.colors.success
                                      : step.state === 'active'
                                      ? primary
                                      : theme.colors.textSubtle
                                  }
                                />
                                <View style={styles.timelineText}>
                                  <Text style={styles.timelineTitle}>{step.title}</Text>
                                  <Text style={styles.mutedSmall}>{step.desc}</Text>
                                </View>
                              </View>
                            ))}
                          </View>
                        </>
                      )}

                      {screen === 'verify' && selected && (
                        <>
                          <StatusMessage message={error} error />

                          {claimableLostReports.length > 0 ? (
                            <>
                              <Text style={styles.muted}>
                                Pilih laporan kehilangan milikmu yang sesuai dengan{' '}
                                <Text style={{ fontWeight: '700', color: theme.colors.text }}>
                                  {selected.nama}
                                </Text>
                                , lalu masukkan ciri rahasia — atau kirim bukti langsung tanpa ciri rahasia di bawah.
                              </Text>

                              <Text style={styles.label}>Laporan kehilangan milikmu (opsional)</Text>
                              <View style={{ gap: 8, marginBottom: 14 }}>
                                {claimableLostReports.map(item => {
                                  const active = Number(claimLostReportId) === Number(item.id);
                                  return (
                                    <PressableScale
                                      key={item.id}
                                      onPress={() => setClaimLostReportId(active ? null : item.id)}
                                      accessibilityRole="radio"
                                      accessibilityState={{ checked: active }}
                                      style={[styles.claimOptionCard, active && styles.claimOptionCardActive]}
                                    >
                                      <Ionicons
                                        name={active ? 'radio-button-on' : 'radio-button-off'}
                                        size={20}
                                        color={active ? primary : theme.colors.textSubtle}
                                      />
                                      <View style={{ flex: 1 }}>
                                        <Text style={styles.claimOptionTitle}>{item.nama}</Text>
                                        <Text style={styles.claimOptionMeta}>
                                          {item.lokasi} · {formatRelativeDate(item.tanggal)}
                                        </Text>
                                      </View>
                                    </PressableScale>
                                  );
                                })}
                              </View>

                              <Field
                                label="Ciri rahasia untuk verifikasi otomatis"
                                secret
                                value={claimAnswer}
                                onChangeText={v => {
                                  setClaimAnswer(v);
                                  setFieldErrors(prev => ({ ...prev, claimAnswer: '' }));
                                }}
                                placeholder="Masukkan ciri rahasia laporan kehilanganmu"
                                errorText={fieldErrors.claimAnswer}
                                helperText="Jika cocok, kedua laporan langsung terpasang tanpa menunggu persetujuan penemu."
                              />

                              <UIButton
                                title={busy ? 'Memverifikasi...' : 'Verifikasi & klaim'}
                                icon="shield-checkmark-outline"
                                disabled={busy || !claimLostReportId}
                                loading={busy}
                                onPress={submitClaim}
                              />

                              {Boolean(claimLostReportId) && (
                                <PressableScale
                                  onPress={() => {
                                    const targetLost = claimableLostReports.find(
                                      r => Number(r.id) === Number(claimLostReportId)
                                    );
                                    if (targetLost) startEditReport(targetLost);
                                  }}
                                  accessibilityRole="button"
                                  style={[
                                    styles.forgotSecretBox,
                                    claimFailedOnce && styles.forgotSecretBoxHighlight,
                                  ]}
                                >
                                  <Ionicons name="key-outline" size={18} color={primary} />
                                  <View style={{ flex: 1 }}>
                                    <Text style={styles.forgotSecretTitle}>
                                      Lupa kalimat ciri rahasia yang dulu kamu ketik?
                                    </Text>
                                    <Text style={styles.forgotSecretDesc}>
                                      Ketuk di sini untuk mengatur ulang ciri rahasia pada laporan kehilangan milikmu, lalu kembali klaim.
                                    </Text>
                                  </View>
                                  <Ionicons name="chevron-forward" size={17} color={primary} />
                                </PressableScale>
                              )}
                            </>
                          ) : (
                            <Text style={styles.muted}>
                              Kamu bisa langsung mengajukan klaim untuk{' '}
                              <Text style={{ fontWeight: '700', color: theme.colors.text }}>
                                {selected.nama}
                              </Text>{' '}
                              dengan menuliskan bukti kepemilikan di bawah tanpa perlu membuat laporan kehilangan terlebih dahulu.
                            </Text>
                          )}

                          {/* VERIFIKASI BUKTI KE PENEMU (LANGSUNG BISA DIPAKAI TANPA LAPORAN KEHILANGAN) */}
                          <View style={styles.manualFallbackCard}>
                            {claimableLostReports.length > 0 && (
                              <Pressable
                                onPress={() => setShowManualProofBox(v => !v)}
                                accessibilityRole="button"
                                style={styles.manualFallbackHeader}
                              >
                                <View style={styles.manualFallbackIcon}>
                                  <Ionicons
                                    name="person-add-outline"
                                    size={18}
                                    color={theme.colors.warning}
                                  />
                                </View>
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.manualFallbackTitle}>
                                    Klaim langsung lewat bukti ke Penemu
                                  </Text>
                                  <Text style={styles.manualFallbackSub}>
                                    Kirim bukti kepemilikan dengan kalimatmu sendiri agar dinilai langsung oleh Penemu.
                                  </Text>
                                </View>
                                <Ionicons
                                  name={showManualProofBox ? 'chevron-up' : 'chevron-down'}
                                  size={19}
                                  color={theme.colors.textMuted}
                                />
                              </Pressable>
                            )}

                            {(claimableLostReports.length === 0 || showManualProofBox) && (
                              <View style={[styles.manualFallbackBody, claimableLostReports.length === 0 && { borderTopWidth: 0 }]}>
                                <Field
                                  label="Bukti kepemilikan detail"
                                  required
                                  multiline
                                  countHint="min. 10 karakter"
                                  value={manualProofText}
                                  onChangeText={v => {
                                    setManualProofText(v);
                                    setFieldErrors(prev => ({ ...prev, manualProof: '' }));
                                  }}
                                  placeholder="Contoh: Di dalam dompet ada KTM atas nama Budi, uang Rp35.000, dan karcis parkir motor..."
                                  errorText={fieldErrors.manualProof}
                                  helperText="Jelaskan ciri spesifik yang tidak terlihat di foto agar Penemu yakin barang ini benar milikmu."
                                />
                                <Field
                                  label="Kontak koordinasimu (opsional)"
                                  maxLength={140}
                                  value={manualContactText}
                                  onChangeText={setManualContactText}
                                  placeholder="Contoh: WA 0812xxxx"
                                  helperText="Baru akan ditampilkan ke Penemu jika Penemu menyetujui klaimmu."
                                />
                                <UIButton
                                  title={
                                    manualClaimBusy
                                      ? 'Mengirim bukti...'
                                      : 'Kirim Bukti ke Penemu'
                                  }
                                  icon="send-outline"
                                  loading={manualClaimBusy}
                                  disabled={manualClaimBusy}
                                  onPress={handleSubmitManualClaim}
                                  style={{ marginBottom: 0 }}
                                />
                              </View>
                            )}
                          </View>
                        </>
                      )}

                      {screen === 'sensor' && (
                        <SensorScreen onReportLost={() => startReport('Hilang')} />
                      )}

                      {screen === 'more' && (
                        <>
                          <PressableScale
                            onPress={() => navigate('profile')}
                            accessibilityRole="button"
                            style={styles.accountSummaryCard}
                          >
                            <View style={styles.accountAvatarLg}>
                              <Ionicons name="person" size={26} color={primary} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.accountName} numberOfLines={1}>
                                {displayName || authUser?.name || 'Mahasiswa'}
                              </Text>
                              <Text style={styles.accountEmail} numberOfLines={1}>
                                {authUser?.email}
                              </Text>
                            </View>
                            <Ionicons
                              name="chevron-forward"
                              size={18}
                              color={theme.colors.textSubtle}
                            />
                          </PressableScale>

                          {[
                            {
                              key: 'followup',
                              icon: 'git-merge-outline',
                              title: 'Tindak Lanjut',
                              description:
                                'Pantau kecocokan barang, klaim ciri rahasia, dan serah terima.',
                              badge:
                                pendingConfirmCount > 0
                                  ? `${pendingConfirmCount} konfirmasi`
                                  : myActiveCount > 0
                                  ? `${myActiveCount} aktif`
                                  : null,
                            },
                            {
                              key: 'sensor',
                              icon: 'shield-checkmark-outline',
                              title: 'Pengaman Meja',
                              description: 'Alarm getar saat barangmu digeser di meja belajar.',
                            },
                            {
                              key: 'profile',
                              icon: 'notifications-outline',
                              title: 'Profil & Notifikasi',
                              description: 'Ubah nama tampilan dan kelola pemberitahuan perangkat.',
                            },
                            {
                              key: 'settings',
                              icon: 'options-outline',
                              title: 'Pengaturan',
                              description: 'Tampilan ringkas dan informasi teknis aplikasi.',
                            },
                          ].map(entry => (
                            <PressableScale
                              key={entry.key}
                              onPress={() => navigate(entry.key)}
                              accessibilityRole="button"
                              style={styles.moreMenuCard}
                            >
                              <View style={styles.moreMenuIconWrap}>
                                <Ionicons name={entry.icon} size={21} color={primary} />
                              </View>
                              <View style={{ flex: 1 }}>
                                <View style={styles.moreTitleRow}>
                                  <Text style={styles.moreMenuTitle}>{entry.title}</Text>
                                  {entry.badge && (
                                    <View style={styles.menuCountBadge}>
                                      <Text style={styles.menuCountBadgeText}>{entry.badge}</Text>
                                    </View>
                                  )}
                                </View>
                                <Text style={styles.moreMenuDescription}>{entry.description}</Text>
                              </View>
                              <Ionicons
                                name="chevron-forward"
                                size={18}
                                color={theme.colors.textSubtle}
                              />
                            </PressableScale>
                          ))}

                          <UIButton
                            title="Keluar"
                            dangerOutline
                            icon="log-out-outline"
                            disabled={busy}
                            onPress={() =>
                              Alert.alert('Keluar dari akun?', 'Kamu perlu masuk kembali untuk mengirim atau mengelola laporan.', [
                                { text: 'Batal', style: 'cancel' },
                                { text: 'Keluar', style: 'destructive', onPress: logout },
                              ])
                            }
                            style={{ marginTop: 12 }}
                          />
                        </>
                      )}

                      {screen === 'profile' && (
                        <>
                          <View style={styles.profileCard}>
                            <Text style={styles.captionLabel}>Akun terdaftar</Text>
                            <Text style={styles.profileAccountName}>
                              {authUser?.name || 'Mahasiswa'}
                            </Text>
                            <Text style={styles.muted}>{authUser?.email}</Text>
                          </View>

                          <View style={styles.profileCard}>
                            <Field
                              label="Nama tampilan"
                              maxLength={60}
                              value={displayNameDraft}
                              onChangeText={setDisplayNameDraft}
                              placeholder="Nama panggilan di aplikasi"
                              helperText="Ditampilkan pada sapaan Beranda dan menu Akun di perangkat ini."
                            />
                            <UIButton
                              title={preferenceBusy ? 'Menyimpan...' : 'Simpan nama tampilan'}
                              secondary
                              disabled={preferenceBusy}
                              loading={preferenceBusy}
                              onPress={handleSaveDisplayName}
                              style={{ marginVertical: 0 }}
                            />
                          </View>

                          <View style={styles.profileCard}>
                            <View style={styles.settingSwitchRow}>
                              <View style={{ flex: 1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                  <Text style={styles.sectionCardTitle}>Notifikasi Barang Cocok</Text>
                                  <View
                                    style={[
                                      styles.inlineBadge,
                                      {
                                        backgroundColor:
                                          pushStatus === 'Aktif'
                                            ? theme.colors.successSoft
                                            : theme.colors.surfaceMuted,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.inlineBadgeText,
                                        {
                                          color:
                                            pushStatus === 'Aktif'
                                              ? theme.colors.success
                                              : theme.colors.textMuted,
                                        },
                                      ]}
                                    >
                                      {pushStatus}
                                    </Text>
                                  </View>
                                </View>
                                <Text style={[styles.mutedSmall, { marginTop: 4 }]}>
                                  Beri tahu lewat pemberitahuan ponsel saat ada barang temuan yang mirip dengan laporanmu.
                                </Text>
                              </View>
                            </View>
                            <StatusMessage message={pushError} error />
                            <UIButton
                              title={
                                pushBusy
                                  ? 'Memproses...'
                                  : pushStatus === 'Aktif'
                                  ? 'Kirim notifikasi uji'
                                  : 'Aktifkan notifikasi'
                              }
                              secondary={pushStatus === 'Aktif'}
                              icon={
                                pushStatus === 'Aktif'
                                  ? 'paper-plane-outline'
                                  : 'notifications-outline'
                              }
                              disabled={pushBusy}
                              loading={pushBusy}
                              onPress={handlePushAction}
                              style={{ marginTop: 12, marginBottom: 0 }}
                            />
                          </View>

                          <Collapsible
                            title="Info Teknis (Demo Praktikum)"
                            subtitle="Push Token Week 11 & Rotasi Refresh Token Week 5"
                            icon="key-outline"
                          >
                            <Text style={[styles.techHeading, { marginTop: 0 }]}>
                              Mode Notifikasi (Week 11)
                            </Text>
                            <View style={styles.techSubCard}>
                              <Text style={styles.mutedSmall}>
                                {pushTechNote ||
                                  'Tekan "Aktifkan notifikasi" di atas untuk menguji izin perangkat, pengiriman notifikasi, dan pembukaan otomatis Detail Laporan saat banner diketuk.'}
                              </Text>
                            </View>

                            <Text style={styles.techHeading}>
                              Rotasi Refresh Token & SecureStore (Week 5)
                            </Text>
                            <Text style={styles.mutedSmall}>
                              Uji pembaruan Access Token secara langsung menggunakan Refresh Token yang tersimpan di Expo SecureStore.
                            </Text>
                            <UIButton
                              title={busy ? 'Memproses...' : 'Simulasi Refresh Token'}
                              secondary
                              icon="sync-outline"
                              disabled={busy}
                              loading={busy}
                              onPress={handleDemoRefresh}
                              style={{ marginTop: 10, marginBottom: 0 }}
                            />
                          </Collapsible>

                          <StatusMessage message={error} error />
                        </>
                      )}

                      {screen === 'settings' && (
                        <>
                          <View style={styles.profileCard}>
                            <View style={styles.settingSwitchRow}>
                              <View style={{ flex: 1, paddingRight: 12 }}>
                                <Text style={styles.sectionCardTitle}>Tampilan ringkas</Text>
                                <Text style={styles.mutedSmall}>
                                  Padatkan ukuran kartu daftar laporan agar memuat lebih banyak item di layar.
                                </Text>
                              </View>
                              <Switch
                                value={compactMode}
                                disabled={preferenceBusy}
                                onValueChange={handleToggleCompactMode}
                                trackColor={{
                                  false: theme.colors.border,
                                  true: theme.colors.primaryBorder,
                                }}
                                thumbColor={compactMode ? primary : '#FFFFFF'}
                                accessibilityLabel="Tampilan ringkas"
                              />
                            </View>
                          </View>

                          <Collapsible
                            title="Info Teknis (Demo Praktikum)"
                            subtitle="AuthContext, AsyncStorage, AppState, Profiler Week 13, Audit & Recovery Week 14"
                            icon="code-slash-outline"
                          >
                            <Text style={styles.techHeading}>Global State · AuthContext (Week 12)</Text>
                            <View style={styles.techSubCard}>
                              <Text style={styles.sectionCardTitle}>
                                {displayName || authUser?.name || 'Mahasiswa'}
                              </Text>
                              <Text style={styles.mutedSmall}>{authUser?.email}</Text>
                              <Text style={styles.mutedSmall}>
                                Preferensi tersimpan di AsyncStorage (mode ringkas:{' '}
                                {compactMode ? 'aktif' : 'nonaktif'}), sedangkan JWT disimpan terpisah di SecureStore.
                              </Text>
                            </View>

                            <Text style={styles.techHeading}>App Lifecycle · AppState (Week 12)</Text>
                            <View style={styles.techSubCard}>
                              <Text style={styles.sectionCardTitle}>
                                {getAppStateLabel(appState)}
                              </Text>
                              <Text style={styles.mutedSmall}>
                                Saat kembali ke foreground, aplikasi memeriksa koneksi dan menyegarkan daftar laporan otomatis.
                              </Text>
                            </View>

                            <Text style={styles.techHeading}>
                              Performance & Memory Monitor (Week 13)
                            </Text>
                            <View style={styles.techSubCard}>
                              <Text style={styles.sectionCardTitle}>Profiler Sesi Aktif</Text>
                              <Text style={styles.mutedSmall}>
                                Total render: {perfSummary.totalRenders} · Render lambat (&gt;16.7ms):{' '}
                                {perfSummary.slowRenders}
                              </Text>
                              <Text style={styles.mutedSmall}>
                                Rata-rata: {perfSummary.avgDurationMs} ms · Maks:{' '}
                                {perfSummary.maxDurationMs} ms · Terakhir:{' '}
                                {perfSummary.lastDurationMs} ms
                              </Text>
                              <Text style={styles.mutedSmall}>
                                Optimasi: React.memo, FlatList windowing &amp; pagination (
                                {DEFAULT_PAGE_SIZE}/hal), expo-image memory-disk cache, cleanup listener.
                              </Text>
                              <View style={[styles.ownerActionRow, { marginTop: 10 }]}>
                                <UIButton
                                  title="Segarkan Metrik"
                                  secondary
                                  onPress={refreshPerfSummary}
                                  style={{ flex: 1, marginVertical: 0 }}
                                />
                                <UIButton
                                  title="Reset Metrik"
                                  secondary
                                  onPress={resetPerfSummary}
                                  style={{ flex: 1, marginVertical: 0 }}
                                />
                              </View>
                            </View>

                            <Text style={styles.techHeading}>
                              Production Readiness & Release Check (Week 14)
                            </Text>
                            <View style={styles.techSubCard}>
                              <Text style={styles.sectionCardTitle}>
                                Audit Rilis: {releaseReport.passedCount} / {releaseReport.totalCount}{' '}
                                Kriteria
                              </Text>
                              <Text style={styles.mutedSmall}>
                                Environment: {releaseReport.appEnv.toUpperCase()} · Debug:{' '}
                                {releaseReport.debugMode ? 'ON (Dev)' : 'OFF (Release)'}
                              </Text>
                              <Text style={styles.mutedSmall}>
                                App ID:{' '}
                                {Constants?.expoConfig?.android?.package ||
                                  Constants?.expoConfig?.extra?.release?.appId ||
                                  'com.temubarang.app'}{' '}
                                · v{Constants?.expoConfig?.version || '1.0.0'}
                              </Text>
                              <Text style={styles.mutedSmall}>
                                API Endpoint: {getApiBaseUrl() || 'Belum diatur'}
                              </Text>
                              <View style={{ marginTop: 6, gap: 4 }}>
                                {releaseReport.checks.map(check => (
                                  <Text key={check.id} style={styles.mutedSmall}>
                                    {check.passed ? '✓' : '!'} {check.label} — {check.detail}
                                  </Text>
                                ))}
                              </View>
                            </View>

                            <Text style={styles.techHeading}>
                              Demo Error Handling & Recovery (Week 14)
                            </Text>
                            <View style={styles.techSubCard}>
                              <Text style={[styles.mutedSmall, { marginBottom: 8 }]}>
                                Pilih skenario untuk menguji alur Detect → Classify → Inform → Recover:
                              </Text>
                              <View style={styles.wrap}>
                                {RELEASE_DEMO_ERROR_SCENARIOS.map(scenario => (
                                  <Choice
                                    key={scenario.id}
                                    label={scenario.label}
                                    selected={demoErrorScenario?.id === scenario.id}
                                    onPress={() => {
                                      setDemoRecoveryNotice('');
                                      setDemoErrorScenario(scenario);
                                    }}
                                  />
                                ))}
                              </View>
                              {demoErrorScenario ? (
                                <ErrorStateView
                                  error={demoErrorScenario.error}
                                  onRetry={() => {
                                    const recoveredLabel = demoErrorScenario.label;
                                    setDemoErrorScenario(null);
                                    const msg = `Pemulihan berhasil dari skenario ${recoveredLabel}.`;
                                    setDemoRecoveryNotice(msg);
                                    toast.show(msg, 'success');
                                  }}
                                />
                              ) : null}
                              <StatusMessage message={demoRecoveryNotice} />
                            </View>
                          </Collapsible>
                        </>
                      )}
                    </>
                  )}
                </ScrollView>

                {/* Sticky Bottom Primary CTA pada Detail Laporan agar mudah dijangkau 1 tangan */}
                {screen === 'detail' && selected && hasDetailStickyCta && (
                  <View style={styles.stickyBar}>
                    <View style={[styles.stickyBarInner, { maxWidth: wide ? 860 : 600 }]}>
                      {canConfirmReturn ? (
                        <UIButton
                          title={busy ? 'Memproses...' : 'Barang sudah saya terima'}
                          icon="checkmark-circle-outline"
                          loading={busy}
                          disabled={busy}
                          onPress={() =>
                            Alert.alert(
                              'Barang sudah diterima?',
                              'Konfirmasi ini akan menyelesaikan laporan kehilangan dan laporan temuannya.',
                              [
                                { text: 'Belum', style: 'cancel' },
                                {
                                  text: 'Ya, sudah diterima',
                                  onPress: () => completeReturn(selected),
                                },
                              ]
                            )
                          }
                          style={{ marginVertical: 0 }}
                        />
                      ) : canClaimFound ? (
                        <UIButton
                          title="Klaim Barang Ini"
                          icon="shield-checkmark-outline"
                          onPress={() => {
                            setClaimLostReportId(
                              claimableLostReports.length === 1
                                ? claimableLostReports[0].id
                                : null
                            );
                            setClaimAnswer('');
                            setClaimFailedOnce(false);
                            setShowManualProofBox(false);
                            navigate('verify');
                          }}
                          style={{ marginVertical: 0 }}
                        />
                      ) : canReportFoundForLost ? (
                        <UIButton
                          title="Saya Menemukan Barang Ini"
                          icon="hand-left-outline"
                          onPress={() => startFoundForLostItem(selected)}
                          style={{ marginVertical: 0, backgroundColor: theme.colors.found }}
                        />
                      ) : (
                        <UIButton
                          title="Buat laporan kehilangan untuk klaim"
                          icon="add-circle-outline"
                          onPress={() => startReport('Hilang')}
                          style={{ marginVertical: 0 }}
                        />
                      )}
                    </View>
                  </View>
                )}
              </View>
            )}
          </ScreenTransition>
        </KeyboardAvoidingView>

        <BottomNav active={activeTab} onSelect={handleBottomNavSelect} />

        {/* Bottom Sheet Filter & Urutkan di layar Jelajahi */}
        <BottomSheet
          visible={showFilterSheet}
          onClose={() => setShowFilterSheet(false)}
          title="Filter & Urutkan"
          subtitle="Saring laporan agar pencarianmu lebih cepat."
          footer={
            <>
              <UIButton
                title="Reset"
                secondary
                onPress={resetAllFilters}
                style={{ flex: 1, marginVertical: 0 }}
              />
              <UIButton
                title={`Lihat (${filtered.length})`}
                onPress={() => setShowFilterSheet(false)}
                style={{ flex: 1.4, marginVertical: 0 }}
              />
            </>
          }
        >
          <Text style={styles.label}>Urutkan</Text>
          <View style={styles.wrap}>
            {[
              { key: 'newest', label: 'Terbaru' },
              { key: 'oldest', label: 'Terlama' },
            ].map(opt => (
              <Choice
                key={opt.key}
                label={opt.label}
                selected={sortOrder === opt.key}
                onPress={() => setSortOrder(opt.key)}
              />
            ))}
          </View>

          <Text style={styles.label}>Status laporan</Text>
          <View style={styles.wrap}>
            {['Semua', ...handlingStatuses].map(s => (
              <Choice
                key={s}
                label={s === 'Semua' ? 'Semua status' : s}
                selected={statusFilter === s}
                onPress={() => setStatusFilter(s)}
              />
            ))}
          </View>

          <Text style={styles.label}>Kategori barang</Text>
          <View style={styles.wrap}>
            {['Semua', ...categories].map(cat => (
              <Choice
                key={cat}
                label={cat === 'Semua' ? 'Semua kategori' : `${cat} (${categoryCounts[cat] ?? 0})`}
                selected={category === cat}
                onPress={() => setCategory(cat)}
              />
            ))}
          </View>
        </BottomSheet>

        {/* Pemilih Titik Lokasi Peta */}
        <ReportLocationPicker
          visible={showLocationPicker}
          initialCoordinate={
            form.latitude !== null && form.longitude !== null
              ? { latitude: form.latitude, longitude: form.longitude }
              : null
          }
          initialAddress={form.alamat}
          initialAccuracy={form.accuracy}
          onClose={() => setShowLocationPicker(false)}
          onSelect={location => {
            setForm(previous => ({
              ...previous,
              lokasi: location.lokasi,
              alamat: location.address || '',
              latitude: location.latitude,
              longitude: location.longitude,
              accuracy: location.accuracy,
            }));
            setFieldErrors(prev => ({ ...prev, lokasi: '' }));
            notifyMessage('Titik lokasi berhasil dipilih dari peta.');
          }}
        />

        {/* Bottom Sheet 1-Langkah: Kabari Pemilik Barang Hilang (Tanpa Buat Laporan Baru) */}
        <BottomSheet
          visible={showFoundNotifySheet}
          onClose={() => !foundNotifyBusy && setShowFoundNotifySheet(false)}
          title="Kabari Pemilik Barang"
          subtitle={
            selected
              ? `Kirim pesan langsung ke pemilik "${selected.nama}" tanpa perlu membuat laporan baru.`
              : ''
          }
          footer={
            <>
              <UIButton
                title="Batal"
                secondary
                disabled={foundNotifyBusy}
                onPress={() => setShowFoundNotifySheet(false)}
                style={{ flex: 1, marginVertical: 0 }}
              />
              <UIButton
                title={foundNotifyBusy ? 'Mengirim...' : 'Kabari & Buka Chat'}
                icon="send-outline"
                loading={foundNotifyBusy}
                disabled={foundNotifyBusy}
                onPress={handleSubmitFoundNotify}
                style={{ flex: 1.4, marginVertical: 0, backgroundColor: theme.colors.found }}
              />
            </>
          }
        >
          <Field
            label="Pesan untuk pemilik"
            required
            multiline
            countHint="min. 5 karakter"
            value={foundNotifyNote}
            onChangeText={v => {
              setFoundNotifyNote(v);
              setFieldErrors(prev => ({ ...prev, foundNotifyNote: '' }));
            }}
            placeholder="Contoh: Barangmu saya temukan di meja perpus, saya titipkan di Pos Satpam Gedung A..."
            errorText={fieldErrors.foundNotifyNote}
          />
          <Field
            label="Kontak / No. WhatsApp kamu (opsional)"
            maxLength={140}
            value={foundNotifyKontak}
            onChangeText={setFoundNotifyKontak}
            placeholder="Contoh: WA 0812xxxx"
            helperText="Hanya terlihat oleh pemilik laporan ini untuk janjian serah terima."
          />
        </BottomSheet>

        {/* Bottom Sheet Laporkan Masalah (dengan proteksi loading & cegah kirim ganda) */}
        <BottomSheet
          visible={showFlagModal}
          onClose={() => !flagBusy && setShowFlagModal(false)}
          title="Laporkan Masalah"
          subtitle="Pilih alasan laporan ini perlu ditinjau pengelola kampus."
          footer={
            <>
              <UIButton
                title="Batal"
                secondary
                disabled={flagBusy}
                onPress={() => setShowFlagModal(false)}
                style={{ flex: 1, marginVertical: 0 }}
              />
              <UIButton
                title={flagBusy ? 'Mengirim...' : 'Kirim'}
                loading={flagBusy}
                disabled={flagBusy}
                onPress={() => flagTarget && handleFlagReport(flagTarget, flagReason)}
                style={{ flex: 1, marginVertical: 0 }}
              />
            </>
          }
        >
          <View style={styles.wrap}>
            {[
              'Informasi palsu',
              'Foto tidak sesuai',
              'Duplikasi laporan',
              'Konten tidak pantas',
              'Lainnya',
            ].map(reason => (
              <Choice
                key={reason}
                label={reason}
                disabled={flagBusy}
                selected={flagReason === reason}
                onPress={() => setFlagReason(reason)}
              />
            ))}
          </View>
        </BottomSheet>
      </SafeAreaView>
    </Profiler>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: theme.colors.background },
  pageContent: { alignSelf: 'center', width: '100%', paddingTop: 14, paddingBottom: 16 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    backgroundColor: theme.colors.background,
  },
  muted: { ...theme.type.bodySm, color: theme.colors.textMuted, marginBottom: 12 },
  mutedSmall: { fontSize: 13, lineHeight: 18, color: theme.colors.textMuted, marginTop: 2 },
  captionLabel: { ...theme.type.caption, color: theme.colors.textMuted, marginBottom: 4 },
  detailName: { ...theme.type.h1, color: theme.colors.text, marginBottom: 12 },

  // Buttons
  buttonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  button: {
    backgroundColor: primary,
    borderRadius: theme.radius.md,
    minHeight: theme.size.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    marginVertical: 6,
  },
  buttonText: { color: theme.colors.onPrimary, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  outline: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
  },
  outlineText: { color: primary },
  danger: { backgroundColor: theme.colors.danger },
  dangerOutline: {
    backgroundColor: theme.colors.dangerSoft,
    borderWidth: 1,
    borderColor: '#F7CFD6',
  },
  dangerOutlineText: { color: theme.colors.danger },
  disabled: { opacity: 0.5 },

  // Form Fields
  field: { marginBottom: 14 },
  fieldLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 6,
  },
  label: { fontSize: 14, color: theme.colors.text, fontWeight: '700', marginBottom: 4 },
  requiredMark: { color: theme.colors.danger },
  counterText: { fontSize: 12, color: theme.colors.textMuted },
  inputRow: {
    minHeight: theme.size.input,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputRowFocused: { borderColor: primary },
  inputRowError: { borderColor: theme.colors.danger, backgroundColor: '#FFF9FA' },
  input: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 50,
  },
  multiline: { minHeight: 108, textAlignVertical: 'top' },
  eye: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  fieldFeedbackRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5 },
  fieldErrorText: { flex: 1, fontSize: 12, lineHeight: 17, color: theme.colors.danger, fontWeight: '600' },
  fieldHelperText: { fontSize: 12, lineHeight: 17, color: theme.colors.textMuted, marginTop: 5 },

  // Segmented Control & Chips
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radius.md,
    padding: 4,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 12,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentBtnActive: {
    backgroundColor: theme.colors.surface,
    ...theme.shadow.sm,
  },
  segmentText: { fontSize: 13, fontWeight: '600', color: theme.colors.textMuted },
  segmentTextActive: { color: primary, fontWeight: '700' },

  choice: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: theme.size.chip,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  choiceOn: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primaryBorder,
  },
  choiceText: { color: theme.colors.textMuted, fontSize: 13, fontWeight: '600' },
  choiceTextOn: { color: theme.colors.primaryDark, fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },

  // Auth Screen
  authScroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: theme.colors.background,
  },
  authBox: {
    width: '100%',
    padding: 24,
    borderRadius: theme.radius.xl,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.sm,
  },
  logo: {
    backgroundColor: theme.colors.primarySoft,
    borderRadius: 20,
    width: 68,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  appTitle: { ...theme.type.display, color: theme.colors.text, textAlign: 'center' },
  authSubtitle: {
    ...theme.type.bodySm,
    color: theme.colors.textMuted,
    textAlign: 'center',
    marginBottom: 20,
    marginTop: 6,
  },
  switch: { padding: 12, minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  link: { color: primary, fontWeight: '700', fontSize: 14 },
  authNote: {
    marginTop: 10,
    fontSize: 12,
    textAlign: 'center',
    color: theme.colors.textMuted,
    lineHeight: 17,
  },
  settingsBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Status Message
  messageBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    padding: 12,
    borderRadius: theme.radius.md,
    marginVertical: 8,
    borderWidth: 1,
  },
  errorBox: { backgroundColor: theme.colors.dangerSoft, borderColor: '#F7CFD6' },
  successBox: { backgroundColor: theme.colors.successSoft, borderColor: '#C6E7D7' },
  messageText: { flex: 1, fontSize: 13, lineHeight: 19, fontWeight: '600' },
  errorText: { color: theme.colors.danger },
  successText: { color: theme.colors.success },

  // Home Banners
  searchJumpBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginTop: -6,
    marginBottom: 14,
  },
  searchJumpText: { flex: 1, fontSize: 13, fontWeight: '700', color: primary },
  matchAlertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: '#F8DFB6',
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 14,
  },
  matchAlertIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matchAlertTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  matchAlertDesc: { fontSize: 12, lineHeight: 17, color: theme.colors.textMuted, marginTop: 2 },
  guardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 20,
    ...theme.shadow.sm,
  },
  guardIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guardBannerTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  guardBannerDesc: { fontSize: 13, color: theme.colors.textMuted, lineHeight: 18, marginTop: 2 },

  // List & Filter Toolbar
  filterToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  filterLeftRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: theme.size.chip,
    paddingHorizontal: 14,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  filterBtnActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primaryBorder,
  },
  filterBtnText: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
  filterBtnTextActive: { color: theme.colors.primaryDark, fontWeight: '700' },
  countRefreshRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  countLabel: { fontSize: 12, color: theme.colors.textMuted, fontWeight: '600' },
  iconRefreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
  },
  activeFilterText: { flex: 1, fontSize: 12, color: theme.colors.textMuted, marginRight: 8 },
  resetInlineText: { fontSize: 12, fontWeight: '700', color: primary },
  listHeaderWrap: { alignSelf: 'center', width: '100%', paddingTop: 10, paddingBottom: 4 },
  listContent: { width: '100%', alignSelf: 'center', paddingBottom: 24, paddingTop: 6, flexGrow: 1 },
  listFooterText: {
    fontSize: 12,
    color: theme.colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 14,
  },

  // Follow Up
  followUpSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.lg,
    paddingVertical: 14,
    marginBottom: 14,
    ...theme.shadow.sm,
  },
  summaryDivider: { width: 1, height: 32, backgroundColor: theme.colors.border },
  followUpSummaryCell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  followUpCount: { fontSize: 22, fontWeight: '800', color: primary },
  followUpSummaryLabel: {
    fontSize: 12,
    color: theme.colors.textMuted,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 2,
  },
  followUpCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    marginBottom: 12,
    ...theme.shadow.sm,
  },
  followUpCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  followUpItemName: { flex: 1, ...theme.type.h3, color: theme.colors.text },
  inlineBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  inlineBadgeText: { fontSize: 12, fontWeight: '700' },
  followUpActionTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text, marginTop: 10 },
  followUpDescription: { fontSize: 13, color: theme.colors.textMuted, lineHeight: 19, marginTop: 3 },
  followUpMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10, marginBottom: 4 },
  followUpMeta: { flex: 1, fontSize: 12, color: theme.colors.textMuted },

  // Report Form Location & Photo
  photoPickerRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  pickerBtn: {
    flex: 1,
    minHeight: 52,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    borderRadius: theme.radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  pickerBtnText: { fontSize: 14, fontWeight: '700', color: primary },
  previewContainer: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    backgroundColor: theme.colors.surface,
    padding: 10,
  },
  previewImage: {
    width: '100%',
    height: 208,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceMuted,
  },
  previewActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  previewBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: theme.radius.md,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBtnChange: {
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
  },
  previewBtnChangeText: { color: primary, fontWeight: '700', fontSize: 13 },
  previewBtnDelete: {
    backgroundColor: theme.colors.dangerSoft,
    borderWidth: 1,
    borderColor: '#F7CFD6',
  },
  previewBtnDeleteText: { color: theme.colors.danger, fontWeight: '700', fontSize: 13 },
  locationCaptureBox: {
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    borderRadius: theme.radius.md,
    padding: 13,
    marginBottom: 14,
    gap: 4,
  },
  locationCaptureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  locationBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  locationCaptureTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.text, flexShrink: 1 },
  locationActionLink: { fontSize: 13, fontWeight: '700', color: primary },
  locationDeleteLink: { fontSize: 13, fontWeight: '700', color: theme.colors.danger },
  locationCaptureText: { fontSize: 13, color: theme.colors.text, lineHeight: 18 },
  locationCoordMeta: { fontSize: 12, color: theme.colors.textMuted },
  infoCallout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: theme.colors.foundSoft,
    borderRadius: theme.radius.md,
    padding: 13,
    marginBottom: 12,
  },
  infoCalloutText: { flex: 1, fontSize: 13, lineHeight: 19, color: theme.colors.text },
  assistedBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: theme.colors.foundSoft,
    borderWidth: 1,
    borderColor: '#C6E7D7',
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 14,
  },
  assistedTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.found },
  assistedDesc: { fontSize: 13, lineHeight: 18, color: theme.colors.text, marginTop: 2 },
  forgotSecretBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: 13,
    marginTop: 8,
  },
  forgotSecretBoxHighlight: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: primary,
  },
  forgotSecretTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  forgotSecretDesc: { fontSize: 12, lineHeight: 17, color: theme.colors.textMuted, marginTop: 2 },
  manualFallbackCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.lg,
    marginTop: 12,
    overflow: 'hidden',
    ...theme.shadow.sm,
  },
  manualFallbackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 14,
  },
  manualFallbackIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualFallbackTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  manualFallbackSub: { fontSize: 12, lineHeight: 17, color: theme.colors.textMuted, marginTop: 2 },
  manualFallbackBody: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    padding: 14,
  },
  manualClaimPanel: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    borderRadius: theme.radius.lg,
    padding: 15,
    marginBottom: 14,
    ...theme.shadow.sm,
  },
  manualClaimCard: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 12,
    marginTop: 10,
  },
  manualClaimTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  manualProofBody: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.text,
    backgroundColor: theme.colors.surfaceMuted,
    padding: 11,
    borderRadius: theme.radius.sm,
  },

  // Detail Screen
  detailHeroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    marginBottom: 14,
    ...theme.shadow.sm,
  },
  detailImage: { width: '100%', height: 230, backgroundColor: theme.colors.surfaceMuted },
  detailPlaceholderHero: {
    width: '100%',
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailHeroBody: { padding: 16 },
  detailBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  detailHeroTitle: { ...theme.type.h1, color: theme.colors.text },
  detailHeroSub: { fontSize: 13, color: theme.colors.textMuted, marginTop: 4 },
  detailSectionCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    marginBottom: 14,
    ...theme.shadow.sm,
  },
  detailInfoBlock: { marginBottom: 12 },
  detailSectionLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.textMuted, marginBottom: 4 },
  detailBodyCopy: { ...theme.type.body, color: theme.colors.text },
  detailDivider: { height: 1, backgroundColor: theme.colors.border, marginBottom: 4 },
  detailRow: {
    borderBottomWidth: 1,
    borderColor: theme.colors.surfaceMuted,
    paddingVertical: 11,
    flexDirection: 'row',
    gap: 12,
  },
  detailLabel: { width: '34%', fontSize: 13, color: theme.colors.textMuted, fontWeight: '600' },
  detailValue: { flex: 1, fontSize: 14, color: theme.colors.text, lineHeight: 20 },
  detailQuickActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  secondaryActionGroup: { marginTop: 6, gap: 10 },
  ownerActionRow: { flexDirection: 'row', gap: 10 },
  reportIssueLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: 10,
  },
  reportIssueText: { fontSize: 13, fontWeight: '600', color: theme.colors.textMuted },
  stickyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
    ...theme.shadow.md,
  },
  stickyBarInner: { width: '100%' },

  // Timeline & Claim
  statusBox: {
    backgroundColor: theme.colors.surface,
    padding: 18,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 16,
    ...theme.shadow.sm,
  },
  statusBoxTitle: { fontSize: 13, fontWeight: '700', color: primary },
  statusCurrent: { ...theme.type.h2, color: theme.colors.text, marginTop: 4, marginBottom: 4 },
  timelineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 14 },
  timelineText: { flex: 1 },
  timelineTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  claimOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: 14,
  },
  claimOptionCardActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: primary,
  },
  claimOptionTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  claimOptionMeta: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },

  // Matching Cards
  matchPanel: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    borderRadius: theme.radius.lg,
    padding: 15,
    marginBottom: 14,
    ...theme.shadow.sm,
  },
  matchPanelHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  matchPanelTitle: { ...theme.type.h3, color: theme.colors.text },
  matchPanelHint: { fontSize: 13, lineHeight: 18, color: theme.colors.textMuted, marginBottom: 8 },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingVertical: 11,
  },
  matchItemName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  matchItemMeta: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
  scoreBadge: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 5,
  },
  scoreBadgeText: { fontSize: 12, fontWeight: '700', color: primary },
  matchReasons: { fontSize: 12, color: theme.colors.textMuted, marginTop: 4 },
  matchAction: { minWidth: 92, marginVertical: 0 },
  matchNotice: {
    backgroundColor: theme.colors.successSoft,
    borderWidth: 1,
    borderColor: '#C6E7D7',
    borderRadius: theme.radius.lg,
    padding: 15,
    marginBottom: 14,
  },
  matchNoticeTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.success },
  matchNoticeText: { fontSize: 13, lineHeight: 19, color: theme.colors.text, marginTop: 4 },

  // Account, Profile & Settings
  accountSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    marginBottom: 16,
    ...theme.shadow.sm,
  },
  accountAvatarLg: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountName: { ...theme.type.h2, color: theme.colors.text },
  accountEmail: { fontSize: 13, color: theme.colors.textMuted, marginTop: 2 },
  moreMenuCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.lg,
    padding: 15,
    marginBottom: 10,
    ...theme.shadow.sm,
  },
  moreMenuIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  moreMenuTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  moreMenuDescription: { fontSize: 13, lineHeight: 18, color: theme.colors.textMuted, marginTop: 2 },
  menuCountBadge: {
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  menuCountBadgeText: { fontSize: 11, fontWeight: '700', color: primary },

  profileCard: {
    backgroundColor: theme.colors.surface,
    padding: 16,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 12,
    ...theme.shadow.sm,
  },
  profileAccountName: { ...theme.type.h2, color: theme.colors.text },
  sectionCardTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  settingSwitchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  techHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: primary,
    marginTop: 10,
    marginBottom: 6,
  },
  techSubCard: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 4,
  },

  // Offline & States
  offlineBanner: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: theme.colors.warningSoft,
    borderBottomWidth: 1,
    borderBottomColor: '#F3DFBE',
    paddingVertical: 9,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  offlineBannerText: { color: theme.colors.warning, fontSize: 13, fontWeight: '600' },
  stateContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    paddingHorizontal: 22,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginVertical: 12,
    alignSelf: 'stretch',
    ...theme.shadow.sm,
  },
  stateIconBadge: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  stateTitle: { ...theme.type.h2, color: theme.colors.text, marginBottom: 6, textAlign: 'center' },
  stateMessage: {
    ...theme.type.bodySm,
    color: theme.colors.textMuted,
    textAlign: 'center',
    marginBottom: 14,
    maxWidth: 400,
  },
  retryBtn: { minWidth: 156, marginTop: 4 },

  // Settings Modal Inputs
  modalInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: theme.colors.text,
    marginBottom: 10,
    minHeight: 50,
  },
  quickIpBtn: {
    minHeight: 44,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    borderRadius: theme.radius.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickIpText: { fontSize: 13, fontWeight: '700', color: primary },
  testStatusText: {
    fontSize: 13,
    fontWeight: '600',
    padding: 10,
    borderRadius: theme.radius.sm,
    marginBottom: 6,
    textAlign: 'center',
  },
  testSuccess: { backgroundColor: theme.colors.successSoft, color: theme.colors.success },
  testFail: { backgroundColor: theme.colors.dangerSoft, color: theme.colors.danger },
});

// Week 12 & Week 14: SafeAreaProvider, AppErrorBoundary, AuthProvider, dan ToastProvider membungkus seluruh aplikasi.
export default function App() {
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <AuthProvider>
          <ToastProvider>
            <AppContent />
          </ToastProvider>
        </AuthProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}
