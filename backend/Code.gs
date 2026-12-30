// Memoria compartida para el programa de himnos.
// Usa exclusivamente la memoria interna del proyecto.
const MAX_ROOMS=25, MAX_SD=20, MAX_BYTES=400000, MAX_VALUE=8500;
const DAY=86400000, PREFIX='v2:';
const ROLES=['Previo 1','Previo 2','Inicio','Texto','Lectura Bíblica','Cambio de Cargo','Arrepentimiento','Santa Cena','Especial 1','Final Comunidad','Final Coro','Descongregación 1','Descongregación 2'];
function output_(o){return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON)}
function doGet(e){return output_({ok:true,api:'himnos-v2',maxRooms:MAX_ROOMS,maxSD:MAX_SD})}
function doPost(e){
  try{const raw=e.postData.contents;if(raw.length>25000)fail_('Solicitud demasiado grande');return output_(action_(JSON.parse(raw)))}
  catch(e){return output_({ok:false,error:e.message==='Solicitud demasiado grande'?e.message:'Solicitud inválida'})}
}
function fail_(msg){throw new Error(msg)}
function len_(text){return encodeURIComponent(text).replace(/%[0-9A-F]{2}/g,"x").length}
function code_(v){if(typeof v!=='string'||!/^\d{6}$/.test(v))fail_('El código debe tener seis cifras.');return v}
function month_(v){if(typeof v!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(v))fail_('Mes inválido.');return v}
function text_(v,n){
  if(typeof v!=='string'||v.length>n||/[<>\u0000-\u001f\u007f]/.test(v))fail_('Texto inválido o demasiado largo.');
  return v.trim();
}
function date_(d,m){
  if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||d.slice(0,7)!==m)fail_('La fecha debe corresponder al mes del programa.');
  const t=new Date(d+'T00:00:00Z');if(isNaN(t.getTime())||t.toISOString().slice(0,10)!==d)fail_('Fecha inválida.');return d;
}
function expiry_(month,now){
  const [y,m]=month.split('-').map(Number);
  const end=Date.UTC(y,m,1,3);
  return Math.min(now+120*DAY, Math.max(now+7*DAY,end+60*DAY));
}
function uid_(){return Utilities.getUuid()}
function id_(v){if(typeof v!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)))fail_('Identificador inválido.');return v.toLowerCase()}
function version_(v){if(!Number.isSafeInteger(v)||v<0||v>1000000)fail_('Versión inválida.');return v}
function hymns_(h){
  if(!Array.isArray(h)||h.length!==ROLES.length)fail_('Se esperaban los 13 campos de himnos.');
  return h.map(t=>{
    if(!Array.isArray(t)||t.length!==3)fail_('Formato de himno inválido.');
    let [book,num,stanzas]=t;book=text_(book,2).toUpperCase();num=text_(num,12);stanzas=text_(stanzas,32);
    if(!book&&!num&&!stanzas)return ['','',''];
    if(!['HR','HI','HC'].includes(book)||!(/^[0-9]{1,6}[a-zA-Z]{0,3}$/.test(num)))fail_('Completá himnario y número válido o dejá el campo vacío.');
    return [book,num,stanzas];
  });
}
function service_(s,room){
  if(!s||typeof s!=='object')fail_('Servicio inválido.');
  return {id:id_(s.id),date:date_(s.date,room.month),version:version_(s.version),hymns:hymns_(s.hymns)};
}
function roomKey_(c){return PREFIX+'R:'+c}
function servicePrefix_(c){return PREFIX+'S:'+c+':'}
function getRoom_(all,code,now){
  const raw=all[roomKey_(code)]; if(!raw)fail_('Sala inexistente o vencida.');
  const r=JSON.parse(raw);if(r.until<=now)fail_('Sala inexistente o vencida.');delete r.rehearsal;return r;
}
function services_(all,c){return Object.keys(all).filter(k=>k.startsWith(servicePrefix_(c))).map(k=>JSON.parse(all[k])).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))}
function result_(all,r){return {ok:true,room:r,services:services_(all,r.code)}}
function commit_(p,all,changes){
  let total=0;
  const prospective=Object.assign({},all,changes);
  Object.keys(prospective).forEach(k=>{
    const v=prospective[k];
    if(len_(v)>MAX_VALUE)fail_('El bloque supera el tamaño permitido.');
    total+=len_(k)+len_(v);
  });
  if(total>MAX_BYTES)fail_('La memoria temporal está llena. Guardá una copia editable y probá más tarde.');
  p.setProperties(changes,false);Object.assign(all,changes);
}
function cleanup_(p,all,now){
  Object.keys(all).filter(k=>k.startsWith(PREFIX+'R:')).forEach(k=>{
    const r=JSON.parse(all[k]);
    if(r.until<=now){
      Object.keys(all).filter(s=>s.startsWith(servicePrefix_(r.code))).concat(k).forEach(s=>{p.deleteProperty(s);delete all[s]});
      const t=PREFIX+'T:'+r.code;let until=String(now+30*DAY);p.setProperty(t,until);all[t]=until;
    }else if(Object.prototype.hasOwnProperty.call(r,'rehearsal')){delete r.rehearsal;all[k]=JSON.stringify(r);p.setProperty(k,all[k]);}
  });
  Object.keys(all).filter(k=>k.startsWith(PREFIX+'T:')&&Number(all[k])<=now).forEach(k=>{p.deleteProperty(k);delete all[k]});
}
function throttle_(key,max,seconds) {
  const c=CacheService.getScriptCache(), n=Number(c.get(key)||0);
  if(n>=max)fail_('Demasiados intentos. Esperá un momento y volvé a intentar.');
  c.put(key,String(n+1),seconds);
}
function action_(q){
  if(!q||!['create','get','save','remove','header'].includes(q.action))return {ok:false,error:'Acción inválida.'};
  const lock=LockService.getScriptLock();if(!lock.tryLock(5000))return {ok:false,error:'Servidor ocupado. Reintentá.'};
  try{
    const now=Date.now(),p=PropertiesService.getScriptProperties(),all=p.getProperties();
    cleanup_(p,all,now);
    if(q.action==='create'){
      throttle_('create-v2',6,60);
      throttle_('create-hour-v2:'+Math.floor(now/3600000),12,3600);
      const m=month_(q.month), community=text_(q.community||'',60);
      if(!community)fail_('Ingresá la comunidad.');
      if(Object.keys(all).filter(k=>k.startsWith(PREFIX+'R:')).length>=MAX_ROOMS)fail_('Se alcanzó el máximo de 25 salas activas.');
      let code;do{code=String(100000+(parseInt(uid_().slice(0,8),16)%900000))}while(all[roomKey_(code)]||all[PREFIX+'T:'+code]);
      const r={code,month:m,community,generation:uid_(),until:expiry_(m,now),version:1};
      const changes={[roomKey_(code)]:JSON.stringify(r)};
      if(q.services!==undefined){
        if(!Array.isArray(q.services)||q.services.length>MAX_SD)fail_('La copia tiene demasiados servicios.');
        q.services.forEach(s=>{const t=service_({id:uid_(),date:s.date,version:1,hymns:s.hymns},r);changes[servicePrefix_(code)+t.id]=JSON.stringify(t)});
      }
      commit_(p,all,changes);return result_(all,r);
    }
    const c=code_(q.code);
    if(q.action==='get' && !q.generation){
      // Limitar todos los ingresos nuevos, no solo los códigos incorrectos.
      throttle_('join-min-v2:'+Math.floor(now/60000),24,60);
      throttle_('join-hour-v2:'+Math.floor(now/3600000),100,3600);
    }
    const r=getRoom_(all,c,now);
    if(q.generation && q.generation!==r.generation)fail_('Sala inexistente o vencida.');
    if(q.action==='get')return result_(all,r);
    if(q.generation!==r.generation)fail_('Sala inexistente o vencida.');
    if(q.action==='header'){
      const v=version_(q.version),community=text_(q.community,60);
      if(!community)fail_('Ingresá la comunidad.');
      if(r.version!==v){if(r.version===v+1&&r.community===community)return result_(all,r);fail_('Otro colaborador modificó el encabezado. Actualizá antes de guardar.')}
      r.community=community;r.version++;
      commit_(p,all,{[roomKey_(c)]:JSON.stringify(r)});return result_(all,r);
    }
    const id=id_(q.action==='save'?q.sd&&q.sd.id:q.id),k=servicePrefix_(c)+id,old=all[k]?JSON.parse(all[k]):null;
    if(q.action==='remove'){
      if(!old)return result_(all,r);
      if(old.version!==version_(q.version))fail_('El SD fue modificado. Actualizá antes de borrarlo.');
      p.deleteProperty(k);delete all[k];return result_(all,r);
    }
    const s=service_(q.sd,r);
    if(old&&old.version!==s.version){
      if(old.version===s.version+1&&old.date===s.date&&JSON.stringify(old.hymns)===JSON.stringify(s.hymns))return result_(all,r);
      fail_('Otro colaborador modificó este SD. Actualizá antes de guardar.');
    }
    if(!old&&s.version!==0)fail_('Este SD fue eliminado. Creá una nueva propuesta si corresponde.');
    if(!old&&services_(all,c).length>=MAX_SD)fail_('Máximo de 20 servicios por sala.');
    s.version++;
    commit_(p,all,{[k]:JSON.stringify(s)});return result_(all,r);
  }catch(e){return {ok:false,error:String(e.message||'No se pudo completar la operación.').slice(0,250)}}finally{lock.releaseLock()}
}
