const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { URL } = require('node:url');
const { resolveRole } = require('./lib/permissions');

// Minimal .env loader keeps local setup dependency-free. Existing process env wins.
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(['\"])(.*)\1$/, '$2');
  }
}

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DB_PATH = process.env.DATABASE_PATH || path.join(ROOT, '.data', 'ajaia.sqlite');
const SESSION_SECRET = process.env.SESSION_SECRET || 'local-development-secret-change-before-deploy';
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, initials TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL DEFAULT '',
    owner_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS shares (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('editor','viewer')),
    created_at TEXT NOT NULL,
    PRIMARY KEY(document_id, user_id)
  );
`);

const seedUsers = [
  { id: 'mariama', name: 'Mariama Bah', email: 'mariama@ajaia.demo', initials: 'MB' },
  { id: 'maya', name: 'Maya Johnson', email: 'maya@ajaia.demo', initials: 'MJ' },
  { id: 'alex', name: 'Alex Chen', email: 'alex@ajaia.demo', initials: 'AC' }
];
const insertUser = db.prepare('INSERT OR IGNORE INTO users (id,name,email,initials) VALUES (?,?,?,?)');
for (const u of seedUsers) insertUser.run(u.id, u.name, u.email, u.initials);
if (db.prepare('SELECT COUNT(*) AS count FROM documents').get().count === 0) {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO documents (id,title,content,owner_id,created_at,updated_at) VALUES (?,?,?,?,?,?)')
    .run(id, 'Welcome to Ajaia Docs', '<h1>Make space for good ideas.</h1><p>Welcome to your collaborative workspace. Create a document, shape your thinking, and bring teammates into the work.</p><h2>What you can do</h2><ul><li>Write and format documents with a simple rich-text editor.</li><li>Import existing notes from a <strong>.txt</strong> or <strong>.md</strong> file.</li><li>Share a document with a teammate as an editor or viewer.</li></ul><p>Your changes are saved automatically as you work.</p>', 'mariama', now, now);
  db.prepare('INSERT INTO shares (document_id,user_id,role,created_at) VALUES (?,?,?,?)').run(id, 'maya', 'editor', now);
}

function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('hex');
}
function sessionUser(req) {
  const raw = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('ajaia_session='));
  if (!raw) return null;
  const token = decodeURIComponent(raw.slice('ajaia_session='.length));
  const dot = token.lastIndexOf('.');
  if (dot < 0) return null;
  const userId = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = sign(userId);
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  return db.prepare('SELECT id,name,email,initials FROM users WHERE id=?').get(userId) || null;
}
function send(res, status, data, headers = {}) {
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': typeof data === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
function readBody(req, limit = 1_500_000) {
  return new Promise((resolve, reject) => {
    let body = ''; let size = 0;
    req.on('data', chunk => { size += chunk.length; if (size > limit) { reject(Object.assign(new Error('Request is too large.'), { status: 413 })); req.destroy(); return; } body += chunk; });
    req.on('end', () => { try { resolve(body ? JSON.parse(body) : {}); } catch { reject(Object.assign(new Error('Invalid JSON body.'), { status: 400 })); } });
    req.on('error', reject);
  });
}
function cleanHtml(input) {
  let html = String(input || '').slice(0, 500_000);
  html = html.replace(/<(script|style|iframe|object|embed|svg|math)[\s\S]*?<\/\1\s*>/gi, '');
  const allowed = new Set(['p','br','strong','b','em','i','u','h1','h2','h3','ul','ol','li','blockquote','div']);
  html = html.replace(/<\/?([a-z0-9-]+)(?:\s[^>]*)?>/gi, (tag, name) => {
    const n = name.toLowerCase();
    if (!allowed.has(n)) return '';
    return tag.startsWith('</') ? `</${n}>` : `<${n}>`;
  });
  return html;
}
function documentAccess(docId, userId) {
  const doc = db.prepare('SELECT * FROM documents WHERE id=?').get(docId);
  if (!doc) return { error: 'Document not found.', status: 404 };
  const share = db.prepare('SELECT role FROM shares WHERE document_id=? AND user_id=?').get(docId, userId);
  const role = resolveRole(doc.owner_id, userId, share?.role || null);
  if (!role) return { error: 'You do not have access to this document.', status: 403 };
  return { doc, role };
}
function publicDoc(doc, currentUserId) {
  const owner = db.prepare('SELECT id,name,email,initials FROM users WHERE id=?').get(doc.owner_id);
  const share = doc.owner_id === currentUserId ? null : db.prepare('SELECT role FROM shares WHERE document_id=? AND user_id=?').get(doc.id, currentUserId);
  const count = db.prepare('SELECT COUNT(*) AS count FROM shares WHERE document_id=?').get(doc.id).count;
  return { id: doc.id, title: doc.title, content: doc.content, owner, role: doc.owner_id === currentUserId ? 'owner' : share.role, shared: count > 0, updatedAt: doc.updated_at, createdAt: doc.created_at };
}
async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);
  if (req.method === 'GET' && pathname === '/health') return send(res, 200, { status: 'ok' });
  if (req.method === 'GET' && pathname === '/api/users') return send(res, 200, seedUsers.map(({id,name,email,initials}) => ({id,name,email,initials})));
  if (req.method === 'POST' && pathname === '/api/login') {
    const body = await readBody(req);
    const user = db.prepare('SELECT id,name,email,initials FROM users WHERE id=?').get(String(body.userId || ''));
    if (!user) return send(res, 400, { error: 'Choose a valid demo account.' });
    const token = `${user.id}.${sign(user.id)}`;
    return send(res, 200, { user }, { 'Set-Cookie': `ajaia_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}` });
  }
  if (req.method === 'POST' && pathname === '/api/logout') return send(res, 200, { ok: true }, { 'Set-Cookie': 'ajaia_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' });
  if (pathname.startsWith('/api/')) {
    const user = sessionUser(req);
    if (!user) return send(res, 401, { error: 'Please choose a demo account to continue.' });
    if (req.method === 'GET' && pathname === '/api/me') return send(res, 200, { user });
    if (req.method === 'GET' && pathname === '/api/documents') {
      const docs = db.prepare(`SELECT DISTINCT d.* FROM documents d LEFT JOIN shares s ON s.document_id=d.id WHERE d.owner_id=? OR s.user_id=? ORDER BY d.updated_at DESC`).all(user.id, user.id);
      return send(res, 200, docs.map(d => publicDoc(d, user.id)));
    }
    if (req.method === 'POST' && pathname === '/api/documents') {
      const body = await readBody(req);
      const title = String(body.title || 'Untitled document').trim().slice(0, 120) || 'Untitled document';
      const id = crypto.randomUUID(); const now = new Date().toISOString();
      db.prepare('INSERT INTO documents (id,title,content,owner_id,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(id, title, '<p></p>', user.id, now, now);
      return send(res, 201, publicDoc(db.prepare('SELECT * FROM documents WHERE id=?').get(id), user.id));
    }
    const match = pathname.match(/^\/api\/documents\/([0-9a-f-]+)(?:\/(share))?$/i);
    if (match) {
      const [, id, action] = match;
      const access = documentAccess(id, user.id);
      if (access.error) return send(res, access.status, { error: access.error });
      if (action === 'share' && req.method === 'GET') {
        if (access.role !== 'owner') return send(res, 403, { error: 'Only the owner can manage sharing.' });
        const shares = db.prepare('SELECT u.id,u.name,u.email,u.initials,s.role,s.created_at AS createdAt FROM shares s JOIN users u ON u.id=s.user_id WHERE s.document_id=? ORDER BY s.created_at').all(id);
        return send(res, 200, { owner: db.prepare('SELECT id,name,email,initials FROM users WHERE id=?').get(access.doc.owner_id), shares, users: seedUsers.filter(u => u.id !== access.doc.owner_id) });
      }
      if (action === 'share' && req.method === 'POST') {
        if (access.role !== 'owner') return send(res, 403, { error: 'Only the owner can manage sharing.' });
        const body = await readBody(req);
        const target = db.prepare('SELECT id FROM users WHERE email=? COLLATE NOCASE').get(String(body.email || '').trim());
        if (!target) return send(res, 404, { error: 'No demo user exists with that email address.' });
        if (target.id === user.id) return send(res, 400, { error: 'You already own this document.' });
        const role = body.role === 'viewer' ? 'viewer' : 'editor';
        db.prepare('INSERT INTO shares (document_id,user_id,role,created_at) VALUES (?,?,?,?) ON CONFLICT(document_id,user_id) DO UPDATE SET role=excluded.role').run(id, target.id, role, new Date().toISOString());
        return send(res, 200, { ok: true, user: db.prepare('SELECT id,name,email,initials FROM users WHERE id=?').get(target.id), role });
      }
      if (action === 'share' && req.method === 'DELETE') {
        if (access.role !== 'owner') return send(res, 403, { error: 'Only the owner can manage sharing.' });
        const body = await readBody(req);
        db.prepare('DELETE FROM shares WHERE document_id=? AND user_id=?').run(id, String(body.userId || ''));
        return send(res, 200, { ok: true });
      }
      if (!action && req.method === 'GET') return send(res, 200, publicDoc(access.doc, user.id));
      if (!action && req.method === 'PATCH') {
        if (access.role === 'viewer') return send(res, 403, { error: 'You have view-only access.' });
        const body = await readBody(req);
        const title = body.title === undefined ? access.doc.title : String(body.title).trim().slice(0, 120) || 'Untitled document';
        const content = body.content === undefined ? access.doc.content : cleanHtml(body.content);
        const now = new Date().toISOString();
        db.prepare('UPDATE documents SET title=?,content=?,updated_at=? WHERE id=?').run(title, content, now, id);
        return send(res, 200, publicDoc(db.prepare('SELECT * FROM documents WHERE id=?').get(id), user.id));
      }
      if (!action && req.method === 'DELETE') {
        if (access.role !== 'owner') return send(res, 403, { error: 'Only the owner can delete this document.' });
        db.prepare('DELETE FROM documents WHERE id=?').run(id);
        return send(res, 200, { ok: true });
      }
    }
    if (req.method === 'POST' && pathname === '/api/import') {
      const body = await readBody(req, 2_000_000);
      const filename = String(body.filename || 'import.txt');
      const extension = path.extname(filename).toLowerCase();
      if (!['.txt', '.md'].includes(extension)) return send(res, 415, { error: 'Only .txt and .md files are supported.' });
      const raw = String(body.content || '');
      if (Buffer.byteLength(raw, 'utf8') > 1_000_000) return send(res, 413, { error: 'Files must be smaller than 1 MB.' });
      const html = raw.split(/\r?\n/).map(line => {
        const safe = escapeHtml(line);
        if (extension === '.md' && /^###\s/.test(line)) return `<h3>${escapeHtml(line.replace(/^###\s/, ''))}</h3>`;
        if (extension === '.md' && /^##\s/.test(line)) return `<h2>${escapeHtml(line.replace(/^##\s/, ''))}</h2>`;
        if (extension === '.md' && /^#\s/.test(line)) return `<h1>${escapeHtml(line.replace(/^#\s/, ''))}</h1>`;
        if (extension === '.md' && /^[-*]\s/.test(line)) return `<p>• ${escapeHtml(line.replace(/^[-*]\s/, ''))}</p>`;
        return `<p>${safe || '<br>'}</p>`;
      }).join('');
      const id = crypto.randomUUID(); const now = new Date().toISOString();
      const title = path.basename(filename, extension).slice(0, 120) || 'Imported document';
      db.prepare('INSERT INTO documents (id,title,content,owner_id,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(id, title, html, user.id, now, now);
      return send(res, 201, publicDoc(db.prepare('SELECT * FROM documents WHERE id=?').get(id), user.id));
    }
    return send(res, 404, { error: 'API route not found.' });
  }
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.resolve(PUBLIC, `.${safePath}`);
  if (!filePath.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(filePath, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    const ext = path.extname(filePath);
    const types = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.svg':'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
const server = http.createServer((req, res) => {
  Promise.resolve(handle(req, res)).catch(err => {
    if (!res.headersSent) send(res, err.status || 500, { error: err.status ? err.message : 'Something went wrong. Please try again.' });
    else res.destroy();
    if (!err.status) console.error(err);
  });
});
server.listen(PORT, () => console.log(`Ajaia Docs running at http://localhost:${PORT}`));
