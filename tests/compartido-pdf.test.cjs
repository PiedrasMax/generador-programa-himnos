// Real jsPDF/AutoTable, no browser required. Supply pinned libraries in HIMNOS_LIBS.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{execFileSync}=require('node:child_process'),path=require('node:path');
const libs=process.env.HIMNOS_LIBS||'/tmp/himnos-libs',j=require(path.join(libs,'jspdf.js')),plugin=require(path.join(libs,'autotable.js'));
plugin.applyPlugin(j.jsPDF);
function instance(source){
 let captured;
 function J(opts){const d=new j.jsPDF(opts);d.setCreationDate(new Date('2026-12-30T12:00:00Z'));d.setFileId('00000000000000000000000000000123');d.save=name=>{captured={name,bytes:Buffer.from(d.output('arraybuffer'))}};return d}
 J.API=j.jsPDF.API;
 const el={addEventListener(){},classList:{add(){},remove(){},contains(){return true}}};
 const c=vm.createContext({window:{jspdf:{jsPDF:J}},document:{getElementById:id=>id==='avisoRepeticionesMaestro'?null:el, querySelector:()=>el,querySelectorAll:()=>[],addEventListener(){}},fetch:async()=>({json:async()=>[]}),alert:msg=>{throw Error(msg)},console,setTimeout});
 vm.runInContext(source,c);return {c,get:()=>captured};
}
const roles=["Previo 1","Previo 2","Inicio","Texto","Lectura Bíblica","Cambio de Cargo","Arrepentimiento","Santa Cena","Especial 1","Final Comunidad","Final Coro","Descongregación 1","Descongregación 2"];
const fixture={comunidad:'Comunidad ficticia',ensayos:'3/1 18 hs',periodo:'01-2027',marcaAguaDataUrl:null,servicios:Array.from({length:12},(_,i)=>({fecha:'2027-01-'+String(1+i*2).padStart(2,'0'),himnos:roles.map((rol,n)=>({rol,himnario:'HC',numero:String(n+101),nombre:'Referencia ficticia',estrofas:'1ª, 2ª'}))}))};
const before=execFileSync('git',['show','a10b04628bd13105d16e70c3e04ad64ff032f41a:app.js'],{encoding:'utf8'}),after=fs.readFileSync('app.js','utf8');
test('PDF original idéntico byte por byte y PDF compartido mismo formato',async()=>{
 const base=instance(before),current=instance(after);
 for (const x of [base,current]){x.c.fixture=fixture;vm.runInContext('Object.assign(maestroState,fixture)',x.c);await x.c.exportarPDF();}
 assert.equal(base.get().name,current.get().name);assert.deepEqual(base.get().bytes,current.get().bytes);
 const shared=instance(after);const previous=vm.runInContext('JSON.stringify(maestroState)',shared.c);await shared.c.exportarPDF(fixture);
 assert.deepEqual(shared.get().bytes,base.get().bytes);assert.equal(vm.runInContext('JSON.stringify(maestroState)',shared.c),previous);
 fs.writeFileSync('/tmp/himnos-pdf-compartido-verificado.pdf',shared.get().bytes);
});
