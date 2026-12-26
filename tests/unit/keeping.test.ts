import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { keep, kept, nameOfSound } from '../../src/files/exact.ts'
import { readPlain } from '../../src/files/pcm.ts'
import { look } from '../../src/files/read.ts'
import { crc, isZip, unzip, zip } from '../../src/files/zip.ts'

const bytes = (s: string) => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>
const back = async (b: Uint8Array<ArrayBuffer>) => { const f = new Blob([b]), p = await kept(f); return { p, data: await readPlain(f, p, 0, p.frames) } }

describe('a kept recording', () => {
  it.each([[16, 32768], [24, 8388608]] as const)('of %i bits is kept in %i steps and comes back exactly', async (bits, full) => {
    const l = Float32Array.from({ length: 999 }, (_, i) => Math.round(Math.sin(i / 9) * (full - 1)) / full + 0), r = Float32Array.from(l, (x) => 0 - x)
    l[0] = -1; l[1] = (full - 1) / full
    const b = keep([l, r], 44100), { p, data } = await back(b)
    expect([p.wide * 8, p.float, p.channels, p.rate, b.length]).toEqual([bits, false, 2, 44100, 44 + (999 * 2 * bits) / 8])
    expect(data).toEqual([l, r])
  })
  it('that fits no whole numbers is kept as it is, whatever it holds', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.float({ noNaN: true, noDefaultInfinity: true }), { minLength: 1, maxLength: 60 }), async (x) => {
      const d = Float32Array.from(x, (y) => y + 0), { data } = await back(keep([d], 48000))
      expect([...data[0]].map((y) => y + 0)).toEqual([...d].map((y) => y + 0))
    }))
    expect((await back(keep([Float32Array.of(1)], 48000))).p.float).toBe(true)
  })
  it('has the same name for the same sound only', async () => {
    const d = Float32Array.of(0.5, 0.25), name = await nameOfSound(keep([d], 44100))
    expect(name).toMatch(/^[0-9a-f]{64}$/)
    expect(await nameOfSound(keep([d.slice()], 44100))).toBe(name)
    expect(await nameOfSound(keep([Float32Array.of(0, 2)], 44100))).toBe(await nameOfSound(keep([Float32Array.of(-0, 2)], 44100)))
    expect(await nameOfSound(keep([d], 48000))).not.toBe(name)
    expect(await nameOfSound(keep([d, d], 44100))).not.toBe(name)
  })
  it('is a WAV file for everybody else', async () => {
    expect(await look(new Blob([keep([new Float32Array(4410).fill(0.1)], 44100)]))).toMatchObject({ container: 'wav', codec: 'pcm-f32', rate: 44100, channels: 1, seconds: 0.1 })
  })
  it('that is damaged or made elsewhere is refused', async () => {
    const good = keep([Float32Array.of(0.5, 0.25, 0.5)], 44100)
    for (const [at, to] of [[0, 0], [22, 9], [34, 8], [40, 200], [20, 2]]) { const b = good.slice(); b[at] = to; await expect(kept(new Blob([b])), `${at}`).rejects.toMatchObject({ why: 'damaged' }) }
    for (const n of [0, 20, 44, good.length - 1]) await expect(kept(new Blob([good.subarray(0, n)]))).rejects.toMatchObject({ why: 'damaged' })
    expect(() => keep([new Float32Array(0)], 44100)).toThrow()
  })
})
describe('a file of files', () => {
  const files = [{ name: 'project.json', bytes: bytes('{"é":1}') }, { name: 'recordings/a.wav', bytes: new Uint8Array(5000).map((_, i) => i * 7) as Uint8Array<ArrayBuffer> }, { name: 'empty', bytes: bytes('') }]
  const all = async (f: Blob) => Promise.all((await unzip(f, 1e6)).map(async (e) => ({ name: e.name, bytes: await e.bytes() })))
  it('comes back as it went in, and is the same file every time', async () => {
    const f = zip(files)
    expect(isZip(new Uint8Array(await f.arrayBuffer()))).toBe(true)
    expect(await all(f)).toEqual(files)
    expect(await zip(files).bytes()).toEqual(await f.bytes())
    expect(crc(bytes('123456789'))).toBe(0xcbf43926)
  })
  it('is opened by other programs, and files packed by them are opened here', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'synth-zip-'))
    try {
      writeFileSync(join(dir, 'a.zip'), await zip(files).bytes())
      const py = (code: string) => execFileSync('python3', ['-I', '-c', code, dir], { encoding: 'utf8' }).trim()
      expect(py("import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]+'/a.zip');print(z.testzip(),[(i.filename,i.file_size) for i in z.infolist()])")).toBe("None [('project.json', 8), ('recordings/a.wav', 5000), ('empty', 0)]")
      py("import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]+'/b.zip','w',zipfile.ZIP_DEFLATED);z.writestr('dir/','');z.writestr('dir/x.txt','hello '*500);z.comment=b'a note';z.close()")
      const b = await all(new Blob([readFileSync(join(dir, 'b.zip'))]))
      expect(b.map((e) => [e.name, new TextDecoder().decode(e.bytes)])).toEqual([['dir/x.txt', 'hello '.repeat(500)]])
    } finally { rmSync(dir, { recursive: true }) }
  })
  it('that was changed, cut off or claims too much is refused', async () => {
    const whole = await zip(files).bytes(), spoilt = whole.slice()
    spoilt[45] ^= 1
    await expect(all(new Blob([spoilt]))).rejects.toMatchObject({ why: 'damaged' })
    for (const n of [0, 10, 100, whole.length - 30]) await expect(all(new Blob([whole.subarray(0, n)])), `${n}`).rejects.toMatchObject({ why: 'damaged' })
    await expect((await unzip(zip(files), 100))[1].bytes()).rejects.toMatchObject({ why: 'large' })
  })
})
