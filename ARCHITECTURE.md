# Architecture and Product Decisions

## Product slice

I optimized for a complete, testable document lifecycle rather than broad feature coverage. The primary workflow is: select a demo identity → create/open a document → edit and format → autosave → share with a teammate → verify the recipient's permissions. File import is included as a second entry point into that same workflow.

## System overview

```mermaid
flowchart TD
  A[Browser UI] -->|HTTP JSON API| B[Node.js HTTP server]
  B --> C[Session verification]
  B --> D[Authorization policy]
  D --> E[(SQLite database)]
  E --> F[Users]
  E --> G[Documents]
  E --> H[Document shares]
  A --> I[contenteditable editor]
  I -->|debounced save| B
  A -->|TXT / MD import| B
```

### Runtime and persistence

The application uses a small Node.js server and Node's built-in SQLite driver. Keeping the service dependency-free reduces setup friction for reviewers and makes the full request path easy to inspect. SQLite stores users, documents, and document shares in normalized tables with foreign-key constraints. The database is created and seeded on first boot.

### Data model

- `users`: seeded demo identities (`id`, `name`, `email`, `initials`).
- `documents`: document metadata, HTML content, owner, and timestamps.
- `shares`: the relationship between a document and a recipient, with an `editor` or `viewer` role. A composite primary key prevents duplicate share records for the same user/document pair.

### Authorization

The server derives the active demo identity from a signed, HttpOnly cookie. `lib/permissions.js` defines the role policy in one place. Owners can read, edit, share, revoke access, and delete. Editors can read and edit. Viewers can read only. Unshared users receive a forbidden response. The client mirrors these permissions for usability, but the server remains authoritative.

### Editing and autosave

The editor uses `contenteditable` with a compact formatting toolbar. The browser emits an input event, the client marks the document dirty, and a 750 ms debounce batches rapid typing into a single PATCH request. The API stores a normalized subset of HTML tags and updates the modification timestamp. The UI reports saving, saved, and failed states. This is single-writer-at-a-time editing; it does not attempt operational transforms or CRDT synchronization.

### Import pipeline

The browser accepts `.txt` and `.md` files up to 1 MB, reads the file as UTF-8, and submits its name and text to the import endpoint. The server validates the extension and size, escapes imported text, maps Markdown heading markers to heading elements, and creates a new document owned by the active user. Importing as a new document avoids destructive replacement of an existing draft.

## Deliberate tradeoffs

1. **Mock authentication instead of full identity management.** The exercise explicitly permits seeded accounts. This keeps the reviewer focused on sharing behavior, but it is not secure production authentication.
2. **SQLite instead of a managed database.** It is easy to run and inspect locally with no external account. A hosted deployment must use a persistent disk or migrate to managed PostgreSQL to preserve data across host replacements.
3. **Native rich-text editing instead of a large editor framework.** The chosen formatting set is intentionally narrow. A mature editor schema, robust paste handling, and collaborative editing are follow-up work.
4. **Debounced save instead of real-time co-editing.** Autosave provides a useful single-user editing experience. Conflict resolution and simultaneous editing are excluded from this slice.
5. **Text/Markdown import only.** DOCX parsing, image uploads, attachments, and export are not required for a convincing first workflow and would increase dependency and edge-case surface.

## Reliability and validation

- API routes validate document titles, roles, import extensions, and file size.
- Access is checked on the server for every document operation.
- Imported text is HTML-escaped, and persisted editor HTML is reduced to an allowlist of formatting tags with attributes removed.
- Authorization rules have automated tests for owner, editor, viewer, and unshared-user cases.
- `npm run check` runs syntax checks and the test suite.

## Next 2–4 hours

1. Replace demo identity switching with Supabase Auth or another real identity provider.
2. Move SQLite persistence to managed PostgreSQL for reliable hosted storage; add schema migrations.
3. Replace `contenteditable` with Tiptap and validate content against a structured document schema.
4. Add optimistic concurrency/version checks to prevent one editor overwriting another editor's newer save.
5. Add an end-to-end browser test for create → edit → refresh → share → viewer restriction.
