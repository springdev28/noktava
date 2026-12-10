import { useEffect, useRef, type ReactNode } from 'react'
import { AudioLines, BookOpen, LockKeyhole, UnlockKeyhole } from 'lucide-react'
import { Brand } from '../components/Brand'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { useI18n } from '../lib/i18n'
import { Link, useRouter } from '../lib/router'
import './workspace.css'

const tools = [
  { href: '/panel', label: 'Mesaj şifrele', icon: LockKeyhole },
  { href: '/decode', label: 'Mesaj çöz', icon: UnlockKeyhole },
  { href: '/studio', label: 'Sesi düzenle', english: 'Edit audio', icon: AudioLines },
]

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const { path } = useRouter()
  const main = useRef<HTMLElement>(null)
  const activeTool = tools.find(tool => tool.href === (path === '/encode' ? '/panel' : path))
  const title = activeTool
    ? t(activeTool.label, activeTool.english)
    : path === '/guide' ? t('Kullanım kılavuzu') : t('Sayfa bulunamadı')

  useEffect(() => { document.title = title + ' | noktava.' }, [title])
  useEffect(() => { main.current?.focus({ preventScroll: true }) }, [path])

  return <div className="app-shell workspace">
    <a className="skip-link" href="#studio-main">{t('Çalışma alanına geç')}</a>
    <header className="workspace-header">
      <div className="workspace-width">
        <Link href="/" aria-label={t('noktava. ana sayfa', 'noktava. home')}><Brand /></Link>
        <div className="workspace-header-actions">
          <Link href="/guide" className="workspace-help" aria-current={path === '/guide' ? 'page' : undefined}>
            <BookOpen size={16} aria-hidden="true" />{t('Yardım', 'Help')}
          </Link>
          <LanguageSwitch />
        </div>
      </div>
    </header>
    <main className="workspace-width workspace-main" id="studio-main" tabIndex={-1} ref={main}>
      <div className="workspace-frame">
        <nav className="workspace-tools" aria-label={t('Kontrol paneli', 'Control panel')}>
          {tools.map(tool => <Link key={tool.href} href={tool.href} aria-current={activeTool === tool ? 'page' : undefined}>
            <tool.icon size={19} aria-hidden="true" />
            {t(tool.label, tool.english)}
          </Link>)}
        </nav>
        <div className="workspace-content">{children}</div>
      </div>
    </main>
  </div>
}
