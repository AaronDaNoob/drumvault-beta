<div align="center">

# DrumVault

**A high-performance, focused web application for producer-made sounds and audio utility.**

Discover, preview, and download drumkits, soundkits, beat packs, vocal presets, and samples. Publish your own soundkits with ZIP archives or cloud links, analyze keys and tempo directly in your browser, and build your producer profile.

[**Launch Live App**](https://drumvault-aaron.vercel.app/#/) · [Explore Sounds](https://drumvault-aaron.vercel.app/#/) · [Key & BPM Analyzer](https://drumvault-aaron.vercel.app/#/analyzer) · [Producers Directory](https://drumvault-aaron.vercel.app/#/producers)

</div>

---

## Highlights

| Explore & Play | Key & BPM Engine | Creator Studio | Community & Identity |
|---|---|---|---|
| Persistent bottom audio player with multi-track demo queue | 100% in-browser audio analysis with zero server uploads | Dual-source releases: upload ZIPs or link Google Drive / Dropbox | Custom producer profiles, follow network, and real-time DMs |
| Live category filters with real-time counters & search | Dual engines: Essentia.js WASM + built-in harmonic detector | Built-in canvas square cropper for cover art & avatars | Presence statuses (Online, DND, Invisible), Seen receipts & reactions |
| Sort by newest releases or most downloaded kits | Loop-region key detection, time-stretching & BPM matching | Draft autosave, kit edit modal & private storage meter | Aligned producer directory cards, likes, downloads & live visitor stats |

---

## Features

### Audio & Catalog Experience
- **Interactive Explore Feed**: Browse sounds with category filters (**All**, **Soundkit**, **Drumkit**, **Beat Pack**, **Vocal Presets**, **Samples**, **SFX**, **Free**, and **Paid**) with live count badges.
- **Instant Search & Sorting**: Real-time substring search across sound titles and producer usernames with sorting by newest releases or download popularity.
- **Persistent Bottom Player**: Global audio player that keeps playing seamlessly as you navigate between routes, complete with seek scrubber, volume control, mute, and track skipping.
- **Multi-Track Demo Previews**: Soundkits support up to 3 demo preview tracks with interactive mini-player controls directly on kit detail cards.
- **Direct Downloads**: One-click authenticated downloads for free public packs with signed URL security and download counters.

### Client-Side Key & BPM Analyzer (`#/analyzer`)
- **Zero-Upload Privacy**: Complete tempo and pitch extraction executed locally via Web Audio API and Web Workers—files never leave the client.
- **Dual Key Detection Engines**:
  - **Essentia.js (WASM)**: KeyExtractor tuned for electronic music and modern beat production.
  - **High-Precision Built-in Engine**: Harmonic/percussive separation, pitch salience, 1/3-semitone harmonic summation, and Krumhansl-Schmuckler / Temperley / Aarden-Essen profile voting.
- **Musical Notation Switcher**: Toggle between **Standard** (e.g. *C minor*, *F# major*) and **Camelot Wheel** (e.g. *5A*, *11B*) notations with relative major/minor key relationships.
- **Loop Region Key Detection**: Highlight any loop selection on the waveform canvas and click **Detect key in loop** to analyze specific musical phrases independently.
- **Time-Stretch & Tempo Matcher**: Audition loops at 50%–150% speed with pitch-preservation or play at a specific target BPM.

### Producer Studio & Upload Suite
- **Flexible Soundkit Publishing**:
  - **Direct ZIP Archives**: Upload archive files up to 50 MB with client-side ZIP structure validation.
  - **Cloud Source Links**: Provide external download links (Google Drive, Dropbox, OneDrive, Mega, MediaFire) for large or hosted libraries.
- **Integrated Canvas Image Cropper**: Crop and frame square cover art and profile avatars in-browser with zoom slider and drag-to-position controls.
- **Draft & Visibility Control**: Save kits as **Draft**, **Public**, or **Hidden**, with dashboard controls to republish, edit, or delete.
- **Upload Draft Autosave**: Automatically preserves work-in-progress input in `localStorage` across refreshes, and cleanly resets all form fields upon successful kit upload.
- **Creator Dashboard**: View personal kit listings, visibility badges, download counters, and private archive storage quotas.

### Producer Profiles, Direct Messaging & Auth Safety
- **Google OAuth via Supabase**: Seamless sign-in with automatic profile creation.
- **Protected Profile Persistence**: Google account metadata seeds new profiles on signup, but custom display names, bios, usernames, social links, and uploaded avatars are strictly protected from being overwritten on subsequent logins.
- **Social Integration**: Add links for SoundCloud, Instagram, and YouTube.
- **Community Networking**: Responsive producer directory grid with aligned bio/stats cards, follow/unfollow actions, kit likes, and follower/following explorer views.
- **Direct Messaging (`#/messages`)**:
  - **1-on-1 Producer Chat**: Start or resume duplicate-free conversations directly from producer cards, producer profiles, kit detail pages, or the top header (`Messages` icon with live unread badge).
  - **Two-Pane Inbox & Search**: Search conversations by producer name with a custom muted clear (`×`) button, responsive single-pane mobile navigation, optimistic sends, failed-send retry, and plain-text XSS-safe message rendering.
  - **Presence Statuses & Last Online**: Switch between **Online** (green), **Do Not Disturb / DND** (red, mutes message badge/alerts), and **Invisible** (appears offline to others without updating `last_seen_at`), with relative `Last online` timestamps when offline.
  - **Read Receipts (`Sent` / `Seen`)**: Shows delivery and read timestamps on your latest sent message; reading threads while **Invisible** clears your local unread badge privately without emitting `Seen` or updating `last_seen_at`.
  - **Emoji Reactions**: Hover or tap any message bubble for quick reactions (`❤️`, `🔥`, `😂`, `👍`, `😮`) or open the `+` emoji picker, with interactive reaction pills beneath bubbles persisted to Supabase / `localStorage`.
  - **Real-Time Sync + Local Fallback**: Powered by Supabase Postgres + Realtime (`postgres_changes`), visibility-aware polling, and automatic `localStorage` fallback with one-click upgrade when cloud tables are ready.

### Performance & Polish
- **Single-File Vanilla Architecture**: Instant load times with zero heavy client framework overhead.
- **Fluid Dark / Light Modes**: Instant theme toggle with automatic OS color-scheme detection.
- **Responsive Layout**: Designed for phones, tablets, and desktop workstations.
- **Lazy Loading**: Native async image loading with decoded caching.
- **Keyboard Shortcuts**: `/` focuses search; `Space` toggles audio playback.

---

## Architecture

```text
drumvault/
├── public/
│   ├── index.html               # Unified static single-page app (UI, styles, router, audio player, analyzer, DMs)
│   └── js/
│       └── messages-service.js  # Pure DM store, presence/receipt/reaction helpers, Supabase & localStorage sync
├── tests/
│   └── messages.test.mjs        # Automated Node tests for DM store, presence, receipts & reactions
├── supabase-schema.sql          # Core tables, RLS policies, RPCs, and storage bucket security
├── supabase-visitor-metrics.sql # Live visitor heartbeat and visit event tables
├── supabase-messaging.sql       # DM conversations, participants, messages, reactions, presence & Realtime setup
├── supabase-external-url-migration.sql # Migration for external cloud download links
├── supabase-profile-safety.sql  # Safe profile seeding function (ON CONFLICT DO NOTHING)
├── vercel.json                  # Static routing & HTTP security headers for Vercel
└── package.json                 # Local tooling and test scripts
```

| Component | Technology | Purpose |
|---|---|---|
| **Frontend** | Vanilla JS / HTML5 / CSS3 | Zero-bundle SPA with client-side hash routing (`#/`, `#/kit/:id`, `#/producers`, `#/messages`, `#/dashboard`, `#/analyzer`) |
| **Hosting** | Vercel | Global edge deployment for static assets |
| **Auth** | Supabase Auth | Google OAuth provider integration |
| **Database** | Supabase Postgres | Profiles, kits, demo tracks, likes, follows, and download logs with Row Level Security |
| **Storage** | Supabase Storage | `covers` (public), `demos` (private/signed), `archives` (private/signed) |
| **Audio Analysis** | Web Audio API / WASM | In-browser DSP, Essentia.js KeyExtractor, FFT, harmonic filtering |

---

## Getting Started

### Run locally

```bash
git clone https://github.com/AaronDaNoob/drumvault-beta.git
cd drumvault-beta
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). DrumVault is static and requires no build pipeline.

### Supabase configuration

1. **Storage Buckets**:
   - `covers` (Public) — Kit covers and profile avatars
   - `demos` (Private) — Audio previews
   - `archives` (Private) — Downloadable soundkit archives

2. **Database Migrations** (run in Supabase SQL Editor in order):
   - [`supabase-schema.sql`](./supabase-schema.sql) — Core tables, RLS policies, and RPC functions
   - [`supabase-visitor-metrics.sql`](./supabase-visitor-metrics.sql) — Visitor heartbeat and visit event tables required by the live counter
   - [`supabase-messaging.sql`](./supabase-messaging.sql) — Direct Messaging tables, reactions RPC, presence columns, and Realtime publication
   - [`supabase-external-url-migration.sql`](./supabase-external-url-migration.sql) — Support for external download URLs
   - [`supabase-profile-safety.sql`](./supabase-profile-safety.sql) — Safe user trigger preventing OAuth metadata overwrites

3. **Run Tests**:
   ```bash
   npm test
   ```

3. **Google OAuth Redirect URLs**:
   ```text
   https://drumvault-aaron.vercel.app/
   https://drumvault-aaron.vercel.app/index.html
   https://aarondanoob.github.io/drumvault-beta/
   https://aarondanoob.github.io/drumvault-beta/index.html
   http://localhost:3000/
   http://localhost:3000/index.html
   ```

---

## Workflow

Browse a kit, preview it without losing your place, check its key and BPM, and publish your own sounds when they are ready. Audio analysis stays in the browser and uploaded files remain under the project's storage rules.

## Deployment

Deploy changes to Vercel production:

```bash
npx vercel --prod
```

Live Production URL: [**drumvault-aaron.vercel.app**](https://drumvault-aaron.vercel.app/#/)

---

<div align="center">

Built for music producers, beatmakers, and sound designers.

[**Launch DrumVault**](https://drumvault-aaron.vercel.app/#/)

</div>
