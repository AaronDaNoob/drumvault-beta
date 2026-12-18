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
| Persistent bottom audio player with multi-track demo queue | 100% in-browser audio analysis with zero server uploads | Dual-source releases: upload ZIPs or link Google Drive / Dropbox | Custom producer profiles with social links and follow network |
| Live category filters with real-time counters & search | Dual engines: Essentia.js WASM + built-in harmonic detector | Built-in canvas square cropper for cover art & avatars | Dynamic topbar avatar with Google OAuth seed & protection |
| Sort by newest releases or most downloaded kits | Loop-region key detection, time-stretching & BPM matching | Draft autosave, kit edit modal & private storage meter | Likes, download counts, and real-time community engagement |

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

### Producer Profiles & Auth Safety
- **Google OAuth via Supabase**: Seamless sign-in with automatic profile creation.
- **Protected Profile Persistence**: Google account metadata seeds new profiles on signup, but custom display names, bios, usernames, social links, and uploaded avatars are strictly protected from being overwritten on subsequent logins.
- **Social Integration**: Add links for SoundCloud, Instagram, and YouTube.
- **Community Networking**: Follow/unfollow producers and like kits with real-time UI updates and follower/following explorer modals.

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
│   └── index.html               # Unified static single-page app (UI, styles, router, audio player, analyzer)
├── supabase-schema.sql          # Core tables, RLS policies, RPCs, and storage bucket security
├── supabase-external-url-migration.sql # Migration for external cloud download links
├── supabase-profile-safety.sql  # Safe profile seeding function (ON CONFLICT DO NOTHING)
├── vercel.json                  # Static routing configuration for Vercel
└── package.json                 # Local tooling and scripts
```

| Component | Technology | Purpose |
|---|---|---|
| **Frontend** | Vanilla JS / HTML5 / CSS3 | Zero-bundle SPA with client-side hash routing (`#/`, `#/kit/:id`, `#/producers`, `#/dashboard`, `#/analyzer`) |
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
   - [`supabase-external-url-migration.sql`](./supabase-external-url-migration.sql) — Support for external download URLs
   - [`supabase-profile-safety.sql`](./supabase-profile-safety.sql) — Safe user trigger preventing OAuth metadata overwrites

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

## Current Project Focus

DrumVault brings discovery, private audio analysis, and producer publishing into one focused workspace while keeping sound files and key/BPM processing close to the creator.

## Producer Workflow

Find a sound, audition it without losing your place, inspect its musical identity, and publish your own kit when inspiration turns into a release. DrumVault keeps discovery and creation in the same loop.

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
