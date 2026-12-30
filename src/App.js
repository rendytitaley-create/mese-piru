/* eslint-disable no-unused-vars */
import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, setPersistence, browserSessionPersistence } from 'firebase/auth';
import { 
  getFirestore, collection, addDoc, updateDoc, doc, onSnapshot, 
  serverTimestamp, query, orderBy, deleteDoc, enableIndexedDbPersistence, writeBatch, setDoc, where, arrayUnion, getDocs
} from 'firebase/firestore';
import { 
  ShieldCheck, Loader2, Plus, X, BarChart3, FileText, 
  LogOut, Trash2, Edit3, TrendingUp, Clock, Zap, UserPlus, Users, Download, ClipboardCheck, CheckCircle2,
  LayoutDashboard, User, Camera, KeyRound, AlertCircle, Eye, EyeOff, ImageIcon, Link, Copy, ExternalLink, Search, FileSpreadsheet, Award, Trophy, Star, Heart, Megaphone, Play,
  Calendar as CalendarIcon, ChevronLeft, ChevronRight, CheckSquare, Send, RotateCcw, History, CalendarClock, Upload, Target, Network
} from 'lucide-react';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// === AWAL KODE ANIMASI JUARA ===
const winnerStyles = `
  @keyframes reveal-winner {
    0% { opacity: 0; transform: scale(0.9) translateY(30px); filter: blur(10px); }
    100% { opacity: 1; transform: scale(1) translateY(0); filter: blur(0); }
  }
  @keyframes shine-sweep {
    0% { left: -100%; }
    100% { left: 200%; }
  }
  @keyframes glow-pulse {
    0%, 100% { box-shadow: 0 0 20px rgba(245, 158, 11, 0.2); }
    50% { box-shadow: 0 0 40px rgba(245, 158, 11, 0.5); }
  }
  .animate-reveal-winner { animation: reveal-winner 1s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
  .animate-glow-pulse { animation: glow-pulse 3s infinite; }
  .shine-effect { position: relative; overflow: hidden; }
  .shine-effect::after {
    content: ''; position: absolute; top: -50%; left: -100%; width: 50%; height: 200%;
    background: linear-gradient(to right, transparent, rgba(255,255,255,0.3), transparent);
    transform: rotate(30deg); animation: shine-sweep 4s infinite;
  }
`;

if (typeof document !== 'undefined') {
  const styleSheet = document.createElement("style");
  styleSheet.innerText = winnerStyles;
  document.head.appendChild(styleSheet);
}
// === AKHIR KODE ANIMASI JUARA ===
// === CONFIG FIREBASE ANDA ===
const firebaseConfig = {
  apiKey: "AIzaSyDVRt3zgojeVh8ek61yXFQ9r9ihpOt7BqQ",
  authDomain: "piru8106-b4f0a.firebaseapp.com",
  projectId: "piru8106-b4f0a",
  storageBucket: "piru8106-b4f0a.firebasestorage.app",
  messagingSenderId: "948735762696",
  appId: "1:948735762696:web:43674d0341fc8b05e14cbd"
};

// Helper global: format objek Date ke "YYYY-MM-DD" berdasarkan tanggal LOKAL perangkat,
// bukan lewat toISOString() yang mengonversi ke UTC (bisa membuat tanggal mundur 1 hari
// di zona waktu Indonesia bagian timur/tengah pada dini hari).
function formatDateLocal(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// Format "YYYY-MM-DD" jadi teks tanggal panjang Indonesia (mis. "Rabu, 5 Agustus 2026").
// Membangun Date dari komponen angka (bukan new Date(string)) supaya tidak berpotensi
// bergeser akibat konversi zona waktu/UTC saat string tanggal-saja di-parse.
function formatDateLongID(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

function getFirstWord(name) {
  if (!name) return "";
  return name.trim().split(" ")[0].toLowerCase();
}

// Cocokkan catatan KJK ke seorang pegawai: utamakan userId (stabil, hasil upload versi baru).
// Untuk data KJK lama yang diupload sebelum perbaikan ini (belum punya userId), tetap dicocokkan
// lewat kata pertama nama sebagai fallback, supaya data lama tidak hilang begitu saja.
// Ditulis sebagai fungsi level-modul (bukan di dalam komponen) supaya identitasnya stabil
// dan tidak perlu didaftarkan di dependency array useMemo/useCallback manapun.
function isKJKForStaff(k, staff) {
  if (!staff) return false;
  if (k.userId) return k.userId === staff.username;
  // Fallback untuk data KJK lama (diupload sebelum ada penautan userId): coba cocokkan nama
  // LENGKAP dulu (lebih akurat), baru turun ke kata pertama nama sebagai upaya terakhir.
  const kName = (k.nama || '').trim().toLowerCase();
  const staffName = (staff.name || '').trim().toLowerCase();
  if (kName && staffName && kName === staffName) return true;
  return getFirstWord(k.nama) === getFirstWord(staff.name);
}

// Helper global: daftar bulan yang termasuk dalam periode terpilih.
// - 'monthly'           -> hanya bulan yang dipilih
// - 'tw1'..'tw4'        -> HANYA triwulan itu sendiri (tidak kumulatif dengan triwulan sebelumnya)
// - 'tw1_kum'..'tw4_kum'-> KUMULATIF dari Januari sampai akhir triwulan yang dipilih
// - 'yearly'            -> seluruh 1 tahun (Jan-Des)
function getMonthsForPeriod(period, singleMonth) {
  if (period === 'tw1') return [1, 2, 3];
  if (period === 'tw2') return [4, 5, 6];
  if (period === 'tw3') return [7, 8, 9];
  if (period === 'tw4') return [10, 11, 12];
  if (period === 'tw1_kum') return [1, 2, 3];
  if (period === 'tw2_kum') return [1, 2, 3, 4, 5, 6];
  if (period === 'tw3_kum') return [1, 2, 3, 4, 5, 6, 7, 8, 9];
  if (period === 'tw4_kum') return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  if (period === 'yearly') return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  return [singleMonth];
}

// Label tampilan yang mudah dibaca untuk tiap jenis periode.
function getPeriodLabel(period) {
  const labels = {
    monthly: 'Bulanan',
    tw1: 'Triwulan I (Jan-Mar)',
    tw2: 'Triwulan II (Apr-Jun)',
    tw3: 'Triwulan III (Jul-Sep)',
    tw4: 'Triwulan IV (Okt-Des)',
    tw1_kum: 'Triwulan I Kumulatif (Jan-Mar)',
    tw2_kum: 'Triwulan II Kumulatif (Jan-Jun)',
    tw3_kum: 'Triwulan III Kumulatif (Jan-Sep)',
    tw4_kum: 'Triwulan IV Kumulatif (Jan-Des)',
    yearly: 'Tahunan (Jan-Des)',
  };
  return labels[period] || period;
}

// Versi singkat dari getPeriodLabel, untuk konteks ruang terbatas seperti label kecil di kartu pegawai.
function getPeriodShortLabel(period) {
  const labels = {
    monthly: 'Bulanan',
    tw1: 'TW1', tw2: 'TW2', tw3: 'TW3', tw4: 'TW4',
    tw1_kum: 'TW1-Kum', tw2_kum: 'TW2-Kum', tw3_kum: 'TW3-Kum', tw4_kum: 'TW4-Kum',
    yearly: 'Tahunan',
  };
  return labels[period] || period;
}

// Hitung status pengingat Kenaikan Gaji Berkala (KGB) berdasarkan Bulan/Tahun KGB berikutnya.
// Proses/pengajuan KGB dianggap harus dimulai 1 bulan sebelum bulan KGB (N-1).
// Mengembalikan null kalau data KGB belum diisi.
function getKGBStatus(kgbBulan, kgbTahun) {
  if (!kgbBulan || !kgbTahun) return null;
  const today = new Date();
  const curMonth = today.getMonth() + 1, curYear = today.getFullYear();

  // Bulan proses = 1 bulan sebelum bulan KGB (dengan rollover tahun kalau KGB di bulan Januari)
  let prosesBulan = kgbBulan - 1, prosesTahun = kgbTahun;
  if (prosesBulan === 0) { prosesBulan = 12; prosesTahun -= 1; }

  const monthsToProses = (prosesTahun - curYear) * 12 + (prosesBulan - curMonth);
  const monthsToKGB = (kgbTahun - curYear) * 12 + (kgbBulan - curMonth);

  const monthNames = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
  const kgbLabel = `${monthNames[kgbBulan - 1]} ${kgbTahun}`;

  let level; // 'lewat' | 'proses' | 'segera' | 'terjadwal'
  if (monthsToKGB < 0) level = 'lewat';
  else if (monthsToProses <= 0) level = 'proses';
  else if (monthsToProses <= 3) level = 'segera';
  else level = 'terjadwal';

  return { kgbLabel, monthsToProses, monthsToKGB, level };
}

// === UANG LEMBUR: tarif bawaan per golongan (bisa diubah Admin di menu Lembur > Uang Lembur) ===
const TARIF_LEMBUR_BAWAAN = [
  { kode: 'II', lembur: 24000, lemburL: 48000, makan: 35000 },
  { kode: 'III', lembur: 30000, lemburL: 60000, makan: 37000 },
  { kode: 'IV', lembur: 36000, lemburL: 72000, makan: 41000 }
];
const formatRupiah = (n) => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');

// Tarif yang berlaku pada bulan ym ("YYYY-MM"): versi terakhir yang mulai berlaku <= ym.
// Dengan begitu, mengubah tarif tidak mengubah hitungan bulan-bulan yang sudah lewat.
function getTarifLemburPada(pengaturan, ym) {
  const versi = (((pengaturan || {}).tarif_uang || {}).versi || []).filter(v => v && v.mulai && Array.isArray(v.gol));
  const cocok = versi.filter(v => v.mulai <= ym).sort((a, b) => a.mulai.localeCompare(b.mulai));
  return cocok.length ? cocok[cocok.length - 1].gol : TARIF_LEMBUR_BAWAAN;
}

// Golongan seorang pegawai pada bulan ym: ambil dari riwayat golongan (jika pernah diubah),
// jika tidak ada riwayat pakai golongan saat ini.
function getGolonganPada(u, ym) {
  if (!u) return '';
  const rw = (Array.isArray(u.golonganRiwayat) ? u.golonganRiwayat : []).filter(x => x && x.mulai <= ym).sort((a, b) => a.mulai.localeCompare(b.mulai));
  return rw.length ? (rw[rw.length - 1].gol || '') : (u.golongan || '');
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

enableIndexedDbPersistence(db).catch((err) => {
    console.warn("Offline Persistence Status:", err.code);
});

const PIRUApp = () => {
  const [user, setUser] = useState(null);

  // === MODE DEMO (hanya lihat) ===
  // Akun dengan flag isDemo:true bisa menjelajah semua menu seperti biasa, tapi setiap upaya
  // menyimpan/mengubah/menghapus data akan diblokir di sini sebelum sempat menyentuh Firestore,
  // supaya data asli kantor aman dipakai untuk demo ke pihak luar.
  // Diletakkan di awal komponen (bukan dekat pemakaian pertamanya) supaya semua fungsi lain
  // di bawahnya -- yang letaknya lebih dulu di file dibanding definisi aslinya -- tetap bisa memanggilnya.
  const isDemoBlocked = () => {
    if (user?.isDemo) {
      alert("Mode Demo (Hanya Lihat): fitur simpan/ubah/hapus data dinonaktifkan pada akun ini.");
      return true;
    }
    return false;
  };
  const safeAddDoc = (...args) => { if (isDemoBlocked()) return Promise.reject(new Error('demo-mode')); return addDoc(...args); };
  const safeUpdateDoc = (...args) => { if (isDemoBlocked()) return Promise.reject(new Error('demo-mode')); return updateDoc(...args); };
  const safeDeleteDoc = (...args) => { if (isDemoBlocked()) return Promise.reject(new Error('demo-mode')); return deleteDoc(...args); };
  const safeSetDoc = (...args) => { if (isDemoBlocked()) return Promise.reject(new Error('demo-mode')); return setDoc(...args); };
  const safeBatchCommit = (batch) => { if (isDemoBlocked()) return Promise.reject(new Error('demo-mode')); return batch.commit(); };
  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState([]);
  const [users, setUsers] = useState([]);
  const [kjkData, setKjkData] = useState([]); 
  const [appSettings, setAppSettings] = useState({ logoURL: null });

  // Favicon tab browser otomatis mengikuti logo aplikasi (appSettings.logoURL) begitu tersedia,
  // supaya tidak perlu upload file favicon terpisah -- cukup atur satu logo saja untuk semuanya.
  useEffect(() => {
    if (!appSettings.logoURL) return;
    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = appSettings.logoURL;
  }, [appSettings.logoURL]);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedDate, setSelectedDate] = useState(formatDateLocal(new Date()));
const [bakiraDailyLog, setBakiraDailyLog] = useState({});
const [bakiraLinkDoc, setBakiraLinkDoc] = useState('');
  const [bakiraNotulenLink, setBakiraNotulenLink] = useState('');
  const [bakiraRecords, setBakiraRecords] = useState([]);
  const [kobData, setKobData] = useState([]);
  const [showKOBModal, setShowKOBModal] = useState(false);
  const [showKOBImportModal, setShowKOBImportModal] = useState(false);
  const [isEditingKOB, setIsEditingKOB] = useState(false);
  const [currentKOBId, setCurrentKOBId] = useState(null);
  const [newKOB, setNewKOB] = useState({ iku: '', iki: '', satuan: '', target: '', realisasi: '', linkBuktiDukung: '', originalAgendaId: '' });
  const [exportFormat, setExportFormat] = useState('excel');
  const [isKegiatanAda, setIsKegiatanAda] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [filterStaffName, setFilterStaffName] = useState('Semua');
  
  const [periodType, setPeriodType] = useState('monthly'); 
  
  const [showReportModal, setShowReportModal] = useState(false);
  const [showUserModal, setShowUserModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [authForm, setAuthForm] = useState({ username: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [newPasswordData, setNewPasswordData] = useState({ current: '', new: '' });

  const [showLoginPass, setShowLoginPass] = useState(false);
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [currentReportId, setCurrentReportId] = useState(null);
  const [newReport, setNewReport] = useState({ title: '', target: '', realisasi: '', satuan: '', keterangan: '', targetUser: '', originalAgendaId: '' });
  
  const [isEditingUser, setIsEditingUser] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [newUser, setNewUser] = useState({ name: '', username: '', password: '', role: 'pegawai', jabatan: '', photoURL: '', assignedIKU: [], isDemo: false, kgbBulan: '', kgbTahun: '', golongan: '' });

  const [tempLinks, setTempLinks] = useState({});

  // STATE KHUSUS prima
  const [nilai360, setnilai360] = useState([]);
  const [winners, setWinners] = useState([]);
  const [publishStatus, setPublishStatus] = useState({});
  const [showPenilaianModal, setshowPenilaianModal] = useState(false);
  const [selectedStaffForVote, setSelectedStaffForVote] = useState(null);
  const [voteData, setVoteData] = useState({ kinerja: 5, perilaku: 5, inovasi: 5 });

  // === BARU: STATE AGENDA & KALENDER ===
  const [agendas, setAgendas] = useState([]);
  const [showAgendaModal, setShowAgendaModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [newAgenda, setNewAgenda] = useState({ taskName: '', volume: '', satuan: '', date: formatDateLocal(new Date()), isLembur: false });
  const [agendaEntryMode, setAgendaEntryMode] = useState('single'); // 'single' atau 'range'
  const [agendaEndDate, setAgendaEndDate] = useState(formatDateLocal(new Date()));
  const [calendarDate, setCalendarDate] = useState(new Date());
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(null); // Filter klik tanggal
  const [selectedReportIds, setSelectedReportIds] = useState([]); // Untuk menyimpan ID yang dicentang

  // === BARU: STATE PERSETUJUAN LEMBUR ===
  const [lemburStatusFilter, setLemburStatusFilter] = useState('semua'); // semua | menunggu | disetujui | ditolak | lama
  const [lemburStaffFilter, setLemburStaffFilter] = useState('Semua'); // berisi username pegawai, atau 'Semua'
  // === BARU: BATAS WAKTU ENTRI & RIWAYAT LEMBUR ===
  const [lemburAkses, setLemburAkses] = useState({}); // { 'YYYY-MM': { mode, bukaUntuk, pegawai, riwayat } }
  const [lemburRiwayatOpen, setLemburRiwayatOpen] = useState({}); // id agenda -> true jika riwayat dibuka
  const [showAksesPicker, setShowAksesPicker] = useState(false);
  const [aksesPickerSelection, setAksesPickerSelection] = useState([]);
  // === BARU: INPUT JAM PRESENSI LEMBUR (oleh Admin) & FORMAT CETAK ===
  const [lemburPresensi, setLemburPresensi] = useState({}); // { 'username_YYYY-MM-DD': { jamDatang, jamPulang, statusWFH, jamLemburManual } }
  const [lemburView, setLemburView] = useState('persetujuan'); // 'persetujuan' | 'presensi'
  const [lemburCetakFormat, setLemburCetakFormat] = useState('excel'); // 'excel' | 'pdf'
  const [migrasiLemburSelesai, setMigrasiLemburSelesai] = useState(false);
  // === BARU: UNGGAH PDF PRESENSI & TANGGAL MERAH ===
  const [tarifDraft, setTarifDraft] = useState(null); // null = tidak sedang mengubah tarif uang lembur
  const [backupProses, setBackupProses] = useState(''); // pesan progres backup ('' = tidak sedang backup)
  // === BARU (2027): TARGET KERJA BERJENJANG — TAHAP 1: DATA TIM & TARGET BULANAN TIM ===
  const [timKerja, setTimKerja] = useState([]); // koleksi tim_kerja
  const [targetTim, setTargetTim] = useState([]); // koleksi target_tim
  const [targetView, setTargetView] = useState('target'); // 'target' | 'tim'
  const [timForm, setTimForm] = useState(null); // null = tidak sedang mengisi form tim
  const [targetForm, setTargetForm] = useState(null); // null = tidak sedang mengisi form target
  const [masterIku, setMasterIku] = useState([]); // daftar Master IKU (diisi Admin di Data Pegawai)
  const [masterIkuBaru, setMasterIkuBaru] = useState('');
  const [gantiKetua, setGantiKetua] = useState(null); // { timId, ketua } — Admin mengganti ketua tim
  const [jadwalFilterTim, setJadwalFilterTim] = useState('semua'); // Jadwal Antar Tim
  const [jadwalPilih, setJadwalPilih] = useState(null); // { un, tgl }
  const [alokasiForm, setAlokasiForm] = useState(null); // { targetId, nilai: {username: volume} } — Tahap 2
  // === TAHAP 2B (2027): PENGAJUAN LEMBUR TIM oleh Ketua Tim ===
  const [lemburTim, setLemburTim] = useState([]); // koleksi lembur_tim
  const [lemburTimForm, setLemburTimForm] = useState(null); // null = tidak sedang mengisi
  const [lemburPengaturan, setLemburPengaturan] = useState({}); // { tanggal_merah: { daftar: {YYYY-MM-DD: ket} }, nip_map: { map: {nip: username} } }
  const [presensiUploadHasil, setPresensiUploadHasil] = useState([]); // hasil baca PDF sebelum disimpan
  const [presensiUploadProses, setPresensiUploadProses] = useState(false);
  const [tanggalMerahBaru, setTanggalMerahBaru] = useState({ date: '', ket: '' });

  // SINKRONISASI OTOMATIS: KALENDER MENGIKUTI HEADER
  useEffect(() => {
    const newDate = new Date(selectedYear, selectedMonth - 1, 1);
    setCalendarDate(newDate);
    // Reset pilihan tanggal jika bulan berganti agar tidak "nyangkut" di tanggal bulan lalu
    setSelectedCalendarDate(null);
  }, [selectedMonth, selectedYear]);

  useEffect(() => {
  if (activeTab === 'bakira') {
    const unsub = onSnapshot(doc(db, "bakira", selectedDate), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setBakiraDailyLog(data.absensi || {});
        setBakiraLinkDoc(data.linkDoc || '');
        setBakiraNotulenLink(data.notulenLink || '');
        // Perbaikan: Mengambil status kegiatan yang tersimpan, default ke true jika belum ada
        setIsKegiatanAda(data.isKegiatanAda !== undefined ? data.isKegiatanAda : true);
      } else {
        // Jika dokumen tanggal baru belum ada, reset semua data ke nilai default
        setBakiraDailyLog({});
        setBakiraLinkDoc('');
        setBakiraNotulenLink('');
        setIsKegiatanAda(true);
      }
    });
    return () => unsub();
  }
}, [selectedDate, activeTab]);

  useEffect(() => {
    signInAnonymously(auth);
    const unsubAuth = onAuthStateChanged(auth, (fUser) => {
      const saved = sessionStorage.getItem('piru_session_final');
      if (saved) { setUser(JSON.parse(saved)); }
      setLoading(false);
    });
    const unsubUsers = onSnapshot(collection(db, "users"), (snap) => {
      setUsers(snap.docs.map(d => ({ firestoreId: d.id, ...d.data() })));
    });
    const unsubSettings = onSnapshot(doc(db, "settings", "app"), (docSnap) => {
      if (docSnap.exists()) setAppSettings(docSnap.data());
    });
    const unsubKJK = onSnapshot(collection(db, "kjk"), (snap) => {
      setKjkData(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubBakiraRecords = onSnapshot(collection(db, "bakira"), (snap) => {
      const records = snap.docs.map(d => ({ date: d.id, ...d.data() }));
      setBakiraRecords(records);
    });
    const unsubKOB = onSnapshot(collection(db, "kob"), (snap) => {
      setKobData(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    // Satu return untuk membersihkan semua listener sekaligus
    return () => { 
      unsubAuth(); 
      unsubUsers(); 
      unsubSettings(); 
      unsubKJK(); 
      unsubBakiraRecords(); 
      unsubKOB();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, "reports"), orderBy("createdAt", "desc"));
    const unsubReports = onSnapshot(q, (snap) => {
      setReports(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const unsubVotes = onSnapshot(collection(db, "peer_reviews"), (snap) => {
      setnilai360(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const unsubWinners = onSnapshot(collection(db, "winners"), (snap) => {
      setWinners(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const unsubPublish = onSnapshot(collection(db, "publish_status"), (snap) => {
      const pubData = {};
      snap.docs.forEach(d => pubData[d.id] = d.data());
      setPublishStatus(pubData);
    });

    // === BARU: LISTENER AGENDA ===
    const unsubAgenda = onSnapshot(collection(db, "agendas"), (snap) => {
      setAgendas(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => { unsubReports(); unsubVotes(); unsubWinners(); unsubPublish(); unsubAgenda(); };
  }, [user]);

  // === BARU: LISTENER PENGATURAN AKSES ENTRI LEMBUR (buka/tutup oleh admin, per bulan) ===
  useEffect(() => {
    if (!user) return;
    const unsubLemburAkses = onSnapshot(collection(db, "lembur_akses"), (snap) => {
      const data = {};
      snap.docs.forEach(d => { data[d.id] = d.data(); });
      setLemburAkses(data);
    });
    return () => unsubLemburAkses();
  }, [user]);

  // === BARU: LISTENER JAM PRESENSI LEMBUR (diisi Admin, per pegawai per tanggal) ===
  useEffect(() => {
    if (!user) return;
    const unsubPresensiLembur = onSnapshot(collection(db, "lembur_presensi"), (snap) => {
      const data = {};
      snap.docs.forEach(d => { data[d.id] = d.data(); });
      setLemburPresensi(data);
    });
    return () => unsubPresensiLembur();
  }, [user]);

  // === BARU (2027): LISTENER DATA TIM & TARGET BULANAN TIM ===
  useEffect(() => {
    if (!user) return;
    const unsubTim = onSnapshot(collection(db, "tim_kerja"), (snap) => {
      setTimKerja(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubTarget = onSnapshot(collection(db, "target_tim"), (snap) => {
      setTargetTim(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubLemburTim = onSnapshot(collection(db, "lembur_tim"), (snap) => {
      setLemburTim(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubMasterIku = onSnapshot(doc(db, "settings", "master_iku"), (d) => {
      setMasterIku(d.exists() ? ((d.data() || {}).daftar || []) : []);
    });
    return () => { unsubTim(); unsubTarget(); unsubLemburTim(); unsubMasterIku(); };
  }, [user]);

  // === BARU: LISTENER PENGATURAN LEMBUR (daftar tanggal merah & pemetaan NIP -> pegawai) ===
  useEffect(() => {
    if (!user) return;
    const unsubPengaturanLembur = onSnapshot(collection(db, "lembur_pengaturan"), (snap) => {
      const data = {};
      snap.docs.forEach(d => { data[d.id] = d.data(); });
      setLemburPengaturan(data);
    });
    return () => unsubPengaturanLembur();
  }, [user]);

  // === TAHAP 3A: sinkron otomatis KOB dari Target Tim saat Ketua Tim membuka menu KOB (periode 2027) ===
  useEffect(() => {
    if (!user || user.role !== 'ketua' || activeTab !== 'kob' || user.isDemo) return;
    if (`${selectedYear}-${String(selectedMonth).padStart(2, '0')}` < '2027-01') return;
    const t = setTimeout(() => { sinkronKOBdariTarget(user.username, selectedMonth, selectedYear); }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, activeTab, selectedMonth, selectedYear, targetTim, reports, kobData.length]);

  // === BARU: DATA LAMA LEMBUR MULAI OKTOBER 2026 WAJIB PERSETUJUAN ===
  // Agenda lembur bertanggal >= 1 Oktober 2026 yang dibuat sebelum fitur persetujuan ada (tanpa lemburStatus)
  // dimasukkan sekali ke antrean "menunggu" agar tetap melalui persetujuan Pimpinan.
  // Dijalankan otomatis saat Admin/Pimpinan membuka aplikasi; aman diulang (hanya menyentuh data tanpa status).
  useEffect(() => {
    if (migrasiLemburSelesai || !user || user.isDemo || !['admin', 'pimpinan'].includes(user.role)) return;
    if (agendas.length === 0) return;
    const target = agendas.filter(a => a.isLembur && !a.lemburStatus && (a.date || '') >= '2026-10-01');
    setMigrasiLemburSelesai(true);
    if (target.length === 0) return;
    (async () => {
      try {
        for (let i = 0; i < target.length; i += 400) {
          const batch = writeBatch(db);
          target.slice(i, i + 400).forEach(a => {
            const dibuat = a.createdAt && typeof a.createdAt.toDate === 'function' ? a.createdAt.toDate() : null;
            batch.update(doc(db, "agendas", a.id), {
              lemburStatus: 'menunggu',
              lemburDiajukanAt: a.createdAt || serverTimestamp(),
              lemburTerlambat: dibuat ? formatDateLocal(dibuat) >= a.date : false,
              lemburCatatan: '', lemburDiperiksaOleh: '', lemburDiperiksaUsername: '', lemburDiperiksaAt: null,
              lemburRiwayat: arrayUnion({ aksi: 'Dimasukkan ke antrean persetujuan (data lama Oktober 2026)', oleh: 'Sistem', waktu: new Date().toISOString(), catatan: '' })
            });
          });
          await batch.commit();
        }
      } catch (err) {
        console.error('Migrasi lembur gagal', err);
        setMigrasiLemburSelesai(false);
      }
    })();
  }, [agendas, user, migrasiLemburSelesai]);

  // === BARU: FUNGSI AGENDA ===
  // Helper: hasilkan daftar tanggal (YYYY-MM-DD) dari startDate s.d endDate, inklusif
  // Catatan: format manual (bukan toISOString) supaya tidak bergeser akibat konversi ke UTC
  const getDateRangeList = (startStr, endStr) => {
    const list = [];
    let current = new Date(startStr + 'T00:00:00');
    const end = new Date(endStr + 'T00:00:00');
    if (current > end) return list;
    while (current <= end) {
      list.push(formatDateLocal(current));
      current.setDate(current.getDate() + 1);
    }
    return list;
  };

  // === BARU: PERSETUJUAN LEMBUR ===
  // Setiap agenda yang dicentang "Lembur" sejak fitur ini aktif otomatis berstatus "menunggu"
  // dan harus disetujui Pimpinan/Admin. Agenda lembur lama (sebelum fitur ini ada) tidak punya
  // field lemburStatus, sehingga dianggap "Data Lama" dan tidak perlu persetujuan.
  // Pengajuan dianggap TERLAMBAT jika diajukan pada hari lembur itu sendiri atau sesudahnya.
  // === BARU: BATAS WAKTU ENTRI LEMBUR ===
  // Lembur bulan X hanya bisa dientri s.d. HARI KERJA PERTAMA bulan berikutnya (inklusif).
  // Bukan hari kerja: Sabtu, Minggu, dan libur nasional bertanggal tetap di bawah ini.
  // Libur yang tanggalnya berubah tiap tahun (Lebaran, Natal bersama, dll.) diatasi Admin lewat tombol "Buka".
  const LIBUR_NASIONAL_TETAP = ['01-01', '05-01', '06-01', '08-17', '12-25'];
  // BARU: tanggal merah tambahan yang didaftarkan Admin (Lebaran, cuti bersama, dll.)
  const daftarTanggalMerah = ((lemburPengaturan.tanggal_merah || {}).daftar) || {};
  const isTanggalMerah = (tgl) => LIBUR_NASIONAL_TETAP.includes(tgl.slice(5)) || !!daftarTanggalMerah[tgl];
  const getBatasEntriLembur = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m, 1); // tanggal 1 bulan berikutnya (m sudah 1-based)
    const isLibur = (dt) => dt.getDay() === 0 || dt.getDay() === 6 || isTanggalMerah(formatDateLocal(dt));
    while (isLibur(d)) d.setDate(d.getDate() + 1);
    return formatDateLocal(d);
  };
  // Status akses entri lembur untuk bulan ym ('YYYY-MM') bagi pegawai tertentu
  const getAksesLembur = (ym, username) => {
    const batas = getBatasEntriLembur(ym);
    const cfg = lemburAkses[ym] || {};
    const lewat = formatDateLocal(new Date()) > batas;
    if (cfg.mode === 'tutup') return { terbuka: false, batas, sumber: 'admin_tutup' };
    if (cfg.mode === 'buka' && (cfg.bukaUntuk === 'semua' || (cfg.pegawai || []).includes(username))) {
      return { terbuka: true, batas, sumber: 'admin_buka' };
    }
    return { terbuka: !lewat, batas, sumber: lewat ? 'lewat' : 'otomatis' };
  };
  const formatTanggalPanjang = (s) => {
    const d = new Date(s + 'T00:00:00');
    return isNaN(d) ? s : d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };
  const namaBulanTahun = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    return `${["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"][m - 1]} ${y}`;
  };
  const pesanLemburDitutup = (ym) => `Entri lembur bulan ${namaBulanTahun(ym)} sudah DITUTUP (batas: ${formatTanggalPanjang(getBatasEntriLembur(ym))}). Hubungi Admin jika ada instruksi Pimpinan untuk membuka kembali.`;
  // Cek semua bulan yang tersentuh; kembalikan bulan pertama yang tertutup (atau null jika semua terbuka)
  const cariBulanLemburTertutup = (dateList) => {
    const months = [...new Set(dateList.filter(Boolean).map(d => d.slice(0, 7)))];
    return months.find(ym => !getAksesLembur(ym, user.username).terbuka) || null;
  };
  // Satu baris catatan riwayat pengajuan lembur (disimpan di array lemburRiwayat)
  const entriRiwayatLembur = (aksi, catatan = '') => ({ aksi, oleh: user ? user.name : '', waktu: new Date().toISOString(), catatan });

  const buildPengajuanLembur = (dateStr) => ({
    lemburStatus: 'menunggu',
    lemburDiajukanAt: serverTimestamp(),
    lemburTerlambat: dateStr <= formatDateLocal(new Date()),
    lemburCatatan: '',
    lemburDiperiksaOleh: '',
    lemburDiperiksaUsername: '',
    lemburDiperiksaAt: null
  });

  const handleAddAgenda = async (e) => {
    e.preventDefault();
    // TAHAP 2B: mulai 1 Januari 2027 lembur hanya lewat Pengajuan Lembur Tim (oleh Ketua Tim)
    if (newAgenda.isLembur && ((newAgenda.date || '') >= '2027-01-01' || (!newAgenda.id && agendaEntryMode === 'range' && (agendaEndDate || '') >= '2027-01-01'))) {
      alert("Mulai Januari 2027, lembur tidak lagi dicentang di Agenda Kerja. Lembur diajukan oleh Ketua Tim melalui menu Lembur > Pengajuan Lembur Tim, lalu disetujui Pimpinan.\n\nHilangkan centang lembur untuk menyimpan agenda ini.");
      return;
    }
    try {
      if (newAgenda.id) {
        // Mode edit selalu satu hari (data yang sudah tersimpan per-hari)
        const prevAgenda = agendas.find(a => a.id === newAgenda.id) || {};
        if (prevAgenda.lemburStatus === 'disetujui') {
          alert("Agenda lembur ini sudah disetujui sehingga tidak dapat diubah lagi.");
          return;
        }
        // Batas waktu entri lembur: cek bulan agenda lama (jika lembur) dan bulan tujuan (jika lembur)
        const bulanTertutupEdit = cariBulanLemburTertutup([
          prevAgenda.isLembur ? prevAgenda.date : null,
          newAgenda.isLembur ? newAgenda.date : null
        ]);
        if (bulanTertutupEdit) { alert(pesanLemburDitutup(bulanTertutupEdit)); return; }
        // Tentukan perubahan status lembur akibat edit ini
        let lemburUpdate = {};
        if (!newAgenda.isLembur) {
          // Centang lembur dilepas: hapus status pengajuan (jika ada)
          if (prevAgenda.lemburStatus) lemburUpdate = { lemburStatus: null };
        } else if (prevAgenda.isLembur && !prevAgenda.lemburStatus) {
          // Data lama (sebelum fitur persetujuan): biarkan apa adanya
        } else if (!prevAgenda.isLembur || prevAgenda.lemburStatus === 'ditolak' || prevAgenda.date !== newAgenda.date) {
          // Baru dicentang lembur, diajukan ulang setelah ditolak, atau tanggalnya diganti -> ajukan ulang
          lemburUpdate = buildPengajuanLembur(newAgenda.date);
        }
        // Catat riwayat pengajuan lembur
        let aksiRiwayat = null;
        if (lemburUpdate.lemburStatus === 'menunggu') {
          aksiRiwayat = !prevAgenda.isLembur ? 'Diajukan'
            : prevAgenda.lemburStatus === 'ditolak' ? 'Diperbaiki & diajukan ulang setelah ditolak'
            : `Tanggal lembur diubah (${prevAgenda.date} \u2192 ${newAgenda.date}), diajukan ulang`;
        } else if (lemburUpdate.lemburStatus === null) {
          aksiRiwayat = 'Centang lembur dibatalkan oleh pegawai';
        } else if (prevAgenda.lemburStatus === 'menunggu') {
          aksiRiwayat = 'Uraian/volume diubah oleh pegawai';
        }
        if (aksiRiwayat) lemburUpdate = { ...lemburUpdate, lemburRiwayat: arrayUnion(entriRiwayatLembur(aksiRiwayat)) };
        const agendaRef = doc(db, "agendas", newAgenda.id);
        await safeUpdateDoc(agendaRef, {
          taskName: newAgenda.taskName,
          volume: newAgenda.volume,
          satuan: newAgenda.satuan,
          date: newAgenda.date,
          isLembur: newAgenda.isLembur || false,
          ...lemburUpdate,
          ...((newAgenda.date || '') >= '2027-01-01' ? { reportId: newAgenda.reportId || '', targetTimId: newAgenda.targetTimId || '', timId: newAgenda.timId || '', timNama: newAgenda.timNama || '' } : {}),
          updatedAt: serverTimestamp()
        });
        alert(lemburUpdate.lemburStatus === 'menunggu'
          ? "Agenda berhasil diperbarui. Uraian lembur diajukan (ulang) dan menunggu persetujuan Pimpinan."
          : "Agenda berhasil diperbarui.");
      } else if (agendaEntryMode === 'range') {
        // Mode rentang tanggal: buat 1 catatan agenda untuk setiap hari dalam rentang
        const dateList = getDateRangeList(newAgenda.date, agendaEndDate);
        if (dateList.length === 0) {
          alert("Tanggal akhir tidak boleh sebelum tanggal mulai.");
          return;
        }
        if (newAgenda.isLembur) {
          const bulanTertutupRange = cariBulanLemburTertutup(dateList);
          if (bulanTertutupRange) { alert(pesanLemburDitutup(bulanTertutupRange)); return; }
        }
        const batch = writeBatch(db);
        const lastDateStr = dateList[dateList.length - 1];
        dateList.forEach(dateStr => {
          const isLastDay = dateStr === lastDateStr;
          const ref = doc(collection(db, "agendas"));
          batch.set(ref, {
            taskName: newAgenda.taskName,
            // Volume/Target hanya dicatat di hari terakhir (saat pekerjaan selesai).
            // Hari-hari sebelumnya dibiarkan kosong karena pekerjaan masih berlangsung.
            volume: isLastDay ? newAgenda.volume : '',
            satuan: newAgenda.satuan,
            date: dateStr,
            isLembur: newAgenda.isLembur || false,
            ...(newAgenda.isLembur ? { ...buildPengajuanLembur(dateStr), lemburRiwayat: [entriRiwayatLembur('Diajukan')] } : {}),
            ...(newAgenda.reportId ? { reportId: newAgenda.reportId, targetTimId: newAgenda.targetTimId || '', timId: newAgenda.timId || '', timNama: newAgenda.timNama || '' } : {}),
            userId: user.username,
            userName: user.name,
            isImported: false,
            isPekerjaanBersambung: true,
            isRangeEndDay: isLastDay,
            createdAt: serverTimestamp()
          });
        });
        await safeBatchCommit(batch);
        alert(`Agenda berhasil ditambahkan untuk ${dateList.length} hari (${newAgenda.date} s.d ${agendaEndDate}).` + (newAgenda.isLembur ? " Uraian lembur menunggu persetujuan Pimpinan." : ""));
      } else {
        if (newAgenda.isLembur) {
          const bulanTertutupSingle = cariBulanLemburTertutup([newAgenda.date]);
          if (bulanTertutupSingle) { alert(pesanLemburDitutup(bulanTertutupSingle)); return; }
        }
        await safeAddDoc(collection(db, "agendas"), {
          ...newAgenda,
          userId: user.username,
          userName: user.name,
          isImported: false,
          isLembur: newAgenda.isLembur || false,
          ...(newAgenda.isLembur ? { ...buildPengajuanLembur(newAgenda.date), lemburRiwayat: [entriRiwayatLembur('Diajukan')] } : {}),
          createdAt: serverTimestamp()
        });
        alert("Agenda berhasil ditambahkan." + (newAgenda.isLembur ? " Uraian lembur menunggu persetujuan Pimpinan." : ""));
      }
      setShowAgendaModal(false);
      setAgendaEntryMode('single');
      setNewAgenda({ taskName: '', volume: '', satuan: '', date: formatDateLocal(new Date()), isLembur: false });
    } catch (err) { 
      console.error(err);
      alert("Gagal memproses agenda."); 
    }
  };

  const deleteAgenda = async (id) => {
    const target = agendas.find(a => a.id === id);
    if (target && target.lemburStatus === 'disetujui') {
      alert("Agenda lembur ini sudah disetujui sehingga tidak dapat dihapus.");
      return;
    }
    if (target && target.isLembur && cariBulanLemburTertutup([target.date])) {
      alert(pesanLemburDitutup(target.date.slice(0, 7)));
      return;
    }
    if (window.confirm("Hapus catatan agenda ini?")) {
      await safeDeleteDoc(doc(db, "agendas", id));
    }
  };

  // === BARU: FUNGSI PERSETUJUAN LEMBUR (Pimpinan & Admin) ===
  const canApproveLembur = !!user && ['pimpinan', 'admin'].includes(user.role);

  // Nama pegawai diambil dari Data Pegawai berdasarkan username (ID tetap),
  // supaya tetap benar walaupun nama pegawai diubah di kemudian hari.
  const getLemburStaffName = (a) => (users.find(u => u.username === a.userId) || {}).name || a.userName || a.userId;

  const reviewLembur = async (ids, status) => {
    if (!canApproveLembur || ids.length === 0) return;
    let catatan = '';
    if (status === 'ditolak') {
      const alasan = window.prompt("Tuliskan alasan penolakan (akan dibaca oleh pegawai):");
      if (alasan === null) return; // batal
      if (!alasan.trim()) { alert("Alasan penolakan wajib diisi."); return; }
      catatan = alasan.trim();
    } else if (status === 'disetujui' && ids.length > 1) {
      if (!window.confirm(`Setujui ${ids.length} uraian lembur sekaligus?`)) return;
    } else if (status === 'menunggu') {
      if (!window.confirm("Batalkan keputusan ini dan kembalikan status ke 'Menunggu'?")) return;
    }
    try {
      const batch = writeBatch(db);
      const riwayat = entriRiwayatLembur(status === 'disetujui' ? 'Disetujui' : status === 'ditolak' ? 'Ditolak' : 'Keputusan dibatalkan (kembali menunggu)', catatan);
      ids.forEach(id => {
        batch.update(doc(db, "agendas", id), status === 'menunggu'
          ? { lemburStatus: 'menunggu', lemburCatatan: '', lemburDiperiksaOleh: '', lemburDiperiksaUsername: '', lemburDiperiksaAt: null, lemburRiwayat: arrayUnion(riwayat) }
          : { lemburStatus: status, lemburCatatan: catatan, lemburDiperiksaOleh: user.name, lemburDiperiksaUsername: user.username, lemburDiperiksaAt: serverTimestamp(), lemburRiwayat: arrayUnion(riwayat) });
      });
      await safeBatchCommit(batch);
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err);
      alert("Gagal menyimpan keputusan lembur.");
    }
  };

  // Semua agenda lembur (baru maupun lama) yang boleh dilihat oleh pengguna ini
  const lemburVisibleAgendas = !user ? [] : agendas.filter(a => a.isLembur && (canApproveLembur || a.userId === user.username));
  const lemburPendingCount = !user ? 0 : agendas.filter(a => a.isLembur && a.lemburStatus === 'menunggu' && (canApproveLembur || a.userId === user.username)).length
    + (['pimpinan', 'admin'].includes(user.role) ? lemburTim.reduce((n, p) => n + (p.anggota || []).filter(x => x.status === 'menunggu').length, 0) : 0);

  // === BARU: ADMIN MENGATUR BUKA/TUTUP AKSES ENTRI LEMBUR PER BULAN ===
  const simpanAksesLembur = async (ym, mode, bukaUntuk = 'semua', pegawai = []) => {
    if (!user || user.role !== 'admin') return;
    const namaPegawai = pegawai.map(un => (users.find(u => u.username === un) || {}).name || un);
    const keterangan = mode === 'otomatis' ? 'Dikembalikan ke Otomatis (ikut batas waktu)'
      : mode === 'tutup' ? 'Akses entri DITUTUP'
      : bukaUntuk === 'semua' ? 'Akses entri DIBUKA untuk semua pegawai'
      : `Akses entri DIBUKA untuk: ${namaPegawai.join(', ')}`;
    if (!window.confirm(`${namaBulanTahun(ym)}: ${keterangan}?`)) return;
    try {
      await safeSetDoc(doc(db, "lembur_akses", ym), {
        mode, bukaUntuk: mode === 'buka' ? bukaUntuk : '', pegawai: mode === 'buka' && bukaUntuk === 'tertentu' ? pegawai : [],
        diubahOleh: user.name, diubahAt: serverTimestamp(),
        riwayat: arrayUnion({ keterangan, oleh: user.name, waktu: new Date().toISOString() })
      }, { merge: true });
      setShowAksesPicker(false);
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err);
      alert("Gagal menyimpan pengaturan akses lembur.");
    }
  };

  // Tanggal entri pengajuan lembur & selisih hari terhadap tanggal lembur
  const getInfoEntriLembur = (a) => {
    const ts = a.lemburDiajukanAt || a.createdAt;
    const dt = ts && typeof ts.toDate === 'function' ? ts.toDate() : (a.lemburStatus ? new Date() : null);
    if (!dt || !a.date) return null;
    const entriStr = formatDateLocal(dt);
    const selisih = Math.round((new Date(a.date + 'T00:00:00') - new Date(entriStr + 'T00:00:00')) / 86400000);
    const jam = dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const label = selisih > 0 ? `${selisih} hari sebelum lembur` : selisih === 0 ? 'pada hari lembur' : `${Math.abs(selisih)} hari setelah lembur`;
    return { entriStr, jam, selisih, label, tone: selisih > 0 ? 'baik' : selisih === 0 ? 'sedang' : 'buruk' };
  };

  // === BARU: DATA PRESENSI LEMBUR (jam datang/pulang diisi Admin) ===
  // Dicetak/diisi: lembur DISETUJUI + data lama (sebelum fitur persetujuan), mulai Oktober 2026.
  const REKAP_PRESENSI_MULAI = '2026-10';
  const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const isHariLiburLembur = (tgl) => {
    const dow = new Date(tgl + 'T00:00:00').getDay();
    return dow === 0 || dow === 6 || isTanggalMerah(tgl);
  };
  // Keterangan hari untuk cetakan: S = Sabtu, M = Minggu, L = tanggal merah
  const keteranganHariLembur = (tgl) => {
    const dow = new Date(tgl + 'T00:00:00').getDay();
    return dow === 6 ? 'S' : dow === 0 ? 'M' : isTanggalMerah(tgl) ? 'L' : '';
  };
  const presensiKey = (username, tgl) => `${username}_${tgl}`;
  const jamKeDetik = (v) => {
    if (!v) return null;
    const p = String(v).split(':').map(Number);
    if (isNaN(p[0])) return null;
    return p[0] * 3600 + (p[1] || 0) * 60 + (p[2] || 0);
  };
  // RUMUS JAM LEMBUR — sama persis dengan master Excel "HITUNGAN LEMBUR":
  // - Tidak absen (jam kosong) = 0
  // - Sabtu/Minggu/tanggal merah = jam pulang - jam datang, dibulatkan ke bawah, TANPA batas maksimal
  // - Hari kerja, datang lewat 08:00:00 = 0 (lembur hangus)
  // - Jumat = jam pulang - 16:30, dibulatkan ke bawah, minimal 2 jam (kurang dari 2 jam = 0)
  // - Senin-Kamis = jam (pulang) - 16, menit dibuang, minimal 2 jam (kurang dari 2 jam = 0)
  const hitungLemburMaster = (tgl, jamDatang, jamPulang) => {
    const d = jamKeDetik(jamDatang), p = jamKeDetik(jamPulang);
    if (d === null || p === null) return { jam: 0, cek: 'Tidak absen', tone: 'abu' };
    if (isHariLiburLembur(tgl)) return { jam: Math.max(0, Math.floor((p - d) / 3600)), cek: 'Hari libur (dihitung real)', tone: 'baik' };
    if (d > 8 * 3600) return { jam: 0, cek: 'Datang lewat 08.00 (lembur hangus)', tone: 'buruk' };
    if (new Date(tgl + 'T00:00:00').getDay() === 5) {
      const x = (p - (16 * 3600 + 30 * 60)) / 3600;
      return x >= 2 ? { jam: Math.floor(x), cek: 'Valid', tone: 'baik' } : { jam: 0, cek: 'Pulang sebelum 18.30 (kurang dari 2 jam)', tone: 'buruk' };
    }
    const h = Math.floor(p / 3600) - 16;
    return h >= 2 ? { jam: h, cek: 'Valid', tone: 'baik' } : { jam: 0, cek: 'Pulang sebelum 18.00 (kurang dari 2 jam)', tone: 'buruk' };
  };
  // Data presensi final untuk satu pegawai-tanggal (koreksi manual Admin menimpa hitungan otomatis)
  const getPresensiLembur = (username, tgl) => {
    const rec = lemburPresensi[presensiKey(username, tgl)] || {};
    const ada = !!(rec.sumber || rec.jamDatang || rec.jamPulang);
    const hasil = ada ? hitungLemburMaster(tgl, rec.jamDatang, rec.jamPulang) : null;
    const otomatis = hasil ? hasil.jam : null;
    const manual = rec.jamLemburManual !== undefined && rec.jamLemburManual !== null && rec.jamLemburManual !== '' ? Number(rec.jamLemburManual) : null;
    const ts = rec.uploadedAt || rec.diubahAt;
    return {
      ada, jamDatang: rec.jamDatang || '', jamPulang: rec.jamPulang || '',
      statusWFH: rec.statusWFH !== undefined ? rec.statusWFH : 'WFOL',
      statusAbsensi: rec.statusAbsensi || '',
      cek: hasil ? hasil.cek : 'Jam presensi belum diunggah', tone: hasil ? hasil.tone : 'abu',
      otomatis, manual, jamLembur: manual !== null ? manual : otomatis,
      waktuData: ts && typeof ts.toDate === 'function' ? ts.toDate() : null
    };
  };
  const simpanPresensiLembur = async (username, tgl, perubahan) => {
    if (!user || user.role !== 'admin') return;
    try {
      await safeSetDoc(doc(db, "lembur_presensi", presensiKey(username, tgl)), {
        userId: username, date: tgl, ...perubahan, diubahOleh: user.name, diubahAt: serverTimestamp()
      }, { merge: true });
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err);
      alert("Gagal menyimpan jam presensi lembur.");
    }
  };
  // === BARU: UNGGAH PDF PRESENSI (Admin) ===
  // PDF dibaca langsung di browser memakai pdf.js (dimuat dari CDN saat pertama dipakai).
  const muatPdfJs = () => new Promise((resolve, reject) => {
    if (window.pdfjsLib) { resolve(window.pdfjsLib); return; }
    const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    sc.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      resolve(window.pdfjsLib);
    };
    sc.onerror = () => reject(new Error('Gagal memuat pembaca PDF. Periksa koneksi internet.'));
    document.head.appendChild(sc);
  });
  const bacaTeksPresensiPDF = async (pdfjsLib, arrayBuffer) => {
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const lines = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const tc = await page.getTextContent();
      const rows = {};
      tc.items.forEach(it => {
        const s = (it.str || '').trim();
        if (!s) return;
        const y = Math.round(it.transform[5]);
        const key = Object.keys(rows).find(k => Math.abs(Number(k) - y) <= 3);
        const kk = key !== undefined ? key : y;
        (rows[kk] = rows[kk] || []).push({ x: it.transform[4], s });
      });
      Object.keys(rows).map(Number).sort((a, b) => b - a).forEach(y => {
        lines.push(rows[y].sort((a, b) => a.x - b.x).map(o => o.s).join(' ').replace(/\s+/g, ' ').trim());
      });
    }
    return lines;
  };
  // Format baris PDF: "2026-11-03 [S|M|L] 07:23:30 22:26:17 WFOL -" ; judul: "[NIP] Nama"
  const parsePresensiLines = (lines) => {
    let nip = '', nama = '';
    const rows = [];
    lines.forEach(line => {
      const h = line.match(/\[\s*(\d+)\s*\]\s*(.+)$/);
      if (h && !nama) { nip = h[1]; nama = h[2].trim(); return; }
      const m = line.match(/^(\d{4}-\d{2}-\d{2})\s+(?:([SML])\s+)?(\S+)\s+(\S+)\s+(\S+)\s+(.+)$/);
      if (!m) return;
      const jam = (v) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(v) ? (v.length === 4 || v.length === 7 ? '0' + v : v) : '';
      rows.push({ date: m[1], ket: m[2] || '', jamDatang: jam(m[3]), jamPulang: jam(m[4]), statusWFH: m[5] === '-' ? '' : m[5], statusAbsensi: m[6].trim() === '-' ? '' : m[6].trim() });
    });
    return { nip, nama, rows };
  };
  const normalNama = (s) => String(s || '').split(',')[0].toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const cocokkanPegawaiPresensi = (nip, nama) => {
    const peta = ((lemburPengaturan.nip_map || {}).map) || {};
    if (nip && peta[nip] && users.some(u => u.username === peta[nip])) return peta[nip];
    const n = normalNama(nama);
    const persis = users.filter(u => u.role !== 'admin' && normalNama(u.name) === n);
    if (persis.length === 1) return persis[0].username;
    const dua = n.split(' ').slice(0, 2).join(' ');
    const mirip = users.filter(u => u.role !== 'admin' && normalNama(u.name).startsWith(dua));
    return mirip.length === 1 ? mirip[0].username : '';
  };
  const handleUploadPresensiPDF = async (fileList) => {
    const files = Array.from(fileList || []).filter(f => /\.pdf$/i.test(f.name));
    if (files.length === 0) return;
    setPresensiUploadProses(true);
    try {
      const pdfjsLib = await muatPdfJs();
      const hasil = [];
      for (const f of files) {
        try {
          const lines = await bacaTeksPresensiPDF(pdfjsLib, await f.arrayBuffer());
          const r = parsePresensiLines(lines);
          const bulan = [...new Set(r.rows.map(x => x.date.slice(0, 7)))];
          hasil.push({ fileName: f.name, ...r, bulan, username: cocokkanPegawaiPresensi(r.nip, r.nama), error: r.rows.length === 0 ? 'Format tidak dikenali / tidak ada baris tanggal' : '' });
        } catch (e) {
          hasil.push({ fileName: f.name, nip: '', nama: '', rows: [], bulan: [], username: '', error: 'File tidak dapat dibaca' });
        }
      }
      setPresensiUploadHasil(hasil);
    } catch (err) {
      alert(err.message || 'Gagal membaca PDF.');
    } finally {
      setPresensiUploadProses(false);
    }
  };
  const simpanUploadPresensi = async () => {
    if (!user || user.role !== 'admin') return;
    const siap = presensiUploadHasil.filter(h => h.username && h.rows.length > 0);
    if (siap.length === 0) { alert("Belum ada file yang siap disimpan. Pilih pegawai untuk setiap file."); return; }
    const belum = presensiUploadHasil.length - siap.length;
    if (!window.confirm(`Simpan jam presensi dari ${siap.length} file PDF${belum > 0 ? ` (${belum} file dilewati karena belum dipilih pegawainya / gagal dibaca)` : ''}?\n\nJam datang & pulang yang sudah ada untuk tanggal yang sama akan DITIMPA. Koreksi jam lembur manual yang sudah dibuat Admin tetap dipertahankan.`)) return;
    try {
      const ops = [];
      const petaBaru = {};
      siap.forEach(h => {
        if (h.nip) petaBaru[h.nip] = h.username;
        h.rows.forEach(r => ops.push([doc(db, "lembur_presensi", presensiKey(h.username, r.date)), {
          userId: h.username, date: r.date, jamDatang: r.jamDatang, jamPulang: r.jamPulang, statusWFH: r.statusWFH,
          statusAbsensi: r.statusAbsensi, ketPDF: r.ket, nip: h.nip || '', sumber: 'upload', namaFile: h.fileName,
          uploadedBy: user.name, uploadedAt: serverTimestamp()
        }]));
      });
      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        ops.slice(i, i + 400).forEach(([ref, data]) => batch.set(ref, data, { merge: true }));
        await safeBatchCommit(batch);
      }
      if (Object.keys(petaBaru).length > 0) {
        await safeSetDoc(doc(db, "lembur_pengaturan", "nip_map"), { map: petaBaru }, { merge: true });
      }
      setPresensiUploadHasil([]);
      alert(`Berhasil menyimpan ${ops.length} baris presensi dari ${siap.length} pegawai.`);
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err);
      alert("Gagal menyimpan jam presensi lembur.");
    }
  };
  // === BARU: DAFTAR TANGGAL MERAH (Admin) ===
  const simpanTanggalMerah = async (tgl, ket, hapus = false) => {
    if (!user || user.role !== 'admin' || !tgl) return;
    const daftar = { ...daftarTanggalMerah };
    if (hapus) {
      if (!window.confirm(`Hapus ${tgl} dari daftar tanggal merah?`)) return;
      delete daftar[tgl];
    } else {
      daftar[tgl] = (ket || '').trim() || 'Tanggal merah';
    }
    try {
      await safeSetDoc(doc(db, "lembur_pengaturan", "tanggal_merah"), { daftar, diubahOleh: user.name, diubahAt: serverTimestamp() });
      setTanggalMerahBaru({ date: '', ket: '' });
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err);
      alert("Gagal menyimpan daftar tanggal merah.");
    }
  };

  // Kumpulan data lembur yang sah untuk dicetak/diisi pada bulan ym
  const getDataLemburBulan = (ym, termasukMenunggu = false) => {
    const semua = agendas.filter(a => a.isLembur && (a.date || '').startsWith(ym));
    const sah = semua.filter(a => a.lemburStatus === 'disetujui' || !a.lemburStatus || (termasukMenunggu && a.lemburStatus === 'menunggu'));
    const perPegawai = {};
    const statusPerTanggal = {}; // 'username_tgl' -> 'disetujui' | 'menunggu'
    sah.forEach(a => {
      const k = presensiKey(a.userId, a.date);
      statusPerTanggal[k] = statusPerTanggal[k] === 'menunggu' || a.lemburStatus === 'menunggu' ? 'menunggu' : 'disetujui';
      perPegawai[a.userId] = perPegawai[a.userId] || {};
      perPegawai[a.userId][a.date] = perPegawai[a.userId][a.date] || [];
      const t = (a.taskName || '').trim();
      if (t && !perPegawai[a.userId][a.date].includes(t)) perPegawai[a.userId][a.date].push(t);
    });
    // PENGECUALIAN PIMPINAN: pimpinan tidak mengajukan lembur. Semua tanggal yang menurut presensi
    // ada jam lemburnya (> 0) otomatis masuk, dengan uraian pekerjaan yang diisi Admin (uraianPimpinan).
    let jumlahPimpinan = 0;
    const pimpinanSet = new Set(users.filter(u => u.role === 'pimpinan').map(u => u.username));
    Object.values(lemburPresensi).forEach(r => {
      if (!r || !pimpinanSet.has(r.userId) || !(r.date || '').startsWith(ym)) return;
      if (!(getPresensiLembur(r.userId, r.date).jamLembur > 0)) return;
      const k = presensiKey(r.userId, r.date);
      perPegawai[r.userId] = perPegawai[r.userId] || {};
      if (!perPegawai[r.userId][r.date]) { perPegawai[r.userId][r.date] = []; jumlahPimpinan++; }
      String(r.uraianPimpinan || '').split('\n').map(t => t.trim()).filter(Boolean).forEach(t => {
        if (!perPegawai[r.userId][r.date].includes(t)) perPegawai[r.userId][r.date].push(t);
      });
      if (!statusPerTanggal[k]) statusPerTanggal[k] = 'pimpinan';
    });
    const pegawai = Object.keys(perPegawai).map(un => {
      const u = users.find(x => x.username === un) || {};
      return { username: un, name: u.name || (sah.find(a => a.userId === un) || {}).userName || un, isPimpinan: u.role === 'pimpinan' };
    }).sort((a, b) => (b.isPimpinan - a.isPimpinan) || a.name.localeCompare(b.name));
    return { jumlahSah: sah.length + jumlahPimpinan, jumlahMenunggu: semua.filter(a => a.lemburStatus === 'menunggu').length, perPegawai, pegawai, statusPerTanggal };
  };
  // Uraian pekerjaan pimpinan = "Monitoring ..." dari pekerjaan lembur pegawai pada tanggal yang sama
  const buatUraianPimpinan = (tgl, pimpinanUsername) => {
    const tugas = [];
    agendas.filter(a => a.isLembur && a.date === tgl && a.userId !== pimpinanUsername && a.lemburStatus !== 'ditolak')
      .forEach(a => {
        const t = (a.taskName || '').trim();
        if (!t) return;
        const baris = /^monitoring/i.test(t) ? t : `Monitoring ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
        if (!tugas.includes(baris)) tugas.push(baris);
      });
    return tugas.join('\n');
  };
  // === BARU: BACKUP SELURUH DATA (khusus Admin, HANYA MEMBACA — tidak mengubah/menghapus data) ===
  // Menghasilkan 2 file: (1) Excel yang mudah dibaca (1 sheet per jenis data), (2) JSON cadangan lengkap untuk pemulihan.
  const KOLEKSI_BACKUP = [
    { nama: 'users', ket: 'Data pegawai' },
    { nama: 'reports', ket: 'Entri pekerjaan & penilaian' },
    { nama: 'agendas', ket: 'Agenda kerja (termasuk pengajuan & persetujuan lembur)' },
    { nama: 'kjk', ket: 'Data KJK' },
    { nama: 'kob', ket: 'Kinerja Organisasi Bulanan' },
    { nama: 'bakira', ket: 'Kehadiran BAKIRA' },
    { nama: 'peer_reviews', ket: 'Penilaian rekan (Nilai 360)' },
    { nama: 'winners', ket: 'Juara Pegawai Prima' },
    { nama: 'publish_status', ket: 'Status publikasi nilai' },
    { nama: 'settings', ket: 'Pengaturan aplikasi' },
    { nama: 'lembur_akses', ket: 'Buka/tutup akses entri lembur' },
    { nama: 'lembur_presensi', ket: 'Jam presensi lembur' },
    { nama: 'lembur_pengaturan', ket: 'Tanggal merah, tarif uang lembur, pemetaan NIP' },
    { nama: 'tim_kerja', ket: 'Data tim kerja (ketua & anggota)' },
    { nama: 'target_tim', ket: 'Target bulanan tim (rutin & adhoc)' },
    { nama: 'lembur_tim', ket: 'Pengajuan lembur tim oleh ketua tim' }
  ];
  // Ubah nilai Firestore menjadi bentuk yang bisa disimpan di JSON (Timestamp -> penanda + waktu ISO)
  const keNilaiBackup = (v) => {
    if (v === null || v === undefined) return v;
    if (typeof v === 'object' && typeof v.toDate === 'function') {
      try { return { __tipe: 'timestamp', iso: v.toDate().toISOString() }; } catch (e) { return null; }
    }
    if (Array.isArray(v)) return v.map(keNilaiBackup);
    if (typeof v === 'object') { const o = {}; Object.keys(v).forEach(k => { o[k] = keNilaiBackup(v[k]); }); return o; }
    return v;
  };
  const keTeksSel = (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'object' && v.__tipe === 'timestamp') {
      const d = new Date(v.iso);
      return `${formatDateLocal(d)} ${d.toTimeString().slice(0, 8)}`;
    }
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  };
  const jalankanBackup = async () => {
    if (!user || user.role !== 'admin' || backupProses) return;
    if (!window.confirm('Unduh BACKUP SELURUH DATA PIRU?\n\nAkan terunduh 2 file:\n1. Excel (mudah dibaca, 1 sheet per jenis data)\n2. JSON (cadangan lengkap untuk pemulihan)\n\nProses ini hanya membaca data, tidak mengubah atau menghapus apa pun.')) return;
    const hasil = {}, jumlah = {}, gagal = [];
    try {
      for (let i = 0; i < KOLEKSI_BACKUP.length; i++) {
        const k = KOLEKSI_BACKUP[i];
        setBackupProses(`Membaca ${k.ket} (${i + 1}/${KOLEKSI_BACKUP.length})...`);
        try {
          const snap = await getDocs(collection(db, k.nama));
          hasil[k.nama] = {};
          snap.docs.forEach(d => { hasil[k.nama][d.id] = keNilaiBackup(d.data()); });
          jumlah[k.nama] = snap.docs.length;
        } catch (e) {
          console.error('Backup gagal membaca', k.nama, e);
          gagal.push(k.nama); hasil[k.nama] = {}; jumlah[k.nama] = 0;
        }
      }
      const sekarang = new Date();
      const tglFile = `${formatDateLocal(sekarang)}_${sekarang.toTimeString().slice(0, 5).replace(':', '')}`;

      // 1) JSON lengkap
      setBackupProses('Menyusun file JSON...');
      const isiJson = { aplikasi: 'PIRU - BPS Kabupaten Seram Bagian Barat', jenis: 'backup-lengkap', versiFormat: 1, dibuatPada: sekarang.toISOString(), dibuatOleh: user.name, jumlahDokumen: jumlah, koleksi: hasil };
      saveAs(new Blob([JSON.stringify(isiJson, null, 1)], { type: 'application/json' }), `Backup_PIRU_${tglFile}.json`);

      // 2) Excel mudah dibaca
      setBackupProses('Menyusun file Excel...');
      const wb = new ExcelJS.Workbook();
      const ringkas = wb.addWorksheet('RINGKASAN');
      ringkas.columns = [{ header: 'Jenis Data', key: 'k', width: 22 }, { header: 'Keterangan', key: 'ket', width: 55 }, { header: 'Jumlah Data', key: 'n', width: 14 }, { header: 'Status', key: 'st', width: 16 }];
      ringkas.getRow(1).font = { bold: true };
      KOLEKSI_BACKUP.forEach(k => ringkas.addRow({ k: k.nama, ket: k.ket, n: jumlah[k.nama], st: gagal.includes(k.nama) ? 'GAGAL DIBACA' : 'OK' }));
      ringkas.addRow({});
      ringkas.addRow({ k: 'Dibuat pada', ket: `${formatDateLocal(sekarang)} ${sekarang.toTimeString().slice(0, 8)}` });
      ringkas.addRow({ k: 'Dibuat oleh', ket: user.name });
      ringkas.addRow({ k: 'Catatan', ket: 'Kolom password tidak ditampilkan di Excel demi keamanan (tetap tersimpan di file JSON). Simpan kedua file di tempat yang aman.' });
      KOLEKSI_BACKUP.forEach(k => {
        const docs = hasil[k.nama] || {};
        const ids = Object.keys(docs);
        const kolom = [];
        ids.forEach(id => Object.keys(docs[id] || {}).forEach(f => { if (!kolom.includes(f) && f !== 'password') kolom.push(f); }));
        const ws = wb.addWorksheet(k.nama.slice(0, 31));
        ws.addRow(['id_dokumen', ...kolom]);
        ws.getRow(1).font = { bold: true };
        ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        ids.forEach(id => {
          ws.addRow([id, ...kolom.map(f => {
            const t = keTeksSel(docs[id][f]);
            return typeof t === 'string' && t.length > 32000 ? t.slice(0, 32000) + ' ...(terpotong, lihat file JSON)' : t;
          })]);
        });
        ws.columns.forEach(c => { c.width = 18; });
        ws.views = [{ state: 'frozen', ySplit: 1 }];
      });
      const buffer = await wb.xlsx.writeBuffer();
      saveAs(new Blob([buffer]), `Backup_PIRU_${tglFile}.xlsx`);

      const total = Object.values(jumlah).reduce((a, b) => a + b, 0);
      alert(gagal.length
        ? `Backup selesai dengan catatan: ${gagal.join(', ')} gagal dibaca. Total ${total} data terunduh.`
        : `Backup selesai. Total ${total} data dari ${KOLEKSI_BACKUP.length} jenis data terunduh (Excel + JSON).`);
    } catch (err) {
      console.error(err);
      alert('Backup gagal. Silakan coba lagi.');
    } finally {
      setBackupProses('');
    }
  };

  // ================================================================
  // === BARU (2027): TARGET KERJA BERJENJANG — TAHAP 1 ===
  // Alur: Admin mengatur Tim -> Ketua Tim menyusun target bulanan (rutin/adhoc) -> diajukan ->
  //       Pimpinan menyetujui / mengembalikan dengan catatan.
  // Hanya berlaku mulai periode Januari 2027; periode sebelumnya tetap memakai alur lama.
  // ================================================================
  const TARGET_TIM_MULAI = '2027-01';
  const namaPegawai = (un) => (users.find(u => u.username === un) || {}).name || un || '-';
  const timAktif = timKerja.filter(t => t.aktif !== false).sort((a, b) => (a.nama || '').localeCompare(b.nama || ''));
  // Hak ketua tim mengikuti ROLE di Data Pegawai: hanya pegawai ber-role "ketua" yang dapat
  // membuat/mengelola tim. Jika role ketua dicabut Admin, haknya otomatis berhenti dan tim
  // ditandai "Perlu ketua baru" sampai Admin mengalihkannya (Ganti Ketua).
  const roleSaatIni = (un) => (users.find(u => u.username === un) || {}).role || '';
  const sayaKetuaRole = !!user && (roleSaatIni(user.username) || user.role) === 'ketua';
  const ketuaMasihAktif = (tim) => !!tim && roleSaatIni(tim.ketua) === 'ketua';
  const isKetuaTim = (tim) => !!user && !!tim && tim.ketua === user.username && sayaKetuaRole;
  const bolehKelolaTim = (tim) => !!user && (user.role === 'admin' || (tim ? isKetuaTim(tim) : sayaKetuaRole));
  const timSayaPimpin = !user ? [] : timAktif.filter(t => isKetuaTim(t));
  // Warna tetap per tim (dipakai di kalender Agenda & Jadwal Antar Tim)
  const PALET_TIM = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#0ea5e9', '#a855f7', '#ec4899', '#14b8a6', '#84cc16', '#f97316'];
  const warnaTim = (timId) => {
    const urut = [...timKerja].sort((a, b) => (((a.createdAt && a.createdAt.seconds) || 0) - ((b.createdAt && b.createdAt.seconds) || 0)) || (a.nama || '').localeCompare(b.nama || ''));
    const i = urut.findIndex(t => t.id === timId);
    return i < 0 ? '#94a3b8' : PALET_TIM[i % PALET_TIM.length];
  };
  const BATAS_PADAT_HARIAN = 3; // jumlah pekerjaan berbeda per hari yang dianggap padat
  // === BUKTI DUKUNG TERPADU (mulai Januari 2027): satu link bukti per pekerjaan, disimpan di linkDrive ===
  const wajibBuktiTerpadu = (r) => !!r && `${r.year}-${String(r.month).padStart(2, '0')}` >= TARGET_TIM_MULAI;
  const belumAdaBukti = (r) => wajibBuktiTerpadu(r) && !String(r.linkDrive || '').trim();
  const bukaLinkBukti = (l) => (String(l).startsWith('http') ? l : `https://${l}`);
  const isiBuktiPekerjaan = async (r) => {
    if (!r || r.userId !== user.username) return;
    const link = window.prompt(`Link bukti dukung (Google Drive) untuk pekerjaan:\n"${r.title}"\n\nSatu link per pekerjaan (boleh link folder). Kosongkan lalu OK untuk menghapus.`, r.linkDrive || '');
    if (link === null) return;
    const v = link.trim();
    if (v && (/\s/.test(v) || !v.includes('.'))) { alert('Link tidak valid. Salin link lengkap dari Google Drive.'); return; }
    try { await safeUpdateDoc(doc(db, "reports", r.id), { linkDrive: v, buktiDiperbarui: new Date().toISOString() }); }
    catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal menyimpan link bukti dukung.'); }
  };
  const chipBukti = (r, bisaIsi) => {
    if (!wajibBuktiTerpadu(r)) return null;
    return (
      <span className="inline-flex items-center gap-1 ml-1 align-middle">
        {String(r.linkDrive || '').trim()
          ? <a href={bukaLinkBukti(r.linkDrive)} target="_blank" rel="noopener noreferrer" className="text-[8px] font-semibold bg-green-50 text-green-700 px-2 py-0.5 rounded-lg inline-flex items-center gap-1"><Link size={9}/> Bukti dukung</a>
          : <span className="text-[8px] font-semibold bg-red-50 text-red-600 px-2 py-0.5 rounded-lg">Belum ada bukti dukung</span>}
        {bisaIsi && <button type="button" onClick={() => isiBuktiPekerjaan(r)} className="text-[8px] font-semibold text-indigo-600 hover:text-indigo-800 underline">{String(r.linkDrive || '').trim() ? 'Ubah' : 'Isi bukti'}</button>}
      </span>
    );
  };
  const formatTglPendek = (s) => { const d = new Date((s || '') + 'T00:00:00'); return isNaN(d) ? (s || '-') : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }); };
  const timSayaIkuti = !user ? [] : timAktif.filter(t => t.ketua === user.username || (t.anggota || []).includes(user.username));
  const targetPendingCount = !user || !['pimpinan', 'admin'].includes(user.role) ? 0 : targetTim.filter(t => t.status === 'diajukan').length;
  const riwayatTarget = (aksi, catatan = '') => ({ aksi, oleh: user ? user.name : '', waktu: new Date().toISOString(), catatan });
  const STATUS_TARGET = {
    draf: { label: 'Draf', cls: 'bg-slate-100 text-slate-600' },
    diajukan: { label: 'Menunggu Persetujuan', cls: 'bg-amber-100 text-amber-700' },
    disetujui: { label: 'Disetujui', cls: 'bg-green-100 text-green-700' },
    dikembalikan: { label: 'Dikembalikan', cls: 'bg-red-100 text-red-700' }
  };

  // --- Data Tim: dibuat & dikelola Ketua Tim sendiri (Admin tetap bisa membantu) ---
  const ymSekarang = () => formatDateLocal(new Date()).slice(0, 7);
  const simpanTim = async () => {
    if (!user || !timForm) return;
    const baru = !timForm.id;
    const lama = baru ? null : timKerja.find(t => t.id === timForm.id);
    if (!(baru ? (user.role === 'admin' || sayaKetuaRole) : bolehKelolaTim(lama))) { alert('Hanya Ketua Tim (role Ketua Tim di Data Pegawai) atau Admin yang dapat mengelola tim ini.'); return; }
    const nama = (timForm.nama || '').trim();
    if (!nama) { alert('Nama tim wajib diisi.'); return; }
    const ketua = baru ? (user.role === 'admin' ? timForm.ketua : user.username) : lama.ketua;
    if (!ketua) { alert('Ketua tim wajib dipilih.'); return; }
    if (baru && roleSaatIni(ketua) !== 'ketua') { alert('Ketua tim harus pegawai dengan role "Ketua Tim" di Data Pegawai.'); return; }
    const anggota = (timForm.anggota || []).filter(un => un !== ketua);
    const iku = (timForm.iku || []).filter(Boolean);
    const data = { nama, anggota, iku, aktif: timForm.aktif !== false, diubahOleh: user.name, diubahAt: serverTimestamp() };
    try {
      if (!baru) await safeUpdateDoc(doc(db, "tim_kerja", timForm.id), data);
      else await safeAddDoc(collection(db, "tim_kerja"), {
        ...data, ketua, dibuatOleh: user.name, createdAt: serverTimestamp(),
        riwayatKetua: [{ username: ketua, nama: namaPegawai(ketua), mulai: ymSekarang(), oleh: user.name, waktu: new Date().toISOString() }]
      });
      setTimForm(null);
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err); alert('Gagal menyimpan data tim.');
    }
  };
  const hapusTim = async (tim) => {
    if (!bolehKelolaTim(tim)) return;
    const adaTarget = targetTim.some(t => t.timId === tim.id);
    if (adaTarget) {
      if (!window.confirm(`Tim "${tim.nama}" sudah memiliki target. Tim tidak dihapus, tetapi DINONAKTIFKAN (data target tetap tersimpan). Lanjutkan?`)) return;
      try { await safeUpdateDoc(doc(db, "tim_kerja", tim.id), { aktif: false, diubahOleh: user.name, diubahAt: serverTimestamp() }); } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal menonaktifkan tim.'); }
      return;
    }
    if (!window.confirm(`Hapus tim "${tim.nama}"?`)) return;
    try { await safeDeleteDoc(doc(db, "tim_kerja", tim.id)); } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal menghapus tim.'); }
  };
  // Admin mengalihkan tim ke ketua baru. Target, alokasi, realisasi & pengajuan lembur tetap di tim (tidak hilang).
  const gantiKetuaTim = async () => {
    if (!user || user.role !== 'admin' || !gantiKetua) return;
    const tim = timKerja.find(t => t.id === gantiKetua.timId);
    const baruUn = gantiKetua.ketua;
    if (!tim || !baruUn || baruUn === tim.ketua) { setGantiKetua(null); return; }
    if (roleSaatIni(baruUn) !== 'ketua') { alert('Ketua baru harus pegawai dengan role "Ketua Tim" di Data Pegawai.'); return; }
    if (!window.confirm(`Alihkan tim "${tim.nama}" dari ${namaPegawai(tim.ketua)} kepada ${namaPegawai(baruUn)}?\n\nSeluruh target, alokasi, realisasi, dan pengajuan lembur tim tetap tersimpan dan dilanjutkan oleh ketua baru.`)) return;
    const entri = [];
    if (!(tim.riwayatKetua || []).length) entri.push({ username: tim.ketua, nama: namaPegawai(tim.ketua), mulai: '-', oleh: '-', waktu: '' });
    entri.push({ username: baruUn, nama: namaPegawai(baruUn), mulai: ymSekarang(), oleh: user.name, waktu: new Date().toISOString() });
    try {
      await safeUpdateDoc(doc(db, "tim_kerja", tim.id), {
        ketua: baruUn, anggota: (tim.anggota || []).filter(x => x !== baruUn),
        riwayatKetua: arrayUnion(...entri), diubahOleh: user.name, diubahAt: serverTimestamp()
      });
      setGantiKetua(null);
    } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal mengganti ketua tim.'); }
  };
  // Master IKU (Admin, di Data Pegawai) — dipilih Ketua Tim saat membuat tim.
  // IKU per ketua yang lama (assignedIKU, dipakai KOB) TIDAK diubah.
  const simpanMasterIku = async (daftarBaru) => {
    if (!user || user.role !== 'admin') return;
    try { await safeSetDoc(doc(db, "settings", "master_iku"), { daftar: daftarBaru, diubahOleh: user.name, diubahAt: serverTimestamp() }); }
    catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal menyimpan Master IKU.'); }
  };

  // --- Target Bulanan Tim (Ketua menyusun) ---
  const simpanTargetTim = async () => {
    if (!user || !targetForm) return;
    const tim = timKerja.find(t => t.id === targetForm.timId);
    if (!isKetuaTim(tim)) { alert('Hanya ketua tim yang dapat menyusun target tim ini.'); return; }
    const uraian = (targetForm.uraian || '').trim();
    const volume = Number(targetForm.volume);
    if (!uraian) { alert('Uraian kegiatan wajib diisi.'); return; }
    if (!volume || volume <= 0) { alert('Volume target harus lebih dari 0.'); return; }
    if (!(targetForm.satuan || '').trim()) { alert('Satuan wajib diisi.'); return; }
    const data = { uraian, volume, satuan: targetForm.satuan.trim(), jenis: targetForm.jenis === 'adhoc' ? 'adhoc' : 'rutin', iku: targetForm.iku || '', keterangan: (targetForm.keterangan || '').trim() };
    try {
      if (targetForm.id) {
        const lama = targetTim.find(t => t.id === targetForm.id) || {};
        if (!['draf', 'dikembalikan'].includes(lama.status)) { alert('Target yang sudah diajukan/disetujui tidak dapat diubah.'); return; }
        await safeUpdateDoc(doc(db, "target_tim", targetForm.id), { ...data, diubahAt: serverTimestamp(), riwayat: arrayUnion(riwayatTarget('Diubah')) });
      } else {
        await safeAddDoc(collection(db, "target_tim"), {
          ...data, timId: tim.id, ym: targetForm.ym, status: 'draf', dibuatOleh: user.name, dibuatUsername: user.username,
          catatanPimpinan: '', createdAt: serverTimestamp(), riwayat: [riwayatTarget(data.jenis === 'adhoc' ? 'Dibuat (pekerjaan tambahan/adhoc)' : 'Dibuat')]
        });
      }
      setTargetForm(null);
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err); alert('Gagal menyimpan target.');
    }
  };
  const hapusTargetTim = async (t) => {
    const tim = timKerja.find(x => x.id === t.timId);
    if (!isKetuaTim(tim) || !['draf', 'dikembalikan'].includes(t.status)) return;
    if (!window.confirm(`Hapus target "${t.uraian}"?`)) return;
    try { await safeDeleteDoc(doc(db, "target_tim", t.id)); } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal menghapus target.'); }
  };
  const ajukanTargetTim = async (items) => {
    const siap = items.filter(t => ['draf', 'dikembalikan'].includes(t.status));
    if (siap.length === 0) return;
    if (!window.confirm(`Ajukan ${siap.length} target ke Pimpinan untuk disetujui?`)) return;
    try {
      const batch = writeBatch(db);
      siap.forEach(t => batch.update(doc(db, "target_tim", t.id), { status: 'diajukan', diajukanOleh: user.name, diajukanAt: serverTimestamp(), riwayat: arrayUnion(riwayatTarget(t.status === 'dikembalikan' ? 'Diajukan ulang' : 'Diajukan ke Pimpinan')) }));
      await safeBatchCommit(batch);
    } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal mengajukan target.'); }
  };
  const salinTargetRutinBulanLalu = async (tim, ym) => {
    if (!isKetuaTim(tim)) return;
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    const ymLalu = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const sumber = targetTim.filter(t => t.timId === tim.id && t.ym === ymLalu && t.jenis !== 'adhoc' && t.status === 'disetujui');
    if (sumber.length === 0) { alert(`Tidak ada target rutin yang disetujui pada ${namaBulanTahun(ymLalu)} untuk disalin.`); return; }
    const sudahAda = new Set(targetTim.filter(t => t.timId === tim.id && t.ym === ym).map(t => (t.uraian || '').toLowerCase()));
    const baru = sumber.filter(t => !sudahAda.has((t.uraian || '').toLowerCase()));
    if (baru.length === 0) { alert('Semua target rutin bulan lalu sudah ada di bulan ini.'); return; }
    if (!window.confirm(`Salin ${baru.length} target rutin dari ${namaBulanTahun(ymLalu)} sebagai DRAF di ${namaBulanTahun(ym)}? Volume dapat disesuaikan sebelum diajukan.`)) return;
    try {
      const batch = writeBatch(db);
      baru.forEach(t => batch.set(doc(collection(db, "target_tim")), {
        timId: tim.id, ym, uraian: t.uraian, volume: t.volume, satuan: t.satuan, jenis: 'rutin', iku: t.iku || '', keterangan: t.keterangan || '',
        status: 'draf', dibuatOleh: user.name, dibuatUsername: user.username, catatanPimpinan: '', disalinDari: t.id,
        createdAt: serverTimestamp(), riwayat: [riwayatTarget(`Disalin dari ${namaBulanTahun(ymLalu)}`)]
      }));
      await safeBatchCommit(batch);
    } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal menyalin target.'); }
  };

  // ================================================================
  // === TAHAP 2: ALOKASI TARGET KE ANGGOTA -> ENTRI PEKERJAAN ===
  // Ketua tim membagi target yang sudah disetujui ke anggota. Setiap alokasi otomatis menjadi
  // baris Entri Pekerjaan (reports) milik anggota (sumber: 'alokasi', targetTimId), sehingga alur
  // pengisian realisasi & penilaian Ketua/Pimpinan yang sudah ada tetap dipakai apa adanya.
  // ================================================================
  const laporanDariTarget = (t) => reports.filter(r => r.targetTimId === t.id);
  const realisasiTarget = (t) => laporanDariTarget(t).reduce((n, r) => n + (Number(r.realisasi) || 0), 0);
  const ymSebelumnya = (ym) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const simpanAlokasi = async () => {
    if (!user || !alokasiForm) return;
    const t = targetTim.find(x => x.id === alokasiForm.targetId);
    const tim = t && timKerja.find(x => x.id === t.timId);
    if (!t || !isKetuaTim(tim) || t.status !== 'disetujui') { alert('Alokasi hanya dapat dilakukan ketua tim untuk target yang sudah disetujui.'); return; }
    const entri = Object.entries(alokasiForm.nilai || {}).map(([un, v]) => [un, Number(v) || 0]).filter(([, v]) => v > 0);
    const total = entri.reduce((n, [, v]) => n + v, 0);
    if (entri.length === 0) { alert('Isi volume untuk minimal satu anggota.'); return; }
    const tenggat = alokasiForm.tenggat || '';
    if (!tenggat) { alert('Isi tanggal tenggat selesai sebagai acuan anggota mengatur waktu kerja.'); return; }
    if (total !== Number(t.volume) && !window.confirm(`Total alokasi (${total}) ${total < t.volume ? 'KURANG dari' : 'MELEBIHI'} target (${t.volume} ${t.satuan}). Tetap simpan?`)) return;
    const [y, m] = t.ym.split('-').map(Number);
    const ada = {}; laporanDariTarget(t).forEach(r => { ada[r.userId] = r; });
    const peringatan = [];
    try {
      const batch = writeBatch(db);
      entri.forEach(([un, vol]) => {
        const u = users.find(x => x.username === un) || {};
        const r = ada[un];
        if (r) {
          if (Number(r.target) === vol) { if ((r.tenggat || '') !== tenggat) batch.update(doc(db, "reports", r.id), { tenggat }); return; }
          if (r.status !== 'pending') { peringatan.push(`${u.name || un}: pekerjaan sudah dinilai, target tidak diubah.`); if ((r.tenggat || '') !== tenggat) batch.update(doc(db, "reports", r.id), { tenggat }); return; }
          batch.update(doc(db, "reports", r.id), { target: vol, title: t.uraian, satuan: t.satuan, tenggat });
        } else {
          batch.set(doc(collection(db, "reports")), {
            title: t.uraian, target: vol, realisasi: 0, satuan: t.satuan, keterangan: '',
            userId: un, userName: u.name || un, userRole: u.role || 'pegawai', month: m, year: y,
            status: 'pending', nilaiKetua: 0, nilaiPimpinan: 0, createdAt: serverTimestamp(),
            sumber: 'alokasi', targetTimId: t.id, timId: tim.id, timNama: tim.nama, jenisTarget: t.jenis || 'rutin', tenggat
          });
        }
      });
      Object.values(ada).forEach(r => {
        if (entri.some(([un]) => un === r.userId)) return;
        if (r.status === 'pending' && !(Number(r.realisasi) > 0)) batch.delete(doc(db, "reports", r.id));
        else peringatan.push(`${namaPegawai(r.userId)}: sudah ada realisasi/penilaian, pekerjaannya tidak dihapus.`);
      });
      const peta = {}; entri.forEach(([un, v]) => { peta[un] = v; });
      batch.update(doc(db, "target_tim", t.id), {
        alokasi: peta, tenggat, alokasiDiubahAt: serverTimestamp(),
        riwayat: arrayUnion(riwayatTarget('Dialokasikan', entri.map(([un, v]) => `${namaPegawai(un)} ${v}`).join(', ')))
      });
      await safeBatchCommit(batch);
      setAlokasiForm(null);
      if (peringatan.length) alert('Alokasi disimpan dengan catatan:\n' + peringatan.join('\n'));
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err); alert('Gagal menyimpan alokasi.');
    }
  };
  // ================================================================
  // === TAHAP 3A: KOB OTOMATIS DARI TARGET TIM (mulai Januari 2027) ===
  // - IKU di KOB 2027 = IKU tim yang dipimpin ketua (KOB s.d. Desember 2026 tetap pakai IKU lama/assignedIKU).
  // - Setiap target tim DISETUJUI yang ber-IKU otomatis menjadi baris IKI di KOB ketua tim
  //   (target = volume, realisasi = jumlah realisasi anggota), ditandai sumberTargetId.
  // - Baris boleh diedit (ditandai diubahManual -> tidak ditimpa lagi) dan dihapus (target ditandai
  //   kobDiabaikan -> tidak dibuat ulang, bisa dipulihkan).
  // ================================================================
  const ymDari = (bulan, tahun) => `${tahun}-${String(bulan).padStart(2, '0')}`;
  const ikuKetuaPada = (staff, bulan, tahun) => {
    if (!staff) return [];
    if (ymDari(bulan, tahun) < TARGET_TIM_MULAI) return (staff.assignedIKU || []).filter(Boolean);
    const daftar = [];
    timKerja.filter(t => t.aktif !== false && t.ketua === staff.username).forEach(t => (t.iku || []).forEach(k => { if (k && !daftar.includes(k)) daftar.push(k); }));
    return daftar;
  };
  const targetUntukKOB = (ketuaUn, ym) => targetTim.filter(t => t.ym === ym && t.status === 'disetujui' && t.iku && timKerja.some(x => x.id === t.timId && x.ketua === ketuaUn));
  const sinkronKOBdariTarget = async (ketuaUn, bulan, tahun, tampilkanPesan = false) => {
    const ym = ymDari(bulan, tahun);
    if (ym < TARGET_TIM_MULAI) return 0;
    const ketua = users.find(u => u.username === ketuaUn);
    if (!ketua) return 0;
    const ops = [];
    targetUntukKOB(ketuaUn, ym).forEach(t => {
      if (t.kobDiabaikan) return;
      const real = realisasiTarget(t);
      const ada = kobData.find(k => k.sumberTargetId === t.id);
      if (!ada) {
        ops.push(['set', doc(collection(db, "kob")), {
          userId: ketuaUn, userName: ketua.name, iku: t.iku, iki: t.uraian, satuan: t.satuan,
          target: Number(t.volume) || 0, realisasi: real, linkBuktiDukung: '',
          month: bulan, year: tahun, sumberTargetId: t.id, timId: t.timId, otomatis: true, createdAt: serverTimestamp()
        }]);
      } else if (!ada.diubahManual && (Number(ada.realisasi) !== real || Number(ada.target) !== Number(t.volume) || ada.iki !== t.uraian || ada.iku !== t.iku || ada.satuan !== t.satuan)) {
        ops.push(['update', doc(db, "kob", ada.id), { iku: t.iku, iki: t.uraian, satuan: t.satuan, target: Number(t.volume) || 0, realisasi: real, updatedAt: serverTimestamp() }]);
      }
    });
    if (ops.length === 0) { if (tampilkanPesan) alert('KOB sudah sesuai dengan Target Tim.'); return 0; }
    try {
      const batch = writeBatch(db);
      ops.forEach(([jenis, ref, data]) => jenis === 'set' ? batch.set(ref, data) : batch.update(ref, data));
      await safeBatchCommit(batch);
      if (tampilkanPesan) alert(`${ops.length} baris KOB diperbarui dari Target Tim.`);
    } catch (err) { if (!(err && err.message === 'demo-mode')) console.error('Sinkron KOB gagal', err); }
    return ops.length;
  };
  const sinkronKOBSemua = async (bulan, tahun) => {
    let n = 0;
    for (const k of users.filter(u => u.role === 'ketua')) n += await sinkronKOBdariTarget(k.username, bulan, tahun);
    alert(n ? `${n} baris KOB diperbarui dari Target Tim.` : 'KOB seluruh Ketua Tim sudah sesuai dengan Target Tim.');
  };
  const pulihkanTargetKOB = async (t) => {
    try { await safeUpdateDoc(doc(db, "target_tim", t.id), { kobDiabaikan: false, riwayat: arrayUnion(riwayatTarget('Dikembalikan ke KOB')) }); } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal memulihkan.'); }
  };
  const kembalikanKOBOtomatis = async (r) => {
    try { await safeUpdateDoc(doc(db, "kob", r.id), { diubahManual: false }); } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal.'); }
  };

  // === TAHAP 3B: RINGKASAN & PEMANTAUAN ===
  const persenTarget = (t) => Number(t.volume) > 0 ? Math.min(100, Math.round(realisasiTarget(t) / Number(t.volume) * 100)) : 0;
  const timTerlihatUntukSaya = () => !user ? [] : (['admin', 'pimpinan'].includes(user.role) ? timAktif : timAktif.filter(t => t.ketua === user.username || (t.anggota || []).includes(user.username)));
  const ringkasanTargetBulan = (ym, daftarTim) => {
    const tims = daftarTim || timTerlihatUntukSaya();
    const ids = new Set(tims.map(t => t.id));
    const semua = targetTim.filter(t => t.ym === ym && ids.has(t.timId));
    const ok = semua.filter(t => t.status === 'disetujui');
    const capaian = ok.length ? Math.round(ok.reduce((n, t) => n + persenTarget(t), 0) / ok.length) : 0;
    return {
      jumlahTarget: ok.length, rutin: ok.filter(t => t.jenis !== 'adhoc').length, adhoc: ok.filter(t => t.jenis === 'adhoc').length,
      selesai: ok.filter(t => persenTarget(t) >= 100).length,
      belumAlokasi: ok.filter(t => !Object.values(t.alokasi || {}).some(v => Number(v) > 0)).length,
      menunggu: semua.filter(t => t.status === 'diajukan').length, capaian, target: ok
    };
  };

  // Bawa sisa target yang belum selesai ke bulan berikutnya (sebagai draf, tetap perlu persetujuan Pimpinan)
  const bawaSisaTarget = async (t, ymTujuan) => {
    const tim = timKerja.find(x => x.id === t.timId);
    if (!isKetuaTim(tim)) return;
    const sisa = Number(t.volume) - realisasiTarget(t);
    if (sisa <= 0) return;
    if (!window.confirm(`Bawa sisa "${t.uraian}" sebanyak ${sisa} ${t.satuan} ke ${namaBulanTahun(ymTujuan)} sebagai draf?`)) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(collection(db, "target_tim")), {
        timId: t.timId, ym: ymTujuan, uraian: t.uraian, volume: sisa, satuan: t.satuan, jenis: t.jenis || 'rutin', iku: t.iku || '',
        keterangan: `Lanjutan dari ${namaBulanTahun(t.ym)} (sisa ${sisa} dari ${t.volume} ${t.satuan})`,
        status: 'draf', dibuatOleh: user.name, dibuatUsername: user.username, catatanPimpinan: '', lanjutanDari: t.id,
        createdAt: serverTimestamp(), riwayat: [riwayatTarget(`Lanjutan dari ${namaBulanTahun(t.ym)}`)]
      });
      batch.update(doc(db, "target_tim", t.id), { sudahDibawa: true, riwayat: arrayUnion(riwayatTarget(`Sisa ${sisa} dibawa ke ${namaBulanTahun(ymTujuan)}`)) });
      await safeBatchCommit(batch);
    } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal membawa sisa target.'); }
  };

  // ================================================================
  // === TAHAP 2B: PENGAJUAN LEMBUR TIM (mulai 1 Januari 2027) ===
  // Ketua tim mengajukan lembur: tanggal + target tim yang DISETUJUI + anggota + uraian per anggota.
  // Pimpinan menyetujui sekaligus / per anggota. Anggota yang disetujui otomatis dibuatkan catatan
  // lembur (agendas, isLembur, lemburStatus 'disetujui') sehingga presensi, cetak SPKL, rekap & uang
  // lembur yang sudah ada langsung bekerja. Diajukan dua tim pada tanggal sama -> jam tetap dihitung
  // 1x per tanggal, uraian keduanya tergabung di cetakan.
  // ================================================================
  const LEMBUR_TIM_MULAI = '2027-01-01';
  const lemburTimLain = (username, tgl, kecualiId) => lemburTim.filter(p => p.id !== kecualiId && p.tanggal === tgl && (p.anggota || []).some(x => x.username === username && x.status !== 'ditolak'));
  const ajukanLemburTim = async () => {
    const f = lemburTimForm;
    if (!user || !f) return;
    const tim = timKerja.find(t => t.id === f.timId);
    if (!isKetuaTim(tim)) { alert('Hanya ketua tim yang dapat mengajukan lembur tim.'); return; }
    if (!f.tanggal || f.tanggal < LEMBUR_TIM_MULAI) { alert('Pengajuan lembur tim berlaku untuk tanggal mulai 1 Januari 2027.'); return; }
    const target = targetTim.find(t => t.id === f.targetId);
    if (!target || target.status !== 'disetujui' || target.ym !== f.tanggal.slice(0, 7)) { alert('Pilih target tim yang sudah DISETUJUI pada bulan lembur tersebut.'); return; }
    const anggota = (f.anggota || []).filter(x => x.pilih);
    if (anggota.length === 0) { alert('Pilih minimal satu anggota.'); return; }
    if (anggota.some(x => !(x.uraian || '').trim())) { alert('Uraian pekerjaan lembur setiap anggota wajib diisi.'); return; }
    const tertutup = cariBulanLemburTertutup([f.tanggal]);
    if (tertutup) { alert(pesanLemburDitutup(tertutup)); return; }
    const ganda = anggota.filter(x => lemburTimLain(x.username, f.tanggal).length > 0).map(x => namaPegawai(x.username));
    if (!window.confirm(`Ajukan lembur ${formatTanggalPanjang(f.tanggal)} untuk ${anggota.length} orang ke Pimpinan?${ganda.length ? `\n\nCatatan: ${ganda.join(', ')} juga diajukan tim lain di tanggal yang sama (jam lembur tetap dihitung 1x, uraian digabung).` : ''}`)) return;
    try {
      await safeAddDoc(collection(db, "lembur_tim"), {
        timId: tim.id, timNama: tim.nama, ketua: user.username, ketuaNama: user.name,
        tanggal: f.tanggal, targetId: target.id, targetUraian: target.uraian, catatan: (f.catatan || '').trim(),
        anggota: anggota.map(x => ({ username: x.username, nama: namaPegawai(x.username), uraian: x.uraian.trim(), status: 'menunggu', agendaId: '' })),
        terlambat: f.tanggal <= formatDateLocal(new Date()),
        diajukanAt: serverTimestamp(), riwayat: [riwayatTarget('Diajukan ke Pimpinan', `${anggota.length} anggota`)]
      });
      setLemburTimForm(null);
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err); alert('Gagal mengajukan lembur tim.');
    }
  };
  const hapusPengajuanLemburTim = async (pj) => {
    if (!user || pj.ketua !== user.username || (pj.anggota || []).some(x => x.status !== 'menunggu')) return;
    if (!window.confirm('Batalkan (hapus) pengajuan lembur tim ini?')) return;
    try { await safeDeleteDoc(doc(db, "lembur_tim", pj.id)); } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal menghapus pengajuan.'); }
  };
  // keputusan: 'disetujui' | 'ditolak' | 'batal' (kembalikan ke menunggu); usernames = anggota yang diputuskan
  const putuskanLemburTim = async (pj, usernames, keputusan) => {
    if (!user || !['pimpinan', 'admin'].includes(user.role)) return; // Admin dapat melakukan semua proses Pimpinan
    const sasaran = (pj.anggota || []).filter(x => usernames.includes(x.username) && (keputusan === 'batal' ? x.status !== 'menunggu' : x.status === 'menunggu'));
    if (sasaran.length === 0) return;
    let catatan = '';
    if (keputusan === 'ditolak') {
      const c = window.prompt(`Alasan penolakan untuk ${sasaran.map(x => x.nama).join(', ')}:`);
      if (c === null) return;
      if (!c.trim()) { alert('Alasan penolakan wajib diisi.'); return; }
      catatan = c.trim();
    } else if (keputusan === 'disetujui' && sasaran.length > 1) {
      if (!window.confirm(`Setujui lembur ${sasaran.length} orang sekaligus?`)) return;
    } else if (keputusan === 'batal') {
      if (!window.confirm('Batalkan keputusan dan kembalikan ke status Menunggu?')) return;
    }
    try {
      const batch = writeBatch(db);
      const baru = (pj.anggota || []).map(x => {
        if (!sasaran.some(y => y.username === x.username)) return x;
        if (keputusan === 'disetujui') {
          const ref = doc(collection(db, "agendas"));
          batch.set(ref, {
            taskName: x.uraian, volume: '', satuan: '', date: pj.tanggal, isLembur: true,
            userId: x.username, userName: x.nama, isImported: true,
            lemburStatus: 'disetujui', lemburDiajukanAt: pj.diajukanAt || serverTimestamp(), lemburTerlambat: !!pj.terlambat,
            lemburCatatan: '', lemburDiperiksaOleh: user.name, lemburDiperiksaUsername: user.username, lemburDiperiksaAt: serverTimestamp(),
            lemburRiwayat: [entriRiwayatLembur(`Diajukan Ketua Tim (${pj.timNama})`), entriRiwayatLembur('Disetujui')],
            sumberLembur: 'tim', lemburTimId: pj.id, timId: pj.timId, timNama: pj.timNama, targetTimId: pj.targetId, createdAt: serverTimestamp()
          });
          return { ...x, status: 'disetujui', agendaId: ref.id, catatan: '' };
        }
        if (keputusan === 'batal' && x.agendaId) batch.delete(doc(db, "agendas", x.agendaId));
        return { ...x, status: keputusan === 'ditolak' ? 'ditolak' : 'menunggu', agendaId: '', catatan: keputusan === 'ditolak' ? catatan : '' };
      });
      batch.update(doc(db, "lembur_tim", pj.id), {
        anggota: baru, diperiksaOleh: user.name, diperiksaAt: serverTimestamp(),
        riwayat: arrayUnion(riwayatTarget(keputusan === 'disetujui' ? 'Disetujui' : keputusan === 'ditolak' ? 'Ditolak' : 'Keputusan dibatalkan', `${sasaran.map(x => x.nama).join(', ')}${catatan ? ` — ${catatan}` : ''}`))
      });
      await safeBatchCommit(batch);
    } catch (err) {
      if (err && err.message === 'demo-mode') return;
      console.error(err); alert('Gagal menyimpan keputusan lembur tim.');
    }
  };

  // --- Persetujuan Pimpinan ---
  const periksaTargetTim = async (items, keputusan) => {
    if (!user || !['pimpinan', 'admin'].includes(user.role)) return; // Admin dapat melakukan semua proses Pimpinan
    const sasaran = keputusan === 'batal' ? items.filter(t => t.status === 'disetujui') : items.filter(t => t.status === 'diajukan');
    if (sasaran.length === 0) return;
    let catatan = '';
    if (keputusan === 'dikembalikan') {
      const c = window.prompt('Catatan untuk ketua tim (alasan dikembalikan / yang perlu diperbaiki):');
      if (c === null) return;
      if (!c.trim()) { alert('Catatan wajib diisi.'); return; }
      catatan = c.trim();
    } else if (keputusan === 'disetujui' && sasaran.length > 1) {
      if (!window.confirm(`Setujui ${sasaran.length} target sekaligus?`)) return;
    } else if (keputusan === 'batal') {
      if (!window.confirm('Batalkan persetujuan dan kembalikan target ke ketua tim (status Dikembalikan)?')) return;
      catatan = 'Persetujuan dibatalkan oleh Pimpinan';
    }
    const statusBaru = keputusan === 'disetujui' ? 'disetujui' : 'dikembalikan';
    try {
      const batch = writeBatch(db);
      sasaran.forEach(t => batch.update(doc(db, "target_tim", t.id), {
        status: statusBaru, catatanPimpinan: catatan, diperiksaOleh: user.name, diperiksaAt: serverTimestamp(),
        riwayat: arrayUnion(riwayatTarget(keputusan === 'disetujui' ? `Disetujui ${user.role === 'admin' ? 'Admin' : 'Pimpinan'}` : keputusan === 'batal' ? 'Persetujuan dibatalkan' : `Dikembalikan ${user.role === 'admin' ? 'Admin' : 'Pimpinan'}`, catatan))
      }));
      await safeBatchCommit(batch);
    } catch (err) { if (!(err && err.message === 'demo-mode')) alert('Gagal menyimpan keputusan.'); }
  };

  const cekSiapCetakLembur = (ym, data, judul) => {
    if (ym < REKAP_PRESENSI_MULAI) { alert(`${judul} berlaku mulai periode Oktober 2026.`); return false; }
    if (data.jumlahSah === 0) { alert(`Belum ada lembur yang disetujui untuk ${namaBulanTahun(ym)}.`); return false; }
    if (data.jumlahMenunggu > 0 && !window.confirm(`Masih ada ${data.jumlahMenunggu} pengajuan lembur ${namaBulanTahun(ym)} yang MENUNGGU persetujuan dan tidak akan ikut dicetak.\n\nLanjutkan mencetak?`)) return false;
    return true;
  };

  // === BARU: UANG LEMBUR ===
  // Aturan: uang lembur = jam x tarif per jam (hari kerja / hari libur) sesuai golongan;
  // uang makan lembur 1x per hari untuk hari lembur minimal 2 jam.
  // Yang dihitung hanya lembur berstatus DISETUJUI. Pimpinan ikut dihitung (tanpa pengajuan):
  // semua tanggal yang menurut presensi ada jam lemburnya (> 0).
  // Jam diambil dari presensi final (koreksi manual Admin menimpa hitungan otomatis).
  const hitungUangLemburBulan = (ym) => {
    const tarifList = getTarifLemburPada(lemburPengaturan, ym);
    const tanggalPer = {}; // username -> Set tanggal
    const tambah = (un, tgl) => { (tanggalPer[un] = tanggalPer[un] || new Set()).add(tgl); };
    agendas.forEach(a => {
      if (!a.isLembur || a.lemburStatus !== 'disetujui' || !(a.date || '').startsWith(ym)) return;
      tambah(a.userId, a.date);
    });
    const pimpinanSet = new Set(users.filter(u => u.role === 'pimpinan').map(u => u.username));
    Object.values(lemburPresensi).forEach(r => {
      if (!r || !pimpinanSet.has(r.userId) || !(r.date || '').startsWith(ym)) return;
      if (getPresensiLembur(r.userId, r.date).jamLembur > 0) tambah(r.userId, r.date);
    });

    const rows = [], rincian = [], peringatan = [];
    const T = { hari: 0, jamK: 0, jamL: 0, hariMakan: 0, uLembur: 0, uMakan: 0, total: 0 };
    Object.keys(tanggalPer).forEach(un => {
      const u = users.find(x => x.username === un);
      const nama = u ? u.name : un;
      const gol = getGolonganPada(u, ym);
      const tf = tarifList.find(t => t.kode === gol);
      if (!tf) peringatan.push(`${nama}: golongan ${gol ? `"${gol}" tidak ada di daftar tarif` : 'belum diisi'}, uang lemburnya belum bisa dihitung.`);
      const r = { username: un, nama, gol, isPimpinan: !!u && u.role === 'pimpinan', hari: 0, jamK: 0, jamL: 0, hariMakan: 0, uLembur: 0, uMakan: 0, total: 0 };
      [...tanggalPer[un]].sort().forEach(tgl => {
        const pr = getPresensiLembur(un, tgl);
        const jam = Number(pr.jamLembur) || 0;
        if (pr.jamLembur === null) { peringatan.push(`${nama}, ${formatTanggalPanjang(tgl)}: jam presensi belum diunggah, tidak dihitung.`); return; }
        if (jam <= 0) { peringatan.push(`${nama}, ${formatTanggalPanjang(tgl)}: jam lembur 0, tidak dihitung.`); return; }
        const libur = isHariLiburLembur(tgl);
        const ul = tf ? jam * (Number(libur ? tf.lemburL : tf.lembur) || 0) : 0;
        const um = tf && jam >= 2 ? (Number(tf.makan) || 0) : 0;
        r.hari += 1; r.uLembur += ul; r.uMakan += um; r.total += ul + um;
        if (libur) r.jamL += jam; else r.jamK += jam;
        if (jam >= 2) r.hariMakan += 1;
        rincian.push({ nama, gol, tgl, hari: NAMA_HARI[new Date(tgl + 'T00:00:00').getDay()], jenis: libur ? 'Hari libur' : 'Hari kerja', jam, ul, um, total: ul + um });
      });
      if (r.hari > 0 || !tf) rows.push(r);
    });
    rows.sort((a, b) => (b.isPimpinan - a.isPimpinan) || a.nama.localeCompare(b.nama));
    rows.forEach(r => { ['hari', 'jamK', 'jamL', 'hariMakan', 'uLembur', 'uMakan', 'total'].forEach(k => { T[k] += r[k]; }); });
    return { rows, rincian, T, peringatan, tarifList };
  };

  // Simpan tarif sebagai versi baru yang berlaku mulai bulan ym (bulan sebelumnya tidak berubah). Hanya Admin.
  const simpanTarifLembur = async (ym, gol) => {
    if (!user || user.role !== 'admin') return false;
    const bersih = gol.map(t => ({ kode: String(t.kode || '').trim(), lembur: Number(t.lembur) || 0, lemburL: Number(t.lemburL) || 0, makan: Number(t.makan) || 0 })).filter(t => t.kode);
    if (!bersih.length) { alert('Daftar tarif tidak boleh kosong.'); return false; }
    if (new Set(bersih.map(t => t.kode.toLowerCase())).size !== bersih.length) { alert('Kode golongan tidak boleh sama.'); return false; }
    const lama = (((lemburPengaturan || {}).tarif_uang || {}).versi || []).filter(v => v && v.mulai);
    const versi = lama.filter(v => v.mulai !== ym);
    if (!lama.length) versi.push({ mulai: '0000-00', gol: TARIF_LEMBUR_BAWAAN });
    versi.push({ mulai: ym, gol: bersih });
    versi.sort((a, b) => a.mulai.localeCompare(b.mulai));
    try {
      await safeSetDoc(doc(db, "lembur_pengaturan", "tarif_uang"), { versi, diubahOleh: user.name, diubahAt: serverTimestamp() });
      return true;
    } catch (err) {
      if (err && err.message === 'demo-mode') return false;
      console.error(err);
      alert("Gagal menyimpan tarif uang lembur.");
      return false;
    }
  };

  // Cetak rekap uang lembur (Excel / PDF): Rekap per pegawai + Rincian per tanggal + Tarif yang dipakai
  const exportUangLembur = async (ym, format = 'excel') => {
    if (!user || !['admin', 'pimpinan'].includes(user.role)) return;
    if (ym < REKAP_PRESENSI_MULAI) { alert('Rekap uang lembur berlaku mulai periode Oktober 2026.'); return; }
    const d = hitungUangLemburBulan(ym);
    if (d.rows.length === 0) { alert(`Belum ada lembur yang disetujui untuk ${namaBulanTahun(ym)}.`); return; }
    if (d.peringatan.length > 0 && !window.confirm(`Ada ${d.peringatan.length} catatan (presensi belum ada / golongan belum diisi) untuk ${namaBulanTahun(ym)}.\n\nPegawai/tanggal terkait dihitung Rp 0.\n\nLanjutkan mencetak?`)) return;
    const judul = 'REKAP UANG LEMBUR DAN UANG MAKAN LEMBUR PEGAWAI';
    const subjudul = `BPS Kabupaten Seram Bagian Barat - Bulan ${namaBulanTahun(ym)}`;
    const nama = `Uang_Lembur_${namaBulanTahun(ym).replace(/\s+/g, '_')}`;
    const H1 = ['No', 'Nama', 'Gol', 'Hari Lembur', 'Jam Hari Kerja', 'Jam Hari Libur', 'Hari Dapat Uang Makan', 'Uang Lembur', 'Uang Makan Lembur', 'Jumlah'];
    const H2 = ['No', 'Nama', 'Gol', 'Tanggal', 'Hari', 'Jenis Hari', 'Jam', 'Uang Lembur', 'Uang Makan Lembur', 'Jumlah'];
    const T = d.T;
    const jamTotal = d.rincian.reduce((s, r) => s + r.jam, 0);
    const b1 = d.rows.map((r, i) => [i + 1, r.nama, r.gol || '-', r.hari, r.jamK, r.jamL, r.hariMakan, r.uLembur, r.uMakan, r.total]);
    const f1 = ['', 'JUMLAH', '', T.hari, T.jamK, T.jamL, T.hariMakan, T.uLembur, T.uMakan, T.total];
    const b2 = d.rincian.map((r, i) => [i + 1, r.nama, r.gol, r.tgl.split('-').reverse().join('/'), r.hari, r.jenis, r.jam, r.ul, r.um, r.total]);
    const f2 = ['', 'JUMLAH', '', '', '', '', jamTotal, T.uLembur, T.uMakan, T.total];

    if (format === 'pdf') {
      const pdf = new jsPDF('l', 'mm', 'a4');
      const W = pdf.internal.pageSize.getWidth();
      const kepala = (t) => {
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12); pdf.text(t, W / 2, 14, { align: 'center' });
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.text(subjudul, W / 2, 20, { align: 'center' });
      };
      const rp = (v) => Math.round(Number(v) || 0).toLocaleString('id-ID');
      const gaya = { theme: 'grid', styles: { fontSize: 8, cellPadding: 1.6, lineColor: [150, 150, 150], lineWidth: 0.1, textColor: [20, 20, 20] }, headStyles: { fillColor: [31, 56, 100], textColor: 255, halign: 'center', valign: 'middle' }, footStyles: { fillColor: [240, 240, 240], textColor: [20, 20, 20], fontStyle: 'bold' }, margin: { left: 10, right: 10 } };
      kepala(judul);
      autoTable(pdf, { ...gaya, startY: 25, head: [H1],
        body: b1.map(r => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], rp(r[7]), rp(r[8]), rp(r[9])]),
        foot: [[f1[0], f1[1], f1[2], f1[3], f1[4], f1[5], f1[6], rp(f1[7]), rp(f1[8]), rp(f1[9])]],
        columnStyles: { 0: { halign: 'center', cellWidth: 9 }, 2: { halign: 'center' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } } });
      const tl = d.tarifList.map(t => `Gol ${t.kode}: lembur ${rp(t.lembur)}/jam (kerja), ${rp(t.lemburL)}/jam (libur), makan ${rp(t.makan)}/hari`).join('   |   ');
      pdf.setFontSize(7.5); pdf.setTextColor(90);
      pdf.text(pdf.splitTextToSize(`Tarif: ${tl}. Uang makan lembur diberikan 1 kali per hari untuk hari lembur minimal 2 jam. Hanya lembur yang disetujui.`, W - 20), 10, pdf.lastAutoTable.finalY + 6);
      pdf.setTextColor(20);
      pdf.addPage(); kepala('RINCIAN LEMBUR PER TANGGAL');
      autoTable(pdf, { ...gaya, startY: 25, head: [H2],
        body: b2.map(r => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], rp(r[7]), rp(r[8]), rp(r[9])]),
        foot: [[f2[0], f2[1], f2[2], f2[3], f2[4], f2[5], f2[6], rp(f2[7]), rp(f2[8]), rp(f2[9])]],
        columnStyles: { 0: { halign: 'center', cellWidth: 9 }, 2: { halign: 'center' }, 3: { halign: 'center' }, 4: { halign: 'center' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } } });
      const n = pdf.getNumberOfPages();
      for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.setFontSize(7.5); pdf.setTextColor(120); pdf.text(`Halaman ${i} dari ${n}`, W - 10, pdf.internal.pageSize.getHeight() - 6, { align: 'right' }); }
      pdf.save(`${nama}.pdf`);
      return;
    }

    const wb = new ExcelJS.Workbook();
    const thin = { style: 'thin', color: { argb: 'FF000000' } };
    const border = { top: thin, left: thin, bottom: thin, right: thin };
    const isiSheet = (ws, lebar, judulSheet, header, body, foot, kolomUang) => {
      lebar.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      const akhir = String.fromCharCode(64 + header.length);
      ws.mergeCells(`A1:${akhir}1`); ws.getCell('A1').value = judulSheet; ws.getCell('A1').font = { name: 'Arial', size: 12, bold: true }; ws.getCell('A1').alignment = { horizontal: 'center' };
      ws.mergeCells(`A2:${akhir}2`); ws.getCell('A2').value = subjudul; ws.getCell('A2').font = { name: 'Arial', size: 10 }; ws.getCell('A2').alignment = { horizontal: 'center' };
      const hr = ws.getRow(4);
      header.forEach((h, i) => { const c = hr.getCell(i + 1); c.value = h; c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = border; });
      hr.height = 32;
      let r = 5;
      [...body, foot].forEach((baris, bi) => {
        const row = ws.getRow(r);
        const adaFoot = bi === body.length;
        baris.forEach((v, ci) => {
          const c = row.getCell(ci + 1); c.value = v; c.border = border;
          c.font = { name: 'Arial', size: 10, bold: adaFoot };
          if (kolomUang.includes(ci)) { c.numFmt = '#,##0'; c.alignment = { horizontal: 'right' }; }
          else if (ci === 1) c.alignment = { horizontal: 'left' };
          else c.alignment = { horizontal: 'center' };
          if (adaFoot) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F0F0' } };
        });
        r++;
      });
    };
    isiSheet(wb.addWorksheet('Rekap', { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } }), [5, 32, 7, 11, 12, 12, 14, 16, 18, 16], judul, H1, b1, f1, [7, 8, 9]);
    isiSheet(wb.addWorksheet('Rincian', { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } }), [5, 32, 7, 13, 11, 12, 7, 16, 18, 16], 'RINCIAN LEMBUR PER TANGGAL', H2, b2, f2, [7, 8, 9]);
    const wt = wb.addWorksheet('Tarif');
    [10, 24, 24, 34].forEach((w, i) => { wt.getColumn(i + 1).width = w; });
    wt.getCell('A1').value = 'TARIF YANG DIPAKAI'; wt.getCell('A1').font = { name: 'Arial', size: 12, bold: true };
    ['Golongan', 'Lembur/jam hari kerja', 'Lembur/jam hari libur', 'Uang makan lembur/hari (minimal 2 jam)'].forEach((h, i) => { const c = wt.getRow(3).getCell(i + 1); c.value = h; c.font = { name: 'Arial', size: 10, bold: true }; c.border = border; });
    d.tarifList.forEach((t, i) => { [t.kode, Number(t.lembur) || 0, Number(t.lemburL) || 0, Number(t.makan) || 0].forEach((v, ci) => { const c = wt.getRow(4 + i).getCell(ci + 1); c.value = v; c.border = border; c.font = { name: 'Arial', size: 10 }; if (ci > 0) c.numFmt = '#,##0'; }); });
    const buffer = await wb.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), `${nama}.xlsx`);
  };

  // === CETAK 1: REKAP PRESENSI LEMBUR (per pegawai, format Daftar Presensi) — Excel / PDF ===
  const exportRekapLemburPresensi = async (ym, format = 'excel') => {
    if (!user || user.role !== 'admin') return;
    const data = getDataLemburBulan(ym);
    if (!cekSiapCetakLembur(ym, data, 'Cetak Rekap Presensi Lembur')) return;
    const barisPegawai = (pg) => Object.keys(data.perPegawai[pg.username]).sort().map((tgl, i) => {
      const dow = new Date(tgl + 'T00:00:00').getDay();
      const pr = getPresensiLembur(pg.username, tgl);
      return { tgl, isLibur: isHariLiburLembur(tgl), cells: [i + 1, tgl, keteranganHariLembur(tgl), NAMA_HARI[dow], pr.jamDatang, pr.jamPulang, pr.statusWFH, pr.jamLembur === null ? '' : pr.jamLembur], uraian: data.perPegawai[pg.username][tgl] };
    });
    const header = ['No', 'Tanggal', 'Keterangan', 'Hari', 'Jam Datang', 'Jam Pulang', 'Status WFH', 'Jumlah Jam Lembur'];

    if (format === 'pdf') {
      const pdf = new jsPDF('l', 'mm', 'a4');
      let y = 14;
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11);
      pdf.setFillColor(252, 228, 214); pdf.rect(178, y - 5, 109, 8, 'F');
      pdf.text('KETERANGAN PEKERJAAN LEMBUR', 232.5, y, { align: 'center' });
      y += 6;
      data.pegawai.forEach((pg, idx) => {
        if (y > 170) { pdf.addPage(); y = 14; }
        if (idx > 0) { pdf.setFillColor(0, 0, 0); pdf.rect(10, y, 277, 3, 'F'); y += 5; }
        pdf.setFillColor(184, 204, 228); pdf.rect(10, y, 168, 14, 'F');
        pdf.setFillColor(217, 217, 217); pdf.rect(178, y, 109, 14, 'F');
        pdf.setFont('times', 'bold'); pdf.setFontSize(13);
        pdf.text('DAFTAR PRESENSI', 94, y + 6, { align: 'center' });
        pdf.text(pg.name, 94, y + 12, { align: 'center' });
        const rows = barisPegawai(pg);
        autoTable(pdf, {
          startY: y + 16,
          margin: { left: 10, right: 10 },
          head: [[...header, '']],
          body: rows.map(r => [...r.cells.map(v => String(v)), r.uraian.join('\n')]),
          theme: 'grid',
          styles: { font: 'times', fontSize: 9.5, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.2, halign: 'center', valign: 'middle' },
          headStyles: { fillColor: [31, 56, 100], textColor: [255, 255, 255], font: 'helvetica', fontStyle: 'bold', fontSize: 8.5 },
          columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 22 }, 2: { cellWidth: 20 }, 3: { cellWidth: 18 }, 4: { cellWidth: 20 }, 5: { cellWidth: 20 }, 6: { cellWidth: 20 }, 7: { cellWidth: 38 }, 8: { cellWidth: 109, halign: 'left', font: 'helvetica', fontSize: 8.5 } },
          didParseCell: (d) => {
            if (d.section === 'head' && d.column.index === 8) { d.cell.styles.fillColor = [255, 255, 255]; }
            if (d.section === 'body' && d.column.index < 8 && rows[d.row.index] && rows[d.row.index].isLibur) { d.cell.styles.fillColor = [0, 176, 240]; }
          }
        });
        y = pdf.lastAutoTable.finalY + 6;
      });
      pdf.save(`Rekap_Presensi_Lembur_${namaBulanTahun(ym).replace(/\s+/g, '_')}.pdf`);
      return;
    }

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Rekap Lembur', { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    [6, 14, 13, 11, 13, 13, 13, 21, 80].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    const tnr = (size = 11, bold = false, color = 'FF000000') => ({ name: 'Times New Roman', size, bold, color: { argb: color } });
    const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
    const thin = { style: 'thin', color: { argb: 'FF000000' } };
    const border = { top: thin, left: thin, bottom: thin, right: thin };
    let r = 2;
    ws.getCell(`I${r}`).value = 'KETERANGAN PEKERJAAN LEMBUR';
    ws.getCell(`I${r}`).font = { name: 'Arial', size: 12, bold: true };
    ws.getCell(`I${r}`).alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getCell(`I${r}`).fill = fill('FFFCE4D6');
    ws.getRow(r).height = 28;
    r++;
    data.pegawai.forEach((pg, idxPg) => {
      if (idxPg > 0) {
        for (let c = 1; c <= 9; c++) ws.getRow(r).getCell(c).fill = fill('FF000000');
        ws.getRow(r).height = 14;
        r++;
      }
      ws.mergeCells(`A${r}:H${r}`);
      const judul = ws.getCell(`A${r}`);
      judul.value = `DAFTAR PRESENSI\n${pg.name}`;
      judul.font = tnr(14, true);
      judul.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      judul.fill = fill('FFB8CCE4');
      ws.getCell(`I${r}`).fill = fill('FFD9D9D9');
      ws.getRow(r).height = 40;
      r++;
      ws.getCell(`I${r}`).border = border;
      r++;
      header.forEach((h, i) => {
        const c = ws.getRow(r).getCell(i + 1);
        c.value = h;
        c.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = fill('FF1F3864');
        c.alignment = { horizontal: 'center', vertical: 'middle' };
        c.border = border;
      });
      ws.getRow(r).getCell(9).border = border;
      ws.getRow(r).height = 22;
      r++;
      barisPegawai(pg).forEach(b => {
        const row = ws.getRow(r);
        b.cells.forEach((v, ci) => {
          const c = row.getCell(ci + 1);
          c.value = v;
          c.font = tnr(12);
          c.alignment = { horizontal: ci === 0 ? 'right' : 'center', vertical: ci === 0 || ci === 3 || ci === 7 ? 'bottom' : 'top' };
          c.border = border;
          if (b.isLibur) c.fill = fill('FF00B0F0');
        });
        const cU = row.getCell(9);
        cU.value = b.uraian.join('\n');
        cU.font = { name: 'Arial', size: 11, color: { argb: 'FF000000' } };
        cU.alignment = { vertical: 'top', wrapText: true };
        cU.border = border;
        row.height = Math.max(20, b.uraian.reduce((n, t) => n + Math.max(1, Math.ceil(t.length / 95)), 0) * 15 + 4);
        r++;
      });
    });
    const buffer = await wb.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), `Rekap_Presensi_Lembur_${namaBulanTahun(ym).replace(/\s+/g, '_')}.xlsx`);
  };

  // === CETAK 2: PRESENSI LEMBUR HARIAN (satu halaman/sheet per tanggal) — Excel / PDF ===
  const exportPresensiLemburHarian = async (ym, format = 'pdf') => {
    if (!user || user.role !== 'admin') return;
    const data = getDataLemburBulan(ym);
    if (!cekSiapCetakLembur(ym, data, 'Cetak Presensi Lembur Harian')) return;
    const perTanggal = {};
    data.pegawai.forEach(pg => {
      Object.keys(data.perPegawai[pg.username]).forEach(tgl => { (perTanggal[tgl] = perTanggal[tgl] || []).push(pg); });
    });
    const tanggalList = Object.keys(perTanggal).sort();
    const judulBulan = `BULAN ${namaBulanTahun(ym).split(' ')[0].toUpperCase()} TAHUN ${ym.slice(0, 4)}`;
    const barisTanggal = (tgl) => perTanggal[tgl].map((pg, i) => {
      const pr = getPresensiLembur(pg.username, tgl);
      return [i + 1, pg.name, tgl, pr.jamDatang.slice(0, 5), pr.jamPulang.slice(0, 5), pr.jamLembur === null ? '' : `${pr.jamLembur} Jam`, ''];
    });
    const header = ['No', 'Nama', 'Tanggal', 'Jam\nDatang', 'Jam\nPulang', 'Jam\nLembur', 'TTD'];

    if (format === 'excel') {
      const wb = new ExcelJS.Workbook();
      const thin = { style: 'thin', color: { argb: 'FF000000' } };
      const border = { top: thin, left: thin, bottom: thin, right: thin };
      tanggalList.forEach(tgl => {
        const ws = wb.addWorksheet(tgl, { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
        [6, 34, 14, 12, 12, 12, 34].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
        ['REKAP PRESENSI PEGAWAI LEMBUR', judulBulan].forEach((t, k) => {
          ws.mergeCells(`A${k + 1}:G${k + 1}`);
          const c = ws.getCell(`A${k + 1}`);
          c.value = t; c.font = { name: 'Arial', size: 14, bold: true }; c.alignment = { horizontal: 'center' };
        });
        const hr = ws.getRow(4);
        header.forEach((h, i) => {
          const c = hr.getCell(i + 1);
          c.value = h;
          c.font = { name: i <= 1 ? 'Arial' : 'Times New Roman', size: 12, bold: true };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
          c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          c.border = border;
        });
        hr.height = 36;
        barisTanggal(tgl).forEach((vals, idx) => {
          const row = ws.getRow(5 + idx);
          vals.forEach((v, i) => {
            const c = row.getCell(i + 1);
            c.value = v;
            c.font = { name: i <= 1 ? 'Arial' : 'Times New Roman', size: 12 };
            c.alignment = { horizontal: i === 1 ? 'left' : 'center', vertical: 'middle' };
            c.border = border;
          });
          row.height = 36;
        });
      });
      const buffer = await wb.xlsx.writeBuffer();
      saveAs(new Blob([buffer]), `Presensi_Lembur_Harian_${namaBulanTahun(ym).replace(/\s+/g, '_')}.xlsx`);
      return;
    }

    const pdf = new jsPDF('l', 'mm', 'a4');
    tanggalList.forEach((tgl, idx) => {
      if (idx > 0) pdf.addPage();
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.text('REKAP PRESENSI PEGAWAI LEMBUR', 148.5, 22, { align: 'center' });
      pdf.text(judulBulan, 148.5, 30, { align: 'center' });
      autoTable(pdf, {
        startY: 40,
        margin: { left: 30, right: 30 },
        head: [header],
        body: barisTanggal(tgl),
        theme: 'grid',
        styles: { font: 'times', fontSize: 11, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.3, valign: 'middle', halign: 'center', minCellHeight: 14 },
        headStyles: { fillColor: [242, 242, 242], textColor: [0, 0, 0], fontStyle: 'bold', minCellHeight: 14 },
        columnStyles: { 0: { cellWidth: 12, font: 'helvetica' }, 1: { cellWidth: 55, halign: 'left', font: 'helvetica' }, 2: { cellWidth: 28 }, 3: { cellWidth: 24 }, 4: { cellWidth: 24 }, 5: { cellWidth: 24 }, 6: { cellWidth: 70 } },
        didParseCell: (d) => { if (d.section === 'head' && d.column.index <= 1) { d.cell.styles.font = 'helvetica'; d.cell.styles.fontSize = 12; } }
      });
    });
    pdf.save(`Presensi_Lembur_Harian_${namaBulanTahun(ym).replace(/\s+/g, '_')}.pdf`);
  };

  const exportLemburToExcel = async (rows, periodeLabel) => {
    if (rows.length === 0) { alert("Tidak ada data lembur untuk dicetak."); return; }
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Lembur');
    ws.mergeCells('A1:L1');
    ws.getCell('A1').value = `REKAP PENGAJUAN LEMBUR - ${periodeLabel.toUpperCase()}`;
    ws.getCell('A1').font = { bold: true, size: 13 };
    ws.getCell('A1').alignment = { horizontal: 'center' };
    const header = ['No', 'Tanggal', 'Nama Pegawai', 'Uraian Kegiatan Lembur', 'Volume', 'Satuan', 'Status', 'Pengajuan', 'Tanggal Entri', 'Selisih Entri', 'Diperiksa Oleh', 'Catatan'];
    const headerRow = ws.getRow(3);
    header.forEach((h, i) => {
      const c = headerRow.getCell(i + 1);
      c.value = h;
      c.font = { bold: true };
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    });
    const statusLabel = { menunggu: 'Menunggu', disetujui: 'Disetujui', ditolak: 'Ditolak' };
    rows.forEach((a, idx) => {
      const r = ws.getRow(4 + idx);
      [idx + 1, a.date, getLemburStaffName(a), a.taskName, a.volume || '', a.satuan || '',
        a.lemburStatus ? statusLabel[a.lemburStatus] : 'Data Lama',
        a.lemburStatus ? (a.lemburTerlambat ? 'Terlambat' : 'Tepat waktu') : '-',
        (() => { const inf = a.lemburStatus ? getInfoEntriLembur(a) : null; return inf ? `${inf.entriStr} ${inf.jam}` : '-'; })(),
        (() => { const inf = a.lemburStatus ? getInfoEntriLembur(a) : null; return inf ? inf.label : '-'; })(),
        a.lemburDiperiksaOleh || '', a.lemburCatatan || ''
      ].forEach((v, i) => {
        const c = r.getCell(i + 1);
        c.value = v;
        c.alignment = { vertical: 'top', wrapText: true, horizontal: [0, 1, 4, 5, 6, 7, 8, 9].includes(i) ? 'center' : 'left' };
      });
    });
    [5, 12, 26, 50, 9, 12, 12, 13, 17, 22, 22, 30].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    for (let r = 3; r < 4 + rows.length; r++) {
      for (let c = 1; c <= header.length; c++) {
        ws.getRow(r).getCell(c).border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      }
    }
    const buffer = await wb.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), `Rekap_Lembur_${periodeLabel.replace(/\s+/g, '_')}.xlsx`);
  };

  // LOGIKA KALENDER MANUAL
  const calendarDays = useMemo(() => {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    
    const days = [];
    for (let i = 0; i < firstDay; i++) { days.push(null); }
    for (let i = 1; i <= daysInMonth; i++) { days.push(i); }
    return days;
  }, [calendarDate]);

  const formatKJKDisplay = (timeStr) => {
    if (!timeStr || timeStr === '00:00' || timeStr === '00:00:00') return "Nol KJK";
    const parts = timeStr.split(':').map(Number);
    const hrs = parts[0] || 0;
    const mins = parts[1] || 0;
    
    let result = [];
    if (hrs > 0) result.push(`${hrs} jam`);
    if (mins > 0) result.push(`${mins} menit`);
    return result.join(' ') || "0 menit";
  };

  const timeToMinutes = (timeStr) => {
    if (!timeStr) return 0;
    const parts = timeStr.split(':').map(Number);
    const hrs = parts[0] || 0;
    const mins = parts[1] || 0;
    return (hrs * 60) + mins;
  };

 const hitungRerataRiil = (username, dataBakira3Bulan) => {
  let totalSkor = 0;
  let jumlahHariKegiatan = 0;

  dataBakira3Bulan.forEach(hari => {
    // Memastikan HANYA menghitung jika hari itu disetting ADA KEGIATAN oleh admin.
    // PERBAIKAN: data lama yang belum punya field isKegiatanAda (sebelum fitur ini ada)
    // harus dianggap ADA (default true) juga di sini -- sama seperti default saat data dimuat
    // ke layar (lihat useEffect pemuatan BAKIRA). Sebelumnya field kosong/undefined dianggap
    // false di sini sehingga data kehadiran yang sudah diisi malah tidak ikut terhitung.
    const kegiatanAda = hari.isKegiatanAda !== false;
    if (kegiatanAda && hari.absensi) {
      jumlahHariKegiatan++;

      // KUNCI PERBAIKAN: Jika data di database kosong (undefined), sistem otomatis membacanya sebagai 'hadir'
      const status = hari.absensi[username] || 'hadir';

      switch (status) {
        case 'hadir':
        case 'tugas':
        case 'cuti':
          totalSkor += 100;
          break;
        case 'sakit':
          totalSkor += 90;
          break;
        case 'terlambat':
          totalSkor += 80; // BARU: Terlambat tetap hadir, tapi nilai dikurangi
          break;
        case 'izin':
          totalSkor += 75;
          break;
        case 'alpa':
          totalSkor += 0;
          break;
        default:
          totalSkor += 100; // Pengaman jika ada status tak dikenal, otomatis dianggap hadir
          break;
      }
    }
  });

  // Menghitung rata-rata nilai akhir triwulan secara adil
  return jumlahHariKegiatan > 0 ? (totalSkor / jumlahHariKegiatan) : 100;
};
  
  const minutesToTimeStr = (totalMins) => {
    const h = Math.floor(totalMins / 60).toString().padStart(2, '0');
    const m = (totalMins % 60).toString().padStart(2, '0');
    return `${h}:${m}`;
  };

  const motivationalWords = [
    "Luar Biasa! Disiplin Sempurna! 🌟",
    "Pertahankan! Nol Kekurangan Jam Kerja. ✅",
    "Disiplin adalah kunci kesuksesan! 🚀",
    "Anda prima Kedisiplinan! 🏆"
  ];

  const getMotivation = (name) => {
    const seed = name.length % motivationalWords.length;
    return motivationalWords[seed];
  };

  // LOGIKA WINDOW PERIOD (TANGGAL 1-7 SETELAH TW BERAKHIR)
  const voteWindow = useMemo(() => {
    const today = new Date();
    const date = today.getDate();
    const month = today.getMonth() + 1;
    
    const isActiveDate = (date >= 1 && date <= 7);

    if (month === 4) return { active: isActiveDate, period: 'tw1', evalYear: today.getFullYear() };
    if (month === 7) return { active: isActiveDate, period: 'tw2', evalYear: today.getFullYear() };
    if (month === 10) return { active: isActiveDate, period: 'tw3', evalYear: today.getFullYear() };
    if (month === 1) return { active: isActiveDate, period: 'tw4', evalYear: today.getFullYear() - 1 };

    return { active: false, period: null };
  }, []);

  // Perbaiki data KJK lama (diupload sebelum fitur penautan userId ada) supaya ikut tertaut ke
  // ID pegawai yang benar -- tanpa perlu upload ulang file Excel per bulan satu-satu.
  const handleRepairKJKLinks = async () => {
    const unlinked = kjkData.filter(k => !k.userId);
    if (unlinked.length === 0) {
      alert("Semua data KJK sudah tertaut dengan baik ke ID pegawai. Tidak ada yang perlu diperbaiki.");
      return;
    }
    if (!window.confirm(`Ditemukan ${unlinked.length} catatan KJK lama yang belum tertaut ID pegawai. Coba perbaiki sekarang?`)) return;
    try {
      const batch = writeBatch(db);
      let fixedCount = 0;
      unlinked.forEach(k => {
        const kName = (k.nama || '').trim().toLowerCase();
        const matched = users.find(u => (u.name || '').trim().toLowerCase() === kName)
          || users.find(u => getFirstWord(u.name) === getFirstWord(k.nama));
        if (matched) {
          batch.update(doc(db, "kjk", k.id), { userId: matched.username });
          fixedCount++;
        }
      });
      await safeBatchCommit(batch);
      alert(`Berhasil menautkan ${fixedCount} dari ${unlinked.length} catatan KJK lama. ${unlinked.length - fixedCount > 0 ? `Sisanya (${unlinked.length - fixedCount}) tidak ditemukan nama pegawai yang cocok -- kemungkinan nama di file Excel berbeda dengan Data Pegawai saat ini.` : ''}`);
    } catch (err) {
      console.error(err);
      alert("Gagal memperbaiki tautan data KJK.");
    }
  };

  const handleUploadKJK = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const workbook = new ExcelJS.Workbook();
    const reader = new FileReader();

    reader.onload = async (event) => {
      try {
        await workbook.xlsx.load(event.target.result);
        const sheet = workbook.worksheets[0];
        const batch = writeBatch(db);
        
        sheet.eachRow((row, rowNumber) => {
          if (rowNumber > 1) { 
            const nama = row.getCell(2).value?.toString().trim();
            const cellKJK = row.getCell(3);
            let kjkVal = "00:00";

            if (nama) {
              if (cellKJK.type === ExcelJS.ValueType.Date) {
                const dateVal = new Date(cellKJK.value);
                const hrs = dateVal.getUTCHours().toString().padStart(2, '0');
                const mins = dateVal.getUTCMinutes().toString().padStart(2, '0');
                kjkVal = `${hrs}:${mins}`;
              } else if (typeof cellKJK.value === 'number') {
                const totalMinutes = Math.round(cellKJK.value * 24 * 60);
                const hrs = Math.floor(totalMinutes / 60).toString().padStart(2, '0');
                const mins = (totalMinutes % 60).toString().padStart(2, '0');
                kjkVal = `${hrs}:${mins}`;
              } else {
                const strVal = cellKJK.value?.toString().trim() || "00:00";
                const parts = strVal.split(':');
                if (parts.length >= 2) {
                  kjkVal = `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
                }
              }

              // Kaitkan ke ID pegawai (username) yang namanya cocok PERSIS (bukan cuma kata pertama)
              // dengan salah satu pegawai aktif saat ini -- supaya data KJK tetap terhubung dengan
              // benar walau ada pegawai lain yang kebetulan nama depannya sama.
              const matchedUser = users.find(u => u.name?.trim().toLowerCase() === nama.toLowerCase());

              const docId = `${selectedYear}_${selectedMonth}_${nama.replace(/\s+/g, '_').toLowerCase()}`;
              const kjkRef = doc(db, "kjk", docId);
              batch.set(kjkRef, {
                nama,
                userId: matchedUser ? matchedUser.username : null,
                kjkValue: kjkVal,
                month: selectedMonth,
                year: selectedYear,
                updatedAt: serverTimestamp()
              }, { merge: true });
            }
          }
        });

        await safeBatchCommit(batch);
        alert(`Data KJK Berhasil Diperbarui untuk ${selectedMonth}/${selectedYear}`);
      } catch (err) {
        console.error(err);
        alert("Gagal membaca file Excel.");
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 500;
        let width = img.width; let height = img.height;
        if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const base64 = canvas.toDataURL('image/png', 0.8);
        try {
          await safeSetDoc(doc(db, "settings", "app"), { logoURL: base64 }, { merge: true });
          alert("Logo aplikasi berhasil diperbarui secara global.");
        } catch (err) { alert("Gagal mengunggah logo."); }
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 400; const MAX_HEIGHT = 400;
        let width = img.width; let height = img.height;
        if (width > height) { if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
        } else { if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; } }
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const base64 = canvas.toDataURL('image/jpeg', 0.7);
        setNewUser({ ...newUser, photoURL: base64 });
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleLogin = (e) => {
    e.preventDefault();
    setAuthError('');

    // TAMBAHAN KEAMANAN: Login hangus saat browser ditutup
const auth = getAuth();
setPersistence(auth, browserSessionPersistence);
    
    const inputUsername = authForm.username.trim().toLowerCase();
    const found = users.find(u => u.username.toLowerCase() === inputUsername && u.password === authForm.password);
    if (found) {
      setUser(found);
      sessionStorage.setItem('piru_session_final', JSON.stringify(found));
    } else { setAuthError('Username atau password salah.'); }
  };

  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    if (newPasswordData.current !== user.password) { alert("Password lama tidak sesuai."); return; }
    try {
      const userRef = doc(db, "users", user.firestoreId);
      await safeUpdateDoc(userRef, { password: newPasswordData.new });
      const updatedUser = { ...user, password: newPasswordData.new };
      setUser(updatedUser);
      sessionStorage.setItem('piru_session_final', JSON.stringify(updatedUser));
      alert("Password berhasil diperbarui.");
      setShowPasswordModal(false);
      setNewPasswordData({ current: '', new: '' });
    } catch (err) { alert("Gagal memperbarui password."); }
  };

  const handleAddOrEditUser = async (e) => {
    e.preventDefault();
    try {
      if (isEditingUser && currentUserId) {
        const lama = users.find(u => u.firestoreId === currentUserId) || {};
        const payload = { ...newUser, username: newUser.username.trim().toLowerCase() };
        const golLama = lama.golongan || '', golBaru = newUser.golongan || '';
        if (golLama !== golBaru) {
          // Simpan riwayat golongan supaya hitungan uang lembur bulan-bulan lalu tidak ikut berubah
          const ymSekarang = formatDateLocal(new Date()).slice(0, 7);
          let rw = Array.isArray(lama.golonganRiwayat) ? [...lama.golonganRiwayat] : [];
          if (!rw.length && golLama) rw.push({ mulai: '0000-00', gol: golLama });
          if (rw.length) { rw = rw.filter(x => x.mulai !== ymSekarang); rw.push({ mulai: ymSekarang, gol: golBaru }); payload.golonganRiwayat = rw; }
        }
        await safeUpdateDoc(doc(db, "users", currentUserId), payload);
        alert("Data pegawai diperbarui.");
      } else {
        await safeAddDoc(collection(db, "users"), { ...newUser, username: newUser.username.trim().toLowerCase(), createdAt: serverTimestamp() });
        alert("Pegawai berhasil ditambahkan.");
      }
      setShowUserModal(false); resetUserForm();
    } catch (err) { alert("Gagal memproses data pegawai."); }
  };
  const handleSaveBakira = async () => {
  try {
    // Pengaman: cegah data absensi yang sudah diisi tapi diam-diam tidak ikut terhitung
    // di rumus Pegawai Prima/Kertas Kerja karena status Kegiatan masih "Tidak Ada".
    if (!isKegiatanAda && Object.keys(bakiraDailyLog).length > 0) {
      const lanjut = window.confirm(
        `Perhatian: absensi tanggal ${selectedDate} sudah diisi, tapi status "Kegiatan" masih TIDAK ADA.\n\nJika disimpan seperti ini, data kehadiran hari ini TIDAK akan ikut dihitung di rumus Pegawai Prima/Kertas Kerja.\n\nTekan OK untuk tetap simpan (Kegiatan: Tidak Ada), atau Batal untuk mengubah dulu ke "Kegiatan: ADA".`
      );
      if (!lanjut) return;
    }
    const docRef = doc(db, "bakira", selectedDate);
    await safeSetDoc(docRef, {
      date: selectedDate,
      absensi: bakiraDailyLog,
      linkDoc: bakiraLinkDoc,
      notulenLink: bakiraNotulenLink,
      isKegiatanAda: isKegiatanAda, // Simpan status kegiatan
      updatedAt: serverTimestamp()
    }, { merge: true });
    alert(`Data BAKIRA tanggal ${selectedDate} disimpan (Kegiatan Ada: ${isKegiatanAda ? 'Ya' : 'Tidak'}).`);
  } catch (err) {
    alert("Gagal menyimpan.");
  }
};

  const resetReportForm = () => { setIsEditing(false); setCurrentReportId(null); setNewReport({ title: '', target: '', realisasi: '', satuan: '', keterangan: '', targetUser: '', originalAgendaId: '' }); };
  const resetUserForm = () => { setIsEditingUser(false); setCurrentUserId(null); setNewUser({ name: '', username: '', password: '', role: 'pegawai', jabatan: '', photoURL: '', status: 'aktif', assignedIKU: [], isDemo: false, kgbBulan: '', kgbTahun: '', golongan: '' }); };

  // Tandai KGB seorang pegawai sudah selesai diproses. Siklus berikutnya (2 tahun kemudian, bulan
  // yang sama) otomatis dijadwalkan, dan jadwal yang baru saja selesai dicatat ke riwayat (kgbRiwayat)
  // supaya ada jejak kapan setiap KGB benar-benar diproses -- KGB terus berjalan berulang setiap 2 tahun.
  const handleProsesKGB = async (staff) => {
    if (user.role !== 'admin') { alert("Hanya Admin yang bisa menandai KGB selesai diproses."); return; }
    const monthNames = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
    const kgb = getKGBStatus(staff.kgbBulan, staff.kgbTahun);
    if (!kgb) return;
    const kgbBerikutnyaLabel = `${monthNames[staff.kgbBulan - 1]} ${staff.kgbTahun + 2}`;
    if (!window.confirm(`Tandai KGB ${staff.name} (${kgb.kgbLabel}) sudah selesai diproses?\n\nKGB berikutnya akan otomatis dijadwalkan ulang ke ${kgbBerikutnyaLabel} (2 tahun kemudian).`)) return;
    try {
      await safeUpdateDoc(doc(db, "users", staff.firestoreId), {
        kgbTahun: staff.kgbTahun + 2,
        kgbRiwayat: arrayUnion({ bulan: staff.kgbBulan, tahun: staff.kgbTahun, diprosesPada: new Date().toISOString(), diprosesOleh: user.name })
      });
      alert(`KGB berhasil ditandai selesai. Jadwal berikutnya: ${kgbBerikutnyaLabel}.`);
    } catch (err) { console.error(err); alert("Gagal memperbarui jadwal KGB."); }
  };

  const handleNilaiSemua = async () => {
    if (filterStaffName === 'Semua') return;
    // Ketua Tim hanya boleh menilai pekerjaan yang sudah dikirim TAPI belum final (belum dinilai Pimpinan).
    // Pimpinan/admin tetap boleh menilai ulang (termasuk mengoreksi) yang sudah 'selesai'.
    const canBeGraded = user.role === 'ketua'
      ? currentFilteredReports.filter(r => r.status === 'dikirim' || r.status === 'dinilai_ketua')
      : currentFilteredReports.filter(r => r.status !== 'pending');
    if (canBeGraded.length === 0) {
      alert("Tidak ada pekerjaan yang bisa dinilai saat ini (mungkin belum dikirim pegawai, atau semuanya sudah dinilai final oleh Pimpinan).");
      return;
    }
    // Peringatan dini: kalau masih ada pekerjaan yang belum dikirim pegawai (status 'pending'),
    // pekerjaan itu TIDAK ikut ke dalam "Nilai Semua" ini -- supaya tidak ada yang tertinggal tanpa disadari.
    const belumDikirim = currentFilteredReports.filter(r => r.status === 'pending').length;
    const pesanPeringatan = belumDikirim > 0
      ? `\n\nCatatan: masih ada ${belumDikirim} pekerjaan ${filterStaffName} yang BELUM DIKIRIM oleh pegawai (status "Belum Kirim") sehingga tidak ikut dinilai di sini. Minta pegawai mengirim dulu lewat tombol "Kirim CKP".`
      : '';
    const nTanpaBukti = canBeGraded.filter(belumAdaBukti).length;
    const pesanBukti = nTanpaBukti > 0 ? `\n\nPerhatian: ${nTanpaBukti} dari ${canBeGraded.length} pekerjaan belum ada link bukti dukungnya.` : '';
    const val = prompt(`Masukkan nilai untuk ${canBeGraded.length} pekerjaan ${filterStaffName}:${pesanPeringatan}${pesanBukti}`);
    if (!val || isNaN(val)) return;
    const grade = parseFloat(val);
    if (!window.confirm(`Berikan nilai ${grade} ke ${canBeGraded.length} pekerjaan?${pesanPeringatan}`)) return;
    try {
      const batch = writeBatch(db);
      canBeGraded.forEach((r) => {
        const ref = doc(db, "reports", r.id);
        if (user.role === 'ketua') batch.update(ref, { nilaiKetua: grade, status: 'dinilai_ketua' });
        else if (user.role === 'pimpinan' || user.role === 'admin') batch.update(ref, { nilaiPimpinan: grade, status: 'selesai' });
      });
      await safeBatchCommit(batch); alert(`Berhasil memberikan nilai.`);
    } catch (err) { alert("Gagal melakukan penilaian massal."); }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    try {
      if (isEditing && currentReportId) {
        await safeUpdateDoc(doc(db, "reports", currentReportId), { ...newReport, target: Number(newReport.target), realisasi: Number(newReport.realisasi) });
      } else {
        let finalUserId = user.username; let finalUserName = user.name; let finalUserRole = user.role;
        if (activeTab === 'penilaian' && newReport.targetUser) {
            const targetStaff = users.find(u => u.name === newReport.targetUser);
            if (targetStaff) { finalUserId = targetStaff.username; finalUserName = targetStaff.name; finalUserRole = targetStaff.role; }
        }
        await safeAddDoc(collection(db, "reports"), {
          ...newReport, target: Number(newReport.target), realisasi: Number(newReport.realisasi),
          userId: finalUserId, userName: finalUserName, userRole: finalUserRole,
          month: selectedMonth, year: selectedYear, status: 'pending', nilaiKetua: 0, nilaiPimpinan: 0, createdAt: serverTimestamp()
        });
        
        // PERBAIKAN: Update status agenda HANYA saat laporan berhasil disimpan
        if (newReport.originalAgendaId) {
          await safeUpdateDoc(doc(db, "agendas", newReport.originalAgendaId), { isImported: true });
        }
      }
      setShowReportModal(false); resetReportForm();
    } catch (err) { alert("Data berhasil disimpan."); }
  };

  const resetKOBForm = () => { setIsEditingKOB(false); setCurrentKOBId(null); setNewKOB({ iku: '', iki: '', satuan: '', target: '', realisasi: '', linkBuktiDukung: '', originalAgendaId: '' }); };

  // Salin teks apa saja (link, uraian, dsb) ke clipboard, dengan pesan konfirmasi singkat.
  const copyTextToClipboard = (text, label = 'Teks') => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    alert(`${label} berhasil disalin!`);
  };

  const handleSubmitKOB = async (e) => {
    e.preventDefault();
    if (!newKOB.iku) { alert("Pilih IKU terlebih dahulu."); return; }
    try {
      if (isEditingKOB && currentKOBId) {
        const kobLama = kobData.find(k => k.id === currentKOBId) || {};
        const berubahManual = !!kobLama.sumberTargetId && (kobLama.iki !== newKOB.iki || String(kobLama.satuan) !== String(newKOB.satuan) || Number(kobLama.target) !== Number(newKOB.target) || Number(kobLama.realisasi) !== Number(newKOB.realisasi));
        await safeUpdateDoc(doc(db, "kob", currentKOBId), {
          iku: newKOB.iku, iki: newKOB.iki, satuan: newKOB.satuan,
          target: Number(newKOB.target), realisasi: Number(newKOB.realisasi),
          linkBuktiDukung: newKOB.linkBuktiDukung, updatedAt: serverTimestamp(),
          ...(berubahManual ? { diubahManual: true } : {})
        });
      } else {
        await safeAddDoc(collection(db, "kob"), {
          userId: user.username, userName: user.name,
          iku: newKOB.iku, iki: newKOB.iki, satuan: newKOB.satuan,
          target: Number(newKOB.target), realisasi: Number(newKOB.realisasi),
          linkBuktiDukung: newKOB.linkBuktiDukung,
          month: selectedMonth, year: selectedYear, createdAt: serverTimestamp()
        });
        if (newKOB.originalAgendaId) {
          await safeUpdateDoc(doc(db, "agendas", newKOB.originalAgendaId), { isImported: true });
        }
      }
      setShowKOBModal(false); resetKOBForm();
    } catch (err) { console.error(err); alert("Gagal menyimpan data KOB."); }
  };

  const handleDeleteKOB = async (id) => {
    const baris = kobData.find(k => k.id === id) || {};
    if (!window.confirm(baris.sumberTargetId ? "Hapus baris KOB ini? Baris ini berasal dari Target Tim dan tidak akan dibuat ulang otomatis (bisa dipulihkan dari tombol 'Pulihkan')." : "Hapus baris KOB ini?")) return;
    try {
      await safeDeleteDoc(doc(db, "kob", id));
      if (baris.sumberTargetId) await safeUpdateDoc(doc(db, "target_tim", baris.sumberTargetId), { kobDiabaikan: true });
    } catch (err) { alert("Gagal menghapus data KOB."); }
  };

  const clearGrade = async (reportId, field) => {
    if (!window.confirm(`Hapus nilai ${field === 'nilaiKetua' ? 'Ketua' : 'Pimpinan'} ini?`)) return;
    try {
      await safeUpdateDoc(doc(db, "reports", reportId), { [field]: 0, status: 'pending' });
      alert("Nilai berhasil dihapus.");
    } catch (err) { alert("Gagal membersihkan nilai."); }
  };

  // === BARU: FUNGSI KEMBALIKAN SELURUH CKP (BATCH UPDATE) ===
  const handleReturnAllReports = async () => {
    if (filterStaffName === 'Semua') return;
    if (!window.confirm(`Kembalikan SELURUH pekerjaan ${filterStaffName} bulan ini ke pegawai untuk diperbaiki? Status akan menjadi pending dan semua nilai akan direset.`)) return;
    
    try {
      const batch = writeBatch(db);
      let count = 0;
      currentFilteredReports.forEach((r) => {
        const ref = doc(db, "reports", r.id);
        batch.update(ref, { 
          status: 'pending', 
          nilaiKetua: 0, 
          nilaiPimpinan: 0 
        });
        count++;
      });
      
      if (count === 0) {
        alert("Tidak ada data untuk dikembalikan.");
        return;
      }
      
      await safeBatchCommit(batch);
      alert(`Berhasil mengembalikan ${count} pekerjaan ${filterStaffName}.`);
    } catch (err) {
      console.error(err);
      alert("Gagal mengembalikan pekerjaan.");
    }
  };

  const submitGrade = async (reportId, roleName) => {
    // Pengaman: penilaian Pimpinan adalah final. Ketua Tim tidak boleh lagi menilai
    // (yang akan menurunkan status) pekerjaan yang sudah berstatus 'selesai'.
    if (roleName === 'ketua' && user.role === 'ketua') {
      const targetReport = reports.find(r => r.id === reportId);
      if (targetReport?.status === 'selesai') {
        alert("Pekerjaan ini sudah dinilai final oleh Pimpinan dan tidak bisa dinilai ulang oleh Ketua Tim.");
        return;
      }
    }
    const repNilai = reports.find(r => r.id === reportId);
    const val = prompt(`Masukkan Nilai ${roleName === 'ketua' ? 'Ketua Tim' : 'Pimpinan'}:${belumAdaBukti(repNilai) ? '\n\nPerhatian: pekerjaan ini belum ada link bukti dukungnya.' : ''}`);
    if (val && !isNaN(val)) {
        const grade = parseFloat(val);
        const ref = doc(db, "reports", reportId);
        if (roleName === 'ketua') await safeUpdateDoc(ref, { nilaiKetua: grade, status: 'dinilai_ketua' });
        else if (roleName === 'pimpinan') await safeUpdateDoc(ref, { nilaiPimpinan: grade, status: 'selesai' });
    }
  };

  const handleUpdateLinkDrive = async (reportId) => {
    const link = tempLinks[reportId];
    if (!link) { alert("Masukkan link terlebih dahulu."); return; }
    try {
      await safeUpdateDoc(doc(db, "reports", reportId), { linkDrive: link });
      alert("Link bukti dukung berhasil diperbarui.");
    } catch (err) { alert("Gagal memperbarui link."); }
  };

  // === BARU: FUNGSI SIGNAL SELESAI ===
  const handleSignalSelesai = async () => {
    const belumBuktiKirim = reports.filter(r => r.userId === user.username && r.month === selectedMonth && r.year === selectedYear && r.status === 'pending' && belumAdaBukti(r)).length;
    if (!window.confirm(`Kirim CKP Anda untuk dinilai oleh Ketua Tim dan Pimpinan?${belumBuktiKirim > 0 ? `\n\nPerhatian: ${belumBuktiKirim} pekerjaan belum diisi link bukti dukung. CKP tetap bisa dikirim, tetapi sebaiknya lengkapi dulu (tombol "Isi bukti" pada pekerjaan).` : ''}`)) return;
    try {
      const batch = writeBatch(db);
      const myPendingReports = reports.filter(r => r.userId === user.username && r.month === selectedMonth && r.year === selectedYear && r.status === 'pending');
      
      if (myPendingReports.length === 0) {
        alert("Tidak ada entri pekerjaan baru yang perlu dikirim.");
        return;
      }

      myPendingReports.forEach(r => {
        batch.update(doc(db, "reports", r.id), { status: 'dikirim' });
      });
      await safeBatchCommit(batch);
      alert("CKP berhasil dikirim. Menunggu penilaian.");
    } catch (err) { alert("Gagal mengirim CKP."); }
  };

  const exportToExcel = async () => {
    // Tab Entri Pekerjaan selalu tentang laporan milik pengguna yang sedang login,
    // apapun perannya — tidak boleh bergantung pada dropdown "Data Saya" milik tab Penilaian Anggota.
    if (activeTab !== 'laporan' && filterStaffName === 'Semua' && user.role !== 'pegawai') { alert("Pilih satu nama pegawai terlebih dahulu untuk mencetak CKP."); return; }
    // Di dalam exportToExcel:
const targetStaff = activeTab === 'laporan' ? user : (user.role === 'pegawai' ? user : users.find(u => u.name === filterStaffName));

// 1. Ambil semua orang yang perannya 'pimpinan'
const daftarPimpinan = users.filter(u => u.role === 'pimpinan');

// 2. Buat teks pilihan untuk user
let pilihanTeks = "Pilih nama pimpinan:\n";
daftarPimpinan.forEach((p, i) => {
    pilihanTeks += `${i + 1}. ${p.name}\n`;
});

// 3. Minta user memilih angka (1, 2, dst)
const pilihan = prompt(pilihanTeks + "\nMasukkan angka sesuai urutan:");
const pimpinanTerpilih = daftarPimpinan[parseInt(pilihan) - 1];

// 4. Jika pilihan tidak valid, batalkan
if (!pimpinanTerpilih) {
    alert("Pilihan tidak valid, cetak dibatalkan.");
    return;
}
const pimpinan = pimpinanTerpilih;
    const monthNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    // Rekap Triwulan/Tahunan berlaku untuk tab Entri Pekerjaan, Penilaian Anggota & Bukti Dukung (mengikuti pilihan periode di header)
    const isRekapGabungan = ['laporan', 'penilaian', 'bukti_dukung'].includes(activeTab) && periodType !== 'monthly';
    const monthsIncluded = isRekapGabungan ? getMonthsForPeriod(periodType, selectedMonth) : [selectedMonth];
    const firstMonthIdx = monthsIncluded[0];
    const lastMonthIdx = monthsIncluded[monthsIncluded.length - 1];
    const lastDay = new Date(selectedYear, lastMonthIdx, 0).getDate();
    const periodeLabel = isRekapGabungan
      ? `1 ${monthNames[firstMonthIdx - 1]} - ${lastDay} ${monthNames[lastMonthIdx - 1]} ${selectedYear}`
      : `1 - ${lastDay} ${monthNames[selectedMonth - 1]} ${selectedYear}`;
    const periodeFileTag = isRekapGabungan
      ? getPeriodShortLabel(periodType).replace(/\s+/g, '')
      : monthNames[selectedMonth - 1];
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('CKP');
    sheet.mergeCells('A2:H2'); const titleCell = sheet.getCell('A2'); titleCell.value = `Capaian Kinerja Pegawai Tahun ${selectedYear}`; titleCell.font = { bold: true, size: 12 }; titleCell.alignment = { horizontal: 'center' };
    const setInfo = (row, label, value) => { sheet.getCell(`A${row}`).value = label; sheet.getCell(`B${row}`).value = `: ${value}`; sheet.getCell(`A${row}`).font = { bold: true }; };
    setInfo(4, 'Unit Kerja', 'BPS Kab. Seram Bagian Barat'); setInfo(5, 'Nama', targetStaff?.name || ''); setInfo(6, 'Jabatan', targetStaff?.jabatan || ''); setInfo(7, 'Periode', periodeLabel);
    sheet.mergeCells('A9:A10'); sheet.getCell('A9').value = 'No'; sheet.mergeCells('B9:B10'); sheet.getCell('B9').value = 'Uraian Kegiatan'; sheet.mergeCells('C9:C10'); sheet.getCell('C9').value = 'Satuan'; sheet.mergeCells('D9:F9'); sheet.getCell('D9').value = 'Kuantitas'; sheet.getCell('D10').value = 'Target'; sheet.getCell('E10').value = 'Realisasi'; sheet.getCell('F10').value = '%'; sheet.mergeCells('G9:G10'); sheet.getCell('G9').value = 'Tingkat Kualitas (%)'; sheet.mergeCells('H9:H10'); sheet.getCell('H9').value = 'Keterangan';
    const headerCells = ['A9','B9','C9','D9','G9','H9','D10','E10','F10']; headerCells.forEach(c => { const cell = sheet.getCell(c); cell.fill = { type: 'pattern', pattern:'solid', fgColor:{argb:'FFE0E0E0'} }; cell.font = { bold: true }; cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; cell.border = { top:{style:'thin'}, left:{style:'thin'}, bottom:{style:'thin'}, right:{style:'thin'} }; });
    sheet.getColumn(1).width = 8.2; sheet.getColumn(2).width = 60; sheet.getColumn(3).width = 15; sheet.getColumn(4).width = 7.07; sheet.getColumn(5).width = 7.07; sheet.getColumn(6).width = 7.07; sheet.getColumn(7).width = 10; sheet.getColumn(8).width = 45;
    let curRow = 11; let sumKuan = 0; let sumKual = 0; const dataCount = currentFilteredReports.length;
    currentFilteredReports.forEach((r, i) => {
        const row = sheet.getRow(curRow); const kP = (r.realisasi / r.target) * 100; const qP = r.nilaiPimpinan || 0;
        row.values = [i+1, r.title, r.satuan, r.target, r.realisasi, kP, qP, r.keterangan || '']; row.height = 35;
        row.eachCell({ includeEmpty: true }, (cell, colNum) => { cell.border = { top:{style:'thin'}, left:{style:'thin'}, bottom:{style:'thin'}, right:{style:'thin'} }; cell.alignment = { vertical: 'middle', wrapText: true, horizontal: (colNum === 2 || colNum === 8) ? 'left' : 'center' }; });
        sumKuan += Math.min(kP, 100); sumKual += qP; curRow++;
    });
    const avgKuan = dataCount > 0 ? sumKuan / dataCount : 0; const avgKual = dataCount > 0 ? sumKual / dataCount : 0;
    sheet.mergeCells(`A${curRow}:E${curRow}`); const avgLabel = sheet.getCell(`A${curRow}`); avgLabel.value = 'Rata-Rata'; avgLabel.font = { bold: true }; avgLabel.alignment = { horizontal: 'center', vertical: 'middle' };
    const cellF = sheet.getCell(`F${curRow}`); cellF.value = avgKuan; cellF.alignment = { horizontal: 'center', vertical: 'middle' };
    const cellG = sheet.getCell(`G${curRow}`); cellG.value = avgKual; cellG.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let i = 1; i <= 8; i++) { sheet.getRow(curRow).getCell(i).border = { top:{style:'thin'}, left:{style:'thin'}, bottom:{style:'thin'}, right:{style:'thin'} }; }
    curRow++;
    sheet.mergeCells(`A${curRow}:E${curRow}`); const ckpLabel = sheet.getCell(`A${curRow}`); ckpLabel.value = 'Capaian Kinerja Pegawai (CKP)'; ckpLabel.font = { bold: true }; ckpLabel.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.mergeCells(`F${curRow}:G${curRow}`); const cellFinal = sheet.getCell(`F${curRow}`); cellFinal.value = Math.round((avgKuan + avgKual) / 2); cellFinal.font = { bold: true }; cellFinal.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let i = 1; i <= 8; i++) { sheet.getRow(curRow).getCell(i).border = { top:{style:'thin'}, left:{style:'thin'}, bottom:{style:'thin'}, right:{style:'thin'} }; }
    curRow += 2; sheet.mergeCells(`F${curRow}:H${curRow}`); const tglCell = sheet.getCell(`F${curRow}`); tglCell.value = `Penilaian Kinerja : ${periodeLabel}`; tglCell.alignment = { horizontal: 'center' };
    curRow += 2; sheet.mergeCells(`F${curRow}:H${curRow}`); const pimpLabel = sheet.getCell(`F${curRow}`); pimpLabel.value = 'Pejabat Penilai,'; pimpLabel.alignment = { horizontal: 'center' };
    curRow += 4; sheet.mergeCells(`F${curRow}:H${curRow}`); const pimpNameCell = sheet.getCell(`F${curRow}`); pimpNameCell.value = pimpinan.name; pimpNameCell.font = { bold: true, underline: true }; pimpNameCell.alignment = { horizontal: 'center' };
    const buffer = await workbook.xlsx.writeBuffer(); saveAs(new Blob([buffer]), `CKP_${targetStaff?.name}_${periodeFileTag}_${selectedYear}.xlsx`);
  };

  const exportKOBToExcel = async () => {
    // 1. Pilih Pimpinan yang akan tercantum sebagai penanda tangan (sama seperti cetak CKP)
    const daftarPimpinan = users.filter(u => u.role === 'pimpinan');
    let pilihanTeks = "Pilih nama pimpinan:\n";
    daftarPimpinan.forEach((p, i) => { pilihanTeks += `${i + 1}. ${p.name}\n`; });
    const pilihan = prompt(pilihanTeks + "\nMasukkan angka sesuai urutan:");
    const pimpinanTerpilih = daftarPimpinan[parseInt(pilihan) - 1];
    if (!pimpinanTerpilih) { alert("Pilihan tidak valid, cetak dibatalkan."); return; }

    const monthNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    const lastDay = new Date(selectedYear, selectedMonth, 0).getDate();
    const periodeLabel = `1 - ${lastDay} ${monthNames[selectedMonth - 1]} ${selectedYear}`;

    // 2. Gabungkan entri KOB seluruh Ketua Tim aktif bulan ini jadi satu daftar
    const ketuaList = users.filter(u => u.role === 'ketua' && (u.status || 'aktif').toLowerCase() !== 'nonaktif');
    const combinedRows = [];
    ketuaList.forEach(ketua => {
      kobData
        .filter(k => k.userId === ketua.username && k.month === selectedMonth && k.year === selectedYear)
        .forEach(r => combinedRows.push({ ...r, ketuaName: ketua.name }));
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('KOB');
    sheet.mergeCells('A2:I2'); const titleCell = sheet.getCell('A2'); titleCell.value = `Kinerja Organisasi Bulanan Tahun ${selectedYear}`; titleCell.font = { bold: true, size: 12 }; titleCell.alignment = { horizontal: 'center' };
    const setInfo = (row, label, value) => { sheet.getCell(`A${row}`).value = label; sheet.getCell(`B${row}`).value = `: ${value}`; sheet.getCell(`A${row}`).font = { bold: true }; };
    setInfo(4, 'Unit Kerja', 'BPS Kab. Seram Bagian Barat'); setInfo(5, 'Nama', pimpinanTerpilih.name); setInfo(6, 'Jabatan', pimpinanTerpilih.jabatan || ''); setInfo(7, 'Periode', periodeLabel);

    sheet.mergeCells('A9:A10'); sheet.getCell('A9').value = 'No'; sheet.mergeCells('B9:B10'); sheet.getCell('B9').value = 'Ketua Tim'; sheet.mergeCells('C9:C10'); sheet.getCell('C9').value = 'IKU'; sheet.mergeCells('D9:D10'); sheet.getCell('D9').value = 'IKI'; sheet.mergeCells('E9:E10'); sheet.getCell('E9').value = 'Satuan'; sheet.mergeCells('F9:H9'); sheet.getCell('F9').value = 'Kuantitas'; sheet.getCell('F10').value = 'Target'; sheet.getCell('G10').value = 'Realisasi'; sheet.getCell('H10').value = '%'; sheet.mergeCells('I9:I10'); sheet.getCell('I9').value = 'Link Bukti Dukung';
    const headerCells = ['A9','B9','C9','D9','E9','F9','I9','F10','G10','H10']; headerCells.forEach(c => { const cell = sheet.getCell(c); cell.fill = { type: 'pattern', pattern:'solid', fgColor:{argb:'FFE0E0E0'} }; cell.font = { bold: true }; cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; cell.border = { top:{style:'thin'}, left:{style:'thin'}, bottom:{style:'thin'}, right:{style:'thin'} }; });
    sheet.getColumn(1).width = 6; sheet.getColumn(2).width = 22; sheet.getColumn(3).width = 30; sheet.getColumn(4).width = 30; sheet.getColumn(5).width = 12; sheet.getColumn(6).width = 9; sheet.getColumn(7).width = 9; sheet.getColumn(8).width = 8; sheet.getColumn(9).width = 32;

    let curRow = 11; let sumPct = 0; const dataCount = combinedRows.length;
    combinedRows.forEach((r, i) => {
        const row = sheet.getRow(curRow); const pct = r.target > 0 ? (r.realisasi / r.target) * 100 : 0;
        row.values = [i+1, r.ketuaName, r.iku, r.iki, r.satuan, r.target, r.realisasi, pct, r.linkBuktiDukung || '']; row.height = 35;
        row.eachCell({ includeEmpty: true }, (cell, colNum) => { cell.border = { top:{style:'thin'}, left:{style:'thin'}, bottom:{style:'thin'}, right:{style:'thin'} }; cell.alignment = { vertical: 'middle', wrapText: true, horizontal: [2,3,4,9].includes(colNum) ? 'left' : 'center' }; });
        sumPct += Math.min(pct, 100); curRow++;
    });
    const avgPct = dataCount > 0 ? sumPct / dataCount : 0;
    sheet.mergeCells(`A${curRow}:G${curRow}`); const avgLabel = sheet.getCell(`A${curRow}`); avgLabel.value = 'Rata-Rata Capaian'; avgLabel.font = { bold: true }; avgLabel.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.mergeCells(`H${curRow}:I${curRow}`); const cellH = sheet.getCell(`H${curRow}`); cellH.value = avgPct; cellH.font = { bold: true }; cellH.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let i = 1; i <= 9; i++) { sheet.getRow(curRow).getCell(i).border = { top:{style:'thin'}, left:{style:'thin'}, bottom:{style:'thin'}, right:{style:'thin'} }; }

    curRow += 3; sheet.mergeCells(`G${curRow}:I${curRow}`); const tglCell = sheet.getCell(`G${curRow}`); tglCell.value = `${periodeLabel}`; tglCell.alignment = { horizontal: 'center' };
    curRow += 2; sheet.mergeCells(`G${curRow}:I${curRow}`); const pimpLabel = sheet.getCell(`G${curRow}`); pimpLabel.value = 'Pimpinan,'; pimpLabel.alignment = { horizontal: 'center' };
    curRow += 4; sheet.mergeCells(`G${curRow}:I${curRow}`); const pimpNameCell = sheet.getCell(`G${curRow}`); pimpNameCell.value = pimpinanTerpilih.name; pimpNameCell.font = { bold: true, underline: true }; pimpNameCell.alignment = { horizontal: 'center' };

    const buffer = await workbook.xlsx.writeBuffer(); saveAs(new Blob([buffer]), `KOB_Gabungan_${monthNames[selectedMonth-1]}_${selectedYear}.xlsx`);
  };

  const exportKOBToPDF = () => {
    const daftarPimpinan = users.filter(u => u.role === 'pimpinan');
    let pilihanTeks = "Pilih nama pimpinan:\n";
    daftarPimpinan.forEach((p, i) => { pilihanTeks += `${i + 1}. ${p.name}\n`; });
    const pilihan = prompt(pilihanTeks + "\nMasukkan angka sesuai urutan:");
    const pimpinanTerpilih = daftarPimpinan[parseInt(pilihan) - 1];
    if (!pimpinanTerpilih) { alert("Pilihan tidak valid, cetak dibatalkan."); return; }

    const monthNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    const ketuaList = users.filter(u => u.role === 'ketua' && (u.status || 'aktif').toLowerCase() !== 'nonaktif');
    const combinedRows = [];
    ketuaList.forEach(ketua => {
      kobData
        .filter(k => k.userId === ketua.username && k.month === selectedMonth && k.year === selectedYear)
        .forEach(r => combinedRows.push({ ...r, ketuaName: ketua.name }));
    });

    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setFontSize(13); doc.setFont(undefined, 'bold');
    doc.text(`Kinerja Organisasi Bulanan Tahun ${selectedYear}`, 148.5, 15, { align: 'center' });
    doc.setFontSize(9); doc.setFont(undefined, 'normal');
    doc.text(`Unit Kerja: BPS Kab. Seram Bagian Barat`, 14, 24);
    doc.text(`Nama: ${pimpinanTerpilih.name}`, 14, 29);
    doc.text(`Jabatan: ${pimpinanTerpilih.jabatan || ''}`, 14, 34);
    doc.text(`Periode: ${monthNames[selectedMonth - 1]} ${selectedYear}`, 14, 39);

    const body = combinedRows.map((r, i) => [
      i + 1, r.ketuaName, r.iku, r.iki, r.satuan,
      r.target, r.realisasi,
      `${(r.target > 0 ? (r.realisasi / r.target) * 100 : 0).toFixed(0)}%`,
      r.linkBuktiDukung || '-'
    ]);
    autoTable(doc, {
      startY: 44,
      head: [['No', 'Ketua Tim', 'IKU', 'IKI', 'Satuan', 'Target', 'Realisasi', '%', 'Link Bukti Dukung']],
      body,
      styles: { fontSize: 8, cellPadding: 2, valign: 'middle' },
      headStyles: { fillColor: [30, 41, 59], halign: 'center' },
      columnStyles: { 0: { halign: 'center', cellWidth: 10 }, 5: { halign: 'center' }, 6: { halign: 'center' }, 7: { halign: 'center' } }
    });
    doc.save(`KOB_Gabungan_${monthNames[selectedMonth-1]}_${selectedYear}.pdf`);
  };

  const currentTW = useMemo(() => {
    if (selectedMonth <= 3) return "tw1";
    if (selectedMonth <= 6) return "tw2";
    if (selectedMonth <= 9) return "tw3";
    return "tw4";
  }, [selectedMonth]);

  const leaderboardData = useMemo(() => {
    const targetPeriod = ['admin', 'pimpinan'].includes(user?.role) ? currentTW : (voteWindow.period || currentTW);
    const targetYear = selectedYear;

    // SINKRONISASI PEGAWAI: Jika melihat TW aktif hanya yang status aktif, jika histori TW lalu, yang nonaktif tetap muncul
    const staff = users.filter(u => {
      if (targetPeriod === currentTW) {
        return !['admin', 'pimpinan'].includes(u.role) && u.status !== 'nonaktif';
      }
      return !['admin', 'pimpinan'].includes(u.role); // Munculkan semua pegawai untuk histori masa lalu
    });

    let monthsToInclude = targetPeriod === 'tw1' ? [1, 2, 3] : targetPeriod === 'tw2' ? [4, 5, 6] : targetPeriod === 'tw3' ? [7, 8, 9] : [10, 11, 12];
    
    // Filter data BAKIRA 3 bulan untuk periode yang sedang dihitung
    // Catatan: ambil bulan/tahun langsung dari string "YYYY-MM-DD" (bukan lewat new Date(...))
    // supaya tidak berpotensi bergeser akibat konversi zona waktu/UTC.
    const bakira3Bulan = bakiraRecords.filter(b => {
        const [yStr, mStr] = String(b.date).split('-');
        const month = parseInt(mStr, 10);
        const year = parseInt(yStr, 10);
        return year === targetYear && monthsToInclude.includes(month);
    });

    const results = staff.map(s => {
      // 1. CKP (50% dari total nilai)
      const sReports = reports.filter(r => r.userId === s.username && r.year === targetYear && monthsToInclude.includes(r.month));
      const avgCKP = sReports.length > 0 ? (sReports.reduce((acc, curr) => acc + (Number(curr.nilaiPimpinan) || 0), 0) / sReports.length) : 0;
      
      // 2. KJK (30% dari total nilai)
      const sKJKs = kjkData.filter(k => isKJKForStaff(k, s) && k.year === targetYear && monthsToInclude.includes(k.month));
      const totalKJKMins = sKJKs.reduce((acc, curr) => acc + timeToMinutes(curr.kjkValue), 0);
      const kjkScore = Math.max(0, 100 - ((totalKJKMins / 60) * 5));
      
      // 3. BAKIRA (10% dari total nilai)
      const nilaiBakira = hitungRerataRiil(s.username, bakira3Bulan);
      
      // 4. Peer Review (10% dari total nilai)
      const sVotes = nilai360.filter(v => v.targetUserId === s.username && v.period === targetPeriod && v.year === targetYear);
      const avgVote = sVotes.length > 0 ? (sVotes.reduce((acc, curr) => acc + (curr.kinerja + curr.perilaku + curr.inovasi) / 3, 0) / sVotes.length) * 10 : 0;
      
      // Rumus Akhir: 50% CKP, 30% KJK, 10% BAKIRA, 10% VOTE
      const finalScore = ((avgCKP * 0.5) + (kjkScore * 0.3) + (nilaiBakira * 0.1) + (avgVote * 0.1)).toFixed(2);
      
      return { ...s, finalScore, avgCKP, kjkScore, nilaiBakira, avgVote, totalVotesReceived: sVotes.length };
    });

    return results.sort((a, b) => b.finalScore - a.finalScore);
  }, [users, reports, kjkData, nilai360, voteWindow, currentTW, selectedYear, bakiraRecords, user?.role]); // Menambahkan user.role agar lulus sensor ESLint saat deploy

  // Data Monitoring Partisipasi Pegawai Prima: hanya pegawai aktif, jumlah rekan juga dihitung dari yang aktif saja
  const primaMonitoringData = useMemo(() => {
    const activePeople = users.filter(u => !['admin', 'pimpinan'].includes(u.role) && (u.status || 'aktif').toLowerCase() !== 'nonaktif');
    const totalRekan = Math.max(activePeople.length - 1, 0);
    const rows = activePeople.map(staff => {
      const votesDone = nilai360.filter(v => v.reviewerId === staff.username && v.period === currentTW && v.year === selectedYear).length;
      const isComplete = totalRekan === 0 || votesDone >= totalRekan;
      return { staff, votesDone, totalRekan, isComplete };
    });
    // Belum lengkap ditampilkan lebih dulu supaya mudah dipantau, lalu urut nama
    rows.sort((a, b) => (a.isComplete === b.isComplete ? a.staff.name.localeCompare(b.staff.name) : a.isComplete ? 1 : -1));
    return rows;
  }, [users, nilai360, currentTW, selectedYear]);

  // Monitoring progres pengisian KOB tiap Ketua Tim: dibandingkan jumlah IKU yang ditugaskan
  // dengan jumlah IKU yang sudah punya minimal 1 baris IKI bulan ini.
  const kobMonitoringData = useMemo(() => {
    const monthKOB = kobData.filter(k => k.month === selectedMonth && k.year === selectedYear);
    const ketuaList = users.filter(u => u.role === 'ketua' && (u.status || 'aktif').toLowerCase() !== 'nonaktif');
    const rows = ketuaList.map(staff => {
      const assigned = ikuKetuaPada(staff, selectedMonth, selectedYear); // 2027: IKU tim; s.d. 2026: IKU lama
      const myKOB = monthKOB.filter(k => k.userId === staff.username);
      const filledIKU = new Set(myKOB.map(k => k.iku));
      const totalIKU = assigned.length;
      const filledCount = assigned.filter(iku => filledIKU.has(iku)).length;
      const isComplete = totalIKU > 0 && filledCount >= totalIKU;
      return { staff, totalIKU, filledCount, isComplete };
    });
    rows.sort((a, b) => (a.isComplete === b.isComplete ? a.staff.name.localeCompare(b.staff.name) : a.isComplete ? 1 : -1));
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kobData, users, selectedMonth, selectedYear, timKerja]);

  // Riwayat semua juara Pegawai Prima yang SUDAH dipublikasikan, lintas triwulan & tahun (tidak terikat Bulan/Tahun yang sedang dipilih)
  const publishedWinnersHistory = useMemo(() => {
    const periodOrder = { tw1: 1, tw2: 2, tw3: 3, tw4: 4 };
    return winners
      .filter(w => publishStatus[`${w.year}_${w.period}`]?.isPublished)
      .sort((a, b) => (b.year - a.year) || ((periodOrder[b.period] || 0) - (periodOrder[a.period] || 0)));
  }, [winners, publishStatus]);

  const exportKertasKerjaPrima = async () => {
  const period = currentTW.toUpperCase();
  const year = selectedYear;

  const daftarPimpinan = users.filter(u => u.role === 'pimpinan');
  let pilihanTeks = "Pilih nama pimpinan untuk Kertas Kerja Prima:\n";
  daftarPimpinan.forEach((p, i) => {
    pilihanTeks += `${i + 1}. ${p.name}\n`;
  });

  const pilihan = prompt(pilihanTeks + "\nMasukkan angka sesuai urutan:");
  const pimpinanTerpilih = daftarPimpinan[parseInt(pilihan) - 1];

  if (!pimpinanTerpilih) {
    alert("Pilihan tidak valid, cetak dibatalkan.");
    return;
  }
  const pimpinan = pimpinanTerpilih;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Kertas Kerja Prima');

  // Header Judul
  sheet.mergeCells('A2:H2');
  const titleCell = sheet.getCell('A2');
  titleCell.value = `KERTAS KERJA PENILAIAN PEGAWAI PRIMA PERIODE ${period}`;
  titleCell.font = { bold: true, size: 12 };
  titleCell.alignment = { horizontal: 'center' };

  sheet.mergeCells('A3:H3');
  const subTitle = sheet.getCell('A3');
  subTitle.value = `BPS KABUPATEN SERAM BAGIAN BARAT TAHUN ${year}`;
  subTitle.font = { bold: true, size: 11 };
  subTitle.alignment = { horizontal: 'center' };

  // Header Tabel
  const headerRow = ['No', 'Nama Pegawai', 'Rata-Rata CKP (50%)', 'Skor KJK (30%)', 'BAKIRA (10%)', 'Nilai 360 (10%)', 'Total Skor', 'Peringkat', 'Keterangan'];
  sheet.getRow(6).values = headerRow;

  sheet.getRow(6).eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };
    cell.font = { bold: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  });

  // Isi Data
  leaderboardData.forEach((staff, idx) => {
    const row = sheet.getRow(7 + idx);
    const ckpPortion = (staff.avgCKP * 0.5).toFixed(2);
    const kjkPortion = (staff.kjkScore * 0.3).toFixed(2);
    const bakiraPortion = (staff.nilaiBakira * 0.1).toFixed(2);
    const votePortion = (staff.avgVote * 0.1).toFixed(2);

    row.values = [
      idx + 1,
      staff.name,
      `${staff.avgCKP.toFixed(2)} (${ckpPortion})`,
      `${staff.kjkScore.toFixed(2)} (${kjkPortion})`,
      `${staff.nilaiBakira.toFixed(2)} (${bakiraPortion})`,
      `${staff.avgVote.toFixed(2)} (${votePortion})`,
      staff.finalScore,
      idx + 1,
      idx === 0 ? 'KANDIDAT TERBAIK' : ''
    ];

    row.eachCell((cell) => {
      cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: 'thin' };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    sheet.getCell(`B${7 + idx}`).alignment = { horizontal: 'left', vertical: 'middle' };
  });

  // Kolom Width
  sheet.getColumn(1).width = 5; sheet.getColumn(2).width = 30; sheet.getColumn(3).width = 20;
  sheet.getColumn(4).width = 20; sheet.getColumn(5).width = 20; sheet.getColumn(6).width = 15;
  sheet.getColumn(7).width = 15; sheet.getColumn(8).width = 25;

  // --- BAGIAN TANDA TANGAN ---
  let signRow = 7 + leaderboardData.length + 3;
  const hariIni = new Date().toLocaleDateString('id-ID', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });

  sheet.getCell(`F${signRow}`).value = `Piru, ${hariIni}`;
  sheet.getCell(`F${signRow}`).alignment = { horizontal: 'center' };
  sheet.getCell(`F${signRow + 1}`).value = "Mengetahui,";
  sheet.getCell(`F${signRow + 1}`).alignment = { horizontal: 'center' };
  sheet.getCell(`F${signRow + 2}`).value = "Kepala BPS Kab. Seram Bagian Barat,";
  sheet.getCell(`F${signRow + 2}`).alignment = { horizontal: 'center' };
  sheet.getCell(`F${signRow + 5}`).value = pimpinan.name;
  sheet.getCell(`F${signRow + 5}`).font = { bold: true, underline: true };
  sheet.getCell(`F${signRow + 5}`).alignment = { horizontal: 'center' };
  // --- AKHIR TANDA TANGAN ---

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer]), `Kertas_Kerja_Prima_${period}_${year}.xlsx`);
}; // <--- KURUNG KURAWAL PENUTUP INI SANGAT PENTING
  
    
const exportPresensiToPDF = () => {
  const doc = new jsPDF('p', 'mm', 'a4');

  const formattedDate = formatDateLongID(selectedDate);

  // 1. Judul Utama
  doc.setFontSize(16);
  doc.text("DAFTAR HADIR", 105, 15, { align: 'center' });

  // 2. Info Detail (Hari/Tanggal, Waktu, Tempat, Agenda)
  // Kita gunakan x = 45 sebagai posisi titik dua agar sejajar
  const labelX = 14;
  const colonX = 40; 
  const valueX = 43;

  doc.setFontSize(10);
  doc.text("Hari / Tanggal", labelX, 30); doc.text(":", colonX, 30); doc.text(formattedDate, valueX, 30);
  doc.text("Waktu", labelX, 35);           doc.text(":", colonX, 35);
  doc.text("Tempat", labelX, 40);          doc.text(":", colonX, 40);
  doc.text("Agenda", labelX, 45);          doc.text(":", colonX, 45);
  doc.text("Link Dokumen", labelX, 50);    doc.text(":", colonX, 50); doc.text(bakiraLinkDoc || '-', valueX, 50);

  // 3. Filter Data (Hanya yang HADIR saja)
  const tableData = users
    .filter(u => u.role !== 'admin' && u.name !== 'Corneles Bulohlabna, SST, M.Si.' && (u.status || 'aktif').toLowerCase() !== 'nonaktif')
    .sort((a, b) => (b.role === 'pimpinan') - (a.role === 'pimpinan'))
    .filter(u => ['hadir', 'terlambat'].includes(bakiraDailyLog[u.username] || 'hadir')) // Hanya yang hadir (Terlambat tetap dianggap hadir)
    .map((u, idx) => [idx + 1, u.name, u.jabatan || '-', 'Hadir']);

  // 4. Membuat Tabel (autoTable)
  autoTable(doc, {
    startY: 60,
    head: [['No', 'Nama Pegawai', 'Jabatan', 'Status']],
    body: tableData,
    theme: 'grid',
    headStyles: { fillColor: [200, 200, 200], textColor: [0, 0, 0], halign: 'center' },
    columnStyles: { 
      0: { halign: 'center', cellWidth: 10 },
      2: { cellWidth: 40 },
      3: { halign: 'center' }
    }
  });

  // 5. Tanda Tangan
  // 5. Tanda Tangan (PDF)
  const finalY = doc.lastAutoTable.finalY || 100;
  const signX = 150; // Posisi horizontal (tengah kanan)

  doc.text('Mengetahui,', signX, finalY + 10, { align: 'center' });
  doc.text('Kepala BPS Kab. Seram Bagian Barat,', signX, finalY + 15, { align: 'center' });
  
  // Memberi jarak untuk tanda tangan (di sini tempatnya)
  doc.text('Herthy Diana Soumokil, SST', signX, finalY + 35, { align: 'center' });
  doc.line(130, finalY + 36, 170, finalY + 36); // Garis bawah nama
  doc.save(`Daftar_Hadir_${selectedDate}.pdf`);
};
  
  const exportPresensiToExcel = async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Daftar Hadir');

  // 1. Judul Utama (Center)
  sheet.mergeCells('A1:D1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'DAFTAR HADIR';
  titleCell.font = { bold: true, size: 14 };
  titleCell.alignment = { horizontal: 'center' };

  // 2. Info Detail
  sheet.getCell('A3').value = 'Hari / Tanggal'; sheet.getCell('B3').value = `: ${formatDateLongID(selectedDate)}`;
  sheet.getCell('A4').value = 'Waktu'; sheet.getCell('B4').value = ': ';
  sheet.getCell('A5').value = 'Tempat'; sheet.getCell('B5').value = ': ';
  sheet.getCell('A6').value = 'Agenda'; sheet.getCell('B6').value = ': ';
  
  // Link Dokumentasi
  sheet.getCell('A7').value = 'Link Dokumentasi';
  sheet.mergeCells('B7:D7'); 
  const linkCell = sheet.getCell('B7');
  linkCell.value = bakiraLinkDoc || '-'; 
  linkCell.font = { color: { argb: 'FF0000FF' }, underline: true };
  
  // 3. Header Tabel
  sheet.getRow(8).values = ['No', 'Nama Pegawai', 'Jabatan', 'Status'];
  sheet.getRow(8).eachCell(cell => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };
    cell.font = { bold: true };
    cell.alignment = { horizontal: 'center' };
    cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  });

  // 4. Isi Data (DIFILTER: Hanya yang 'hadir')
  let rowNum = 9;
  let counter = 1;
  
  users
    .filter(u => u.role !== 'admin' && u.name !== 'Corneles Bulohlabna, SST, M.Si.' && (u.status || 'aktif').toLowerCase() !== 'nonaktif')
    .sort((a, b) => (b.role === 'pimpinan') - (a.role === 'pimpinan'))
    .forEach((u) => {
      // AMBIL STATUS (default 'hadir' jika tidak ada pilihan)
      const status = bakiraDailyLog[u.username] || 'hadir';
      
      // HANYA PROSES JIKA STATUS 'hadir'
      if (status === 'hadir' || status === 'terlambat') { // Terlambat tetap dianggap hadir
        const row = sheet.getRow(rowNum);
        row.values = [counter, u.name, u.jabatan || '-', 'Hadir'];
        
        row.getCell(1).alignment = { horizontal: 'center' };
        row.getCell(4).alignment = { horizontal: 'center' };
        
        row.eachCell(cell => { 
          cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } }; 
        });
        
        rowNum++;
        counter++;
      }
    });
  
  // 5. Tanda Tangan (Posisi dinamis di bawah data terakhir)
  const signRow = rowNum + 3;
  sheet.mergeCells(`C${signRow}:D${signRow}`);
  sheet.getCell(`C${signRow}`).value = 'Mengetahui,';
  sheet.getCell(`C${signRow}`).alignment = { horizontal: 'center' };

  // 2. Baris Jabatan (Baru)
  sheet.mergeCells(`C${signRow + 1}:D${signRow + 1}`);
  sheet.getCell(`C${signRow + 1}`).value = 'Kepala BPS Kab. Seram Bagian Barat,';
  sheet.getCell(`C${signRow + 1}`).alignment = { horizontal: 'center' };

  // 3. Spasi untuk Tanda Tangan (Baris kosong)
  
  // 4. Nama Pejabat (Baris ke-signRow + 4 agar pas untuk tanda tangan)
  sheet.mergeCells(`C${signRow + 4}:D${signRow + 4}`);
  sheet.getCell(`C${signRow + 4}`).value = 'Herthy Diana Soumokil, SST';
  sheet.getCell(`C${signRow + 4}`).font = { bold: true, underline: true };
  sheet.getCell(`C${signRow + 4}`).alignment = { horizontal: 'center' };

  // Atur Lebar Kolom
  sheet.getColumn(1).width = 15;
  sheet.getColumn(2).width = 30;
  sheet.getColumn(3).width = 25;
  sheet.getColumn(4).width = 15;
  
  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer]), `Daftar_Hadir_${selectedDate}.xlsx`);
};

// FITUR BARU: CETAK REKAP KJK 12 BULAN
const exportRekapKJKTahunan = async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Rekap KJK Tahunan');
  const monthNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

  // 1. Judul Utama
  sheet.mergeCells('A1:O1'); // Menggabungkan kolom A sampai O
  const titleCell = sheet.getCell('A1');
  titleCell.value = `REKAPITULASI KEKURANGAN JAM KERJA (KJK) TAHUN ${selectedYear}`;
  titleCell.font = { bold: true, size: 14 };
  titleCell.alignment = { horizontal: 'center' };

  // 2. Header Tabel (No | Nama | Jan...Des | Total)
  const headers = ['No', 'Nama Pegawai', ...monthNames, 'Total Kumulatif'];
  const headerRow = sheet.getRow(3);
  headerRow.values = headers;

  headerRow.eachCell(cell => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };
    cell.font = { bold: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  });

  // 3. Ambil Data Pegawai Aktif
  const daftarPegawai = users.filter(u => !['admin', 'pimpinan'].includes(u.role) && u.status !== 'nonaktif');

  daftarPegawai.forEach((p, idx) => {
    const rowData = [idx + 1, p.name];
    let totalMins = 0;

    // Loop 12 Bulan
    for (let m = 1; m <= 12; m++) {
      const foundKJK = kjkData.find(k => isKJKForStaff(k, p) && k.month === m && k.year === selectedYear);
      if (foundKJK) {
        rowData.push(foundKJK.kjkValue);
        totalMins += timeToMinutes(foundKJK.kjkValue);
      } else {
        rowData.push("00:00");
      }
    }

    // Tambahkan Total di ujung kanan
    rowData.push(minutesToTimeStr(totalMins));

    const row = sheet.getRow(4 + idx);
    row.values = rowData;
    
    row.eachCell((cell, colNumber) => {
      cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      cell.alignment = { 
        vertical: 'middle', 
        horizontal: colNumber === 2 ? 'left' : 'center' 
      };
      
      // Warnai MERAH jika ada KJK agar menonjol
      if (colNumber > 2 && cell.value !== "00:00") {
        cell.font = { color: { argb: 'FFFF0000' }, bold: true };
      }
    });
  });

  // Atur Lebar Kolom
  sheet.getColumn(1).width = 5; // No
  sheet.getColumn(2).width = 35; // Nama
  for (let i = 3; i <= 14; i++) { sheet.getColumn(i).width = 12; } // Jan - Des
  sheet.getColumn(15).width = 20; // Total

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer]), `Rekap_KJK_Tahunan_${selectedYear}.xlsx`);
};
  
  const handleSetWinner = async (staff) => {
    const period = currentTW;
    const year = selectedYear;
    if (!window.confirm(`Tetapkan ${staff.name} sebagai pemenang periode ${period.toUpperCase()} ${year}?`)) return;
    try {
      const winnerRef = doc(db, "winners", `${year}_${period}`);
      await safeSetDoc(winnerRef, {
        ...staff,
        period,
        year,
        updatedAt: serverTimestamp()
      }, { merge: true });
      alert("Pemenang berhasil ditetapkan!");
    } catch (err) { alert("Gagal menetapkan pemenang."); }
  };

  const handlePublish = async () => {
    const period = currentTW;
    const year = selectedYear;
    if (!window.confirm(`Publish pengumuman pemenang untuk periode ${period.toUpperCase()} ${year}?`)) return;
    try {
        await safeSetDoc(doc(db, "publish_status", `${year}_${period}`), {
            isPublished: true,
            publishedAt: serverTimestamp()
        });
        alert("Pengumuman berhasil dipublikasikan secara global.");
    } catch (err) { alert("Gagal mempublikasikan."); }
  };

  const handleUnpublish = async () => {
    const period = currentTW;
    const year = selectedYear;
    if (!window.confirm(`Batalkan publikasi pengumuman periode ${period.toUpperCase()} ${year}? Pengumuman tidak akan terlihat lagi oleh pegawai.`)) return;
    try {
        await safeDeleteDoc(doc(db, "publish_status", `${year}_${period}`));
        alert("Publikasi berhasil dibatalkan.");
    } catch (err) { 
        console.error(err);
        alert("Gagal membatalkan publikasi."); 
    }
  };

  const handleResetVotes = async (targetUserId = null, reviewerId = null) => {
  const period = currentTW;
  const year = selectedYear;
  
  // Tentukan pesan konfirmasi berdasarkan tombol mana yang diklik
  let msg = "Reset SEMUA data voting periode ini?";
  if (targetUserId) msg = "Reset semua nilai yang DITERIMA pegawai ini?";
  if (reviewerId) msg = `Reset semua nilai yang TELAH DIKIRIM oleh ${reviewerId}?`;

  if (!window.confirm(msg)) return;
  
  try {
    const batch = writeBatch(db);
    let votesToDelete = nilai360.filter(v => v.period === period && v.year === year);

    // Jika yang diklik adalah reset per orang (si penerima nilai)
    if (targetUserId) {
      votesToDelete = votesToDelete.filter(v => v.targetUserId === targetUserId);
    } 
    // Jika yang diklik adalah reset hasil input (si penilai) -> Fitur Baru Anda
    else if (reviewerId) {
      votesToDelete = votesToDelete.filter(v => v.reviewerId === reviewerId);
    }

    if (votesToDelete.length === 0) {
      alert("Tidak ada data untuk dihapus.");
      return;
    }

    votesToDelete.forEach(v => {
      batch.delete(doc(db, "peer_reviews", v.id));
    });

    await safeBatchCommit(batch);
    alert("Data voting berhasil dikembalikan/direset.");
  } catch (err) { 
    console.error(err);
    alert("Gagal mereset data."); 
  }
};

  const handleSubmitNilai360 = async (e) => {
    e.preventDefault();
    try {
      const docId = `${voteWindow.evalYear}_${voteWindow.period}_from_${user.username}_to_${selectedStaffForVote.username}`;
      await safeSetDoc(doc(db, "peer_reviews", docId), {
        reviewerId: user.username,
        targetUserId: selectedStaffForVote.username,
        targetName: selectedStaffForVote.name,
        year: voteWindow.evalYear,
        period: voteWindow.period,
        ...voteData,
        submittedAt: serverTimestamp()
      });
      setshowPenilaianModal(false);
      alert("Voting berhasil dikirim!");
    } catch (err) { alert("Gagal mengirim voting."); }
  };

  // ID pegawai (username login) bersifat tetap meski nama pegawai diubah admin di kemudian hari.
  // Semua pencocokan DATA (laporan, agenda) harus pakai ID ini, bukan nama -- supaya riwayat
  // pekerjaan pegawai tetap terhubung walau namanya berubah. filterStaffName tetap dipakai untuk teks tampilan saja.
  // Peta ID pegawai -> nama TERKINI, dipakai supaya nama yang ditampilkan pada laporan lama
  // selalu ikut nama terbaru walau pegawai sudah diganti namanya oleh admin.
  const currentNameById = useMemo(() => {
    const map = {};
    users.forEach(u => { map[u.username] = u.name; });
    return map;
  }, [users]);

  const filterStaffId = useMemo(() => {
    if (filterStaffName === 'Semua') return null;
    return users.find(u => u.name === filterStaffName)?.username || null;
  }, [filterStaffName, users]);

  // Data KOB bulan/tahun terpilih -- untuk role Ketua Tim: milik sendiri saja.
  // Untuk role admin/pimpinan: mengikuti filter nama pegawai (filterStaffId) yang dipilih di header,
  // "Semua" berarti gabungan semua Ketua Tim (dipakai untuk panel monitoring).
  const currentFilteredKOB = useMemo(() => {
    let res = kobData.filter(k => k.month === selectedMonth && k.year === selectedYear);
    if (user?.role === 'ketua') {
      res = res.filter(k => k.userId === user.username);
    } else if (filterStaffName !== 'Semua') {
      res = res.filter(k => k.userId === filterStaffId);
    }
    return res;
  }, [kobData, user, selectedMonth, selectedYear, filterStaffName, filterStaffId]);

  const currentFilteredReports = useMemo(() => {
    // Tab Entri Pekerjaan & Penilaian Anggota: hormati pilihan periode (Bulanan/Triwulan/Tahunan) di header,
    // supaya bisa merekap beberapa bulan sekaligus. Tab lain tetap 1 bulan seperti semula.
    const isRekapTab = ['laporan', 'penilaian', 'bukti_dukung'].includes(activeTab);
    const monthsToInclude = isRekapTab ? getMonthsForPeriod(periodType, selectedMonth) : [selectedMonth];
    let res = reports.filter(r => monthsToInclude.includes(r.month) && r.year === selectedYear);
    if (activeTab === 'laporan') {
      res = res.filter(r => r.userId === user.username);
    }
    if (activeTab === 'bukti_dukung') {
       if (user.role === 'pegawai') {
          res = res.filter(r => r.userId === user.username);
       } else {
          if (filterStaffName === 'Semua') {
             res = res.filter(r => r.userId === user.username);
          } else {
             res = res.filter(r => r.userId === filterStaffId);
          }
       }
    }
    if (activeTab === 'penilaian' && filterStaffName !== 'Semua') { 
      res = res.filter(r => r.userId === filterStaffId); 
    }
    if (isRekapTab) {
      res = [...res].sort((a, b) => a.month - b.month);
    }
    return res;
  }, [reports, user, selectedMonth, selectedYear, filterStaffName, filterStaffId, activeTab, periodType]);

  const dashboardStats = useMemo(() => {
    const monthsToInclude = getMonthsForPeriod(periodType, selectedMonth);

    const periodReports = reports.filter(r => monthsToInclude.includes(r.month) && r.year === selectedYear);
    const currentKJK = kjkData.filter(k => monthsToInclude.includes(k.month) && k.year === selectedYear);

    const staffSummary = users.filter(u => u.role !== 'admin' && u.role !== 'pimpinan' && u.status !== 'nonaktif').map(s => {
      const sReports = periodReports.filter(r => r.userId === s.username);
      const total = sReports.length; 
      const selesai = sReports.filter(r => r.status === 'selesai').length; 
      const progress = sReports.filter(r => r.status === 'dinilai_ketua').length;
      const dikirim = sReports.filter(r => r.status === 'dikirim').length;
      
      let statusText = total === 0 ? "Belum Lapor" : (selesai === total ? "Selesai" : (dikirim > 0 || progress > 0 || selesai > 0 ? "Menunggu Penilaian" : "Belum Dikirim"));

      // Nilai kartu pegawai = murni nilai akhir dari Pimpinan (bukan dicampur/dibagi dengan capaian target).
      // - Periode 1 bulan: rata-rata nilai Pimpinan dari pekerjaan bulan itu yang SUDAH dinilai (status 'selesai').
      // - Periode Triwulan/Tahunan: rata-rata dari bulan-bulan yang SUDAH SELESAI dinilai saja (bulan yang belum
      //   tuntas dinilai tidak ikut menarik turun nilai kumulatifnya).
      let score;
      if (monthsToInclude.length > 1) {
        const byMonth = {};
        sReports.forEach(r => { (byMonth[r.month] = byMonth[r.month] || []).push(r); });
        const completedMonthAverages = Object.values(byMonth)
          .filter(mr => mr.length > 0 && mr.every(r => r.status === 'selesai'))
          .map(mr => mr.reduce((a, c) => a + (Number(c.nilaiPimpinan) || 0), 0) / mr.length);
        score = completedMonthAverages.length > 0 ? (completedMonthAverages.reduce((a, b) => a + b, 0) / completedMonthAverages.length) : 0;
      } else {
        const gradedReports = sReports.filter(r => r.status === 'selesai');
        score = gradedReports.length > 0 ? (gradedReports.reduce((a, c) => a + (Number(c.nilaiPimpinan) || 0), 0) / gradedReports.length) : 0;
      }
      
      const userKJKs = currentKJK.filter(k => isKJKForStaff(k, s));
      const totalMins = userKJKs.reduce((acc, curr) => acc + timeToMinutes(curr.kjkValue), 0);

      // === MODIFIKASI: Progress Bar Khusus Penilaian Ketua Tim ===
      const penilaianKetuaSelesai = sReports.filter(r => r.nilaiKetua > 0).length;
      const progressPercent = total > 0 ? (penilaianKetuaSelesai / total) * 100 : 0;
      
      // === BARU: Status Final Pimpinan ===
      const pimpinanSelesai = total > 0 && sReports.every(r => r.nilaiPimpinan > 0);

      return { 
        name: s.name, 
        total, 
        nilaiAkhir: score.toFixed(2), 
        status: statusText, 
        photoURL: s.photoURL,
        kjkValue: minutesToTimeStr(totalMins),
        kjkMins: totalMins,
        progressPercent: progressPercent.toFixed(0),
        pimpinanSelesai
      };
    });

    const sortedSummary = staffSummary.sort((a, b) => {
      if (Number(b.nilaiAkhir) !== Number(a.nilaiAkhir)) {
        return Number(b.nilaiAkhir) - Number(a.nilaiAkhir);
      }
      return a.kjkMins - b.kjkMins;
    });

    // Kartu "Bulan Ini" milik pegawai HARUS selalu murni bulan yang dipilih (selectedMonth),
    // TIDAK boleh ikut berubah kalau periodType diganti ke Triwulan/Tahunan di tempat lain --
    // supaya label "Bulan Ini" selalu sesuai dengan datanya. Karena itu di sini sengaja dihitung
    // dari data mentah (reports/kjkData) langsung, bukan dari periodReports/currentKJK yang
    // mengikuti periodType.
    const myMonthReports = reports.filter(r => r.month === selectedMonth && r.year === selectedYear && r.userId === user?.username);
    const myTotal = myMonthReports.length; 
    const mySelesai = myMonthReports.filter(r => r.status === 'selesai').length;
    const myDikirim = myMonthReports.filter(r => r.status === 'dikirim' || r.status === 'dinilai_ketua' || r.status === 'selesai').length;

    const myMonthKJKs = kjkData.filter(k => k.month === selectedMonth && k.year === selectedYear && isKJKForStaff(k, user));
    const myTotalMins = myMonthKJKs.reduce((acc, curr) => acc + timeToMinutes(curr.kjkValue), 0);
    const myKJK = minutesToTimeStr(myTotalMins);

    // Nilai kartu "Bulan Ini" = murni rata-rata nilai akhir dari Pimpinan untuk pekerjaan bulan ini yang sudah selesai dinilai.
    const myGradedReports = myMonthReports.filter(r => r.status === 'selesai');
    const myNilaiAkhir = (myGradedReports.length > 0 ? (myGradedReports.reduce((a, c) => a + (Number(c.nilaiPimpinan) || 0), 0) / myGradedReports.length) : 0).toFixed(2);

    const yReports = reports.filter(r => r.year === selectedYear && r.userId === user?.username);
    const yKJKs = kjkData.filter(k => k.year === selectedYear && isKJKForStaff(k, user));
    const yTotalKJKMins = yKJKs.reduce((a,c) => a + timeToMinutes(c.kjkValue), 0);
    // Kartu kumulatif setahun: rata-rata nilai Pimpinan dari BULAN yang sudah selesai dinilai saja
    // (bulan yang belum tuntas dinilai tidak ikut menarik turun nilai kumulatifnya).
    const yByMonth = {};
    yReports.forEach(r => { (yByMonth[r.month] = yByMonth[r.month] || []).push(r); });
    const yCompletedMonthAverages = Object.values(yByMonth)
      .filter(mr => mr.length > 0 && mr.every(r => r.status === 'selesai'))
      .map(mr => mr.reduce((a, c) => a + (Number(c.nilaiPimpinan) || 0), 0) / mr.length);

    return { 
      myTotal, 
      myNilaiAkhir, 
      isFinal: (myTotal > 0 && mySelesai === myTotal), 
      myYearly: (yCompletedMonthAverages.length > 0 ? (yCompletedMonthAverages.reduce((a, b) => a + b, 0) / yCompletedMonthAverages.length) : 0).toFixed(2), 
      myYearlyKJK: minutesToTimeStr(yTotalKJKMins),
      staffSummary: sortedSummary, 
      myStatus: myTotal === 0 ? "Belum Ada Laporan" : (mySelesai === myTotal ? "Selesai" : (myDikirim === myTotal ? "Menunggu Penilaian" : "Belum Dikirim")),
      myKJK,
      isAnyPending: myMonthReports.some(r => r.status === 'pending')
    };
  }, [reports, users, user, selectedMonth, selectedYear, kjkData, periodType]);

  // Riwayat nilai CKP & KJK per bulan (Jan-Des) untuk pengguna yang sedang login.
  // Selalu 1 tahun penuh, tidak terpengaruh periodType (mirip kartu kumulatif tahunan).
  const myMonthlyHistory = useMemo(() => {
    if (!user) return [];
    const monthNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    return monthNames.map((namaBulan, idx) => {
      const m = idx + 1;
      const monthReports = reports.filter(r => r.userId === user.username && r.month === m && r.year === selectedYear);
      const total = monthReports.length;
      const selesai = monthReports.filter(r => r.status === 'selesai').length;
      const statusText = total === 0 ? "Belum Lapor" : (selesai === total ? "Selesai" : "Proses");
      const gradedReports = monthReports.filter(r => r.status === 'selesai');
      const ckpScore = gradedReports.length > 0 ? (gradedReports.reduce((a, c) => a + (Number(c.nilaiPimpinan) || 0), 0) / gradedReports.length) : null;
      const monthKJK = kjkData.filter(k => k.month === m && k.year === selectedYear && isKJKForStaff(k, user));
      const kjkMins = monthKJK.reduce((a, c) => a + timeToMinutes(c.kjkValue), 0);
      return { month: m, namaBulan, total, statusText, ckpScore, kjkStr: minutesToTimeStr(kjkMins), kjkMins };
    });
  }, [reports, kjkData, user, selectedYear]);

  // Ringkasan pegawai yang sedang dalam masa proses (N-1) atau sudah lewat jadwal KGB -- untuk panel pengingat admin/pimpinan.
  const kgbReminderList = useMemo(() => {
    return users
      .filter(u => (u.status || 'aktif').toLowerCase() !== 'nonaktif')
      .map(u => ({ staff: u, kgb: getKGBStatus(u.kgbBulan, u.kgbTahun) }))
      .filter(({ kgb }) => kgb && (kgb.level === 'proses' || kgb.level === 'lewat'))
      .sort((a, b) => a.kgb.monthsToKGB - b.kgb.monthsToKGB);
  }, [users]);

  if (loading) return <div className="h-screen flex items-center justify-center bg-slate-50 font-sans"><Loader2 className="animate-spin text-indigo-600" size={50} /></div>;

  if (!user) return (
    <div className="h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-2xl p-10 shadow-md border border-slate-200 text-center">
        {appSettings.logoURL ? (
            <img src={appSettings.logoURL} alt="Logo" className="h-14 mx-auto mb-5 object-contain" />
        ) : (
            <ShieldCheck size={40} className="text-indigo-600 mx-auto mb-5" />
        )}
        <h1 className="text-2xl font-bold mb-1 tracking-tight text-slate-800">PIRU</h1>
        <p className="text-xs font-medium text-indigo-600 mb-1">Platform Integrasi Kinerja Terukur</p>
        <p className="text-slate-400 text-xs mb-8">BPS Kabupaten Seram Bagian Barat</p>
        <form onSubmit={handleLogin} className="space-y-3 text-left">
          <input type="text" placeholder="Username" className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-lg outline-none text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-shadow" value={authForm.username} onChange={e => setAuthForm({...authForm, username: e.target.value})} />
          <div className="relative">
            <input type={showLoginPass ? "text" : "password"} placeholder="Password" className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-lg outline-none text-sm pr-12 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-shadow" value={authForm.password} onChange={e => setAuthForm({...authForm, password: e.target.value})} />
            <button type="button" onClick={() => setShowLoginPass(!showLoginPass)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">{showLoginPass ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
          </div>
          {authError && <div className="flex items-center gap-2 text-red-500 text-xs font-medium"><AlertCircle size={14}/> {authError}</div>}
          <button className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3.5 rounded-lg font-semibold text-sm mt-2 transition-colors shadow-sm">Masuk</button>
        </form>
      </div>
    </div>
  );

  // Etalase Pegawai Prima: rekap semua juara triwulan yang sudah dipublikasikan.
  // Dipakai baik untuk tampilan admin maupun tampilan pegawai/ketua tim.
  // Banner penanda periode pengisian -- menyorot dengan warna berbeda kalau Bulan/Tahun yang
  // sedang dipilih BUKAN bulan berjalan, supaya pegawai sadar sebelum salah entri ke periode yang keliru.
  const renderPeriodeBanner = (label) => {
    const now = new Date();
    const isCurrentPeriod = selectedMonth === now.getMonth() + 1 && selectedYear === now.getFullYear();
    const monthNames = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
    return (
      <div className={`mb-6 px-5 py-3.5 rounded-xl border flex items-center gap-3 ${isCurrentPeriod ? 'bg-slate-50 border-slate-200 text-slate-500' : 'bg-amber-50 border-amber-300 text-amber-800'}`}>
        <CalendarClock size={16} className="shrink-0"/>
        <p className="text-[11px] font-semibold leading-snug">
          {isCurrentPeriod
            ? `Anda mengisi ${label} untuk periode Bulan Ini: ${monthNames[selectedMonth - 1]} ${selectedYear}`
            : `Perhatian: Anda mengisi ${label} untuk periode ${monthNames[selectedMonth - 1]} ${selectedYear} -- bukan bulan berjalan. Pastikan ini memang periode yang dituju sebelum menyimpan.`}
        </p>
      </div>
    );
  };

  // Tombol menu Lembur untuk navigasi bawah (mobile), dipakai di semua role
  const targetMobileNavBtn = (
    <button onClick={() => setActiveTab('target')} className={`relative flex flex-col items-center gap-1 ${activeTab === 'target' ? 'text-indigo-600' : 'text-slate-300'}`}>
      <Target size={24}/><span className="text-[8px] font-semibold">Target</span>
      {targetPendingCount > 0 && <span className="absolute -top-1 -right-2 bg-amber-500 text-white text-[8px] font-semibold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">{targetPendingCount}</span>}
    </button>
  );
  const lemburMobileNavBtn = (
    <button onClick={() => setActiveTab('lembur')} className={`relative flex flex-col items-center gap-1 ${activeTab === 'lembur' ? 'text-indigo-600' : 'text-slate-300'}`}>
      <Clock size={24}/><span className="text-[8px] font-semibold">Lembur</span>
      {canApproveLembur && lemburPendingCount > 0 && <span className="absolute -top-1 -right-2 bg-amber-500 text-white text-[8px] font-semibold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">{lemburPendingCount}</span>}
    </button>
  );

  const championGalleryJSX = (
    <div className="bg-white p-8 md:p-10 rounded-2xl shadow-sm border border-slate-100">
      <div className="flex items-center gap-4 mb-8">
        <div className="bg-amber-50 p-3 rounded-xl text-amber-600"><Trophy size={24}/></div>
        <div>
          <h3 className="font-semibold text-slate-800 text-sm tracking-tight">Etalase Pegawai Prima</h3>
          <p className="text-[10px] text-slate-400 mt-1">Rekap juara setiap triwulan yang sudah diumumkan</p>
        </div>
      </div>
      {publishedWinnersHistory.length === 0 ? (
        <div className="py-12 text-center text-slate-400 text-[10px] font-semibold border border-dashed border-slate-200 rounded-2xl">
          Belum ada pengumuman juara yang dipublikasikan.
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
          {publishedWinnersHistory.map((w, idx) => (
            <div key={idx} className="bg-slate-900 rounded-2xl p-6 text-center text-white border border-amber-500/20 shadow-sm">
              <div className="w-16 h-16 rounded-full overflow-hidden mx-auto mb-3 border-2 border-amber-500 bg-slate-800">
                {w.photoURL ? <img src={w.photoURL} alt={w.name} className="w-full h-full object-cover"/> : <User size={24} className="mx-auto mt-4 text-slate-500"/>}
              </div>
              <p className="font-semibold text-xs leading-tight mb-1">{w.name}</p>
              <p className="text-[9px] text-slate-400 mb-3">{w.jabatan}</p>
              <span className="inline-block bg-amber-500 text-slate-900 text-[8px] font-semibold px-2.5 py-1 rounded-full">{(w.period || '').toUpperCase()} {w.year}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="h-screen bg-slate-50 flex flex-col md:flex-row font-sans overflow-hidden text-slate-800">
      <div className="hidden md:flex w-64 bg-white border-r border-slate-200 p-6 flex-col h-full sticky top-0">
        <div className="flex items-center gap-3 mb-10 px-1">
          <div className="flex-shrink-0">
            {appSettings.logoURL ? (
                <img src={appSettings.logoURL} alt="Logo" className="w-10 h-10 object-contain" />
            ) : (
                <div className="bg-indigo-600 p-2.5 rounded-xl"><ShieldCheck size={22} className="text-white"/></div>
            )}
          </div>
          <div><h2 className="font-bold text-lg leading-none text-slate-800">PIRU</h2><p className="text-[10px] text-slate-400 mt-1.5 leading-none">BPS Seram Bagian Barat</p></div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto">
          <button onClick={() => setActiveTab('dashboard')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'dashboard' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><LayoutDashboard size={18}/> Dashboard</button>
          {user.role !== 'admin' && (
            <>
              {/* TAB BARU: AGENDA */}
              <button onClick={() => setActiveTab('agenda')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'agenda' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><CalendarIcon size={18}/> Agenda Kerja</button>
              <button onClick={() => setActiveTab('laporan')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'laporan' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><FileText size={18}/> Entri Pekerjaan</button>
            </>
          )}
          {/* MENU BARU (2027): TARGET KERJA TIM */}
          <button onClick={() => setActiveTab('target')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'target' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}>
            <Target size={18} className="shrink-0"/> <span className="flex-1 text-left whitespace-nowrap">Target Kerja Tim</span>
            {targetPendingCount > 0 && <span className="-ml-1 bg-amber-500 text-white text-[10px] font-semibold rounded-full min-w-[20px] px-1.5 py-0.5 text-center">{targetPendingCount}</span>}
          </button>
          {/* MENU BARU: PERSETUJUAN LEMBUR */}
          <button onClick={() => setActiveTab('lembur')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'lembur' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}>
            <Clock size={18} className="shrink-0"/> <span className="flex-1 text-left whitespace-nowrap">{canApproveLembur ? 'Persetujuan Lembur' : 'Pengajuan Lembur'}</span>
            {canApproveLembur && lemburPendingCount > 0 && <span className="-ml-1 bg-amber-500 text-white text-[10px] font-semibold rounded-full min-w-[20px] px-1.5 py-0.5 text-center">{lemburPendingCount}</span>}
          </button>
          {selectedYear < 2027 && <button onClick={() => setActiveTab('bukti_dukung')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'bukti_dukung' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><Link size={18}/> Bukti Dukung</button>}
          {['admin', 'pimpinan', 'ketua'].includes(user.role) && (<button onClick={() => setActiveTab('penilaian')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'penilaian' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><ClipboardCheck size={18}/> Penilaian Anggota</button>)}
          {['admin', 'pimpinan', 'ketua'].includes(user.role) && (<button onClick={() => setActiveTab('kob')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'kob' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><BarChart3 size={18}/> KOB</button>)}
          <button onClick={() => setActiveTab('prima')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'prima' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><Award size={18}/> Pegawai Prima</button>
          <button onClick={() => setActiveTab('bakira')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'bakira' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><Camera size={18}/> BAKIRA</button>
          {user.role === 'admin' && (<button onClick={() => setActiveTab('kjk_management')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'kjk_management' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><FileSpreadsheet size={18}/> Manajemen KJK</button>)}
          {user.role === 'admin' && (<button onClick={() => setActiveTab('users')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === 'users' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}><Users size={18}/> Data Pegawai</button>)}
        </nav>
        <div className="pt-4 mt-4 border-t border-slate-100 space-y-1">
          <button onClick={() => setShowPasswordModal(true)} className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-xs font-medium text-slate-400 hover:text-indigo-600 hover:bg-slate-50 transition-colors"><KeyRound size={16}/> Ganti Password</button>
          <button onClick={() => {sessionStorage.clear(); window.location.reload();}} className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium text-red-500 hover:bg-red-50 transition-colors"><LogOut size={18}/> Logout</button>
        </div>
      </div>
      <main className="flex-1 flex flex-col h-screen overflow-hidden relative">
        <header className="px-6 md:px-10 py-5 flex flex-row justify-between items-center sticky top-0 bg-white/90 backdrop-blur-md border-b border-slate-200 z-30">
          <div className="flex-1 flex items-center gap-3">
            <div className="w-11 h-11 md:w-12 md:h-12 rounded-full overflow-hidden border border-slate-200 shadow-sm bg-white flex-shrink-0">
                {user.photoURL ? ( <img src={user.photoURL} alt="Profil" className="w-full h-full object-cover" />
                ) : ( <div className="w-full h-full flex items-center justify-center bg-indigo-50 text-indigo-600 font-semibold text-base">{user.name.charAt(0)}</div> )}
            </div>
            <div>
              <h1 className="text-base md:text-lg font-semibold text-slate-800 leading-tight break-words">{user.name}</h1>
              <p className="text-slate-400 font-medium text-xs mt-0.5">{user.jabatan || user.role}</p>
              <div className="flex flex-wrap gap-1 mt-1">
                {user.isDemo && (
                  <span className="inline-block bg-amber-100 text-amber-700 text-[8px] font-semibold px-2 py-0.5 rounded-full">MODE DEMO &middot; HANYA LIHAT</span>
                )}
                {(() => {
                  const kgb = getKGBStatus(user.kgbBulan, user.kgbTahun);
                  if (!kgb) return null;
                  const styles = {
                    lewat: 'bg-red-100 text-red-700',
                    proses: 'bg-amber-100 text-amber-700 animate-pulse',
                    segera: 'bg-amber-50 text-amber-600',
                    terjadwal: 'bg-teal-50 text-teal-600',
                  };
                  const teks = {
                    lewat: `KGB ${kgb.kgbLabel} sudah lewat, segera perbarui`,
                    proses: `Saatnya proses KGB! Jadwal: ${kgb.kgbLabel}`,
                    segera: `KGB ${kgb.kgbLabel} \u00b7 ${kgb.monthsToProses} bulan lagi mulai proses`,
                    terjadwal: `KGB berikutnya: ${kgb.kgbLabel}`,
                  };
                  return <span className={`inline-block text-[8px] font-semibold px-2 py-0.5 rounded-full ${styles[kgb.level]}`}>{teks[kgb.level]}</span>;
                })()}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 md:gap-2.5">
             {activeTab !== 'lembur' && activeTab !== 'target' && <button onClick={exportToExcel} className="md:hidden p-2 text-green-600 bg-white rounded-lg shadow-sm border border-slate-200"><Download size={20}/></button>}
             <button onClick={() => setShowPasswordModal(true)} className="md:hidden p-2 text-indigo-600 bg-white rounded-lg shadow-sm border border-slate-200"><KeyRound size={20}/></button>
             <button onClick={() => {sessionStorage.clear(); window.location.reload();}} className="md:hidden p-2 text-red-500 bg-white rounded-lg shadow-sm border border-slate-200"><LogOut size={20}/></button>
             <div className="hidden md:flex items-center gap-2.5">
               {(activeTab === 'dashboard' && ['admin', 'pimpinan'].includes(user.role)) || ['laporan', 'penilaian', 'bukti_dukung'].includes(activeTab) ? (
                 <select className="bg-slate-800 text-white border-none rounded-lg px-3 py-2 text-xs font-medium outline-none cursor-pointer" value={periodType} onChange={e => setPeriodType(e.target.value)}>
                    <option value="monthly">Bulanan</option>
                    <optgroup label="Per Triwulan (tidak kumulatif)">
                      <option value="tw1">Triwulan I</option>
                      <option value="tw2">Triwulan II</option>
                      <option value="tw3">Triwulan III</option>
                      <option value="tw4">Triwulan IV</option>
                    </optgroup>
                    <optgroup label="Triwulan Kumulatif (s.d. triwulan terpilih)">
                      <option value="tw1_kum">Triwulan I (Kumulatif)</option>
                      <option value="tw2_kum">Triwulan II (Kumulatif)</option>
                      <option value="tw3_kum">Triwulan III (Kumulatif)</option>
                      <option value="tw4_kum">Triwulan IV (Kumulatif)</option>
                    </optgroup>
                    <option value="yearly">Tahunan</option>
                 </select>
               ) : null}
               {(activeTab === 'penilaian' || activeTab === 'bukti_dukung' || activeTab === 'kjk_management' || activeTab === 'agenda' || activeTab === 'kob') && ['admin', 'pimpinan', 'ketua'].includes(user.role) && (
                  <>
                    <select className="p-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 shadow-sm outline-none" value={filterStaffName} onChange={e => setFilterStaffName(e.target.value)}>
                      <option value="Semua">Data Saya</option>
                     {users.filter(u => (activeTab === 'kob' ? u.role === 'ketua' : !['admin', 'pimpinan'].includes(u.role)) && u.status !== 'nonaktif' && u.status !== 'Nonaktif').map(u => <option key={u.firestoreId} value={u.name}>{u.name}</option>)}
                    </select>
                  </>
                )}
               {periodType === 'monthly' || !['dashboard', 'laporan', 'penilaian', 'bukti_dukung'].includes(activeTab) ? (
                 <select className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 outline-none shadow-sm cursor-pointer" value={selectedMonth} onChange={e => setSelectedMonth(Number(e.target.value))}>
                   {["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"].map((m, i) => <option key={i+1} value={i+1}>{m}</option>)}
                 </select>
               ) : (
                 <span className="bg-slate-100 text-slate-500 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium" title="Pilihan Bulan tidak berlaku saat Periode diset ke Triwulan/Tahunan">
                   {getPeriodLabel(periodType)}
                 </span>
               )}
               <select className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 outline-none shadow-sm cursor-pointer" value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))}>
                 {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map(y => <option key={y} value={y}>{y}</option>)}
               </select>
               {activeTab !== 'lembur' && activeTab !== 'target' && <button onClick={exportToExcel} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"><Download size={14}/> Cetak</button>}
               {user.role !== 'admin' && activeTab !== 'agenda' && activeTab !== 'lembur' && activeTab !== 'target' && <button onClick={() => { resetReportForm(); setShowReportModal(true); }} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-xs font-medium shadow-sm flex items-center gap-1.5 transition-colors"><Plus size={14}/> Entri</button>}
             </div>
          </div>
        </header>

        {/* --- MODUL BARU: AGENDA (VISUAL KALENDER) --- */}
        {activeTab === 'agenda' && (
          <div className="flex-1 overflow-y-auto px-6 md:px-10 pt-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-28 md:pb-10">
            <div className="max-w-7xl mx-auto">
              {renderPeriodeBanner('Agenda Kerja')}
              {/* 2027: PEKERJAAN DARI ALOKASI KETUA TIM (jadwal opsional) */}
              {`${selectedYear}-${String(selectedMonth).padStart(2, '0')}` >= TARGET_TIM_MULAI && filterStaffName === 'Semua' && (() => {
                const daftar = reports.filter(r => r.userId === user.username && r.targetTimId && Number(r.month) === selectedMonth && Number(r.year) === selectedYear)
                  .sort((a, b) => (a.tenggat || '9999').localeCompare(b.tenggat || '9999'));
                if (daftar.length === 0) return null;
                const hariIni = formatDateLocal(new Date());
                return (
                  <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 mb-6">
                    <p className="text-xs font-semibold text-slate-800 flex items-center gap-2"><Target size={14} className="text-indigo-600"/> Pekerjaan dari Target Tim bulan ini ({daftar.length})</p>
                    <p className="text-[10px] text-slate-500 mt-0.5 mb-3">Atur tanggal pengerjaannya di kalender (opsional) dengan acuan tenggat dari Ketua Tim.</p>
                    <div className="space-y-2">
                      {daftar.map(r => {
                        const jadwal = agendas.filter(a => a.reportId === r.id).map(a => a.date).sort();
                        const real = Number(r.realisasi) || 0, tgt = Number(r.target) || 0;
                        const lewat = r.tenggat && r.tenggat < hariIni && real < tgt;
                        return (
                          <div key={r.id} className="flex flex-col md:flex-row md:items-center justify-between gap-2 p-3 rounded-xl border border-slate-100">
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold text-slate-700 flex items-center gap-2"><span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: warnaTim(r.timId) }}></span>{r.title}</p>
                              <p className="text-[10px] text-slate-500 mt-0.5 ml-4">{r.timNama} &middot; {real}/{tgt} {r.satuan}{r.tenggat && <> &middot; <span className={lewat ? 'text-red-600 font-semibold' : ''}>Tenggat {formatTglPendek(r.tenggat)}{lewat ? ' (terlewat)' : ''}</span></>} &middot; {jadwal.length ? `Dijadwalkan ${jadwal.length} hari (${formatTglPendek(jadwal[0])}${jadwal.length > 1 ? ` s.d. ${formatTglPendek(jadwal[jadwal.length - 1])}` : ''})` : <span className="text-amber-700 font-semibold">Belum dijadwalkan</span>}</p>
                            </div>
                            <button onClick={() => {
                              const awal = hariIni.slice(0, 7) === `${selectedYear}-${String(selectedMonth).padStart(2, '0')}` ? hariIni : `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`;
                              setNewAgenda({ taskName: r.title, volume: '', satuan: r.satuan, date: awal, isLembur: false, reportId: r.id, targetTimId: r.targetTimId, timId: r.timId || '', timNama: r.timNama || '' });
                              setAgendaEntryMode('range'); setAgendaEndDate(r.tenggat && r.tenggat >= awal ? r.tenggat : awal); setShowAgendaModal(true);
                            }} className="shrink-0 bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 px-3 py-1.5 rounded-lg text-[10px] font-semibold flex items-center gap-1"><CalendarIcon size={12}/> Jadwalkan</button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
              {/* BARU: INFO BATAS WAKTU ENTRI LEMBUR */}
              {(() => {
                const ymAgenda = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
                const akses = getAksesLembur(ymAgenda, user.username);
                return (
                  <div className={`-mt-3 mb-6 px-5 py-3 rounded-xl border flex items-start gap-3 ${akses.terbuka ? 'bg-amber-50/60 border-amber-200 text-amber-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
                    <Clock size={16} className="shrink-0 mt-0.5"/>
                    <p className="text-[11px] font-semibold leading-snug">
                      {akses.terbuka
                        ? (akses.sumber === 'admin_buka'
                            ? `Entri lembur bulan ${namaBulanTahun(ymAgenda)} sedang DIBUKA oleh Admin.`
                            : `Batas entri lembur bulan ${namaBulanTahun(ymAgenda)}: ${formatTanggalPanjang(akses.batas)}. Setelah itu agenda lembur bulan ini tidak dapat ditambah, diubah, atau dihapus.`)
                        : `Entri lembur bulan ${namaBulanTahun(ymAgenda)} sudah DITUTUP${akses.sumber === 'admin_tutup' ? ' oleh Admin' : ` (batas: ${formatTanggalPanjang(akses.batas)})`}. Agenda biasa (bukan lembur) tetap dapat diisi.`}
                    </p>
                  </div>
                );
              })()}
              <div className="flex flex-col xl:flex-row gap-8">
              {/* KOLOM KALENDER */}
              <div className="flex-1 bg-white rounded-2xl p-6 md:p-8 shadow-sm border border-slate-100 h-fit">
                <div className="flex items-center justify-between mb-8">
                  <h2 className="text-xl font-semibold tracking-tight">
                    {calendarDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                  </h2>
                  <div className="flex gap-2">
                    <button onClick={() => {
                        const newDate = new Date(calendarDate.setMonth(calendarDate.getMonth()-1));
                        setCalendarDate(new Date(newDate));
                        setSelectedMonth(newDate.getMonth() + 1);
                        setSelectedYear(newDate.getFullYear());
                    }} className="p-2 hover:bg-slate-50 rounded-full text-indigo-600"><ChevronLeft/></button>
                    <button onClick={() => {
                        const newDate = new Date(calendarDate.setMonth(calendarDate.getMonth()+1));
                        setCalendarDate(new Date(newDate));
                        setSelectedMonth(newDate.getMonth() + 1);
                        setSelectedYear(newDate.getFullYear());
                    }} className="p-2 hover:bg-slate-50 rounded-full text-indigo-600"><ChevronRight/></button>
                  </div>
                </div>
                
                <div className="grid grid-cols-7 gap-2 md:gap-4">
                  {['Min','Sen','Sel','Rab','Kam','Jum','Sab'].map(d => (
                    <div key={d} className="text-center text-[10px] font-semibold text-slate-300 py-2">{d}</div>
                  ))}
                  {calendarDays.map((day, idx) => {
                    const currentFullDate = day ? `${calendarDate.getFullYear()}-${String(calendarDate.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
                    const hasAgenda = agendas.filter(a => a.date === currentFullDate && (filterStaffName === 'Semua' ? a.userId === user.username : a.userId === filterStaffId)).length;
                    
                    return (
                      <div 
                        key={idx} 
                        onClick={() => {
                          if (day) {
                            setSelectedCalendarDate(currentFullDate); 
                          }
                        }}
                        className={`aspect-square rounded-2xl md:rounded-xl border flex flex-col items-center justify-center relative cursor-pointer transition-all ${day ? 'hover:border-indigo-600 hover:bg-indigo-50/30' : 'border-transparent'} ${currentFullDate === selectedCalendarDate ? 'bg-indigo-600 border-indigo-600 shadow-md scale-95' : hasAgenda ? 'bg-indigo-50 border-indigo-200' : 'border-slate-50'}`}
                      >
                        <span className={`text-xs md:text-lg font-semibold ${currentFullDate === selectedCalendarDate ? 'text-white' : hasAgenda ? 'text-indigo-600' : 'text-slate-400'}`}>{day}</span>
                        {hasAgenda > 0 && currentFullDate !== selectedCalendarDate && (() => {
                          const harian = agendas.filter(a => a.date === currentFullDate && (filterStaffName === 'Semua' ? a.userId === user.username : a.userId === filterStaffId));
                          const timIds = [...new Set(harian.filter(a => a.timId).map(a => a.timId))];
                          const jumlahPekerjaan = new Set(harian.map(a => a.reportId || a.id)).size;
                          if (timIds.length === 0) return <div className="absolute bottom-2 w-1.5 h-1.5 rounded-full bg-indigo-600 animate-pulse"></div>;
                          return (
                            <>
                              <div className="absolute bottom-1.5 flex gap-0.5">{timIds.slice(0, 4).map(id => <span key={id} className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: warnaTim(id) }}></span>)}</div>
                              {jumlahPekerjaan >= BATAS_PADAT_HARIAN && <span className="absolute top-1 right-1 text-[7px] font-bold bg-red-500 text-white rounded-full min-w-[14px] h-[14px] px-0.5 flex items-center justify-center" title="Hari padat">{jumlahPekerjaan}</span>}
                            </>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* KOLOM LIST AGENDA */}
              <div className="w-full xl:w-96 flex flex-col gap-4 h-fit">
                <div className="bg-slate-900 p-6 rounded-2xl text-white shadow-md">
                    <div className="flex items-center justify-between gap-4">
                       <div className="min-w-0">
                          <h3 className="font-semibold text-[10px] text-indigo-400 truncate">
                            {selectedCalendarDate ? `${selectedCalendarDate}` : "Pilih Tanggal"}
                          </h3>
                          <p className="text-[9px] text-slate-400">Daftar Agenda Harian</p>
                       </div>
                       {selectedCalendarDate && (user.role === 'pegawai' || filterStaffName === 'Semua') && (
                        <button 
                          onClick={() => {
                            setNewAgenda({ taskName: '', volume: '', satuan: '', date: selectedCalendarDate, isLembur: false });
                            setAgendaEntryMode('single');
                            setAgendaEndDate(selectedCalendarDate);
                            setShowAgendaModal(true);
                          }} 
                          className="shrink-0 p-3 bg-indigo-600 rounded-xl font-semibold text-[9px] shadow-lg shadow-indigo-900/20 flex items-center gap-2"
                        >
                          <Plus size={14}/> Tambah
                        </button>
                      )}
                    </div>
                </div>

                <div className="space-y-3 pb-10">
                  {agendas.filter(a => 
                    (filterStaffName === 'Semua' ? a.userId === user.username : a.userId === filterStaffId) && 
                    (selectedCalendarDate ? a.date === selectedCalendarDate : a.date.includes(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`))
                  ).length === 0 ? (
                    <div className="text-center py-10 text-slate-400 font-bold text-[10px] bg-white rounded-xl border border-dashed">Tidak ada catatan</div>
                  ) : (
                    agendas
                      .filter(a => 
                        (filterStaffName === 'Semua' ? a.userId === user.username : a.userId === filterStaffId) && 
                        (selectedCalendarDate ? a.date === selectedCalendarDate : a.date.includes(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`))
                      )
                      .sort((a,b) => new Date(b.date) - new Date(a.date))
                      .map(a => (
                        <div key={a.id} className="bg-white p-5 rounded-xl border border-slate-100 shadow-sm flex justify-between items-start group gap-3">
                          <div className="flex-1 min-w-0">
                            <p className="text-[7px] font-semibold text-indigo-500 mb-1">{a.date}</p>
                            <h4 className="font-semibold text-slate-800 text-[10px] leading-normal break-words whitespace-pre-wrap">
                              {a.taskName}
                            </h4>
                            {a.timNama && <span className="inline-block mt-1.5 px-2 py-0.5 text-[7px] font-semibold rounded-lg text-white" style={{ backgroundColor: warnaTim(a.timId) }}>{a.timNama}</span>}
                            {a.isLembur && (
                              <span className="inline-block mt-2 px-2 py-0.5 bg-amber-500 text-white text-[7px] font-semibold rounded-lg shadow-sm">
                                LEMBUR
                              </span>
                            )}
                            {a.isLembur && a.lemburStatus && (
                              <span className={`inline-block mt-2 ml-1 px-2 py-0.5 text-[7px] font-semibold rounded-lg ${a.lemburStatus === 'disetujui' ? 'bg-green-100 text-green-700' : a.lemburStatus === 'ditolak' ? 'bg-red-100 text-red-700' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                {a.lemburStatus === 'disetujui' ? 'DISETUJUI' : a.lemburStatus === 'ditolak' ? 'DITOLAK' : 'MENUNGGU PERSETUJUAN'}
                              </span>
                            )}
                            {a.isLembur && a.lemburStatus === 'ditolak' && a.lemburCatatan && (
                              <p className="mt-1.5 text-[8px] text-red-600 leading-snug">Alasan ditolak: {a.lemburCatatan}. Silakan perbaiki uraian lalu simpan untuk mengajukan ulang.</p>
                            )}
                            {a.isPekerjaanBersambung && !a.isRangeEndDay ? (
                              <span className="inline-block mt-2 px-2 py-1 bg-indigo-50 text-indigo-500 text-[9px] font-semibold rounded-lg">
                                Pekerjaan berlanjut &middot; volume dicatat di hari terakhir
                              </span>
                            ) : (
                              <p className="text-[9px] text-slate-400 font-bold mt-2 bg-slate-50 inline-block px-2 py-1 rounded-lg">
                                {a.isRangeEndDay && <span className="text-indigo-500">Selesai &middot; </span>}{a.volume} {a.satuan}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-col gap-2 shrink-0">
                            {a.isImported && <CheckSquare size={14} className="text-green-500"/>}
{(user.role === 'pegawai' || filterStaffName === 'Semua') && !a.isImported && a.lemburStatus !== 'disetujui' && !(a.isLembur && !getAksesLembur((a.date || '').slice(0, 7), user.username).terbuka) && (
  <div className="flex gap-2">
    <button 
      onClick={() => {
        setNewAgenda({
          taskName: a.taskName,
          volume: a.volume,
          satuan: a.satuan,
          date: a.date,
          isLembur: a.isLembur || false,
          id: a.id,
          ...(a.reportId ? { reportId: a.reportId, targetTimId: a.targetTimId || '', timId: a.timId || '', timNama: a.timNama || '' } : {})
        });
        setAgendaEntryMode('single');
        setShowAgendaModal(true);
      }} 
      className="text-indigo-400 hover:text-indigo-600 p-1"
    >
      <Edit3 size={14}/>
    </button>
    <button 
      onClick={(e) => { 
        e.stopPropagation(); 
        deleteAgenda(a.id); 
      }} 
      className="text-red-400 hover:text-red-600 p-1"
    >
      <Trash2 size={14}/>
    </button>
  </div>
)}
{a.isImported && (
  <span className="text-[7px] font-semibold text-green-500 bg-green-50 px-2 py-1 rounded">
    Sudah Dilaporkan
  </span>
)}
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
              </div>
            </div>
          </div>
        )}

 {activeTab === 'bakira' && (
  <div className="flex-1 overflow-y-auto md:flex-none md:overflow-visible flex flex-col md:h-[85vh] animate-in fade-in duration-500 p-4 md:p-10 pb-28 md:pb-10">
    <div className="bg-white rounded-2xl shadow-sm border border-slate-100 max-w-6xl mx-auto w-full flex flex-col md:flex-row md:flex-1 md:overflow-hidden">
      
      {/* KIRI: TABEL ABSENSI */}
      <div className="flex-[2] flex flex-col md:overflow-hidden border-b md:border-b-0 md:border-r border-slate-100">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-white sticky top-0 z-10">
          <h2 className="text-lg font-semibold tracking-tight">Absensi BAKIRA</h2>
          <input 
            type="date" 
            className="p-3 bg-slate-50 border border-slate-200 rounded-2xl font-semibold text-[10px] outline-none"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
          />
        </div>

        <div className="md:flex-1 md:overflow-y-auto">
          {/* TABEL - versi desktop */}
          <table className="w-full text-left border-collapse hidden md:table">
            <thead className="bg-slate-50 sticky top-0 z-10 text-[9px] font-semibold text-slate-400">
              <tr><th className="p-4">No</th><th className="p-4">Pegawai</th><th className="p-4">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
  {users
  .filter(u => u.role !== 'admin' && u.name !== 'Corneles Bulohlabna, SST, M.Si.' && (u.status || 'aktif').toLowerCase() !== 'nonaktif')
  .sort((a, b) => (b.role === 'pimpinan') - (a.role === 'pimpinan'))
                .map((u, index) => (
                  <tr key={u.firestoreId} className="hover:bg-slate-50 transition-colors">
                    <td className="p-4 text-[10px] font-bold text-slate-400">{index + 1}</td>
                    <td className="p-4 font-semibold text-xs">{u.name}</td>
                    <td className="p-4 w-40">
                      <select 
                        disabled={!['admin', 'pimpinan'].includes(user.role)}
                        className={`p-2 rounded-xl text-[10px] font-semibold w-full outline-none border border-slate-100
 ${bakiraDailyLog[u.username] === 'hadir' ? 'bg-green-100 text-green-700' : ''}
 ${bakiraDailyLog[u.username] === 'izin' ? 'bg-yellow-100 text-yellow-700' : ''}
 ${bakiraDailyLog[u.username] === 'sakit' ? 'bg-blue-100 text-blue-700' : ''}
 ${bakiraDailyLog[u.username] === 'tugas' ? 'bg-purple-100 text-purple-700' : ''}
 ${bakiraDailyLog[u.username] === 'cuti' ? 'bg-orange-100 text-orange-700' : ''}
 ${bakiraDailyLog[u.username] === 'alpa' ? 'bg-red-100 text-red-700' : ''}
 ${bakiraDailyLog[u.username] === 'terlambat' ? 'bg-amber-100 text-amber-800' : ''}
 ${!bakiraDailyLog[u.username] ? 'bg-slate-100' : ''}
 `}
                        value={bakiraDailyLog[u.username] || 'hadir'}
                        onChange={(e) => { setBakiraDailyLog({...bakiraDailyLog, [u.username]: e.target.value}); setIsKegiatanAda(true); }}
                      >
                        <option value="hadir">Hadir</option>
                        <option value="izin">Izin</option>
                        <option value="sakit">Sakit</option>
                        <option value="tugas">Tugas</option>
                        <option value="cuti">Cuti</option>
                        <option value="terlambat">Terlambat</option>
                        <option value="alpa">Alpa</option>
                      </select>
                    </td>
                  </tr>
              ))}
            </tbody>
          </table>

          {/* KARTU - versi mobile, lebih nyaman disentuh dibanding tabel sempit */}
          <div className="md:hidden divide-y divide-slate-50">
            {users
              .filter(u => u.role !== 'admin' && u.name !== 'Corneles Bulohlabna, SST, M.Si.' && (u.status || 'aktif').toLowerCase() !== 'nonaktif')
              .sort((a, b) => (b.role === 'pimpinan') - (a.role === 'pimpinan'))
              .map((u, index) => (
                <div key={u.firestoreId} className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="shrink-0 w-6 h-6 rounded-full bg-slate-100 text-slate-400 text-[9px] font-semibold flex items-center justify-center">{index + 1}</span>
                    <p className="font-semibold text-xs truncate">{u.name}</p>
                  </div>
                  <select 
                    disabled={!['admin', 'pimpinan'].includes(user.role)}
                    className={`shrink-0 p-3 rounded-xl text-[10px] font-semibold w-32 outline-none border border-slate-100
 ${bakiraDailyLog[u.username] === 'hadir' ? 'bg-green-100 text-green-700' : ''}
 ${bakiraDailyLog[u.username] === 'izin' ? 'bg-yellow-100 text-yellow-700' : ''}
 ${bakiraDailyLog[u.username] === 'sakit' ? 'bg-blue-100 text-blue-700' : ''}
 ${bakiraDailyLog[u.username] === 'tugas' ? 'bg-purple-100 text-purple-700' : ''}
 ${bakiraDailyLog[u.username] === 'cuti' ? 'bg-orange-100 text-orange-700' : ''}
 ${bakiraDailyLog[u.username] === 'alpa' ? 'bg-red-100 text-red-700' : ''}
 ${bakiraDailyLog[u.username] === 'terlambat' ? 'bg-amber-100 text-amber-800' : ''}
 ${!bakiraDailyLog[u.username] ? 'bg-slate-100' : ''}
 `}
                    value={bakiraDailyLog[u.username] || 'hadir'}
                    onChange={(e) => { setBakiraDailyLog({...bakiraDailyLog, [u.username]: e.target.value}); setIsKegiatanAda(true); }}
                  >
                    <option value="hadir">Hadir</option>
                    <option value="izin">Izin</option>
                    <option value="sakit">Sakit</option>
                    <option value="tugas">Tugas</option>
                    <option value="cuti">Cuti</option>
                        <option value="terlambat">Terlambat</option>
                    <option value="alpa">Alpa</option>
                  </select>
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* KANAN: PANEL KONTROL */}
      <div className="flex-1 bg-slate-50 p-6 md:p-8 flex flex-col gap-6">
        <button 
          disabled={!['admin', 'pimpinan'].includes(user.role)}
          onClick={() => setIsKegiatanAda(!isKegiatanAda)}
          className={`w-full py-4 rounded-2xl font-semibold text-[10px] transition-all shadow-md ${isKegiatanAda ? 'bg-indigo-600 text-white' : 'bg-red-500 text-white'}`}
        >
          {isKegiatanAda ? "Kegiatan Hari Ini: ADA" : "Kegiatan Hari Ini: TIDAK ADA"}
        </button>
        {!isKegiatanAda && Object.keys(bakiraDailyLog).length > 0 && (
          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-700 rounded-xl p-3">
            <AlertCircle size={16} className="shrink-0 mt-0.5"/>
            <p className="text-[9px] leading-relaxed font-medium">
              Kehadiran tanggal ini sudah diisi, tapi status "Kegiatan" masih TIDAK ADA — data kehadiran hari ini <b>tidak akan ikut dihitung</b> di rumus Pegawai Prima/Kertas Kerja. Ubah ke "ADA" kalau memang ada kegiatan hari ini.
            </p>
          </div>
        )}

        <div className="space-y-4">
          <label className="block text-[9px] font-semibold text-slate-400">Link Dokumentasi</label>
          <input className="w-full p-4 text-xs rounded-xl border border-slate-200 outline-none" value={bakiraLinkDoc} onChange={e => setBakiraLinkDoc(e.target.value)} />
          {bakiraLinkDoc && (
            <a href={bakiraLinkDoc.startsWith('http') ? bakiraLinkDoc : `https://${bakiraLinkDoc}`} target="_blank" rel="noopener noreferrer" className="block text-center bg-indigo-600 text-white p-3 rounded-xl font-semibold text-[10px]">Buka Link</a>
          )}
        </div>

        <div className="space-y-4">
          <label className="block text-[9px] font-semibold text-slate-400">Link Notulen</label>
          <input className="w-full p-4 text-xs rounded-xl border border-slate-200 outline-none" value={bakiraNotulenLink} onChange={e => setBakiraNotulenLink(e.target.value)} />
          {bakiraNotulenLink && (
            <a href={bakiraNotulenLink.startsWith('http') ? bakiraNotulenLink : `https://${bakiraNotulenLink}`} target="_blank" rel="noopener noreferrer" className="block text-center bg-amber-600 text-white p-3 rounded-xl font-semibold text-[10px]">Buka Notulen</a>
          )}
        </div>

        <div className="mt-auto space-y-4 sticky bottom-0 md:static bg-slate-50 md:bg-transparent pb-2 md:pb-0 -mx-6 md:mx-0 px-6 md:px-0 pt-3 md:pt-0 border-t md:border-t-0 border-slate-200 z-10">
          {['admin', 'pimpinan'].includes(user.role) && (
            <button onClick={handleSaveBakira} className="w-full bg-slate-900 text-white py-4 rounded-2xl font-semibold text-[10px] shadow-lg">Simpan Perubahan</button>
          )}
          <div className="flex gap-2">
            <select 
              value={exportFormat} 
              onChange={(e) => setExportFormat(e.target.value)}
              className="bg-white border border-slate-200 px-3 rounded-xl font-semibold text-[9px] outline-none"
            >
              <option value="excel">Excel</option>
              <option value="pdf">PDF</option>
            </select>
            <button 
              onClick={() => exportFormat === 'excel' ? exportPresensiToExcel() : exportPresensiToPDF()} 
              className="flex-1 bg-green-600 text-white py-3 rounded-xl font-semibold text-[9px] shadow-lg active:scale-95 transition-all"
            >
              Cetak
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
)}
        {activeTab !== 'bakira' && (
        <div className="md:hidden px-6 py-4 bg-white border-b flex items-center justify-center gap-4 z-20">
            <span className="text-[10px] font-semibold text-slate-400">Periode:</span>
            {periodType === 'monthly' || !['dashboard', 'laporan', 'penilaian', 'bukti_dukung'].includes(activeTab) ? (
              <select className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 font-semibold text-[11px] text-indigo-600 outline-none shadow-sm cursor-pointer" value={selectedMonth} onChange={e => setSelectedMonth(Number(e.target.value))}>
                  {["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"].map((m, i) => <option key={i+1} value={i+1}>{m}</option>)}
              </select>
            ) : (
              <span className="bg-slate-100 text-slate-500 border border-slate-200 rounded-xl px-2 py-2 font-semibold text-[10px]">{getPeriodLabel(periodType)}</span>
            )}
            <select className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 font-semibold text-[11px] text-indigo-600 outline-none shadow-sm cursor-pointer" value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))}>
                {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            {activeTab === 'dashboard' && ['admin', 'pimpinan'].includes(user.role) && (
              <select className="bg-slate-900 text-white border-none rounded-xl px-2 py-2 font-semibold text-[10px] shadow-lg outline-none" value={periodType} onChange={e => setPeriodType(e.target.value)}>
                 <option value="monthly">BLN</option>
                 <optgroup label="Per Triwulan">
                   <option value="tw1">TW1</option><option value="tw2">TW2</option><option value="tw3">TW3</option><option value="tw4">TW4</option>
                 </optgroup>
                 <optgroup label="Triwulan Kumulatif">
                   <option value="tw1_kum">TW1-Kum</option><option value="tw2_kum">TW2-Kum</option><option value="tw3_kum">TW3-Kum</option><option value="tw4_kum">TW4-Kum</option>
                 </optgroup>
                 <option value="yearly">THN</option>
              </select>
            )}
        </div>
        )}

        <div className={`flex-1 overflow-y-auto px-6 md:px-10 pt-8 custom-scrollbar mb-24 md:mb-0 ${activeTab === 'agenda' || activeTab === 'bakira' ? 'hidden' : ''}`}>
          {activeTab === 'dashboard' && (
            <div className="animate-in fade-in duration-500">
              {/* TAHAP 3B: RINGKASAN TARGET KERJA TIM (periode 2027) */}
              {`${selectedYear}-${String(selectedMonth).padStart(2, '0')}` >= TARGET_TIM_MULAI && (() => {
                const r = ringkasanTargetBulan(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`);
                if (r.jumlahTarget === 0 && r.menunggu === 0) return null;
                return (
                  <div className="bg-white border border-indigo-100 rounded-2xl p-5 md:p-6 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
                    <div className="flex items-center gap-4">
                      <div className="bg-indigo-50 p-3 rounded-xl text-indigo-600"><Target size={22}/></div>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">Capaian Target Kerja Tim: {r.capaian}%</p>
                        <p className="text-[10px] text-slate-500 mt-0.5">{r.jumlahTarget} target disetujui ({r.rutin} rutin, {r.adhoc} adhoc) &middot; {r.selesai} selesai &middot; {r.belumAlokasi} belum dialokasikan{r.menunggu ? ` \u00b7 ${r.menunggu} menunggu persetujuan` : ''}</p>
                      </div>
                    </div>
                    <button onClick={() => { setTargetView('pantau'); setActiveTab('target'); }} className="shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold">Buka Pemantauan</button>
                  </div>
                );
              })()}
              {['admin', 'pimpinan'].includes(user.role) ? (
                <>
                  <div className="bg-teal-900 text-white rounded-2xl p-6 md:p-8 mb-8">
                    <div className="flex items-center gap-4 mb-6">
                      <div className="bg-teal-500/10 p-3 rounded-xl text-teal-300"><CalendarClock size={22}/></div>
                      <div>
                        <h3 className="font-semibold text-sm tracking-tight">Pengingat Kenaikan Gaji Berkala (KGB)</h3>
                        <p className="text-[10px] text-teal-300/70 mt-1">
                          {kgbReminderList.length > 0 ? `${kgbReminderList.length} pegawai perlu segera ditindaklanjuti` : "Tidak ada KGB yang perlu diproses saat ini"}
                        </p>
                      </div>
                    </div>
                    {kgbReminderList.length === 0 ? (
                      <p className="text-[10px] text-teal-300/50 text-center py-4">Pengingat akan muncul di sini otomatis begitu ada pegawai yang masuk masa proses (1 bulan sebelum jadwal KGB) atau sudah lewat jadwal.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {kgbReminderList.map(({ staff, kgb }, idx) => (
                          <div key={idx} className={`rounded-xl p-4 border ${kgb.level === 'lewat' ? 'bg-red-500/10 border-red-500/20' : 'bg-amber-500/10 border-amber-500/20'}`}>
                            <p className="font-semibold text-[11px] truncate">{staff.name}</p>
                            <p className={`text-[9px] font-semibold mt-1.5 ${kgb.level === 'lewat' ? 'text-red-300' : 'text-amber-300'}`}>
                              {kgb.level === 'lewat' ? `KGB ${kgb.kgbLabel} sudah lewat` : `Saatnya proses \u00b7 Jadwal ${kgb.kgbLabel}`}
                            </p>
                            {user.role === 'admin' && (
                              <button 
                                type="button"
                                onClick={() => handleProsesKGB(staff)}
                                className="mt-3 w-full text-[8px] font-semibold px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white transition-colors"
                              >
                                Tandai Selesai &middot; Jadwalkan +2 Tahun
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 mb-10">
                  {dashboardStats.staffSummary.map((s, i) => (
                    <div key={i} className="bg-slate-900 p-8 md:p-10 rounded-2xl md:rounded-2xl border border-slate-800 shadow-md flex flex-col items-center text-center group transition-all hover:border-indigo-500/50">
                      <div className="w-20 h-20 md:w-24 md:h-24 rounded-xl overflow-hidden mb-6 border-4 border-slate-800 shadow-lg bg-slate-800 flex-shrink-0">
                        {s.photoURL ? ( <img src={s.photoURL} alt={s.name} className="w-full h-full object-cover" />
                        ) : ( <div className="w-full h-full flex items-center justify-center bg-indigo-500/10 text-indigo-400"><User size={40} /></div> )}
                      </div>
                      <p className="font-semibold text-xl text-white mb-1 tracking-tight text-center">{s.name}</p>
                      
                      {/* MODIFIKASI: Keterangan Status Penilaian */}
                      <div className="flex flex-col gap-2 items-center mb-4">
                        <span className={`text-[9px] font-semibold px-4 py-1.5 rounded-full ${s.status === 'Selesai' ? 'bg-green-900/40 text-green-400' : 'bg-amber-900/40 text-amber-400'}`}>{s.status}</span>
                        {s.pimpinanSelesai && (
                           <span className="text-[7px] font-semibold px-3 py-1 bg-indigo-500 text-white rounded-full animate-pulse">Penilaian Pimpinan Selesai</span>
                        )}
                      </div>
                      
                      {/* MODIFIKASI: PROGRESS BAR (KHUSUS KETUA TIM) */}
                      <div className="w-full px-4 mb-6">
                         <div className="flex justify-between items-center mb-2">
                           <p className="text-[8px] font-semibold text-slate-500">Progres Ketua Tim</p>
                           <p className="text-[8px] font-semibold text-indigo-400">{s.progressPercent}%</p>
                         </div>
                         <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                           <div 
                            className="h-full bg-indigo-500 transition-all duration-1000" 
                            style={{ width: `${s.progressPercent}%` }}
                           ></div>
                         </div>
                      </div>

                      <div className="w-full grid grid-cols-2 gap-4 border-t border-slate-800 pt-6 mt-auto">
                        <div className="text-center">
                            <p className="text-[9px] font-semibold text-slate-500 mb-1">CKP ({getPeriodShortLabel(periodType)})</p>
                            <p className="text-3xl font-semibold text-white">{s.nilaiAkhir}</p>
                        </div>
                        <div className="text-center border-l border-slate-800">
                            <p className="text-[9px] font-semibold text-slate-500 mb-1">KJK ({getPeriodShortLabel(periodType)})</p>
                            <p className={`text-[11px] font-semibold mt-2 ${s.kjkMins === 0 ? 'text-green-400' : 'text-red-400'}`}>
                                {s.kjkMins === 0 ? "Sempurna 🌟" : formatKJKDisplay(s.kjkValue)}
                            </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                </>
              ) : (
                <div className="flex flex-col gap-8 mb-10">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="bg-slate-900 p-8 md:p-10 rounded-2xl md:rounded-2xl shadow-md border border-slate-800 flex flex-col items-center text-center">
                      <div className="bg-amber-500/10 p-5 rounded-xl mb-8"><TrendingUp size={32} className="text-amber-500"/></div>
                      <p className="text-slate-400 text-[10px] font-semibold mb-2 tracking-[0.2em] text-center">Bulan Ini: {dashboardStats.isFinal ? "Nilai Akhir" : "Estimasi Nilai"}</p>
                      <p className="text-6xl md:text-7xl font-semibold text-amber-500 tracking-tight mb-8 text-center">{dashboardStats.myNilaiAkhir}</p>
                      <div className="w-full border-t border-slate-800 pt-8 mt-auto flex flex-col items-center text-center text-slate-500">
                         <p className="text-[9px] font-semibold">{dashboardStats.myStatus}</p>
                         
                         {/* MODIFIKASI: LABEL KIRIM CKP UNTUK DINILAI */}
                         {dashboardStats.isAnyPending && (
                           <button 
                            onClick={handleSignalSelesai}
                            className="mt-4 flex items-center gap-3 bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-3 rounded-2xl font-semibold text-[10px] shadow-lg transition-all active:scale-95"
                           >
                            <Send size={14}/> KIRIM CKP UNTUK DINILAI
                           </button>
                         )}
                      </div>
                    </div>
                    <div className="bg-slate-900 p-8 md:p-10 rounded-2xl md:rounded-2xl shadow-md border border-slate-800 flex flex-col items-center text-center">
                      <div className="bg-indigo-500/10 p-5 rounded-xl mb-8"><Clock size={32} className="text-indigo-400"/></div>
                      <p className="text-slate-400 text-[10px] font-semibold mb-2 tracking-[0.2em] text-center">Bulan Ini: Kedisiplinan (KJK)</p>
                      <p className={`text-4xl font-semibold tracking-tight mb-4 text-center ${timeToMinutes(dashboardStats.myKJK) === 0 ? 'text-green-400' : 'text-red-400'}`}>
                          {formatKJKDisplay(dashboardStats.myKJK)}
                      </p>
                      <div className="w-full border-t border-slate-800 pt-8 mt-auto text-center">
                         <p className="text-[10px] font-semibold text-amber-400 tracking-tight leading-tight">
                           {timeToMinutes(dashboardStats.myKJK) === 0 ? getMotivation(user.name) : "Ayo tingkatkan kedisiplinan anda!"}
                         </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-indigo-600 p-10 rounded-2xl md:rounded-2xl shadow-md text-white flex flex-col md:flex-row items-center justify-between gap-8 border-b-8 border-indigo-800">
                    <div className="text-center md:text-left">
                        <p className="text-indigo-200 text-[10px] font-semibold mb-1">Akumulasi Kinerja Tahunan</p>
                        <h2 className="text-3xl font-semibold tracking-tight leading-none">REKAP TAHUN {selectedYear}</h2>
                    </div>
                    <div className="flex gap-12 text-center">
                        <div>
                           <p className="text-indigo-200 text-[8px] font-semibold mb-1">RATA-RATA CKP</p>
                           <p className="text-4xl font-semibold tracking-tight">{dashboardStats.myYearly}</p>
                        </div>
                        <div className="border-l border-indigo-500 pl-12">
                           <p className="text-indigo-200 text-[8px] font-semibold mb-1">Total KJK Tahunan</p>
                           <p className={`text-2xl font-semibold mt-1 ${timeToMinutes(dashboardStats.myYearlyKJK) === 0 ? 'text-green-300' : 'text-red-300'}`}>
                              {formatKJKDisplay(dashboardStats.myYearlyKJK)}
                           </p>
                        </div>
                    </div>
                  </div>

                  {/* RIWAYAT NILAI CKP & KJK PER BULAN */}
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                    <div className="p-6 md:p-8 border-b border-slate-100 flex items-center gap-4">
                      <div className="bg-indigo-50 p-3 rounded-xl text-indigo-600"><History size={20}/></div>
                      <div>
                        <h3 className="font-semibold text-slate-800 text-sm tracking-tight">Riwayat CKP & KJK Bulanan</h3>
                        <p className="text-[10px] text-slate-400 mt-1">Rekap nilai akhir dan kedisiplinan setiap bulan sepanjang tahun {selectedYear}</p>
                      </div>
                    </div>

                    {/* VERSI DESKTOP: TABEL */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-[9px] font-semibold text-slate-400">
                            <th className="p-4">Bulan</th>
                            <th className="p-4 text-center">Status</th>
                            <th className="p-4 text-center">Nilai CKP</th>
                            <th className="p-4 text-center">KJK</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {myMonthlyHistory.map((h) => (
                            <tr key={h.month} className={`${h.month === selectedMonth ? 'bg-indigo-50/60' : 'hover:bg-slate-50'} transition-all`}>
                              <td className="p-4 font-semibold text-slate-700 text-[11px]">
                                {h.namaBulan}
                                {h.month === selectedMonth && <span className="ml-2 text-[8px] font-semibold text-indigo-500 bg-indigo-100 px-2 py-0.5 rounded-full">Bulan Ini</span>}
                              </td>
                              <td className="p-4 text-center">
                                <span className={`text-[8px] font-semibold px-2.5 py-1 rounded-full ${h.statusText === 'Selesai' ? 'bg-green-100 text-green-600' : h.statusText === 'Proses' ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-400'}`}>
                                  {h.statusText}
                                </span>
                              </td>
                              <td className="p-4 text-center font-semibold text-[12px] text-slate-700">{h.ckpScore !== null ? h.ckpScore.toFixed(2) : '-'}</td>
                              <td className="p-4 text-center">
                                <span className={`text-[11px] font-semibold ${h.kjkMins === 0 && h.total > 0 ? 'text-green-600' : h.kjkMins > 0 ? 'text-red-500' : 'text-slate-300'}`}>
                                  {h.total > 0 ? formatKJKDisplay(h.kjkStr) : '-'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* VERSI MOBILE: KARTU */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {myMonthlyHistory.map((h) => (
                        <div key={h.month} className={`p-5 ${h.month === selectedMonth ? 'bg-indigo-50/60' : ''}`}>
                          <div className="flex items-center justify-between mb-3">
                            <p className="font-semibold text-slate-700 text-[12px] flex items-center gap-2">
                              {h.namaBulan}
                              {h.month === selectedMonth && <span className="text-[7px] font-semibold text-indigo-500 bg-indigo-100 px-2 py-0.5 rounded-full">Bulan Ini</span>}
                            </p>
                            <span className={`text-[8px] font-semibold px-2.5 py-1 rounded-full ${h.statusText === 'Selesai' ? 'bg-green-100 text-green-600' : h.statusText === 'Proses' ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-400'}`}>
                              {h.statusText}
                            </span>
                          </div>
                          <div className="flex items-center gap-8">
                            <div>
                              <p className="text-[8px] text-slate-400 font-semibold mb-0.5">Nilai CKP</p>
                              <p className="font-semibold text-[13px] text-slate-700">{h.ckpScore !== null ? h.ckpScore.toFixed(2) : '-'}</p>
                            </div>
                            <div>
                              <p className="text-[8px] text-slate-400 font-semibold mb-0.5">KJK</p>
                              <p className={`font-semibold text-[13px] ${h.kjkMins === 0 && h.total > 0 ? 'text-green-600' : h.kjkMins > 0 ? 'text-red-500' : 'text-slate-300'}`}>
                                {h.total > 0 ? formatKJKDisplay(h.kjkStr) : '-'}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

         {/* === START: MODUL PEGAWAI PRIMA (HANYA BAGIAN INI YANG DIUBAH) === */}
{/* === MODUL PEGAWAI PRIMA (START) === */}
{activeTab === 'prima' && (
  <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-10 pb-20">
    
    {/* 1. BAGIAN ADMIN & PIMPINAN (TOP 3 & MONITORING) */}
    {['admin', 'pimpinan'].includes(user.role) && (
      <div className="bg-slate-900 p-8 md:p-12 rounded-xl md:rounded-2xl text-white shadow-md border border-slate-800 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-600/10 blur-[100px] -z-10"></div>
        <div className="flex flex-col md:flex-row justify-between items-center gap-6 mb-12 text-center md:text-left">
          <div className="text-center md:text-left">
            <h2 className="text-2xl md:text-3xl font-semibold tracking-tight flex items-center justify-center md:justify-start gap-4">
              <Trophy className="text-amber-500" size={32} /> 
              Top 3 Kandidat Pegawai prima
            </h2>
            <p className="text-slate-400 text-[10px] font-semibold mt-2">{currentTW.toUpperCase()} {selectedYear}</p>
          </div>

          {user.role === 'admin' && (
            <div className="flex flex-wrap justify-center gap-3">
              <button onClick={exportKertasKerjaPrima} className="flex items-center gap-3 bg-green-600 text-white px-6 py-3 rounded-2xl font-semibold text-[10px] shadow-lg"><FileSpreadsheet size={16}/> Kertas Kerja</button>
              {/* Tombol Publish - Muncul jika belum dipublish */}
{!publishStatus[`${selectedYear}_${currentTW}`]?.isPublished ? (
  <button onClick={handlePublish} className="flex items-center gap-3 bg-indigo-600 text-white px-6 py-3 rounded-2xl font-semibold text-[10px] shadow-lg">
    <Megaphone size={16}/> Publish Pengumuman
  </button>
) : (
  /* Tombol Batal Publish - Muncul jika sudah dipublish */
  <button onClick={handleUnpublish} className="flex items-center gap-3 bg-red-600 text-white px-6 py-3 rounded-2xl font-semibold text-[10px] shadow-lg">
    <X size={16}/> Batalkan Pengumuman
  </button>
)}
              <button onClick={() => handleResetVotes()} className="flex items-center gap-3 bg-red-50/10 text-red-500 px-6 py-3 rounded-2xl font-semibold text-[10px] hover:bg-red-500 hover:text-white transition-all border border-red-500/20"><Trash2 size={16}/> Reset Voting</button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-12">
          {leaderboardData.slice(0, 3).map((staff, index) => {
            const isWinner = winners.some(w => w.username === staff.username && w.period === currentTW && w.year === selectedYear);
            return (
              <div key={index} className={`relative p-8 rounded-2xl border-2 flex flex-col items-center text-center transition-all ${isWinner ? 'border-amber-500 bg-slate-800/50 shadow-[0_0_30px_rgba(245,158,11,0.1)]' : 'border-slate-800 bg-slate-900/50'}`}>
                {index === 0 && <div className="absolute -top-4 -right-4 bg-amber-500 text-slate-900 w-12 h-12 rounded-full flex items-center justify-center shadow-lg transform rotate-12"><Star size={24} fill="currentColor"/></div>}
                <div className="w-24 h-24 rounded-xl overflow-hidden mb-6 border-4 border-slate-800 shadow-md bg-slate-800">
                  {staff.photoURL ? <img src={staff.photoURL} className="w-full h-full object-cover" alt={staff.name} /> : <div className="w-full h-full flex items-center justify-center text-indigo-400"><User size={40}/></div>}
                </div>
                <p className="font-semibold text-white text-sm tracking-tight mb-1">{staff.name}</p>
                <p className="text-indigo-400 font-semibold text-3xl mb-6 tracking-tight">{staff.finalScore}</p>
                {user.role === 'pimpinan' && (
                  <button onClick={() => handleSetWinner(staff)} className={`w-full py-4 rounded-2xl font-semibold text-[10px] transition-all ${isWinner ? 'bg-amber-500 text-slate-900 shadow-lg' : 'bg-white text-slate-900 border border-slate-200 hover:bg-amber-500 hover:text-slate-900'}`}>
                    {isWinner ? "🏆 PEMENANG TERPILIH" : "TETAPKAN PEMENANG"}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* MONITORING PARTISIPASI (KHUSUS ADMIN) */}
        {user.role === 'admin' && (
          <div className="mt-12 pt-12 border-t border-slate-800">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
              <div className="flex items-center gap-4">
                <ClipboardCheck size={24} className="text-indigo-400" />
                <div>
                  <h3 className="font-semibold text-sm tracking-tight">Monitoring Partisipasi</h3>
                  <p className="text-[10px] text-slate-500 mt-1">
                    {primaMonitoringData.filter(r => r.isComplete).length} dari {primaMonitoringData.length} pegawai aktif sudah menyelesaikan penilaian
                  </p>
                </div>
              </div>
              <div className="w-full md:w-56 h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-green-500 rounded-full transition-all"
                  style={{ width: `${primaMonitoringData.length ? Math.round((primaMonitoringData.filter(r => r.isComplete).length / primaMonitoringData.length) * 100) : 0}%` }}
                ></div>
              </div>
            </div>
            <div className="space-y-3">
              {primaMonitoringData.length === 0 ? (
                <p className="text-[10px] text-slate-500 text-center py-8">Belum ada pegawai aktif untuk dipantau.</p>
              ) : (
                primaMonitoringData.map(({ staff, votesDone, totalRekan, isComplete }, idx) => (
                  <div key={idx} className="flex items-center gap-4 bg-slate-800/30 border border-slate-800 rounded-xl p-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-3 mb-2">
                        <p className="font-semibold text-[11px] truncate">{staff.name}</p>
                        <span className={`shrink-0 text-[8px] font-semibold px-3 py-1 rounded-full ${isComplete ? 'bg-green-500/10 text-green-400' : 'bg-amber-500/10 text-amber-400'}`}>
                          {isComplete ? "Lengkap" : "Proses"}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${isComplete ? 'bg-green-500' : 'bg-amber-500'}`} style={{ width: `${totalRekan ? Math.min(100, Math.round((votesDone / totalRekan) * 100)) : 100}%` }}></div>
                        </div>
                        <span className="text-[9px] font-semibold text-slate-400 shrink-0">{votesDone} / {totalRekan} Rekan</span>
                      </div>
                    </div>
                    {votesDone > 0 && (
                      <button onClick={() => handleResetVotes(null, staff.username)} className="shrink-0 text-[8px] font-semibold text-red-500 hover:text-red-400 underline">Reset</button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    )}

    {/* 1b. TEMPAT ADMIN & PIMPINAN: ETALASE PENGUMUMAN JUARA (terpisah dari panel Top 3 & Monitoring) */}
    {['admin', 'pimpinan'].includes(user.role) && championGalleryJSX}

    {/* 2. BAGIAN PEGAWAI & KETUA TIM: wadah pajangan hasil tiap triwulan + proses penilaian hanya saat waktunya */}
    {user.role !== 'admin' && user.role !== 'pimpinan' && (
      <div className="space-y-8">
        {championGalleryJSX}

        {voteWindow.active && (
          <div className="bg-white p-8 md:p-12 rounded-2xl shadow-sm border border-slate-100">
            <div className="flex items-center gap-6 mb-12 text-left">
              <div className="bg-indigo-50 p-5 rounded-xl text-indigo-600"><Award size={40}/></div>
              <div className="">
                <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">Penilaian Pegawai Prima {voteWindow.period.toUpperCase()} {voteWindow.evalYear}</h2>
                <p className="text-slate-400 text-[10px] font-semibold mt-1">Beri Nilai Objektif Rekan Kerja Anda</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {users.filter(u => u.username !== user.username && !['admin', 'pimpinan'].includes(u.role) && (u.status || 'aktif').toLowerCase() !== 'nonaktif').map((staff, idx) => {
                const hasVoted = nilai360.some(v => v.reviewerId === user.username && v.targetUserId === staff.username && v.period === voteWindow.period && v.year === voteWindow.evalYear);
                return (
                  <div key={idx} className="bg-slate-50 p-8 rounded-2xl border border-slate-100 flex flex-col items-center text-center">
                    <div className="w-20 h-20 rounded-lg overflow-hidden mb-6 bg-white border">
                      {staff.photoURL ? <img src={staff.photoURL} alt={staff.name} className="w-full h-full object-cover" /> : <User size={32} className="text-slate-300 mt-6"/>}
                    </div>
                    <p className="font-semibold text-slate-800 text-xs mb-6">{staff.name}</p>
                    {hasVoted ? (
                      <div className="w-full py-4 bg-green-50 text-green-600 rounded-2xl font-semibold text-[10px] text-center">Selesai</div>
                    ) : (
                      <button onClick={() => { setSelectedStaffForVote(staff); setshowPenilaianModal(true); }} className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-semibold text-[10px]">Nilai Rekan</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    )}
  </div>
)}
{/* === MODUL PEGAWAI PRIMA (END) - SEKARANG TERKUNCI RAPAT === */}

          {activeTab === 'kjk_management' && user.role === 'admin' && (
            <div className="animate-in slide-in-from-bottom-4 duration-500 mb-10">
                <div className="bg-white rounded-2xl shadow-sm border p-8 md:p-12 mb-8 text-center md:text-left">
                    <div className="flex flex-col md:flex-row items-center gap-8">
                        <div className="w-24 h-24 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 shadow-inner">
                            <FileSpreadsheet size={40} />
                        </div>
                        <div className="flex-1">
                            <h2 className="text-2xl font-semibold text-slate-800 tracking-tight mb-2">Upload Data KJK Bulanan</h2>
                            <p className="text-[11px] text-slate-400 font-bold mb-6">Import data Kekurangan Jam Kerja pegawai dari Excel (Format: No | Nama | KJK hh:mm)</p>
                            <div className="flex flex-col sm:flex-row gap-3">
                              <label className="bg-slate-900 text-white px-8 py-4 rounded-2xl font-semibold text-[10px] cursor-pointer inline-flex items-center justify-center gap-3 transition-all active:scale-95 shadow-lg">
                                  <Plus size={16}/> Pilih File Excel
                                  <input type="file" accept=".xlsx, .xls" onChange={handleUploadKJK} className="hidden" />
                              </label>
                              <button 
                                type="button"
                                onClick={exportRekapKJKTahunan}
                                className="bg-green-600 text-white px-8 py-4 rounded-2xl font-semibold text-[10px] inline-flex items-center justify-center gap-3 transition-all active:scale-95 shadow-lg"
                              >
                                <Download size={16}/> Cetak Rekap KJK Tahunan
                              </button>
                              <button 
                                type="button"
                                onClick={handleRepairKJKLinks}
                                className="bg-amber-500 text-white px-8 py-4 rounded-2xl font-semibold text-[10px] inline-flex items-center justify-center gap-3 transition-all active:scale-95 shadow-lg"
                              >
                                <RotateCcw size={16}/> Perbaiki Tautan Data KJK Lama
                              </button>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="hidden md:block bg-white rounded-2xl shadow-sm border overflow-hidden p-0">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-slate-100 border-b text-[9px] font-semibold text-slate-500 sticky top-0 z-20">
                            <tr>
                                <th className="p-4 w-12 text-center">No</th>
                                <th className="p-4">Nama Pegawai</th>
                                <th className="p-4 text-center">Bulan/Tahun</th>
                                <th className="p-4 text-center">Total KJK</th>
                                <th className="p-4 text-center">Aksi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {kjkData.filter(k => k.month === selectedMonth && k.year === selectedYear).length === 0 ? (
                                <tr><td colSpan="5" className="p-10 text-center text-slate-400 font-bold text-[10px]">Belum ada data KJK terupload periode ini</td></tr>
                            ) : (
                                kjkData.filter(k => k.month === selectedMonth && k.year === selectedYear).map((k, idx) => (
                                    <tr key={k.id} className="hover:bg-slate-50">
                                        <td className="p-4 font-bold text-slate-400 text-center">{idx + 1}</td>
                                        <td className="p-4 font-semibold text-slate-800">{k.nama}</td>
                                        <td className="p-4 text-center font-bold text-slate-500">{selectedMonth} / {selectedYear}</td>
                                        <td className="p-4 text-center">
                                            <span className={`font-semibold text-[10px] px-3 py-1 rounded-full ${timeToMinutes(k.kjkValue) === 0 ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
                                                {formatKJKDisplay(k.kjkValue)}
                                            </span>
                                        </td>
                                        <td className="p-4 text-center">
                                            <button onClick={() => safeDeleteDoc(doc(db, "kjk", k.id))} className="text-red-400 hover:text-red-600 transition-all"><Trash2 size={16}/></button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                <div className="md:hidden space-y-4">
                    {kjkData.filter(k => k.month === selectedMonth && k.year === selectedYear).map((k, idx) => (
                        <div key={k.id} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex justify-between items-center">
                            <div className="">
                                <p className="text-[10px] font-semibold text-indigo-600 mb-1">#{idx+1} - {selectedMonth}/{selectedYear}</p>
                                <h3 className="font-semibold text-slate-800 text-xs">{k.nama}</h3>
                                <p className={`text-[10px] font-semibold mt-2 ${timeToMinutes(k.kjkValue) === 0 ? 'text-green-600' : 'text-red-400'}`}>
                                    KJK: {formatKJKDisplay(k.kjkValue)}
                                </p>
                            </div>
                            <button onClick={() => safeDeleteDoc(doc(db, "kjk", k.id))} className="p-4 bg-red-50 text-red-400 rounded-2xl"><Trash2 size={18}/></button>
                        </div>
                    ))}
                </div>
            </div>
          )}

          {activeTab === 'bukti_dukung' && (
            <div className="animate-in slide-in-from-bottom-4 duration-500 mb-10">
                {selectedYear >= 2027 && (
                  <div className="mb-4 bg-sky-50 border border-sky-200 rounded-2xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <p className="text-[11px] text-sky-800 font-semibold">Mulai 2027 bukti dukung diisi langsung di Entri Pekerjaan (satu link per pekerjaan). Menu Bukti Dukung hanya dipakai untuk periode 2026.</p>
                    <button onClick={() => setActiveTab('laporan')} className="shrink-0 bg-sky-600 hover:bg-sky-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold">Buka Entri Pekerjaan</button>
                  </div>
                )}
                {['admin', 'pimpinan', 'ketua'].includes(user.role) && (
                  <div className="md:hidden flex flex-col gap-3 mb-6">
                    <select className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-semibold text-[12px] text-slate-600 shadow-sm outline-none" value={filterStaffName} onChange={e => setFilterStaffName(e.target.value)}>
                      <option value="Semua">Data Saya</option>
                     {users.filter(u => !['admin', 'pimpinan'].includes(u.role) && u.status !== 'nonaktif' && u.status !== 'Nonaktif').map(u => <option key={u.firestoreId} value={u.name}>{u.name}</option>)}
                    </select>
                  </div>
                )}
                <div className="hidden md:block bg-white rounded-2xl shadow-sm border overflow-hidden p-0">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 border-b text-[9px] font-semibold text-slate-500 sticky top-0 z-20">
                      <tr>
                        <th className="p-4 w-12 text-center">No</th>
                        <th className="p-4">Uraian Pekerjaan</th>
                        <th className="p-4 text-center">Status</th>
                        <th className="p-4 text-center">Link Bukti Dukung (Google Drive)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {currentFilteredReports.length === 0 ? (
                        <tr><td colSpan="4" className="p-10 text-center text-slate-400 font-bold text-[10px]">Tidak ada data untuk periode ini</td></tr>
                      ) : (
                        currentFilteredReports.map((r, idx) => (
                          <React.Fragment key={r.id}>
                          {periodType !== 'monthly' && (idx === 0 || r.month !== currentFilteredReports[idx - 1].month) && (
                            <tr>
                              <td colSpan={4} className="px-4 py-2.5 bg-indigo-50 text-[10px] font-semibold text-indigo-700">
                                {["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"][r.month - 1]} {r.year}
                              </td>
                            </tr>
                          )}
                          <tr className="hover:bg-slate-50 transition-all group">
                            <td className="p-4 font-bold text-slate-400 text-center">{idx + 1}</td>
                            <td className="p-4">
                              <div className="flex items-center gap-1.5 mb-1">
                                <p className="font-semibold text-[12px] text-slate-800 tracking-tight leading-none">{r.title}</p>
                                <button onClick={() => copyTextToClipboard(r.title, 'Uraian Kegiatan')} className="text-slate-300 hover:text-indigo-600 shrink-0" title="Salin uraian"><Copy size={12}/></button>
                              </div>
                              <span className="text-indigo-600 text-[8px] font-semibold bg-indigo-50 px-2 py-0.5 rounded-lg">{currentNameById[r.userId] || r.userName}</span>{r.targetTimId && <span className="ml-1 text-[8px] font-semibold bg-sky-50 text-sky-700 px-2 py-0.5 rounded-lg">{r.jenisTarget === 'adhoc' ? 'Adhoc' : 'Target'} {r.timNama || 'Tim'}</span>}{r.tenggat && <span className="ml-1 text-[8px] font-semibold bg-amber-50 text-amber-700 px-2 py-0.5 rounded-lg">Tenggat {formatTglPendek(r.tenggat)}</span>}
                            </td>
                            <td className="p-4 text-center">
                               <span className={`text-[8px] font-semibold px-2 py-1 rounded-md ${r.status === 'selesai' ? 'bg-green-100 text-green-600' : 'bg-amber-100 text-amber-600'}`}>{r.status.replace('_', ' ')}</span>
                            </td>
                            <td className="p-4">
                               <div className="flex flex-col md:flex-row items-center gap-2">
                                  {r.userId === user.username ? (
                                    <div className="flex items-center gap-2 w-full max-md:max-w-md">
                                       <input 
                                         type="url" 
                                         placeholder="Paste Link Drive..." 
                                         className="flex-1 p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold text-[10px]"
                                         value={tempLinks[r.id] || r.linkDrive || ''}
                                         onChange={(e) => setTempLinks({...tempLinks, [r.id]: e.target.value})}
                                       />
                                       <button onClick={() => handleUpdateLinkDrive(r.id)} className="p-3 bg-indigo-600 text-white rounded-xl shadow-md active:scale-95 transition-all"><CheckCircle2 size={16}/></button>
                                    </div>
                                  ) : null}
                                  {r.linkDrive && (
                                      <div className="flex items-center gap-2">
                                          <a href={r.linkDrive} target="_blank" rel="noopener noreferrer" className="p-3 bg-green-50 text-green-600 rounded-xl flex items-center gap-2 font-semibold text-[10px] shadow-sm"><ExternalLink size={14}/> Buka</a>
                                          <button onClick={() => {navigator.clipboard.writeText(r.linkDrive); alert("Link berhasil disalin!");}} className="p-3 bg-slate-100 text-slate-600 rounded-xl flex items-center gap-2 font-semibold text-[10px] shadow-sm"><Copy size={14}/> Salin</button>
                                      </div>
                                  )}
                               </div>
                            </td>
                          </tr>
                          </React.Fragment>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="md:hidden space-y-4">
                  {currentFilteredReports.length === 0 ? (
                    <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-200 text-center">
                        <p className="text-[10px] font-semibold text-slate-400">Tidak ada data lapor</p>
                    </div>
                  ) : (
                    currentFilteredReports.map((r, idx) => (
                      <React.Fragment key={r.id}>
                      {periodType !== 'monthly' && (idx === 0 || r.month !== currentFilteredReports[idx - 1].month) && (
                        <p className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-4 py-2 rounded-lg mt-2 first:mt-0">
                          {["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"][r.month - 1]} {r.year}
                        </p>
                      )}
                      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                         <div className="flex justify-between items-center mb-4">
                            <span className="text-[10px] font-semibold text-indigo-600">No. {idx + 1}</span>
                            <span className={`text-[8px] font-semibold px-2 py-1 rounded-md ${r.status === 'selesai' ? 'bg-green-100 text-green-600' : 'bg-amber-100 text-amber-600'}`}>{r.status.replace('_', ' ')}</span>
                         </div>
                         <div className="flex items-start gap-1.5 mb-2">
                          <h3 className="font-semibold text-slate-800 text-xs leading-tight flex-1">{r.title}</h3>
                          <button onClick={() => copyTextToClipboard(r.title, 'Uraian Kegiatan')} className="text-slate-300 hover:text-indigo-600 shrink-0" title="Salin uraian"><Copy size={13}/></button>
                        </div>
                         <p className="text-[9px] text-indigo-600 font-bold mb-6">Oleh: {currentNameById[r.userId] || r.userName}</p>
                         <div className="space-y-4 pt-4 border-t">
                            {r.userId === user.username && (
                               <div className="flex items-center gap-2">
                                  <input 
                                    type="url" 
                                    placeholder="Paste Link Drive..." 
                                    className="flex-1 p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none font-bold text-[10px]"
                                    value={tempLinks[r.id] || r.linkDrive || ''}
                                    onChange={(e) => setTempLinks({...tempLinks, [r.id]: e.target.value})}
                                  />
                                  <button onClick={() => handleUpdateLinkDrive(r.id)} className="p-4 bg-indigo-600 text-white rounded-2xl shadow-lg active:scale-95 transition-all"><CheckCircle2 size={18}/></button>
                               </div>
                            )}
                            {r.linkDrive && (
                               <div className="grid grid-cols-2 gap-3">
                                  <a href={r.linkDrive} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 p-4 bg-green-50 text-green-600 rounded-2xl font-semibold text-[10px] shadow-sm"><ExternalLink size={16}/> Buka</a>
                                  <button onClick={() => {navigator.clipboard.writeText(r.linkDrive); alert("Link berhasil disalin!");}} className="flex items-center justify-center gap-2 p-4 bg-slate-100 text-slate-600 rounded-2xl font-semibold text-[10px] shadow-sm"><Copy size={16}/> Salin</button>
                               </div>
                            )}
                         </div>
                      </div>
                      </React.Fragment>
                    ))
                  )}
                </div>
            </div>
          )}

        {/* === MENU BARU (2027): TARGET KERJA TIM — Tahap 1: Data Tim & Target Bulanan === */}
        {activeTab === 'target' && (() => {
          const namaBulanT = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
          const ym = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
          const periodeLabelT = `${namaBulanT[selectedMonth - 1]} ${selectedYear}`;
          const berlaku = ym >= TARGET_TIM_MULAI;
          const isAdmin = user.role === 'admin', isPimpinan = user.role === 'pimpinan' || user.role === 'admin'; // isPimpinan = boleh memutuskan (Admin ikut)
          const gantiBulanT = (delta) => { const d = new Date(selectedYear, selectedMonth - 1 + delta, 1); setSelectedMonth(d.getMonth() + 1); setSelectedYear(d.getFullYear()); };
          const timTampil = (isAdmin || isPimpinan) ? timAktif : [...timSayaPimpin, ...timSayaIkuti.filter(t => !timSayaPimpin.includes(t))];
          const kandidat = users.filter(u => u.role !== 'admin' && u.status !== 'nonaktif' && u.status !== 'Nonaktif').sort((a, b) => (a.name || '').localeCompare(b.name || ''));
          const inputCls = "w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-400";
          const urutTarget = (a, b) => ((a.jenis === 'adhoc') - (b.jenis === 'adhoc')) || (((a.createdAt && a.createdAt.seconds) || 0) - ((b.createdAt && b.createdAt.seconds) || 0));
          const semuaBulanIni = targetTim.filter(t => t.ym === ym && timTampil.some(x => x.id === t.timId));
          return (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20 max-w-5xl mx-auto">
              {/* JUDUL & BULAN */}
              <div className="bg-slate-900 text-white rounded-2xl p-6 md:p-8 mb-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                  <div className="flex items-center gap-4">
                    <div className="bg-indigo-500/10 p-3 rounded-xl text-indigo-300"><Target size={22}/></div>
                    <div>
                      <h3 className="font-semibold text-sm tracking-tight">Target Kerja Tim</h3>
                      <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">Ketua Tim membentuk timnya &amp; menyusun target bulanan (rutin &amp; tambahan/adhoc), lalu disetujui Pimpinan. Berlaku mulai Januari 2027.</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => gantiBulanT(-1)} className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg"><ChevronLeft size={16}/></button>
                    <span className="text-xs font-semibold min-w-[120px] text-center">{periodeLabelT}</span>
                    <button onClick={() => gantiBulanT(1)} className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg"><ChevronRight size={16}/></button>
                  </div>
                </div>
              </div>

              {/* PILIHAN TAMPILAN */}
              <div className="flex gap-2 mb-6 bg-white p-1.5 rounded-xl border border-slate-100 shadow-sm w-fit">
                <button onClick={() => setTargetView('target')} className={`px-4 py-2 rounded-lg text-[11px] font-semibold ${targetView !== 'tim' && targetView !== 'pantau' && targetView !== 'jadwal' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>Target Bulanan</button>
                <button onClick={() => setTargetView('tim')} className={`px-4 py-2 rounded-lg text-[11px] font-semibold ${targetView === 'tim' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>Data Tim</button>
                <button onClick={() => setTargetView('pantau')} className={`px-4 py-2 rounded-lg text-[11px] font-semibold ${targetView === 'pantau' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>Pemantauan</button>
                {(isAdmin || isPimpinan || sayaKetuaRole) && <button onClick={() => setTargetView('jadwal')} className={`px-4 py-2 rounded-lg text-[11px] font-semibold ${targetView === 'jadwal' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>Jadwal Antar Tim</button>}
              </div>

              {/* ================= TAHAP 3B: PEMANTAUAN BERTINGKAT ================= */}
              {targetView === 'pantau' && (() => {
                if (!berlaku) return (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <p className="text-[11px] text-amber-800 font-semibold">Pemantauan Target Kerja Tim berlaku mulai Januari 2027.</p>
                    <button onClick={() => { setSelectedYear(2027); setSelectedMonth(1); }} className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold">Buka Januari 2027</button>
                  </div>
                );
                const tims = timTerlihatUntukSaya();
                const R = ringkasanTargetBulan(ym, tims);
                const repBulan = reports.filter(r => Number(r.month) === selectedMonth && Number(r.year) === selectedYear);
                const orang = [];
                tims.forEach(t => [t.ketua, ...(t.anggota || [])].forEach(un => { if (un && !orang.includes(un)) orang.push(un); }));
                const beban = orang.map(un => {
                  const rs = repBulan.filter(r => r.userId === un);
                  const dariTarget = rs.filter(r => r.targetTimId);
                  const cap = dariTarget.length ? Math.round(dariTarget.reduce((n, r) => n + (Number(r.target) > 0 ? Math.min(100, (Number(r.realisasi) || 0) / Number(r.target) * 100) : 0), 0) / dariTarget.length) : null;
                  return { un, nama: namaPegawai(un), jumlahTim: tims.filter(t => t.ketua === un || (t.anggota || []).includes(un)).length, pekerjaan: dariTarget.length, cap, luar: rs.length - dariTarget.length };
                }).sort((a, b) => b.pekerjaan - a.pekerjaan || a.nama.localeCompare(b.nama));
                const bar = (p) => <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${p >= 100 ? 'bg-green-500' : p >= 50 ? 'bg-indigo-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(100, p)}%` }}></div></div>;
                const tile = (label, nilai, sub, warna = 'text-slate-800') => (
                  <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                    <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-wide">{label}</p>
                    <p className={`text-xl font-semibold mt-1 ${warna}`}>{nilai}</p>
                    {sub && <p className="text-[9px] text-slate-400 mt-0.5">{sub}</p>}
                  </div>
                );
                return (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                      {tile('Capaian rata-rata', `${R.capaian}%`, 'dari target disetujui', 'text-indigo-700')}
                      {tile('Target disetujui', R.jumlahTarget, `${R.rutin} rutin · ${R.adhoc} adhoc`)}
                      {tile('Selesai 100%', R.selesai, `dari ${R.jumlahTarget} target`, 'text-green-700')}
                      {tile('Belum dialokasikan', R.belumAlokasi, 'perlu tindakan ketua tim', R.belumAlokasi ? 'text-red-600' : 'text-slate-800')}
                      {tile('Menunggu persetujuan', R.menunggu, 'target diajukan', R.menunggu ? 'text-amber-600' : 'text-slate-800')}
                    </div>

                    {tims.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center"><p className="text-[11px] font-semibold text-slate-400">Belum ada tim untuk dipantau.</p></div>
                    ) : tims.map(tim => {
                      const rt = ringkasanTargetBulan(ym, [tim]);
                      return (
                        <details key={tim.id} className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden group" open={tims.length <= 3}>
                          <summary className="px-5 md:px-6 py-4 cursor-pointer list-none flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-800 flex items-center gap-2"><Network size={14} className="text-indigo-500"/> {tim.nama}</p>
                              <p className="text-[9px] text-slate-400 mt-0.5">Ketua: {namaPegawai(tim.ketua)} &middot; {rt.jumlahTarget} target ({rt.rutin} rutin, {rt.adhoc} adhoc){rt.belumAlokasi ? ` \u00b7 ${rt.belumAlokasi} belum dialokasikan` : ''}{rt.menunggu ? ` \u00b7 ${rt.menunggu} menunggu persetujuan` : ''}</p>
                            </div>
                            <div className="w-full md:w-56 shrink-0">
                              <div className="flex justify-between text-[10px] mb-1"><span className="text-slate-500">Capaian tim</span><span className="font-semibold text-slate-800">{rt.capaian}%</span></div>
                              {bar(rt.capaian)}
                            </div>
                          </summary>
                          {rt.target.length === 0 ? (
                            <p className="px-6 py-6 text-[11px] text-slate-400 text-center">Belum ada target disetujui bulan ini.</p>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {[...rt.target].sort((a, b) => persenTarget(a) - persenTarget(b)).map(t => {
                                const alok = t.alokasi || {};
                                const p = persenTarget(t);
                                return (
                                  <div key={t.id} className="px-5 md:px-6 py-3">
                                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                                      <p className="text-[11px] text-slate-700 font-medium">{t.uraian} <span className={`ml-1 text-[8px] font-semibold px-1.5 py-0.5 rounded ${t.jenis === 'adhoc' ? 'bg-purple-100 text-purple-700' : 'bg-sky-100 text-sky-700'}`}>{t.jenis === 'adhoc' ? 'Adhoc' : 'Rutin'}</span></p>
                                      <div className="w-full md:w-56 shrink-0">
                                        <div className="flex justify-between text-[10px] mb-1"><span className="text-slate-500">{realisasiTarget(t)} / {t.volume} {t.satuan}</span><span className="font-semibold">{p}%</span></div>
                                        {bar(p)}
                                      </div>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                                      {Object.keys(alok).length === 0 ? <span className="text-[9px] font-semibold text-red-600">Belum dialokasikan</span> : Object.entries(alok).map(([un, v]) => {
                                        const r = laporanDariTarget(t).find(x => x.userId === un);
                                        const real = r ? Number(r.realisasi) || 0 : 0;
                                        return <span key={un} className={`text-[9px] px-2 py-0.5 rounded-full ${real >= Number(v) ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-600'}`}>{namaPegawai(un)}: {real}/{v}</span>;
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </details>
                      );
                    })}

                    <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                      <div className="px-5 md:px-6 py-4 bg-slate-50 border-b border-slate-100">
                        <p className="text-xs font-semibold text-slate-800 flex items-center gap-2"><Users size={14} className="text-indigo-500"/> Beban Kerja Anggota — {periodeLabelT}</p>
                        <p className="text-[9px] text-slate-400 mt-0.5">Jumlah pekerjaan dari alokasi target tim dan rata-rata capaiannya.</p>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left min-w-[560px]">
                          <thead><tr className="text-[9px] font-semibold text-slate-400 border-b border-slate-100"><th className="px-5 py-3">Pegawai</th><th className="px-3 py-3 text-center">Tim</th><th className="px-3 py-3 text-center">Pekerjaan dari target</th><th className="px-3 py-3">Capaian rata-rata</th><th className="px-3 py-3 text-center">Di luar target</th></tr></thead>
                          <tbody>
                            {beban.map(b => (
                              <tr key={b.un} className="border-b border-slate-50 text-[11px]">
                                <td className="px-5 py-2.5 text-slate-700 font-medium">{b.nama}</td>
                                <td className="px-3 py-2.5 text-center text-slate-600">{b.jumlahTim}</td>
                                <td className="px-3 py-2.5 text-center">{b.pekerjaan === 0 ? <span className="text-[9px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">Belum ada</span> : <span className="font-semibold text-slate-800">{b.pekerjaan}</span>}</td>
                                <td className="px-3 py-2.5 w-48">{b.cap === null ? <span className="text-slate-300">-</span> : <div className="flex items-center gap-2"><div className="flex-1">{bar(b.cap)}</div><span className="text-[10px] font-semibold w-9 text-right">{b.cap}%</span></div>}</td>
                                <td className="px-3 py-2.5 text-center">{b.luar > 0 ? <span className="text-[9px] font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded">{b.luar}</span> : <span className="text-slate-300">0</span>}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })()}
              {/* ================= JADWAL ANTAR TIM (Pimpinan, Admin, Ketua Tim) ================= */}
              {targetView === 'jadwal' && (() => {
                if (!(isAdmin || isPimpinan || sayaKetuaRole)) return null;
                if (!berlaku) return (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <p className="text-[11px] text-amber-800 font-semibold">Jadwal Antar Tim berlaku mulai Januari 2027.</p>
                    <button onClick={() => { setSelectedYear(2027); setSelectedMonth(1); }} className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold">Buka Januari 2027</button>
                  </div>
                );
                const nHari = new Date(selectedYear, selectedMonth, 0).getDate();
                const tglList = Array.from({ length: nHari }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
                const timFilter = jadwalFilterTim === 'semua' ? timAktif : timAktif.filter(t => t.id === jadwalFilterTim);
                const orang = [];
                timFilter.forEach(t => [t.ketua, ...(t.anggota || [])].forEach(un => { if (un && !orang.includes(un)) orang.push(un); }));
                orang.sort((a, b) => namaPegawai(a).localeCompare(namaPegawai(b)));
                const agBulan = agendas.filter(a => (a.date || '').startsWith(ym) && orang.includes(a.userId));
                const hariSingkat = ['M', 'S', 'S', 'R', 'K', 'J', 'S'];
                const pilihList = jadwalPilih ? agBulan.filter(a => a.userId === jadwalPilih.un && a.date === jadwalPilih.tgl) : [];
                return (
                  <div className="space-y-4">
                    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {timAktif.map(t => <span key={t.id} className="flex items-center gap-1.5 text-[10px] text-slate-600"><span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: warnaTim(t.id) }}></span>{t.nama}</span>)}
                        <span className="flex items-center gap-1.5 text-[10px] text-slate-600"><span className="w-2.5 h-2.5 rounded-full bg-slate-400"></span>Di luar target</span>
                      </div>
                      <select value={jadwalFilterTim} onChange={e => { setJadwalFilterTim(e.target.value); setJadwalPilih(null); }} className="p-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 outline-none">
                        <option value="semua">Semua tim</option>
                        {timAktif.map(t => <option key={t.id} value={t.id}>{t.nama}</option>)}
                      </select>
                    </div>
                    <p className="text-[10px] text-slate-500">Titik berwarna = tim pemilik pekerjaan pada hari itu; angka = jumlah pekerjaan (latar merah = padat, {BATAS_PADAT_HARIAN} atau lebih). Saat memilih satu tim, beban dari tim lain tetap ditampilkan agar pembagian waktu antartim terlihat. Klik sel untuk melihat rinciannya.</p>
                    {orang.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center"><p className="text-[11px] font-semibold text-slate-400">Belum ada anggota tim.</p></div>
                    ) : (
                      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
                        <table className="text-left border-collapse">
                          <thead>
                            <tr className="text-[9px] text-slate-400">
                              <th className="sticky left-0 z-10 bg-white px-3 py-2 min-w-[150px] font-semibold">Pegawai</th>
                              {tglList.map(tg => { const d = new Date(tg + 'T00:00:00'); const libur = isHariLiburLembur(tg); return (
                                <th key={tg} className={`px-0.5 py-1 text-center font-semibold w-8 ${libur ? 'bg-slate-100 text-slate-400' : ''}`}><div>{hariSingkat[d.getDay()]}</div><div className="text-slate-600">{d.getDate()}</div></th>
                              ); })}
                            </tr>
                          </thead>
                          <tbody>
                            {orang.map(un => (
                              <tr key={un} className="border-t border-slate-100">
                                <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-[10px] font-semibold text-slate-700 whitespace-nowrap">{namaPegawai(un)}</td>
                                {tglList.map(tg => {
                                  const isi = agBulan.filter(a => a.userId === un && a.date === tg);
                                  const libur = isHariLiburLembur(tg);
                                  const n = new Set(isi.map(a => a.reportId || a.id)).size;
                                  const warna = [...new Set(isi.map(a => a.timId || '__luar'))];
                                  const aktif = jadwalPilih && jadwalPilih.un === un && jadwalPilih.tgl === tg;
                                  return (
                                    <td key={tg} onClick={() => n && setJadwalPilih({ un, tgl: tg })}
                                      className={`h-9 w-8 text-center align-middle border-l border-slate-50 ${n ? 'cursor-pointer hover:bg-indigo-50' : ''} ${aktif ? 'ring-2 ring-indigo-500 ring-inset' : ''} ${n >= BATAS_PADAT_HARIAN ? 'bg-red-50' : libur ? 'bg-slate-50' : ''}`}>
                                      {n > 0 && (
                                        <div className="flex flex-col items-center gap-0.5">
                                          <div className="flex gap-0.5">{warna.slice(0, 3).map(w => <span key={w} className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: w === '__luar' ? '#94a3b8' : warnaTim(w) }}></span>)}</div>
                                          <span className={`text-[8px] font-bold ${n >= BATAS_PADAT_HARIAN ? 'text-red-600' : 'text-slate-500'}`}>{n}</span>
                                        </div>
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {jadwalPilih && (
                      <div className="bg-white rounded-2xl border border-indigo-100 shadow-sm p-4">
                        <div className="flex items-center justify-between gap-3 mb-2">
                          <p className="text-[11px] font-semibold text-slate-800">{namaPegawai(jadwalPilih.un)} &middot; {formatTanggalPanjang(jadwalPilih.tgl)}</p>
                          <button onClick={() => setJadwalPilih(null)} className="text-slate-400 hover:text-slate-600"><X size={14}/></button>
                        </div>
                        <div className="space-y-1.5">
                          {pilihList.map(a => (
                            <div key={a.id} className="flex items-start gap-2 text-[11px] text-slate-700">
                              <span className="w-2 h-2 rounded-full mt-1 shrink-0" style={{ backgroundColor: a.timId ? warnaTim(a.timId) : '#94a3b8' }}></span>
                              <span className="flex-1">{a.taskName} <span className="text-slate-400">&middot; {a.timNama || 'Di luar target'}{a.volume ? ` \u00b7 ${a.volume} ${a.satuan || ''}` : ''}</span>{a.isLembur && <span className="ml-1 text-[8px] font-semibold bg-amber-500 text-white px-1.5 py-0.5 rounded">LEMBUR</span>}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
              {targetView === 'pantau' || targetView === 'jadwal' ? null : targetView === 'tim' ? (
                /* ================= DATA TIM ================= */
                <div className="space-y-6">
                  {(isAdmin || sayaKetuaRole) && !timForm && (
                    <button onClick={() => setTimForm({ nama: '', ketua: isAdmin ? '' : user.username, anggota: [], iku: [], aktif: true })} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2"><Plus size={14}/> Buat Tim</button>
                  )}
                  {!isAdmin && !sayaKetuaRole && (
                    <p className="text-[10px] text-slate-500">Tim dibuat oleh Ketua Tim. Anda dapat melihat daftar tim dan anggotanya di bawah ini.</p>
                  )}
                  {timForm && (
                    <div className="bg-white rounded-2xl border border-indigo-100 shadow-sm p-5 md:p-6 space-y-4">
                      <p className="text-sm font-semibold text-slate-800">{timForm.id ? 'Ubah Tim' : 'Buat Tim'}</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <p className="text-[10px] font-semibold text-slate-500 mb-1.5">Nama Tim</p>
                          <input className={inputCls} value={timForm.nama} onChange={e => setTimForm({ ...timForm, nama: e.target.value })} placeholder="mis. Tim Statistik Sosial"/>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold text-slate-500 mb-1.5">Ketua Tim</p>
                          {isAdmin && !timForm.id ? (
                            <select className={inputCls} value={timForm.ketua} onChange={e => setTimForm({ ...timForm, ketua: e.target.value, anggota: (timForm.anggota || []).filter(x => x !== e.target.value) })}>
                              <option value="">-- Pilih ketua tim --</option>
                              {kandidat.filter(u => u.role === 'ketua').map(u => <option key={u.username} value={u.username}>{u.name}</option>)}
                            </select>
                          ) : (
                            <p className="p-2.5 bg-slate-100 rounded-lg text-xs font-semibold text-slate-700">{namaPegawai(timForm.ketua)}{timForm.id && isAdmin ? <span className="font-normal text-slate-500"> &middot; ganti lewat tombol "Ganti Ketua"</span> : null}</p>
                          )}
                        </div>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold text-slate-500 mb-1.5">Anggota Tim ({(timForm.anggota || []).length} dipilih) — satu pegawai boleh masuk lebih dari satu tim</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-64 overflow-y-auto">
                          {kandidat.filter(u => u.username !== timForm.ketua).map(u => (
                            <label key={u.username} className="flex items-center gap-2 p-2 rounded-lg border border-slate-100 hover:bg-slate-50 cursor-pointer text-[11px] text-slate-700">
                              <input type="checkbox" className="w-4 h-4 accent-indigo-600" checked={(timForm.anggota || []).includes(u.username)}
                                onChange={e => setTimForm({ ...timForm, anggota: e.target.checked ? [...(timForm.anggota || []), u.username] : (timForm.anggota || []).filter(x => x !== u.username) })}/>
                              {u.name}
                            </label>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold text-slate-500 mb-1.5">IKU Tim (pilih dari Master IKU, boleh lebih dari satu)</p>
                        {(() => {
                          const opsi = [...masterIku, ...(timForm.iku || []).filter(k => !masterIku.includes(k))];
                          if (opsi.length === 0) return <p className="text-[10px] text-amber-700 bg-amber-50 rounded-lg p-2.5">Master IKU belum diisi. {isAdmin ? 'Isi di menu Data Pegawai > Master IKU.' : 'Hubungi Admin untuk mengisi Master IKU di menu Data Pegawai.'}</p>;
                          return (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                              {opsi.map(k => (
                                <label key={k} className="flex items-start gap-2 p-2 rounded-lg border border-slate-100 hover:bg-slate-50 cursor-pointer text-[11px] text-slate-700">
                                  <input type="checkbox" className="w-4 h-4 mt-0.5 accent-indigo-600 shrink-0" checked={(timForm.iku || []).includes(k)}
                                    onChange={e => setTimForm({ ...timForm, iku: e.target.checked ? [...(timForm.iku || []), k] : (timForm.iku || []).filter(x => x !== k) })}/>
                                  <span>{k}{!masterIku.includes(k) && <span className="text-[9px] text-slate-400"> (tidak ada di master)</span>}</span>
                                </label>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                      {timForm.id && isAdmin && (
                        <label className="flex items-center gap-2 text-[11px] text-slate-600"><input type="checkbox" className="w-4 h-4 accent-indigo-600" checked={timForm.aktif !== false} onChange={e => setTimForm({ ...timForm, aktif: e.target.checked })}/> Tim aktif</label>
                      )}
                      <div className="flex gap-2">
                        <button onClick={simpanTim} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold flex items-center gap-1.5"><CheckCircle2 size={13}/> Simpan Tim</button>
                        <button onClick={() => setTimForm(null)} className="bg-white border border-slate-200 text-slate-500 px-4 py-2 rounded-lg text-[11px] font-semibold">Batal</button>
                      </div>
                    </div>
                  )}
                  {(isAdmin ? [...timKerja].sort((a, b) => ((a.aktif === false) - (b.aktif === false)) || (a.nama || '').localeCompare(b.nama || '')) : timAktif).length === 0 ? (
                    <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center">
                      <p className="text-[11px] font-semibold text-slate-400">{(isAdmin || sayaKetuaRole) ? 'Belum ada tim. Klik "Buat Tim" untuk membuat tim.' : 'Belum ada tim. Tim dibentuk oleh masing-masing Ketua Tim.'}</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(isAdmin ? [...timKerja].sort((a, b) => ((a.aktif === false) - (b.aktif === false)) || (a.nama || '').localeCompare(b.nama || '')) : timAktif).map(t => (
                        <div key={t.id} className={`bg-white rounded-2xl border shadow-sm p-5 ${t.aktif === false ? 'border-slate-200 opacity-60' : 'border-slate-100'}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Network size={15} className="text-indigo-500 shrink-0"/> {t.nama}{t.aktif === false && <span className="text-[8px] font-semibold bg-slate-200 text-slate-600 px-2 py-0.5 rounded">Nonaktif</span>}</p>
                              <p className="text-[10px] text-slate-500 mt-1">Ketua: <span className="font-semibold text-slate-700">{namaPegawai(t.ketua)}</span>
                                {!ketuaMasihAktif(t) && <span className="ml-1.5 text-[8px] font-semibold bg-red-100 text-red-700 px-2 py-0.5 rounded">Perlu ketua baru</span>}</p>
                            </div>
                            <div className="flex gap-1.5 shrink-0">
                              {isAdmin && <button onClick={() => setGantiKetua(gantiKetua && gantiKetua.timId === t.id ? null : { timId: t.id, ketua: '' })} className="px-2.5 py-2 bg-amber-50 text-amber-700 rounded-lg hover:bg-amber-100 text-[10px] font-semibold">Ganti Ketua</button>}
                              {bolehKelolaTim(t) && (
                                <>
                                  <button onClick={() => setTimForm({ id: t.id, nama: t.nama || '', ketua: t.ketua || '', anggota: t.anggota || [], iku: t.iku || [], aktif: t.aktif !== false })} className="p-2 bg-indigo-50 text-indigo-600 rounded-lg hover:bg-indigo-100"><Edit3 size={13}/></button>
                                  <button onClick={() => hapusTim(t)} className="p-2 bg-red-50 text-red-500 rounded-lg hover:bg-red-100"><Trash2 size={13}/></button>
                                </>
                              )}
                            </div>
                          </div>
                          {isAdmin && gantiKetua && gantiKetua.timId === t.id && (
                            <div className="mt-3 p-3 bg-amber-50/60 border border-amber-100 rounded-xl space-y-2">
                              <p className="text-[10px] font-semibold text-amber-800">Pilih ketua baru (pegawai dengan role Ketua Tim):</p>
                              <select className={inputCls} value={gantiKetua.ketua} onChange={e => setGantiKetua({ ...gantiKetua, ketua: e.target.value })}>
                                <option value="">-- Pilih ketua baru --</option>
                                {users.filter(u => u.role === 'ketua' && u.username !== t.ketua && u.status !== 'nonaktif' && u.status !== 'Nonaktif').sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(u => <option key={u.username} value={u.username}>{u.name}</option>)}
                              </select>
                              <div className="flex gap-2">
                                <button disabled={!gantiKetua.ketua} onClick={gantiKetuaTim} className="bg-amber-600 disabled:bg-slate-300 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-[10px] font-semibold">Alihkan Tim</button>
                                <button onClick={() => setGantiKetua(null)} className="bg-white border border-slate-200 text-slate-500 px-3 py-1.5 rounded-lg text-[10px] font-semibold">Batal</button>
                              </div>
                            </div>
                          )}
                          <p className="text-[9px] font-semibold text-slate-400 mt-4 mb-1.5">Anggota ({(t.anggota || []).length})</p>
                          <div className="flex flex-wrap gap-1.5">
                            {(t.anggota || []).length === 0 ? <span className="text-[10px] text-slate-400">Belum ada anggota</span> : (t.anggota || []).map(un => <span key={un} className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{namaPegawai(un)}</span>)}
                          </div>
                          {(t.iku || []).length > 0 && (
                            <>
                              <p className="text-[9px] font-semibold text-slate-400 mt-4 mb-1.5">IKU Tim</p>
                              <ul className="space-y-1">{t.iku.map((k, i) => <li key={i} className="text-[10px] text-slate-600">&bull; {k}</li>)}</ul>
                            </>
                          )}
                          {(t.riwayatKetua || []).length > 1 && (
                            <details className="mt-3">
                              <summary className="text-[9px] font-semibold text-indigo-600 cursor-pointer">Riwayat ketua ({t.riwayatKetua.length})</summary>
                              <ul className="mt-1 space-y-0.5">{t.riwayatKetua.map((r, i) => <li key={i} className="text-[9px] text-slate-500">{r.nama} &middot; mulai {r.mulai && r.mulai !== '-' ? namaBulanTahun(r.mulai) : 'awal'}{r.oleh && r.oleh !== '-' ? ` (dicatat ${r.oleh})` : ''}</li>)}</ul>
                            </details>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* ================= TARGET BULANAN ================= */
                <div className="space-y-6">
                  {!berlaku && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <p className="text-[11px] text-amber-800 font-semibold leading-relaxed">Target Kerja Tim berlaku mulai Januari 2027. Periode {periodeLabelT} tetap memakai alur lama (Entri Pekerjaan seperti biasa).</p>
                      <button onClick={() => { setSelectedYear(2027); setSelectedMonth(1); }} className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold">Buka Januari 2027</button>
                    </div>
                  )}
                  {berlaku && isPimpinan && (
                    <div className="flex flex-wrap gap-2">
                      {['diajukan', 'disetujui', 'dikembalikan', 'draf'].map(st => (
                        <span key={st} className={`text-[10px] font-semibold px-3 py-1.5 rounded-lg ${STATUS_TARGET[st].cls}`}>{STATUS_TARGET[st].label}: {semuaBulanIni.filter(t => t.status === st).length}</span>
                      ))}
                    </div>
                  )}
                  {berlaku && timTampil.length === 0 && (
                    <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center">
                      <p className="text-[11px] font-semibold text-slate-400">{isAdmin ? 'Belum ada tim. Buat tim di tab "Data Tim".' : 'Anda belum tergabung di tim mana pun. Hubungi Admin.'}</p>
                    </div>
                  )}
                  {berlaku && timTampil.map(tim => {
                    const saya = isKetuaTim(tim);
                    const semua = targetTim.filter(t => t.timId === tim.id && t.ym === ym).sort(urutTarget);
                    const items = (saya || isAdmin || isPimpinan) ? semua : semua.filter(t => t.status === 'disetujui');
                    const bisaAjukan = semua.filter(t => ['draf', 'dikembalikan'].includes(t.status));
                    const menunggu = semua.filter(t => t.status === 'diajukan');
                    const formDiSini = targetForm && targetForm.timId === tim.id;
                    return (
                      <div key={tim.id} className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                        <div className="px-5 md:px-6 py-4 bg-slate-50 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold text-slate-800 flex items-center gap-2"><Network size={14} className="text-indigo-500"/> {tim.nama} {saya && <span className="text-[8px] font-semibold bg-indigo-600 text-white px-2 py-0.5 rounded">Tim Anda</span>}</p>
                            {!ketuaMasihAktif(tim) && <p className="text-[9px] font-semibold text-red-600 mt-0.5">Ketua tim ini tidak lagi ber-role Ketua Tim. Perlu ketua baru (Admin: Data Tim &gt; Ganti Ketua).</p>}
                            <p className="text-[9px] text-slate-400 mt-0.5">Ketua: {namaPegawai(tim.ketua)} &middot; {(tim.anggota || []).length} anggota &middot; {semua.filter(t => t.status === 'disetujui').length} dari {semua.length} target disetujui</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {saya && (
                              <>
                                <button onClick={() => setTargetForm({ timId: tim.id, ym, uraian: '', volume: '', satuan: '', jenis: 'rutin', iku: '', keterangan: '' })} className="bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 px-3 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1"><Plus size={12}/> Target Rutin</button>
                                <button onClick={() => setTargetForm({ timId: tim.id, ym, uraian: '', volume: '', satuan: '', jenis: 'adhoc', iku: '', keterangan: '' })} className="bg-white border border-purple-200 text-purple-700 hover:bg-purple-50 px-3 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1"><Plus size={12}/> Pekerjaan Adhoc</button>
                                <button onClick={() => salinTargetRutinBulanLalu(tim, ym)} className="bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 px-3 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1"><Copy size={12}/> Salin Rutin Bulan Lalu</button>
                                {bisaAjukan.length > 0 && <button onClick={() => ajukanTargetTim(bisaAjukan)} className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1"><Send size={12}/> Ajukan ke Pimpinan ({bisaAjukan.length})</button>}
                              </>
                            )}
                            {isPimpinan && menunggu.length > 1 && <button onClick={() => periksaTargetTim(menunggu, 'disetujui')} className="bg-green-600 hover:bg-green-700 text-white px-3 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1"><CheckCircle2 size={12}/> Setujui Semua ({menunggu.length})</button>}
                          </div>
                        </div>

                        {formDiSini && (
                          <div className="px-5 md:px-6 py-5 border-b border-slate-100 bg-indigo-50/40 space-y-3">
                            <p className="text-[11px] font-semibold text-slate-700">{targetForm.id ? 'Ubah target' : targetForm.jenis === 'adhoc' ? 'Tambah pekerjaan tambahan/adhoc' : 'Tambah target rutin'} &mdash; {periodeLabelT}</p>
                            <textarea rows={2} className={inputCls} placeholder="Uraian kegiatan / output" value={targetForm.uraian} onChange={e => setTargetForm({ ...targetForm, uraian: e.target.value })}/>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                              <input type="number" min="0" className={inputCls} placeholder="Volume" value={targetForm.volume} onChange={e => setTargetForm({ ...targetForm, volume: e.target.value })}/>
                              <input className={inputCls} placeholder="Satuan (mis. Dokumen)" value={targetForm.satuan} onChange={e => setTargetForm({ ...targetForm, satuan: e.target.value })}/>
                              <select className={inputCls} value={targetForm.jenis} onChange={e => setTargetForm({ ...targetForm, jenis: e.target.value })}>
                                <option value="rutin">Rutin</option>
                                <option value="adhoc">Tambahan / Adhoc</option>
                              </select>
                              <select className={inputCls} value={targetForm.iku} onChange={e => setTargetForm({ ...targetForm, iku: e.target.value })}>
                                <option value="">-- IKU (opsional) --</option>
                                {(tim.iku || []).map((k, i) => <option key={i} value={k}>{k}</option>)}
                              </select>
                            </div>
                            <input className={inputCls} placeholder="Keterangan (opsional)" value={targetForm.keterangan} onChange={e => setTargetForm({ ...targetForm, keterangan: e.target.value })}/>
                            <div className="flex gap-2">
                              <button onClick={simpanTargetTim} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold flex items-center gap-1.5"><CheckCircle2 size={13}/> Simpan sebagai Draf</button>
                              <button onClick={() => setTargetForm(null)} className="bg-white border border-slate-200 text-slate-500 px-4 py-2 rounded-lg text-[11px] font-semibold">Batal</button>
                            </div>
                          </div>
                        )}

                        {/* TAHAP 2: SISA TARGET BULAN LALU (carry over) */}
                        {saya && ym > TARGET_TIM_MULAI && (() => {
                          const sisaLalu = targetTim.filter(x => x.timId === tim.id && x.ym === ymSebelumnya(ym) && x.status === 'disetujui' && !x.sudahDibawa && Number(x.volume) - realisasiTarget(x) > 0);
                          if (sisaLalu.length === 0) return null;
                          return (
                            <div className="px-5 md:px-6 py-4 border-b border-amber-100 bg-amber-50/60">
                              <p className="text-[10px] font-semibold text-amber-800 mb-2">Target {namaBulanTahun(ymSebelumnya(ym))} yang belum selesai:</p>
                              <div className="space-y-1.5">
                                {sisaLalu.map(x => (
                                  <div key={x.id} className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-[11px] text-slate-700">{x.uraian} <span className="text-slate-500">&middot; realisasi {realisasiTarget(x)} dari {x.volume} {x.satuan} (sisa <span className="font-semibold">{Number(x.volume) - realisasiTarget(x)}</span>)</span></p>
                                    <button onClick={() => bawaSisaTarget(x, ym)} className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-[10px] font-semibold">Bawa ke bulan ini</button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

                        {items.length === 0 ? (
                          <p className="px-6 py-8 text-center text-[11px] text-slate-400">{saya ? 'Belum ada target bulan ini. Tambahkan target rutin, salin dari bulan lalu, atau tambahkan pekerjaan adhoc.' : (isAdmin || isPimpinan) ? 'Ketua tim belum menyusun target bulan ini.' : 'Belum ada target tim yang disetujui bulan ini.'}</p>
                        ) : (
                          <div className="divide-y divide-slate-100">
                            {items.map((t, i) => (
                              <div key={t.id} className="px-5 md:px-6 py-4 flex flex-col md:flex-row md:items-start gap-3">
                                <span className="text-[10px] font-semibold text-slate-400 w-5 shrink-0 md:pt-0.5">{i + 1}.</span>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs text-slate-800 font-medium leading-relaxed break-words">{t.uraian}</p>
                                  {t.keterangan && <p className="text-[10px] text-slate-500 mt-0.5">{t.keterangan}</p>}
                                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                    <span className="text-[10px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">{t.volume} {t.satuan}</span>
                                    <span className={`text-[8px] font-semibold px-2 py-0.5 rounded ${t.jenis === 'adhoc' ? 'bg-purple-100 text-purple-700' : 'bg-sky-100 text-sky-700'}`}>{t.jenis === 'adhoc' ? 'Adhoc' : 'Rutin'}</span>
                                    <span className={`text-[8px] font-semibold px-2 py-0.5 rounded ${(STATUS_TARGET[t.status] || STATUS_TARGET.draf).cls}`}>{(STATUS_TARGET[t.status] || STATUS_TARGET.draf).label}</span>
                                    {t.iku && <span className="text-[9px] text-slate-500 bg-slate-50 px-2 py-0.5 rounded">IKU: {t.iku}</span>}
                                  </div>
                                  {t.status === 'dikembalikan' && t.catatanPimpinan && <p className="text-[10px] text-red-600 mt-1.5">Catatan Pimpinan: {t.catatanPimpinan}</p>}
                                  {/* TAHAP 2: ALOKASI & REALISASI */}
                                  {t.status === 'disetujui' && (() => {
                                    const alok = t.alokasi || {};
                                    const totalAlok = Object.values(alok).reduce((n, v) => n + (Number(v) || 0), 0);
                                    const real = realisasiTarget(t);
                                    const persen = Number(t.volume) > 0 ? Math.round(real / Number(t.volume) * 100) : 0;
                                    const formIni = alokasiForm && alokasiForm.targetId === t.id;
                                    const calon = [tim.ketua, ...(tim.anggota || [])].filter((v, idx, arr) => v && arr.indexOf(v) === idx);
                                    const totalForm = formIni ? Object.values(alokasiForm.nilai || {}).reduce((n, v) => n + (Number(v) || 0), 0) : 0;
                                    return (
                                      <div className="mt-2.5 space-y-2">
                                        <div className="flex items-center gap-2">
                                          <div className="flex-1 max-w-[220px] h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${persen >= 100 ? 'bg-green-500' : 'bg-indigo-500'}`} style={{ width: `${Math.min(100, persen)}%` }}></div></div>
                                          <span className="text-[10px] text-slate-600">Realisasi <span className="font-semibold">{real}</span> / {t.volume} {t.satuan} ({persen}%)</span>
                                          {t.sudahDibawa && <span className="text-[8px] font-semibold bg-amber-100 text-amber-700 px-2 py-0.5 rounded">Sisa dibawa ke bulan berikutnya</span>}
                                        </div>
                                        {totalAlok === 0 ? (
                                          <p className="text-[10px] font-semibold text-red-600">Belum dialokasikan ke anggota</p>
                                        ) : (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            {Object.entries(alok).map(([un, v]) => {
                                              const r = laporanDariTarget(t).find(x => x.userId === un);
                                              return <span key={un} className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full">{namaPegawai(un)}: {r ? `${Number(r.realisasi) || 0}/` : ''}{v}</span>;
                                            })}
                                            {totalAlok !== Number(t.volume) && <span className="text-[9px] font-semibold text-amber-700">(teralokasi {totalAlok} dari {t.volume})</span>}
                                          </div>
                                        )}
                                        {t.tenggat && <p className="text-[10px] text-slate-600">Tenggat selesai: <span className="font-semibold">{formatTanggalPanjang(t.tenggat)}</span></p>}
                                        {saya && !formIni && (
                                          <button onClick={() => setAlokasiForm({ targetId: t.id, nilai: { ...alok }, tenggat: t.tenggat || '' })} className="text-[10px] font-semibold text-indigo-600 underline">{totalAlok === 0 ? 'Alokasikan ke anggota' : 'Ubah alokasi'}</button>
                                        )}
                                        {formIni && (
                                          <div className="mt-1 p-3 bg-indigo-50/50 border border-indigo-100 rounded-xl space-y-2 max-w-md">
                                            {calon.map(un => (
                                              <div key={un} className="flex items-center justify-between gap-3">
                                                <span className="text-[11px] text-slate-700">{namaPegawai(un)}{un === tim.ketua ? ' (ketua)' : ''}</span>
                                                <input type="number" min="0" className="w-24 p-1.5 bg-white border border-slate-200 rounded-lg text-xs text-center outline-none focus:border-indigo-400" placeholder="0"
                                                  value={(alokasiForm.nilai || {})[un] || ''} onChange={e => setAlokasiForm({ ...alokasiForm, nilai: { ...(alokasiForm.nilai || {}), [un]: e.target.value } })}/>
                                              </div>
                                            ))}
                                            <div className="flex items-center justify-between gap-3 pt-1">
                                              <span className="text-[11px] text-slate-700">Tenggat selesai</span>
                                              <input type="date" className="p-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-400" value={alokasiForm.tenggat || ''} onChange={e => setAlokasiForm({ ...alokasiForm, tenggat: e.target.value })}/>
                                            </div>
                                            <p className={`text-[10px] font-semibold ${totalForm === Number(t.volume) ? 'text-green-700' : 'text-amber-700'}`}>Total: {totalForm} dari {t.volume} {t.satuan}{totalForm === Number(t.volume) ? ' \u2713' : totalForm < Number(t.volume) ? ` (kurang ${Number(t.volume) - totalForm})` : ` (lebih ${totalForm - Number(t.volume)})`}</p>
                                            <div className="flex gap-2">
                                              <button onClick={simpanAlokasi} className="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg text-[10px] font-semibold">Simpan Alokasi</button>
                                              <button onClick={() => setAlokasiForm(null)} className="bg-white border border-slate-200 text-slate-500 px-3 py-1.5 rounded-lg text-[10px] font-semibold">Batal</button>
                                            </div>
                                            <p className="text-[9px] text-slate-500 leading-snug">Setelah disimpan, pekerjaan ini otomatis muncul di Entri Pekerjaan masing-masing anggota.</p>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()}
                                  {(t.riwayat || []).length > 0 && (saya || isAdmin || isPimpinan) && (
                                    <details className="mt-1.5">
                                      <summary className="text-[9px] font-semibold text-indigo-600 cursor-pointer">Riwayat ({t.riwayat.length})</summary>
                                      <ul className="mt-1 border-l-2 border-indigo-100 pl-3 space-y-0.5">
                                        {[...t.riwayat].sort((a, b) => (a.waktu || '').localeCompare(b.waktu || '')).map((r, k) => (
                                          <li key={k} className="text-[9px] text-slate-500">{new Date(r.waktu).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} &middot; {r.aksi}{r.oleh ? ` oleh ${r.oleh}` : ''}{r.catatan ? ` (${r.catatan})` : ''}</li>
                                        ))}
                                      </ul>
                                    </details>
                                  )}
                                </div>
                                <div className="flex gap-2 shrink-0">
                                  {saya && ['draf', 'dikembalikan'].includes(t.status) && (
                                    <>
                                      <button onClick={() => setTargetForm({ id: t.id, timId: tim.id, ym, uraian: t.uraian, volume: t.volume, satuan: t.satuan, jenis: t.jenis || 'rutin', iku: t.iku || '', keterangan: t.keterangan || '' })} className="p-2 bg-indigo-50 text-indigo-600 rounded-lg hover:bg-indigo-100"><Edit3 size={13}/></button>
                                      <button onClick={() => hapusTargetTim(t)} className="p-2 bg-red-50 text-red-500 rounded-lg hover:bg-red-100"><Trash2 size={13}/></button>
                                    </>
                                  )}
                                  {isPimpinan && t.status === 'diajukan' && (
                                    <>
                                      <button onClick={() => periksaTargetTim([t], 'disetujui')} className="bg-green-600 hover:bg-green-700 text-white px-3 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1"><CheckCircle2 size={12}/> Setujui</button>
                                      <button onClick={() => periksaTargetTim([t], 'dikembalikan')} className="bg-white border border-red-200 text-red-600 hover:bg-red-50 px-3 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1"><RotateCcw size={12}/> Kembalikan</button>
                                    </>
                                  )}
                                  {isPimpinan && t.status === 'disetujui' && (
                                    <button onClick={() => periksaTargetTim([t], 'batal')} className="bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 px-3 py-2 rounded-lg text-[9px] font-semibold flex items-center gap-1"><RotateCcw size={11}/> Batalkan</button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* === MENU BARU: PERSETUJUAN / PENGAJUAN LEMBUR === */}
        {activeTab === 'lembur' && (() => {
          // Tombol cetak lembur (Admin): pilihan format + Rekap Presensi + Presensi Harian
          const ymCetak = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
          const nonaktifCetak = ymCetak < '2026-10';
          const cetakLemburButtons = (
            <>
              <select value={lemburCetakFormat} onChange={e => setLemburCetakFormat(e.target.value)} className="p-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 shadow-sm outline-none">
                <option value="excel">Excel</option>
                <option value="pdf">PDF</option>
              </select>
              <button onClick={() => exportRekapLemburPresensi(ymCetak, lemburCetakFormat)} title={nonaktifCetak ? 'Berlaku mulai periode Oktober 2026' : 'Rekap lembur yang disetujui per pegawai, format Daftar Presensi'}
                className={`px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors shrink-0 ${nonaktifCetak ? 'bg-slate-200 text-slate-400' : 'bg-indigo-600 hover:bg-indigo-700 text-white'}`}>
                <FileSpreadsheet size={14}/> Rekap Presensi
              </button>
              <button onClick={() => exportPresensiLemburHarian(ymCetak, lemburCetakFormat)} title={nonaktifCetak ? 'Berlaku mulai periode Oktober 2026' : 'Presensi lembur harian, satu halaman per tanggal'}
                className={`px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors shrink-0 ${nonaktifCetak ? 'bg-slate-200 text-slate-400' : 'bg-slate-800 hover:bg-slate-900 text-white'}`}>
                <FileText size={14}/> Presensi Harian
              </button>
            </>
          );
          const namaBulan = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
          const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
          const periodeLabel = `${namaBulan[selectedMonth - 1]} ${selectedYear}`;
          const statusOf = (a) => a.lemburStatus || 'lama';
          const gantiBulan = (delta) => {
            const d = new Date(selectedYear, selectedMonth - 1 + delta, 1);
            setSelectedMonth(d.getMonth() + 1);
            setSelectedYear(d.getFullYear());
          };
          const formatTanggal = (s) => {
            const d = new Date(s + 'T00:00:00');
            return isNaN(d) ? s : d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
          };

          const inMonth = lemburVisibleAgendas.filter(a => (a.date || '').startsWith(monthPrefix));
          const byStaff = inMonth.filter(a => !canApproveLembur || lemburStaffFilter === 'Semua' || a.userId === lemburStaffFilter);
          const counts = { menunggu: 0, disetujui: 0, ditolak: 0, lama: 0 };
          byStaff.forEach(a => { counts[statusOf(a)] = (counts[statusOf(a)] || 0) + 1; });
          const rows = byStaff
            .filter(a => lemburStatusFilter === 'semua' || statusOf(a) === lemburStatusFilter)
            .sort((a, b) => (a.date || '').localeCompare(b.date || '') || getLemburStaffName(a).localeCompare(getLemburStaffName(b)));
          const groups = [];
          rows.forEach(a => {
            const last = groups[groups.length - 1];
            if (last && last.date === a.date) last.items.push(a); else groups.push({ date: a.date, items: [a] });
          });

          // Pengajuan yang masih menunggu di bulan lain (supaya tidak terlewat)
          const pendingLain = {};
          lemburVisibleAgendas
            .filter(a => a.lemburStatus === 'menunggu' && !(a.date || '').startsWith(monthPrefix))
            .forEach(a => { const k = (a.date || '').slice(0, 7); pendingLain[k] = (pendingLain[k] || 0) + 1; });

          const staffOptions = users
            .filter(u => u.role !== 'admin' && u.status !== 'nonaktif' && u.status !== 'Nonaktif')
            .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

          const statusChips = [
            { key: 'semua', label: 'Semua', count: byStaff.length, cls: 'bg-slate-800 text-white' },
            { key: 'menunggu', label: 'Menunggu', count: counts.menunggu, cls: 'bg-amber-500 text-white' },
            { key: 'disetujui', label: 'Disetujui', count: counts.disetujui, cls: 'bg-green-600 text-white' },
            { key: 'ditolak', label: 'Ditolak', count: counts.ditolak, cls: 'bg-red-600 text-white' },
            { key: 'lama', label: 'Data Lama', count: counts.lama, cls: 'bg-slate-500 text-white' },
          ];

          return (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20 max-w-5xl mx-auto">
              {/* JUDUL & PILIHAN BULAN */}
              <div className="bg-slate-900 text-white rounded-2xl p-6 md:p-8 mb-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                  <div className="flex items-center gap-4">
                    <div className="bg-amber-500/10 p-3 rounded-xl text-amber-400"><Clock size={22}/></div>
                    <div>
                      <h3 className="font-semibold text-sm tracking-tight">{canApproveLembur ? 'Persetujuan Lembur Pegawai' : 'Pengajuan Lembur Saya'}</h3>
                      <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">
                        {monthPrefix >= '2027-01'
                          ? 'Mulai 2027 lembur diajukan Ketua Tim beserta anggotanya (Pengajuan Lembur Tim) dan dianggap sah setelah disetujui Pimpinan.'
                          : canApproveLembur
                          ? 'Uraian kegiatan lembur diambil otomatis dari Agenda Kerja yang dicentang "Lembur". Lembur dianggap sah setelah disetujui.'
                          : 'Ajukan lembur melalui Agenda Kerja dengan mencentang "Kategori Lembur", sebelum hari pelaksanaan. Lembur dianggap sah setelah disetujui Pimpinan.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => gantiBulan(-1)} className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg"><ChevronLeft size={16}/></button>
                    <span className="text-xs font-semibold min-w-[120px] text-center">{periodeLabel}</span>
                    <button onClick={() => gantiBulan(1)} className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg"><ChevronRight size={16}/></button>
                  </div>
                </div>

                {canApproveLembur && Object.keys(pendingLain).length > 0 && (
                  <div className="mt-5 pt-5 border-t border-slate-800 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] text-amber-400 font-semibold">Masih ada pengajuan menunggu di bulan lain:</span>
                    {Object.keys(pendingLain).sort().map(k => (
                      <button key={k} onClick={() => { setSelectedYear(Number(k.slice(0, 4))); setSelectedMonth(Number(k.slice(5, 7))); setLemburStatusFilter('menunggu'); }}
                        className="text-[9px] font-semibold bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 px-3 py-1 rounded-full">
                        {namaBulan[Number(k.slice(5, 7)) - 1]} {k.slice(0, 4)} ({pendingLain[k]})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* BARU: PILIHAN TAMPILAN (Admin & Pimpinan) */}
              {canApproveLembur && (
                <div className="flex gap-2 mb-6 bg-white p-1.5 rounded-xl border border-slate-100 shadow-sm w-fit">
                  <button onClick={() => setLemburView('persetujuan')} className={`px-4 py-2 rounded-lg text-[11px] font-semibold ${lemburView !== 'presensi' && lemburView !== 'uang' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>Persetujuan</button>
                  <button onClick={() => setLemburView('presensi')} className={`px-4 py-2 rounded-lg text-[11px] font-semibold ${lemburView === 'presensi' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>Jam Presensi & Cetak</button>
                  <button onClick={() => setLemburView('uang')} className={`px-4 py-2 rounded-lg text-[11px] font-semibold ${lemburView === 'uang' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>Uang Lembur</button>
                </div>
              )}

              {/* BARU: JAM PRESENSI LEMBUR — unggah PDF, koreksi, tanggal merah, cetak (Admin mengisi, Pimpinan melihat) */}
              {canApproveLembur && lemburView === 'presensi' && (() => {
                const dataBulan = getDataLemburBulan(monthPrefix, true);
                const isAdmin = user.role === 'admin';
                let totalBaris = 0, lengkap = 0;
                dataBulan.pegawai.forEach(pg => Object.keys(dataBulan.perPegawai[pg.username]).forEach(tgl => {
                  totalBaris++;
                  if (getPresensiLembur(pg.username, tgl).ada) lengkap++;
                }));
                // Lembur tanpa pengajuan: presensi menunjukkan jam lembur > 0, tapi tidak ada agenda lembur di tanggal itu
                const adaPengajuan = new Set(agendas.filter(a => a.isLembur && (a.date || '').startsWith(monthPrefix)).map(a => presensiKey(a.userId, a.date)));
                const tanpaPengajuan = Object.values(lemburPresensi)
                  .filter(r => r && r.userId && (r.date || '').startsWith(monthPrefix) && !adaPengajuan.has(presensiKey(r.userId, r.date)) && !users.some(u => u.username === r.userId && u.role === 'pimpinan'))
                  .map(r => ({ r, pr: getPresensiLembur(r.userId, r.date) }))
                  .filter(x => x.pr.jamLembur > 0)
                  .sort((x, y) => (x.r.date).localeCompare(y.r.date));
                const tahunIni = String(selectedYear);
                const daftarTM = Object.keys(daftarTanggalMerah).filter(t => t.startsWith(tahunIni)).sort();
                const inputCls = "p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-400 disabled:bg-transparent disabled:border-transparent";
                const toneCls = (t) => t === 'baik' ? 'bg-green-50 text-green-700' : t === 'buruk' ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-500';
                return (
                  <div className="space-y-6">
                    {/* RINGKASAN & CETAK */}
                    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">Jam Presensi Lembur {periodeLabel}</p>
                        <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">
                          {monthPrefix < REKAP_PRESENSI_MULAI
                            ? 'Fitur ini berlaku mulai periode Oktober 2026.'
                            : <>Jam presensi tersedia: <span className="font-semibold text-slate-700">{lengkap} dari {totalBaris}</span> hari lembur (menunggu &amp; disetujui). Aturan hitung: Sen&ndash;Kam pulang &minus; 16.00 &amp; Jumat pulang &minus; 16.30 (minimal 2 jam, datang lewat 08.00 hangus); Sabtu/Minggu/tanggal merah pulang &minus; datang tanpa batas. Semua jam dapat dikoreksi Admin.</>}
                        </p>
                      </div>
                      {isAdmin && monthPrefix >= REKAP_PRESENSI_MULAI && <div className="flex flex-wrap gap-2 shrink-0">{cetakLemburButtons}</div>}
                    </div>

                    {/* UNGGAH PDF PRESENSI (Admin) */}
                    {isAdmin && (
                      <div className="bg-white rounded-2xl border border-indigo-100 shadow-sm p-5 md:p-6">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                          <div>
                            <p className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Upload size={16} className="text-indigo-600"/> Unggah PDF Presensi</p>
                            <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">Pilih file PDF presensi pegawai (boleh banyak sekaligus). Jam datang &amp; pulang dibaca otomatis, lalu jam lembur langsung dihitung.</p>
                          </div>
                          <label className={`shrink-0 cursor-pointer px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 ${presensiUploadProses ? 'bg-slate-200 text-slate-400' : 'bg-indigo-600 hover:bg-indigo-700 text-white'}`}>
                            {presensiUploadProses ? <><Loader2 size={14} className="animate-spin"/> Membaca PDF...</> : <><Upload size={14}/> Pilih File PDF</>}
                            <input type="file" accept="application/pdf,.pdf" multiple className="hidden" disabled={presensiUploadProses}
                              onChange={e => { handleUploadPresensiPDF(e.target.files); e.target.value = ''; }}/>
                          </label>
                        </div>
                        {presensiUploadHasil.length > 0 && (
                          <div className="mt-5 pt-5 border-t border-slate-100">
                            <div className="overflow-x-auto">
                              <table className="w-full text-left min-w-[680px]">
                                <thead>
                                  <tr className="text-[9px] font-semibold text-slate-400 border-b border-slate-100">
                                    <th className="px-2 py-2">File</th><th className="px-2 py-2">Nama di PDF</th><th className="px-2 py-2">Pegawai di PIRU</th><th className="px-2 py-2">Periode</th><th className="px-2 py-2">Hari dengan lembur</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {presensiUploadHasil.map((h, idx) => {
                                    const nLembur = h.rows.filter(r => (h.username ? hitungLemburMaster(r.date, r.jamDatang, r.jamPulang).jam : 0) > 0).length;
                                    return (
                                      <tr key={idx} className="border-b border-slate-50 text-[11px]">
                                        <td className="px-2 py-2 text-slate-500 max-w-[160px] truncate">{h.fileName}</td>
                                        <td className="px-2 py-2 text-slate-700">{h.error ? <span className="text-red-600 font-semibold">{h.error}</span> : <>{h.nama} <span className="text-slate-400">[{h.nip}]</span></>}</td>
                                        <td className="px-2 py-2">
                                          {!h.error && (
                                            <select value={h.username} onChange={e => setPresensiUploadHasil(presensiUploadHasil.map((x, i) => i === idx ? { ...x, username: e.target.value } : x))}
                                              className={`p-1.5 border rounded-lg text-[11px] outline-none ${h.username ? 'border-green-200 bg-green-50/50 text-slate-700' : 'border-red-300 bg-red-50 text-red-600'}`}>
                                              <option value="">-- Pilih pegawai --</option>
                                              {users.filter(u => u.role !== 'admin').sort((x, y) => (x.name || '').localeCompare(y.name || '')).map(u => <option key={u.username} value={u.username}>{u.name}</option>)}
                                            </select>
                                          )}
                                        </td>
                                        <td className="px-2 py-2 text-slate-500">{h.bulan.map(namaBulanTahun).join(', ')}</td>
                                        <td className="px-2 py-2 text-slate-500">{h.username ? `${nLembur} hari` : '-'}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                            <div className="flex flex-wrap gap-2 mt-4">
                              <button onClick={simpanUploadPresensi} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold flex items-center gap-1.5"><CheckCircle2 size={13}/> Simpan ke PIRU ({presensiUploadHasil.filter(h => h.username && h.rows.length).length} file)</button>
                              <button onClick={() => setPresensiUploadHasil([])} className="bg-white border border-slate-200 text-slate-500 px-4 py-2 rounded-lg text-[11px] font-semibold">Batal</button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* TABEL PER PEGAWAI */}
                    {monthPrefix >= REKAP_PRESENSI_MULAI && (dataBulan.pegawai.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center">
                        <p className="text-[11px] font-semibold text-slate-400">Belum ada pengajuan lembur (menunggu/disetujui) atau lembur pimpinan pada {periodeLabel}.</p>
                      </div>
                    ) : dataBulan.pegawai.map(pg => {
                      const tglList = Object.keys(dataBulan.perPegawai[pg.username]).sort();
                      const totalDisetujui = tglList.filter(t => ['disetujui', 'pimpinan'].includes(dataBulan.statusPerTanggal[presensiKey(pg.username, t)])).reduce((n, t) => n + (getPresensiLembur(pg.username, t).jamLembur || 0), 0);
                      return (
                      <div key={pg.username} className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                        <div className="px-5 md:px-6 py-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold text-slate-700">{pg.name}</p>
                            <p className="text-[9px] text-slate-400 mt-0.5">{pg.isPimpinan ? `${tglList.length} hari lembur (pimpinan, tanpa pengajuan \u2014 dari presensi)` : `${tglList.length} hari pengajuan lembur`}</p>
                          </div>
                          <p className="text-[10px] text-slate-500 text-right">{pg.isPimpinan ? 'Total jam lembur' : 'Total disetujui'}<br/><span className="text-sm font-semibold text-slate-800">{totalDisetujui} jam</span></p>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left min-w-[900px]">
                            <thead>
                              <tr className="text-[9px] font-semibold text-slate-400 border-b border-slate-100">
                                <th className="px-4 py-3">Tanggal</th>
                                <th className="px-2 py-3">Pengajuan</th>
                                <th className="px-2 py-3">Jam Datang</th>
                                <th className="px-2 py-3">Jam Pulang</th>
                                <th className="px-2 py-3">WFH</th>
                                <th className="px-2 py-3">Cek</th>
                                <th className="px-2 py-3">Jam Lembur</th>
                              </tr>
                            </thead>
                            <tbody>
                              {tglList.map(tgl => {
                                const pr = getPresensiLembur(pg.username, tgl);
                                const libur = isHariLiburLembur(tgl);
                                const stp = dataBulan.statusPerTanggal[presensiKey(pg.username, tgl)];
                                const recPim = pg.isPimpinan ? (lemburPresensi[presensiKey(pg.username, tgl)] || {}) : null;
                                return (
                                  <React.Fragment key={tgl}>
                                  <tr className={`${pg.isPimpinan ? '' : 'border-b border-slate-50'} ${libur ? 'bg-sky-50' : ''}`}>
                                    <td className="px-4 py-2.5">
                                      <p className="text-[11px] font-semibold text-slate-700">{tgl}</p>
                                      <p className={`text-[9px] ${libur ? 'text-sky-600 font-semibold' : 'text-slate-400'}`}>{NAMA_HARI[new Date(tgl + 'T00:00:00').getDay()]}{libur ? ` · ${daftarTanggalMerah[tgl] || 'Hari libur'}` : ''}</p>
                                    </td>
                                    <td className="px-2 py-2.5"><span className={`text-[8px] font-semibold px-2 py-0.5 rounded ${stp === 'disetujui' ? 'bg-green-100 text-green-700' : stp === 'pimpinan' ? 'bg-indigo-100 text-indigo-700' : 'bg-amber-100 text-amber-700'}`}>{stp === 'disetujui' ? 'Disetujui' : stp === 'pimpinan' ? 'Pimpinan' : 'Menunggu'}</span></td>
                                    <td className="px-2 py-2.5"><input type="time" step="1" disabled={!isAdmin} className={inputCls} value={pr.jamDatang} onChange={e => simpanPresensiLembur(pg.username, tgl, { jamDatang: e.target.value })}/></td>
                                    <td className="px-2 py-2.5"><input type="time" step="1" disabled={!isAdmin} className={inputCls} value={pr.jamPulang} onChange={e => simpanPresensiLembur(pg.username, tgl, { jamPulang: e.target.value })}/></td>
                                    <td className="px-2 py-2.5"><input key={`wfh-${pr.statusWFH}`} type="text" disabled={!isAdmin} className={`${inputCls} w-20`} defaultValue={pr.statusWFH} onBlur={e => { if (e.target.value !== pr.statusWFH) simpanPresensiLembur(pg.username, tgl, { statusWFH: e.target.value.trim().toUpperCase() }); }}/></td>
                                    <td className="px-2 py-2.5 max-w-[180px]">
                                      <span className={`text-[8px] font-semibold px-2 py-0.5 rounded inline-block leading-snug ${toneCls(pr.tone)}`}>{pr.cek}</span>
                                      {pr.statusAbsensi && <p className="text-[8px] text-slate-400 mt-1">Absensi: {pr.statusAbsensi}</p>}
                                    </td>
                                    <td className="px-2 py-2.5">
                                      <div className="flex items-center gap-2">
                                        <input key={`jl-${pr.jamLembur}-${pr.manual}`} type="number" min="0" max="24" disabled={!isAdmin} placeholder="-"
                                          className={`${inputCls} w-16 text-center font-semibold ${pr.manual !== null ? 'text-amber-700' : 'text-slate-700'}`}
                                          defaultValue={pr.jamLembur === null ? '' : pr.jamLembur}
                                          onBlur={e => {
                                            const v = e.target.value;
                                            if (v === '' && pr.manual === null) return;
                                            if (v !== '' && Number(v) === pr.otomatis && pr.manual === null) return;
                                            simpanPresensiLembur(pg.username, tgl, { jamLemburManual: v === '' ? null : Number(v) });
                                          }}/>
                                        <span className="text-[9px] text-slate-400">jam</span>
                                        {pr.manual !== null ? (
                                          <span className="text-[8px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded whitespace-nowrap">Manual{pr.otomatis !== null ? ` (otomatis: ${pr.otomatis})` : ''}{isAdmin && <button onClick={() => simpanPresensiLembur(pg.username, tgl, { jamLemburManual: null })} className="ml-1.5 underline">kembalikan</button>}</span>
                                        ) : pr.otomatis !== null ? <span className="text-[8px] font-semibold text-green-700 bg-green-50 px-2 py-0.5 rounded">Otomatis</span> : null}
                                      </div>
                                    </td>
                                  </tr>
                                  {pg.isPimpinan && (
                                    <tr className={`border-b border-slate-100 ${libur ? 'bg-sky-50' : ''}`}>
                                      <td colSpan={7} className="px-4 pb-3">
                                        <div className="flex flex-col md:flex-row gap-2 md:items-start">
                                          <span className="text-[9px] font-semibold text-slate-400 md:w-28 shrink-0 md:pt-2">Uraian pekerjaan</span>
                                          <textarea key={`ur-${recPim.uraianPimpinan || ''}`} rows={Math.max(2, String(recPim.uraianPimpinan || '').split('\n').length)} disabled={!isAdmin}
                                            placeholder={isAdmin ? 'Tulis uraian pekerjaan lembur pimpinan (satu baris per pekerjaan), atau klik "Isi dari pekerjaan pegawai".' : 'Belum diisi Admin'}
                                            defaultValue={recPim.uraianPimpinan || ''}
                                            onBlur={e => { if (e.target.value !== (recPim.uraianPimpinan || '')) simpanPresensiLembur(pg.username, tgl, { uraianPimpinan: e.target.value.trim() }); }}
                                            className="flex-1 p-2 bg-slate-50 border border-slate-200 rounded-lg text-[11px] outline-none focus:border-indigo-400 disabled:bg-transparent disabled:border-transparent"/>
                                          {isAdmin && (
                                            <button onClick={() => {
                                              const usul = buatUraianPimpinan(tgl, pg.username);
                                              if (!usul) { alert('Tidak ada pekerjaan lembur pegawai pada tanggal ini.'); return; }
                                              if (recPim.uraianPimpinan && !window.confirm('Ganti uraian yang sudah ada dengan uraian dari pekerjaan pegawai?')) return;
                                              simpanPresensiLembur(pg.username, tgl, { uraianPimpinan: usul });
                                            }} className="shrink-0 bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 px-3 py-2 rounded-lg text-[10px] font-semibold">Isi dari pekerjaan pegawai</button>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                      );
                    }))}

                    {/* LEMBUR TANPA PENGAJUAN */}
                    {monthPrefix >= REKAP_PRESENSI_MULAI && tanpaPengajuan.length > 0 && (
                      <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 md:p-6">
                        <p className="text-sm font-semibold text-amber-800 flex items-center gap-2"><AlertCircle size={16}/> Lembur tanpa pengajuan ({tanpaPengajuan.length})</p>
                        <p className="text-[10px] text-slate-500 mt-1 mb-4">Menurut PDF presensi ada jam lembur, tetapi pegawai tidak mengajukan lembur di Agenda Kerja pada tanggal tersebut. Tidak ikut dicetak.</p>
                        <div className="space-y-1.5">
                          {tanpaPengajuan.map(({ r, pr }) => (
                            <p key={presensiKey(r.userId, r.date)} className="text-[11px] text-slate-600">
                              <span className="font-semibold text-slate-700">{(users.find(u => u.username === r.userId) || {}).name || r.userId}</span> &middot; {formatTanggalPanjang(r.date)} &middot; {pr.jamDatang} &ndash; {pr.jamPulang} &middot; <span className="font-semibold">{pr.jamLembur} jam</span>
                            </p>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* DAFTAR TANGGAL MERAH */}
                    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 md:p-6">
                      <p className="text-sm font-semibold text-slate-800 flex items-center gap-2"><CalendarIcon size={16} className="text-red-500"/> Daftar Tanggal Merah {tahunIni}</p>
                      <p className="text-[10px] text-slate-500 mt-1 mb-4 leading-relaxed">Tanggal di daftar ini dihitung sebagai hari libur (jam lembur dihitung real, keterangan "L", warna biru di cetakan, dan dilewati saat menentukan batas entri). Libur tetap 1 Jan, 1 Mei, 1 Jun, 17 Agt, 25 Des sudah otomatis.</p>
                      {isAdmin && (
                        <div className="flex flex-wrap gap-2 mb-4">
                          <input type="date" value={tanggalMerahBaru.date} onChange={e => setTanggalMerahBaru({ ...tanggalMerahBaru, date: e.target.value })} className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none"/>
                          <input type="text" placeholder="Keterangan (mis. Idul Fitri)" value={tanggalMerahBaru.ket} onChange={e => setTanggalMerahBaru({ ...tanggalMerahBaru, ket: e.target.value })} className="flex-1 min-w-[180px] p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none"/>
                          <button disabled={!tanggalMerahBaru.date} onClick={() => simpanTanggalMerah(tanggalMerahBaru.date, tanggalMerahBaru.ket)} className="bg-red-600 disabled:bg-slate-300 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold flex items-center gap-1.5"><Plus size={13}/> Tambah</button>
                        </div>
                      )}
                      {daftarTM.length === 0 ? (
                        <p className="text-[10px] text-slate-400">Belum ada tanggal merah tambahan untuk tahun {tahunIni}.</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {daftarTM.map(t => (
                            <span key={t} className="inline-flex items-center gap-1.5 text-[10px] bg-red-50 text-red-700 border border-red-100 px-2.5 py-1 rounded-full">
                              <span className="font-semibold">{t}</span> &middot; {daftarTanggalMerah[t]}
                              {isAdmin && <button onClick={() => simpanTanggalMerah(t, '', true)} className="ml-0.5 text-red-400 hover:text-red-700"><X size={11}/></button>}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* BARU: UANG LEMBUR — hanya lembur yang disetujui (pimpinan dihitung dari presensi); dilihat Admin & Pimpinan */}
              {canApproveLembur && lemburView === 'uang' && (() => {
                const isAdmin = user.role === 'admin';
                const uang = hitungUangLemburBulan(monthPrefix);
                const belumBerlaku = monthPrefix < REKAP_PRESENSI_MULAI;
                const th = 'px-3 py-3 text-[9px] font-semibold text-slate-500 uppercase tracking-wide';
                const td = 'px-3 py-3 text-[11px] text-slate-700';
                const editing = tarifDraft !== null;
                const ubahDraft = (i, k, v) => setTarifDraft(tarifDraft.map((t, idx) => idx === i ? { ...t, [k]: v } : t));
                return (
                  <div className="space-y-6 mb-8">
                    <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Total uang lembur {periodeLabel}</p>
                        <p className="text-2xl font-semibold text-indigo-700 mt-1">{formatRupiah(uang.T.total)}</p>
                        <p className="text-[10px] text-slate-400 mt-1 max-w-xl">Hanya lembur yang disetujui; pimpinan dihitung dari presensi. Uang makan diberikan 1x per hari untuk lembur minimal 2 jam.</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <select value={lemburCetakFormat} onChange={e => setLemburCetakFormat(e.target.value)} className="p-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 shadow-sm outline-none">
                          <option value="excel">Excel</option>
                          <option value="pdf">PDF</option>
                        </select>
                        <button onClick={() => exportUangLembur(monthPrefix, lemburCetakFormat)} className="px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-sm bg-indigo-600 hover:bg-indigo-700 text-white">
                          <Download size={14}/> Unduh Rekap
                        </button>
                      </div>
                    </div>

                    {belumBerlaku && (
                      <div className="bg-slate-50 border border-slate-200 text-slate-500 rounded-2xl p-4 text-[11px]">Rekap uang lembur berlaku mulai periode Oktober 2026 (sejak lembur wajib disetujui). Pilih bulan Oktober 2026 atau sesudahnya.</div>
                    )}

                    {!belumBerlaku && uang.peringatan.length > 0 && (
                      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                        <p className="text-[11px] font-semibold text-amber-800 mb-2">Perlu dilengkapi ({uang.peringatan.length})</p>
                        <ul className="space-y-1 max-h-40 overflow-y-auto">
                          {uang.peringatan.map((p, i) => <li key={i} className="text-[10px] text-amber-700">{p}</li>)}
                        </ul>
                      </div>
                    )}

                    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
                      <table className="w-full text-left min-w-[780px]">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className={th}>No</th><th className={th}>Nama</th><th className={th}>Gol</th>
                            <th className={`${th} text-right`}>Hari</th><th className={`${th} text-right`}>Jam kerja</th><th className={`${th} text-right`}>Jam libur</th><th className={`${th} text-right`}>Hari uang makan</th>
                            <th className={`${th} text-right`}>Uang lembur</th><th className={`${th} text-right`}>Uang makan</th><th className={`${th} text-right`}>Jumlah</th>
                          </tr>
                        </thead>
                        <tbody>
                          {!belumBerlaku && uang.rows.length === 0 && (
                            <tr><td colSpan={10} className="px-3 py-8 text-center text-[11px] text-slate-400">Belum ada lembur yang disetujui pada {periodeLabel}.</td></tr>
                          )}
                          {!belumBerlaku && uang.rows.map((r, i) => (
                            <tr key={r.username} className="border-t border-slate-50">
                              <td className={td}>{i + 1}</td>
                              <td className={`${td} font-semibold`}>{r.nama}{r.isPimpinan && <span className="ml-1.5 text-[8px] font-semibold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">Pimpinan</span>}</td>
                              <td className={td}>{r.gol || <span className="text-red-500 font-semibold">-</span>}</td>
                              <td className={`${td} text-right`}>{r.hari}</td><td className={`${td} text-right`}>{r.jamK}</td><td className={`${td} text-right`}>{r.jamL}</td><td className={`${td} text-right`}>{r.hariMakan}</td>
                              <td className={`${td} text-right`}>{formatRupiah(r.uLembur)}</td><td className={`${td} text-right`}>{formatRupiah(r.uMakan)}</td><td className={`${td} text-right font-semibold`}>{formatRupiah(r.total)}</td>
                            </tr>
                          ))}
                        </tbody>
                        {!belumBerlaku && uang.rows.length > 0 && (
                          <tfoot className="bg-indigo-50">
                            <tr>
                              <td className={`${td} font-semibold`} colSpan={3}>Jumlah</td>
                              <td className={`${td} text-right font-semibold`}>{uang.T.hari}</td><td className={`${td} text-right font-semibold`}>{uang.T.jamK}</td><td className={`${td} text-right font-semibold`}>{uang.T.jamL}</td><td className={`${td} text-right font-semibold`}>{uang.T.hariMakan}</td>
                              <td className={`${td} text-right font-semibold`}>{formatRupiah(uang.T.uLembur)}</td><td className={`${td} text-right font-semibold`}>{formatRupiah(uang.T.uMakan)}</td><td className={`${td} text-right font-semibold text-indigo-700`}>{formatRupiah(uang.T.total)}</td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>

                    <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                        <div>
                          <p className="text-[11px] font-semibold text-slate-700">Tarif per golongan</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">{editing ? `Perubahan berlaku mulai ${periodeLabel} dan seterusnya; bulan sebelumnya tidak berubah.` : `Tarif yang berlaku pada ${periodeLabel}. Golongan tiap pegawai diisi di menu Pegawai.`}</p>
                        </div>
                        {isAdmin && !editing && (
                          <button onClick={() => setTarifDraft(uang.tarifList.map(t => ({ ...t })))} className="px-4 py-2 rounded-lg text-[11px] font-semibold bg-slate-800 text-white flex items-center gap-1.5"><Edit3 size={12}/> Ubah Tarif</button>
                        )}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left min-w-[560px]">
                          <thead className="bg-slate-50">
                            <tr><th className={th}>Golongan</th><th className={`${th} text-right`}>Lembur/jam (kerja)</th><th className={`${th} text-right`}>Lembur/jam (libur)</th><th className={`${th} text-right`}>Uang makan/hari</th></tr>
                          </thead>
                          <tbody>
                            {!editing && uang.tarifList.map(t => (
                              <tr key={t.kode} className="border-t border-slate-50">
                                <td className={`${td} font-semibold`}>{t.kode}</td>
                                <td className={`${td} text-right`}>{formatRupiah(t.lembur)}</td><td className={`${td} text-right`}>{formatRupiah(t.lemburL)}</td><td className={`${td} text-right`}>{formatRupiah(t.makan)}</td>
                              </tr>
                            ))}
                            {editing && tarifDraft.map((t, i) => (
                              <tr key={i} className="border-t border-slate-50">
                                <td className={td}><input type="text" value={t.kode} onChange={e => ubahDraft(i, 'kode', e.target.value)} className="w-24 p-2 bg-slate-50 rounded-lg border border-slate-200 text-[11px] font-semibold outline-none" /></td>
                                {['lembur', 'lemburL', 'makan'].map(k => (
                                  <td key={k} className={`${td} text-right`}><input type="number" min="0" value={t[k]} onChange={e => ubahDraft(i, k, e.target.value)} className="w-28 p-2 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-right outline-none" /></td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {editing && (
                        <div className="flex flex-wrap items-center gap-2 mt-4">
                          <button onClick={() => { const kode = window.prompt('Kode golongan baru (contoh: PPPK IX):'); if (kode && kode.trim()) setTarifDraft([...tarifDraft, { kode: kode.trim(), lembur: 0, lemburL: 0, makan: 0 }]); }} className="px-4 py-2 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-600 flex items-center gap-1.5"><Plus size={12}/> Tambah Golongan</button>
                          <span className="flex-1"></span>
                          <button onClick={() => setTarifDraft(null)} className="px-4 py-2 rounded-lg text-[11px] font-semibold text-slate-500 hover:bg-slate-50">Batal</button>
                          <button onClick={async () => { const ok = await simpanTarifLembur(monthPrefix, tarifDraft); if (ok) setTarifDraft(null); }} className="px-4 py-2 rounded-lg text-[11px] font-semibold bg-indigo-600 text-white">Simpan Tarif</button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}


              {(!canApproveLembur || (lemburView !== 'presensi' && lemburView !== 'uang')) && (<>
              {/* === TAHAP 2B (2027): PENGAJUAN LEMBUR TIM === */}
              {monthPrefix >= '2027-01' && (() => {
                const isAdm = user.role === 'admin', isPim = user.role === 'pimpinan' || isAdm; // isPim = boleh memutuskan (Admin ikut)
                const pjBulan = lemburTim.filter(p => (p.tanggal || '').startsWith(monthPrefix));
                const terlihat = (isPim || isAdm) ? pjBulan : pjBulan.filter(p => p.ketua === user.username || (p.anggota || []).some(x => x.username === user.username));
                const adaMenunggu = (p) => (p.anggota || []).some(x => x.status === 'menunggu');
                const daftar = [...terlihat].sort((a, b) => (adaMenunggu(b) - adaMenunggu(a)) || (a.tanggal || '').localeCompare(b.tanggal || ''));
                const f = lemburTimForm;
                const timF = f && timKerja.find(t => t.id === f.timId);
                const targetOpsi = f && timF && f.tanggal ? targetTim.filter(t => t.timId === timF.id && t.status === 'disetujui' && t.ym === f.tanggal.slice(0, 7)) : [];
                const calonAnggota = (tim) => tim ? [tim.ketua, ...(tim.anggota || [])].filter((v, i, arr) => v && arr.indexOf(v) === i) : [];
                const isiAnggotaDariTarget = (form, tid) => {
                  const t = targetTim.find(x => x.id === tid);
                  const tim = timKerja.find(x => x.id === form.timId);
                  return calonAnggota(tim).map(un => ({ username: un, pilih: !!(t && (t.alokasi || {})[un]), uraian: t ? t.uraian : '' }));
                };
                const inputCls = "w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-400";
                const stCls = (st) => st === 'disetujui' ? 'bg-green-100 text-green-700' : st === 'ditolak' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700';
                const stLabel = (st) => st === 'disetujui' ? 'Disetujui' : st === 'ditolak' ? 'Ditolak' : 'Menunggu';
                return (
                  <div className="bg-white rounded-2xl border border-indigo-100 shadow-sm p-5 md:p-6 mb-6">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Users size={16} className="text-indigo-600"/> Pengajuan Lembur Tim {periodeLabel}</p>
                        <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">Mulai 2027 lembur diajukan Ketua Tim beserta anggotanya berdasarkan target tim yang disetujui, lalu diputuskan Pimpinan. Anggota yang disetujui otomatis masuk daftar lembur (presensi, SPKL &amp; uang lembur).</p>
                      </div>
                      {timSayaPimpin.length > 0 && !f && (
                        <button onClick={() => setLemburTimForm({ timId: timSayaPimpin[0].id, tanggal: '', targetId: '', anggota: [], catatan: '' })} className="shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2"><Plus size={14}/> Ajukan Lembur Tim</button>
                      )}
                    </div>

                    {f && (
                      <div className="mt-5 pt-5 border-t border-slate-100 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <p className="text-[10px] font-semibold text-slate-500 mb-1">Tim</p>
                            <select className={inputCls} value={f.timId} onChange={e => setLemburTimForm({ ...f, timId: e.target.value, targetId: '', anggota: [] })}>
                              {timSayaPimpin.map(t => <option key={t.id} value={t.id}>{t.nama}</option>)}
                            </select>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-500 mb-1">Tanggal lembur</p>
                            <input type="date" min={LEMBUR_TIM_MULAI} className={inputCls} value={f.tanggal} onChange={e => setLemburTimForm({ ...f, tanggal: e.target.value, targetId: '', anggota: [] })}/>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-500 mb-1">Target tim yang dikerjakan (wajib)</p>
                            <select className={inputCls} disabled={!f.tanggal} value={f.targetId} onChange={e => setLemburTimForm({ ...f, targetId: e.target.value, anggota: isiAnggotaDariTarget(f, e.target.value) })}>
                              <option value="">{!f.tanggal ? 'Pilih tanggal dulu' : targetOpsi.length ? '-- Pilih target --' : 'Tidak ada target disetujui di bulan ini'}</option>
                              {targetOpsi.map(t => <option key={t.id} value={t.id}>{t.uraian} ({t.volume} {t.satuan}){t.jenis === 'adhoc' ? ' — Adhoc' : ''}</option>)}
                            </select>
                          </div>
                        </div>
                        {f.targetId && (
                          <div className="space-y-2">
                            <p className="text-[10px] font-semibold text-slate-500">Anggota yang lembur &amp; uraian pekerjaannya (anggota yang mendapat alokasi target ini sudah dicentang)</p>
                            {(f.anggota || []).map((x, idx) => {
                              const lain = f.tanggal ? lemburTimLain(x.username, f.tanggal) : [];
                              return (
                                <div key={x.username} className={`p-3 rounded-xl border ${x.pilih ? 'border-indigo-200 bg-indigo-50/40' : 'border-slate-100'}`}>
                                  <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                                    <input type="checkbox" className="w-4 h-4 accent-indigo-600" checked={!!x.pilih} onChange={e => setLemburTimForm({ ...f, anggota: f.anggota.map((y, i) => i === idx ? { ...y, pilih: e.target.checked } : y) })}/>
                                    {namaPegawai(x.username)}{x.username === timF.ketua ? ' (ketua)' : ''}
                                    {lain.length > 0 && <span className="text-[9px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">juga diajukan: {lain.map(p => p.timNama).join(', ')}</span>}
                                  </label>
                                  {x.pilih && (
                                    <textarea rows={2} className={`${inputCls} mt-2`} placeholder="Uraian pekerjaan lembur (akan menjadi uraian SPKL)" value={x.uraian}
                                      onChange={e => setLemburTimForm({ ...f, anggota: f.anggota.map((y, i) => i === idx ? { ...y, uraian: e.target.value } : y) })}/>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <input className={inputCls} placeholder="Catatan untuk Pimpinan (opsional)" value={f.catatan} onChange={e => setLemburTimForm({ ...f, catatan: e.target.value })}/>
                        <div className="flex gap-2">
                          <button onClick={ajukanLemburTim} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-[11px] font-semibold flex items-center gap-1.5"><Send size={13}/> Ajukan ke Pimpinan</button>
                          <button onClick={() => setLemburTimForm(null)} className="bg-white border border-slate-200 text-slate-500 px-4 py-2 rounded-lg text-[11px] font-semibold">Batal</button>
                        </div>
                      </div>
                    )}

                    <div className="mt-5 space-y-4">
                      {daftar.length === 0 ? (
                        <p className="text-[11px] text-slate-400 text-center py-4">Belum ada pengajuan lembur tim pada {periodeLabel}.</p>
                      ) : daftar.map(pj => {
                        const menunggu = (pj.anggota || []).filter(x => x.status === 'menunggu');
                        return (
                          <div key={pj.id} className="rounded-xl border border-slate-100 overflow-hidden">
                            <div className="px-4 py-3 bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-800">{formatTanggalPanjang(pj.tanggal)} &middot; {pj.timNama}</p>
                                <p className="text-[10px] text-slate-500 mt-0.5">Ketua: {pj.ketuaNama} &middot; Target: <span className="font-semibold text-slate-600">{pj.targetUraian}</span>{pj.terlambat && <span className="ml-1.5 text-[8px] font-semibold text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">Diajukan Terlambat</span>}</p>
                                {pj.catatan && <p className="text-[10px] text-slate-500 mt-0.5">Catatan: {pj.catatan}</p>}
                              </div>
                              <div className="flex flex-wrap gap-2 shrink-0">
                                {isPim && menunggu.length > 0 && (
                                  <>
                                    <button onClick={() => putuskanLemburTim(pj, menunggu.map(x => x.username), 'disetujui')} className="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg text-[10px] font-semibold flex items-center gap-1"><CheckCircle2 size={12}/> Setujui Semua ({menunggu.length})</button>
                                    <button onClick={() => putuskanLemburTim(pj, menunggu.map(x => x.username), 'ditolak')} className="bg-white border border-red-200 text-red-600 hover:bg-red-50 px-3 py-1.5 rounded-lg text-[10px] font-semibold flex items-center gap-1"><X size={12}/> Tolak Semua</button>
                                  </>
                                )}
                                {pj.ketua === user.username && menunggu.length === (pj.anggota || []).length && (
                                  <button onClick={() => hapusPengajuanLemburTim(pj)} className="bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 px-3 py-1.5 rounded-lg text-[10px] font-semibold flex items-center gap-1"><Trash2 size={12}/> Batalkan Pengajuan</button>
                                )}
                              </div>
                            </div>
                            <div className="divide-y divide-slate-50">
                              {(pj.anggota || []).filter(x => isPim || isAdm || pj.ketua === user.username || x.username === user.username).map(x => {
                                const pr = canApproveLembur ? getPresensiLembur(x.username, pj.tanggal) : null;
                                const lain = lemburTimLain(x.username, pj.tanggal, pj.id);
                                return (
                                  <div key={x.username} className="px-4 py-3 flex flex-col md:flex-row md:items-start gap-3">
                                    <div className="flex-1 min-w-0">
                                      <p className="text-[11px] font-semibold text-indigo-600">{x.nama} <span className={`ml-1 text-[8px] font-semibold px-2 py-0.5 rounded ${stCls(x.status)}`}>{stLabel(x.status)}</span>{lain.length > 0 && <span className="ml-1 text-[8px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">juga lembur di {lain.map(p => p.timNama).join(', ')} (dihitung 1x)</span>}</p>
                                      <p className="text-xs text-slate-700 mt-1 whitespace-pre-wrap break-words">{x.uraian}</p>
                                      {x.status === 'ditolak' && x.catatan && <p className="text-[10px] text-red-600 mt-1">Alasan: {x.catatan}</p>}
                                      {(isPim || isAdm || pj.ketua === user.username) && (() => {
                                        const rp = reports.find(r => r.userId === x.username && r.targetTimId === pj.targetId);
                                        if (!rp) return null;
                                        return String(rp.linkDrive || '').trim()
                                          ? <p className="text-[10px] text-green-700 mt-1.5 flex items-center gap-1"><Link size={11}/> Bukti dukung pekerjaan sudah diinput &middot; <a href={bukaLinkBukti(rp.linkDrive)} target="_blank" rel="noopener noreferrer" className="font-semibold underline">Buka</a></p>
                                          : <p className="text-[10px] text-amber-700 bg-amber-50 rounded px-2 py-1 mt-1.5 inline-flex items-center gap-1"><AlertCircle size={11}/> Info: pekerjaan ini belum diinput bukti dukungnya oleh pegawai.</p>;
                                      })()}
                                      {pr && (pr.ada ? (
                                        <p className="text-[10px] text-slate-600 mt-1.5 flex flex-wrap items-center gap-1.5"><span className="flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded font-semibold"><Clock size={11}/> {pr.jamDatang || '-'} &ndash; {pr.jamPulang || '-'}</span><span className={`font-semibold px-2 py-0.5 rounded ${pr.jamLembur > 0 ? 'bg-indigo-600 text-white' : 'bg-red-100 text-red-700'}`}>{pr.jamLembur} jam</span><span className={`px-2 py-0.5 rounded ${pr.tone === 'baik' ? 'bg-green-50 text-green-700' : pr.tone === 'buruk' ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-500'}`}>{pr.cek}</span></p>
                                      ) : <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-1"><Clock size={11}/> Jam presensi belum diunggah</p>)}
                                    </div>
                                    {isPim && (
                                      <div className="flex gap-2 shrink-0">
                                        {x.status === 'menunggu' ? (
                                          <>
                                            <button onClick={() => putuskanLemburTim(pj, [x.username], 'disetujui')} className="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg text-[10px] font-semibold flex items-center gap-1"><CheckCircle2 size={12}/> Setujui</button>
                                            <button onClick={() => putuskanLemburTim(pj, [x.username], 'ditolak')} className="bg-white border border-red-200 text-red-600 hover:bg-red-50 px-3 py-1.5 rounded-lg text-[10px] font-semibold flex items-center gap-1"><X size={12}/> Tolak</button>
                                          </>
                                        ) : (
                                          <button onClick={() => putuskanLemburTim(pj, [x.username], 'batal')} className="bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 px-3 py-1.5 rounded-lg text-[9px] font-semibold flex items-center gap-1"><RotateCcw size={11}/> Batalkan Keputusan</button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* BARU: PANEL BATAS WAKTU & AKSES ENTRI LEMBUR */}
              {(() => {
                const aksesSaya = getAksesLembur(monthPrefix, user.username);
                const cfg = lemburAkses[monthPrefix] || {};
                const lewat = formatDateLocal(new Date()) > aksesSaya.batas;
                const mode = cfg.mode || 'otomatis';
                const statusUmum = mode === 'tutup' ? 'DITUTUP oleh Admin'
                  : mode === 'buka' ? (cfg.bukaUntuk === 'semua' ? 'DIBUKA oleh Admin untuk semua pegawai' : `DIBUKA oleh Admin untuk ${(cfg.pegawai || []).length} pegawai tertentu${lewat ? '' : ' (pegawai lain masih terbuka sesuai batas waktu)'}`)
                  : lewat ? 'DITUTUP otomatis (batas waktu sudah lewat)' : 'TERBUKA (otomatis sesuai batas waktu)';
                const terbukaUmum = mode === 'buka' ? true : mode === 'tutup' ? false : !lewat;
                const pegawaiPilihan = users.filter(u => u.role !== 'admin' && u.status !== 'nonaktif' && u.status !== 'Nonaktif').sort((a, b) => (a.name || '').localeCompare(b.name || ''));
                return (
                  <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 md:p-6 mb-6">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold text-slate-400">Batas entri lembur {periodeLabel}</p>
                        <p className="text-sm font-semibold text-slate-800 mt-0.5">{formatTanggalPanjang(aksesSaya.batas)}</p>
                        <p className={`text-[10px] font-semibold mt-1 ${user.role === 'admin' || user.role === 'pimpinan' ? (terbukaUmum ? 'text-green-600' : 'text-red-600') : (aksesSaya.terbuka ? 'text-green-600' : 'text-red-600')}`}>
                          Status: {user.role === 'admin' || user.role === 'pimpinan' ? statusUmum : (aksesSaya.terbuka ? (aksesSaya.sumber === 'admin_buka' ? 'DIBUKA oleh Admin untuk Anda' : 'TERBUKA') : (aksesSaya.sumber === 'admin_tutup' ? 'DITUTUP oleh Admin' : 'DITUTUP (batas waktu sudah lewat)'))}
                        </p>
                        {cfg.diubahOleh && ['admin', 'pimpinan'].includes(user.role) && (
                          <p className="text-[9px] text-slate-400 mt-1">Terakhir diatur oleh {cfg.diubahOleh}{cfg.diubahAt && cfg.diubahAt.toDate ? ` \u00b7 ${cfg.diubahAt.toDate().toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}</p>
                        )}
                      </div>
                      {user.role === 'admin' && (
                        <div className="flex flex-wrap gap-2 shrink-0">
                          <button onClick={() => simpanAksesLembur(monthPrefix, 'buka', 'semua')} className={`px-3 py-2 rounded-lg text-[10px] font-semibold border ${mode === 'buka' && cfg.bukaUntuk === 'semua' ? 'bg-green-600 border-green-600 text-white' : 'bg-white border-green-200 text-green-700 hover:bg-green-50'}`}>Buka untuk Semua</button>
                          <button onClick={() => { setAksesPickerSelection(mode === 'buka' && cfg.bukaUntuk === 'tertentu' ? (cfg.pegawai || []) : []); setShowAksesPicker(!showAksesPicker); }} className={`px-3 py-2 rounded-lg text-[10px] font-semibold border ${mode === 'buka' && cfg.bukaUntuk === 'tertentu' ? 'bg-green-600 border-green-600 text-white' : 'bg-white border-green-200 text-green-700 hover:bg-green-50'}`}>Buka untuk Pegawai Tertentu</button>
                          <button onClick={() => simpanAksesLembur(monthPrefix, 'tutup')} className={`px-3 py-2 rounded-lg text-[10px] font-semibold border ${mode === 'tutup' ? 'bg-red-600 border-red-600 text-white' : 'bg-white border-red-200 text-red-600 hover:bg-red-50'}`}>Tutup</button>
                          <button onClick={() => simpanAksesLembur(monthPrefix, 'otomatis')} className={`px-3 py-2 rounded-lg text-[10px] font-semibold border ${mode === 'otomatis' ? 'bg-slate-800 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>Otomatis</button>
                        </div>
                      )}
                    </div>
                    {user.role === 'admin' && showAksesPicker && (
                      <div className="mt-5 pt-5 border-t border-slate-100">
                        <p className="text-[10px] font-semibold text-slate-500 mb-3">Pilih pegawai yang dibuka aksesnya untuk {periodeLabel}:</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-60 overflow-y-auto">
                          {pegawaiPilihan.map(u => (
                            <label key={u.firestoreId || u.username} className="flex items-center gap-2 p-2 rounded-lg border border-slate-100 hover:bg-slate-50 cursor-pointer text-[11px] text-slate-700">
                              <input type="checkbox" className="w-4 h-4 accent-indigo-600" checked={aksesPickerSelection.includes(u.username)}
                                onChange={e => setAksesPickerSelection(e.target.checked ? [...aksesPickerSelection, u.username] : aksesPickerSelection.filter(x => x !== u.username))}/>
                              {u.name}
                            </label>
                          ))}
                        </div>
                        <div className="flex gap-2 mt-4">
                          <button disabled={aksesPickerSelection.length === 0} onClick={() => simpanAksesLembur(monthPrefix, 'buka', 'tertentu', aksesPickerSelection)} className="bg-green-600 disabled:bg-slate-300 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-[10px] font-semibold">Simpan ({aksesPickerSelection.length} pegawai)</button>
                          <button onClick={() => setShowAksesPicker(false)} className="bg-white border border-slate-200 text-slate-500 px-4 py-2 rounded-lg text-[10px] font-semibold">Batal</button>
                        </div>
                      </div>
                    )}
                    {['admin', 'pimpinan'].includes(user.role) && (cfg.riwayat || []).length > 0 && (
                      <details className="mt-4">
                        <summary className="text-[10px] font-semibold text-indigo-600 cursor-pointer">Riwayat pengaturan akses ({cfg.riwayat.length})</summary>
                        <ul className="mt-2 space-y-1">
                          {[...cfg.riwayat].reverse().map((r, i) => (
                            <li key={i} className="text-[10px] text-slate-500">{new Date(r.waktu).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} &middot; <span className="font-semibold text-slate-600">{r.oleh}</span>: {r.keterangan}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                );
              })()}

              {/* FILTER */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6">
                <div className="flex flex-wrap gap-2">
                  {statusChips.filter(c => c.key !== 'lama' || c.count > 0 || lemburStatusFilter === 'lama').map(c => (
                    <button key={c.key} onClick={() => setLemburStatusFilter(c.key)}
                      className={`px-3.5 py-2 rounded-lg text-[10px] font-semibold transition-colors ${lemburStatusFilter === c.key ? c.cls : 'bg-white border border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
                      {c.label} ({c.count})
                    </button>
                  ))}
                </div>
                {canApproveLembur && (
                  <div className="flex flex-wrap gap-2">
                    <select value={lemburStaffFilter} onChange={e => setLemburStaffFilter(e.target.value)}
                      className="flex-1 md:flex-none p-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 shadow-sm outline-none">
                      <option value="Semua">Semua Pegawai</option>
                      {staffOptions.map(u => <option key={u.firestoreId || u.username} value={u.username}>{u.name}</option>)}
                    </select>
                    <button onClick={() => exportLemburToExcel(rows, periodeLabel)}
                      className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors shrink-0">
                      <Download size={14}/> Excel
                    </button>
                    {user.role === 'admin' && cetakLemburButtons}
                  </div>
                )}
              </div>

              {/* DAFTAR LEMBUR PER TANGGAL */}
              {groups.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center">
                  <p className="text-[11px] font-semibold text-slate-400">Tidak ada uraian lembur untuk pilihan ini pada {periodeLabel}.</p>
                  {!canApproveLembur && (
                    <button onClick={() => setActiveTab('agenda')} className="mt-4 text-[10px] font-semibold text-indigo-600 underline">Buka Agenda Kerja untuk mengajukan lembur</button>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  {groups.map(g => {
                    const pendingIds = g.items.filter(a => a.lemburStatus === 'menunggu').map(a => a.id);
                    return (
                      <div key={g.date} className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                        <div className="flex items-center justify-between gap-3 px-5 md:px-6 py-4 bg-slate-50 border-b border-slate-100">
                          <div>
                            <p className="text-xs font-semibold text-slate-700">{formatTanggal(g.date)}</p>
                            <p className="text-[9px] text-slate-400 mt-0.5">{g.items.length} uraian lembur</p>
                          </div>
                          {canApproveLembur && pendingIds.length > 1 && (
                            <button onClick={() => reviewLembur(pendingIds, 'disetujui')}
                              className="shrink-0 bg-green-600 hover:bg-green-700 text-white px-3 py-2 rounded-lg text-[9px] font-semibold flex items-center gap-1.5">
                              <CheckCircle2 size={12}/> Setujui Semua ({pendingIds.length})
                            </button>
                          )}
                        </div>
                        <div className="divide-y divide-slate-100">
                          {g.items.map(a => {
                            const st = statusOf(a);
                            const staff = users.find(u => u.username === a.userId);
                            return (
                              <div key={a.id} className="px-5 md:px-6 py-4 flex flex-col md:flex-row md:items-start gap-4">
                                <div className="flex-1 min-w-0">
                                  {canApproveLembur && (
                                    <p className="text-[11px] font-semibold text-indigo-600">{getLemburStaffName(a)}{staff && staff.jabatan ? <span className="text-slate-400 font-medium"> &middot; {staff.jabatan}</span> : null}</p>
                                  )}
                                  <p className="text-xs text-slate-700 font-medium leading-relaxed mt-1 break-words whitespace-pre-wrap">{a.taskName}</p>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                    <span className={`px-2 py-0.5 text-[8px] font-semibold rounded-md ${st === 'disetujui' ? 'bg-green-100 text-green-700' : st === 'ditolak' ? 'bg-red-100 text-red-700' : st === 'menunggu' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
                                      {st === 'disetujui' ? 'Disetujui' : st === 'ditolak' ? 'Ditolak' : st === 'menunggu' ? 'Menunggu Persetujuan' : 'Data Lama (tanpa persetujuan)'}
                                    </span>
                                    {a.lemburStatus && a.lemburTerlambat && (
                                      <span className="px-2 py-0.5 text-[8px] font-semibold rounded-md bg-red-50 text-red-600 border border-red-200">Diajukan Terlambat</span>
                                    )}
                                    {(a.volume || a.satuan) && (
                                      <span className="px-2 py-0.5 text-[8px] font-semibold rounded-md bg-slate-50 text-slate-500">{a.volume} {a.satuan}</span>
                                    )}
                                    {a.isPekerjaanBersambung && !a.isRangeEndDay && (
                                      <span className="px-2 py-0.5 text-[8px] font-semibold rounded-md bg-indigo-50 text-indigo-500">Pekerjaan bersambung</span>
                                    )}
                                  </div>
                                  {/* BARU: JAM PRESENSI & TOTAL JAM LEMBUR (dari PDF presensi) */}
                                  {a.lemburStatus && a.date >= '2026-10-01' && (() => {
                                    const pr = getPresensiLembur(a.userId, a.date);
                                    if (!pr.ada) return <p className="text-[10px] mt-2 text-slate-400 flex items-center gap-1.5"><Clock size={11}/> Jam presensi belum diunggah</p>;
                                    const diperiksa = a.lemburDiperiksaAt && typeof a.lemburDiperiksaAt.toDate === 'function' ? a.lemburDiperiksaAt.toDate() : null;
                                    const masukSetelah = a.lemburStatus === 'disetujui' && diperiksa && pr.waktuData && pr.waktuData > diperiksa;
                                    return (
                                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                                        <span className="flex items-center gap-1 font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded"><Clock size={11}/> {pr.jamDatang || '-'} &ndash; {pr.jamPulang || '-'}</span>
                                        {pr.statusWFH && <span className="text-slate-500 bg-slate-50 px-2 py-0.5 rounded">{pr.statusWFH}</span>}
                                        {pr.statusAbsensi && <span className="text-slate-500 bg-slate-50 px-2 py-0.5 rounded">{pr.statusAbsensi}</span>}
                                        <span className={`font-semibold px-2 py-0.5 rounded ${pr.jamLembur > 0 ? 'bg-indigo-600 text-white' : 'bg-red-100 text-red-700'}`}>{pr.jamLembur} jam lembur{pr.manual !== null ? ' (dikoreksi Admin)' : ''}</span>
                                        <span className={`px-2 py-0.5 rounded ${pr.tone === 'baik' ? 'bg-green-50 text-green-700' : pr.tone === 'buruk' ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-500'}`}>{pr.cek}</span>
                                        {masukSetelah && <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold">Jam masuk setelah disetujui</span>}
                                      </div>
                                    );
                                  })()}
                                  {/* BARU: TANGGAL ENTRI & SELISIH HARI (untuk Admin & Pimpinan) */}
                                  {canApproveLembur && a.lemburStatus && (() => {
                                    const inf = getInfoEntriLembur(a);
                                    if (!inf) return null;
                                    return (
                                      <p className="text-[10px] mt-2 leading-snug text-slate-500">
                                        Dientri {formatTanggalPanjang(inf.entriStr)}, pukul {inf.jam} &middot;{' '}
                                        <span className={`font-semibold px-1.5 py-0.5 rounded ${inf.tone === 'baik' ? 'bg-green-50 text-green-700' : inf.tone === 'sedang' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-600'}`}>{inf.label}</span>
                                      </p>
                                    );
                                  })()}
                                  {(a.lemburDiperiksaOleh || a.lemburCatatan) && (
                                    <p className="text-[9px] text-slate-400 mt-2 leading-snug">
                                      {a.lemburDiperiksaOleh && <>Diperiksa oleh <span className="font-semibold text-slate-500">{a.lemburDiperiksaOleh}</span></>}
                                      {a.lemburCatatan && <span className={st === 'ditolak' ? 'text-red-600' : ''}>{a.lemburDiperiksaOleh ? ' · ' : ''}Catatan: {a.lemburCatatan}</span>}
                                    </p>
                                  )}
                                  {canApproveLembur && a.lemburStatus && (
                                    <div className="mt-2">
                                      <button onClick={() => setLemburRiwayatOpen({ ...lemburRiwayatOpen, [a.id]: !lemburRiwayatOpen[a.id] })} className="text-[9px] font-semibold text-indigo-600 underline flex items-center gap-1"><History size={11}/> {lemburRiwayatOpen[a.id] ? 'Sembunyikan riwayat' : 'Lihat riwayat'}</button>
                                      {lemburRiwayatOpen[a.id] && (
                                        <ul className="mt-2 border-l-2 border-indigo-100 pl-3 space-y-1.5">
                                          {(a.lemburRiwayat || []).length === 0 ? (
                                            <li className="text-[9px] text-slate-400">Riwayat rinci belum tercatat (pengajuan dibuat sebelum fitur riwayat aktif). Tanggal entri terakhir tercantum di atas.</li>
                                          ) : [...a.lemburRiwayat].sort((x, y) => (x.waktu || '').localeCompare(y.waktu || '')).map((r, i) => (
                                            <li key={i} className="text-[9px] text-slate-500 leading-snug">
                                              <span className="font-semibold text-slate-600">{new Date(r.waktu).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span> &middot; {r.aksi}{r.oleh ? ` oleh ${r.oleh}` : ''}{r.catatan ? ` (${r.catatan})` : ''}
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  )}
                                  {!canApproveLembur && st === 'ditolak' && (
                                    <button onClick={() => setActiveTab('agenda')} className="mt-2 text-[9px] font-semibold text-indigo-600 underline">Perbaiki di Agenda Kerja untuk mengajukan ulang</button>
                                  )}
                                </div>
                                {canApproveLembur && st !== 'lama' && (
                                  <div className="flex gap-2 shrink-0">
                                    {st === 'menunggu' ? (
                                      <>
                                        <button onClick={() => reviewLembur([a.id], 'disetujui')} className="bg-green-600 hover:bg-green-700 text-white px-3.5 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1.5"><CheckCircle2 size={13}/> Setujui</button>
                                        <button onClick={() => reviewLembur([a.id], 'ditolak')} className="bg-white border border-red-200 text-red-600 hover:bg-red-50 px-3.5 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1.5"><X size={13}/> Tolak</button>
                                      </>
                                    ) : (
                                      <button onClick={() => reviewLembur([a.id], 'menunggu')} className="bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 px-3 py-2 rounded-lg text-[9px] font-semibold flex items-center gap-1.5"><RotateCcw size={12}/> Batalkan Keputusan</button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              </>)}
            </div>
          );
        })()}

        {activeTab === 'kob' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
            {renderPeriodeBanner('Kinerja Organisasi Bulanan (KOB)')}

            {/* MONITORING PROGRES PENGISIAN KOB -- khusus admin & pimpinan */}
            {['admin', 'pimpinan'].includes(user.role) && (
              <div className="bg-slate-900 text-white rounded-2xl p-6 md:p-8 mb-8">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                  <div className="flex items-center gap-4">
                    <div className="bg-indigo-500/10 p-3 rounded-xl text-indigo-400"><BarChart3 size={22}/></div>
                    <div>
                      <h3 className="font-semibold text-sm tracking-tight">Monitoring Pengisian KOB</h3>
                      <p className="text-[10px] text-slate-500 mt-1">
                        {kobMonitoringData.filter(r => r.isComplete).length} dari {kobMonitoringData.length} Ketua Tim sudah mengisi lengkap bulan ini
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <select 
                      value={exportFormat} 
                      onChange={(e) => setExportFormat(e.target.value)}
                      className="bg-slate-800 border border-slate-700 text-white px-3 rounded-xl font-semibold text-[9px] outline-none"
                    >
                      <option value="excel">Excel</option>
                      <option value="pdf">PDF</option>
                    </select>
                    <button 
                      onClick={() => exportFormat === 'excel' ? exportKOBToExcel() : exportKOBToPDF()} 
                      className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-xl text-[9px] font-semibold flex items-center gap-2 shadow-sm transition-colors shrink-0"
                    >
                      <Download size={13}/> Cetak KOB (Gabungan)
                    </button>
                    {`${selectedYear}-${String(selectedMonth).padStart(2, '0')}` >= TARGET_TIM_MULAI && (
                      <button onClick={() => sinkronKOBSemua(selectedMonth, selectedYear)} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-[9px] font-semibold flex items-center gap-2 shrink-0"><RotateCcw size={13}/> Perbarui dari Target Tim</button>
                    )}
                  </div>
                </div>
                {kobMonitoringData.length === 0 ? (
                  <p className="text-[10px] text-slate-500 text-center py-6">Belum ada Ketua Tim aktif yang perlu dipantau.</p>
                ) : (
                  <div className="space-y-3">
                    {kobMonitoringData.map(({ staff, totalIKU, filledCount, isComplete }, idx) => (
                      <div key={idx} className="flex items-center gap-4 bg-slate-800/30 border border-slate-800 rounded-xl p-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <p className="font-semibold text-[11px] truncate">{staff.name}</p>
                            <span className={`shrink-0 text-[8px] font-semibold px-3 py-1 rounded-full ${totalIKU === 0 ? 'bg-slate-700 text-slate-400' : isComplete ? 'bg-green-500/10 text-green-400' : 'bg-amber-500/10 text-amber-400'}`}>
                              {totalIKU === 0 ? "Belum ada IKU" : isComplete ? "Lengkap" : "Proses"}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full transition-all ${isComplete ? 'bg-green-500' : 'bg-amber-500'}`} style={{ width: `${totalIKU ? Math.min(100, Math.round((filledCount / totalIKU) * 100)) : 0}%` }}></div>
                            </div>
                            <span className="text-[9px] font-semibold text-slate-400 shrink-0">{filledCount} / {totalIKU} IKU</span>
                          </div>
                        </div>
                        <button onClick={() => setFilterStaffName(staff.name)} className="shrink-0 text-[8px] font-semibold text-indigo-400 hover:text-indigo-300 underline">Lihat</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* PENGISIAN KOB -- Ketua Tim (milik sendiri) */}
            {user.role === 'ketua' && `${selectedYear}-${String(selectedMonth).padStart(2, '0')}` >= TARGET_TIM_MULAI && (() => {
              const ymK = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
              const tanpaIku = targetTim.filter(t => t.ym === ymK && t.status === 'disetujui' && !t.iku && timSayaPimpin.some(x => x.id === t.timId));
              const diabaikan = targetUntukKOB(user.username, ymK).filter(t => t.kobDiabaikan);
              return (
                <div className="bg-indigo-50 border border-indigo-100 rounded-2xl p-5 mb-6 space-y-2">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <p className="text-[11px] text-indigo-900 leading-relaxed">Mulai 2027, KOB terisi otomatis dari <b>target tim yang disetujui</b> (target = volume, realisasi = realisasi anggota). Baris tetap bisa diedit atau dihapus.</p>
                    <button onClick={() => sinkronKOBdariTarget(user.username, selectedMonth, selectedYear, true)} className="shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-[10px] font-semibold flex items-center gap-1.5"><RotateCcw size={12}/> Perbarui dari Target Tim</button>
                  </div>
                  {tanpaIku.length > 0 && <p className="text-[10px] font-semibold text-amber-700">{tanpaIku.length} target disetujui belum memiliki IKU sehingga tidak masuk KOB: {tanpaIku.map(t => t.uraian).join('; ')}.</p>}
                  {diabaikan.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] text-slate-600">Dihapus dari KOB:</span>
                      {diabaikan.map(t => <button key={t.id} onClick={() => pulihkanTargetKOB(t)} className="text-[10px] bg-white border border-indigo-200 text-indigo-700 px-2 py-0.5 rounded-full hover:bg-indigo-50">Pulihkan: {t.uraian}</button>)}
                    </div>
                  )}
                </div>
              );
            })()}
            {user.role === 'ketua' && (
              ikuKetuaPada(user, selectedMonth, selectedYear).length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center">
                  <p className="text-[11px] font-semibold text-slate-400">{`${selectedYear}-${String(selectedMonth).padStart(2, '0')}` >= TARGET_TIM_MULAI ? 'Belum ada IKU pada tim yang Anda pimpin. Lengkapi IKU tim di menu Target Kerja Tim > Data Tim.' : 'Belum ada IKU yang ditugaskan untuk Anda. Silakan hubungi Admin untuk mengatur IKU di Data Pegawai.'}</p>
                </div>
              ) : (
                <div className="space-y-6">
                  {ikuKetuaPada(user, selectedMonth, selectedYear).map((iku, ikuIdx) => {
                    const rows = currentFilteredKOB.filter(k => k.iku === iku);
                    return (
                      <div key={ikuIdx} className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 md:p-8">
                        <div className="flex items-start justify-between gap-4 mb-6">
                          <div>
                            <p className="text-[9px] font-semibold text-indigo-500 mb-1">IKU {ikuIdx + 1}</p>
                            <h4 className="font-semibold text-slate-800 text-sm">{iku}</h4>
                          </div>
                          <button 
                            onClick={() => { resetKOBForm(); setNewKOB({ iku, iki: '', satuan: '', target: '', realisasi: '', linkBuktiDukung: '', originalAgendaId: '' }); setShowKOBModal(true); }}
                            className="shrink-0 bg-indigo-600 text-white px-4 py-2.5 rounded-xl font-semibold text-[9px] flex items-center gap-2 shadow-sm"
                          >
                            <Plus size={14}/> Tambah IKI
                          </button>
                        </div>
                        {rows.length === 0 ? (
                          <p className="text-[10px] text-slate-400 text-center py-6 border border-dashed border-slate-200 rounded-xl">Belum ada IKI diisi untuk IKU ini bulan ini.</p>
                        ) : (
                          <div className="space-y-3">
                            {rows.map(r => (
                              <div key={r.id} className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex-1 flex items-start gap-2 flex-wrap">
                                    <p className="font-semibold text-slate-700 text-[11px]">{r.iki}</p>
                                    <button onClick={() => copyTextToClipboard(r.iki, 'Uraian IKI')} className="p-1 text-slate-400 hover:text-indigo-600 shrink-0" title="Salin uraian"><Copy size={12}/></button>
                                    {r.sumberTargetId && (r.diubahManual
                                      ? <span className="text-[8px] font-semibold bg-amber-100 text-amber-700 px-2 py-0.5 rounded">Disesuaikan manual <button onClick={() => kembalikanKOBOtomatis(r)} className="underline ml-1">kembalikan otomatis</button></span>
                                      : <span className="text-[8px] font-semibold bg-sky-100 text-sky-700 px-2 py-0.5 rounded">Otomatis dari Target Tim</span>)}
                                  </div>
                                  <div className="flex gap-2 shrink-0">
                                    <button onClick={() => { setIsEditingKOB(true); setCurrentKOBId(r.id); setNewKOB({ iku: r.iku, iki: r.iki, satuan: r.satuan, target: r.target, realisasi: r.realisasi, linkBuktiDukung: r.linkBuktiDukung || '', originalAgendaId: '' }); setShowKOBModal(true); }} className="p-2 bg-indigo-50 text-indigo-600 rounded-lg"><Edit3 size={13}/></button>
                                    <button onClick={() => handleDeleteKOB(r.id)} className="p-2 bg-red-50 text-red-500 rounded-lg"><Trash2 size={13}/></button>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 mt-3 text-[9px] text-slate-500">
                                  <span>Satuan: <b className="text-slate-700">{r.satuan}</b></span>
                                  <span>Target: <b className="text-slate-700">{r.target}</b></span>
                                  <span>Realisasi: <b className="text-slate-700">{r.realisasi}</b></span>
                                  {r.linkBuktiDukung && (
                                    <span className="flex items-center gap-1.5">
                                      <a href={r.linkBuktiDukung.startsWith('http') ? r.linkBuktiDukung : `https://${r.linkBuktiDukung}`} target="_blank" rel="noopener noreferrer" className="text-indigo-500 font-semibold underline">Lihat Bukti Dukung</a>
                                      <button onClick={() => copyTextToClipboard(r.linkBuktiDukung, 'Link Bukti Dukung')} className="text-slate-400 hover:text-indigo-600" title="Salin link"><Copy size={12}/></button>
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {/* TAMPILAN ADMIN/PIMPINAN: telusuri entri KOB per Ketua Tim (baca saja) */}
            {['admin', 'pimpinan'].includes(user.role) && (
              filterStaffName === 'Semua' ? (
                <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center mt-8">
                  <p className="text-[11px] font-semibold text-slate-400">Pilih nama Ketua Tim pada dropdown "Data Saya" di atas (atau tombol "Lihat" pada monitoring) untuk melihat detail entri KOB-nya.</p>
                </div>
              ) : (
                <div className="space-y-6 mt-8">
                  <h3 className="font-semibold text-slate-800 text-sm">Detail KOB: {filterStaffName}</h3>
                  {(() => {
                    const ketuaStaff = users.find(u => u.name === filterStaffName);
                    const assignedList = ikuKetuaPada(ketuaStaff, selectedMonth, selectedYear);
                    if (assignedList.length === 0) {
                      return <p className="text-[10px] text-slate-400 text-center py-6 bg-white border border-dashed border-slate-200 rounded-xl">Ketua Tim ini belum memiliki IKU yang ditugaskan.</p>;
                    }
                    return assignedList.map((iku, ikuIdx) => {
                      const rows = currentFilteredKOB.filter(k => k.iku === iku);
                      return (
                        <div key={ikuIdx} className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 md:p-8">
                          <p className="text-[9px] font-semibold text-indigo-500 mb-1">IKU {ikuIdx + 1}</p>
                          <h4 className="font-semibold text-slate-800 text-sm mb-4">{iku}</h4>
                          {rows.length === 0 ? (
                            <p className="text-[10px] text-slate-400 text-center py-6 border border-dashed border-slate-200 rounded-xl">Belum ada IKI diisi untuk IKU ini bulan ini.</p>
                          ) : (
                            <div className="space-y-3">
                              {rows.map(r => (
                                <div key={r.id} className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                                  <div className="flex items-start gap-2">
                                    <p className="font-semibold text-slate-700 text-[11px]">{r.iki}</p>
                                    <button onClick={() => copyTextToClipboard(r.iki, 'Uraian IKI')} className="p-1 text-slate-400 hover:text-indigo-600 shrink-0" title="Salin uraian"><Copy size={12}/></button>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1 mt-3 text-[9px] text-slate-500">
                                    <span>Satuan: <b className="text-slate-700">{r.satuan}</b></span>
                                    <span>Target: <b className="text-slate-700">{r.target}</b></span>
                                    <span>Realisasi: <b className="text-slate-700">{r.realisasi}</b></span>
                                    {r.linkBuktiDukung && (
                                      <span className="flex items-center gap-1.5">
                                        <a href={r.linkBuktiDukung.startsWith('http') ? r.linkBuktiDukung : `https://${r.linkBuktiDukung}`} target="_blank" rel="noopener noreferrer" className="text-indigo-500 font-semibold underline">Lihat Bukti Dukung</a>
                                        <button onClick={() => copyTextToClipboard(r.linkBuktiDukung, 'Link Bukti Dukung')} className="text-slate-400 hover:text-indigo-600" title="Salin link"><Copy size={12}/></button>
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>
              )
            )}
          </div>
        )}

        {activeTab === 'users' && (
            <div className="mb-10">
              {/* BARU (2027): MASTER IKU — dipilih Ketua Tim saat membentuk tim */}
              {user.role === 'admin' && (
                <div className="bg-white rounded-2xl shadow-sm border border-indigo-100 p-5 md:p-6 mb-6">
                  <p className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Target size={16} className="text-indigo-600"/> Master IKU (Tim Kerja 2027)</p>
                  <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">Daftar IKU yang dapat dipilih Ketua Tim saat membentuk tim. IKU per ketua tim di form pegawai (dipakai menu KOB) tidak berubah.</p>
                  <div className="flex gap-2 mt-4">
                    <input value={masterIkuBaru} onChange={e => setMasterIkuBaru(e.target.value)} placeholder="Tulis IKU baru, lalu klik Tambah" className="flex-1 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-400"/>
                    <button disabled={!masterIkuBaru.trim()} onClick={() => { const v = masterIkuBaru.trim(); if (masterIku.includes(v)) { alert('IKU ini sudah ada.'); return; } simpanMasterIku([...masterIku, v]); setMasterIkuBaru(''); }} className="bg-indigo-600 disabled:bg-slate-300 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"><Plus size={13}/> Tambah</button>
                  </div>
                  {masterIku.length === 0 ? (
                    <p className="text-[10px] text-slate-400 mt-3">Belum ada IKU di master.</p>
                  ) : (
                    <ol className="mt-3 space-y-1.5">
                      {masterIku.map((k, i) => (
                        <li key={k} className="flex items-start justify-between gap-3 text-[11px] text-slate-700 bg-slate-50 rounded-lg px-3 py-2">
                          <span>{i + 1}. {k}</span>
                          <button onClick={() => { if (window.confirm(`Hapus IKU "${k}" dari master? Tim yang sudah memakai IKU ini tidak berubah.`)) simpanMasterIku(masterIku.filter(x => x !== k)); }} className="text-red-400 hover:text-red-600 shrink-0"><Trash2 size={13}/></button>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
              {/* BARU: BACKUP SELURUH DATA (Admin) */}
              {user.role === 'admin' && (
                <div className="bg-white rounded-2xl shadow-sm border border-emerald-100 p-5 md:p-6 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Download size={16} className="text-emerald-600"/> Backup Seluruh Data</p>
                    <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">Mengunduh seluruh data PIRU (pegawai, pekerjaan, agenda, penilaian, KJK, KOB, BAKIRA, Pegawai Prima, lembur, dan pengaturan) ke 2 file: Excel (mudah dibaca) dan JSON (cadangan lengkap). Hanya membaca, tidak mengubah data.</p>
                    {backupProses && <p className="text-[10px] font-semibold text-emerald-700 mt-2 flex items-center gap-1.5"><Loader2 size={12} className="animate-spin"/> {backupProses}</p>}
                  </div>
                  <button onClick={jalankanBackup} disabled={!!backupProses}
                    className="shrink-0 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white px-5 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 shadow-sm">
                    {backupProses ? <><Loader2 size={14} className="animate-spin"/> Memproses...</> : <><Download size={14}/> Backup Data</>}
                  </button>
                </div>
              )}
              <div className="bg-white rounded-2xl shadow-sm border overflow-hidden p-6 mb-6">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b text-[9px] font-semibold text-slate-400">
                      <th className="p-4">Pegawai</th>
                      <th className="p-4 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.filter(u => u.status !== 'nonaktif').map((u) => (
                      <tr key={u.firestoreId} className="border-b hover:bg-slate-50">
                        {/* KOLOM 1: INFO PEGAWAI */}
                        <td className="p-4 flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-slate-100 overflow-hidden flex-shrink-0">
                            {u.photoURL ? (
                              <img src={u.photoURL} className="w-full h-full object-cover" alt={u.name} />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-slate-400">
                                {u.name.charAt(0)}
                              </div>
                            )}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-800 tracking-tight leading-none">{u.name}</p>
                            <p className="text-indigo-500 text-[8px] font-bold mt-1">
                              @{u.username} | {u.role} | <span className="">{u.status || 'aktif'}</span>
                            </p>
                            {(() => {
                              const kgb = getKGBStatus(u.kgbBulan, u.kgbTahun);
                              if (!kgb) return null;
                              const styles = {
                                lewat: 'bg-red-100 text-red-700',
                                proses: 'bg-amber-100 text-amber-700',
                                segera: 'bg-amber-50 text-amber-600',
                                terjadwal: 'bg-teal-50 text-teal-600',
                              };
                              const teks = {
                                lewat: `KGB ${kgb.kgbLabel} sudah lewat`,
                                proses: `Saatnya proses KGB (${kgb.kgbLabel})`,
                                segera: `KGB ${kgb.kgbLabel} \u00b7 ${kgb.monthsToProses} bln lagi proses`,
                                terjadwal: `KGB: ${kgb.kgbLabel}`,
                              };
                              return (
                                <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
                                  <span className={`inline-block text-[7px] font-semibold px-2 py-0.5 rounded-full ${styles[kgb.level]}`}>{teks[kgb.level]}</span>
                                  {(kgb.level === 'proses' || kgb.level === 'lewat') && (
                                    <button 
                                      type="button"
                                      onClick={() => handleProsesKGB(u)}
                                      className="text-[7px] font-semibold px-2 py-0.5 rounded-full bg-teal-600 text-white hover:bg-teal-700 transition-colors"
                                    >
                                      Tandai Selesai &middot; +2 Thn
                                    </button>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        </td>

                        {/* KOLOM 2: TOMBOL AKSI */}
                        <td className="p-4 text-center">
                          <div className="flex justify-center gap-2">
                            {/* Tombol Edit */}
                            <button 
                              type="button"
                              onClick={() => { 
                                setIsEditingUser(true); 
                                setCurrentUserId(u.firestoreId); 
                                setNewUser({ 
                                  name: u.name, 
                                  username: u.username, 
                                  password: u.password, 
                                  role: u.role, 
                                  jabatan: u.jabatan, 
                                  photoURL: u.photoURL || '',
                                  status: u.status || 'aktif',
                                  assignedIKU: u.assignedIKU || [],
                                  isDemo: !!u.isDemo,
                                  kgbBulan: u.kgbBulan || '',
                                  kgbTahun: u.kgbTahun || '',
                                  golongan: u.golongan || ''
                                }); 
                                setShowUserModal(true); 
                              }} 
                              className="p-2 bg-indigo-50 text-indigo-600 rounded-xl"
                              title="Edit"
                            >
                              <Edit3 size={14}/>
                            </button>

                            {/* Tombol Nonaktif / Aktif */}
                            <button 
                              type="button"
                              onClick={async () => {
                                const statusSekarang = u.status || 'aktif';
                                const statusBaru = statusSekarang === 'nonaktif' ? 'aktif' : 'nonaktif';
                                const pesan = statusBaru === 'nonaktif' 
                                  ? `Nonaktifkan ${u.name}? (Pegawai akan disembunyikan dari daftar)` 
                                  : `Aktifkan kembali ${u.name}?`;

                                if (window.confirm(pesan)) {
                                  await safeUpdateDoc(doc(db, "users", u.firestoreId), { status: statusBaru });
                                  alert(`Status ${u.name} diperbarui.`);
                                }
                              }} 
                              className={`p-2 rounded-xl ${u.status === 'nonaktif' ? 'bg-green-100 text-green-600' : 'bg-amber-100 text-amber-600'}`}
                              title={u.status === 'nonaktif' ? "Aktifkan" : "Nonaktifkan"}
                            >
                              {u.status === 'nonaktif' ? <UserPlus size={14}/> : <ShieldCheck size={14}/>}
                            </button>

                            {/* Tombol Hapus Permanen */}
                            <button 
                              type="button"
                              onClick={() => {
                                if (window.confirm(`HAPUS PERMANEN: Apakah Anda yakin ingin menghapus ${u.name}? Tindakan ini tidak bisa dibatalkan.`)) {
                                  safeDeleteDoc(doc(db, "users", u.firestoreId));
                                }
                              }} 
                              className="p-2 bg-red-50 text-red-400 rounded-xl"
                              title="Hapus"
                            >
                              <Trash2 size={14}/>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button onClick={() => { resetUserForm(); setShowUserModal(true); }} className="mt-4 bg-indigo-600 text-white px-6 py-3 rounded-2xl font-semibold text-[10px] flex items-center gap-2">
                  <UserPlus size={14}/> Tambah Pegawai
                </button>
              </div>

              {user.role === 'admin' && (
                <div className="bg-white rounded-2xl shadow-sm border p-8 flex flex-col md:flex-row items-center gap-8">
                    <div className="w-32 h-32 rounded-xl bg-slate-50 border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden relative group">
                       {appSettings.logoURL ? ( <img src={appSettings.logoURL} className="w-full h-full object-contain p-2" alt="App Logo" /> ) : ( <ImageIcon size={32} className="text-slate-300" /> )}
                       <input type="file" accept="image/png, image/jpeg" onChange={handleLogoUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
                    </div>
                    <div className="flex-1 text-center md:text-left">
                       <h4 className="font-semibold text-slate-800 tracking-tight mb-1">Logo Aplikasi Global</h4>
                       <p className="text-[10px] text-slate-400 font-bold mb-4">Ganti logo pada halaman Login dan Sidebar untuk semua user</p>
                       <label className="bg-slate-900 text-white px-6 py-3 rounded-2xl font-semibold text-[10px] cursor-pointer inline-block transition-all active:scale-95">Pilih Logo Baru</label>
                    </div>
                </div>
              )}
            </div>
          )}

          {(activeTab === 'laporan' || activeTab === 'penilaian') && (
            <div className="">
              {activeTab === 'laporan' && renderPeriodeBanner('Entri Pekerjaan')}
              {(activeTab === 'laporan' || (activeTab === 'penilaian' && filterStaffName !== 'Semua')) && (() => {
                const tanpa = currentFilteredReports.filter(belumAdaBukti);
                if (tanpa.length === 0) return null;
                return (
                  <div className="mb-4 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-start gap-2">
                    <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5"/>
                    <p className="text-[11px] text-amber-800 font-semibold">
                      {tanpa.length} pekerjaan belum ada link bukti dukungnya.
                      <span className="font-normal"> {activeTab === 'laporan' ? 'Klik "Isi bukti" pada pekerjaan untuk melengkapinya. Mulai 2027 bukti dukung diisi langsung di sini, satu link per pekerjaan.' : 'Penilaian tetap bisa dilakukan; ini hanya peringatan.'}</span>
                    </p>
                  </div>
                );
              })()}
              {/* MODIFIKASI: Penempatan Tombol Kontrol Penilaian di Mode Desktop */}
              {activeTab === 'penilaian' && filterStaffName !== 'Semua' && (
                <div className="hidden md:flex items-center gap-4 mb-6 bg-white p-6 rounded-2xl shadow-sm border border-slate-100 animate-in fade-in">
                    <div className="flex-1">
                      <p className="text-[10px] font-semibold text-slate-400 mb-1">Manajemen Penilaian</p>
                      <h4 className="font-semibold text-slate-800 text-xs">Kontrol CKP: {filterStaffName}</h4>
                    </div>
                    <div className="flex items-center gap-3">
  {/* TOMBOL BARU: Nilai Terpilih (Hanya muncul jika ada yang dicentang) */}
  {selectedReportIds.length > 0 && (
    <button 
      type="button"
      onClick={async () => {
        // Ketua Tim tidak boleh menilai ulang (menurunkan status) pekerjaan yang sudah final ('selesai').
        const idsToGrade = user.role === 'ketua'
          ? selectedReportIds.filter(id => reports.find(r => r.id === id)?.status !== 'selesai')
          : selectedReportIds;
        const dilewati = selectedReportIds.length - idsToGrade.length;
        if (idsToGrade.length === 0) {
          alert("Semua pekerjaan yang dipilih sudah dinilai final oleh Pimpinan, tidak bisa dinilai ulang oleh Ketua Tim.");
          return;
        }
        const nTanpaBuktiPilih = idsToGrade.filter(id => belumAdaBukti(reports.find(r => r.id === id))).length;
        const val = prompt(`Masukkan nilai untuk ${idsToGrade.length} pekerjaan yang dipilih:${dilewati > 0 ? `\n\n(${dilewati} pekerjaan terpilih dilewati karena sudah final/selesai dinilai Pimpinan)` : ''}${nTanpaBuktiPilih > 0 ? `\n\nPerhatian: ${nTanpaBuktiPilih} pekerjaan belum ada link bukti dukungnya.` : ''}`);
        if (!val || isNaN(val)) return;
        const grade = parseFloat(val);
        if (!window.confirm(`Berikan nilai ${grade} ke ${idsToGrade.length} pekerjaan terpilih?`)) return;
        
        try {
          const batch = writeBatch(db);
          idsToGrade.forEach((id) => {
            const ref = doc(db, "reports", id);
            if (user.role === 'ketua') batch.update(ref, { nilaiKetua: grade, status: 'dinilai_ketua' });
            else if (user.role === 'pimpinan' || user.role === 'admin') batch.update(ref, { nilaiPimpinan: grade, status: 'selesai' });
          });
          await safeBatchCommit(batch);
          alert("Berhasil memberikan nilai.");
          setSelectedReportIds([]); // Menghapus centangan setelah selesai
        } catch (err) { alert("Gagal menilai."); }
      }}
      className="flex items-center gap-2 bg-indigo-600 text-white px-6 py-3 rounded-2xl font-semibold text-[10px] shadow-lg animate-bounce"
    >
      <CheckCircle2 size={16}/> Nilai Terpilih ({selectedReportIds.length})
    </button>
  )}

  {/* TOMBOL LAMA: Nilai Semua */}
  <button onClick={handleNilaiSemua} className="flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-white px-6 py-3 rounded-2xl font-semibold text-[10px] shadow-md transition-all active:scale-95">
    <Zap size={16}/> Nilai Semua
  </button>

  {/* TOMBOL LAMA: Kembalikan CKP (Khusus Admin/Pimpinan) */}
  {['admin', 'pimpinan'].includes(user.role) && (
    <button onClick={handleReturnAllReports} className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-600 px-6 py-3 rounded-2xl font-semibold text-[10px] transition-all active:scale-95 border border-slate-200">
      <RotateCcw size={16}/> Kembalikan Seluruh CKP
    </button>
  )}
</div>
                </div>
              )}

              <div className="hidden md:block bg-white rounded-2xl shadow-sm border p-0 overflow-hidden mb-10">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-100 border-b text-[9px] font-semibold text-slate-500 sticky top-0 z-20">
                    <tr>
  <th className="p-4 w-10 text-center">
    <input 
      type="checkbox" 
      className="w-4 h-4"
      onChange={(e) => {
        if (e.target.checked) {
          // Centang Semua yang statusnya bukan pending (dan bukan 'selesai' kalau yang login Ketua Tim, karena sudah final)
          const ids = currentFilteredReports.filter(r => r.status !== 'pending' && !(r.status === 'selesai' && user.role === 'ketua')).map(r => r.id);
          setSelectedReportIds(ids);
        } else {
          setSelectedReportIds([]);
        }
      }}
    />
  </th>
        <th className="p-4 w-12 text-center">No</th><th className="p-4">Uraian Pekerjaan</th><th className="p-4 w-24 text-center">Satuan</th><th className="p-4 text-center w-28">Volume</th><th className="p-4 text-center w-16">Cap%</th><th className="p-4 text-center w-16 text-amber-600">Ketua</th><th className="p-4 text-center w-16 text-indigo-600">Pimp</th><th className="p-4 text-center w-24">Aksi</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentFilteredReports.map((r, idx) => (
                     <React.Fragment key={r.id}>
                     {(activeTab === 'laporan' || activeTab === 'penilaian') && periodType !== 'monthly' && (idx === 0 || r.month !== currentFilteredReports[idx - 1].month) && (
                       <tr>
                         <td colSpan={8} className="px-4 py-2.5 bg-indigo-50 text-[10px] font-semibold text-indigo-700">
                           {["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"][r.month - 1]} {r.year}
                         </td>
                       </tr>
                     )}
                     <tr className={`${selectedReportIds.includes(r.id) ? 'bg-indigo-50' : 'hover:bg-slate-50'} transition-all group`}>
  {/* KOLOM CHECKBOX PER BARIS */}
  <td className="p-4 text-center">
    <input 
      type="checkbox" 
      className="w-4 h-4 cursor-pointer"
      checked={selectedReportIds.includes(r.id)}
      disabled={r.status === 'pending' || (r.status === 'selesai' && user.role === 'ketua')} 
      onChange={() => {
        if (selectedReportIds.includes(r.id)) {
          setSelectedReportIds(selectedReportIds.filter(id => id !== r.id));
        } else {
          setSelectedReportIds([...selectedReportIds, r.id]);
        }
      }}
    />
  </td>
                        <td className="p-4 font-bold text-slate-400 text-center">{idx + 1}</td>
                        <td className="p-4">
                              <div className="flex items-center gap-1.5 mb-1">
                                <p className="font-semibold text-[12px] text-slate-800 tracking-tight leading-none">{r.title}</p>
                                <button onClick={() => copyTextToClipboard(r.title, 'Uraian Kegiatan')} className="text-slate-300 hover:text-indigo-600 shrink-0" title="Salin uraian"><Copy size={12}/></button>
                              </div>
                              <span className="text-indigo-600 text-[8px] font-semibold bg-indigo-50 px-2 py-0.5 rounded-lg">{currentNameById[r.userId] || r.userName}</span>{r.targetTimId && <span className="ml-1 text-[8px] font-semibold bg-sky-50 text-sky-700 px-2 py-0.5 rounded-lg">{r.jenisTarget === 'adhoc' ? 'Adhoc' : 'Target'} {r.timNama || 'Tim'}</span>}{r.tenggat && <span className="ml-1 text-[8px] font-semibold bg-amber-50 text-amber-700 px-2 py-0.5 rounded-lg">Tenggat {formatTglPendek(r.tenggat)}</span>}{chipBukti(r, activeTab === 'laporan' && r.userId === user.username)}
                            </td>
                        <td className="p-4 text-center font-bold text-slate-500 text-[10px]">{r.satuan || '-'}</td>
                        <td className="p-4 text-center font-semibold">{r.realisasi} / {r.target}</td>
                        <td className="p-4 text-center font-semibold text-indigo-600">{((r.realisasi/r.target)*100).toFixed(0)}%</td>
                        <td className="p-4 text-center font-semibold text-slate-300 text-lg"><div className="relative group inline-block">{r.nilaiKetua || '-'}{user.role === 'admin' && activeTab === 'penilaian' && r.nilaiKetua > 0 && (<button onClick={() => clearGrade(r.id, 'nilaiKetua')} className="absolute -top-1 -right-3 text-red-400 opacity-0 group-hover:opacity-100"><Trash2 size={10}/></button>)}</div></td>
                        <td className="p-4 text-center font-semibold text-indigo-600 text-lg"><div className="relative group inline-block">{r.nilaiPimpinan || '-'}{user.role === 'admin' && activeTab === 'penilaian' && r.nilaiPimpinan > 0 && (<button onClick={() => clearGrade(r.id, 'nilaiPimpinan')} className="absolute -top-1 -right-3 text-red-400 opacity-0 group-hover:opacity-100"><Trash2 size={10}/></button>)}</div></td>
                        <td className="p-4 text-center">
                          <div className="flex justify-center gap-1">
                            {/* MODIFIKASI: Pimpinan bisa edit isian pegawai */}
                            {(activeTab === 'laporan' && r.status === 'pending') || (activeTab === 'penilaian' && user.role === 'pimpinan') ? (
                              <button onClick={() => { setIsEditing(true); setCurrentReportId(r.id); setNewReport({title: r.title, target: r.target, realisasi: r.realisasi, satuan: r.satuan, keterangan: r.keterangan || '', ...(r.linkDrive !== undefined ? { linkDrive: r.linkDrive } : {}), ...(r.targetTimId ? { targetTimId: r.targetTimId } : {})}); setShowReportModal(true); }} className="p-2 bg-indigo-50 text-indigo-600 rounded-xl"><Edit3 size={14}/></button>
                            ) : null}

                            {activeTab === 'laporan' && r.status === 'pending' && !r.targetTimId && (
                                <button onClick={async () => {
                                  if (window.confirm("Hapus laporan ini?")) {
  if (r.originalAgendaId) {
    try {
      await safeUpdateDoc(doc(db, "agendas", r.originalAgendaId), { isImported: false });
    } catch (error) {
      console.warn("Agenda tidak ditemukan");
    }
  }
  await safeDeleteDoc(doc(db, "reports", r.id));
}
                                }} className="p-2 bg-red-50 text-red-400 rounded-xl"><Trash2 size={14}/></button>
                            )}

                            {activeTab === 'penilaian' && (
                              <div className="flex gap-1 items-center">
                                {r.status === 'pending' ? (
                                  <div className="bg-red-50 text-red-500 px-3 py-1.5 rounded-xl text-[8px] font-semibold border border-red-100 animate-pulse">
                                    Belum Kirim
                                  </div>
                                ) : (
                                  <>
                                    {['ketua', 'admin'].includes(user.role) && (
                                      r.status === 'selesai' && user.role === 'ketua' ? (
                                        <div className="bg-green-50 text-green-600 px-3 py-1.5 rounded-xl text-[8px] font-semibold border border-green-100" title="Sudah dinilai final oleh Pimpinan, tidak bisa dinilai ulang">
                                          Terkunci
                                        </div>
                                      ) : (
                                        <button onClick={() => submitGrade(r.id, 'ketua')} className="bg-amber-400 text-white px-3 py-1.5 rounded-xl text-[8px] font-semibold shadow-sm">
                                          Ketua
                                        </button>
                                      )
                                    )}
                                    {['pimpinan', 'admin'].includes(user.role) && (
                                      <button onClick={() => submitGrade(r.id, 'pimpinan')} className="bg-indigo-600 text-white px-3 py-1.5 rounded-xl text-[8px] font-semibold shadow-sm">
                                        Pimp
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* VIEW MOBILE */}
              <div className="md:hidden space-y-4 pb-12">
                {activeTab === 'penilaian' && (
                  <div className="flex flex-col gap-3 mb-4">
                    <select className="w-full p-4 bg-white border border-slate-200 rounded-2xl font-semibold text-[10px] text-slate-600 shadow-sm outline-none" value={filterStaffName} onChange={e => setFilterStaffName(e.target.value)}>
                      <option value="Semua">Pilih Pegawai</option>
                     {users.filter(u => !['admin', 'pimpinan'].includes(u.role) && u.status !== 'nonaktif' && u.status !== 'Nonaktif').map(u => <option key={u.firestoreId} value={u.name}>{u.name}</option>)}
                    </select>
                    
                    {filterStaffName !== 'Semua' && (
                      <div className="grid grid-cols-2 gap-3">
                        <button onClick={handleNilaiSemua} className="bg-amber-500 text-white p-4 rounded-2xl font-semibold text-[9px] shadow-md">Nilai Semua</button>
                        {['admin', 'pimpinan'].includes(user.role) && (
                          <button onClick={handleReturnAllReports} className="bg-slate-100 text-slate-600 p-4 rounded-2xl font-semibold text-[9px] shadow-sm border">Kembalikan Semua</button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {currentFilteredReports.length === 0 ? (
                  <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-200 text-center">
                    <AlertCircle className="mx-auto text-slate-300 mb-2" size={32} />
                    <p className="text-[10px] font-semibold text-slate-400">Belum ada data laporan</p>
                  </div>
                ) : (
                  currentFilteredReports.map((r, idx) => (
                    <React.Fragment key={r.id}>
                    {(activeTab === 'laporan' || activeTab === 'penilaian') && periodType !== 'monthly' && (idx === 0 || r.month !== currentFilteredReports[idx - 1].month) && (
                      <p className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-4 py-2 rounded-lg mt-2 first:mt-0">
                        {["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"][r.month - 1]} {r.year}
                      </p>
                    )}
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                      <div className="flex justify-between items-start mb-2">
                        <span className="text-[10px] font-semibold text-indigo-600">#{idx + 1} - {r.satuan}</span>
                        <div className="flex gap-2">
                          {(activeTab === 'laporan' && r.status === 'pending') || (activeTab === 'penilaian' && user.role === 'pimpinan') ? (
                              <button onClick={() => { setIsEditing(true); setCurrentReportId(r.id); setNewReport({title: r.title, target: r.target, realisasi: r.realisasi, satuan: r.satuan, keterangan: r.keterangan || '', ...(r.linkDrive !== undefined ? { linkDrive: r.linkDrive } : {}), ...(r.targetTimId ? { targetTimId: r.targetTimId } : {})}); setShowReportModal(true); }} className="text-indigo-400"><Edit3 size={18}/></button>
                          ) : null}

                          {activeTab === 'laporan' && r.status === 'pending' && !r.targetTimId && (
                              <button onClick={async () => {
                                if (window.confirm("Hapus laporan ini?")) {
  if (r.originalAgendaId) {
    try {
      await safeUpdateDoc(doc(db, "agendas", r.originalAgendaId), { isImported: false });
    } catch (error) {
      console.warn("Agenda tidak ditemukan");
    }
  }
  await safeDeleteDoc(doc(db, "reports", r.id));
}
                              }} className="text-red-400"><Trash2 size={18}/></button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-start gap-1.5 mb-2">
                          <h3 className="font-semibold text-slate-800 text-xs leading-tight flex-1">{r.title}</h3>
                          <button onClick={() => copyTextToClipboard(r.title, 'Uraian Kegiatan')} className="text-slate-300 hover:text-indigo-600 shrink-0" title="Salin uraian"><Copy size={13}/></button>
                        </div>
                      <p className="text-[9px] text-indigo-600 font-bold mb-4">Oleh: {currentNameById[r.userId] || r.userName}{r.tenggat && <span className="ml-1 text-[8px] font-semibold bg-amber-50 text-amber-700 px-2 py-0.5 rounded-lg">Tenggat {formatTglPendek(r.tenggat)}</span>}{chipBukti(r, activeTab === 'laporan' && r.userId === user.username)}</p>
                      <div className="grid grid-cols-2 gap-4 border-t pt-4">
                        <div className="text-center"><p className="text-[8px] text-slate-400 font-semibold">Target/Real</p><p className="font-semibold text-[10px]">{r.realisasi} / {r.target}</p></div>
                        <div className="text-center"><p className="text-[8px] text-slate-400 font-semibold">Ketua/Pimp</p><p className="font-semibold text-[10px] text-indigo-600">{r.nilaiKetua} / {r.nilaiPimpinan}</p></div>
                      </div>
                      {activeTab === 'penilaian' && (r.status === 'dikirim' || r.status === 'dinilai_ketua' || r.status === 'selesai' || user.role === 'admin') && (
                        <div className="flex gap-2 mt-4">
                          {['ketua', 'admin'].includes(user.role) && (
                            r.status === 'selesai' && user.role === 'ketua' ? (
                              <div className="flex-1 py-3 bg-green-50 text-green-600 rounded-xl text-[9px] font-semibold text-center border border-green-100">Terkunci (Final)</div>
                            ) : (
                              <button onClick={() => submitGrade(r.id, 'ketua')} className="flex-1 py-3 bg-amber-400 text-white rounded-xl text-[9px] font-semibold shadow-sm">Nilai Ketua</button>
                            )
                          )}
                          {['pimpinan', 'admin'].includes(user.role) && <button onClick={() => submitGrade(r.id, 'pimpinan')} className="flex-1 py-3 bg-indigo-600 text-white rounded-xl text-[9px] font-semibold shadow-sm">Nilai Pimp</button>}
                        </div>
                      )}
                    </div>
                    </React.Fragment>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
        
        {/* NAVIGASI BAWAH MOBILE */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t p-4 pb-6 flex justify-around items-center z-[50] shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
          <button onClick={() => setActiveTab('dashboard')} className={`flex flex-col items-center gap-1 ${activeTab === 'dashboard' ? 'text-indigo-600' : 'text-slate-300'}`}><LayoutDashboard size={24}/><span className="text-[8px] font-semibold">Home</span></button>
          {user.role === 'admin' ? (
            <>
              <button onClick={() => setActiveTab('penilaian')} className={`flex flex-col items-center gap-1 ${activeTab === 'penilaian' ? 'text-indigo-600' : 'text-slate-300'}`}><ClipboardCheck size={24}/><span className="text-[8px] font-semibold">Nilai</span></button>
              {lemburMobileNavBtn}
              <button onClick={() => setActiveTab('kob')} className={`flex flex-col items-center gap-1 ${activeTab === 'kob' ? 'text-indigo-600' : 'text-slate-300'}`}><BarChart3 size={24}/><span className="text-[8px] font-semibold">KOB</span></button>
              <button onClick={() => setActiveTab('prima')} className={`flex flex-col items-center gap-1 ${activeTab === 'prima' ? 'text-indigo-600' : 'text-slate-300'}`}><Award size={24}/><span className="text-[8px] font-semibold">prima</span></button>
  <button onClick={() => setActiveTab('bakira')} className={`flex flex-col items-center gap-1 ${activeTab === 'bakira' ? 'text-indigo-600' : 'text-slate-300'}`}><Camera size={24}/><span className="text-[8px] font-semibold">BAKIRA</span></button>
              <button onClick={() => setActiveTab('users')} className={`flex flex-col items-center gap-1 ${activeTab === 'users' ? 'text-indigo-600' : 'text-slate-300'}`}><Users size={24}/><span className="text-[8px] font-semibold">Pegawai</span></button>
            </>
          ) : user.role === 'pimpinan' ? (
            <>
              <button onClick={() => setActiveTab('agenda')} className={`flex flex-col items-center gap-1 ${activeTab === 'agenda' ? 'text-indigo-600' : 'text-slate-300'}`}><CalendarIcon size={24}/><span className="text-[8px] font-semibold">Agenda</span></button>
              <button onClick={() => setActiveTab('penilaian')} className={`flex flex-col items-center gap-1 ${activeTab === 'penilaian' ? 'text-indigo-600' : 'text-slate-300'}`}><ClipboardCheck size={24}/><span className="text-[8px] font-semibold">Nilai</span></button>
              {targetMobileNavBtn}
              {lemburMobileNavBtn}
              <button onClick={() => setActiveTab('kob')} className={`flex flex-col items-center gap-1 ${activeTab === 'kob' ? 'text-indigo-600' : 'text-slate-300'}`}><BarChart3 size={24}/><span className="text-[8px] font-semibold">KOB</span></button>
              <button onClick={() => setActiveTab('prima')} className={`flex flex-col items-center gap-1 ${activeTab === 'prima' ? 'text-indigo-600' : 'text-slate-300'}`}><Award size={24}/><span className="text-[8px] font-semibold">prima</span></button>
            </>
          ) : (
            <>
              <button onClick={() => setActiveTab('agenda')} className={`flex flex-col items-center gap-1 ${activeTab === 'agenda' ? 'text-indigo-600' : 'text-slate-300'}`}><CalendarIcon size={24}/><span className="text-[8px] font-semibold">Agenda</span></button>
              <button onClick={() => setActiveTab('laporan')} className={`flex flex-col items-center gap-1 ${activeTab === 'laporan' ? 'text-indigo-600' : 'text-slate-300'}`}><FileText size={24}/><span className="text-[8px] font-semibold">Entri</span></button>
              {targetMobileNavBtn}
              {lemburMobileNavBtn}
              {user.role === 'ketua' && <button onClick={() => setActiveTab('penilaian')} className={`flex flex-col items-center gap-1 ${activeTab === 'penilaian' ? 'text-indigo-600' : 'text-slate-300'}`}><ClipboardCheck size={24}/><span className="text-[8px] font-semibold">Nilai</span></button>}
              {user.role === 'ketua' && <button onClick={() => setActiveTab('kob')} className={`flex flex-col items-center gap-1 ${activeTab === 'kob' ? 'text-indigo-600' : 'text-slate-300'}`}><BarChart3 size={24}/><span className="text-[8px] font-semibold">KOB</span></button>}
              <button onClick={() => setActiveTab('prima')} className={`flex flex-col items-center gap-1 ${activeTab === 'prima' ? 'text-indigo-600' : 'text-slate-300'}`}><Award size={24}/><span className="text-[8px] font-semibold">prima</span></button>
            </>
          )}
        </div>
      </main>

      {/* FLOATING ACTION BUTTON (MOBILE) */}
      {((activeTab === 'laporan' && user.role !== 'admin') || (activeTab === 'penilaian' && ['admin', 'pimpinan', 'ketua'].includes(user.role))) && ( 
          <button 
            onClick={() => { resetReportForm(); setShowReportModal(true); }} 
            className="md:hidden fixed bottom-28 right-6 w-16 h-16 bg-indigo-600 text-white rounded-full shadow-[0_10px_25px_rgba(79,70,229,0.4)] flex items-center justify-center z-[100] active:scale-95 transition-all animate-in zoom-in duration-300"
          > 
            <Plus size={32} strokeWidth={3} /> 
          </button> 
      )}

      {/* MODAL BARU: INPUT AGENDA */}
      {showAgendaModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl flex items-center justify-center p-4 z-[130] font-sans text-center">
          <form onSubmit={handleAddAgenda} className="bg-white w-full max-md:max-w-md rounded-xl p-10 shadow-md relative">
            <button type="button" onClick={() => { setShowAgendaModal(false); setAgendaEntryMode('single'); setNewAgenda({ taskName: '', volume: '', satuan: '', date: formatDateLocal(new Date()), isLembur: false }); }} className="absolute top-6 right-6 p-3 bg-slate-50 rounded-full text-slate-400"><X size={20}/></button>
            <CalendarIcon size={40} className="text-indigo-600 mb-6 mx-auto" />
            <h3 className="text-xl font-semibold mb-6">
              {newAgenda.id ? `Catat Agenda: ${newAgenda.date}` : (agendaEntryMode === 'range' ? 'Catat Agenda Beberapa Hari' : `Catat Agenda: ${newAgenda.date}`)}
            </h3>
            {!newAgenda.id && (
              <div className="grid grid-cols-2 gap-2 mb-6 bg-slate-50 p-1.5 rounded-xl">
                <button
                  type="button"
                  onClick={() => setAgendaEntryMode('single')}
                  className={`py-2.5 rounded-lg text-xs font-semibold transition-colors ${agendaEntryMode === 'single' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}
                >
                  Satu Hari
                </button>
                <button
                  type="button"
                  onClick={() => { setAgendaEntryMode('range'); setAgendaEndDate(newAgenda.date); }}
                  className={`py-2.5 rounded-lg text-xs font-semibold transition-colors ${agendaEntryMode === 'range' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}
                >
                  Rentang Tanggal
                </button>
              </div>
            )}
            {!newAgenda.id && agendaEntryMode === 'range' && (
              <div className="grid grid-cols-2 gap-4 mb-4 text-left">
                <div>
                  <label className="text-[10px] font-semibold text-slate-400 block mb-1.5 ml-1">Tanggal Mulai</label>
                  <input type="date" required className="w-full p-3.5 bg-slate-50 rounded-xl outline-none font-medium text-sm border border-slate-100" value={newAgenda.date} onChange={e => setNewAgenda({...newAgenda, date: e.target.value})} />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-400 block mb-1.5 ml-1">Tanggal Selesai</label>
                  <input type="date" required min={newAgenda.date} className="w-full p-3.5 bg-slate-50 rounded-xl outline-none font-medium text-sm border border-slate-100" value={agendaEndDate} onChange={e => setAgendaEndDate(e.target.value)} />
                </div>
              </div>
            )}
            {(newAgenda.date || '') >= '2027-01-01' && (() => {
              const ymA = (newAgenda.date || '').slice(0, 7);
              const opsi = reports.filter(r => r.userId === user.username && r.targetTimId && ymDari(r.month, r.year) === ymA);
              return (
                <div className="mb-4 text-left">
                  <label className="text-[10px] font-semibold text-slate-400 block mb-1.5 ml-1">Pekerjaan dari alokasi Ketua Tim</label>
                  <select className="w-full p-3.5 bg-slate-50 rounded-xl outline-none font-medium text-xs border border-slate-100" value={newAgenda.reportId || ''}
                    onChange={e => {
                      const r = opsi.find(x => x.id === e.target.value);
                      if (r) setNewAgenda({ ...newAgenda, reportId: r.id, targetTimId: r.targetTimId, timId: r.timId || '', timNama: r.timNama || '', taskName: r.title, satuan: r.satuan });
                      else setNewAgenda({ ...newAgenda, reportId: '', targetTimId: '', timId: '', timNama: '' });
                    }}>
                    <option value="">Kegiatan di luar target (rapat, dinas, pengingat, dll.)</option>
                    {opsi.map(r => <option key={r.id} value={r.id}>{r.title} — {r.timNama || 'Tim'}{r.tenggat ? ` (tenggat ${formatTglPendek(r.tenggat)})` : ''}</option>)}
                  </select>
                  {opsi.length === 0 && <p className="text-[9px] text-slate-400 mt-1 ml-1">Belum ada pekerjaan yang dialokasikan kepada Anda di bulan ini.</p>}
                </div>
              );
            })()}
            <div className="space-y-4">
              <textarea required placeholder="Apa yang Anda kerjakan?" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-center border border-slate-100 h-32 resize-none" value={newAgenda.taskName} onChange={e => setNewAgenda({...newAgenda, taskName: e.target.value})} />
              <div 
                className={`flex items-center justify-center gap-3 p-4 rounded-2xl border transition-all cursor-pointer ${newAgenda.isLembur ? 'bg-amber-500 border-amber-600 text-white shadow-md' : 'bg-slate-50 border-slate-100 text-slate-400'}`}
                onClick={() => setNewAgenda({...newAgenda, isLembur: !newAgenda.isLembur})}
              >
                <input 
                  type="checkbox" 
                  className="w-5 h-5 accent-indigo-600 cursor-pointer" 
                  checked={newAgenda.isLembur} 
                  disabled={(newAgenda.date || '') >= '2027-01-01' && !newAgenda.isLembur}
                  onChange={(e) => setNewAgenda({...newAgenda, isLembur: e.target.checked})} 
                />
                <span className={`text-[10px] font-semibold ${newAgenda.isLembur ? 'text-white' : 'text-slate-500'}`}>Kategori Lembur / Hari Libur</span>
              </div>
              {(newAgenda.date || '') >= '2027-01-01' && (
                <p className="text-[10px] font-semibold text-slate-500 leading-snug px-2 -mt-2">Mulai Januari 2027, lembur diajukan oleh Ketua Tim (menu Lembur &gt; Pengajuan Lembur Tim) dan disetujui Pimpinan.</p>
              )}
              {newAgenda.isLembur && newAgenda.date && !getAksesLembur(newAgenda.date.slice(0, 7), user.username).terbuka && (
                <p className="text-[10px] font-semibold text-red-600 leading-snug px-2 -mt-2">{pesanLemburDitutup(newAgenda.date.slice(0, 7))}</p>
              )}
              <div className="grid grid-cols-2 gap-4 text-center">
                <input required type="number" placeholder="Volume" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-center border border-slate-100" value={newAgenda.volume} onChange={e => setNewAgenda({...newAgenda, volume: e.target.value})} />
                <input required type="text" placeholder="Satuan" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-center border border-slate-100" value={newAgenda.satuan} onChange={e => setNewAgenda({...newAgenda, satuan: e.target.value})} />
              </div>
              {!newAgenda.id && agendaEntryMode === 'range' && (
                <p className="text-[10px] text-slate-400 leading-relaxed px-2">Volume/Target di atas akan dicatat khusus untuk hari terakhir ({agendaEndDate || '-'}), sebagai tanda pekerjaan selesai. Hari-hari sebelumnya hanya mencatat uraian pekerjaan tanpa volume.</p>
              )}
            </div>
            <button type="submit" className="w-full bg-indigo-600 text-white font-semibold py-5 rounded-2xl shadow-md text-[10px] mt-8 transition-all active:scale-95">Simpan Catatan</button>
          </form>
        </div>
      )}

      {/* MODAL BARU: IMPORT AGENDA KE LAPORAN */}
      {showImportModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl flex items-center justify-center p-4 z-[140] font-sans">
          <div className="bg-white w-full max-w-lg rounded-xl p-10 shadow-md max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-8">
              <h3 className="font-semibold text-sm">Pilih Agenda Bulan Ini</h3>
              <button onClick={() => setShowImportModal(false)} className="p-2 bg-slate-50 rounded-full text-slate-400"><X size={18}/></button>
            </div>
            <div className="space-y-3">
              {agendas.filter(a => a.userId === user.username && !a.isImported && !(a.isPekerjaanBersambung && !a.isRangeEndDay) && a.date.includes(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`)).length === 0 ? (
                <p className="text-center py-10 text-slate-400 font-bold text-[10px]">Tidak ada agenda yang tersedia</p>
              ) : (
                agendas.filter(a => a.userId === user.username && !a.isImported && !(a.isPekerjaanBersambung && !a.isRangeEndDay) && a.date.includes(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`))
                .sort((a, b) => new Date(a.date) - new Date(b.date))
                .map(a => (
                  <div 
                    key={a.id} 
                    onClick={async () => {
                      setNewReport({
                        ...newReport, 
                        title: a.taskName, 
                        target: a.volume, 
                        realisasi: a.volume, 
                        satuan: a.satuan,
                        originalAgendaId: a.id 
                      });
                      setShowImportModal(false);
                    }}
                    className="p-5 bg-slate-50 rounded-2xl border border-slate-100 hover:border-indigo-600 cursor-pointer group transition-all"
                  >
                    <p className="text-[8px] font-semibold text-indigo-500 mb-1">{a.date}{a.isRangeEndDay && <span className="text-slate-400"> &middot; hari terakhir</span>}</p>
                    <h4 className="font-semibold text-slate-800 text-[10px]">{a.taskName}</h4>
                    <p className="text-[9px] text-slate-400">{a.volume} {a.satuan}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showKOBModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl flex items-center justify-center p-4 z-[120] font-sans text-center">
          <form onSubmit={handleSubmitKOB} className="bg-white w-full max-w-2xl rounded-xl p-8 md:p-12 shadow-md relative max-h-[90vh] overflow-y-auto">
            <button type="button" onClick={() => { resetKOBForm(); setShowKOBModal(false); }} className="absolute top-6 right-6 p-3 bg-slate-50 rounded-full text-slate-400"><X size={20}/></button>
            <h3 className="text-2xl font-semibold tracking-tight mb-2 text-slate-800 text-center">{isEditingKOB ? "Edit Baris KOB" : "Tambah Baris KOB"}</h3>
            <p className="text-[10px] font-semibold text-indigo-500 mb-1 text-center">IKU: {newKOB.iku}</p>
            {!isEditingKOB && (
              <p className="text-[10px] font-semibold text-slate-400 mb-8 text-center">
                Akan disimpan untuk periode: {["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"][selectedMonth - 1]} {selectedYear}
              </p>
            )}

            {!isEditingKOB && (
              <button 
                type="button" 
                onClick={() => setShowKOBImportModal(true)}
                className="mb-8 w-full py-4 border-2 border-dashed border-indigo-200 rounded-2xl text-indigo-600 font-semibold text-[10px] flex items-center justify-center gap-2 hover:bg-indigo-50 transition-all"
              >
                <FileText size={14}/> Impor dari Agenda Kerja
              </button>
            )}

            <div className="space-y-4 text-left">
              <div>
                <label className="block text-[9px] font-semibold text-slate-400 mb-2">IKI (Indikator Kinerja Individu)</label>
                <textarea required rows={2} className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100" value={newKOB.iki} onChange={e => setNewKOB({...newKOB, iki: e.target.value})} />
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-[9px] font-semibold text-slate-400 mb-2">Satuan</label>
                  <input required type="text" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100" value={newKOB.satuan} onChange={e => setNewKOB({...newKOB, satuan: e.target.value})} />
                </div>
                <div>
                  <label className="block text-[9px] font-semibold text-slate-400 mb-2">Target</label>
                  <input required type="number" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100" value={newKOB.target} onChange={e => setNewKOB({...newKOB, target: e.target.value})} />
                </div>
                <div>
                  <label className="block text-[9px] font-semibold text-slate-400 mb-2">Realisasi</label>
                  <input required type="number" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100" value={newKOB.realisasi} onChange={e => setNewKOB({...newKOB, realisasi: e.target.value})} />
                </div>
              </div>
              <div>
                <label className="block text-[9px] font-semibold text-slate-400 mb-2">Link Bukti Dukung</label>
                <input type="text" placeholder="https://drive.google.com/..." className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100" value={newKOB.linkBuktiDukung} onChange={e => setNewKOB({...newKOB, linkBuktiDukung: e.target.value})} />
              </div>
            </div>
            <button type="submit" className="w-full bg-indigo-600 text-white font-semibold py-6 rounded-2xl shadow-md text-[10px] mt-8 transition-all active:scale-95 text-center">Simpan</button>
          </form>
        </div>
      )}

      {showKOBImportModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl flex items-center justify-center p-4 z-[140] font-sans">
          <div className="bg-white w-full max-w-lg rounded-xl p-10 shadow-md max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-8">
              <h3 className="font-semibold text-sm">Pilih Agenda Bulan Ini</h3>
              <button onClick={() => setShowKOBImportModal(false)} className="p-2 bg-slate-50 rounded-full text-slate-400"><X size={18}/></button>
            </div>
            <div className="space-y-3">
              {agendas.filter(a => a.userId === user.username && !a.isImported && !(a.isPekerjaanBersambung && !a.isRangeEndDay) && a.date.includes(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`)).length === 0 ? (
                <p className="text-center py-10 text-slate-400 font-bold text-[10px]">Tidak ada agenda yang tersedia</p>
              ) : (
                agendas.filter(a => a.userId === user.username && !a.isImported && !(a.isPekerjaanBersambung && !a.isRangeEndDay) && a.date.includes(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`))
                .sort((a, b) => new Date(a.date) - new Date(b.date))
                .map(a => (
                  <div 
                    key={a.id} 
                    onClick={async () => {
                      setNewKOB({
                        ...newKOB, 
                        iki: a.taskName, 
                        target: a.volume, 
                        realisasi: a.volume, 
                        satuan: a.satuan,
                        originalAgendaId: a.id 
                      });
                      setShowKOBImportModal(false);
                    }}
                    className="p-5 bg-slate-50 rounded-2xl border border-slate-100 hover:border-indigo-600 cursor-pointer group transition-all"
                  >
                    <p className="text-[8px] font-semibold text-indigo-500 mb-1">{a.date}{a.isRangeEndDay && <span className="text-slate-400"> &middot; hari terakhir</span>}</p>
                    <h4 className="font-semibold text-slate-800 text-[10px]">{a.taskName}</h4>
                    <p className="text-[9px] text-slate-400">{a.volume} {a.satuan}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showPenilaianModal && selectedStaffForVote && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl flex items-center justify-center p-4 z-[110] font-sans">
            <form onSubmit={handleSubmitNilai360} className="bg-white w-full max-w-lg rounded-xl p-10 text-left overflow-y-auto max-h-[90vh] relative shadow-md">
              <button type="button" onClick={() => setshowPenilaianModal(false)} className="absolute top-8 right-8 p-3 bg-slate-50 rounded-full text-slate-400"><X size={20}/></button>
              <div className="text-center mb-10">
                  <div className="w-24 h-24 rounded-xl overflow-hidden mx-auto mb-4 border-4 border-white shadow-md">
                    {selectedStaffForVote.photoURL ? <img src={selectedStaffForVote.photoURL} alt={selectedStaffForVote.name} className="w-full h-full object-cover" /> : <div className="bg-slate-100 w-full h-full flex items-center justify-center text-slate-300"><User size={40}/></div>}
                  </div>
                  <h3 className="font-semibold text-slate-800 leading-none">{selectedStaffForVote.name}</h3>
                  <p className="text-[10px] font-bold text-indigo-600 mt-4">Periode {voteWindow.period.toUpperCase()} {voteWindow.evalYear}</p>
              </div>
              
              <div className="space-y-10">
                  <div className="space-y-4 text-left">
                    <div className="flex justify-between items-center"><label className="text-[10px] font-semibold text-indigo-600">1. Kinerja</label><span className="font-semibold text-3xl text-slate-800">{voteData.kinerja}</span></div>
                    <p className="text-[8px] text-slate-400 font-bold leading-tight">Menilai ketepatan waktu, kualitas hasil kerja, dan pencapaian target laporan bulanan rekan.</p>
                    <input type="range" min="1" max="10" className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-indigo-600" value={voteData.kinerja} onChange={e => setVoteData({...voteData, kinerja: Number(e.target.value)})} />
                  </div>
                  <div className="space-y-4 text-left">
                    <div className="flex justify-between items-center"><label className="text-[10px] font-semibold text-indigo-600">2. Perilaku</label><span className="font-semibold text-3xl text-slate-800">{voteData.perilaku}</span></div>
                    <p className="text-[8px] text-slate-400 font-bold leading-tight">Menilai etika, kerja sama tim, integritas, dan sikap profesional rekan selama bekerja.</p>
                    <input type="range" min="1" max="10" className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-indigo-600" value={voteData.perilaku} onChange={e => setVoteData({...voteData, perilaku: Number(e.target.value)})} />
                  </div>
                  <div className="space-y-4 text-left">
                    <div className="flex justify-between items-center"><label className="text-[10px] font-semibold text-indigo-600">3. Inovasi</label><span className="font-semibold text-3xl text-slate-800">{voteData.inovasi}</span></div>
                    <p className="text-[8px] text-slate-400 font-bold leading-tight">Menilai inisiatif rekan dalam memberikan ide baru atau solusi kreatif untuk mempermudah pekerjaan.</p>
                    <input type="range" min="1" max="10" className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-indigo-600" value={voteData.inovasi} onChange={e => setVoteData({...voteData, inovasi: Number(e.target.value)})} />
                  </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mt-12">
                  <button type="button" onClick={() => setshowPenilaianModal(false)} className="py-5 rounded-2xl font-semibold text-[10px] bg-slate-50 text-slate-400">Batal</button>
                  <button type="submit" className="py-5 rounded-2xl font-semibold text-[10px] bg-indigo-600 text-white shadow-md shadow-indigo-200">Kirim Penilaian</button>
              </div>
            </form>
        </div>
      )}

      {showPasswordModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl flex items-center justify-center p-4 z-[110] font-sans">
          <form onSubmit={handleUpdatePassword} className="bg-white w-full max-md:max-w-md rounded-xl p-10 shadow-md relative">
            <button type="button" onClick={() => setShowPasswordModal(false)} className="absolute top-6 right-6 p-3 bg-slate-50 rounded-full text-slate-400"><X size={20}/></button>
            <KeyRound size={40} className="text-indigo-600 mb-6" />
            <h3 className="text-2xl font-semibold tracking-tight mb-2 text-slate-800 text-center">Ganti Password</h3>
            <div className="space-y-4 mt-8">
               <div className="relative">
                 <input required type={showCurrentPass ? "text" : "password"} placeholder="Password Saat Ini" className="w-full p-5 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-800 border border-slate-100 pr-14 text-center" value={newPasswordData.current} onChange={e => setNewPasswordData({...newPasswordData, current: e.target.value})} />
                 <button type="button" onClick={() => setShowCurrentPass(!showCurrentPass)} className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400">{showCurrentPass ? <EyeOff size={20}/> : <Eye size={20}/>}</button>
               </div>
               <div className="relative">
                 <input required type={showNewPass ? "text" : "password"} placeholder="Password Baru" className="w-full p-5 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-800 border border-slate-100 pr-14 text-center" value={newPasswordData.new} onChange={e => setNewPasswordData({...newPasswordData, new: e.target.value})} />
                 <button type="button" onClick={() => setShowNewPass(!showNewPass)} className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400">{showNewPass ? <EyeOff size={20}/> : <Eye size={20}/>}</button>
               </div>
            </div>
            <button type="submit" className="w-full bg-indigo-600 text-white font-semibold py-6 rounded-2xl shadow-md text-[10px] mt-8 transition-all active:scale-95 text-center">Update Password</button>
          </form>
        </div>
      )}

      {showUserModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl flex items-center justify-center p-4 z-[110] font-sans text-center">
          <form onSubmit={handleAddOrEditUser} className="bg-white w-full max-w-xl rounded-xl p-8 md:p-12 shadow-md relative max-h-[90vh] overflow-y-auto">
            <button type="button" onClick={() => { setShowUserModal(false); resetUserForm(); }} className="absolute top-8 right-8 p-4 bg-slate-50 rounded-full text-slate-400"><X size={20}/></button>
            <h3 className="text-2xl font-semibold tracking-tight mb-8 text-slate-800 text-center">{isEditingUser ? "Edit Akun Pegawai" : "Tambah Pegawai"}</h3>
            <div className="space-y-4">
                <div className="flex flex-col items-center mb-6">
                   <div className="w-24 h-24 rounded-xl bg-slate-100 border-2 border-dashed border-slate-300 overflow-hidden flex items-center justify-center relative group">
                      {newUser.photoURL ? ( <img src={newUser.photoURL} className="w-full h-full object-cover" alt="Pegawai" /> ) : ( <Camera size={28} className="text-slate-300" /> )}
                      <input type="file" accept="image/*" onChange={handlePhotoUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
                   </div>
                   <p className="text-[9px] font-semibold text-indigo-600 mt-2 text-center">Klik untuk Upload Foto</p>
                </div>
                <input required type="text" placeholder="Nama Lengkap" className="w-full p-5 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100 text-center" value={newUser.name} onChange={e => setNewUser({...newUser, name: e.target.value})} />
                <div className="grid grid-cols-2 gap-4 text-center">
                    <input required type="text" placeholder="Username" className="w-full p-5 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100 text-center" value={newUser.username} onChange={e => setNewUser({...newUser, username: e.target.value})} />
                    <div className="relative">
                      <input required type={showAdminPass ? "text" : "password"} placeholder="Password" className="w-full p-5 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100 pr-14 text-center" value={newUser.password} onChange={e => setNewUser({...newUser, password: e.target.value})} />
                      <button type="button" onClick={() => setShowAdminPass(!showAdminPass)} className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400">{showAdminPass ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
                    </div>
                </div>
                <input type="text" placeholder="Jabatan" className="w-full p-5 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100 text-center" value={newUser.jabatan} onChange={e => setNewUser({...newUser, jabatan: e.target.value})} />
                <select className="w-full p-5 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-600 border border-slate-100 text-center" value={newUser.role} onChange={e => setNewUser({...newUser, role: e.target.value})}>
                    <option value="pegawai">Pegawai</option><option value="ketua">Ketua Tim</option><option value="pimpinan">Pimpinan</option><option value="admin">Admin</option>
                </select>

                <div className="bg-indigo-50 rounded-2xl p-5 text-left space-y-3 border border-indigo-100">
                  <p className="text-[10px] font-semibold text-indigo-700">Golongan (untuk perhitungan uang lembur)</p>
                  <select
                    className="w-full p-4 bg-white rounded-xl outline-none text-xs font-semibold border border-indigo-200"
                    value={newUser.golongan || ''}
                    onChange={e => setNewUser({...newUser, golongan: e.target.value})}
                  >
                    <option value="">Belum diisi</option>
                    {(() => {
                      const daftar = getTarifLemburPada(lemburPengaturan, formatDateLocal(new Date()).slice(0, 7)).map(t => t.kode);
                      if (newUser.golongan && !daftar.includes(newUser.golongan)) daftar.push(newUser.golongan);
                      return daftar.map(k => <option key={k} value={k}>{k}</option>);
                    })()}
                  </select>
                </div>

                <div className="bg-teal-50 rounded-2xl p-5 text-left space-y-3 border border-teal-100">
                  <p className="text-[10px] font-semibold text-teal-700">Kenaikan Gaji Berkala (KGB) Berikutnya</p>
                  <p className="text-[9px] text-teal-600 leading-relaxed">Isi Bulan & Tahun jadwal KGB berikutnya. Sistem akan otomatis mengingatkan mulai 1 bulan sebelum jadwal ini (waktunya proses/pengajuan).</p>
                  <div className="grid grid-cols-2 gap-3">
                    <select 
                      className="w-full p-4 bg-white rounded-xl outline-none text-xs font-semibold border border-teal-200"
                      value={newUser.kgbBulan}
                      onChange={e => setNewUser({...newUser, kgbBulan: e.target.value ? Number(e.target.value) : ''})}
                    >
                      <option value="">Bulan KGB</option>
                      {["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"].map((m, i) => <option key={i+1} value={i+1}>{m}</option>)}
                    </select>
                    <select 
                      className="w-full p-4 bg-white rounded-xl outline-none text-xs font-semibold border border-teal-200"
                      value={newUser.kgbTahun}
                      onChange={e => setNewUser({...newUser, kgbTahun: e.target.value ? Number(e.target.value) : ''})}
                    >
                      <option value="">Tahun KGB</option>
                      {Array.from({length: 12}, (_, i) => 2023 + i).map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-3 bg-amber-50 border border-amber-100 rounded-2xl p-4 text-left cursor-pointer">
                  <input 
                    type="checkbox" 
                    className="w-5 h-5 accent-amber-500 shrink-0" 
                    checked={!!newUser.isDemo} 
                    onChange={e => setNewUser({...newUser, isDemo: e.target.checked})} 
                  />
                  <span>
                    <span className="block text-[10px] font-semibold text-amber-700">Akun Demo (Hanya Lihat)</span>
                    <span className="block text-[9px] text-amber-600 mt-0.5">Bisa login & menjelajah semua menu, tapi tidak bisa menyimpan/mengubah/menghapus data apa pun. Cocok untuk demo ke pihak luar.</span>
                  </span>
                </label>

                {newUser.role === 'ketua' && (
                  <div className="bg-indigo-50 rounded-2xl p-5 text-left space-y-3 border border-indigo-100">
                    <p className="text-[10px] font-semibold text-indigo-600">Daftar IKU (Indikator Kinerja Utama) untuk Ketua Tim ini</p>
                    <p className="text-[9px] text-slate-400 leading-relaxed">IKU yang didaftarkan di sini akan otomatis muncul untuk diisi Ketua Tim pada sub menu Kinerja Organisasi Bulanan (KOB).</p>
                    {(newUser.assignedIKU || []).map((iku, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input 
                          type="text" 
                          placeholder={`IKU ${idx + 1}`}
                          className="flex-1 p-3 bg-white rounded-xl outline-none text-xs border border-slate-200"
                          value={iku}
                          onChange={e => {
                            const updated = [...newUser.assignedIKU];
                            updated[idx] = e.target.value;
                            setNewUser({...newUser, assignedIKU: updated});
                          }}
                        />
                        <button 
                          type="button" 
                          onClick={() => setNewUser({...newUser, assignedIKU: newUser.assignedIKU.filter((_, i) => i !== idx)})} 
                          className="p-3 bg-red-50 text-red-500 rounded-xl shrink-0"
                        >
                          <Trash2 size={14}/>
                        </button>
                      </div>
                    ))}
                    <button 
                      type="button" 
                      onClick={() => setNewUser({...newUser, assignedIKU: [...(newUser.assignedIKU || []), '']})}
                      className="w-full py-3 border-2 border-dashed border-indigo-200 rounded-xl text-indigo-600 font-semibold text-[9px] flex items-center justify-center gap-2 hover:bg-white transition-all"
                    >
                      <Plus size={14}/> Tambah IKU
                    </button>
                  </div>
                )}

                <button type="submit" className="w-full bg-indigo-600 text-white font-semibold py-6 rounded-2xl shadow-md text-[10px] mt-6 transition-all active:scale-95 text-center">Simpan</button>
            </div>
          </form>
        </div>
      )}

      {/* TAHAP 2 (2027): entri pekerjaan baru wajib dari alokasi Target Tim */}
      {showReportModal && !isEditing && `${selectedYear}-${String(selectedMonth).padStart(2, '0')}` >= TARGET_TIM_MULAI && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl flex items-center justify-center p-4 z-[120] font-sans text-center">
          <div className="bg-white w-full max-w-md rounded-xl p-8 shadow-md relative">
            <button type="button" onClick={() => { resetReportForm(); setShowReportModal(false); }} className="absolute top-5 right-5 p-2 bg-slate-50 rounded-full text-slate-400"><X size={18}/></button>
            <div className="mx-auto w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4"><Target size={22}/></div>
            <h3 className="text-base font-semibold text-slate-800">Pekerjaan berasal dari Target Tim</h3>
            <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">Mulai Januari 2027, pekerjaan tidak lagi dientri manual. Pekerjaan otomatis muncul di Entri Pekerjaan setelah Ketua Tim mengalokasikan target tim yang sudah disetujui Pimpinan. Anda cukup mengisi realisasinya.</p>
            <button type="button" onClick={() => { resetReportForm(); setShowReportModal(false); setActiveTab('target'); }} className="mt-6 w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 rounded-xl text-xs">Buka Target Kerja Tim</button>
          </div>
        </div>
      )}
      {showReportModal && (isEditing || `${selectedYear}-${String(selectedMonth).padStart(2, '0')}` < TARGET_TIM_MULAI) && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl flex items-center justify-center p-4 z-[120] font-sans text-center">
          <form onSubmit={handleSubmitReport} className="bg-white w-full max-w-2xl rounded-xl p-8 md:p-12 shadow-md relative max-h-[90vh] overflow-y-auto">
            <button type="button" onClick={() => { resetReportForm(); setShowReportModal(false); }} className="absolute top-6 right-6 p-3 bg-slate-50 rounded-full text-slate-400"><X size={20}/></button>
            <h3 className="text-2xl font-semibold tracking-tight mb-2 text-slate-800 text-center">{isEditing ? "Update Pekerjaan" : (activeTab === 'penilaian' ? "Entri Anggota" : "Entri Pekerjaan Saya")}</h3>
            {!isEditing && (
              <p className="text-[10px] font-semibold text-indigo-500 mb-6 text-center">
                Akan disimpan untuk periode: {["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"][selectedMonth - 1]} {selectedYear}
              </p>
            )}
            
            {/* BUTTON IMPORT DARI AGENDA */}
            {activeTab === 'laporan' && !isEditing && (
              <button 
                type="button" 
                onClick={() => setShowImportModal(true)}
                className="mb-8 w-full py-4 border-2 border-dashed border-indigo-200 rounded-2xl text-indigo-600 font-semibold text-[10px] flex items-center justify-center gap-2 hover:bg-indigo-50 transition-all"
              >
                <Zap size={16}/> Ambil Data Dari Agenda Harian
              </button>
            )}

            {newReport.targetTimId && <p className="mb-4 text-[10px] font-semibold text-sky-700 bg-sky-50 rounded-xl py-2 px-3">Pekerjaan dari Target Tim: uraian, target &amp; satuan mengikuti alokasi Ketua Tim. Isi realisasi dan keterangan.</p>}
            <div className="space-y-4 text-center">
               {activeTab === 'penilaian' && !isEditing && ( <select required className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-indigo-600 border border-slate-100 text-center" value={newReport.targetUser} onChange={e => setNewReport({...newReport, targetUser: e.target.value})}> <option value="">-- Pilih Nama Pegawai --</option> {users.filter(u => !['admin', 'pimpinan'].includes(u.role) && u.status !== 'nonaktif' && u.status !== 'Nonaktif').map(u => <option key={u.firestoreId} value={u.name}>{u.name}</option>)} </select> )}
               <textarea required placeholder="Uraian Pekerjaan" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-800 border border-slate-100 text-center h-32 resize-none" readOnly={!!newReport.targetTimId} value={newReport.title} onChange={e => setNewReport({...newReport, title: e.target.value})} />
               <div className="grid grid-cols-2 gap-4 text-center"> <input required type="number" placeholder="Target" readOnly={!!newReport.targetTimId} className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-800 border border-slate-100 text-center" value={newReport.target} onChange={e => setNewReport({...newReport, target: e.target.value})} /> <input required type="number" placeholder="Realisasi" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-800 border border-slate-100 text-center" value={newReport.realisasi} onChange={e => setNewReport({...newReport, realisasi: e.target.value})} /> </div>
               <input list="satuan-list" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-800 border border-slate-100 text-center" placeholder="Satuan" readOnly={!!newReport.targetTimId} value={newReport.satuan} onChange={e => setNewReport({...newReport, satuan: e.target.value})} />
               <datalist id="satuan-list"><option value="Dokumen"/><option value="Kegiatan"/><option value="Laporan"/><option value="Paket"/></datalist>
               <textarea className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-bold h-24 resize-none text-slate-600 border border-slate-100 text-center" placeholder="Keterangan..." value={newReport.keterangan} onChange={e => setNewReport({...newReport, keterangan: e.target.value})} />
               {`${selectedYear}-${String(selectedMonth).padStart(2, '0')}` >= TARGET_TIM_MULAI && activeTab === 'laporan' && (
                 <div>
                   <p className="text-[10px] font-semibold text-slate-500 mb-1.5 ml-1 flex items-center gap-1"><Link size={11}/> Link Bukti Dukung (Google Drive)</p>
                   <input type="text" placeholder="https://drive.google.com/..." className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-semibold text-slate-700 border border-slate-100 text-center text-xs" value={newReport.linkDrive || ''} onChange={e => setNewReport({...newReport, linkDrive: e.target.value.trim()})} />
                   <p className="text-[9px] text-slate-400 mt-1 ml-1">Satu link per pekerjaan. Bisa juga diisi nanti lewat tombol "Isi bukti" di daftar pekerjaan.</p>
                 </div>
               )}
            </div>
            <button type="submit" className="w-full bg-indigo-600 text-white font-semibold py-6 rounded-2xl shadow-md text-xs mt-8 transition-all active:scale-95 text-center">Simpan Data</button>
          </form>
        </div>
      )}
    </div>
  );
};

export default PIRUApp;
// === SELESAI: SELURUH KODE UTUH TERKIRIM ===
