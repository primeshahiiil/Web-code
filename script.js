// script.js (ES module ready)
// Frontend: render apps, search, category chips, import via server, modal with fake progress, lazy images, accessibility.

/*
  IMPORTANT:
  - Server must be running and accept POST /import-from-github with JSON { releaseUrl }.
  - Server uses your GITHUB_TOKEN from environment to call GitHub API.
  - Do NOT embed tokens on client side.
*/

const dom = {
  grid: document.getElementById('grid'),
  chips: document.getElementById('chips'),
  search: document.getElementById('search'),
  searchClear: document.getElementById('search-clear'),
  modal: document.getElementById('modal'),
  modalPanel: document.querySelector('#modal .modal-panel'),
  modalTitle: document.getElementById('modal-title'),
  modalMeta: document.getElementById('modal-meta'),
  modalIcon: document.getElementById('modal-icon'),
  progressFill: document.getElementById('progress-fill'),
  progressPercent: document.getElementById('progress-percent'),
  progressText: document.getElementById('progress-text'),
  downloadNow: document.getElementById('download-now'),
  ctaExplore: document.getElementById('cta-explore'),
  heroVisual: document.querySelector('[data-hero]'),
  year: document.getElementById('year'),
  header: document.getElementById('site-header'),
  importBtn: document.getElementById('import-btn'),
  importModal: document.getElementById('import-modal'),
  importUrl: document.getElementById('release-url'),
  importSubmit: document.getElementById('import-submit'),
  importMsg: document.getElementById('import-msg'),
};

window.APPS = [
  { id:'one', name:'Nebula Notes', category:'Productivity', size:'18 MB', version:'2.4.1', rating:4.7, link:'https://github.com/primeshahiiil/Apps-for-you/releases/download/App/WebCode-v5.2.apk' },
  { id:'two', name:'Astra Player', category:'Music', size:'27 MB', version:'5.1.0', rating:4.6, link:'' },
  { id:'three', name:'Pocket Maps', category:'Navigation', size:'34 MB', version:'3.7.2', rating:4.5, link:'' },
];

const clamp = (v,a,b)=>Math.min(b,Math.max(a,v));
const el = (tag, props={}, ...children)=>{
  const e=document.createElement(tag);
  for(const [k,v] of Object.entries(props||{})){
    if(k==='class') e.className=v;
    else if(k.startsWith('data')) e.setAttribute(k,v);
    else if(k==='aria') Object.entries(v).forEach(([a,val])=>e.setAttribute(`aria-${a}`, val));
    else if(k==='on') Object.entries(v).forEach(([evt,fn])=>e.addEventListener(evt,fn));
    else e.setAttribute(k,v);
  }
  for(const c of children) if(c!=null) e.appendChild(typeof c==='string'?document.createTextNode(c):c);
  return e;
};

