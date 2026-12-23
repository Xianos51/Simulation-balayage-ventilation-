import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const core=script.split('/* ================= Init ================= */')[0];

function loadCore(){
  new Function(script);
  const store=new Map();
  const context=vm.createContext({
    console,performance,URL,Blob,Uint8Array,Float64Array,Float32Array,Uint32Array,Int32Array,
    Math,JSON,Date,setTimeout,clearTimeout,
    document:{querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({style:{}}),body:{appendChild:()=>{}}},
    localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v)},
    navigator:{},location:{href:'https://example.test/index.html',origin:'https://example.test',pathname:'/index.html',hash:''},
    alert:()=>{},confirm:()=>true,prompt:()=>null,requestAnimationFrame:()=>{}
  });
  vm.runInContext(core,context);
  return {context,run:code=>vm.runInContext(code,context),store};
}

const metrics=`({tauN:50,ACH:72,ageMoy:25,ERE:2,pctOk:80,pctDead:5,divRes:1e-8,bilanAge:50,depWin:0,depInf:0,qInt:0,oz:{n:1,age:25,v:.1,T:20,pctOk:80}})`;

test('le script est syntaxiquement valide et le livrable reste autonome',()=>{
  loadCore();
  assert.doesNotMatch(html,/<script\b[^>]*\bsrc\s*=/i);
  assert.doesNotMatch(html,/\bfetch\s*\(/);
});

test('esc échappe aussi les guillemets utilisés dans les attributs',()=>{
  const {run}=loadCore();
  assert.equal(run(`esc('\\\"\\\' & < >')`),'&quot;&#39; &amp; &lt; &gt;');
});

test('deux pièces créées ne partagent pas les mêmes identifiants',()=>{
  const {run}=loadCore();
  assert.equal(run(`(()=>{const a=defaultPiece('A'),b=defaultPiece('B');const ids=[...a.supplies,...a.extracts,...a.mobilier,...a.windows,...b.supplies,...b.extracts,...b.mobilier,...b.windows].map(x=>x.id);return new Set(ids).size===ids.length})()`),true);
});

test('la validation structurelle accepte une étude valide et rejette les types injectés',()=>{
  const {run}=loadCore();
  assert.equal(run(`(()=>{const p=defaultPiece('A');return validateStudyObject({format:'balayage-study-v3',active:0,pieces:[p]})})()`),true);
  assert.throws(()=>run(`(()=>{const p=defaultPiece('A');p.room.L='6\"><img src=x onerror=alert(1)>';return validateStudyObject({format:'balayage-study-v3',active:0,pieces:[p]})})()`),/numérique/i);
  assert.throws(()=>run(`(()=>{const p=defaultPiece('A');p.nom={text:'invalide'};return validateStudyObject({format:'balayage-study-v3',active:0,pieces:[p]})})()`),/nom/i);
});

test('la validation physique accepte le default et une infiltration sans bouche',()=>{
  const {run}=loadCore();
  assert.deepEqual(Array.from(run(`validationErrors(defaultPiece('A'))`)),[]);
  assert.deepEqual(Array.from(run(`(()=>{const p=defaultPiece('A');p.supplies=[];p.windows[0].q=30;p.windows[0].q4pa=0;return validationErrors(p)})()`)),[]);
});

test('la validation physique bloque les débits nuls, reprises absentes et dimensions invalides',()=>{
  const {run}=loadCore();
  assert.ok(Array.from(run(`(()=>{const p=defaultPiece('A');p.supplies.forEach(b=>b.q=0);p.windows=[];return validationErrors(p)})()`)).some(e=>/débit/i.test(e)));
  assert.ok(Array.from(run(`(()=>{const p=defaultPiece('A');p.extracts=[];return validationErrors(p)})()`)).some(e=>/reprise/i.test(e)));
  assert.ok(Array.from(run(`(()=>{const p=defaultPiece('A');p.room.H=0;return validationErrors(p)})()`)).some(e=>/hauteur/i.test(e)));
  assert.ok(Array.from(run(`(()=>{const p=defaultPiece('A');p.room.poly=[[-1,0],[2,0],[2,2],[-1,2]];return validationErrors(p)})()`)).some(e=>/coordonnées/i.test(e)));
});

test('windowQEff applique la priorité au débit saisi puis la loi Q4Pa',()=>{
  const {run}=loadCore();
  const value=run(`windowQEff({q:0,q4pa:3,larg:1.2,haut:1.4},{dPInf:20})`);
  assert.ok(Math.abs(value-3*1.68*Math.pow(5,2/3))<1e-10);
  assert.equal(run(`windowQEff({q:12,q4pa:3,larg:1.2,haut:1.4},{dPInf:20})`),12);
});

test('le volume nominal sous toiture ne dépend pas du mobilier',()=>{
  const {run}=loadCore();
  const volumes=run(`(()=>{const volume=avecMeuble=>{state=defaultPiece('A');state.room={L:2,l:2,H:2,Hr:4,Tamb:20,Tsouf:16,Text:5,toit:'monopente',poly:null};state.sim.res=1;state.windows=[];state.supplies=[];state.extracts=[];state.mobilier=avecMeuble?[{id:1,nom:'M',x:0,y:0,z:0,L:1,l:1,H:1,pW:0}]:[];Object.assign(G,{N:0});buildGrid();computeSources();return G.volRoom};return [volume(false),volume(true)]})()`);
  assert.equal(volumes[0],volumes[1]);
});

test('la grille normalisée ne crée aucun fluide au-dessus du plafond plat',()=>{
  const {run}=loadCore();
  const values=run(`(()=>{const p=defaultPiece('Toit');normalizePiece(p);state=p;buildGrid();let layers=0;for(let k=0;k<G.nz;k++)if(!G.solid[idx(0,0,k)])layers++;return [G.Hmax,G.nz,G.wall[idx(0,0,G.nz-1)],layers]})()`);
  assert.deepEqual(Array.from(values),[2.6,11,1,10]);
});

test('une bouche sous monopente peut occuper toute la hauteur locale sous toiture',()=>{
  const {run}=loadCore();
  const values=run(`(()=>{const p=defaultPiece('Pente');p.room.toit='monopente';p.room.H=2;p.room.Hr=4;p.room.L=4;p.room.l=4;p.supplies[0].x=2;p.supplies[0].y=4;p.supplies[0].z=3.9;state=p;return [posOf(p.supplies[0],p.room)[2],roofMax(p.room)]})()`);
  assert.deepEqual(Array.from(values),[3.9,4]);
});

test('distParoi mesure les parois externes et les obstacles',()=>{
  const {run}=loadCore();
  const values=run(`(()=>{Object.assign(G,{nx:3,ny:3,nz:3,N:27,res:1,solid:new Uint8Array(27)});distParoi();return [G.dist[0],G.dist[idx(1,1,1)]]})()`);
  assert.equal(values[0],0.5);
  assert.equal(values[1],1.5);
});

test('checkConnectivity prend en compte les infiltrations comme entrées d’air',()=>{
  const {run}=loadCore();
  assert.equal(run(`(()=>{Object.assign(G,{nx:1,ny:1,nz:1,N:1,solid:new Uint8Array(1),supplyCells:[],extractCells:[{cells:[0]}],windows:[{qEff:30,cells:[0]}]});return checkConnectivity()})()`),true);
});

test('computeResults pondère l’âge par le débit propre de chaque reprise',()=>{
  const {run}=loadCore();
  const value=run(`(()=>{Object.assign(G,{nx:2,ny:1,nz:1,N:2,res:1,tauN:50,solid:new Uint8Array(2),wall:new Uint8Array(2),S:new Float64Array([0.9,0.1]),vc:new Float64Array(6),fx:new Float64Array(6),fy:new Float64Array(4),fz:new Float64Array(4),winU:null,qHeat:null,extractCells:[{cells:[0,1],q:1}]});sim={age:new Float64Array([0,100]),temp:new Float64Array([20,20])};computeResults();return sim.res.bilanAge})()`);
  assert.equal(value,50);
});

test('la sérialisation conserve Qinf, la convergence, la péremption et le diagnostic GPU',()=>{
  const {run}=loadCore();
  const values=run(`(()=>{const run={G:{nx:1,ny:1,nz:1,res:1,N:1,tauN:50,ACH:72,volRoom:1,Qtot:1,Qinf:.2,solid:new Uint8Array(1),wall:new Uint8Array(1),S:new Float64Array(1),vc:new Float64Array(3),dirMask:new Uint8Array(1),extMask:new Uint8Array(1)},sim:{age:new Float64Array(1),temp:new Float64Array(1),res:${metrics},streams:[],conv:[],warn:[],connected:true,converged:false,stale:true,gpu:{active:false,stage:'potentiel',message:'readPixels refusé'}}};const copy=deserializeRun(serializeRun(run));return [copy.G.Qinf,copy.sim.converged,copy.sim.stale,copy.sim.gpu.stage]})()`);
  assert.deepEqual(Array.from(values),[0.2,false,true,'potentiel']);
});

test('buildCSV produit onze colonnes aussi pour les cellules solides',()=>{
  const {run}=loadCore();
  const columns=run(`(()=>{Object.assign(G,{nx:1,ny:1,nz:1,N:1,res:1,tauN:10,solid:new Uint8Array([1]),vc:new Float64Array(3)});sim={age:new Float64Array(1),temp:new Float64Array([20])};return buildCSV().trim().split('\\n')[1].split(',').length})()`);
  assert.equal(columns,11);
});

test('le worker initialise la grille avant kC et valide la configuration',()=>{
  const {run}=loadCore();
  const result=run(`(()=>{const s=buildWorkerCode();return [s.indexOf('buildGrid();')<s.indexOf('const kC'),s.includes('validationErrors(state)')]})()`);
  assert.deepEqual(Array.from(result),[true,true]);
});

test('le transport GPU utilise la température extérieure pour les fenêtres',()=>{
  const {run}=loadCore();
  assert.equal(run(`gpuSetup.toString().includes('const Text=(state.room.Text==null?state.room.Tamb:state.room.Text);')`),true);
});

test('un solveur qui atteint sa limite marque explicitement la non-convergence',()=>{
  const {run}=loadCore();
  const result=run(`(()=>{G.warn=[];G.preview=false;G.convergenceIssues=0;convStage='test';recordConvergence(10,.01,false,'maximum d’itérations');return [G.lastConv.converged,G.warn.length,G.convergenceIssues]})()`);
  assert.deepEqual(Array.from(result),[false,1,1]);
  assert.equal(run(`solvePoissonField.toString().includes('recordConvergence(')`),true);
  assert.equal(run(`solveTransport.toString().includes('recordConvergence(')`),true);
});

test('la suppression d’un meuble détache ou réindexe les ouvertures attachées',()=>{
  const {run}=loadCore();
  const result=run(`(()=>{state=defaultPiece('Test');state.mobilier=[{id:1,nom:'A',x:0,y:0,z:0,L:1,l:1,H:1},{id:2,nom:'B',x:2,y:0,z:0,L:1,l:1,H:1}];state.supplies=[{id:3,montage:'cloison',cloison:0,face:'x+',type:'rond',dim:.2,x:1,y:.5,z:.5,q:60,dir:'vert'},{id:4,montage:'cloison',cloison:1,face:'x+',type:'rond',dim:.2,x:3,y:.5,z:.5,q:60,dir:'vert'}];state.extracts=[];renderMobilier=()=>{};renderSupplies=()=>{};renderExtracts=()=>{};saveLocal=()=>{};refreshViews=()=>{};marquerPerime=()=>{};delMeuble(0);return [state.supplies[0].montage,state.supplies[0].z,state.supplies[1].cloison,state.mobilier.length]})()`);
  assert.deepEqual(Array.from(result),['plafond',stateRoomH(run),0,1]);
});

function stateRoomH(run){
  return run(`state.room.H`);
}

test('les deltas ne sont colorés que lorsque le sens souhaitable est univoque',()=>{
  const {run}=loadCore();
  assert.match(run(`deltaClass(-1,'low')`),/acc2/);
  assert.match(run(`deltaClass(1,'high')`),/acc2/);
  assert.match(run(`deltaClass(1,'low')`),/danger/);
  assert.equal(run(`deltaClass(1,null)`),'');
});

test('copierURL produit une URL file valide sans métriques périmées dans le hash',async()=>{
  const {context,run}=loadCore();
  let captured='';
  context.capture=u=>{captured=u;};
  context.location={href:'file:///tmp/index.html',origin:'null',pathname:'/tmp/index.html',hash:''};
  context.navigator={clipboard:{writeText:u=>{context.capture(u);return Promise.resolve();}}};
  run(`(()=>{study={pieces:[defaultPiece('A')],active:0};state=study.pieces[0];state._simLite={res:${metrics}};copierURL()})()`);
  await Promise.resolve();
  assert.ok(captured.startsWith('file:///tmp/index.html#'));
  const shared=JSON.parse(decodeURIComponent(captured.slice(captured.indexOf('#')+1)));
  assert.equal(shared.pieces[0]._simLite,null);
});

test('le badge CPU reste neutre et affiche le diagnostic détaillé au clic',()=>{
  const {context,run}=loadCore();
  const el={textContent:'',style:{},title:'',dataset:{}};
  context.document.querySelector=()=>el;
  run(`updateGpuBadge(['Accélération GPU (WebGL2) active'],[],{active:false,stage:'potentiel',message:'readPixels refusé'})`);
  assert.equal(el.textContent,'● CPU actif');
  assert.equal(el.style.color,'#9fb0c3');
  assert.match(el.title,/potentiel : readPixels refusé/);
  assert.match(el.dataset.diagnostic,/potentiel : readPixels refusé/);
  assert.doesNotMatch(el.textContent,/repli|problème/i);
  const progress={textContent:''};
  context.document.querySelector=s=>s==='#progress'?progress:el;
  run(`showGpuDiagnostic()`);
  assert.match(progress.textContent,/potentiel : readPixels refusé/);
});

test('projectedETA utilise des secondes et un résidu réellement décroissant',()=>{
  const {run}=loadCore();
  const eta=run(`projectedETA([{t:10,it:100,res:1e-2},{t:20,it:200,res:1e-4}],{it:200,res:1e-4,tol:1e-6,maxIt:1000,f:.5},20)`);
  assert.ok(Math.abs(eta-10.1)<1e-9);
});

test('les exports sont bloqués pour un aperçu ou un résultat périmé',()=>{
  const {run}=loadCore();
  assert.match(run(`exportBlockReason({res:{},preview:true})`),/aperçu/i);
  assert.match(run(`exportBlockReason({res:{},stale:true})`),/périmé/i);
  assert.equal(run(`exportBlockReason({res:{},age:new Float64Array(1)})`),'');
});

test('un stockage historique corrompu est traité comme une liste vide',()=>{
  const {context,run}=loadCore();
  context.localStorage.getItem=()=>'{}';
  assert.equal(Array.isArray(run(`loadHistory()`)),true);
  assert.equal(run(`loadHistory().length`),0);
});

function smallState(run){
  return JSON.parse(run(`(()=>{const p=defaultPiece('Small');p.room.L=2;p.room.l=2;p.room.H=2;p.room.poly=null;p.room.toit='plat';p.windows=[];p.mobilier=[];p.supplies=[{id:1,montage:'plafond',type:'rond',dim:.25,dim2:null,x:1,y:1,z:2,q:60,dir:'vert',azi:0,ori:0,v0:null,portee:null,cloison:0,face:'x+'}];p.extracts=[{id:2,montage:'plafond',type:'grille',dim:.4,dim2:null,x:.3,y:.3,z:2,q:0,cloison:0,face:'x+'}];p.sim.res=.5;p.sim.maxIt=2000;p.sim.nCoupl=2;p.sim.nstream=4;normalizePiece(p);return JSON.stringify(p)})()`));
}

async function executeWorker(code,state){
  new Function(code);
  const messages=[];
  const worker=vm.createContext({console,performance,URL,Blob,Uint8Array,Float64Array,Float32Array,Uint32Array,Int32Array,Math,JSON,Date,setTimeout,clearTimeout,self:{postMessage:m=>messages.push(m)}});
  vm.runInContext(code,worker);
  await worker.self.onmessage({data:{cmd:'solve',state,seq:1}});
  return messages;
}

function installMockGL(context){
  const mock={draws:0,reads:0,shaders:[],vaoBound:false,failRead:false};
  let next=1,boundVao=null;
  const target={
    NO_ERROR:0,
    getExtension:()=>({}),
    createShader:()=>({}),shaderSource:(sh,src)=>mock.shaders.push(src),compileShader:()=>{},
    getShaderParameter:()=>true,getShaderInfoLog:()=>'',
    createProgram:()=>({}),attachShader:()=>{},linkProgram:()=>{},getProgramParameter:()=>true,getProgramInfoLog:()=>'',
    getUniformLocation:()=>({}),createTexture:()=>({}),bindTexture:()=>{},texParameteri:()=>{},texImage2D:()=>{},texSubImage2D:()=>{},
    createFramebuffer:()=>({}),bindFramebuffer:()=>{},framebufferTexture2D:()=>{},checkFramebufferStatus:()=>gl.FRAMEBUFFER_COMPLETE,
    createVertexArray:()=>({}),bindVertexArray:v=>{boundVao=v;mock.vaoBound=!!v;},
    getParameter:p=>p===gl.IMPLEMENTATION_COLOR_READ_FORMAT?gl.RGBA:p===gl.IMPLEMENTATION_COLOR_READ_TYPE?gl.FLOAT:p===gl.MAX_TEXTURE_SIZE?4096:0,
    readPixels:(x,y,w,h,format,type,out)=>{mock.reads++;if(!mock.failRead)out.fill(0);},
    getError:()=>mock.failRead?1282:gl.NO_ERROR,
    drawArrays:()=>{if(!boundVao)throw new Error('VAO manquant');mock.draws++;}
  };
  const gl=new Proxy(target,{get:(o,k)=>k in o?o[k]:/^[A-Z0-9_]+$/.test(String(k))?(o[k]=next++):()=>{},set:(o,k,v)=>(o[k]=v,true)});
  context.OffscreenCanvas=class{getContext(kind){return kind==='webgl2'?gl:null;}};
  context.mockGL=mock;
  return mock;
}

test('le chemin GPU WebGL2 exécute Poisson et transport avec VAO et lecture float validée',()=>{
  const {context,run}=loadCore();
  installMockGL(context);
  context.inputState=smallState(run);
  const values=run(`(()=>{state=inputState;buildGrid();buildWindowData();computeSources();buildHeatSources();vFromPhi(new Float64Array(G.N));cellVel();distParoi();computeNuT();G._gpu=gpuSetup();const p=G._gpu.poisson(G.S,false,1,1e-7,null),a=G._gpu.transport('age',1,1e-7,null);return [p.length,a.length,mockGL.draws,mockGL.reads,mockGL.shaders.length,mockGL.vaoBound,mockGL.shaders.some(s=>s.includes('if(fl.g>0.5)av='))]})()`);
  assert.deepEqual(Array.from(values),[64,64,4,3,4,true,true]);
  assert.equal(run(`gpuSetup.toString().includes('worse>=5&&it>500')`),true);
  assert.equal(run(`gpuSetup.toString().includes('for(let c=0;c<G.N;c++)if(G.dirMask[c])init[4*c]=isT?G.dirValT[c]:0;')`),true);
});

test('une lecture float refusée est diagnostiquée avec son étape puis replie sur CPU',()=>{
  const {context,run}=loadCore();
  installMockGL(context);
  context.inputState=smallState(run);
  const values=run(`(()=>{state=inputState;buildGrid();buildWindowData();computeSources();G._gpu=gpuSetup();mockGL.failRead=true;convStage='potentiel';const p=solvePoissonField(G.S,false,1,1e-7,null);return [p.length,G._gpu===null,G._gpuStage,G._gpuMsg]})()`);
  assert.equal(values[0],64);
  assert.equal(values[1],true);
  assert.equal(values[2],'potentiel');
  assert.match(values[3],/readPixels/);
});

test('la finition CPU garantit la convergence après un GPU non convergé',()=>{
  const {context,run}=loadCore();
  context.inputState=smallState(run);
  const values=run(`(()=>{state=inputState;buildGrid();buildWindowData();computeSources();G._gpu={poisson:()=>{G.convergenceIssues=(G.convergenceIssues||0)+1;G.warn.push('intermédiaire GPU');G.lastConv={converged:false};return new Float64Array(G.N);}};convStage='potentiel';const p=solvePoissonField(G.S,false,2000,1e-7,null);return [G.lastConv.converged,G._gpuHybrid,G._gpu!==null,G.convergenceIssues,G.warn.includes('intermédiaire GPU'),p.length]})()`);
  assert.deepEqual(Array.from(values),[true,true,true,0,false,64]);
});

test('la finition CPU garantit aussi le transport après un GPU non convergé',()=>{
  const {context,run}=loadCore();
  context.inputState=smallState(run);
  const values=run(`(()=>{state=inputState;buildGrid();buildWindowData();computeSources();buildHeatSources();const phi=solvePoissonField(G.S,false,2000,1e-7,null);vFromPhi(phi);addJets();project(2000,1e-7);cellVel();distParoi();computeNuT();G._gpu={transport:()=>{G.convergenceIssues=(G.convergenceIssues||0)+1;G.warn.push('intermédiaire transport');G.lastConv={converged:false};return new Float64Array(G.N);}};convStage='âge';const a=solveTransport('age',2000,1e-7,null);return [G.lastConv.converged,G._gpuHybrid,G._gpu!==null,G.convergenceIssues,G.warn.includes('intermédiaire transport'),a.length]})()`);
  assert.deepEqual(Array.from(values),[true,true,true,0,false,64]);
});

test('le worker généré exécute un petit cas CPU avec progression finie',async()=>{
  const {run}=loadCore();
  const messages=await executeWorker(run(`buildWorkerCode()`),smallState(run));
  const done=messages.find(m=>m.type==='done');
  assert.ok(done,JSON.stringify(messages.find(m=>m.type==='error')));
  assert.equal(done.G.N,64);
  assert.equal(done.sim.converged,true);
  assert.equal(done.sim.res.tauN,480);
  assert.equal(done.sim.res.ACH,7.5);
  assert.ok(done.sim.res.divRes<1e-10);
  assert.ok(done.sim.conv.some(l=>l.includes('Moteur CPU actif')));
  assert.equal(done.sim.gpu.active,false);
  assert.equal(done.sim.gpu.stage,'initialisation');
  assert.match(done.sim.gpu.message,/OffscreenCanvas indisponible/);
  assert.equal(done.sim.warn.some(w=>/^GPU :/.test(w)),false);
  assert.ok(messages.filter(m=>m.type==='progress').every(m=>Number.isFinite(m.f)));
});

test('le worker résout une ventilation par infiltration sans bouche de soufflage',async()=>{
  const {run}=loadCore();
  const state=smallState(run);
  state.supplies=[];
  state.windows=[{id:3,edge:0,pos:.4,z:.5,larg:1,haut:1,u:2,q:30,q4pa:0}];
  const messages=await executeWorker(run(`buildWorkerCode()`),state);
  const done=messages.find(m=>m.type==='done');
  assert.ok(done,JSON.stringify(messages.find(m=>m.type==='error')));
  assert.equal(done.G.Qinf,30/3600);
  assert.equal(done.sim.res.tauN,960);
  assert.equal(done.sim.connected,true);
});

test('le worker résout une bouche haute sous monopente sans cellule au-dessus du toit',async()=>{
  const {run}=loadCore();
  const state=smallState(run);
  state.room.toit='monopente';state.room.Hr=4;
  state.supplies[0].y=2;state.supplies[0].z=3.9;
  state.extracts[0].y=.3;state.extracts[0].z=2;
  const messages=await executeWorker(run(`buildWorkerCode()`),state);
  const done=messages.find(m=>m.type==='done');
  assert.ok(done,JSON.stringify(messages.find(m=>m.type==='error')));
  assert.equal(done.G.N,128);
  assert.equal(done.G.nz,8);
  assert.equal(done.G.volRoom,13);
  assert.equal(done.sim.res.tauN,780);
  assert.equal(done.sim.converged,true);
  assert.equal(done.sim.connected,true);
  assert.equal(done.sim.warn.length,0);
});

test('le worker rejette une configuration sans débit avant de calculer',async()=>{
  const {run}=loadCore();
  const state=smallState(run);state.supplies[0].q=0;
  const messages=await executeWorker(run(`buildWorkerCode()`),state);
  assert.equal(messages.some(m=>m.type==='done'),false);
  assert.match(messages.find(m=>m.type==='error').message,/débit/i);
});

test('cancelActiveSolve termine le worker et reject la promesse',async()=>{
  const {context,run}=loadCore();
  let instance=null;
  context.Worker=class{
    constructor(){instance=this;this.terminated=false;}
    postMessage(){}
    terminate(){this.terminated=true;}
  };
  const promise=run(`solvePiece(defaultPiece('A'))`);
  run(`cancelActiveSolve()`);
  await assert.rejects(promise,/Résolution interrompue/);
  assert.equal(instance.terminated,true);
});

test('un résultat tardif reste attaché à sa pièce et ne remplace pas la pièce active',async()=>{
  const {context,run}=loadCore();
  const elements=new Map();
  context.document.querySelector=s=>{
    if(!elements.has(s))elements.set(s,{disabled:false,style:{},textContent:'',value:''});
    return elements.get(s);
  };
  run(`killPreview=()=>{};updateStats=()=>{};drawHeatmap=()=>{};render3D=()=>{};renderPieces=()=>{};saveLocal=()=>{};ajouterHistorique=()=>{};`);
  let finish=null;
  context.solvePiece=()=>new Promise(resolve=>{finish=resolve;});
  const promise=run(`resoudre()`);
  const original=run(`state`);
  run(`state=defaultPiece('Other');study.pieces.push(state);study.active=1;`);
  finish({G:{N:0},sim:{age:new Float64Array(1),temp:new Float64Array(1),res:{divRes:0},streams:[],conv:[],warn:[],converged:true,stale:false}});
  await promise;
  assert.ok(original._run);
  assert.equal(run(`sim`),null);
});

test('les champs non convergés ou déconnectés sont bloqués sauf pour le diagnostic',()=>{
  const {run}=loadCore();
  assert.match(run(`exportBlockReason({res:{},age:new Float64Array(1),converged:false},false)`),/non convergé/i);
  assert.equal(run(`exportBlockReason({res:{},age:new Float64Array(1),converged:false},true)`),'');
  assert.match(run(`exportBlockReason({res:{},age:new Float64Array(1),connected:false},false)`),/connectées/i);
});

test('un import avec un run corrompu laisse l’étude courante intacte',()=>{
  const {context,run}=loadCore();
  context.before=run(`study`);
  assert.throws(()=>run(`(()=>{const a=defaultPiece('A'),b=defaultPiece('B');a.results=null;b.results={G:{},sim:{}};return loadStudyObject({format:'balayage-etude-v3',active:0,pieces:[a,b]})})()`),/Dimensions de grille/i);
  assert.equal(run(`study===before`),true);
});

test('la normalisation préserve la température ambiante et les débits de reprise automatiques anciens',()=>{
  const {run}=loadCore();
  const values=run(`(()=>{const p=defaultPiece('Legacy');delete p.room.Text;p.extracts[0].q=null;normalizePiece(p);return [p.room.Text,p.extracts[0].q,p.sim.res]})()`);
  assert.deepEqual(Array.from(values),[20,0,0.25]);
});

test('updateStats affiche les alertes et échappe leurs messages',()=>{
  const {context,run}=loadCore();
  const el={innerHTML:''};
  context.document.querySelector=s=>s==='#stats'?el:null;
  run(`sim={res:${metrics},age:new Float64Array(1),temp:new Float64Array(1),streams:[],conv:[],warn:['<img src=x>','GPU : ancien repli'],connected:true,converged:false,stale:true};updateStats()`);
  assert.match(el.innerHTML,/Non convergé/);
  assert.match(el.innerHTML,/Résultat périmé/);
  assert.match(el.innerHTML,/&lt;img src=x&gt;/);
  assert.doesNotMatch(el.innerHTML,/<img src=x>/);
  assert.doesNotMatch(el.innerHTML,/ancien repli/);
  assert.match(el.innerHTML,/1 avertissement/);
  assert.equal((el.innerHTML.match(/class="stat alertStat"/g)||[]).length,3);
});

test('applyVersion affiche la version et sa date dans l’en-tête',()=>{
  const {context,run}=loadCore();
  const el={textContent:''};
  context.document.querySelector=s=>s==='#appVersion'?el:null;
  assert.equal(run(`appVersionLabel()`),'Version 2026-12-23h — 23/12/2026');
  run(`applyVersion()`);
  assert.equal(el.textContent,'Version 2026-12-23h — 23/12/2026');
});

test('la version statique et le mode simple sont présents sans sections à tiroir',()=>{
  const header=html.match(/<header>([\s\S]*?)<\/header>/)[1];
  assert.match(header,/Version 2026-12-23h — 23\/12\/2026/);
  assert.match(header,/id="btnExpert"/);
  assert.match(html,/id="simplePanel"/);
  assert.match(html,/id="panneau"[^>]*hidden/);
  assert.match(html,/id="simplePiece"/);
  assert.match(html,/id="simpleSupplies"/);
  assert.match(html,/id="simpleSim"/);
  assert.match(html,/data-v="2d" class="on"/);
  assert.match(html,/id="pane3d" style="display:none"/);
  assert.ok(html.indexOf('id="vues"')<html.indexOf('id="stats"'));
  assert.doesNotMatch(html,/<details\b/i);
});

test('genererRapport produit un diagnostic complet avec les bonnes métadonnées',async()=>{
  const {context,run}=loadCore();
  const state=smallState(run);
  const messages=await executeWorker(run(`buildWorkerCode()`),state);
  const done=messages.find(m=>m.type==='done');
  assert.ok(done);
  const frame={srcdoc:''},overlay={hidden:true};
  context.document.querySelector=s=>s==='#repFrame'?frame:s==='#overlay'?overlay:null;
  context.document.createElement=tag=>{
    if(tag!=='canvas')return {style:{},click:()=>{}};
    const ctx=new Proxy({}, {get:(o,k)=>o[k]||(o[k]=()=>{}),set:(o,k,v)=>(o[k]=v,true)});
    return {width:0,height:0,getContext:()=>ctx,toDataURL:()=>'data:image/png;base64,'};
  };
  context.inputState=state;context.result=done;
  run(`state=inputState;study={pieces:[state],active:0};state._run={G:result.G,sim:result.sim};state._simLite=simLiteOf(state._run);Object.assign(G,result.G);sim=result.sim;genererRapport()`);
  assert.equal(overlay.hidden,false);
  assert.match(frame.srcdoc,/Convergence atteinte/);
  assert.match(frame.srcdoc,/en 2 passes/);
  assert.match(frame.srcdoc,/V = 8,0 m³/);
  assert.ok(frame.srcdoc.includes('Version 2026-12-23h — 23/12/2026'));
});
