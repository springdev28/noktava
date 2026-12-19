import { beforeAll, describe, expect, it } from 'vitest'
import { BLOCK_SIZE, DEFAULT_NOTES, SAMPLE_RATE, capacity, decryptAudio, encryptAudio, expandPhraseNotes, inspectWav, makeDemo, parseNotes, quadraticWeights, readWav, resample, writeWav, type Encoded } from '../src/lib/audio'

const settings = { notes: parseNotes(DEFAULT_NOTES), bpm: 120, startSeconds: 0 }
let source: ArrayBuffer
let encoded: Encoded

beforeAll(async () => {
  source = makeDemo(48)
  encoded = await encryptAudio(source, 'Şifre 🔐', settings)
}, 20_000)

function writePcm24Wav(samples: Float32Array, rate = SAMPLE_RATE) {
  const buffer = new ArrayBuffer(44 + samples.length * 3)
  const view = new DataView(buffer)
  const label = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  label(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); label(8, 'WAVE')
  label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
  view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 3, true)
  view.setUint16(32, 3, true); view.setUint16(34, 24, true); label(36, 'data')
  view.setUint32(40, samples.length * 3, true)
  for (let i = 0; i < samples.length; i++) {
    const integer = Math.max(-8388608, Math.min(8388607, Math.round(samples[i] * 8388607)))
    view.setUint8(44 + i * 3, integer & 0xff)
    view.setUint8(45 + i * 3, integer >> 8 & 0xff)
    view.setUint8(46 + i * 3, integer >> 16 & 0xff)
  }
  return buffer
}

function writeIeeeFloatWav(samples: Float32Array, rate = SAMPLE_RATE) {
  const buffer = new ArrayBuffer(44 + samples.length * 4)
  const view = new DataView(buffer)
  const label = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  label(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); label(8, 'WAVE')
  label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 3, true)
  view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 4, true)
  view.setUint16(32, 4, true); view.setUint16(34, 32, true); label(36, 'data')
  view.setUint32(40, samples.length * 4, true)
  for (let i = 0; i < samples.length; i++) view.setFloat32(44 + i * 4, samples[i], true)
  return buffer
}

/** Minimal 16-bit stereo PCM WAV so downmix happens before encryption. */
function writeStereoWav(left: Float32Array, right: Float32Array) {
  const frames = left.length
  const buffer = new ArrayBuffer(44 + frames * 4)
  const view = new DataView(buffer)
  const label = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  label(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); label(8, 'WAVE')
  label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
  view.setUint16(22, 2, true); view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 4, true)
  view.setUint16(32, 4, true); view.setUint16(34, 16, true); label(36, 'data')
  view.setUint32(40, frames * 4, true)
  for (let i = 0; i < frames; i++) {
    view.setInt16(44 + i * 4, Math.max(-32768, Math.min(32767, Math.round(left[i] * 32768))), true)
    view.setInt16(46 + i * 4, Math.max(-32768, Math.min(32767, Math.round(right[i] * 32768))), true)
  }
  return buffer
}

/** Flip a fixed-header bit in the actual PCM carrier, without changing its structure. */
function flipHeaderBit(wav: ArrayBuffer, block: number) {
  const { samples } = readWav(wav)
  const weights = quadraticWeights(0, 0)
  const basis = Float64Array.from({ length: BLOCK_SIZE }, (_, t) => weights.reduce((sum, c, j) => sum + c * Math.sqrt(2 / BLOCK_SIZE) * Math.cos(Math.PI * (t + .5) * (256 + j) / BLOCK_SIZE), 0))
  let p = 0
  for (let i = 0; i < BLOCK_SIZE; i++) p += samples[block * BLOCK_SIZE + i] * basis[i]
  const next = (Math.round(p / .1) + 1) * .1
  for (let i = 0; i < BLOCK_SIZE; i++) samples[block * BLOCK_SIZE + i] += (next - p) * basis[i]
  return writeWav(samples)
}

