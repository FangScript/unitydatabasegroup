/** Inspect PNG, GIF, WebP, or JPEG binary headers to extract pixel dimensions without native deps. */
export function inspectImageDimensions(
  buffer: Buffer,
  mimeType: string,
): { width: number | null; height: number | null } {
  try {
    // PNG: 8-byte signature + IHDR chunk (width at 16, height at 20, big-endian)
    if (mimeType === "image/png" && buffer.length >= 24) {
      return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
      };
    }

    // GIF: GIF87a / GIF89a, width at 6, height at 8 (little-endian)
    if (mimeType === "image/gif" && buffer.length >= 10) {
      return {
        width: buffer.readUInt16LE(6),
        height: buffer.readUInt16LE(8),
      };
    }

    // WebP VP8X: RIFF....WEBPVP8X, canvas width-1 at 24 (24-bit LE), height-1 at 27
    if (
      mimeType === "image/webp" &&
      buffer.length >= 30 &&
      buffer.toString("ascii", 12, 16) === "VP8X"
    ) {
      const w = 1 + buffer.readUIntLE(24, 3);
      const h = 1 + buffer.readUIntLE(27, 3);
      return { width: w, height: h };
    }

    // JPEG: scan SOF0..SOF2 markers (0xFFC0..0xFFC2)
    if (
      mimeType === "image/jpeg" &&
      buffer.length >= 4 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8
    ) {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) break;
        const marker = buffer[offset + 1]!;
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          return {
            height: buffer.readUInt16BE(offset + 5),
            width: buffer.readUInt16BE(offset + 7),
          };
        }
        const segLen = buffer.readUInt16BE(offset + 2);
        if (segLen < 2) break;
        offset += 2 + segLen;
      }
    }
  } catch {
    // Ignore malformed image headers
  }
  return { width: null, height: null };
}
