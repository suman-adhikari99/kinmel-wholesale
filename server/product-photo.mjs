const maxBytes = 1_250_000;

export function decodeProductPhoto(value) {
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length < 16 || bytes.length > maxBytes || bytes.toString('base64') !== value
    || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return null;

  // Only a bounded JPEG with a frame and scan may be served as a catalogue photo.
  let dimensions = false;
  for (let offset = 2; offset + 3 < bytes.length;) {
    if (bytes[offset++] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset++;
    if (offset + 2 >= bytes.length) return null;
    const marker = bytes[offset++];
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length - 2) return null;
    if (marker === 0xc0 || marker === 0xc2) {
      if (length < 8) return null;
      const height = bytes.readUInt16BE(offset + 3);
      const width = bytes.readUInt16BE(offset + 5);
      dimensions = width > 0 && height > 0 && width <= 1600 && height <= 1600;
    }
    if (marker === 0xda) return dimensions && offset + length < bytes.length - 2 ? bytes : null;
    offset += length;
  }
  return null;
}
