import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_FILE_BYTES, SAMPLE_RATE } from '../src/lib/audio'
import { encodedWavName, importMp3, studioAudioKind } from '../src/lib/import-audio'

type Decoded = { channels: Float32Array[]; sampleRate?: number; duration?: number }

function installDecoder(next: Decoded | Error) {
  class FakeBuffer {
    constructor(private readonly audio: Decoded, readonly sampleRate: number) {}
    get numberOfChannels() { return this.audio.channels.length }
    get length() { return this.audio.channels[0]?.length ?? 0 }
    get duration() { return this.audio.duration ?? this.length / this.sampleRate }
    getChannelData(channel: number) { return this.audio.channels[channel] }
  }
  class FakeContext {
    constructor(_channels: number, _length: number, readonly sampleRate: number) {}
    decodeAudioData() {
      if (next instanceof Error) return Promise.reject(next)
      return Promise.resolve(new FakeBuffer(next, next.sampleRate ?? this.sampleRate))
    }
  }
  vi.stubGlobal('OfflineAudioContext', FakeContext)
}

function mp3(bytes = 8) {
  return new File([new Uint8Array(bytes)], 'clip.mp3', { type: 'audio/mpeg' })
}

afterEach(() => { vi.unstubAllGlobals() })

describe('local MP3 import', () => {
  it('downmixes stereo, attenuates overshoot without clipping, and keeps in-range samples', async () => {
    installDecoder({ channels: [Float32Array.of(1.5, -3, .5), Float32Array.of(.5, -1, -.5)] })
    const mixed = await importMp3(mp3())
    // Downmix first ((1.5+.5)/2=1, (-3-1)/2=-2, 0), then scale the whole clip by 1/2.
    // Clipping the overshoot instead would leave [1, -1, 0].
    expect(Array.from(mixed.samples)).toEqual([.5, -1, 0])
    expect(mixed.stats.peak).toBe(1)
    expect(mixed.sourceRate).toBe(SAMPLE_RATE)

    installDecoder({ channels: [Float32Array.of(.25, -.5)] })
    const quiet = await importMp3(mp3())
    expect(quiet.samples).toEqual(Float32Array.of(.25, -.5))
  })
  it('rejects oversized, unreadable, empty, multichannel, overlong and non-finite files', async () => {
    const huge = new File([new Uint8Array(1)], 'huge.mp3', { type: 'audio/mpeg' })
    Object.defineProperty(huge, 'size', { value: MAX_FILE_BYTES + 1 })
    await expect(importMp3(huge)).rejects.toThrow('50 MB')

    installDecoder(new Error('decode failed'))
    await expect(importMp3(mp3())).rejects.toThrow('MP3')

    installDecoder({ channels: [new Float32Array(0)] })
    await expect(importMp3(mp3())).rejects.toThrow('Mono veya stereo')

    installDecoder({ channels: [Float32Array.of(.1), Float32Array.of(.2), Float32Array.of(.3)] })
    await expect(importMp3(mp3())).rejects.toThrow('Mono veya stereo')

    installDecoder({ channels: [Float32Array.of(.1)], duration: 600.01 })
    await expect(importMp3(mp3())).rejects.toThrow('10 dakika')

    installDecoder({ channels: [Float32Array.of(.1, Number.NaN)] })
    await expect(importMp3(mp3())).rejects.toThrow('geçersiz örnekler')

    installDecoder({ channels: [Float32Array.of(.1, Number.POSITIVE_INFINITY)] })
    await expect(importMp3(mp3())).rejects.toThrow('geçersiz örnekler')

    installDecoder({ channels: [Float32Array.of(.1)], duration: 600 })
    await expect(importMp3(mp3())).resolves.toMatchObject({ sourceRate: SAMPLE_RATE })

    installDecoder({ channels: [Float32Array.of(.25)], sampleRate: 44100 })
    expect((await importMp3(mp3())).sourceRate).toBe(SAMPLE_RATE)
  })
  it('routes studio uploads by file extension and rejects other types before decode', () => {
    expect(studioAudioKind('Clip.MP3')).toBe('mp3')
    expect(studioAudioKind('take.WAV')).toBe('wav')
    expect(studioAudioKind('mixed.wav.mp3')).toBe('mp3')
    expect(() => studioAudioKind('clip.aiff')).toThrow('MP3 veya WAV')
    expect(() => studioAudioKind('clip.mp3.bak')).toThrow('MP3 veya WAV')
  })
  it('names the encrypted WAV from MP3 or mixed-case sources', () => {
    expect(encodedWavName('Clip.MP3')).toBe('Clip-noktava.wav')
    expect(encodedWavName('take.WAV')).toBe('take-noktava.wav')
    expect(encodedWavName('mixed.wav.mp3')).toBe('mixed.wav-noktava.wav')
    expect(encodedWavName('song')).toBe('song-noktava.wav')
  })
})
