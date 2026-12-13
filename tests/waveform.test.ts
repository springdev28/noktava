import { describe, expect, it } from 'vitest'
import { buildWavePyramid, clampView, dragSelection, drawAmplitude, nudgeSelection, overviewGrabOffset, pointerTime, preciseTime, timeTicks, waveformPeaks, waveformPreview, waveRange, zoomView } from '../src/lib/waveform'
import { editSamples } from '../src/lib/editor'
import { MAX_CARRIER_BYTES, SAMPLE_RATE, writeWav } from '../src/lib/audio'

function label(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
}

function writePcmWav(channels: Float32Array[], options: { rate?: number; bits?: 8 | 16 | 24 | 32; kind?: 1 | 3; fmtExtra?: Uint8Array; extras?: { id: string; bytes: Uint8Array }[] } = {}) {
  const rate = options.rate ?? SAMPLE_RATE
  const bits = options.bits ?? 16
  const kind = options.kind ?? 1
  const extras = options.extras ?? []
  const fmtExtra = options.fmtExtra ?? new Uint8Array()
  const frames = channels[0].length
  const align = channels.length * (bits / 8)
  const dataSize = frames * align
  const extraSize = extras.reduce((sum, chunk) => sum + 8 + chunk.bytes.length + chunk.bytes.length % 2, 0)
  const buffer = new ArrayBuffer(44 + fmtExtra.length + extraSize + dataSize)
  const view = new DataView(buffer)
  label(view, 0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); label(view, 8, 'WAVE')
  label(view, 12, 'fmt '); view.setUint32(16, 16 + fmtExtra.length, true); view.setUint16(20, kind, true)
  view.setUint16(22, channels.length, true); view.setUint32(24, rate, true)
  view.setUint32(28, rate * align, true); view.setUint16(32, align, true); view.setUint16(34, bits, true)
  new Uint8Array(buffer, 36, fmtExtra.length).set(fmtExtra)
  let offset = 36 + fmtExtra.length
  for (const chunk of extras) {
    label(view, offset, chunk.id)
    view.setUint32(offset + 4, chunk.bytes.length, true)
    new Uint8Array(buffer, offset + 8, chunk.bytes.length).set(chunk.bytes)
    offset += 8 + chunk.bytes.length + chunk.bytes.length % 2
  }
  label(view, offset, 'data'); view.setUint32(offset + 4, dataSize, true)
  let cursor = offset + 8
  for (let i = 0; i < frames; i++) {
    for (const channel of channels) {
      const sample = channel[i]
      if (kind === 3) { view.setFloat32(cursor, sample, true); cursor += 4 }
      else if (bits === 16) { view.setInt16(cursor, Math.round(sample * 32767), true); cursor += 2 }
      else if (bits === 32) { view.setInt32(cursor, Math.round(sample * 2147483647), true); cursor += 4 }
      else {
        const integer = Math.max(-8388608, Math.min(8388607, Math.round(sample * 8388607)))
        view.setUint8(cursor, integer & 0xff)
        view.setUint8(cursor + 1, integer >> 8 & 0xff)
        view.setUint8(cursor + 2, integer >> 16 & 0xff)
        cursor += 3
      }
    }
  }
  return buffer
}

