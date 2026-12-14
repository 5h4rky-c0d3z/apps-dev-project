export async function startRePair(showPublic) {
const app=document.querySelector('#app');
const toast=document.querySelector('#toast');
let me, matches=[], draft=null, selectedPin=null, zoom=14, sequence=0, mapObserver, lastChat=0;
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const safePhoto=value=>/^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/=]+$/i.test(value||'')?value:'';
const photo=(value,alt='Attached photo',className='photo')=>safePhoto(value)?
 `<img class="${className}" src="${esc(value)}" alt="${esc(alt)}" data-inspect-photo role="button" tabindex="0" aria-label="Inspect ${esc(alt)}">`:'';
const when=value=>value?new Intl.DateTimeFormat('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}).format(new Date(value)):'—';
const fmt=value=>esc(String(value??'').replaceAll('_',' '));
const itemName=r=>r.other_item||r.item;
const pastTitle=names=>'Past names: '+(names?.length?names.join(', '):'None recorded');
const avatar=(name,value)=>safePhoto(value)?photo(value,(name||'Account')+' profile photo','avatar avatar-photo'):`<span class="avatar" aria-hidden="true">${esc(name?.[0]||'?')}</span>`;
function stars(value){
 const rating=Math.max(0,Math.min(5,Number(value)||0));
 return `<span class="rating-display" role="img" aria-label="${rating?rating+' out of 5 stars':'Unrated, no reviews yet'}"><span class="rating-stars" aria-hidden="true">${Array.from({length:5},(_,i)=>{
  const filled=Math.min(1,Math.max(0,rating-i))*100;
  return `<span class="rating-star">${filled===100?'★':`☆${filled?`<i style="width:${filled}%">★</i>`:''}`}</span>`;
 }).join('')}</span><span class="rating-number" aria-hidden="true">${rating?rating+'/5':'Unrated'}</span></span>`;
}
const mark='<span class="required-mark" aria-hidden="true"> *</span>';
const routeTrail=[];
let renderedRoute;

const labelKind=k=>({vehicle:'Vehicle repair',hardware:'Hardware repair',distress:'Vehicle distress'}[k]||k);
const route=()=>location.hash.slice(1)||'home';
const go=next=>{ if(route()===next) render(); else location.hash=next; };
const homeName={client:'Discover',provider:'Overview',admin:'Dashboard'};
const menu={
 client:[['home','Discover'],['shops','Repair shops'],['requests','My requests'],['chats','Messages'],['profile','Edit profile'],['settings','Settings'],['about','About']],
 provider:[['home','Overview'],['incoming','Requests received'],['history','Accepted requests'],['chats','Messages'],['reviews','Ratings & reviews'],['profile','Edit profile'],['settings','Settings'],['about','About']],
 admin:[['home','Dashboard'],['pending','Pending providers'],['reports','Reports'],['accounts','Accounts'],['audit','Audit history']]
};
const icons={home:'⌂',shops:'▤',requests:'◷',incoming:'↳',history:'◷',chats:'✉',reviews:'☆',profile:'◎',settings:'⚙',about:'ⓘ',pending:'✓',reports:'⚑',accounts:'♙',audit:'◷'};
async function api(path,data){
 const response=await fetch('/api'+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const body=await response.json();
 if(!response.ok) throw Object.assign(new Error(body.error),{status:response.status,notice:body.notice});
 return body;
}
let toastTimer;
function say(message,error=false){
 toast.className=error?'visible error':'visible'; toast.textContent=message;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.className='';},4200);
}
const link=(dest,text,tone='secondary')=>`<a class="btn ${tone}" href="#${dest}">${esc(text)}</a>`;
const action=(key,text,tone='secondary',id='')=>`<button type="button" class="btn ${tone}" data-action="${key}" data-id="${id}">${esc(text)}</button>`;
const pill=(value,tone='')=>`<span class="pill ${tone}">${fmt(value)}</span>`;
const empty=text=>`<div class="empty">${esc(text)}</div>`;
const header=(title,desc='',buttons='')=>`<header class="heading"><div><h1>${esc(title)}</h1>${desc?`<p>${esc(desc)}</p>`:''}</div><div class="actions">${buttons}</div></header>`;
const labelText=(title,required)=>`<span>${esc(title)}${required?mark:''}</span>`;
const field=(name,title,value='',type='text',attrs='')=>`<label>${labelText(title,attrs.includes('required'))}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const area=(name,title,value='',attrs='')=>`<label>${labelText(title,attrs.includes('required'))}<textarea name="${name}" ${attrs}>${esc(value)}</textarea></label>`;
const select=(name,title,options,current='',required=false)=>`<label>${labelText(title,required)}<select name="${name}" ${required?'required':''}>${options.map(x=>{const [v,l]=Array.isArray(x)?x:[x,x];return `<option value="${esc(v)}" ${v===current?'selected':''}>${esc(l)}</option>`;}).join('')}</select></label>`;
const check=(name,title,checked)=>`<label class="check"><input name="${name}" type="checkbox" ${checked?'checked':''}> ${esc(title)}</label>`;
const upload=(title,multiple=false,required=false)=>`<div class="upload-control"><label>${labelText(title,required)}
 <input type="file" name="${multiple?'photos':'photo'}" accept="image/jpeg,image/png,image/webp" ${multiple?'multiple':''}
 ${required?'data-upload-required="true" aria-required="true"':''}></label>
 <div class="photos upload-previews" aria-label="Selected photos"></div><small class="upload-status" role="status"></small></div>`;
const form=(kind,body,submit,id='')=>`<form class="panel form" data-form="${kind}" data-id="${id}">${body}<p class="form-error" role="alert" hidden></p><div data-form-notice hidden></div><button class="btn primary" type="submit">${esc(submit)}</button></form>`;
const brand=`<a href="#home" class="brand"><span class="brandmark" aria-hidden="true">R</span><span>Re-Pair<span class="brand-place">Bulan, Sorsogon</span></span></a>`;
const vehicles=['Motorcycle','Tricycle','Car','Van','Truck','Jeepney','Bicycle','Other vehicle'];
const hardware=['Phone','Laptop','Desktop','Tablet','Appliance','Other device'];
function shell(content){
 const back=route()!=='home'?action('back','← Back','quiet'):'';
 const current=route().split('/')[0];
 return `<div class="layout"><aside id="sidebar">${brand}<nav aria-label="Main navigation">${menu[me.role].map(([key,text])=>`<a class="${key===current?'current':''}" href="#${key}"><span class="nav-icon" aria-hidden="true">${icons[key]||''}</span>${text}</a>`).join('')}</nav><div class="account"><span class="avatar">${esc(me.name[0])}</span><div><strong>${esc(me.name)}</strong><small>${esc(me.role)}</small></div></div>${action('logout','Log out','quiet')}</aside><main class="main"><div class="topbar"><div class="actions"><button type="button" data-action="menu" class="btn quiet mobile-menu" aria-expanded="false">☰ Menu</button><span>${homeName[me.role]} workspace</span></div><a class="btn quiet" id="alerts" href="#notifications">Notifications</a></div>${back}${content}</main></div>`;
}
function shopCard(p){
 return `<article class="card"><div class="row">${pill(p.type==='independent'?'Independent technician':'Repair shop')}${p.available?pill('Available','ok'):pill('Unavailable')}</div>${p.photos[0]?photo(p.photos[0],p.name):''}
 <h3><a href="#shop/${p.user_id}">${esc(p.name)}</a></h3><p>${esc(p.description)}</p><div class="meta">${p.categories.map(labelKind).join(' · ')} · ${stars(p.rating)}${p.review_count?' ('+p.review_count+')':''}</div>${link('shop/'+p.user_id,'View profile')}</article>`;
}
const center={lat:12.6744,lng:123.8773};
function world(lat,lng,z){
 const size=256*2**z,s=Math.sin(Math.max(-85,Math.min(85,lat))*Math.PI/180);
 return {x:(lng+180)/360*size,y:(0.5-Math.log((1+s)/(1-s))/(4*Math.PI))*size};
}
let mapCenter={...center}, redrawMap;
function mountMap(providers,mini=false){
 const root=document.querySelector('#map-plot');
 if(!root) return;
 mapObserver?.disconnect();
 root.innerHTML=`<div class="map-tiles"></div><div class="map-pins"></div><div class="map-popups"></div><a class="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>`;
 const tiles=root.querySelector('.map-tiles'),pins=root.querySelector('.map-pins'),popups=root.querySelector('.map-popups');
 const imagesByKey=new Map(), unavailable=new Set();
 function draw(){
  const w=root.clientWidth,h=root.clientHeight;
  const z=mini?13:zoom, view=mini?center:mapCenter, base=world(view.lat,view.lng,z);
  const x0=base.x-w/2,y0=base.y-h/2,visible=new Set();
  for(let x=Math.floor(x0/256);x<=Math.floor((x0+w)/256);x++){
   for(let y=Math.floor(y0/256);y<=Math.floor((y0+h)/256);y++){
    const key=z+'/'+x+'/'+y;
    visible.add(key);
    if(unavailable.has(key)) continue;
    let tile=imagesByKey.get(key);
    if(!tile){
     tile=new Image();tile.className='tile';tile.alt='';
     tile.addEventListener('error',()=>{unavailable.add(key);tile.remove();imagesByKey.delete(key);},{once:true});
     tile.src='https://tile.openstreetmap.org/'+key+'.png';
     imagesByKey.set(key,tile);
     tiles.append(tile);
    }
    tile.style.left=(x*256-x0)+'px';
    tile.style.top=(y*256-y0)+'px';
   }
  }
  for(const [key,tile] of imagesByKey) if(!visible.has(key)){tile.remove();imagesByKey.delete(key);}
  let popup='';
  pins.innerHTML=providers.filter(p=>p.lat!==null && p.lng!==null).map(p=>{
   const pos=world(p.lat,p.lng,z),x=pos.x-x0,y=pos.y-y0;
   if(x<10||x>w-10||y<10||y>h-10) return '';
   if(!mini && p.user_id===selectedPin){
    const width=Math.min(245,w-18), left=Math.max(8,Math.min(w-width-8,x+20+width<=w?x+20:x-width-16));
    popup=`<article class="pin-popup" style="left:${left}px;top:${Math.max(8,Math.min(h-174,y-82))}px;width:${width}px"><div class="row"><strong>${esc(p.name)}</strong>${action('close-pin','Close','quiet')}</div>${p.photos[0]?photo(p.photos[0],p.name):''}<p>${esc(p.description.slice(0,180))}</p>${link('shop/'+p.user_id,'View profile')}</article>`;
   }
   return `<button type="button" class="pin" data-action="${mini?'expand':'pin'}" data-id="${p.user_id}" aria-label="${esc(p.name)}" style="left:${x}px;top:${y}px"><span></span></button>`;
  }).join('');
  popups.innerHTML=popup;
 }
 function pan(dx,dy){
  const base=world(mapCenter.lat,mapCenter.lng,zoom), size=256*2**zoom;
  mapCenter={lng:Math.max(center.lng-.16,Math.min(center.lng+.16,(base.x+dx)/size*360-180)),
   lat:Math.max(center.lat-.16,Math.min(center.lat+.16,Math.atan(Math.sinh(Math.PI*(1-2*(base.y+dy)/size)))*180/Math.PI))};
  draw();
 }
 if(!mini){
  let pointer;
  root.addEventListener('pointerdown',e=>{
   if(e.button!==0 || e.target.closest('button,a,.pin-popup')) return;
   root.setPointerCapture(e.pointerId);pointer={x:e.clientX,y:e.clientY,id:e.pointerId};
   root.classList.add('dragging');
  });
  root.addEventListener('pointermove',e=>{
   if(pointer?.id!==e.pointerId)return;
   pan(pointer.x-e.clientX,pointer.y-e.clientY);pointer.x=e.clientX;pointer.y=e.clientY;
  });
  root.addEventListener('lostpointercapture',()=>{pointer=null;root.classList.remove('dragging');});
  root.addEventListener('keydown',e=>{
   const moves={ArrowLeft:[-60,0],ArrowRight:[60,0],ArrowUp:[0,-60],ArrowDown:[0,60]};
   if(e.target===root && moves[e.key]){e.preventDefault();pan(...moves[e.key]);}
  });
  redrawMap=draw;
 }
 draw();
 mapObserver=new ResizeObserver(draw);mapObserver.observe(root);
}
function mapMarkup(mini){
 return `<div class="${mini?'mini-map':'full-map'}" id="map-plot" ${mini?'':'tabindex="0"'} aria-label="Map of verified providers in Bulan"></div>`;
}
function photos(items){
 return items?.length?`<div class="photos">${items.map(p=>photo(p)).join('')}</div>`:'';
}
const ratingOptions=[['5','5 stars'],['4','4 stars'],['3','3 stars'],['2','2 stars'],['1','1 star']];
function reviewEditor(r,left){
 if(r.client!==me.id||!r.request_id)return '';
 const hidden=`<input type="hidden" name="revision" value="${esc(r.updated_at||r.created)}"><input type="hidden" name="photo_revision" value="${esc(r.photo_revision)}">`;
 return `<details class="review-actions"><summary aria-label="Rating options">⋯</summary>${left?form('review-edit',hidden+
  select('rating','Stars',ratingOptions,String(r.rating),true)+area('body','Comment',r.body,'required')+
  photoEditor(r,'review')+upload('Add review photos (up to three total)',true),'Save changes',r.id):
  '<p class="muted">No rating edits left today. The limit resets at midnight in Manila.</p>'}</details>`;
}
function reviewCard(r,canReport=false,left=0){
 return `<article class="card review-card"><div class="row"><strong>${esc(r.name||'Client')}</strong>${stars(r.rating)}</div>
 <small>${r.request_label?esc(labelKind(r.request_kind)+' · '+r.request_label):'Legacy rating'} · ${when(r.updated_at||r.created)}</small>
 <p class="preserve">${esc(r.body)}</p>${photos(r.photos)}${canReport?link('report/review/'+r.id,'Report review','quiet'):reviewEditor(r,left)}</article>`;
}
function locations(edit,required){
 const attrs='step="any"'+(required?' required':'');
 return `<div class="fields">${field('lat','Latitude',edit.lat,'number',attrs)}${field('lng','Longitude',edit.lng,'number',attrs)}</div>${action('gps','Auto-fill latitude and longitude','quiet')}`;
}
function otherField(value=''){
 return `<div data-other hidden>${field('other_item','Specify the item',value,'text','required')}</div>`;
}
function requestForm(kind,assets,edit={}){
 const distress=kind==='distress', category=distress?'vehicle':kind, req=distress?'':'required';
 return header(distress?'Vehicle distress request':'Request a repair',distress?'Send your location and a photo to available vehicle providers.':'Describe the repair to find and contact suitable providers.')+form('new-request',`
 <input type="hidden" name="kind" value="${kind}">
 ${distress?'':`<div class="actions">${link('new/vehicle','Vehicle',kind==='vehicle'?'primary':'secondary')}${link('new/hardware','Hardware',kind==='hardware'?'primary':'secondary')}</div>`}
 ${assets.some(x=>x.category===category)?select('saved','Use a saved item',[['','Enter details manually'],...assets.filter(x=>x.category===category).map(x=>[String(x.id),itemName(x)+' '+x.model])],edit.saved):''}
 <div class="fields">${select('item','Item type',category==='vehicle'?vehicles:hardware,edit.item,true)}${field('brand','Brand',edit.brand,'text',req)}${field('model','Model',edit.model)}${field('tag','Service or problem tag',edit.tag,'text',req+' placeholder="e.g. battery, tire, charging"')}</div>
 ${otherField(edit.other_item)}${area('item_description','Item description',edit.item_description,req)}${area('problem','Describe the problem',edit.problem,'required')}
 ${field('address','Address or landmark',edit.address,'text','required')}${locations(edit,distress)}
 ${upload(distress?'Vehicle photos (1 to 10)':'Request photos (optional, up to 10)',true,distress)}
 ${edit.photos?.length?`<p class="muted">Photos already in this draft</p>${photoEditor(edit,'draft')}`:''}
 `,distress?'Send distress request':'Find matching providers');
}
const matchMeta=p=>`${p.km==null?'Distance unavailable':p.km+' km'} · ${stars(p.rating)} · ${p.hits?.length?'Matched: '+esc(p.hits.join(', ')):'Category match'}`;
function requestPreview(r){
 return `<section class="panel"><h2>Request preview</h2><p><strong>${esc(itemName(r))}</strong> · ${esc([r.brand,r.model,r.tag].filter(Boolean).join(' · '))}</p>
 <p class="preserve">${esc(r.item_description)}</p><p><strong>Problem</strong> · ${esc(r.problem)}</p><p><strong>Location</strong> · ${esc(r.address)}</p>${photos(r.photos)}</section>`;
}
function requestRows(rows,provider=false){
 if(!rows.length) return empty('No requests to display.');
 return `<div class="stack">${rows.map(r=>`<a class="list-item" href="#request/${r.id}"><div><strong>${esc(itemName(r))} · ${labelKind(r.kind)}</strong><small>${provider?esc(r.client_name)+' · ':''}${when(r.accepted||r.created)}${r.last_message?' · Last message '+when(r.last_message):''}</small></div>${pill(r.status)}</a>`).join('')}</div>`;
}
async function clientPage(page,sub){
 if(page==='home'){
  const providers=await api('/providers');
  return {html:header('Find repair help in Bulan','Browse verified shops and independent technicians.',link('shops','View all shops'))+
  `<div class="home-grid"><section class="panel map-summary"><div><h2>Bulan map</h2><p class="muted">See providers near you.</p>${link('map','Open map')}</div>${mapMarkup(true)}</section>
  <div class="stack"><article class="card request-card"><h2>Service request</h2><p>Find a match for a vehicle or hardware repair.</p>${link('new/vehicle','Find a provider','primary')}</article>
  <article class="card distress-card"><h2>Vehicle distress</h2><p>Send a breakdown request to available vehicle providers.</p>${link('new/distress','Request assistance','danger')}</article></div></div>
  <section class="section-head"><h2>Verified providers</h2>${link('shops','See more','quiet')}</section><div class="cards">${providers.slice(0,3).map(shopCard).join('')||empty('No verified providers yet.')}</div>`,
  after:()=>mountMap(providers,true)};
 }
 if(page==='map'){
  const providers=await api('/providers');
  return {html:header('Bulan map','Drag to explore or select a pin for provider details.',action('zoom-out','Zoom −')+action('zoom-in','Zoom +')+action('recenter','Recenter'))+mapMarkup(false),after:()=>mountMap(providers)};
 }
 if(page==='shops'){
  const providers=await api('/providers');
  return {html:header('Repair shops','Browse verified repair shops and independent technicians.',link('map','Map view'))+
   `<div class="fields directory-filter"><label>Search providers<input id="shop-search" placeholder="Shop name, service, or specialty"></label>${select('shop-category','Category',[['all','All'],['vehicle','Vehicles'],['hardware','Hardware']])}</div><div class="cards" id="shop-list">${providers.map(shopCard).join('')||empty('No verified providers yet.')}</div>`,
   after:()=>{
    const search=document.querySelector('#shop-search'), category=document.querySelector('[name=shop-category]');
    const filter=()=>{
     const q=search.value.trim().toLowerCase(), kind=category.value;
     document.querySelector('#shop-list').innerHTML=providers.filter(p=>(kind==='all'||p.categories.includes(kind))&&[p.name,p.description,p.tags,...p.categories].join(' ').toLowerCase().includes(q)).map(shopCard).join('')||empty('No matching providers.');
    };
    search.addEventListener('input',filter);category.addEventListener('change',filter);
   }};
 }
 if(page==='shop'){
  const {provider:p,reviews,eligible,edits_left}=await api('/providers/'+Number(sub));
  return header(p.name,p.address||'Bulan, Sorsogon',action('contact','Contact us','primary',p.user_id))+
   `<div class="panel"><div class="row">${pill(p.type)}${pill(p.available?'Available':'Unavailable',p.available?'ok':'')}${stars(p.rating)}${p.review_count?pill(p.review_count+' reviews'):''}</div><p class="preserve">${esc(p.description)}</p>
   ${photos(p.photos)}<h3>Services</h3><p>${esc(p.categories.map(labelKind).join(' · '))} · ${esc(p.tags)}</p>${p.employees?`<h3>Employees</h3><p class="preserve">${esc(p.employees)}</p>`:''}</div>
   <h2 class="section-head">Ratings and reviews</h2>
   <div class="review-counts"><span><strong>${eligible.length}</strong> accepted request${eligible.length===1?'':'s'} available to rate</span><span><strong>${edits_left} of 3</strong> edits left today</span></div>
   ${eligible.length?form('review',select('request_id','Accepted request',[['','Choose a request'],...eligible.map(r=>[String(r.id),labelKind(r.kind)+' · '+itemName(r)+' #'+r.id])],'',true)+
    select('rating','Stars',ratingOptions,'5',true)+area('body','Comment','','required')+upload('Review photos (optional, up to three)',true),'Submit review',p.user_id):
    empty('There are no accepted, unrated requests with this provider.')}
   <div class="stack">${reviews.map(r=>reviewCard(r,false,edits_left)).join('')||empty('No reviews yet.')}</div>`;

 }
 if(page==='new'||page==='edit-request'){
  const kind=['vehicle','hardware','distress'].includes(sub)?sub:'vehicle';
  if(kind==='distress'){
   const pending=(await api('/requests')).find(r=>r.kind==='distress'&&r.status==='open');
   if(pending)return header('Vehicle distress request')+empty('You already have a pending distress request.')+link('request/'+pending.id,'Open pending request','primary');
  }
  const assets=await api('/assets');
  const edit=page==='edit-request' && draft?.kind===kind?draft:{};
  return {html:requestForm(kind,assets,edit),after:()=>document.querySelector('[name=saved]')?.addEventListener('change',e=>{
   const a=assets.find(x=>x.id===Number(e.target.value)), f=e.target.form;
   if(!a){f.elements.item_description.value='';return;}
   for(const key of ['item','other_item','brand','model']) f.elements.namedItem(key).value=a[key];
   f.elements.item_description.value=a.description;
   syncForm(f);
  })};
 }
 if(page==='matches'){
  if(!draft) return header('Smart Matching')+empty('Enter repair details first.')+link('new/vehicle','Start a request');
  return header('Smart Matching',matches.length?'Choose up to five providers to receive the same request.':'No available providers match this category.',link('new/'+draft.kind,'Change request')+link('edit-request/'+draft.kind,'Edit request'))+requestPreview(draft)+
   (matches.length?form('send-match',`<div class="match-list"><p>Select at least one provider${mark}</p>${matches.map((p,i)=>`<label class="match"><input type="checkbox" name="providers" value="${p.user_id}" ${i===0?'checked':''}><div><strong>${esc(p.name)}</strong><small>${esc(p.description)}</small><small>${matchMeta(p)}</small></div><span class="score">${p.score}<small>${i===0?'Best match':'Match'}</small></span></label>`).join('')}</div>`,'Send service request'):empty('Try a different category or check the shop directory.'));
 }
 if(page==='requests') return header('My requests','Track which providers have accepted.',link('new/vehicle','New request','primary'))+requestRows(await api('/requests'));
 return null;
}
async function providerPage(page){
 if(page==='home'){
  const [p,rows]=await Promise.all([api('/provider-profile'),api('/inbox')]);
  return header(p.name||'Provider overview','Manage incoming requests and your public listing.',link('profile','Edit provider profile','primary'))+verificationNotice(p)+
   `<div class="panel"><div class="row">${pill(!p.submitted?'Profile incomplete':p.status==='changes'?'Changes requested':p.status,p.status==='verified'?'ok':'')}${pill(p.available?'Available':'Unavailable')}</div>${p.description?`<p>${esc(p.description)}</p>`:''}${photos(p.photos)}</div>
   <div class="metrics"><a href="#incoming"><strong>${rows.filter(x=>x.status==='pending').length}</strong>Incoming requests</a><a href="#history"><strong>${rows.filter(x=>x.accepted).length}</strong>Accepted requests</a><a href="#reviews">${stars(p.rating)}<br>Average rating</a></div>`+
   '<h2 class="section-head">Recent requests</h2>'+requestRows(rows.slice(0,5),true);
 }
 if(page==='incoming'||page==='history'){
  const rows=await api('/inbox');
  return header(page==='history'?'Accepted requests':'Requests received',page==='history'?'Requests you accepted and their latest chat activity.':'Review service and vehicle distress requests.')+
   requestRows(page==='history'?rows.filter(r=>r.accepted):rows.filter(r=>!r.accepted),true);
 }
 if(page==='reviews'){
  const {reviews,notice_cursor}=await api('/provider-reviews?with_context');
  return {html:header('Ratings and reviews','Read the feedback on your provider profile.')+'<div class="cards">'+(reviews.map(r=>reviewCard(r,true)).join('')||empty('No reviews yet.'))+'</div>',
   after:()=>markSeen('reviews',0,notice_cursor)};
 }
 return null;
}
function verificationNotice(p){
 if(p.status==='verified')return '';
 const heading=!p.submitted?'Submit your listing for verification':p.status==='changes'?'Changes requested':'Verification pending';
 const detail=!p.submitted?'Add your location, services, and at least one photo before submitting.':
  p.status==='changes'?(p.reason||'Review and update your listing before resubmitting.'):
  'An administrator will review your listing before it appears in the directory.';
 return `<div class="verification-notice"><span aria-hidden="true">ⓘ</span><div><strong>${heading}</strong><p>${esc(detail)}</p></div></div>`;
}
function photoEditor(p,kind='provider'){
 if(!p.photos?.length)return '';
 return `${kind==='provider'?'<input type="hidden" name="photo_revision" value="'+esc(p.photo_revision)+'">':''}
 <div class="photos editable-photos">${p.photos.map((image,i)=>`<div class="editable-photo">
 ${photo(image,(kind==='draft'?'Draft':'Saved')+' '+kind+' photo '+(i+1))}<button type="button" data-action="toggle-photo" aria-label="Remove photo ${i+1}" data-photo-label="${i+1}" aria-pressed="false" class="photo-remove">×</button>
 <input type="checkbox" name="${kind==='draft'?'remove_draft_photos':'remove_photos'}" value="${i}" hidden></div>`).join('')}</div>`;
}
const providerInputs=p=>`<div class="fields">${field('name','Listing name',p.name,'text','required')}${select('type','Provider type',[['shop','Repair shop'],['independent','Independent technician']],p.type,true)}${field('address','Shop address',p.address,'text','required')}${field('contact_phone','Mobile number',p.contact_phone,'tel','inputmode="numeric" maxlength="11" pattern="09[0-9]{9}" placeholder="09XXXXXXXXX"')}${field('tags','Service keywords',p.tags,'text','placeholder="e.g. motorcycle battery tire"')}</div>
 ${area('description','Public description',p.description,'required')}${area('employees','Employee names and roles',p.employees)}
 <div><strong>Repair categories${mark}</strong><div class="actions">${check('vehicle','Vehicle repairs',p.categories?.includes('vehicle'))}${check('hardware','Hardware repairs',p.categories?.includes('hardware'))}</div></div>
 <div class="fields">${field('lat','Latitude',p.lat,'number','step="any" required')}${field('lng','Longitude',p.lng,'number','step="any" required')}</div>${action('gps','Auto-fill latitude and longitude','quiet')}${upload(p.photos?.length?'Add photos (up to three total)':'Provider photos (up to three)',true,!p.photos?.length)}${photoEditor(p)}`;
