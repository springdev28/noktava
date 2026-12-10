import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { preciseTime, type WaveformPreview } from '../lib/waveform'
import { audioTask } from '../lib/worker-client'

const width = 720
const height = 144

function WaveformGraph({ preview, label }: { preview: WaveformPreview; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, width, height)
    const middle = height / 2
    const amplitude = middle - 2
    ctx.strokeStyle = '#819c8b55'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const y of [2, middle, height - 2]) {
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
    }
    ctx.stroke()

    ctx.strokeStyle = '#78d9b5'
    ctx.lineWidth = Math.max(1, width / preview.min.length)
    ctx.beginPath()
    for (let i = 0; i < preview.min.length; i++) {
      const x = (i + .5) * width / preview.min.length
      const top = middle - preview.max[i] * amplitude
      const bottom = middle - preview.min[i] * amplitude
      ctx.moveTo(x, top)
      ctx.lineTo(x, Math.max(top + 1, bottom))
    }
    ctx.stroke()
  }, [preview])

  return <canvas ref={canvas} width={width} height={height} role="img" aria-label={label} />
}

type Result = { file: File; preview: WaveformPreview | null }

export function WavWaveform({ file }: { file: File }) {
  const { t } = useI18n()
  const [result, setResult] = useState<Result | null>(null)
  const current = result?.file === file ? result : null

  useEffect(() => {
    let active = true
    async function prepare() {
      try {
        const buffer = await file.arrayBuffer()
        if (!active) return
        const preview = await audioTask<WaveformPreview>('waveform', { buffer })
        if (active) setResult({ file, preview })
      } catch {
        if (active) setResult({ file, preview: null })
      }
    }
    void prepare()
    return () => { active = false }
  }, [file])

  if (!current) return <p role="status">{t('Ses dalgası hazırlanıyor…', 'Preparing the waveform…')}</p>
  if (!current.preview) return <p role="status">{t('Dalga grafiği açılamadı. Göndericiden gelen özgün WAV dosyasını seç.', 'The waveform could not be loaded. Choose the original WAV from the sender.')}</p>

  const duration = preciseTime(current.preview.duration, 2)
  return <figure className="wav-waveform">
    <figcaption>{t('Yüklenen dosyanın ses dalgası', 'Waveform of the uploaded file')}</figcaption>
    <div className="wav-waveform-chart">
      <span className="wav-waveform-amplitude" aria-hidden="true"><span>+1</span><span>0</span><span>−1</span></span>
      <WaveformGraph preview={current.preview}
        label={t(`Ses dalgası. Dikey eksen genlik, yatay eksen zaman. Toplam süre ${duration}.`, `Audio waveform. Vertical axis: amplitude. Horizontal axis: time. Total duration ${duration}.`)} />
      <span className="wav-waveform-time" aria-hidden="true"><span>00:00</span><span>{duration}</span></span>
    </div>
  </figure>
}
