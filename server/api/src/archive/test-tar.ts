import { createHash } from 'node:crypto';

export type RecordSpec = [name: string, data?: Buffer | string, flag?: string, link?: string, mode?: number];
export const hex = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

export function checksum(header: Buffer) {
  header.fill(32, 148, 156);
  const sum = header.subarray(0, 512).reduce((total, byte) => total + byte, 0);
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
}

export function tar(...records: RecordSpec[]) {
  const parts: Buffer[] = [];
  for (const [name, data = '', type = '0', target = '', mode = 0o644] of records) {
    const body = Buffer.from(data);
    const header = Buffer.alloc(512);
    header.write(name, 0, 100);
    header.write(mode.toString(8).padStart(7, '0'), 100);
    header.write(body.length.toString(8).padStart(11, '0'), 124);
    header.write(type, 156);
    header.write(target, 157, 100);
    header.write('ustar\0' + '00', 257);
    checksum(header);
    parts.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }

  return Buffer.concat([...parts, Buffer.alloc(1024)]);
}
