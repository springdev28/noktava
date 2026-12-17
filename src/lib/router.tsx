import { createContext, useContext, useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react'
const RouterContext = createContext({ path: '/', navigate: (_path: string) => {} })

/** Old homepage hash still opens the studio; otherwise use the URL path. */
export function resolvePath(pathname: string, hash = '') {
  return hash === '#workspace' ? '/studio' : pathname
}

/** `/encode` is the previous encrypt URL; the nav still highlights Mesaj şifrele. */
export function encodeToolPath(path: string) {
  return path === '/encode' ? '/panel' : path
}

export function isEncodePath(path: string) {
  return path === '/panel' || path === '/encode'
}

export function isInternalLink(
  href: string,
  event: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean },
  target?: string,
) {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !target && href.startsWith('/') && !href.startsWith('//')
}

export function Router({ children }: { children: ReactNode }) {
  const [path, setPath] = useState(() => resolvePath(location.pathname, location.hash))
  const navigate = (next: string) => {
    history.pushState(null, '', next); setPath(new URL(next, location.href).pathname)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  useEffect(() => {
    if (location.hash === '#workspace') history.replaceState(null, '', '/studio')
    const pop = () => { setPath(location.pathname); window.scrollTo({ top: 0, behavior: 'instant' }) }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  return <RouterContext.Provider value={{ path, navigate }}>{children}</RouterContext.Provider>
}
export const useRouter = () => useContext(RouterContext)
export function Link({ href = '/', onClick, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { navigate } = useRouter()
  return <a {...props} href={href} onClick={e => {
    onClick?.(e)
    if (isInternalLink(href, e, props.target)) { e.preventDefault(); navigate(href) }
  }}>{children}</a>
}
