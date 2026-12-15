const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const repo=path.resolve(process.argv[2] || path.join(__dirname,'..')),ts=require(path.join(repo,'node_modules/typescript'));
const transpile=(text)=>ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function load(text,context,require){const exports={};vm.runInNewContext(transpile(text),{Error,...context,require,exports,module:{exports}});return exports}
const model=load(fs.readFileSync(path.join(repo,'extension/ui/src/lib/model.ts'),'utf8'),{},()=>{throw Error('unexpected model dependency')});
async function scenario(kind){
 const hooks=[];let cursor=0;const react={createContext:()=>({}),useContext:()=>null,useEffect:()=>{},useState(value){const i=cursor++;if(!(i in hooks))hooks[i]=value;return [hooks[i],next=>{hooks[i]=typeof next==='function'?next(hooks[i]):next}]},useRef(value){const i=cursor++;if(!(i in hooks))hooks[i]={current:value};return hooks[i]}};
 const sourceId='039f53e8-80de-4c26-9419-5454c9d1822f',pageId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 const core={id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',revision:1,title:'Title',description:'Description',product:'Local item',categoryId:'',quantity:1,notes:'',rootName:'01_Inbox',folderName:'item',photos:[{id:'photo',name:'one.jpg',hash:'hash'}],issues:[],acknowledged:false};
 const tables={drafts:new Map(),operations:new Map()};if(kind==='local-price')tables.drafts.set(core.id,core);
 const inventory={sourceId,categories:[],fields:{category:true,quantity:true,price:true,notes:true,state:true},items:kind==='zero-quantity'?[{pageId,name:'Sold item',categoryId:null,category:null,quantity:0,price:12,notes:'Keep',state:'Vendido',version:'v1'}]:[]};
 if(kind==='metadata-recovery'){
   tables.drafts.set(core.id,{...core,pageId,sourceId});
   inventory.items.push({pageId,name:'Local item',categoryId:null,category:null,quantity:1,price:null,notes:'',state:'Preparar',version:'v1'});
 }
 const patches=[];const store={read:async(name,id)=>structuredClone(id===undefined?[...tables[name].values()]:tables[name].get(id)),write:async(name,row)=>{tables[name].set(row.id,structuredClone(row));return row},edit:async(id,revision,patch)=>{const old=tables.drafts.get(id);assert.equal(old.revision,revision);const row={...old,...patch,revision:revision+1};tables.drafts.set(id,row);return structuredClone(row)}};
 const notion={inventory:async()=>structuredClone(inventory),updateMetadata:async(id,expected,patch)=>{patches.push(patch);Object.assign(inventory.items.find(item=>item.pageId===id),patch)},save:async(id,revision)=>{const row=tables.drafts.get(id);assert.equal(row.revision,revision);const saved={...row,pageId,sourceId,saved:{revision,title:row.title,description:row.description,photos:row.photos}};tables.drafts.set(id,saved);inventory.items.push({pageId,name:row.product,categoryId:row.categoryId||null,category:null,quantity:row.quantity,price:null,notes:row.notes,state:'Preparar'});return structuredClone(saved)}};
 if(kind==='metadata-recovery'){
   notion.updateMetadata=async(id,expected,patch)=>{Object.assign(inventory.items[0],patch);tables.operations.set('metadata:'+id,{id:'metadata:'+id,pageId:id,pending:true});throw new Error('Synthetic lost confirmation')};
   notion.recoverMetadata=async(id)=>{tables.operations.set('metadata:'+id,{id:'metadata:'+id,pageId:id,pending:false})};
 }
 const chrome={storage:{local:{get:async()=>({studioConfig:{sourceId},studioNotionToken:'synthetic-token'})}}};
 const context={SalesStudioStore:store,SalesStudioNotion:notion,chrome,console};
 const original=fs.readFileSync(path.join(repo,'extension/ui/src/store/studio.tsx'),'utf8');
 const exports=load(original+'\nexport { useStudioState as reviewHook };',context,name=>name==='react'?react:name==='react/jsx-runtime'?{jsx:()=>null}:name==='../lib/model'?model:name==='../services'?{message:async()=>({ok:true,tabs:[]})}:(()=>{throw Error(name)})());
 const render=()=>{cursor=0;return exports.reviewHook('workspace')};let api=render();await api.reload(null,true);api=render();
 const id=kind==='zero-quantity'||kind==='metadata-recovery'?pageId:'draft:'+core.id;
 api.dispatch({type:'select',id});api=render();api.dispatch({type:'draft:update',patch:kind==='zero-quantity'?{name:'Renamed sold item'}:{price:'12,50'}});api=render();
 if(kind==='metadata-recovery'){
   api.dispatch({type:'draft:update',patch:{name:'New name',title:'Unsaved title',updateFields:true}});api=render();
   await api.save('full');api=render();assert.equal(api.state.saveState,'pending');
   api.dispatch({type:'save:recover'});
   for(let i=0;i<20;i++){await new Promise(resolve=>setTimeout(resolve,0));api=render();if(!api.state.savingId)break}
   assert.equal(api.state.draft.title,'Unsaved title','Product-field recovery discarded unsaved listing text');
   assert.equal(tables.drafts.get(core.id).title,'Title','Product-field recovery falsely saved listing text');
   assert.equal(api.state.products[0].pending,null);assert.equal(api.state.saveState,'idle');
   assert.equal(tables.operations.get('ui-edit:'+pageId).expected.name,'New name','Confirmed metadata baseline was not refreshed');
   return {kind,state:api.state.saveState,message:api.state.saveMessage};
 }
 await api.save('quick');api=render();const quickMessage=api.state.saveMessage;
 if(kind==='local-price'){assert.equal(patches.length,0);assert.equal(inventory.items.length,0);await api.save('full');api=render()}
 return {kind,state:api.state.saveState,message:api.state.saveMessage,quickMessage,patches,storedPrice:tables.drafts.get(core.id)?.price,createdPrice:kind==='local-price'?inventory.items[0]?.price:undefined};
}
(async()=>{const results=await Promise.all([scenario('zero-quantity'),scenario('local-price'),scenario('metadata-recovery')]);for(const result of results)console.log(JSON.stringify(result));
assert.equal(results[1].storedPrice,12.5,'Working-copy save must persist the entered price');
assert.equal(results[1].createdPrice,12.5,'Explicit full create must apply the accepted price to Notion');
assert.equal(results[0].state,'saved','An unchanged zero stock quantity must not prevent saving only the product name');
assert.equal(results[0].patches[0].name,'Renamed sold item');
assert(!('quantity' in results[0].patches[0]),'Unchanged quantity must be omitted from metadata patch');
})().catch(error=>{console.error(error);process.exitCode=1});

