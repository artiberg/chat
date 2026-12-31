// Where a picture was taken, as the camera wrote it into the file.
/** Does a picture say where it was taken? What a camera writes (Exif) is a small TIFF file somewhere in it, whatever kind of picture it is; entry 0x8825 in its first list is the place. (One that is made so that this never ends is not read to its end: then yes, for nobody can say no.) Some programs write it as text (XMP). */
export function placeIn(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length); let steps = 0; for (let i = 0; i + 14 < b.length; i++) {
    const le = b[i] === 0x49 && b[i + 1] === 0x49 && b[i + 2] === 0x2a && !b[i + 3]; if (!le && !(b[i] === 0x4d && b[i + 1] === 0x4d && !b[i + 2] && b[i + 3] === 0x2a)) { if (b[i] === 0x47 && b[i + 1] === 0x50 && b[i + 2] === 0x53 && b[i + 3] === 0x4c && ((steps += 8) > 2e6 || /^GPSL(at|ong)itude/.test(String.fromCharCode(...b.subarray(i, i + 12))))) return true; continue; }
    const at = i + v.getUint32(i + 4, le); if (at + 2 > b.length) continue; const n = v.getUint16(at, le); for (let j = 0; j < n && at + 14 + 12 * j <= b.length; j++) if (++steps > 2e6 || v.getUint16(at + 2 + 12 * j, le) === 0x8825) return true;
  } return false;
}
/** The same for any file: only one that begins as a picture or a film is looked at, whatever it is called. A phone writes the place of a film as a text of its own. */
export const saysPlace = (b) => { const head = String.fromCharCode(...b.subarray(0, 12)); return /^(\xff\xd8\xff|\x89PNG|GIF8|RIFF....WEBP|....(ftyp|moov|wide|free|skip|mdat|JXL )|\xff\x0a|FUJIFILM|II\*\0|MM\0\*)/s.test(head) && (placeIn(b) || (/^....(ftyp|moov|wide|free|skip|mdat)/s.test(head) && /\0\0[\0-\x03].(\xa9xyz|loci)|com\.apple\.quicktime\.location/s.test(new TextDecoder('latin1').decode(b)))); };
