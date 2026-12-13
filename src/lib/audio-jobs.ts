import { encryptAudio, decodeCarrier, decryptReply, inspectWav, makeDemo, readWav, type DecodeOptions, type Settings } from './audio'
import { waveformPreview } from './waveform'
import { audioStats, editSamples, loadEditorAudio, packAudio, spectrogram, type EditCommand } from './editor'

export type AudioJobRequest = {
  operation: string
  buffer?: ArrayBuffer
  message?: string
  settings?: Settings
  key?: string
  samples?: Float32Array
  command?: EditCommand
  start?: number
  end?: number
  maxHz?: number
  options?: DecodeOptions
}

/** Same operations the audio worker runs, without Worker/DOM. */
export async function runAudioJob(request: AudioJobRequest) {
  const { operation, buffer, message, settings, key } = request
  if (operation === 'inspect') return inspectWav(buffer!)
  if (operation === 'waveform') return waveformPreview(buffer!)
  if (operation === 'load' || operation === 'editor-demo' || operation === 'edit') {
    return operation === 'edit'
      ? packAudio(editSamples(request.samples!, request.command!))
      : loadEditorAudio(operation === 'editor-demo' ? makeDemo(90, true) : buffer!)
  }
  if (operation === 'spectrum') return spectrogram(request.samples!, request.start!, request.end!, request.maxHz)
  if (operation === 'demo') {
    const wav = makeDemo()
    return { wav, inspection: inspectWav(wav) }
  }
  if (operation === 'encrypt') {
    const result = await encryptAudio(buffer!, message!, settings!)
    const samples = readWav(result.wav).samples
    return { ...result, samples, stats: audioStats(samples) }
  }
  if (operation === 'decrypt') return decryptReply(await decodeCarrier(buffer!, key!, request.options))
  throw new Error('Bilinmeyen işlem.')
}
