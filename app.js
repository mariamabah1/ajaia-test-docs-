const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const state = { user: null, users: [], documents: [], current: null, filter: 'all', query: '', saveTimer: null, saving: false, dirty: false, sortNewest: true, importedFile: null };

function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function initials(name='') { return name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase(); }
function timeAgo(value) {
  const date = new Date(value); const seconds = Math.max(0, Math.floor((Date.now()-date.getTime())/1000));
  if (seconds < 45) return 'Just now'; if (seconds < 3600) return `${Math.floor(seconds/60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds/3600)} hr ago`; if (seconds < 604800) return `${Math.floor(seconds/86400)} days ago`;
  return date.toLocaleDateString(undefined,{month:'short',day:'numeric'});
}
function plainText(html='') { const div=document.createElement('div'); div.innerHTML=html; return (div.textContent||'').replace(/\s+/g,' ').trim(); }
function toast(message, type='success') { const node=document.createElement('div'); node.className=`toast ${type==='error'?'error':''}`; node.textContent=message; $('#toast-region').append(node); setTimeout(()=>node.remove(),3200); }
async function api(url, options={}) {
  const response=await fetch(url,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...(options.headers||{})}});
  let data={}; try{data=await response.json()}catch{}
  if(!response.ok) throw new Error(data.error||'Something went wrong.');
  return data;
}
function showModal(id) { $(`#${id}`).classList.remove('hidden'); }
function hideModal(id) { $(`#${id}`).classList.add('hidden'); }
function setUser(user) {
  state.user=user;
  $('#profile-name').textContent=user.name; $('#profile-email').textContent=user.email;
  $('#profile-avatar').textContent=user.initials; $('#top-avatar').textContent=user.initials;
  const hour=new Date().getHours(); const greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
  $('#greeting').innerHTML=`${greeting}, ${escapeHtml(user.name.split(' ')[0])}<span>.</span>`;
  $('#switch-users').innerHTML=state.users.filter(u=>u.id!==user.id).map(u=>`<button class="menu-action switch-user" data-user="${u.id}">${escapeHtml(u.name)} <small style="color:#aaa">${escapeHtml(u.email)}</small></button>`).join('');
}
async function boot() {
  try {
    state.users=await api('/api/users');
    const me=await api('/api/me'); setUser(me.user); await refreshDocuments(); showApp();
  } catch {
    $('#login-screen').classList.remove('hidden');
    $('#account-select').innerHTML=state.users.map(u=>`<option value="${u.id}">${escapeHtml(u.name)} · ${escapeHtml(u.email)}</option>`).join('');
  }
}
function showApp() { $('#login-screen').classList.add('hidden'); $('#app-shell').classList.remove('hidden'); }
async function login(userId) { const result=await api('/api/login',{method:'POST',body:JSON.stringify({userId})}); setUser(result.user); await refreshDocuments(); showApp(); toast(`Welcome back, ${result.user.name.split(' ')[0]}.`); }
async function refreshDocuments() { state.documents=await api('/api/documents'); renderDashboard(); renderRecent(); }
function visibleDocuments() {
  let docs=state.documents.filter(d=>state.filter==='all'||(state.filter==='owned'&&d.role==='owner')||(state.filter==='shared'&&d.role!=='owner'));
  if(state.query) docs=docs.filter(d=>(d.title+' '+plainText(d.content)+' '+d.owner.name).toLowerCase().includes(state.query.toLowerCase()));
  return docs.sort((a,b)=>state.sortNewest?new Date(b.updatedAt)-new Date(a.updatedAt):a.title.localeCompare(b.title));
}
function renderDashboard() {
  const docs=visibleDocuments(); $('#all-count').textContent=state.documents.length; $('#document-count').textContent=docs.length;
  $('#list-title').textContent=state.filter==='shared'?'Shared with you':state.filter==='owned'?'Your documents':'Your documents';
  $('#filter-label').textContent=state.query?`Search results for “${state.query}”`:'Recently updated';
  $('#document-grid').innerHTML=docs.map(d=>`<article class="document-card" data-doc="${d.id}" tabindex="0" role="button" aria-label="Open ${escapeHtml(d.title)}"><div class="card-top"><span class="doc-icon">▤</span><span class="access-tag ${d.role!=='owner'?'shared':''}">${d.role==='owner'?'Owned by you':`Shared · ${d.role}`}</span></div><h3 class="card-title">${escapeHtml(d.title)}</h3><p class="card-preview">${escapeHtml(plainText(d.content)||'No content yet. Start writing your ideas.')}</p><div class="card-footer"><span class="card-date">Edited ${timeAgo(d.updatedAt)}</span><span class="card-owner"><span class="mini-avatar">${escapeHtml(initials(d.owner.name))}</span>${d.role==='owner'?'You':escapeHtml(d.owner.name.split(' ')[0])}</span></div></article>`).join('');
  $('#empty-state').classList.toggle('hidden',docs.length>0); $('#document-grid').classList.toggle('hidden',docs.length===0);
}
function renderRecent() {
  const docs=[...state.documents].sort((a,b)=>new Date(b.updatedAt)-new Date(a.updatedAt)).slice(0,7);
  $('#recent-list').innerHTML=docs.map(d=>`<button class="recent-item ${state.current?.id===d.id?'selected':''}" data-doc="${d.id}" title="${escapeHtml(d.title)}"><span class="recent-file">▤</span><span class="recent-name">${escapeHtml(d.title)}</span></button>`).join('');
}
function setFilter(filter) {
  state.filter=filter; $$('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.filter===filter));
  $('#breadcrumb-current').textContent=filter==='shared'?'Shared with me':filter==='owned'?'My documents':'All documents';
  $('#dashboard-view').classList.remove('hidden'); $('#editor-view').classList.add('hidden'); renderDashboard();
}
async function createDocument() {
  try { const doc=await api('/api/documents',{method:'POST',body:JSON.stringify({title:'Untitled document'})}); state.documents.unshift(doc); await openDocument(doc.id); toast('Document created.'); }
  catch(e){toast(e.message,'error')}
}
async function openDocument(id) {
  try {
    if(state.current?.id===id) return;
    if(state.dirty) await saveDocument();
    const doc=await api(`/api/documents/${id}`); state.current=doc; state.dirty=false;
    $('#dashboard-view').classList.add('hidden'); $('#editor-view').classList.remove('hidden');
    $('#breadcrumb-current').textContent=doc.title; $('#document-title').value=doc.title; $('#editor').innerHTML=doc.content||'<p></p>';
    const isViewer=doc.role==='viewer'; $('#editor').contentEditable=String(!isViewer); $('#document-title').disabled=isViewer;
    $('#role-chip').textContent=doc.role==='owner'?'Owner':doc.role==='editor'?'Editor':'Viewer';
    $('#owner-label').textContent=doc.role==='owner'?'Owned by you':`Owned by ${doc.owner.name}`;
    $('#updated-label').textContent=`Edited ${timeAgo(doc.updatedAt)}`; $('#shared-indicator').classList.toggle('hidden',!doc.shared);
    $('#share-button').classList.toggle('hidden',doc.role!=='owner'); $('#delete-document').classList.toggle('hidden',doc.role!=='owner');
    $('#save-label').textContent=isViewer?'View-only access':'All changes saved'; $('#save-dot').className='save-dot'; updateWordCount(); renderRecent();
    $('#more-menu').classList.add('hidden');
  } catch(e){toast(e.message,'error')}
}
function backToDashboard() { if(state.dirty) saveDocument(); state.current=null; $('#editor-view').classList.add('hidden'); $('#dashboard-view').classList.remove('hidden'); renderDashboard(); renderRecent(); }
function markDirty() {
  if(!state.current||state.current.role==='viewer') return;
  state.dirty=true; $('#save-label').textContent='Unsaved changes'; $('#save-dot').className='save-dot saving';
  clearTimeout(state.saveTimer); state.saveTimer=setTimeout(saveDocument,750); updateWordCount();
}
async function saveDocument() {
  if(!state.current||!state.dirty||state.saving) return;
  clearTimeout(state.saveTimer); state.saving=true; $('#save-label').textContent='Saving…'; $('#save-dot').className='save-dot saving';
  const id=state.current.id; const title=$('#document-title').value.trim()||'Untitled document'; const content=$('#editor').innerHTML;
  try {
    const saved=await api(`/api/documents/${id}`,{method:'PATCH',body:JSON.stringify({title,content})});
    if(state.current?.id===id){state.current=saved;state.dirty=false;$('#document-title').value=saved.title;$('#breadcrumb-current').textContent=saved.title;$('#updated-label').textContent='Edited just now';$('#save-label').textContent='All changes saved';$('#save-dot').className='save-dot';}
    const index=state.documents.findIndex(d=>d.id===id); if(index>=0)state.documents[index]=saved; else state.documents.unshift(saved);
    renderDashboard();renderRecent();
  } catch(e){$('#save-label').textContent='Save failed';$('#save-dot').className='save-dot error';toast(e.message,'error');}
  finally{state.saving=false;}
}
function updateWordCount(){const text=plainText($('#editor').innerHTML);const count=text?text.split(/\s+/).length:0;$('#word-count').textContent=`${count} ${count===1?'word':'words'}`;}
function applyCommand(command){$('#editor').focus();document.execCommand(command,false,null);markDirty();}
async function openShare() {
  if(!state.current||state.current.role!=='owner')return;
  try{
    const data=await api(`/api/documents/${state.current.id}/share`);
    const people=[{...data.owner,role:'owner'},...data.shares];
    $('#people-count').textContent=`${people.length} ${people.length===1?'person':'people'}`;
    $('#people-list').innerHTML=people.map(p=>`<div class="person-row"><span class="avatar">${escapeHtml(p.initials||initials(p.name))}</span><span class="person-details"><strong>${escapeHtml(p.name)} ${p.role==='owner'?'(you)':''}</strong><small>${escapeHtml(p.email)}</small></span><span class="person-role">${p.role==='owner'?'Owner':p.role==='editor'?'Editor':'Viewer'}</span>${p.role!=='owner'?`<button class="remove-share" data-remove="${p.id}" title="Remove access">×</button>`:''}</div>`).join('');
    showModal('share-modal');
  }catch(e){toast(e.message,'error')}
}
async function invitePerson(event){event.preventDefault();const email=$('#share-email').value.trim();const role=$('#share-role').value;
  try{const result=await api(`/api/documents/${state.current.id}/share`,{method:'POST',body:JSON.stringify({email,role})});$('#share-email').value='';toast(`${result.user.name} now has ${role} access.`);await openShare();await refreshDocuments();}
  catch(e){toast(e.message,'error')}
}
async function removePerson(userId){try{await api(`/api/documents/${state.current.id}/share`,{method:'DELETE',body:JSON.stringify({userId})});toast('Access removed.');await openShare();await refreshDocuments();}catch(e){toast(e.message,'error')}}
async function deleteCurrent(){if(!state.current||!confirm(`Delete “${state.current.title}”? This cannot be undone.`))return;try{await api(`/api/documents/${state.current.id}`,{method:'DELETE'});state.documents=state.documents.filter(d=>d.id!==state.current.id);state.current=null;$('#editor-view').classList.add('hidden');$('#dashboard-view').classList.remove('hidden');renderDashboard();renderRecent();toast('Document deleted.');}catch(e){toast(e.message,'error')}}
async function importFile(){const file=state.importedFile;if(!file)return;try{const content=await file.text();const doc=await api('/api/import',{method:'POST',body:JSON.stringify({filename:file.name,content})});hideModal('import-modal');state.importedFile=null;$('#file-input').value='';$('#selected-file').textContent='';$('#import-button').disabled=true;await refreshDocuments();await openDocument(doc.id);toast('File imported as a new document.');}catch(e){toast(e.message,'error')}}
function selectFile(file){if(!file)return;const ext=file.name.split('.').pop().toLowerCase();if(!['txt','md'].includes(ext)){toast('Choose a .txt or .md file.','error');return;}if(file.size>1_000_000){toast('Files must be smaller than 1 MB.','error');return;}state.importedFile=file;$('#selected-file').textContent=`✓ ${file.name} · ${(file.size/1024).toFixed(1)} KB`;$('#import-button').disabled=false;}

$('#login-button').addEventListener('click',()=>login($('#account-select').value).catch(e=>toast(e.message,'error')));
$('#new-document').addEventListener('click',createDocument);$('#dashboard-new').addEventListener('click',createDocument);$('#empty-create').addEventListener('click',createDocument);
$('#refresh-docs').addEventListener('click',()=>refreshDocuments().then(()=>toast('Workspace refreshed.')).catch(e=>toast(e.message,'error')));
$$('.nav-item').forEach(el=>el.addEventListener('click',()=>setFilter(el.dataset.filter)));
$('#search-input').addEventListener('input',e=>{state.query=e.target.value;renderDashboard();});
$('#sort-button').addEventListener('click',()=>{state.sortNewest=!state.sortNewest;$('#sort-button span').textContent=state.sortNewest?'Last edited':'Name';renderDashboard();});
$('#document-grid').addEventListener('click',e=>{const card=e.target.closest('[data-doc]');if(card)openDocument(card.dataset.doc)});
$('#document-grid').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-doc]')){e.preventDefault();openDocument(e.target.dataset.doc)}});
$('#recent-list').addEventListener('click',e=>{const item=e.target.closest('[data-doc]');if(item)openDocument(item.dataset.doc)});
$('#back-to-dashboard').addEventListener('click',backToDashboard);
$('#editor').addEventListener('input',markDirty);$('#document-title').addEventListener('input',markDirty);$('#document-title').addEventListener('blur',()=>{if(state.dirty)saveDocument()});
$$('.tool-button[data-command]').forEach(button=>button.addEventListener('mousedown',e=>e.preventDefault()));$$('.tool-button[data-command]').forEach(button=>button.addEventListener('click',()=>applyCommand(button.dataset.command)));
$('#block-format').addEventListener('change',e=>{ $('#editor').focus();document.execCommand('formatBlock',false,`<${e.target.value}>`);markDirty();});
$('#clear-format').addEventListener('click',()=>{applyCommand('removeFormat');$('#block-format').value='p';});
$('#share-button').addEventListener('click',openShare);$('#share-form').addEventListener('submit',invitePerson);
$('#people-list').addEventListener('click',e=>{const button=e.target.closest('[data-remove]');if(button)removePerson(button.dataset.remove)});
$('#more-button').addEventListener('click',()=>$('#more-menu').classList.toggle('hidden'));$('#delete-document').addEventListener('click',deleteCurrent);
$('#profile-button').addEventListener('click',()=>$('#profile-menu').classList.toggle('hidden'));
$('#switch-users').addEventListener('click',async e=>{const button=e.target.closest('[data-user]');if(!button)return;try{if(state.dirty)await saveDocument();const result=await api('/api/login',{method:'POST',body:JSON.stringify({userId:button.dataset.user})});setUser(result.user);state.current=null;$('#editor-view').classList.add('hidden');$('#dashboard-view').classList.remove('hidden');$('#profile-menu').classList.add('hidden');await refreshDocuments();toast(`Switched to ${result.user.name}.`);}catch(err){toast(err.message,'error')}});
$('#sign-out').addEventListener('click',async()=>{await api('/api/logout',{method:'POST'});state.user=null;state.current=null;$('#app-shell').classList.add('hidden');$('#login-screen').classList.remove('hidden');$('#profile-menu').classList.add('hidden');});
$('#help-button').addEventListener('click',()=>showModal('help-modal'));$('#import-open').addEventListener('click',()=>showModal('import-modal'));
$$('[data-close]').forEach(button=>button.addEventListener('click',()=>hideModal(button.dataset.close)));
$$('.modal-backdrop').forEach(modal=>modal.addEventListener('click',e=>{if(e.target===modal)hideModal(modal.id)}));
$('#file-input').addEventListener('change',e=>selectFile(e.target.files[0]));$('#import-button').addEventListener('click',importFile);
const drop=$('#drop-zone');drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('dragover')});drop.addEventListener('dragleave',()=>drop.classList.remove('dragover'));drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('dragover');selectFile(e.dataTransfer.files[0])});
$('#collapse-sidebar').addEventListener('click',()=>$('.sidebar').classList.toggle('collapsed'));
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveDocument();}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#search-input').focus();}if(e.key==='Escape')$$('.modal-backdrop').forEach(m=>hideModal(m.id));});
window.addEventListener('beforeunload',e=>{if(state.dirty){e.preventDefault();e.returnValue='';}});
boot();
