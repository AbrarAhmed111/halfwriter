/** Something wrong with the file itself. */
export class BadFile extends Error {}

/** Reads one file out of the zip. Word files and e-books are zips. */
type Unzip = (name: string) => Promise<Uint8Array | null>

const through = async (data: Uint8Array, stream: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream)).arrayBuffer())

export function unzip(bytes: Uint8Array): Unzip {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // The list of files is found from the end, after which only a short comment may follow.
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new BadFile('Not a zip')
  const files = new Map<string, { method: number; size: number; at: number }>()
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new BadFile('Broken zip')
    const name = view.getUint16(at + 28, true)
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    })
    at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return async name => {
    const file = files.get(name)
    if (!file) return null
    const start =
      file.at + 30 + view.getUint16(file.at + 26, true) + view.getUint16(file.at + 28, true)
    const data = bytes.slice(start, start + file.size)
    if (file.method === 0) return data
    if (file.method !== 8) throw new BadFile('Unknown compression')
    return through(data, new DecompressionStream('deflate-raw'))
  }
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
  return n
})
/** The check a zip keeps for each file, to notice when it got damaged. */
function crc(data: Uint8Array) {
  let sum = -1
  for (const byte of data) sum = (sum >>> 8) ^ TABLE[(sum ^ byte) & 255]
  return ~sum >>> 0
}

/** Packs files in the order given. The first can be left uncompressed, as an e-book needs. */
export async function zip(
  files: [name: string, data: string | Uint8Array][],
  type: string,
  firstAsIs = false,
): Promise<Blob> {
  const parts: Uint8Array[] = []
  const list: Uint8Array[] = []
  let at = 0
  const packed = await Promise.all(
    files.map(async ([name, given], i) => {
      const data = typeof given === 'string' ? new TextEncoder().encode(given) : given
      const asIs = firstAsIs && i === 0
      return {
        name: new TextEncoder().encode(name),
        sum: crc(data),
        size: data.length,
        method: asIs ? 0 : 8,
        body: asIs ? data : await through(data, new CompressionStream('deflate-raw')),
      }
    }),
  )
  for (const { name, sum, size, method, body } of packed) {
    /** What both places that describe a file say about it. No real time, only the first day a zip knows. */
    const about = (length: number, from: number) => {
      const head = new Uint8Array(length)
      const view = new DataView(head.buffer)
      view.setUint16(from, 20, true)
      view.setUint16(from + 2, 0x800, true)
      view.setUint16(from + 4, method, true)
      view.setUint16(from + 8, 0x21, true)
      view.setUint32(from + 10, sum, true)
      view.setUint32(from + 14, body.length, true)
      view.setUint32(from + 18, size, true)
      view.setUint16(from + 22, name.length, true)
      return { head, view }
    }
    const local = about(30, 4)
    local.view.setUint32(0, 0x04034b50, true)
    const entry = about(46, 6)
    entry.view.setUint32(0, 0x02014b50, true)
    entry.view.setUint16(4, 20, true)
    entry.view.setUint32(42, at, true)
    parts.push(local.head, name, body)
    list.push(entry.head, name)
    at += 30 + name.length + body.length
  }
  const end = new Uint8Array(22)
  const view = new DataView(end.buffer)
  view.setUint32(0, 0x06054b50, true)
  view.setUint16(8, files.length, true)
  view.setUint16(10, files.length, true)
  view.setUint32(12, list.reduce((n, l) => n + l.length, 0), true)
  view.setUint32(16, at, true)
  return new Blob([...parts, ...list, end] as BlobPart[], { type })
}
