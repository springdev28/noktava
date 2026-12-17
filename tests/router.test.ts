import { describe, expect, it } from 'vitest'
import { encodeToolPath, isEncodePath, isInternalLink, resolvePath } from '../src/lib/router'
import { time, decibels } from '../src/studio/shared'

const click = (patch: Partial<Parameters<typeof isInternalLink>[1]> = {}) => ({
  button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false, ...patch,
})

describe('app routes and internal links', () => {
  it('opens the old #workspace hash as the studio and treats /encode as the encrypt panel', () => {
    expect(resolvePath('/', '#workspace')).toBe('/studio')
    expect(resolvePath('/decode', '#workspace')).toBe('/studio')
    expect(resolvePath('/panel', '')).toBe('/panel')
    expect(resolvePath('/studio', '#other')).toBe('/studio')
    expect(isEncodePath('/panel')).toBe(true)
    expect(isEncodePath('/encode')).toBe(true)
    expect(isEncodePath('/studio')).toBe(false)
    expect(encodeToolPath('/encode')).toBe('/panel')
    expect(encodeToolPath('/decode')).toBe('/decode')
  })
  it('keeps modifier clicks and external hrefs on the browser default', () => {
    expect(isInternalLink('/panel', click())).toBe(true)
    expect(isInternalLink('/panel', click({ button: 1 }))).toBe(false)
    expect(isInternalLink('/panel', click({ metaKey: true }))).toBe(false)
    expect(isInternalLink('/panel', click({ ctrlKey: true }))).toBe(false)
    expect(isInternalLink('/panel', click({ shiftKey: true }))).toBe(false)
    expect(isInternalLink('/panel', click({ altKey: true }))).toBe(false)
    expect(isInternalLink('/panel', click({ defaultPrevented: true }))).toBe(false)
    expect(isInternalLink('/panel', click(), '_blank')).toBe(false)
    expect(isInternalLink('https://baharyuksel.dev/', click())).toBe(false)
    expect(isInternalLink('//example.com/panel', click())).toBe(false)
    expect(isInternalLink('javascript:/panel', click())).toBe(false)
    expect(isInternalLink('mailto:user@example.com', click())).toBe(false)
  })
})

describe('studio duration and level labels', () => {
  it('formats hundredths with minute rollover and silent levels as −∞', () => {
    expect(time(1.5, true)).toBe('00:01.50')
    expect(time(59.996, true)).toBe('01:00.00')
    expect(time(59.6)).toBe('00:59')
    expect(time(0, true)).toBe('00:00.00')
    expect(decibels(1)).toBe('0.0 dB')
    expect(decibels(0)).toBe('−∞ dB')
    expect(decibels(10 ** (-1 / 20))).toBe('-1.0 dB')
  })
})
