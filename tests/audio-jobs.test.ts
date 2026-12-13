import { describe, expect, it } from 'vitest'
import { DEFAULT_NOTES, SAMPLE_RATE, encryptAudio, parseNotes, writeWav } from '../src/lib/audio'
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
  })
  it('decrypts to plaintext only and never copies authenticated control details onto the reply', async () => {
    const source = writeWav(new Float32Array(SAMPLE_RATE * 48))
    const encoded = await encryptAudio(source, 'Gizli', settings)
    const reply = await runAudioJob({ operation: 'decrypt', buffer: encoded.wav, key: encoded.key })
    expect(reply).toEqual({ plaintext: 'Gizli' })
    expect(Object.keys(reply as object)).toEqual(['plaintext'])
  })
  it('rejects unknown jobs, empty messages, and native-rate files on decrypt', async () => {
    await expect(runAudioJob({ operation: 'nope' })).rejects.toThrow('Bilinmeyen işlem')
    await expect(runAudioJob({ operation: 'encrypt', buffer: writeWav(new Float32Array(SAMPLE_RATE * 48)), message: '', settings })).rejects.toThrow('mesajı yaz')
    await expect(runAudioJob({ operation: 'decrypt', buffer: writeWav(new Float32Array(44100), 44100), key: 'ab'.repeat(32) })).rejects.toThrow('48 kHz')
  })
})
