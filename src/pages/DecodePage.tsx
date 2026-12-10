import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CheckCheck, SlidersHorizontal, UnlockKeyhole } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { MAX_CARRIER_BYTES, SAMPLE_RATE } from '../lib/audio'
import { keyToHex } from '../lib/editor'
import { audioTask } from '../lib/worker-client'
import { useStudio } from '../studio/StudioContext'
import { AudioFilePicker } from '../studio/AudioFilePicker'
import { WavWaveform } from '../studio/WavWaveform'
import { CopyButton, DownloadButton, useBlobUrl } from '../studio/shared'

export function DecodePage() {
  const { t } = useI18n()
  const { decoder, setDecoder } = useStudio()
  const { file, key, manual, offset, plaintext } = decoder
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const requestVersion = useRef(0)
  useEffect(() => () => { requestVersion.current++ }, [])
  const url = useBlobUrl(file)

  function update(patch: Partial<typeof decoder>) {
    setDecoder(s => ({ ...s, ...patch, plaintext: null }))
    setError('')
  }

  async function decrypt(event: FormEvent) {
    event.preventDefault()
    if (!file || !key.trim() || busy) return
    const clean = key.replace(/\s/g, '')
    let hex: string
    try {
      hex = keyToHex(clean, /^[\da-f]{64}$/i.test(clean) ? 'hex' : 'base64')
    } catch {
      setError('Anahtar geçersiz. Göndericinin paylaştığı anahtarın tamamını yapıştır.')
      return
    }

    const request = ++requestVersion.current
    setBusy(true)
    setError('')
    setDecoder(s => ({ ...s, plaintext: null }))
    try {
      const result = await audioTask<{ plaintext: string }>('decrypt', {
        buffer: await file.arrayBuffer(),
        key: hex,
        options: { headerOffsetSamples: manual ? offset : 0 },
      })
      if (request === requestVersion.current) setDecoder(s => ({ ...s, plaintext: result.plaintext }))
    } catch {
      if (request === requestVersion.current) {
        setError('Mesaj açılamadı. Anahtarı kontrol et ve göndericiden gelen özgün WAV dosyasını kullan.')
      }
    } finally {
      if (request === requestVersion.current) setBusy(false)
    }
  }

  function choose(next: File) {
    if (next.size > MAX_CARRIER_BYTES) {
      setError('WAV dosyası 60 MB sınırını aşıyor.')
      return
    }
    update({ file: next })
  }

  return <>
    <div className="studio-page-heading">
      <div><h1>{t('Mesaj çöz')}</h1><p>{t('WAV dosyasını ve göndericinin paylaştığı anahtarı kullan.', 'Use the WAV and the key shared by the sender.')}</p></div>
    </div>
    <form className="message-form" onSubmit={decrypt}>
      <fieldset className="message-fields" disabled={busy}>
        <section className="message-field" aria-labelledby="encrypted-audio-heading">
          <h2 id="encrypted-audio-heading">{t('Şifreli WAV dosyası')}</h2>
          <p>{t('Sana ulaşan dosyayı olduğu gibi yükle.', 'Upload the file as you received it from the sender.')}</p>
          <AudioFilePicker accept=".wav,audio/wav" hint={t('WAV, en fazla 60 MB.', 'WAV, up to 60 MB.')}
            fileName={file?.name} disabled={busy} onChoose={choose} />
          {file && <WavWaveform file={file} />}
          {url && <audio controls src={url} preload="metadata" aria-label={t('Şifreli ses önizlemesi')} />}
          {file && <div className="message-field-actions">
            <button type="button" className="studio-button subtle compact" onClick={() => update({ file: null })}>
              {t('Dosyayı kaldır', 'Remove file')}
            </button>
          </div>}
        </section>
        <section className="message-field decode-key-field">
          <h2><label htmlFor="decode-key">{t('Gizli anahtar')}</label></h2>
          <p id="decode-key-help">{t('Ayrı paylaşılan anahtarın tamamını yapıştır.', 'Paste the full key that was shared separately.')}</p>
          <textarea id="decode-key" aria-describedby="decode-key-help" spellCheck={false} autoComplete="off" autoCapitalize="off" value={key}
            onChange={e => update({ key: e.target.value })} placeholder={t('Anahtarı buraya yapıştır', 'Paste the key here')} />
        </section>
      </fieldset>
      <div className="message-action">
        <button className="studio-button primary message-submit" type="submit" disabled={!file || !key.trim() || busy} aria-describedby="decode-action-help">
          <UnlockKeyhole size={16} />{t('Mesajı aç', 'Open message')}
        </button>
        <p id="decode-action-help">{t('Açılan mesajı aşağıda okuyabilir veya kopyalayabilirsin.', 'Read or copy the opened message below.')}</p>
      </div>
      {busy && <div className="studio-notice" role="status">{t('Mesaj açılıyor…', 'Opening the message…')}</div>}
      {error && <div className="studio-error" role="alert">{t(error)}</div>}
    </form>
    {plaintext !== null && <section className="studio-card decode-result message-output" aria-live="polite">
      <div className="success-heading"><CheckCheck size={23} /><h2>{t('Mesaj doğrulandı.')}</h2></div>
      <div className="decoded-message">{plaintext}</div>
      <div className="success-actions">
        <CopyButton text={plaintext} label="Mesajı kopyala" />
        <DownloadButton blob={new Blob([plaintext], { type: 'text/plain;charset=utf-8' })} name="noktava-mesaj.txt">{t('Metni indir')}</DownloadButton>
      </div>
    </section>}
    <div className="message-tools">
      <details className="advanced-options">
        <summary><SlidersHorizontal size={16} />{t('Dosya başlangıcını ayarla', 'Adjust the audio start')}</summary>
        <div className="message-advanced-content">
          <section className="studio-card">
            <fieldset className="decode-modes" disabled={busy}>
              <legend>{t('Okuma konumu', 'Read position')}</legend>
              <label><input type="radio" name="alignment" checked={!manual} onChange={() => update({ manual: false })} />
                <span>{t('Dosya başından oku')}</span></label>
              <label><input type="radio" name="alignment" checked={manual} onChange={() => update({ manual: true })} />
                <span>{t('Elle hizala')}<small>{t('Kaydın başına fazladan ses eklenmişse asıl başlangıcı belirt.', 'If audio was added before the recording, specify where the original recording starts.')}</small></span></label>
            </fieldset>
            {manual && <div className="setting-field">
              <label htmlFor="audio-offset">{t('Başlangıç örneği')}</label>
              <input id="audio-offset" type="number" min="0" max="2880000" step="1" value={offset} disabled={busy}
                onChange={e => update({ offset: Number(e.target.value) })} />
              <small>{(offset / SAMPLE_RATE).toFixed(6)}{t(' saniye', ' seconds')}</small>
            </div>}
          </section>
        </div>
      </details>
    </div>
  </>
}
