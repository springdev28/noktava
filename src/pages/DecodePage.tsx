import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CheckCheck, FileSearch, UnlockKeyhole } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { MAX_CARRIER_BYTES, SAMPLE_RATE, type CarrierInfo, type Decoded } from '../lib/audio'
import { keyToHex } from '../lib/editor'
import { audioTask } from '../lib/worker-client'
import { useStudio } from '../studio/StudioContext'
import { AudioFilePicker } from '../studio/AudioFilePicker'
import { CopyButton, DownloadButton, time, useBlobUrl } from '../studio/shared'
import { noteName } from '../studio/NoteEditor'

export function DecodePage() {
  const { t } = useI18n()
  const { decoder, setDecoder } = useStudio()
  const { file, key, manual, offset, info, plaintext } = decoder
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const requestVersion = useRef(0)
  useEffect(() => () => { requestVersion.current++ }, [])
  const url = useBlobUrl(file)

  function update(patch: Partial<typeof decoder>) {
    setDecoder(s => ({ ...s, ...patch, info: null, plaintext: null }))
    setError('')
  }

  async function inspect(decrypt: boolean) {
    if (!file || busy) return
    let hex = ''
    if (decrypt) {
      const clean = key.replace(/\s/g, '')
      try { hex = keyToHex(clean, /^[\da-f]{64}$/i.test(clean) ? 'hex' : 'base64') }
      catch { setError('Anahtar geçersiz. Göndericinin paylaştığı anahtarın tamamını yapıştır.'); return }
    }
    const request = ++requestVersion.current
    setBusy(decrypt ? 'Şifre çözülüyor ve doğrulanıyor…' : 'Dosya inceleniyor…')
    setError('')
    setDecoder(s => ({ ...s, plaintext: null, info: null }))
    const options = { headerOffsetSamples: manual ? offset : 0 }
    try {
      const buffer = await file.arrayBuffer()
      if (decrypt) {
        const result = await audioTask<Decoded>('decrypt', { buffer, key: hex, options })
        if (request !== requestVersion.current) return
        setDecoder(s => ({ ...s, plaintext: result.plaintext, info: result.info }))
      } else {
        const data = await audioTask<CarrierInfo>('carrier', { buffer, options })
        if (request !== requestVersion.current) return
        setDecoder(s => ({ ...s, info: data }))
      }
    } catch (e) {
      if (request === requestVersion.current) setError((e as Error).message)
    } finally {
      if (request === requestVersion.current) setBusy('')
    }
  }

  function choose(next: File) {
    if (next.size > MAX_CARRIER_BYTES) {
      setError('WAV dosyası 60 MB sınırını aşıyor.')
      return
    }
    update({ file: next })
  }

  function decrypt(event: FormEvent) {
    event.preventDefault()
    if (key.trim()) void inspect(true)
  }

  return <>
    <div className="studio-page-heading">
      <div><h1>{t('Mesaj çöz')}</h1><p>{t('Göndericiden gelen WAV dosyasını aç ve paylaşılan anahtarı yapıştır.', 'Open the WAV from the sender and paste the key they shared.')}</p></div>
    </div>
    <form className="message-form" onSubmit={decrypt}>
      <fieldset className="message-fields" disabled={!!busy}>
        <section className="message-field" aria-labelledby="encrypted-audio-heading">
          <h2 id="encrypted-audio-heading">{t('Şifreli WAV dosyası')}</h2>
          <AudioFilePicker accept=".wav,audio/wav" hint={t('WAV, en fazla 60 MB.', 'WAV, up to 60 MB.')}
            fileName={file?.name} disabled={!!busy} onChoose={choose} />
          {url && <audio controls src={url} preload="metadata" aria-label={t('Şifreli ses önizlemesi')} />}
          {file && <div className="message-field-actions">
            <button type="button" className="studio-button subtle compact" onClick={() => update({ file: null })}>
              {t('Dosyayı kaldır', 'Remove file')}
            </button>
          </div>}
        </section>
        <section className="message-field">
          <h2><label htmlFor="decode-key">{t('Gizli anahtar')}</label></h2>
          <textarea id="decode-key" spellCheck={false} autoComplete="off" autoCapitalize="off" value={key}
            onChange={e => update({ key: e.target.value })} placeholder={t('Anahtarı buraya yapıştır', 'Paste the key here')} />
        </section>
      </fieldset>
      <button className="studio-button primary message-submit" type="submit" disabled={!file || !key.trim() || !!busy}>
        <UnlockKeyhole size={16} />{t('Mesajı aç', 'Open message')}
      </button>
      {busy && <div className="studio-notice" role="status">{t(busy)}</div>}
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
        <summary><FileSearch size={16} />{t('Dosyayı incele ve hizala', 'Inspect and align audio')}</summary>
        <div className="message-advanced-content">
          <section className="studio-card">
            <fieldset className="decode-modes" disabled={!!busy}>
              <legend>{t('Okuma konumu', 'Read position')}</legend>
              <label><input type="radio" name="alignment" checked={!manual} onChange={() => update({ manual: false })} />
                <span>{t('Dosya başından oku')}</span></label>
              <label><input type="radio" name="alignment" checked={manual} onChange={() => update({ manual: true })} />
                <span>{t('Elle hizala')}<small>{t('Önüne örnek eklenmiş kayıtlarda konumu belirt.')}</small></span></label>
            </fieldset>
            <div className="setting-field">
              <label htmlFor="header-offset">{t('Başlangıç örneği')}</label>
              <input id="header-offset" type="number" min="0" max="2880000" step="1" value={offset} disabled={!manual || !!busy}
                onChange={e => update({ offset: Number(e.target.value) })} />
              <small>{(offset / SAMPLE_RATE).toFixed(6)}{t(' saniye / 48 kHz')}</small>
            </div>
          </section>
          <button type="button" className="studio-button subtle" disabled={!file || !!busy} onClick={() => void inspect(false)}>
            <FileSearch size={16} />{t('Dosyayı incele', 'Inspect file')}
          </button>
        </div>
      </details>
      {info && <CarrierDetails info={info} />}
    </div>
  </>
}

