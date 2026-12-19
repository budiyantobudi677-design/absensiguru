import { useEffect, useState, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { useNavigate, useLocation } from 'react-router-dom'
import { LogOut, Users, FileText, Settings, BookOpen, Layers, ShieldCheck, ArrowLeft, Download, Search, ArrowUpDown, UserCircle, Activity, Clock, XCircle, Bell, Trash2, X, Sun, Moon, MapPin, Menu, Award, ChevronRight, CheckCircle2, FileSpreadsheet, School, Briefcase, Camera, ExternalLink, Image as ImageIcon, Edit3, Save, Sparkles, Key, Eye, EyeOff, Loader2, AlertCircle, Fingerprint, Check, History, AlertTriangle, Calendar, RefreshCw, Upload, MessageSquare, Star } from 'lucide-react'
import ExcelJS from 'exceljs'
import { saveAs } from 'file-saver'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import GeofenceMapPicker from '../../components/GeofenceMapPicker'
import InputPresensiMurid from '../../components/kbm/InputPresensiMurid'
import InputJurnalMengajar from '../../components/kbm/InputJurnalMengajar'
import InputNilaiSiswa from '../../components/kbm/InputNilaiSiswa'
import RekapDanLaporan from '../../components/kbm/RekapDanLaporan'
import MasterSiswaDanKelas from '../../components/kbm/MasterSiswaDanKelas'
import { exportAttendanceRecapExcel, exportGradesRecapExcel, exportJournalsRecapExcel } from '../../lib/excelExport'
import { getCustomSubjects, syncCloudSubjects, saveCustomSubjects } from '../../lib/subjectsManager'
import { getSavedGeminiKey, loadSavedGeminiKeyAsync, saveGeminiKey, testGeminiConnection } from '../../lib/gemini'
import { syncCloudTeacherAssignments, saveTeacherAssignmentToCloud, getClassesTakenByOtherTeachers, getCachedAssignmentsMap, cleanupDeletedTeacherClassLocks } from '../../lib/assignmentManager'
import { Capacitor } from '@capacitor/core'
import { getSecureServerDate, getSecureServerIsoString, getSecureLocalDateString, syncServerTime, getSecureLocation, verifyAttendancePlatform, isIncognitoMode, checkCrossDeviceAccess } from '../../lib/security'
import CameraTimemarkModal from '../../components/CameraTimemarkModal'
import { fetchDeviceBindings, resetDeviceBinding } from '../../lib/deviceManager'
import PersuratanSekolah from '../../components/admin/PersuratanSekolah'
import PresensiOnlyApkNotice from '../../components/PresensiOnlyApkNotice'
import AdminOverrideModal from '../../components/admin/AdminOverrideModal'
import { getOverrideFeatureStatus, OVERRIDE_FEATURE_FLAG_TARGET } from '../../lib/attendanceOverrideManager'
import RekapPresensiPegawai, { sortPegawaiHierarchical } from '../../components/presensi/RekapPresensiPegawai'
import GoogleDriveBackupCard from '../../components/admin/GoogleDriveBackupCard'
import { checkAutoBackupSchedule } from '../../lib/googleDriveBackupManager'
import PusatKomunikasi from '../../components/communication/PusatKomunikasi'
import { loadKepsekConfigFromCloud, saveKepsekConfigToCloud, getActiveKopData } from '../../lib/persuratanGenerator'
import { getActiveSession, clearActiveSession } from '../../lib/offlineManager'
import { fetchSchoolSettings, saveSchoolSettings } from '../../lib/schoolSettingsManager'
import { isValidUUID, generateUUID, updateLeaderAccountCredentials, deleteUserAccountSafely, getKepsekOverrideCredentials } from '../../lib/developerManager'
import { fetchDeletedAccountsRegistry, isAccountDeleted } from '../../lib/deletedAccountsManager'
import { playNotificationSound } from '../../lib/soundNotification'
import { fetchDeletedAttendanceRegistry, filterActiveAttendance } from '../../lib/deletedAttendanceManager'
import { saveAttendanceRecord, fetchAttendanceRecords, getTodayUserAttendance } from '../../lib/attendanceCloudManager'
import { useResolvedPhoto } from '../../lib/photoVaultManager'
import { recordActivityLog } from '../../lib/activityLogManager'
import { fetchClassesFromCloud, fetchStudentsFromCloud } from '../../lib/classCloudManager'
import {
  DEFAULT_SHIFTS,
  fetchShiftSystemData,
  saveShiftSystemData,
  saveTeacherShiftAssignment,
  resolveTeacherShiftForDate,
  getIsoWeekNumber,
  isOddWeek,
  getIndonesianDayName,
  getAlternateShiftId,
  isAttendanceLate,
  getLocalDateString,
  expandShiftDateRange,
  addDailyShiftOverride,
  removeDailyShiftOverride,
  addDailyClockOutOverride,
  removeDailyClockOutOverride
} from '../../lib/shiftManager'

export default function DashboardAdmin() {
  const isNative = Capacitor.isNativePlatform()
  const [isDesktop, setIsDesktop] = useState(window.innerWidth >= 1024)
  const [admin, setAdmin] = useState({ role: 'admin' })
  const [activeTab, setActiveTab] = useState(window.innerWidth < 1024 ? 'absensi' : 'overview') 
  const [isIncognito, setIsIncognito] = useState(false)
  const [crossDeviceStatus, setCrossDeviceStatus] = useState({ allowed: true })
  const [showOverrideModal, setShowOverrideModal] = useState(false)
  const [isOverrideEnabled, setIsOverrideEnabled] = useState(true)

  // State Pengaturan Kepala Sekolah (Pengesahan, Persuratan & Modul Ajar)
  const [kepsekNama, setKepsekNama] = useState(() => {
    try {
      const active = getActiveKopData()
      return active?.kepsekNama || ''
    } catch {
      return ''
    }
  })
  const [kepsekNip, setKepsekNip] = useState(() => {
    try {
      const active = getActiveKopData()
      return active?.kepsekNip || ''
    } catch {
      return ''
    }
  })
  const [kepsekJabatan, setKepsekJabatan] = useState(() => {
    try {
      const active = getActiveKopData()
      return active?.kepsekJabatan || ''
    } catch {
      return ''
    }
  })
  const [savingKepsek, setSavingKepsek] = useState(false)

  useEffect(() => {
    const handleResize = () => setIsDesktop(window.innerWidth >= 1024)
    window.addEventListener('resize', handleResize)
    isIncognitoMode().then(val => setIsIncognito(val))
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    if (admin?.id) {
      const cross = checkCrossDeviceAccess(admin)
      setCrossDeviceStatus(cross)
    }
  }, [admin])

  const getGreeting = () => {
    const hour = currentTime.getHours()
    if (hour < 11) return 'Selamat Pagi'
    if (hour < 15) return 'Selamat Siang'
    if (hour < 18) return 'Selamat Sore'
    return 'Selamat Malam'
  }

  // Riwayat Kehadiran Pribadi Admin / Kepsek
  const [historyList, setHistoryList] = useState([])
  const [historyMonth, setHistoryMonth] = useState(new Date().toISOString().slice(0, 7))
  const [historyLoading, setHistoryLoading] = useState(false)

  const loadHistory = async (targetMonth = historyMonth) => {
    if (!admin?.id) return
    setHistoryLoading(true)
    try {
      const [year, month] = targetMonth.split('-')
      const firstDay = `${targetMonth}-01`
      const lastDay = new Date(year, month, 0).toLocaleDateString('en-CA')
      const { data, error } = await supabase
        .from('absensi')
        .select('*')
        .eq('user_id', admin.id)
        .gte('tanggal', firstDay)
        .lte('tanggal', lastDay)
        .order('tanggal', { ascending: false })
      if (!error && data) {
        const delReg = await fetchDeletedAttendanceRegistry(supabase)
        setHistoryList(filterActiveAttendance(data, delReg))
      }
    } catch (err) {
      console.error("Gagal load history:", err)
    } finally {
      setHistoryLoading(false)
    }
  }

  useEffect(() => {
    if (activeTab === 'riwayat' && admin?.id) {
      loadHistory(historyMonth)
    }
  }, [activeTab, admin?.id, historyMonth]) 

  // State Gemini AI Key untuk Admin / Kepsek
  const [geminiApiKey, setGeminiApiKey] = useState('')
  const [showGeminiKey, setShowGeminiKey] = useState(false)
  const [geminiTesting, setGeminiTesting] = useState(false)
  const [geminiTestStatus, setGeminiTestStatus] = useState(null)
  const [geminiSavedMessage, setGeminiSavedMessage] = useState(null)
  const [namaSekolah, setNamaSekolah] = useState(() => localStorage.getItem('gammara_school_name') || localStorage.getItem('panrita_school_name') || 'HR Dashboard')
  const [logoSekolah, setLogoSekolah] = useState('')
  const [hariKerja, setHariKerja] = useState(5)
  const [rekapTampilJam, setRekapTampilJam] = useState(true)
  const [exportFontSize, setExportFontSize] = useState(7)
  const [hariLiburData, setHariLiburData] = useState([])
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [currentTime, setCurrentTime] = useState(new Date())
  
  // Geofencing states
  const [geofenceEnabled, setGeofenceEnabled] = useState(false)
  const [schoolLat, setSchoolLat] = useState(-5.147665)
  const [schoolLng, setSchoolLng] = useState(119.432732)
  const [schoolRadius, setSchoolRadius] = useState(100) // meters
  
  // Theme Mode & Sidebar state
  const [darkMode, setDarkMode] = useState(localStorage.getItem('theme_mode') === 'dark')
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  
  // State Presensi Mandiri Khusus Kepala Sekolah / Admin
  const [showCameraModal, setShowCameraModal] = useState(false)
  const [kepsekTodayAbsensi, setKepsekTodayAbsensi] = useState(null)
  const [kepsekHasCheckedIn, setKepsekHasCheckedIn] = useState(false)
  const [kepsekTodayStatus, setKepsekTodayStatus] = useState(null)
  const [kepsekAbsenLoading, setKepsekAbsenLoading] = useState(false)
  const [kepsekPopup, setKepsekPopup] = useState({ show: false, title: '', message: '', type: 'success' })
  const [kepsekIzinMode, setKepsekIzinMode] = useState(null) // 'sakit' | 'izin' | null
  const [kepsekKeterangan, setKepsekKeterangan] = useState('')
  const [showTugasLuarModal, setShowTugasLuarModal] = useState(false)
  const [tugasLuarCatatan, setTugasLuarCatatan] = useState('')
  const [tugasLuarFoto, setTugasLuarFoto] = useState(null)
  const [cameraModeForTugasLuar, setCameraModeForTugasLuar] = useState(false)
  const [isHoliday, setIsHoliday] = useState(false)
  const [holidayReason, setHolidayReason] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [uploadingAdminPhoto, setUploadingAdminPhoto] = useState(false)
  
  const [pegawaiData, setPegawaiData] = useState([])

  // Resolusi otomatis nama & NIP Kepala Sekolah untuk pengesahan & tanda tangan laporan
  const actualKepsekNama = useMemo(() => {
    if (kepsekNama && kepsekNama.trim() && kepsekNama.trim().toLowerCase() !== 'kepala sekolah') return kepsekNama.trim()
    const p = (pegawaiData || []).find(u => u.role === 'kepsek' || u.penugasan_tipe === 'kepsek' || (u.jabatan || '').toLowerCase().includes('kepala sekolah'))
    if (p?.full_name && p.full_name.trim() && p.full_name.trim().toLowerCase() !== 'kepala sekolah') return p.full_name.trim()
    try {
      const active = getActiveKopData()
      if (active?.kepsekNama && active.kepsekNama.trim() && active.kepsekNama.trim().toLowerCase() !== 'kepala sekolah') {
        return active.kepsekNama.trim()
      }
    } catch {}
    return 'KURNIATI, S.Pd., M.Pd.'
  }, [kepsekNama, pegawaiData])

  const actualKepsekNip = useMemo(() => {
    if (kepsekNip && kepsekNip.trim() && kepsekNip.trim() !== '-' && kepsekNip.trim() !== '.') return kepsekNip.trim()
    const p = (pegawaiData || []).find(u => u.role === 'kepsek' || u.penugasan_tipe === 'kepsek' || (u.jabatan || '').toLowerCase().includes('kepala sekolah'))
    if (p?.nip && p.nip.trim() && p.nip.trim() !== '-' && p.nip.trim() !== '.') return p.nip.trim()
    try {
      const active = getActiveKopData()
      if (active?.kepsekNip && active.kepsekNip.trim() && active.kepsekNip.trim() !== '-' && active.kepsekNip.trim() !== '.') {
        return active.kepsekNip.trim()
      }
    } catch {}
    return '19811208 200801 2 007'
  }, [kepsekNip, pegawaiData])
  const [deviceBindings, setDeviceBindings] = useState({})
  const [absensiData, setAbsensiData] = useState([])
  const [pengumumanData, setPengumumanData] = useState([])
  const [targetType, setTargetType] = useState('all')
  const [selectedPegawai, setSelectedPegawai] = useState([])
  const [loadingData, setLoadingData] = useState(false)
  
  const [searchTerm, setSearchTerm] = useState('')
  const [sortOrder, setSortOrder] = useState('newest')
  const [laporanTipe, setLaporanTipe] = useState('bulanan') // 'harian', 'bulanan', 'semester'
  const [laporanTanggal, setLaporanTanggal] = useState(new Date().toLocaleDateString('en-CA')) // YYYY-MM-DD
  const [laporanBulan, setLaporanBulan] = useState(new Date().toISOString().slice(0, 7)) // YYYY-MM
  const [laporanSemester, setLaporanSemester] = useState('ganjil')
  const [laporanTahun, setLaporanTahun] = useState(new Date().getFullYear())
  
  const [pegawaiSearch, setPegawaiSearch] = useState('')
  const [pegawaiSort, setPegawaiSort] = useState('role-priority')
  const [pegawaiRoleFilter, setPegawaiRoleFilter] = useState('all') // 'all' | 'kepsek' | 'guru' | 'admin' | 'tendik'
  const [editingPegawai, setEditingPegawai] = useState(null) // Pegawai yang sedang diedit perannya oleh Admin
  const [savingPegawai, setSavingPegawai] = useState(false)
  const [editPegawaiRole, setEditPegawaiRole] = useState('guru_kelas')
  const [editPegawaiMapel, setEditPegawaiMapel] = useState('')
  const [isCustomMapelMode, setIsCustomMapelMode] = useState(false)
  const [customMapelText, setCustomMapelText] = useState('')

  const handleOpenEditPegawai = (p) => {
    const r = localStorage.getItem(`guru_tipe_${p.id}`) || p.penugasan_tipe || (p.role === 'guru_mapel' ? 'guru_mapel' : (p.role === 'tendik' || p.penugasan_tipe === 'tendik' ? 'tendik' : 'guru_kelas'))
    const m = p.mata_pelajaran || localStorage.getItem(`guru_mapel_${p.id}`) || ''
    setEditPegawaiRole(r)
    setEditPegawaiMapel(m)
    const allSubs = getCustomSubjects()
    const isCustom = Boolean(m && !allSubs.includes(m))
    setIsCustomMapelMode(isCustom)
    setCustomMapelText(isCustom ? m : '')
    setEditingPegawai(p)
  }

  // State Manajemen Shift & Pola Rotasi Pegawai
  const [shiftSystem, setShiftSystem] = useState({ shifts: DEFAULT_SHIFTS, assignments: {} })
  const [editingShiftTeacher, setEditingShiftTeacher] = useState(null)
  const [activeShiftSettingId, setActiveShiftSettingId] = useState('shift-ganjil')
  const [shiftAdminSubTab, setShiftAdminSubTab] = useState('plotting') // 'plotting' | 'master'
  const [savingShift, setSavingShift] = useState(false)

  // State Penyesuaian Shift Khusus (Kustom Per-Guru / Semua Guru Masuk Siang / Masuk Pagi)
  const [showSpecialShiftModal, setShowSpecialShiftModal] = useState(false)
  const [specialShiftDate, setSpecialShiftDate] = useState(() => getLocalDateString())
  const [specialShiftEndDate, setSpecialShiftEndDate] = useState(() => getLocalDateString())
  const [specialShiftTargetId, setSpecialShiftTargetId] = useState('custom') // 'custom' | 'shift-genap' | 'shift-ganjil'
  const [specialShiftScope, setSpecialShiftScope] = useState('all') // 'all' | 'selected'
  const [selectedSpecialShiftTeachers, setSelectedSpecialShiftTeachers] = useState([])
  const [customTeacherShifts, setCustomTeacherShifts] = useState({}) // { [teacherId]: 'shift-ganjil' | 'shift-genap' }
  const [specialShiftTeacherSearch, setSpecialShiftTeacherSearch] = useState('')
  const [specialShiftReason, setSpecialShiftReason] = useState('')
  const [savingSpecialShift, setSavingSpecialShift] = useState(false)
  const [specialShiftNotice, setSpecialShiftNotice] = useState({ type: '', text: '' })

  const handleOpenSpecialShiftModal = (dateStr = null) => {
    const targetDate = dateStr || getLocalDateString()
    setSpecialShiftDate(targetDate)
    setSpecialShiftEndDate(targetDate)
    const existing = shiftSystem.dailyShiftOverrides?.[targetDate]
    if (existing) {
      const isCustom = existing.targetScope === 'custom' || existing.targetShiftId === 'custom' || (existing.customTeacherShifts && Object.keys(existing.customTeacherShifts).length > 0)
      setSpecialShiftTargetId(isCustom ? 'custom' : (existing.targetShiftId || 'shift-genap'))
      setSpecialShiftScope(existing.targetScope || (isCustom ? 'custom' : 'all'))
      setSelectedSpecialShiftTeachers(existing.targetTeacherIds || [])
      setCustomTeacherShifts(existing.customTeacherShifts || {})
      setSpecialShiftReason(existing.reason || '')
    } else {
      setSpecialShiftTargetId('custom')
      setSpecialShiftScope('all')
      setSelectedSpecialShiftTeachers([])
      setCustomTeacherShifts({})
      setSpecialShiftReason('')
    }
    setSpecialShiftTeacherSearch('')
    setShowSpecialShiftModal(true)
  }

  const handleSelectSpecialShiftDate = (dStr, endStr = null) => {
    setSpecialShiftDate(dStr)
    const nextEnd = endStr || (specialShiftEndDate >= dStr ? (endStr === null ? dStr : specialShiftEndDate) : dStr)
    setSpecialShiftEndDate(nextEnd)
    const existing = shiftSystem.dailyShiftOverrides?.[dStr]
    if (existing) {
      const isCustom = existing.targetScope === 'custom' || existing.targetShiftId === 'custom' || (existing.customTeacherShifts && Object.keys(existing.customTeacherShifts).length > 0)
      setSpecialShiftTargetId(isCustom ? 'custom' : (existing.targetShiftId || 'shift-genap'))
      setSpecialShiftScope(existing.targetScope || (isCustom ? 'custom' : 'all'))
      setSelectedSpecialShiftTeachers(existing.targetTeacherIds || [])
      setCustomTeacherShifts(existing.customTeacherShifts || {})
      setSpecialShiftReason(existing.reason || '')
    }
  }

  const filteredSpecialShiftTeachers = useMemo(() => {
    if (!Array.isArray(pegawaiData)) return []
    const q = (specialShiftTeacherSearch || '').trim().toLowerCase()
    return pegawaiData.filter(p => {
      if (!q) return true
      const name = (p.full_name || p.nama || p.email || '').toLowerCase()
      const nip = (p.nip || '').toLowerCase()
      const role = (p.role || p.jabatan || p.penugasan_tipe || '').toLowerCase()
      return name.includes(q) || nip.includes(q) || role.includes(q)
    })
  }, [pegawaiData, specialShiftTeacherSearch])

  const handleApplySpecialShift = async () => {
    if (!specialShiftDate) {
      alert('Pilih tanggal pelaksanaan terlebih dahulu.')
      return
    }

    if (specialShiftTargetId === 'custom') {
      const assignedCount = Object.keys(customTeacherShifts).length
      if (assignedCount === 0) {
        alert('Tentukan minimal 1 guru untuk dialihkan ke Masuk Pagi atau Masuk Siang pada mode Kustom.')
        return
      }
    } else if (specialShiftScope === 'selected' && selectedSpecialShiftTeachers.length === 0) {
      alert('Pilih minimal 1 nama guru jika memilih target Guru Tertentu.')
      return
    }

    setSavingSpecialShift(true)
    setSpecialShiftNotice({ type: '', text: '' })

    let defaultLabel = ''
    if (specialShiftTargetId === 'custom') {
      const pagiCount = Object.values(customTeacherShifts).filter(v => v === 'shift-ganjil').length
      const siangCount = Object.values(customTeacherShifts).filter(v => v === 'shift-genap').length
      defaultLabel = `Shift Kustom (${pagiCount} Pagi, ${siangCount} Siang)`
    } else {
      const isSiang = specialShiftTargetId === 'shift-genap' || String(specialShiftTargetId).toLowerCase().includes('siang')
      const countLabel = specialShiftScope === 'selected' ? `(${selectedSpecialShiftTeachers.length} Guru Terpilih)` : 'Seluruh Guru'
      defaultLabel = isSiang ? `Masuk Siang ${countLabel}` : `Masuk Pagi ${countLabel}`
    }

    try {
      const effectiveEnd = specialShiftEndDate >= specialShiftDate ? specialShiftEndDate : specialShiftDate
      const res = await addDailyShiftOverride({
        dateStr: specialShiftDate,
        endDateStr: effectiveEnd,
        targetShiftId: specialShiftTargetId, // 'custom' | 'shift-genap' | 'shift-ganjil'
        targetScope: specialShiftTargetId === 'custom' ? 'custom' : specialShiftScope,
        targetTeacherIds: specialShiftScope === 'selected' ? selectedSpecialShiftTeachers : [],
        customTeacherShifts: specialShiftTargetId === 'custom' ? customTeacherShifts : {},
        reason: specialShiftReason.trim() || defaultLabel,
        createdBy: admin?.full_name || 'Administrator',
        supabase
      })
      const fresh = await fetchShiftSystemData(supabase)
      setShiftSystem(fresh)
      const countDays = res?.appliedDates?.length || 1
      const rangeInfo = effectiveEnd > specialShiftDate ? `${specialShiftDate} s.d. ${effectiveEnd} (${countDays} hari)` : `tanggal ${specialShiftDate}`
      setSpecialShiftNotice({
        type: 'success',
        text: `Berhasil mengatur ${defaultLabel} untuk ${rangeInfo}!`
      })
      setTimeout(() => {
        setSpecialShiftNotice({ type: '', text: '' })
        setShowSpecialShiftModal(false)
      }, 1200)
    } catch (e) {
      setSpecialShiftNotice({ type: 'error', text: 'Gagal menyimpan penyesuaian: ' + (e.message || e) })
    } finally {
      setSavingSpecialShift(false)
    }
  }

  const handleRemoveSpecialShift = async (dateStr, allDatesToClear = null) => {
    const isBulk = Array.isArray(allDatesToClear) && allDatesToClear.length > 0
    const msg = isBulk
      ? `Batalkan seluruh (${allDatesToClear.length} hari) penyesuaian shift khusus terjadwal? Jadwal guru akan kembali normal.`
      : `Batalkan penyesuaian shift khusus untuk tanggal ${dateStr}? Jadwal guru akan kembali normal.`
    if (!window.confirm(msg)) return
    try {
      await removeDailyShiftOverride({ dateStr, dateList: isBulk ? allDatesToClear : null, supabase })
      const fresh = await fetchShiftSystemData(supabase)
      setShiftSystem(fresh)
    } catch (e) {
      alert('Gagal membatalkan: ' + (e.message || e))
    }
  }

  // State Setel Jam Pulang Khusus (Clock Out Khusus)
  const [showCustomClockOutModal, setShowCustomClockOutModal] = useState(false)
  const [customClockOutDate, setCustomClockOutDate] = useState(() => getLocalDateString())
  const [customClockOutEndDate, setCustomClockOutEndDate] = useState(() => getLocalDateString())
  const [customClockOutTime, setCustomClockOutTime] = useState('12:00')
  const [customClockOutScope, setCustomClockOutScope] = useState('all') // 'all' | 'shift' | 'selected'
  const [customClockOutShiftId, setCustomClockOutShiftId] = useState('shift-ganjil')
  const [selectedClockOutTeachers, setSelectedClockOutTeachers] = useState([])
  const [customClockOutTeacherSearch, setCustomClockOutTeacherSearch] = useState('')
  const [savingCustomClockOut, setSavingCustomClockOut] = useState(false)
  const [customClockOutNotice, setCustomClockOutNotice] = useState({ type: '', text: '' })

  const handleOpenCustomClockOutModal = (dateStr = null) => {
    const targetDate = dateStr || getLocalDateString()
    setCustomClockOutDate(targetDate)
    setCustomClockOutEndDate(targetDate)
    const existing = shiftSystem.dailyClockOutOverrides?.[targetDate]
    if (existing) {
      setCustomClockOutTime(existing.customJamPulang || '12:00')
      setCustomClockOutScope(existing.targetScope || 'all')
      setCustomClockOutShiftId(existing.targetShiftId || 'shift-ganjil')
      setSelectedClockOutTeachers(existing.targetTeacherIds || [])
    } else {
      setCustomClockOutTime('12:00')
      setCustomClockOutScope('all')
      setCustomClockOutShiftId('shift-ganjil')
      setSelectedClockOutTeachers([])
    }
    setCustomClockOutTeacherSearch('')
    setCustomClockOutNotice({ type: '', text: '' })
    setShowCustomClockOutModal(true)
  }

  const handleSelectCustomClockOutDate = (dStr, endStr = null) => {
    setCustomClockOutDate(dStr)
    const nextEnd = endStr || dStr
    setCustomClockOutEndDate(nextEnd)
    const existing = shiftSystem.dailyClockOutOverrides?.[dStr]
    if (existing) {
      setCustomClockOutTime(existing.customJamPulang || '12:00')
      setCustomClockOutScope(existing.targetScope || 'all')
      setCustomClockOutShiftId(existing.targetShiftId || 'shift-ganjil')
      setSelectedClockOutTeachers(existing.targetTeacherIds || [])
    }
  }

  const filteredCustomClockOutTeachers = useMemo(() => {
    if (!Array.isArray(pegawaiData)) return []
    const q = (customClockOutTeacherSearch || '').trim().toLowerCase()
    return pegawaiData.filter(p => {
      if (!q) return true
      const name = (p.full_name || p.nama || p.email || '').toLowerCase()
      const nip = (p.nip || '').toLowerCase()
      const role = (p.role || p.jabatan || p.penugasan_tipe || '').toLowerCase()
      return name.includes(q) || nip.includes(q) || role.includes(q)
    })
  }, [pegawaiData, customClockOutTeacherSearch])

  const handleApplyCustomClockOut = async () => {
    if (!customClockOutDate) {
      alert('Pilih tanggal berlaku terlebih dahulu.')
      return
    }
    if (!customClockOutTime || !/^\d{2}:\d{2}$/.test(customClockOutTime)) {
      alert('Masukkan jam pulang khusus yang valid.')
      return
    }
    if (customClockOutScope === 'selected' && selectedClockOutTeachers.length === 0) {
      alert('Pilih minimal 1 nama pegawai jika memilih sasaran Pegawai Terpilih.')
      return
    }

    setSavingCustomClockOut(true)
    setCustomClockOutNotice({ type: '', text: '' })

    try {
      const effectiveEnd = customClockOutEndDate >= customClockOutDate ? customClockOutEndDate : customClockOutDate
      const res = await addDailyClockOutOverride({
        dateStr: customClockOutDate,
        endDateStr: effectiveEnd,
        customJamPulang: customClockOutTime,
        targetScope: customClockOutScope,
        targetShiftId: customClockOutScope === 'shift' ? customClockOutShiftId : '',
        targetTeacherIds: customClockOutScope === 'selected' ? selectedClockOutTeachers : [],
        createdBy: admin?.full_name || 'Administrator',
        supabase
      })
      const fresh = await fetchShiftSystemData(supabase)
      setShiftSystem(fresh)
      const countDays = res?.appliedDates?.length || 1
      const rangeInfo = effectiveEnd > customClockOutDate ? `${customClockOutDate} s.d. ${effectiveEnd} (${countDays} hari)` : `tanggal ${customClockOutDate}`
      setCustomClockOutNotice({
        type: 'success',
        text: `Setel jam pulang khusus ${customClockOutTime} WITA untuk ${rangeInfo} berhasil disimpan!`
      })
      setTimeout(() => {
        setCustomClockOutNotice({ type: '', text: '' })
        setShowCustomClockOutModal(false)
      }, 1100)
    } catch (e) {
      setCustomClockOutNotice({ type: 'error', text: 'Gagal menyimpan: ' + (e.message || e) })
    } finally {
      setSavingCustomClockOut(false)
    }
  }

  const handleRemoveCustomClockOut = async (dateStr) => {
    if (!window.confirm(`Batalkan setel jam pulang khusus untuk tanggal ${dateStr}? Jam pulang akan kembali normal.`)) return
    try {
      await removeDailyClockOutOverride({ dateStr, supabase })
      const fresh = await fetchShiftSystemData(supabase)
      setShiftSystem(fresh)
    } catch (e) {
      alert('Gagal membatalkan: ' + (e.message || e))
    }
  }

  const [overviewStats, setOverviewStats] = useState({ hadir: 0, tidakHadir: 0 })
  // KBM Pembelajaran States
  const [kbmAdminSubTab, setKbmAdminSubTab] = useState('menu') // 'menu' | 'presensi' | 'jurnal' | 'nilai' | 'rekap' | 'master_siswa'
  const [kbmFilterMode, setKbmFilterMode] = useState('kelas') // 'kelas' | 'guru'
  const [kbmClasses, setKbmClasses] = useState([])
  const [kbmSelectedClassId, setKbmSelectedClassId] = useState('')
  const [kbmSelectedTeacherId, setKbmSelectedTeacherId] = useState('')
  const [kbmReportType, setKbmReportType] = useState('kehadiran') // 'kehadiran' | 'nilai' | 'jurnal'
  const [kbmMonth, setKbmMonth] = useState(new Date().toISOString().slice(0, 7))
  const [kbmSemester, setKbmSemester] = useState('ganjil')
  const [kbmYear, setKbmYear] = useState('2026/2027')
  const [kbmStudents, setKbmStudents] = useState([])
  const [totalStudentsCount, setTotalStudentsCount] = useState(0)
  const [totalGradesCount, setTotalGradesCount] = useState(0)
  const [totalJournalsCount, setTotalJournalsCount] = useState(0)
  const [kbmAttendance, setKbmAttendance] = useState([])
  const [kbmGrades, setKbmGrades] = useState([])
  const [kbmJournals, setKbmJournals] = useState([])
  const [kbmLoading, setKbmLoading] = useState(false)

  
  const [showExportModal, setShowExportModal] = useState(false)
  const [exportPreviewData, setExportPreviewData] = useState({ columns: [], rows: [] })
  const [selectedDetailPhoto, setSelectedDetailPhoto] = useState(null)
  const { resolvedSrc: resolvedDetailPhotoSrc, loadingPhoto: loadingDetailPhoto } = useResolvedPhoto(selectedDetailPhoto?.photo, supabase)
  
  const isTugasLuar = (item) => {
    return Boolean(
      item?.keterangan?.includes('Tugas Luar') || 
      item?.keterangan?.includes('Pelatihan') ||
      item?.status === 'tugas_luar'
    )
  }

  const extractPhoto = (item) => {
    if (!item) return null
    if (item.foto || item.foto_masuk) return item.foto || item.foto_masuk
    if (item.keterangan) {
      const matchUrl = item.keterangan.match(/(?:Foto|Surat):\s*(https?:\/\/[^\s|]+)/i)
      if (matchUrl && matchUrl[1]) return matchUrl[1]
      const matchWebp = item.keterangan.match(/\[(?:FOTO_WEBP|SURAT_SAKIT_IMG):([^\]]+)\]/i)
      if (matchWebp && matchWebp[1]) return matchWebp[1]
      const matchData = item.keterangan.match(/(data:image\/[a-zA-Z]+;base64,[^\s|]+)/i)
      if (matchData && matchData[1]) return matchData[1]
    }
    const local = localStorage.getItem(`tugas_luar_foto_${item.tanggal}_${item.user_id}`)
    if (local) return local
    return null
  }

  const cleanKeterangan = (ket) => {
    if (!ket) return ''
    return ket
      .replace(/\|?\s*Foto:\s*https?:\/\/[^\s|]+/gi, '')
      .replace(/\[FOTO_WEBP:[^\]]+\]/gi, '')
      .replace(/data:image\/[a-zA-Z]+;base64,[^\s|]+/gi, '')
      .replace(/\|?\s*Surat:\s*https?:\/\/[^\s|]+/gi, '')
      .replace(/\[SURAT_SAKIT_IMG:[^\]]+\]/gi, '')
      .replace(/\[SURAT_SAKIT_PDF:[^\]]+\]/gi, '')
      .trim()
  }

  const navigate = useNavigate()

  useEffect(() => {
    fetchAdmin()
    fetchSettings()
    fetchOverviewStats()
    checkAutoBackupSchedule(supabase)
    const handleShiftUpdated = (e) => {
      if (e.detail) setShiftSystem(e.detail)
    }
    window.addEventListener('shift_system_updated', handleShiftUpdated)
    const timer = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('shift_system_updated', handleShiftUpdated)
    }
  }, [])

  // Sinkronisasi status aktif/nonaktif fitur Presensi Khusus dari Pengembang
  useEffect(() => {
    let isMounted = true
    const checkOverrideFeature = async () => {
      try {
        const res = await getOverrideFeatureStatus(supabase)
        if (isMounted) {
          setIsOverrideEnabled(res.enabled)
        }
      } catch (e) {
        console.warn('Gagal membaca status fitur presensi khusus:', e)
      }
    }

    checkOverrideFeature()

    // Realtime channel: deteksi jika pengembang mengaktifkan / menonaktifkan fitur
    const overrideChannel = supabase
      ?.channel('override-feature-sync')
      ?.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'pengumuman',
          filter: `target_type=eq.${OVERRIDE_FEATURE_FLAG_TARGET}`
        },
        (payload) => {
          try {
            const row = payload.new || payload.record
            const parsed = JSON.parse(row?.pesan || '{}')
            if (isMounted && typeof parsed?.enabled === 'boolean') {
              setIsOverrideEnabled(parsed.enabled)
            }
          } catch (e) {}
        }
      )
      ?.subscribe()

    return () => {
      isMounted = false
      if (overrideChannel) supabase?.removeChannel(overrideChannel)
    }
  }, [supabase])

  // Realtime Audio & Data Listener untuk Pengumuman, Chat, dan Disposisi di Dashboard Admin
  useEffect(() => {
    if (!supabase || !admin?.id) return

    const pengumumanSub = supabase
      .channel(`rt_pengumuman_admin_${admin.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'pengumuman' },
        (payload) => {
          const row = payload.new
          if (!row) return
          const tt = (row.target_type || '').trim()
          if (tt.startsWith('__') || tt.startsWith('SYSTEM_')) return

          playNotificationSound('announcement', row.id)
          setPengumumanData(prev => [row, ...prev.filter(p => p.id !== row.id)])
        }
      )
      .subscribe()

    const chatSub = supabase
      .channel(`rt_chat_notify_admin_${admin.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'school_chat_messages' },
        (payload) => {
          const row = payload.new
          if (!row || !row.id) return
          if (row.sender_id !== admin.id) {
            playNotificationSound('message', row.id)
          }
        }
      )
      .subscribe()

    const dispSub = supabase
      .channel(`rt_disp_notify_admin_${admin.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'disposisi_tugas' },
        (payload) => {
          const row = payload.new
          if (!row || !row.id) return
          playNotificationSound('disposition', row.id)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(pengumumanSub)
      supabase.removeChannel(chatSub)
      supabase.removeChannel(dispSub)
    }
  }, [supabase, admin?.id])

  useEffect(() => {
    if (activeTab === 'laporan') {
       loadAbsensi()
       if (pegawaiData.length === 0) loadPegawai()
    }
    if (activeTab === 'kbm') {
       loadKbmClasses()
       loadPegawai()
       loadKbmData()
    }
  }, [laporanTipe, laporanTanggal, laporanBulan, laporanSemester, laporanTahun, activeTab, kbmFilterMode, kbmSelectedClassId, kbmSelectedTeacherId, kbmMonth, kbmSemester, kbmYear])

  // Pastikan daftar pegawai dimuat saat modal Presensi Khusus dibuka (misal langsung dari Beranda /admin)
  useEffect(() => {
    if (!showOverrideModal) return
    const hasEligible = (pegawaiData || []).some(p => p?.id && p.id !== admin?.id)
    if (!hasEligible) {
      loadPegawai()
    }
  }, [showOverrideModal])

  useEffect(() => {
    const handleStudentsUpdated = () => {
      if (activeTab === 'kbm') {
        loadKbmData()
      }
    }
    window.addEventListener('students_updated', handleStudentsUpdated)
    return () => window.removeEventListener('students_updated', handleStudentsUpdated)
  }, [activeTab, kbmFilterMode, kbmSelectedClassId, kbmSelectedTeacherId, kbmMonth, kbmSemester, kbmYear])

  useEffect(() => {
    if (darkMode) {
      document.documentElement.setAttribute('data-theme', 'dark')
      localStorage.setItem('theme_mode', 'dark')
    } else {
      document.documentElement.removeAttribute('data-theme')
      localStorage.setItem('theme_mode', 'light')
    }
  }, [darkMode])

  // Pastikan API Key Gemini selalu terisi saat membuka tab Pengaturan / Profil
  useEffect(() => {
    if (activeTab === 'pengaturan') {
      const uId = admin?.id
      loadSavedGeminiKeyAsync(uId, admin).then(k => {
        if (k) setGeminiApiKey(k)
      })
    }
  }, [activeTab, admin])

  const toggleTheme = () => {
    setDarkMode(!darkMode)
  }

  const fetchSettings = async () => {
    let currentHariKerja = 5
    try {
      const data = await fetchSchoolSettings(supabase)
      if (data) {
        if (data.nama_sekolah) {
          setNamaSekolah(data.nama_sekolah)
          localStorage.setItem('gammara_school_name', data.nama_sekolah)
        }
        if (data.logo_sekolah) setLogoSekolah(data.logo_sekolah)
        if (data.hari_kerja) {
          setHariKerja(data.hari_kerja)
          currentHariKerja = data.hari_kerja
        }
        if (data.rekap_tampil_jam !== undefined) setRekapTampilJam(data.rekap_tampil_jam)
        if (data.geofence_enabled !== undefined) setGeofenceEnabled(data.geofence_enabled)
        if (data.school_lat) setSchoolLat(data.school_lat)
        if (data.school_lng) setSchoolLng(data.school_lng)
        if (data.school_radius) setSchoolRadius(data.school_radius)
      }
    } catch (e) {
      console.warn('Gagal memuat pengaturan sekolah:', e)
    }

    try {
      const kData = await loadKepsekConfigFromCloud({ supabase })
      if (kData) {
        setKepsekNama(kData.kepsekNama || '')
        setKepsekNip(kData.kepsekNip || '')
        setKepsekJabatan(kData.kepsekJabatan || '')
      }
    } catch (e) {
      console.warn('Gagal memuat config kepsek:', e)
    }

    try {
      const sData = await fetchShiftSystemData(supabase)
      if (sData) setShiftSystem(sData)
    } catch (e) {
      console.warn('Gagal memuat sistem shift:', e)
    }

    const dayOfWeek = new Date().getDay()
    let holiday = false
    let reason = ''
    if (currentHariKerja === 5 && (dayOfWeek === 0 || dayOfWeek === 6)) {
      holiday = true
      reason = 'Libur Akhir Pekan (Sabtu / Minggu)'
    } else if (currentHariKerja === 6 && dayOfWeek === 0) {
      holiday = true
      reason = 'Libur Akhir Pekan (Minggu)'
    }

    const today = getSecureLocalDateString()
    if (!holiday) {
      const { data: libur } = await supabase.from('hari_libur').select('*').eq('tanggal', today).maybeSingle()
      if (libur) {
        holiday = true
        reason = libur.keterangan
      }
    }
    setIsHoliday(holiday)
    setHolidayReason(reason)
  }

  const loadHariLibur = async () => {
    const { data } = await supabase.from('hari_libur').select('*').order('tanggal', { ascending: false }).limit(20)
    if (data) setHariLiburData(data)
  }

  const fetchAdmin = async () => {
    // 1. Cek jika sedang dibuka oleh Akun Pengembang / Admin Override (Super Admin Mode)
    const devSession = localStorage.getItem('panrita_developer_session')
    if (devSession) {
      try {
        const parsed = JSON.parse(devSession)
        if (parsed && parsed.user && parsed.expiresAt > Date.now()) {
          let resolvedId = parsed.user.id
          if (!isValidUUID(resolvedId)) {
            try {
              if (parsed.user.email) {
                const { data: profByEmail } = await supabase.from('profiles').select('id, full_name, nip, jabatan, foto_profil').eq('email', parsed.user.email.toLowerCase().trim()).maybeSingle()
                if (profByEmail?.id && isValidUUID(profByEmail.id)) {
                  resolvedId = profByEmail.id
                  parsed.user.id = profByEmail.id
                  localStorage.setItem('panrita_developer_session', JSON.stringify(parsed))
                }
              }
              if (!isValidUUID(resolvedId)) {
                const { data: profByRole } = await supabase.from('profiles').select('id').eq('role', 'admin').limit(1).maybeSingle()
                if (profByRole?.id && isValidUUID(profByRole.id)) {
                  resolvedId = profByRole.id
                  parsed.user.id = profByRole.id
                  localStorage.setItem('panrita_developer_session', JSON.stringify(parsed))
                }
              }
            } catch (e) {}
          }
          if (!isValidUUID(resolvedId)) {
            resolvedId = generateUUID()
            parsed.user.id = resolvedId
            localStorage.setItem('panrita_developer_session', JSON.stringify(parsed))
          }

          const devUser = {
            id: resolvedId,
            email: parsed.user.email || 'admin@sekolah.edu',
            full_name: parsed.user.full_name || 'Administrator Sekolah',
            role: 'admin',
            isDeveloperPreview: parsed.isDeveloper === true
          }
          setAdmin(devUser)
          const existingKey = await loadSavedGeminiKeyAsync(devUser.id, devUser)
          setGeminiApiKey(existingKey)
          loadKepsekTodayAbsensi(devUser.id)
          return
        }
      } catch (e) {}
    }

    // 2. Ambil user dari session lokal terlebih dahulu (tahan delay jaringan)
    let currentUser = null
    try {
      const { data: sessData } = await supabase.auth.getSession()
      if (sessData?.session?.user) {
        currentUser = sessData.session.user
      }
    } catch (e) {}

    // 3. Fallback ke getUser jika session lokal belum ter-resolve
    if (!currentUser) {
      try {
        const { data: userData } = await supabase.auth.getUser()
        if (userData?.user) {
          currentUser = userData.user
        }
      } catch (e) {}
    }

    // 4. Beri toleransi delay singkat (400ms) untuk sinkronisasi token storage sebelum memutuskan keluar
    if (!currentUser) {
      await new Promise(r => setTimeout(r, 400))
      try {
        const { data: retrySess } = await supabase.auth.getSession()
        if (retrySess?.session?.user) {
          currentUser = retrySess.session.user
        }
      } catch (e) {}
    }

    // 5. Fallback ke getActiveSession saat offline
    if (!currentUser) {
      try {
        const { user: offUser } = await getActiveSession()
        if (offUser) currentUser = offUser
      } catch (e) {}
    }

    if (!currentUser) {
      return navigate('/')
    }

    const { data: profile } = await supabase.from('profiles').select('*').eq('id', currentUser.id).maybeSingle()
    const userRole = profile?.role || localStorage.getItem(`panrita_role_${currentUser.id}`) || ''

    // Proteksi ketat: Halaman ini HANYA untuk Administrator
    if (userRole !== 'admin') {
      if (userRole === 'kepsek') return navigate('/kepsek')
      if (userRole === 'operator') return navigate('/operator')
      if (userRole === 'tendik' || userRole === 'nonoperator') return navigate('/nonoperator')
      return navigate('/guru')
    }

    const fullUser = { 
      ...currentUser, 
      ...(profile || {}), 
      role: userRole,
      tipe_perangkat: localStorage.getItem(`guru_tipe_perangkat_${currentUser.id}`) || 'android'
    }
    setAdmin(fullUser)
    const existingKey = await loadSavedGeminiKeyAsync(currentUser.id, fullUser, profile)
    setGeminiApiKey(existingKey)
    loadKepsekTodayAbsensi(currentUser.id)
  }

  const loadKepsekTodayAbsensi = async (userId) => {
    const today = getSecureLocalDateString()
    const att = await getTodayUserAttendance({ userId, today, supabase })
    if (att) {
      setKepsekTodayAbsensi(att)
      setKepsekHasCheckedIn(true)
      setKepsekTodayStatus(att.status || 'hadir')
    } else {
      setKepsekTodayAbsensi(null)
      setKepsekHasCheckedIn(false)
      setKepsekTodayStatus(null)
    }
  }

  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3 // metres
    const φ1 = (lat1 * Math.PI) / 180
    const φ2 = (lat2 * Math.PI) / 180
    const Δφ = ((lat2 - lat1) * Math.PI) / 180
    const Δλ = ((lon2 - lon1) * Math.PI) / 180
    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return Math.round(R * c) // distance in meters
  }

  const convertToWebP = (imageSrc, quality = 0.75, maxWidth = 1024) => {
    return new Promise((resolve) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        let width = img.width
        let height = img.height
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width)
          width = maxWidth
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        try {
          resolve(canvas.toDataURL('image/webp', quality))
        } catch {
          resolve(canvas.toDataURL('image/jpeg', quality))
        }
      }
      img.onerror = () => resolve(imageSrc)
      img.src = imageSrc
    })
  }

  const getStoredPhotoForToday = () => {
    if (tugasLuarFoto) return tugasLuarFoto
    const today = getSecureLocalDateString()
    return localStorage.getItem(`tugas_luar_foto_${today}_${admin?.id}`) || null
  }

  const handleTugasLuarSubmit = async (e) => {
    if (e) e.preventDefault()
    if (!tugasLuarCatatan.trim()) {
      setKepsekPopup({ show: true, title: "Catatan Wajib Diisi", message: "Mohon isi nama pelatihan atau rincian tugas luar.", type: "error" })
      return
    }

    setKepsekAbsenLoading(true)
    const today = getSecureLocalDateString()
    const [year, month, day] = today.split('-').map(Number)

    // Jam masuk otomatis 07.00, jam pulang otomatis 14.00 waktu lokal
    const jamMasukDate = new Date(year, month - 1, day, 7, 0, 0)
    const jamPulangDate = new Date(year, month - 1, day, 14, 0, 0)
    const waktuMasuk = jamMasukDate.toISOString()
    const waktuPulang = jamPulangDate.toISOString()

    // Ambil koordinat GPS perangkat saat ini jika tersedia (tanpa geofence constraint)
    let loc = 'Lokasi Tugas Luar'
    try {
      const pos = await getSecureLocation({ timeout: 7000, enableHighAccuracy: true })
      if (!pos.isMock) {
        loc = `${pos.latitude}, ${pos.longitude}`
      }
    } catch {}

    const finalCatatan = `[Tugas Luar/Pelatihan] ${tugasLuarCatatan.trim()}`

    let webpPhoto = tugasLuarFoto
    if (tugasLuarFoto) {
      try {
        webpPhoto = await convertToWebP(tugasLuarFoto, 0.75, 1024)
      } catch (err) {
        console.warn("Convert webp error:", err)
      }
    }

    if (webpPhoto && admin?.id) {
      try {
        localStorage.setItem(`tugas_luar_foto_${today}_${admin.id}`, webpPhoto)
      } catch (err) {
        console.warn("Storage quota exceeded for local preview photo:", err)
      }
    }

    let uploadedPhotoUrl = null
    if (webpPhoto) {
      try {
        const res = await fetch(webpPhoto)
        const blob = await res.blob()
        const fileName = `tugas_luar-${admin.id}-${Date.now()}.webp`
        const { error: upErr } = await supabase.storage.from('avatars').upload(fileName, blob, { contentType: 'image/webp' })
        if (!upErr) {
          const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(fileName)
          uploadedPhotoUrl = publicUrl
        }
      } catch (e) {
        console.warn("Upload storage tugas luar:", e)
      }
    }

    const keteranganLengkap = uploadedPhotoUrl 
      ? `${finalCatatan} | Foto: ${uploadedPhotoUrl}` 
      : (webpPhoto ? `${finalCatatan} [FOTO_WEBP:${webpPhoto}]` : finalCatatan)

    try {
      const res = await saveAttendanceRecord({
        userId: admin.id,
        jenis: 'tugas_luar',
        now: getSecureServerIsoString(),
        today,
        loc,
        waktuMasuk,
        waktuPulang,
        status: 'hadir',
        keterangan: keteranganLengkap,
        supabase,
        userProfile: admin
      })

      const data = res.data
      setKepsekHasCheckedIn(true)
      setKepsekTodayStatus('hadir')
      setKepsekTodayAbsensi(data)
      setShowTugasLuarModal(false)
      setTugasLuarCatatan('')
      setKepsekPopup({
        show: true,
        title: "Tugas Luar Berhasil!",
        message: "Presensi tugas luar tercatat: Hadir otomatis Jam 07.00 - 14.00.",
        type: "success"
      })
      await loadAbsensi()
    } catch (err) {
      setKepsekPopup({ show: true, title: "Gagal Menyimpan", message: err.message, type: "error" })
    } finally {
      setKepsekAbsenLoading(false)
    }
  }

  const handleKepsekAbsen = async (jenis) => {
    const platformCheck = verifyAttendancePlatform(admin, isIncognito)
    if (!platformCheck.allowed && (jenis === 'masuk' || jenis === 'pulang')) {
      const title = platformCheck.platform === 'incognito_blocked' 
        ? "Tab Samaran Terdeteksi" 
        : platformCheck.platform === 'cross_device_blocked' 
          ? "Akses Perangkat Ditolak" 
          : "Presensi Ditolak (Gunakan Aplikasi)"
      setKepsekPopup({
        show: true,
        title: title,
        message: platformCheck.message,
        type: "error"
      })
      return
    }

    setKepsekAbsenLoading(true)
    try {
      const pos = await getSecureLocation({ enableHighAccuracy: true, timeout: 10000 })
      if (pos.isMock) {
        setKepsekPopup({
          show: true,
          title: "Peringatan Fake GPS",
          message: "Aplikasi mendeteksi penggunaan Fake GPS. Matikan aplikasi Fake GPS untuk presensi.",
          type: "error"
        })
        setKepsekAbsenLoading(false)
        return
      }

      // Geofencing Validation (khusus absen masuk & pulang)
      if (geofenceEnabled && (jenis === 'masuk' || jenis === 'pulang')) {
        const distance = calculateDistance(
          pos.latitude,
          pos.longitude,
          schoolLat,
          schoolLng
        )

        const gpsAccuracy = pos.accuracy || 0
        const accuracyTolerance = (gpsAccuracy > 0 && gpsAccuracy <= 30) ? Math.round(gpsAccuracy / 2) : 0
        const effectiveDistance = Math.max(0, distance - accuracyTolerance)

        if (effectiveDistance > schoolRadius) {
          setKepsekPopup({
            show: true,
            title: "Di Luar Radius Sekolah",
            message: `Anda berada ${distance}m dari sekolah (maksimal ${schoolRadius}m). Mohon mendekat ke area sekolah.`,
            type: "error"
          })
          setKepsekAbsenLoading(false)
          return
        }
      }

      const loc = `${pos.latitude}, ${pos.longitude}`
      const today = getSecureLocalDateString()
      const now = getSecureServerIsoString()

      if (jenis === 'masuk') {
        const res = await saveAttendanceRecord({
          userId: admin.id,
          jenis: 'masuk',
          now,
          today,
          loc,
          status: 'hadir',
          supabase,
          userProfile: admin
        })
        const data = res.data
        setKepsekHasCheckedIn(true)
        setKepsekTodayStatus('hadir')
        setKepsekTodayAbsensi(data)
        recordActivityLog({
          userId: admin.id,
          email: admin.email,
          role: 'admin',
          fullName: admin.full_name || admin.email,
          action: 'Presensi Masuk',
          details: `Presensi Masuk Super Admin jam ${getSecureServerDate().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WITA`,
          status: 'hadir',
          supabase
        })
        setKepsekPopup({ show: true, title: "Absen Berhasil!", message: "Presensi masuk Anda telah tersimpan.", type: "success" })
      } else if (jenis === 'pulang') {
        const res = await saveAttendanceRecord({
          userId: admin.id,
          jenis: 'pulang',
          now,
          today,
          loc,
          status: 'hadir',
          supabase,
          userProfile: admin
        })
        const morningMasuk = kepsekTodayAbsensi?.waktu_masuk || res?.data?.waktu_masuk || now
        setKepsekTodayAbsensi(prev => ({ ...prev, ...(res.data || {}), waktu_masuk: morningMasuk, waktu_pulang: now, lokasi_pulang: loc }))
        recordActivityLog({
          userId: admin.id,
          email: admin.email,
          role: 'admin',
          fullName: admin.full_name || admin.email,
          action: 'Presensi Pulang',
          details: `Presensi Pulang (Clock Out) Super Admin jam ${getSecureServerDate().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WITA`,
          status: 'pulang',
          supabase
        })
        setKepsekPopup({ show: true, title: "Pulang Tercatat!", message: "Presensi kepulangan Anda telah tersimpan.", type: "success" })
      } else if (jenis === 'sakit' || jenis === 'izin') {
        const note = kepsekKeterangan.trim() || (jenis === 'sakit' ? 'Sakit' : 'Izin')
        const res = await saveAttendanceRecord({
          userId: admin.id,
          jenis,
          now,
          today,
          loc,
          status: jenis,
          keterangan: note,
          supabase,
          userProfile: admin
        })
        const data = res.data
        setKepsekHasCheckedIn(true)
        setKepsekTodayStatus(jenis)
        setKepsekTodayAbsensi(data)
        setKepsekIzinMode(null)
        setKepsekKeterangan('')
        recordActivityLog({
          userId: admin.id,
          email: admin.email,
          role: 'admin',
          fullName: admin.full_name || admin.email,
          action: jenis === 'sakit' ? 'Presensi Sakit' : 'Presensi Izin',
          details: cleanKeterangan(note) || jenis,
          status: jenis,
          supabase
        })
        setKepsekPopup({
          show: true,
          title: "Pengajuan Terkirim",
          message: `Status kehadiran Anda hari ini terdaftar ${jenis.toUpperCase()}.`,
          type: "success"
        })
      }
      await loadAbsensi()
    } catch (err) {
      setKepsekPopup({ show: true, title: "Gagal Menyimpan Presensi", message: err.message || "Pastikan GPS aktif dan izin diberikan.", type: "error" })
    } finally {
      setKepsekAbsenLoading(false)
    }
  }

  const fetchOverviewStats = async () => {
    const todayStr = getSecureLocalDateString()
    try {
      const todayRecords = await fetchAttendanceRecords({
        supabase,
        laporanTipe: 'harian',
        tanggal: todayStr,
        profiles: pegawaiData
      })
      let hadir = 0
      let tidakHadir = 0
      todayRecords.forEach(a => {
        if (a.status === 'hadir' || a.waktu_masuk) {
          hadir++
        } else {
          tidakHadir++
        }
      })
      setOverviewStats({ hadir, tidakHadir })
    } catch (e) {
      console.warn('Error fetching overview stats:', e)
    }
  }

  const loadPegawai = async () => {
    setLoadingData(true)
    loadKbmClasses()
    syncCloudSubjects(supabase)
    const cloudAssignments = await syncCloudTeacherAssignments(supabase)
    const [profRes, bindRes, deletedReg, overrideKepsek] = await Promise.all([
      supabase.from('profiles').select('*'),
      fetchDeviceBindings(supabase),
      fetchDeletedAccountsRegistry(supabase),
      getKepsekOverrideCredentials(supabase)
    ])
    if (profRes.data) {
      const activeProfiles = profRes.data.filter(p => !isAccountDeleted(p, deletedReg))
      let merged = activeProfiles.map(p => {
        const assign = cloudAssignments?.[p.id]
        return {
          ...p,
          penugasan_tipe: assign?.tipe || p.penugasan_tipe || p.role,
          jabatan: assign?.jabatan || p.jabatan,
          mata_pelajaran: assign?.mapel || p.mata_pelajaran || localStorage.getItem(`guru_mapel_${p.id}`) || '',
          tipe_perangkat: assign?.tipe_perangkat || localStorage.getItem(`guru_tipe_perangkat_${p.id}`) || p.tipe_perangkat || 'android'
        }
      })

      // 1. Pastikan akun Administrator selalu ada di daftar pegawai (di urutan teratas)
      if (admin && admin.id) {
        const hasAdmin = merged.some(p => p.id === admin.id || (p.email && p.email.toLowerCase() === admin.email?.toLowerCase()) || p.role === 'admin' || p.penugasan_tipe === 'admin')
        if (!hasAdmin) {
          merged.unshift({
            id: admin.id,
            full_name: admin.full_name || 'Administrator',
            email: admin.email || 'admin@sekolah.edu',
            nip: admin.nip || '-',
            role: 'admin',
            penugasan_tipe: 'admin',
            jabatan: admin.jabatan || 'Administrator',
            tipe_perangkat: admin.tipe_perangkat || 'android'
          })
        }
      }

      // 2. Akun Kepala Sekolah: Muncul HANYA jika akun kepala sekolah sudah ditentukan
      let existingKepsekIdx = merged.findIndex(p => p.role === 'kepsek' || p.penugasan_tipe === 'kepsek' || (p.jabatan || '').toLowerCase().includes('kepala sekolah'))
      if (existingKepsekIdx < 0 && overrideKepsek?.email) {
        existingKepsekIdx = merged.findIndex(p => p.email && p.email.toLowerCase().trim() === overrideKepsek.email.toLowerCase().trim())
      }
      const hasKepsekAccount = existingKepsekIdx >= 0 || (overrideKepsek && overrideKepsek.email && !isAccountDeleted(overrideKepsek.email, deletedReg))

      if (hasKepsekAccount) {
        let activeKop = null
        try { activeKop = getActiveKopData() } catch {}
        const bestNip = (
          (kepsekNip && kepsekNip.trim() && kepsekNip.trim() !== '-' && kepsekNip.trim() !== '.') ? kepsekNip.trim() :
          (activeKop?.kepsekNip && activeKop.kepsekNip.trim() && activeKop.kepsekNip.trim() !== '-' && activeKop.kepsekNip.trim() !== '.') ? activeKop.kepsekNip.trim() :
          (existingKepsekIdx >= 0 && merged[existingKepsekIdx]?.nip && merged[existingKepsekIdx].nip.trim() && merged[existingKepsekIdx].nip.trim() !== '-' && merged[existingKepsekIdx].nip.trim() !== '.') ? merged[existingKepsekIdx].nip.trim() :
          '19811208 200801 2 007'
        )
        const bestNama = (
          (kepsekNama && kepsekNama.trim() && kepsekNama.trim().toLowerCase() !== 'kepala sekolah') ? kepsekNama.trim() :
          (activeKop?.kepsekNama && activeKop.kepsekNama.trim() && activeKop.kepsekNama.trim().toLowerCase() !== 'kepala sekolah') ? activeKop.kepsekNama.trim() :
          (overrideKepsek?.fullName && overrideKepsek.fullName.trim() && overrideKepsek.fullName.trim().toLowerCase() !== 'kepala sekolah') ? overrideKepsek.fullName.trim() :
          (existingKepsekIdx >= 0 && merged[existingKepsekIdx]?.full_name && merged[existingKepsekIdx].full_name.trim().toLowerCase() !== 'kepala sekolah') ? merged[existingKepsekIdx].full_name.trim() :
          'KURNIATI, S.Pd., M.Pd.'
        )

        if (existingKepsekIdx >= 0) {
          if (overrideKepsek?.email) merged[existingKepsekIdx].email = overrideKepsek.email
          merged[existingKepsekIdx].full_name = bestNama
          merged[existingKepsekIdx].nip = bestNip
          merged[existingKepsekIdx].role = 'kepsek'
          merged[existingKepsekIdx].penugasan_tipe = 'kepsek'
          if (kepsekJabatan && kepsekJabatan.trim()) merged[existingKepsekIdx].jabatan = kepsekJabatan
          if (!isValidUUID(merged[existingKepsekIdx].id)) {
            merged[existingKepsekIdx].id = (overrideKepsek?.userId && isValidUUID(overrideKepsek.userId)) ? overrideKepsek.userId : generateUUID()
          }
        } else if (overrideKepsek && overrideKepsek.email) {
          let validKepsekId = (overrideKepsek.userId && isValidUUID(overrideKepsek.userId)) ? overrideKepsek.userId : null
          if (!validKepsekId) {
            const matchProf = profRes.data?.find(p => p.email && p.email.toLowerCase().trim() === overrideKepsek.email.toLowerCase().trim())
            if (matchProf?.id && isValidUUID(matchProf.id)) {
              validKepsekId = matchProf.id
            } else {
              validKepsekId = generateUUID()
            }
          }

          // Pastikan data profil tersimpan di Supabase agar tidak error invalid syntax uuid atau fk absensi
          supabase.from('profiles').upsert([{
            id: validKepsekId,
            email: overrideKepsek.email.toLowerCase().trim(),
            full_name: bestNama,
            role: 'kepsek',
            nip: bestNip,
            jabatan: kepsekJabatan || 'Kepala Sekolah'
          }], { onConflict: 'id' }).then(() => {}).catch(() => {})

          if (overrideKepsek.userId !== validKepsekId) {
            updateLeaderAccountCredentials({
              role: 'kepsek',
              email: overrideKepsek.email,
              fullName: bestNama,
              targetUserId: validKepsekId,
              supabase
            }).catch(() => {})
          }

          const adminIdx = merged.findIndex(p => p.role === 'admin' || p.penugasan_tipe === 'admin')
          const insertIdx = adminIdx >= 0 ? adminIdx + 1 : 0
          merged.splice(insertIdx, 0, {
            id: validKepsekId,
            full_name: bestNama,
            email: overrideKepsek.email,
            nip: bestNip,
            role: 'kepsek',
            penugasan_tipe: 'kepsek',
            jabatan: kepsekJabatan || 'Kepala Sekolah',
            tipe_perangkat: 'android'
          })
        }
      }

      setPegawaiData(merged)
    }
    if (bindRes) setDeviceBindings(bindRes)
    setLoadingData(false)
  }

  const [deletingTeacherId, setDeletingTeacherId] = useState(null)

  const handleDeleteTeacher = async (p) => {
    const isKepsek = p.role === 'kepsek' || p.penugasan_tipe === 'kepsek'
    const isAdmin = p.role === 'admin' || p.penugasan_tipe === 'admin'
    
    if (isKepsek || isAdmin) {
      alert('Administrator tidak memiliki akses untuk menghapus akun Kepala Sekolah atau Administrator. Penghapusan akun Administrator atau Kepala Sekolah hanya dapat dilakukan oleh Pengembang Sistem.')
      return
    }

    if (p.id === admin?.id) {
      alert('Anda tidak dapat menghapus akun Administrator Anda sendiri.')
      return
    }

    const teacherName = p.full_name || p.email || 'Guru'
    const confirmMessage = `PERINGATAN SISTEM:

Apakah Anda yakin ingin menghapus data guru "${teacherName}"?

Peringatan Penting: Tindakan ini bersifat permanen dan akan mempengaruhi data siswa dan presensi dll. yang terkait.

Apakah Anda yakin untuk melanjutkan penghapusan?`

    if (!window.confirm(confirmMessage)) {
      return
    }

    setDeletingTeacherId(p.id)
    // 1. Optimistic removal: hapus seketika dari state lokal agar langsung lenyap dari tampilan tanpa jeda
    setPegawaiData(prev => prev.filter(item => item.id !== p.id && item.email !== p.email))

    try {
      await deleteUserAccountSafely({
        userId: p.id,
        role: p.role || 'guru',
        email: p.email || '',
        fullName: p.full_name || '',
        deletedBy: admin?.full_name || admin?.email || 'Administrator',
        supabase
      })
      await cleanupDeletedTeacherClassLocks(supabase)
      alert(`Data guru "${teacherName}" berhasil dihapus dari sistem.`)
      await Promise.all([loadPegawai(), loadKbmClasses()])
    } catch (err) {
      console.error('Error saat menghapus data guru:', err)
      alert('Gagal menghapus data guru: ' + (err.message || 'Terjadi kesalahan sistem.'))
      await loadPegawai()
    } finally {
      setDeletingTeacherId(null)
    }
  }

  const loadAbsensi = async () => {
    setLoadingData(true)
    try {
      const records = await fetchAttendanceRecords({
        supabase,
        laporanTipe,
        tanggal: laporanTanggal,
        bulan: laporanBulan,
        tahun: laporanTahun,
        semester: laporanSemester,
        profiles: pegawaiData
      })
      setAbsensiData(records)
    } catch (err) {
      console.warn('Error loading attendance records in Admin:', err)
    } finally {
      setLoadingData(false)
    }
  }

  const loadPengumuman = async () => {
    setLoadingData(true)
    const { data, error } = await supabase
      .from('pengumuman')
      .select('*')
      .not('target_type', 'like', '__%')
      .not('target_type', 'like', 'SYSTEM_%')
      .order('created_at', { ascending: false })
      .limit(50)
    if (!error && data) {
      const filtered = data.filter(p => {
        const tt = (p.target_type || '').trim()
        if (tt.startsWith('__') || tt.startsWith('SYSTEM_')) return false
        if (typeof p.pesan === 'string') {
          const t = p.pesan.trim()
          if (t.startsWith('{') && (t.includes('"deviceId"') || t.includes('"DEV-') || t.includes('"boundAt"') || t.includes('"passwordHash"'))) {
            return false
          }
        }
        return true
      })
      if (filtered.length === 0) {
        filtered.push({
          id: 'welcome-gammara-app',
          created_at: new Date().toISOString(),
          pesan: `🌟 SELAMAT DATANG DI APLIKASI GAMMARAAPP 🌟\nSistem Manajemen Pendidikan, Presensi Cerdas & Administrasi Sekolah Digital Modern.\n\nFitur Unggulan GammaraApp:\n🎯 Presensi Digital Berbasis Geofencing GPS & Watermark Foto Anti-Kecurangan\n📚 Master KBM Terpadu (Presensi Siswa, Jurnal Mengajar, Modul Ajar AI & Penilaian)\n💬 Pusat Komunikasi Real-Time (Obrolan Staf, Disposisi & Lembar Instruksi Digital)\n📊 Rekapitulasi Presensi & Laporan Kedinasan Otomatis (Format Excel & PDF)\n🔔 Sistem Notifikasi Audio & Pesan Suara Seketika\n\nMari bersama mewujudkan tata kelola pendidikan yang modern, transparan, dan berintegritas tinggi bersama GammaraApp!`,
          target_type: 'all'
        })
      }
      setPengumumanData(filtered)
    }
    setLoadingData(false)
  }

  const hapusPengumuman = async (id) => {
    if (!window.confirm("Hapus pengumuman ini?")) return
    const target = pengumumanData.find(p => p.id === id)
    if (target?.target_type?.startsWith('__')) {
       alert("Item sistem tidak dapat dihapus.")
       return
    }
    const { error } = await supabase.from('pengumuman').delete().eq('id', id)
    if (!error) {
       setPengumumanData(pengumumanData.filter(p => p.id !== id))
    }
  }

  const tambahPengumuman = async (e) => {
    e.preventDefault()
    const pesan = e.target.pesan.value
    if (!pesan.trim()) return
    if (targetType === 'selected' && selectedPegawai.length === 0) {
       return alert("Pilih minimal satu pegawai untuk menerima notifikasi ini.")
    }
    
    const target_users = targetType === 'selected' ? selectedPegawai.join(',') : ''
    const { data, error } = await supabase.from('pengumuman').insert({ pesan, target_type: targetType, target_users }).select()
    
    if (!error && data) {
       setPengumumanData([data[0], ...pengumumanData])
       e.target.reset()
       setTargetType('all')
       setSelectedPegawai([])
       alert("Pengumuman berhasil dikirim!")
    } else {
       if (error?.code === '42P01' || error?.message?.includes('target_type')) {
          alert("Error: Struktur tabel 'pengumuman' belum diperbarui di Supabase. Silakan perbarui tabel (tambah kolom target_type dan target_users)!")
       } else {
          alert("Gagal mengirim pengumuman: " + error?.message)
       }
    }
  }

  const loadKbmClasses = async () => {
    try {
      await cleanupDeletedTeacherClassLocks(supabase)
      const data = await fetchClassesFromCloud(supabase)
      if (data && data.length > 0) {
        setKbmClasses(data)
        if (!kbmSelectedClassId || !data.some(c => c.id === kbmSelectedClassId)) {
          setKbmSelectedClassId(data[0].id)
        }
      }
    } catch (err) {
      console.error('Error loading KBM classes:', err)
    }
  }

  const loadKbmData = async () => {
    setKbmLoading(true)
    try {
      // 1. Ambil data SELURUH siswa via Cloud Persistence untuk total statistik KBM sekolah
      const allStudents = await fetchStudentsFromCloud(supabase, null)
      const allStdList = allStudents || []
      setTotalStudentsCount(allStdList.length)

      // Filter siswa untuk rekapitulasi kelas/guru yang dipilih
      let filteredStudents = allStdList
      if (kbmFilterMode === 'kelas' && kbmSelectedClassId) {
        filteredStudents = allStdList.filter(s => String(s.class_id) === String(kbmSelectedClassId))
      } else if (kbmFilterMode === 'guru' && kbmSelectedTeacherId) {
        const teacherClassIds = kbmClasses.filter(c => String(c.teacher_id) === String(kbmSelectedTeacherId)).map(c => String(c.id))
        filteredStudents = allStdList.filter(s => teacherClassIds.includes(String(s.class_id)))
      }
      setKbmStudents(filteredStudents)

      // 2. Ambil data presensi
      const [year, month] = (kbmMonth || new Date().toISOString().slice(0, 7)).split('-')
      const firstDay = `${year}-${month}-01`
      const lastDay = new Date(year, parseInt(month), 0).toLocaleDateString('en-CA')

      let attQuery = supabase.from('student_attendance').select('*').gte('tanggal', firstDay).lte('tanggal', lastDay)
      if (kbmFilterMode === 'kelas' && kbmSelectedClassId) {
        attQuery = attQuery.eq('class_id', kbmSelectedClassId)
      } else if (kbmFilterMode === 'guru' && kbmSelectedTeacherId) {
        attQuery = attQuery.eq('teacher_id', kbmSelectedTeacherId)
      }
      const { data: attData } = await attQuery
      setKbmAttendance(attData || [])

      // 3. Ambil data nilai
      // 3a. Total seluruh data nilai terinput dari semua guru & kelas:
      try {
        const { count: grCount, error: grCountErr } = await supabase.from('student_grades').select('*', { count: 'exact', head: true })
        if (!grCountErr && grCount !== null) {
          setTotalGradesCount(grCount)
        } else {
          const { data: allGrData } = await supabase.from('student_grades').select('id')
          setTotalGradesCount(allGrData ? allGrData.length : 0)
        }
      } catch (e) {
        console.warn('Gagal ambil total nilai:', e)
      }

      // 3b. Data nilai terfilter untuk rekapitulasi kelas terpilih:
      let grQuery = supabase.from('student_grades').select('*').eq('semester', kbmSemester).eq('tahun_ajaran', kbmYear)
      if (kbmFilterMode === 'kelas' && kbmSelectedClassId) {
        grQuery = grQuery.eq('class_id', kbmSelectedClassId)
      } else if (kbmFilterMode === 'guru' && kbmSelectedTeacherId) {
        grQuery = grQuery.eq('teacher_id', kbmSelectedTeacherId)
      }
      const { data: grData } = await grQuery
      setKbmGrades(grData || [])

      // 4. Ambil data jurnal
      // 4a. Total seluruh jurnal pembelajaran dari semua guru & kelas:
      try {
        const { count: jrnCount, error: jrnCountErr } = await supabase.from('learning_journals').select('*', { count: 'exact', head: true })
        if (!jrnCountErr && jrnCount !== null) {
          setTotalJournalsCount(jrnCount)
        } else {
          const { data: allJrnData } = await supabase.from('learning_journals').select('id')
          setTotalJournalsCount(allJrnData ? allJrnData.length : 0)
        }
      } catch (e) {
        console.warn('Gagal ambil total jurnal:', e)
      }

      // 4b. Data jurnal terfilter untuk rekapitulasi kelas terpilih:
      let jrnQuery = supabase.from('learning_journals').select('*, profiles(full_name, email), classes(name)').order('tanggal', { ascending: false }).limit(100)
      if (kbmFilterMode === 'kelas' && kbmSelectedClassId) {
        jrnQuery = jrnQuery.eq('class_id', kbmSelectedClassId)
      } else if (kbmFilterMode === 'guru' && kbmSelectedTeacherId) {
        jrnQuery = jrnQuery.eq('teacher_id', kbmSelectedTeacherId)
      }
      const { data: jrnData } = await jrnQuery
      setKbmJournals(jrnData || [])
    } catch (err) {
      console.error('Error loading KBM data:', err)
    } finally {
      setKbmLoading(false)
    }
  }

  const handleExportKbmAdmin = () => {
    const activeClass = kbmClasses.find(c => c.id === kbmSelectedClassId)
    const activeClassName = activeClass ? activeClass.name : 'Semua Kelas'
    const schoolInfoObj = {
      schoolName: namaSekolah,
      principalName: kepsekNama || '',
      teacherName: 'Administrator',
      principalNIP: kepsekNip || '-',
      teacherNIP: '-'
    }

    if (kbmReportType === 'kehadiran') {
      const rows = (kbmStudents || []).map((st, idx) => {
        let h = 0, s = 0, i = 0, a = 0
        ;(kbmAttendance || []).forEach(att => {
          if (att.student_id === st.id) {
            if (att.status === 'hadir') h++
            else if (att.status === 'sakit') s++
            else if (att.status === 'izin') i++
            else if (att.status === 'alpha') a++
          }
        })
        const total = h + s + i + a
        const pct = total > 0 ? ((h / total) * 100).toFixed(1) + '%' : '100%'
        return [idx + 1, st.nis || '-', st.name, st.gender || '-', h, s, i, a, pct]
      })

      exportAttendanceRecapExcel({
        title: 'REKAPITULASI PRESENSI SISWA',
        className: activeClassName,
        periodText: kbmMonth,
        schoolInfo: schoolInfoObj,
        dataGrid: {
          headers: ['No', 'NIS', 'Nama Siswa', 'L/P', 'Hadir (H)', 'Sakit (S)', 'Izin (I)', 'Alpha (A)', '% Kehadiran'],
          rows: rows,
          summary: [
            ['Total Siswa:', (kbmStudents || []).length, '', 'Bulan:', kbmMonth]
          ]
        }
      })
    } else if (kbmReportType === 'nilai') {
      const rows = (kbmStudents || []).map((st, idx) => {
        const stGr = (kbmGrades || []).filter(g => g.student_id === st.id)
        const avg = stGr.length > 0 ? (stGr.reduce((a, b) => a + Number(b.nilai), 0) / stGr.length).toFixed(1) : '-'
        const predikat = avg >= 90 ? 'A' : avg >= 75 ? 'B' : avg >= 60 ? 'C' : avg !== '-' ? 'D' : '-'
        return [idx + 1, st.nis || '-', st.name, st.gender || '-', avg, predikat]
      })

      exportGradesRecapExcel({
        title: 'REKAPITULASI NILAI SISWA',
        className: activeClassName,
        subjectName: 'Semua Mata Pelajaran',
        periodText: `Semester ${kbmSemester} ${kbmYear}`,
        schoolInfo: schoolInfoObj,
        dataGrid: {
          headers: ['No', 'NIS', 'Nama Siswa', 'L/P', 'Rata-rata Nilai', 'Predikat'],
          rows: rows
        }
      })
    } else if (kbmReportType === 'jurnal') {
      const rows = (kbmJournals || []).map((j, idx) => [
        idx + 1,
        j.tanggal,
        j.classes?.name || activeClassName,
        j.profiles?.full_name || 'Guru',
        j.mata_pelajaran,
        j.topik,
        j.kegiatan || '-',
        j.catatan || '-'
      ])

      exportJournalsRecapExcel({
        title: 'REKAPITULASI JURNAL PEMBELAJARAN (ADMIN)',
        className: activeClassName,
        periodText: `Tahun Ajaran ${kbmYear}`,
        schoolInfo: schoolInfoObj,
        dataGrid: {
          headers: ['No', 'Tanggal', 'Kelas', 'Guru Pengampu', 'Mata Pelajaran', 'Materi/Topik', 'Kegiatan KBM', 'Catatan/Hambatan'],
          rows: rows
        }
      })
    }
  }

  const location = useLocation()

  // Sinkronisasi ActiveTab dengan URL Path di Admin Dashboard
  useEffect(() => {
    const path = location.pathname.replace(/\/+$/, '')
    if (path === '/admin/pegawai') {
      setActiveTab('pegawai')
      loadPegawai()
    } else if (path === '/admin/kbm') {
      setActiveTab('kbm')
      loadKbmClasses()
      loadPegawai()
      loadKbmData()
    } else if (path === '/admin/laporan') {
      setActiveTab('laporan')
      loadPegawai()
      loadAbsensi()
    } else if (path === '/admin/pengumuman') {
      setActiveTab('pengumuman')
      loadPengumuman()
      loadPegawai()
    } else if (path === '/admin/persuratan') {
      setActiveTab('persuratan')
      loadPegawai()
    } else if (path === '/admin/komunikasi') {
      setActiveTab('komunikasi')
      loadPegawai()
    } else if (path === '/admin/pengaturan') {
      setActiveTab('pengaturan')
      fetchSettings()
      loadHariLibur()
    } else if (path === '/shift' || path === '/admin/shift') {
      setActiveTab('shift')
      loadPegawai()
    } else if (path === '/admin') {
      setActiveTab('overview')
      fetchOverviewStats()
    }
  }, [location.pathname])

  const handleMenuClick = (menu) => {
    setActiveTab(menu)
    if (menu === 'pegawai') {
       navigate('/admin/pegawai')
       loadPegawai()
    }
    if (menu === 'shift') {
       navigate('/shift')
       loadPegawai()
    }
    if (menu === 'persuratan') {
       navigate('/admin/persuratan')
       loadPegawai()
    }
    if (menu === 'komunikasi') {
       navigate('/admin/komunikasi')
       loadPegawai()
    }
    if (menu === 'kbm') {
       navigate('/admin/kbm')
       loadKbmClasses()
       loadPegawai()
       loadKbmData()
    }
    if (menu === 'laporan') {
       navigate('/admin/laporan')
       loadPegawai()
       loadAbsensi()
    }
    if (menu === 'overview') {
       navigate('/admin')
       fetchOverviewStats()
    }
    if (menu === 'pengumuman') {
       navigate('/admin/pengumuman')
       loadPengumuman()
       loadPegawai()
    }
    if (menu === 'pengaturan') {
       navigate('/admin/pengaturan')
       fetchSettings()
       loadHariLibur()
    }
  }

  const compressImage = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > 600) { height = Math.round((height *= 600 / width)); width = 600; }
          } else {
            if (height > 600) { width = Math.round((width *= 600 / height)); height = 600; }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob((blob) => {
            resolve(new File([blob], "logo_" + Date.now() + ".webp", { type: 'image/webp' }));
          }, 'image/webp', 0.8);
        };
      };
    });
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    setUploadingLogo(true)
    try {
      const compressedFile = await compressImage(file)
      const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.webp`
      const { error: uploadError } = await supabase.storage.from('avatars').upload(fileName, compressedFile)
      if (uploadError) throw uploadError
      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(fileName)
      await saveSchoolSettings({ logo_sekolah: publicUrl }, supabase)
      setLogoSekolah(publicUrl)
      alert("Logo berhasil diperbarui!")
    } catch (err) {
      alert("Gagal upload logo: " + err.message)
    } finally {
      setUploadingLogo(false)
    }
  }

  const handleOpenExportModal = () => {
     if (absensiData.length === 0) return alert("Tidak ada data untuk diekspor.");
     let columns = [];
     let rows = [];
     let monthName = '';
     let redColumns = [];

     if (laporanTipe === 'bulanan') {
       columns = ['No', 'Nama'];
       const [yearStr, monthStr] = laporanBulan.split('-');
       const yearNum = parseInt(yearStr);
       const monthNum = parseInt(monthStr) - 1;
       const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
       monthName = `${monthNames[monthNum]} ${yearNum}`;
       
       const daysInMonth = new Date(yearNum, monthNum + 1, 0).getDate();
       
       for(let i=1; i<=daysInMonth; i++) {
          columns.push(i.toString());
          const dateObj = new Date(yearNum, monthNum, i);
          const dayOfWeek = dateObj.getDay();
          let isRed = false;
          if (hariKerja === 5 && (dayOfWeek === 0 || dayOfWeek === 6)) isRed = true;
          if (hariKerja === 6 && dayOfWeek === 0) isRed = true;
          
          const dateStr = dateObj.toLocaleDateString('en-CA');
          if (hariLiburData.some(h => h.tanggal === dateStr)) isRed = true;
          
          if (isRed) redColumns.push(i.toString());
       }

       const userMap = {}
       const sortedPegawai = sortPegawaiHierarchical(pegawaiData)
       sortedPegawai.forEach(p => {
          const isKepsek = (p.role || '').toLowerCase() === 'kepsek' || 
                           (p.penugasan_tipe || '').toLowerCase() === 'kepsek' || 
                           (p.jabatan || '').toLowerCase().includes('kepala sekolah');
          let userNip = p.nip && String(p.nip).trim() && String(p.nip).trim() !== '.' && String(p.nip).trim() !== '-' 
            ? String(p.nip).trim() 
            : (isKepsek ? actualKepsekNip : '-');
          let userNama = isKepsek && (!p.full_name || p.full_name.trim().toLowerCase() === 'kepala sekolah')
            ? actualKepsekNama
            : (p.full_name || p.email);
          userMap[p.id] = { nama: userNama, nip: userNip, absensi: {} };
       })
       absensiData.forEach(a => {
          if(!userMap[a.user_id]) return;
          const tgl = new Date(a.tanggal).getDate();
          const tl = isTugasLuar(a);
          const isLate = isAttendanceLate(a, shiftSystem);

          const inTime = tl ? '07.00' : (a.waktu_masuk ? new Date(a.waktu_masuk).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-');
          const outTime = tl ? '14.00' : (a.waktu_pulang ? new Date(a.waktu_pulang).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-');

          userMap[a.user_id].absensi[tgl] = {
             status: tl ? 'hadir' : (isLate ? 'terlambat' : (a.status || 'hadir')),
             in: inTime,
             out: outTime
          };
       })

       rows = Object.values(userMap).map((user, index) => {
          const row = { No: index + 1, Nama: `${user.nama}\nNIP: ${user.nip}` };
          for(let i=1; i<=daysInMonth; i++) {
             row[i] = user.absensi[i] || null;
          }
          return row;
       });
     } else {
       columns = ['No', 'Nama', 'Tanggal', 'Jam Masuk', 'Jam Pulang', 'Status'];
       const sortedPegawaiList = sortPegawaiHierarchical(pegawaiData);
       const pegawaiTierMap = new Map();
       sortedPegawaiList.forEach((p, idx) => pegawaiTierMap.set(p.id, idx));

       const nonBulananRows = [...getFilteredAndSortedData()].sort((a, b) => {
         const tierA = pegawaiTierMap.has(a.user_id) ? pegawaiTierMap.get(a.user_id) : 999;
         const tierB = pegawaiTierMap.has(b.user_id) ? pegawaiTierMap.get(b.user_id) : 999;
         if (tierA !== tierB) return tierA - tierB;
         return new Date(b.tanggal) - new Date(a.tanggal);
       });

       rows = nonBulananRows.map((a, index) => {
         const tl = isTugasLuar(a);
         const isLate = isAttendanceLate(a, shiftSystem);
         const isKepsek = (a.profiles?.role || '').toLowerCase() === 'kepsek' || 
                          (a.profiles?.penugasan_tipe || '').toLowerCase() === 'kepsek' || 
                          (a.profiles?.jabatan || '').toLowerCase().includes('kepala sekolah');
         let userNip = a.profiles?.nip && String(a.profiles.nip).trim() && String(a.profiles.nip).trim() !== '.' && String(a.profiles.nip).trim() !== '-'
           ? String(a.profiles.nip).trim()
           : (isKepsek ? actualKepsekNip : '-');
         let userNama = isKepsek && (!a.profiles?.full_name || a.profiles.full_name.trim().toLowerCase() === 'kepala sekolah')
           ? actualKepsekNama
           : (a.profiles?.full_name || a.profiles?.email?.split('@')[0] || 'Unknown');
         return {
           No: index + 1,
           Nama: `${userNama}\nNIP: ${userNip}`,
           Tanggal: new Date(a.tanggal).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }),
           'Jam Masuk': tl ? '07.00' : (a.waktu_masuk ? new Date(a.waktu_masuk).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'),
           'Jam Pulang': tl ? '14.00' : (a.waktu_pulang ? new Date(a.waktu_pulang).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'),
           Status: tl ? 'HADIR' : (isLate ? 'TERLAMBAT' : (a.status?.toUpperCase() || 'HADIR'))
         };
       });
     }

     setExportPreviewData({ 
        columns, 
        rows,
        monthName: laporanTipe === 'bulanan' ? monthName : '',
        redColumns: laporanTipe === 'bulanan' ? redColumns : []
     });
     setShowExportModal(true);
  }

  const exportToExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Laporan Presensi');

    worksheet.mergeCells(1, 1, 1, exportPreviewData.columns.length);
    worksheet.getCell(1, 1).value = 'DAFTAR HADIR';
    worksheet.getCell(1, 1).font = { bold: true, size: 12 };
    worksheet.getCell(1, 1).alignment = { horizontal: 'center' };

    worksheet.mergeCells(2, 1, 2, exportPreviewData.columns.length);
    worksheet.getCell(2, 1).value = 'GURU DAN TENAGA KEPENDIDIKAN';
    worksheet.getCell(2, 1).font = { bold: true, size: 12 };
    worksheet.getCell(2, 1).alignment = { horizontal: 'center' };

    worksheet.mergeCells(3, 1, 3, exportPreviewData.columns.length);
    worksheet.getCell(3, 1).value = namaSekolah.toUpperCase();
    worksheet.getCell(3, 1).font = { bold: true, size: 12 };
    worksheet.getCell(3, 1).alignment = { horizontal: 'center' };
    
    if (laporanTipe === 'bulanan') {
       worksheet.mergeCells(4, 1, 4, exportPreviewData.columns.length);
       worksheet.getCell(4, 1).value = `Bulan : ${exportPreviewData.monthName}`;
       worksheet.getCell(4, 1).font = { bold: true, size: 11 };
       worksheet.getCell(4, 1).alignment = { horizontal: 'left' };
    }

    const headerRow = worksheet.addRow(exportPreviewData.columns);
    headerRow.eachCell((cell, colNumber) => {
      const colName = exportPreviewData.columns[colNumber - 1];
      let bgColor = exportPreviewData.redColumns?.includes(colName) ? 'FFDC2626' : 'FF4F46E5';
      
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: exportFontSize };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
    });

    worksheet.getColumn(1).width = 5;
    // Auto shrink Nama column a bit based on exportFontSize
    worksheet.getColumn(2).width = Math.max(15, 30 * (exportFontSize / 10));
    
    if (laporanTipe === 'bulanan') {
      for(let i=3; i<=exportPreviewData.columns.length; i++) worksheet.getColumn(i).width = rekapTampilJam ? 12 : 5;
    } else {
      for(let i=3; i<=6; i++) worksheet.getColumn(i).width = 18;
    }

    exportPreviewData.rows.forEach(row => {
      const rowData = [];
      exportPreviewData.columns.forEach(col => {
         if (laporanTipe === 'bulanan' && col !== 'No' && col !== 'Nama') {
            const cellData = row[col];
            if (!cellData) rowData.push('-');
            else if (cellData.status === 'hadir' || cellData.status === 'terlambat') rowData.push(rekapTampilJam ? `✓\nIn: ${cellData.in}\nOut: ${cellData.out}` : '✓');
            else rowData.push(cellData.status.toUpperCase());
         } else {
            rowData.push(row[col]);
         }
      });
      
      const addedRow = worksheet.addRow(rowData);
      addedRow.eachCell((cell, colNumber) => {
         const colName = exportPreviewData.columns[colNumber - 1];
         let isRedColumn = exportPreviewData.redColumns?.includes(colName);
         
         cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
         cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
         
         if (isRedColumn) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
         }
         
         let cellFont = { size: exportFontSize };
         
         if (laporanTipe === 'bulanan' && colNumber > 2) {
            const cellData = row[colName];
            if (cellData && cellData !== '-') {
               if (cellData.status === 'hadir') {
                  cellFont.color = { argb: 'FF2563EB' };
               } else if (cellData.status === 'terlambat') {
                  cellFont.color = { argb: 'FFDC2626' };
                  cellFont.bold = true;
               } else if (cellData.status === 'izin') {
                  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBBF24' } };
                  cellFont.bold = true;
                  cellFont.color = { argb: 'FFFFFFFF' };
               } else if (cellData.status === 'sakit') {
                  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEF4444' } };
                  cellFont.bold = true;
                  cellFont.color = { argb: 'FFFFFFFF' };
               }
            }
         }
         cell.font = cellFont;
      });
    });

    // Lembar Tanda Tangan Resmi Otomatis (Akun Kepala Sekolah)
    const signStartRow = worksheet.rowCount + 2;
    const signCol = Math.max(1, exportPreviewData.columns.length - 4);
    worksheet.getCell(signStartRow, signCol).value = 'Mengetahui,';
    worksheet.getCell(signStartRow, signCol).font = { size: 9 };
    worksheet.getCell(signStartRow + 1, signCol).value = 'Kepala Sekolah';
    worksheet.getCell(signStartRow + 1, signCol).font = { bold: true, size: 9 };
    worksheet.getCell(signStartRow + 4, signCol).value = actualKepsekNama;
    worksheet.getCell(signStartRow + 4, signCol).font = { bold: true, underline: true, size: 9 };
    worksheet.getCell(signStartRow + 5, signCol).value = `NIP. ${actualKepsekNip}`;
    worksheet.getCell(signStartRow + 5, signCol).font = { size: 9 };

    worksheet.pageSetup.orientation = laporanTipe === 'bulanan' ? 'landscape' : 'portrait';
    worksheet.pageSetup.fitToPage = true;
    worksheet.pageSetup.fitToWidth = 1;
    worksheet.pageSetup.fitToHeight = 0;

    const buffer = await workbook.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), `Laporan_Kehadiran_${laporanTipe}.xlsx`);
  }

  const exportToPDF = () => {
    const doc = new jsPDF({ orientation: laporanTipe === 'bulanan' ? 'landscape' : 'portrait', format: 'legal' });
    const docWidth = doc.internal.pageSize.getWidth();
    
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("DAFTAR HADIR", docWidth / 2, 15, { align: 'center' });
    doc.text("GURU DAN TENAGA KEPENDIDIKAN", docWidth / 2, 22, { align: 'center' });
    doc.text(namaSekolah.toUpperCase(), docWidth / 2, 29, { align: 'center' });

    if (laporanTipe === 'bulanan') {
      doc.setFontSize(12);
      doc.text(`Bulan : ${exportPreviewData.monthName}`, 14, 40);
    }
    
    const startY = laporanTipe === 'bulanan' ? 45 : 35;
    
    const drawTable = (columns, rows, startYPos) => {
       const head = [columns];
       const body = rows.map(r => columns.map(c => {
          let content = r[c] || '-';
          if (laporanTipe === 'bulanan' && c !== 'No' && c !== 'Nama' && content !== '-') {
             if (content.status === 'hadir' || content.status === 'terlambat') content = rekapTampilJam ? `✓\nIn: ${content.in}\nOut: ${content.out}` : '✓';
             else if (content.status === 'izin') content = 'IZIN';
             else if (content.status === 'sakit') content = 'SAKIT';
          }
          return content;
       }));

       autoTable(doc, {
         startY: startYPos,
         head: head,
         body: body,
         theme: 'grid',
         styles: { 
            fontSize: exportFontSize,
            cellPadding: (laporanTipe === 'bulanan' && rekapTampilJam) ? 0.5 : 1,
            halign: 'center',
            valign: 'middle',
            minCellHeight: 8
         },
         columnStyles: laporanTipe === 'bulanan' ? {
            0: { cellWidth: 8, halign: 'center' },
            1: { cellWidth: 42, halign: 'left' }
         } : {
            0: { cellWidth: 8, halign: 'center' },
            1: { cellWidth: 45, halign: 'left' }
         },
         headStyles: {
            fillColor: [79, 70, 229]
         },
         didParseCell: function (data) {
            if (laporanTipe === 'bulanan' && data.section === 'head') {
               const colName = columns[data.column.index];
               if (exportPreviewData.redColumns.includes(colName)) data.cell.styles.fillColor = [220, 38, 38];
            }
            if (laporanTipe === 'bulanan' && data.section === 'body') {
               const colName = columns[data.column.index];
               const cellData = rows[data.row.index][colName];
               
               if (exportPreviewData.redColumns.includes(colName)) {
                  data.cell.styles.fillColor = [254, 226, 226];
               }
               
               if (colName !== 'No' && colName !== 'Nama' && cellData && cellData !== '-') {
                  if (cellData.status === 'hadir') {
                     data.cell.styles.textColor = [37, 99, 235];
                  } else if (cellData.status === 'terlambat') {
                     data.cell.styles.textColor = [220, 38, 38];
                     data.cell.styles.fontStyle = 'bold';
                  } else if (cellData.status === 'izin') {
                     data.cell.styles.fillColor = [251, 191, 36];
                     data.cell.styles.textColor = [255, 255, 255];
                     data.cell.styles.fontStyle = 'bold';
                  } else if (cellData.status === 'sakit') {
                     data.cell.styles.fillColor = [239, 68, 68];
                     data.cell.styles.textColor = [255, 255, 255];
                     data.cell.styles.fontStyle = 'bold';
                  }
               }
            }
         }
       });
    };

    drawTable(exportPreviewData.columns, exportPreviewData.rows, startY);

    // Lembar Tanda Tangan Resmi Otomatis (Akun Kepala Sekolah)
    const finalY = doc.lastAutoTable?.finalY || (doc.internal.pageSize.getHeight() - 40);
    const pageHeight = doc.internal.pageSize.getHeight();
    let signY = finalY + 10;
    if (signY + 28 > pageHeight) {
      doc.addPage();
      signY = 20;
    }
    const signX = docWidth - 75;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text('Mengetahui,', signX, signY);
    doc.text('Kepala Sekolah', signX, signY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(actualKepsekNama, signX, signY + 22);
    doc.setFont('helvetica', 'normal');
    doc.text(`NIP. ${actualKepsekNip}`, signX, signY + 27);

    doc.save(`Laporan_Kehadiran_${laporanTipe}.pdf`);
  }

  const exportToWord = () => {
    let tableHTML = document.getElementById('export-preview-container').outerHTML;
    tableHTML = tableHTML.replace(/\n/g, '<br>');
    const header = `<html xmlns:o='urn:schemas-microsoft-com:office:office' 
      xmlns:w='urn:schemas-microsoft-com:office:word' 
      xmlns='http://www.w3.org/TR/REC-html40'>
      <head>
        <meta charset='utf-8'>
        <title>Laporan Absensi</title>
        <style>
          @page WordSection1 { size: 841.95pt 595.35pt; mso-page-orientation: landscape; margin: 36.0pt; }
          div.WordSection1 { page: WordSection1; }
          table { width: 100%; border-collapse: collapse; font-size: ${exportFontSize}pt; }
          td, th { border: 1px solid #000; padding: 2px; text-align: center; vertical-align: middle; }
        </style>
      </head>
      <body>
        <div class="WordSection1">`;
    const footer = "</div></body></html>";
    const sourceHTML = header + tableHTML + footer;
    
    const blob = new Blob(['\ufeff', sourceHTML], { type: 'application/msword' });
    saveAs(blob, `Laporan_Kehadiran_${laporanTipe}.doc`);
  }

  const getFilteredAndSortedData = () => {
    let result = absensiData.filter(a => {
      const name = (a.profiles?.full_name || a.profiles?.email || '').toLowerCase()
      return name.includes(searchTerm.toLowerCase())
    })
    result.sort((a, b) => {
      if (sortOrder === 'newest') return new Date(b.waktu_masuk) - new Date(a.waktu_masuk)
      if (sortOrder === 'oldest') return new Date(a.waktu_masuk) - new Date(b.waktu_masuk)
      const nameA = (a.profiles?.full_name || a.profiles?.email || '').toLowerCase()
      const nameB = (b.profiles?.full_name || b.profiles?.email || '').toLowerCase()
      if (sortOrder === 'name-asc') return nameA.localeCompare(nameB)
      if (sortOrder === 'name-desc') return nameB.localeCompare(nameA)
      return 0
    })
    return result
  }

  const roleCounts = useMemo(() => {
    let kepsek = 0, admin = 0, guru = 0, tendik = 0;
    (pegawaiData || []).forEach(p => {
      const isKepsek = p.role === 'kepsek' || p.penugasan_tipe === 'kepsek' || (p.jabatan || '').toLowerCase().includes('kepala sekolah');
      const isAdmin = p.role === 'admin' || p.penugasan_tipe === 'admin';
      const guruTipe = localStorage.getItem(`guru_tipe_${p.id}`) || p.penugasan_tipe || p.role;
      const isTendik = !isKepsek && !isAdmin && (guruTipe === 'tendik' || p.role === 'tendik' || p.penugasan_tipe === 'tendik' || ['Operator Dapodik', 'Operator Sekolah', 'Pustakawan', 'Bujang', 'Satpam'].includes(p.jabatan));
      if (isKepsek) kepsek++;
      else if (isAdmin) admin++;
      else if (isTendik) tendik++;
      else guru++;
    });
    return { all: (pegawaiData || []).length, kepsek, admin, guru, tendik };
  }, [pegawaiData]);

  const getFilteredPegawai = () => {
    let result = (pegawaiData || []).filter(p => {
      const isKepsek = p.role === 'kepsek' || p.penugasan_tipe === 'kepsek' || (p.jabatan || '').toLowerCase().includes('kepala sekolah');
      const isAdmin = p.role === 'admin' || p.penugasan_tipe === 'admin';
      const guruTipe = localStorage.getItem(`guru_tipe_${p.id}`) || p.penugasan_tipe || p.role;
      const isTendik = !isKepsek && !isAdmin && (guruTipe === 'tendik' || p.role === 'tendik' || p.penugasan_tipe === 'tendik' || ['Operator Dapodik', 'Operator Sekolah', 'Pustakawan', 'Bujang', 'Satpam'].includes(p.jabatan));
      const isGuru = !isKepsek && !isAdmin && !isTendik;

      if (pegawaiRoleFilter === 'kepsek' && !isKepsek) return false;
      if (pegawaiRoleFilter === 'admin' && !isAdmin) return false;
      if (pegawaiRoleFilter === 'guru' && !isGuru) return false;
      if (pegawaiRoleFilter === 'tendik' && !isTendik) return false;

      const q = pegawaiSearch.toLowerCase().trim();
      if (!q) return true;
      const name = (p.full_name || p.email || '').toLowerCase();
      const nip = (p.nip || '').toLowerCase();
      const jabatan = (p.jabatan || '').toLowerCase();
      const mapel = (p.mata_pelajaran || localStorage.getItem(`guru_mapel_${p.id}`) || '').toLowerCase();
      return name.includes(q) || nip.includes(q) || jabatan.includes(q) || mapel.includes(q);
    });

    result.sort((a, b) => {
      const isKepsekA = a.role === 'kepsek' || a.penugasan_tipe === 'kepsek' || (a.jabatan || '').toLowerCase().includes('kepala sekolah');
      const isKepsekB = b.role === 'kepsek' || b.penugasan_tipe === 'kepsek' || (b.jabatan || '').toLowerCase().includes('kepala sekolah');
      const isAdminA = a.role === 'admin' || a.penugasan_tipe === 'admin';
      const isAdminB = b.role === 'admin' || b.penugasan_tipe === 'admin';
      const guruTipeA = localStorage.getItem(`guru_tipe_${a.id}`) || a.penugasan_tipe || a.role;
      const guruTipeB = localStorage.getItem(`guru_tipe_${b.id}`) || b.penugasan_tipe || b.role;
      const isTendikA = !isKepsekA && !isAdminA && (guruTipeA === 'tendik' || a.role === 'tendik' || a.penugasan_tipe === 'tendik' || ['Operator Dapodik', 'Operator Sekolah', 'Pustakawan', 'Bujang', 'Satpam'].includes(a.jabatan));
      const isTendikB = !isKepsekB && !isAdminB && (guruTipeB === 'tendik' || b.role === 'tendik' || b.penugasan_tipe === 'tendik' || ['Operator Dapodik', 'Operator Sekolah', 'Pustakawan', 'Bujang', 'Satpam'].includes(b.jabatan));

      const getRoleWeight = (isK, isA, isT) => {
        if (isK) return 1;
        if (isA) return 2;
        if (!isK && !isA && !isT) return 3;
        return 4;
      };

      const nameA = (a.full_name || a.email || '').toLowerCase();
      const nameB = (b.full_name || b.email || '').toLowerCase();

      if (pegawaiSort === 'role-priority') {
        const weightA = getRoleWeight(isKepsekA, isAdminA, isTendikA);
        const weightB = getRoleWeight(isKepsekB, isAdminB, isTendikB);
        if (weightA !== weightB) return weightA - weightB;
        return nameA.localeCompare(nameB);
      }

      if (pegawaiSort === 'name-asc') {
        return nameA.localeCompare(nameB);
      }
      if (pegawaiSort === 'name-desc') {
        return nameB.localeCompare(nameA);
      }
      if (pegawaiSort === 'nip-asc') {
        const nipA = (a.nip || '').replace(/\D/g, '') || '9999999999';
        const nipB = (b.nip || '').replace(/\D/g, '') || '9999999999';
        return nipA.localeCompare(nipB);
      }
      if (pegawaiSort === 'newest') {
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      }

      const weightA = getRoleWeight(isKepsekA, isAdminA, isTendikA);
      const weightB = getRoleWeight(isKepsekB, isAdminB, isTendikB);
      if (weightA !== weightB) return weightA - weightB;
      return nameA.localeCompare(nameB);
    });

    return result;
  };

  const filteredAbsensi = getFilteredAndSortedData()
  const filteredPegawai = getFilteredPegawai()

  return (
    <div className="admin-desktop-layout">
      {/* 💻 Desktop Fixed Sidebar Navigation */}
      <aside className={`admin-sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflowY: 'auto' }} className="no-scrollbar">
          {/* Logo & Info Sekolah */}
          <div style={{ padding: '1rem 1.15rem 0.85rem 1.15rem', borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.6rem', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: logoSekolah ? 'transparent' : 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', overflow: 'hidden', flexShrink: 0, border: '1px solid var(--border)' }}>
                {logoSekolah ? <img src={logoSekolah} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <img src="/panrita_logo.webp" alt="GammaraApp" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{namaSekolah}</h4>
                <span style={{ fontSize: '0.7rem', color: '#10B981', display: 'flex', alignItems: 'center', gap: '5px', marginTop: '2px', fontWeight: '500' }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10B981', display: 'inline-block' }}></span> Portal Admin Web
                </span>
              </div>
            </div>
            {/* GammaraApp Brand Tagline */}
            <div style={{ background: 'var(--surface)', padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <div className="gammara-logo" style={{ fontSize: '14px' }}>
                <span className="gammara">Gammara</span><span className="app">App</span>
              </div>
              <div className="logo-description" style={{ fontSize: '9.5px', marginTop: '1px' }}>
                Sistem Manajemen Sekolah Terpadu
              </div>
            </div>
          </div>

          {/* Menu Items Vertikal */}
          <nav className="admin-sidebar-nav">
            <button className={`admin-nav-item ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => { handleMenuClick('overview'); setIsSidebarOpen(false); }}>
              <Activity size={18} />
              <span>Ringkasan (Overview)</span>
            </button>
            <button className={`admin-nav-item ${activeTab === 'pegawai' ? 'active' : ''}`} onClick={() => { handleMenuClick('pegawai'); setIsSidebarOpen(false); }}>
              <Users size={18} />
              <span>Data Guru dan Tendik</span>
            </button>
            
            <button className={`admin-nav-item ${activeTab === 'shift' ? 'active' : ''}`} onClick={() => { handleMenuClick('shift'); setIsSidebarOpen(false); }}>
              <Clock size={18} />
              <span>Jadwal Shift & Rotasi</span>
            </button>
            
            <button className={`admin-nav-item ${activeTab === 'kbm' ? 'active' : ''}`} onClick={() => { handleMenuClick('kbm'); setIsSidebarOpen(false); }}>
              <BookOpen size={18} />
              <span>Sistem Pembelajaran (KBM)</span>
            </button>
            <button className={`admin-nav-item ${activeTab === 'laporan' ? 'active' : ''}`} onClick={() => { handleMenuClick('laporan'); setIsSidebarOpen(false); }}>
              <FileSpreadsheet size={18} />
              <span>Rekap Presensi & Ekspor</span>
            </button>
            <button className={`admin-nav-item ${activeTab === 'persuratan' ? 'active' : ''}`} onClick={() => { handleMenuClick('persuratan'); setIsSidebarOpen(false); }}>
              <FileText size={18} />
              <span>Administrasi Persuratan</span>
            </button>
            <button className={`admin-nav-item ${activeTab === 'komunikasi' ? 'active' : ''}`} onClick={() => { handleMenuClick('komunikasi'); setIsSidebarOpen(false); }}>
              <MessageSquare size={18} />
              <span>Pusat Komunikasi</span>
            </button>
            <button className={`admin-nav-item ${activeTab === 'pengumuman' ? 'active' : ''}`} onClick={() => { handleMenuClick('pengumuman'); setIsSidebarOpen(false); }}>
              <Bell size={18} />
              <span>Pengumuman Sekolah</span>
            </button>
            <button className={`admin-nav-item ${activeTab === 'pengaturan' ? 'active' : ''}`} onClick={() => { handleMenuClick('pengaturan'); setIsSidebarOpen(false); }}>
              <Settings size={18} />
              <span>Pengaturan & Geofencing</span>
            </button>
            {isOverrideEnabled && (
              <button className="admin-nav-item" onClick={() => { setShowOverrideModal(true); setIsSidebarOpen(false); }}>
                <Clock size={18} color="#EF4444" />
                <span style={{ color: '#EF4444', fontWeight: 'bold' }}>Presensi Khusus</span>
              </button>
            )}
          </nav>
        </div>

        {/* Footer Sidebar (Akun Admin) - Di Web tampil sampai tombol keluar, di APK tombol keluar tetap disembunyikan */}
        <div style={{ padding: '0.85rem 1rem', borderTop: '1px solid var(--border)', flexShrink: 0, background: 'var(--surface)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem', background: 'var(--surface-hover, rgba(0,0,0,0.02))', borderRadius: '12px', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
              <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: 'var(--primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <UserCircle size={20} color="var(--primary)" />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{admin?.email?.split('@')[0] || 'Administrator'}</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Admin Aktif</div>
              </div>
            </div>
            {!isNative && (
              <button onClick={async () => { await clearActiveSession(); supabase.auth.signOut().then(() => navigate('/')); }} title="Keluar Akun (Web)" style={{ background: '#FEE2E2', border: 'none', color: '#EF4444', borderRadius: '8px', padding: '0.45rem', cursor: 'pointer', display: 'flex', alignItems: 'center', flexShrink: 0, marginLeft: '6px' }}>
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Backdrop saat sidebar drawer mobile aktif */}
      {isSidebarOpen && (
        <div onClick={() => setIsSidebarOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 45 }} />
      )}

      {/* 🖥️ Main Desktop Content */}
      <div className="admin-main" style={{ paddingBottom: !isDesktop ? '90px' : '2rem' }}>
        {/* Header ID Card khusus Mobile (APK & Mobile Browser) */}
        {!isDesktop && (
          <div className="card-gradient no-print" style={{ padding: '1.15rem 1.25rem 0.85rem 1.25rem', borderRadius: '0 0 20px 20px', marginBottom: '1rem', position: 'sticky', top: 0, zIndex: 50 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.5rem', background: 'rgba(255,255,255,0.18)', padding: '0.2rem 0.65rem', borderRadius: '9999px', backdropFilter: 'blur(8px)' }}>
              <img src={logoSekolah || "/panrita_logo.webp"} alt="Logo" style={{ width: '16px', height: '16px', objectFit: 'contain' }} />
              <span style={{ fontSize: '0.72rem', fontWeight: '800', color: 'white', letterSpacing: '-0.02em' }}>{logoSekolah ? namaSekolah : 'GammaraApp'}</span>
            </div>
            <div className="flex justify-between items-center mb-2.5">
              <div className="flex items-center gap-3">
                {admin?.foto_profil ? (
                  <img src={admin.foto_profil} alt="Profil" style={{ width: '42px', height: '42px', borderRadius: '50%', objectFit: 'cover', border: '2px solid rgba(255,255,255,0.5)', background: 'white', flexShrink: 0 }} />
                ) : (
                  <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <UserCircle size={28} color="var(--primary)" />
                  </div>
                )}
                <div>
                  <p style={{ color: 'rgba(255,255,255,0.82)', fontSize: '0.75rem', marginBottom: '0px', lineHeight: 1.2 }}>{getGreeting()},</p>
                  <h2 style={{ fontSize: '1.05rem', margin: '2px 0 0 0', fontWeight: '700', letterSpacing: '0.3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '170px', lineHeight: 1.2 }}>
                    {admin?.full_name || (admin?.role === 'kepsek' ? 'Kepala Sekolah' : 'Administrator')}
                  </h2>
                  <span style={{ fontSize: '0.65rem', background: 'rgba(255,255,255,0.2)', padding: '1px 6px', borderRadius: '6px', fontWeight: 'bold', textTransform: 'uppercase', color: '#E0E7FF' }}>
                    {admin?.role === 'kepsek' ? 'Kepala Sekolah' : 'Administrator'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleTheme}
                  title={darkMode ? "Mode Terang" : "Mode Gelap"}
                  style={{
                    background: 'rgba(255,255,255,0.15)',
                    border: 'none',
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'white',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  {darkMode ? <Sun size={17} color="#FBBF24" /> : <Moon size={17} color="#E0E7FF" />}
                </button>
                <button
                  onClick={() => setActiveTab('komunikasi')}
                  title="Pusat Komunikasi"
                  style={{
                    background: activeTab === 'komunikasi' ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.15)',
                    border: 'none',
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'white',
                    cursor: 'pointer',
                    position: 'relative'
                  }}
                >
                  <MessageSquare size={17} />
                </button>
                <button
                  onClick={() => setActiveTab('pengumuman')}
                  title="Pengumuman"
                  style={{
                    background: activeTab === 'pengumuman' ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.15)',
                    border: 'none',
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'white',
                    cursor: 'pointer',
                    position: 'relative'
                  }}
                >
                  <Bell size={17} />
                </button>
                {isOverrideEnabled && (
                  <button
                    onClick={() => setShowOverrideModal(true)}
                    title="Presensi Khusus / Darurat"
                    style={{
                      background: 'rgba(239,68,68,0.25)',
                      border: '1px solid rgba(239,68,68,0.4)',
                      width: '34px',
                      height: '34px',
                      borderRadius: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#FCA5A5',
                      cursor: 'pointer'
                    }}
                  >
                    <Clock size={17} />
                  </button>
                )}
                <button
                  onClick={() => setIsSidebarOpen(true)}
                  title="Menu Navigasi"
                  style={{
                    background: 'rgba(255,255,255,0.15)',
                    border: 'none',
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'white',
                    cursor: 'pointer'
                  }}
                >
                  <Menu size={18} />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between" style={{ background: 'rgba(255,255,255,0.15)', padding: '0.45rem 0.85rem', borderRadius: '12px', backdropFilter: 'blur(10px)' }}>
              <div className="flex items-center gap-2">
                <Clock size={16} />
                <span style={{ fontSize: '0.85rem', fontWeight: '600', letterSpacing: '0.5px' }}>
                  {currentTime.toLocaleTimeString('id-ID')}
                </span>
              </div>
              <span style={{ fontSize: '0.75rem', fontWeight: '500', opacity: 0.9 }}>
                {currentTime.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>
            </div>
          </div>
        )}

        {/* Peringatan Akses Lintas Perangkat (Android di iPhone / iPhone di Android) */}
        {!crossDeviceStatus.allowed && (
          <div style={{ margin: '1rem', padding: '1rem 1.25rem', background: '#FEF2F2', border: '1.5px solid #FECACA', borderRadius: '16px', display: 'flex', alignItems: 'center', gap: '1rem', color: '#991B1B' }}>
            <AlertCircle size={28} color="#DC2626" style={{ flexShrink: 0 }} />
            <div>
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>Peringatan Akses Perangkat</h4>
              <p style={{ margin: '3px 0 0 0', fontSize: '0.82rem', lineHeight: 1.4 }}>{crossDeviceStatus.message}</p>
            </div>
          </div>
        )}

        {/* Topbar Header Desktop (Hanya muncul jika Desktop) */}
        {isDesktop && (
          <header className="admin-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="mobile-toggle-btn" style={{ background: 'transparent', border: '1px solid var(--border)', padding: '0.45rem', borderRadius: '8px', cursor: 'pointer', display: 'none' }}>
                <Menu size={20} />
              </button>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem' }}>
                  {activeTab === 'overview' && 'Ringkasan Kehadiran & Aktivitas'}
                  {activeTab === 'absensi' && 'Presensi Mandiri Administrator'}
                  {activeTab === 'riwayat' && 'Riwayat Kehadiran Administrator'}
                  {activeTab === 'pegawai' && 'Data Guru dan Tendik'}
                  {activeTab === 'shift' && 'Sistem Manajemen Shift & Rotasi Pegawai'}
                  {activeTab === 'kbm' && 'Sistem Pembelajaran Terpadu (KBM, Nilai, Jurnal & Rekap)'}
                  {activeTab === 'laporan' && 'Laporan & Rekapitulasi Presensi'}
                  {activeTab === 'persuratan' && 'Administrasi & Pembuatan Persuratan Resmi'}
                  {activeTab === 'komunikasi' && 'Pusat Komunikasi & Ruang Kolaborasi Sekolah'}
                  {activeTab === 'pengumuman' && 'Pusat Pengumuman & Notifikasi'}
                  {activeTab === 'pengaturan' && 'Pengaturan Sekolah & Validasi GPS (Geofencing)'}
                </h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Sistem Presensi Guru & Tenaga Kependidikan {namaSekolah} • GammaraApp
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              {admin?.isDeveloperPreview && (
                <button
                  onClick={() => navigate('/pengembang')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: '#071C35',
                    color: '#00B4D8',
                    border: '1.5px solid #00B4D8',
                    padding: '0.45rem 0.85rem',
                    borderRadius: '12px',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    boxShadow: '0 0 10px rgba(0, 180, 216, 0.3)'
                  }}
                >
                  <span>⚙️ Mode Super Admin (Kembali)</span>
                </button>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'var(--surface)', border: '1px solid var(--border)', padding: '0.45rem 0.85rem', borderRadius: '12px', fontSize: '0.85rem' }}>
                <Clock size={16} color="var(--primary)" />
                <span style={{ fontWeight: '600' }}>{currentTime.toLocaleTimeString('id-ID')}</span>
                <span style={{ color: 'var(--text-muted)' }}>•</span>
                <span style={{ color: 'var(--text-muted)' }}>{currentTime.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
              </div>

              <button
                onClick={toggleTheme}
                title={darkMode ? "Beralih ke Mode Terang" : "Beralih ke Mode Gelap"}
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                {darkMode ? <Sun size={20} color="#FBBF24" /> : <Moon size={20} color="#4F46E5" />}
              </button>
            </div>
          </header>
        )}

        {/* Content Canvas */}
        <main className="admin-content">
          {/* Tab Presensi Mandiri Administrator */}
          {activeTab === 'absensi' && (() => {
            const platformCheck = verifyAttendancePlatform(admin, isIncognito)

            return (
              <div className="fade-in text-center" style={{ maxWidth: '480px', margin: '0 auto', padding: '1rem 0' }}>
                {!isHoliday && !platformCheck.allowed && (
                  platformCheck.platform === 'incognito_blocked' ? (
                    <div style={{ margin: '1rem auto', background: '#FFFBEB', border: '1.5px solid #FDE68A', borderRadius: '16px', padding: '1.25rem', color: '#92400E', textAlign: 'center' }}>
                      <AlertTriangle size={36} color="#D97706" style={{ margin: '0 auto 0.5rem auto' }} />
                      <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Mode Tab Samaran Terdeteksi</h4>
                      <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.82rem', lineHeight: 1.4 }}>{platformCheck.message}</p>
                    </div>
                  ) : platformCheck.platform === 'cross_device_blocked' ? (
                    <div style={{ margin: '1rem auto', background: '#FEF2F2', border: '1.5px solid #FECACA', borderRadius: '16px', padding: '1.25rem', color: '#991B1B', textAlign: 'center' }}>
                      <AlertCircle size={36} color="#DC2626" style={{ margin: '0 auto 0.5rem auto' }} />
                      <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Akses Perangkat Ditolak</h4>
                      <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.82rem', lineHeight: 1.4 }}>{platformCheck.message}</p>
                    </div>
                  ) : (
                    <PresensiOnlyApkNotice />
                  )
                )}

                {!isHoliday && platformCheck.allowed && (
                  <p className="text-muted" style={{ fontSize: '0.9rem', marginBottom: '1rem' }}>Sentuh tombol di bawah untuk absensi</p>
                )}

                {isHoliday ? (
                  <div className="card" style={{ padding: '2rem', background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1D4ED8', marginTop: '1rem' }}>
                    <Calendar size={48} style={{ margin: '0 auto 1rem auto' }} />
                    <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>Hari Libur</h3>
                    <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: '500' }}>{holidayReason}</p>
                    <p style={{ margin: '0.75rem 0 0 0', fontSize: '0.85rem' }}>Anda tidak perlu melakukan presensi hari ini. Selamat beristirahat!</p>
                  </div>
                ) : !kepsekHasCheckedIn ? (
                  platformCheck.allowed ? (
                    <>
                      <button className="btn-clock" onClick={() => handleKepsekAbsen('masuk')} disabled={kepsekAbsenLoading} style={{ marginBottom: '1.5rem' }}>
                        <Fingerprint size={48} strokeWidth={1.5} />
                        <span>Clock In</span>
                      </button>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.25fr', gap: '0.65rem', justifyContent: 'center', marginTop: '1rem', maxWidth: '380px', margin: '1rem auto 0 auto' }}>
                        <button onClick={() => { setKepsekIzinMode('sakit'); setShowTugasLuarModal(false); }} className="btn" style={{ background: '#FEF2F2', color: '#DC2626', border: '1px solid #FCA5A5', padding: '0.75rem 0.5rem', fontWeight: '600', fontSize: '0.85rem' }}>Sakit</button>
                        <button onClick={() => { setKepsekIzinMode('izin'); setShowTugasLuarModal(false); }} className="btn" style={{ background: '#FFFBEB', color: '#D97706', border: '1px solid #FCD34D', padding: '0.75rem 0.5rem', fontWeight: '600', fontSize: '0.85rem' }}>Izin</button>
                        <button onClick={() => { setShowTugasLuarModal(true); setKepsekIzinMode(null); }} className="btn" style={{ background: '#EFF6FF', color: '#2563EB', border: '1px solid #93C5FD', padding: '0.75rem 0.5rem', fontWeight: '600', fontSize: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
                          <Briefcase size={15} /> Tugas Luar
                        </button>
                      </div>
                    </>
                  ) : null
                ) : (kepsekTodayStatus === 'sakit' || kepsekTodayStatus === 'izin') ? (
                  <div className="card" style={{ padding: '2rem', background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#DC2626' }}>
                    <CheckCircle2 size={48} style={{ margin: '0 auto 1rem auto' }} />
                    <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>Anda Terdaftar {kepsekTodayStatus.toUpperCase()}</h3>
                    <p style={{ margin: 0, fontSize: '0.9rem' }}>Semoga lekas membaik dan hari Anda menyenangkan. Anda tidak perlu Clock Out hari ini.</p>
                  </div>
                ) : kepsekTodayAbsensi?.waktu_pulang ? (
                  <div className="card" style={{ padding: '1.5rem', background: '#F0FDF4', border: '1px solid #BBF7D0', color: '#166534', textAlign: 'center' }}>
                    <CheckCircle2 size={44} style={{ margin: '0 auto 0.75rem auto', color: '#16A34A' }} />
                    <h3 style={{ fontSize: '1.2rem', marginBottom: '0.35rem', fontWeight: 'bold' }}>
                      {kepsekTodayAbsensi.keterangan?.includes('Tugas Luar') ? 'Presensi Tugas Luar Selesai' : 'Presensi Hari Ini Selesai'}
                    </h3>
                    <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: '#15803D' }}>
                      Anda terdaftar <strong>HADIR</strong> untuk hari ini.
                    </p>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '1.5rem', background: 'white', padding: '0.75rem 1rem', borderRadius: '14px', border: '1px solid #DCFCE7', marginBottom: '1rem', maxWidth: '320px', margin: '0 auto 1rem auto' }}>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: '#6B7280', fontWeight: 'bold' }}>JAM MASUK</div>
                        <div style={{ fontWeight: '800', fontSize: '1.05rem', color: '#059669' }}>
                          {kepsekTodayAbsensi.waktu_masuk ? new Date(kepsekTodayAbsensi.waktu_masuk).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '07.00'}
                        </div>
                      </div>
                      <div style={{ borderLeft: '1px solid #E5E7EB' }}></div>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: '#6B7280', fontWeight: 'bold' }}>JAM PULANG</div>
                        <div style={{ fontWeight: '800', fontSize: '1.05rem', color: '#D97706' }}>
                          {kepsekTodayAbsensi.waktu_pulang ? new Date(kepsekTodayAbsensi.waktu_pulang).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '14.00'}
                        </div>
                      </div>
                    </div>
                    {kepsekTodayAbsensi.keterangan && (
                      <div style={{ textAlign: 'left', background: 'white', padding: '0.75rem 1rem', borderRadius: '12px', border: '1px solid #DCFCE7', fontSize: '0.85rem', color: '#374151', margin: '0 auto 1rem auto', maxWidth: '380px' }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: 'bold', color: '#4B5563', marginBottom: '0.2rem' }}>Catatan Tugas / Keterangan:</div>
                        <div>{kepsekTodayAbsensi.keterangan}</div>
                      </div>
                    )}
                    {getStoredPhotoForToday() && (
                      <div style={{ marginTop: '0.5rem' }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: '600', color: '#4B5563', marginBottom: '0.4rem' }}>Dokumentasi Timemark Tugas Luar:</div>
                        <img src={getStoredPhotoForToday()} alt="Bukti Tugas Luar" style={{ maxHeight: '180px', width: 'auto', maxWidth: '100%', borderRadius: '12px', objectFit: 'contain', boxShadow: '0 4px 10px rgba(0,0,0,0.08)', margin: '0 auto', display: 'block' }} />
                      </div>
                    )}
                  </div>
                ) : platformCheck.allowed ? (
                  <button className="btn-clock out" onClick={() => handleKepsekAbsen('pulang')} disabled={kepsekAbsenLoading}>
                    <Fingerprint size={48} strokeWidth={1.5} />
                    <span>Clock Out</span>
                  </button>
                ) : null}

                {kepsekIzinMode && (
                  <div className="card" style={{ marginTop: '2rem', textAlign: 'left' }}>
                    <h4 style={{ marginBottom: '1rem', fontSize: '1rem' }}>Form {kepsekIzinMode === 'sakit' ? 'Sakit' : 'Izin'}</h4>
                    <textarea className="input" rows="3" placeholder="Masukkan keterangan..." value={kepsekKeterangan} onChange={e => setKepsekKeterangan(e.target.value)} style={{ marginBottom: '1rem' }} />
                    <div className="flex gap-2">
                      <button onClick={() => setKepsekIzinMode(null)} className="btn" style={{ background: '#E2E8F0', flex: 1 }}>Batal</button>
                      <button onClick={() => handleKepsekAbsen(kepsekIzinMode)} disabled={kepsekAbsenLoading} className="btn btn-primary" style={{ flex: 1 }}>Kirim</button>
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          {/* Modal Form Tugas Luar */}
          {showTugasLuarModal && (
            <div
              style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'rgba(0,0,0,0.65)',
                backdropFilter: 'blur(4px)',
                zIndex: 9999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem'
              }}
            >
              <div
                className="card"
                style={{
                  width: '100%',
                  maxWidth: '460px',
                  maxHeight: '90vh',
                  overflowY: 'auto',
                  background: 'white',
                  borderRadius: '20px',
                  padding: '1.5rem',
                  textAlign: 'left',
                  boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid #F1F5F9', paddingBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ background: '#EFF6FF', color: '#2563EB', padding: '0.45rem', borderRadius: '10px' }}>
                      <Briefcase size={20} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 'bold', color: '#1E293B' }}>Presensi Tugas Luar</h4>
                      <span style={{ fontSize: '0.75rem', color: '#64748B' }}>Masuk: 07.00 • Pulang: 14.00 (Otomatis Hadir)</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTugasLuarModal(false)}
                    style={{ background: '#F1F5F9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748B' }}
                  >
                    <X size={18} />
                  </button>
                </div>

                <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: '12px', padding: '0.75rem 1rem', marginBottom: '1rem', fontSize: '0.8rem', color: '#1E40AF', lineHeight: '1.4' }}>
                  💡 <strong>Ketentuan:</strong> Form khusus administrator bertugas di luar/kedinasan. Setelah dikirim, Anda langsung tercatat <strong>HADIR</strong> lengkap masuk (07:00) dan pulang (14:00) tanpa batas radius sekolah.
                </div>

                {/* Foto Timemark */}
                <div style={{ marginBottom: '1rem' }}>
                  <label className="input-label" style={{ fontWeight: '600', fontSize: '0.85rem', marginBottom: '0.5rem', display: 'block', color: '#334155' }}>
                    📸 Foto Dokumentasi Timemark / Surat Tugas:
                  </label>

                  {tugasLuarFoto ? (
                    <div style={{ position: 'relative', borderRadius: '12px', overflow: 'hidden', border: '1px solid #CBD5E1', background: '#F8FAFC', textAlign: 'center' }}>
                      <img
                        src={tugasLuarFoto}
                        alt="Dokumentasi Tugas Luar"
                        style={{ maxHeight: '200px', width: 'auto', maxWidth: '100%', objectFit: 'contain', margin: '0 auto', display: 'block' }}
                      />
                      <button
                        type="button"
                        onClick={() => setTugasLuarFoto(null)}
                        style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(239, 68, 68, 0.9)', color: 'white', border: 'none', borderRadius: '50%', width: '28px', height: '28px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        title="Hapus / Ambil Ulang"
                      >
                        <X size={16} />
                      </button>
                      <div style={{ padding: '0.45rem', fontSize: '0.75rem', color: '#059669', background: '#ECFDF5', fontWeight: 'bold' }}>
                        ✓ Foto Timemark Berhasil Terlampir
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '0.5rem' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setShowTugasLuarModal(false)
                          setCameraModeForTugasLuar(true)
                          setShowCameraModal(true)
                        }}
                        className="btn"
                        style={{
                          background: 'linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)',
                          color: 'white',
                          fontSize: '0.8rem',
                          padding: '0.75rem 0.5rem',
                          borderRadius: '12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem',
                          fontWeight: '600',
                          border: 'none',
                          cursor: 'pointer'
                        }}
                      >
                        <Camera size={16} /> Kamera GTag
                      </button>

                      <label
                        htmlFor="upload-tugas-luar-file-admin"
                        className="btn"
                        style={{
                          background: '#F1F5F9',
                          color: '#334155',
                          fontSize: '0.8rem',
                          padding: '0.75rem 0.5rem',
                          borderRadius: '12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem',
                          fontWeight: '600',
                          cursor: 'pointer',
                          border: '1px solid #E2E8F0',
                          textAlign: 'center'
                        }}
                      >
                        <Upload size={16} /> Pilih Galeri
                      </label>
                      <input
                        type="file"
                        id="upload-tugas-luar-file-admin"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (file) {
                            try {
                              const reader = new FileReader()
                              reader.onload = async (ev) => {
                                const webp = await convertToWebP(ev.target.result, 0.75, 1024)
                                setTugasLuarFoto(webp)
                              }
                              reader.readAsDataURL(file)
                            } catch (err) {
                              console.error(err)
                            }
                          }
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Catatan / Keterangan */}
                <div style={{ marginBottom: '1.25rem' }}>
                  <label className="input-label" style={{ fontWeight: '600', fontSize: '0.85rem', marginBottom: '0.4rem', display: 'block', color: '#334155' }}>
                    Catatan / Rincian Pelatihan & Tugas: <span style={{ color: '#EF4444' }}>*</span>
                  </label>
                  <textarea
                    className="input"
                    rows="3"
                    placeholder="Contoh: Rapat Koordinasi MKKS di Balai Penjaminan Mutu Pendidikan..."
                    value={tugasLuarCatatan}
                    onChange={(e) => setTugasLuarCatatan(e.target.value)}
                    style={{ width: '100%', borderRadius: '12px', border: '1px solid #CBD5E1', padding: '0.75rem', fontSize: '0.85rem' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '0.75rem' }}>
                  <button
                    type="button"
                    onClick={() => setShowTugasLuarModal(false)}
                    className="btn"
                    style={{ flex: 1, background: '#F1F5F9', color: '#64748B', border: 'none', padding: '0.75rem', borderRadius: '12px', fontWeight: '600', cursor: 'pointer' }}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleTugasLuarSubmit}
                    className="btn btn-primary"
                    style={{
                      background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
                      color: 'white',
                      flex: 1.5,
                      padding: '0.75rem',
                      borderRadius: '12px',
                      fontWeight: '700',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      border: 'none',
                      cursor: 'pointer'
                    }}
                    disabled={kepsekAbsenLoading}
                  >
                    {kepsekAbsenLoading ? (
                      <>
                        <RefreshCw size={16} className="spin" /> Memproses...
                      </>
                    ) : (
                      <>
                        <Check size={18} /> Kirim Presensi
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'overview' && (
            <div className="fade-in">
              {/* Kartu Presensi Mandiri Khusus Kepala Sekolah / Admin (Muncul di Desktop) */}
              {(admin?.role === 'kepsek' || admin?.role === 'admin') && isDesktop && (
                <div className="card mb-6" style={{ background: 'linear-gradient(135deg, #1E1B4B 0%, #312E81 100%)', color: 'white', border: 'none', borderRadius: '22px', padding: '1.5rem', boxShadow: '0 10px 25px -5px rgba(49, 46, 129, 0.3)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                      <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <ShieldCheck size={28} color="#A5B4FC" />
                      </div>
                      <div>
                        <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', color: '#C7D2FE', fontWeight: 'bold' }}>Presensi Mandiri Administrator</span>
                        <h3 style={{ margin: '2px 0 0 0', fontSize: '1.15rem', color: 'white' }}>{admin?.full_name || 'Administrator'}</h3>
                        <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#E0E7FF' }}>
                          Status Hari Ini: {kepsekTodayAbsensi ? `Tercatat Hadir (Masuk: ${kepsekTodayAbsensi.waktu_masuk ? new Date(kepsekTodayAbsensi.waktu_masuk).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'})` : 'Belum Melakukan Presensi'}
                        </p>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      {(() => {
                        const platformCheck = verifyAttendancePlatform(admin, isIncognito)
                        if (!platformCheck.allowed) {
                          if (platformCheck.platform === 'incognito_blocked') {
                            return (
                              <div style={{ background: 'rgba(245, 158, 11, 0.2)', border: '1px solid #F59E0B', borderRadius: '12px', padding: '0.65rem 1rem', color: '#FEF3C7', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
                                <AlertTriangle size={18} color="#FBBF24" />
                                <span>Tab Samaran: Tidak bisa presensi</span>
                              </div>
                            )
                          }
                          if (platformCheck.platform === 'cross_device_blocked') {
                            return (
                              <div style={{ background: 'rgba(239, 68, 68, 0.2)', border: '1px solid #EF4444', borderRadius: '12px', padding: '0.65rem 1rem', color: '#FEE2E2', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
                                <AlertCircle size={18} color="#F87171" />
                                <span>Akses Perangkat Ditolak</span>
                              </div>
                            )
                          }
                          return <PresensiOnlyApkNotice style={{ margin: 0, padding: '0.85rem 1.25rem', width: '100%', maxWidth: '340px' }} />
                        }

                        return (
                          <>
                            {!kepsekHasCheckedIn ? (
                              <button
                                onClick={() => handleKepsekAbsen('masuk')}
                                disabled={kepsekAbsenLoading}
                                className="btn"
                                style={{ background: '#10B981', color: 'white', border: 'none', padding: '0.75rem 1.25rem', borderRadius: '12px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', boxShadow: '0 4px 12px rgba(16, 185, 129, 0.4)' }}
                              >
                                <Fingerprint size={18} />
                                <span>Clock In Saya</span>
                              </button>
                            ) : !kepsekTodayAbsensi?.waktu_pulang ? (
                              <button
                                onClick={() => handleKepsekAbsen('pulang')}
                                disabled={kepsekAbsenLoading}
                                className="btn"
                                style={{ background: '#F59E0B', color: 'white', border: 'none', padding: '0.75rem 1.25rem', borderRadius: '12px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', boxShadow: '0 4px 12px rgba(245, 158, 11, 0.4)' }}
                              >
                                <Fingerprint size={18} />
                                <span>Clock Out Saya</span>
                              </button>
                            ) : (
                              <div style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#34D399', border: '1px solid rgba(16, 185, 129, 0.4)', padding: '0.6rem 1rem', borderRadius: '12px', fontSize: '0.85rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <CheckCircle2 size={18} />
                              <span>Presensi Hari Ini Lengkap</span>
                            </div>
                          )}

                          <button
                            onClick={() => setShowCameraModal(true)}
                            title="Kamera Timemark"
                            style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.25)', color: 'white', padding: '0.75rem', borderRadius: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          >
                            <Camera size={18} />
                          </button>
                        </>
                      )
                    })()}
                  </div>
                  </div>
                </div>
              )}

              {/* Real-time Dashboard Metrics (Lega 4 Kolom di Monitor Laptop) */}
              <h3 style={{ marginBottom: '1rem', fontSize: '1.15rem' }}>Kehadiran Guru Hari Ini</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem', marginBottom: '2rem' }}>
                 <div className="card text-center" style={{ padding: '1.5rem 1rem', borderRadius: '20px', border: 'none', background: 'var(--surface)', boxShadow: '0 4px 15px rgba(16, 185, 129, 0.12)' }}>
                    <Activity size={28} color="#10B981" style={{ margin: '0 auto 0.5rem auto' }} />
                    <h2 style={{ fontSize: '1.8rem', color: '#10B981', margin: '0 0 0.25rem 0' }}>{overviewStats.hadir}</h2>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, fontWeight: '600' }}>HADIR HARI INI</p>
                 </div>
                 <div className="card text-center" style={{ padding: '1.5rem 1rem', borderRadius: '20px', border: 'none', background: 'var(--surface)', boxShadow: '0 4px 15px rgba(239, 68, 68, 0.12)' }}>
                    <XCircle size={28} color="#EF4444" style={{ margin: '0 auto 0.5rem auto' }} />
                    <h2 style={{ fontSize: '1.8rem', color: '#EF4444', margin: '0 0 0.25rem 0' }}>{overviewStats.tidakHadir}</h2>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, fontWeight: '600' }}>IZIN / SAKIT</p>
                 </div>
                 <div className="card text-center" style={{ padding: '1.5rem 1rem', borderRadius: '20px', border: 'none', background: 'var(--surface)', boxShadow: '0 4px 15px rgba(79, 70, 229, 0.12)' }}>
                    <Users size={28} color="#4F46E5" style={{ margin: '0 auto 0.5rem auto' }} />
                    <h2 style={{ fontSize: '1.8rem', color: '#4F46E5', margin: '0 0 0.25rem 0' }}>{pegawaiData.length}</h2>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, fontWeight: '600' }}>TOTAL PEGAWAI</p>
                 </div>
                 <div className="card text-center" style={{ padding: '1.5rem 1rem', borderRadius: '20px', border: 'none', background: 'var(--surface)', boxShadow: '0 4px 15px rgba(245, 158, 11, 0.12)' }}>
                    <MapPin size={28} color={geofenceEnabled ? "#10B981" : "#F59E0B"} style={{ margin: '0 auto 0.5rem auto' }} />
                    <h2 style={{ fontSize: '1.3rem', color: geofenceEnabled ? "#10B981" : "#F59E0B", margin: '0.25rem 0' }}>{geofenceEnabled ? `${schoolRadius} Meter` : 'Non-Aktif'}</h2>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, fontWeight: '600' }}>GEOFENCING GPS</p>
                 </div>
              </div>

              <h3 style={{ marginBottom: '1rem', fontSize: '1.15rem' }}>Menu Akses Cepat</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
                <div onClick={() => handleMenuClick('pegawai')} className="card" style={{ cursor: 'pointer', border: 'none', padding: '1.75rem 1rem', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)', transition: 'transform 0.2s', position: 'relative' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'linear-gradient(135deg, #4F46E5 0%, #818CF8 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                    <Users size={32} color="white" />
                  </div>
                  <h3 style={{ fontSize: '1rem', margin: 0, fontWeight: '700' }}>Data Guru dan Tendik</h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.25rem 0 0 0', textAlign: 'center' }}>Kelola penugasan, akun & data pegawai</p>
                </div>
                <div onClick={() => handleMenuClick('laporan')} className="card" style={{ cursor: 'pointer', border: 'none', padding: '1.75rem 1rem', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)', transition: 'transform 0.2s' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'linear-gradient(135deg, #10B981 0%, #34D399 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                    <FileSpreadsheet size={32} color="white" />
                  </div>
                  <h3 style={{ fontSize: '1rem', margin: 0, fontWeight: '600' }}>Laporan & Rekap</h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.25rem 0 0 0' }}>Unduh berkas Excel, PDF, Word</p>
                </div>
                <div onClick={() => handleMenuClick('persuratan')} className="card" style={{ cursor: 'pointer', border: 'none', padding: '1.75rem 1rem', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)', transition: 'transform 0.2s' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'linear-gradient(135deg, #6366F1 0%, #818CF8 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                    <FileText size={32} color="white" />
                  </div>
                  <h3 style={{ fontSize: '1rem', margin: 0, fontWeight: '600' }}>Administrasi Persuratan</h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.25rem 0 0 0' }}>Surat Tugas, SPPD, Pindah & Rekomendasi</p>
                </div>
                <div onClick={() => handleMenuClick('pengumuman')} className="card" style={{ cursor: 'pointer', border: 'none', padding: '1.75rem 1rem', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)', transition: 'transform 0.2s' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'linear-gradient(135deg, #EC4899 0%, #F472B6 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                    <Bell size={32} color="white" />
                  </div>
                  <h3 style={{ fontSize: '1rem', margin: 0, fontWeight: '600' }}>Pengumuman Sekolah</h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.25rem 0 0 0' }}>Kirim broadcast pesan ke guru</p>
                </div>
                <div onClick={() => handleMenuClick('kbm')} className="card" style={{ cursor: 'pointer', border: 'none', padding: '1.75rem 1rem', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)', transition: 'transform 0.2s' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'linear-gradient(135deg, #0284C7 0%, #38BDF8 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                    <BookOpen size={32} color="white" />
                  </div>
                  <h3 style={{ fontSize: '1rem', margin: 0, fontWeight: '600' }}>Sistem Pembelajaran</h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.25rem 0 0 0' }}>Jurnal, Nilai, Presensi Siswa & Rekap</p>
                </div>
                <div onClick={() => handleMenuClick('pengaturan')} className="card" style={{ cursor: 'pointer', border: 'none', padding: '1.75rem 1rem', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)', transition: 'transform 0.2s' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'linear-gradient(135deg, #F59E0B 0%, #FBBF24 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                    <Settings size={32} color="white" />
                  </div>
                  <h3 style={{ fontSize: '1rem', margin: 0, fontWeight: '600' }}>Pengaturan & GPS</h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.25rem 0 0 0' }}>Lokasi peta radius & hari kerja</p>
                </div>
                {isOverrideEnabled && (
                  <div onClick={() => setShowOverrideModal(true)} className="card" style={{ cursor: 'pointer', border: 'none', padding: '1.75rem 1rem', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 10px 25px -5px rgba(239, 68, 68, 0.12)', transition: 'transform 0.2s', background: 'var(--surface)' }}>
                    <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'linear-gradient(135deg, #EF4444 0%, #F87171 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                      <Clock size={32} color="white" />
                    </div>
                    <h3 style={{ fontSize: '1rem', margin: 0, fontWeight: '600' }}>Presensi Khusus</h3>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.25rem 0 0 0' }}>Dispensasi Pulang & Terlambat</p>
                  </div>
                )}
              </div>
            </div>
          )}

        {activeTab === 'pegawai' && (
          <div className="fade-in">
             <div className="flex items-center gap-3 mb-3">
                <button onClick={() => setActiveTab('overview')} style={{ background: 'white', border: 'none', cursor: 'pointer', padding: '0.5rem', borderRadius: '12px' }}>
                  <ArrowLeft size={20} />
                </button>
                <div>
                  <h3 style={{ fontSize: '1.15rem', margin: 0, fontWeight: 800 }}>Data Guru dan Tendik</h3>
                  <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {namaSekolah && namaSekolah !== 'HR Dashboard' ? `Daftar seluruh guru dan pegawai ${namaSekolah}` : 'Daftar seluruh guru dan pegawai sekolah'}
                  </p>
                </div>
             </div>
             
             <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                <div style={{ position: 'relative' }}>
                   <Search size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)' }} />
                   <input type="text" className="input" placeholder="Cari nama guru, NIP, mapel, atau jabatan..." value={pegawaiSearch} onChange={(e) => setPegawaiSearch(e.target.value)} style={{ paddingLeft: '2.5rem', borderRadius: '12px', fontSize: '0.9rem' }} />
                </div>
                <div style={{ position: 'relative' }}>
                   <ArrowUpDown size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)' }} />
                   <select className="input" value={pegawaiSort} onChange={(e) => setPegawaiSort(e.target.value)} style={{ paddingLeft: '2.5rem', borderRadius: '12px', appearance: 'none', fontSize: '0.9rem', cursor: 'pointer' }}>
                      <option value="role-priority">👑 Urutan Jabatan (Kepsek ➔ Admin ➔ Guru ➔ Tendik)</option>
                      <option value="name-asc">Nama (A - Z)</option>
                      <option value="name-desc">Nama (Z - A)</option>
                      <option value="nip-asc">NIP (Terkecil - Terbesar)</option>
                      <option value="newest">Terbaru Ditambahkan</option>
                   </select>
                </div>
             </div>

             {/* Filter Chips / Tabs Kategori Pegawai */}
             <div style={{
               display: 'flex',
               gap: '0.5rem',
               overflowX: 'auto',
               paddingBottom: '0.5rem',
               marginBottom: '1.25rem',
               scrollbarWidth: 'none'
             }}>
               <button
                 type="button"
                 onClick={() => setPegawaiRoleFilter('all')}
                 style={{
                   padding: '0.55rem 1rem',
                   borderRadius: '12px',
                   border: pegawaiRoleFilter === 'all' ? '2px solid #2563EB' : '1px solid var(--border)',
                   background: pegawaiRoleFilter === 'all' ? '#2563EB' : 'var(--surface)',
                   color: pegawaiRoleFilter === 'all' ? '#FFFFFF' : 'var(--text)',
                   fontWeight: '700',
                   fontSize: '0.82rem',
                   cursor: 'pointer',
                   display: 'inline-flex',
                   alignItems: 'center',
                   gap: '6px',
                   whiteSpace: 'nowrap',
                   transition: 'all 0.15s',
                   boxShadow: pegawaiRoleFilter === 'all' ? '0 4px 12px rgba(37, 99, 235, 0.25)' : 'none'
                 }}
               >
                 <span>👥 Semua</span>
                 <span style={{
                   fontSize: '0.72rem',
                   padding: '1px 6px',
                   borderRadius: '999px',
                   background: pegawaiRoleFilter === 'all' ? 'rgba(255,255,255,0.25)' : 'var(--border)',
                   color: pegawaiRoleFilter === 'all' ? '#FFFFFF' : 'var(--text-muted)'
                 }}>
                   {roleCounts.all}
                 </span>
               </button>

               <button
                 type="button"
                 onClick={() => setPegawaiRoleFilter('kepsek')}
                 style={{
                   padding: '0.55rem 1rem',
                   borderRadius: '12px',
                   border: pegawaiRoleFilter === 'kepsek' ? '2px solid #D97706' : '1px solid #FDE68A',
                   background: pegawaiRoleFilter === 'kepsek' ? 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)' : (darkMode ? 'rgba(245, 158, 11, 0.15)' : '#FEF3C7'),
                   color: pegawaiRoleFilter === 'kepsek' ? '#FFFFFF' : (darkMode ? '#FDE68A' : '#92400E'),
                   fontWeight: '700',
                   fontSize: '0.82rem',
                   cursor: 'pointer',
                   display: 'inline-flex',
                   alignItems: 'center',
                   gap: '6px',
                   whiteSpace: 'nowrap',
                   transition: 'all 0.15s',
                   boxShadow: pegawaiRoleFilter === 'kepsek' ? '0 4px 12px rgba(217, 119, 6, 0.3)' : 'none'
                 }}
               >
                 <Star size={14} fill={pegawaiRoleFilter === 'kepsek' ? '#FFFFFF' : '#D97706'} color={pegawaiRoleFilter === 'kepsek' ? '#FFFFFF' : '#D97706'} />
                 <span>Kepala Sekolah</span>
                 <span style={{
                   fontSize: '0.72rem',
                   padding: '1px 6px',
                   borderRadius: '999px',
                   background: pegawaiRoleFilter === 'kepsek' ? 'rgba(255,255,255,0.25)' : 'rgba(245, 158, 11, 0.25)',
                   color: pegawaiRoleFilter === 'kepsek' ? '#FFFFFF' : '#B45309'
                 }}>
                   {roleCounts.kepsek}
                 </span>
               </button>

               <button
                 type="button"
                 onClick={() => setPegawaiRoleFilter('guru')}
                 style={{
                   padding: '0.55rem 1rem',
                   borderRadius: '12px',
                   border: pegawaiRoleFilter === 'guru' ? '2px solid #0284C7' : '1px solid #BAE6FD',
                   background: pegawaiRoleFilter === 'guru' ? 'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)' : (darkMode ? 'rgba(56, 189, 248, 0.15)' : '#E0F2FE'),
                   color: pegawaiRoleFilter === 'guru' ? '#FFFFFF' : (darkMode ? '#BAE6FD' : '#0369A1'),
                   fontWeight: '700',
                   fontSize: '0.82rem',
                   cursor: 'pointer',
                   display: 'inline-flex',
                   alignItems: 'center',
                   gap: '6px',
                   whiteSpace: 'nowrap',
                   transition: 'all 0.15s',
                   boxShadow: pegawaiRoleFilter === 'guru' ? '0 4px 12px rgba(2, 132, 199, 0.3)' : 'none'
                 }}
               >
                 <span>👨‍🏫 Guru</span>
                 <span style={{
                   fontSize: '0.72rem',
                   padding: '1px 6px',
                   borderRadius: '999px',
                   background: pegawaiRoleFilter === 'guru' ? 'rgba(255,255,255,0.25)' : 'rgba(2, 132, 199, 0.25)',
                   color: pegawaiRoleFilter === 'guru' ? '#FFFFFF' : '#0369A1'
                 }}>
                   {roleCounts.guru}
                 </span>
               </button>

               <button
                 type="button"
                 onClick={() => setPegawaiRoleFilter('admin')}
                 style={{
                   padding: '0.55rem 1rem',
                   borderRadius: '12px',
                   border: pegawaiRoleFilter === 'admin' ? '2px solid #7C3AED' : '1px solid #DDD6FE',
                   background: pegawaiRoleFilter === 'admin' ? 'linear-gradient(135deg, #7C3AED 0%, #6D28D9 100%)' : (darkMode ? 'rgba(139, 92, 246, 0.15)' : '#EDE9FE'),
                   color: pegawaiRoleFilter === 'admin' ? '#FFFFFF' : (darkMode ? '#DDD6FE' : '#6D28D9'),
                   fontWeight: '700',
                   fontSize: '0.82rem',
                   cursor: 'pointer',
                   display: 'inline-flex',
                   alignItems: 'center',
                   gap: '6px',
                   whiteSpace: 'nowrap',
                   transition: 'all 0.15s',
                   boxShadow: pegawaiRoleFilter === 'admin' ? '0 4px 12px rgba(124, 58, 237, 0.3)' : 'none'
                 }}
               >
                 <span>🛡️ Admin</span>
                 <span style={{
                   fontSize: '0.72rem',
                   padding: '1px 6px',
                   borderRadius: '999px',
                   background: pegawaiRoleFilter === 'admin' ? 'rgba(255,255,255,0.25)' : 'rgba(124, 58, 237, 0.25)',
                   color: pegawaiRoleFilter === 'admin' ? '#FFFFFF' : '#6D28D9'
                 }}>
                   {roleCounts.admin}
                 </span>
               </button>

               <button
                 type="button"
                 onClick={() => setPegawaiRoleFilter('tendik')}
                 style={{
                   padding: '0.55rem 1rem',
                   borderRadius: '12px',
                   border: pegawaiRoleFilter === 'tendik' ? '2px solid #059669' : '1px solid #A7F3D0',
                   background: pegawaiRoleFilter === 'tendik' ? 'linear-gradient(135deg, #059669 0%, #047857 100%)' : (darkMode ? 'rgba(16, 185, 129, 0.15)' : '#DCFCE7'),
                   color: pegawaiRoleFilter === 'tendik' ? '#FFFFFF' : (darkMode ? '#A7F3D0' : '#047857'),
                   fontWeight: '700',
                   fontSize: '0.82rem',
                   cursor: 'pointer',
                   display: 'inline-flex',
                   alignItems: 'center',
                   gap: '6px',
                   whiteSpace: 'nowrap',
                   transition: 'all 0.15s',
                   boxShadow: pegawaiRoleFilter === 'tendik' ? '0 4px 12px rgba(5, 150, 105, 0.3)' : 'none'
                 }}
               >
                 <span>💼 Tendik</span>
                 <span style={{
                   fontSize: '0.72rem',
                   padding: '1px 6px',
                   borderRadius: '999px',
                   background: pegawaiRoleFilter === 'tendik' ? 'rgba(255,255,255,0.25)' : 'rgba(5, 150, 105, 0.25)',
                   color: pegawaiRoleFilter === 'tendik' ? '#FFFFFF' : '#059669'
                 }}>
                   {roleCounts.tendik}
                 </span>
               </button>
             </div>

             {loadingData ? <p className="text-center text-muted">Memuat data...</p> : (
               <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: '1.15rem' }}>
                 {filteredPegawai.length === 0 && <p className="text-center text-muted">Tidak ada pegawai.</p>}
                   {filteredPegawai.map(p => {
                    const isKepsek = p.role === 'kepsek' || p.penugasan_tipe === 'kepsek' || (p.jabatan || '').toLowerCase().includes('kepala sekolah');
                    const isAdmin = p.role === 'admin' || p.penugasan_tipe === 'admin';
                    const guruTipe = localStorage.getItem(`guru_tipe_${p.id}`) || p.penugasan_tipe || p.role;
                    const isTendik = !isKepsek && !isAdmin && (guruTipe === 'tendik' || p.role === 'tendik' || p.penugasan_tipe === 'tendik' || ['Operator Dapodik', 'Operator Sekolah', 'Pustakawan', 'Bujang', 'Satpam'].includes(p.jabatan));
                    const isMapel = !isKepsek && !isAdmin && !isTendik && (guruTipe === 'guru_mapel' || p.role === 'guru_mapel');

                    // Kotak berbeda warna untuk setiap peran:
                    // 1. Kepsek: Gold/Amber Luxury (Pimpinan)
                    // 2. Admin: Purple/Indigo Royal (Administrator)
                    // 3. Tendik: Emerald/Teal Profesional (Tenaga Kependidikan)
                    // 4. Guru: Sky Blue / Cyan Segar (Pendidik)
                    let cardBg = 'var(--surface)';
                    let cardBorder = '1.5px solid var(--border)';
                    let cardShadow = '0 4px 14px rgba(0,0,0,0.03)';

                    if (isKepsek) {
                      cardBg = darkMode
                        ? 'linear-gradient(145deg, rgba(245, 158, 11, 0.14) 0%, rgba(180, 83, 9, 0.26) 100%)'
                        : 'linear-gradient(145deg, #FFFDF5 0%, #FEF3C7 100%)';
                      cardBorder = '2px solid #F59E0B';
                      cardShadow = '0 8px 24px rgba(245, 158, 11, 0.18)';
                    } else if (isAdmin) {
                      cardBg = darkMode
                        ? 'linear-gradient(145deg, rgba(139, 92, 246, 0.14) 0%, rgba(109, 40, 217, 0.24) 100%)'
                        : 'linear-gradient(145deg, #FAF7FF 0%, #EDE9FE 100%)';
                      cardBorder = '1.5px solid #8B5CF6';
                      cardShadow = '0 6px 20px rgba(139, 92, 246, 0.12)';
                    } else if (isTendik) {
                      cardBg = darkMode
                        ? 'linear-gradient(145deg, rgba(16, 185, 129, 0.12) 0%, rgba(5, 150, 105, 0.22) 100%)'
                        : 'linear-gradient(145deg, #F0FDF4 0%, #DCFCE7 100%)';
                      cardBorder = '1.5px solid #10B981';
                      cardShadow = '0 6px 18px rgba(16, 185, 129, 0.1)';
                    } else {
                      cardBg = darkMode
                        ? 'linear-gradient(145deg, rgba(56, 189, 248, 0.12) 0%, rgba(14, 165, 233, 0.22) 100%)'
                        : 'linear-gradient(145deg, #F8FAFC 0%, #E0F2FE 100%)';
                      cardBorder = '1.5px solid #38BDF8';
                      cardShadow = '0 6px 18px rgba(14, 165, 233, 0.1)';
                    }

                    return (
                      <div
                        key={p.id}
                        className="card"
                        style={{
                          padding: '1.15rem 1.25rem',
                          border: cardBorder,
                          borderRadius: '20px',
                          boxShadow: cardShadow,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: '0.85rem',
                          background: cardBg,
                          transition: 'transform 0.15s, box-shadow 0.15s'
                        }}
                      >
                        {/* Header Khusus di Bagian Atas Kotak */}
                        {isKepsek && (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
                            color: '#FFFFFF',
                            padding: '0.45rem 0.85rem',
                            borderRadius: '12px',
                            fontSize: '0.78rem',
                            fontWeight: '800',
                            letterSpacing: '0.3px',
                            boxShadow: '0 4px 12px rgba(217, 119, 6, 0.35)',
                            marginBottom: '0.2rem'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                              <Star size={16} fill="#FDE047" color="#FDE047" />
                              <span>KEPALA SEKOLAH (PIMPINAN)</span>
                            </div>
                            <span style={{ fontSize: '0.68rem', background: 'rgba(255,255,255,0.25)', padding: '2px 8px', borderRadius: '6px', fontWeight: '800' }}>
                              ⭐ PIMPINAN
                            </span>
                          </div>
                        )}

                        {isAdmin && !isKepsek && (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            background: 'linear-gradient(135deg, #6D28D9 0%, #4C1D95 100%)',
                            color: '#FFFFFF',
                            padding: '0.35rem 0.8rem',
                            borderRadius: '10px',
                            fontSize: '0.72rem',
                            fontWeight: '700',
                            letterSpacing: '0.3px',
                            marginBottom: '0.2rem'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <ShieldCheck size={14} color="#DDD6FE" />
                              <span>ADMINISTRATOR SISTEM</span>
                            </div>
                            <span style={{ fontSize: '0.65rem', background: 'rgba(255,255,255,0.2)', padding: '1px 6px', borderRadius: '5px' }}>
                              SUPER ADMIN
                            </span>
                          </div>
                        )}

                        {isTendik && !isKepsek && !isAdmin && (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                            color: '#FFFFFF',
                            padding: '0.35rem 0.8rem',
                            borderRadius: '10px',
                            fontSize: '0.72rem',
                            fontWeight: '700',
                            letterSpacing: '0.3px',
                            marginBottom: '0.2rem'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <Briefcase size={14} color="#A7F3D0" />
                              <span>TENAGA KEPENDIDIKAN</span>
                            </div>
                            <span style={{ fontSize: '0.65rem', background: 'rgba(255,255,255,0.2)', padding: '1px 6px', borderRadius: '5px' }}>
                              TENDIK
                            </span>
                          </div>
                        )}

                        {!isKepsek && !isAdmin && !isTendik && (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            background: 'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)',
                            color: '#FFFFFF',
                            padding: '0.35rem 0.8rem',
                            borderRadius: '10px',
                            fontSize: '0.72rem',
                            fontWeight: '700',
                            letterSpacing: '0.3px',
                            marginBottom: '0.2rem'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <BookOpen size={14} color="#BAE6FD" />
                              <span>{isMapel ? 'GURU MATA PELAJARAN' : 'GURU KELAS'}</span>
                            </div>
                            <span style={{ fontSize: '0.65rem', background: 'rgba(255,255,255,0.2)', padding: '1px 6px', borderRadius: '5px' }}>
                              PENDIDIK
                            </span>
                          </div>
                        )}

                        {/* Baris Atas: Profil & Data Pegawai */}
                        <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'flex-start' }}>
                          {p.foto_profil ? <img src={p.foto_profil} style={{ width:'42px', height:'42px', borderRadius:'50%', objectFit:'cover', flexShrink: 0 }} /> : <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: '#F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><UserCircle size={24} color="var(--text-muted)" /></div>}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '600' }}>{p.full_name || p.email}</h4>
                              <span style={{
                                fontSize: '0.65rem',
                                fontWeight: '700',
                                padding: '2px 7px',
                                borderRadius: '8px',
                                background: isKepsek ? '#FEF3C7' : (isAdmin ? '#EDE9FE' : (isTendik ? '#E0F2FE' : (isMapel ? '#EEF2FF' : '#ECFDF5'))),
                                color: isKepsek ? '#B45309' : (isAdmin ? '#6D28D9' : (isTendik ? '#0369A1' : (isMapel ? '#4F46E5' : '#059669'))),
                                border: `1px solid ${isKepsek ? '#FDE68A' : (isAdmin ? '#DDD6FE' : (isTendik ? '#BAE6FD' : (isMapel ? '#C7D2FE' : '#A7F3D0')))}`
                              }}>
                                {isKepsek ? 'Kepala Sekolah' : (isAdmin ? 'Administrator' : (isTendik ? (p.jabatan || 'Tendik') : (isMapel ? 'Guru Mapel' : 'Guru Kelas')))}
                              </span>
                              {(() => {
                                const tipePerangkat = p.tipe_perangkat || localStorage.getItem(`guru_tipe_perangkat_${p.id}`) || 'android'
                                return (
                                  <span style={{
                                    fontSize: '0.65rem',
                                    fontWeight: '700',
                                    padding: '2px 7px',
                                    borderRadius: '8px',
                                    background: tipePerangkat === 'iphone' ? '#F3E8FF' : '#F1F5F9',
                                    color: tipePerangkat === 'iphone' ? '#7E22CE' : '#475569',
                                    border: `1px solid ${tipePerangkat === 'iphone' ? '#D8B4FE' : '#CBD5E1'}`
                                  }}>
                                    {tipePerangkat === 'iphone' ? '🍏 iPhone' : '📱 Android'}
                                  </span>
                                )
                              })()}
                            </div>
                            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>{p.jabatan || 'Pegawai'} {p.nip && `• NIP: ${p.nip}`}</p>
                            {isMapel && (
                              <div style={{ marginTop: '0.25rem' }}>
                                <span style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  background: (p.mata_pelajaran || localStorage.getItem(`guru_mapel_${p.id}`)) ? '#EEF2FF' : '#FEF3C7',
                                  color: (p.mata_pelajaran || localStorage.getItem(`guru_mapel_${p.id}`)) ? '#4338CA' : '#B45309',
                                  border: `1px solid ${(p.mata_pelajaran || localStorage.getItem(`guru_mapel_${p.id}`)) ? '#C7D2FE' : '#FDE68A'}`,
                                  fontSize: '0.73rem',
                                  fontWeight: '700'
                                }}>
                                  📖 Mapel: {p.mata_pelajaran || localStorage.getItem(`guru_mapel_${p.id}`) || 'Belum diatur (Klik Atur)'}
                                </span>
                              </div>
                            )}
                            {(() => {
                              const assigned = JSON.parse(localStorage.getItem(`guru_assigned_classes_${p.id}`) || '[]')
                              if (assigned.length > 0) {
                                const names = kbmClasses.filter(c => assigned.includes(c.id)).map(c => c.name).join(', ')
                                return (
                                  <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.72rem', color: '#059669', fontWeight: '600' }}>
                                    Kelas Diampu: {names || `${assigned.length} Kelas`}
                                  </p>
                                )
                              }
                              return null
                            })()}
                          </div>
                        </div>

                        {/* Baris Bawah: Tombol-tombol Aksi Rapi Terpisah (Anti-Sempit & Nyaman di Semua Ukuran Layar) */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingTop: '0.75rem',
                          borderTop: '1px solid var(--border)',
                          gap: '0.5rem',
                          flexWrap: 'wrap'
                        }}>
                          {/* Kiri: Status Kunci HP Guru */}
                          <div style={{ display: 'flex', alignItems: 'center' }}>
                            {(() => {
                              const b = deviceBindings[p.id]
                              if (b && b.deviceId) {
                                return (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const teacherName = p.full_name || p.email
                                      if (window.confirm(`Reset kunci HP untuk ${teacherName}? Guru ini akan bisa mendaftarkan HP barunya saat presensi berikutnya.`)) {
                                        const ok = await resetDeviceBinding({ userId: p.id, supabase })
                                        if (ok) {
                                          setDeviceBindings(prev => {
                                            const copy = { ...prev }
                                            delete copy[p.id]
                                            return copy
                                          })
                                          alert(`Kunci HP untuk ${teacherName} berhasil di-reset!`)
                                        } else {
                                          alert("Gagal mereset kunci HP.")
                                        }
                                      }
                                    }}
                                    title={`Terkunci di: ${b.deviceName || 'HP Guru'}. Klik untuk reset kunci jika guru ganti HP.`}
                                    style={{
                                      padding: '0.45rem 0.65rem',
                                      borderRadius: '8px',
                                      background: '#FEF2F2',
                                      border: '1px solid #FECACA',
                                      color: '#DC2626',
                                      fontSize: '0.72rem',
                                      fontWeight: '700',
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px'
                                    }}
                                  >
                                    <Fingerprint size={13} />
                                    <span>Reset HP</span>
                                  </button>
                                )
                              }
                              return (
                                <span 
                                  title="Akun ini belum terikat ke HP manapun. Akan otomatis terkunci ke HP pertama saat guru presensi."
                                  style={{
                                    fontSize: '0.7rem',
                                    color: '#64748B',
                                    background: 'var(--surface-hover, #F8FAFC)',
                                    border: '1px solid var(--border)',
                                    padding: '0.35rem 0.6rem',
                                    borderRadius: '8px',
                                    fontWeight: '600',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                >
                                  <span>📱</span>
                                  <span>HP Terbuka</span>
                                </span>
                              )
                            })()}
                          </div>

                          {/* Kanan: Tombol Atur & Tombol Hapus Guru */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}>
                            {/* Tombol Status Shift Pegawai */}
                            {(() => {
                              const assign = shiftSystem.assignments?.[p.id]
                              const mode = assign?.mode || 'fixed'
                              const sGanjil = shiftSystem.shifts?.['shift-ganjil']
                              const sGenap = shiftSystem.shifts?.['shift-genap']
                              let label = sGanjil?.name || 'Shift Ganjil'
                              let badgeColor = '#059669'
                              let badgeBg = '#ECFDF5'
                              let badgeBorder = '#A7F3D0'

                              if (mode === 'fixed') {
                                const sObj = shiftSystem.shifts?.[assign?.fixedShiftId || 'shift-ganjil']
                                label = sObj?.name || (assign?.fixedShiftId === 'shift-genap' ? (sGenap?.name || 'Shift Genap') : (sGanjil?.name || 'Shift Ganjil'))
                                if (assign?.fixedShiftId === 'shift-genap') {
                                  badgeColor = '#D97706'
                                  badgeBg = '#FFFBEB'
                                  badgeBorder = '#FDE68A'
                                }
                              } else if (mode === 'rolling_weekly') {
                                label = 'Rolling Mingguan'
                                badgeColor = '#4F46E5'
                                badgeBg = '#EEF2FF'
                                badgeBorder = '#C7D2FE'
                              } else if (mode === 'custom_days') {
                                label = 'Jadwal Khusus'
                                badgeColor = '#7C3AED'
                                badgeBg = '#F5F3FF'
                                badgeBorder = '#DDD6FE'
                              } else if (mode === 'rolling_flexible') {
                                label = 'Rotasi Fleksibel'
                                badgeColor = '#0284C7'
                                badgeBg = '#F0F9FF'
                                badgeBorder = '#BAE6FD'
                              }

                              return (
                                <button
                                  type="button"
                                  onClick={() => setEditingShiftTeacher(p)}
                                  title="Klik untuk mengatur Shift & Rotasi mingguan guru ini"
                                  style={{
                                    padding: '0.45rem 0.75rem',
                                    borderRadius: '9px',
                                    background: badgeBg,
                                    border: `1px solid ${badgeBorder}`,
                                    color: badgeColor,
                                    fontSize: '0.74rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    transition: 'all 0.15s'
                                  }}
                                >
                                  <Clock size={12} />
                                  <span>{label}</span>
                                </button>
                              )
                            })()}

                            <button
                              type="button"
                              onClick={() => handleOpenEditPegawai(p)}
                              style={{
                                padding: '0.45rem 0.85rem',
                                borderRadius: '9px',
                                background: isMapel ? '#EEF2FF' : 'var(--surface-hover, #F1F5F9)',
                                border: isMapel ? '1px solid #C7D2FE' : '1px solid var(--border)',
                                color: isMapel ? '#4338CA' : 'var(--text)',
                                fontSize: '0.76rem',
                                fontWeight: '700',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                transition: 'all 0.15s'
                              }}
                              title={isMapel ? "Atur Mata Pelajaran & Kelas guru ini" : "Atur peran dan penugasan guru ini"}
                            >
                              <Edit3 size={13} />
                              <span>{isMapel ? 'Atur Mapel' : 'Atur'}</span>
                            </button>

                            {!isKepsek && !isAdmin && p.id !== admin?.id && (
                              <button
                                type="button"
                                disabled={deletingTeacherId === p.id}
                                onClick={() => handleDeleteTeacher(p)}
                                style={{
                                  padding: '0.45rem 0.85rem',
                                  borderRadius: '9px',
                                  background: '#FEF2F2',
                                  border: '1.5px solid #FECACA',
                                  color: '#DC2626',
                                  fontSize: '0.76rem',
                                  fontWeight: '700',
                                  cursor: deletingTeacherId === p.id ? 'not-allowed' : 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  transition: 'all 0.15s'
                                }}
                                title={`Hapus data guru ${p.full_name || p.email}`}
                              >
                                <Trash2 size={13} />
                                <span>{deletingTeacherId === p.id ? '...' : 'Hapus Guru'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
               </div>
             )}

              {/* MODAL EDIT PENUGASAN PEGAWAI OLEH ADMIN */}
              {editingPegawai && (
                <div style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'rgba(0,0,0,0.5)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '1rem',
                  zIndex: 9999
                }}>
                  <div className="card" style={{ maxWidth: '480px', width: '100%', maxHeight: '90vh', overflowY: 'auto', background: 'white', borderRadius: '20px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
                      <div>
                        <h3 style={{ fontSize: '1.1rem', margin: 0, fontWeight: 'bold' }}>
                          {editPegawaiRole === 'guru_mapel' ? 'Atur Mata Pelajaran & Guru Mapel' : 'Atur Peran & Penugasan Pegawai'}
                        </h3>
                        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>{editingPegawai.full_name || editingPegawai.email}</p>
                      </div>
                      <button onClick={() => setEditingPegawai(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8' }}>
                        <X size={20} />
                      </button>
                    </div>

                    <form onSubmit={async (e) => {
                      e.preventDefault()
                      setSavingPegawai(true)
                      const formData = new FormData(e.target)
                      const newRole = editPegawaiRole
                      const newMapel = newRole === 'guru_mapel' ? (formData.get('mata_pelajaran') || editPegawaiMapel || '') : ''
                      const tendikJabatan = formData.get('tendik_jabatan')
                      let newJabatan = formData.get('jabatan') || editingPegawai.jabatan

                      let formattedJabatan = newJabatan;
                      if (newRole === 'tendik') {
                        formattedJabatan = tendikJabatan || 'Operator Dapodik';
                      } else {
                        // Jangan ubah jabatan guru, pertahankan jabatan aslinya
                        formattedJabatan = newJabatan || editingPegawai.jabatan || 'Guru';
                      }

                      // Ambil assigned_classes dari formData
                      const assignedClasses = newRole === 'tendik' ? [] : formData.getAll('assigned_classes')
                      localStorage.setItem(`guru_assigned_classes_${editingPegawai.id}`, JSON.stringify(assignedClasses))

                      // Simpan tipe penugasan di localStorage
                      localStorage.setItem(`guru_tipe_${editingPegawai.id}`, newRole)
                      localStorage.setItem(`guru_mapel_${editingPegawai.id}`, newMapel)
                      const newTipePerangkat = formData.get('tipe_perangkat') || 'android'
                      localStorage.setItem(`guru_tipe_perangkat_${editingPegawai.id}`, newTipePerangkat)

                      if (newRole === 'tendik') {
                        const isNonOp = ['Pustakawan', 'Bujang', 'Satpam'].includes(formattedJabatan)
                        localStorage.setItem(`tendik_kategori_${editingPegawai.id}`, isNonOp ? 'non_operator' : 'operator')
                        localStorage.setItem(`tendik_penugasan_${editingPegawai.id}`, formattedJabatan)
                      }

                      // Simpan ke Cloud Supabase agar otomatis tersinkron ke semua perangkat guru
                      await saveTeacherAssignmentToCloud({
                        teacherId: editingPegawai.id,
                        tipe: newRole,
                        mapel: newMapel,
                        jabatan: formattedJabatan,
                        assignedClasses: assignedClasses,
                        tipe_perangkat: newTipePerangkat,
                        supabase
                      })

                      // Coba update profil di database (jika diizinkan oleh RLS database)
                      try {
                        await supabase.from('profiles').update({
                          jabatan: formattedJabatan,
                          mata_pelajaran: newMapel,
                          penugasan_tipe: newRole,
                          tipe_perangkat: newTipePerangkat
                        }).eq('id', editingPegawai.id)
                      } catch (e) {
                        console.warn('Profile update warning:', e)
                      }

                      setPegawaiData(prev => prev.map(item => item.id === editingPegawai.id ? { 
                        ...item, 
                        penugasan_tipe: newRole, 
                        mata_pelajaran: newMapel, 
                        jabatan: formattedJabatan,
                        tipe_perangkat: newTipePerangkat
                      } : item))
                      setEditingPegawai(null)
                      loadKbmClasses()
                      alert(newRole === 'guru_mapel' && newMapel 
                        ? `Mata pelajaran ${newMapel} berhasil diatur untuk ${editingPegawai.full_name || 'guru'}!` 
                        : "Penugasan pegawai berhasil diperbarui!")
                      setSavingPegawai(false)
                    }}>
                      <div className="input-group" style={{ marginBottom: '1rem' }}>
                        <label className="input-label" style={{ fontWeight: 700 }}>Peran Penugasan</label>
                        <select 
                          name="role" 
                          className="input" 
                          value={editPegawaiRole}
                          onChange={(e) => setEditPegawaiRole(e.target.value)}
                          style={{ fontWeight: 700 }}
                        >
                          <option value="guru_kelas">Guru Kelas (Wali Kelas)</option>
                          <option value="guru_mapel">Guru Mata Pelajaran (Bidang Studi)</option>
                          <option value="tendik">Tenaga Kependidikan (Tendik)</option>
                        </select>
                      </div>

                      {/* Box Khusus Guru Mapel: Pengaturan Mata Pelajaran */}
                      {editPegawaiRole === 'guru_mapel' && (
                        <div 
                          className="input-group" 
                          style={{ 
                            marginBottom: '1.15rem', 
                            background: '#EEF2FF',
                            padding: '1rem',
                            borderRadius: '16px',
                            border: '1.5px solid #C7D2FE'
                          }}
                        >
                          <label className="input-label" style={{ color: '#3730A3', fontWeight: 800, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>📖</span>
                            <span>Mata Pelajaran yang Diampu</span>
                          </label>

                          <select 
                            name="mata_pelajaran" 
                            className="input" 
                            value={editPegawaiMapel}
                            onChange={(e) => setEditPegawaiMapel(e.target.value)}
                            style={{ fontWeight: 700, background: 'white' }}
                            required
                          >
                            <option value="">-- Pilih Mata Pelajaran dari Kurikulum --</option>
                            {getCustomSubjects().map(sub => (
                              <option key={sub} value={sub}>{sub}</option>
                            ))}
                          </select>
                          <small style={{ fontSize: '0.72rem', color: '#4338CA', marginTop: '6px', display: 'block', fontWeight: 600 }}>
                            *Pilih mata pelajaran resmi yang diampu guru ini dari daftar kurikulum sekolah.
                          </small>
                        </div>
                      )}

                      {/* Box Tendik */}
                      {editPegawaiRole === 'tendik' && (
                        <div 
                          className="input-group" 
                          style={{ 
                            marginBottom: '1rem', 
                            background: '#F0F9FF',
                            padding: '0.85rem',
                            borderRadius: '14px',
                            border: '1.5px solid #BAE6FD'
                          }}
                        >
                          <label className="input-label" style={{ color: '#0369A1', fontWeight: 800 }}>Tugas & Jabatan Tendik</label>
                          <select 
                            name="tendik_jabatan" 
                            className="input" 
                            defaultValue={editingPegawai.jabatan || 'Operator Dapodik'}
                            style={{ fontWeight: 700 }}
                          >
                            <optgroup label="Akun Operator (Presensi & Master KBM)">
                              <option value="Operator Dapodik">💻 Operator Dapodik</option>
                              <option value="Operator Sekolah">🖥️ Operator Sekolah</option>
                            </optgroup>
                            <optgroup label="Akun Non-Operator (Presensi & Tambah/Hapus Siswa)">
                              <option value="Pustakawan">📚 Pustakawan</option>
                              <option value="Bujang">🧹 Bujang (Kebersihan / Pelaksana)</option>
                              <option value="Satpam">🛡️ Satpam (Keamanan)</option>
                            </optgroup>
                          </select>
                          <small style={{ fontSize: '0.72rem', color: '#0284C7', marginTop: '4px', display: 'block' }}>
                            *Tendik tidak perlu memilih kelas binaan rombel.
                          </small>
                        </div>
                      )}

                      {/* Penugasan Kelas / Rombel */}
                      {editPegawaiRole !== 'tendik' && (
                        <div className="input-group" style={{ marginBottom: '1rem' }}>
                          <label className="input-label" style={{ fontWeight: 700 }}>
                            {editPegawaiRole === 'guru_mapel' ? 'Penugasan Kelas Mengajar (Bisa Lebih Dari 1 Kelas)' : 'Penugasan Kelas (Wali Kelas)'}
                          </label>
                          {(() => {
                            const savedAssigned = JSON.parse(localStorage.getItem(`guru_assigned_classes_${editingPegawai.id}`) || '[]')
                            return (
                              <div>
                                <div style={{ fontSize: '0.75rem', color: '#64748B', marginBottom: '6px' }}>
                                  {editPegawaiRole === 'guru_mapel' 
                                    ? 'Centang semua kelas di mana guru ini mengajar mapel tersebut:' 
                                    : 'Centang kelas binaan guru ini:'}
                                </div>
                                <div style={{ maxHeight: '140px', overflowY: 'auto', background: '#F8FAFC', padding: '0.65rem', borderRadius: '12px', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  {kbmClasses.length === 0 ? (
                                    <span style={{ fontSize: '0.75rem', color: '#94A3B8' }}>Belum ada kelas rombel dibuat di Master KBM.</span>
                                  ) : (
                                    kbmClasses.map(cls => (
                                      <label key={cls.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer' }}>
                                        <input 
                                          type="checkbox" 
                                          name="assigned_classes" 
                                          value={cls.id} 
                                          defaultChecked={savedAssigned.includes(cls.id)}
                                          style={{ width: '16px', height: '16px' }} 
                                        />
                                        <span style={{ fontWeight: '600', color: '#1E293B' }}>{cls.name}</span>
                                      </label>
                                    ))
                                  )}
                                </div>
                              </div>
                            )
                          })()}
                        </div>
                      )}

                      <div className="input-group" style={{ marginBottom: '1.25rem' }}>
                        <label className="input-label">Jabatan Struktural / Keterangan</label>
                        <input 
                          type="text" 
                          name="jabatan" 
                          className="input" 
                          defaultValue={editingPegawai.jabatan || ''} 
                          placeholder="Contoh: Guru PJOK / Wali Kelas IV-A" 
                        />
                      </div>

                      <div className="input-group" style={{ marginBottom: '1.25rem' }}>
                        <label className="input-label" style={{ fontWeight: 700 }}>Tipe Perangkat Presensi</label>
                        <select 
                          name="tipe_perangkat" 
                          className="input" 
                          defaultValue={editingPegawai.tipe_perangkat || localStorage.getItem(`guru_tipe_perangkat_${editingPegawai.id}`) || 'android'}
                          style={{ fontWeight: 600 }}
                        >
                          <option value="android">📱 Android (Wajib APK Resmi GammaraApp)</option>
                          <option value="iphone">🍏 iPhone (Safari / Chrome iOS)</option>
                        </select>
                        <small style={{ fontSize: '0.72rem', color: '#64748B', marginTop: '4px', display: 'block' }}>
                          *Pengguna iPhone diizinkan presensi di Safari & Chrome iOS (tab reguler). Pengguna Android wajib di aplikasi APK resmi.
                        </small>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                        <button type="button" onClick={() => setEditingPegawai(null)} className="btn" style={{ width: 'auto', padding: '0.65rem 1rem', background: '#F1F5F9', color: '#475569', borderRadius: '10px', fontSize: '0.85rem' }}>
                          Batal
                        </button>
                        <button type="submit" disabled={savingPegawai} className="btn btn-primary" style={{ width: 'auto', padding: '0.65rem 1.25rem', borderRadius: '10px', fontSize: '0.85rem' }}>
                          {savingPegawai ? 'Menyimpan...' : 'Simpan Penugasan'}
                        </button>
                      </div>

                      {/* Menu Hapus Data Guru di Dalam Modal Edit */}
                      {(!editingPegawai.role || (editingPegawai.role !== 'admin' && editingPegawai.role !== 'kepsek')) && editingPegawai.id !== admin?.id && (
                        <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid #FEE2E2', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', background: '#FFF5F5', padding: '0.75rem 1rem', borderRadius: '12px', border: '1px solid #FECACA' }}>
                          <div>
                            <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#DC2626' }}>Menu Hapus Data Guru</div>
                            <div style={{ fontSize: '0.72rem', color: '#64748B' }}>Hapus akun guru ini dari sistem secara permanen</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const target = editingPegawai;
                              setEditingPegawai(null);
                              handleDeleteTeacher(target);
                            }}
                            style={{
                              background: '#EF4444',
                              color: 'white',
                              border: 'none',
                              padding: '0.5rem 0.85rem',
                              borderRadius: '8px',
                              fontSize: '0.78rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              boxShadow: '0 2px 6px rgba(239, 68, 68, 0.3)'
                            }}
                          >
                            <Trash2 size={13} />
                            <span>Hapus Data Guru Ini</span>
                          </button>
                        </div>
                      )}
                    </form>
                  </div>
                </div>
              )}
           </div>
        )}

        {/* TAB KHUSUS JADWAL SHIFT & ROTASI GURU */}
        {activeTab === 'shift' && (
          <div className="fade-in">
             <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <button onClick={() => setActiveTab('overview')} style={{ background: 'white', border: 'none', cursor: 'pointer', padding: '0.5rem', borderRadius: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)' }}>
                    <ArrowLeft size={20} />
                  </button>
                  <div>
                    <h3 style={{ fontSize: '1.2rem', margin: 0, fontWeight: 800 }}>Jadwal Shift & Rotasi Pegawai</h3>
                    <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      Kelola pembagian Shift Ganjil & Genap, rotasi mingguan, dan jam kerja fleksibel
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {/* Tombol Utama: Setel Shift Khusus Harian */}
                  <button
                    type="button"
                    onClick={() => handleOpenSpecialShiftModal(getLocalDateString())}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: 'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)',
                      color: '#FFFFFF',
                      border: 'none',
                      padding: '0.55rem 1.05rem',
                      borderRadius: '12px',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      boxShadow: '0 2px 8px rgba(2, 132, 199, 0.35)'
                    }}
                    title="Atur penyesuaian shift harian khusus (Semua Masuk Siang atau Semua Masuk Pagi) pada tanggal tertentu"
                  >
                    <span>⚡</span>
                    <span>Setel Shift Khusus Harian</span>
                  </button>

                  {/* Tombol Baru: Setel Jam Pulang Khusus */}
                  <button
                    type="button"
                    onClick={() => handleOpenCustomClockOutModal(getLocalDateString())}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                      color: '#FFFFFF',
                      border: 'none',
                      padding: '0.55rem 1.05rem',
                      borderRadius: '12px',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      boxShadow: '0 2px 8px rgba(5, 150, 105, 0.35)'
                    }}
                    title="Setel jam pulang khusus (Clock Out) pada tanggal tertentu"
                  >
                    <Clock size={15} />
                    <span>Setel Jam Pulang Khusus</span>
                  </button>

                  {/* Sub-tab pills */}
                  <div style={{ display: 'flex', gap: '8px', background: '#F1F5F9', padding: '4px', borderRadius: '12px' }}>
                  <button
                    type="button"
                    onClick={() => setShiftAdminSubTab('plotting')}
                    style={{
                      padding: '0.5rem 1rem',
                      borderRadius: '9px',
                      border: 'none',
                      background: shiftAdminSubTab === 'plotting' ? 'white' : 'transparent',
                      color: shiftAdminSubTab === 'plotting' ? '#4F46E5' : '#64748B',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      boxShadow: shiftAdminSubTab === 'plotting' ? '0 2px 6px rgba(0,0,0,0.06)' : 'none'
                    }}
                  >
                    👥 Plotting Shift Guru
                  </button>
                  <button
                    type="button"
                    onClick={() => setShiftAdminSubTab('master')}
                    style={{
                      padding: '0.5rem 1rem',
                      borderRadius: '9px',
                      border: 'none',
                      background: shiftAdminSubTab === 'master' ? 'white' : 'transparent',
                      color: shiftAdminSubTab === 'master' ? '#4F46E5' : '#64748B',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      boxShadow: shiftAdminSubTab === 'master' ? '0 2px 6px rgba(0,0,0,0.06)' : 'none'
                    }}
                  >
                    ⚙️ Master Jam Shift Sekolah
                  </button>
                </div>
              </div>
             </div>

             {/* STATUS OVERRIDE KHUSUS HARI INI & MENDATANG */}
             {(() => {
               const todayStr = getLocalDateString()
               const overrides = shiftSystem.dailyShiftOverrides || {}
               const todayOverride = overrides[todayStr]
               const upcomingDates = Object.keys(overrides)
                 .filter(d => d > todayStr)
                 .sort()

               const getOverrideSummary = (ov) => {
                 if (!ov) return null
                 const isCustom = ov.targetScope === 'custom' || ov.targetShiftId === 'custom' || (ov.customTeacherShifts && Object.keys(ov.customTeacherShifts).length > 0)
                 if (isCustom) {
                   const pagi = Object.values(ov.customTeacherShifts || {}).filter(v => v === 'shift-ganjil').length
                   const siang = Object.values(ov.customTeacherShifts || {}).filter(v => v === 'shift-genap').length
                   return {
                     title: `Penyesuaian Khusus Hari Ini Aktif: Mode Kustom (${pagi} Guru Pagi, ${siang} Guru Siang)`,
                     detail: `Kegiatan: ${ov.reason || 'Kustom Per-Guru'} • Besok otomatis kembali ke rotasi normal masing-masing guru.`,
                     badgeText: `${pagi} Pagi • ${siang} Siang`,
                     icon: '🔀',
                     isSiang: false,
                     isCustom: true
                   }
                 }
                 const isSiang = ov.targetShiftId === 'shift-genap' || String(ov.targetShiftId || '').toLowerCase().includes('siang')
                 const scopeLabel = ov.targetScope === 'selected' ? `${(ov.targetTeacherIds || []).length} Guru Terpilih` : 'Seluruh Guru'
                 return {
                   title: `Penyesuaian Hari Ini Aktif: ${scopeLabel} Disetel ${isSiang ? 'Masuk Siang' : 'Masuk Pagi'}`,
                   detail: `Kegiatan: ${ov.reason || (isSiang ? 'Semua Masuk Siang' : 'Semua Masuk Pagi')} • Besok otomatis kembali ke rotasi normal masing-masing guru.`,
                   badgeText: isSiang ? 'Masuk Siang' : 'Masuk Pagi',
                   icon: isSiang ? '⛅' : '☀️',
                   isSiang,
                   isCustom: false
                 }
               }

               const todaySummary = getOverrideSummary(todayOverride)

               return (
                 <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1rem' }}>
                   {todayOverride && todaySummary && (
                     <div style={{
                       background: todaySummary.isCustom 
                         ? 'linear-gradient(135deg, #EEF2FF 0%, #E0F2FE 100%)' 
                         : (todaySummary.isSiang 
                           ? 'linear-gradient(135deg, #E0F2FE 0%, #F0F9FF 100%)' 
                           : 'linear-gradient(135deg, #FEF3C7 0%, #FFFBEB 100%)'),
                       border: todaySummary.isCustom ? '1.5px solid #6366F1' : (todaySummary.isSiang ? '1.5px solid #0284C7' : '1.5px solid #F59E0B'),
                       borderRadius: '16px',
                       padding: '1rem 1.25rem',
                       display: 'flex',
                       alignItems: 'center',
                       justifyContent: 'space-between',
                       flexWrap: 'wrap',
                       gap: '0.75rem',
                       boxShadow: todaySummary.isCustom ? '0 4px 15px rgba(99, 102, 241, 0.15)' : (todaySummary.isSiang ? '0 4px 15px rgba(2, 132, 199, 0.15)' : '0 4px 15px rgba(245, 158, 11, 0.15)')
                     }}>
                       <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                         <div style={{ 
                           width: '40px', 
                           height: '40px', 
                           borderRadius: '12px', 
                           background: todaySummary.isCustom ? '#E0E7FF' : (todaySummary.isSiang ? '#BAE6FD' : '#FDE68A'), 
                            display: 'flex', 
                           alignItems: 'center', 
                           justifyContent: 'center', 
                           fontSize: '1.3rem' 
                         }}>
                           {todaySummary.icon}
                         </div>
                         <div>
                           <div style={{ fontSize: '0.92rem', fontWeight: 800, color: todaySummary.isCustom ? '#3730A3' : (todaySummary.isSiang ? '#0369A1' : '#92400E') }}>
                             {todaySummary.title}
                           </div>
                           <div style={{ fontSize: '0.78rem', color: todaySummary.isCustom ? '#4338CA' : (todaySummary.isSiang ? '#0284C7' : '#B45309') }}>
                             {todaySummary.detail}
                           </div>
                         </div>
                       </div>
                       <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                         <button
                           type="button"
                           onClick={() => handleOpenSpecialShiftModal(todayStr)}
                           style={{
                             padding: '0.45rem 0.95rem',
                             background: '#FFFFFF',
                             color: '#4F46E5',
                             border: '1.5px solid #C7D2FE',
                             borderRadius: '10px',
                             fontSize: '0.78rem',
                             fontWeight: 800,
                             cursor: 'pointer',
                             boxShadow: '0 2px 6px rgba(79, 70, 229, 0.1)'
                           }}
                         >
                           ✏️ Edit Hari Ini
                         </button>
                         <button
                           type="button"
                           onClick={() => handleRemoveSpecialShift(todayStr)}
                           style={{
                             padding: '0.45rem 0.95rem',
                             background: '#FFFFFF',
                             color: '#DC2626',
                             border: '1.5px solid #FECACA',
                             borderRadius: '10px',
                             fontSize: '0.78rem',
                             fontWeight: 800,
                             cursor: 'pointer',
                             boxShadow: '0 2px 6px rgba(220, 38, 38, 0.1)'
                           }}
                         >
                           Batalkan Hari Ini
                         </button>
                       </div>
                     </div>
                   )}

                   {upcomingDates.length > 0 && (
                     <div style={{
                       background: '#F0FDF4',
                       border: '1px solid #BBF7D0',
                       borderRadius: '12px',
                       padding: '0.75rem 1rem',
                       display: 'flex',
                       alignItems: 'center',
                       justifyContent: 'space-between',
                       flexWrap: 'wrap',
                       gap: '0.5rem'
                     }}>
                       <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                         <Calendar size={16} color="#16A34A" />
                         <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#166534' }}>
                           Jadwal Khusus Terjadwal Mendatang:
                         </span>
                         <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                           {upcomingDates.map(dateKey => {
                             const item = overrides[dateKey]
                             const itemSummary = getOverrideSummary(item)
                             return (
                               <span
                                 key={dateKey}
                                 style={{
                                   display: 'inline-flex',
                                   alignItems: 'center',
                                   gap: '6px',
                                   background: '#DCFCE7',
                                   color: '#15803D',
                                   border: '1px solid #86EFAC',
                                   padding: '2px 8px',
                                   borderRadius: '6px',
                                   fontSize: '0.74rem',
                                   fontWeight: 700
                                 }}
                               >
                                 <span 
                                   style={{ cursor: 'pointer' }}
                                   onClick={() => handleOpenSpecialShiftModal(dateKey)}
                                   title="Klik untuk melihat atau mengedit jadwal tanggal ini"
                                 >
                                   {dateKey} ({itemSummary?.badgeText || item?.reason || 'Khusus'})
                                 </span>
                                 <button
                                   type="button"
                                   onClick={() => handleRemoveSpecialShift(dateKey)}
                                   title="Hapus jadwal penyesuaian ini"
                                   style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center' }}
                                 >
                                   <X size={12} />
                                 </button>
                               </span>
                             )
                           })}
                         </div>
                       </div>
                     </div>
                   )}

                    {/* Status Setel Jam Pulang Khusus (Admin) */}
                    {(() => {
                      const clockOutOverrides = shiftSystem.dailyClockOutOverrides || {}
                      const todayClockOut = clockOutOverrides[todayStr]
                      const upcomingClockOutDates = Object.keys(clockOutOverrides)
                        .filter(d => d > todayStr)
                        .sort()

                      const formatScopeText = (ov) => {
                        if (!ov) return ''
                        if (ov.targetScope === 'shift') {
                          const sName = shiftSystem.shifts?.[ov.targetShiftId]?.name || ov.targetShiftId
                          return `Khusus ${sName}`
                        }
                        if (ov.targetScope === 'selected') {
                          return `${(ov.targetTeacherIds || []).length} Pegawai Terpilih`
                        }
                        return 'Seluruh Pegawai'
                      }

                      return (
                        <>
                          {todayClockOut && (
                            <div style={{
                              background: 'linear-gradient(135deg, #ECFDF5 0%, #F0FDF4 100%)',
                              border: '1.5px solid #10B981',
                              borderRadius: '16px',
                              padding: '1rem 1.25rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: '0.75rem',
                              boxShadow: '0 4px 15px rgba(16, 185, 129, 0.12)'
                            }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{
                                  width: '40px',
                                  height: '40px',
                                  borderRadius: '12px',
                                  background: '#D1FAE5',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: '#047857'
                                }}>
                                  <Clock size={20} />
                                </div>
                                <div>
                                  <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#065F46' }}>
                                    Setel Jam Pulang Khusus Aktif Hari Ini: {todayClockOut.customJamPulang} WITA
                                  </div>
                                  <div style={{ fontSize: '0.78rem', color: '#047857' }}>
                                    Sasaran: {formatScopeText(todayClockOut)} • Besok otomatis kembali ke jam pulang normal.
                                  </div>
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenCustomClockOutModal(todayStr)}
                                  style={{
                                    padding: '0.45rem 0.95rem',
                                    background: '#FFFFFF',
                                    color: '#047857',
                                    border: '1.5px solid #A7F3D0',
                                    borderRadius: '10px',
                                    fontSize: '0.78rem',
                                    fontWeight: 800,
                                    cursor: 'pointer'
                                  }}
                                >
                                  ✏️ Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCustomClockOut(todayStr)}
                                  style={{
                                    padding: '0.45rem 0.95rem',
                                    background: '#FFFFFF',
                                    color: '#DC2626',
                                    border: '1.5px solid #FECACA',
                                    borderRadius: '10px',
                                    fontSize: '0.78rem',
                                    fontWeight: 800,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Batalkan
                                </button>
                              </div>
                            </div>
                          )}

                          {upcomingClockOutDates.length > 0 && (
                            <div style={{
                              background: '#ECFDF5',
                              border: '1px solid #A7F3D0',
                              borderRadius: '12px',
                              padding: '0.75rem 1rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: '0.5rem'
                            }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <Clock size={16} color="#059669" />
                                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#065F46' }}>
                                  Setel Jam Pulang Khusus Terjadwal:
                                </span>
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                  {upcomingClockOutDates.map(dateKey => {
                                    const item = clockOutOverrides[dateKey]
                                    return (
                                      <span
                                        key={dateKey}
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '6px',
                                          background: '#D1FAE5',
                                          color: '#065F46',
                                          border: '1px solid #6EE7B7',
                                          padding: '2px 8px',
                                          borderRadius: '6px',
                                          fontSize: '0.74rem',
                                          fontWeight: 700
                                        }}
                                      >
                                        <span
                                          style={{ cursor: 'pointer' }}
                                          onClick={() => handleOpenCustomClockOutModal(dateKey)}
                                          title="Klik untuk melihat atau mengedit jam pulang tanggal ini"
                                        >
                                          {dateKey} ({item.customJamPulang} • {formatScopeText(item)})
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveCustomClockOut(dateKey)}
                                          title="Batalkan jam pulang khusus tanggal ini"
                                          style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center' }}
                                        >
                                          <X size={12} />
                                        </button>
                                      </span>
                                    )
                                  })}
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      )
                    })()}
                 </div>
               )
             })()}

             {/* Banner Pekan Berjalan */}
             <div style={{
                background: 'linear-gradient(135deg, #EEF2FF 0%, #E0E7FF 100%)',
                border: '1.5px solid #C7D2FE',
                borderRadius: '16px',
                padding: '1rem 1.25rem',
                marginBottom: '1.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '1rem'
             }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.25rem' }}>
                    <Calendar size={18} color="#4338CA" />
                    <span style={{ fontSize: '0.9rem', fontWeight: 800, color: '#3730A3' }}>
                      Status Kalender Pekan Ini: Minggu Ke-{getIsoWeekNumber()} ({isOddWeek() ? 'Pekan Ganjil' : 'Pekan Genap'})
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#4B5563' }}>
                    Guru dengan pengaturan <strong>Rolling Mingguan</strong> otomatis mengikuti giliran {isOddWeek() ? (shiftSystem.shifts?.['shift-ganjil']?.name || 'Pekan Ganjil') : (shiftSystem.shifts?.['shift-genap']?.name || 'Pekan Genap')} hari ini.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {(() => {
                    const shiftsMap = shiftSystem.shifts && Object.keys(shiftSystem.shifts).length > 0 ? shiftSystem.shifts : DEFAULT_SHIFTS
                    const shiftsList = Object.values(shiftsMap)
                    const todayName = getIndonesianDayName()

                    return shiftsList.map((s, idx) => {
                      const rule = (todayName !== 'Minggu' ? s.rules?.[todayName] : null) || s.rules?.['Senin'] || {
                        jamMasuk: idx === 1 ? '10:00' : '07:00',
                        jamPulang: idx === 1 ? '17:00' : '14:00'
                      }
                      const isGenap = s.id === 'shift-genap' || idx % 2 === 1
                      const jamMasuk = rule.jamMasuk || (isGenap ? '10:00' : '07:00')
                      const jamPulang = rule.jamPulang || (isGenap ? '17:00' : '14:00')
                      const shiftDisplayName = s.name || (isGenap ? 'Shift Genap' : 'Shift Ganjil')

                      return (
                        <span
                          key={s.id || idx}
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '4px 10px',
                            borderRadius: '8px',
                            background: isGenap ? '#FFFBEB' : '#ECFDF5',
                            color: isGenap ? '#D97706' : '#059669',
                            border: isGenap ? '1px solid #FDE68A' : '1px solid #A7F3D0' 
                          }}
                        >
                          {shiftDisplayName}: {jamMasuk} - {jamPulang}
                        </span>
                      )
                    })
                  })()}
                </div>
             </div>

             {/* SUB-TAB 1: PLOTTING SHIFT GURU */}
             {shiftAdminSubTab === 'plotting' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: '1rem' }}>
                  {filteredPegawai.map(p => {
                    const assign = shiftSystem.assignments?.[p.id] || { mode: 'fixed', fixedShiftId: 'shift-ganjil' }
                    const mode = assign.mode || 'fixed'
                    const sGanjil = shiftSystem.shifts?.['shift-ganjil']
                    const sGenap = shiftSystem.shifts?.['shift-genap']
                    let label = sGanjil?.name || 'Shift Ganjil'
                    let badgeColor = '#059669'
                    let badgeBg = '#ECFDF5'
                    let badgeBorder = '#A7F3D0'

                    if (mode === 'fixed') {
                      const sObj = shiftSystem.shifts?.[assign.fixedShiftId || 'shift-ganjil']
                      label = sObj?.name || (assign.fixedShiftId === 'shift-genap' ? (sGenap?.name || 'Shift Genap') : (sGanjil?.name || 'Shift Ganjil'))
                      if (assign.fixedShiftId === 'shift-genap') {
                        badgeColor = '#D97706'
                        badgeBg = '#FFFBEB'
                        badgeBorder = '#FDE68A'
                      }
                    } else if (mode === 'rolling_weekly') {
                      label = 'Rotasi Mingguan (' + (sGanjil?.name || 'Ganjil') + ' & ' + (sGenap?.name || 'Genap') + ')'
                      badgeColor = '#4F46E5'
                      badgeBg = '#EEF2FF'
                      badgeBorder = '#C7D2FE'
                    } else if (mode === 'custom_days') {
                      label = 'Jadwal Harian Khusus'
                      badgeColor = '#7C3AED'
                      badgeBg = '#F5F3FF'
                      badgeBorder = '#DDD6FE'
                    } else if (mode === 'rolling_flexible') {
                      label = 'Rotasi Fleksibel'
                      badgeColor = '#0284C7'
                      badgeBg = '#F0F9FF'
                      badgeBorder = '#BAE6FD'
                    }

                    const todayResolved = resolveTeacherShiftForDate({
                      teacherId: p.id,
                      date: new Date(),
                      shifts: shiftSystem.shifts || DEFAULT_SHIFTS,
                      assignments: shiftSystem.assignments || {},
                      dailyShiftOverrides: shiftSystem.dailyShiftOverrides || {},
                      dailyClockOutOverrides: shiftSystem.dailyClockOutOverrides || {}
                    })
                    const isTodaySiang = todayResolved?.shiftId === 'shift-genap' || String(todayResolved?.shiftName || '').toLowerCase().includes('siang')

                    return (
                      <div key={p.id} className="card" style={{ padding: '1.15rem', borderRadius: '16px', background: 'white', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.75rem' }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem' }}>
                            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>{p.full_name || p.email}</h4>
                            <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: badgeBg, color: badgeColor, border: `1px solid ${badgeBorder}` }}>
                              {label}
                            </span>
                          </div>
                          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            {p.jabatan || 'Guru'} {p.nip ? `• NIP: ${p.nip}` : ''}
                          </p>

                          {/* Indikator Shift Aktif Hari Ini (Mendukung Penyesuaian Harian Khusus) */}
                          {todayResolved?.isSpecialDailyOverride ? (
                            <div style={{
                              marginTop: '0.65rem',
                              padding: '0.5rem 0.75rem',
                              borderRadius: '10px',
                              background: isTodaySiang ? '#E0F2FE' : '#FEF3C7',
                              border: isTodaySiang ? '1.5px solid #0284C7' : '1.5px solid #F59E0B',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: '6px'
                            }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '1rem' }}>{isTodaySiang ? '⛅' : '☀️'}</span>
                                <div>
                                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: isTodaySiang ? '#0369A1' : '#92400E' }}>
                                    Hari Ini: {todayResolved.shiftName} ({todayResolved.jamMasuk} - {todayResolved.jamPulang})
                                  </div>
                                  <div style={{ fontSize: '0.68rem', color: isTodaySiang ? '#0284C7' : '#B45309' }}>
                                    Khusus: {todayResolved.specialReason || 'Penyesuaian Tanggal'}
                                  </div>
                                </div>
                              </div>
                              <span style={{
                                fontSize: '0.66rem',
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: '6px',
                                background: '#FFFFFF',
                                color: isTodaySiang ? '#0369A1' : '#B45309',
                                border: isTodaySiang ? '1px solid #BAE6FD' : '1px solid #FDE68A'
                              }}>
                                Aktif Hari Ini
                              </span>
                            </div>
                          ) : (
                            <div style={{
                              marginTop: '0.5rem',
                              fontSize: '0.72rem',
                              color: '#64748B',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}>
                              <span>Shift Aktif Hari Ini:</span>
                              <strong style={{ color: isTodaySiang ? '#D97706' : '#059669' }}>
                                {todayResolved?.shiftName || 'Shift'} ({todayResolved?.jamMasuk || '07:00'} - {todayResolved?.jamPulang || '14:00'})
                              </strong>
                            </div>
                          )}
                        </div>

                        <div style={{ paddingTop: '0.75rem', borderTop: '1px solid #F1F5F9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.74rem', color: '#64748B' }}>
                            Mode: <strong>{mode === 'rolling_flexible' ? 'Rotasi Fleksibel' : (mode === 'rolling_weekly' ? 'Rolling Otomatis' : (mode === 'custom_days' ? 'Custom Hari' : 'Tetap'))}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingShiftTeacher(p)}
                            style={{
                              padding: '0.45rem 0.9rem',
                              borderRadius: '8px',
                              background: '#4F46E5',
                              color: 'white',
                              border: 'none',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <Clock size={13} />
                            <span>Atur Shift</span>
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
             )}

             {/* SUB-TAB 2: MASTER JAM SHIFT SEKOLAH */}
             {shiftAdminSubTab === 'master' && (
                <div className="card" style={{ background: 'white', border: 'none', padding: '1.5rem', borderRadius: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.5rem' }}>
                    <Clock size={20} color="#4F46E5" />
                    <h4 style={{ fontSize: '1.05rem', margin: 0, fontWeight: 800 }}>Master Shift & Jam Kerja Sekolah</h4>
                  </div>
                  <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1.25rem', lineHeight: '1.5' }}>
                    Atur jam masuk, jam pulang, dan toleransi keterlambatan untuk masing-masing shift. Hari <strong>Kamis, Jumat, dan Sabtu</strong> dapat diatur dengan jam berbeda sesuai operasional sekolah.
                  </p>

                  {/* Tab Pemilihan Shift */}
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                    {Object.values(shiftSystem.shifts || {}).map(s => {
                      const isActive = activeShiftSettingId === s.id
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setActiveShiftSettingId(s.id)}
                          style={{
                            padding: '0.55rem 1.1rem',
                            borderRadius: '12px',
                            border: isActive ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                            background: isActive ? '#EEF2FF' : '#F8FAFC',
                            color: isActive ? '#4338CA' : '#475569',
                            fontWeight: 700,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <Clock size={14} />
                          <span>{s.name}</span>
                          <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '6px', background: isActive ? '#4F46E5' : '#E2E8F0', color: isActive ? 'white' : '#64748B' }}>
                            {s.code || s.id}
                          </span>
                        </button>
                      )
                    })}

                    <button
                      type="button"
                      onClick={() => {
                        const shiftName = prompt('Masukkan nama shift baru (contoh: Shift Sore / Shift Khusus):')
                        if (!shiftName || !shiftName.trim()) return
                        const newId = 'shift-' + Date.now().toString(36)
                        const newShift = {
                          id: newId,
                          name: shiftName.trim(),
                          code: shiftName.trim().substring(0, 6).toUpperCase(),
                          description: `Shift Tambahan: ${shiftName.trim()}`,
                          rules: {
                            'Senin':  { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00' },
                            'Selasa': { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00' },
                            'Rabu':   { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00' },
                            'Kamis':  { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00' },
                            'Jumat':  { jamMasuk: '07:00', toleransi: 15, jamPulang: '11:30' },
                            'Sabtu':  { jamMasuk: '07:00', toleransi: 15, jamPulang: '12:30' },
                            'Minggu': { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00', libur: true }
                          }
                        }
                        setShiftSystem(prev => ({
                          ...prev,
                          shifts: { ...(prev.shifts || {}), [newId]: newShift }
                        }))
                        setActiveShiftSettingId(newId)
                      }}
                      style={{
                        padding: '0.55rem 1rem',
                        borderRadius: '12px',
                        border: '1.5px dashed #94A3B8',
                        background: 'transparent',
                        color: '#475569',
                        fontWeight: 700,
                        fontSize: '0.82rem',
                        cursor: 'pointer'
                      }}
                    >
                      + Tambah Shift Baru
                    </button>
                  </div>

                  {/* Form Detail Shift Aktif (Terisolasi per-Shift dengan key={activeShiftSettingId}) */}
                  {(() => {
                    const activeId = activeShiftSettingId || 'shift-ganjil'
                    const currShift = shiftSystem.shifts?.[activeId] || (DEFAULT_SHIFTS[activeId] ? JSON.parse(JSON.stringify(DEFAULT_SHIFTS[activeId])) : JSON.parse(JSON.stringify(DEFAULT_SHIFTS['shift-ganjil'])))
                    const daysList = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
                    const isGenap = activeId === 'shift-genap'

                    return (
                      <form
                        key={activeId}
                        onSubmit={async (e) => {
                          e.preventDefault()
                          setLoadingData(true)
                          const formData = new FormData(e.target)
                          const targetShiftId = activeId
                          const shiftName = formData.get('nama_shift')?.toString().trim() || currShift.name
                          const shiftCode = formData.get('code_shift')?.toString().trim() || currShift.code || ''
                          const shiftDesc = formData.get('desc_shift')?.toString().trim() || currShift.description || ''

                          const newRules = {}
                          daysList.forEach(day => {
                            newRules[day] = {
                              jamMasuk: formData.get(`masuk_${day}`) || (isGenap ? '10:00' : '07:00'),
                              toleransi: parseInt(formData.get(`toleransi_${day}`)) || 15,
                              jamPulang: formData.get(`pulang_${day}`) || (isGenap ? '17:00' : '14:00')
                            }
                          })

                          const updatedShift = {
                            id: targetShiftId,
                            name: shiftName,
                            code: shiftCode,
                            description: shiftDesc,
                            rules: newRules
                          }

                          // Salin seluruh shift yang ada dengan deep-clone agar perubahan tidak saling mempengaruhi
                          const prevShifts = JSON.parse(JSON.stringify(shiftSystem.shifts || DEFAULT_SHIFTS))
                          const newShifts = {
                            ...prevShifts,
                            [targetShiftId]: updatedShift
                          }

                          try {
                            await saveShiftSystemData({
                              shifts: newShifts,
                              assignments: shiftSystem.assignments
                            }, supabase)
                            setShiftSystem(prev => ({ ...prev, shifts: newShifts }))
                            alert(`Jadwal ${shiftName} berhasil disimpan secara terpisah!`)
                          } catch (err) {
                            alert('Gagal menyimpan shift: ' + err.message)
                          } finally {
                            setLoadingData(false)
                          }
                        }}
                      >
                        {/* Indikator Shift yang Sedang Diedit */}
                        <div style={{
                          background: isGenap ? '#FFFBEB' : '#ECFDF5',
                          border: `1.5px solid ${isGenap ? '#FDE68A' : '#A7F3D0'}`,
                          borderRadius: '12px',
                          padding: '0.75rem 1rem',
                          marginBottom: '1.25rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '0.5rem'
                        }}>
                          <div>
                            <span style={{ fontSize: '0.7rem', fontWeight: 700, color: isGenap ? '#B45309' : '#047857', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                              Sedang Mengatur Jadwal Khusus:
                            </span>
                            <h4 style={{ margin: '2px 0 0 0', fontSize: '0.98rem', fontWeight: 800, color: isGenap ? '#92400E' : '#065F46' }}>
                              {currShift.name} ({currShift.code || currShift.id})
                            </h4>
                          </div>
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '3px 9px', borderRadius: '8px', background: 'white', color: isGenap ? '#D97706' : '#059669', border: `1px solid ${isGenap ? '#FDE68A' : '#A7F3D0'}` }}>
                            ID: {activeId}
                          </span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
                          <div className="input-group">
                            <label className="input-label" style={{ fontSize: '0.8rem', fontWeight: 700 }}>Nama Shift</label>
                            <input
                              type="text"
                              name="nama_shift"
                              className="input"
                              defaultValue={currShift.name}
                              key={'name_' + activeId}
                              required
                            />
                          </div>
                          <div className="input-group">
                            <label className="input-label" style={{ fontSize: '0.8rem', fontWeight: 700 }}>Kode Singkatan (Contoh: GANJIL / GENAP)</label>
                            <input
                              type="text"
                              name="code_shift"
                              className="input"
                              defaultValue={currShift.code || ''}
                              key={'code_' + activeId}
                              required
                            />
                          </div>
                        </div>

                        {/* Matriks Hari: Senin s.d. Sabtu */}
                        <div style={{ border: '1px solid #E2E8F0', borderRadius: '14px', overflow: 'hidden', marginBottom: '1.25rem' }}>
                          <div style={{ background: '#F8FAFC', padding: '0.65rem 1rem', borderBottom: '1px solid #E2E8F0', fontWeight: 800, fontSize: '0.82rem', color: '#1E293B', display: 'flex', justifyContent: 'space-between' }}>
                            <span>Tabel Jam ({currShift.name})</span>
                            <span style={{ fontSize: '0.75rem', color: '#64748B' }}>Tersimpan Mandiri Khusus {currShift.name}</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            {daysList.map((day, idx) => {
                              const defaultDayRule = DEFAULT_SHIFTS[activeId]?.rules?.[day] || { jamMasuk: isGenap ? '10:00' : '07:00', toleransi: 15, jamPulang: isGenap ? '17:00' : '14:00' }
                              const r = currShift.rules?.[day] || defaultDayRule
                              return (
                                <div
                                  key={activeId + '_' + day}
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: '1.2fr 1fr 1fr 1fr',
                                    gap: '0.65rem',
                                    alignItems: 'center',
                                    padding: '0.65rem 1rem',
                                    background: idx % 2 === 0 ? 'white' : '#FBFCFD',
                                    borderBottom: idx === daysList.length - 1 ? 'none' : '1px solid #F1F5F9'
                                  }}
                                >
                                  <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1E293B' }}>
                                    {day}
                                    {day === 'Kamis' && <span style={{ display: 'block', fontSize: '0.68rem', color: '#6366F1' }}>Beda Jam</span>}
                                    {day === 'Jumat' && <span style={{ display: 'block', fontSize: '0.68rem', color: '#10B981' }}>Jumat Pendek</span>}
                                  </div>
                                  <div>
                                    <label style={{ fontSize: '0.65rem', color: '#64748B', display: 'block', fontWeight: 600 }}>Jam Masuk</label>
                                    <input
                                      type="time"
                                      name={`masuk_${day}`}
                                      className="input"
                                      defaultValue={r.jamMasuk || (isGenap ? '10:00' : '07:00')}
                                      key={'masuk_' + activeId + '_' + day}
                                      style={{ padding: '0.4rem 0.5rem', fontSize: '0.8rem' }}
                                      required
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: '0.65rem', color: '#64748B', display: 'block', fontWeight: 600 }}>Toleransi (Menit)</label>
                                    <input
                                      type="number"
                                      name={`toleransi_${day}`}
                                      className="input"
                                      defaultValue={r.toleransi ?? 15}
                                      key={'tol_' + activeId + '_' + day}
                                      min="0"
                                      max="60"
                                      style={{ padding: '0.4rem 0.5rem', fontSize: '0.8rem' }}
                                      required
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: '0.65rem', color: '#64748B', display: 'block', fontWeight: 600 }}>Jam Pulang</label>
                                    <input
                                      type="time"
                                      name={`pulang_${day}`}
                                      className="input"
                                      defaultValue={r.jamPulang || (isGenap ? '17:00' : '14:00')}
                                      key={'pulang_' + activeId + '_' + day}
                                      style={{ padding: '0.4rem 0.5rem', fontSize: '0.8rem' }}
                                      required
                                    />
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="submit"
                            className="btn btn-primary"
                            style={{
                              flex: 1.5,
                              padding: '0.85rem',
                              background: isGenap ? '#D97706' : '#059669',
                              color: 'white',
                              fontWeight: 700,
                              borderRadius: '12px'
                            }}
                          >
                            💾 Simpan Pengaturan {currShift.name} Saja
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              if (window.confirm(`Kembalikan jam ${currShift.name} ke setelan bawaan (${isGenap ? '10:00 - 17:00' : '07:00 - 14:00'})? Shift lainnya tidak akan diubah.`)) {
                                const prevShifts = JSON.parse(JSON.stringify(shiftSystem.shifts || DEFAULT_SHIFTS))
                                prevShifts[activeId] = JSON.parse(JSON.stringify(DEFAULT_SHIFTS[activeId] || DEFAULT_SHIFTS['shift-ganjil']))
                                
                                await saveShiftSystemData({
                                  shifts: prevShifts,
                                  assignments: shiftSystem.assignments
                                }, supabase)
                                setShiftSystem(prev => ({ ...prev, shifts: prevShifts }))
                                alert(`Jam ${currShift.name} berhasil dikembalikan ke standar bawaan!`)
                              }
                            }}
                            className="btn"
                            style={{ padding: '0.85rem 1rem', background: '#F1F5F9', color: '#475569', borderRadius: '12px', fontSize: '0.8rem', fontWeight: 600 }}
                          >
                            🔄 Reset {currShift.name} Saja
                          </button>
                        </div>
                      </form>
                    )
                  })()}
                </div>
             )}
          </div>
        )}

        {/* MODAL ATUR SHIFT & ROTASI PEGAWAI */}
        {editingShiftTeacher && (() => {
          const teacherId = editingShiftTeacher.id
          const currentAssign = shiftSystem.assignments?.[teacherId] || {
            mode: 'fixed',
            fixedShiftId: 'shift-ganjil'
          }
          const currentMode = currentAssign.mode || 'fixed'
          const currentRolling = currentAssign.rollingConfig || {
            oddWeek: { monWed: 'shift-ganjil', thuSat: 'shift-genap' },
            evenWeek: { monWed: 'shift-genap', thuSat: 'shift-ganjil' }
          }
          const currentCustomDays = currentAssign.customDaysConfig || {}
          const currentFlexibleDays = currentAssign.flexibleDaysConfig || currentAssign.rollingConfig?.flexibleDaysConfig || {}
          const oddNow = isOddWeek()
          const weekNum = getIsoWeekNumber()
          const availableShifts = Object.values(shiftSystem.shifts || {})

          return (
            <div style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0,0,0,0.55)',
              backdropFilter: 'blur(3px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
              zIndex: 9999
            }}>
              <div className="card" style={{ maxWidth: '520px', width: '100%', maxHeight: '90vh', overflowY: 'auto', background: 'white', borderRadius: '20px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <h3 style={{ fontSize: '1.1rem', margin: 0, fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Clock size={18} color="#4F46E5" /> Atur Shift & Rotasi Pegawai
                    </h3>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                      {editingShiftTeacher.full_name || editingShiftTeacher.email} {editingShiftTeacher.nip ? `• NIP: ${editingShiftTeacher.nip}` : ''}
                    </p>
                  </div>
                  <button onClick={() => setEditingShiftTeacher(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8' }}>
                    <X size={20} />
                  </button>
                </div>

                <form onSubmit={async (e) => {
                  e.preventDefault()
                  setSavingShift(true)
                  const formData = new FormData(e.target)
                  const mode = formData.get('shift_mode') || 'fixed'
                  let assignmentData = { mode }

                  if (mode === 'fixed') {
                    assignmentData.fixedShiftId = formData.get('fixed_shift_id') || 'shift-ganjil'
                  } else if (mode === 'rolling_weekly') {
                    assignmentData.rollingConfig = {
                      oddWeek: {
                        monWed: formData.get('odd_mon_wed') || 'shift-ganjil',
                        thuSat: formData.get('odd_thu_sat') || 'shift-genap'
                      },
                      evenWeek: {
                        monWed: formData.get('even_mon_wed') || 'shift-genap',
                        thuSat: formData.get('even_thu_sat') || 'shift-ganjil'
                      }
                    }
                  } else if (mode === 'custom_days') {
                    assignmentData.customDaysConfig = {
                      'Senin': formData.get('custom_Senin') || 'shift-ganjil',
                      'Selasa': formData.get('custom_Selasa') || 'shift-ganjil',
                      'Rabu': formData.get('custom_Rabu') || 'shift-ganjil',
                      'Kamis': formData.get('custom_Kamis') || 'shift-ganjil',
                      'Jumat': formData.get('custom_Jumat') || 'shift-ganjil',
                      'Sabtu': formData.get('custom_Sabtu') || 'shift-ganjil'
                    }
                  } else if (mode === 'rolling_flexible') {
                    const flexDays = {
                      'Senin': formData.get('flexible_Senin') || 'shift-ganjil',
                      'Selasa': formData.get('flexible_Selasa') || 'shift-ganjil',
                      'Rabu': formData.get('flexible_Rabu') || 'shift-ganjil',
                      'Kamis': formData.get('flexible_Kamis') || 'shift-genap',
                      'Jumat': formData.get('flexible_Jumat') || 'shift-ganjil',
                      'Sabtu': formData.get('flexible_Sabtu') || 'shift-genap'
                    }
                    assignmentData.flexibleDaysConfig = flexDays
                    assignmentData.rollingConfig = {
                      flexibleDaysConfig: flexDays
                    }
                  }

                  try {
                    await saveTeacherShiftAssignment({
                      teacherId,
                      assignmentData,
                      supabase
                    })
                    const isKepsekTeacher = editingShiftTeacher.role === 'kepsek' || 
                                           editingShiftTeacher.penugasan_tipe === 'kepsek' ||
                                           (editingShiftTeacher.jabatan || '').toLowerCase().includes('kepala sekolah') ||
                                           teacherId === 'kepsek-active-id';
                    if (isKepsekTeacher) {
                      await saveTeacherShiftAssignment({
                        teacherId: 'kepsek-active-id',
                        assignmentData,
                        supabase
                      }).catch(() => {})
                    }
                    setShiftSystem(prev => ({
                      ...prev,
                      assignments: {
                        ...(prev.assignments || {}),
                        [teacherId]: {
                          teacherId,
                          ...assignmentData,
                          updatedAt: new Date().toISOString()
                        },
                        ...(isKepsekTeacher ? {
                          'kepsek-active-id': {
                            teacherId: 'kepsek-active-id',
                            ...assignmentData,
                            updatedAt: new Date().toISOString()
                          }
                        } : {})
                      }
                    }))
                    alert(`Jadwal shift untuk ${editingShiftTeacher.full_name || editingShiftTeacher.email} berhasil disimpan!`)
                    setEditingShiftTeacher(null)
                  } catch (err) {
                    alert('Gagal menyimpan shift: ' + err.message)
                  } finally {
                    setSavingShift(false)
                  }
                }}>
                  {/* Info Status Kalender Pekan Berjalan */}
                  <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', padding: '0.65rem 0.85rem', borderRadius: '12px', fontSize: '0.75rem', color: '#475569', marginBottom: '1.15rem' }}>
                    📅 <strong>Kalender Pekan Ini:</strong> Minggu Ke-{weekNum} ({oddNow ? 'Pekan Ganjil' : 'Pekan Genap'}). Sistem otomatis menerapkan jam masuk sesuai giliran pekan ini.
                  </div>

                  {/* Pilihan Mode Shift */}
                  <div className="input-group" style={{ marginBottom: '1rem' }}>
                    <label className="input-label" style={{ fontWeight: 700 }}>Tipe Penjadwalan Shift</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '8px' }}>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1.5px solid #E2E8F0', background: '#FAFAFA', cursor: 'pointer' }}>
                        <input 
                          type="radio" 
                          name="shift_mode" 
                          value="fixed" 
                          defaultChecked={currentMode === 'fixed'}
                          onChange={() => {
                            const sf = document.getElementById('sec-fixed')
                            const sr = document.getElementById('sec-rolling')
                            const sc = document.getElementById('sec-custom')
                            const sflx = document.getElementById('sec-flexible')
                            if (sf) sf.style.display = 'block'
                            if (sr) sr.style.display = 'none'
                            if (sc) sc.style.display = 'none'
                            if (sflx) sflx.style.display = 'none'
                          }}
                          style={{ marginTop: '2px' }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1E293B' }}>1. Shift Tetap (Non-Rolling)</div>
                          <div style={{ fontSize: '0.74rem', color: '#64748B' }}>Masuk pada shift yang sama setiap hari (misal: selalu {shiftSystem.shifts?.['shift-ganjil']?.name || 'Shift Ganjil'}).</div>
                        </div>
                      </label>

                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1.5px solid #C7D2FE', background: '#F5F3FF', cursor: 'pointer' }}>
                        <input 
                          type="radio" 
                          name="shift_mode" 
                          value="rolling_weekly" 
                          defaultChecked={currentMode === 'rolling_weekly'}
                          onChange={() => {
                            const sf = document.getElementById('sec-fixed')
                            const sr = document.getElementById('sec-rolling')
                            const sc = document.getElementById('sec-custom')
                            const sflx = document.getElementById('sec-flexible')
                            if (sf) sf.style.display = 'none'
                            if (sr) sr.style.display = 'block'
                            if (sc) sc.style.display = 'none'
                            if (sflx) sflx.style.display = 'none'
                          }}
                          style={{ marginTop: '2px' }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#4338CA' }}>2. Rotasi Mingguan Otomatis (Pekan Ganjil & Pekan Genap) ⭐</div>
                          <div style={{ fontSize: '0.74rem', color: '#4B5563' }}>Bergantian otomatis tiap minggu: Senin-Rabu vs Kamis-Sabtu (cocok untuk Guru Mapel Agama, PJOK, dll).</div>
                        </div>
                      </label>

                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1.5px solid #E2E8F0', background: '#FAFAFA', cursor: 'pointer' }}>
                        <input 
                          type="radio" 
                          name="shift_mode" 
                          value="custom_days" 
                          defaultChecked={currentMode === 'custom_days'}
                          onChange={() => {
                            const sf = document.getElementById('sec-fixed')
                            const sr = document.getElementById('sec-rolling')
                            const sc = document.getElementById('sec-custom')
                            const sflx = document.getElementById('sec-flexible')
                            if (sf) sf.style.display = 'none'
                            if (sr) sr.style.display = 'none'
                            if (sc) sc.style.display = 'block'
                            if (sflx) sflx.style.display = 'none'
                          }}
                          style={{ marginTop: '2px' }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1E293B' }}>3. Jadwal Khusus Per-Hari</div>
                          <div style={{ fontSize: '0.74rem', color: '#64748B' }}>Atur shift yang berbeda secara spesifik untuk masing-masing hari (Senin s.d. Sabtu).</div>
                        </div>
                      </label>

                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1.5px solid #0284C7', background: '#F0F9FF', cursor: 'pointer' }}>
                        <input 
                          type="radio" 
                          name="shift_mode" 
                          value="rolling_flexible" 
                          defaultChecked={currentMode === 'rolling_flexible'}
                          onChange={() => {
                            const sf = document.getElementById('sec-fixed')
                            const sr = document.getElementById('sec-rolling')
                            const sc = document.getElementById('sec-custom')
                            const sflx = document.getElementById('sec-flexible')
                            if (sf) sf.style.display = 'none'
                            if (sr) sr.style.display = 'none'
                            if (sc) sc.style.display = 'none'
                            if (sflx) sflx.style.display = 'block'
                          }}
                          style={{ marginTop: '2px' }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0369A1' }}>4. Rotasi Mingguan Fleksibel (Otomatis Bergantian Tiap Pekan) 🔄</div>
                          <div style={{ fontSize: '0.74rem', color: '#0C4A6E' }}>Tentukan shift per hari (Senin s.d. Sabtu) secara beracak. Pekan berikutnya otomatis menukar/membalik shift tanpa perlu menekan tombol manual.</div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Bagian 1: Pengaturan Shift Tetap */}
                  <div id="sec-fixed" style={{ display: currentMode === 'fixed' ? 'block' : 'none', marginBottom: '1.25rem' }}>
                    <label className="input-label">Pilih Shift Tetap</label>
                    <select name="fixed_shift_id" className="input" defaultValue={currentAssign.fixedShiftId || 'shift-ganjil'}>
                      {availableShifts.map(s => (
                        <option key={s.id} value={s.id}>{s.name} ({s.code || s.id})</option>
                      ))}
                    </select>
                  </div>

                  {/* Bagian 2: Pengaturan Rotasi Mingguan (Pekan Ganjil vs Pekan Genap) */}
                  <div id="sec-rolling" style={{ display: currentMode === 'rolling_weekly' ? 'block' : 'none', marginBottom: '1.25rem' }}>
                    {/* Box Pekan Ganjil */}
                    <div style={{ background: oddNow ? '#EFF6FF' : '#F8FAFC', border: oddNow ? '1.5px solid #93C5FD' : '1px solid #E2E8F0', borderRadius: '12px', padding: '0.85rem', marginBottom: '0.75rem' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#1E293B', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '5px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <span>🔵</span> <span>Pola Saat PEKAN GANJIL (Minggu ke-1, 3, 5, 7, ...)</span>
                        </div>
                        {oddNow && <span style={{ background: '#2563EB', color: 'white', fontSize: '0.68rem', padding: '2px 8px', borderRadius: '6px', fontWeight: 800 }}>🔥 AKTIF PEKAN INI</span>}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                        <div>
                          <label style={{ fontSize: '0.72rem', color: '#64748B', display: 'block', marginBottom: '3px', fontWeight: 600 }}>Senin - Rabu</label>
                          <select name="odd_mon_wed" className="input" style={{ fontSize: '0.82rem' }} defaultValue={currentRolling.oddWeek?.monWed || 'shift-ganjil'}>
                            {availableShifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '0.72rem', color: '#64748B', display: 'block', marginBottom: '3px', fontWeight: 600 }}>Kamis - Sabtu</label>
                          <select name="odd_thu_sat" className="input" style={{ fontSize: '0.82rem' }} defaultValue={currentRolling.oddWeek?.thuSat || 'shift-genap'}>
                            {availableShifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Box Pekan Genap */}
                    <div style={{ background: !oddNow ? '#FAF5FF' : '#F8FAFC', border: !oddNow ? '1.5px solid #D8B4FE' : '1px solid #E2E8F0', borderRadius: '12px', padding: '0.85rem' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#1E293B', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '5px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <span>🟣</span> <span>Pola Saat PEKAN GENAP (Minggu ke-2, 4, 6, 8, ...)</span>
                        </div>
                        {!oddNow && <span style={{ background: '#7C3AED', color: 'white', fontSize: '0.68rem', padding: '2px 8px', borderRadius: '6px', fontWeight: 800 }}>🔥 AKTIF PEKAN INI</span>}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                        <div>
                          <label style={{ fontSize: '0.72rem', color: '#64748B', display: 'block', marginBottom: '3px', fontWeight: 600 }}>Senin - Rabu</label>
                          <select name="even_mon_wed" className="input" style={{ fontSize: '0.82rem' }} defaultValue={currentRolling.evenWeek?.monWed || 'shift-genap'}>
                            {availableShifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '0.72rem', color: '#64748B', display: 'block', marginBottom: '3px', fontWeight: 600 }}>Kamis - Sabtu</label>
                          <select name="even_thu_sat" className="input" style={{ fontSize: '0.82rem' }} defaultValue={currentRolling.evenWeek?.thuSat || 'shift-ganjil'}>
                            {availableShifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bagian 3: Pengaturan Jadwal Harian Khusus */}
                  <div id="sec-custom" style={{ display: currentMode === 'custom_days' ? 'block' : 'none', marginBottom: '1.25rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem' }}>
                      {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map(day => (
                        <div key={day}>
                          <label style={{ fontSize: '0.72rem', color: '#64748B', display: 'block', marginBottom: '3px', fontWeight: 600 }}>{day}</label>
                          <select name={`custom_${day}`} className="input" style={{ fontSize: '0.82rem' }} defaultValue={currentCustomDays[day] || 'shift-ganjil'}>
                            {availableShifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bagian 4: Pengaturan Rotasi Mingguan Fleksibel */}
                  <div id="sec-flexible" style={{ display: currentMode === 'rolling_flexible' ? 'block' : 'none', marginBottom: '1.25rem' }}>
                    <div style={{ background: '#F0F9FF', border: '1px solid #BAE6FD', borderRadius: '12px', padding: '0.85rem', marginBottom: '0.75rem' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#0369A1', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <span>⚡</span> <span>Pola Shift Harian Dasar (Senin s.d. Sabtu)</span>
                      </div>
                      <p style={{ fontSize: '0.74rem', color: '#0284C7', margin: '0 0 0.75rem 0' }}>
                        Pilih shift untuk masing-masing hari. Pada pekan berikutnya, sistem akan <strong>otomatis membalik/menukar jadwal</strong> ke shift sebaliknya tanpa perlu tombol manual!
                      </p>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem' }}>
                        {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map(day => (
                          <div key={day}>
                            <label style={{ fontSize: '0.72rem', color: '#0369A1', display: 'block', marginBottom: '3px', fontWeight: 600 }}>{day}</label>
                            <select 
                              name={`flexible_${day}`} 
                              id={`flexible_sel_${day}`}
                              className="input" 
                              style={{ fontSize: '0.82rem', borderColor: '#BAE6FD', background: 'white' }} 
                              defaultValue={currentFlexibleDays[day] || (day === 'Kamis' || day === 'Sabtu' ? 'shift-genap' : 'shift-ganjil')}
                              onChange={(e) => {
                                const elGenap = document.getElementById(`preview_even_${day}`)
                                const elGanjil = document.getElementById(`preview_odd_${day}`)
                                const selShift = shiftSystem.shifts?.[e.target.value]
                                const altId = getAlternateShiftId(e.target.value, shiftSystem.shifts)
                                const altShift = shiftSystem.shifts?.[altId]
                                if (elGanjil) elGanjil.innerText = `${day}: ${selShift?.name || e.target.value}`
                                if (elGenap) elGenap.innerText = `${day}: ${altShift?.name || altId}`
                              }}
                            >
                              {availableShifts.map(s => <option key={s.id} value={s.id}>{s.name} ({s.code || s.id})</option>)}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Pratinjau Perbandingan Otomatis 2 Pekan */}
                    <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.85rem' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.8rem', color: '#1E293B', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>👁️</span> <span>Pratinjau Otomatis Rotasi 2 Pekan (Tanpa Tombol Manual):</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                        <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: '8px', padding: '0.5rem' }}>
                          <div style={{ fontWeight: 700, fontSize: '0.74rem', color: '#1D4ED8', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span>📅</span> Pekan Ganjil (Minggu 1, 3, 5...)
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.71rem', color: '#1E40AF' }}>
                            {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map(d => {
                              const sId = currentFlexibleDays[d] || (d === 'Kamis' || d === 'Sabtu' ? 'shift-genap' : 'shift-ganjil')
                              const sObj = shiftSystem.shifts?.[sId]
                              return (
                                <div key={d} id={`preview_odd_${d}`} style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>{d}:</span>
                                  <strong>{sObj?.name || sId}</strong>
                                </div>
                              )
                            })}
                          </div>
                        </div>

                        <div style={{ background: '#FAF5FF', border: '1px solid #E9D5FF', borderRadius: '8px', padding: '0.5rem' }}>
                          <div style={{ fontWeight: 700, fontSize: '0.74rem', color: '#7E22CE', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span>🔄</span> Pekan Genap (Minggu 2, 4, 6...)
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.71rem', color: '#6B21A8' }}>
                            {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map(d => {
                              const sId = currentFlexibleDays[d] || (d === 'Kamis' || d === 'Sabtu' ? 'shift-genap' : 'shift-ganjil')
                              const altId = getAlternateShiftId(sId, shiftSystem.shifts)
                              const altObj = shiftSystem.shifts?.[altId]
                              return (
                                <div key={d} id={`preview_even_${d}`} style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>{d}:</span>
                                  <strong>{altObj?.name || altId}</strong>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      </div>
                      <div style={{ fontSize: '0.68rem', color: '#64748B', marginTop: '6px', textAlign: 'center', fontStyle: 'italic' }}>
                        *Pekan berikutnya kembali otomatis ke Pekan Ganjil dan bergantian secara berkelanjutan.
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
                    <button type="button" onClick={() => setEditingShiftTeacher(null)} className="btn" style={{ width: 'auto', padding: '0.65rem 1rem', background: '#F1F5F9', color: '#475569', borderRadius: '10px', fontSize: '0.85rem' }}>
                      Batal
                    </button>
                    <button type="submit" disabled={savingShift} className="btn btn-primary" style={{ width: 'auto', padding: '0.65rem 1.25rem', borderRadius: '10px', fontSize: '0.85rem', background: '#4F46E5', color: 'white' }}>
                      {savingShift ? 'Menyimpan...' : 'Simpan Pola Shift Guru'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )
        })()}

        {/* MODAL SETEL SEMUA GURU MASUK PAGI (PENYESUAIAN HARIAN KHUSUS) */}
        {showSpecialShiftModal && (() => {
          const todayStr = getLocalDateString()
          const tomorrowObj = new Date()
          tomorrowObj.setDate(tomorrowObj.getDate() + 1)
          const tomorrowStr = getLocalDateString(tomorrowObj)

          const lusaObj = new Date()
          lusaObj.setDate(lusaObj.getDate() + 2)
          const lusaStr = getLocalDateString(lusaObj)

          const overrides = shiftSystem.dailyShiftOverrides || {}
          const allDates = Object.keys(overrides).sort()

          return (
            <div style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.7)',
              backdropFilter: 'blur(5px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 99999,
              padding: '1rem'
            }}>
              <div style={{
                background: '#FFFFFF',
                borderRadius: '24px',
                maxWidth: '560px',
                width: '100%',
                padding: '1.75rem',
                boxShadow: '0 25px 50px rgba(0,0,0,0.25)',
                maxHeight: '90vh',
                display: 'flex',
                flexDirection: 'column'
              }}>
                {/* Modal Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '0.85rem', borderBottom: '1px solid #E2E8F0', marginBottom: '1.25rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: specialShiftTargetId === 'shift-genap' ? '#E0F2FE' : '#FEF3C7', color: specialShiftTargetId === 'shift-genap' ? '#0284C7' : '#D97706', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem' }}>
                      {specialShiftTargetId === 'shift-genap' ? '⛅' : '☀️'}
                    </div>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#1E293B' }}>
                        Setel Shift Khusus (Harian / Mingguan)
                      </h3>
                      <p style={{ margin: 0, fontSize: '0.76rem', color: '#64748B' }}>
                        Bisa diatur 1 hari, beberapa hari, atau 1 minggu penuh (otomatis normal kembali setelah selesai)
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSpecialShiftModal(false)}
                    style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: '4px' }}
                  >
                    <X size={20} />
                  </button>
                </div>

                {/* Status Notice */}
                {specialShiftNotice.text && (
                  <div style={{
                    padding: '0.75rem 1rem',
                    borderRadius: '12px',
                    marginBottom: '1rem',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    textAlign: 'center',
                    background: specialShiftNotice.type === 'success' ? '#ECFDF5' : '#FEF2F2',
                    border: specialShiftNotice.type === 'success' ? '1px solid #10B981' : '1px solid #EF4444',
                    color: specialShiftNotice.type === 'success' ? '#059669' : '#DC2626'
                  }}>
                    {specialShiftNotice.text}
                  </div>
                )}

                {/* Form Fields */}
                <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.15rem', paddingRight: '4px' }}>
                  {/* Step 1: Pilih Tanggal / Rentang Hari */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', marginBottom: '0.45rem' }}>
                      1. Pilih Tanggal atau Rentang Hari Pelaksanaan:
                    </label>
                    {(() => {
                      const addDaysFrom = (baseStr, offsetDays) => {
                        const [y, m, d] = (baseStr || todayStr).split('-').map(Number)
                        const dt = new Date(y, m - 1, d)
                        dt.setDate(dt.getDate() + offsetDays)
                        return getLocalDateString(dt)
                      }
                      const threeDaysEnd = addDaysFrom(specialShiftDate || todayStr, 2)
                      const oneWeekEnd = addDaysFrom(specialShiftDate || todayStr, 6)

                      // Hitung Senin s.d. Sabtu pekan depan
                      const nowDt = new Date()
                      const dayOfWk = nowDt.getDay() // 0=Minggu, 1=Senin..6=Sabtu
                      const daysToNextMon = dayOfWk === 0 ? 1 : (8 - dayOfWk)
                      const nextMonDt = new Date(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate() + daysToNextMon)
                      const nextSatDt = new Date(nextMonDt.getFullYear(), nextMonDt.getMonth(), nextMonDt.getDate() + 5)
                      const nextMonStr = getLocalDateString(nextMonDt)
                      const nextSatStr = getLocalDateString(nextSatDt)

                      const activeRangeDates = expandShiftDateRange(specialShiftDate, specialShiftEndDate)
                      const isSingleDay = !specialShiftEndDate || specialShiftEndDate <= specialShiftDate

                      return (
                        <>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                            <button
                              type="button"
                              onClick={() => handleSelectSpecialShiftDate(todayStr, todayStr)}
                              style={{
                                padding: '0.42rem 0.78rem',
                                borderRadius: '8px',
                                border: (specialShiftDate === todayStr && isSingleDay) ? '2px solid #0284C7' : '1px solid #CBD5E1',
                                background: (specialShiftDate === todayStr && isSingleDay) ? '#E0F2FE' : '#F8FAFC',
                                color: (specialShiftDate === todayStr && isSingleDay) ? '#0369A1' : '#475569',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              Hari Ini
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectSpecialShiftDate(tomorrowStr, tomorrowStr)}
                              style={{
                                padding: '0.42rem 0.78rem',
                                borderRadius: '8px',
                                border: (specialShiftDate === tomorrowStr && isSingleDay) ? '2px solid #0284C7' : '1px solid #CBD5E1',
                                background: (specialShiftDate === tomorrowStr && isSingleDay) ? '#E0F2FE' : '#F8FAFC',
                                color: (specialShiftDate === tomorrowStr && isSingleDay) ? '#0369A1' : '#475569',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              Besok
                            </button>
                            <button
                              type="button"
                              onClick={() => setSpecialShiftEndDate(threeDaysEnd)}
                              style={{
                                padding: '0.42rem 0.78rem',
                                borderRadius: '8px',
                                border: specialShiftEndDate === threeDaysEnd ? '2px solid #0284C7' : '1px solid #CBD5E1',
                                background: specialShiftEndDate === threeDaysEnd ? '#E0F2FE' : '#F8FAFC',
                                color: specialShiftEndDate === threeDaysEnd ? '#0369A1' : '#475569',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              📅 3 Hari
                            </button>
                            <button
                              type="button"
                              onClick={() => setSpecialShiftEndDate(oneWeekEnd)}
                              style={{
                                padding: '0.42rem 0.78rem',
                                borderRadius: '8px',
                                border: specialShiftEndDate === oneWeekEnd ? '2px solid #0284C7' : '1px solid #CBD5E1',
                                background: specialShiftEndDate === oneWeekEnd ? '#E0F2FE' : '#F8FAFC',
                                color: specialShiftEndDate === oneWeekEnd ? '#0369A1' : '#475569',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              🗓️ Seminggu (7 Hari)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectSpecialShiftDate(nextMonStr, nextSatStr)}
                              style={{
                                padding: '0.42rem 0.78rem',
                                borderRadius: '8px',
                                border: (specialShiftDate === nextMonStr && specialShiftEndDate === nextSatStr) ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                                background: (specialShiftDate === nextMonStr && specialShiftEndDate === nextSatStr) ? '#EEF2FF' : '#F8FAFC',
                                color: (specialShiftDate === nextMonStr && specialShiftEndDate === nextSatStr) ? '#4338CA' : '#475569',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              📆 Pekan Depan (Sen–Sab)
                            </button>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            <div>
                              <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#64748B', marginBottom: '3px' }}>
                                Dari Tanggal (Mulai):
                              </span>
                              <input
                                type="date"
                                value={specialShiftDate}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setSpecialShiftDate(val)
                                  if (!specialShiftEndDate || specialShiftEndDate < val) {
                                    setSpecialShiftEndDate(val)
                                  }
                                }}
                                style={{
                                  width: '100%',
                                  padding: '0.6rem 0.75rem',
                                  borderRadius: '10px',
                                  border: '1.5px solid #CBD5E1',
                                  fontSize: '0.83rem',
                                  fontWeight: 700,
                                  color: '#1E293B'
                                }}
                              />
                            </div>
                            <div>
                              <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#64748B', marginBottom: '3px' }}>
                                Sampai Tanggal (Selesai):
                              </span>
                              <input
                                type="date"
                                value={specialShiftEndDate || specialShiftDate}
                                min={specialShiftDate}
                                onChange={(e) => setSpecialShiftEndDate(e.target.value)}
                                style={{
                                  width: '100%',
                                  padding: '0.6rem 0.75rem',
                                  borderRadius: '10px',
                                  border: '1.5px solid #0284C7',
                                  fontSize: '0.83rem',
                                  fontWeight: 700,
                                  color: '#0369A1',
                                  background: !isSingleDay ? '#F0F9FF' : '#FFFFFF'
                                }}
                              />
                            </div>
                          </div>

                          <div style={{
                            marginTop: '0.5rem',
                            padding: '0.45rem 0.75rem',
                            borderRadius: '8px',
                            background: '#F0F9FF',
                            border: '1px solid #BAE6FD',
                            fontSize: '0.74rem',
                            color: '#0369A1',
                            fontWeight: 700
                          }}>
                            {isSingleDay
                              ? `📅 Berlaku 1 Hari pada tanggal ${specialShiftDate}`
                              : `🗓️ Berlaku ${activeRangeDates.length} Hari Kerja (${specialShiftDate} s.d. ${specialShiftEndDate}) • Hari Minggu otomatis dilewati`}
                          </div>
                        </>
                      )
                    })()}
                  </div>

                  {/* Step 2: Pilih Target Shift Khusus */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', marginBottom: '0.45rem' }}>
                      2. Aturan Shift pada Tanggal Ini:
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                      {/* Card 1: Kustom Per-Guru */}
                      <div
                        onClick={() => setSpecialShiftTargetId('custom')}
                        style={{
                          border: specialShiftTargetId === 'custom' ? '2px solid #6366F1' : '1.5px solid #E2E8F0',
                          background: specialShiftTargetId === 'custom' ? '#EEF2FF' : '#FFFFFF',
                          borderRadius: '12px',
                          padding: '0.75rem',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                          <span style={{ fontSize: '1.1rem' }}>🔀</span>
                          <strong style={{ fontSize: '0.82rem', color: specialShiftTargetId === 'custom' ? '#4338CA' : '#1E293B' }}>
                            Kustom Per-Guru
                          </strong>
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#64748B', lineHeight: '1.35' }}>
                          Bisa alihkan masuk pagi guru tertentu, masuk siang guru tertentu.
                        </div>
                      </div>

                      {/* Card 2: Semua Masuk Siang */}
                      <div
                        onClick={() => setSpecialShiftTargetId('shift-genap')}
                        style={{
                          border: specialShiftTargetId === 'shift-genap' ? '2px solid #0284C7' : '1.5px solid #E2E8F0',
                          background: specialShiftTargetId === 'shift-genap' ? '#F0F9FF' : '#FFFFFF',
                          borderRadius: '12px',
                          padding: '0.75rem',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                          <span style={{ fontSize: '1.1rem' }}>⛅</span>
                          <strong style={{ fontSize: '0.82rem', color: specialShiftTargetId === 'shift-genap' ? '#0369A1' : '#1E293B' }}>
                            Semua Masuk Siang
                          </strong>
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#64748B', lineHeight: '1.35' }}>
                          Yang masuk pagi dialihkan ke siang, yang jadwal siang tetap siang.
                        </div>
                      </div>

                      {/* Card 3: Semua Masuk Pagi */}
                      <div
                        onClick={() => setSpecialShiftTargetId('shift-ganjil')}
                        style={{
                          border: specialShiftTargetId === 'shift-ganjil' ? '2px solid #F59E0B' : '1.5px solid #E2E8F0',
                          background: specialShiftTargetId === 'shift-ganjil' ? '#FFFBEB' : '#FFFFFF',
                          borderRadius: '12px',
                          padding: '0.75rem',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                          <span style={{ fontSize: '1.1rem' }}>☀️</span>
                          <strong style={{ fontSize: '0.82rem', color: specialShiftTargetId === 'shift-ganjil' ? '#B45309' : '#1E293B' }}>
                            Semua Masuk Pagi
                          </strong>
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#64748B', lineHeight: '1.35' }}>
                          Yang masuk siang dialihkan ke pagi, yang jadwal pagi tetap pagi.
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Step 3: Pengaturan Target Guru / Kustom Per-Guru */}
                  {specialShiftTargetId === 'custom' ? (() => {
                    const customPagiCount = Object.values(customTeacherShifts).filter(v => v === 'shift-ganjil').length
                    const customSiangCount = Object.values(customTeacherShifts).filter(v => v === 'shift-genap').length
                    const customNormalCount = Math.max(0, pegawaiData.length - (customPagiCount + customSiangCount))

                    return (
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '4px' }}>
                          <label style={{ fontSize: '0.82rem', fontWeight: 800, color: '#334155', margin: 0 }}>
                            3. Alihkan Shift Tiap Guru pada Tanggal Ini:
                          </label>
                          <span style={{ fontSize: '0.72rem', color: '#4338CA', fontWeight: 800 }}>
                            ☀️ {customPagiCount} Pagi • ⛅ {customSiangCount} Siang • ⚪ {customNormalCount} Normal
                          </span>
                        </div>

                        <div style={{
                          background: '#F8FAFC',
                          border: '1.5px solid #CBD5E1',
                          borderRadius: '12px',
                          padding: '0.75rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                            <input
                              type="text"
                              placeholder="Cari nama atau NIP guru..."
                              value={specialShiftTeacherSearch}
                              onChange={(e) => setSpecialShiftTeacherSearch(e.target.value)}
                              style={{
                                flex: 1,
                                minWidth: '150px',
                                padding: '0.45rem 0.7rem',
                                borderRadius: '8px',
                                border: '1px solid #CBD5E1',
                                fontSize: '0.78rem',
                                background: 'white'
                              }}
                            />
                            <div style={{ display: 'flex', gap: '4px' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  const allPagi = {}
                                  pegawaiData.forEach(p => { allPagi[p.id] = 'shift-ganjil' })
                                  setCustomTeacherShifts(allPagi)
                                }}
                                style={{
                                  padding: '0.35rem 0.6rem',
                                  borderRadius: '6px',
                                  border: '1px solid #F59E0B',
                                  background: '#FEF3C7',
                                  color: '#B45309',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  cursor: 'pointer'
                                }}
                              >
                                ☀️ Semua Pagi
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const allSiang = {}
                                  pegawaiData.forEach(p => { allSiang[p.id] = 'shift-genap' })
                                  setCustomTeacherShifts(allSiang)
                                }}
                                style={{
                                  padding: '0.35rem 0.6rem',
                                  borderRadius: '6px',
                                  border: '1px solid #0284C7',
                                  background: '#E0F2FE',
                                  color: '#0369A1',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  cursor: 'pointer'
                                }}
                              >
                                ⛅ Semua Siang
                              </button>
                              <button
                                type="button"
                                onClick={() => setCustomTeacherShifts({})}
                                style={{
                                  padding: '0.35rem 0.6rem',
                                  borderRadius: '6px',
                                  border: '1px solid #E2E8F0',
                                  background: 'white',
                                  color: '#64748B',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                🔄 Reset Normal
                              </button>
                            </div>
                          </div>

                          <div style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {filteredSpecialShiftTeachers.length === 0 ? (
                              <div style={{ padding: '0.75rem', textAlign: 'center', fontSize: '0.74rem', color: '#64748B' }}>
                                Tidak ada data guru yang cocok.
                              </div>
                            ) : (
                              filteredSpecialShiftTeachers.map(p => {
                                const currentVal = customTeacherShifts[p.id] // 'shift-ganjil' | 'shift-genap' | undefined
                                return (
                                  <div
                                    key={p.id}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      padding: '0.45rem 0.65rem',
                                      borderRadius: '8px',
                                      background: currentVal === 'shift-genap' ? '#F0F9FF' : (currentVal === 'shift-ganjil' ? '#FFFBEB' : 'white'),
                                      border: currentVal === 'shift-genap' ? '1px solid #7DD3FC' : (currentVal === 'shift-ganjil' ? '1px solid #FDE68A' : '1px solid #E2E8F0'),
                                      gap: '8px'
                                    }}
                                  >
                                    <div>
                                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1E293B' }}>
                                        {p.full_name || p.nama || p.email}
                                      </div>
                                      <div style={{ fontSize: '0.68rem', color: '#64748B' }}>
                                        {p.jabatan || p.penugasan_tipe || (p.role === 'guru' ? 'Guru' : p.role)} {p.nip && p.nip !== '-' ? `• NIP: ${p.nip}` : ''}
                                      </div>
                                    </div>

                                    <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                      <button
                                        type="button"
                                        onClick={() => setCustomTeacherShifts(prev => ({ ...prev, [p.id]: 'shift-ganjil' }))}
                                        style={{
                                          padding: '3px 8px',
                                          borderRadius: '6px',
                                          border: currentVal === 'shift-ganjil' ? '1.5px solid #F59E0B' : '1px solid #CBD5E1',
                                          background: currentVal === 'shift-ganjil' ? '#FEF3C7' : 'white',
                                          color: currentVal === 'shift-ganjil' ? '#B45309' : '#64748B',
                                          fontSize: '0.7rem',
                                          fontWeight: currentVal === 'shift-ganjil' ? 800 : 600,
                                          cursor: 'pointer'
                                        }}
                                      >
                                        ☀️ Pagi
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setCustomTeacherShifts(prev => ({ ...prev, [p.id]: 'shift-genap' }))}
                                        style={{
                                          padding: '3px 8px',
                                          borderRadius: '6px',
                                          border: currentVal === 'shift-genap' ? '1.5px solid #0284C7' : '1px solid #CBD5E1',
                                          background: currentVal === 'shift-genap' ? '#E0F2FE' : 'white',
                                          color: currentVal === 'shift-genap' ? '#0369A1' : '#64748B',
                                          fontSize: '0.7rem',
                                          fontWeight: currentVal === 'shift-genap' ? 800 : 600,
                                          cursor: 'pointer'
                                        }}
                                      >
                                        ⛅ Siang
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setCustomTeacherShifts(prev => {
                                          const copy = { ...prev }
                                          delete copy[p.id]
                                          return copy
                                        })}
                                        style={{
                                          padding: '3px 8px',
                                          borderRadius: '6px',
                                          border: !currentVal ? '1.5px solid #94A3B8' : '1px solid #E2E8F0',
                                          background: !currentVal ? '#F1F5F9' : 'white',
                                          color: !currentVal ? '#334155' : '#94A3B8',
                                          fontSize: '0.7rem',
                                          fontWeight: !currentVal ? 700 : 500,
                                          cursor: 'pointer'
                                        }}
                                      >
                                        ⚪ Normal
                                      </button>
                                    </div>
                                  </div>
                                )
                              })
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })() : (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', marginBottom: '0.45rem' }}>
                        3. Target Guru yang Diterapkan:
                      </label>
                      <div style={{ display: 'flex', gap: '8px', marginBottom: '0.65rem' }}>
                        <button
                          type="button"
                          onClick={() => setSpecialShiftScope('all')}
                          style={{
                            flex: 1,
                            padding: '0.5rem 0.75rem',
                            borderRadius: '10px',
                            border: specialShiftScope === 'all' ? '2px solid #0284C7' : '1px solid #CBD5E1',
                            background: specialShiftScope === 'all' ? '#E0F2FE' : '#F8FAFC',
                            color: specialShiftScope === 'all' ? '#0369A1' : '#475569',
                            fontSize: '0.78rem',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          👥 Seluruh Guru ({pegawaiData.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setSpecialShiftScope('selected')}
                          style={{
                            flex: 1,
                            padding: '0.5rem 0.75rem',
                            borderRadius: '10px',
                            border: specialShiftScope === 'selected' ? '2px solid #0284C7' : '1px solid #CBD5E1',
                            background: specialShiftScope === 'selected' ? '#E0F2FE' : '#F8FAFC',
                            color: specialShiftScope === 'selected' ? '#0369A1' : '#475569',
                            fontSize: '0.78rem',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          👤 Pilih Nama Guru {selectedSpecialShiftTeachers.length > 0 ? `(${selectedSpecialShiftTeachers.length})` : ''}
                        </button>
                      </div>

                      {specialShiftScope === 'selected' && (
                        <div style={{
                          background: '#F8FAFC',
                          border: '1.5px solid #CBD5E1',
                          borderRadius: '12px',
                          padding: '0.75rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                            <input
                              type="text"
                              placeholder="Cari nama atau NIP guru..."
                              value={specialShiftTeacherSearch}
                              onChange={(e) => setSpecialShiftTeacherSearch(e.target.value)}
                              style={{
                                flex: 1,
                                padding: '0.45rem 0.7rem',
                                borderRadius: '8px',
                                border: '1px solid #CBD5E1',
                                fontSize: '0.78rem',
                                background: 'white'
                              }}
                            />
                            <div style={{ display: 'flex', gap: '4px' }}>
                              <button
                                type="button"
                                onClick={() => setSelectedSpecialShiftTeachers(pegawaiData.map(p => p.id))}
                                style={{
                                  padding: '0.35rem 0.65rem',
                                  borderRadius: '6px',
                                  border: '1px solid #0284C7',
                                  background: '#E0F2FE',
                                  color: '#0369A1',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                Pilih Semua
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedSpecialShiftTeachers([])}
                                style={{
                                  padding: '0.35rem 0.65rem',
                                  borderRadius: '6px',
                                  border: '1px solid #E2E8F0',
                                  background: 'white',
                                  color: '#64748B',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                Hapus
                              </button>
                            </div>
                          </div>

                          <div style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {filteredSpecialShiftTeachers.length === 0 ? (
                              <div style={{ padding: '0.75rem', textAlign: 'center', fontSize: '0.74rem', color: '#64748B' }}>
                                Tidak ada data guru yang cocok.
                              </div>
                            ) : (
                              filteredSpecialShiftTeachers.map(p => {
                                const isChecked = selectedSpecialShiftTeachers.includes(p.id)
                                return (
                                  <label
                                    key={p.id}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      padding: '0.45rem 0.65rem',
                                      borderRadius: '8px',
                                      background: isChecked ? '#EFF6FF' : 'white',
                                      border: isChecked ? '1px solid #93C5FD' : '1px solid #E2E8F0',
                                      cursor: 'pointer',
                                      userSelect: 'none'
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={(e) => {
                                          if (e.target.checked) {
                                            setSelectedSpecialShiftTeachers(prev => [...prev, p.id])
                                          } else {
                                            setSelectedSpecialShiftTeachers(prev => prev.filter(id => id !== p.id))
                                          }
                                        }}
                                        style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                      />
                                      <div>
                                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1E293B' }}>
                                          {p.full_name || p.nama || p.email}
                                        </div>
                                        <div style={{ fontSize: '0.68rem', color: '#64748B' }}>
                                          {p.jabatan || p.penugasan_tipe || (p.role === 'guru' ? 'Guru' : p.role)} {p.nip && p.nip !== '-' ? `• NIP: ${p.nip}` : ''}
                                        </div>
                                      </div>
                                    </div>
                                    {isChecked && (
                                      <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#0284C7' }}>
                                        ✓ Terpilih
                                      </span>
                                    )}
                                  </label>
                                )
                              })
                            )}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#0369A1', fontWeight: 700, textAlign: 'right' }}>
                            {selectedSpecialShiftTeachers.length} dari {pegawaiData.length} guru terpilih
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Step 4: Alasan / Kegiatan */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', marginBottom: '0.45rem' }}>
                      4. Alasan / Nama Kegiatan:
                    </label>
                    <input
                      type="text"
                      placeholder={specialShiftTargetId === 'custom' ? 'Contoh: Penyesuaian Shift Khusus Hari Ini, Kegiatan Khusus Sekolah...' : (specialShiftTargetId === 'shift-genap' ? 'Contoh: Kegiatan Pagi / Pembersihan Sekolah, Jadwal Khusus Siang...' : 'Contoh: Upacara Bendera, Ujian Semester, Rapat Dinas...')}
                      value={specialShiftReason}
                      onChange={(e) => setSpecialShiftReason(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.65rem 0.85rem',
                        borderRadius: '10px',
                        border: '1.5px solid #CBD5E1',
                        fontSize: '0.85rem',
                        color: '#1E293B',
                        marginBottom: '0.5rem'
                      }}
                    />
                    {/* Quick suggestion chips */}
                    <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                      {(specialShiftTargetId === 'custom'
                        ? ['Penyesuaian Shift Kustom', 'Kegiatan Pagi & Sore', 'Piket & Kegiatan Khusus', 'Ujian Sesi Bergilir']
                        : (specialShiftTargetId === 'shift-genap'
                          ? ['Penyesuaian Khusus Masuk Siang', 'Pembersihan Sekolah Pagi', 'Acara Sore / Porseni', 'Rapat Koordinasi Pagi']
                          : ['Upacara Bendera', 'Ujian Semester (PAS/PAT)', 'Rapat Dinas Guru', 'Class Meeting / Porseni'])
                      ).map(chip => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setSpecialShiftReason(chip)}
                          style={{
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: '#F1F5F9',
                            border: '1px solid #E2E8F0',
                            color: '#475569',
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          + {chip}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Step 5: Informasi Ketentuan */}
                  <div style={{
                    background: specialShiftTargetId === 'custom' ? '#EEF2FF' : (specialShiftTargetId === 'shift-genap' ? '#F0F9FF' : '#FEF3C7'),
                    border: specialShiftTargetId === 'custom' ? '1px solid #C7D2FE' : (specialShiftTargetId === 'shift-genap' ? '1px solid #BAE6FD' : '1px solid #FDE68A'),
                    borderRadius: '12px',
                    padding: '0.75rem 1rem',
                    fontSize: '0.76rem',
                    color: specialShiftTargetId === 'custom' ? '#3730A3' : (specialShiftTargetId === 'shift-genap' ? '#0369A1' : '#92400E'),
                    lineHeight: '1.5'
                  }}>
                    <strong>Ketentuan Jam Kerja:</strong>
                    {specialShiftTargetId === 'custom' ? (
                      <>
                        <div>• Guru yang disetel <strong>Pagi</strong> diterapkan jam masuk <strong>07:00 – 14:00 WITA</strong>.</div>
                        <div>• Guru yang disetel <strong>Siang</strong> diterapkan jam masuk <strong>10:00 – 17:00 WITA</strong> (Jumat 13:00 – 17:00 / Sabtu 09:30 – 15:00).</div>
                        <div>• Guru yang disetel <strong>Normal</strong> tetap mengikuti jadwal rotasi rutin mereka.</div>
                        <div>• Pengaturan ini <strong>hanya berlaku pada tanggal {specialShiftDate || 'terpilih'}</strong>. Keesokan harinya, seluruh guru <strong>100% otomatis normal kembali</strong>!</div>
                      </>
                    ) : specialShiftTargetId === 'shift-genap' ? (
                      <>
                        <div>• Guru sasaran diterapkan <strong>Shift Siang (10:00 – 17:00 WITA / Jumat 13:00 – 17:00 / Sabtu 09:30 – 15:00)</strong>.</div>
                        <div>• {specialShiftScope === 'selected' ? `Hanya berlaku bagi ${selectedSpecialShiftTeachers.length} guru yang dipilih. Guru lain tetap mengikuti jadwal normal.` : 'Berlaku bagi seluruh guru. Yang jadwal pagi dialihkan ke siang, dan jadwal siang tetap siang.'}</div>
                        <div>• Pengaturan ini <strong>hanya berlaku pada tanggal {specialShiftDate || 'terpilih'}</strong>. Keesokan harinya, seluruh guru <strong>otomatis normal kembali</strong> sesuai rotasi masing-masing.</div>
                      </>
                    ) : (
                      <>
                        <div>• Guru sasaran diterapkan <strong>Shift Pagi (07:00 – 14:00 WITA)</strong> dengan batas toleransi s.d. 07:30.</div>
                        <div>• {specialShiftScope === 'selected' ? `Hanya berlaku bagi ${selectedSpecialShiftTeachers.length} guru yang dipilih. Guru lain tetap mengikuti jadwal normal.` : 'Berlaku bagi seluruh guru. Yang jadwal siang dialihkan ke pagi, dan jadwal pagi tetap pagi.'}</div>
                        <div>• Pengaturan ini <strong>hanya berlaku pada tanggal {specialShiftDate || 'terpilih'}</strong>. Keesokan harinya, seluruh guru <strong>otomatis normal kembali</strong> sesuai rotasi masing-masing.</div>
                      </>
                    )}
                  </div>

                  {/* Step 6: Daftar Penyesuaian Terjadwal */}
                  {allDates.length > 0 && (
                    <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '0.85rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                        <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#475569' }}>
                          Daftar Penyesuaian Terjadwal ({allDates.length} Hari):
                        </div>
                        {allDates.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSpecialShift(null, allDates)}
                            style={{
                              background: '#FEF2F2',
                              border: '1px solid #FECACA',
                              color: '#DC2626',
                              borderRadius: '6px',
                              padding: '2px 8px',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              cursor: 'pointer'
                            }}
                          >
                            Hapus Semua ({allDates.length})
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {allDates.map(dKey => {
                          const item = overrides[dKey]
                          const isToday = dKey === todayStr
                          const isCustomItem = item.targetShiftId === 'custom' || item.targetScope === 'custom' || (item.customTeacherShifts && Object.keys(item.customTeacherShifts).length > 0)
                          const isSiangItem = item.targetShiftId === 'shift-genap' || String(item.targetShiftId || '').includes('siang')
                          const isSelectedScope = item.targetScope === 'selected' && Array.isArray(item.targetTeacherIds)
                          
                          let customCounts = null
                          if (isCustomItem && item.customTeacherShifts) {
                            const cVals = Object.values(item.customTeacherShifts)
                            const pCount = cVals.filter(v => v === 'shift-ganjil').length
                            const sCount = cVals.filter(v => v === 'shift-genap').length
                            customCounts = `${pCount} Pagi, ${sCount} Siang`
                          }

                          return (
                            <div
                              key={dKey}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '0.5rem 0.75rem',
                                background: isToday ? (isCustomItem ? '#EEF2FF' : (isSiangItem ? '#F0F9FF' : '#FFFBEB')) : '#F8FAFC',
                                border: isToday ? (isCustomItem ? '1px solid #C7D2FE' : (isSiangItem ? '1px solid #BAE6FD' : '1px solid #FDE68A')) : '1px solid #E2E8F0',
                                borderRadius: '8px',
                                fontSize: '0.75rem'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span style={{
                                  padding: '2px 6px',
                                  borderRadius: '5px',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  background: isCustomItem ? '#EEF2FF' : (isSiangItem ? '#E0F2FE' : '#FEF3C7'),
                                  color: isCustomItem ? '#4338CA' : (isSiangItem ? '#0284C7' : '#D97706')
                                }}>
                                  {isCustomItem ? '🔀 KUSTOM SHIFT' : (isSiangItem ? '⛅ MASUK SIANG' : '☀️ MASUK PAGI')}
                                </span>
                                {isCustomItem && customCounts ? (
                                  <span style={{
                                    padding: '2px 6px',
                                    borderRadius: '5px',
                                    fontSize: '0.68rem',
                                    fontWeight: 700,
                                    background: '#F1F5F9',
                                    color: '#475569'
                                  }}>
                                    👥 {customCounts}
                                  </span>
                                ) : isSelectedScope ? (
                                  <span style={{
                                    padding: '2px 6px',
                                    borderRadius: '5px',
                                    fontSize: '0.68rem',
                                    fontWeight: 700,
                                    background: '#F1F5F9',
                                    color: '#475569'
                                  }}>
                                    👤 {item.targetTeacherIds.length} Guru
                                  </span>
                                ) : (
                                  <span style={{
                                    padding: '2px 6px',
                                    borderRadius: '5px',
                                    fontSize: '0.68rem',
                                    fontWeight: 700,
                                    background: '#F1F5F9',
                                    color: '#475569'
                                  }}>
                                    👥 Semua Guru
                                  </span>
                                )}
                                <strong style={{ color: isToday ? (isCustomItem ? '#4338CA' : (isSiangItem ? '#0284C7' : '#B45309')) : '#1E293B' }}>
                                  {dKey} {isToday ? '(Hari Ini)' : ''}:
                                </strong>{' '}
                                <span style={{ color: '#64748B' }}>{item.reason || (isCustomItem ? 'Shift Kustom' : (isSiangItem ? 'Masuk Siang' : 'Masuk Pagi'))}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveSpecialShift(dKey)}
                                title="Batalkan penyesuaian untuk tanggal ini"
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#DC2626',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  fontSize: '0.72rem',
                                  padding: '2px 6px'
                                }}
                              >
                                Hapus
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Modal Footer */}
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', paddingTop: '1rem', borderTop: '1px solid #E2E8F0', marginTop: '1rem' }}>
                  <button
                    type="button"
                    onClick={() => setShowSpecialShiftModal(false)}
                    style={{
                      padding: '0.6rem 1.15rem',
                      borderRadius: '10px',
                      background: '#F1F5F9',
                      border: 'none',
                      color: '#475569',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: 'pointer'
                    }}
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    disabled={savingSpecialShift}
                    onClick={handleApplySpecialShift}
                    style={{
                      padding: '0.6rem 1.35rem',
                      borderRadius: '10px',
                      background: specialShiftTargetId === 'custom'
                        ? 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)'
                        : (specialShiftTargetId === 'shift-genap' ? 'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)' : 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)'),
                      border: 'none',
                      color: '#FFFFFF',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: savingSpecialShift ? 'not-allowed' : 'pointer',
                      boxShadow: specialShiftTargetId === 'custom'
                        ? '0 2px 8px rgba(99, 102, 241, 0.35)'
                        : (specialShiftTargetId === 'shift-genap' ? '0 2px 8px rgba(2, 132, 199, 0.35)' : '0 2px 8px rgba(245, 158, 11, 0.35)')
                    }}
                  >
                    {savingSpecialShift ? 'Menyimpan...' : 'Simpan & Terapkan'}
                  </button>
                </div>
              </div>
            </div>
          )
        })()}

        {/* MODAL SETEL JAM PULANG KHUSUS */}
        {showCustomClockOutModal && (() => {
          const todayStr = getLocalDateString()
          const tomorrowObj = new Date()
          tomorrowObj.setDate(tomorrowObj.getDate() + 1)
          const tomorrowStr = getLocalDateString(tomorrowObj)

          const lusaObj = new Date()
          lusaObj.setDate(lusaObj.getDate() + 2)
          const lusaStr = getLocalDateString(lusaObj)

          const clockOutOverrides = shiftSystem.dailyClockOutOverrides || {}
          const allClockOutDates = Object.keys(clockOutOverrides).sort()
          const availableShifts = Object.values(shiftSystem.shifts || DEFAULT_SHIFTS)

          return (
            <div style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.7)',
              backdropFilter: 'blur(5px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 99999,
              padding: '1rem'
            }}>
              <div style={{
                background: '#FFFFFF',
                borderRadius: '24px',
                maxWidth: '520px',
                width: '100%',
                padding: '1.75rem',
                boxShadow: '0 25px 50px rgba(0,0,0,0.25)',
                maxHeight: '90vh',
                display: 'flex',
                flexDirection: 'column'
              }}>
                {/* Modal Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '0.85rem', borderBottom: '1px solid #E2E8F0', marginBottom: '1.25rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: '#D1FAE5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Clock size={22} />
                    </div>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#1E293B' }}>
                        Setel Jam Pulang Khusus
                      </h3>
                      <p style={{ margin: 0, fontSize: '0.76rem', color: '#64748B' }}>
                        Berlaku hanya pada tanggal terpilih (besok otomatis kembali normal)
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCustomClockOutModal(false)}
                    style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: '4px' }}
                  >
                    <X size={20} />
                  </button>
                </div>

                {/* Status Notice */}
                {customClockOutNotice.text && (
                  <div style={{
                    padding: '0.75rem 1rem',
                    borderRadius: '12px',
                    marginBottom: '1rem',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    textAlign: 'center',
                    background: customClockOutNotice.type === 'success' ? '#ECFDF5' : '#FEF2F2',
                    border: customClockOutNotice.type === 'success' ? '1px solid #10B981' : '1px solid #EF4444',
                    color: customClockOutNotice.type === 'success' ? '#059669' : '#DC2626'
                  }}>
                    {customClockOutNotice.text}
                  </div>
                )}

                {/* Form Body */}
                <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.15rem', paddingRight: '4px' }}>
                  {/* Step 1: Tanggal / Rentang Berlaku (Setel Jam Pulang Khusus) */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', marginBottom: '0.45rem' }}>
                      1. Pilih Tanggal atau Rentang Hari Berlaku:
                    </label>
                    {(() => {
                      const addDaysClock = (baseStr, offsetDays) => {
                        const [y, m, d] = (baseStr || todayStr).split('-').map(Number)
                        const dt = new Date(y, m - 1, d)
                        dt.setDate(dt.getDate() + offsetDays)
                        return getLocalDateString(dt)
                      }
                      const threeEnd = addDaysClock(customClockOutDate || todayStr, 2)
                      const weekEnd = addDaysClock(customClockOutDate || todayStr, 6)
                      const isSingle = !customClockOutEndDate || customClockOutEndDate <= customClockOutDate
                      const rangeDates = expandShiftDateRange(customClockOutDate, customClockOutEndDate)

                      return (
                        <>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                            {[
                              { label: 'Hari Ini', start: todayStr, end: todayStr },
                              { label: 'Besok', start: tomorrowStr, end: tomorrowStr },
                              { label: '📅 3 Hari', start: customClockOutDate || todayStr, end: threeEnd },
                              { label: '🗓️ Seminggu', start: customClockOutDate || todayStr, end: weekEnd }
                            ].map((btn, bIdx) => {
                              const active = customClockOutDate === btn.start && (customClockOutEndDate || customClockOutDate) === btn.end
                              return (
                                <button
                                  key={bIdx}
                                  type="button"
                                  onClick={() => handleSelectCustomClockOutDate(btn.start, btn.end)}
                                  style={{
                                    padding: '0.42rem 0.78rem',
                                    borderRadius: '8px',
                                    border: active ? '2px solid #059669' : '1px solid #CBD5E1',
                                    background: active ? '#D1FAE5' : '#F8FAFC',
                                    color: active ? '#065F46' : '#475569',
                                    fontSize: '0.74rem',
                                    fontWeight: 700,
                                    cursor: 'pointer'
                                  }}
                                >
                                  {btn.label}
                                </button>
                              )
                            })}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            <div>
                              <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#64748B', marginBottom: '3px' }}>
                                Dari Tanggal:
                              </span>
                              <input
                                type="date"
                                value={customClockOutDate}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setCustomClockOutDate(val)
                                  if (!customClockOutEndDate || customClockOutEndDate < val) {
                                    setCustomClockOutEndDate(val)
                                  }
                                }}
                                style={{
                                  width: '100%',
                                  padding: '0.6rem 0.75rem',
                                  borderRadius: '10px',
                                  border: '1.5px solid #CBD5E1',
                                  fontSize: '0.83rem',
                                  fontWeight: 700,
                                  color: '#1E293B'
                                }}
                              />
                            </div>
                            <div>
                              <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#64748B', marginBottom: '3px' }}>
                                Sampai Tanggal:
                              </span>
                              <input
                                type="date"
                                value={customClockOutEndDate || customClockOutDate}
                                min={customClockOutDate}
                                onChange={(e) => setCustomClockOutEndDate(e.target.value)}
                                style={{
                                  width: '100%',
                                  padding: '0.6rem 0.75rem',
                                  borderRadius: '10px',
                                  border: '1.5px solid #10B981',
                                  fontSize: '0.83rem',
                                  fontWeight: 700,
                                  color: '#065F46',
                                  background: !isSingle ? '#ECFDF5' : '#FFFFFF'
                                }}
                              />
                            </div>
                          </div>
                          {!isSingle && (
                            <div style={{ marginTop: '0.45rem', fontSize: '0.73rem', fontWeight: 700, color: '#047857' }}>
                              🗓️ Berlaku {rangeDates.length} Hari Kerja ({customClockOutDate} s.d. {customClockOutEndDate})
                            </div>
                          )}
                        </>
                      )
                    })()}
                  </div>

                  {/* Step 2: Jam Pulang Khusus */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', marginBottom: '0.45rem' }}>
                      2. Jam Pulang Khusus (Clock Out):
                    </label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '0.55rem' }}>
                      <input
                        type="time"
                        value={customClockOutTime}
                        onChange={(e) => setCustomClockOutTime(e.target.value)}
                        style={{
                          flex: 1,
                          padding: '0.65rem 0.85rem',
                          borderRadius: '10px',
                          border: '1.5px solid #10B981',
                          fontSize: '0.95rem',
                          fontWeight: 800,
                          color: '#065F46',
                          background: '#F0FDF4'
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const now = new Date()
                          const hh = String(now.getHours()).padStart(2, '0')
                          const mm = String(now.getMinutes()).padStart(2, '0')
                          setCustomClockOutDate(todayStr)
                          setCustomClockOutTime(`${hh}:${mm}`)
                        }}
                        style={{
                          padding: '0.65rem 0.95rem',
                          borderRadius: '10px',
                          border: '1.5px solid #059669',
                          background: '#ECFDF5',
                          color: '#047857',
                          fontSize: '0.78rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        ⚡ Buka Sekarang
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {['11:00', '11:30', '12:00', '12:30', '13:00', '13:30'].map(preset => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCustomClockOutTime(preset)}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '8px',
                            border: customClockOutTime === preset ? '1.5px solid #059669' : '1px solid #E2E8F0',
                            background: customClockOutTime === preset ? '#D1FAE5' : '#F8FAFC',
                            color: customClockOutTime === preset ? '#065F46' : '#475569',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Step 3: Sasaran Pegawai */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', marginBottom: '0.45rem' }}>
                      3. Sasaran Pegawai:
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '0.65rem' }}>
                      <button
                        type="button"
                        onClick={() => setCustomClockOutScope('all')}
                        style={{
                          padding: '0.5rem 0.6rem',
                          borderRadius: '10px',
                          border: customClockOutScope === 'all' ? '2px solid #059669' : '1px solid #CBD5E1',
                          background: customClockOutScope === 'all' ? '#D1FAE5' : '#F8FAFC',
                          color: customClockOutScope === 'all' ? '#065F46' : '#475569',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        👥 Semua ({pegawaiData.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomClockOutScope('shift')}
                        style={{
                          padding: '0.5rem 0.6rem',
                          borderRadius: '10px',
                          border: customClockOutScope === 'shift' ? '2px solid #059669' : '1px solid #CBD5E1',
                          background: customClockOutScope === 'shift' ? '#D1FAE5' : '#F8FAFC',
                          color: customClockOutScope === 'shift' ? '#065F46' : '#475569',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        🕒 Per Shift
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomClockOutScope('selected')}
                        style={{
                          padding: '0.5rem 0.6rem',
                          borderRadius: '10px',
                          border: customClockOutScope === 'selected' ? '2px solid #059669' : '1px solid #CBD5E1',
                          background: customClockOutScope === 'selected' ? '#D1FAE5' : '#F8FAFC',
                          color: customClockOutScope === 'selected' ? '#065F46' : '#475569',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        👤 Terpilih {selectedClockOutTeachers.length > 0 ? `(${selectedClockOutTeachers.length})` : ''}
                      </button>
                    </div>

                    {customClockOutScope === 'shift' && (
                      <select
                        className="input"
                        value={customClockOutShiftId}
                        onChange={(e) => setCustomClockOutShiftId(e.target.value)}
                        style={{ fontSize: '0.84rem', fontWeight: 700 }}
                      >
                        {availableShifts.map(s => (
                          <option key={s.id} value={s.id}>{s.name} ({s.code || s.id})</option>
                        ))}
                      </select>
                    )}

                    {customClockOutScope === 'selected' && (
                      <div style={{
                        background: '#F8FAFC',
                        border: '1.5px solid #CBD5E1',
                        borderRadius: '12px',
                        padding: '0.75rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                          <input
                            type="text"
                            placeholder="Cari nama atau NIP pegawai..."
                            value={customClockOutTeacherSearch}
                            onChange={(e) => setCustomClockOutTeacherSearch(e.target.value)}
                            style={{
                              flex: 1,
                              padding: '0.45rem 0.7rem',
                              borderRadius: '8px',
                              border: '1px solid #CBD5E1',
                              fontSize: '0.78rem',
                              background: 'white'
                            }}
                          />
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => setSelectedClockOutTeachers(pegawaiData.map(p => p.id))}
                              style={{
                                padding: '0.35rem 0.65rem',
                                borderRadius: '6px',
                                border: '1px solid #059669',
                                background: '#D1FAE5',
                                color: '#065F46',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              Pilih Semua
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedClockOutTeachers([])}
                              style={{
                                padding: '0.35rem 0.65rem',
                                borderRadius: '6px',
                                border: '1px solid #E2E8F0',
                                background: 'white',
                                color: '#64748B',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              Hapus
                            </button>
                          </div>
                        </div>

                        <div style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {filteredCustomClockOutTeachers.length === 0 ? (
                            <div style={{ padding: '0.75rem', textAlign: 'center', fontSize: '0.74rem', color: '#64748B' }}>
                              Tidak ada data pegawai yang cocok.
                            </div>
                          ) : (
                            filteredCustomClockOutTeachers.map(p => {
                              const isChecked = selectedClockOutTeachers.includes(p.id)
                              return (
                                <label
                                  key={p.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '0.45rem 0.65rem',
                                    borderRadius: '8px',
                                    background: isChecked ? '#ECFDF5' : 'white',
                                    border: isChecked ? '1px solid #6EE7B7' : '1px solid #E2E8F0',
                                    cursor: 'pointer',
                                    userSelect: 'none'
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setSelectedClockOutTeachers(prev => [...prev, p.id])
                                        } else {
                                          setSelectedClockOutTeachers(prev => prev.filter(id => id !== p.id))
                                        }
                                      }}
                                      style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                    />
                                    <div>
                                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1E293B' }}>
                                        {p.full_name || p.nama || p.email}
                                      </div>
                                      <div style={{ fontSize: '0.68rem', color: '#64748B' }}>
                                        {p.jabatan || p.penugasan_tipe || (p.role === 'guru' ? 'Guru' : p.role)} {p.nip && p.nip !== '-' ? `• NIP: ${p.nip}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                  {isChecked && (
                                    <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#059669' }}>
                                      ✓ Terpilih
                                    </span>
                                  )}
                                </label>
                              )
                            })
                          )}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#047857', fontWeight: 700, textAlign: 'right' }}>
                          {selectedClockOutTeachers.length} dari {pegawaiData.length} pegawai terpilih
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Daftar Jam Pulang Khusus Terjadwal */}
                  {allClockOutDates.length > 0 && (
                    <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '0.85rem' }}>
                      <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#475569', marginBottom: '0.45rem' }}>
                        Daftar Setel Jam Pulang Khusus:
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {allClockOutDates.map(dKey => {
                          const item = clockOutOverrides[dKey]
                          const isToday = dKey === todayStr
                          const scopeLabel = item.targetScope === 'shift'
                            ? (shiftSystem.shifts?.[item.targetShiftId]?.name || item.targetShiftId)
                            : (item.targetScope === 'selected' ? `${(item.targetTeacherIds || []).length} Pegawai` : 'Semua Pegawai')

                          return (
                            <div
                              key={dKey}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '0.5rem 0.75rem',
                                background: isToday ? '#ECFDF5' : '#F8FAFC',
                                border: isToday ? '1px solid #A7F3D0' : '1px solid #E2E8F0',
                                borderRadius: '8px',
                                fontSize: '0.75rem'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span style={{
                                  padding: '2px 6px',
                                  borderRadius: '5px',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  background: '#D1FAE5',
                                  color: '#065F46'
                                }}>
                                  🕒 {item.customJamPulang} WITA
                                </span>
                                <strong style={{ color: isToday ? '#065F46' : '#1E293B' }}>
                                  {dKey} {isToday ? '(Hari Ini)' : ''}
                                </strong>
                                <span style={{ color: '#64748B' }}>• {scopeLabel}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveCustomClockOut(dKey)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#DC2626',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  fontSize: '0.72rem',
                                  padding: '2px 6px'
                                }}
                              >
                                Hapus
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Modal Footer */}
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', paddingTop: '1rem', borderTop: '1px solid #E2E8F0', marginTop: '1rem' }}>
                  <button
                    type="button"
                    onClick={() => setShowCustomClockOutModal(false)}
                    style={{
                      padding: '0.6rem 1.15rem',
                      borderRadius: '10px',
                      background: '#F1F5F9',
                      border: 'none',
                      color: '#475569',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: 'pointer'
                    }}
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    disabled={savingCustomClockOut}
                    onClick={handleApplyCustomClockOut}
                    style={{
                      padding: '0.6rem 1.35rem',
                      borderRadius: '10px',
                      background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                      border: 'none',
                      color: '#FFFFFF',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: savingCustomClockOut ? 'not-allowed' : 'pointer',
                      boxShadow: '0 2px 8px rgba(5, 150, 105, 0.35)'
                    }}
                  >
                    {savingCustomClockOut ? 'Menyimpan...' : 'Simpan Jam Pulang Khusus'}
                  </button>
                </div>
              </div>
            </div>
          )
        })()}

        {activeTab === 'laporan' && (
          <div className="fade-in">
             <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <button onClick={() => setActiveTab('overview')} style={{ background: 'white', border: 'none', cursor: 'pointer', padding: '0.5rem', borderRadius: '12px' }}>
                    <ArrowLeft size={20} />
                  </button>
                  <h3 style={{ fontSize: '1.125rem', margin: 0, fontWeight: 800 }}>Laporan & Rekapitulasi Presensi</h3>
                </div>
             </div>

             <RekapPresensiPegawai
               role="admin"
               mode="all"
               currentUser={admin}
               pegawaiList={pegawaiData}
               absensiData={absensiData}
               loading={loadingData}
               selectedMonth={laporanBulan}
               onMonthChange={(m) => {
                 setLaporanBulan(m)
               }}
               onRefresh={() => {
                 if (typeof loadRekapPresensi === 'function') loadRekapPresensi()
                 if (typeof loadHistory === 'function') loadHistory(historyMonth)
               }}
               schoolName={namaSekolah}
               schoolLogo={logoSekolah}
               hariKerja={hariKerja || 5}
               onOpenExportModal={handleOpenExportModal}
             />
          </div>
        )}

        {activeTab === 'pengumuman' && (
          <div className="fade-in">
             <div className="flex items-center gap-3 mb-6">
                <button onClick={() => setActiveTab('overview')} style={{ background: 'white', border: 'none', cursor: 'pointer', padding: '0.5rem', borderRadius: '12px' }}>
                  <ArrowLeft size={20} />
                </button>
                <h3 style={{ fontSize: '1.125rem', margin: 0 }}>Notifikasi & Pengumuman</h3>
             </div>
             
             <div className="card" style={{ border: 'none', background: 'white', marginBottom: '2rem' }}>
               <h4 style={{ fontSize: '1rem', marginBottom: '1rem' }}>Buat Pengumuman Baru</h4>
               <form onSubmit={tambahPengumuman}>
                 <div className="input-group">
                   <textarea name="pesan" className="input" rows="3" placeholder="Tulis pesan atau notifikasi..." required style={{ resize: 'vertical' }}></textarea>
                 </div>
                 
                 <div className="input-group" style={{ marginTop: '1rem' }}>
                   <label className="input-label" style={{ fontSize: '0.85rem' }}>Kirim Ke</label>
                   <select className="input" value={targetType} onChange={(e) => setTargetType(e.target.value)} style={{ padding: '0.75rem', borderRadius: '12px' }}>
                      <option value="all">Semua Pegawai</option>
                      <option value="selected">Pegawai Tertentu</option>
                   </select>
                 </div>
                 
                 {targetType === 'selected' && (
                    <div className="input-group" style={{ marginTop: '0.5rem', maxHeight: '200px', overflowY: 'auto', background: '#F8FAFC', padding: '1rem', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
                       {pegawaiData.length === 0 ? <p className="text-muted text-sm m-0">Memuat data pegawai...</p> : pegawaiData.map(p => (
                          <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem 0', cursor: 'pointer', borderBottom: '1px solid #F1F5F9' }}>
                             <input type="checkbox" checked={selectedPegawai.includes(p.id)} onChange={(e) => {
                                if (e.target.checked) setSelectedPegawai([...selectedPegawai, p.id]);
                                else setSelectedPegawai(selectedPegawai.filter(id => id !== p.id));
                             }} style={{ width: '18px', height: '18px', cursor: 'pointer' }} />
                             <span style={{ fontSize: '0.95rem', color: '#334E68' }}>{p.full_name || p.email}</span>
                          </label>
                       ))}
                    </div>
                 )}

                 <button type="submit" className="btn" style={{ padding: '1rem', marginTop: '1.25rem', width: '100%', background: '#EC4899', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center' }}>
                   <Bell size={18} /> Kirim Notifikasi
                 </button>
               </form>
             </div>

             <h4 style={{ fontSize: '1rem', marginBottom: '1rem' }}>Riwayat Pengumuman</h4>
             {loadingData ? <p className="text-muted">Memuat data...</p> : (
               <div className="flex flex-col gap-3">
                 {pengumumanData.length === 0 && <p className="text-muted">Belum ada pengumuman.</p>}
                 {pengumumanData.map(p => (
                   <div key={p.id} className="card" style={{ padding: '1rem', border: '1px solid #F1F5F9', borderRadius: '16px', background: 'white' }}>
                     <div className="flex justify-between items-start mb-2">
                       <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                         {new Date(p.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                       </span>
                       <button onClick={() => hapusPengumuman(p.id)} style={{ background: 'none', border: 'none', color: '#EF4444', cursor: 'pointer' }}>
                         <Trash2 size={16} />
                       </button>
                     </div>
                     <div style={{ margin: 0, fontSize: '0.9rem', color: '#1E293B', lineHeight: '1.65', whiteSpace: 'pre-line', fontWeight: 500 }}>{p.pesan}</div>
                   </div>
                 ))}
               </div>
             )}
          </div>
        )}

        
        {/* ============================================================== */}
        {/* TAB: SISTEM PEMBELAJARAN (ENTERPRISE ACADEMIC MANAGEMENT)      */}
        {/* ============================================================== */}
        {activeTab === 'kbm' && (
          <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {kbmAdminSubTab === 'menu' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* Real-time Metric Badges */}
                <h3 style={{ marginBottom: '0.25rem', fontSize: '1.15rem' }}>Statistik Akademik & KBM</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
                  <div className="card text-center" style={{ padding: '1.5rem 1rem', borderRadius: '20px', border: 'none', background: 'var(--surface)', boxShadow: '0 4px 15px rgba(79, 70, 229, 0.12)' }}>
                    <School size={28} color="#4F46E5" style={{ margin: '0 auto 0.5rem auto' }} />
                    <h2 style={{ fontSize: '1.8rem', color: '#4F46E5', margin: '0 0 0.25rem 0' }}>{kbmClasses.length}</h2>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, fontWeight: '600' }}>TOTAL KELAS / ROMBEL</p>
                  </div>
                  <div className="card text-center" style={{ padding: '1.5rem 1rem', borderRadius: '20px', border: 'none', background: 'var(--surface)', boxShadow: '0 4px 15px rgba(16, 185, 129, 0.12)' }}>
                    <Users size={28} color="#10B981" style={{ margin: '0 auto 0.5rem auto' }} />
                    <h2 style={{ fontSize: '1.8rem', color: '#10B981', margin: '0 0 0.25rem 0' }}>{totalStudentsCount}</h2>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, fontWeight: '600' }}>TOTAL SISWA TERDAFTAR</p>
                  </div>
                  <div className="card text-center" style={{ padding: '1.5rem 1rem', borderRadius: '20px', border: 'none', background: 'var(--surface)', boxShadow: '0 4px 15px rgba(147, 51, 234, 0.12)' }}>
                    <Award size={28} color="#9333EA" style={{ margin: '0 auto 0.5rem auto' }} />
                    <h2 style={{ fontSize: '1.8rem', color: '#9333EA', margin: '0 0 0.25rem 0' }}>{totalGradesCount}</h2>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, fontWeight: '600' }}>DATA NILAI TERINPUT</p>
                  </div>
                  <div className="card text-center" style={{ padding: '1.5rem 1rem', borderRadius: '20px', border: 'none', background: 'var(--surface)', boxShadow: '0 4px 15px rgba(245, 158, 11, 0.12)' }}>
                    <BookOpen size={28} color="#F59E0B" style={{ margin: '0 auto 0.5rem auto' }} />
                    <h2 style={{ fontSize: '1.8rem', color: '#F59E0B', margin: '0 0 0.25rem 0' }}>{totalJournalsCount}</h2>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, fontWeight: '600' }}>JURNAL PEMBELAJARAN</p>
                  </div>
                </div>

                {/* Grid Menu Cards Admin KBM: Hanya Rekapitulasi & Master KBM */}
                <h3 style={{ margin: '0.5rem 0 0 0', fontSize: '1.15rem' }}>Menu Modul Pembelajaran (Admin)</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
                  {/* Card 1: Rekapitulasi & Cetak Laporan */}
                  <div
                    onClick={() => setKbmAdminSubTab('rekap')}
                    className="card"
                    style={{ cursor: 'pointer', border: 'none', padding: '1.75rem 1.25rem', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)', transition: 'transform 0.2s' }}
                  >
                    <div style={{ width: '68px', height: '68px', borderRadius: '22px', background: 'linear-gradient(135deg, #F59E0B 0%, #FBBF24 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem', boxShadow: '0 8px 16px rgba(245, 158, 11, 0.25)' }}>
                      <FileSpreadsheet size={34} color="white" />
                    </div>
                    <h3 style={{ fontSize: '1.05rem', margin: 0, fontWeight: '700' }}>Rekapitulasi KBM & Cetak</h3>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0.35rem 0 0 0' }}>Unduh rekap presensi (harian/bulanan/semester), legger nilai & jurnal semua kelas</p>
                  </div>

                  {/* Card 2: Master KBM (Siswa, Rombel & Mapel) */}
                  <div
                    onClick={() => setKbmAdminSubTab('master_siswa')}
                    className="card"
                    style={{ cursor: 'pointer', border: 'none', padding: '1.75rem 1.25rem', borderRadius: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)', transition: 'transform 0.2s' }}
                  >
                    <div style={{ width: '68px', height: '68px', borderRadius: '22px', background: 'linear-gradient(135deg, #4F46E5 0%, #818CF8 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem', boxShadow: '0 8px 16px rgba(79, 70, 229, 0.25)' }}>
                      <Users size={34} color="white" />
                    </div>
                    <h3 style={{ fontSize: '1.05rem', margin: 0, fontWeight: '700' }}>Master KBM</h3>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0.35rem 0 0 0' }}>Kelola rombongan belajar kelas, siswa & pengaturan mata pelajaran</p>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* Header Sub-Halaman dengan Navigasi Kembali & Switcher Pills */}
                <div className="card" style={{ padding: '0.85rem 1.25rem', background: 'white', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                  <button
                    onClick={() => setKbmAdminSubTab('menu')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      fontSize: '0.8rem',
                      fontWeight: 'bold',
                      color: '#4F46E5',
                      background: '#EEF2FF',
                      border: 'none',
                      padding: '0.5rem 0.9rem',
                      borderRadius: '10px',
                      cursor: 'pointer'
                    }}
                  >
                    <ArrowLeft size={16} />
                    <span>Kembali ke Menu KBM</span>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflowX: 'auto', padding: '2px 0' }}>
                    <button
                      onClick={() => setKbmAdminSubTab('rekap')}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '10px',
                        fontSize: '0.78rem',
                        fontWeight: 'bold',
                        border: 'none',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        background: kbmAdminSubTab === 'rekap' ? '#EA580C' : '#F1F5F9',
                        color: kbmAdminSubTab === 'rekap' ? 'white' : '#475569',
                        boxShadow: kbmAdminSubTab === 'rekap' ? '0 2px 5px rgba(234, 88, 12, 0.25)' : 'none'
                      }}
                    >
                      📊 Rekapitulasi & Cetak
                    </button>
                    <button
                      onClick={() => setKbmAdminSubTab('master_siswa')}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '10px',
                        fontSize: '0.78rem',
                        fontWeight: 'bold',
                        border: 'none',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        background: kbmAdminSubTab === 'master_siswa' ? '#1E293B' : '#F1F5F9',
                        color: kbmAdminSubTab === 'master_siswa' ? 'white' : '#475569',
                        boxShadow: kbmAdminSubTab === 'master_siswa' ? '0 2px 5px rgba(30, 41, 59, 0.25)' : 'none'
                      }}
                    >
                      ⚙️ Master KBM
                    </button>
                  </div>
                </div>

                {/* Sub-Modul Content */}
                {kbmAdminSubTab === 'rekap' && (
                  <RekapDanLaporan
                    classes={kbmClasses}
                    user={admin}
                    schoolInfo={{ schoolName: namaSekolah, principalName: kepsekNama || '', principalNIP: kepsekNip || '', kkm: 75, appMode: 'SD' }}
                  />
                )}

                {kbmAdminSubTab === 'master_siswa' && (
                  <MasterSiswaDanKelas
                    user={{ ...admin, role: 'admin' }}
                    profile={{ ...admin, role: 'admin' }}
                    schoolInfo={{ 
                      schoolName: namaSekolah, 
                      nama_sekolah: namaSekolah, 
                      logo_sekolah: logoSekolah, 
                      schoolLogo: logoSekolah 
                    }}
                    onRefresh={loadKbmClasses}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'pengaturan' && (
          <div className="fade-in">
             <div className="flex items-center gap-3 mb-6">
                <button onClick={() => setActiveTab('overview')} style={{ background: 'white', border: 'none', cursor: 'pointer', padding: '0.5rem', borderRadius: '12px' }}>
                  <ArrowLeft size={20} />
                </button>
                <h3 style={{ fontSize: '1.125rem', margin: 0 }}>Pengaturan</h3>
             </div>
             
             {/* Profil Akun Administrator */}
             <div className="card" style={{ border: 'none', background: 'white', marginBottom: '2rem' }}>
               <h4 style={{ fontSize: '1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                 <UserCircle size={20} color="var(--primary)" /> Profil Akun Administrator
               </h4>
               <form onSubmit={async (e) => {
                 e.preventDefault();
                 setProfileSaving(true);
                 const formData = new FormData(e.target);
                 const newFullName = formData.get('full_name')?.toString().trim();
                 const newNip = formData.get('nip')?.toString().trim();
                 const newJabatan = formData.get('jabatan')?.toString().trim();
                 const newRole = formData.get('role')?.toString().trim();
                 const newTipePerangkat = formData.get('tipe_perangkat');

                 const updates = {
                   full_name: newFullName,
                   nip: newNip,
                   jabatan: newJabatan,
                   role: newRole || 'admin'
                 };

                 try {
                   let targetUserId = admin?.id;
                   const isValidId = isValidUUID(targetUserId);

                   if (!isValidId) {
                     try {
                       if (admin?.email) {
                         const { data: profByEmail } = await supabase.from('profiles').select('id').eq('email', admin.email.toLowerCase().trim()).maybeSingle();
                         if (profByEmail?.id && isValidUUID(profByEmail.id)) {
                           targetUserId = profByEmail.id;
                         }
                       }
                       if (!isValidUUID(targetUserId)) {
                         const { data: profByRole } = await supabase.from('profiles').select('id').eq('role', 'admin').limit(1).maybeSingle();
                         if (profByRole?.id && isValidUUID(profByRole.id)) {
                           targetUserId = profByRole.id;
                         }
                       }
                     } catch (e) {}

                     if (!isValidUUID(targetUserId)) {
                       targetUserId = generateUUID();
                     }
                   }

                   // Lakukan update profil di PostgreSQL Supabase
                   let profileUpdated = false;
                   try {
                     const { data: existingRow } = await supabase.from('profiles').select('id').eq('id', targetUserId).maybeSingle();
                     if (existingRow) {
                       const { error } = await supabase.from('profiles').update(updates).eq('id', targetUserId);
                       if (!error) profileUpdated = true;
                     } else {
                       const { error: insErr } = await supabase.from('profiles').insert([{
                         id: targetUserId,
                         email: admin?.email || 'admin@sekolah.edu',
                         ...updates
                       }]);
                       if (!insErr) profileUpdated = true;
                     }
                   } catch (errDb) {
                     console.warn('Update profiles direct error (handled):', errDb);
                   }

                   // Fallback update jika berdasarkan email
                   if (!profileUpdated && admin?.email) {
                     try {
                       await supabase.from('profiles').update(updates).eq('email', admin.email.toLowerCase().trim());
                     } catch (e) {}
                   }

                   // Sinkronkan ke kredensial pimpinan di Cloud Pengumuman & Pengembang
                   try {
                     await updateLeaderAccountCredentials({
                       role: 'admin',
                       email: admin?.email,
                       fullName: newFullName,
                       targetUserId: targetUserId,
                       supabase
                     });
                   } catch (e) {
                     console.warn('Sync leader credentials warning:', e);
                   }

                   // Update state lokal admin & storage
                   setAdmin(prev => ({ ...prev, id: targetUserId, ...updates, tipe_perangkat: newTipePerangkat }));
                   localStorage.setItem(`guru_tipe_perangkat_${targetUserId}`, newTipePerangkat);
                   if (targetUserId !== admin?.id) {
                     localStorage.setItem(`guru_tipe_perangkat_${admin?.id}`, newTipePerangkat);
                   }

                   // Update sesi lokal (panrita_developer_session)
                   const devSession = localStorage.getItem('panrita_developer_session');
                   if (devSession) {
                     try {
                       const parsed = JSON.parse(devSession);
                       if (parsed && parsed.user) {
                         parsed.user.id = targetUserId;
                         parsed.user.full_name = newFullName;
                         parsed.user.role = newRole || 'admin';
                         localStorage.setItem('panrita_developer_session', JSON.stringify(parsed));
                       }
                     } catch (e) {}
                   }

                   try {
                     await saveTeacherAssignmentToCloud({
                       teacherId: targetUserId,
                       tipe: newRole || admin?.role || 'admin',
                       mapel: '',
                       jabatan: newJabatan,
                       assignedClasses: [],
                       tipe_perangkat: newTipePerangkat,
                       supabase
                     });
                   } catch (e) {
                     console.warn('Sync admin assignment warning:', e);
                   }

                   alert("Profil akun administrator berhasil diperbarui!");
                 } catch (err) {
                   alert("Gagal memperbarui profil: " + err.message);
                 } finally {
                   setProfileSaving(false);
                 }
               }}>
                 {/* Foto Profil */}
                 <div className="input-group" style={{ marginBottom: '1.25rem' }}>
                   <label className="input-label">Foto Profil</label>
                   <div className="flex gap-4 items-center">
                     <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: '#F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', border: '1px solid #E2E8F0' }}>
                       {admin?.foto_profil ? (
                         <img src={admin.foto_profil} alt="Foto Profil" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                       ) : (
                         <UserCircle size={36} color="var(--text-muted)" />
                       )}
                     </div>
                     <label className="btn" style={{ background: '#F1F5F9', color: '#1E293B', cursor: 'pointer', padding: '0.5rem 1rem', fontSize: '0.875rem', borderRadius: '12px' }}>
                       {uploadingAdminPhoto ? 'Mengunggah...' : 'Ubah Foto'}
                       <input
                         type="file"
                         accept="image/*"
                         style={{ display: 'none' }}
                         disabled={uploadingAdminPhoto}
                         onChange={async (e) => {
                           const file = e.target.files?.[0];
                           if (!file || !admin?.id) return;
                           setUploadingAdminPhoto(true);
                           try {
                             const reader = new FileReader();
                             reader.onload = async (ev) => {
                               try {
                                 const webp = await convertToWebP(ev.target.result, 0.8, 600);
                                 const res = await fetch(webp);
                                 const blob = await res.blob();
                                 const targetId = isValidUUID(admin?.id) ? admin.id : 'admin';
                                 const fileName = `avatar-${targetId}-${Date.now()}.webp`;
                                 const { error: upErr } = await supabase.storage.from('avatars').upload(fileName, blob, { contentType: 'image/webp' });
                                 if (upErr) throw upErr;
                                 const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(fileName);
                                 if (isValidUUID(admin?.id)) {
                                   await supabase.from('profiles').update({ foto_profil: publicUrl }).eq('id', admin.id);
                                 } else if (admin?.email) {
                                   await supabase.from('profiles').update({ foto_profil: publicUrl }).eq('email', admin.email.toLowerCase().trim());
                                 }
                                 setAdmin(prev => ({ ...prev, foto_profil: publicUrl }));
                                 alert("Foto profil berhasil diperbarui!");
                               } catch (uploadErr) {
                                 alert("Gagal mengunggah foto: " + uploadErr.message);
                               } finally {
                                 setUploadingAdminPhoto(false);
                               }
                             };
                             reader.readAsDataURL(file);
                           } catch (err) {
                             alert("Gagal membaca file: " + err.message);
                             setUploadingAdminPhoto(false);
                           }
                         }}
                       />
                     </label>
                   </div>
                 </div>

                 {/* Nama Lengkap */}
                 <div className="input-group" style={{ marginBottom: '1rem' }}>
                   <label className="input-label">Nama Lengkap & Gelar</label>
                   <input type="text" name="full_name" className="input" defaultValue={admin?.full_name || ''} required />
                 </div>

                 {/* NIP / ID Pegawai */}
                 <div className="input-group" style={{ marginBottom: '1rem' }}>
                   <label className="input-label">NIP / ID Pegawai</label>
                   <input type="text" name="nip" className="input" defaultValue={admin?.nip || ''} placeholder="Contoh: 19800101 200501 1 001" />
                 </div>

                 {/* Jabatan */}
                 <div className="input-group" style={{ marginBottom: '1rem' }}>
                   <label className="input-label">Jabatan</label>
                   <input type="text" name="jabatan" className="input" defaultValue={admin?.jabatan || (admin?.role === 'kepsek' ? 'Kepala Sekolah' : 'Administrator')} required />
                 </div>

                 {/* Tipe Penugasan (Admin / Kepsek) */}
                 <div className="input-group" style={{ marginBottom: '1rem' }}>
                   <label className="input-label">Tipe Penugasan</label>
                   <select name="role" className="input" defaultValue={admin?.role || 'admin'}>
                     <option value="admin">Administrator</option>
                     <option value="kepsek">Kepala Sekolah</option>
                   </select>
                 </div>

                 {/* Tipe Perangkat (Android / iPhone) */}
                 <div className="input-group" style={{ marginBottom: '1rem' }}>
                   <label className="input-label">Tipe Perangkat Absensi</label>
                   <select name="tipe_perangkat" className="input" defaultValue={admin?.tipe_perangkat || localStorage.getItem(`guru_tipe_perangkat_${admin?.id}`) || 'android'}>
                     <option value="android">📱 Android (APK Resmi)</option>
                     <option value="iphone">🍏 iPhone (Safari / Chrome iOS)</option>
                   </select>
                 </div>

                 <button type="submit" disabled={profileSaving} className="btn btn-primary" style={{ padding: '0.85rem 1.5rem', background: '#2563EB', color: 'white', fontWeight: 'bold', borderRadius: '12px', width: '100%' }}>
                   {profileSaving ? 'Menyimpan Profil...' : 'Simpan Profil Administrator'}
                 </button>
               </form>
             </div>

             {/* Data Kepala Sekolah & Pejabat Pengesahan Dokumen */}
             <div className="card" style={{ border: 'none', background: 'white', marginBottom: '2rem' }}>
               <h4 style={{ fontSize: '1rem', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                 <ShieldCheck size={20} color="#4F46E5" /> Data Kepala Sekolah (Pengesahan, Persuratan & Modul Ajar)
               </h4>
               <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1.25rem' }}>
                 Nama dan NIP Kepala Sekolah ini otomatis diambil dari profil Kepala Sekolah dan dapat diedit oleh Admin di sini. Setelah disimpan, perubahan akan otomatis memperbarui seluruh dokumen Persuratan Sekolah, Rekap Laporan KBM, dan TTD Pengesahan Modul Ajar.
               </p>
               <form onSubmit={async (e) => {
                 e.preventDefault();
                 setSavingKepsek(true);
                 try {
                   await saveKepsekConfigToCloud({
                     supabase,
                     kepsekNama,
                     kepsekNip,
                     kepsekJabatan
                   });
                   await loadPegawai();
                   alert("Data Kepala Sekolah berhasil disimpan dan diperbarui di seluruh persuratan, rekap, dan modul ajar!");
                 } catch (err) {
                   alert("Gagal menyimpan data Kepala Sekolah: " + err.message);
                 } finally {
                   setSavingKepsek(false);
                 }
               }}>
                 <div className="input-group" style={{ marginBottom: '1rem' }}>
                   <label className="input-label" style={{ fontSize: '0.85rem' }}>Nama Lengkap & Gelar Kepala Sekolah</label>
                   <input
                     type="text"
                     name="kepsek_nama"
                     className="input"
                     value={kepsekNama}
                     onChange={(e) => setKepsekNama(e.target.value)}
                     placeholder="Contoh: KURNIATI, S.Pd., M.Pd."
                     required
                   />
                 </div>

                 <div className="input-group" style={{ marginBottom: '1rem' }}>
                   <label className="input-label" style={{ fontSize: '0.85rem' }}>NIP Kepala Sekolah</label>
                   <input
                     type="text"
                     name="kepsek_nip"
                     className="input"
                     value={kepsekNip}
                     onChange={(e) => setKepsekNip(e.target.value)}
                     placeholder="Contoh: 19811208 200801 2 007"
                     required
                   />
                 </div>

                 <div className="input-group" style={{ marginBottom: '1.25rem' }}>
                   <label className="input-label" style={{ fontSize: '0.85rem' }}>Jabatan Kepala Sekolah</label>
                   <input
                     type="text"
                     name="kepsek_jabatan"
                     className="input"
                     value={kepsekJabatan}
                     onChange={(e) => setKepsekJabatan(e.target.value)}
                     placeholder="Contoh: Kepala UPTD SPF SD Inpres Tangkala II"
                     required
                   />
                 </div>

                 <button
                   type="submit"
                   disabled={savingKepsek}
                   className="btn btn-primary"
                   style={{ padding: '0.85rem 1.5rem', background: '#4F46E5', color: 'white', fontWeight: 'bold', borderRadius: '12px', width: '100%' }}
                 >
                   {savingKepsek ? 'Menyimpan Data Kepala Sekolah...' : 'Simpan Data Kepala Sekolah'}
                 </button>
               </form>
             </div>

             <div className="card" style={{ border: 'none', background: 'white', marginBottom: '2rem' }}>
               <h4 style={{ fontSize: '1rem', marginBottom: '1rem' }}>Profil Sekolah</h4>
               <form onSubmit={async (e) => {
                 e.preventDefault();
                 setLoadingData(true);
                 const formData = new FormData(e.target);
                 const sName = formData.get('nama_sekolah')?.toString().trim();
                 try {
                   await saveSchoolSettings({ nama_sekolah: sName, logo_sekolah: logoSekolah }, supabase);
                   setNamaSekolah(sName);
                   alert('Pengaturan Profil Sekolah berhasil disimpan!');
                 } catch (err) {
                   alert('Gagal menyimpan profil sekolah: ' + err.message);
                 } finally {
                   setLoadingData(false);
                 }
               }}>
                 <div className="input-group">
                   <label className="input-label">Nama Sekolah / Instansi</label>
                   <input type="text" name="nama_sekolah" className="input" defaultValue={namaSekolah} required />
                 </div>
                 <div className="input-group">
                   <label className="input-label">Logo Sekolah</label>
                   <div className="flex gap-4 items-center">
                     <div style={{ width: '60px', height: '60px', borderRadius: '12px', background: '#F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', border: '1px solid #E2E8F0' }}>
                       {logoSekolah ? <img src={logoSekolah} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <ShieldCheck size={24} color="var(--text-muted)" />}
                     </div>
                     <label className="btn" style={{ background: '#F1F5F9', color: '#1E293B', cursor: 'pointer', padding: '0.5rem 1rem', fontSize: '0.875rem', borderRadius: '12px' }}>
                       {uploadingLogo ? '...' : 'Upload Logo'}
                       <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleLogoUpload} disabled={uploadingLogo} />
                     </label>
                   </div>
                 </div>
                 <button type="submit" className="btn btn-primary" style={{ padding: '1rem', marginTop: '1rem', background: '#F59E0B' }}>Simpan Pengaturan</button>
               </form>
             </div>

             <div className="card" style={{ border: 'none', background: 'white', marginBottom: '2rem' }}>
               <h4 style={{ fontSize: '1rem', marginBottom: '1rem' }}>Sistem Hari Kerja</h4>
               <form onSubmit={async (e) => {
                 e.preventDefault();
                 setLoadingData(true);
                 const val = parseInt(e.target.hari_kerja.value);
                 try {
                   await saveSchoolSettings({ hari_kerja: val }, supabase);
                   setHariKerja(val);
                   alert("Sistem Hari Kerja berhasil diperbarui!");
                 } catch (err) {
                   alert("Gagal memperbarui hari kerja: " + err.message);
                 } finally {
                   setLoadingData(false);
                 }
               }}>
                 <div className="input-group">
                   <select name="hari_kerja" className="input" defaultValue={hariKerja}>
                      <option value="5">5 Hari Kerja (Senin - Jumat)</option>
                      <option value="6">6 Hari Kerja (Senin - Sabtu)</option>
                   </select>
                 </div>
                 <button type="submit" className="btn" style={{ padding: '1rem', marginTop: '0.5rem', background: '#4F46E5', color: 'white', width: '100%' }}>Simpan Hari Kerja</button>
               </form>
             </div>

             <div className="card" style={{ border: 'none', background: 'white', marginBottom: '2rem' }}>
               <h4 style={{ fontSize: '1rem', marginBottom: '1rem' }}>Format Rekapitulasi Bulanan</h4>
               <form onSubmit={async (e) => {
                 e.preventDefault();
                 setLoadingData(true);
                 const val = e.target.rekap_tampil_jam.value === 'true';
                 try {
                   await saveSchoolSettings({ rekap_tampil_jam: val }, supabase);
                   setRekapTampilJam(val);
                   alert("Format Rekapitulasi berhasil diperbarui!");
                 } catch (err) {
                   alert("Gagal memperbarui format rekap: " + err.message);
                 } finally {
                   setLoadingData(false);
                 }
               }}>
                 <div className="input-group">
                   <select name="rekap_tampil_jam" className="input" defaultValue={rekapTampilJam.toString()}>
                      <option value="false">Mode Ringkas: Hanya Tanda (✓ / S / I)</option>
                      <option value="true">Mode Detail: Tanda + Jam Masuk & Pulang</option>
                   </select>
                   <p className="text-muted" style={{ fontSize: '0.75rem', marginTop: '0.5rem' }}>Pilih Mode Ringkas agar tabel rekap bulanan berukuran lebih kecil dan mudah dimuat dalam 1 halaman cetak (PDF).</p>
                 </div>
                 <button type="submit" className="btn" style={{ padding: '1rem', marginTop: '0.5rem', background: '#4F46E5', color: 'white', width: '100%' }}>Simpan Format Rekap</button>
               </form>
             </div>

             <div className="card" style={{ border: 'none', background: 'white', marginBottom: '2rem' }}>
               <h4 style={{ fontSize: '1rem', marginBottom: '1rem' }}>Validasi Lokasi GPS (Geofencing)</h4>
                <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1rem' }}>
                  Wajibkan guru berada di dalam radius area sekolah saat melakukan Clock In / Clock Out.
                </p>
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  setLoadingData(true);
                  const isEnabled = true;
                  const lat = parseFloat(e.target.school_lat.value) || 0;
                  const lng = parseFloat(e.target.school_lng.value) || 0;
                  const radius = parseInt(e.target.school_radius.value) || 100;

                  const payload = {
                    geofence_enabled: true,
                    school_lat: lat,
                    school_lng: lng,
                    school_radius: radius
                  };

                  try {
                    await saveSchoolSettings(payload, supabase);
                    setGeofenceEnabled(true);
                    setSchoolLat(lat);
                    setSchoolLng(lng);
                    setSchoolRadius(radius);
                    alert("Pengaturan Geofencing berhasil disimpan!");
                  } catch (err) {
                    alert("Gagal menyimpan geofencing: " + err.message);
                  } finally {
                    setLoadingData(false);
                  }
                }}>
                  <div className="input-group" style={{ marginBottom: '1.25rem' }}>
                    <div style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '0.65rem 1rem',
                      borderRadius: '12px',
                      background: '#F0FDF4',
                      border: '1.5px solid #BBF7D0',
                      color: '#166534',
                      fontSize: '0.875rem',
                      fontWeight: 700
                    }}>
                      <span>🔒 Status Geofencing: Aktif (Wajib di Area Sekolah)</span>
                    </div>
                    <input type="hidden" name="geofence_enabled" value="true" />
                  </div>

                  {/* Interactive Map Picker */}
                  <GeofenceMapPicker
                    lat={schoolLat}
                    lng={schoolLng}
                    radius={schoolRadius}
                    onLocationChange={(newLat, newLng) => {
                      setSchoolLat(newLat)
                      setSchoolLng(newLng)
                    }}
                  />

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <div className="input-group">
                      <label className="input-label" style={{ fontSize: '0.85rem' }}>Latitude Sekolah</label>
                      <input
                        type="number"
                        step="any"
                        name="school_lat"
                        className="input"
                        value={schoolLat}
                        onChange={(e) => setSchoolLat(parseFloat(e.target.value) || 0)}
                        required
                      />
                    </div>
                    <div className="input-group">
                      <label className="input-label" style={{ fontSize: '0.85rem' }}>Longitude Sekolah</label>
                      <input
                        type="number"
                        step="any"
                        name="school_lng"
                        className="input"
                        value={schoolLng}
                        onChange={(e) => setSchoolLng(parseFloat(e.target.value) || 0)}
                        required
                      />
                    </div>
                  </div>

                  <div className="input-group">
                    <label className="input-label" style={{ fontSize: '0.85rem' }}>Radius Toleransi (Meter)</label>
                    <input
                      type="number"
                      name="school_radius"
                      className="input"
                      value={schoolRadius}
                      onChange={(e) => setSchoolRadius(parseInt(e.target.value) || 50)}
                      min="10"
                      max="2000"
                      placeholder="Contoh: 100"
                      required
                    />
                    <span className="text-muted" style={{ fontSize: '0.75rem', display: 'block', marginTop: '0.25rem' }}>Jarak maksimal dari titik pusat sekolah (misal: 100 meter).</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (navigator.geolocation) {
                        navigator.geolocation.getCurrentPosition(
                          (pos) => {
                            setSchoolLat(pos.coords.latitude);
                            setSchoolLng(pos.coords.longitude);
                            alert("Lokasi GPS berhasil diambil:\nLat: " + pos.coords.latitude + "\nLng: " + pos.coords.longitude);
                          },
                          (err) => alert("Gagal mengambil GPS: " + err.message),
                          { enableHighAccuracy: true }
                        );
                      } else {
                        alert("Browser tidak mendukung geolokasi.");
                      }
                    }}
                    className="btn"
                    style={{ background: '#F1F5F9', color: '#1E293B', marginBottom: '0.75rem', fontSize: '0.85rem', padding: '0.75rem' }}
                  >
                    📍 Ambil Titik Lokasi Saya Sekarang
                  </button>

                  <button type="submit" className="btn" style={{ padding: '1rem', background: '#10B981', color: 'white', width: '100%' }}>
                    Simpan Lokasi Geofencing
                  </button>
                </form>
              </div>

              <div className="card" style={{ border: 'none', background: 'white', marginBottom: '2rem' }}>
                <h4 style={{ fontSize: '1rem', marginBottom: '1rem' }}>Daftar Hari Libur (Manual)</h4>
               <form onSubmit={async (e) => {
                 e.preventDefault();
                 const startDateStr = e.target.tanggal_mulai.value;
                 const endDateStr = e.target.tanggal_selesai.value || startDateStr;
                 const keterangan = e.target.keterangan.value;
                 if(!startDateStr || !keterangan) return;
                 
                 const startDate = new Date(startDateStr);
                 const endDate = new Date(endDateStr);
                 
                 if (endDate < startDate) return alert("Tanggal selesai tidak boleh lebih kecil dari tanggal mulai.");
                 
                 setLoadingData(true);
                 const payload = [];
                 let currDate = new Date(startDate);
                 while(currDate <= endDate) {
                    payload.push({
                       tanggal: currDate.toLocaleDateString('en-CA'),
                       keterangan: keterangan
                    })
                    currDate.setDate(currDate.getDate() + 1);
                 }
                 
                 const { data, error } = await supabase.from('hari_libur').insert(payload).select();
                 if(!error && data) {
                    const mergedData = [...data, ...hariLiburData].sort((a,b) => new Date(b.tanggal) - new Date(a.tanggal));
                    setHariLiburData(mergedData.slice(0, 50));
                    e.target.reset();
                    alert("Hari libur berhasil ditambahkan!");
                 } else {
                    alert("Gagal menambahkan hari libur.");
                 }
                 setLoadingData(false);
               }}>
                 <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <div>
                       <label className="text-muted" style={{ fontSize: '0.75rem' }}>Mulai Tanggal</label>
                       <input type="date" name="tanggal_mulai" className="input" required />
                    </div>
                    <div>
                       <label className="text-muted" style={{ fontSize: '0.75rem' }}>Sampai Tanggal (Opsional)</label>
                       <input type="date" name="tanggal_selesai" className="input" />
                    </div>
                 </div>
                 <input type="text" name="keterangan" className="input" placeholder="Keterangan libur (misal: Cuti Bersama)" required />
                 <button type="submit" className="btn" style={{ padding: '0.8rem', marginTop: '0.5rem', background: '#10B981', color: 'white', width: '100%' }}>Tambah Hari Libur</button>
               </form>
               
               <div style={{ marginTop: '1.5rem' }}>
                  {hariLiburData.length === 0 ? <p className="text-muted" style={{ fontSize: '0.85rem' }}>Belum ada hari libur tersimpan.</p> : hariLiburData.map(h => (
                     <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem', borderBottom: '1px solid #F1F5F9' }}>
                        <div>
                           <div style={{ fontWeight: '600', color: '#1E293B', fontSize: '0.9rem' }}>{new Date(h.tanggal).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
                           <div style={{ fontSize: '0.8rem', color: '#64748B' }}>{h.keterangan}</div>
                        </div>
                        <button onClick={async () => {
                           if(!window.confirm('Hapus hari libur ini?')) return;
                           const { error } = await supabase.from('hari_libur').delete().eq('id', h.id);
                           if(!error) setHariLiburData(hariLiburData.filter(item => item.id !== h.id));
                        }} style={{ background: 'none', border: 'none', color: '#EF4444', cursor: 'pointer' }}><Trash2 size={16} /></button>
                     </div>
                  ))}
               </div>
             </div>

             {/* INTEGRASI GOOGLE GEMINI AI UNTUK ADMIN & KEPSEK */}
             <div className="card" style={{ border: 'none', background: 'white', marginBottom: '2rem' }}>
               <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.75rem' }}>
                 <Sparkles size={20} color="#6366F1" />
                 <h4 style={{ fontSize: '1rem', margin: 0, fontWeight: 'bold' }}>Integrasi Google Gemini AI (Akun Mandiri)</h4>
               </div>
               <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1rem', lineHeight: '1.5' }}>
                 Digunakan untuk <strong>Scan Foto Dokumen Tambah Siswa (OCR Nama & NISN)</strong> serta fitur kecerdasan buatan lainnya. Kunci API ini tersimpan mandiri khusus untuk akun Anda.
               </p>

               <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', padding: '0.65rem 0.85rem', borderRadius: '12px', fontSize: '0.75rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1rem' }}>
                 <Sparkles size={14} color="#6366F1" style={{ flexShrink: 0 }} />
                 <span>Sistem memprioritaskan <strong>Gemini 3.8 Flash</strong>, lalu otomatis fallback ke <strong>2.0 Flash</strong> dan <strong>1.5 Flash</strong> jika kuota limit.</span>
               </div>

               <div className="input-group">
                 <label className="input-label" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                   <span>Gemini API Key</span>
                   <a
                     href="https://aistudio.google.com/app/apikey"
                     target="_blank"
                     rel="noreferrer"
                     style={{ fontSize: '0.72rem', color: '#4F46E5', textDecoration: 'underline', fontWeight: 'normal' }}
                   >
                     Dapatkan API Key Gratis di Google AI Studio ↗
                   </a>
                 </label>
                 <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                   <input
                     type={showGeminiKey ? 'text' : 'password'}
                     value={geminiApiKey}
                     onChange={(e) => {
                       setGeminiApiKey(e.target.value)
                       setGeminiTestStatus(null)
                       setGeminiSavedMessage(null)
                     }}
                     className="input"
                     placeholder="AIzaSy..."
                     style={{ paddingRight: '45px' }}
                   />
                   <button
                     type="button"
                     onClick={() => setShowGeminiKey(!showGeminiKey)}
                     style={{ position: 'absolute', right: '12px', background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8' }}
                   >
                     {showGeminiKey ? <EyeOff size={18} /> : <Eye size={18} />}
                   </button>
                 </div>
               </div>

               {geminiTestStatus && (
                 <div style={{
                   padding: '0.65rem 0.85rem',
                   borderRadius: '12px',
                   fontSize: '0.78rem',
                   display: 'flex',
                   alignItems: 'center',
                   gap: '8px',
                   marginBottom: '0.75rem',
                   background: geminiTestStatus.success ? '#ECFDF5' : '#FEF2F2',
                   color: geminiTestStatus.success ? '#065F46' : '#991B1B',
                   border: `1px solid ${geminiTestStatus.success ? '#A7F3D0' : '#FECACA'}`
                 }}>
                   {geminiTestStatus.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                   <span>{geminiTestStatus.message}</span>
                 </div>
               )}

               {geminiSavedMessage && (
                 <div style={{
                   padding: '0.65rem 0.85rem',
                   borderRadius: '12px',
                   fontSize: '0.78rem',
                   background: '#ECFDF5',
                   color: '#065F46',
                   border: '1px solid #A7F3D0',
                   marginBottom: '0.75rem'
                 }}>
                   {geminiSavedMessage}
                 </div>
               )}

               <div style={{ display: 'flex', gap: '8px', marginTop: '0.5rem' }}>
                 <button
                   type="button"
                   disabled={geminiTesting || !geminiApiKey.trim()}
                   onClick={async () => {
                     setGeminiTesting(true)
                     setGeminiTestStatus(null)
                     try {
                       const res = await testGeminiConnection(geminiApiKey)
                       setGeminiTestStatus({
                         success: true,
                         message: `Koneksi Berhasil! Model aktif: ${res.usedModel}`
                       })
                     } catch (err) {
                       setGeminiTestStatus({
                         success: false,
                         message: err.message || 'Gagal terhubung ke Gemini API.'
                       })
                     } finally {
                       setGeminiTesting(false)
                     }
                   }}
                   className="btn"
                   style={{
                     flex: 1,
                     background: '#F1F5F9',
                     color: '#1E293B',
                     padding: '0.75rem',
                     fontSize: '0.82rem',
                     fontWeight: 'bold',
                     borderRadius: '12px',
                     border: '1px solid #CBD5E1',
                     cursor: (!geminiApiKey.trim() || geminiTesting) ? 'not-allowed' : 'pointer'
                   }}
                 >
                   {geminiTesting ? (
                     <>
                       <Loader2 size={15} className="spin" />
                       <span>Menguji...</span>
                     </>
                   ) : (
                     <span>Tes Koneksi AI</span>
                   )}
                 </button>
                 <button
                   type="button"
                   onClick={async () => {
                     const saved = await saveGeminiKey(geminiApiKey, admin?.id, supabase)
                     setGeminiSavedMessage('API Key Gemini berhasil disimpan secara permanen!')
                     setTimeout(() => setGeminiSavedMessage(null), 3500)
                   }}
                   className="btn"
                   style={{
                     flex: 1.5,
                     background: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)',
                     color: 'white',
                     padding: '0.75rem',
                     fontSize: '0.82rem',
                     fontWeight: 'bold',
                     borderRadius: '12px',
                     border: 'none',
                     boxShadow: '0 4px 12px rgba(79, 70, 229, 0.3)'
                   }}
                 >
                   <Save size={15} />
                   <span>Simpan API Key</span>
                 </button>
               </div>
             </div>

             {/* PENCADANGAN GOOGLE DRIVE & DATA SEKOLAH */}
             <GoogleDriveBackupCard supabase={supabase} darkMode={darkMode} />

             <div className="card" style={{ border: 'none', background: 'white' }}>
               <h4 style={{ fontSize: '1rem', marginBottom: '1rem' }}>Keamanan Akun</h4>
               <form onSubmit={async (e) => {
                 e.preventDefault();
                 const formData = new FormData(e.target);
                 const newPassword = formData.get('new_password');
                 
                 const { error } = await supabase.auth.updateUser({ password: newPassword });
                 if (!error) {
                   alert("Password berhasil diperbarui!");
                   e.target.reset();
                 } else {
                   alert("Gagal mengubah password: " + error.message);
                 }
               }}>
                 <div className="input-group">
                   <label className="input-label">Ubah Password Baru</label>
                   <input type="password" name="new_password" className="input" placeholder="Minimal 6 karakter" required minLength="6" />
                 </div>
                 <button type="submit" className="btn" style={{ padding: '1rem', marginTop: '0.5rem', background: '#334E68', color: 'white' }}>
                   Ubah Password
                 </button>
               </form>
             </div>
          </div>
        )}
        
        {activeTab === 'persuratan' && (
          <div className="fade-in">
            <PersuratanSekolah pegawaiData={pegawaiData} darkMode={darkMode} />
          </div>
        )}

        {activeTab === 'komunikasi' && (
          <div className="fade-in">
            <PusatKomunikasi user={admin} supabase={supabase} darkMode={darkMode} />
          </div>
        )}

        {/* Tab Riwayat Kehadiran Administrator */}
        {activeTab === 'riwayat' && (
          <div className="fade-in">
            <div style={{ marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '1.25rem', margin: 0, fontWeight: '700' }}>Riwayat Kehadiran Saya</h3>
              <p style={{ margin: '3px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Catatan presensi pribadi Anda sebagai administrator sekolah
              </p>
            </div>

            <RekapPresensiPegawai
              role="admin"
              mode="personal"
              currentUser={admin}
              pegawaiList={admin ? [admin] : []}
              absensiData={historyList}
              loading={historyLoading}
              selectedMonth={historyMonth}
              onMonthChange={(m) => {
                setHistoryMonth(m)
                loadHistory(m)
              }}
              onRefresh={() => {
                if (typeof loadHistory === 'function') loadHistory(historyMonth)
                if (typeof loadRekapPresensi === 'function') loadRekapPresensi()
              }}
              schoolName={namaSekolah}
              schoolLogo={logoSekolah}
              hariKerja={hariKerja || 5}
            />
          </div>
        )}

        </main>
      {showExportModal && (
        <div className="popup-overlay" style={{ zIndex: 1000, padding: '1rem' }}>
          <div className="popup-content" style={{ maxWidth: '900px', width: '100%', padding: '1.5rem', borderRadius: '24px', background: 'white' }}>
            <div className="flex justify-between items-center mb-4">
              <h2 style={{ fontSize: '1.25rem', margin: 0 }}>Pratinjau Laporan ({laporanTipe.toUpperCase()})</h2>
              <button onClick={() => setShowExportModal(false)} style={{ background: '#F1F5F9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
            
            <div style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '1rem', background: '#F8FAFC', padding: '0.8rem', borderRadius: '12px' }}>
               <label style={{ fontSize: '0.9rem', fontWeight: 600 }}>Ukuran Huruf ({exportFontSize}px):</label>
               <input type="range" min="4" max="14" step="1" value={exportFontSize} onChange={(e) => setExportFontSize(parseInt(e.target.value))} style={{ flex: 1 }} />
            </div>

            <div style={{ overflowX: 'auto', maxHeight: '50vh', border: '1px solid #E2E8F0', borderRadius: '12px', marginBottom: '1.5rem' }}>
              <div id="export-preview-container" style={{ padding: '1.5rem', background: 'white', minWidth: laporanTipe === 'bulanan' ? '1200px' : '100%' }}>
                <div style={{ textAlign: 'center', marginBottom: '1.5rem', fontWeight: 'bold', fontSize: '1rem', color: 'black' }}>
                  <div style={{ fontSize: '1.2rem' }}>DAFTAR HADIR</div>
                  <div style={{ fontSize: '1.2rem' }}>GURU DAN TENAGA KEPENDIDIKAN</div>
                  <div style={{ fontSize: '1.2rem' }}>{namaSekolah.toUpperCase()}</div>
                </div>
                {laporanTipe === 'bulanan' && (
                  <div style={{ textAlign: 'left', marginBottom: '0.5rem', fontWeight: 'bold', color: 'black' }}>
                    Bulan : {exportPreviewData.monthName}
                  </div>
                )}
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead style={{ color: 'white', position: 'sticky', top: 0, zIndex: 10 }}>
                    <tr>
                      {exportPreviewData.columns.map((col, idx) => (
                        <th key={idx} style={{ padding: '0.5rem', border: '1px solid #E2E8F0', textAlign: 'center', whiteSpace: 'nowrap', background: exportPreviewData.redColumns?.includes(col) ? '#EF4444' : '#4F46E5' }}>{col}</th>
                      ))}
                  </tr>
                </thead>
                <tbody>
                  {exportPreviewData.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {exportPreviewData.columns.map((col, cIdx) => {
                        let cellContent = row[col] || '-';
                        let bg = 'white';
                        let color = '#1E293B';
                        let bold = false;
                        
                        let isRedCol = exportPreviewData.redColumns?.includes(col);
                        if (isRedCol) bg = '#FEE2E2';
                        
                        if (laporanTipe === 'bulanan' && cIdx > 1 && cellContent !== '-') {
                           if (cellContent.status === 'hadir') {
                              color = '#2563EB'; // Blue
                              cellContent = rekapTampilJam ? `✓\nIn: ${cellContent.in}\nOut: ${cellContent.out}` : '✓';
                           } else if (cellContent.status === 'terlambat') {
                              color = '#DC2626'; // RED
                              bold = true;
                              cellContent = rekapTampilJam ? `✓\nIn: ${cellContent.in}\nOut: ${cellContent.out}` : '✓';
                           } else if (cellContent.status === 'izin') {
                              bg = '#FBBF24'; // Yellow
                              color = 'white';
                              bold = true;
                              cellContent = 'IZIN';
                           } else if (cellContent.status === 'sakit') {
                              bg = '#EF4444'; // Red
                              color = 'white';
                              bold = true;
                              cellContent = 'SAKIT';
                           }
                        }

                        return (
                          <td key={cIdx} style={{ padding: laporanTipe === 'bulanan' ? (rekapTampilJam ? '0.4rem' : '0.2rem 0.1rem') : '0.4rem', border: '1px solid #E2E8F0', textAlign: 'center', whiteSpace: 'pre-wrap', background: bg, color: color, fontWeight: bold ? 'bold' : 'normal', verticalAlign: 'middle', fontSize: `${exportFontSize}px` }}>
                            {cellContent}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ marginTop: '2rem', display: 'flex', justifyContent: 'flex-end', color: 'black' }}>
                <div style={{ textAlign: 'left', minWidth: '220px' }}>
                  <div>Mengetahui,</div>
                  <div style={{ fontWeight: 'bold' }}>Kepala Sekolah</div>
                  <div style={{ height: '48px' }}></div>
                  <div style={{ fontWeight: 'bold', textDecoration: 'underline' }}>{actualKepsekNama}</div>
                  <div>NIP. {actualKepsekNip}</div>
                </div>
              </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
               <button onClick={exportToExcel} className="btn" style={{ background: '#10B981', color: 'white', padding: '0.8rem', fontSize: '0.9rem' }}>
                  Download Excel
               </button>
               <button onClick={exportToPDF} className="btn" style={{ background: '#EF4444', color: 'white', padding: '0.8rem', fontSize: '0.9rem' }}>
                  Download PDF
               </button>
               <button onClick={exportToWord} className="btn" style={{ background: '#2563EB', color: 'white', padding: '0.8rem', fontSize: '0.9rem' }}>
                  Download Word
               </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail & Dokumentasi Foto Tugas Luar */}
      {selectedDetailPhoto && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(5px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
          onClick={() => setSelectedDetailPhoto(null)}
        >
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '540px',
              maxHeight: '92vh',
              overflowY: 'auto',
              background: 'white',
              borderRadius: '20px',
              padding: '1.5rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              position: 'relative'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid #F1F5F9', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{ background: '#EFF6FF', color: '#2563EB', padding: '0.5rem', borderRadius: '10px' }}>
                  <Briefcase size={20} />
                </div>
                <div>
                  <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 'bold', color: '#0F172A' }}>
                    Dokumentasi Presensi Tugas Luar
                  </h4>
                  <span style={{ fontSize: '0.75rem', color: '#64748B' }}>
                    Format WebP Ringan • Bukti Kehadiran
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailPhoto(null)}
                style={{ background: '#F1F5F9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Foto WebP Pratinjau Detail */}
            <div style={{ position: 'relative', borderRadius: '14px', overflow: 'hidden', background: '#0F172A', textAlign: 'center', marginBottom: '1rem', border: '1px solid #E2E8F0', boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.1)', minHeight: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {loadingDetailPhoto ? (
                <div style={{ color: '#94A3B8', fontSize: '0.82rem', padding: '2rem' }}>Memuat foto bukti...</div>
              ) : resolvedDetailPhotoSrc ? (
                <img
                  src={resolvedDetailPhotoSrc}
                  alt="Dokumentasi Tugas Luar"
                  style={{
                    maxHeight: '380px',
                    width: 'auto',
                    maxWidth: '100%',
                    objectFit: 'contain',
                    display: 'block',
                    margin: '0 auto'
                  }}
                />
              ) : (
                <div style={{ color: '#94A3B8', fontSize: '0.82rem', padding: '2rem' }}>Foto tidak tersedia</div>
              )}
              <div style={{ position: 'absolute', bottom: '8px', right: '8px', background: 'rgba(0,0,0,0.6)', color: 'white', padding: '0.2rem 0.5rem', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 'bold' }}>
                WebP High Efficiency
              </div>
            </div>

            {/* Data Detail Presensi Pegawai */}
            <div style={{ background: '#F8FAFC', borderRadius: '12px', padding: '0.85rem 1rem', marginBottom: '1rem', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #E2E8F0', paddingBottom: '0.4rem' }}>
                <span style={{ color: '#64748B' }}>Nama Guru:</span>
                <strong style={{ color: '#0F172A' }}>{selectedDetailPhoto.absensi?.profiles?.full_name || selectedDetailPhoto.absensi?.profiles?.email}</strong>
              </div>
              {selectedDetailPhoto.absensi?.profiles?.nip && (
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #E2E8F0', paddingBottom: '0.4rem' }}>
                  <span style={{ color: '#64748B' }}>NIP / ID:</span>
                  <span style={{ color: '#334155' }}>{selectedDetailPhoto.absensi.profiles.nip}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #E2E8F0', paddingBottom: '0.4rem' }}>
                <span style={{ color: '#64748B' }}>Tanggal:</span>
                <span style={{ color: '#334155' }}>{new Date(selectedDetailPhoto.absensi?.tanggal).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #E2E8F0', paddingBottom: '0.4rem' }}>
                <span style={{ color: '#64748B' }}>Jam Masuk & Pulang:</span>
                <span style={{ color: '#059669', fontWeight: 'bold' }}>
                  {new Date(selectedDetailPhoto.absensi?.waktu_masuk).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                  <span style={{ color: '#64748B', fontWeight: 'normal' }}> s/d </span>
                  <span style={{ color: '#D97706' }}>{selectedDetailPhoto.absensi?.waktu_pulang ? new Date(selectedDetailPhoto.absensi.waktu_pulang).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '14:00'}</span>
                </span>
              </div>
              <div>
                <div style={{ color: '#64748B', marginBottom: '0.2rem' }}>Catatan / Rincian Tugas:</div>
                <div style={{ color: '#1E293B', background: 'white', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid #E2E8F0', lineHeight: '1.4' }}>
                  {cleanKeterangan(selectedDetailPhoto.absensi?.keterangan) || 'Tugas Luar / Pelatihan'}
                </div>
              </div>
            </div>

            {/* Aksi Modal: Unduh & Tutup */}
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <a
                href={resolvedDetailPhotoSrc || '#'}
                download={`Bukti_TugasLuar_${selectedDetailPhoto.absensi?.profiles?.full_name || 'Guru'}_${selectedDetailPhoto.absensi?.tanggal}.webp`}
                className="btn"
                style={{
                  background: '#10B981',
                  color: 'white',
                  flex: 1,
                  padding: '0.75rem',
                  borderRadius: '12px',
                  fontWeight: '700',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  textDecoration: 'none'
                }}
              >
                <Download size={16} /> Unduh Foto (.webp)
              </a>
              <button
                type="button"
                onClick={() => setSelectedDetailPhoto(null)}
                className="btn"
                style={{
                  background: '#F1F5F9',
                  color: '#475569',
                  flex: 1,
                  padding: '0.75rem',
                  borderRadius: '12px',
                  fontWeight: '600',
                  fontSize: '0.85rem'
                }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popup Dialog untuk Kepsek Presensi */}
      {kepsekPopup.show && (
        <div className="popup-overlay" style={{ zIndex: 99999 }}>
          <div className="popup-content">
             <div style={{ margin: '0 auto 1rem auto', width: '64px', height: '64px', background: kepsekPopup.type === 'success' ? '#D1FAE5' : '#FEE2E2', color: kepsekPopup.type === 'success' ? '#059669' : '#DC2626', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Check size={32} strokeWidth={3} />
             </div>
             <h2 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>{kepsekPopup.title}</h2>
             <p className="text-muted" style={{ fontSize: '0.95rem', marginBottom: '1.25rem' }}>{kepsekPopup.message}</p>
             <button onClick={() => setKepsekPopup({ show: false, title: '', message: '', type: 'success' })} className="btn btn-primary" style={{ width: '100%' }}>
               Tutup
             </button>
          </div>
        </div>
      )}

        {/* Mobile Bottom Navigation Bar (Muncul di Layar Mobile: APK & Mobile Browser) */}
        {!isDesktop && (
          <nav
            style={{
              position: 'fixed',
              bottom: 0,
              left: 0,
              right: 0,
              background: 'var(--surface)',
              borderTop: '1px solid var(--border)',
              zIndex: 50,
              padding: '0.4rem 0.5rem 0.6rem 0.5rem',
              display: 'flex',
              justifyContent: 'space-around',
              alignItems: 'center',
              boxShadow: '0 -4px 14px rgba(0,0,0,0.08)'
            }}
          >
            {/* 1. Presensi */}
            <button
              onClick={() => setActiveTab('absensi')}
              style={{
                background: 'none',
                border: 'none',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '3px',
                color: activeTab === 'absensi' ? 'var(--primary)' : 'var(--text-muted)',
                cursor: 'pointer',
                padding: '4px 2px'
              }}
            >
              <MapPin size={20} strokeWidth={activeTab === 'absensi' ? 2.5 : 1.8} />
              <span style={{ fontSize: '0.68rem', fontWeight: activeTab === 'absensi' ? 700 : 500 }}>Presensi</span>
            </button>

            {/* 2. Overview (Ringkasan Kehadiran Guru Hari Ini) */}
            <button
              onClick={() => setActiveTab('overview')}
              style={{
                background: 'none',
                border: 'none',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '3px',
                color: activeTab === 'overview' ? 'var(--primary)' : 'var(--text-muted)',
                cursor: 'pointer',
                padding: '4px 2px'
              }}
            >
              <Activity size={20} strokeWidth={activeTab === 'overview' ? 2.5 : 1.8} />
              <span style={{ fontSize: '0.68rem', fontWeight: activeTab === 'overview' ? 700 : 500 }}>Overview</span>
            </button>

            {/* 3. GTag (Kamera Ber-watermark GPS) - Posisi Center / Tengah */}
            <button
              onClick={() => setShowCameraModal(true)}
              style={{
                background: 'none',
                border: 'none',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '2px',
                color: '#0284C7',
                cursor: 'pointer',
                padding: '0 2px'
              }}
            >
              <div style={{
                background: 'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)',
                color: 'white',
                borderRadius: '50%',
                width: '38px',
                height: '38px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: '-14px',
                boxShadow: '0 4px 10px rgba(2, 132, 199, 0.4)'
              }}>
                <Camera size={19} />
              </div>
              <span style={{ fontSize: '0.68rem', fontWeight: '700' }}>GTag</span>
            </button>

            {/* 4. Riwayat */}
            <button
              onClick={() => {
                setActiveTab('riwayat')
                loadHistory()
              }}
              style={{
                background: 'none',
                border: 'none',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '3px',
                color: activeTab === 'riwayat' ? 'var(--primary)' : 'var(--text-muted)',
                cursor: 'pointer',
                padding: '4px 2px'
              }}
            >
              <History size={20} strokeWidth={activeTab === 'riwayat' ? 2.5 : 1.8} />
              <span style={{ fontSize: '0.68rem', fontWeight: activeTab === 'riwayat' ? 700 : 500 }}>Riwayat</span>
            </button>

            {/* 5. Profil */}
            <button
              onClick={() => setActiveTab('pengaturan')}
              style={{
                background: 'none',
                border: 'none',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '3px',
                color: activeTab === 'pengaturan' ? 'var(--primary)' : 'var(--text-muted)',
                cursor: 'pointer',
                padding: '4px 2px'
              }}
            >
              <UserCircle size={20} strokeWidth={activeTab === 'pengaturan' ? 2.5 : 1.8} />
              <span style={{ fontSize: '0.68rem', fontWeight: activeTab === 'pengaturan' ? 700 : 500 }}>Profil</span>
            </button>
          </nav>
        )}

        {/* Footer Admin GammaraApp */}
        <footer className="no-print" style={{ marginTop: '3rem', padding: '1.75rem 1rem 5rem 1rem', textAlign: 'center', borderTop: '1px solid var(--border)' }}>
          <div className="gammara-logo" style={{ fontSize: '1.35rem', marginBottom: '0.25rem' }}>
            <span className="gammara">Gammara</span><span className="app">App</span>
          </div>
          <p className="logo-description" style={{ fontSize: '0.8rem', margin: '0 0 2px 0' }}>
            Sistem Manajemen Sekolah Terpadu
          </p>
          <p className="logo-tagline" style={{ fontSize: '0.75rem', margin: '0 0 0.5rem 0' }}>
            Sekolah Tertata, Pembelajaran Berkualitas.
          </p>
          <p style={{ margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            &copy; {new Date().getFullYear()} GammaraApp. All Rights Reserved.
          </p>
        </footer>

        {/* Camera Timemark Modal untuk Admin / Kepala Sekolah */}
        <CameraTimemarkModal
          isOpen={showCameraModal}
          onClose={() => {
            setShowCameraModal(false)
            if (cameraModeForTugasLuar) {
              setShowTugasLuarModal(true)
              setCameraModeForTugasLuar(false)
            }
          }}
          profile={admin}
          user={admin}
          schoolName={namaSekolah}
          schoolLogo={logoSekolah}
          onSelectPhoto={cameraModeForTugasLuar ? async (photoUrl) => {
            const webp = await convertToWebP(photoUrl, 0.75, 1024)
            setTugasLuarFoto(webp)
            setShowCameraModal(false)
            setCameraModeForTugasLuar(false)
            setShowTugasLuarModal(true)
          } : null}
        />

        {/* Modal Presensi Khusus / Darurat Administrator */}
        {isOverrideEnabled && (
          <AdminOverrideModal
            isOpen={showOverrideModal}
            onClose={() => setShowOverrideModal(false)}
            supabase={supabase}
            currentAdmin={admin}
            pegawaiList={pegawaiData}
            onSuccess={() => {
              loadAbsensi()
              fetchOverviewStats()
            }}
          />
        )}
      </div>
    </div>
  )
}
