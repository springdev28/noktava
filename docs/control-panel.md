# Control panel, session, and receiver waveform

The application is a client-only SPA. Encryption, decoding and the optional audio studio share one in-memory workspace. Binary format details stay in [protocol.md](protocol.md).

## Intent

`/` is a visual landing page. **Open app** goes to `/panel`. Everything else — encrypt, decode, studio, guide, and unknown URLs — renders inside `AppShell` with a three-item tool nav.

The panel exists so a sender can encrypt, a recipient can open a message, and an editor can inspect audio without losing the working buffer when they switch tools or use the browser back button.

## Routes

Routing is pathname-based (`src/lib/router.tsx`, `src/App.tsx`). Vite and `public/.htaccess` both serve `index.html` for unknown paths so refresh on `/panel` works.

| Path | Page | Notes |
| --- | --- | --- |
| `/` | `HomePage` | No `AppShell`. Entry button → `/panel`. |
| `/panel` | `EncodePage` | Primary encrypt tool in the nav. |
| `/encode` | `EncodePage` | Alias of `/panel`. Nav highlights Encrypt. |
| `/decode` | `DecodePage` | WAV + key. Receiver waveform before the key. |
| `/studio` | `StudioPage` | Optional editor. `#workspace` redirects here. |
| `/guide` | `GuidePage` | In-app usage steps, not this architecture note. |
| anything else | 404 | **Back to panel** → `/panel`. |

Internal `Link` calls `history.pushState`. The old hash address `/#workspace` is rewritten to `/studio`.

## Session

`StudioProvider` wraps the router (`src/studio/StudioContext.tsx`). Audio, edits, undo history, message text, encoded output and decoder fields live in React state.

- Switching `/panel`, `/decode` and `/studio` (including browser back/forward) keeps the same buffers.
- Reloading or closing the tab clears them. There is no IndexedDB, cookie or server session.
- Language is the only `localStorage` key (`noktava.language`). Switching TR/EN does not reset audio.
- Keys and plaintext are never written to disk except when the user downloads a WAV or TXT.

### Handoffs

| From | Action | What moves |
| --- | --- | --- |
| Studio → panel | **Encrypt message** with an active selection | Copies `startSeconds` / `endSeconds` into encode settings. The edited 48 kHz buffer is already the panel source. |
| Panel → decode | **Verify in decoder** after a successful encrypt | Builds a `File` from the exported WAV, copies the hex key, clears plaintext, navigates to `/decode`. |

Those copies stay in memory. Download the WAV and store the key separately before leaving the browser.

## Two sample-rate paths

Exports are always 48 kHz mono PCM16 (`writeWav` default). Import and preview do **not** all resample.

| Path | Code | Rate |
| --- | --- | --- |
| Studio / encrypt source | `loadEditorAudio` → `readWav` then `resample` | Working buffer is 48 kHz. `sourceRate` remembers the file's original rate. |
| Encrypt | `encryptAudio` → `resample(readWav(buffer))` | Embeds at 48 kHz. Output WAV is 48 kHz. |
| Receiver waveform | worker `waveform` → `readWav` then `waveformPeaks` | **Native file rate.** Duration is `samples.length / audio.sampleRate`. |
| Decrypt | `decodeCarrier` → `readEnvelope` | **Rejects** anything other than 48 kHz: *"noktava. çıktısı 48 kHz olmalı."* |

`readWav` accepts 8–192 kHz, 16/24/32-bit PCM or float32, mono or stereo (stereo is averaged). It does not resample. Compressed WAV is rejected.

### Receiver waveform

`DecodePage` renders `WavWaveform` as soon as a file is chosen, before the key field is used (`src/studio/WavWaveform.tsx`).

1. The file is sent to the audio worker as `operation: 'waveform'`.
2. The worker parses with `readWav` and buckets signed min/max peaks (up to 720 buckets).
3. The canvas is read-only: no zoom, selection or playback cursor. A separate `<audio controls>` element plays the blob.
4. If parsing throws, the UI shows *"The waveform could not be loaded…"* and does not crash the page. Decrypt is still attempted only when the user submits a key.

A waveform that draws is not proof the file is a noktava carrier. A 44.1 kHz or other native-rate WAV can preview and still fail decrypt until the original 48 kHz export is used.

### Manual start offset

Hidden under **Adjust the audio start**. Units are **samples at 48 kHz**, integer, `0 … 2_880_000` (60 seconds) and strictly inside the file. The seconds label divides by `SAMPLE_RATE` (48000), not the preview's native rate.

The offset is stripped before bootstrap extraction. It cannot recover trimmed, resampled or MP3-re-encoded audio and never skips GCM.

## Worker jobs

All PCM work except MP3 decode runs in `src/workers/audio.worker.ts` via `audioTask` (`src/lib/worker-client.ts`). One module worker is reused; `ArrayBuffer` payloads are transferred (detached). A worker `error` event fails every in-flight job and starts a new worker on the next call.

| `operation` | Used by | Result |
| --- | --- | --- |
| `waveform` | Decode preview | Native-rate peak envelope + duration |
| `encrypt` | Panel | WAV, hex key, 48 kHz preview samples |
| `decrypt` | Panel | `{ plaintext }` only after both GCM checks |
| `load` / `editor-demo` | Studio / sample melody | Resampled 48 kHz editor buffer |
| `edit` | Studio | Edited samples + packed WAV |
| `spectrum` | Studio spectrogram | 1024-point Hann FFT |
| `inspect` / `demo` | Tests and helpers | Inspection / 90 s demo WAV |

MP3 import uses Web Audio on the main thread (`src/lib/import-audio.ts`), then the same 48 kHz editor path.

Web Crypto (`crypto.subtle`) is required for encrypt and decrypt. Serve over `https://` or `http://localhost`. `npm run dev` binds `127.0.0.1`.

## File limits

| Role | Accept | Cap |
| --- | --- | --- |
| Encrypt / studio source | `.mp3`, `.wav` | 50 MiB, 10 minutes |
| Decode carrier | `.wav` only | 60 MiB, 10 minutes of PCM |
| MIDI (studio) | `.mid` / `.midi` | 1 MiB |

Encrypt also offers **Try a sample melody** (`makeDemo`, 90 s at 48 kHz) so a message can be tested without an upload.

## Hosting pitfalls

- Deploy **`dist/`** including the generated `.htaccess`. Without the rewrite, `/panel` 404s on refresh.
- `index.html` is sent with `Cache-Control: no-cache`. Cache-bust hashed assets as Vite emits them; do not cache the HTML shell across deploys.
- GitHub auto-deploy is not configured. Hostinger target is `.hostinger/site.json`.
- Direct file:// opens break Web Crypto and module workers.

## Related files

| Area | Path |
| --- | --- |
| Route table | `src/App.tsx` |
| History API router | `src/lib/router.tsx` |
| Tool chrome | `src/studio/AppShell.tsx` |
| Shared session | `src/studio/StudioContext.tsx` |
| Receiver canvas | `src/studio/WavWaveform.tsx` |
| WAV parse / 48 kHz gate | `src/lib/audio.ts` (`readWav`, `resample`, `readEnvelope`) |
| Worker | `src/workers/audio.worker.ts` |
| SPA rewrite | `public/.htaccess` |
