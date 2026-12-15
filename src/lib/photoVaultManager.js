import { useState, useEffect } from 'react'

export const SYSTEM_PHOTO_VAULT_PREFIX = '__SYSTEM_PHOTO_VAULT_'

const memoryVaultCache = new Map()

/**
 * Hash FNV-1a + panjang string (deterministik & cepat di browser tanpa async SubtleCrypto)
 */
function computeFastVaultHash(str) {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  const len = str.length
  const step = len > 50000 ? Math.floor(len / 25000) : 1
  for (let i = 0; i < len; i += step) {
    const c = str.charCodeAt(i)
    h1 ^= c
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= c + (i & 0xff)
    h2 = Math.imul(h2, 0x811c9dc5)
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0')
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0')
  return `${p1}${p2}`
}

export function isVaultPhotoRef(src) {
  return typeof src === 'string' && src.startsWith('vault:')
}

/**
 * Menyimpan foto Base64 ke baris terisolasi (On-Demand Photo Vault) di tabel pengumuman
 * sehingga TIDAK pernah ikut terunduh saat query daftar presensi harian/bulanan.
 */
export async function savePhotoToCloudVault(dataUri, supabase) {
  if (!dataUri || !dataUri.startsWith('data:image')) return dataUri
  if (!supabase) return dataUri

  const hash = computeFastVaultHash(dataUri)
  const vaultRef = `vault:${hash}`
  const targetType = `${SYSTEM_PHOTO_VAULT_PREFIX}${hash}__`

  memoryVaultCache.set(hash, dataUri)

  try {
    const { data: existing } = await supabase
      .from('pengumuman')
      .select('id')
      .eq('target_type', targetType)
      .limit(1)

    if (!existing || existing.length === 0) {
      const { error } = await supabase
        .from('pengumuman')
        .insert([{ pesan: dataUri, target_type: targetType, target_users: '' }])
      if (error) {
        console.warn('[PhotoVault] Gagal simpan ke vault, fallback inline:', error.message)
        return dataUri
      }
    }
    return vaultRef
  } catch (err) {
    console.warn('[PhotoVault] Exception saat simpan ke vault:', err)
    return dataUri
  }
}

/**
 * Memisahkan Base64 besar dari string keterangan presensi menjadi referensi ringan [FOTO_WEBP:vault:...]
 */
export async function isolateInlineBase64InKeterangan(ket, supabase) {
  if (!ket || typeof ket !== 'string' || !ket.includes('data:image') || !supabase) {
    return ket
  }

  let out = ket

  const fotoRegex = /\[FOTO_WEBP:(data:image\/[a-zA-Z0-9+.-]+;base64,[^\]]+)\]/gi
  for (const match of [...out.matchAll(fotoRegex)]) {
    const ref = await savePhotoToCloudVault(match[1], supabase)
    if (ref && ref !== match[1]) {
      out = out.replace(match[0], `[FOTO_WEBP:${ref}]`)
    }
  }

  const suratRegex = /\[SURAT_SAKIT_IMG:(data:image\/[a-zA-Z0-9+.-]+;base64,[^\]]+)\]/gi
  for (const match of [...out.matchAll(suratRegex)]) {
    const ref = await savePhotoToCloudVault(match[1], supabase)
    if (ref && ref !== match[1]) {
      out = out.replace(match[0], `[SURAT_SAKIT_IMG:${ref}]`)
    }
  }

  const bareRegex = /(data:image\/[a-zA-Z0-9+.-]+;base64,[^\s|"'\]]+)/gi
  for (const match of [...out.matchAll(bareRegex)]) {
    const ref = await savePhotoToCloudVault(match[1], supabase)
    if (ref && ref !== match[1]) {
      out = out.replace(match[0], `[FOTO_WEBP:${ref}]`)
    }
  }

  return out
}

/**
 * Mengambil foto asli dari Photo Vault hanya ketika benar-benar dibuka oleh pengguna (On-Demand)
 */
export async function resolveCloudVaultPhoto(src, supabase) {
  if (!isVaultPhotoRef(src)) return src
  const hash = src.slice('vault:'.length).trim()
  if (!hash) return null

  if (memoryVaultCache.has(hash)) {
    return memoryVaultCache.get(hash)
  }

  try {
    const cached = sessionStorage.getItem(`vault_photo_${hash}`)
    if (cached) {
      memoryVaultCache.set(hash, cached)
      return cached
    }
  } catch {}

  if (!supabase) return null

  try {
    const targetType = `${SYSTEM_PHOTO_VAULT_PREFIX}${hash}__`
    const { data, error } = await supabase
      .from('pengumuman')
      .select('pesan')
      .eq('target_type', targetType)
      .limit(1)
      .maybeSingle()

    if (!error && data?.pesan) {
      memoryVaultCache.set(hash, data.pesan)
      try {
        if (data.pesan.length < 400000) {
          sessionStorage.setItem(`vault_photo_${hash}`, data.pesan)
        }
      } catch {}
      return data.pesan
    }
  } catch (err) {
    console.warn('[PhotoVault] Gagal mengambil foto dari vault:', err)
  }

  return null
}

/**
 * React Hook untuk me-resolve URL / Base64 / Vault Reference secara transparan pada modal pratinjau
 */
export function useResolvedPhoto(src, supabase) {
  const [resolvedSrc, setResolvedSrc] = useState(() => (isVaultPhotoRef(src) ? null : src))
  const [loadingPhoto, setLoadingPhoto] = useState(() => isVaultPhotoRef(src))

  useEffect(() => {
    let active = true
    if (!src) {
      setResolvedSrc(null)
      setLoadingPhoto(false)
      return
    }
    if (!isVaultPhotoRef(src)) {
      setResolvedSrc(src)
      setLoadingPhoto(false)
      return
    }

    setLoadingPhoto(true)
    resolveCloudVaultPhoto(src, supabase).then((res) => {
      if (active) {
        setResolvedSrc(res)
        setLoadingPhoto(false)
      }
    })

    return () => {
      active = false
    }
  }, [src, supabase])

  return { resolvedSrc, loadingPhoto }
}
