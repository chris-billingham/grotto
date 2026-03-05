# Grotto

A networked knowledge management tool built on [ATProtocol](https://atproto.com). Write notes in Markdown, connect them with wikilinks, and publish to the open social web.

Grotto is like [Obsidian](https://obsidian.md) — local-first, Markdown-based, with bidirectional links and a graph view — but with a key difference: your published notes live on the [AT Protocol](https://atproto.com), the open protocol behind [Bluesky](https://bsky.app). This means your knowledge graph is portable, self-authenticating, and can connect to other people's notes across the network.

## How It Works

Notes in Grotto are **public by default**. When you write a note it is published to your ATProtocol [Personal Data Server](https://atproto.com/guides/overview) (PDS), where it becomes part of the open network — discoverable, linkable, and portable. You own the data; it lives in your PDS, signed with your keys, and you can move it to another provider at any time.

You can mark any note as **private**. Private notes are stored exclusively in your browser's local database. They never touch any server, ever. There is no halfway state.

Under the hood, each note is represented as a set of typed **blocks** (paragraphs, headings, code blocks, images, embeds) stored as individual ATProtocol records. This enables granular sync, rich content types, and collaborative editing — while the editing experience on the surface is just writing Markdown.

## Features

**Current (Phase 1 — Local-First MVP)**
- Markdown editor powered by CodeMirror 6 (the same engine Obsidian uses)
- `[[Wikilinks]]` with autocomplete and backlink tracking
- Live preview (source / preview / split modes)
- Interactive graph view of your notes and connections
- Public / private toggle per note
- Full-text search and tag filtering
- Import from and export to Obsidian vaults
- Works entirely offline — no account required

**Planned**
- ATProtocol publishing and sync (Phase 2)
- Cross-user backlinks and federated graph (Phase 3)
- Real-time collaborative editing via CRDTs (Phase 4)
- Bluesky sharing and Leaflet interop (Phase 5)

See [DEVELOPMENT_PLAN.md](./docs/DEVELOPMENT_PLAN.md) for the full roadmap.

## Quick Start

### Prerequisites

- [Node.js](https://nodejs.org) 20+
- [pnpm](https://pnpm.io) 9+

### Install and Run

```bash
git clone https://github.com/yourorg/grotto.git
cd grotto
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

No account is needed for local-only usage. To publish notes to ATProtocol, click "Sign in" and authenticate with your Bluesky or ATProtocol handle.

### Run Tests

```bash
# Unit and integration tests
pnpm test

# End-to-end tests
pnpm test:e2e

# Type checking
pnpm typecheck

# Lint
pnpm lint
```

## Project Structure

```
grotto/
├── apps/
│   ├── web/                  # Next.js client application
│   │   ├── app/              # App Router pages and layouts
│   │   ├── components/       # React components
│   │   │   ├── editor/       # CodeMirror editor and toolbar
│   │   │   ├── graph/        # D3.js graph view
│   │   │   ├── sidebar/      # Note list, search, tags
│   │   │   └── ui/           # Shared UI primitives
│   │   ├── lib/              # Client-side services
│   │   │   ├── publish.ts    # PDS publish/sync service
│   │   │   └── auth.ts       # OAuth session management
│   │   └── tests/
│   │       ├── unit/
│   │       └── e2e/          # Playwright tests
│   │
│   └── appview/              # AppView server (firehose consumer + API)
│       ├── src/
│       │   ├── indexer.ts    # Firehose subscription and record indexing
│       │   ├── api.ts        # Public read API
│       │   └── db/           # PostgreSQL schema and queries (Drizzle)
│       └── tests/
│
├── packages/
│   ├── core/                 # Shared data models and utilities
│   │   ├── src/
│   │   │   ├── models/       # Document, Block, Link interfaces
│   │   │   ├── store/        # NoteStore (IndexedDB via Dexie.js)
│   │   │   ├── markdown/     # Parser (MD → blocks) and serialiser (blocks → MD)
│   │   │   └── wikilinks/    # Extraction, resolution, rename propagation
│   │   └── tests/
│   │
│   └── lexicons/             # ATProtocol Lexicon definitions
│       ├── app.yourtool.note.document.json
│       ├── app.yourtool.note.block.json
│       ├── app.yourtool.note.link.json
│       ├── app.yourtool.note.vault.json
│       └── generated/        # TypeScript types from `lex build`
│
├── docs/
│   ├── DEVELOPMENT_PLAN.md   # Detailed phased build plan with tests
│   ├── ARCHITECTURE.md       # Technical deep dive
│   └── RESEARCH.md           # ATProtocol research and prior art
│
├── turbo.json
├── pnpm-workspace.yaml
└── README.md
```

## Architecture

### Data Model

Every note is composed of three record types, mirroring the ATProtocol Lexicon design:

| Record | Purpose | Storage |
|---|---|---|
| **Document** | Envelope: title, tags, frontmatter, visibility, timestamps | IndexedDB + PDS |
| **Block** | Content unit: paragraph, heading, code, image, embed, etc. | IndexedDB + PDS |
| **Link** | Directed connection between two documents, with optional context | IndexedDB + PDS |

Private notes (and their blocks and links) exist only in IndexedDB. Public notes are mirrored to the user's PDS as ATProtocol records and broadcast to the network via the firehose.

### Privacy Model

```
┌─────────────────────────────────────────────────────┐
│                    User's Browser                    │
│                                                     │
│  ┌─────────────┐    ┌──────────────────────────┐   │
│  │   Private    │    │         Public            │   │
│  │   Notes      │    │         Notes             │   │
│  │             │    │                            │   │
│  │  IndexedDB   │    │  IndexedDB ──► PDS ──► Network│
│  │  ONLY        │    │  (local)    (publish)  (firehose)│
│  │             │    │                            │   │
│  │  No network  │    │  Synced on save           │   │
│  │  No PDS      │    │  Deletable (unpublish)    │   │
│  │  No firehose │    │  Portable (migrate PDS)   │   │
│  └─────────────┘    └──────────────────────────┘   │
│                                                     │
└─────────────────────────────────────────────────────┘
```

This boundary is enforced at the `NoteStore` level. The publish service refuses to operate on documents with `visibility: "private"`. A regression test in CI verifies that private notes produce exactly zero network requests under all operations.

### Technology Stack

| Layer | Technology |
|---|---|
| Language | TypeScript (strict mode, full stack) |
| Framework | Next.js (App Router) |
| Editor | CodeMirror 6 (Markdown mode + live preview) |
| Local DB | IndexedDB via Dexie.js |
| ATProtocol | `@atproto/lex`, `@atproto/oauth-client-browser` |
| AppView DB | PostgreSQL + Drizzle ORM |
| Graph | D3.js (force-directed layout) |
| Collaboration | Yjs (CRDT) |
| Testing | Vitest + Playwright |
| Monorepo | Turborepo + pnpm workspaces |

## Development

### Working on the Project

Grotto is built in phases. See [DEVELOPMENT_PLAN.md](./docs/DEVELOPMENT_PLAN.md) for the full breakdown, but the short version:

| Phase | Focus | ATProtocol? |
|---|---|---|
| 1 | Local editor, blocks, wikilinks, graph, import/export | No |
| 2 | OAuth, PDS publish/sync, AppView, public note pages | Yes |
| 3 | Cross-user backlinks, federated graph, discovery | Yes |
| 4 | Collaborative editing, CRDT sync, presence | Yes |
| 5 | Bluesky integration, Leaflet interop, community Lexicons | Yes |

Phase 1 works entirely offline with no ATProtocol dependency. This is intentional — the editing experience must stand on its own.

### Working with Lexicons

The ATProtocol Lexicon definitions live in `packages/lexicons/`. To regenerate TypeScript types after modifying a Lexicon:

```bash
cd packages/lexicons
lex build
```

This requires the `@atproto/lex` CLI, installed globally:

```bash
npm install -g @atproto/lex
```

### Setting Up a Local PDS for Development

For Phase 2+ development, you'll need a local ATProtocol PDS. The simplest option is the Bluesky reference PDS:

```bash
# Clone and run the reference PDS
git clone https://github.com/bluesky-social/atproto.git
cd atproto
make run-dev-pds
```

Then configure the app to point to `http://localhost:2583` as the PDS endpoint.

### Environment Variables

```bash
# .env.local (apps/web)
NEXT_PUBLIC_PDS_URL=https://bsky.social       # Default PDS (override for local dev)
NEXT_PUBLIC_APPVIEW_URL=http://localhost:4000  # AppView server

# .env (apps/appview)
DATABASE_URL=postgresql://localhost:5432/grotto
FIREHOSE_URL=wss://bsky.network               # Relay firehose endpoint
```

## ATProtocol Ecosystem

Grotto is part of the broader ATProtocol ecosystem (sometimes called the "ATmosphere"). Related projects and communities:

- **[Leaflet](https://leaflet.pub)** — Collaborative publishing on ATProtocol. Grotto aims for Lexicon compatibility with Leaflet's block-based document model.
- **[WhiteWind](https://whtwnd.com)** — Markdown blogging on ATProtocol. A simpler single-record model that Grotto can interop with.
- **[Lexicon Community](https://github.com/lexicon-community)** — Community-governed shared Lexicons. Grotto's Lexicons may be contributed here.
- **[KGNotes Working Group](https://myhub.ai/items/knowledge-graph-notes-lexicon)** — An initiative to define a Lexicon specifically for knowledge graphs and digital gardens on ATProtocol.
- **[Lexicon Store](https://lexicon.store)** — A registry for discovering published ATProtocol Lexicons.

## Contributing

Contributions are welcome. Before starting work on a significant change, please open an issue to discuss the approach.

### Guidelines

- Follow the existing code style (enforced by ESLint + Prettier).
- Write tests for new functionality. Every stage in the development plan has explicit test cases — use them as a reference for the level of coverage expected.
- **Never write private note content to any network destination.** If your change touches the publish or sync layer, verify that the privacy invariant holds.
- Keep Lexicon changes backwards-compatible. If a breaking change is needed, discuss it in an issue first.

### Running CI Locally

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
```

All four must pass before a PR will be reviewed.

## Licence

[MIT](./LICENCE)

## Acknowledgements

Grotto builds on ideas and work from many projects and people:

- The [Obsidian](https://obsidian.md) team, for proving that Markdown + wikilinks + graph is a powerful knowledge model.
- The [ATProtocol](https://atproto.com) team at Bluesky, for building an open protocol for user-owned data.
- The [Leaflet](https://leaflet.pub) team at Hyperlink Academy, for pioneering block-based publishing on ATProtocol.
- [Boris Mann](https://bsky.app/profile/bmann.dev) and the KGNotes working group, for pushing the idea of knowledge graphs on ATProtocol.
- The [Lexicon Community](https://github.com/lexicon-community), for working towards shared, interoperable schemas.
