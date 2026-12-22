import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  fetchCoordination,
  sendCoordinationMessage,
  updateCoordinationContact,
} from '../services/api';
import { theme } from '../theme';
import PressableScale from './ui/PressableScale';
import { useToast } from './ui/Toast';
import { lightHaptic } from './ui/motion';

const QUICK_REPLIES = [
  'Bisa ketemu di Perpustakaan?',
  'Barang saya titipkan di Pos Satpam kampus.',
  'Saya sudah di lokasi titik temu.',
  'Nanti kita cocokkan fisik barang saat ketemu ya.',
];

function extractWhatsAppUrl(rawText, partnerName, itemName) {
  if (!rawText || typeof rawText !== 'string') return null;
  const match = rawText.match(/(?:\+?62|0)8[\d\s-]{7,14}/);
  if (!match) return null;
  let digits = match[0].replace(/[^\d]/g, '');
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  if (digits.length < 10) return null;
  const greeting = encodeURIComponent(
    `Halo ${partnerName || ''}, saya dari aplikasi TemuBarang terkait koordinasi serah terima "${itemName || 'barang'}".`
  );
  return `https://wa.me/${digits}?text=${greeting}`;
}

function formatChatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function CoordinationPanel({ barangId, itemName, currentUserId, isCompleted = false }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [data, setData] = useState(null);
  const [chatText, setChatText] = useState('');
  const [sending, setSending] = useState(false);
  const [editingContact, setEditingContact] = useState(false);
  const [contactDraft, setContactDraft] = useState('');
  const [savingContact, setSavingContact] = useState(false);
  const lastSeenMsgIdRef = React.useRef(null);

  const loadCoordination = useCallback(
    async ({ silent = false } = {}) => {
      if (!barangId) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetchCoordination(barangId);
        const incoming = Array.isArray(res?.messages) ? res.messages : [];
        const latestMsg = incoming[incoming.length - 1];
        if (lastSeenMsgIdRef.current !== null && latestMsg && Number(latestMsg.id) > lastSeenMsgIdRef.current) {
          if (Number(latestMsg.senderId) !== Number(currentUserId)) {
            lightHaptic('tap');
            toast.show(`Pesan dari ${latestMsg.senderName}: ${latestMsg.text}`, 'info');
            if (Platform.OS !== 'web') {
              Notifications.scheduleNotificationAsync({
                content: {
                  title: `Pesan baru dari ${latestMsg.senderName}`,
                  body: latestMsg.text,
                  sound: true,
                  data: { type: 'claim_update', barangId: Number(barangId) },
                },
                trigger: null,
              }).catch(() => {});
            }
          }
        }
        if (latestMsg) {
          lastSeenMsgIdRef.current = Number(latestMsg.id);
        } else if (lastSeenMsgIdRef.current === null) {
          lastSeenMsgIdRef.current = 0;
        }
        setData(res);
        setContactDraft(res?.myKontak || '');
        setForbidden(false);
      } catch (e) {
        if (e?.status === 403 || e?.status === 409) {
          setForbidden(true);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [barangId]
  );

  useEffect(() => {
    loadCoordination();
  }, [loadCoordination]);

  // Auto-sync pesan koordinasi setiap 3 detik selama panel terbuka agar terasa real-time tanpa refresh manual
  useEffect(() => {
    if (!barangId || forbidden || isCompleted) return undefined;
    const timer = setInterval(() => {
      loadCoordination({ silent: true });
    }, 3000);
    return () => clearInterval(timer);
  }, [barangId, forbidden, isCompleted, loadCoordination]);

  const partner = data?.partner || null;
  const messages = data?.messages || [];
  const waUrl = useMemo(
    () => extractWhatsAppUrl(partner?.kontak, partner?.name, itemName),
    [partner?.kontak, partner?.name, itemName]
  );

  const handleOpenUrl = async (url, fallbackError) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        toast.show(fallbackError, 'warning');
        return;
      }
      await Linking.openURL(url);
    } catch {
      toast.show(fallbackError, 'warning');
    }
  };

  const handleSaveContact = async () => {
    setSavingContact(true);
    try {
      const res = await updateCoordinationContact(barangId, contactDraft.trim());
      setData(prev => (prev ? { ...prev, myKontak: res.myKontak } : prev));
      setEditingContact(false);
      toast.show('Kontak koordinasimu berhasil disimpan.', 'success');
    } catch (e) {
      toast.show(e?.message || 'Gagal menyimpan kontak.', 'error');
    } finally {
      setSavingContact(false);
    }
  };

  const handleSend = async textToSend => {
    const trimmed = (typeof textToSend === 'string' ? textToSend : chatText).trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      const res = await sendCoordinationMessage(barangId, trimmed);
      if (typeof textToSend !== 'string') setChatText('');
      if (res?.data) {
        setData(prev =>
          prev ? { ...prev, messages: [...(prev.messages || []), res.data] } : prev
        );
      } else {
        await loadCoordination({ silent: true });
      }
    } catch (e) {
      toast.show(e?.message || 'Gagal mengirim pesan.', 'error');
    } finally {
      setSending(false);
    }
  };

  if (forbidden) return null;

  if (loading && !data) {
    return (
      <View style={styles.card}>
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
          <Text style={styles.muted}>Memuat kontak & ruang koordinasi...</Text>
        </View>
      </View>
    );
  }

  if (!data) return null;

  return (
    <View style={styles.card}>
      {/* HEADER KONTAK PASANGAN */}
      <View style={styles.headerRow}>
        <View style={styles.headerBadgeIcon}>
          <Ionicons name="chatbubbles" size={20} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Kontak & Koordinasi Serah Terima</Text>
          <Text style={styles.subtitle}>
            Hanya terlihat oleh pemilik dan penemu yang sudah terverifikasi
          </Text>
        </View>
        <Pressable
          onPress={() => loadCoordination()}
          accessibilityRole="button"
          accessibilityLabel="Segarkan pesan koordinasi"
          style={styles.refreshBtn}
        >
          <Ionicons name="refresh" size={17} color={theme.colors.primary} />
        </Pressable>
      </View>

      {/* KARTU KONTAK PASANGAN */}
      <View style={styles.partnerBox}>
        <View style={styles.partnerTop}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={18} color={theme.colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.partnerRole}>{partner?.role || 'Pasangan Laporan'}</Text>
            <Text style={styles.partnerName}>{partner?.name || 'Mahasiswa'}</Text>
            {Boolean(partner?.email) && (
              <Text style={styles.partnerMeta}>{partner.email}</Text>
            )}
          </View>
        </View>

        {Boolean(partner?.kontak) ? (
          <View style={styles.contactNoteBox}>
            <Ionicons name="call-outline" size={15} color={theme.colors.success} />
            <Text style={styles.contactNoteText}>{partner.kontak}</Text>
          </View>
        ) : (
          <Text style={styles.noContactHint}>
            {partner?.name || 'Pasanganmu'} belum mencantumkan nomor WA/titik penitipan. Gunakan ruang chat di bawah untuk janjian.
          </Text>
        )}

        <View style={styles.contactActionRow}>
          {waUrl && (
            <PressableScale
              onPress={() =>
                handleOpenUrl(waUrl, 'Tidak dapat membuka WhatsApp di perangkat ini.')
              }
              accessibilityRole="button"
              style={styles.waBtn}
            >
              <Ionicons name="logo-whatsapp" size={17} color="#FFFFFF" />
              <Text style={styles.waBtnText}>Chat WhatsApp</Text>
            </PressableScale>
          )}
          {Boolean(partner?.email) && (
            <PressableScale
              onPress={() =>
                handleOpenUrl(
                  `mailto:${partner.email}?subject=${encodeURIComponent(
                    `TemuBarang: Koordinasi ${itemName || 'Barang'}`
                  )}`,
                  'Aplikasi email tidak tersedia di perangkat ini.'
                )
              }
              accessibilityRole="button"
              style={styles.emailBtn}
            >
              <Ionicons name="mail-outline" size={16} color={theme.colors.primary} />
              <Text style={styles.emailBtnText}>Kirim Email</Text>
            </PressableScale>
          )}
        </View>
      </View>

      {/* KONTAK / TITIK PENITIPAN MILIK SAYA */}
      <View style={styles.myContactBox}>
        <View style={styles.myContactHeader}>
          <Text style={styles.myContactLabel}>Kontak / titik temu saya:</Text>
          {!isCompleted && (
            <Pressable onPress={() => setEditingContact(v => !v)} hitSlop={8}>
              <Text style={styles.editLink}>{editingContact ? 'Batal' : data.myKontak ? 'Ubah' : '+ Tambah WA / Pos Satpam'}</Text>
            </Pressable>
          )}
        </View>
        {editingContact ? (
          <View style={styles.editContactRow}>
            <TextInput
              value={contactDraft}
              onChangeText={setContactDraft}
              placeholder="Contoh: WA 0812xxxx atau Titip di Pos Satpam Gedung A"
              placeholderTextColor={theme.colors.textSubtle}
              maxLength={140}
              style={styles.contactInput}
            />
            <PressableScale
              onPress={handleSaveContact}
              disabled={savingContact}
              style={styles.saveContactBtn}
            >
              <Text style={styles.saveContactText}>{savingContact ? '...' : 'Simpan'}</Text>
            </PressableScale>
          </View>
        ) : (
          <Text style={styles.myContactValue}>
            {data.myKontak || 'Belum diisi (opsional: tambahkan nomor WA atau lokasi penitipan)'}
          </Text>
        )}
      </View>

      {/* RUANG CHAT KOORDINASI */}
      <View style={styles.chatContainer}>
        <Text style={styles.chatHeading}>Pesan Koordinasi ({messages.length})</Text>

        {messages.length === 0 ? (
          <Text style={styles.emptyChat}>
            Belum ada pesan. Ketuk salah satu pesan cepat di bawah untuk mulai janjian di kampus.
          </Text>
        ) : (
          <View style={styles.messageList}>
            {messages.map(msg => {
              const mine = Number(msg.senderId) === Number(currentUserId);
              return (
                <View
                  key={msg.id}
                  style={[styles.bubble, mine ? styles.bubbleMine : styles.bubblePartner]}
                >
                  {!mine && <Text style={styles.bubbleSender}>{msg.senderName}</Text>}
                  <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>
                    {msg.text}
                  </Text>
                  <Text style={[styles.bubbleTime, mine && styles.bubbleTimeMine]}>
                    {formatChatTime(msg.createdAt)}
                  </Text>
                </View>
              );
            })}
          </View>
        )}

        {!isCompleted && (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickReplyRow}
            >
              {QUICK_REPLIES.map(reply => (
                <Pressable
                  key={reply}
                  disabled={sending}
                  onPress={() => handleSend(reply)}
                  style={styles.quickChip}
                >
                  <Text style={styles.quickChipText}>{reply}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.composerRow}>
              <TextInput
                value={chatText}
                onChangeText={setChatText}
                placeholder="Tulis pesan lokasi/waktu ketemuan..."
                placeholderTextColor={theme.colors.textSubtle}
                maxLength={400}
                style={styles.composerInput}
                onSubmitEditing={() => handleSend()}
                returnKeyType="send"
              />
              <PressableScale
                onPress={() => handleSend()}
                disabled={sending || !chatText.trim()}
                accessibilityRole="button"
                accessibilityLabel="Kirim pesan koordinasi"
                style={[
                  styles.sendBtn,
                  (sending || !chatText.trim()) && { opacity: 0.45 },
                ]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="send" size={17} color="#FFFFFF" />
                )}
              </PressableScale>
            </View>
          </>
        )}
      </View>

      <View style={styles.safetyTipRow}>
        <Ionicons name="shield-checkmark-outline" size={15} color={theme.colors.textMuted} />
        <Text style={styles.safetyTipText}>
          Tips aman: lakukan serah terima di area ramai kampus atau Pos Keamanan, dan cek kecocokan barang secara langsung.
        </Text>
      </View>
    </View>
  );
}