// icon generator
function iconDataUrl(appName){
  const initials=(appName.split(' ').map(s=>s[0]).slice(0,2).join('')||'A').toUpperCase();
  const colors=[['#7c5cff','#4dd0e1'],['#ff8fb1','#ffb86b'],['#66d9ff','#6ee7b7'],['#a78bfa','#60a5fa'],['#f472b6','#fb923c'],['#34d399','#60a5fa']];
  const pick=colors[initials.charCodeAt(0)%colors.length];
  const svg=`<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'><defs><linearGradient id='g' x1='0' x2='1' y1='0' y2='1'><stop offset='0' stop-color='${pick[0]}'/><stop offset='1' stop-color='${pick[1]}'/></linearGradient></defs><rect width='100%' height='100%' rx='42' fill='url(#g)'/><text x='50%' y='56%' text-anchor='middle' dy='.1em' font-family='Inter, Arial, sans-serif' font-size='108' fill='rgba(255,255,255,0.98)' font-weight='700'>${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// render chips
function uniqueCategories(){ return ['All', ...Array.from(new Set(window.APPS.map(a=>a.category)))]; }
const state = { query:'', activeCategory:'All', filtered:[...window.APPS] };

function renderChips(){
  dom.chips.innerHTML='';
  uniqueCategories().forEach(cat=>{
    const btn=el('button',{class:'chip'+(state.activeCategory===cat?' active':''), role:'button', 'aria-pressed':String(state.activeCategory===cat)}, cat);
    btn.addEventListener('click', ()=>{
      state.activeCategory = state.activeCategory===cat ? 'All' : cat;
      renderChips(); filterAndRender(); animateChip(btn);
    });
    dom.chips.appendChild(btn);
  });
}
function animateChip(node){
  node.animate([{transform:'scale(0.98)', opacity:0.9},{transform:'scale(1.04)',opacity:1},{transform:'scale(1)',opacity:1}],{duration:360,easing:'cubic-bezier(.2,.9,.15,1)'});
}

// cards
function createCard(app){
  const iconWrap=el('div',{class:'icon-wrap'}, el('img',{class:'app-icon', alt:`${app.name} icon`, 'data-src':iconDataUrl(app.name), loading:'lazy'}));
  const title=el('div',{class:'app-title'}, el('h3',{}, app.name), el('div',{class:'card-actions'}, el('button',{class:'btn btn-primary', on:{click:()=>openModal(app)}, 'aria-label':`Download ${app.name}`}, 'Download')));
  const meta=el('div',{class:'meta'}, el('span',{}, app.version||''), el('span',{class:'muted'}, '•'), el('span',{}, app.size||''), el('span',{class:'muted'}, '•'), el('span',{}, `${app.rating||0}★`));
  const body=el('div',{class:'card-body'}, title, meta);
  const card=el('article',{class:'card', role:'article', tabindex:0, 'aria-label':`${app.name}, ${app.category}, ${app.size}`}, iconWrap, body);
  card.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); openModal(app); }});
  return card;
}

function renderGrid(items){
  dom.grid.innerHTML=''; dom.grid.setAttribute('aria-busy','true');
  const frag=document.createDocumentFragment();
  items.forEach(a=>frag.appendChild(createCard(a)));
  dom.grid.appendChild(frag); dom.grid.setAttribute('aria-busy','false');
  requestAnimationFrame(()=>{ observeCards(); lazyLoadImages(); });
}

// filtering
function filterAndRender(){
  const q=state.query.trim().toLowerCase();
  state.filtered = window.APPS.filter(app=>{
    const matchQ = !q || app.name.toLowerCase().includes(q) || (app.category||'').toLowerCase().includes(q);
    const matchC = state.activeCategory==='All' || app.category===state.activeCategory;
    return matchQ && matchC;
  });
  renderGrid(state.filtered);
}

// intersection observers
let cardObserver;
function observeCards(){
  if(cardObserver) cardObserver.disconnect();
  const cards=Array.from(document.querySelectorAll('.card'));
  cardObserver=new IntersectionObserver((entries, obs)=>{
    entries.forEach(ent=>{ if(ent.isIntersecting){ ent.target.classList.add('revealed'); obs.unobserve(ent.target); }});
  },{rootMargin:'0px 0px -6% 0px', threshold:0.08});
  cards.forEach(c=>cardObserver.observe(c));
}

let imgObserver;
function lazyLoadImages(){
  const imgs=Array.from(document.querySelectorAll('img[data-src]'));
  if('IntersectionObserver' in window){
    imgObserver = new IntersectionObserver((entries, obs)=>{
      entries.forEach(e=>{ if(e.isIntersecting){ const img=e.target; img.src=img.getAttribute('data-src'); img.removeAttribute('data-src'); obs.unobserve(img); }});
    }, { rootMargin:'50px' });
    imgs.forEach(i=>imgObserver.observe(i));
  } else {
    imgs.forEach(i=>{ i.src=i.getAttribute('data-src'); i.removeAttribute('data-src'); });
  }
}

// modal & fake progress
let lastFocusedBeforeModal=null, focusableElements=[], progressAnim=null;
function openModal(app){
  lastFocusedBeforeModal=document.activeElement;
  dom.modal.setAttribute('aria-hidden','false');
  dom.modalPanel.focus();
  dom.modalTitle.textContent=app.name;
  dom.modalMeta.textContent=`${app.version||''} • ${app.size||''} • ${app.rating||0}★ • ${app.category||''}`;
  dom.modalIcon.src = iconDataUrl(app.name);
  dom.modalIcon.alt = `${app.name} icon`;
  dom.progressFill.style.width='0%';
  dom.progressPercent.textContent='0%';
  dom.progressText.textContent='Preparing download';
  dom.progressFill.setAttribute('aria-valuenow',0);
  dom.downloadNow.hidden = true;
  if(app.link && app.link.trim()){
    dom.downloadNow.setAttribute('data-download', app.link);
  } else {
    dom.downloadNow.setAttribute('data-download','DOWNLOAD_LINK');
  }
  runFakeProgress(2000).then(()=>{
    dom.progressText.textContent='Ready';
    dom.downloadNow.hidden=false;
    dom.downloadNow.focus();
  });
  trapFocus(dom.modal);
}
function closeModal(){
  dom.modal.setAttribute('aria-hidden','true');
  if(progressAnim){ progressAnim.cancelled=true; progressAnim=null; }
  if(lastFocusedBeforeModal && lastFocusedBeforeModal.focus) lastFocusedBeforeModal.focus();
  releaseFocusTrap();
}
function runFakeProgress(durationMs=2000){
  if(progressAnim) progressAnim.cancelled=true;
  return new Promise(resolve=>{
    const start=performance.now();
    const easeOutCubic=t=>1-Math.pow(1-t,3);
    const loop=(now)=>{
      if(progressAnim && progressAnim.cancelled) return resolve();
      const elapsed=now-start; const t=clamp(elapsed/durationMs,0,1); const eased=easeOutCubic(t);
      const percent=Math.round(eased*100);
      dom.progressFill.style.width = percent+'%';
      dom.progressFill.setAttribute('aria-valuenow', percent);
      dom.progressPercent.textContent = percent+'%';
      dom.progressText.textContent = percent<100 ? 'Downloading...' : 'Completing...';
      if(t<1){ progressAnim={cancelled:false}; requestAnimationFrame(loop); } else { dom.progressFill.style.width='100%'; dom.progressPercent.textContent='100%'; progressAnim=null; resolve(); }
    };
    requestAnimationFrame(loop);
  });
}

// focus trap
function trapFocus(modalEl){
  dom.modalPanel.setAttribute('tabindex','-1');
  focusableElements = Array.from(dom.modalPanel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(e=>!e.hasAttribute('disabled'));
  if(focusableElements.length===0){ dom.modalPanel.setAttribute('tabindex','0'); focusableElements=[dom.modalPanel]; }
  document.addEventListener('keydown', handleKeyDown);
  document.querySelectorAll('[data-close]').forEach(btn=>btn.addEventListener('click', closeModal));
  dom.downloadNow.addEventListener('click', onDownloadNow);
  document.documentElement.style.overflow='hidden';
}
function releaseFocusTrap(){
  document.removeEventListener('keydown', handleKeyDown);
  document.querySelectorAll('[data-close]').forEach(btn=>btn.removeEventListener('click', closeModal));
  dom.downloadNow.removeEventListener('click', onDownloadNow);
  document.documentElement.style.overflow='';
}
function handleKeyDown(e){
  if(e.key==='Escape'){ e.stopPropagation(); closeModal(); }
  if(e.key==='Tab'){
    const first=focusableElements[0], last=focusableElements[focusableElements.length-1];
    if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); }
  }
}
function onDownloadNow(e){
  const link = e.currentTarget.getAttribute('data-download') || '';
  if(!link || link==='DOWNLOAD_LINK'){ alert('Download link not available. Import the release first.'); return; }
  window.location.href = link;
}

// import flow (server)
async function importFromServer(releaseUrl){
  dom.importMsg.textContent='Importing…'; dom.importSubmit.disabled=true;
  try{
    const res = await fetch('/import-from-github', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ releaseUrl })});
    const json = await res.json();
    if(!res.ok) throw new Error(json.error || 'Import failed');
    const app = json.app;
    app.id = app.id || `gh_${Date.now()}`;
    app.name = app.name || app.source?.asset_name || 'Unnamed App';
    app.version = app.version || 'v1.0.0';
    app.size = app.size || 'Unknown';
    app.rating = app.rating || 4.5;
    app.category = app.category || 'Uncategorized';
    window.APPS.unshift(app);
    renderChips(); filterAndRender();
    dom.importMsg.textContent='Imported successfully';
    setTimeout(()=>{ openModal(app); closeImportModal(); }, 250);
  }catch(err){
    dom.importMsg.textContent = 'Error: '+(err.message||err);
    console.error(err);
  }finally{ dom.importSubmit.disabled=false; }
}

// import modal helpers
function openImportModal(){ dom.importModal.setAttribute('aria-hidden','false'); dom.importModal.querySelector('.modal-panel').focus(); }
function closeImportModal(){ dom.importModal.setAttribute('aria-hidden','true'); dom.importUrl.value=''; dom.importMsg.textContent=''; }

dom.importBtn.addEventListener('click', openImportModal);
dom.importSubmit.addEventListener('click', ()=>{ const url = dom.importUrl.value.trim(); if(!url){ dom.importMsg.textContent='Please paste a valid GitHub release URL.'; return; } importFromServer(url); });

// search & UI wiring
dom.search.addEventListener('input', e=>{ state.query = e.target.value; dom.searchClear.hidden = e.target.value.trim() === ''; filterAndRender(); });
dom.searchClear.addEventListener('click', ()=>{ dom.search.value=''; state.query=''; dom.searchClear.hidden=true; dom.search.focus(); filterAndRender(); });
dom.search.addEventListener('keydown', e=>{ if(e.key==='Escape'){ dom.search.value=''; state.query=''; dom.searchClear.hidden=true; filterAndRender(); }});

dom.ctaExplore.addEventListener('click', ()=>{ const first = dom.grid.querySelector('.card'); if(first) first.focus(); window.scrollTo({ top: dom.grid.getBoundingClientRect().top + window.scrollY - 80, behavior:'smooth' }); });

// modal close by backdrop
dom.importModal.addEventListener('click', e=>{ if(e.target===dom.importModal) closeImportModal(); });
dom.importModal.querySelectorAll('[data-close]').forEach(btn=>btn.addEventListener('click', closeImportModal));
dom.modal.addEventListener('click', e=>{ if(e.target===dom.modal && dom.modal.getAttribute('aria-hidden')==='false') closeModal(); });

// header shadow on scroll
window.addEventListener('scroll', ()=>{ const y=window.scrollY; dom.header.style.boxShadow = y>20 ? '0 8px 30px rgba(2,6,23,0.45)' : 'none'; }, { passive:true });

// reveal hero visual
if(dom.heroVisual){
  new IntersectionObserver((entries, obs)=>{ entries.forEach(ent=>{ if(ent.isIntersecting){ dom.heroVisual.classList.add('revealed-hero'); obs.unobserve(ent.target); } }); }, { threshold:0.1 }).observe(dom.heroVisual);
}

// init
(function init(){
  dom.year.textContent = new Date().getFullYear();
  renderChips(); filterAndRender();
  dom.modalPanel.setAttribute('tabindex','-1');
  document.addEventListener('focusin', e=>{ const c = e.target.closest('.card'); if(c) c.classList.add('focused'); });
  document.addEventListener('focusout', e=>{ const c = e.target.closest('.card'); if(c) c.classList.remove('focused'); });
})();