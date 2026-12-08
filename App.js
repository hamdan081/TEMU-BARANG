/**
 * TemuBarang — project terpadu Mobile Programming Week 1–7 dan Week 9–12.
 * Week 1–3: perancangan aplikasi, React Native UI, autentikasi dan keamanan sesi.
 * Week 4–5: Barang DTO, REST API, JWT, protected endpoint, refresh token dan logout.
 * Week 6: error state, loading, retry dan penanganan koneksi offline.
 * Week 7: sensor gerak untuk fitur keamanan meja.
 * Week 11: registrasi Expo Push Token, pengiriman push dari backend, dan respons tap notifikasi.
 * Week 12: global state dengan Context API, preferensi persisten, dan AppState lifecycle.
 * Week 9: GET, POST, PATCH, loading, error handling dan refresh pada laporan barang.
 * Week 10: GPS, peta laporan, reverse geocoding, geofencing dan optimasi baterai.
 */
import React,{Profiler,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import { addBoundedItem, createPerformanceTracker, formatProfilerLog } from './utils/performanceMonitor.mjs';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import useAppLifecycle from './hooks/useAppLifecycle';
import { getDisplayNameForUser } from './utils/preferences.mjs';
import { formatLifecycleTime, getAppStateLabel, getForegroundRefreshDecision, getForegroundRefreshLabel, isOnlineNetworkState } from './utils/appLifecycle.mjs';
import { DETAIL_NOTIFICATION_TYPES, NOTIFICATION_SOURCES, getForegroundNotificationMessage, getNotificationData, getNotificationResponseKey, getNotificationSourceLabel, isDefaultNotificationAction, parseNotificationPayload, resolveNotificationTarget } from './utils/notificationRouting.mjs';
import { Ionicons } from '@expo/vector-icons';
import { theme } from './theme';
import {
  ActivityIndicator,Alert,FlatList,Image,KeyboardAvoidingView,Modal,Platform,
  Pressable,SafeAreaView,ScrollView,StatusBar,StyleSheet,
  Text,TextInput,useWindowDimensions,View
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import NetInfo from '@react-native-community/netinfo';
import Header from './components/Header';
import SearchBar from './components/SearchBar';
import ActionMenu from './components/ActionMenu';
import CategoryList from './components/CategoryList';
import LatestItems from './components/LatestItems';
import BottomNav from './components/BottomNav';
import ItemCard from './components/ItemCard';
import SensorScreen from './components/sensors/SensorScreen';
import LocationScreen from './components/LocationScreen';
import ReportLocationPicker from './components/ReportLocationPicker';
import {findPotentialMatches} from './utils/barangMatching.mjs';
import {getCurrentLocationWithAddress} from './services/location';
import {categories,handlingStatuses,reportTypes} from './models/Barang';
import {API_BASE_URL,ApiError,registerUser,loginWithAPI,getProfile,logoutAPI,fetchBarang,createBarang,claimFoundBarang,updateBarang,deleteBarang,reportBarang,markReturned,uploadPhoto,resolveImageUrl,refreshAccessToken,setApiBaseUrl,getApiBaseUrl,getAutoDetectedHost} from './services/api';
import {clearSession,getToken,saveSession,savePreference,getPreference,saveApiUrl,getSavedApiUrl} from './storage/session';
import {registerForPushNotifications,syncSavedPushRegistration,sendTestPushNotification,configureForegroundNotificationHandler,subscribeToNotificationEvents,getColdStartNotificationResponse,clearHandledNotificationResponse} from './services/notifications';

// Week 11 Task 03: Notifications.setNotificationHandler() dipasang sekali sebelum komponen dirender
// agar notifikasi tetap tampil sebagai banner ketika aplikasi berada di foreground.
configureForegroundNotificationHandler();

const primary=theme.colors.primary;
const blankForm={nama:'',kategori:'Elektronik',lokasi:'',deskripsi:'',jenisLaporan:'Hilang',image:'',verificationSecret:'',latitude:null,longitude:null,accuracy:null,alamat:''};

function UIButton({title,onPress,secondary=false,disabled=false,danger=false,loading=false,style,accessibilityLabel,accessibilityHint}){
 return <Pressable onPress={onPress} disabled={disabled||loading} accessibilityRole="button" accessibilityLabel={accessibilityLabel || title}
  accessibilityHint={accessibilityHint}
  accessibilityState={{disabled:disabled||loading,busy:loading}} style={[styles.button,secondary&&styles.outline,danger&&styles.danger,(disabled||loading)&&styles.disabled,style]}>
  <View style={styles.buttonInner}>
   {loading&&<ActivityIndicator size="small" color={secondary?primary:'#FFFFFF'}/>}
   <Text style={[styles.buttonText,secondary&&styles.outlineText]}>{title}</Text>
  </View>
 </Pressable>;
}
function Field({label,value,onChangeText,placeholder,secret=false,multiline=false,autoCapitalize='sentences',keyboardType='default'}){
 const [visible,setVisible]=useState(false);
 return <View style={styles.field}>
  <Text style={styles.label}>{label}</Text>
  <View style={styles.inputRow}>
   <TextInput accessibilityLabel={label} placeholder={placeholder||label} placeholderTextColor="#7C8798" style={[styles.input,multiline&&styles.multiline]}
    value={value} onChangeText={onChangeText} secureTextEntry={secret&&!visible} multiline={multiline}
    autoCapitalize={autoCapitalize} keyboardType={keyboardType} autoCorrect={!secret} />
   {secret&&<Pressable onPress={()=>setVisible(!visible)} accessibilityRole="button" accessibilityLabel={visible?`Sembunyikan ${label}`:`Tampilkan ${label}`} style={styles.eye}><Text style={styles.eyeText}>{visible?'Sembunyikan':'Lihat'}</Text></Pressable>}
  </View>
 </View>;
}
function StatusMessage({message,error=false}){
 if(!message)return null;
 return <Text accessibilityLiveRegion="polite" style={[styles.message,error?styles.error:styles.success]}>{message}</Text>;
}
function Choice({label,selected,onPress,disabled=false}){
 return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected,disabled}} style={[styles.choice,selected&&styles.choiceOn,disabled&&styles.disabled]}><Text style={[styles.choiceText,selected&&styles.choiceTextOn]}>{label}</Text></Pressable>;
}

function getFollowUpInfo(item,currentUserId){
 const isOwner=Number(item.ownerId)===Number(currentUserId);
 if(isOwner&&item.jenisLaporan==='Hilang'&&item.status==='Menunggu Pengambilan')return {title:'Konfirmasi barang telah diterima',description:'Ciri barang sudah diverifikasi. Setelah barang benar-benar diterima, konfirmasikan pengembaliannya.',button:'Konfirmasi Pengembalian',kind:'confirm'};
 if(isOwner&&item.status==='Belum Ditemukan')return {title:'Pantau laporan kehilangan',description:'Laporan masih aktif. Periksa informasi terbaru dan pantau jika ada laporan temuan yang cocok.',button:'Lihat Laporan',kind:'detail'};
 if(isOwner&&item.status==='Menunggu Pemilik')return {title:'Menunggu pemilik barang',description:'Barang sudah dilaporkan ditemukan. Tunggu pemilik melakukan verifikasi ciri khusus.',button:'Lihat Laporan',kind:'detail'};
 if(!isOwner&&item.status==='Menunggu Pemilik')return {title:'Periksa kecocokan barang temuan',description:'Jika barang ini milikmu, buka detail dan masukkan ciri khusus untuk memulai verifikasi.',button:'Periksa & Verifikasi',kind:'verify'};
 if(!isOwner&&item.status==='Belum Ditemukan')return {title:'Laporan kehilangan pengguna lain',description:'Periksa informasi laporan. Hanya pemilik laporan yang dapat mengajukan pencocokan dan klaim barang temuan.',button:'Lihat Laporan',kind:'detail'};
 return {title:'Pengambilan sedang diproses',description:'Verifikasi sudah berhasil. Tunggu pelapor mengonfirmasi bahwa barang telah diterima.',button:'Lihat Laporan',kind:'detail'};
}

function getHandlingDescription(item){
 switch(item.status){
  case 'Belum Ditemukan': return 'Laporan kehilangan sudah tercatat dan masih menunggu informasi barang ditemukan.';
  case 'Menunggu Pemilik': return 'Barang sudah dilaporkan ditemukan dan sedang menunggu pemilik mengenali ciri khususnya.';
  case 'Menunggu Pengambilan': return 'Ciri barang sudah cocok. Pengambilan menunggu konfirmasi dari pelapor.';
  case 'Selesai Dikembalikan': return 'Barang telah dikonfirmasi kembali kepada pemilik. Laporan selesai.';
  default: return 'Perkembangan laporan akan diperbarui setelah ada tindakan berikutnya.';
 }
}

// Week 6 Task 02: Loading State dengan ActivityIndicator & teks "Memuat data barang..."
function LoadingStateView({message='Memuat data barang...'}){
 return <View style={styles.stateContainer} accessibilityRole="progressbar" accessibilityLabel={message}>
  <ActivityIndicator size="large" color={primary}/>
  <Text style={styles.stateText}>{message}</Text>
 </View>;
}

// Week 6 Task 02 & Task 03: Error State & Offline State terpadu dengan Tombol Coba Lagi
function ErrorStateView({error,onRetry,retrying=false,isOffline=false}){
 const isTimeout = Boolean(error?.isTimeout);
 const isNetErr = Boolean(error?.isNetworkError || error?.status === 0);

 let title = 'Gagal Mengambil Data';
 let msg = error?.message || 'Gagal mengambil data barang. Silakan coba lagi.';
 let icon = '⚠️';

 if (isOffline) {
  icon = '📡🚫';
  title = 'Tidak Ada Koneksi Internet';
  msg = 'Periksa koneksi Anda dan coba lagi.';
 } else if (isTimeout) {
  icon = '⏱️';
  title = 'Koneksi Waktu Habis';
  msg = 'Server membutuhkan waktu terlalu lama untuk merespons. Periksa koneksi Anda dan coba lagi.';
 } else if (isNetErr) {
  icon = '🔌';
  title = 'Server Tidak Terjangkau';
  msg = 'Perangkat terhubung ke jaringan, tetapi server API TemuBarang tidak dapat dijangkau. Pastikan server lokal aktif.';
 } else if (error?.status >= 500) {
  icon = '🖥️';
  title = 'Gangguan Server';
  msg = error?.message || 'Terjadi kesalahan pada server (5xx). Silakan coba lagi nanti.';
 } else if (error?.status >= 400) {
  icon = '⚠️';
  title = 'Permintaan Gagal';
  msg = error?.message || 'Permintaan tidak dapat diproses oleh server.';
 }

 return <View style={styles.stateContainer} accessibilityLiveRegion="polite">
  <Text style={styles.stateIcon}>{icon}</Text>
  <Text style={styles.stateTitle} accessibilityRole="header">{title}</Text>
  <Text style={styles.stateMessage}>{msg}</Text>
  {onRetry && (
   <UIButton
    title={retrying ? 'Memproses...' : 'Coba Lagi'}
    onPress={onRetry}
    disabled={retrying}
    accessibilityLabel="Coba Lagi"
    accessibilityHint="Mencoba kembali mengambil data barang dari server setelah koneksi aktif"
    style={styles.retryBtn}
   />
  )}
 </View>;
}

// Week 6 Task 02: Empty State ("Belum ada laporan barang.") yang dibedakan dari Error State
function EmptyStateView({title='Belum Ada Barang',message='Belum ada laporan barang.'}){
 return <View style={styles.stateContainer}>
  <Text style={styles.stateIcon}>📦</Text>
  <Text style={styles.stateTitle} accessibilityRole="header">{title}</Text>
  <Text style={styles.stateMessage}>{message}</Text>
 </View>;
}