export default memo(CoordinationPanel);

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    padding: 16,
    marginBottom: 14,
    gap: 12,
    ...theme.shadow.sm,
  },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  muted: { fontSize: 13, color: theme.colors.textMuted },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerBadgeIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...theme.type.h3, color: theme.colors.text },
  subtitle: { fontSize: 12, color: theme.colors.textMuted, marginTop: 1 },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },

  partnerBox: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 13,
    gap: 10,
  },
  partnerTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerRole: { fontSize: 11, fontWeight: '700', color: theme.colors.primary, textTransform: 'uppercase' },
  partnerName: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  partnerMeta: { fontSize: 12, color: theme.colors.textMuted },
  contactNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.successSoft,
    borderRadius: theme.radius.sm,
    padding: 10,
  },
  contactNoteText: { flex: 1, fontSize: 13, fontWeight: '700', color: theme.colors.success },
  noContactHint: { fontSize: 12, lineHeight: 17, color: theme.colors.textMuted },
  contactActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  waBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: '#15803D',
    borderRadius: theme.radius.sm,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  waBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  emailBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    borderRadius: theme.radius.sm,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  emailBtnText: { color: theme.colors.primary, fontSize: 13, fontWeight: '700' },

  myContactBox: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: 12,
    gap: 6,
  },
  myContactHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  myContactLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.textMuted },
  editLink: { fontSize: 12, fontWeight: '700', color: theme.colors.primary },
  myContactValue: { fontSize: 13, color: theme.colors.text, lineHeight: 18 },
  editContactRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 2 },
  contactInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 11,
    fontSize: 13,
    color: theme.colors.text,
    backgroundColor: theme.colors.surfaceMuted,
  },
  saveContactBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveContactText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },

  chatContainer: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 12,
    gap: 10,
  },
  chatHeading: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  emptyChat: { fontSize: 12, lineHeight: 18, color: theme.colors.textMuted, fontStyle: 'italic' },
  messageList: { gap: 8 },
  bubble: {
    maxWidth: '86%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
  },
  bubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.primary,
    borderBottomRightRadius: 4,
  },
  bubblePartner: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderBottomLeftRadius: 4,
  },
  bubbleSender: { fontSize: 11, fontWeight: '700', color: theme.colors.primary, marginBottom: 2 },
  bubbleText: { fontSize: 14, lineHeight: 19, color: theme.colors.text },
  bubbleTextMine: { color: '#FFFFFF' },
  bubbleTime: { fontSize: 10, color: theme.colors.textMuted, alignSelf: 'flex-end', marginTop: 3 },
  bubbleTimeMine: { color: 'rgba(255,255,255,0.78)' },

  quickReplyRow: { gap: 7, paddingVertical: 2 },
  quickChip: {
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  quickChipText: { fontSize: 12, fontWeight: '600', color: theme.colors.primaryDark },

  composerRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  composerInput: {
    flex: 1,
    minHeight: 46,
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 15,
    fontSize: 14,
    color: theme.colors.text,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },

  safetyTipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  safetyTipText: { flex: 1, fontSize: 12, lineHeight: 17, color: theme.colors.textMuted },
});
