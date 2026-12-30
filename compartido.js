// El programa compartido es independiente de Maestro y Colaborador.
// Los datos de sala solo se modifican mediante una acción expresa de guardar.
(() => {
  "use strict";
  const ENDPOINT = "https://script.google.com/macros/s/AKfycbw00o3MgAOSOg0TZDe0bhkzFogvshcp_hjqnYU72elqxd2vLLPigpL7S3tIyfYL3FxEiw/exec";
  const ROLES = ["Previo 1","Previo 2","Inicio","Texto","Lectura Bíblica","Cambio de Cargo","Arrepentimiento","Santa Cena","Especial 1","Final Comunidad","Final Coro","Descongregación 1","Descongregación 2"];
  const root = document.getElementById("compartido");
  if (!root) return;
  let room = null, services = [], draft = null, pending = false, marcaAgua = null, headerDirty = false, headerDraftVersion = null;
  const $ = id => root.querySelector("#"+id);
  const empty = () => ROLES.map(() => ["","",""]);
  const n = (tag, text, parent) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if(parent)parent.appendChild(el); return el; };
  const notify = (message, error = false) => { $("shStatus").textContent = message; $("shStatus").classList.toggle("sh-error", error); };
  root.innerHTML = `
    <h2>Programa compartido</h2>
    <p>Creá un programa mensual o ingresá el código de la sala. Todos sus colaboradores pueden guardar y editar servicios sin cuenta. Compartí el código únicamente con los hermanos de tu comunidad. No cargues datos personales.</p>
    <div class="section sh-access">
      <h3>Ingresar a un programa</h3>
      <label>Código de seis cifras <input id="shCode" inputmode="numeric" maxlength="6" placeholder="123456" autocomplete="off"></label>
      <button id="shJoin">Entrar / actualizar</button>
      <details id="shCreatePanel"><summary>Crear un nuevo programa</summary>
        <label>Mes: <input type="month" id="shMonth"></label>
        <label>Comunidad: <input id="shNewCommunity" maxlength="60" placeholder="Nuestra comunidad"></label>
        <button id="shCreate">Crear sala</button>
        <label class="sh-import">O recuperar una copia editable: <input type="file" id="shImport" accept=".json,application/json"></label>
      </details>
    </div>
    <p id="shStatus" role="status" aria-live="polite"></p>
    <div id="shRoomPanel" hidden>
      <div class="section">
        <h3 id="shRoomTitle"></h3>
        <p id="shExpiry"></p>
        <button id="shCopy">Copiar código</button>
        <button id="shRefresh">Actualizar programa</button>
        <details>
          <summary>Encabezado del PDF</summary>
          <label>Comunidad: <input id="shCommunity" maxlength="60"></label>
          <label>Ensayos (solo en este dispositivo): <input id="shRehearsal" maxlength="120"></label>
          <button id="shHeaderSave">Guardar comunidad</button>
          <label>Marca de agua PNG (solo en este dispositivo): <input type="file" id="shWatermark" accept="image/png"></label>
        </details>
      </div>
      <div class="section">
        <h3>Servicios Divinos</h3>
        <div id="shWarnings" class="aviso-repeticiones hidden" role="status" aria-live="polite"></div>
        <div class="btn-row"><button id="shAdd">Agregar SD</button><button id="shPDF">Exportar PDF</button><button id="shBackup">Descargar copia editable</button></div>
        <div id="shList"></div>
        <div id="shEditor"></div>
      </div>
    </div>`;
  $("shMonth").value = new Date().toLocaleDateString("sv-SE").slice(0,7);
  function visible(panel) {
    document.getElementById("colaborador").classList.add("hidden");
    document.getElementById("maestro").classList.add("hidden");
    root.classList.remove("hidden");
    document.getElementById("appGrid").classList.remove("two-cols");
  }
  // El módulo original permanece tal cual; solo ocultamos este panel al cambiar de modo.
  ["modoMaestro","modoColaborador"].forEach(id => document.getElementById(id).addEventListener("click",()=>root.classList.add("hidden")));
  document.getElementById("modoCompartido").addEventListener("click",async()=> {
    await catalogoReady;
    if (!catalogLoaded) setBanner("No se pudo cargar el catálogo. Se conservarán las referencias numéricas.",true); else setBanner("",false);
    visible(); // Mantener cualquier borrador local de la sala al cambiar de modo.
  });
  function sameRoom(r){return room && room.code===r.code && room.generation===r.generation;}
  function canReplace(){return (!draft && !headerDirty) || confirm("Hay cambios aún no guardados. ¿Descartarlos y continuar?")}
  function makeHymns(tuples) {
    return ROLES.map((rol,i) => {
      const [himnario,numero,estrofas] = tuples[i];
      return {rol,himnario,numero,estrofas,nombre:getHimno(himnario,numero)?.nombre||""};
    });
  }
  function fromService(s){return {fecha:s.date,himnos:makeHymns(s.hymns)}}
  function savedProgram(){return {comunidad:room.community,ensayos:$("shRehearsal").value.trim(),periodo:room.month.slice(5)+"-"+room.month.slice(0,4),marcaAguaDataUrl:marcaAgua,servicios:services.map(fromService)}}
  function updateWarnings(){
    const data=services.map(fromService);
    renderAvisoRepeticiones($("shWarnings"),data);
  }
  function drawList(){
    const list=$("shList");list.replaceChildren();
    if(!services.length){n("p","No hay servicios guardados todavía.",list);return}
    let counts=new Map(); for(const s of services)counts.set(s.date,(counts.get(s.date)||0)+1);
    for(const s of services){
      const block=n("article",undefined,list);block.className="sd-block";
      const title=n("div",undefined,block);title.className="sh-service-title";
      n("b",s.date.split("-").reverse().join("/") + (counts.get(s.date)>1?" · Otra propuesta para la fecha":""),title);
      const buttons=n("div",undefined,title);
      const e=n("button","Editar",buttons);e.onclick=()=>openEditor(s);
      const del=n("button","Borrar",buttons);del.onclick=()=>remove(s);
      const ul=n("ul",undefined,block);
      for(const h of makeHymns(s.hymns)){
        if(!h.himnario || !h.numero)continue;
        const li=n("li",undefined,ul);n("b",h.rol+": ",li);
        n("span",h.himnario+" "+h.numero+(h.estrofas?" "+h.estrofas:"")+(h.nombre?" – "+h.nombre:""),li);
      }
      if(!ul.children.length)n("li","Sin himnos asignados.",ul);
    }
    root.querySelectorAll("button").forEach(b=>b.disabled=pending);
  }
  function apply(r, {closeDraft = false, resetHeader = false}={}) {
    const changed=!sameRoom(r.room);
    room=r.room; services=r.services;
    if(changed || closeDraft)clearEditor();
    if(changed){marcaAgua=null;$("shWatermark").value="";$("shRehearsal").value="";}
    if(changed || resetHeader || !headerDirty){ $("shCommunity").value=room.community;headerDirty=false;headerDraftVersion=null; }
    $("shCode").value=room.code; $("shRoomTitle").textContent="Sala "+room.code+" · "+room.community+" · "+room.month.slice(5)+"/"+room.month.slice(0,4);
    $("shExpiry").textContent="Disponible hasta "+new Date(room.until).toLocaleDateString("es-AR")+". Guardá una copia editable antes del vencimiento.";
    $("shRoomPanel").hidden=false;drawList();updateWarnings();
  }
  async function request(q,safe){
    if(pending)return false;
    pending=true;root.querySelectorAll("button,input,select").forEach(b=>b.disabled=true);
    notify("Consultando memoria compartida…");
    try{
      const response=await fetch(ENDPOINT,{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify(q),credentials:"omit",redirect:"follow",signal:AbortSignal.timeout(30000)});
      if(!response.ok)throw new Error("El servicio no está disponible.");
      const r=await response.json();
      if(!r.ok)throw new Error(r.error||"No se pudo completar la operación.");
      if(!r.room || !Array.isArray(r.services))throw new Error("Respuesta inválida.");
      apply(r,safe);
      notify(q.action==="save"?"Servicio Divino guardado.":q.action==="remove"?"Servicio eliminado.":q.action==="header"?"Encabezado guardado.":"Programa disponible.");
      return true;
    }catch(e){notify(e.message==="Failed to fetch"?"No se pudo conectar. El borrador sigue en este navegador. Reintentá.":e.message,true);return false}
    finally{pending=false;root.querySelectorAll("button,input,select").forEach(b=>b.disabled=false)}
  }
  function clearEditor(){draft=null;$("shEditor").replaceChildren()}
  function openEditor(s){
    if(draft&&!confirm("Hay un SD sin guardar. ¿Descartarlo?"))return;
    draft=s?{id:s.id,version:s.version,date:s.date,hymns:s.hymns.map(t=>t.slice())}:{id:crypto.randomUUID(),version:0,date:room.month+"-01",hymns:empty()};
    const ed=$("shEditor"); ed.innerHTML=`<div class="section"><h3>${s?"Editar":"Nuevo"} Servicio Divino</h3><label>Fecha: <input type="date" id="shDate"></label><div id="shDraftWarnings" class="aviso-repeticiones" role="status"></div>${ROLES.map(r=>campoHimno(r,["Arrepentimiento","Santa Cena","Lectura Bíblica"].includes(r))).join("")}<div class="btn-row"><button id="shSaveSD">Guardar SD</button><button id="shCancelSD">Cancelar</button></div></div>`;
    $("shDate").value=draft.date;$("shDate").min=room.month+"-01";
    const [year,month]=room.month.split("-").map(Number);$("shDate").max=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
    wireHimnoPickers(ed);
    for(const [i,field] of Array.from(ed.querySelectorAll(".campo-himno")).entries()){
      const [h,num,est]=draft.hymns[i];
      field.querySelector(".himnario").value=h;field.querySelector(".himnario").dispatchEvent(new Event("change"));
      field.querySelector(".numero").value=num;field.querySelector(".numero").dispatchEvent(new Event("input"));
      if(est){field.querySelector(".chkEstrofas").checked=true;field.querySelector(".chkEstrofas").dispatchEvent(new Event("change"));field.querySelector(".estrofas").value=est;}
    }
    const reading=()=>Array.from(ed.querySelectorAll(".campo-himno"),field=>{
      const book=field.querySelector(".himnario").value,num=getNumeroCampo(field);
      const est=field.querySelector(".chkEstrofas").checked?field.querySelector(".estrofas").value.trim().replace(/\b(\d+)\b/g,"$1ª"):"";
      return [book,num,est];
    });
    function warn(){
      const current={fecha:$("shDate").value,himnos:makeHymns(reading())};
      const items=services.filter(x=>x.id!==draft.id).map(fromService);items.push(current);
      renderAvisoRepeticiones($("shDraftWarnings"),items,true);
    }
    ed.onchange=warn;ed.oninput=warn;warn();
    $("shSaveSD").onclick=async()=>{
      if(!draft)return;
      const sd={id:draft.id,version:draft.version,date:$("shDate").value,hymns:reading()};
      if(!sd.date || sd.date.slice(0,7)!==room.month){notify("Elegí una fecha del mes del programa.",true);return}
      if(sd.hymns.some(([h,n,e])=>Boolean(h)!==Boolean(n)||(!h&&!n&&e))){notify("Completá o vaciá los campos de himno incompletos.",true);return}
      await request({action:"save",code:room.code,generation:room.generation,sd},{closeDraft:true});
    };
    $("shCancelSD").onclick=()=>{if(confirm("¿Descartar este borrador?"))clearEditor()};
    ed.scrollIntoView({block:"start"});
  }
  function remove(s){
    if(draft){notify("Guardá o cancelá el borrador antes de borrar otro servicio.",true);return}
    if(confirm("¿Borrar este Servicio Divino del programa compartido?")){
      request({action:"remove",code:room.code,generation:room.generation,id:s.id,version:s.version});
    }
  }
  function join(c){
    if(!/^\d{6}$/.test(c)){notify("Ingresá los seis dígitos del código.",true);return;}
    if(canReplace())request({action:"get",code:c,...(room&&room.code===c?{generation:room.generation}:{})},{closeDraft:true,resetHeader:true});
  }
  $("shJoin").onclick=()=>join($("shCode").value.trim());
  $("shRefresh").onclick=()=>join(room.code);
  $("shCreate").onclick=()=>{
    if(!canReplace())return;
    const month=$("shMonth").value,community=$("shNewCommunity").value.trim();
    if(!month||!community){notify("Ingresá mes y comunidad.",true);return}
    request({action:"create",month,community},{closeDraft:true,resetHeader:true});
  };
  $("shCopy").onclick=async()=>{try{await navigator.clipboard.writeText(room.code);notify("Código "+room.code+" copiado.")}catch{notify("Código: "+room.code)}};
  $("shAdd").onclick=()=>openEditor(null);
  $("shCommunity").oninput=()=>{if(!headerDirty)headerDraftVersion=room.version;headerDirty=true};
  $("shHeaderSave").onclick=()=>request({action:"header",code:room.code,generation:room.generation,version:headerDraftVersion??room.version,community:$("shCommunity").value.trim()},{resetHeader:true});
  $("shWatermark").onchange=()=>{const f=$("shWatermark").files[0];if(!f){marcaAgua=null;return}if(f.type!=="image/png"){notify("Seleccioná un PNG.",true);return}if(f.size>3000000){notify("PNG demasiado grande (máximo 3 MB).",true);return}const r=new FileReader();r.onload=()=>{marcaAgua=r.result};r.readAsDataURL(f)};
  $("shPDF").onclick=async()=>{
    if(draft||headerDirty){if(!confirm("Hay cambios sin guardar. ¿Generar PDF con los datos guardados?"))return;}
    if(!await request({action:"get",code:room.code,generation:room.generation},{closeDraft:false})&&!confirm("No pudimos actualizar la sala. ¿Usar la última copia disponible en este dispositivo?"))return;
    if(services.length===0){notify("No hay servicios guardados para exportar.",true);return}
    await exportarPDF(savedProgram());
  };
  $("shBackup").onclick=async()=>{
    if((draft||headerDirty)&&!confirm("Hay cambios sin guardar. ¿Descargar solo los datos guardados?"))return;
    if(!await request({action:"get",code:room.code,generation:room.generation},{closeDraft:false})&&!confirm("No pudimos actualizar la sala. ¿Usar la última copia disponible en este dispositivo?"))return;
    const backup={schema:"himnos-sala-v2",month:room.month,community:room.community,rehearsal:$("shRehearsal").value.trim(),services:services.map(({date,hymns})=>({date,hymns}))};
    const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="PROGRAMA_HIMNOS_"+room.month+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  $("shImport").onchange=async()=>{
    const f=$("shImport").files[0];$("shImport").value="";if(!f)return;
    if(!canReplace())return;
    try{
      if(f.size>50000)throw Error("La copia excede el tamaño permitido.");
      const b=JSON.parse(await f.text());
      if(b.schema!=="himnos-sala-v2"||!Array.isArray(b.services))throw Error("La copia no pertenece a este programa.");
      if(await request({action:"create",month:b.month,community:b.community,services:b.services},{closeDraft:true,resetHeader:true})) $("shRehearsal").value=String(b.rehearsal||"").slice(0,120);
    }catch(e){notify(e.message,true)}
  };
})();
