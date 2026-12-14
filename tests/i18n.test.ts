import { describe, expect, it } from 'vitest'
import { translate } from '../src/lib/i18n'

describe('English UI copy', () => {
  it('keeps Turkish as-is and uses dictionary or explicit fallback in English', () => {
    expect(translate('Mesaj çöz', 'tr')).toBe('Mesaj çöz')
    expect(translate('Mesaj çöz', 'en')).toBe('Decode message')
    expect(translate('Mesaj çöz', 'en', 'Open the message')).toBe('Open the message')
    expect(translate('unknown-copy', 'en')).toBe('unknown-copy')
    expect(translate('', 'en')).toBe('')
  })
  it('translates numbered note labels, history, import, and capacity errors', () => {
    expect(translate('1. nota perdesi', 'en')).toBe('Note 1 pitch')
    expect(translate('12. nota süresi', 'en')).toBe('Note 12 duration')
    expect(translate('3. notayı sil', 'en')).toBe('Remove note 3')
    expect(translate('2 işlem önce', 'en')).toBe('2 actions ago')
    expect(translate('clip.wav içe aktarıldı', 'en')).toBe('clip.wav imported')
    expect(translate('Bu sesin kapasitesi 10 bayt; mesajın 12 bayt. Daha uzun bir ses seç veya mesajını kısalt.', 'en'))
      .toBe('This audio holds 10 bytes; your message uses 12. Choose longer audio or shorten the message.')
    expect(translate('  1. nota perdesi', 'en')).toBe('  Note 1 pitch')
  })
})
