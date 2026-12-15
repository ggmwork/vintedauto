const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const sourceId='039f53e8-80de-4c26-9419-5454c9d1822f',pageId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',groupId='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const unknown=process.argv.includes('--unknown-create');
const snapshot={revision:4,title:'Title',description:'Description',product:'Old',categoryId:'',quantity:1,notes:'',rootName:'Inbox',folderName:'One',photos:[],issues:[],acknowledged:true};
let draft={id:groupId,pageId,pending:{id:'legacy-op',sourceId,pageId,stage:'properties',updateFields:true,snapshot}};
if(unknown)draft={...draft,pageId:null,pending:{...draft.pending,pageId:null,stage:'create'}};
const operations=new Map(),locks=new Map();let remoteName='Old',oldPatches=0,metadataPatches=0,releaseFirst,releaseSecond,firstEntered,secondEntered;
if(unknown)remoteName='Renamed after committed create';
const firstGate=new Promise(resolve=>{releaseFirst=resolve}),secondGate=new Promise(resolve=>{releaseSecond=resolve});
const firstStarted=new Promise(resolve=>{firstEntered=resolve}),secondStarted=new Promise(resolve=>{secondEntered=resolve});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),rich=s=>[{text:{content:s},plain_text:s}];
const page=()=>({object:'page',id:pageId,parent:{data_source_id:sourceId},last_edited_time:'v1',properties:{Produto:{title:rich(remoteName)},Estado:{select:{name:'Preparar'}},'Qtd Stock':{number:1},'Preço Listado':{number:8},Notas:{rich_text:[]}}});
const store={read:async(name,id)=>name==='drafts'?structuredClone(id?draft:[draft]):structuredClone(operations.get(id)),write:async(name,value)=>{operations.set(value.id,structuredClone(value));return value},finishSave:async(id,op)=>{if(draft.pending?.id!==op)throw Error('Operation finished');draft={...draft,pending:null,saved:snapshot};return structuredClone(draft)}};
store.saveProgress=async(id,op,patch)=>{assert.equal(draft.pending?.id,op);draft={...draft,pending:{...draft.pending,...patch}};return structuredClone(draft)};
const navigator={locks:{request(name,task){const job=(locks.get(name)||Promise.resolve()).catch(()=>{}).then(task);locks.set(name,job);return job}}};
const chrome={storage:{local:{setAccessLevel:async()=>{},get:async()=>({studioConfig:{sourceId},studioNotionToken:'synthetic-token'})}}};
const fetch=async(url,options)=>{const route=new URL(url).pathname;
if(route==='/v1/data_sources/'+sourceId+'/query')return Response.json({results:[page()],has_more:false});
if(route==='/v1/data_sources/'+sourceId)return Response.json({object:'data_source',id:sourceId,properties:{Produto:{type:'title'},Estado:{type:'select',select:{options:[{name:'Preparar',id:'prep'}]}},'Estado Anúncio':{type:'select',select:{options:[{name:'Sem anúncio',id:'none'}]}},'Qtd Stock':{type:'number'},Notas:{type:'rich_text'}}});
if(route==='/v1/pages/'+pageId){if(options.method==='PATCH'){const name=JSON.parse(options.body).properties.Produto.title[0].text.content;if(name==='Old'){oldPatches++;if(oldPatches===1){firstEntered();await firstGate}else if(oldPatches===2){secondEntered();await secondGate}}else metadataPatches++;remoteName=name}return Response.json(page())}
if(route==='/v1/blocks/'+pageId+'/children')return Response.json({results:[{id:'toggle',type:'toggle',toggle:{rich_text:rich('Listing for Vinted')}}],has_more:false});
if(route==='/v1/blocks/toggle/children')return Response.json({results:[...['Vinted title\nTitle','Vinted description\nDescription','Photos\nInbox / One\n'].map((text,i)=>({id:'p'+i,type:'paragraph',paragraph:{rich_text:rich(text)}})),{id:'code',type:'code',code:{rich_text:rich(JSON.stringify({salesStudio:{version:1,groupId},listing:snapshot}))}}],has_more:false});
throw Error(route)};
const source=fs.readFileSync(process.argv[2] || require('node:path').join(__dirname,'../extension/studio-notion.js'),'utf8');const apis=[0,1,2].map(()=>{const context=vm.createContext({navigator,chrome,SalesStudioStore:store,fetch,Response,URLSearchParams,AbortSignal,setTimeout:f=>setTimeout(f,0)});vm.runInContext(source,context);return context.SalesStudioNotion});
(async()=>{if(unknown){releaseFirst();releaseSecond();await apis[0].recover(groupId);console.log(JSON.stringify({case:'uncertain-create recovery',oldPatches,remoteName,pending:draft.pending}));assert.equal(oldPatches,0,'Recovering a committed create must not rewrite its original product fields');assert.equal(remoteName,'Renamed after committed create');return}
const first=apis[0].recover(groupId);await firstStarted;const second=apis[1].recover(groupId);const settled=Promise.allSettled([first,second]);await Promise.race([secondStarted,pause(100)]);releaseFirst();await first;
await apis[2].updateMetadata(pageId,{name:'Old',categoryId:null,quantity:1,price:8,notes:'',version:'v1'},{name:'New'});
releaseSecond();const recoveries=await settled;console.log(JSON.stringify({oldPatches,metadataPatches,remoteName,recoveries:recoveries.map(result=>result.status)}));
assert.equal(remoteName,'New','A second legacy listing recovery overwrote an accepted metadata edit after the first recovery cleared pending');
})().catch(error=>{console.error(error);process.exitCode=1});

