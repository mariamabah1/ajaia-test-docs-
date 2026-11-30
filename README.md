# Ajaia Docs

A lightweight collaborative document editor built for the Ajaia engineering exercise. The product focuses on the core loop: create a document, write and format content, persist it, import existing notes, and share it with a teammate.

## Features

- Create, rename, edit, and delete documents.
- Rich-text formatting: bold, italic, underline, paragraph styles, headings, and ordered/unordered lists.
- Debounced autosave with save-state feedback.
- Import `.txt` and `.md` files as new editable documents (maximum 1 MB).
- Share documents with seeded users as `editor` or `viewer`.
- Owned and shared document views, search, recent documents, and demo-account switching.
- Server-side access checks for reads, edits, sharing, and deletion.
- SQLite persistence; data survives browser refreshes and server restarts when the database file is on a persistent disk.
- Automated authorization-policy tests using Node's built-in test runner.

## Requirements

- Node.js 22.5 or newer (the project uses Node's built-in `node:sqlite` module).
- No package installation is required; the application uses Node.js built-ins only.

## Run locally

```bash
cd ajaia-docs
cp .env.example .env
node server.js
```

Open [http://localhost:3000](http://localhost:3000). The database is created automatically at `.data/ajaia.sqlite` and seeded with demo accounts and a welcome document.

For automatic server restart during development:

```bash
npm run dev
```

Run the test suite and syntax checks:

```bash
npm test
npm run check
```

## Demo accounts

There are no passwords in this exercise build. Select an account from the sign-in screen or use the profile menu to switch users.

| Name | Email | Intended test |
|---|---|---|
| Mariama Bah | `mariama@ajaia.demo` | Document owner; starts with a welcome document |
| Maya Johnson | `maya@ajaia.demo` | Seeded editor on the welcome document |
| Alex Chen | `alex@ajaia.demo` | Can be invited as editor or viewer |

Suggested sharing walkthrough: sign in as Nene, open the welcome document, invite `alex@ajaia.demo` as Viewer, switch to Alex from the profile menu, and confirm the document opens read-only. Then switch back to Nene and change Alex to Editor or remove access.

## Supported imports

The import flow accepts `.txt` and `.md` files up to 1 MB. Markdown headings (`#`, `##`, `###`) are mapped to document headings. Other lines are imported as paragraphs; simple Markdown bullet markers are preserved as bullet characters. Images, tables, embedded media, and full Markdown parsing are intentionally out of scope.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `SESSION_SECRET` | local development value | HMAC signing secret for the demo session cookie; set a long random value outside local development |
| `DATABASE_PATH` | `./.data/ajaia.sqlite` | SQLite database location |

The server reads a local `.env` file with a small built-in parser; no dotenv dependency is needed. Existing environment variables take precedence.

## Deployment

The app is a single Node HTTP service and can run on a Node-compatible host such as Render. Set the start command to `npm start`, use Node 22.5+, and configure `SESSION_SECRET` to a long random value. Set `DATABASE_PATH` to a writable location on a persistent disk if the host supports one.

**Persistence note:** SQLite is durable locally and on a host with persistent disk storage. Some free web-service plans use ephemeral filesystems, which can reset the database on redeploy or instance replacement. For a production deployment, move the data layer to managed PostgreSQL (or another durable managed database) and add migrations/backups. Do not present an ephemeral deployment as durable production storage.

A deployment URL is intentionally not fabricated in this repository. Publishing requires access to the submitter's hosting account and environment configuration.

## Security and scope notes

- Authentication is intentionally mocked with three seeded demo identities, as permitted by the exercise. It is not production identity verification; anyone with access to the demo can switch identities.
- Session cookies are HttpOnly and SameSite=Lax, and are HMAC-signed. Set a unique `SESSION_SECRET` before deployment and serve over HTTPS.
- The server enforces owner/editor/viewer permissions independently of UI state. Viewers cannot edit; only owners can invite, revoke access, or delete.
- Rich-text input is normalized through a small HTML allowlist before persistence. This is a deliberately small formatting surface, not a replacement for a mature editor sanitization pipeline.
- The editor uses the browser's native `contenteditable` and formatting commands to keep the build dependency-free. A larger product should use a maintained editor framework and stronger document schema validation.

## Project structure

```text
ajaia-docs/
├── server.js              # HTTP server, API routes, SQLite persistence, session handling
├── lib/permissions.js     # Central authorization policy
├── public/
│   ├── index.html         # App shell and accessible UI structure
│   ├── styles.css         # Responsive product styling
│   └── app.js             # Client state, editor, autosave, sharing, import flows
├── tests/permissions.test.js
├── docs/                  # Architecture, AI workflow, walkthrough materials
├── README.md
└── SUBMISSION.md
```
