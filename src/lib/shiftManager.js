// src/lib/shiftManager.js
// Pengelola Sistem Shift, Jam Kerja Per-Hari, & Pola Rotasi Guru (Pekan Ganjil & Pekan Genap)
// Mendukung Dual-Layer Cloud Persistence (Tabel Supabase + Cloud Mirroring bebas RLS + Local Cache)

export const SYSTEM_SHIFT_CONFIG_TARGET = '__SYSTEM_SHIFT_CONFIG__'
const SHIFT_LOCAL_CACHE_KEY = 'panrita_cached_shift_system'

/**
 * Konfigurasi Shift Bawaan:
 * 1. Shift Ganjil (Masuk Pagi)
 * 2. Shift Genap (Masuk Siang - Kamis 10:00-17:00, Jumat 13:00-17:00, Sabtu 09:30-15:00)
 */
export const DEFAULT_SHIFTS = {
  'shift-ganjil': {
    id: 'shift-ganjil',
    name: 'Shift Ganjil',
    code: 'GANJIL',
    description: 'Shift Ganjil (Masuk Pagi)',
    rules: {
      'Senin':  { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00' },
      'Selasa': { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00' },
      'Rabu':   { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00' },
      'Kamis':  { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00' },
      'Jumat':  { jamMasuk: '07:00', toleransi: 15, jamPulang: '11:30' },
      'Sabtu':  { jamMasuk: '07:00', toleransi: 15, jamPulang: '12:30' },
      'Minggu': { jamMasuk: '07:00', toleransi: 15, jamPulang: '14:00', libur: true }
    }
  },
  'shift-genap': {
    id: 'shift-genap',
    name: 'Shift Genap',
    code: 'GENAP',
    description: 'Shift Genap (Masuk Siang)',
    rules: {
      'Senin':  { jamMasuk: '10:00', toleransi: 15, jamPulang: '17:00' },
      'Selasa': { jamMasuk: '10:00', toleransi: 15, jamPulang: '17:00' },
      'Rabu':   { jamMasuk: '10:00', toleransi: 15, jamPulang: '17:00' },
      'Kamis':  { jamMasuk: '10:00', toleransi: 15, jamPulang: '17:00' }, // Spesifik sesuai kebutuhan sekolah
      'Jumat':  { jamMasuk: '13:00', toleransi: 15, jamPulang: '17:00' }, // Jumat setelah ibadah sholat
      'Sabtu':  { jamMasuk: '09:30', toleransi: 15, jamPulang: '15:00' }, // Sabtu beda jam
      'Minggu': { jamMasuk: '10:00', toleransi: 15, jamPulang: '17:00', libur: true }
    }
  }
}

/**
 * Menghitung nomor minggu dalam setahun (Standar ISO 8601)
 */
export function getLocalDateString(d = new Date()) {
  const date = d instanceof Date ? d : new Date(d)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getIsoWeekNumber(d = new Date()) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7)
  return weekNo
}

/**
 * Menentukan apakah tanggal berada di Pekan Ganjil (Minggu ke-1, 3, 5...) atau Pekan Genap (2, 4, 6...)
 */
export function isOddWeek(d = new Date()) {
  return getIsoWeekNumber(d) % 2 !== 0
}

/**
 * Mengambil nama hari dalam Bahasa Indonesia
 */
export function getIndonesianDayName(d = new Date()) {
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
  return days[d.getDay()]
}

/**
 * Membaca data shift dan penugasan guru dari LocalStorage
 */
export function getCachedShiftSystem() {
  try {
    const raw = localStorage.getItem(SHIFT_LOCAL_CACHE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        const baseShifts = JSON.parse(JSON.stringify(DEFAULT_SHIFTS))
        const savedShifts = parsed.shifts || {}
        Object.keys(savedShifts).forEach(k => {
          baseShifts[k] = {
            ...(baseShifts[k] || {}),
            ...savedShifts[k],
            rules: {
              ...(baseShifts[k]?.rules || {}),
              ...(savedShifts[k]?.rules || {})
            }
          }
        })
        // Self-healing: Pastikan Shift Genap tidak tertukar atau bernama Shift Ganjil
        if (baseShifts['shift-genap']) {
          if (!baseShifts['shift-genap'].name || baseShifts['shift-genap'].name === 'Shift Ganjil') {
            baseShifts['shift-genap'].name = 'Shift Genap'
          }
          if (!baseShifts['shift-genap'].code || baseShifts['shift-genap'].code === 'GANJIL') {
            baseShifts['shift-genap'].code = 'GENAP'
          }
        }
        return {
          shifts: baseShifts,
          assignments: parsed.assignments || {},
          dailyShiftOverrides: parsed.dailyShiftOverrides || {},
          dailyClockOutOverrides: parsed.dailyClockOutOverrides || {}
        }
      }
    }
  } catch (e) {}
  return { shifts: JSON.parse(JSON.stringify(DEFAULT_SHIFTS)), assignments: {}, dailyShiftOverrides: {}, dailyClockOutOverrides: {} }
}

/**
 * Membaca konfigurasi shift dan plotting dari Cloud Supabase & Local Cache
 */
export async function fetchShiftSystemData(supabase) {
  let systemData = getCachedShiftSystem()

  if (!supabase) return systemData

  let currentShifts = JSON.parse(JSON.stringify(systemData.shifts || DEFAULT_SHIFTS))
  let currentAssignments = { ...(systemData.assignments || {}) }
  let currentOverrides = { ...(systemData.dailyShiftOverrides || {}) }
  let currentClockOutOverrides = { ...(systemData.dailyClockOutOverrides || {}) }

  // 1. Coba baca dari tabel SQL resmi 'school_shifts' & 'teacher_shift_assignments'
  try {
    const { data: shiftRows, error: shiftErr } = await supabase
      .from('school_shifts')
      .select('*')

    if (!shiftErr && Array.isArray(shiftRows) && shiftRows.length > 0) {
      shiftRows.forEach(row => {
        if (row && row.id) {
          currentShifts[row.id] = {
            id: row.id,
            name: row.nama || row.name || (row.id === 'shift-genap' ? 'Shift Genap' : 'Shift Ganjil'),
            code: row.code || row.kode || (row.id === 'shift-genap' ? 'GENAP' : 'GANJIL'),
            description: row.deskripsi || row.description || '',
            rules: row.rules || DEFAULT_SHIFTS[row.id]?.rules || {}
          }
        }
      })
    }

    const { data: assignRows, error: assignErr } = await supabase
      .from('teacher_shift_assignments')
      .select('*')

    if (!assignErr && Array.isArray(assignRows)) {
      assignRows.forEach(row => {
        if (row && row.teacher_id) {
          currentAssignments[row.teacher_id] = {
            teacherId: row.teacher_id,
            mode: row.mode || 'fixed',
            fixedShiftId: row.fixed_shift_id || 'shift-ganjil',
            rollingConfig: row.rolling_config || {
              oddWeek: { monWed: 'shift-ganjil', thuSat: 'shift-genap' },
              evenWeek: { monWed: 'shift-genap', thuSat: 'shift-ganjil' }
            },
            customDaysConfig: row.custom_days_config || {},
            flexibleDaysConfig: row.flexible_days_config || row.rolling_config?.flexibleDaysConfig || {},
            updatedAt: row.updated_at
          }
        }
      })
    }
  } catch (err) {
    console.warn('Query tabel SQL shift (handled fallback to cloud mirror):', err)
  }

  // 2. Baca dari Cloud Mirroring tabel 'pengumuman' (100% Bebas Kendala RLS)
  try {
    const { data: cloudRow, error: cloudErr } = await supabase
      .from('pengumuman')
      .select('pesan')
      .eq('target_type', SYSTEM_SHIFT_CONFIG_TARGET)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!cloudErr && cloudRow?.pesan) {
      const parsedCloud = JSON.parse(cloudRow.pesan)
      if (parsedCloud && typeof parsedCloud === 'object') {
        if (parsedCloud.shifts && typeof parsedCloud.shifts === 'object') {
          Object.keys(parsedCloud.shifts).forEach(key => {
            currentShifts[key] = {
              ...(currentShifts[key] || {}),
              ...parsedCloud.shifts[key],
              rules: {
                ...(currentShifts[key]?.rules || {}),
                ...(parsedCloud.shifts[key]?.rules || {})
              }
            }
          })
        }
        if (parsedCloud.assignments && typeof parsedCloud.assignments === 'object') {
          currentAssignments = {
            ...currentAssignments,
            ...parsedCloud.assignments
          }
        }
        if (parsedCloud.dailyShiftOverrides && typeof parsedCloud.dailyShiftOverrides === 'object') {
          currentOverrides = {
            ...currentOverrides,
            ...parsedCloud.dailyShiftOverrides
          }
        }
        if (parsedCloud.dailyClockOutOverrides && typeof parsedCloud.dailyClockOutOverrides === 'object') {
          currentClockOutOverrides = {
            ...currentClockOutOverrides,
            ...parsedCloud.dailyClockOutOverrides
          }
        }
      }
    }
  } catch (e) {
    console.warn('Cloud fallback shift query handled:', e)
  }

  // Self-healing: Pastikan Shift Genap tidak tertukar atau bernama Shift Ganjil
  if (currentShifts['shift-genap']) {
    if (!currentShifts['shift-genap'].name || currentShifts['shift-genap'].name === 'Shift Ganjil') {
      currentShifts['shift-genap'].name = 'Shift Genap'
    }
    if (!currentShifts['shift-genap'].code || currentShifts['shift-genap'].code === 'GANJIL') {
      currentShifts['shift-genap'].code = 'GENAP'
    }
  }
  if (currentShifts['shift-ganjil']) {
    if (!currentShifts['shift-ganjil'].name) {
      currentShifts['shift-ganjil'].name = 'Shift Ganjil'
    }
    if (!currentShifts['shift-ganjil'].code) {
      currentShifts['shift-ganjil'].code = 'GANJIL'
    }
  }

  systemData = {
    shifts: currentShifts,
    assignments: currentAssignments,
    dailyShiftOverrides: currentOverrides,
    dailyClockOutOverrides: currentClockOutOverrides
  }

  // Simpan kembali ke LocalStorage agar seketika bisa dipakai di semua halaman
  try {
    localStorage.setItem(SHIFT_LOCAL_CACHE_KEY, JSON.stringify(systemData))
  } catch (e) {}

  return systemData
}

/**
 * Menyimpan seluruh konfigurasi shift & plotting guru ke Cloud Supabase & LocalStorage
 */
export async function saveShiftSystemData({ shifts, assignments, dailyShiftOverrides, dailyClockOutOverrides }, supabase) {
  const current = getCachedShiftSystem()
  const payload = {
    shifts: shifts || current.shifts || DEFAULT_SHIFTS,
    assignments: assignments || current.assignments || {},
    dailyShiftOverrides: dailyShiftOverrides !== undefined ? dailyShiftOverrides : (current.dailyShiftOverrides || {}),
    dailyClockOutOverrides: dailyClockOutOverrides !== undefined ? dailyClockOutOverrides : (current.dailyClockOutOverrides || {}),
    updatedAt: new Date().toISOString()
  }

  // 1. Simpan ke LocalStorage seketika (Immediate UI sync)
  try {
    localStorage.setItem(SHIFT_LOCAL_CACHE_KEY, JSON.stringify(payload))
    window.dispatchEvent(new CustomEvent('shift_system_updated', { detail: payload }))
    window.dispatchEvent(new Event('storage'))
  } catch (e) {}

  if (!supabase) return { success: true, data: payload }

  // 2. Simpan ke Cloud Mirroring Supabase (tabel pengumuman: __SYSTEM_SHIFT_CONFIG__)
  // Menjamin 100% data tersimpan di Cloud meski RLS tabel baru belum dibuat di SQL Editor
  try {
    const payloadStr = JSON.stringify(payload)
    const { data: existing, error: findErr } = await supabase
      .from('pengumuman')
      .select('id')
      .eq('target_type', SYSTEM_SHIFT_CONFIG_TARGET)
      .limit(1)

    if (!findErr && existing && existing.length > 0) {
      await supabase
        .from('pengumuman')
        .update({ pesan: payloadStr })
        .eq('id', existing[0].id)
    } else {
      await supabase
        .from('pengumuman')
        .insert([{
          pesan: payloadStr,
          target_type: SYSTEM_SHIFT_CONFIG_TARGET,
          target_users: ''
        }])
    }
  } catch (e) {
    console.warn('Gagal menyimpan shift ke cloud mirror (handled):', e)
  }

  // 3. Simpan juga ke Tabel SQL jika tabel sudah ada di Supabase
  try {
    // Simpan master shifts
    if (shifts && typeof shifts === 'object') {
      const shiftRows = Object.values(shifts).map(s => ({
        id: s.id,
        nama: s.name,
        code: s.code || s.id.toUpperCase(),
        deskripsi: s.description || '',
        rules: s.rules || {},
        updated_at: new Date().toISOString()
      }))
      for (const row of shiftRows) {
        await supabase.from('school_shifts').upsert(row, { onConflict: 'id' }).catch(() => {})
      }
    }

    // Simpan assignments
    if (assignments && typeof assignments === 'object') {
      const assignRows = Object.entries(assignments).map(([teacherId, val]) => ({
        teacher_id: teacherId,
        mode: val.mode || 'fixed',
        fixed_shift_id: val.fixedShiftId || 'shift-ganjil',
        rolling_config: val.rollingConfig || (val.flexibleDaysConfig ? { flexibleDaysConfig: val.flexibleDaysConfig } : {}),
        custom_days_config: val.customDaysConfig || {},
        flexible_days_config: val.flexibleDaysConfig || {},
        updated_at: new Date().toISOString()
      }))
      for (const aRow of assignRows) {
        await supabase.from('teacher_shift_assignments').upsert(aRow, { onConflict: 'teacher_id' }).catch(() => {})
      }
    }
  } catch (err) {
    console.warn('Tabel SQL shift upsert error handled gracefully:', err)
  }

  return { success: true, data: payload }
}

/**
 * Mengambil shift alternatif/kebalikannya untuk rotasi otomatis
 * Default: shift-ganjil (Pagi) <-> shift-genap (Siang)
 */
export function getAlternateShiftId(currentShiftId, shifts = DEFAULT_SHIFTS) {
  if (currentShiftId === 'shift-ganjil') return 'shift-genap'
  if (currentShiftId === 'shift-genap') return 'shift-ganjil'
  const allKeys = Object.keys(shifts || {})
  const other = allKeys.find(k => k !== currentShiftId)
  return other || currentShiftId
}

/**
 * Menyimpan plotting shift untuk satu guru secara spesifik
 */
export async function saveTeacherShiftAssignment({ teacherId, assignmentData, supabase }) {
  if (!teacherId) return false
  const current = await fetchShiftSystemData(supabase)
  const updatedAssignments = {
    ...(current.assignments || {}),
    [teacherId]: {
      teacherId,
      ...(assignmentData || {}),
      updatedAt: new Date().toISOString()
    }
  }
  return await saveShiftSystemData({ shifts: current.shifts, assignments: updatedAssignments }, supabase)
}

/**
 * Menghasilkan daftar tanggal YYYY-MM-DD dari startDateStr s.d. endDateStr (inklusif)
 * Jika rentang > 1 hari, hari Minggu (getDay() === 0) otomatis dilewati agar tetap libur.
 */
export function expandShiftDateRange(startDateStr, endDateStr = null) {
  if (!startDateStr) return []
  const finalEnd = endDateStr && endDateStr >= startDateStr ? endDateStr : startDateStr
  if (finalEnd === startDateStr) return [startDateStr]

  const [sy, sm, sd] = startDateStr.split('-').map(Number)
  const [ey, em, ed] = finalEnd.split('-').map(Number)
  if (!sy || !sm || !sd || !ey || !em || !ed) return [startDateStr]

  const cur = new Date(sy, sm - 1, sd)
  const end = new Date(ey, em - 1, ed)
  const result = []
  let guard = 0

  while (cur <= end && guard < 90) {
    if (cur.getDay() !== 0) {
      result.push(getLocalDateString(cur))
    }
    cur.setDate(cur.getDate() + 1)
    guard++
  }

  return result.length > 0 ? result : [startDateStr]
}

/**
 * Menambahkan atau memperbarui override shift harian khusus untuk 1 tanggal atau rentang beberapa hari / seminggu
 * Misalnya: Semua Guru Masuk Pagi pada tanggal YYYY-MM-DD s.d. YYYY-MM-DD
 */
export async function addDailyShiftOverride({
  dateStr, // YYYY-MM-DD (Tanggal Mulai)
  endDateStr = null, // YYYY-MM-DD (Tanggal Selesai - Opsional untuk beberapa hari / seminggu)
  targetShiftId = 'shift-ganjil', // 'shift-ganjil' | 'shift-genap' | 'custom'
  targetScope = 'all', // 'all' | 'selected' | 'custom'
  targetTeacherIds = [], // Array of teacher UUIDs jika targetScope === 'selected'
  customTeacherShifts = {}, // { [teacherId]: 'shift-ganjil' | 'shift-genap' } jika targetScope === 'custom'
  reason = '',
  createdBy = 'Administrator',
  supabase
}) {
  if (!dateStr) return { success: false, error: 'Tanggal wajib diisi' }
  const current = await fetchShiftSystemData(supabase)
  const overrides = { ...(current.dailyShiftOverrides || {}) }

  const isCustom = targetScope === 'custom' || targetShiftId === 'custom'
  const isSiang = targetShiftId === 'shift-genap' || String(targetShiftId).toLowerCase().includes('siang')
  const defaultReason = isCustom
    ? 'Penyesuaian Shift Kustom (Bagi Pagi & Siang)'
    : (isSiang ? 'Masuk Siang (Penyesuaian Khusus)' : 'Masuk Pagi (Penyesuaian Khusus)')

  const targetDates = expandShiftDateRange(dateStr, endDateStr)
  const nowIso = new Date().toISOString()

  targetDates.forEach(dKey => {
    overrides[dKey] = {
      date: dKey,
      targetShiftId: isCustom ? 'custom' : (targetShiftId || 'shift-ganjil'),
      targetScope: isCustom ? 'custom' : (targetScope || 'all'),
      targetTeacherIds: Array.isArray(targetTeacherIds) ? targetTeacherIds : [],
      customTeacherShifts: isCustom && customTeacherShifts && typeof customTeacherShifts === 'object' ? customTeacherShifts : {},
      reason: reason ? reason.trim() : defaultReason,
      createdBy: createdBy || 'Administrator',
      createdAt: nowIso
    }
  })

  const res = await saveShiftSystemData({
    shifts: current.shifts,
    assignments: current.assignments,
    dailyShiftOverrides: overrides
  }, supabase)

  return { ...res, appliedDates: targetDates }
}

/**
 * Menghapus/Membatalkan override shift harian khusus untuk 1 tanggal atau daftar beberapa tanggal
 */
export async function removeDailyShiftOverride({ dateStr, dateList = null, supabase }) {
  const targets = Array.isArray(dateList) && dateList.length > 0 ? dateList : (dateStr ? [dateStr] : [])
  if (targets.length === 0) return { success: false }
  const current = await fetchShiftSystemData(supabase)
  const overrides = { ...(current.dailyShiftOverrides || {}) }
  targets.forEach(d => {
    if (overrides[d]) delete overrides[d]
  })

  return await saveShiftSystemData({
    shifts: current.shifts,
    assignments: current.assignments,
    dailyShiftOverrides: overrides
  }, supabase)
}

/**
 * Menambahkan atau memperbarui override jam pulang (Clock Out) khusus pada 1 tanggal atau rentang tanggal
 */
export async function addDailyClockOutOverride({
  dateStr,
  endDateStr = null,
  customJamPulang,
  targetScope = 'all', // 'all' | 'shift' | 'selected'
  targetShiftId = '',
  targetTeacherIds = [],
  createdBy = 'Administrator',
  supabase
}) {
  if (!dateStr) return { success: false, error: 'Tanggal wajib diisi' }
  if (!customJamPulang || !/^\d{2}:\d{2}$/.test(customJamPulang)) {
    return { success: false, error: 'Format jam pulang khusus tidak valid (HH:MM)' }
  }

  const current = await fetchShiftSystemData(supabase)
  const clockOutOverrides = { ...(current.dailyClockOutOverrides || {}) }
  const targetDates = expandShiftDateRange(dateStr, endDateStr)
  const nowIso = new Date().toISOString()

  targetDates.forEach(dKey => {
    clockOutOverrides[dKey] = {
      date: dKey,
      customJamPulang,
      targetScope: targetScope || 'all',
      targetShiftId: targetScope === 'shift' ? (targetShiftId || 'shift-ganjil') : '',
      targetTeacherIds: targetScope === 'selected' && Array.isArray(targetTeacherIds) ? targetTeacherIds : [],
      createdBy: createdBy || 'Administrator',
      createdAt: nowIso
    }
  })

  const res = await saveShiftSystemData({
    shifts: current.shifts,
    assignments: current.assignments,
    dailyShiftOverrides: current.dailyShiftOverrides,
    dailyClockOutOverrides: clockOutOverrides
  }, supabase)

  return { ...res, appliedDates: targetDates }
}

/**
 * Menghapus/Membatalkan override jam pulang (Clock Out) khusus untuk 1 tanggal atau daftar tanggal
 */
export async function removeDailyClockOutOverride({ dateStr, dateList = null, supabase }) {
  const targets = Array.isArray(dateList) && dateList.length > 0 ? dateList : (dateStr ? [dateStr] : [])
  if (targets.length === 0) return { success: false }
  const current = await fetchShiftSystemData(supabase)
  const clockOutOverrides = { ...(current.dailyClockOutOverrides || {}) }
  targets.forEach(d => {
    if (clockOutOverrides[d]) delete clockOutOverrides[d]
  })

  return await saveShiftSystemData({
    shifts: current.shifts,
    assignments: current.assignments,
    dailyShiftOverrides: current.dailyShiftOverrides,
    dailyClockOutOverrides: clockOutOverrides
  }, supabase)
}

/**
 * Menghitung Shift Aktif untuk Guru pada Tanggal Tertentu (Hari ini)
 * Memperhitungkan Pekan Ganjil / Pekan Genap & Pola Rotasi Senin-Rabu vs Kamis-Sabtu
 * Mendukung Penyesuaian Harian Khusus & Jam Pulang (Clock Out) Khusus
 */
export function resolveTeacherShiftForDate({
  teacherId,
  date = new Date(),
  shifts = DEFAULT_SHIFTS,
  assignments = {},
  dailyShiftOverrides = null,
  dailyClockOutOverrides = null
}) {
  const dayName = getIndonesianDayName(date)
  const weekNum = getIsoWeekNumber(date)
  const odd = isOddWeek(date)
  const weekType = odd ? 'Pekan Ganjil' : 'Pekan Genap'

  const targetDateStr = getLocalDateString(date)
  const effectiveOverrides = dailyShiftOverrides || getCachedShiftSystem()?.dailyShiftOverrides || {}
  const overrideForDate = effectiveOverrides[targetDateStr]

  const userAssignment = assignments[teacherId] || {
    mode: 'fixed',
    fixedShiftId: 'shift-ganjil'
  }

  let targetShiftId = 'shift-ganjil'
  let isSpecialDailyOverride = false
  let specialReason = null

  // 1. Prioritas Utama: Penyesuaian Harian Khusus untuk Tanggal Ini (Kustom Per-Guru, Guru Tertentu, atau Semua Guru)
  let appliesToTeacher = false
  let resolvedTargetShiftId = null

  if (overrideForDate) {
    // Mode A: Kustom Per-Guru (Alihkan masuk pagi guru tertentu, masuk siang guru tertentu)
    if (
      overrideForDate.targetScope === 'custom' || 
      overrideForDate.targetShiftId === 'custom' || 
      (overrideForDate.customTeacherShifts && Object.keys(overrideForDate.customTeacherShifts).length > 0)
    ) {
      const customShifts = overrideForDate.customTeacherShifts || {}
      if (teacherId && customShifts[teacherId]) {
        appliesToTeacher = true
        resolvedTargetShiftId = customShifts[teacherId]
      }
    } 
    // Mode B: Guru Tertentu (Pilihan satu shift untuk daftar guru terpilih)
    else if (overrideForDate.targetScope === 'selected' && Array.isArray(overrideForDate.targetTeacherIds) && overrideForDate.targetTeacherIds.length > 0) {
      if (teacherId && overrideForDate.targetTeacherIds.includes(teacherId)) {
        appliesToTeacher = true
        resolvedTargetShiftId = overrideForDate.targetShiftId
      }
    } 
    // Mode C: Seluruh Guru (Global untuk semua guru)
    else if (overrideForDate.targetShiftId && overrideForDate.targetShiftId !== 'custom') {
      appliesToTeacher = true
      resolvedTargetShiftId = overrideForDate.targetShiftId
    }
  }

  if (appliesToTeacher && resolvedTargetShiftId) {
    targetShiftId = resolvedTargetShiftId
    isSpecialDailyOverride = true
    const isSiang = targetShiftId === 'shift-genap' || String(targetShiftId).toLowerCase().includes('siang')
    specialReason = overrideForDate.reason || (isSiang ? 'Masuk Siang (Penyesuaian Khusus)' : 'Masuk Pagi (Penyesuaian Khusus)')
  } else if (userAssignment.mode === 'fixed') {
    targetShiftId = userAssignment.fixedShiftId || 'shift-ganjil'
  } else if (userAssignment.mode === 'rolling_weekly') {
    // Senin - Rabu vs Kamis - Sabtu
    const isMonWed = ['Senin', 'Selasa', 'Rabu'].includes(dayName)
    const rolling = userAssignment.rollingConfig || {
      oddWeek: { monWed: 'shift-ganjil', thuSat: 'shift-genap' },
      evenWeek: { monWed: 'shift-genap', thuSat: 'shift-ganjil' }
    }

    if (odd) {
      targetShiftId = isMonWed
        ? (rolling.oddWeek?.monWed || 'shift-ganjil')
        : (rolling.oddWeek?.thuSat || 'shift-genap')
    } else {
      targetShiftId = isMonWed
        ? (rolling.evenWeek?.monWed || 'shift-genap')
        : (rolling.evenWeek?.thuSat || 'shift-ganjil')
    }
  } else if (userAssignment.mode === 'custom_days') {
    const customDays = userAssignment.customDaysConfig || {}
    targetShiftId = customDays[dayName] || userAssignment.fixedShiftId || 'shift-ganjil'
  } else if (userAssignment.mode === 'rolling_flexible') {
    // Mode 4: Rotasi Mingguan Fleksibel (Acak Per-Hari & Otomatis Bergantian Tiap Pekan)
    const flexibleDays = userAssignment.flexibleDaysConfig || userAssignment.rollingConfig?.flexibleDaysConfig || {}
    const baseShiftId = flexibleDays[dayName] || userAssignment.fixedShiftId || (dayName === 'Kamis' || dayName === 'Sabtu' ? 'shift-genap' : 'shift-ganjil')
    if (odd) {
      // Pekan Ganjil: Menjalankan jadwal pilihan
      targetShiftId = baseShiftId
    } else {
      // Pekan Genap: Otomatis menukar/membalik shift tanpa perlu menekan tombol manual!
      targetShiftId = getAlternateShiftId(baseShiftId, shifts)
    }
  }

  const shiftObj = shifts[targetShiftId] || shifts['shift-ganjil'] || DEFAULT_SHIFTS['shift-ganjil']
  const dayRule = shiftObj.rules?.[dayName] || { jamMasuk: '07:00', toleransi: 30, jamPulang: '14:00' }

  // Cek apakah ada pengaturan Jam Pulang (Clock Out) Khusus untuk tanggal ini
  const effectiveClockOutOverrides = dailyClockOutOverrides || getCachedShiftSystem()?.dailyClockOutOverrides || {}
  const clockOutOverrideForDate = effectiveClockOutOverrides[targetDateStr]
  let effectiveJamPulang = dayRule.jamPulang || '14:00'
  let isCustomClockOut = false

  if (clockOutOverrideForDate?.customJamPulang) {
    const scope = clockOutOverrideForDate.targetScope || 'all'
    const resolvedShiftId = shiftObj.id || targetShiftId
    const appliesClockOut =
      scope === 'all' ||
      (scope === 'shift' && clockOutOverrideForDate.targetShiftId === resolvedShiftId) ||
      (scope === 'selected' && Boolean(teacherId) && Array.isArray(clockOutOverrideForDate.targetTeacherIds) && clockOutOverrideForDate.targetTeacherIds.includes(teacherId))

    if (appliesClockOut) {
      effectiveJamPulang = clockOutOverrideForDate.customJamPulang
      isCustomClockOut = true
    }
  }

  // Hitung batas jam masuk (jamMasuk + toleransi menit, rentang pagi 07.00 - 07.30 minimal s.d. 07.30 tidak terlambat)
  const [inHour, inMin] = (dayRule.jamMasuk || '07:00').split(':').map(Number)
  const defaultTol = Number(dayRule.toleransi) || 15
  let totalMin = inHour * 60 + inMin + defaultTol
  if ((inHour * 60 + inMin) <= 7 * 60 + 30 && totalMin < 7 * 60 + 30) {
    totalMin = 7 * 60 + 30
  }
  const limitHour = String(Math.floor(totalMin / 60)).padStart(2, '0')
  const limitMin = String(totalMin % 60).padStart(2, '0')
  const jamMasukBatas = `${limitHour}:${limitMin}`

  return {
    shiftId: shiftObj.id || targetShiftId,
    shiftName: shiftObj.name || 'Shift Ganjil',
    shiftCode: shiftObj.code || 'GANJIL',
    dayName,
    weekNumber: weekNum,
    isOddWeek: odd,
    weekType,
    jamMasuk: dayRule.jamMasuk || '07:00',
    toleransi: defaultTol,
    jamMasukBatas,
    jamPulang: effectiveJamPulang,
    isCustomClockOut,
    isLibur: !!dayRule.libur,
    mode: userAssignment.mode || 'fixed',
    isSpecialDailyOverride,
    specialReason
  }
}

/**
 * Memvalidasi apakah rekaman presensi masuk dinyatakan terlambat atau tepat waktu.
 * Mendukung presensi Shift Pagi (toleransi s.d. 07.30 WITA) dan Shift Siang (toleransi 15 menit s.d. 10.15 WITA).
 */
export function isAttendanceLate(item, shiftSystem = null) {
  if (!item) return false
  // Tugas Luar, Izin, Sakit, Alpa bukan status terlambat
  if (
    item.status === 'tugas_luar' || 
    item.status === 'izin' || 
    item.status === 'sakit' || 
    item.status === 'alpa' ||
    item.keterangan?.includes('Tugas Luar') ||
    item.keterangan?.includes('Pelatihan')
  ) {
    return false
  }

  if (!item.waktu_masuk) {
    return item.status === 'terlambat'
  }

  try {
    const d = new Date(item.waktu_masuk)
    const mins = d.getHours() * 60 + d.getMinutes()
    const dayIndex = d.getDay() // 0 = Minggu, 1 = Senin, ..., 5 = Jumat, 6 = Sabtu

    const sId = (item.shift_id || '').toLowerCase()
    const sNama = (item.shift_nama || '').toLowerCase()
    const ket = (item.keterangan || '').toLowerCase()

    let isShiftSiang = sId.includes('genap') || sId.includes('siang') || 
                       sNama.includes('siang') || sNama.includes('genap') ||
                       ket.includes('shift siang') || ket.includes('shift genap')

    if (!isShiftSiang && item.user_id) {
      try {
        const sys = shiftSystem || getCachedShiftSystem()
        const assign = sys?.assignments?.[item.user_id]
        if (assign) {
          if (assign.fixedShiftId === 'shift-genap' || (assign.mode === 'fixed' && assign.fixedShiftId === 'shift-genap')) {
            isShiftSiang = true
          } else {
            const resolved = resolveTeacherShiftForDate({
              teacherId: item.user_id,
              date: d,
              shifts: sys?.shifts || DEFAULT_SHIFTS,
              assignments: sys?.assignments || {},
              dailyShiftOverrides: sys?.dailyShiftOverrides || {}
            })
            if (resolved?.shiftId === 'shift-genap' || resolved?.shiftName?.toLowerCase().includes('siang')) {
              isShiftSiang = true
            }
          }
        }
      } catch {}
    }

    // Jika presensi di jam siang (08:30 s.d. 10:15) dan status awalnya sudah sah 'hadir', hormati sebagai shift siang
    if (!isShiftSiang && mins >= 8 * 60 + 30 && mins <= 10 * 60 + 15 && item.status === 'hadir') {
      isShiftSiang = true
    }

    if (isShiftSiang) {
      // Toleransi Khusus Shift Siang: Tetap 15 menit
      // Senin - Kamis: Jam Masuk 10.00, batas 10.15 WITA (615 menit)
      // Jumat: Jam Masuk 12.00 / 13.00, batas 12.15 / 13.15 WITA
      // Sabtu: Jam Masuk 09.30 / 11.30, batas 09.45 / 11.45 WITA
      let limitMins = 10 * 60 + 15
      if (dayIndex === 5) {
        limitMins = 13 * 60 + 15
      } else if (dayIndex === 6) {
        limitMins = 11 * 60 + 45
      }

      // Presensi masuk di bawah atau sama dengan batas toleransi -> Tepat Waktu (Tidak Terlambat)
      if (mins <= limitMins) {
        return false
      }
      return true
    } else {
      // Shift Pagi (Shift Ganjil / Default):
      // Batas toleransi pukul 07.30 WITA (450 menit)
      if (mins <= 7 * 60 + 30) {
        return false
      }
      return true
    }
  } catch {
    return item.status === 'terlambat'
  }
}
