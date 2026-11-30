# Walkthrough Video Script (3–5 minutes)

Use the deployed application for the final recording. Keep the video unlisted and replace `docs/WALKTHROUGH_URL.txt` with the actual URL.

## 0:00–0:30 — Product intent

"I built Ajaia Docs as a deliberately focused collaborative document workspace. I prioritized the core document lifecycle: creating, editing, saving, importing, and sharing. I kept the scope narrow so the main workflow could be exercised end to end."

## 0:30–1:30 — Create and edit

- Sign in as Mariama Bah.
- Open the welcome document.
- Rename it.
- Demonstrate bold, italic, underline, a heading, and a list.
- Type a sentence and show the autosave indicator settle on **All changes saved**.
- Refresh the page and show the content remains.

Suggested narration: "The editor uses a compact contenteditable surface. Input is debounced, so rapid typing is batched into a PATCH request instead of sending a request per keystroke. The server normalizes the allowed formatting markup and persists the updated timestamp."

## 1:30–2:00 — Import

- Return to the dashboard.
- Click Import and choose a small `.txt` or `.md` file.
- Open the newly created document.

Suggested narration: "I chose import-as-new-document to avoid accidentally overwriting an existing draft. The API validates the extension and file size, escapes source text, and maps Markdown heading markers to editor headings."

## 2:00–3:15 — Sharing and access control

- Open a document owned by Nene.
- Share it with `alex@ajaia.demo` as Viewer.
- Switch to Alex using the profile menu.
- Open the shared document and show that editing is disabled.
- Switch back to Nene and optionally change Alex to Editor.

Suggested narration: "The UI reflects the role, but authorization is enforced on the server. Owners can manage sharing and delete. Editors can edit content. Viewers can read only. The permission policy is isolated and covered by automated tests."

## 3:15–4:00 — Engineering choices and tradeoffs

"I used Node's built-in HTTP server and SQLite to keep setup dependency-free and easy to inspect. The tradeoff is that the demo login is mocked, and a hosted deployment needs persistent disk storage or a move to managed PostgreSQL. I deliberately left out simultaneous editing and version history rather than imply those features exist."

## 4:00–4:30 — AI workflow and close

"I used ChatGPT to help break down the brief, draft implementation pieces, and design tests and documentation. I reviewed the generated output, narrowed the feature set, and verified the permission behavior with automated tests and API smoke tests. With another iteration, I would add real authentication, a managed database, and concurrency handling."