describe('note-adaptive encrypted WAV carrier', () => {
  it('recovers Turkish and emoji text from the serialized WAV without the original', async () => {
    expect(await decryptAudio(encoded.wav, encoded.key)).toBe('Şifre 🔐')
    expect(encoded.key).toMatch(/^[a-f0-9]{64}$/)
    expect(readWav(encoded.wav).sampleRate).toBe(48000)
  })
  it('generates independent random keys and ciphertext for the same input', async () => {
    const second = await encryptAudio(source, 'Şifre 🔐', settings)
    expect(second.key).not.toBe(encoded.key)
    expect(new Uint8Array(second.wav)).not.toEqual(new Uint8Array(encoded.wav))
  })
  it('rejects a different well-formed key without releasing plaintext', async () => {
    const wrongKey = (encoded.key[0] === '0' ? '1' : '0') + encoded.key.slice(1)
    await expect(decryptAudio(encoded.wav, wrongKey)).rejects.toThrow('Mesaj doğrulanamadı')
  })
  it('authenticates the public header and rejects a modified IV', async () => {
    await expect(decryptAudio(flipHeaderBit(encoded.wav, 16 * 8), encoded.key)).rejects.toThrow('Mesaj doğrulanamadı')
  })
  it('rejects modified encrypted audio', async () => {
    const { samples } = readWav(encoded.wav)
    const headerBlocks = (28 + settings.notes.length * 2) * 8
    samples.fill(0, headerBlocks * BLOCK_SIZE)
    await expect(decryptAudio(writeWav(samples), encoded.key)).rejects.toThrow('Mesaj doğrulanamadı')
  })
  it('rejects an ordinary WAV and a malformed key', async () => {
    await expect(decryptAudio(source, encoded.key)).rejects.toThrow('noktava. mesajı bulunamadı')
    await expect(decryptAudio(encoded.wav, 'not-a-key')).rejects.toThrow('64')
  })
  it('matches the brief’s normalized Do quadratic pattern', () => {
    expect(quadraticWeights(0, 1)).toEqual([1,1,1,-1,-1,-1,-1,1,1,1,1,-1,1,1,1,-1].map(n => n / 4))
    for (const a of [0, 1]) for (const b of [0, 1]) expect(quadraticWeights(a, b).reduce((sum, n) => sum + n*n, 0)).toBe(1)
  })
  it('accepts exactly the capacity and rejects one extra UTF-8 byte', async () => {
    const max = capacity(readWav(source).samples.length, settings)
    const full = await encryptAudio(source, 'x'.repeat(max), settings)
    expect(await decryptAudio(full.wav, full.key)).toBe('x'.repeat(max))
    await expect(encryptAudio(source, 'x'.repeat(max + 1), settings)).rejects.toThrow('kapasitesi')
  })
  it('limits capacity by UTF-8 bytes, not JavaScript string length', async () => {
    const max = capacity(readWav(source).samples.length, settings)
    expect(max).toBeGreaterThan(4)
    const emoji = '🔐'
    expect(emoji.length).toBe(2)
    expect(new TextEncoder().encode(emoji).length).toBe(4)
    const overflow = emoji.repeat(Math.floor(max / 2))
    expect(overflow.length).toBeLessThanOrEqual(max)
    expect(new TextEncoder().encode(overflow).length).toBeGreaterThan(max)
    await expect(encryptAudio(source, overflow, settings)).rejects.toThrow('kapasitesi')
    const fit = emoji.repeat(Math.floor(max / 4))
    const result = await encryptAudio(source, fit, settings)
    expect(result.bytes).toBe(new TextEncoder().encode(fit).length)
    expect(await decryptAudio(result.wav, result.key)).toBe(fit)
  }, 20_000)
  it('validates note, tempo and start settings', () => {
    for (const text of ['', '60', '60:0', '85:1', '60:1,', 'NaN:2']) expect(() => parseNotes(text)).toThrow()
    expect(parseNotes(Array.from({ length: 16 }, () => '60:1').join(','))).toHaveLength(16)
    expect(() => parseNotes(Array.from({ length: 17 }, () => '60:1').join(','))).toThrow('16 nota')
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, bpm: 0 })).toThrow()
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, bpm: 39 })).toThrow()
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, bpm: 241 })).toThrow()
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, startSeconds: -1 })).toThrow()
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, pattern: 'other' as 'fixed' })).toThrow('desen')
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, timing: 'repeat' as 'loop' })).toThrow()
    const timed = { notes: [{ midi: 60, duration: 1, startSeconds: 10, durationSeconds: .25 }], bpm: 1, startSeconds: 0, timing: 'timeline' as const }
    expect(capacity(48 * SAMPLE_RATE, timed)).toBeGreaterThanOrEqual(0)
    expect(() => capacity(48 * SAMPLE_RATE, { ...timed, bpm: 1000 })).toThrow()
    expect(() => capacity(48 * SAMPLE_RATE, { ...timed, notes: [{ midi: 128, duration: 1, startSeconds: 10, durationSeconds: .25 }] })).toThrow()
    expect(capacity(SAMPLE_RATE, settings)).toBe(0)
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, step: .019 })).toThrow('Yerleştirme gücü')
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, step: .21 })).toThrow('Yerleştirme gücü')
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, harmonic: 1.5 })).toThrow('Harmonik')
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, harmonic: 1 })).toThrow('Harmonik')
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, startSeconds: 3601 })).toThrow('Başlangıç')
    expect(capacity(48 * SAMPLE_RATE, { ...settings, startSeconds: 3600 })).toBe(0)
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, endSeconds: 0 })).toThrow('Bitiş')
    expect(() => capacity(48 * SAMPLE_RATE, { ...settings, endSeconds: 601 })).toThrow('Bitiş')
    expect(capacity(48 * SAMPLE_RATE, { ...settings, endSeconds: 600 })).toBeGreaterThan(0)
    expect(() => capacity(48 * SAMPLE_RATE, { notes: [], bpm: 120, startSeconds: 0 })).toThrow('Nota dizisi')
    expect(() => capacity(48 * SAMPLE_RATE, { notes: [{ midi: 35, duration: 1 }], bpm: 120, startSeconds: 0 })).toThrow('Nota dizisi')
    expect(() => capacity(48 * SAMPLE_RATE, { notes: [{ midi: 60, duration: 9 }], bpm: 120, startSeconds: 0 })).toThrow('Nota dizisi')
    const oneSample = { notes: [{ midi: 60, duration: 1, startSeconds: 0, durationSeconds: 1 / SAMPLE_RATE }], bpm: 120, startSeconds: 0, timing: 'timeline' as const }
    expect(capacity(48 * SAMPLE_RATE, oneSample)).toBeGreaterThanOrEqual(0)
    expect(() => capacity(48 * SAMPLE_RATE, { ...oneSample, notes: [{ midi: 60, duration: 1, startSeconds: 0, durationSeconds: 1 / SAMPLE_RATE / 2 }] })).toThrow('Nota zamanları')
    expect(() => capacity(48 * SAMPLE_RATE, { ...oneSample, notes: [{ midi: 60, duration: 1, startSeconds: 0, durationSeconds: 600.002 }] })).toThrow('Nota zamanları')
  })
  it('honors a custom tempo, phrase and later start', async () => {
    const custom = { notes: parseNotes('67:1, 69:1, 72:2'), bpm: 180, startSeconds: 10 }
    const result = await encryptAudio(source, 'Noktava', custom)
    expect(await decryptAudio(result.wav, result.key)).toBe('Noktava')
  })
  it('leaves enough headroom to recover from full-scale input', async () => {
    const samples = new Float32Array(SAMPLE_RATE * 48).fill(.999)
    const result = await encryptAudio(writeWav(samples), 'M', settings)
    expect(await decryptAudio(result.wav, result.key)).toBe('M')
    expect(readWav(result.wav).samples.every(n => Math.abs(n) < .99)).toBe(true)
  })
  it('scales peaks above 0.70 before embedding and leaves a 0.70 peak unchanged outside the carrier', async () => {
    const bounded = { ...settings, endSeconds: 40 }
    const wav = (peak: number) => writeWav(new Float32Array(SAMPLE_RATE * 48).fill(peak))
    const pcm16 = (peak: number) => Math.round(peak * 32768) / 32768
    const quiet = await encryptAudio(wav(.7), 'M', bounded)
    expect(readWav(quiet.wav).samples[45 * SAMPLE_RATE]).toBeCloseTo(pcm16(.7), 7)
    expect(await decryptAudio(quiet.wav, quiet.key)).toBe('M')
    const hot = await encryptAudio(wav(.71), 'M', bounded)
    expect(readWav(hot.wav).samples[45 * SAMPLE_RATE]).toBeCloseTo(pcm16(.7), 7)
    expect(await decryptAudio(hot.wav, hot.key)).toBe('M')
  })
  it('rejects truncated and forged RIFF chunks before processing', () => {
    expect(() => readWav(source.slice(0, 100))).toThrow('eksik')
    const corrupt = source.slice(0)
    new DataView(corrupt).setUint32(40, 0xffffffff, true)
    expect(() => readWav(corrupt)).toThrow('eksik')
    expect(() => readWav(new ArrayBuffer(44))).toThrow('WAV')
    const odd = writeWav(Float32Array.of(.1, .2))
    new DataView(odd).setUint32(40, 3, true)
    expect(() => readWav(odd)).toThrow('16/24/32')
    const hot = writeIeeeFloatWav(Float32Array.of(1.0002))
    expect(() => readWav(hot)).toThrow('geçersiz örnekler')
    expect(readWav(writeIeeeFloatWav(Float32Array.of(1, -1))).samples).toEqual(Float32Array.of(1, -1))
  })
  it('uses the last fmt chunk when two are present, so an illegal first fmt cannot mask a later one', () => {
    const samples = Float32Array.of(.5, -.25, .125, -.5)
    const dataSize = samples.length * 2
    const buffer = new ArrayBuffer(12 + 24 + 24 + 8 + dataSize)
    const view = new DataView(buffer)
    const label = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
    label(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); label(8, 'WAVE')
    label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
    view.setUint16(22, 1, true); view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE, true)
    view.setUint16(32, 1, true); view.setUint16(34, 8, true)
    label(36, 'fmt '); view.setUint32(40, 16, true); view.setUint16(44, 1, true)
    view.setUint16(46, 1, true); view.setUint32(48, SAMPLE_RATE, true); view.setUint32(52, SAMPLE_RATE * 2, true)
    view.setUint16(56, 2, true); view.setUint16(58, 16, true)
    label(60, 'data'); view.setUint32(64, dataSize, true)
    for (let i = 0; i < samples.length; i++) view.setInt16(68 + i * 2, Math.round(samples[i] * 32767), true)
    const parsed = readWav(buffer)
    expect(parsed.sampleRate).toBe(SAMPLE_RATE)
    expect(parsed.samples).toHaveLength(4)
    expect(parsed.samples[0]).toBeCloseTo(.5, 4)
  })
  it('keeps the first data chunk when a second data chunk follows, and skips an odd-sized pad chunk', () => {
    const first = Float32Array.of(.5, -.25)
    const second = Float32Array.of(1, -1, .75)
    const junk = Uint8Array.of(0x7f)
    const firstBytes = first.length * 2
    const secondBytes = second.length * 2
    const buffer = new ArrayBuffer(12 + 8 + 16 + 8 + 1 + 1 + 8 + firstBytes + 8 + secondBytes)
    const view = new DataView(buffer)
    const label = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
    label(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); label(8, 'WAVE')
    label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
    view.setUint16(22, 1, true); view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true)
    view.setUint16(32, 2, true); view.setUint16(34, 16, true)
    label(36, 'JUNK'); view.setUint32(40, 1, true); view.setUint8(44, junk[0])
    const data = 46
    label(data, 'data'); view.setUint32(data + 4, firstBytes, true)
    view.setInt16(data + 8, Math.round(first[0] * 32767), true)
    view.setInt16(data + 10, Math.round(first[1] * 32767), true)
    const extra = data + 8 + firstBytes
    label(extra, 'data'); view.setUint32(extra + 4, secondBytes, true)
    view.setInt16(extra + 8, Math.round(second[0] * 32767), true)
    const parsed = readWav(buffer)
    expect(parsed.samples).toHaveLength(2)
    expect(parsed.samples[0]).toBeCloseTo(.5, 4)
    expect(parsed.samples[1]).toBeCloseTo(-.25, 4)
  })
  it('downmixes stereo PCM before encryption and rejects more than two channels', async () => {
    const frames = SAMPLE_RATE * 48
    const left = new Float32Array(frames).fill(.5)
    const right = new Float32Array(frames).fill(-.25)
    const stereo = writeStereoWav(left, right)
    expect(readWav(stereo).samples[0]).toBeCloseTo(.125)
    const result = await encryptAudio(stereo, 'Stereo', settings)
    expect(await decryptAudio(result.wav, result.key)).toBe('Stereo')

    const triple = stereo.slice(0)
    const view = new DataView(triple)
    view.setUint16(22, 3, true)
    view.setUint16(32, 6, true)
    view.setUint32(28, SAMPLE_RATE * 6, true)
    expect(() => readWav(triple)).toThrow('mono/stereo')
  })
  it('rejects non-integer, negative, and longer-than-10-minute capacity queries', () => {
    expect(() => capacity(-1, settings)).toThrow('Geçersiz ses uzunluğu')
    expect(() => capacity(1.5, settings)).toThrow('Geçersiz ses uzunluğu')
    expect(() => capacity(SAMPLE_RATE * 600 + 1, settings)).toThrow('Geçersiz ses uzunluğu')
    expect(capacity(SAMPLE_RATE * 600, settings)).toBeGreaterThan(0)
  })
  it('inspects duration and handles silent waveforms without NaN', () => {
    const result = inspectWav(writeWav(new Float32Array(SAMPLE_RATE)))
    expect(result.duration).toBe(1)
    expect(result.waveform).toHaveLength(80)
    expect(result.waveform.every(n => n === 0)).toBe(true)
  })
  it('normalizes a 44.1 kHz input to a recoverable 48 kHz output', async () => {
    const input = writeWav(new Float32Array(44100 * 48), 44100)
    const result = await encryptAudio(input, 'M', settings)
    expect(readWav(result.wav).sampleRate).toBe(48000)
    expect(await decryptAudio(result.wav, result.key)).toBe('M')
  })
  it('inspects native-rate duration and 48 kHz-equivalent sample count separately', () => {
    const native = writeWav(new Float32Array(44100), 44100)
    const result = inspectWav(native)
    expect(result.duration).toBe(1)
    expect(result.duration).not.toBe(44100 / SAMPLE_RATE)
    expect(result.sampleCount).toBe(Math.floor(44100 * SAMPLE_RATE / 44100))
    expect(result.sampleCount).toBe(SAMPLE_RATE)
  })
  it('rejects decode of a native-rate WAV instead of silently resampling the carrier', async () => {
    await expect(decryptAudio(writeWav(new Float32Array(44100), 44100), encoded.key)).rejects.toThrow('48 kHz')
  })
  it('rejects an empty message and an offset outside the 60-second header window', async () => {
    await expect(encryptAudio(source, '   ', settings)).rejects.toThrow('mesajı yaz')
    await expect(decryptAudio(encoded.wav, encoded.key, { headerOffsetSamples: SAMPLE_RATE * 60 + 1 })).rejects.toThrow('Başlık konumu')
    await expect(decryptAudio(encoded.wav, encoded.key, { headerOffsetSamples: readWav(encoded.wav).samples.length })).rejects.toThrow('Başlık konumu')
  })
  it('accepts a header offset of exactly 60 seconds when the file is longer', async () => {
    const shift = SAMPLE_RATE * 60
    const samples = readWav(encoded.wav).samples
    const prefixed = new Float32Array(samples.length + shift)
    prefixed.set(samples, shift)
    expect(await decryptAudio(writeWav(prefixed), encoded.key, { headerOffsetSamples: shift })).toBe('Şifre 🔐')
  }, 20_000)
  it('accepts a hex key with wrapping whitespace', async () => {
    const wrapped = `${encoded.key.slice(0, 32)}\n ${encoded.key.slice(32)}`
    expect(await decryptAudio(encoded.wav, wrapped)).toBe('Şifre 🔐')
  })
  it('clamps full-scale PCM16 on write so +1 does not overflow int16', () => {
    const roundTrip = readWav(writeWav(Float32Array.of(1, -1)))
    expect(roundTrip.samples[0]).toBeCloseTo(32767 / 32768, 7)
    expect(roundTrip.samples[1]).toBe(-1)
  })
  it('linearly interpolates when resampling up to 48 kHz and leaves 48 kHz samples unchanged', () => {
    const up = resample({ samples: Float32Array.of(0, 1), sampleRate: 24_000 })
    expect(up).toHaveLength(4)
    expect(up[0]).toBe(0)
    expect(up[1]).toBeCloseTo(.5)
    expect(up[2]).toBe(1)
    expect(up[3]).toBe(1)
    const same = Float32Array.of(.25, -.5)
    expect(resample({ samples: same, sampleRate: SAMPLE_RATE })).toBe(same)
  })
  it('interpolates when downsampling 88.2 kHz and keeps 192 kHz on the legal rate bound', () => {
    const down = resample({ samples: Float32Array.of(0, 1, 0, -1), sampleRate: 88_200 })
    expect(down).toHaveLength(2)
    expect(down[0]).toBe(0)
    const source = 88_200 / SAMPLE_RATE
    const t = source - Math.floor(source)
    expect(down[1]).toBeCloseTo(1 * (1 - t) + 0 * t)
    const maxRate = resample({ samples: Float32Array.of(.5, -.5, .25, -.25, .125, -.125, .0625, -.0625), sampleRate: 192_000 })
    expect(maxRate).toHaveLength(2)
    expect(maxRate[0]).toBe(.5)
    expect(maxRate[1]).toBe(.125)
  })
  it('encrypts 24-bit PCM and IEEE-float carriers after converting them to the 48 kHz working format', async () => {
    const frames = SAMPLE_RATE * 48
    const pcm24 = writePcm24Wav(Float32Array.from({ length: frames }, (_, i) => i % 2 ? -.25 : .5))
    expect(readWav(pcm24).samples[0]).toBeCloseTo(.5, 5)
    expect(readWav(pcm24).samples[1]).toBeCloseTo(-.25, 5)
    const from24 = await encryptAudio(pcm24, '24b', settings)
    expect(readWav(from24.wav).sampleRate).toBe(SAMPLE_RATE)
    expect(await decryptAudio(from24.wav, from24.key)).toBe('24b')

    const ieee = writeIeeeFloatWav(new Float32Array(frames).fill(.25))
    expect(readWav(ieee).samples[0]).toBeCloseTo(.25)
    const fromFloat = await encryptAudio(ieee, 'f32', settings)
    expect(await decryptAudio(fromFloat.wav, fromFloat.key)).toBe('f32')
  }, 30_000)
  it('parses 32-bit integer 96 kHz WAV and encrypts a 96 kHz carrier after resampling', async () => {
    const frames = 8
    const buffer = new ArrayBuffer(44 + frames * 4)
    const view = new DataView(buffer)
    const label = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
    label(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); label(8, 'WAVE')
    label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
    view.setUint16(22, 1, true); view.setUint32(24, 96_000, true); view.setUint32(28, 96_000 * 4, true)
    view.setUint16(32, 4, true); view.setUint16(34, 32, true); label(36, 'data')
    view.setUint32(40, frames * 4, true)
    view.setInt32(44, Math.round(.25 * 2147483647), true)
    const audio = readWav(buffer)
    expect(audio.sampleRate).toBe(96_000)
    expect(audio.samples[0]).toBeCloseTo(.25, 6)
    expect(resample(audio)).toHaveLength(4)

    const result = await encryptAudio(writeWav(new Float32Array(96_000 * 48), 96_000), '96k', settings)
    expect(readWav(result.wav).sampleRate).toBe(SAMPLE_RATE)
    expect(await decryptAudio(result.wav, result.key)).toBe('96k')
  }, 20_000)
  it('parses a WAV whose data chunk appears before fmt', () => {
    const samples = Float32Array.of(.5, -.25, .125)
    const dataSize = samples.length * 2
    const buffer = new ArrayBuffer(44 + dataSize)
    const view = new DataView(buffer)
    const label = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
    label(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); label(8, 'WAVE')
    label(12, 'data'); view.setUint32(16, dataSize, true)
    for (let i = 0; i < samples.length; i++) view.setInt16(20 + i * 2, Math.round(samples[i] * 32767), true)
    const fmt = 20 + dataSize
    label(fmt, 'fmt '); view.setUint32(fmt + 4, 16, true); view.setUint16(fmt + 8, 1, true)
    view.setUint16(fmt + 10, 1, true); view.setUint32(fmt + 12, SAMPLE_RATE, true)
    view.setUint32(fmt + 16, SAMPLE_RATE * 2, true); view.setUint16(fmt + 20, 2, true); view.setUint16(fmt + 22, 16, true)
    const parsed = readWav(buffer)
    expect(parsed.sampleRate).toBe(SAMPLE_RATE)
    expect(parsed.samples[0]).toBeCloseTo(.5, 4)
    expect(parsed.samples[2]).toBeCloseTo(.125, 4)
  })
  it('expands phrase notes into consecutive timed notes using tempo', () => {
    const notes = expandPhraseNotes(parseNotes(DEFAULT_NOTES), 120)
    expect(notes.map(n => n.startSeconds)).toEqual([0, .5, 1, 1.25])
    expect(notes.map(n => n.durationSeconds)).toEqual([.5, .5, .25, .25])
    const mixed = expandPhraseNotes([{ midi: 60, duration: 2, startSeconds: .1, durationSeconds: .2 }, { midi: 64, duration: 1 }], 60)
    expect(mixed[0].startSeconds).toBeCloseTo(.1)
    expect(mixed[0].durationSeconds).toBeCloseTo(.2)
    expect(mixed[1].startSeconds).toBeCloseTo(.3)
    expect(mixed[1].durationSeconds).toBeCloseTo(.5)
  })
})
