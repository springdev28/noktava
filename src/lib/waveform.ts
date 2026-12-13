import { readWav, SAMPLE_RATE } from './audio'

export type WaveLevel = { stride: number; min: Float32Array; max: Float32Array; energy: Float64Array; count: Uint32Array }
export type WavePyramid = { samples: Float32Array; levels: WaveLevel[] }
/** Cache real peaks and power at multiple resolutions. No decorative bars. */
export function buildWavePyramid(samples: Float32Array): WavePyramid {
  const stride = 64, size = Math.ceil(samples.length / stride)
  const first: WaveLevel = { stride, min: new Float32Array(size), max: new Float32Array(size), energy: new Float64Array(size), count: new Uint32Array(size) }
  for (let bucket = 0; bucket < size; bucket++) {
    let min = Infinity, max = -Infinity, energy = 0
    const start = bucket * stride, end = Math.min(samples.length, start + stride)
    for (let i = start; i < end; i++) { min = Math.min(min, samples[i]); max = Math.max(max, samples[i]); energy += samples[i] ** 2 }
    first.min[bucket] = min; first.max[bucket] = max; first.energy[bucket] = energy; first.count[bucket] = end - start
  }
  const levels = [first]
  while (levels[levels.length - 1].min.length > 1) {
    const previous = levels[levels.length - 1], length = Math.ceil(previous.min.length / 2)
    const next: WaveLevel = { stride: previous.stride * 2, min: new Float32Array(length), max: new Float32Array(length), energy: new Float64Array(length), count: new Uint32Array(length) }
    for (let i = 0; i < length; i++) {
      const a = i * 2, b = a + 1, hasB = b < previous.min.length
      next.min[i] = hasB ? Math.min(previous.min[a], previous.min[b]) : previous.min[a]
      next.max[i] = hasB ? Math.max(previous.max[a], previous.max[b]) : previous.max[a]
      next.energy[i] = previous.energy[a] + (hasB ? previous.energy[b] : 0)
      next.count[i] = previous.count[a] + (hasB ? previous.count[b] : 0)
    }
    levels.push(next)
  }
  return { samples, levels }
}

/** Exact extrema and RMS for a half-open sample range, using cached full buckets. */
export function waveRange(pyramid: WavePyramid, from: number, to: number) {
  const start = Math.max(0, Math.floor(from)), end = Math.min(pyramid.samples.length, Math.max(start + 1, Math.ceil(to)))
  let min = Infinity, max = -Infinity, energy = 0, at = start
  while (at < end) {
    let level = Math.min(pyramid.levels.length - 1, Math.floor(Math.log2(Math.max(1, (end - at) / 64))))
    while (level >= 0 && (at % pyramid.levels[level].stride || at + pyramid.levels[level].stride > end)) level--
    if (level < 0) {
      const value = pyramid.samples[at++]; min = Math.min(min, value); max = Math.max(max, value); energy += value * value
    } else {
      const data = pyramid.levels[level], index = at / data.stride
      min = Math.min(min, data.min[index]); max = Math.max(max, data.max[index]); energy += data.energy[index]; at += data.stride
    }
  }
  return end > start ? { min, max, rms: Math.sqrt(energy / (end - start)) } : { min: 0, max: 0, rms: 0 }
}

export function clampView(start: number, span: number, duration: number, minSpan = 32 / SAMPLE_RATE) {
  const length = Math.min(duration, Math.max(Math.min(minSpan, duration), span))
  return { start: Math.max(0, Math.min(duration - length, start)), span: length }
}

/** Sample-quantized time under a 0–1 pointer position in the visible window. */
export function pointerTime(viewStart: number, span: number, fraction: number) {
  return Math.round((viewStart + Math.max(0, Math.min(1, fraction)) * span) * SAMPLE_RATE) / SAMPLE_RATE
}

export function dragSelection(kind: 'select' | 'start' | 'end', at: number, origin: number, anchor: { start: number; end: number }) {
  if (kind === 'start') return { start: Math.min(at, anchor.end - 1 / SAMPLE_RATE), end: anchor.end }
  if (kind === 'end') return { start: anchor.start, end: Math.max(at, anchor.start + 1 / SAMPLE_RATE) }
  return { start: Math.min(at, origin), end: Math.max(at, origin) }
}

export function nudgeSelection(edge: 'start' | 'end', selection: { start: number; end: number }, delta: number, duration: number) {
  return edge === 'start'
    ? { ...selection, start: Math.max(0, Math.min(selection.end - 1 / SAMPLE_RATE, selection.start + delta)) }
    : { ...selection, end: Math.min(duration, Math.max(selection.start + 1 / SAMPLE_RATE, selection.end + delta)) }
}

/** Grab the visible window from the pointer, or its center when clicking outside it. */
export function overviewGrabOffset(at: number, viewStart: number, viewEnd: number, span: number) {
  return at >= viewStart && at <= viewEnd ? at - viewStart : span / 2
}

/** Pointer Y → amplitude, with vertical zoom applied. paintDrawStroke clamps the result. */
export function drawAmplitude(clientY: number, top: number, middle: number, half: number, verticalZoom: number) {
  return (middle - (clientY - top)) / half / verticalZoom
}
/** Keep the time beneath the mouse/cursor fixed while changing the visible span. */
export function zoomView(start: number, span: number, nextSpan: number, anchor: number, duration: number, minSpan = 32 / SAMPLE_RATE) {
  const fraction = Math.max(0, Math.min(1, (anchor - start) / span))
  const view = clampView(0, nextSpan, duration, minSpan)
  return clampView(anchor - fraction * view.span, view.span, duration, minSpan)
}
export function timeTicks(start: number, span: number, width: number) {
  const desired = span / Math.max(1, Math.floor(width / 92))
  const power = 10 ** Math.floor(Math.log10(Math.max(desired, 1e-7)))
  const step = [1, 2, 5, 10].map(n => n * power).find(n => n >= desired) ?? 10 * power
  const ticks: number[] = []
  for (let n = Math.ceil((start - step * 1e-6) / step); n * step <= start + span + step * 1e-6; n++) ticks.push(n * step)
  return { ticks, step }
}
export function preciseTime(seconds: number, digits = 3) {
  const scale = 10 ** digits, units = Math.round(Math.max(0, seconds) * scale)
  return `${Math.floor(units / (60 * scale)).toString().padStart(2, '0')}:${((units % (60 * scale)) / scale).toFixed(digits).padStart(digits ? 3 + digits : 2, '0')}`
}

/** Signed extrema in consecutive time buckets for a full-recording preview. */
export function waveformPeaks(samples: Float32Array, maxBuckets = 720) {
  const count = Math.min(maxBuckets, samples.length)
  const min = new Float32Array(count)
  const max = new Float32Array(count)
  for (let bucket = 0; bucket < count; bucket++) {
    const start = Math.floor(bucket * samples.length / count)
    const end = Math.floor((bucket + 1) * samples.length / count)
    let low = samples[start]
    let high = low
    for (let i = start + 1; i < end; i++) {
      low = Math.min(low, samples[i])
      high = Math.max(high, samples[i])
    }
    min[bucket] = low
    max[bucket] = high
  }
  return { min, max }
}

export type WaveformPreview = ReturnType<typeof waveformPeaks> & { duration: number }

/** Receiver preview of the uploaded file as stored, without 48 kHz resampling. */
export function waveformPreview(buffer: ArrayBuffer): WaveformPreview {
  const audio = readWav(buffer)
  const { min, max } = waveformPeaks(audio.samples)
  return { min, max, duration: audio.samples.length / audio.sampleRate }
}