function CarrierDetails({ info }: { info: CarrierInfo }) {
  const { t, language } = useI18n()
  return <details className="advanced-options carrier-details">
    <summary>{t('Dosya bilgisi', 'File information')}</summary>
    <section className="studio-card header-details">
      <div className="card-heading"><h2><FileSearch size={16} />{t('Dosya bilgisi', 'File information')}</h2><span className={info.authenticated ? 'text-accent' : 'text-warning'}>{info.authenticated ? t('DOĞRULANDI') : info.locked ? t('KİLİTLİ', 'LOCKED') : t('HENÜZ DOĞRULANMADI')}</span></div>
      <dl className="header-grid">
        <div><dt>{t('Dosya sürümü')}</dt><dd>v{info.version}</dd></div>
        <div><dt>{t('Dosya bilgisi boyutu', 'File information size')}</dt><dd>{info.headerBytes}{t(' bayt')}</dd></div>
        {!info.locked && <>
          <div><dt>{t('Mesaj verisi', 'Message data')}</dt><dd>{info.ciphertextBytes}{t(' bayt')}</dd></div>
          <div><dt>{t('Tempo')}</dt><dd>{info.bpm} BPM</dd></div>
          <div><dt>{t('Yerleştirme gücü')}</dt><dd>Δ {info.step.toFixed(2)}</dd></div>
          <div><dt>{t('Frekans bölgesi')}</dt><dd>{t(`${info.harmonic}. harmonik`, `Harmonic ${info.harmonic}`)}</dd></div>
          <div><dt>{t('Desen')}</dt><dd>{info.pattern === 'adaptive' ? t('Nota tabanlı') : t('Sabit', 'Fixed')}</dd></div>
          <div><dt>{t('Mesaj bölgesi')}</dt><dd>{time(info.startSeconds, true)} / {time(info.endSeconds, true)}</dd></div>
        </>}
      </dl>
      {info.locked ? <p className="studio-help">{t('Dosya bilgilerini görmek için gizli anahtarı gir ve Mesajı aç düğmesine bas.', 'Enter the secret key and press Open message to view the file details.')}</p> : <>
        <div className="decoded-notes">{info.notes.slice(0, 128).map((note, i) => <span key={i}>{noteName(note.midi, language)} <small>×{note.duration}</small></span>)}</div>
        <details className="hex-details"><summary>{t('Ham veriyi göster', 'Show raw data')}</summary>
          <label>{t('Dosya bilgisi / Hex', 'File information / Hex')}<textarea readOnly value={info.headerHex.match(/.{1,2}/g)?.join(' ')} /></label>
          <label>{t('Şifreli veri / HEX')}<textarea readOnly value={info.ciphertextHex.match(/.{1,2}/g)?.join(' ')} /></label>
        </details>
      </>}
    </section>
  </details>
}
