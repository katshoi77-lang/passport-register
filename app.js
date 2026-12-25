const $=id=>document.getElementById(id);
const db=supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{storage:sessionStorage}});
const FIELDS=['SERIAL NO.','AGENT NAME','WORKER NAME','PASSPORT NO.','PASSPORT STATUS','MEDICAL NAME','COMPANY NAME','HANDOVER TO','REMARKS','IN OFFICE','DATE','MEDICAL STATUS','MIGRAMS STATUS'];
let role, page=0, logPage=0, current;
async function call(fn,args){const {data,error}=await db.rpc(fn,args);if(error){$('msg').textContent=$('err').textContent=error.message;throw error;}$('msg').textContent=$('err').textContent='';return data;}
function el(tag,text,parent){const e=document.createElement(tag);e.textContent=text??'';parent.append(e);return e;}
function row(t,cells,tag='td'){const tr=el('tr','',t);cells.forEach(c=>el(tag,c,tr));return tr;}
const admins=()=>document.querySelectorAll('.adm').forEach(e=>{if(e.id!=='imp')e.hidden=role!=='admin';});

async function enter(){
  role=await call('my_role');
  if(role!=='admin'&&role!=='staff'){await db.auth.signOut();$('msg').textContent='Your account has no access yet. Ask an admin.';return;}
  $('login').hidden=true;$('nav').hidden=false;$('who').textContent=role;admins();tab('list');
}
async function tab(name){
  ['list','users','log'].forEach(s=>$(s).hidden=s!==name);
  if(name==='list'){$('imp').hidden=!(role==='admin'&&await call('record_count')===0);await search();}
  if(name==='users'){const t=$('utab'),list=await call('list_users');t.textContent='';
    list.forEach(u=>{const tr=row(t,[u.email]),s=el('select','',el('td','',tr));['none','staff','admin'].forEach(r=>s.add(new Option(r,r,false,r===u.role)));
      s.onchange=async()=>{try{await call('set_role',{uid:u.id,r:s.value});}catch{s.value=u.role;}};});}
  if(name==='log'){const t=$('ltab'),list=await call('list_audit',{pg:logPage});t.textContent='';row(t,['Time','Who','Action','Details'],'th');
    list.forEach(a=>row(t,[new Date(a.at).toLocaleString(),a.email,a.action,a.detail]));$('newer').disabled=!logPage;$('older').disabled=list.length<100;}
}
async function search(){
  const res=await call('search_records',{q:$('q').value.trim(),st:$('st').value.trim().toUpperCase(),pg:page}),t=$('rec');
  t.textContent='';row(t,['Serial','Worker name','Passport','Status',''],'th');
  res.rows.forEach(r=>{const tr=row(t,[r.serial,r.name,r.passport,r.status]);el('button','Open',el('td','',tr)).onclick=()=>openRecord(r.id);});
  $('count').textContent=`${res.total} records found`;$('prev').disabled=!page;$('next').disabled=(page+1)*50>=res.total;
}
async function openRecord(id){
  const r=id?await call('get_record',{rid:id}):{data:{},version:0};current={id,version:r.version};
  $('fields').textContent='';FIELDS.forEach(f=>{const i=el('input','',el('label',f,$('fields')));i.name=f;i.value=r.data[f]??'';i.required=f==='WORKER NAME';});
  $('del').hidden=!id||role!=='admin';$('err').textContent='';$('dlg').showModal();
}
function readWorkbook(buf){
  const ws=XLSX.read(buf,{cellDates:true}).Sheets['ONLY-ENTRY'];if(!ws)throw new Error('No sheet named ONLY-ENTRY.');
  const all=XLSX.utils.sheet_to_json(ws,{header:1,defval:'',UTC:true});
  const clean=v=>v instanceof Date?v.toISOString().slice(0,10):String(v??'').trim();
  const h=all.findIndex(r=>r.some(v=>clean(v)==='PASSPORT NO.'));if(h<0)throw new Error('No PASSPORT NO. column.');
  const head=all[h].map(clean);
  return all.slice(h+1).map(r=>Object.fromEntries(FIELDS.map(f=>[f,clean(r[head.indexOf(f)])]))).filter(o=>o['WORKER NAME']||o['PASSPORT NO.']);
}
$('file').onchange=async e=>{
  try{const items=readWorkbook(await e.target.files[0].arrayBuffer());e.target.disabled=true;
    $('count').textContent='Importing…';await call('import_records',{items});await tab('list');
  }catch(x){$('msg').textContent=x.message;}finally{e.target.disabled=false;}
};
$('login').onsubmit=async e=>{e.preventDefault();const {error}=await db.auth.signInWithPassword({email:$('email').value,password:$('pass').value});
  $('pass').value='';if(error)$('msg').textContent=error.message;else enter();};
$('out').onclick=async()=>{await db.auth.signOut();location.reload();};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
$('find').onsubmit=e=>{e.preventDefault();page=0;search();};
$('prev').onclick=()=>{page--;search();};$('next').onclick=()=>{page++;search();};
$('newer').onclick=()=>{logPage--;tab('log');};$('older').onclick=()=>{logPage++;tab('log');};
$('add').onclick=()=>openRecord(null);$('close').onclick=()=>$('dlg').close();
$('dlg').onclose=()=>$('fields').textContent='';
$('edit').onsubmit=async e=>{e.preventDefault();await call('save_record',{rid:current.id,d:Object.fromEntries(new FormData(e.target)),v:current.version});$('dlg').close();search();};
$('del').onclick=async()=>{if(confirm('Delete this record?')){await call('delete_record',{rid:current.id});$('dlg').close();search();}};
db.auth.getSession().then(({data})=>{if(data.session)enter();});
