/**
 * TemuBarang All-in-One Dev Runner
 * Menjalankan Server Backend (port 4000) dan Expo Metro Bundler bersamaan dalam 1 terminal.
 * Mendeteksi IP Wi-Fi laptop secara otomatis dan menyinkronkan file .env.
 */
const { spawn } = require('child_process');
const os = require('os');
const fs = require('fs');
const path = require('path');

function getLocalIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    if (/wi-fi|wlan|wireless/i.test(name)) {
      const match = interfaces[name].find(item => item.family === 'IPv4' && !item.internal);
      if (match) return match.address;
    }
  }
  for (const name of Object.keys(interfaces)) {
    for (const item of interfaces[name]) {
      if (item.family === 'IPv4' && !item.internal) {
        if (!item.address.startsWith('192.168.56.') && !item.address.startsWith('169.254.')) {
          return item.address;
        }
      }
    }
  }
  return 'localhost';
}

const localIp = getLocalIp();
const apiUrl = `http://${localIp}:4000`;
console.log('='.repeat(60));
console.log('🚀 TemuBarang All-in-One Dev Runner');
console.log(`📡 IP Wi-Fi Terdeteksi: ${localIp}`);
console.log(`🌐 Server Backend API : ${apiUrl}`);
console.log('='.repeat(60));

// 1. Sinkronkan URL API tanpa menghapus EAS Project ID atau environment variable lain.
const envPath = path.join(__dirname, '..', '.env');
let existingEnvContent = '';
try {
  existingEnvContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
} catch (e) {
  console.warn('⚠️ Gagal membaca .env:', e.message);
}
const preservedEnvLines = existingEnvContent
  .split(/\r?\n/)
  .filter(line => !/^\s*EXPO_PUBLIC_API_BASE_URL\s*=/.test(line));
const envContent = [...preservedEnvLines, `EXPO_PUBLIC_API_BASE_URL=${apiUrl}`]
  .filter(line => line !== '')
  .join('\n') + '\n';
try {
  fs.writeFileSync(envPath, envContent, 'utf8');
  console.log('✅ URL API disinkronkan; konfigurasi EAS dan variabel lain tetap dipertahankan.');
} catch (e) {
  console.warn('⚠️ Gagal memperbarui .env:', e.message);
}

// Muat .env ke proses backend. EXPO_PUBLIC_* dibaca oleh Expo CLI; EXPO_ACCESS_TOKEN
// tetap hanya diberikan ke server Node dan tidak diekspos ke bundle aplikasi.
const localEnv = {};
for (const line of envContent.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const separator = trimmed.indexOf('=');
  if (separator < 1) continue;
  const key = trimmed.slice(0, separator).trim();
  let value = trimmed.slice(separator + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  localEnv[key] = value;
}

const isWin = process.platform === 'win32';

// 2. Jalankan Backend Server (port 4000)
console.log('📦 Memulai Server Backend...');
const server = spawn('node', ['server/server.js'], {
  stdio: 'inherit',
  shell: isWin,
  env: { ...localEnv, ...process.env },
});

// 3. Jalankan Expo Bundler
console.log('📱 Memulai Expo Bundler (bersihkan cache)...');
const expoCmd = isWin ? 'npx.cmd' : 'npx';
const expo = spawn(expoCmd, ['expo', 'start'], {
  stdio: 'inherit',
  shell: isWin,
});

function cleanup() {
  console.log('\n🛑 Menghentikan seluruh proses TemuBarang...');
  try { server.kill(); } catch {}
  try { expo.kill(); } catch {}
  process.exit();
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