function AppContent(){
 const {width}=useWindowDimensions();
 const {authUser,setAuthUser,displayName,setDisplayName}=useAuth();
 const wide=width>=760;
 const [screen,setScreen]=useState('login');
 const [booting,setBooting]=useState(true);
 const [busy,setBusy]=useState(false);
 const [locationBusy,setLocationBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const [items,setItems]=useState([]);
 const itemsRequestIdRef=useRef(0);
 const [loadingItems,setLoadingItems]=useState(false);
 const [itemsError,setItemsError]=useState('');
 const [itemsErrorObj,setItemsErrorObj]=useState(null);
 const [isOnline,setIsOnline]=useState(true);
 const [search,setSearch]=useState('');
 const [category,setCategory]=useState('Semua');
 const [statusFilter,setStatusFilter]=useState('Semua');
 const [typeFilter,setTypeFilter]=useState('Semua');
 const [selected,setSelected]=useState(null);
 const [form,setForm]=useState(blankForm);
 const [editingReportId,setEditingReportId]=useState(null);
 const [showLocationPicker,setShowLocationPicker]=useState(false);
 const [claimLostReportId,setClaimLostReportId]=useState(null);
 const [showFlagModal,setShowFlagModal]=useState(false);
 const [flagTarget,setFlagTarget]=useState(null);
 const [flagReason,setFlagReason]=useState('Informasi palsu');
 const [selectedImage,setSelectedImage]=useState(null);
 const [selectedImageBase64,setSelectedImageBase64]=useState(null);
 const [claimAnswer,setClaimAnswer]=useState('');
 const [authForm,setAuthForm]=useState({name:'',email:'',password:'',confirm:''});
 const [compactMode,setCompactMode]=useState(false);
 const [displayNameDraft,setDisplayNameDraft]=useState('');
 const [preferenceBusy,setPreferenceBusy]=useState(false);
 const [showSettings,setShowSettings]=useState(false);
 const [customApiUrl,setCustomApiUrl]=useState(getApiBaseUrl()||'');
 const [testingConnection,setTestingConnection]=useState(false);
 const [testStatus,setTestStatus]=useState('');
 const [pushStatus,setPushStatus]=useState('Belum diaktifkan');
 const [pushBusy,setPushBusy]=useState(false);
 const [pushError,setPushError]=useState('');
 const pendingNotificationRef=useRef(null);
 const handledNotificationIdsRef=useRef(new Set());
 const isMountedRef=useRef(true);
 const testConnectionAbortRef=useRef(null);
 const testConnectionTimerRef=useRef(null);
 const notificationHandlersRef=useRef({});
 const [lastNotificationEvent,setLastNotificationEvent]=useState(null);
 const [foregroundSync,setForegroundSync]=useState({reason:null,at:null});
 const perfTrackerRef=useRef(null);
 if(!perfTrackerRef.current)perfTrackerRef.current=createPerformanceTracker();
 const [perfSummary,setPerfSummary]=useState(()=>({totalRenders:0,slowRenders:0,avgDurationMs:0,maxDurationMs:0,lastDurationMs:0}));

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

 const onProfilerRender = useCallback((id, phase, actualDuration, baseDuration) => {
  const entry = perfTrackerRef.current.recordRender({ id, phase, actualDuration, baseDuration });
  if (typeof __DEV__ !== 'undefined' && __DEV__ && entry.isSlow) {
   console.log(formatProfilerLog(entry));
  }
 }, []);

 const refreshPerfSummary = useCallback(() => {
  setPerfSummary(perfTrackerRef.current.getSummary());
 }, []);

 const resetPerfSummary = useCallback(() => {
  perfTrackerRef.current.reset();
  setPerfSummary(perfTrackerRef.current.getSummary());
 }, []);

 // Draft mengikuti nama global ketika akun dipulihkan atau berganti.
 useEffect(() => {
  setDisplayNameDraft(displayName || authUser?.name || '');
 }, [displayName, authUser?.name]);

 useEffect(() => {
  // Week 6 Task 03: Listener status koneksi jaringan via NetInfo
  const unsubscribe = NetInfo.addEventListener(state => {
   const online = Boolean(state.isConnected && state.isInternetReachable !== false);
   setIsOnline(online);
  });
  NetInfo.fetch().then(state => {
   const online = Boolean(state.isConnected && state.isInternetReachable !== false);
   setIsOnline(online);
  }).catch(() => {});
  return () => unsubscribe();
 }, []);

 const pickFromGallery=async()=>{
  try{
   const perm=await ImagePicker.requestMediaLibraryPermissionsAsync();
   if(!perm.granted){
    Alert.alert('Izin Galeri Ditolak','Aplikasi memerlukan izin galeri untuk memilih foto barang.');
    return;
   }
   const result=await ImagePicker.launchImageLibraryAsync({
    mediaTypes:['images'],
    allowsEditing:true,
    aspect:[4,3],
    quality:0.6,
    base64:true,
   });
   if(!result.canceled&&result.assets&&result.assets.length>0){
    setSelectedImage(result.assets[0].uri);
    setSelectedImageBase64(result.assets[0].base64||null);
    setError('');
   }
  }catch(e){
   setError('Gagal membuka galeri: '+(e.message||'Kesalahan sistem'));
  }
 };

 const takePhoto=async()=>{
  try{
   const perm=await ImagePicker.requestCameraPermissionsAsync();
   if(!perm.granted){
    Alert.alert('Izin Kamera Ditolak','Aplikasi memerlukan izin kamera untuk mengambil foto barang.');
    return;
   }
   const result=await ImagePicker.launchCameraAsync({
    mediaTypes:['images'],
    allowsEditing:true,
    aspect:[4,3],
    quality:0.6,
    base64:true,
   });
   if(!result.canceled&&result.assets&&result.assets.length>0){
    setSelectedImage(result.assets[0].uri);
    setSelectedImageBase64(result.assets[0].base64||null);
    setError('');
   }
  }catch(e){
   setError('Gagal membuka kamera: '+(e.message||'Kesalahan sistem'));
  }
 };

 const changePhotoChoice=()=>{
  Alert.alert(
   'Ganti Foto Barang',
   'Pilih sumber foto baru:',
   [
    {text:'Pilih dari Galeri',onPress:pickFromGallery},
    {text:'Ambil Foto (Kamera)',onPress:takePhoto},
    {text:'Batal',style:'cancel'}
   ]
  );
 };

 const authenticated=Boolean(authUser);
 const handleUnauthorized=useCallback(async()=>{
  await clearSession().catch(()=>{});
  setAuthUser(null);setItems([]);setSelected(null);setLoadingItems(false);setScreen('login');
  setError('Sesi tidak valid atau sudah berakhir. Silakan login kembali.');
 },[]);
 const guarded=useCallback(async(promise)=>{
  try{return await promise();}
  catch(e){if(e.status===401)await handleUnauthorized();throw e;}
 },[handleUnauthorized]);

 // Week 9: GET /barang menggunakan async/await, useEffect, loading, Alert, dan cancellation.
 // requestId mencegah respons lama menimpa hasil request yang lebih baru.
 const refreshItems=useCallback(async({signal,notifyOnError=false}={})=>{
  const requestId=++itemsRequestIdRef.current;
  setLoadingItems(true);setItemsError('');setItemsErrorObj(null);
  try {
   const list=await guarded(()=>fetchBarang({signal}));
   if(signal?.aborted||requestId!==itemsRequestIdRef.current)return [];
   setItems(list);
   return list;
  }catch(e){
   if(signal?.aborted||e?.name==='AbortError'||requestId!==itemsRequestIdRef.current)return [];
   if(e.status!==401){
    const errorMessage=e.message||'Gagal mengambil data barang. Silakan coba lagi.';
    setItemsError(errorMessage);
    setItemsErrorObj(e);
    if(notifyOnError)Alert.alert('Gagal Memuat Laporan',errorMessage);
   }
   return [];
  }finally{
   // Jangan setState setelah effect dibersihkan; logout membersihkan loading state secara eksplisit.
   if(requestId===itemsRequestIdRef.current&&!signal?.aborted)setLoadingItems(false);
  }
 },[guarded]);

 // Week 12 Task 03: ketika aplikasi kembali active, periksa koneksi internet terlebih dahulu.
 // Daftar laporan hanya dimuat ulang jika pengguna sudah login dan perangkat online.
 const refreshOnForeground=useCallback(async()=>{
  let online=false;
  try{
   online=isOnlineNetworkState(await NetInfo.fetch());
   setIsOnline(online);
  }catch{}
  const decision=getForegroundRefreshDecision({authenticated,online,loading:loadingItems});
  setForegroundSync({reason:decision.reason,at:Date.now()});
  if(decision.shouldRefresh)await refreshItems();
 },[authenticated,loadingItems,refreshItems]);
 const {appState,previousAppState,lastChangedAt}=useAppLifecycle({onForeground:refreshOnForeground});

 // Week 6 Task 02 & Task 03: Retry mechanism dengan pencegahan request ganda dan pengecekan koneksi
 const handleRetry=useCallback(async()=>{
  if(loadingItems)return; // Cegah request ganda (TEST 08)
  try {
   const state = await NetInfo.fetch();
   const online = Boolean(state.isConnected && state.isInternetReachable !== false);
   setIsOnline(online);
   if (!online) {
    Alert.alert('Tidak Ada Koneksi Internet', 'Periksa koneksi Anda dan coba lagi.');
    return;
   }
  } catch {}
  await refreshItems({notifyOnError:true});
 },[loadingItems,refreshItems]);

 // Week 5 Task 03: Session Management (checkSession & restoreSession)
 const checkSession = useCallback(async () => {
  try {
   const token = await getToken();
   if (!token) return null;
   // Jangan menganggap token pasti valid hanya karena tersimpan di SecureStore.
   // Validasi token langsung ke endpoint backend GET /me.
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
    const restoredDisplayName=getDisplayNameForUser(preferences,validUser);
    setAuthUser(validUser);
    setDisplayName(restoredDisplayName);
    setDisplayNameDraft(restoredDisplayName);
    setScreen('home');
   } else {
    setAuthUser(null);
    setScreen('login');
   }
  } catch (e) {
   await clearSession().catch(() => {});
   setAuthUser(null);
   setScreen('login');
   setError('Tidak dapat memeriksa sesi. Hubungkan kembali ke API dan login.');
  } finally {
   setBooting(false);
  }
 }, [checkSession]);

 useEffect(() => {
  restoreSession();
 }, [restoreSession]);
 // Week 9: useEffect memuat GET setelah sesi pulih dan membatalkan request saat sesi/App dilepas.
 useEffect(()=>{
  if(!authenticated)return undefined;
  const controller=new AbortController();
  refreshItems({signal:controller.signal});
  return ()=>controller.abort();
 },[authenticated,refreshItems]);
 // Week 11 Task 01: daftarkan ulang token yang pernah disetujui tanpa meminta izin berulang.
 useEffect(() => {
  if (!authenticated) {
   setPushStatus('Belum diaktifkan');
   return undefined;
  }
  let active = true;
  syncSavedPushRegistration().then(result => {
   if (!active) return;
   setPushStatus(result.status === 'registered' ? 'Aktif' : result.status === 'permission-denied' ? 'Izin notifikasi tidak aktif' : 'Belum diaktifkan');
  }).catch(() => {
   if (active) setPushStatus('Belum tersinkronisasi');
  });
  return () => { active = false; };
 }, [authenticated]);

 // Week 11 Task 03: payload `type` + `barangId` menentukan tujuan navigasi.
 // Jika sesi belum pulih (cold start) atau pengguna belum login, payload disimpan lalu diproses setelah login.
 const handleNotificationData = useCallback(async data => {
  const target = resolveNotificationTarget(data, { currentUserId: authUser?.id });
  if (target.action === 'wait-auth') {
   pendingNotificationRef.current = data;
   return;
  }
  if (target.action === 'ignore') return;
  if (target.action === 'home') {
   setSelected(null);
   setScreen('home');
   setError('');
   setMessage('Notifikasi uji dari backend berhasil dibuka.');
   return;
  }
  try {
   // Ambil data terbaru langsung agar request ini tidak dibatalkan oleh refresh lain (mis. AppState active).
   const latestItems = await guarded(() => fetchBarang());
   const list = Array.isArray(latestItems) ? latestItems : [];
   setItems(list);
   const report = list.find(item => Number(item.id) === target.barangId);
   if (report) {
    setSelected(report);
    setScreen('detail');
    setError('');
    setMessage('Laporan dibuka dari notifikasi TemuBarang.');
   } else {
    setSelected(null);
    setScreen('list');
    setMessage('Laporan dari notifikasi tidak ditemukan atau sudah tidak tersedia.');
   }
  } catch (notificationError) {
   if (notificationError?.status === 401) return;
   setScreen('list');
   setError('Tidak dapat membuka laporan dari notifikasi. Periksa koneksi dan coba lagi.');
  }
 }, [authUser, guarded]);

 // Tap notifikasi (background) maupun respons cold start masuk ke handler yang sama.
 const handleNotificationResponse = useCallback(async (response, source) => {
  if (!response || !isDefaultNotificationAction(response)) return;
  const responseKey = getNotificationResponseKey(response);
  if (responseKey && handledNotificationIdsRef.current.has(responseKey)) return;
  if (responseKey) addBoundedItem(handledNotificationIdsRef.current, responseKey, 200);
  const data = getNotificationData(response);
  setLastNotificationEvent({ source, type: parseNotificationPayload(data)?.type || 'tidak dikenal', at: Date.now() });
  await handleNotificationData(data);
  // Respons sudah ditangani: jangan diproses ulang ketika aplikasi dibuka berikutnya.
  clearHandledNotificationResponse();
 }, [handleNotificationData]);

 // Foreground: notifikasi tampil via setNotificationHandler, lalu aplikasi memberi pesan dan menyegarkan daftar.
 const handleForegroundNotification = useCallback(notification => {
  const data = getNotificationData(notification);
  const payload = parseNotificationPayload(data);
  if (!payload) return;
  if (authUser && payload.recipientUserId && payload.recipientUserId !== Number(authUser.id)) return;
  setLastNotificationEvent({ source: NOTIFICATION_SOURCES.FOREGROUND, type: payload.type, at: Date.now() });
  const foregroundMessage = getForegroundNotificationMessage(data);
  if (foregroundMessage) { setError(''); setMessage(foregroundMessage); }
  // Pengguna tidak dipindahkan paksa; daftar laporan cukup diperbarui di belakang layar.
  if (authUser && DETAIL_NOTIFICATION_TYPES.includes(payload.type)) refreshItems();
 }, [authUser, refreshItems]);

 // Handler terbaru disimpan di ref agar listener cukup dipasang sekali (tanpa subscribe ulang tiap render).
 notificationHandlersRef.current = { onReceived: handleForegroundNotification, onResponse: handleNotificationResponse };

 useEffect(() => {
  const unsubscribe = subscribeToNotificationEvents({
   onReceived: notification => notificationHandlersRef.current.onReceived?.(notification),
   onResponse: response => notificationHandlersRef.current.onResponse?.(response, NOTIFICATION_SOURCES.BACKGROUND),
  });
  // Cold start: aplikasi dibuka dari notifikasi setelah prosesnya dihentikan.
  let cancelled = false;
  getColdStartNotificationResponse().then(response => {
   if (!cancelled && response) notificationHandlersRef.current.onResponse?.(response, NOTIFICATION_SOURCES.COLD_START);
  });
  // Cleanup: subscribeToNotificationEvents memanggil .remove() pada kedua listener.
  return () => {
   cancelled = true;
   unsubscribe();
  };
 }, []);

 useEffect(() => {
  if (authenticated && pendingNotificationRef.current) {
   const pending = pendingNotificationRef.current;
   pendingNotificationRef.current = null;
   handleNotificationData(pending);
  }
 }, [authenticated, handleNotificationData]);

 const changeAuth=(key,value)=>{setAuthForm(current=>({...current,[key]:value}));setError('');};
 const handleSaveApiUrl=async()=>{
  const trimmed=customApiUrl.trim().replace(/\/$/,'');
  if(!trimmed){
   Alert.alert('URL Kosong','Masukkan URL server API (contoh: http://192.168.31.52:4000)');
   return;
  }
  setApiBaseUrl(trimmed);
  await saveApiUrl(trimmed);
  setShowSettings(false);
  setError('');
  setMessage('Alamat server API berhasil diperbarui.');
 };
 const handleTestConnection=async()=>{
  const target=(customApiUrl||'').trim().replace(/\/$/,'');
  if(!target){setTestStatus('❌ Masukkan URL server terlebih dahulu.');return;}
  if(testConnectionTimerRef.current){clearTimeout(testConnectionTimerRef.current);testConnectionTimerRef.current=null;}
  if(testConnectionAbortRef.current){testConnectionAbortRef.current.abort();testConnectionAbortRef.current=null;}
  setTestingConnection(true);
  setTestStatus('⏳ Menguji koneksi...');
  const controller=new AbortController();
  testConnectionAbortRef.current=controller;
  testConnectionTimerRef.current=setTimeout(()=>controller.abort(),4000);
  try{
   const res=await fetch(`${target}/barang`,{signal:controller.signal});
   if(!isMountedRef.current)return;
   if(res.status===401||res.status===200||res.ok){
    setTestStatus('✅ Berhasil terhubung ke server TemuBarang!');
   }else{
    setTestStatus(`⚠️ Server merespons (HTTP ${res.status})`);
   }
  }catch(err){
   if(!isMountedRef.current)return;
   setTestStatus('❌ Gagal terhubung. Pastikan laptop & HP di Wi-Fi yang sama dan server aktif.');
  }finally{
   if(testConnectionTimerRef.current){clearTimeout(testConnectionTimerRef.current);testConnectionTimerRef.current=null;}
   if(testConnectionAbortRef.current===controller)testConnectionAbortRef.current=null;
   if(isMountedRef.current)setTestingConnection(false);
  }
 };
 const doRegister=async()=>{
  const {name,email,password,confirm}=authForm;
  if(!name.trim()||!email.trim()||!password){setError('Nama, email, dan password wajib diisi.');return;}
  if(!/^\S+@\S+\.\S+$/.test(email.trim())){setError('Format email tidak valid.');return;}
  if(password.length<8){setError('Password minimal 8 karakter.');return;}
  if(password!==confirm){setError('Konfirmasi password tidak cocok.');return;}
  setBusy(true);setError('');
  try{
   await registerUser(name.trim(),email.trim().toLowerCase(),password);
   setAuthForm({name:'',email:email.trim().toLowerCase(),password:'',confirm:''});
   setScreen('login');setMessage('Akun berhasil dibuat. Silakan masuk.');
  }catch(e){setError(e.message);}finally{setBusy(false);}
 };
 // Week 5 Task 01 & 03: Token Authentication & Refresh Token (simpan access_token & refresh_token di SecureStore)
 const doLogin=async()=>{
  if(!authForm.email.trim()||!authForm.password){setError('Email dan password wajib diisi.');return;}
  setBusy(true);setError('');setMessage('');
  try{
   const result=await loginWithAPI(authForm.email.trim().toLowerCase(),authForm.password);
   if(!result.access_token||!result.user)throw new Error('Server tidak memberikan token dan profil yang valid.');
   await saveSession(result.access_token,result.user,result.refresh_token);
   const preferences=await getPreference();
   const nextDisplayName=getDisplayNameForUser(preferences,result.user);
   setAuthForm({name:'',email:'',password:'',confirm:''});
   setAuthUser(result.user);
   setDisplayName(nextDisplayName);
   setDisplayNameDraft(nextDisplayName);
   setScreen('home');
  }catch(e){setError(e.message||'Login gagal.');}finally{setBusy(false);}
 };
 // Week 5 Task 03: Demonstrasi pembaruan access token secara manual di profil
 const handleDemoRefresh=async()=>{
  setBusy(true);setError('');setMessage('');
  try{
   await refreshAccessToken();
   setMessage('Demonstrasi: Access token berhasil di-refresh & dirotasi!');
   Alert.alert('Sukses Refresh Token','Access token baru berhasil diterbitkan server dan disimpan di Expo SecureStore.');
  }catch(e){setError(e.message||'Gagal memperbarui token.');}finally{setBusy(false);}
 };
 // Week 11 Task 01 & 02: opt-in izin perangkat dan pengiriman notifikasi uji dari backend.
 const handlePushAction = async () => {
  setPushBusy(true);setPushError('');
  try {
   if (pushStatus === 'Aktif') {
    const result = await sendTestPushNotification();
    Alert.alert('Notifikasi Uji Dikirim', `${result.message || 'Backend telah mengirim notifikasi.'}\nPerangkat terdaftar: ${result.registeredDevices || 0}`);
   } else {
    const result = await registerForPushNotifications({ requestPermission: true });
    if (result.status === 'registered') {
     setPushStatus('Aktif');
     Alert.alert('Notifikasi Aktif', 'Perangkat berhasil didaftarkan. TemuBarang akan mengirim notifikasi saat ada laporan yang mungkin cocok.');
    } else if (result.status === 'permission-denied') {
     setPushStatus('Izin notifikasi ditolak');
     setPushError(result.canAskAgain === false ? 'Izin ditolak permanen. Aktifkan notifikasi TemuBarang melalui pengaturan perangkat.' : 'Izin notifikasi belum diberikan. Kamu dapat mencoba lagi.');
    } else if (result.status === 'missing-project-id') {
     setPushError('EAS Project ID belum dikonfigurasi. Jalankan `eas project:init`, lalu isi EXPO_PUBLIC_EAS_PROJECT_ID pada file .env dan buat development build.');
    } else {
     setPushError('Push Notification memerlukan perangkat fisik Android atau iOS.');
    }
   }
  } catch (notificationError) {
   setPushError(notificationError?.message || 'Gagal mengaktifkan Push Notification.');
  } finally { setPushBusy(false); }
 };

 // Week 12 Task 01: ubah satu nilai global yang dipakai Header/Home, Profile, dan Settings.
 // Nama ini hanya preferensi tampilan perangkat, tidak mengubah nama akun di backend.
 const handleSaveDisplayName=async()=>{
  const nextName=displayNameDraft.trim().slice(0,60);
  if(!nextName){setError('Nama tampilan tidak boleh kosong.');return;}
  setPreferenceBusy(true);setError('');
  try{
   const currentPreferences=await getPreference();
   await savePreference({
    ...currentPreferences,
    compactMode,
    displayName:nextName,
    displayNameUserId:authUser?.id??null,
   });
   setDisplayName(nextName);
   setMessage('Nama tampilan tersimpan dan diperbarui di Beranda, Profil, serta Pengaturan.');
  }catch{setError('Gagal menyimpan nama tampilan. Silakan coba lagi.');}
  finally{setPreferenceBusy(false);}
 };

 // Week 12 Task 02: simpan preferensi dan perbarui UI setelah AsyncStorage berhasil ditulis.
 const handleToggleCompactMode=async()=>{
  const next=!compactMode;
  setPreferenceBusy(true);setError('');
  try{
   const currentPreferences=await getPreference();
   await savePreference({...currentPreferences,compactMode:next});
   setCompactMode(next);
   setMessage(`Mode ringkas ${next?'diaktifkan':'dinonaktifkan'} dan tersimpan.`);
  }catch{setError('Gagal menyimpan preferensi tampilan. Silakan coba lagi.');}
  finally{setPreferenceBusy(false);}
 };

 // Week 5 Task 03: Session Management (logout)
 const logout = async () => {
  setBusy(true);
  setError('');
  let remoteFailed = false;
  try {
   // 1. Cabut token pada server (revokasi jti token)
   await logoutAPI();
  } catch (e) {
   remoteFailed = true;
  }
  try {
   // 2. Hapus access token dari SecureStore dan profil dari AsyncStorage
   await clearSession();
  } catch (e) {
   setError('Gagal menghapus sesi lokal. Coba kembali.');
   setBusy(false);
   return;
  }
  // 3. Bersihkan protected data dan cache dari memory
  setAuthUser(null);
  setItems([]);
  setSelected(null);
  setLoadingItems(false);
  // 4. Ubah status dan arahkan ke login (isAuthenticated false, tidak bisa back ke Home)
  setScreen('login');
  setAuthForm({ name: '', email: '', password: '', confirm: '' });
  setMessage(
   remoteFailed
    ? 'Keluar dari perangkat ini; server tidak terjangkau, token lama akan kedaluwarsa.'
    : 'Kamu berhasil keluar dari akun.'
  );
  setBusy(false);
 };
 const doLogout = logout;
 const navigate=target=>{setScreen(target);setError('');setMessage('');};
 const selectItem=item=>{setSelected(item);navigate('detail');};
 const startReport=jenisLaporan=>{setEditingReportId(null);setForm({...blankForm,jenisLaporan});setSelectedImage(null);setSelectedImageBase64(null);setError('');setMessage('');navigate('report');};
 const changeReport=(key,value)=>setForm(previous=>key==='lokasi'?({...previous,lokasi:value,alamat:'',latitude:null,longitude:null,accuracy:null}):key==='jenisLaporan'?({...previous,jenisLaporan:value,verificationSecret:value==='Ditemukan'?'':previous.verificationSecret}):({...previous,[key]:value}));
 const startEditReport=target=>{
  if(!target||Number(target.ownerId)!==Number(authUser?.id)||target.matchedReportId||target.status==='Selesai Dikembalikan')return;
  setEditingReportId(target.id);
  setForm({...blankForm,nama:target.nama,kategori:target.kategori,deskripsi:target.deskripsi,lokasi:target.lokasi,jenisLaporan:target.jenisLaporan,image:target.image||'',latitude:target.latitude??null,longitude:target.longitude??null,accuracy:target.accuracy??null,alamat:target.alamat||''});
  setSelectedImage(null);setSelectedImageBase64(null);setError('');setMessage('');navigate('report');
 };
 // Week 10 Task 01: Ambil lokasi GPS perangkat (latitude, longitude, accuracy) menggunakan expo-location.
 const captureReportLocation=async()=>{
  setLocationBusy(true);setError('');
  try{
   const location=await getCurrentLocationWithAddress();
   const readableAddress=location.address||`Koordinat ${Number(location.latitude).toFixed(6)}, ${Number(location.longitude).toFixed(6)}`;
   setForm(previous=>({
    ...previous,
    lokasi:readableAddress,
    alamat:location.address||'',
    latitude:location.latitude,
    longitude:location.longitude,
    accuracy:location.accuracy
   }));
   const accuracyMeters = Number.isFinite(location.accuracy) ? Math.round(location.accuracy) : null;
   setMessage(accuracyMeters!==null && accuracyMeters>100
    ? `Lokasi GPS diambil (Akurasi: ±${accuracyMeters}m). Akurasi cukup lebar; Anda juga dapat memilih titik pada peta untuk menyempurnakan.`
    : `Lokasi GPS berhasil diambil (Lat: ${Number(location.latitude).toFixed(5)}, Lng: ${Number(location.longitude).toFixed(5)}${accuracyMeters!==null?`, Akurasi: ±${accuracyMeters}m`:''}).`);
  }catch(locationError){
   const message=locationError?.message||'Lokasi perangkat tidak dapat diambil.';
   setError(message);
   Alert.alert('Gagal Mengambil Lokasi GPS',message);
  }finally{setLocationBusy(false);}
 };
 // Week 9: POST /barang mengirim laporan barang hilang/temuan ke backend TemuBarang.
 const submitReport=async()=>{
  const requiresSecret=!editingReportId&&form.jenisLaporan==='Hilang';
  if(!form.nama.trim()||!form.lokasi.trim()||!form.deskripsi.trim()||(requiresSecret&&form.verificationSecret.trim().length<4)){
   setError(requiresSecret?'Isi nama, lokasi, ciri-ciri, dan ciri rahasia minimal 4 karakter.':'Isi nama barang, lokasi, dan ciri-ciri barang.');
   return;
  }
  // Week 6 Task 03: Periksa koneksi internet sebelum mengirim laporan baru (cegah duplikasi dan kegagalan upload)
  try {
   const netState = await NetInfo.fetch();
   const online = Boolean(netState.isConnected && netState.isInternetReachable !== false);
   setIsOnline(online);
   if (!online) {
    setError('Tidak ada koneksi internet. Formulir dan foto Anda tetap tersimpan. Silakan periksa koneksi Anda dan coba kirim kembali.');
    return; // Formulir dan foto tetap tersimpan, tidak di-reset, dan tidak melakukan auto-resend
   }
  } catch {}

  setBusy(true);setError('');setMessage(selectedImage||selectedImageBase64?'Mengunggah foto barang...':'Menyimpan laporan...');
  try{
   let uploadedUrl='';
   if(selectedImage||selectedImageBase64){
    uploadedUrl=await guarded(()=>uploadPhoto(selectedImage,selectedImageBase64));
   }
   setMessage('Menyimpan laporan...');
   const payload={...form,image:uploadedUrl||form.image||''};
   const saved=editingReportId
    ? await guarded(()=>updateBarang(editingReportId,payload))
    : await guarded(()=>createBarang(payload));
   await refreshItems();setForm(blankForm);setSelectedImage(null);setSelectedImageBase64(null);setEditingReportId(null);setSelected(saved);setScreen('detail');
   setMessage(editingReportId?'Perubahan laporan berhasil disimpan.':uploadedUrl?'Laporan dan foto berhasil tersimpan pada server.':'Laporan tersimpan pada server.');
  }catch(e){
   if(e.status!==401){
    const errorMessage = (!isOnline || e.isNetworkError)
     ? 'Gagal mengirim laporan karena gangguan jaringan atau server tidak terjangkau. Formulir dan foto Anda tetap tersimpan.'
     : (e.message||'Gagal mengirim laporan.');
    setError(errorMessage);
    Alert.alert('Laporan Barang Gagal Dikirim', errorMessage);
   }
  }finally{setBusy(false);}
 };
 const submitClaim=async()=>{
  if(!claimLostReportId){setError('Pilih laporan kehilangan milik Anda yang ingin dipasangkan.');return;}
  if(!claimAnswer.trim()){setError('Isi ciri rahasia yang Anda masukkan saat membuat laporan kehilangan.');return;}
  if(!isOnline){setError('Tidak ada koneksi internet. Periksa koneksi Anda dan coba lagi.');return;}
  setBusy(true);setError('');setMessage('');
  try{
   const result=await guarded(()=>claimFoundBarang(selected.id,claimLostReportId,claimAnswer));
   setSelected(result.lostItem);setClaimAnswer('');setClaimLostReportId(null);
   await refreshItems();setScreen('detail');setMessage(result.message);
   Alert.alert('Klaim Berhasil',result.message);
  }catch(e){
   if(e.status!==401){
    const errorMessage=e.message||'Klaim barang belum berhasil. Periksa ciri rahasia dan coba lagi.';
    setError(errorMessage);
    Alert.alert('Klaim Barang Gagal',errorMessage);
   }
  }finally{setBusy(false);}
 };
 const handleDeleteReport=async target=>{
  if(!target?.id)return;
  setBusy(true);setError('');
  try{
   await guarded(()=>deleteBarang(target.id));
   await refreshItems();setSelected(null);navigate('list');
   Alert.alert('Laporan Dihapus','Laporan barang berhasil dihapus.');
  }catch(e){
   if(e.status!==401){const errorMessage=e.message||'Laporan tidak dapat dihapus.';setError(errorMessage);Alert.alert('Gagal Menghapus Laporan',errorMessage);}
  }finally{setBusy(false);}
 };
 const handleFlagReport=async (target,reason)=>{
  try{
   const result=await guarded(()=>reportBarang(target.id,reason));
   Alert.alert('Laporan Terkirim',result.message||'Informasi telah dikirim untuk ditinjau.');
  }catch(e){
   if(e.status!==401)Alert.alert('Tidak Dapat Mengirim Laporan',e.message||'Silakan coba lagi.');
  }
 };
 const promptFlagReport=target=>{setFlagTarget(target);setFlagReason('Informasi palsu');setShowFlagModal(true);};
 // Week 9: PATCH memperbarui status penanganan setelah verifikasi dan konfirmasi pelapor.
 const completeReturn=async(target=selected)=>{
  if(!target?.id)return;
  if(!isOnline){setError('Tidak ada koneksi internet. Periksa koneksi Anda dan coba lagi.');return;}
  setBusy(true);setError('');
  try{
   const updated=await guarded(()=>markReturned(target.id));
   if(selected?.id===target.id)setSelected(updated);
   setMessage('Pengembalian barang berhasil dikonfirmasi. Laporan selesai.');
   Alert.alert('Laporan Selesai','Pengembalian barang berhasil dikonfirmasi.');
   await refreshItems();
  }catch(e){
   if(e.status!==401){
    const errorMessage=e.message||'Status penanganan belum berhasil diperbarui. Silakan coba lagi.';
    setError(errorMessage);
    Alert.alert('Konfirmasi Pengembalian Gagal',errorMessage);
   }
  }finally{setBusy(false);}
 };
 const filtered=useMemo(()=>items.filter(item=>{
  const text=search.trim().toLocaleLowerCase('id');
  const match=!text||[item.nama,item.kategori,item.lokasi,item.deskripsi,item.jenisLaporan,item.status].some(v=>String(v||'').toLocaleLowerCase('id').includes(text));
  return match&&(category==='Semua'||item.kategori===category)&&(typeFilter==='Semua'||item.jenisLaporan===typeFilter)&&(statusFilter==='Semua'||item.status===statusFilter);
 }),[items,search,category,typeFilter,statusFilter]);
 const followUpItems=useMemo(()=>items.filter(item=>item.status!=='Selesai Dikembalikan'),[items]);
 const potentialMatches=useMemo(()=>selected?findPotentialMatches(selected,items,{viewerId:authUser?.id,threshold:30,limit:5}):[],[selected,items,authUser?.id]);
 const claimableLostReports=useMemo(()=>items.filter(item=>item.jenisLaporan==='Hilang'&&Number(item.ownerId)===Number(authUser?.id)&&item.status==='Belum Ditemukan'&&!item.matchedReportId),[items,authUser?.id]);
 const matchAlerts=useMemo(()=>claimableLostReports.flatMap(report=>findPotentialMatches(report,items,{viewerId:authUser?.id,threshold:30,limit:3}).map(match=>({lostReport:report,...match}))).slice(0,5),[claimableLostReports,items,authUser?.id]);
 const pairedReport=useMemo(()=>selected?.matchedReportId?items.find(item=>Number(item.id)===Number(selected.matchedReportId))||null:null,[selected?.matchedReportId,items]);
 const chooseCategory=cat=>{setCategory(cat);setStatusFilter('Semua');navigate('list');};
 const cover=(child)=> <View style={[styles.pageContent,{maxWidth:wide?860:600,paddingHorizontal:wide?30:18}]}>{child}</View>;

 if(booting)return <SafeAreaView style={styles.center}><ActivityIndicator size="large" color={primary}/><Text style={styles.muted}>Memeriksa sesi login...</Text></SafeAreaView>;
 if(!authenticated){
  const registering=screen==='register';
  return <Profiler id="AppMainContent" onRender={onProfilerRender}><SafeAreaView style={styles.page}><StatusBar barStyle="dark-content"/>
   <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
    <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled">
     <View style={[styles.authBox,{maxWidth:wide?520:460}]}>
      <Pressable onPress={()=>{setTestStatus('');setShowSettings(true);}} style={styles.settingsBtn} accessibilityRole="button" accessibilityLabel="Pengaturan Alamat Server API">
       <Ionicons name="settings-outline" size={21} color={primary}/>
      </Pressable>
      <View style={styles.logo}><Ionicons name="cube-outline" size={36} color={primary}/></View>
      <Text style={styles.appTitle}>TEMUBARANG</Text>
      <Text style={styles.authSubtitle}>{registering?'Buat akun baru':'Masuk untuk mencari dan melaporkan barang di kampus'}</Text>
      {!API_BASE_URL&&<StatusMessage error message="API belum dikonfigurasi. Ikuti README untuk mengisi .env dan menjalankan server."/>}
      <StatusMessage message={error} error/><StatusMessage message={message}/>
      {registering&&<Field label="Nama Lengkap" value={authForm.name} onChangeText={v=>changeAuth('name',v)} placeholder="Nama mahasiswa"/>}
      <Field label="Email" value={authForm.email} onChangeText={v=>changeAuth('email',v)} placeholder="nama@kampus.ac.id" keyboardType="email-address" autoCapitalize="none"/>
      <Field label="Password" value={authForm.password} onChangeText={v=>changeAuth('password',v)} placeholder="Minimal 8 karakter" secret autoCapitalize="none"/>
      {registering&&<Field label="Konfirmasi Password" value={authForm.confirm} onChangeText={v=>changeAuth('confirm',v)} placeholder="Ulangi password" secret autoCapitalize="none"/>}
      <UIButton title={busy?'Tunggu...':registering?'Daftar':'Masuk'} disabled={busy||!API_BASE_URL} onPress={registering?doRegister:doLogin}/>
      <Pressable accessibilityRole="button" onPress={()=>{setError('');setMessage('');setScreen(registering?'login':'register');}} style={styles.switch}>
       <Text style={styles.link}>{registering?'Sudah punya akun? Masuk':'Belum punya akun? Daftar sekarang'}</Text>
      </Pressable>
      <Text style={styles.authNote}>Akun demo praktikum tersedia pada README. Jangan gunakan password akun pribadi untuk pengujian.</Text>
     </View>
    </ScrollView>
   </KeyboardAvoidingView>
   <Modal visible={showSettings} transparent animationType="slide" onRequestClose={()=>setShowSettings(false)}>
    <View style={styles.modalOverlay}>
     <View style={[styles.modalCard,{maxWidth:wide?520:420}]}>
      <View style={styles.modalHeader}>
       <Text style={styles.modalTitle}>⚙️ Pengaturan Server API</Text>
       <Pressable onPress={()=>setShowSettings(false)} style={styles.modalCloseBtn}>
        <Text style={styles.modalCloseText}>✕</Text>
       </Pressable>
      </View>
      <Text style={styles.modalDesc}>
       Ganti alamat IP server backend jika HP dan laptop berpindah Wi-Fi:
      </Text>
      <TextInput
       value={customApiUrl}
       onChangeText={setCustomApiUrl}
       placeholder="http://192.168.31.52:4000"
       autoCapitalize="none"
       autoCorrect={false}
       keyboardType="url"
       style={styles.modalInput}
      />
      <Pressable onPress={()=>setCustomApiUrl('http://192.168.31.52:4000')} style={styles.quickIpBtn}>
       <Text style={styles.quickIpText}>⚡ Gunakan IP Wi-Fi Saat Ini (192.168.31.52)</Text>
      </Pressable>
      {!!testStatus && (
       <Text style={[styles.testStatusText, testStatus.includes('✅')?styles.testSuccess:styles.testFail]}>
        {testStatus}
       </Text>
      )}
      <View style={styles.modalActions}>
       <UIButton title={testingConnection?'Menguji...':'Tes Koneksi'} secondary disabled={testingConnection} onPress={handleTestConnection} style={{flex:1}}/>
       <UIButton title="Simpan" onPress={handleSaveApiUrl} style={{flex:1}}/>
      </View>
     </View>
    </View>
   </Modal>
  </SafeAreaView></Profiler>;
 }
 const activeTab=['home','list','report','map'].includes(screen)?screen:['more','followup','sensor','profile','settings'].includes(screen)?'more':screen==='detail'||screen==='verify'||screen==='status'?'list':'home';
 return <Profiler id="AppMainContent" onRender={onProfilerRender}><SafeAreaView style={styles.page}><StatusBar barStyle="dark-content"/>
  <Header/>
  {!isOnline && (
   <View style={styles.offlineBanner} accessibilityRole="alert" accessibilityLiveRegion="polite">
    <Text style={styles.offlineBannerText}>📡 Mode Offline — Tidak ada koneksi internet. Periksa koneksi Anda.</Text>
   </View>
  )}
  {screen==='map' ? <View style={[styles.flex,{alignItems:'center'}]}>
   <View style={{flex:1,width:'100%',maxWidth:wide?860:600,paddingHorizontal:wide?30:18,paddingTop:18}}>
    <LocationScreen items={items} focusItem={selected} userId={authUser?.id} onSelectItem={selectItem}/>
   </View>
  </View> : screen==='followup' ? <View style={styles.flex}>
   {cover(<>
    <Text style={styles.heading} accessibilityRole="header">Tindak Lanjut Laporan</Text>
    <Text style={styles.muted}>Laporan yang masih perlu diperhatikan, mulai dari pencocokan barang hingga konfirmasi pengembalian.</Text>
    <View style={styles.followUpSummary}>
     <View style={styles.followUpSummaryCell}><Text style={styles.followUpCount}>{followUpItems.length}</Text><Text style={styles.followUpSummaryLabel}>Laporan aktif</Text></View>
     <View style={styles.followUpSummaryCell}><Text style={styles.followUpCount}>{items.filter(item=>Number(item.ownerId)===Number(authUser.id)&&item.jenisLaporan==='Hilang'&&item.status==='Menunggu Pengambilan').length}</Text><Text style={styles.followUpSummaryLabel}>Perlu konfirmasi</Text></View>
     <View style={styles.followUpSummaryCell}><Text style={styles.followUpCount}>{items.filter(item=>item.jenisLaporan==='Ditemukan'&&item.ownerId!==authUser.id&&item.status==='Menunggu Pemilik').length}</Text><Text style={styles.followUpSummaryLabel}>Barang temuan</Text></View>
    </View>
    {matchAlerts.length>0&&<View style={styles.matchPanel}><Text style={styles.matchPanelTitle}>Potensi Kecocokan Laporan</Text><Text style={styles.matchPanelHint}>Ada laporan temuan yang memiliki kemiripan dengan laporan kehilangan milikmu. Periksa detailnya sebelum mengajukan klaim.</Text>{matchAlerts.map(match=><View key={`${match.lostReport.id}-${match.item.id}`} style={styles.matchRow}><View style={{flex:1}}><Text style={styles.matchItemName}>{match.item.nama}</Text><Text style={styles.matchItemMeta}>Cocok dengan: {match.lostReport.nama}</Text><Text style={styles.matchScore}>Skor kemiripan: {match.score}/100</Text></View><UIButton title="Periksa" secondary onPress={()=>selectItem(match.item)} style={styles.matchAction}/></View>)}</View>}
    <View style={styles.listRefreshRow}>
     <Text style={styles.listRefreshHint}>{loadingItems?'Memperbarui laporan...':`${followUpItems.length} laporan masih memerlukan perhatian`}</Text>
     <Pressable onPress={handleRetry} disabled={loadingItems} accessibilityRole="button" accessibilityLabel="Refresh tindak lanjut" style={[styles.listRefreshButton,loadingItems&&styles.disabled]}>
      {loadingItems?<ActivityIndicator size="small" color={primary}/>:<Text style={styles.listRefreshText}>↻ Refresh</Text>}
     </Pressable>
    </View>
   </>)}
   {loadingItems&&items.length===0?cover(<LoadingStateView message="Memuat tindak lanjut laporan..."/>):itemsError?cover(<ErrorStateView error={itemsErrorObj} isOffline={!isOnline} onRetry={handleRetry} retrying={loadingItems}/>):followUpItems.length===0?cover(<EmptyStateView title="Tidak Ada Tindak Lanjut" message="Semua laporan sudah selesai ditangani. Jika ada barang baru, kamu bisa membuat laporan."/>):(
    <FlatList data={followUpItems} keyExtractor={item=>String(item.id)} contentContainerStyle={[styles.listContent,{maxWidth:wide?860:600,paddingHorizontal:wide?30:18}]} refreshing={loadingItems} onRefresh={handleRetry} renderItem={({item})=>{
     const info=getFollowUpInfo(item,authUser.id);
     return <View style={styles.followUpCard}>
      <View style={styles.followUpCardTop}><Text style={styles.followUpItemName}>{item.nama}</Text><Text style={styles.followUpType}>{item.jenisLaporan==='Hilang'?'Barang Hilang':'Barang Ditemukan'}</Text></View>
      <Text style={styles.followUpStatus}>{item.status}</Text>
      <Text style={styles.followUpActionTitle}>{info.title}</Text>
      <Text style={styles.followUpDescription}>{info.description}</Text>
      <Text style={styles.followUpMeta}>📍 {item.lokasi}  •  Pelapor: {item.pelapor}</Text>
      <UIButton title={busy&&info.kind==='confirm'?'Memproses...':info.button} disabled={busy} loading={busy&&info.kind==='confirm'} secondary={info.kind!=='confirm'} onPress={()=>{
       if(info.kind==='confirm')Alert.alert('Konfirmasi Pengembalian','Pastikan barang benar-benar sudah diterima pemilik sebelum menyelesaikan laporan.',[{text:'Belum',style:'cancel'},{text:'Ya, sudah diterima',onPress:()=>completeReturn(item)}]);
       else {setSelected(item);navigate('detail');}
      }}/>
     </View>;
    }}/>
   )}
  </View> : screen==='list' ? <View style={styles.flex}>
    {cover(<>
     <Text style={styles.heading} accessibilityRole="header">Daftar Barang</Text>
     <SearchBar value={search} onChangeText={setSearch}/>
     <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceRow}>
      {['Semua',...reportTypes].map(s=><Choice key={s} label={s==='Semua'?'Semua Jenis':`Barang ${s}`} selected={typeFilter===s} onPress={()=>setTypeFilter(s)}/>)}
     </ScrollView>
     <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceRow}>
      {['Semua',...handlingStatuses].map(s=><Choice key={s} label={s==='Semua'?'Semua Status':s} selected={statusFilter===s} onPress={()=>setStatusFilter(s)}/>)}
     </ScrollView>
     <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceRow}>
      {['Semua',...categories].map(cat=><Choice key={cat} label={cat} selected={category===cat} onPress={()=>setCategory(cat)}/>)}
     </ScrollView>
     <View style={styles.listRefreshRow}>
      <Text style={styles.listRefreshHint}>{loadingItems?'Memuat data dari server...':`${filtered.length} laporan barang ditampilkan`}</Text>
      <Pressable onPress={handleRetry} disabled={loadingItems} accessibilityRole="button" accessibilityLabel="Muat ulang daftar barang" style={[styles.listRefreshButton,loadingItems&&styles.disabled]}>
       {loadingItems?<ActivityIndicator size="small" color={primary}/>:<Text style={styles.listRefreshText}>↻ Refresh</Text>}
      </Pressable>
     </View>
    </>)}
    {loadingItems && items.length === 0 ? (
     cover(<LoadingStateView message="Memuat data barang..." />)
    ) : itemsError ? (
     cover(<ErrorStateView error={itemsErrorObj} isOffline={!isOnline} onRetry={handleRetry} retrying={loadingItems} />)
    ) : filtered.length === 0 ? (
     cover(
      search.trim() || category !== 'Semua' || typeFilter !== 'Semua' || statusFilter !== 'Semua' ? (
       <Text style={[styles.muted, { textAlign: 'center', marginTop: 24 }]}>Tidak ada barang yang sesuai kriteria pencarian/filter.</Text>
      ) : (
       <EmptyStateView title="Belum Ada Barang" message="Belum ada laporan barang." />
      )
     )
    ) : (
     <FlatList data={filtered} keyExtractor={item=>String(item.id)} renderItem={({item})=><ItemCard item={item} compact={compactMode} onPress={()=>selectItem(item)}/>}
      contentContainerStyle={[styles.listContent,{maxWidth:wide?860:600,paddingHorizontal:wide?30:18}]}
      refreshing={loadingItems} onRefresh={handleRetry} />
    )}
   </View> :
   <ScrollView style={styles.flex} keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingBottom:30}}>
    {cover(<>
     {screen==='home'&&<>
      <SearchBar value={search} onChangeText={setSearch}/>
      <ActionMenu onLost={()=>startReport('Hilang')} onFound={()=>startReport('Ditemukan')}/>
      <Pressable onPress={()=>navigate('sensor')} accessibilityRole="button" accessibilityLabel="Fitur Keamanan Pengaman Meja" style={styles.guardBanner}>
       <View style={styles.guardIconWrap}><Ionicons name="shield-checkmark-outline" size={23} color={theme.colors.success}/></View>
       <View style={{flex:1}}>
        <Text style={styles.guardBannerTitle}>Fitur Keamanan: Pengaman Meja</Text>
        <Text style={styles.guardBannerDesc}>Tinggalkan laptop di perpus/kantin dengan tenang lewat alarm sensor gerak</Text>
       </View>
       <Ionicons name="chevron-forward" size={18} color={theme.colors.success} style={styles.guardBannerArrow}/>
      </Pressable>
      <CategoryList onSelect={chooseCategory}/>
      {loadingItems && items.length === 0 ? (
       <LoadingStateView message="Memuat data barang..." />
      ) : itemsError ? (
       <ErrorStateView error={itemsErrorObj} isOffline={!isOnline} onRetry={handleRetry} retrying={loadingItems} />
      ) : items.length === 0 ? (
       <EmptyStateView title="Belum Ada Barang" message="Belum ada laporan barang." />
      ) : (
       <>
        {loadingItems && <ActivityIndicator color={primary} style={{ marginVertical: 8 }} />}
        <LatestItems items={filtered} onOpen={selectItem} onViewAll={()=>navigate('list')}/>
       </>
      )}
      <UIButton title={loadingItems ? "Memuat..." : "Muat ulang data barang"} onPress={handleRetry} secondary disabled={loadingItems} accessibilityLabel="Muat ulang data barang"/>
     </>}
     {screen==='report'&&<>
      <Text style={styles.heading} accessibilityRole="header">{editingReportId?'Edit Laporan Barang':'Lapor Barang'}</Text><Text style={styles.muted}>Isi informasi dengan jelas agar barang lebih mudah dicocokkan dan dikembalikan.</Text>
      {!editingReportId&&<><Text style={styles.label}>Jenis Laporan</Text><View style={styles.choiceRow}>{reportTypes.map(s=><Choice key={s} label={`Barang ${s}`} selected={form.jenisLaporan===s} onPress={()=>changeReport('jenisLaporan',s)}/>)}</View></>}
      <StatusMessage message={error} error/>
      <Field label="Nama Barang" value={form.nama} onChangeText={v=>changeReport('nama',v)}/>
      <Text style={styles.label}>Kategori</Text><View style={styles.wrap}>{categories.map(cat=><Choice key={cat} label={cat} selected={form.kategori===cat} onPress={()=>changeReport('kategori',cat)}/>)}</View>
      <Field label="Lokasi terakhir / area umum" value={form.lokasi} onChangeText={v=>changeReport('lokasi',v)} placeholder="Contoh: Perpustakaan, Gedung A, area parkir"/>
      <View style={styles.photoPickerRow}>
       <View style={{flex:1}}>
        <UIButton
          title={locationBusy ? 'Mengambil Lokasi...' : '📍 Ambil Lokasi GPS'}
          secondary
          loading={locationBusy}
          onPress={captureReportLocation}
          disabled={locationBusy||busy}
          accessibilityLabel="Ambil Lokasi GPS"
          accessibilityHint="Mengambil koordinat latitude, longitude, dan akurasi perangkat menggunakan GPS"
        />
       </View>
       <View style={{flex:1}}>
        <UIButton
          title="🗺️ Pilih Titik di Peta"
          secondary
          onPress={()=>setShowLocationPicker(true)}
          disabled={busy||locationBusy}
          accessibilityLabel="Pilih Titik di Peta"
          accessibilityHint="Pilih lokasi kejadian secara manual pada peta interaktif"
        />
       </View>
      </View>
      <Text style={styles.hint}>Gunakan GPS hanya jika kamu berada di lokasi kejadian. Untuk kejadian sebelumnya, pilih titik secara manual pada peta. Saat mengubah teks lokasi, koordinat GPS lama otomatis dihapus agar tidak salah titik. Gunakan area umum kampus dan hindari alamat rumah.</Text>
      {form.latitude!==null&&form.longitude!==null&&(
       <View style={styles.locationCaptureBox}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:5}}>
         <Text style={styles.locationCaptureTitle}>📍 Koordinat GPS Tersimpan</Text>
         <Pressable
          onPress={()=>setForm(prev=>({...prev,latitude:null,longitude:null,accuracy:null,alamat:''}))}
          accessibilityRole="button"
          accessibilityLabel="Hapus koordinat GPS"
          hitSlop={8}
         >
          <Text style={{color:theme.colors.danger,fontSize:11,fontWeight:'800'}}>✕ Hapus Koordinat</Text>
         </Pressable>
        </View>
        <Text style={styles.locationCaptureText}>Latitude: {Number(form.latitude).toFixed(6)}</Text>
        <Text style={styles.locationCaptureText}>Longitude: {Number(form.longitude).toFixed(6)}</Text>
        <Text style={styles.locationCaptureText}>
         Akurasi: {Number.isFinite(form.accuracy)?`±${Math.round(form.accuracy)} meter`:'Tidak tersedia'}
         {Number.isFinite(form.accuracy)?(form.accuracy<=30?' (Sangat Baik)':form.accuracy<=100?' (Cukup)':' (Rendah)'):''}
        </Text>
        {form.alamat ? <Text style={[styles.locationCaptureText,{marginTop:3,fontWeight:'700',color:theme.colors.primaryDark}]}>Alamat: {form.alamat}</Text> : null}
       </View>
      )}
      <Field label="Ciri-ciri Barang" value={form.deskripsi} onChangeText={v=>changeReport('deskripsi',v)} multiline placeholder="Warna, ukuran, ciri khusus..."/>
      <View style={styles.field}>
       <Text style={styles.label}>Foto Barang (opsional)</Text>
       {!selectedImage&&!form.image ? (
        <View style={styles.photoPickerRow}>
         <Pressable onPress={pickFromGallery} accessibilityRole="button" accessibilityLabel="Pilih foto barang dari galeri" style={styles.pickerBtn}>
          <Text style={styles.pickerBtnIcon}>🖼️</Text>
          <Text style={styles.pickerBtnText}>Pilih dari Galeri</Text>
         </Pressable>
         <Pressable onPress={takePhoto} accessibilityRole="button" accessibilityLabel="Ambil foto barang dengan kamera" style={styles.pickerBtn}>
          <Text style={styles.pickerBtnIcon}>📸</Text>
          <Text style={styles.pickerBtnText}>Ambil Foto</Text>
         </Pressable>
        </View>
       ) : (
        <View style={styles.previewContainer}>
         <Image source={{uri:selectedImage||resolveImageUrl(form.image)}} style={styles.previewImage} accessibilityLabel="Preview foto barang yang dipilih" resizeMode="cover"/>
         <View style={styles.previewActions}>
          <Pressable onPress={changePhotoChoice} accessibilityRole="button" accessibilityLabel="Ganti foto barang" style={[styles.previewBtn,styles.previewBtnChange]}>
           <Text style={styles.previewBtnChangeText}>🔄 Ganti Foto</Text>
          </Pressable>
          <Pressable onPress={()=>{setSelectedImage(null);setSelectedImageBase64(null);setForm(previous=>({...previous,image:''}));}} accessibilityRole="button" accessibilityLabel="Hapus foto barang" style={[styles.previewBtn,styles.previewBtnDelete]}>
           <Text style={styles.previewBtnDeleteText}>🗑️ Hapus Foto</Text>
          </Pressable>
         </View>
        </View>
       )}
      </View>
      {!editingReportId&&form.jenisLaporan==='Hilang'&&<><Field label="Ciri rahasia pemilik (khusus laporan kehilangan)" value={form.verificationSecret} onChangeText={v=>changeReport('verificationSecret',v)} secret placeholder="Informasi yang hanya diketahui pemilik"/><Text style={styles.hint}>Ciri rahasia disimpan dalam bentuk hash dan tidak ditampilkan ke pengguna lain. Saat ada barang temuan yang cocok, pemilik memasukkan ciri ini untuk mengajukan klaim.</Text></>}
      {form.jenisLaporan==='Ditemukan'&&<Text style={styles.hint}>Laporan barang ditemukan tidak memerlukan ciri rahasia. Pemilik barang akan mencocokkan dan mengajukan klaim menggunakan ciri rahasia dari laporan kehilangan miliknya.</Text>}
      {editingReportId&&form.jenisLaporan==='Hilang'&&<><Field label="Ganti ciri rahasia (opsional)" value={form.verificationSecret} onChangeText={v=>changeReport('verificationSecret',v)} secret placeholder="Kosongkan jika tidak ingin mengubahnya"/><Text style={styles.hint}>Ciri rahasia lama tidak ditampilkan. Jika diisi, server akan menggantinya dengan hash baru. Kosongkan untuk mempertahankan ciri rahasia saat ini.</Text></>}
      <UIButton title={busy?'Menyimpan...':editingReportId?'Simpan Perubahan':'Kirim Laporan'} onPress={submitReport} disabled={busy} loading={busy}/>
     </>}
     {screen==='detail'&&selected&&<>
      <UIButton title="‹ Kembali ke Daftar" secondary onPress={()=>navigate('list')}/>
      <Text style={styles.heading} accessibilityRole="header">Detail Barang</Text>
      {Boolean(selected.image) && (
       <View style={styles.detailImageContainer}>
        <Image source={{uri:resolveImageUrl(selected.image)}} style={styles.detailImage} accessibilityLabel={`Foto ${selected.nama}`} resizeMode="cover"/>
       </View>
      )}
      <Text style={styles.detailName}>{selected.nama}</Text>
      {[['Jenis Laporan',`Barang ${selected.jenisLaporan}`],['Status Penanganan',selected.status],['Kategori',selected.kategori],['Lokasi',selected.lokasi],...(selected.alamat?[['Alamat GPS',selected.alamat]]:[]),...(selected.latitude!==null&&selected.latitude!==undefined&&selected.longitude!==null&&selected.longitude!==undefined?[[selected.locationPrecision==='approximate'?'Koordinat GPS (perkiraan)':'Koordinat GPS',`${Number(selected.latitude).toFixed(6)}, ${Number(selected.longitude).toFixed(6)}`],...(selected.locationPrecision==='approximate'?[]:[['Akurasi GPS',Number.isFinite(selected.accuracy)?`±${Math.round(selected.accuracy)} meter`:'Tidak tersedia']])]:[]),['Tanggal',selected.tanggal],['Pelapor',selected.pelapor],['Ciri-ciri',selected.deskripsi],['Verifikasi',selected.verificationStatus]].map(([key,value])=><View key={key} style={styles.detailRow}><Text style={styles.detailLabel}>{key}</Text><Text style={styles.detailValue}>{value}</Text></View>)}
      <StatusMessage message={error} error/><StatusMessage message={message}/>
      {selected.latitude!==null&&selected.latitude!==undefined&&selected.longitude!==null&&selected.longitude!==undefined
       ? <UIButton title="📍 Lihat Lokasi pada Peta" secondary onPress={()=>navigate('map')}/>
       : <Text style={styles.hint}>Laporan ini belum memiliki koordinat GPS. Lokasi teks tetap dapat digunakan untuk petunjuk pencarian.</Text>}
      <UIButton title="Lihat Perkembangan Laporan" secondary onPress={()=>navigate('status')}/>
      {selected.matchedReportId&&<View style={styles.matchNotice}><Text style={styles.matchNoticeTitle}>✓ Laporan sudah dipasangkan</Text><Text style={styles.matchNoticeText}>Terhubung dengan laporan #{selected.matchedReportId}. Status pasangan akan diperbarui bersama saat pengembalian dikonfirmasi.</Text>{pairedReport&&<Text style={styles.matchNoticeText}>Pasangan: {pairedReport.nama} • {pairedReport.jenisLaporan==='Hilang'?'Barang Hilang':'Barang Ditemukan'}</Text>}</View>}
      {!selected.matchedReportId&&selected.status!=='Selesai Dikembalikan'&&potentialMatches.length>0&&<View style={styles.matchPanel}><Text style={styles.matchPanelTitle}>Kemungkinan Kecocokan</Text><Text style={styles.matchPanelHint}>Sistem membandingkan nama, kategori, ciri, lokasi, dan tanggal. Skor ini hanya saran, bukan verifikasi otomatis.</Text>{potentialMatches.map(match=>{const canClaim=selected.jenisLaporan==='Ditemukan'&&match.item.jenisLaporan==='Hilang'&&Number(match.item.ownerId)===Number(authUser.id);return <View key={match.item.id} style={styles.matchRow}><View style={{flex:1}}><Text style={styles.matchItemName}>{match.item.nama}</Text><Text style={styles.matchItemMeta}>{match.item.jenisLaporan==='Hilang'?'Laporan Kehilangan':'Laporan Temuan'} • {match.item.lokasi}</Text><Text style={styles.matchScore}>Skor kemiripan: {match.score}/100</Text><Text style={styles.matchReasons}>{match.reasons.join(' • ')}</Text></View><UIButton title={canClaim?'Ajukan Klaim':'Lihat'} secondary onPress={()=>{if(canClaim){setClaimLostReportId(match.item.id);setClaimAnswer('');navigate('verify');}else selectItem(match.item);}} style={styles.matchAction}/></View>;})}</View>}
      {selected.jenisLaporan==='Ditemukan'&&!selected.matchedReportId&&Number(selected.ownerId)!==Number(authUser.id)&&claimableLostReports.length>0&&<View style={styles.matchNotice}><Text style={styles.matchNoticeTitle}>Punya laporan kehilangan yang mungkin cocok?</Text><Text style={styles.matchNoticeText}>Kamu dapat memilih laporan milikmu dan mengajukan klaim meskipun skor kemiripan otomatis belum tinggi.</Text><UIButton title="Pilih Laporan Kehilangan" secondary onPress={()=>{setClaimLostReportId(null);setClaimAnswer('');navigate('verify');}}/></View>}
      {selected.jenisLaporan==='Ditemukan'&&!selected.matchedReportId&&Number(selected.ownerId)!==Number(authUser.id)&&claimableLostReports.length===0&&<View style={styles.matchNotice}><Text style={styles.matchNoticeTitle}>Belum ada laporan kehilangan milikmu</Text><Text style={styles.matchNoticeText}>Buat laporan kehilangan terlebih dahulu agar dapat mengajukan klaim barang temuan ini.</Text><UIButton title="Buat Laporan Kehilangan" onPress={()=>startReport('Hilang')}/></View>}
      {Number(selected.ownerId)===Number(authUser.id)&&!selected.matchedReportId&&selected.status!=='Selesai Dikembalikan'&&<><UIButton title="✎ Edit Laporan" secondary onPress={()=>startEditReport(selected)}/><UIButton title="Hapus Laporan" danger onPress={()=>Alert.alert('Hapus Laporan','Laporan ini akan dihapus permanen. Lanjutkan?', [{text:'Batal',style:'cancel'},{text:'Hapus',style:'destructive',onPress:()=>handleDeleteReport(selected)}])} disabled={busy}/></>}
      {Number(selected.ownerId)!==Number(authUser.id)&&<UIButton title="⚑ Laporkan Informasi" secondary onPress={()=>promptFlagReport(selected)}/>}
      {Number(selected.ownerId)===Number(authUser.id)&&selected.verificationStatus==='Terverifikasi'&&selected.status==='Menunggu Pengambilan'&&selected.jenisLaporan==='Hilang'&&<UIButton title={busy?'Memproses pengembalian...':'Konfirmasi Barang Sudah Diterima'} loading={busy} onPress={()=>Alert.alert('Konfirmasi Pengembalian','Pastikan barang benar-benar sudah diterima. Konfirmasi ini akan menyelesaikan laporan kehilangan dan laporan temuannya.',[{text:'Belum',style:'cancel'},{text:'Ya, sudah diterima',onPress:()=>completeReturn(selected)}])} disabled={busy}/>}
     </>}
     {screen==='status'&&selected&&<>
      <UIButton title="‹ Kembali ke Detail" secondary onPress={()=>navigate('detail')}/>
      <Text style={styles.heading} accessibilityRole="header">Perkembangan Laporan</Text><Text style={styles.detailName}>{selected.nama}</Text>
      <View style={styles.statusBox}>
       <Text style={styles.statusBoxTitle}>Barang {selected.jenisLaporan}</Text>
       <Text style={styles.statusCurrent}>{selected.status}</Text>
       <Text style={styles.muted}>{getHandlingDescription(selected)}</Text>
       <View style={styles.timelineRow}><Text style={styles.timelineDone}>✓</Text><View style={styles.timelineText}><Text style={styles.timelineTitle}>Laporan diterima</Text><Text style={styles.mutedSmall}>Informasi barang tersimpan di TemuBarang.</Text></View></View>
       <View style={styles.timelineRow}><Text style={selected.status==='Belum Ditemukan'||selected.status==='Menunggu Pemilik'?styles.timelineActive:styles.timelineDone}>{selected.status==='Belum Ditemukan'||selected.status==='Menunggu Pemilik'?'◉':'✓'}</Text><View style={styles.timelineText}><Text style={styles.timelineTitle}>{selected.jenisLaporan==='Hilang'?'Pencarian barang':'Menunggu pemilik'}</Text><Text style={styles.mutedSmall}>{selected.jenisLaporan==='Hilang'?'Laporan menunggu kecocokan dengan barang temuan.':'Pemilik memeriksa ciri khusus barang.'}</Text></View></View>
       <View style={styles.timelineRow}><Text style={selected.status==='Menunggu Pengambilan'?'◉':selected.status==='Selesai Dikembalikan'?'✓':'○'} style={selected.status==='Menunggu Pengambilan'?styles.timelineActive:selected.status==='Selesai Dikembalikan'?styles.timelineDone:styles.timelinePending}>{selected.status==='Menunggu Pengambilan'?'◉':selected.status==='Selesai Dikembalikan'?'✓':'○'}</Text><View style={styles.timelineText}><Text style={styles.timelineTitle}>Menunggu pengambilan</Text><Text style={styles.mutedSmall}>Ciri barang telah diverifikasi dan menunggu konfirmasi pelapor.</Text></View></View>
       <View style={styles.timelineRow}><Text style={selected.status==='Selesai Dikembalikan'?styles.timelineDone:styles.timelinePending}>{selected.status==='Selesai Dikembalikan'?'✓':'○'}</Text><View style={styles.timelineText}><Text style={styles.timelineTitle}>Selesai dikembalikan</Text><Text style={styles.mutedSmall}>Pelapor mengonfirmasi barang sudah diterima.</Text></View></View>
      </View>
     </>}
     {screen==='verify'&&selected&&<>
      <UIButton title="‹ Kembali ke Detail" secondary onPress={()=>navigate('detail')}/>
      <Text style={styles.heading} accessibilityRole="header">Ajukan Klaim Barang Temuan</Text>
      <Text style={styles.muted}>Pilih laporan kehilangan yang kamu buat sendiri, lalu masukkan ciri rahasia dari laporan tersebut. Server akan memasangkan dua laporan jika verifikasi berhasil.</Text>
      <StatusMessage message={error} error/>
      <Text style={styles.label}>Pilih laporan kehilangan milikmu</Text>
      {claimableLostReports.map(item=><Choice key={item.id} label={`${item.nama} • ${item.lokasi}`} selected={Number(claimLostReportId)===Number(item.id)} onPress={()=>setClaimLostReportId(item.id)}/>)}
      <Field label="Ciri rahasia pemilik" value={claimAnswer} onChangeText={setClaimAnswer} secret placeholder="Masukkan ciri rahasia dari laporan kehilangan"/>
      <UIButton title={busy?'Memeriksa klaim...':'Verifikasi & Pasangkan Laporan'} disabled={busy||!claimLostReportId} loading={busy} onPress={submitClaim}/>
      <Text style={styles.hint}>Klaim berhasil akan mengubah kedua laporan menjadi Menunggu Pengambilan. Pengembalian tetap harus dilakukan secara langsung dan dikonfirmasi oleh pemilik laporan kehilangan.</Text>
     </>}
     {screen==='sensor'&&<SensorScreen onReportLost={()=>startReport('Hilang')}/>}
     {screen==='more'&&<>
      <Text style={styles.heading} accessibilityRole="header">Menu Lainnya</Text><Text style={styles.muted}>Akses fitur pendukung dan pengaturan akun TemuBarang.</Text>
      {[{key:'followup',icon:'git-merge',title:'Tindak Lanjut Laporan',description:'Pantau pencocokan, verifikasi, dan pengembalian barang.'},{key:'sensor',icon:'shield-checkmark-outline',title:'Pengaman Meja',description:'Aktifkan sensor gerak dan alarm getar untuk menjaga barang.'},{key:'profile',icon:'person-circle-outline',title:'Profil & Notifikasi',description:'Lihat profil akun dan kelola Push Notification.'},{key:'settings',icon:'settings-outline',title:'Pengaturan Aplikasi',description:'Kelola preferensi tersimpan dan lihat status lifecycle.'}].map(entry=><Pressable key={entry.key} onPress={()=>navigate(entry.key)} style={styles.moreMenuCard}><View style={styles.moreMenuIconWrap}><Ionicons name={entry.icon} size={22} color={primary}/></View><View style={{flex:1}}><Text style={styles.moreMenuTitle}>{entry.title}</Text><Text style={styles.moreMenuDescription}>{entry.description}</Text></View><Ionicons name="chevron-forward" size={18} color="#9AA6B5"/></Pressable>)}
     </>}
     {screen==='profile'&&<>
      <Text style={styles.heading} accessibilityRole="header">Profil</Text>
      <View style={styles.profile}>
       <Text style={styles.label}>Nama akun dari server</Text>
       <Text style={styles.detailName}>{authUser?.name||'Mahasiswa'}</Text>
       <Text style={styles.muted}>{authUser?.email}</Text>
      </View>
      <Text style={styles.label}>Nama tampilan global (Context API)</Text>
      <Field label="Nama yang ditampilkan di aplikasi" value={displayNameDraft} onChangeText={setDisplayNameDraft} placeholder="Masukkan nama tampilan"/>
      <UIButton title={preferenceBusy?'Menyimpan...':'Simpan Nama Tampilan'} secondary disabled={preferenceBusy} loading={preferenceBusy} onPress={handleSaveDisplayName}/>
      <Text style={styles.hint}>Nama tampilan dibagikan melalui AuthContext ke Beranda dan Pengaturan. Perubahan ini hanya mengubah tampilan pada perangkat ini, bukan nama akun di server.</Text>
      <UIButton title="Buka Pengaturan Aplikasi" outline onPress={()=>navigate('settings')}/>
      <Text style={styles.label}>Push Notification (Week 11)</Text>
      <Text style={styles.hint}>Status perangkat: {pushStatus}. Aktifkan notifikasi untuk menerima informasi ketika ada barang temuan yang mungkin cocok dengan laporan kehilanganmu.</Text>
      <Text style={styles.hint} accessibilityLiveRegion="polite">Respons notifikasi terakhir: {getNotificationSourceLabel(lastNotificationEvent?.source)}{lastNotificationEvent?` · tipe ${lastNotificationEvent.type} · ${formatLifecycleTime(lastNotificationEvent.at)}`:''}</Text>
      <StatusMessage message={pushError} error/>
      <UIButton title={pushBusy?'Memproses...':pushStatus==='Aktif'?'Kirim Notifikasi Uji':'Aktifkan Notifikasi'} secondary disabled={pushBusy} loading={pushBusy} onPress={handlePushAction}/>
      <StatusMessage message={error} error/>
      <UIButton title={busy?'Memproses...':'Simulasi Refresh Token'} outline disabled={busy} onPress={handleDemoRefresh}/>
      <UIButton title={busy?'Memproses...':'Keluar (Logout)'} danger disabled={busy} onPress={()=>Alert.alert('Konfirmasi Logout','Keluar dari akun TemuBarang?', [{text:'Batal',style:'cancel'},{text:'Keluar',style:'destructive',onPress:logout}])}/>
     </>}
     {screen==='settings'&&<>
      <Text style={styles.heading} accessibilityRole="header">Pengaturan Aplikasi</Text>
      <View style={styles.profile}>
       <Text style={styles.label}>Global State · AuthContext</Text>
       <Text style={styles.detailName}>{displayName||authUser?.name||'Mahasiswa'}</Text>
       <Text style={styles.muted}>{authUser?.email}</Text>
       <Text style={styles.hint}>Nama tampilan dan data akun dibaca dari sumber state bersama yang sama dengan Beranda dan Profil.</Text>
      </View>
      <Text style={styles.label}>Preferensi tersimpan · AsyncStorage</Text>
      <Choice label={compactMode?'Mode ringkas: aktif':'Mode ringkas: nonaktif'} selected={compactMode} disabled={preferenceBusy} onPress={handleToggleCompactMode}/>
      <Text style={styles.hint}>Preferensi mode ringkas dipulihkan ketika aplikasi dimulai kembali. Access Token dan Refresh Token tetap disimpan terpisah di SecureStore.</Text>
      <Text style={styles.label}>App Lifecycle · React Native AppState</Text>
      <View style={styles.profile} accessibilityLiveRegion="polite">
       <Text style={styles.detailName}>{getAppStateLabel(appState)}</Text>
       <Text style={styles.muted}>Status sebelumnya: {previousAppState?getAppStateLabel(previousAppState):'-'} · Perubahan terakhir: {formatLifecycleTime(lastChangedAt)}</Text>
       <Text style={styles.muted}>Koneksi saat ini: {isOnline?'Online':'Offline'}</Text>
       <Text style={styles.muted}>Sinkronisasi foreground: {getForegroundRefreshLabel(foregroundSync.reason)}{foregroundSync.at?` (${formatLifecycleTime(foregroundSync.at)})`:''}</Text>
       <Text style={styles.hint}>Saat aplikasi kembali ke foreground setelah background/inactive, TemuBarang memeriksa koneksi dan memperbarui daftar laporan jika pengguna sudah login.</Text>
       <Text style={styles.hint}>Listener AppState dilepas saat komponen utama dibersihkan agar tidak terjadi listener ganda.</Text>
       <Text style={styles.hint}>Kondisi terminated tidak dikirim sebagai event change. Ketika aplikasi dibuka ulang, sesi dan preferensi dipulihkan melalui hydration, sedangkan notifikasi pembuka aplikasi dibaca saat cold start.</Text>
      </View>
      <StatusMessage message={message}/><StatusMessage message={error} error/>
      <Text style={styles.label}>Performance & Memory Monitor (Week 13)</Text>
       <View style={styles.profile}>
        <Text style={styles.detailName}>Profiler Sesi Aktif</Text>
        <Text style={styles.muted}>Total render: {perfSummary.totalRenders} • Render lambat (&gt;16.7ms): {perfSummary.slowRenders}</Text>
        <Text style={styles.muted}>Rata-rata: {perfSummary.avgDurationMs} ms • Maks: {perfSummary.maxDurationMs} ms • Terakhir: {perfSummary.lastDurationMs} ms</Text>
        <View style={styles.modalActions}>
         <UIButton title="Segarkan Metrik" secondary onPress={refreshPerfSummary} style={{flex:1}}/>
         <UIButton title="Reset Metrik" outline onPress={resetPerfSummary} style={{flex:1}}/>
        </View>
       </View>
       <UIButton title="Kembali ke Profil" secondary onPress={()=>navigate('profile')}/>
     </>}
    </>)}
   </ScrollView>}
  <BottomNav active={activeTab} onSelect={target=>{if(target==='report')startReport('Hilang');else navigate(target);}}/>
  <ReportLocationPicker visible={showLocationPicker} initialCoordinate={form.latitude!==null&&form.longitude!==null?{latitude:form.latitude,longitude:form.longitude}:null} initialAddress={form.alamat} initialAccuracy={form.accuracy} onClose={()=>setShowLocationPicker(false)} onSelect={location=>{setForm(previous=>({...previous,lokasi:location.lokasi,alamat:location.address||'',latitude:location.latitude,longitude:location.longitude,accuracy:location.accuracy}));setMessage('Titik lokasi barang berhasil dipilih dari peta.');}}/>
  <Modal visible={showFlagModal} transparent animationType="fade" onRequestClose={()=>setShowFlagModal(false)}>
   <View style={styles.modalOverlay}>
    <View style={[styles.modalCard,{maxWidth:wide?520:420}]}>
     <View style={styles.modalHeader}><Text style={styles.modalTitle}>Laporkan Informasi</Text><Pressable onPress={()=>setShowFlagModal(false)} style={styles.modalCloseBtn}><Text style={styles.modalCloseText}>✕</Text></Pressable></View>
     <Text style={styles.modalDesc}>Pilih alasan laporan ini perlu ditinjau oleh pengelola TemuBarang.</Text>
     <View style={styles.wrap}>{['Informasi palsu','Foto tidak sesuai','Duplikasi laporan','Konten tidak pantas','Lainnya'].map(reason=><Choice key={reason} label={reason} selected={flagReason===reason} onPress={()=>setFlagReason(reason)}/>)}</View>
     <View style={styles.modalActions}><UIButton title="Batal" secondary onPress={()=>setShowFlagModal(false)} style={{flex:1}}/><UIButton title="Kirim Laporan" onPress={()=>{setShowFlagModal(false);if(flagTarget)handleFlagReport(flagTarget,flagReason);}} style={{flex:1}}/></View>
    </View>
   </View>
  </Modal>
 </SafeAreaView></Profiler>;
}

