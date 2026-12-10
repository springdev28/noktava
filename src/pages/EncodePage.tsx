import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, CheckCheck, KeyRound, LockKeyhole, SlidersHorizontal } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { capacity, SAMPLE_RATE, type Encoded } from '../lib/audio'
import type { AudioStats } from '../lib/editor'
import { audioTask } from '../lib/worker-client'
import { Link } from '../lib/router'
import { useStudio, type Asset } from '../studio/StudioContext'
import { Timeline } from '../studio/Timeline'
import { EncodingSettings } from '../studio/EncodingSettings'
import { NoteEditor } from '../studio/NoteEditor'
import { AudioFilePicker } from '../studio/AudioFilePicker'
import { CopyButton, DownloadButton, StatusBanner, useBlobUrl } from '../studio/shared'

export function EncodePage() {
  const { t } = useI18n()
  const { asset, busy, load, settings, setSettings, message, setMessage, encoded, setEncoded, addLog, setDecoder } = useStudio()
  const [encoding, setEncoding] = useState(false)
  const [error, setError] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [comparisonOpen, setComparisonOpen] = useState(false)
  const requestVersion = useRef(0)
  useEffect(() => () => { requestVersion.current++ }, [])

  const signature = JSON.stringify(settings)
  const byteCount = new TextEncoder().encode(message).length
  let limit = 0
  let settingsError = ''
  try { limit = capacity(asset?.samples.length ?? 0, settings) }
  catch (e) { settingsError = (e as Error).message }

  const validOutput = encoded && encoded.sourceId === asset?.id && encoded.settingsSignature === signature ? encoded : null
  const sourceUrl = useBlobUrl(asset?.blob ?? null)
  useEffect(() => { setError('') }, [asset?.id, signature, message])

  const duration = asset ? asset.samples.length / SAMPLE_RATE : 0
  const selection = { start: Math.min(settings.startSeconds, duration), end: Math.min(settings.endSeconds ?? duration, duration) }
  const canEncode = !!asset && !encoding && !busy && !!message.trim() && byteCount <= limit && !settingsError

  async function encode(event: FormEvent) {
    event.preventDefault()
    if (!asset || !canEncode) return
    const request = ++requestVersion.current
    setEncoding(true)
    setError('')
    setEncoded(null)
    try {
      const result = await audioTask<Encoded & { samples: Float32Array; stats: AudioStats }>('encrypt', {
        buffer: await asset.blob.arrayBuffer(), message, settings,
      })
      if (request !== requestVersion.current) return
      const blob = new Blob([result.wav], { type: 'audio/wav' })
      const name = asset.name.replace(/\.(wav|mp3)$/i, '') + '-noktava.wav'
      const preview: Asset = { id: -Date.now(), name, samples: result.samples, blob, stats: result.stats, sourceRate: SAMPLE_RATE }
      setEncoded({ blob, key: result.key, bytes: result.bytes, name, sourceId: asset.id, settingsSignature: signature, preview })
      addLog(t('Mesaj şifrelendi ve WAV oluşturuldu.', 'Message encrypted and WAV created.'))
    } catch (e) {
      if (request === requestVersion.current) setError((e as Error).message)
    } finally {
      if (request === requestVersion.current) setEncoding(false)
    }
  }

  return <>
    <div className="studio-page-heading">
      <div><h1>{t('Mesaj şifrele')}</h1><p>{t('Bir ses dosyası seç ve içine gizlemek istediğin mesajı yaz.', 'Choose an audio file and write the message you want to hide in it.')}</p></div>
    </div>
    <StatusBanner />
    <form className="message-form" onSubmit={encode}>
      <fieldset disabled={encoding} className="message-fields">
        <section className="message-field" aria-labelledby="source-audio-heading">
          <h2 id="source-audio-heading">{t('Ses dosyası', 'Audio file')}</h2>
          <AudioFilePicker accept=".mp3,.wav,audio/mpeg,audio/wav" hint={t('MP3 veya WAV, en fazla 50 MB ve 10 dakika.', 'MP3 or WAV, up to 50 MB and 10 minutes.')}
            fileName={asset?.name} disabled={!!busy || encoding} onChoose={file => void load(file)} />
          {sourceUrl && <audio controls src={sourceUrl} preload="metadata" aria-label={t('Seçilen sesi dinle', 'Listen to the selected audio')} />}
          <div className="message-field-actions">
            <button type="button" className="studio-button subtle compact" disabled={!!busy} onClick={() => void load()}>
              {t('Örnek melodiyle dene', 'Try a sample melody')}
            </button>
          </div>
        </section>
        <section className="message-field">
          <h2><label htmlFor="encode-message">{t('Mesajın', 'Your message')}</label></h2>
          <textarea id="encode-message" value={message} maxLength={2000} placeholder={t('Mesajını yaz', 'Write your message')}
            aria-describedby={asset ? 'message-capacity' : undefined}
            onChange={e => { setMessage(e.target.value); setEncoded(null) }} />
          {asset && <small id="message-capacity">{byteCount} / {limit} {t('bayt', 'bytes')}</small>}
        </section>
      </fieldset>
      {settingsError && <div className="studio-error" role="alert">{t(settingsError)}</div>}
      {error && <div className="studio-error" role="alert">{t(error)}</div>}
      {asset && !settingsError && (limit === 0 || byteCount > limit) && <div className="capacity-explanation" role="status">
        {limit === 0
          ? t('Bu seste mesaj için yer yok. Daha uzun bir dosya ya da örnek melodiyi seç.', 'This audio has no room for a message. Choose a longer file or try the sample melody.')
          : t('Mesaj bu dosyaya sığmıyor. Mesajı kısalt veya daha uzun bir ses dosyası seç.', 'The message is too long for this file. Shorten it or choose a longer recording.')}
      </div>}
      <button className="studio-button primary message-submit" type="submit" disabled={!canEncode}>
        <LockKeyhole size={16} />{encoding ? t('Şifreleniyor…') : t('Şifrele', 'Encrypt')}
      </button>
    </form>
    {validOutput && <section className="studio-card encode-success message-output" aria-live="polite">
      <div className="success-heading"><CheckCheck size={23} /><div><h2>{t('WAV dosyan hazır.', 'Your WAV is ready.')}</h2></div></div>
      <div className="generated-key-heading"><label htmlFor="output-key"><KeyRound size={14} />{t('Gizli anahtar')}</label><CopyButton text={validOutput.key} /></div>
      <textarea id="output-key" className="key-output" readOnly value={validOutput.key} />
      <p className="studio-help">{t('WAV dosyasını indir. Gizli anahtarı ayrı bir kanaldan paylaş.', 'Download the WAV. Share the secret key through a separate channel.')}</p>
      <div className="success-actions">
        <DownloadButton blob={validOutput.blob} name={validOutput.name}>{t('Şifreli WAV indir')}</DownloadButton>
        <Link href="/decode" className="studio-button subtle" onClick={() => setDecoder({
          file: new File([validOutput.blob], validOutput.name, { type: 'audio/wav' }),
          key: validOutput.key, offset: 0, manual: false, info: null, plaintext: null,
        })}>
          {t('Çözücüde doğrula')}<ArrowRight size={14} />
        </Link>
      </div>
    </section>}
    <div className="message-tools">
      <details className="advanced-options" onToggle={event => setSettingsOpen(event.currentTarget.open)}>
        <summary><SlidersHorizontal size={16} />{t('Ses ve nota ayarları', 'Audio and note settings')}</summary>
        {settingsOpen && <fieldset className="message-advanced-content" disabled={encoding}>
          <NoteEditor disabled={encoding} />
          <EncodingSettings />
          {asset && <Timeline asset={asset} selection={selection}
            onSelection={range => setSettings(s => ({ ...s, startSeconds: range.start, endSeconds: range.end }))} disabled={encoding || !!busy} />}
        </fieldset>}
      </details>
      {validOutput && asset && <details className="advanced-options" onToggle={event => setComparisonOpen(event.currentTarget.open)}>
        <summary>{t('Özgün ve şifreli sesi karşılaştır', 'Compare original and encrypted audio')}</summary>
        {comparisonOpen && <Timeline asset={validOutput.preview} compare={asset.samples} selection={selection} />}
      </details>}
    </div>
  </>
}