function adminProviderCard(p){
 return `<article class="card"><div class="row"><h3>${esc(p.name)}</h3>${pill(p.status,p.status==='verified'?'ok':'')}</div>
 <p>${esc(p.description)}</p><p class="meta">${esc(p.address)} · ${p.lat}, ${p.lng}</p><p class="meta">${esc(p.categories.join(', '))} · ${esc(p.tags)}</p>${photos(p.photos)}
 ${p.status==='pending'?form('verify',select('action','Decision',[['approve','Approve'],['changes','Request changes']],'',true)+'<div data-verify-reason hidden>'+area('reason','Reason for changes','','required')+'</div>','Save decision',p.user_id):''}</article>`;
}
function reportCard(r){
 return `<details class="panel envelope"><summary><span><strong>Report #${r.id}</strong><small>${esc(r.reporter_name)} reported ${esc(r.target_name)} · ${when(r.created)}</small></span>${pill(r.status)}</summary>
 <div class="envelope-body"><p class="preserve">${esc(r.reason)}</p>
 ${r.reported_comment?`<blockquote>${esc(r.reported_comment)}</blockquote>`:''}${photos(r.photos)}
 ${r.status==='open'?form('resolve',select('action','Decision',[['dismiss','Dismiss report'],...(r.request_id?[['cancel','Cancel linked request']]:[]),['suspend','Suspend account']],'',true)+area('reason','Decision reason','','required')+'<div data-report-days hidden>'+field('days','Suspension duration (days)',3,'number','required min="1" max="365"')+'</div>','Resolve report',r.id):`<p><strong>${fmt(r.resolution)}</strong> · ${esc(r.resolution_reason)}</p>`}</div></details>`;
}
async function adminPage(page,sub){
 if(page==='home'){
  const d=await api('/admin/overview');
  return header('Admin dashboard','Review provider applications and reports.')+
   `<div class="metrics"><a href="#pending"><strong>${d.providers.length}</strong>Pending providers</a><a href="#reports"><strong>${d.reports.length}</strong>Open reports</a><a href="#accounts"><strong>${d.accounts}</strong>Accounts</a></div>
   <div class="fields"><section class="panel"><h2>Latest applications</h2>${d.providers.slice(0,5).map(p=>`<a class="list-item" href="#pending/${p.user_id}">${esc(p.name)}${pill(p.type)}</a>`).join('')||empty('No pending applications.')}</section>
   <section class="panel"><h2>Latest reports</h2>${d.reports.slice(0,5).map(r=>`<a class="list-item" href="#reports/${r.id}">Report #${r.id}${pill('open')}</a>`).join('')||empty('No open reports.')}</section></div>`;
 }
 if(page==='pending'){
  const all=await api('/admin/providers'), selected=sub?all.filter(p=>p.user_id===Number(sub)):all.filter(p=>p.status==='pending');
  return header('Pending providers','Review location, photos, and services.',sub?link('pending','All pending'):'')+
   '<div class="stack">'+(selected.map(adminProviderCard).join('')||empty('No providers are waiting for review.'))+'</div>';
 }
 if(page==='reports'){
  const all=await api('/admin/reports');
  const selected=sub==='resolved'?all.filter(r=>r.status==='resolved'):sub?all.filter(r=>r.id===Number(sub)):all.filter(r=>r.status==='open');
  return header('Reports','Review reports from chats, requests, and provider feedback.',link('reports','Open')+link('reports/resolved','Resolved'))+
   '<div class="stack">'+(selected.map(reportCard).join('')||empty('No reports in this view.'))+'</div>';
 }
 if(page==='accounts'){
  const all=await api('/admin/accounts');
  if(sub==='new')return header('Add account','Create an account for a client, provider, or administrator.',link('accounts','Back'))+form('admin-create',
   select('role','Account role',[['client','Client'],['provider','Provider'],['admin','Administrator']],'client',true)+
   field('name','Account name','','text','required')+field('email','Email','','email','required')+field('password','Temporary password','','password','required minlength="8"')+
   '<details data-verified-option hidden><summary>Set up an already verified provider</summary>'+check('verified','Verify with the listing below',false)+'<fieldset data-verified-fields disabled>'+providerInputs({}).replace('name="name"','name="listing_name"')+'</fieldset></details>','Create account');
  if(sub){
   const a=all.find(x=>x.id===Number(sub));
   if(!a)return header('Accounts')+empty('Account unavailable.');
   return header(a.name,a.email,link('accounts','Back to accounts'))+
    `<div class="panel"><div class="actions">${pill(a.role)}${a.status?pill(a.status):''}</div><p>Created ${when(a.created)} · Last online ${when(a.last_seen)}</p><p>Active sessions: ${a.active_sessions} · Reports: ${a.flags} · Suspended until: ${when(a.suspended_until)}</p>${a.suspension_reason?`<p>${esc(a.suspension_reason)}</p>`:''}</div>
    <div class="fields">${form('account','<input type="hidden" name="action" value="edit">'+field('name','Name',a.name,'text','required')+field('email','Email',a.email,'email','required'),'Save account',a.id)}
    ${form('account','<input type="hidden" name="action" value="password">'+field('password','Temporary password','','password','required minlength="8"'),'Reset password',a.id)}
    ${a.id!==me.id?form('account','<input type="hidden" name="action" value="suspend">'+field('days','Suspension days',3,'number','min="1" max="365" required')+area('reason','Reason',a.suspension_reason,'required'),a.suspended_until>new Date().toISOString()?'Edit suspension':'Suspend account',a.id)+(a.suspended_until>new Date().toISOString()?form('account','<input type="hidden" name="action" value="lift">'+area('reason','Reason for lifting','','required'),'Lift suspension',a.id):'')+form('account','<input type="hidden" name="action" value="delete">'+area('reason','Reason','','required'),'Permanently delete',a.id):''}</div>`;
  }
  return header('Accounts','Manage clients, repair providers, and administrators.',link('accounts/new','Add account','primary'))+
   [['client','Clients'],['provider','Service providers'],['admin','Administrators']].map(([role,title])=>`<section class="panel"><h2>${title}</h2>${all.filter(a=>a.role===role).map(a=>`<a class="list-item" href="#accounts/${a.id}"><div><strong>${esc(a.name)}</strong><small>${esc(a.email)}</small></div>${pill(a.suspended_until && a.suspended_until>new Date().toISOString()?'Suspended':a.status||'Active')}</a>`).join('')||empty('No accounts.')}</section>`).join('');
 }
 if(page==='audit')return header('Audit history','Review dated account, verification, and moderation actions.')+
  '<div class="stack">'+((await api('/admin/audit')).map(a=>`<div class="list-item"><div><strong>${fmt(a.action)}</strong><small>${esc(a.name)} · ${when(a.created)}</small></div>${esc(a.details)}</div>`).join('')||empty('No admin actions recorded.'))+'</div>';
 return null;
}
async function sharedPage(page,sub,third){
 if(page==='profile'){
  if(me.role==='provider'){
   const p=await api('/provider-profile');
   return header('Provider profile','Update your public listing and verification details.')+verificationNotice(p)+form('provider',providerInputs(p),p.status==='verified'?'Save profile':'Submit for verification');
  }
  const assets=await api('/assets');
  return header('Edit profile','Manage your contact information and saved repair items.')+
   form('profile',field('name','Full name',me.name,'text','required')+field('phone','Mobile number',me.phone,'tel','inputmode="numeric" maxlength="11" pattern="09[0-9]{9}" placeholder="09XXXXXXXXX"')+field('address','Address',me.address)+area('bio','About me (optional)',me.bio,'maxlength="500"')+upload('Profile photo (optional)')+photo(me.avatar,'Current profile photo'),'Save profile')+
   '<h2 class="section-head">Saved devices and vehicles</h2>'+
   assets.map(a=>`<details class="panel"><summary>${esc(itemName(a)+' '+a.model)}</summary>${assetForm(a)}${action('remove-asset','Remove saved item','danger',a.id)}</details>`).join('')+
   `<h3>Add an item</h3>${assetForm({})}`;
 }
 if(page==='settings'){
  const p=me.role==='provider'?await api('/provider-profile'):null;
  return header('Settings','Manage activity alerts, location, and availability.')+form('settings',`
  ${check('messages','New message alerts',me.prefs.messages!==false)}${check('updates','Request update alerts',me.prefs.updates!==false)}${check('location','Allow location autofill',me.prefs.location!==false)}
  ${select('language','Language',['English'],'English')}${p?check('available','Available for new requests',p.available)+check('distress','Accept vehicle distress requests',p.distress):''}`,'Save changes');
 }
 if(page==='about')return header('About Re-Pair','A repair directory and request system for Bulan, Sorsogon.')+
  `<section class="panel"><h2>Find repair help</h2><p>Browse verified repair shops and independent technicians on the Bulan map or in the directory. Provider profiles list specialties, availability and feedback from clients.</p>
  <h2>Choose the right request</h2><p><strong>Service Request</strong> helps you match a vehicle or hardware problem with available providers. <strong>Vehicle Distress</strong> is for roadside vehicle breakdowns and needs a photo and your location. A provider can accept your request and coordinate with you in chat.</p>
  <h2>Reviews and reports</h2><p>Clients can leave a rating after both sides send a message. Use the report option in chat if an administrator needs to review an issue. The client and provider agree on repair details and costs directly.</p></section>`;
 if(page==='notifications' && sub){
  const id=Number(sub);
  const n=await api('/notifications/'+id);
  if(!n.read) await api('/notifications/'+id+'/read',{});
  return header(n.title,when(n.created),link('notifications','All notifications'))+
   `<article class="panel notice-detail"><p>${esc(n.body)}</p>
   ${n.request?`<section class="notice-context"><h2>${esc(n.request.item)} · Request #${n.request.id}</h2>${pill(n.request.status)}<p class="preserve">${esc(n.request.problem)}</p>${photos(n.request.photos)}</section>`:''}
   ${n.report?`<section class="notice-context"><h2>Response to report #${n.report.id} against ${esc(n.report.target)}</h2>
   <p><strong>Decision</strong> · ${esc(n.report.outcome)}</p><p class="preserve"><strong>Decision reason</strong> · ${esc(n.report.reason||'No reason was recorded.')}</p>
   <h3>What you reported</h3><p class="meta">${esc(n.report.source)}${n.report.request_id?' #'+n.report.request_id:''} · ${when(n.report.submitted)}</p>
   <p class="preserve">${esc(n.report.original_reason)}</p>${n.report.photos.length?`<h3>Your evidence photos</h3>${photos(n.report.photos)}`:''}</section>`:''}
   ${n.detail?`<p class="preserve">${['suspension','lifted','changes'].includes(n.category)?'<strong>Reason</strong> · ':''}${esc(n.detail)}</p>`:''}
   ${n.action?`<a class="btn secondary" href="${esc(n.action.href)}">${esc(n.action.label)} →</a>`:''}</article>`;
 }
 if(page==='notifications'){
  const notices=await api('/notifications');
  return header('Notifications','Messages, requests, and account updates.',action('read-all','Mark all as read'))+
   '<div class="stack">'+(notices.map(n=>`<a class="list-item" href="#notifications/${n.id}"><div><strong>${esc(n.title)}</strong><small>${esc(n.body)} · ${when(n.created)}</small></div>${n.read?'':pill('New','ok')}</a>`).join('')||empty('No notifications yet.'))+'</div>';
 }
 if(page==='chats'){
  const chats=await api('/chats');
  return header('Messages','Contact History')+'<div class="stack">'+(chats.map(c=>`<div class="list-item contact-entry">${avatar(c.name,c.avatar)}<a class="chat-inbox-link" href="#chat/${c.id}"><div><strong>${esc(c.name)}</strong><small>${esc(c.last_message||'Start the conversation')}</small></div><span aria-hidden="true">→</span></a></div>`).join('')||empty('No conversations yet.'))+'</div>';
 }
 if(page==='client' && me.role==='provider'){
  const c=await api('/clients/'+Number(sub));
  return header('Client profile','Ratings and report history visible to the related provider.')+
   `<section class="panel"><div class="contact-entry">${avatar(c.name,c.avatar)}<div><h2 tabindex="0" title="${esc(pastTitle(c.past_names))}">${esc(c.name)}</h2><details><summary>Past names</summary><p>${esc(c.past_names.join(', ')||'None recorded')}</p></details></div></div>
   ${c.bio?`<h3>About this client</h3><p class="preserve">${esc(c.bio)}</p>`:''}<p><strong>${c.reports}</strong> distinct providers have submitted a report on this client.</p></section><h2 class="section-head">Ratings they left</h2>
   <div class="stack">${c.reviews.map(r=>`<div class="list-item"><div><strong>${esc(r.name)}</strong><small>${esc(r.body)}</small></div>${stars(r.rating)}</div>`).join('')||empty('No reviews yet.')}</div>`;
 }
 if(page==='chat'){
  const id=Number(sub), c=await api('/chats/'+id);
  return {html:header('Conversation','',link('chats','Contact history')+link('report/chat/'+id,'Report user','quiet'))+
   `<div class="contact-entry chat-person">${avatar(c.name,c.avatar)}<a class="chat-inbox-link" href="#${c.profile}"><strong>${esc(c.name)}</strong><span>View profile →</span></a></div>
   <div id="chat-content" class="panel bubbles" aria-label="Conversation timeline">${timeline(c)}</div>`+
   form('message',field('body','Message','','text','required maxlength="2000" autocomplete="off"'),'Send',id),after:()=>showChat(id,c)};
 }
 if(page==='report'){
  const id=Number(third);
  return header('Submit a report','Describe what happened and add any supporting photos.')+
   form('report',`<input type="hidden" name="${['chat','review','request'].includes(sub)?sub:'chat'}" value="${id}">${area('reason','Reason','','required')}${upload('Evidence (optional, up to three photos)',true)}`,'Submit report');
 }
 if(page==='request'){
  const r=await api('/requests/'+Number(sub)), own=r.recipients[0];
  const autoChat=me.role==='client' && r.status==='open';
  const waiting=r.kind==='distress' && r.status==='open' && me.role==='client';
  return {html:header(labelKind(r.kind)+' #'+r.id,itemName(r)+' · '+when(r.created),me.role==='client'?link('requests','My requests'):link('incoming','Back to requests'))+
   `<section class="panel" ${autoChat?'data-auto-chat':''}><div class="row">${pill(r.status,r.status==='assigned'||r.status==='accepted'?'ok':'')}${own?.status==='closed'&&r.claimed_by?pill('Already claimed'):''}</div>
   ${waiting?`<p class="waiting"><span></span>${r.recipients.length?'Waiting for a provider to claim your request…':'No eligible providers were available when this request was sent.'}</p>`:''}
   <h2>${esc(itemName(r))} ${esc(r.brand)} ${esc(r.model)}</h2>${r.item_description?`<p class="preserve"><strong>Item description</strong> · ${esc(r.item_description)}</p>`:''}<p class="preserve"><strong>Problem</strong> · ${esc(r.problem)}</p>
   ${me.role==='provider'?`<p><strong>Client</strong> · <a href="#client/${r.client}">${esc(r.client_name)}</a></p>`:''}<p><strong>Location</strong> · ${esc(r.address||'Not provided')}${r.lat!==null&&r.lng!==null?' · '+r.lat+', '+r.lng:''}</p>${photos(r.photos)}
   <div class="actions">${me.role==='client'&&r.status==='open'?action('cancel','Cancel request','danger',r.id):''}
   ${me.role==='provider'&&own?.status==='pending'?action('accept',r.kind==='distress'?'Claim distress request':'Accept request','primary',r.id)+action('decline','Decline','secondary',r.id):''}
   ${me.role==='provider'?link('report/request/'+r.id,'Report request','quiet'):''}</div></section>
   <h2 class="section-head">Providers</h2>${r.addable?.length?form('add-provider',select('provider','Add another provider',r.addable.map(p=>[String(p.user_id),p.name+' · score '+p.score]),'',true),'Add provider',r.id):''}<div class="stack">${r.recipients.map(e=>`<div class="list-item"><div><strong>${esc(e.name)}</strong><small>${stars(e.rating)}</small></div><div class="actions">${pill(e.status)}${e.status==='accepted'&&e.chat_id?link('chat/'+e.chat_id,'Open chat','primary'):''}</div></div>`).join('')||empty('No providers notified.')}</div>
   ${me.role==='client'&&r.ranking.length?`<h2 class="section-head">Smart Matching ranking</h2><div class="stack">${r.ranking.map((p,i)=>`<div class="list-item"><div><strong>${i+1}. ${esc(p.name)}</strong><small>${matchMeta(p)}</small></div>${pill('Score '+p.score)}</div>`).join('')}</div>`:''}`,
   after:()=>markSeen('request',r.id,r.notice_cursor)};
 }
 return null;
}
function assetForm(a){
 return form('asset',`<input type="hidden" name="id" value="${a.id||''}">${select('category','Category',[['vehicle','Vehicle'],['hardware','Hardware']],a.category,true)}${select('item','Item type',a.category==='hardware'?hardware:vehicles,a.item,true)}${otherField(a.other_item)}
 <div class="fields">${field('brand','Brand',a.brand)}${field('model','Model',a.model)}</div>${area('description','Saved description',a.description)}`,a.id?'Update item':'Save item');
}
function timeline(chat){
 const events=[
  ...chat.messages.filter(m=>m.sender!==null||!/ accepted your distress request\.$/.test(m.body)).map(m=>({...m,at:m.created})),
  ...chat.acceptance.map(a=>({...a,acceptance:true}))
 ];
 events.sort((a,b)=>a.at.localeCompare(b.at)||Number(!!b.acceptance)-Number(!!a.acceptance)||a.id-b.id);
 return events.map(e=>e.acceptance?
  `<div class="chat-event"><p>${esc(e.text)}</p></div>`:
  `<div class="bubble ${e.sender===me.id?'mine':e.sender===null?'system':''}"><p class="preserve">${esc(e.body)}</p><small>${when(e.created)}</small></div>`
 ).join('')||empty('Start the conversation with a message.');
}
function updateChat(chat){
 const el=document.querySelector('#chat-content');
 if(!el)return;
 const signature=JSON.stringify([chat.messages.at(-1)?.id,chat.acceptance.map(e=>[e.id,e.text])]);
 if(signature!==lastChat){
  const atBottom=!lastChat||el.scrollHeight-el.scrollTop-el.clientHeight<85;
  el.innerHTML=timeline(chat);
  if(atBottom)el.scrollTop=el.scrollHeight;
  lastChat=signature;
 }
}
let delayedSeen;
async function markSeen(kind,id,through){
 if(!through)return;
 const current=route(),user=me?.id;
 if(document.hidden){delayedSeen={kind,id,through,current,user};return;}
 try{
  await api('/notifications/read-context',{kind,id,through});
  if(me?.id===user)refreshAlerts();
 }catch{}
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden || !delayedSeen)return;
 const {kind,id,through,current,user}=delayedSeen;
 delayedSeen=null;
 if(route()===current && me?.id===user)markSeen(kind,id,through);
});
function showChat(id,chat){
 updateChat(chat);
 markSeen('chat',id,chat.notice_cursor);
}
function toggleControl(formEl,selector,show){
 const zone=formEl.querySelector(selector);
 if(!zone)return;
 zone.hidden=!show;
 for(const input of zone.querySelectorAll('input,textarea,select,fieldset'))input.disabled=!show;
}
function syncForm(f){
 if(f.dataset.form==='asset'){
  const select=f.elements.namedItem('item'), items=f.elements.category.value==='hardware'?hardware:vehicles, current=select.value;
  if(select.options[0]?.value!==items[0]) select.replaceChildren(...items.map(item=>new Option(item,item)));
  if(items.includes(current))select.value=current;
 }
 if(f.querySelector('[data-other]'))toggleControl(f,'[data-other]',f.elements.namedItem('item').value.startsWith('Other '));
 if(f.dataset.form==='verify')toggleControl(f,'[data-verify-reason]',f.elements.action.value==='changes');
 if(f.dataset.form==='resolve')toggleControl(f,'[data-report-days]',f.elements.action.value==='suspend');
 if(f.dataset.form==='admin-create'){
  const provider=f.elements.role.value==='provider', group=f.querySelector('[data-verified-option]');
  group.hidden=!provider;
  f.elements.verified.disabled=!provider;
  f.querySelector('[data-verified-fields]').disabled=!provider||!f.elements.verified.checked;
 }
}
document.addEventListener('change',e=>{const f=e.target.closest('[data-form]');if(f)syncForm(f);});
async function render(){
 const current=++sequence;
 const next=route();
 if(renderedRoute!==next){
  if(routeTrail.at(-1)===next) routeTrail.pop();
  else if(renderedRoute)routeTrail.push(renderedRoute);
  renderedRoute=next;
 }
 mapObserver?.disconnect();
 lastChat=0;
 const [page,sub,third]=route().split('/');
 try{
  if(!me){app.innerHTML='';showPublic(page,sub==='provider'?'provider':'client');return;}
  showPublic(null,'client');
  let view=me.role==='client'?await clientPage(page,sub):me.role==='provider'?await providerPage(page):await adminPage(page,sub);
  if(view===null) view=await sharedPage(page,sub,third);
  if(current!==sequence) return;
  if(!view)view=header('Page unavailable')+link('home','Go home');
  app.innerHTML=shell(typeof view==='string'?view:view.html);
  for(const f of app.querySelectorAll('[data-form]'))syncForm(f);
  if(typeof view!=='string') view.after?.();
  refreshAlerts();
 }catch(error){
  if(current!==sequence)return;
  if(error.status===401){me=null;go('login/client');return;}
  app.innerHTML=shell(header('Unable to open this page')+empty(error.message)+link('home','Go home'));
 }
}
function readImage(file) {
 if(file.size>2*1024*1024) throw new Error('Each photo must be 2 MB or less.');
 if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Choose a PNG, JPEG, or WebP photo.');
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve({data:reader.result,name:file.name});
  reader.onerror=()=>reject(new Error('A photo could not be opened.'));
  reader.readAsDataURL(file);
 });
}
const uploadQueues=new WeakMap();
function uploadState(input){
 if(!uploadQueues.has(input))uploadQueues.set(input,{items:[],error:'',loading:Promise.resolve()});
 return uploadQueues.get(input);
}
function uploadLimit(input){
 return input.multiple?(input.closest('form').dataset.form==='new-request'?10:3):1;
}
function showUpload(input,state){
 const container=input.closest('.upload-control');
 container.querySelector('.upload-previews').innerHTML=state.items.map((img,i)=>`<div class="editable-photo">${photo(img.data,img.name)}
 <button type="button" class="photo-remove" data-action="remove-upload" data-id="${i}" aria-label="Remove selected photo ${i+1}">×</button></div>`).join('');
 container.querySelector('.upload-status').textContent=state.error||(state.items.length?state.items.length+' selected':'');
}
document.addEventListener('change',e=>{
 const input=e.target;
 if(!input.matches('.upload-control input[type=file]'))return;
 const state=uploadState(input), files=[...input.files];
 input.value='';
 if(!files.length)return;
 state.loading=state.loading.then(async()=>{
  const kept=input.multiple?state.items:[];
  try{
   if(kept.length+files.length>uploadLimit(input))throw new Error('Choose up to '+uploadLimit(input)+' photos. Remove a selected photo before adding more.');
   state.items=[...kept,...await Promise.all(files.map(readImage))];
   state.error='';
  }catch(error){
   state.error=error.message;
  }
  showUpload(input,state);
 });
});
const photoDialog=document.createElement('dialog');
photoDialog.className='photo-dialog';
photoDialog.setAttribute('aria-label','Photo viewer');
photoDialog.innerHTML=`<div class="photo-toolbar"><span data-zoom-label>Fit</span><button class="btn secondary" type="button" data-action="photo-zoom-out" aria-label="Zoom photo out">−</button><button class="btn secondary" type="button" data-action="photo-zoom-in" aria-label="Zoom photo in">+</button><button class="btn secondary" type="button" data-action="photo-reset">Fit</button><button class="btn quiet" type="button" data-action="photo-close">Close</button></div><div class="photo-stage" tabindex="0" aria-label="Zoomed photo"><img alt=""></div>`;
document.body.append(photoDialog);
const stage=photoDialog.querySelector('.photo-stage'), largePhoto=stage.querySelector('img');
let photoScale=1, photoTrigger;
function redrawPhoto(){
 if(!largePhoto.naturalWidth)return;
 const fit=Math.min((stage.clientWidth-20)/largePhoto.naturalWidth,(stage.clientHeight-20)/largePhoto.naturalHeight);
 largePhoto.style.width=Math.max(1,Math.round(largePhoto.naturalWidth*fit*photoScale))+'px';
 photoDialog.querySelector('[data-zoom-label]').textContent=Math.round(photoScale*100)+'%';
}
function inspectPhoto(img){
 photoScale=1;photoTrigger=img;
 largePhoto.alt=img.alt;
 photoDialog.showModal();
 largePhoto.src=img.currentSrc||img.src;
 stage.scrollLeft=0;stage.scrollTop=0;redrawPhoto();
}
largePhoto.addEventListener('load',redrawPhoto);
window.addEventListener('resize',()=>{if(photoDialog.open)redrawPhoto();});
photoDialog.addEventListener('close',()=>photoTrigger?.focus());
document.addEventListener('keydown',e=>{
 if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-inspect-photo]')){
  e.preventDefault();inspectPhoto(e.target);
 }
});
async function fields(formEl) {
 const data=new FormData(formEl),b={};
 for(const [key,value] of data){
  if(value instanceof File) continue;
  b[key]=value;
 }
 for(const name of ['vehicle','hardware','verified','messages','updates','location','available','distress']){
  if(formEl.elements[name])b[name]=!formEl.elements[name].matches(':disabled')&&formEl.elements[name].checked;
 }
 if(formEl.elements.providers)b.providers=data.getAll('providers').map(Number);
 for(const input of formEl.querySelectorAll('.upload-control input[type=file]:not(:disabled)')){
  const state=uploadState(input);
  await state.loading;
  if(state.error)throw new Error(state.error);
  if(input.dataset.uploadRequired && !state.items.length)throw new Error('Attach at least one photo.');
  if(input.multiple)b.photos=state.items.map(item=>item.data);
  else if(state.items.length)b.photo=state.items[0].data;
 }
 if(formEl.querySelector('[name=remove_photos]'))b.remove_photos=data.getAll('remove_photos').map(Number);
 if(formEl.querySelector('[name=remove_draft_photos]'))b.remove_draft_photos=data.getAll('remove_draft_photos').map(Number);
 b.categories=['vehicle','hardware'].filter(name=>b[name]);
 return b;
}
let busy=false;
document.addEventListener('submit',async e=>{
 const f=e.target.closest('[data-form]');
 if(!f)return;
 e.preventDefault();
 if(busy)return;
 busy=true;
 const button=f.querySelector('button[type=submit]');
 button.disabled=true;
 const errorLine=f.querySelector('.form-error'), notice=f.querySelector('[data-form-notice]');
 errorLine.hidden=true;
 notice.hidden=true;
 try{
  const b=await fields(f),id=Number(f.dataset.id);
  switch(f.dataset.form){
   case 'login': case 'register': {
    const result=await api('/'+f.dataset.form,{...b,admin:b.admin==='yes'});me=result.user;routeTrail.length=0;renderedRoute=undefined;go('home');break;
   }
   case 'new-request':
    const revising=route().startsWith('edit-request/');
    f.dataset.token ||= revising&&draft?.token || Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
    b.token=f.dataset.token;
    if(revising && draft?.photos?.length){
     b.photos=[...draft.photos.filter((_,i)=>!b.remove_draft_photos?.includes(i)),...(b.photos||[])];
     if(b.photos.length>10)throw new Error('Keep up to ten request photos in total.');
    }
    delete b.remove_draft_photos;
    if(b.kind==='distress') {const r=await api('/requests',b);go('request/'+r.id);}
    else {const {photos,...input}=b;matches=await api('/match',input);draft=b;go('matches');}
    break;
   case 'send-match': {const r=await api('/requests',{...draft,providers:b.providers});draft=null;go('request/'+r.id);break;}
   case 'add-provider': await api('/requests/'+id+'/providers',b);say('Provider added.');render();break;
   case 'provider': await api('/provider-profile',b);say('Provider profile saved.');go('home');break;
   case 'profile': await api('/profile',b);me=(await api('/me')).user;say('Profile saved.');render();break;
   case 'asset': await api('/assets',b);say('Item saved.');render();break;
   case 'settings': await api('/settings',b);me=(await api('/me')).user;say('Settings saved.');render();break;
   case 'review': await api('/providers/'+id+'/review',b);say('Review saved.');render();break;
   case 'review-edit': {
    const result=await api('/reviews/'+id+'/edit',b);
    say(result.changed?'Review updated. '+result.edits_left+' edits left today.':'No changes to save.');
    render();break;
   }
   case 'report': await api('/reports',b);say('Report submitted.');go(b.chat?'chat/'+b.chat:b.request?'request/'+b.request:'reviews');break;
   case 'message': await api('/chats/'+id,b);f.reset();showChat(id,await api('/chats/'+id));f.elements.body.focus();break;
   case 'verify': await api('/admin/providers/'+id,b);say('Decision recorded.');go('pending');break;
   case 'resolve': await api('/admin/reports/'+id,b);say('Report resolved.');go('reports');break;
   case 'admin-create': {
    const a=await api('/admin/accounts',b);say('Account created.');go('accounts/'+a.id);break;
   }
   case 'account':
    if(b.action==='delete'&&!confirm('Permanently delete this account?'))break;
    await api('/admin/accounts/'+id,b);
    say('Account updated.');go(b.action==='delete'?'accounts':'accounts/'+id);break;
  }
 }catch(error){
  errorLine.textContent=error.message||'Unable to save.';errorLine.hidden=false;
  if(error.notice){
   notice.hidden=false;
   notice.innerHTML=`<details class="panel"><summary>View suspension notice</summary><h2>${esc(error.notice.title)}</h2><p><strong>Ends</strong> · ${when(error.notice.until)}</p><p class="preserve"><strong>Reason</strong> · ${esc(error.notice.reason||'No reason was recorded.')}</p></details>`;
  }
  say(errorLine.textContent,true);
 }
 finally{busy=false;button.disabled=false;}
});
document.addEventListener('click',async e=>{
 const inspected=e.target.closest('[data-inspect-photo]');
 if(inspected){e.preventDefault();inspectPhoto(inspected);return;}
 const btn=e.target.closest('[data-action]');
 if(!btn)return;
 const id=Number(btn.dataset.id);
 try{
  switch(btn.dataset.action){
   case 'menu': {const sidebar=document.querySelector('#sidebar');btn.setAttribute('aria-expanded',String(sidebar.classList.toggle('open')));break;}
   case 'logout':await api('/logout',{});me=null;draft=null;routeTrail.length=0;renderedRoute=undefined;go('home');break;
   case 'expand':selectedPin=id;mapCenter={...center};zoom=14;go('map');break;
   case 'back':go(routeTrail.at(-1)||'home');break;
   case 'photo-zoom-in':photoScale=Math.min(4,photoScale+.25);redrawPhoto();break;
   case 'photo-zoom-out':photoScale=Math.max(.5,photoScale-.25);redrawPhoto();break;
   case 'photo-reset':photoScale=1;redrawPhoto();break;
   case 'photo-close':photoDialog.close();break;
   case 'remove-upload': {
    const input=btn.closest('.upload-control').querySelector('input'), state=uploadState(input);
    await state.loading;
    state.items.splice(id,1);state.error='';
    showUpload(input,state);break;
   }
   case 'toggle-photo': {
    const wrapper=btn.closest('.editable-photo'), input=wrapper.querySelector('input');
    input.checked=!input.checked;
    wrapper.classList.toggle('marked',input.checked);
    btn.textContent=input.checked?'Undo':'×';
    btn.setAttribute('aria-pressed',String(input.checked));
    btn.setAttribute('aria-label',(input.checked?'Undo removal of photo ':'Remove photo ')+btn.dataset.photoLabel);
    break;
   }
   case 'pin':selectedPin=id;redrawMap?.();break;
   case 'close-pin':selectedPin=null;redrawMap?.();break;
   case 'recenter':mapCenter={...center};zoom=14;redrawMap?.();break;
   case 'zoom-in':zoom=Math.min(17,zoom+1);redrawMap?.();break;
   case 'zoom-out':zoom=Math.max(12,zoom-1);redrawMap?.();break;
   case 'gps': {
    if(me.prefs.location===false)throw new Error('Location autofill is disabled in Settings.');
    if(!navigator.geolocation)throw new Error('Enter your coordinates manually.');
    navigator.geolocation.getCurrentPosition(pos=>{
     const f=btn.closest('form');f.elements.lat.value=pos.coords.latitude.toFixed(6);f.elements.lng.value=pos.coords.longitude.toFixed(6);
    },()=>say('Location unavailable. You can enter coordinates manually.',true),{timeout:10000});
    break;
   }
   case 'contact':go('chat/'+(await api('/providers/'+id+'/contact',{})).chat);break;
   case 'accept':go('chat/'+(await api('/requests/'+id+'/accept',{})).chat);break;
   case 'decline':await api('/requests/'+id+'/decline',{});go('incoming');break;
   case 'cancel':if(confirm('Cancel this request?')){await api('/requests/'+id+'/cancel',{});render();}break;
   case 'remove-asset':await api('/assets/'+id+'/remove',{});render();break;
   case 'read-all':await api('/notifications/read',{});render();break;
  }
 }catch(error){say(error.message,true);if(btn.dataset.action==='accept')render();}
});
let pollBusy=false;
async function refreshAlerts(){
 if(!me)return;
 try{
  const notices=await api('/notifications'),el=document.querySelector('#alerts');
  if(el){const unread=notices.filter(n=>!n.read).length;el.textContent='Notifications'+(unread?' · '+unread:'');}
 }catch{}
}
setInterval(async()=>{
 if(!me||pollBusy||document.hidden)return;
 pollBusy=true;
 const current=route(),[p,id]=current.split('/');
 try{
  await refreshAlerts();
  if(p==='chat'){
   const c=await api('/chats/'+Number(id));
   if(route()===current) showChat(Number(id),c);
  }else if(p==='request'&&document.querySelector('[data-auto-chat]')){
   const r=await api('/requests/'+Number(id)+'?status_only=1');
   const recipient=r.recipients.find(x=>x.status==='accepted');
   if(route()===current){
    markSeen('request',r.id,r.notice_cursor);
    if(recipient?.chat_id)go('chat/'+recipient.chat_id);
    else if(r.status!=='open')render();
   }
  }else if(p==='incoming'&&!document.querySelector('#sidebar.open')) {
   render();
  }
 }catch{}finally{pollBusy=false;}
},4500);
window.addEventListener('hashchange',()=>{window.scrollTo(0,0);render();});
try{me=(await api('/me')).user;}catch(e){say(e.message,true);}
render();
}
