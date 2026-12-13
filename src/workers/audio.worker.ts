/// <reference lib="webworker" />
import { runAudioJob, type AudioJobRequest } from '../lib/audio-jobs'

type Request = AudioJobRequest & { id: number }

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, operation, ...rest } = event.data
  try {
    const result = await runAudioJob({ operation, ...rest })
    if (operation === 'waveform') {
      const preview = result as { min: Float32Array; max: Float32Array }
      self.postMessage({ id, result }, [preview.min.buffer, preview.max.buffer])
    } else if (operation === 'load' || operation === 'editor-demo' || operation === 'edit') {
      const audio = result as { samples: Float32Array; wav: ArrayBuffer }
      self.postMessage({ id, result }, [audio.samples.buffer, audio.wav])
    } else if (operation === 'spectrum') {
      self.postMessage({ id, result }, [(result as { values: Float32Array }).values.buffer])
    } else if (operation === 'demo') {
      self.postMessage({ id, result }, [(result as { wav: ArrayBuffer }).wav])
    } else if (operation === 'encrypt') {
      const encoded = result as { wav: ArrayBuffer; samples: Float32Array }
      self.postMessage({ id, result }, [encoded.wav, encoded.samples.buffer])
    } else self.postMessage({ id, result })
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : 'İşlem tamamlanamadı. Lütfen yeniden dene.' })
  }
}
