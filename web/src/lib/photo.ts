import type { User } from '@supabase/supabase-js'
import { supabase } from './supabaseClient'

const SIDE = 256
const YEAR = '31536000'
const files = () => supabase.storage.from('avatars')

/** The middle of a picture as a small square. Drawing it again also drops where it was taken. */
async function squareOf(file: Blob) {
  const image = await createImageBitmap(file)
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIDE
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, SIDE, SIDE)
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(
    image,
    (image.width - side) / 2,
    (image.height - side) / 2,
    side,
    side,
    0,
    0,
    SIDE,
    SIDE,
  )
  image.close()
  return new Promise<Blob>((done, fail) =>
    canvas.toBlob(
      b => (b ? done(b) : fail(new Error('Nothing was drawn'))),
      'image/jpeg',
      0.88,
    ),
  )
}

async function writer(): Promise<User> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Not signed in')
  return data.session.user
}

/** Points the account at a picture, then deletes the one before it. */
async function use(photo: string | null, user: User) {
  // Kept apart from avatar_url, which Google writes over at every sign-in.
  const { error } = await supabase.auth.updateUser({ data: { photo } })
  if (error) throw error
  const old = user.user_metadata.photo
  if (typeof old === 'string' && old) await files().remove([old])
}

export async function savePhoto(file: Blob) {
  const [square, user] = await Promise.all([squareOf(file), writer()])
  // A new name each time, so no browser shows an old copy and nobody can guess it.
  const path = `${user.id}/${crypto.randomUUID()}.jpg`
  const { error } = await files().upload(path, square, {
    contentType: 'image/jpeg',
    cacheControl: YEAR,
  })
  if (error) throw error
  try {
    await use(path, user)
  } catch (error) {
    await files().remove([path])
    throw error
  }
}

export const removePhoto = async () => use(null, await writer())
