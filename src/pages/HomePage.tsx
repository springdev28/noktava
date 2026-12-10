import { useEffect } from 'react'
import { ArrowRight } from 'lucide-react'
import { Wordmark } from '../components/Brand'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { SoundSculpture } from '../components/SoundSculpture'
import { useI18n } from '../lib/i18n'
import { Link } from '../lib/router'
import './HomePage.css'

export default function HomePage() {
  const { t } = useI18n()

  useEffect(() => {
    document.title = 'noktava.'
  }, [])

  return (
    <main className="visual-home">
      <div className="visual-hero">
        <h1><Wordmark /></h1>
        <p>{t(
          'Bir ses dosyasına mesaj gizle veya gelen mesajı anahtarla aç.',
          'Hide a message in an audio file, or use a key to open one you received.',
        )}</p>
        <div className="visual-art" aria-hidden="true">
          <div className="visual-orbit" />
          <SoundSculpture />
        </div>
        <Link href="/panel" className="studio-button primary visual-entry">
          {t('Uygulamayı aç', 'Open app')}
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
        <Link href="/guide" className="visual-help">{t('Kullanım kılavuzu')}</Link>
        <LanguageSwitch />
      </div>
    </main>
  )
}
