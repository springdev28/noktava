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
})
