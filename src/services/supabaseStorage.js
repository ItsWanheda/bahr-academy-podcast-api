import { createClient } from '@supabase/supabase-js'

let storageClient

function getStorageClient() {
  if (storageClient) return storageClient
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new Error('Supabase Storage is not configured')
  storageClient = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false }
  })
  return storageClient
}

export async function createAudioUpload(path) {
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'academy-podcasts'
  const { data, error } = await getStorageClient().storage.from(bucket).createSignedUploadUrl(path)
  if (error) throw error
  const { data: publicData } = getStorageClient().storage.from(bucket).getPublicUrl(path)
  return {
    path,
    token: data.token,
    signedUrl: data.signedUrl,
    publicUrl: publicData.publicUrl
  }
}

export async function deleteAudio(path) {
  if (!path) return
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'academy-podcasts'
  const { error } = await getStorageClient().storage.from(bucket).remove([path])
  if (error) throw error
}