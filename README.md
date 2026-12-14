# noktava.

An encrypted-message application with Turkish and English interfaces and an optional advanced audio editor. All audio processing, editing, encryption and decoding run locally in the browser. Visual styling follows the supplied [Dribbble reference](https://dribbble.com/shots/27899319-AI-Cybersecurity-website).

## Run locally

Requires Node.js 20.19+ or 22.12+.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

Web Crypto requires localhost or HTTPS. The production files are generated in `dist/`.

## Deployment

Noktava is hosted on [Hostinger](https://devoted-darkseagreen-snake-20.hostingersite.com/). The deployment target is saved in `.hostinger/site.json`.

Build with `npm run build`, then deploy the contents of `dist/` to that site as a static website. Include the generated `.htaccess` so direct links and refreshes work on every page. Deployment is manual; GitHub auto-deployment is not configured.

## Brand and languages

The [Figma file](https://www.figma.com/design/CLb4yxWNUk33Qe5yxZ93BQ) contains the logo, brand palette and page layouts. The site uses orange and dark green, a revised wordmark, and a TR/EN switch on every page. Language changes preserve the current session; the preference persists across visits. See [brand notes](docs/design/brand.md).

## Pages

| URL | Page |
| --- | --- |
| `/` | Home |
| `/panel` | Control panel, opens on message encryption |
| `/studio` | Audio studio |
| `/encode` | Previous link for message encryption, opens the same panel |
| `/decode` | Message decoding and file inspection |
| `/guide` | Usage guide |

The panel keeps encryption, decoding and audio editing one click apart. Internal navigation and browser back/forward preserve the in-memory working audio. Refreshing or closing the page clears the session. The included `public/.htaccess` configures Hostinger's static hosting to serve `index.html` for application routes. Vite's development and preview servers already do this. The old `/#workspace` address opens `/studio`. See [control panel, session and receiver waveform](docs/control-panel.md) for routes, worker jobs and the native-rate preview vs 48 kHz decrypt contract.

The centered homepage includes the rotating sculpture, an orange wordmark period, an entry button and a link to the usage guide.

## Audio studio

- Cached peak/RMS overview and a separate detail waveform with labeled time/amplitude axes, cursor-anchored zoom down to individual samples, draggable selection edges and numeric region inputs. Files open with no active selection.
- A computed spectrogram using a 1024-point Hann-windowed FFT, with a 0–12 kHz frequency axis.
- Playback, seeking, selection playback, selection looping, playback speed and listening volume. Playback settings do not alter exported samples.
- Direct sample drawing with automatic close zoom, plus trim to selection, copy, cut, paste at cursor, duplicate, silence, reverse, linear fades, dB gain and normalization to -1 dBFS. Gain that would clip is rejected.
- Undo, redo, restore original, original waveform overlay and WAV export. The bounded history retains up to eight buffers within an approximate 64 MiB history budget, with at least one undo buffer for large files.
- MIDI import with track selection, tempo-map timing, note and octave preview, editable start times and durations, and optional repetition. No automatic audio-to-MIDI transcription.

The studio uses mono 48 kHz working audio and exports 16-bit PCM WAV. Stereo is averaged to mono; other sample rates are linearly resampled. This is not a mastering-quality resampler. MP3 is decoded with Web Audio in the browser. Imported MP3 and PCM16/24/32 or float32 WAV files must be no larger than 50 MiB and no longer than 10 minutes.

## Encryption

Choose an MP3 or WAV file, write a message, encrypt it, then download the WAV and copy the generated key. The app starts with default note settings. The audio studio has optional note entry and MIDI import.

- AES-256-GCM using browser Web Crypto, a fresh random 256-bit key, distinct 96-bit IVs and 128-bit tags for control and message packets.
- Note-adaptive or fixed quadratic patterns; selectable QIM strength from 0.02 to 0.20 and harmonic bands 2–6.
- A bounded embedding region, UTF-8 byte capacity, waveform comparison and encrypted WAV export.
- Hex key display, copying and direct transfer to the decoder for verification.

New exports use NKTV v4. Notes, exact timing, message length and decoding settings are encrypted and authenticated inside the audio samples. The WAV contains only standard audio chunks, with no readable note metadata. The receiver decrypts the control packet before extracting and verifying the message. V1, v2 and v3 remain readable. See [protocol details](docs/protocol.md).

## Decoding

- Encrypted WAV input (60 MiB) and a single key field that accepts Hex or Base64. The UI converts Base64 to 64 hex characters before decrypt.
- A read-only waveform is drawn from the uploaded file **before** the key is entered. Preview uses `readWav` at the file's native sample rate and fail-closes if the WAV cannot be parsed. Decrypt still requires the original 48 kHz noktava export; a preview that draws is not proof the carrier will open.
- **Verify in decoder** on the encrypt success card copies the exported WAV and key into the decoder without a download.
- Manual header offset in samples at 48 kHz for carriers with an added prefix. This cannot reconstruct deleted or re-encoded data and never bypasses authentication.
- Verified plaintext display, clipboard copy and TXT export.

## Limits

This is an experimental research implementation, not an audited messaging product. Audio changes can be audible; compression, trimming, normalization and other edits can destroy the embedded message. Whole-recording integrity is not authenticated: GCM covers the bootstrap, control packet and message, not every audio sample. QIM decision margin is a signal diagnostic, not proof of authenticity.

Only two bits are embedded per note, so message capacity is intentionally small. It depends on duration, tempo, note lengths, the selected interval and encrypted-control overhead. Large MIDI scores may leave no message capacity in a short recording. The UI calculates the available UTF-8 bytes.

No server, account, analytics or third-party font requests are used. Keys and sessions are not saved. Export the WAV and store the key separately before leaving the browser.

## Validation

62 automated tests cover WAV round trips, wrong-key rejection, authenticated-header tampering, region bounds, PCM editing, FFT calibration, silent input, advanced settings, saved pre-update v1/v2/v3 decoding, manual offset recovery key-format validation, MIDI tempo maps, track selection, timed-note round trips, overlapping notes, encrypted control and legacy note-metadata tampering, clipboard edits, waveform extrema/RMS, viewport precision and sample drawing. A separate Node/OpenSSL reference decoder verifies v4 control and message recovery directly from PCM. Additional checks cover distinct IVs, control verification before message extraction, locked diagnostics, metadata-free WAV output, lossless PCM repackaging and encrypted-control capacity limits. Browser checks include drawing changing exported PCM, byte-identical undo/redo, view preservation, both languages at 320 to 1440 pixels, selection handles, trimming, undo/redo, spectrogram rendering, cross-page state, advanced encoding, decoding, mobile navigation and responsive layouts.

## Implementation

React, TypeScript, Vite, Web Crypto, Web Workers, Canvas 2D and local fonts. No API credentials are required. Deployment publishes the built `dist/` directory; source code, tests and local session files are excluded.

Developer notes: [control panel](docs/control-panel.md), [protocol](docs/protocol.md), [brand](docs/design/brand.md).

The [project brief](https://docs.google.com/document/d/1PDQVUpXmfDefXpSFndYF8YgIKCNy5UxySh5_5KZCpQ0/edit) guided the mathematical method. The binary formats are specific to this application.
