import { I18nProvider, useI18n } from './lib/i18n'
import { Router, Link, useRouter } from './lib/router'
import { StudioProvider } from './studio/StudioContext'
import { AppShell } from './studio/AppShell'
import HomePage from './pages/HomePage'
import { StudioPage } from './pages/StudioPage'
import { EncodePage } from './pages/EncodePage'
import { DecodePage } from './pages/DecodePage'
import { GuidePage } from './pages/GuidePage'
import './studio/studio.css'
import './brand.css'
function Pages() {
  const { t } = useI18n()
  const { path } = useRouter()
  if (path === '/') return <HomePage />
  return <AppShell>{path === '/studio' ? <StudioPage /> : ['/panel', '/encode'].includes(path) ? <EncodePage /> : path === '/decode' ? <DecodePage /> : path === '/guide' ? <GuidePage /> : <div className="studio-empty"><h1>{t('Bu sayfa bulunamadı.')}</h1><Link href="/panel" className="studio-button primary">{t('Panele dön', 'Back to panel')}</Link></div>}</AppShell>
}
export default function App() { return <I18nProvider><Router><StudioProvider><Pages /></StudioProvider></Router></I18nProvider> }
