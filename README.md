<div align="center">

# DrumVault

**A focused producer marketplace for soundkits, audio utilities, and producer community.**

Discover, preview, download, and publish drumkits, soundkits, beat packs, presets, samples, and stems. Analyze keys and BPM locally, follow producers, and chat in Discord-style direct messages.

[**Launch Live App**](https://drumvault-aaron.vercel.app/#/) · [Explore Sounds](https://drumvault-aaron.vercel.app/#/) · [Key & BPM Analyzer](https://drumvault-aaron.vercel.app/#/analyzer) · [Producers](https://drumvault-aaron.vercel.app/#/producers) · [Messages](https://drumvault-aaron.vercel.app/#/messages)

</div>

---

## Features

### Catalog and Audio
- Category filters, producer search, empty states, and newest/download/price sorting.
- Persistent bottom audio player with queue, play/pause, seek, volume, mute, and loading/error states.
- Multi-track demo previews with signed private audio URLs.
- Secure free-kit downloads using signed archive URLs and download counters.
- Live visitor metrics with total visits and active sessions.

### Key & BPM Analyzer
- 100% in-browser audio analysis; source files are not uploaded.
- Essentia.js WASM and built-in harmonic detection engines.
- Loop-region key detection, Camelot notation, tempo matching, time stretching, and waveform controls.

### Producer Studio
- ZIP publishing with client-side archive safety checks and size limits.
- External source links for hosted releases.
- Square cover/avatar cropper, upload draft autosave, visibility controls, edit/delete actions, and storage stats.
- Responsive producer cards with non-overlapping names, handles, bio clamping, aligned actions, and consistent stats rows.
- Google OAuth profiles, protected profile data, social links, follow/unfollow, likes, and follower/following views.

### Direct Messaging (`#/messages`)
- Duplicate-free 1-on-1 conversations from producer cards, producer profiles, kit pages, or the Messages header button.
- Responsive two-pane inbox with mobile conversation/thread switching and conversation search.
- Custom muted search clear button with no browser blue cancel icon.
- Optimistic sends, failed-send retry, plain-text XSS-safe rendering, and cached local fallback when a cloud request is temporarily unavailable.
- Presence statuses: **Online**, **DND**, and **Invisible**. DND suppresses unread badges; Invisible appears offline, hides visible activity, and suppresses remote Seen receipts.
- Relative `Last online` labels and `Sent` / `Seen` receipts.
- Emoji reactions (`❤️`, `🔥`, `😂`, `👍`, `😮`, plus picker), reaction pills, optimistic toggling on sent and received messages, Supabase RPC sync, and local persistence fallback.
- Sender-only message deletion with a `Message deleted by sender` placeholder.
- Supabase Realtime subscriptions plus visibility-aware polling for reliable cross-tab updates.

### Security and Reliability
- Supabase Row Level Security for profiles, kits, messages, conversation membership, storage, reactions, and read state.
- Private demo/archive/message media buckets with signed access patterns.
- HTTP security headers in Vercel configuration.
- Route race protection, audio/probe cleanup, safe URL handling, ZIP path validation, and upload validation.

---

## Architecture

```text
drumvault/
├── public/
│   ├── index.html               # Vanilla SPA, routes, UI, audio player, analyzer, DM UI
│   └── js/messages-service.js   # DM store, presence, receipts, reactions, local/cloud sync
├── tests/
│   ├── catalog.test.mjs         # Catalog helpers and upload validation tests
│   └── messages.test.mjs        # DM, presence, receipt, reaction, and persistence tests
├── supabase-schema.sql          # Core schema, RLS, RPCs, storage policies
├── supabase-messaging.sql       # DM tables, reactions, presence, RLS, and Realtime setup
├── supabase-visitor-metrics.sql # Visit/session tracking tables
├── supabase-profile-safety.sql  # Safe profile seeding trigger
├── supabase-external-url-migration.sql
├── vercel.json                  # Static routing and security headers
└── package.json
```

| Area | Technology |
|---|---|
| Frontend | Vanilla JavaScript, HTML5, CSS3, hash routing |
| Hosting | Vercel |
| Auth | Supabase Auth / Google OAuth |
| Database | Supabase Postgres with Row Level Security |
| Storage | Supabase Storage (`covers`, `demos`, `archives`, `message-media`) |
| Analysis | Web Audio API, Web Workers, Essentia.js WASM |

---

## Getting Started

```bash
git clone https://github.com/AaronDaNoob/drumvault-beta.git
cd drumvault-beta
npm run dev
```

Open `http://localhost:3000`. DrumVault is static and has no production bundling step.

### Supabase setup

Run these migrations in Supabase SQL Editor:

1. [`supabase-schema.sql`](./supabase-schema.sql)
2. [`supabase-visitor-metrics.sql`](./supabase-visitor-metrics.sql)
3. [`supabase-messaging.sql`](./supabase-messaging.sql)
4. [`supabase-external-url-migration.sql`](./supabase-external-url-migration.sql)
5. [`supabase-profile-safety.sql`](./supabase-profile-safety.sql)

The messaging migration creates conversations, participants, messages, reactions, presence fields, RLS policies, Realtime publication, and the private `message-media` bucket for future image/audio attachment support.

### Tests

```bash
npm test
```

The repository currently has no separate `lint`, `typecheck`, or `build` scripts because it is a static Vanilla JS application.

### OAuth redirect URLs

```text
https://drumvault-aaron.vercel.app/
https://drumvault-aaron.vercel.app/index.html
https://aarondanoob.github.io/drumvault-beta/
https://aarondanoob.github.io/drumvault-beta/index.html
http://localhost:3000/
http://localhost:3000/index.html
```

---

## Deployment

```bash
npx vercel --prod
```

Production: [drumvault-aaron.vercel.app](https://drumvault-aaron.vercel.app/#/)

---

<div align="center">
Built for producers, beatmakers, and sound designers.
</div>
