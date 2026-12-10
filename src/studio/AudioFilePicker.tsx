import { useRef } from 'react'
import { FileAudio, Upload } from 'lucide-react'
import { useI18n } from '../lib/i18n'

type Props = {
  accept: string
  hint: string
  fileName?: string
  disabled?: boolean
  onChoose: (file: File) => void
}

export function AudioFilePicker({ accept, hint, fileName, disabled, onChoose }: Props) {
  const { t } = useI18n()
  const input = useRef<HTMLInputElement>(null)

  return <>
    <input ref={input} type="file" accept={accept} disabled={disabled} hidden onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) onChoose(file)
    }} />
    <button type="button" className="message-file" disabled={disabled} onClick={() => input.current?.click()}
      onDragOver={event => event.preventDefault()}
      onDrop={event => {
        event.preventDefault()
        const file = event.dataTransfer.files[0]
        if (!disabled && file) onChoose(file)
      }}>
      {fileName ? <FileAudio size={23} aria-hidden="true" /> : <Upload size={23} aria-hidden="true" />}
      <strong>{fileName || t('Dosya seç', 'Choose file')}</strong>
      <small>{fileName ? t('Dosyayı değiştir', 'Change file') : hint}</small>
    </button>
  </>
}
