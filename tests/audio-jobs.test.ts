import { describe, expect, it } from 'vitest'
import { DEFAULT_NOTES, SAMPLE_RATE, decryptAudio, encryptAudio, parseNotes, readWav, writeWav } from '../src/lib/audio'
import { audioStats } from '../src/lib/editor'
import { runAudioJob } from '../src/lib/audio-jobs'

const settings = { notes: parseNotes(DEFAULT_NOTES), bpm: 120, startSeconds: 0 }

describe('audio worker jobs', () => {
  it('previews a native-rate WAV without resampling, then loads the same file at 48 kHz for editing', async () => {
    const native = writeWav(Float32Array.of(.5, -.25, .125, -.5), 44100)
    const preview = await runAudioJob({ operation: 'waveform', buffer: native }) as { duration: number; min: Float32Array; max: Float32Array }
    expect(preview.duration).toBe(4 / 44100)
    expect(preview.min.buffer).not.toBe(preview.max.buffer)

    const loaded = await runAudioJob({ operation: 'load', buffer: native }) as { samples: Float32Array; sourceRate: number }
    expect(loaded.sourceRate).toBe(44100)
    expect(loaded.samples.length).toBe(Math.floor(4 * SAMPLE_RATE / 44100))

    const inspection = await runAudioJob({ operation: 'inspect', buffer: native }) as { duration: number; sampleCount: number }
    expect(inspection.duration).toBe(4 / 44100)
    expect(inspection.sampleCount).toBe(Math.floor(4 * SAMPLE_RATE / 44100))
  })
  it('loads 24-bit 44.1 kHz WAV at native duration then resamples to 48 kHz for editing', async () => {
    const frames = 441
    const buffer = new ArrayBuffer(44 + frames * 3)
    const view = new DataView(buffer)
    const label = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
    label(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); label(8, 'WAVE')
    label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
    view.setUint16(22, 1, true); view.setUint32(24, 44100, true); view.setUint32(28, 44100 * 3, true)
    view.setUint16(32, 3, true); view.setUint16(34, 24, true); label(36, 'data')
    view.setUint32(40, frames * 3, true)
    const integer = Math.round(.5 * 8388607)
    for (let i = 0; i < frames; i++) {
      view.setUint8(44 + i * 3, integer & 0xff)
      view.setUint8(45 + i * 3, integer >> 8 & 0xff)
      view.setUint8(46 + i * 3, integer >> 16 & 0xff)
    }
    const preview = await runAudioJob({ operation: 'waveform', buffer }) as { duration: number }
    expect(preview.duration).toBe(frames / 44100)
    const loaded = await runAudioJob({ operation: 'load', buffer }) as { samples: Float32Array; sourceRate: number }
    expect(loaded.sourceRate).toBe(44100)
    expect(loaded.samples.length).toBe(Math.floor(frames * SAMPLE_RATE / 44100))
    expect(loaded.samples[0]).toBeCloseTo(.5, 4)
  })
  it('decrypts to plaintext only and never copies authenticated control details onto the reply', async () => {
    const source = writeWav(new Float32Array(SAMPLE_RATE * 48))
    const encoded = await encryptAudio(source, 'Gizli', settings)
    const reply = await runAudioJob({ operation: 'decrypt', buffer: encoded.wav, key: encoded.key })
    expect(reply).toEqual({ plaintext: 'Gizli' })
    expect(Object.keys(reply as object)).toEqual(['plaintext'])
  })
  it('forwards a header offset on decrypt so a prefixed carrier still opens', async () => {
    const source = writeWav(new Float32Array(SAMPLE_RATE * 48))
    const encoded = await encryptAudio(source, 'Hizalı', settings)
    const shift = 2048
    const prefixed = new Float32Array(readWav(encoded.wav).samples.length + shift)
    prefixed.set(readWav(encoded.wav).samples, shift)
    const wav = writeWav(prefixed)
    await expect(runAudioJob({ operation: 'decrypt', buffer: wav, key: encoded.key })).rejects.toThrow()
    const reply = await runAudioJob({ operation: 'decrypt', buffer: wav, key: encoded.key, options: { headerOffsetSamples: shift } })
    expect(reply).toEqual({ plaintext: 'Hizalı' })
    expect(Object.keys(reply as object)).toEqual(['plaintext'])
  })
  it('returns encrypt samples that match the WAV and include peak stats for the comparison view', async () => {
    const source = writeWav(new Float32Array(SAMPLE_RATE * 48))
    const result = await runAudioJob({ operation: 'encrypt', buffer: source, message: 'Hi', settings }) as {
      wav: ArrayBuffer; key: string; bytes: number; samples: Float32Array; stats: { peak: number }
    }
    expect(result.bytes).toBe(2)
    expect(await decryptAudio(result.wav, result.key)).toBe('Hi')
    const wavSamples = readWav(result.wav).samples
    expect(result.samples.length).toBe(wavSamples.length)
    expect(result.samples.subarray(0, 8)).toEqual(wavSamples.subarray(0, 8))
    expect(result.stats.peak).toBe(audioStats(result.samples).peak)
  }, 20_000)
  it('edits through packAudio and keeps a 90-second editor demo at 48 kHz', async () => {
    const edited = await runAudioJob({
      operation: 'edit',
      samples: Float32Array.of(.1, .2, .3, .4),
      command: { kind: 'silence', start: 1 / SAMPLE_RATE, end: 3 / SAMPLE_RATE },
    }) as { samples: Float32Array; sourceRate: number }
    expect(edited.samples).toEqual(Float32Array.of(.1, 0, 0, .4))
    expect(edited.sourceRate).toBe(SAMPLE_RATE)

    const demo = await runAudioJob({ operation: 'editor-demo' }) as { samples: Float32Array; sourceRate: number }
    expect(demo.samples.length).toBe(SAMPLE_RATE * 90)
    expect(demo.sourceRate).toBe(SAMPLE_RATE)
  })
  it('rejects unknown jobs, empty messages, and native-rate files on decrypt', async () => {
    await expect(runAudioJob({ operation: 'nope' })).rejects.toThrow('Bilinmeyen işlem')
    await expect(runAudioJob({ operation: 'encrypt', buffer: writeWav(new Float32Array(SAMPLE_RATE * 48)), message: '', settings })).rejects.toThrow('mesajı yaz')
    await expect(runAudioJob({ operation: 'decrypt', buffer: writeWav(new Float32Array(44100), 44100), key: 'ab'.repeat(32) })).rejects.toThrow('48 kHz')
  })
  it('builds the encode-page sample WAV at native 48 kHz with a finite inspection', async () => {
    const result = await runAudioJob({ operation: 'demo' }) as { wav: ArrayBuffer; inspection: { duration: number; sampleCount: number; waveform: number[] } }
    expect(readWav(result.wav).sampleRate).toBe(SAMPLE_RATE)
    expect(result.inspection.duration).toBe(90)
    expect(result.inspection.sampleCount).toBe(SAMPLE_RATE * 90)
    expect(result.inspection.waveform).toHaveLength(80)
    expect(result.inspection.waveform.every(n => Number.isFinite(n) && n >= 0 && n <= 1)).toBe(true)
  })
  it('returns a transferable spectrogram for the comparison view', async () => {
    const samples = Float32Array.from({ length: 2048 }, (_, i) => Math.sin(2 * Math.PI * 20 * i / 1024))
    const result = await runAudioJob({
      operation: 'spectrum',
      samples,
      start: 0,
      end: 2048 / SAMPLE_RATE,
      maxHz: 12_000,
    }) as { values: Float32Array; columns: number; bins: number; maxHz: number }
    expect(result.columns).toBe(320)
    expect(result.bins).toBe(128)
    expect(result.maxHz).toBe(12_000)
    expect(result.values).toHaveLength(320 * 128)
    expect(result.values.every(n => Number.isFinite(n))).toBe(true)
  })
})
