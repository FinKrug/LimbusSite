// Tiny PNG writer for node tests (RGBA, no filtering): feeds crops to tesseract.js, which wants an encoded image.
import { deflateSync } from 'node:zlib'
import type { Pixels } from '../screenshot'

const table = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()
function crc(buf: Buffer): number {
  let c = 0xffffffff
  for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td))
  return Buffer.concat([len, td, c])
}
export function writePng(img: Pixels): Buffer {
  const ch = img.channels ?? 4
  const raw = Buffer.alloc((img.width * 4 + 1) * img.height)
  for (let y = 0; y < img.height; y++) {
    raw[y * (img.width * 4 + 1)] = 0
    for (let x = 0; x < img.width; x++) {
      const p = (y * img.width + x) * ch, q = y * (img.width * 4 + 1) + 1 + x * 4
      raw[q] = img.data[p]; raw[q + 1] = img.data[p + 1]; raw[q + 2] = img.data[p + 2]; raw[q + 3] = ch === 4 ? img.data[p + 3] : 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(img.width, 0); ihdr.writeUInt32BE(img.height, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
