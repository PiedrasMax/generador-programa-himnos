// Prueba real del navegador sobre una copia local del generador, con backend Code.gs ejecutado en VM.
// No utiliza cuentas de Google ni crea salas reales. El backend desplegado debe probarse por separado.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),http=require('node:http'),crypto=require('node:crypto'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'), props={},cache={};
const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperties:()=>({...props}),setProperties:o=>Object.assign(props,o),setProperty:(k,v)=>props[k]=v,deleteProperty:k=>delete props[k]})},CacheService:{getScriptCache:()=>({get:k=>cache[k],put:(k,v)=>cache[k]=v})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>crypto.randomUUID()},console});
vm.runInContext(fs.readFileSync(path.join(root,'backend/Code.gs'),'utf8'),ctx);
const publicFiles=new Set(['index.html','app.js','compartido.js','styles.css','catalogo.json']);
const server=http.createServer((req,res)=>{
 const name=req.url.split('?')[0].split('/').pop()||'index.html';
 if(name==='api'){let body='';req.on('data',x=>body+=x);req.on('end',()=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(ctx.action_(JSON.parse(body))))});return}
 if(!publicFiles.has(name)){res.writeHead(404).end();return}
 const f=fs.readFileSync(path.join(root,name));res.setHeader('Content-Type',name.endsWith('.js')?'application/javascript; charset=utf-8':name.endsWith('.css')?'text/css':name.endsWith('.json')?'application/json':'text/html; charset=utf-8');
 res.end(name==='compartido.js'?f.toString().replace(/const ENDPOINT = "[^"]*"/,'const ENDPOINT = "/api"'):f);
});
const checks=[];function pass(x){checks.push(x);console.log('PASS',x)}
let b;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 b=await chromium.launch({...(process.env.HIMNOS_CHROMIUM?{executablePath:process.env.HIMNOS_CHROMIUM}:process.platform==='win32'?{channel:'msedge'}:{}),headless:true});
 const c1=await b.newContext({ignoreHTTPSErrors:true}),c2=await b.newContext({viewport:{width:390,height:844},ignoreHTTPSErrors:true});const p1=await c1.newPage(),p2=await c2.newPage();const errors=[];
 for(const p of [p1,p2]){p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());await p.goto(base);await p.evaluate(()=>catalogoReady);await p.locator('#modoCompartido').click()}
 await p1.locator('#shCreatePanel summary').click();await p1.locator('#shMonth').fill('2027-01');await p1.locator('#shNewCommunity').fill('Comunidad ficticia');await p1.locator('#shCreate').click();await p1.waitForFunction(()=>document.querySelector('#shRoomTitle').textContent.includes('Sala'));
 const code=await p1.locator('#shCode').inputValue();assert.match(code,/^\d{6}$/);pass('sala creada, código de seis cifras');
 await p1.locator('#shAdd').click();await p1.locator('#shDate').fill('2027-01-03');
 assert.equal(await p1.locator('#shEditor .campo-himno').count(),13);
 const roles=await p1.locator('#shEditor .campo-himno').evaluateAll(es=>es.map(e=>e.dataset.label));
 for(let i=0;i<roles.length;i++){
  const f=p1.locator('#shEditor .campo-himno').nth(i);await f.locator('summary').click();await f.locator('.himnario').selectOption('HC');await f.locator('.numero').fill(String(84+i));if(i%2===0){await f.locator('.chkEstrofas').check();await f.locator('.estrofas').fill('1, 2')}
 }
 assert.equal(Object.keys(props).filter(k=>k.includes(':S:')).length,0);pass('los 13 campos trabajan localmente sin escrituras por pulsación');
 await p1.locator('#shSaveSD').click();await p1.waitForFunction(()=>document.querySelector('#shStatus').textContent.includes('guardado'));assert.equal(await p1.locator('#shList li').count(),13);
 await p2.locator('#shCode').fill(code);await p2.locator('#shJoin').click();await p2.waitForFunction(()=>document.querySelector('#shList li')!==null);assert.equal(await p2.locator('#shList li').count(),13);pass('segundo navegador móvil recupera los 13 himnos');
 await p2.locator('#shAdd').click();await p2.locator('#shDate').fill('2027-01-03');const f=p2.locator('#shEditor .campo-himno').nth(2);await f.locator('summary').click();await f.locator('.himnario').selectOption('HC');await f.locator('.numero').fill('84');await p2.locator('#shSaveSD').click();await p2.waitForFunction(()=>document.querySelectorAll('#shList article').length===2);assert.match(await p2.locator('#shList').innerText(),/Otra propuesta/);assert.match(await p2.locator('#shWarnings').innerText(),/84 HC/);pass('dos propuestas de fecha idéntica, aviso de himno repetido');
 await p1.locator('#shRefresh').click();await p1.waitForFunction(()=>document.querySelectorAll('#shList article').length===2);
 // No tocar los datos del modo Maestro tradicional.
 await p1.locator('#modoMaestro').click();await p1.locator('#inputMaestro').fill('#SD\nFecha: 2027-01-01\nTexto: HC 85\n');await p1.locator('#procesar').click();const prior=await p1.evaluate(()=>JSON.stringify(maestroState));
 await p1.locator('#modoCompartido').click();assert.equal(await p1.locator('#shList article').count(),2);assert.equal(await p1.evaluate(()=>JSON.stringify(maestroState)),prior);pass('estado de Maestro intacto al alternar modos');
 // PDF real si jsPDF/AutoTable están disponibles; capturar el archivo sin cambiar parámetros.
 const pdfReady=await p1.evaluate(()=>!!(window.jspdf?.jsPDF?.API?.autoTable));assert.ok(pdfReady,'No cargaron las bibliotecas PDF');
 const download=p1.waitForEvent('download');await p1.locator('#shPDF').click();const pdf=await download;assert.equal(pdf.suggestedFilename(),'PROGRAMA_HIMNOS_01-2027.pdf');await pdf.saveAs(path.join(os.tmpdir(),'himnos-prueba-compartido.pdf'));
 assert.equal(await p1.evaluate(()=>JSON.stringify(maestroState)),prior);pass('PDF real emitido con formato existente; modo Maestro intacto');
 const dl=p1.waitForEvent('download');await p1.locator('#shBackup').click();const backup=await dl;await backup.saveAs(path.join(os.tmpdir(),'himnos-prueba-compartido.json'));const content=JSON.parse(fs.readFileSync(path.join(os.tmpdir(),'himnos-prueba-compartido.json'),'utf8'));assert.equal(content.services.length,2);assert.equal(content.services.find(s=>s.hymns[0][0]).hymns.length,13);assert.equal(content.code,undefined);
 await p2.locator('#shCreatePanel summary').click();await p2.locator('#shImport').setInputFiles(path.join(os.tmpdir(),'himnos-prueba-compartido.json'));await p2.waitForFunction(c=>document.querySelector('#shCode').value!==c,code);assert.equal(await p2.locator('#shList article').count(),2);pass('copia editable recuperada en una sala nueva');
 await p2.route('**/api',r=>r.abort());await p2.locator('#shRefresh').click();await p2.waitForFunction(()=>document.querySelector('#shStatus').classList.contains('sh-error'));await p2.locator('#modoColaborador').click();assert.ok(await p2.locator('#colaborador').isVisible());await p2.locator('#modoMaestro').click();assert.ok(await p2.locator('#maestro').isVisible());pass('caída de memoria no inhabilita modos tradicionales');assert.deepEqual(errors,[]);pass('sin errores JavaScript');await p2.screenshot({path:path.join(os.tmpdir(),'himnos-prueba-movil.png'),fullPage:true});console.log(checks.length,'comprobaciones aprobadas');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(b)await b.close();server.close()});
