// ZIP sem compressão (os anexos já vêm comprimidos), montado em partes para não juntar tudo num só texto.
const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Uint8Array) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export class ZipWriter {
  private parts: BlobPart[] = [];
  private central: Uint8Array[] = [];
  private offset = 0;
  private now = new Date();

  async add(name: string, data: Blob) {
    if (this.offset + data.size > 0xf0000000) throw new Error('A exportação passa dos 4 GB. Exporte os cadernos um a um.');
    const crc = crc32(new Uint8Array(await data.arrayBuffer()));
    const fn = new TextEncoder().encode(name);
    const d = this.now;
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const head = (sig: number, extra: number) => {
      const b = new Uint8Array(extra + fn.length);
      const v = new DataView(b.buffer);
      let p = 0;
      v.setUint32(p, sig, true); p += 4;
      if (sig === 0x02014b50) { v.setUint16(p, 20, true); p += 2; }
      v.setUint16(p, 20, true); v.setUint16(p + 2, 0x0800, true); v.setUint16(p + 4, 0, true); // nomes em UTF-8, sem compressão
      v.setUint16(p + 6, time, true); v.setUint16(p + 8, date, true); v.setUint32(p + 10, crc, true);
      v.setUint32(p + 14, data.size, true); v.setUint32(p + 18, data.size, true); v.setUint16(p + 22, fn.length, true);
      if (sig === 0x02014b50) v.setUint32(42, this.offset, true);
      b.set(fn, extra);
      return b;
    };
    const local = head(0x04034b50, 30);
    this.central.push(head(0x02014b50, 46));
    this.parts.push(local as BlobPart, data);
    this.offset += local.length + data.size;
  }

  finish(): Blob {
    const size = this.central.reduce((t, c) => t + c.length, 0);
    const end = new Uint8Array(22);
    const v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, this.central.length, true); v.setUint16(10, this.central.length, true);
    v.setUint32(12, size, true); v.setUint32(16, this.offset, true);
    return new Blob([...this.parts, ...(this.central as BlobPart[]), end], { type: 'application/zip' });
  }
}
