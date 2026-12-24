"""Keeps local paths, names and tool metadata out of published files. Stdlib only."""
import re
import struct

DROP_PNG = {b'tEXt', b'zTXt', b'iTXt', b'eXIf', b'tIME', b'dSIG'}
DROP_WEBP = {b'EXIF', b'XMP '}
# drive or home paths, in one-byte and two-byte text
LEAK = re.compile(rb'[A-Za-z]:[\\/]+(?:Users|Windows|Program)|/home/|/mnt/[a-z]/|/Users/|wsl[.$]|\\\\wsl|AppData', re.I)


def strip(path):
    """Rewrite a PNG or WebP without its metadata chunks. Pixels and colour chunks stay byte for byte."""
    d = path.read_bytes()
    if d[:8] == b'\x89PNG\r\n\x1a\n':
        out, i = d[:8], 8
        while i < len(d):
            n, kind = struct.unpack('>I4s', d[i:i + 8])
            if kind not in DROP_PNG:
                out += d[i:i + 12 + n]
            i += 12 + n
    elif d[:4] == b'RIFF' and d[8:12] == b'WEBP':
        out, i = b'', 12
        while i < len(d):
            kind, n = d[i:i + 4], struct.unpack('<I', d[i + 4:i + 8])[0]
            q = d[i:i + 8 + n + (n & 1)]
            if kind == b'VP8X':
                q = q[:8] + bytes([q[8] & ~0x0C]) + q[9:]          # clear the EXIF and XMP flags
            if kind not in DROP_WEBP:
                out += q
            i += 8 + n + (n & 1)
        out = b'RIFF' + struct.pack('<I', 4 + len(out)) + b'WEBP' + out
    else:
        raise ValueError(f'{path.name}: neither PNG nor WebP')
    if out != d:
        path.write_bytes(out)


def metadata(path):
    """Names of metadata chunks left in an image."""
    d = path.read_bytes()
    found, i = [], 8 if d[:1] == b'\x89' else 12
    while i < len(d):
        if d[:1] == b'\x89':
            n, kind = struct.unpack('>I4s', d[i:i + 8])
            i, bad = i + 12 + n, DROP_PNG
        else:
            kind, n = d[i:i + 4], struct.unpack('<I', d[i + 4:i + 8])[0]
            i, bad = i + 8 + n + (n & 1), DROP_WEBP
        if kind in bad:
            found.append(kind.decode())
    return found


def leaks(data, extra=()):
    """Local paths or given words in raw bytes, as one-byte or UTF-16 text."""
    out = {m.group().decode('latin1') for m in LEAK.finditer(data)}
    wide = data.replace(b'\0', b'')
    out |= {m.group().decode('latin1') for m in LEAK.finditer(wide)}
    low, wide = data.lower(), wide.lower()
    out |= {w for w in extra if w and (w.lower().encode() in low or w.lower().encode() in wide)}
    return sorted(out)
