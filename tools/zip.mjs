import { crc32, deflateRawSync } from 'node:zlib';

/** 追加の道具を使わずに ZIP を作る。同じ中身からは、いつも同じ ZIP ができる */
export function makeZip(files) {
  const body = [], index = []; let at = 0;
  for (const [file, data] of Object.entries(files)) {
    const n = Buffer.from(file), z = deflateRawSync(data, { level: 9 }), h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0x21, 8);
    h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(n.length, 22);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6); c.writeUInt32LE(at, 42);
    body.push(Buffer.from([0x50, 0x4b, 3, 4]), h, n, z); index.push(c, n); at += 30 + n.length + z.length;
  }
  const dir = Buffer.concat(index), end = Buffer.alloc(22), count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, dir, end]);
}