const styles=StyleSheet.create({
 flex:{flex:1},
 page:{flex:1,backgroundColor:theme.colors.background},
 pageContent:{alignSelf:'center',width:'100%',paddingTop:16,paddingBottom:18},
 center:{flex:1,alignItems:'center',justifyContent:'center',gap:16,backgroundColor:theme.colors.background},
 muted:{fontSize:13,lineHeight:20,color:theme.colors.textMuted,marginVertical:7},
 hint:{fontSize:11,lineHeight:18,color:'#78869A',marginBottom:14},
 heading:{fontWeight:'800',fontSize:23,color:theme.colors.text,marginBottom:10,letterSpacing:-0.55},
 detailName:{fontWeight:'800',fontSize:21,color:theme.colors.text,marginVertical:12,letterSpacing:-0.35},
 listRefreshRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,marginTop:3,marginBottom:10},
 listRefreshHint:{flex:1,color:theme.colors.textMuted,fontSize:11},
 listRefreshButton:{minHeight:42,paddingHorizontal:13,borderRadius:12,borderWidth:1,borderColor:'#D8E5F6',backgroundColor:theme.colors.primarySoft,alignItems:'center',justifyContent:'center'},
 listRefreshText:{color:primary,fontSize:11,fontWeight:'800'},
 buttonInner:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
 button:{backgroundColor:primary,borderRadius:14,minHeight:50,alignItems:'center',justifyContent:'center',paddingHorizontal:17,paddingVertical:11,marginVertical:7},
 buttonText:{color:'#fff',fontSize:14,fontWeight:'800',textAlign:'center'},
 outline:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#C8D9EF'},
 outlineText:{color:primary},
 danger:{backgroundColor:'#B9384B'},
 disabled:{opacity:.52},
 label:{fontSize:12,color:'#34445A',fontWeight:'800',marginBottom:7,marginTop:3},
 field:{marginBottom:14},
 inputRow:{minHeight:52,borderWidth:1,borderColor:'#DFE6EF',backgroundColor:'#FFFFFF',borderRadius:14,flexDirection:'row',alignItems:'center'},
 input:{flex:1,color:theme.colors.text,fontSize:14,paddingHorizontal:14,paddingVertical:10,minHeight:50},
 multiline:{minHeight:100,textAlignVertical:'top'},
 eye:{minWidth:66,minHeight:48,alignItems:'center',justifyContent:'center',paddingHorizontal:8},
 eyeText:{fontWeight:'800',color:primary,fontSize:11},
 authScroll:{flexGrow:1,alignItems:'center',justifyContent:'center',padding:20,backgroundColor:theme.colors.background},
 authBox:{width:'100%',padding:23,borderRadius:22,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:theme.colors.border,...theme.shadow.card},
 logo:{backgroundColor:theme.colors.primarySoft,borderRadius:21,width:68,height:68,alignItems:'center',justifyContent:'center',alignSelf:'center',marginBottom:15},
 logoIcon:{fontSize:39,fontWeight:'bold',color:primary},
 appTitle:{fontSize:24,fontWeight:'900',color:theme.colors.text,textAlign:'center',letterSpacing:1.2},
 authSubtitle:{fontSize:13,color:theme.colors.textMuted,textAlign:'center',marginBottom:21,marginTop:8,lineHeight:20},
 switch:{padding:13,minHeight:46,alignItems:'center',justifyContent:'center'},
 link:{color:primary,fontWeight:'800',fontSize:13},
 authNote:{marginTop:15,fontSize:10,textAlign:'center',color:'#8996A8',lineHeight:16},
 message:{padding:12,borderRadius:12,marginVertical:8,fontSize:12,lineHeight:19},
 error:{color:'#A52D42',backgroundColor:theme.colors.dangerSoft,borderWidth:1,borderColor:'#F6D6DC'},
 success:{color:'#147653',backgroundColor:theme.colors.successSoft,borderWidth:1,borderColor:'#CDEBDD'},
 choiceRow:{flexDirection:'row',gap:7,marginBottom:10,alignItems:'center'},
 choice:{paddingHorizontal:13,paddingVertical:9,minHeight:42,minWidth:55,alignItems:'center',justifyContent:'center',borderRadius:13,borderWidth:1,borderColor:'#E0E7F0',backgroundColor:'#FFFFFF',marginRight:3,marginBottom:5},
 choiceOn:{backgroundColor:theme.colors.primarySoft,borderColor:'#BFD4F0'},
 choiceText:{color:'#526176',fontSize:11,fontWeight:'700'},
 choiceTextOn:{color:theme.colors.primaryDark},
 wrap:{flexDirection:'row',flexWrap:'wrap',gap:4,marginBottom:14},
 listContent:{width:'100%',alignSelf:'center',paddingBottom:22,paddingTop:3,flexGrow:1},
 followUpSummary:{flexDirection:'row',backgroundColor:'#FFFFFF',borderColor:theme.colors.border,borderWidth:1,borderRadius:17,paddingVertical:15,marginBottom:14,...theme.shadow.card},
 followUpSummaryCell:{flex:1,alignItems:'center',justifyContent:'center',paddingHorizontal:4},
 followUpCount:{fontSize:23,fontWeight:'900',color:primary},
 followUpSummaryLabel:{fontSize:9,color:'#7D8A9C',fontWeight:'700',textAlign:'center',marginTop:4},
 followUpCard:{backgroundColor:'#FFFFFF',borderRadius:17,borderWidth:1,borderColor:theme.colors.border,padding:16,marginBottom:11,...theme.shadow.card},
 followUpCardTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
 followUpItemName:{flex:1,fontSize:15,fontWeight:'800',color:theme.colors.text},
 followUpType:{fontSize:9,fontWeight:'800',color:primary,backgroundColor:theme.colors.primarySoft,paddingHorizontal:9,paddingVertical:6,borderRadius:8},
 followUpStatus:{alignSelf:'flex-start',fontSize:10,fontWeight:'800',color:theme.colors.violet,backgroundColor:theme.colors.violetSoft,paddingHorizontal:9,paddingVertical:6,borderRadius:8,marginTop:9},
 followUpActionTitle:{fontSize:14,fontWeight:'800',color:'#26364C',marginTop:12},
 followUpDescription:{fontSize:12,color:'#65748A',lineHeight:18,marginTop:4},
 followUpMeta:{fontSize:10,color:'#8996A8',marginTop:10},
 detailRow:{borderBottomWidth:1,borderColor:'#EDF1F6',paddingVertical:13,flexDirection:'row',gap:10},
 detailLabel:{width:'34%',fontSize:11,color:'#7C899B',fontWeight:'700'},
 detailValue:{flex:1,fontSize:13,color:'#26364C',lineHeight:20},
 statusBox:{backgroundColor:'#FFFFFF',padding:18,borderRadius:17,borderWidth:1,borderColor:theme.colors.border,marginBottom:16,...theme.shadow.card},
 statusBoxTitle:{fontSize:15,fontWeight:'800',color:primary},
 statusCurrent:{fontSize:18,fontWeight:'900',color:theme.colors.text,marginTop:7},
 timelineRow:{flexDirection:'row',alignItems:'flex-start',gap:10,marginTop:13},
 timelineText:{flex:1},
 timelineTitle:{fontSize:12,fontWeight:'800',color:'#26364C'},
 mutedSmall:{fontSize:10,color:'#8794A6',lineHeight:16,marginTop:2},
 timelineDone:{fontSize:18,fontWeight:'900',color:'#13845D',width:22},
 timelineActive:{fontSize:18,fontWeight:'900',color:primary,width:22},
 timelinePending:{fontSize:18,fontWeight:'900',color:'#A8B2C0',width:22},
 profile:{backgroundColor:'#FFFFFF',padding:19,borderRadius:18,borderWidth:1,borderColor:theme.colors.border,marginBottom:20,...theme.shadow.card},
 photoPickerRow:{flexDirection:'row',gap:9,marginVertical:5},
 pickerBtn:{flex:1,minHeight:49,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#D9E4F1',borderRadius:13,flexDirection:'row',alignItems:'center',justifyContent:'center',paddingHorizontal:9,paddingVertical:10,gap:7},
 pickerBtnIcon:{fontSize:17},
 pickerBtnText:{fontSize:11,fontWeight:'800',color:primary},
 previewContainer:{borderWidth:1,borderColor:theme.colors.border,borderRadius:16,overflow:'hidden',backgroundColor:'#FFFFFF',padding:10,marginVertical:5},
 previewImage:{width:'100%',height:205,borderRadius:12,backgroundColor:'#F1F5F9'},
 previewActions:{flexDirection:'row',gap:9,marginTop:10},
 previewBtn:{flex:1,minHeight:44,borderRadius:12,alignItems:'center',justifyContent:'center',paddingVertical:8,paddingHorizontal:10},
 previewBtnChange:{backgroundColor:theme.colors.primarySoft,borderWidth:1,borderColor:'#D4E3F7'},
 previewBtnChangeText:{color:primary,fontWeight:'800',fontSize:11},
 previewBtnDelete:{backgroundColor:theme.colors.dangerSoft,borderWidth:1,borderColor:'#F5D6DC'},
 previewBtnDeleteText:{color:theme.colors.danger,fontWeight:'800',fontSize:11},
 detailImageContainer:{width:'100%',borderRadius:17,overflow:'hidden',marginBottom:14,borderWidth:1,borderColor:theme.colors.border,backgroundColor:'#F1F5F9'},
 detailImage:{width:'100%',height:235,backgroundColor:'#F1F5F9'},
 locationCaptureBox:{backgroundColor:theme.colors.primarySoft,borderWidth:1,borderColor:'#D5E4F8',borderRadius:13,padding:13,marginBottom:14},
 locationCaptureTitle:{fontSize:11,fontWeight:'900',color:primary,marginBottom:5},
 locationCaptureText:{fontSize:11,color:'#3E5878',lineHeight:18},
 offlineBanner:{backgroundColor:'#A93345',paddingVertical:9,paddingHorizontal:16,alignItems:'center',justifyContent:'center',width:'100%'},
 offlineBannerText:{color:'#FFFFFF',fontSize:11,fontWeight:'700',textAlign:'center'},
 stateContainer:{alignItems:'center',justifyContent:'center',paddingVertical:30,paddingHorizontal:20,backgroundColor:'#FFFFFF',borderRadius:18,borderWidth:1,borderColor:theme.colors.border,marginVertical:13,alignSelf:'stretch'},
 stateIcon:{fontSize:40,marginBottom:10,textAlign:'center'},
 stateTitle:{fontSize:17,fontWeight:'800',color:theme.colors.text,marginBottom:6,textAlign:'center'},
 stateMessage:{fontSize:12,color:theme.colors.textMuted,textAlign:'center',lineHeight:20,marginBottom:15,maxWidth:420},
 stateText:{fontSize:12,color:theme.colors.textMuted,fontWeight:'700',marginTop:10,textAlign:'center'},
 retryBtn:{minWidth:140,marginTop:4},
 guardBanner:{flexDirection:'row',alignItems:'center',backgroundColor:theme.colors.successSoft,borderWidth:1,borderColor:'#C8EBDD',borderRadius:17,padding:14,marginVertical:2,marginBottom:19},
 guardIconWrap:{width:43,height:43,borderRadius:13,backgroundColor:'#FFFFFFB8',alignItems:'center',justifyContent:'center',marginRight:12},
 guardBannerTitle:{fontSize:13,fontWeight:'800',color:'#176B50'},
 guardBannerDesc:{fontSize:10,color:'#4A806C',lineHeight:16,marginTop:3},
 guardBannerArrow:{marginLeft:7},
 settingsBtn:{position:'absolute',top:16,right:16,zIndex:10,width:44,height:44,borderRadius:15,backgroundColor:theme.colors.primarySoft,borderWidth:1,borderColor:'#D5E4F8',alignItems:'center',justifyContent:'center'},
 settingsBtnIcon:{fontSize:20},
 modalOverlay:{flex:1,backgroundColor:'rgba(18,35,58,0.42)',justifyContent:'center',alignItems:'center',padding:20},
 modalCard:{width:'100%',backgroundColor:'#FFFFFF',borderRadius:21,padding:20,borderWidth:1,borderColor:'#E7EDF5',shadowColor:'#102A4C',shadowOffset:{width:0,height:12},shadowOpacity:0.14,shadowRadius:22,elevation:8},
 modalHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:10},
 modalTitle:{fontSize:16,fontWeight:'800',color:theme.colors.text},
 modalCloseBtn:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center',padding:6},
 modalCloseText:{fontSize:18,color:'#718096',fontWeight:'700'},
 modalDesc:{fontSize:12,color:theme.colors.textMuted,marginBottom:12,lineHeight:19},
 modalInput:{borderWidth:1,borderColor:'#DFE6EF',backgroundColor:'#F9FBFD',borderRadius:13,paddingHorizontal:13,paddingVertical:11,fontSize:13,color:theme.colors.text,marginBottom:8,minHeight:48},
 quickIpBtn:{minHeight:45,backgroundColor:theme.colors.primarySoft,borderWidth:1,borderColor:'#D5E4F8',borderRadius:12,paddingVertical:8,paddingHorizontal:10,marginBottom:12,alignItems:'center',justifyContent:'center'},
 quickIpText:{fontSize:11,fontWeight:'800',color:primary},
 testStatusText:{fontSize:11,fontWeight:'700',padding:9,borderRadius:10,marginBottom:10,textAlign:'center'},
 testSuccess:{backgroundColor:theme.colors.successSoft,color:'#147653'},
 testFail:{backgroundColor:theme.colors.dangerSoft,color:theme.colors.danger},
 modalActions:{flexDirection:'row',gap:9,marginTop:6},
 matchPanel:{backgroundColor:'#F9FBFE',borderWidth:1,borderColor:'#DCE7F5',borderRadius:17,padding:14,marginVertical:12},
 matchPanelTitle:{fontSize:14,fontWeight:'900',color:'#23466F'},
 matchPanelHint:{fontSize:11,lineHeight:17,color:'#718096',marginTop:4,marginBottom:8},
 matchRow:{flexDirection:'row',alignItems:'center',gap:8,borderTopWidth:1,borderTopColor:'#E8EDF4',paddingVertical:10},
 matchItemName:{fontSize:12,fontWeight:'800',color:'#26364C'},
 matchItemMeta:{fontSize:10,color:'#7C899B',marginTop:3},
 matchScore:{fontSize:10,fontWeight:'800',color:primary,marginTop:4},
 matchReasons:{fontSize:10,color:'#8794A6',marginTop:2},
 matchAction:{minWidth:96,marginVertical:0},
 matchNotice:{backgroundColor:theme.colors.successSoft,borderWidth:1,borderColor:'#CDEBDD',borderRadius:14,padding:13,marginVertical:10},
 matchNoticeTitle:{fontSize:12,fontWeight:'900',color:'#176B50'},
 matchNoticeText:{fontSize:11,lineHeight:17,color:'#43836B',marginTop:4},
 moreMenuCard:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:theme.colors.border,borderRadius:17,padding:14,marginBottom:10,...theme.shadow.card},
 moreMenuIconWrap:{width:44,height:44,borderRadius:14,backgroundColor:theme.colors.primarySoft,alignItems:'center',justifyContent:'center'},
 moreMenuTitle:{fontSize:13,fontWeight:'900',color:'#243A55'},
 moreMenuDescription:{fontSize:10,lineHeight:16,color:'#7A889B',marginTop:3},
 moreMenuArrow:{fontSize:22,fontWeight:'900',color:'#9AA6B5'},
});


// Week 12 Task 01: satu AuthProvider membungkus seluruh aplikasi.
export default function App(){
 return <AuthProvider><AppContent/></AuthProvider>;
}
