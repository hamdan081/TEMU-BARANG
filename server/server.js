/** TemuBarang classroom API. Uses Node.js built-ins plus Multer for multipart image upload; no external database required.
 * Development server for Week 4–5 (REST + DTO + JWT), Week 9 (async reports), Week 10 (GPS metadata), and Week 11 (push notifications).
 * Production requires HTTPS, proper deployment/security reviews, and persistent database.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';

async function sendExpoPushMessages(messages) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  // Optional: aktifkan Enhanced Push Security dengan EXPO_ACCESS_TOKEN di environment backend.
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  const response = await fetch(EXPO_PUSH_ENDPOINT, { method: 'POST', headers, body: JSON.stringify(messages) });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.errors?.[0]?.message || `Expo Push Service HTTP ${response.status}`);
  return payload || {};
}

const initialBarang = [
  {id:1,nama:'Dompet Hitam',kategori:'Aksesoris',deskripsi:'Dompet hitam dengan jahitan di sudut kiri.',lokasi:'Gedung A',tanggal:'2026-10-12',image:'',jenisLaporan:'Hilang',status:'Belum Ditemukan',pelapor:'Tim Kampus',ownerId:0,verificationStatus:'Belum diverifikasi',verificationSecretHash:'temu-seed-1:ef1db4ac6820226782fdff9196fd5399d336890a69af09080017f382dabf2cbff07a34a77aaabaacf040f1a49d1a49afc8766739bd1b612887318610b7562909'},
  {id:2,nama:'Kunci Motor',kategori:'Aksesoris',deskripsi:'Kunci motor dengan gantungan berbentuk bintang.',lokasi:'Area Parkir',tanggal:'2026-10-13',image:'',jenisLaporan:'Ditemukan',status:'Menunggu Pemilik',pelapor:'Tim Kampus',ownerId:0,verificationStatus:'Belum diverifikasi',verificationSecretHash:'temu-seed-2:cb5a991b54c1aace28a2c8e3f4733ebb42da135b912f0e3185d29bcc999498e0c51dc3a5a22069b76b4563d96f64c6831de4efce03732ce8bec55852d61095ca'},
  {id:3,nama:'Laptop ASUS',kategori:'Elektronik',deskripsi:'Laptop warna abu-abu ditemukan terakhir di perpustakaan.',lokasi:'Perpustakaan',tanggal:'2026-10-14',image:'',jenisLaporan:'Hilang',status:'Belum Ditemukan',pelapor:'Tim Kampus',ownerId:0,verificationStatus:'Belum diverifikasi',verificationSecretHash:'temu-seed-3:8498ae14c93320fbf4f659949feffce5eac40305c4ee074cfc249e057aa78db56ef8263e77584508ab6f261840a27ed44d32516f9b3f244eca94a6d784e63561'},
  {id:4,nama:'Kartu Mahasiswa',kategori:'Dokumen',deskripsi:'Kartu mahasiswa ditemukan di dekat ruang kelas.',lokasi:'Gedung B',tanggal:'2026-10-15',image:'',jenisLaporan:'Ditemukan',status:'Menunggu Pemilik',pelapor:'Tim Kampus',ownerId:0,verificationStatus:'Belum diverifikasi',verificationSecretHash:'temu-seed-4:e252b6f96b050d3351eee7bdd09c19d06aaf1524c5ceadea0d527b7d4e5e47b8e00885b0eb5205e7d79826543f9e5063ebf2f094cef622f93fca1cafcc1275aa'}
];

const normalizeBarang = (item = {}) => {
  const legacyStatus = String(item.status || '');
  const jenisLaporan = ['Hilang', 'Ditemukan'].includes(item.jenisLaporan)
    ? item.jenisLaporan
    : legacyStatus === 'Ditemukan' ? 'Ditemukan' : 'Hilang';
  let status = legacyStatus;
  if (status === 'Hilang') status = 'Belum Ditemukan';
  if (status === 'Ditemukan') status = 'Menunggu Pemilik';
  if (status === 'Dikembalikan') status = 'Selesai Dikembalikan';
  if (item.verificationStatus === 'Terverifikasi' && status !== 'Selesai Dikembalikan') {
    status = 'Menunggu Pengambilan';
  }
  if (!['Belum Ditemukan', 'Menunggu Pemilik', 'Menunggu Pengambilan', 'Selesai Dikembalikan'].includes(status)) {
    status = jenisLaporan === 'Hilang' ? 'Belum Ditemukan' : 'Menunggu Pemilik';
  }
  const latitude = item.latitude === null || item.latitude === undefined || item.latitude === '' ? null : Number(item.latitude);
  const longitude = item.longitude === null || item.longitude === undefined || item.longitude === '' ? null : Number(item.longitude);
  const accuracy = item.accuracy === null || item.accuracy === undefined || item.accuracy === '' ? null : Number(item.accuracy);
  return {
    ...item,
    jenisLaporan,
    status,
    latitude: Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 ? latitude : null,
    longitude: Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 ? longitude : null,
    accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
    alamat: typeof item.alamat === 'string' ? item.alamat : '',
    matchedReportId: item.matchedReportId === null || item.matchedReportId === undefined || item.matchedReportId === '' ? null : (Number.isFinite(Number(item.matchedReportId)) ? Number(item.matchedReportId) : null),
    matchedAt: typeof item.matchedAt === 'string' ? item.matchedAt : null,
    editedAt: typeof item.editedAt === 'string' ? item.editedAt : null,
  };
};

const b64url = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const timingEqual = (a,b) => {
  const x=Buffer.from(a), y=Buffer.from(b);
  return x.length===y.length && crypto.timingSafeEqual(x,y);
};
const hashPassword = password => {
  const salt=crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password,salt,64).toString('hex')}`;
};
const verifyPassword = (password, hashed) => {
  if (!hashed || typeof hashed!=='string' || !hashed.includes(':')) return false;
  const [salt,hex] = hashed.split(':');
  try {return timingEqual(crypto.scryptSync(password,salt,64).toString('hex'),hex);} catch {return false;}
};
function createApp({dataDir=path.join(__dirname,'data'),secret,pushSender=sendExpoPushMessages}={}) {
  fs.mkdirSync(dataDir,{recursive:true});
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, {recursive: true});

  const uploadMiddleware = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => cb(null, uploadsDir),
      filename: (req, file, cb) => {
        const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
        const safeName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
        cb(null, safeName);
      }
    }),
    limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB
    fileFilter: (req, file, cb) => {
      const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg', 'image/heic', 'image/heif', 'application/octet-stream'];
      const ext = (path.extname(file.originalname) || '').toLowerCase();
      const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'];
      if (allowed.includes((file.mimetype || '').toLowerCase()) || allowedExts.includes(ext) || !file.mimetype) {
        cb(null, true);
      } else {
        const err = new Error('Tipe file tidak didukung. Gunakan JPG, PNG, atau WebP.');
        err.code = 'INVALID_FILE_TYPE';
        cb(err);
      }
    }
  }).fields([{ name: 'photo', maxCount: 1 }, { name: 'image', maxCount: 1 }, { name: 'file', maxCount: 1 }]);

  const secretFile=path.join(dataDir,'.secret');
  const signingSecret=secret || (fs.existsSync(secretFile)?fs.readFileSync(secretFile,'utf8'):crypto.randomBytes(48).toString('hex'));
  if(!secret && !fs.existsSync(secretFile)) fs.writeFileSync(secretFile,signingSecret,{mode:0o600});
  const dbFile=path.join(dataDir,'database.json');
  let db=fs.existsSync(dbFile)?JSON.parse(fs.readFileSync(dbFile,'utf8')):{users:[],barang:initialBarang,revokedJtis:[],moderationReports:[],pushTokens:[]};
  db.users = Array.isArray(db.users) ? db.users : [];
  db.revokedJtis = Array.isArray(db.revokedJtis) ? db.revokedJtis : [];
  db.moderationReports = Array.isArray(db.moderationReports) ? db.moderationReports : [];
  db.pushTokens = Array.isArray(db.pushTokens) ? db.pushTokens : [];
  db.manualClaims = Array.isArray(db.manualClaims) ? db.manualClaims : [];
  db.coordinationMessages = Array.isArray(db.coordinationMessages) ? db.coordinationMessages : [];
  db.barang = (Array.isArray(db.barang) ? db.barang : initialBarang).map(item => {
    const normalized = normalizeBarang(item);
    // Migrasi satu kali: rahasia verifikasi lama yang tersimpan plaintext diubah menjadi hash scrypt.
    if (!normalized.verificationSecretHash && typeof item.verificationSecret === 'string' && item.verificationSecret.trim()) {
      normalized.verificationSecretHash = hashPassword(item.verificationSecret.trim().toLocaleLowerCase('id'));
    }
    delete normalized.verificationSecret;
    // Data lama pernah memverifikasi rahasia milik pembuat laporan temuan; status itu tidak valid untuk alur klaim berpasangan.
    if (!normalized.matchedReportId && normalized.verificationStatus === 'Terverifikasi') {
      normalized.verificationStatus = 'Belum diverifikasi';
      normalized.status = normalized.jenisLaporan === 'Hilang' ? 'Belum Ditemukan' : 'Menunggu Pemilik';
    }
    return normalized;
  });
  if (!db.users.some(u=>u.email==='demo@kampus.ac.id')) {
    db.users.push({id:Math.max(0,...db.users.map(u=>Number(u.id)||0))+1,name:'Mahasiswa Demo',email:'demo@kampus.ac.id',passwordHash:hashPassword('Demo123!'),role:'user'});
  }
  const save=()=>{
    const temporaryFile = `${dbFile}.tmp`;
    fs.writeFileSync(temporaryFile,JSON.stringify(db,null,2),{mode:0o600});
    fs.renameSync(temporaryFile,dbFile);
  };
  const isValidExpoPushToken = token => typeof token === 'string' && /^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]+\]$/.test(token.trim());
  const registrationsForUser = userId => db.pushTokens.filter(entry => Number(entry.userId) === Number(userId));
  const sendUserNotification = async (userId, notification) => {
    const registrations = registrationsForUser(userId);
    if (!registrations.length) return { sent: 0, registeredDevices: 0, tickets: [] };
    const messages = registrations.slice(0, 100).map(entry => ({
      to: entry.token,
      sound: 'default',
      title: notification.title,
      body: notification.body,
      data: { ...(notification.data || {}), recipientUserId: Number(userId) },
      priority: 'high',
      channelId: 'temubarang-updates',
    }));
    const result = await pushSender(messages);
    const tickets = Array.isArray(result?.data) ? result.data : [];
    const invalidTokens = tickets.reduce((invalid, ticket, index) => {
      if (ticket?.status === 'error' && ticket?.details?.error === 'DeviceNotRegistered') invalid.push(messages[index]?.to);
      return invalid;
    }, []);
    if (invalidTokens.length) {
      db.pushTokens = db.pushTokens.filter(entry => !invalidTokens.includes(entry.token));
      save();
    }
    return {
      sent: tickets.filter(ticket => ticket?.status === 'ok').length,
      registeredDevices: messages.length,
      tickets: tickets.map(ticket => ({ status: ticket?.status || 'unknown', message: ticket?.message || null, details: ticket?.details || null })),
    };
  };
  const scheduleUserNotification = (userId, notification) => {
    if (!Number(userId)) return;
    setImmediate(() => {
      sendUserNotification(userId, notification).catch(error => {
        console.warn('[PUSH DELIVERY FAILED]', error?.message || 'Unknown Expo Push Service error');
      });
    });
  };
  const schedulePotentialMatchNotifications = foundReport => {
    setImmediate(async () => {
      try {
        const { findPotentialMatches } = await import('../utils/barangMatching.mjs');
        const bestMatchByUser = new Map();
        const lostReports = db.barang.filter(item =>
          item.jenisLaporan === 'Hilang' && item.status === 'Belum Ditemukan' &&
          !item.matchedReportId && Number(item.ownerId) > 0 && Number(item.ownerId) !== Number(foundReport.ownerId)
        );
        for (const lostReport of lostReports) {
          const match = findPotentialMatches(lostReport, [foundReport], {
            viewerId: lostReport.ownerId, threshold: 30, limit: 1,
          })[0];
          if (!match) continue;
          const userId = Number(lostReport.ownerId);
          const current = bestMatchByUser.get(userId);
          if (!current || match.score > current.score) bestMatchByUser.set(userId, { lostReport, score: match.score });
        }
        for (const [userId, match] of bestMatchByUser) {
          await sendUserNotification(userId, {
            title: 'Ada kemungkinan barang ditemukan',
            body: 'Ada laporan barang temuan yang mungkin cocok dengan laporan kehilanganmu. Ketuk untuk memeriksa detailnya.',
            data: {
              type: 'barang_match',
              barangId: Number(foundReport.id),
              relatedLostReportId: Number(match.lostReport.id),
            },
          });
        }
      } catch (error) {
        console.warn('[PUSH MATCH NOTIFICATION FAILED]', error?.message || 'Unknown matching error');
      }
    });
  };
  save();
  const sign = payload=> {
    const first=b64url({alg:'HS256',typ:'JWT'}),second=b64url(payload);
    const signature=crypto.createHmac('sha256',signingSecret).update(`${first}.${second}`).digest('base64url');
    return `${first}.${second}.${signature}`;
  };
  function decodeToken(token) {
    if(!token||typeof token!=='string')return null;
    const parts=token.split('.');
    if(parts.length!==3)return null;
    const expected=crypto.createHmac('sha256',signingSecret).update(`${parts[0]}.${parts[1]}`).digest('base64url');
    if(!timingEqual(expected,parts[2]))return null;
    try {
      const head=JSON.parse(Buffer.from(parts[0],'base64url').toString());
      const data=JSON.parse(Buffer.from(parts[1],'base64url').toString());
      if(head.alg!=='HS256')return null;
      return data;
    }catch{return null;}
  }
  function validateToken(token, expectedType='access') {
    const data=decodeToken(token);
    if(!data)return null;
    if(data.exp<=Math.floor(Date.now()/1000)||db.revokedJtis.includes(data.jti))return null;
    if(expectedType && (data.type || 'access') !== expectedType) return null;
    const user=db.users.find(u=>u.id===data.sub);
    return user?{user,tokenData:data}:null;
  }
  const publicUser=u=>({id:u.id,name:u.name,email:u.email});
  const publicBarang=(b,viewerId)=>{
    const pairedReport = b.matchedReportId ? db.barang.find(item => item.id === b.matchedReportId) : null;
    const isOwner = Number(b.ownerId) === Number(viewerId);
    const isPairedParticipant = Number(pairedReport?.ownerId) === Number(viewerId);
    const canSeePreciseLocation = isOwner || isPairedParticipant;
    const approximate = value => Number.isFinite(value) ? Number(value.toFixed(3)) : null;
    return {
      id:b.id,nama:b.nama,kategori:b.kategori,deskripsi:b.deskripsi,lokasi:b.lokasi,tanggal:b.tanggal,
      image:b.image,jenisLaporan:b.jenisLaporan,status:b.status,pelapor:isOwner?b.pelapor:'Mahasiswa',ownerId:isOwner?b.ownerId:null,
      verificationStatus:b.verificationStatus,
      latitude:canSeePreciseLocation ? (b.latitude??null) : approximate(b.latitude),
      longitude:canSeePreciseLocation ? (b.longitude??null) : approximate(b.longitude),
      accuracy:canSeePreciseLocation ? (b.accuracy??null) : null,
      alamat:canSeePreciseLocation ? (b.alamat||'') : '',
      matchedReportId:b.matchedReportId??null,matchedAt:b.matchedAt??null,editedAt:b.editedAt??null,
      locationPrecision:canSeePreciseLocation?'precise':'approximate'
    };
  };
  const validStr=(x,min=1,max=150)=>typeof x==='string'&&x.trim().length>=min&&x.trim().length<=max;
  const attempts=new Map();
  const handler=async (req,res)=>{
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin','*'); // development only: no browser cookies
    res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods','GET, POST, PATCH, DELETE, OPTIONS');
    const send=(status,body)=>{res.statusCode=status;res.end(JSON.stringify(body));};
    if(req.method==='OPTIONS'){res.statusCode=204;res.end();return;}
    const url=new URL(req.url,'http://localhost');
    if(req.method==='GET' && url.pathname==='/health')return send(200,{status:'ok',service:'TemuBarang Demo API'});
    if(req.method==='GET' && url.pathname==='/test/error-500')return send(500,{message:'Terjadi kesalahan internal pada server (simulasi pengujian).'});
    if(req.method==='GET' && url.pathname.startsWith('/uploads/')){
      const cleanName = path.basename(url.pathname);
      const filePath = path.join(uploadsDir, cleanName);
      if(!fs.existsSync(filePath)) return send(404, {message: 'Foto tidak ditemukan.'});
      const ext = path.extname(cleanName).toLowerCase();
      const types = {'.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png', '.webp':'image/webp'};
      res.setHeader('Content-Type', types[ext] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return fs.createReadStream(filePath).pipe(res);
    }
    let body={};
    if(['POST','PATCH'].includes(req.method) && url.pathname !== '/upload'){
      try {
        let raw='';
        for await(const chunk of req){raw+=chunk.toString(); if(raw.length>16384)return send(413,{message:'Payload terlalu besar.'});}
        body=raw?JSON.parse(raw):{};
      }catch{return send(400,{message:'Format JSON tidak valid.'});}
    }
    if(req.method==='POST'&&url.pathname==='/auth/register'){
      const name=body.name?.trim(),email=body.email?.trim().toLowerCase(),password=body.password;
      if(!validStr(name,2,100)||!validStr(email,5,120)||!email.includes('@')||!validStr(password,8,128))return send(400,{message:'Nama, email, atau password tidak valid (minimal 8 karakter).'});
      if(db.users.some(u=>u.email===email))return send(409,{message:'Akun sudah terdaftar.'});
      const id=Math.max(0,...db.users.map(u=>u.id))+1;
      db.users.push({id,name,email,passwordHash:hashPassword(password),role:'user'});save();
      return send(201,{message:'Registrasi berhasil.',user:{id,name,email}});
    }
    if(req.method==='POST'&&url.pathname==='/auth/login'){
      const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
      const pass=typeof body.password==='string'?body.password:'';
      if(!email||!pass)return send(400,{message:'Email dan password wajib diisi.'});
      const now=Date.now(),key=req.socket.remoteAddress||'unknown';
      const record=attempts.get(key)||{count:0,until:0};
      if(record.until>now)return send(429,{message:'Terlalu banyak percobaan. Coba lagi nanti.'});
      const user=db.users.find(u=>u.email===email);
      if(!user||!verifyPassword(pass,user.passwordHash)){
        const count=record.count+1;attempts.set(key,{count:count>=12?0:count,until:count>=12?now+60000:0});
        return send(401,{message:'Email atau password salah.'});
      }
      attempts.delete(key);
      const nowSec = Math.floor(now/1000);
      const accessToken = sign({sub:user.id, type:'access', jti:crypto.randomUUID(), iat:nowSec, exp:nowSec + 3600});
      const refreshToken = sign({sub:user.id, type:'refresh', jti:crypto.randomUUID(), iat:nowSec, exp:nowSec + 7 * 86400});
      return send(200,{
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: 'Bearer',
        expires_in: 3600,
        user: publicUser(user)
      });
    }
    // Week 5 Task 03: Endpoint POST /auth/refresh untuk memperbarui access token via refresh token & token rotation
    if(req.method==='POST'&&url.pathname==='/auth/refresh'){
      const rToken = typeof body.refresh_token === 'string' ? body.refresh_token.trim() : '';
      if(!rToken) return send(400, {message: 'Refresh token wajib diisi.'});
      const valid = validateToken(rToken, 'refresh');
      if(!valid) return send(401, {message: 'Refresh token tidak valid, kedaluwarsa, atau telah dicabut.'});

      // Token rotation: cabut jti refresh token yang lama
      db.revokedJtis.push(valid.tokenData.jti);

      // Terbitkan access token baru dan refresh token baru
      const nowSec = Math.floor(Date.now()/1000);
      const newAccessToken = sign({sub:valid.user.id, type:'access', jti:crypto.randomUUID(), iat:nowSec, exp:nowSec + 3600});
      const newRefreshToken = sign({sub:valid.user.id, type:'refresh', jti:crypto.randomUUID(), iat:nowSec, exp:nowSec + 7 * 86400});
      save();

      return send(200, {
        access_token: newAccessToken,
        refresh_token: newRefreshToken,
        token_type: 'Bearer',
        expires_in: 3600,
        user: publicUser(valid.user)
      });
    }
    // Week 5 Task 03: Endpoint POST /auth/logout - mencabut jti access token & refresh token pada server
    if(req.method==='POST'&&url.pathname==='/auth/logout'){
      const authorization=req.headers.authorization||'';
      const bearer=authorization.startsWith('Bearer ')?authorization.slice(7):'';
      let revokedCount = 0;

      if(bearer){
        const decoded = decodeToken(bearer);
        if(decoded && decoded.jti){
          if(!db.revokedJtis.includes(decoded.jti)) db.revokedJtis.push(decoded.jti);
          revokedCount++;
        }
      }
      if(body && typeof body.refresh_token === 'string' && body.refresh_token.trim()){
        const decodedRefresh = decodeToken(body.refresh_token.trim());
        if(decodedRefresh && decodedRefresh.jti){
          if(!db.revokedJtis.includes(decodedRefresh.jti)) db.revokedJtis.push(decodedRefresh.jti);
          revokedCount++;
        }
      }
      const decodedAccess = bearer ? decodeToken(bearer) : null;
      const pushToken = typeof body?.expoPushToken === 'string' ? body.expoPushToken.trim() : '';
      if (decodedAccess?.sub && isValidExpoPushToken(pushToken)) {
        const before = db.pushTokens.length;
        db.pushTokens = db.pushTokens.filter(entry => !(Number(entry.userId) === Number(decodedAccess.sub) && entry.token === pushToken));
        if (db.pushTokens.length !== before) revokedCount++;
      }
      if(revokedCount === 0){
        return send(401, {message: 'Sesi tidak valid atau sudah berakhir. Silakan login.'});
      }
      save();
      return send(200, {message: 'Logout berhasil. Sesi dan token telah dicabut.'});
    }
    const authorization=req.headers.authorization||'';
    const auth=authorization.startsWith('Bearer ')?validateToken(authorization.slice(7)):null;
    if(!auth)return send(401,{message:'Sesi tidak valid atau sudah berakhir. Silakan login.'});
    // Week 11 Task 01 — simpan token perangkat yang terautentikasi, tanpa pernah mengirimkannya ke client lain.
    if (req.method === 'POST' && url.pathname === '/push/register') {
      const token = typeof body.expoPushToken === 'string' ? body.expoPushToken.trim() : '';
      const platform = typeof body.platform === 'string' ? body.platform.toLowerCase() : '';
      if (!isValidExpoPushToken(token)) return send(400, { message: 'Expo Push Token tidak valid.' });
      if (!['ios', 'android'].includes(platform)) return send(400, { message: 'Platform perangkat harus ios atau android.' });
      const existing = db.pushTokens.find(entry => entry.token === token);
      if (existing) {
        existing.userId = auth.user.id;
        existing.platform = platform;
        existing.updatedAt = new Date().toISOString();
      } else {
        db.pushTokens.push({ userId: auth.user.id, token, platform, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      }
      save();
      return send(200, { registered: true, platform, message: 'Perangkat berhasil didaftarkan untuk notifikasi TemuBarang.' });
    }
    if (req.method === 'POST' && url.pathname === '/push/unregister') {
      const token = typeof body.expoPushToken === 'string' ? body.expoPushToken.trim() : '';
      if (!isValidExpoPushToken(token)) return send(400, { message: 'Expo Push Token tidak valid.' });
      const before = db.pushTokens.length;
      db.pushTokens = db.pushTokens.filter(entry => !(Number(entry.userId) === Number(auth.user.id) && entry.token === token));
      if (db.pushTokens.length !== before) save();
      return send(200, { registered: false, message: 'Registrasi notifikasi perangkat ini telah dihentikan.' });
    }
    if (req.method === 'GET' && url.pathname === '/push/status') {
      const devices = registrationsForUser(auth.user.id);
      return send(200, { enabled: devices.length > 0, registeredDevices: devices.length });
    }
    // Week 11 Task 02 — endpoint demonstrasi hanya dapat mengirim notifikasi ke perangkat akun sendiri.
    if (req.method === 'POST' && url.pathname === '/push/test') {
      const devices = registrationsForUser(auth.user.id);
      if (!devices.length) return send(409, { message: 'Belum ada perangkat yang terdaftar. Aktifkan notifikasi terlebih dahulu.' });
      const rateKey = `push-test:${auth.user.id}`;
      const now = Date.now();
      const recentTests = (attempts.get(rateKey) || []).filter(timestamp => now - timestamp < 60_000);
      if (recentTests.length >= 3) return send(429, { message: 'Batas notifikasi uji tercapai. Coba kembali satu menit lagi.' });
      recentTests.push(now);
      attempts.set(rateKey, recentTests);
      try {
        const delivery = await sendUserNotification(auth.user.id, {
          title: 'Notifikasi TemuBarang berhasil',
          body: 'Push Notification aktif. Perangkat ini berhasil menerima pesan dari backend TemuBarang.',
          data: { type: 'push_test' },
        });
        if (delivery.sent === 0) return send(502, { message: 'Expo Push Service belum menerima notifikasi uji. Periksa kredensial dan ticket pengiriman.', ...delivery });
        return send(200, { message: 'Permintaan notifikasi uji berhasil dikirim ke Expo Push Service.', ...delivery });
      } catch (error) {
        console.warn('[PUSH TEST FAILED]', error?.message || 'Unknown Expo Push Service error');
        return send(502, { message: 'Expo Push Service gagal menerima notifikasi uji. Periksa koneksi server dan kredensial push.' });
      }
    }
    if(req.method==='POST'&&url.pathname==='/upload'){
      const contentType = req.headers['content-type'] || '';
      if(contentType.includes('application/json')){
        let raw = '';
        try {
          for await(const chunk of req){
            raw += chunk.toString();
            if(raw.length > 25 * 1024 * 1024) return send(413, {message: 'Ukuran foto maksimal 25 MB.'});
          }
          const parsed = JSON.parse(raw);
          const base64Data = parsed.photoBase64 || parsed.base64 || parsed.image;
          if(!base64Data) return send(400, {message: 'Data foto base64 tidak ditemukan.'});
          const cleanB64 = base64Data.replace(/^data:image\/\w+;base64,/, '');
          const buffer = Buffer.from(cleanB64, 'base64');
          const ext = (parsed.ext || '.jpg').toLowerCase();
          const safeExt = ext.startsWith('.') ? ext : '.' + ext;
          const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`;
          fs.writeFileSync(path.join(uploadsDir, filename), buffer);
          const host = req.headers.host || 'localhost:4000';
          const protocol = req.headers['x-forwarded-proto'] || 'http';
          const fileUrl = `${protocol}://${host}/uploads/${filename}`;
          console.log(`[UPLOAD B64 OK] ${filename} (${buffer.length} bytes)`);
          return send(201,{
            message: 'Foto berhasil diunggah.',
            url: fileUrl,
            filename: filename,
            size: buffer.length,
            mimetype: 'image/jpeg'
          });
        } catch(e) {
          console.error('[UPLOAD B64 ERR]', e.message);
          return send(400, {message: 'Format data foto tidak valid.'});
        }
      }
      return uploadMiddleware(req, res, (err) => {
        if(err){
          console.error('[UPLOAD MULTIPART ERR]', err.message);
          if(err.code==='LIMIT_FILE_SIZE')return send(400,{message:'Ukuran file maksimal 25 MB.'});
          return send(400,{message:err.message||'Gagal memproses unggahan file.'});
        }
        const file = req.file || req.files?.photo?.[0] || req.files?.image?.[0] || req.files?.file?.[0];
        if(!file)return send(400,{message:'File foto tidak ditemukan dalam request (gunakan field "photo").'});
        const host = req.headers.host || 'localhost:4000';
        const protocol = req.headers['x-forwarded-proto'] || 'http';
        const fileUrl = `${protocol}://${host}/uploads/${file.filename}`;
        console.log(`[UPLOAD MULTIPART OK] ${file.filename} (${file.size} bytes)`);
        return send(201,{
          message:'Foto berhasil diunggah.',
          url:fileUrl,
          filename:file.filename,
          size:file.size,
          mimetype:file.mimetype
        });
      });
    }
    if(req.method==='GET'&&url.pathname==='/me')return send(200,{user:publicUser(auth.user)});

    if(req.method==='GET'&&url.pathname==='/barang'){
      return send(200,{data:db.barang.slice().sort((a,b)=>b.id-a.id).map(item=>publicBarang(item,auth.user.id))});
    }
    if(req.method==='POST'&&url.pathname==='/barang'){
      const jenisLaporan = body.jenisLaporan || body.status;
      const required=['nama','kategori','deskripsi','lokasi'];
      if(required.some(k=>!validStr(body[k],1,k==='deskripsi'?600:130))||!['Hilang','Ditemukan'].includes(jenisLaporan)||(jenisLaporan==='Hilang'&&!validStr(body.verificationSecret,4,100)))return send(400,{message:'Lengkapi laporan dan pilih jenis laporan. Untuk laporan kehilangan, isi ciri rahasia minimal 4 karakter.'});
      const hasLatitude = body.latitude !== null && body.latitude !== undefined && body.latitude !== '';
      const hasLongitude = body.longitude !== null && body.longitude !== undefined && body.longitude !== '';
      const latitude = hasLatitude ? Number(body.latitude) : null;
      const longitude = hasLongitude ? Number(body.longitude) : null;
      const accuracy = body.accuracy === null || body.accuracy === undefined || body.accuracy === '' ? null : Number(body.accuracy);
      if (hasLatitude !== hasLongitude ||
          (hasLatitude && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
          (hasLongitude && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) ||
          (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0))) {
        return send(400,{message:'Koordinat GPS atau akurasi lokasi tidak valid.'});
      }
      const id=Math.max(0,...db.barang.map(b=>b.id))+1;
      const statusAwal = jenisLaporan === 'Hilang' ? 'Belum Ditemukan' : 'Menunggu Pemilik';
      const b={
        id,nama:body.nama.trim(),kategori:body.kategori.trim(),deskripsi:body.deskripsi.trim(),lokasi:body.lokasi.trim(),
        tanggal:new Date().toISOString().slice(0,10),image:validStr(body.image,1,1000)?body.image:'',
        jenisLaporan,status:statusAwal,pelapor:auth.user.name,ownerId:auth.user.id,
        verificationStatus:'Belum diverifikasi',
        verificationSecretHash:jenisLaporan==='Hilang'?hashPassword(body.verificationSecret.trim().toLocaleLowerCase('id')):'',
        latitude,longitude,accuracy,alamat:validStr(body.alamat,1,300)?body.alamat.trim():'',
        kontak:validStr(body.kontak,1,140)?body.kontak.trim():''
      };
      db.barang.push(b);save();
      if (jenisLaporan === 'Ditemukan') schedulePotentialMatchNotifications(b);
      return send(201,{data:publicBarang(b,auth.user.id)});
    }
    // =========================================================================
    // VERIFIKASI BUKTI MANUAL OLEH PENEMU & RUANG KOORDINASI PASANGAN TERVERIFIKASI
    // =========================================================================
    const manualRespondMatch = url.pathname.match(/^\/barang\/(\d+)\/manual-claim\/(\d+)\/respond$/);
    if (manualRespondMatch && req.method === 'POST') {
      const foundId = Number(manualRespondMatch[1]);
      const claimId = Number(manualRespondMatch[2]);
      const foundReport = db.barang.find(x => x.id === foundId);
      if (!foundReport || foundReport.jenisLaporan !== 'Ditemukan') {
        return send(404, { message: 'Laporan barang temuan tidak ditemukan.' });
      }
      if (Number(foundReport.ownerId) !== Number(auth.user.id)) {
        return send(403, { message: 'Hanya pelapor barang temuan yang dapat meninjau bukti kepemilikan ini.' });
      }
      const claim = db.manualClaims.find(c => c.id === claimId && Number(c.foundReportId) === foundId);
      if (!claim) return send(404, { message: 'Pengajuan klaim manual tidak ditemukan.' });
      if (claim.status !== 'Menunggu Persetujuan') {
        return send(409, { message: 'Pengajuan klaim ini sudah pernah diproses.' });
      }
      const decision = typeof body.decision === 'string' ? body.decision.trim().toLowerCase() : '';
      if (!['approve', 'reject'].includes(decision)) {
        return send(400, { message: 'Keputusan harus berupa approve atau reject.' });
      }
      const note = validStr(body.note, 1, 240) ? body.note.trim() : '';

      if (decision === 'reject') {
        claim.status = 'Ditolak';
        claim.reviewerNote = note || 'Bukti belum sesuai dengan ciri barang yang ditemukan.';
        claim.respondedAt = new Date().toISOString();
        save();
        scheduleUserNotification(claim.claimantId, {
          title: 'Pengajuan bukti klaim belum disetujui',
          body: claim.reviewerNote,
          data: { type: 'claim_update', barangId: Number(foundReport.id), relatedLostReportId: Number(claim.lostReportId) },
        });
        return send(200, { message: 'Pengajuan klaim ditolak.', claim });
      }

      // decision === 'approve'
      if (foundReport.status !== 'Menunggu Pemilik' || foundReport.matchedReportId) {
        return send(409, { message: 'Barang temuan ini sudah dipasangkan dengan laporan lain.' });
      }
      const lostReport = claim.lostReportId
        ? db.barang.find(item => item.id === Number(claim.lostReportId))
        : null;
      if (claim.lostReportId && (!lostReport || lostReport.jenisLaporan !== 'Hilang' || lostReport.status !== 'Belum Ditemukan' || lostReport.matchedReportId)) {
        return send(409, { message: 'Laporan kehilangan pengklaim sudah tidak aktif atau telah dipasangkan.' });
      }

      const matchedAt = new Date().toISOString();
      foundReport.status = 'Menunggu Pengambilan';
      foundReport.verificationStatus = 'Terverifikasi';
      foundReport.matchedAt = matchedAt;
      if (lostReport) {
        foundReport.matchedReportId = lostReport.id;
        lostReport.status = 'Menunggu Pengambilan';
        lostReport.verificationStatus = 'Terverifikasi';
        lostReport.matchedReportId = foundReport.id;
        lostReport.matchedAt = matchedAt;
        if (claim.claimantKontak && !lostReport.kontak) {
          lostReport.kontak = claim.claimantKontak;
        }
      } else {
        foundReport.claimedByUserId = claim.claimantId;
        foundReport.claimedByName = claim.claimantName;
        foundReport.claimantKontak = claim.claimantKontak || '';
      }

      claim.status = 'Disetujui';
      claim.reviewerNote = note;
      claim.respondedAt = matchedAt;
      db.manualClaims.forEach(other => {
        if (
          other.id !== claim.id &&
          other.status === 'Menunggu Persetujuan' &&
          (Number(other.foundReportId) === foundReport.id || (lostReport && Number(other.lostReportId) === lostReport.id))
        ) {
          other.status = 'Ditolak';
          other.reviewerNote = 'Laporan telah dipasangkan dengan klaim yang terverifikasi.';
          other.respondedAt = matchedAt;
        }
      });
      save();
      scheduleUserNotification(claim.claimantId, {
        title: 'Bukti kepemilikan disetujui penemu!',
        body: 'Klaimmu disetujui. Buka Detail Laporan untuk melihat kontak & chat koordinasi pengambilan.',
        data: {
          type: 'claim_update',
          barangId: Number(lostReport ? lostReport.id : foundReport.id),
          relatedFoundReportId: Number(foundReport.id),
        },
      });
      return send(200, {
        message: 'Klaim disetujui! Ruang kontak & chat koordinasi telah dibuka.',
        foundItem: publicBarang(foundReport, auth.user.id),
        lostItem: lostReport ? publicBarang(lostReport, auth.user.id) : null,
        claim,
      });
    }

    const extraMatch = url.pathname.match(/^\/barang\/(\d+)\/(manual-claims|manual-claim|coordination)(?:\/(messages|contact))?$/);
    if (extraMatch) {
      const targetId = Number(extraMatch[1]);
      const section = extraMatch[2];
      const subAction = extraMatch[3] || null;
      const targetItem = db.barang.find(x => x.id === targetId);
      if (!targetItem) return send(404, { message: 'Barang tidak ditemukan.' });

      if (section === 'manual-claims' && req.method === 'GET' && !subAction) {
        const isFinder = Number(targetItem.ownerId) === Number(auth.user.id);
        const list = db.manualClaims
          .filter(c => Number(c.foundReportId) === targetId && (isFinder || Number(c.claimantId) === Number(auth.user.id)))
          .sort((a, b) => b.id - a.id)
          .map(c => {
            const lostRef = c.lostReportId ? db.barang.find(item => item.id === Number(c.lostReportId)) : null;
            return {
              id: c.id,
              foundReportId: c.foundReportId,
              lostReportId: c.lostReportId || null,
              lostReportName: lostRef?.nama || 'Klaim Langsung (Tanpa Laporan Hilang)',
              claimantName: isFinder || Number(c.claimantId) === Number(auth.user.id) ? c.claimantName : 'Mahasiswa',
              proofMessage: c.proofMessage,
              status: c.status,
              reviewerNote: c.reviewerNote || '',
              createdAt: c.createdAt,
              respondedAt: c.respondedAt || null,
            };
          });
        return send(200, { data: list });
      }

      if (section === 'manual-claim' && req.method === 'POST' && !subAction) {
        if (targetItem.jenisLaporan !== 'Ditemukan') {
          return send(400, { message: 'Pengajuan bukti manual hanya berlaku pada laporan barang ditemukan.' });
        }
        if (Number(targetItem.ownerId) === Number(auth.user.id)) {
          return send(403, { message: 'Anda tidak dapat mengklaim laporan temuan milik sendiri.' });
        }
        if (targetItem.status !== 'Menunggu Pemilik' || targetItem.matchedReportId) {
          return send(409, { message: 'Barang temuan ini sudah dipasangkan atau selesai.' });
        }
        const lostReportId = body.lostReportId ? Number(body.lostReportId) : null;
        const lostReport = lostReportId ? db.barang.find(item => item.id === lostReportId) : null;
        if (lostReportId) {
          if (!lostReport || lostReport.jenisLaporan !== 'Hilang') {
            return send(404, { message: 'Laporan kehilangan tidak ditemukan.' });
          }
          if (Number(lostReport.ownerId) !== Number(auth.user.id)) {
            return send(403, { message: 'Gunakan laporan kehilangan yang dibuat oleh akun Anda sendiri.' });
          }
          if (lostReport.status !== 'Belum Ditemukan' || lostReport.matchedReportId) {
            return send(409, { message: 'Laporan kehilangan Anda sudah terpasang atau tidak aktif.' });
          }
        }
        if (!validStr(body.proofMessage, 10, 500)) {
          return send(400, { message: 'Tuliskan bukti kepemilikan detail minimal 10 karakter agar penemu dapat memastikannya.' });
        }
        const claimantKontak = validStr(body.kontak, 1, 140) ? body.kontak.trim() : (lostReport?.kontak || '');
        const existingPending = db.manualClaims.find(
          c =>
            Number(c.foundReportId) === targetItem.id &&
            Number(c.claimantId) === Number(auth.user.id) &&
            c.status === 'Menunggu Persetujuan'
        );
        if (existingPending) {
          existingPending.lostReportId = lostReport ? lostReport.id : null;
          existingPending.proofMessage = body.proofMessage.trim();
          existingPending.claimantKontak = claimantKontak;
          existingPending.updatedAt = new Date().toISOString();
          save();
          return send(200, {
            message: 'Bukti kepemilikan berhasil diperbarui dan menunggu peninjauan penemu.',
            claim: existingPending,
          });
        }
        const newClaim = {
          id: Math.max(0, ...db.manualClaims.map(c => Number(c.id) || 0)) + 1,
          foundReportId: targetItem.id,
          lostReportId: lostReport ? lostReport.id : null,
          claimantId: auth.user.id,
          claimantName: auth.user.name,
          finderId: targetItem.ownerId,
          proofMessage: body.proofMessage.trim(),
          claimantKontak,
          status: 'Menunggu Persetujuan',
          reviewerNote: '',
          createdAt: new Date().toISOString(),
        };
        db.manualClaims.push(newClaim);
        save();
        scheduleUserNotification(targetItem.ownerId, {
          title: 'Ada pengajuan bukti kepemilikan baru',
          body: `${auth.user.name} mengirim bukti kepemilikan untuk "${targetItem.nama}". Buka detail laporan untuk meninjau.`,
          data: {
            type: 'claim_update',
            barangId: Number(targetItem.id),
            ...(lostReport ? { relatedLostReportId: Number(lostReport.id) } : {}),
          },
        });
        return send(201, {
          message: 'Bukti kepemilikan terkirim ke penemu barang. Tunggu penemu menyetujuinya.',
          claim: newClaim,
        });
      }

      if (section === 'coordination') {
        const pairedReport = targetItem.matchedReportId
          ? db.barang.find(item => item.id === Number(targetItem.matchedReportId))
          : null;
        const isDirectClaim = Boolean(targetItem.claimedByUserId);
        const isDirectFinder = Boolean(targetItem.finderUserId);
        if (!pairedReport && !isDirectClaim && !isDirectFinder) {
          return send(409, { message: 'Ruang koordinasi hanya terbuka setelah klaim disetujui/terverifikasi.' });
        }
        const isTargetOwner = Number(targetItem.ownerId) === Number(auth.user.id);
        const isPairedOwner = pairedReport ? Number(pairedReport.ownerId) === Number(auth.user.id) : false;
        const isDirectClaimant = isDirectClaim && Number(targetItem.claimedByUserId) === Number(auth.user.id);
        const isDirectFinderUser = isDirectFinder && Number(targetItem.finderUserId) === Number(auth.user.id);
        if (!isTargetOwner && !isPairedOwner && !isDirectClaimant && !isDirectFinderUser) {
          return send(403, { message: 'Hanya pemilik dan penemu yang berpasangan yang dapat mengakses kontak & chat koordinasi.' });
        }

        if (pairedReport) {
          const myReport = isTargetOwner ? targetItem : pairedReport;
          const partnerReport = isTargetOwner ? pairedReport : targetItem;
          const partnerUser = db.users.find(u => Number(u.id) === Number(partnerReport.ownerId)) || null;
          const pairKey = [Math.min(targetItem.id, pairedReport.id), Math.max(targetItem.id, pairedReport.id)].join('-');

          if (req.method === 'GET' && !subAction) {
            const messages = db.coordinationMessages
              .filter(m => m.pairKey === pairKey)
              .sort((a, b) => a.id - b.id);
            return send(200, {
              pairKey,
              myKontak: myReport.kontak || '',
              partner: {
                name: partnerUser?.name || partnerReport.pelapor || 'Tim Kampus',
                email: partnerUser?.email || '',
                role: partnerReport.jenisLaporan === 'Hilang' ? 'Pemilik Barang' : 'Penemu Barang',
                kontak: partnerReport.kontak || '',
                reportName: partnerReport.nama,
              },
              messages,
            });
          }

          if (req.method === 'PATCH' && subAction === 'contact') {
            if (body.kontak !== undefined && body.kontak !== '' && !validStr(body.kontak, 1, 140)) {
              return send(400, { message: 'Kontak koordinasi maksimal 140 karakter.' });
            }
            myReport.kontak = typeof body.kontak === 'string' ? body.kontak.trim() : '';
            save();
            return send(200, { message: 'Kontak koordinasi diperbarui.', myKontak: myReport.kontak });
          }

          if (req.method === 'POST' && subAction === 'messages') {
            if (!validStr(body.text, 1, 400)) {
              return send(400, { message: 'Pesan koordinasi harus berisi 1–400 karakter.' });
            }
            const msg = {
              id: Math.max(0, ...db.coordinationMessages.map(m => Number(m.id) || 0)) + 1,
              pairKey,
              senderId: auth.user.id,
              senderName: auth.user.name,
              text: body.text.trim(),
              createdAt: new Date().toISOString(),
            };
            db.coordinationMessages.push(msg);
            save();
            if (Number(partnerReport.ownerId) > 0) {
              scheduleUserNotification(partnerReport.ownerId, {
                title: `Pesan koordinasi dari ${auth.user.name}`,
                body: msg.text,
                data: { type: 'claim_update', barangId: Number(partnerReport.id) },
              });
            }
            return send(201, { message: 'Pesan terkirim.', data: msg });
          }
        } else if (isDirectFinder) {
          // Penemu langsung mengabari pemilik pada laporan Barang Hilang (tanpa buat laporan baru)
          const pairKey = `direct-lost-${targetItem.id}-${targetItem.finderUserId}`;
          const ownerUser = db.users.find(u => Number(u.id) === Number(targetItem.ownerId)) || null;
          const finderUser = db.users.find(u => Number(u.id) === Number(targetItem.finderUserId)) || null;

          if (req.method === 'GET' && !subAction) {
            const messages = db.coordinationMessages
              .filter(m => m.pairKey === pairKey)
              .sort((a, b) => a.id - b.id);
            return send(200, {
              pairKey,
              myKontak: isTargetOwner ? (targetItem.kontak || '') : (targetItem.finderKontak || ''),
              partner: isTargetOwner
                ? {
                    name: finderUser?.name || targetItem.finderName || 'Penemu Barang',
                    email: finderUser?.email || '',
                    role: 'Penemu Barang',
                    kontak: targetItem.finderKontak || '',
                    reportName: targetItem.nama,
                  }
                : {
                    name: ownerUser?.name || targetItem.pelapor || 'Pemilik Barang',
                    email: ownerUser?.email || '',
                    role: 'Pemilik Barang',
                    kontak: targetItem.kontak || '',
                    reportName: targetItem.nama,
                  },
              messages,
            });
          }

          if (req.method === 'PATCH' && subAction === 'contact') {
            if (body.kontak !== undefined && body.kontak !== '' && !validStr(body.kontak, 1, 140)) {
              return send(400, { message: 'Kontak koordinasi maksimal 140 karakter.' });
            }
            const nextVal = typeof body.kontak === 'string' ? body.kontak.trim() : '';
            if (isTargetOwner) targetItem.kontak = nextVal;
            else targetItem.finderKontak = nextVal;
            save();
            return send(200, { message: 'Kontak koordinasi diperbarui.', myKontak: nextVal });
          }

          if (req.method === 'POST' && subAction === 'messages') {
            if (!validStr(body.text, 1, 400)) {
              return send(400, { message: 'Pesan koordinasi harus berisi 1–400 karakter.' });
            }
            const msg = {
              id: Math.max(0, ...db.coordinationMessages.map(m => Number(m.id) || 0)) + 1,
              pairKey,
              senderId: auth.user.id,
              senderName: auth.user.name,
              text: body.text.trim(),
              createdAt: new Date().toISOString(),
            };
            db.coordinationMessages.push(msg);
            save();
            const recipientId = isTargetOwner ? targetItem.finderUserId : targetItem.ownerId;
            if (Number(recipientId) > 0) {
              scheduleUserNotification(recipientId, {
                title: `Pesan koordinasi dari ${auth.user.name}`,
                body: msg.text,
                data: { type: 'claim_update', barangId: Number(targetItem.id) },
              });
            }
            return send(201, { message: 'Pesan terkirim.', data: msg });
          }
        } else {
          // Klaim langsung tanpa laporan kehilangan
          const pairKey = `direct-${targetItem.id}-${targetItem.claimedByUserId}`;
          const finderUser = db.users.find(u => Number(u.id) === Number(targetItem.ownerId)) || null;
          const claimantUser = db.users.find(u => Number(u.id) === Number(targetItem.claimedByUserId)) || null;

          if (req.method === 'GET' && !subAction) {
            const messages = db.coordinationMessages
              .filter(m => m.pairKey === pairKey)
              .sort((a, b) => a.id - b.id);
            return send(200, {
              pairKey,
              myKontak: isTargetOwner ? (targetItem.kontak || '') : (targetItem.claimantKontak || ''),
              partner: isTargetOwner
                ? {
                    name: claimantUser?.name || targetItem.claimedByName || 'Pemilik Barang',
                    email: claimantUser?.email || '',
                    role: 'Pemilik Barang',
                    kontak: targetItem.claimantKontak || '',
                    reportName: targetItem.nama,
                  }
                : {
                    name: finderUser?.name || targetItem.pelapor || 'Penemu Barang',
                    email: finderUser?.email || '',
                    role: 'Penemu Barang',
                    kontak: targetItem.kontak || '',
                    reportName: targetItem.nama,
                  },
              messages,
            });
          }

          if (req.method === 'PATCH' && subAction === 'contact') {
            if (body.kontak !== undefined && body.kontak !== '' && !validStr(body.kontak, 1, 140)) {
              return send(400, { message: 'Kontak koordinasi maksimal 140 karakter.' });
            }
            const nextVal = typeof body.kontak === 'string' ? body.kontak.trim() : '';
            if (isTargetOwner) targetItem.kontak = nextVal;
            else targetItem.claimantKontak = nextVal;
            save();
            return send(200, { message: 'Kontak koordinasi diperbarui.', myKontak: nextVal });
          }

          if (req.method === 'POST' && subAction === 'messages') {
            if (!validStr(body.text, 1, 400)) {
              return send(400, { message: 'Pesan koordinasi harus berisi 1–400 karakter.' });
            }
            const msg = {
              id: Math.max(0, ...db.coordinationMessages.map(m => Number(m.id) || 0)) + 1,
              pairKey,
              senderId: auth.user.id,
              senderName: auth.user.name,
              text: body.text.trim(),
              createdAt: new Date().toISOString(),
            };
            db.coordinationMessages.push(msg);
            save();
            const recipientId = isTargetOwner ? targetItem.claimedByUserId : targetItem.ownerId;
            if (Number(recipientId) > 0) {
              scheduleUserNotification(recipientId, {
                title: `Pesan koordinasi dari ${auth.user.name}`,
                body: msg.text,
                data: { type: 'claim_update', barangId: Number(targetItem.id) },
              });
            }
            return send(201, { message: 'Pesan terkirim.', data: msg });
          }
        }
      }
    }

    const foundNotifyMatch = url.pathname.match(/^\/barang\/(\d+)\/found-notify$/);
    if (foundNotifyMatch && req.method === 'POST') {
      const lostId = Number(foundNotifyMatch[1]);
      const lostReport = db.barang.find(x => x.id === lostId);
      if (!lostReport || lostReport.jenisLaporan !== 'Hilang') {
        return send(404, { message: 'Laporan barang hilang tidak ditemukan.' });
      }
      if (Number(lostReport.ownerId) === Number(auth.user.id)) {
        return send(403, { message: 'Anda tidak dapat menandai laporan milik sendiri.' });
      }
      if (lostReport.status !== 'Belum Ditemukan' || lostReport.matchedReportId || lostReport.finderUserId) {
        return send(409, { message: 'Laporan ini sudah ditangani atau sedang dalam proses pengambilan.' });
      }
      if (!validStr(body.note, 5, 400)) {
        return send(400, { message: 'Tuliskan pesan singkat minimal 5 karakter (lokasi/kondisi barang).' });
      }
      const finderKontak = validStr(body.kontak, 1, 140) ? body.kontak.trim() : '';
      const nowIso = new Date().toISOString();
      lostReport.status = 'Menunggu Pengambilan';
      lostReport.verificationStatus = 'Terverifikasi';
      lostReport.matchedAt = nowIso;
      lostReport.finderUserId = auth.user.id;
      lostReport.finderName = auth.user.name;
      lostReport.finderKontak = finderKontak;

      const pairKey = `direct-lost-${lostReport.id}-${auth.user.id}`;
      const firstMsg = {
        id: Math.max(0, ...db.coordinationMessages.map(m => Number(m.id) || 0)) + 1,
        pairKey,
        senderId: auth.user.id,
        senderName: auth.user.name,
        text: body.note.trim(),
        createdAt: nowIso,
      };
      db.coordinationMessages.push(firstMsg);
      save();
      scheduleUserNotification(lostReport.ownerId, {
        title: `Barangmu ditemukan oleh ${auth.user.name}!`,
        body: body.note.trim(),
        data: { type: 'claim_update', barangId: Number(lostReport.id) },
      });
      return send(200, {
        message: 'Kabar terkirim ke pemilik! Ruang kontak & chat koordinasi sudah dibuka.',
        data: publicBarang(lostReport, auth.user.id),
      });
    }

    const match=url.pathname.match(/^\/barang\/(\d+)(?:\/(claim|verify|status|report))?$/);
    if(match){
      const itemId=Number(match[1]);
      const action=match[2] || null;
      const b=db.barang.find(x=>x.id===itemId);
      if(!b)return send(404,{message:'Barang tidak ditemukan.'});
      if(req.method==='GET'&&!action)return send(200,{data:publicBarang(b,auth.user.id)});

      // Klaim barang temuan harus diverifikasi memakai rahasia pada laporan kehilangan milik pengklaim.
      if(req.method==='POST'&&action==='claim'){
        if(b.jenisLaporan!=='Ditemukan')return send(400,{message:'Klaim hanya dapat dilakukan pada laporan barang ditemukan.'});
        if(b.ownerId===auth.user.id)return send(403,{message:'Pembuat laporan barang temuan tidak dapat mengklaim laporannya sendiri.'});
        if(b.status!=='Menunggu Pemilik'||b.matchedReportId)return send(409,{message:'Barang temuan sudah diproses atau tidak tersedia untuk diklaim.'});
        const lostReportId=Number(body.lostReportId);
        const lostReport=db.barang.find(item=>item.id===lostReportId);
        if(!lostReport||lostReport.jenisLaporan!=='Hilang')return send(404,{message:'Pilih laporan kehilangan milik Anda yang valid.'});
        if(lostReport.ownerId!==auth.user.id)return send(403,{message:'Klaim harus menggunakan laporan kehilangan yang Anda buat sendiri.'});
        if(lostReport.status!=='Belum Ditemukan'||lostReport.matchedReportId)return send(409,{message:'Laporan kehilangan sudah dipasangkan atau tidak lagi aktif.'});
        if(lostReport.id===b.id)return send(400,{message:'Laporan tidak dapat dipasangkan dengan dirinya sendiri.'});
        const key=`claim:${auth.user.id}:${b.id}`,now=Date.now();
        const recent=(attempts.get(key)||[]).filter(t=>now-t<15*60*1000);
        if(recent.length>=5)return send(429,{message:'Batas percobaan klaim tercapai. Coba lagi 15 menit kemudian.'});
        recent.push(now);attempts.set(key,recent);
        const answer=typeof body.jawaban==='string'?body.jawaban.trim().toLocaleLowerCase('id'):'';
        if(!answer||!verifyPassword(answer,lostReport.verificationSecretHash))return send(400,{message:'Ciri rahasia tidak cocok dengan laporan kehilangan Anda.'});
        const matchedAt=new Date().toISOString();
        b.status='Menunggu Pengambilan';
        b.verificationStatus='Terverifikasi';
        b.matchedReportId=lostReport.id;
        b.matchedAt=matchedAt;
        lostReport.status='Menunggu Pengambilan';
        lostReport.verificationStatus='Terverifikasi';
        lostReport.matchedReportId=b.id;
        lostReport.matchedAt=matchedAt;
        save();
        scheduleUserNotification(b.ownerId, {
          title: 'Klaim barang temuan berhasil diverifikasi',
          body: 'Laporan barang temuanmu telah dipasangkan dengan laporan kehilangan. Lanjutkan koordinasi pengambilan.',
          data: { type: 'claim_update', barangId: Number(b.id), relatedLostReportId: Number(lostReport.id) },
        });
        return send(200,{
          foundItem:publicBarang(b,auth.user.id),
          lostItem:publicBarang(lostReport,auth.user.id),
          message:'Klaim berhasil diverifikasi. Laporan kehilangan dan temuan telah dipasangkan; lanjutkan koordinasi pengambilan dengan petugas kampus.'
        });
      }

      // Endpoint lama dinonaktifkan agar pengguna tidak dapat memverifikasi rahasia pada laporan miliknya sendiri.
      if(req.method==='POST'&&action==='verify'){
        return send(410,{message:'Alur verifikasi lama sudah dinonaktifkan. Gunakan fitur Klaim Barang pada laporan temuan.'});
      }

      if(req.method==='PATCH'&&action==='status'){
        const isLostOwner = Number(b.ownerId) === Number(auth.user.id) && b.jenisLaporan === 'Hilang';
        const isDirectClaimant = b.jenisLaporan === 'Ditemukan' && Number(b.claimedByUserId) === Number(auth.user.id);
        if(!isLostOwner && !isDirectClaimant)return send(403,{message:'Hanya pemilik barang yang dapat mengonfirmasi pengembalian.'});
        if(b.status!=='Menunggu Pengambilan'||b.verificationStatus!=='Terverifikasi'){
          return send(400,{message:'Laporan harus berhasil diverifikasi dan menunggu pengambilan sebelum diselesaikan.'});
        }
        const paired=b.matchedReportId?db.barang.find(item=>item.id===b.matchedReportId):null;
        if(b.matchedReportId && (!paired||paired.matchedReportId!==b.id))return send(409,{message:'Laporan belum memiliki pasangan klaim yang valid. Selesaikan proses klaim terlebih dahulu.'});
        b.status='Selesai Dikembalikan';
        b.returnedAt=new Date().toISOString();
        if(paired){
          paired.status='Selesai Dikembalikan';paired.returnedAt=b.returnedAt;
        }
        save();
        const notifyTarget = isDirectClaimant ? b.ownerId : (paired ? paired.ownerId : b.finderUserId);
        if (Number(notifyTarget) > 0) {
          scheduleUserNotification(notifyTarget, {
            title: 'Barang telah dikembalikan',
            body: 'Pemilik barang telah mengonfirmasi bahwa barang sudah diterima.',
            data: { type: 'return_completed', barangId: Number(paired ? paired.id : b.id) },
          });
        }
        return send(200,{data:publicBarang(b,auth.user.id),pairedItem:paired?publicBarang(paired,auth.user.id):null});
      }

      if(req.method==='PATCH'&&!action){
        if(b.ownerId!==auth.user.id)return send(403,{message:'Hanya pembuat laporan yang dapat mengubah laporannya.'});
        if(b.status==='Selesai Dikembalikan'||b.matchedReportId)return send(409,{message:'Laporan yang sudah dipasangkan atau selesai tidak dapat diedit.'});
        const required=['nama','kategori','deskripsi','lokasi'];
        if(required.some(k=>!validStr(body[k],1,k==='deskripsi'?600:130)))return send(400,{message:'Nama, kategori, deskripsi, dan lokasi wajib diisi.'});
        const hasLatitude=body.latitude!==null&&body.latitude!==undefined&&body.latitude!=='';
        const hasLongitude=body.longitude!==null&&body.longitude!==undefined&&body.longitude!=='';
        const latitude=hasLatitude?Number(body.latitude):null;
        const longitude=hasLongitude?Number(body.longitude):null;
        const accuracy=body.accuracy===null||body.accuracy===undefined||body.accuracy===''?null:Number(body.accuracy);
        if(hasLatitude!==hasLongitude||(hasLatitude&&(!Number.isFinite(latitude)||latitude < -90||latitude > 90))||(hasLongitude&&(!Number.isFinite(longitude)||longitude < -180||longitude > 180))||(accuracy!==null&&(!Number.isFinite(accuracy)||accuracy<0))){
          return send(400,{message:'Koordinat GPS atau akurasi lokasi tidak valid.'});
        }
        if(body.verificationSecret!==undefined&&body.verificationSecret!==''){
          if(b.jenisLaporan!=='Hilang'||!validStr(body.verificationSecret,4,100))return send(400,{message:'Ciri rahasia hanya dapat diatur pada laporan kehilangan dan harus minimal 4 karakter.'});
          b.verificationSecretHash=hashPassword(body.verificationSecret.trim().toLocaleLowerCase('id'));
        }
        b.nama=body.nama.trim();
        b.kategori=body.kategori.trim();
        b.deskripsi=body.deskripsi.trim();
        b.lokasi=body.lokasi.trim();
        b.image=validStr(body.image,1,1000)?body.image:'';
        b.latitude=latitude;b.longitude=longitude;b.accuracy=accuracy;
        b.alamat=validStr(body.alamat,1,300)?body.alamat.trim():'';
        if(body.kontak!==undefined){
          b.kontak=validStr(body.kontak,1,140)?body.kontak.trim():'';
        }
        b.editedAt=new Date().toISOString();
        save();
        return send(200,{data:publicBarang(b,auth.user.id)});
      }

      if(req.method==='DELETE'&&!action){
        if(b.ownerId!==auth.user.id)return send(403,{message:'Hanya pembuat laporan yang dapat menghapus laporannya.'});
        if(b.matchedReportId||b.status==='Selesai Dikembalikan')return send(409,{message:'Laporan yang sudah dipasangkan atau selesai tidak dapat dihapus.'});
        const index=db.barang.findIndex(item=>item.id===b.id);
        db.barang.splice(index,1);
        db.manualClaims = db.manualClaims.filter(c => Number(c.foundReportId) !== b.id && Number(c.lostReportId) !== b.id);
        if(typeof b.image==='string'&&b.image.includes('/uploads/')){
          const fileName=path.basename(b.image.split('?')[0]);
          const filePath=path.join(uploadsDir,fileName);
          try { if(fs.existsSync(filePath))fs.unlinkSync(filePath); } catch { /* File gambar yatim tidak boleh menggagalkan penghapusan laporan. */ }
        }
        save();
        return send(200,{message:'Laporan berhasil dihapus.',id:b.id});
      }

      if(req.method==='POST'&&action==='report'){
        const allowedReasons=['Informasi palsu','Foto tidak sesuai','Duplikasi laporan','Konten tidak pantas','Lainnya'];
        const reason=typeof body.reason==='string'?body.reason.trim():'';
        if(!allowedReasons.includes(reason))return send(400,{message:'Pilih alasan laporan yang tersedia.'});
        if(b.ownerId===auth.user.id)return send(400,{message:'Anda tidak dapat melaporkan laporan milik sendiri.'});
        const alreadyReported=db.moderationReports.some(entry=>entry.itemId===b.id&&entry.reporterId===auth.user.id);
        if(alreadyReported)return send(409,{message:'Anda sudah mengirim laporan untuk barang ini.'});
        const moderationReport={
          id:Math.max(0,...db.moderationReports.map(entry=>Number(entry.id)||0))+1,
          itemId:b.id,reporterId:auth.user.id,reason,
          description:validStr(body.description,1,300)?body.description.trim():'',
          status:'Menunggu Tinjauan',createdAt:new Date().toISOString()
        };
        db.moderationReports.push(moderationReport);save();
        return send(201,{message:'Laporan penyalahgunaan berhasil dikirim untuk ditinjau.',report:{id:moderationReport.id,status:moderationReport.status}});
      }
    }
    return send(404,{message:'Endpoint tidak ditemukan.'});
  };
  return http.createServer((req,res)=>Promise.resolve(handler(req,res)).catch(()=>{if(!res.writableEnded){res.statusCode=500;res.end(JSON.stringify({message:'Kesalahan server.'}));}}));
}
if(require.main===module){
  const port=Number(process.env.PORT||4000);
  createApp().listen(port,'0.0.0.0',()=>console.log(`TemuBarang API siap di port ${port} (LAN; HTTPS wajib untuk deployment publik)`));
}
module.exports={createApp};