describe('waveform display and navigation', () => {
  it('retains signed peaks across the full preview, including the last sample', () => {
    const samples = Float32Array.of(.25, .5, -.75, .125, 1)
    const preview = waveformPeaks(samples, 2)
    expect(preview.min).toEqual(Float32Array.of(.25, -.75))
    expect(preview.max).toEqual(Float32Array.of(.5, 1))
    expect(waveformPeaks(Float32Array.of(-.5)).max).toEqual(Float32Array.of(-.5))
    expect(waveformPeaks(new Float32Array()).min).toHaveLength(0)
  })
  it('previews the uploaded WAV at its native rate, including stereo, 24-bit, float and extra chunks', () => {
    const native = writePcmWav([Float32Array.of(.25, -.5, 1, -.125, .75)], { rate: 44100, bits: 32, kind: 3 })
    const preview = waveformPreview(native)
    expect(preview.duration).toBe(5 / 44100)
    expect(preview.duration).not.toBe(5 / SAMPLE_RATE)
    expect(preview.min).toEqual(Float32Array.of(.25, -.5, 1, -.125, .75))
    expect(preview.max).toEqual(preview.min)

    const stereo = writePcmWav([Float32Array.of(1, -.5), Float32Array.of(-1, .25)])
    const mixed = waveformPreview(stereo)
    expect(mixed.min[0]).toBeCloseTo(0, 4)
    expect(mixed.max[1]).toBeCloseTo(-.125, 4)

    const pcm24 = writePcmWav([Float32Array.of(-.75, .5)], { bits: 24 })
    expect(waveformPreview(pcm24).min[0]).toBeCloseTo(-.75, 4)
    expect(waveformPreview(pcm24).max[1]).toBeCloseTo(.5, 4)

    const float32 = writePcmWav([Float32Array.of(.125, -.25)], { bits: 32, kind: 3 })
    expect(waveformPreview(float32).min).toEqual(Float32Array.of(.125, -.25))

    const listed = writePcmWav([Float32Array.of(.5, -.5)], {
      extras: [{ id: 'LIST', bytes: Uint8Array.from([73, 78, 70, 79, 1]) }],
    })
    expect(waveformPreview(listed).max[0]).toBeCloseTo(.5, 4)
    expect(waveformPreview(writeWav(Float32Array.of(0, 1, -1, 0))).duration).toBe(4 / SAMPLE_RATE)

    const pcm32 = writePcmWav([Float32Array.of(-.5, .25, -.125)], { bits: 32 })
    const integerPreview = waveformPreview(pcm32)
    expect(integerPreview.duration).toBe(3 / SAMPLE_RATE)
    expect(integerPreview.min[0]).toBeCloseTo(-.5, 4)
    expect(integerPreview.max[1]).toBeCloseTo(.25, 4)
    expect(integerPreview.min.buffer).not.toBe(integerPreview.max.buffer)

    const stereo32 = writePcmWav([Float32Array.of(1, -.5), Float32Array.of(-1, .25)], { bits: 32 })
    const mixed32 = waveformPreview(stereo32)
    expect(mixed32.min[0]).toBeCloseTo(0, 4)
    expect(mixed32.max[1]).toBeCloseTo(-.125, 4)

    const stereo24 = writePcmWav([Float32Array.of(1, -.5), Float32Array.of(-1, .25)], { bits: 24 })
    const mixed24 = waveformPreview(stereo24)
    expect(mixed24.min[0]).toBeCloseTo(0, 4)
    expect(mixed24.max[1]).toBeCloseTo(-.125, 4)

    const native8k = writePcmWav([Float32Array.of(.5, -.5, .25, -.25)], { rate: 8000, bits: 32 })
    expect(waveformPreview(native8k).duration).toBe(4 / 8000)
    expect(waveformPreview(native8k).duration).not.toBe(4 / SAMPLE_RATE)

    const extensible = writePcmWav([Float32Array.of(.75, -.25)], {
      bits: 24,
      fmtExtra: Uint8Array.from([22, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113]),
    })
    expect(waveformPreview(extensible).max[0]).toBeCloseTo(.75, 4)
  })
  it('rejects truncated, compressed and empty files before any preview is built', () => {
    expect(() => waveformPreview(new ArrayBuffer(12))).toThrow('WAV')
    expect(() => waveformPreview(writeWav(new Float32Array(8)).slice(0, 50))).toThrow('eksik')
    const compressed = writePcmWav([Float32Array.of(.1, .2)])
    new DataView(compressed).setUint16(20, 2, true)
    expect(() => waveformPreview(compressed)).toThrow('Sıkıştırılmış')
    const empty = writePcmWav([new Float32Array(0)])
    expect(() => waveformPreview(empty)).toThrow('ses verisi')
  })
  it('rejects 8-bit, illegal rates, overlong, misaligned, non-finite and oversized files before any preview is built', () => {
    const pcm8 = writePcmWav([Float32Array.of(.1, .2)])
    const eight = new DataView(pcm8)
    eight.setUint16(34, 8, true)
    eight.setUint16(32, 1, true)
    eight.setUint32(28, SAMPLE_RATE, true)
    expect(() => waveformPreview(pcm8)).toThrow('16/24/32')

    const slow = writePcmWav([Float32Array.of(.1, .2)], { rate: 7999 })
    expect(() => waveformPreview(slow)).toThrow('16/24/32')
    const fast = writePcmWav([Float32Array.of(.1, .2)], { rate: 192001 })
    expect(() => waveformPreview(fast)).toThrow('16/24/32')

    const overlong = writePcmWav([new Float32Array(8000 * 600 + 1)], { rate: 8000 })
    expect(() => waveformPreview(overlong)).toThrow('10 dakika')

    const misaligned = writePcmWav([Float32Array.of(.1, .2)])
    new DataView(misaligned).setUint16(32, 1, true)
    expect(() => waveformPreview(misaligned)).toThrow('16/24/32')

    const nan = writePcmWav([Float32Array.of(.25)], { bits: 32, kind: 3 })
    new DataView(nan).setFloat32(44, Number.NaN, true)
    expect(() => waveformPreview(nan)).toThrow('geçersiz örnekler')
    const inf = writePcmWav([Float32Array.of(.25)], { bits: 32, kind: 3 })
    new DataView(inf).setFloat32(44, Number.POSITIVE_INFINITY, true)
    expect(() => waveformPreview(inf)).toThrow('geçersiz örnekler')

    expect(() => waveformPreview(new ArrayBuffer(MAX_CARRIER_BYTES + 1))).toThrow('60 MB')
  })
  it('formats the receiver duration in hundredths and rolls over a minute', () => {
    expect(preciseTime(1.5, 2)).toBe('00:01.50')
    expect(preciseTime(59.996, 2)).toBe('01:00.00')
    expect(preciseTime(0, 2)).toBe('00:00.00')
  })
  it('retains true positive and negative extrema and RMS across cache boundaries', () => {
    const samples = Float32Array.from({ length: 5000 }, (_, i) => .3 + .5 * Math.sin(i / 17))
    samples[1024] = 1; samples[2177] = -1
    const pyramid = buildWavePyramid(samples)
    for (const [start, end] of [[0, 5000], [1, 127], [63, 128], [61, 4555], [1024, 1025], [4990, 5000]]) {
      const values = samples.slice(start, end), result = waveRange(pyramid, start, end)
      expect(result.min).toBe(Math.min(...values)); expect(result.max).toBe(Math.max(...values))
      expect(result.rms).toBeCloseTo(Math.sqrt(values.reduce((sum, n) => sum + n * n, 0) / values.length), 7)
    }
    const dc = waveRange(buildWavePyramid(new Float32Array(200).fill(.5)), 10, 190)
    expect(dc).toEqual({ min: .5, max: .5, rms: .5 })
  })
  it('keeps the anchor under the same screen position when zooming', () => {
    const result = zoomView(20, 10, 1, 23, 90)
    expect(result.start).toBeCloseTo(22.7)
    expect((23 - result.start) / result.span).toBeCloseTo(.3)
    expect(zoomView(0, 90, .002, 0, 90).span).toBe(.002)
  })
  it('bounds viewport navigation and supports sub-millisecond audio', () => {
    expect(clampView(89, 10, 90)).toEqual({ start: 80, span: 10 })
    expect(clampView(-1, 100, 90)).toEqual({ start: 0, span: 90 })
    expect(clampView(1, 0, 1 / SAMPLE_RATE)).toEqual({ start: 0, span: 1 / SAMPLE_RATE })
  })
  it('uses meaningful ticks and retains precision at sample scale', () => {
    const normal = timeTicks(0, 10, 1000)
    expect(normal.step).toBe(1)
    const detail = timeTicks(1.002, .002, 800)
    expect(detail.step).toBeLessThan(.001)
    expect(detail.ticks.every(n => n >= 1.002 - 1e-7 && n <= 1.004 + 1e-7)).toBe(true)
    expect(preciseTime(60.12345, 5)).toBe('01:00.12345')
  })
  it('maps pointer position to a sample-quantized time and keeps selection edges at least one sample', () => {
    expect(pointerTime(1, 1, .5)).toBe(Math.round(1.5 * SAMPLE_RATE) / SAMPLE_RATE)
    expect(pointerTime(0, 1, -1)).toBe(0)
    expect(pointerTime(0, 1, 2)).toBe(1)
    expect(dragSelection('select', .4, .1, { start: 0, end: 1 })).toEqual({ start: .1, end: .4 })
    expect(dragSelection('start', .9, 0, { start: .2, end: .5 })).toEqual({ start: .5 - 1 / SAMPLE_RATE, end: .5 })
    expect(dragSelection('end', .1, 0, { start: .2, end: .5 })).toEqual({ start: .2, end: .2 + 1 / SAMPLE_RATE })
    expect(nudgeSelection('start', { start: .2, end: .5 }, -1 / SAMPLE_RATE, 2).start).toBe(.2 - 1 / SAMPLE_RATE)
    expect(nudgeSelection('start', { start: .2, end: .5 }, -10, 2).start).toBe(0)
    expect(nudgeSelection('end', { start: .2, end: .5 }, 10, .6).end).toBe(.6)
    expect(nudgeSelection('end', { start: .2, end: .5 }, -.4, 2).end).toBe(.2 + 1 / SAMPLE_RATE)
  })
  it('grabs the overview window from inside it and centers a click outside it', () => {
    expect(overviewGrabOffset(12, 10, 20, 10)).toBe(2)
    expect(overviewGrabOffset(2, 10, 20, 10)).toBe(5)
    expect(overviewGrabOffset(25, 10, 20, 10)).toBe(5)
  })
  it('converts pointer Y to amplitude with vertical zoom and without flipping polarity', () => {
    expect(drawAmplitude(50, 0, 100, 50, 1)).toBe(1)
    expect(drawAmplitude(150, 0, 100, 50, 1)).toBe(-1)
    expect(drawAmplitude(75, 0, 100, 50, 2)).toBe(.25)
  })
})
describe('direct sample drawing', () => {
  it('changes only the drawn samples and keeps the source intact for undo', () => {
    const input = Float32Array.of(.1, .2, .3, .4, .5)
    const result = editSamples(input, { kind: 'draw', start: 1 / SAMPLE_RATE, end: 3 / SAMPLE_RATE, drawnSamples: Float32Array.of(-.8, .9) })
    expect(result).toEqual(Float32Array.of(.1, -.8, .9, .4, .5))
    expect(input).toEqual(Float32Array.of(.1, .2, .3, .4, .5))
  })
  it('rejects non-finite, clipped or mismatched sample edits', () => {
    const input = new Float32Array(20)
    for (const values of [Float32Array.of(NaN), Float32Array.of(1.01), new Float32Array(2)]) {
      expect(() => editSamples(input, { kind: 'draw', start: 0, end: 1 / SAMPLE_RATE, drawnSamples: values })).toThrow()
    }
  })
})
