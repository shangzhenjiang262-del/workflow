"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const serverPath=path.resolve(__dirname,'../server.js');
const server={require:createRequire(serverPath),__dirname:path.dirname(serverPath),process,console,Buffer,URL,URLSearchParams,
  setTimeout,clearTimeout,setInterval:()=>({unref(){}}),clearInterval};
vm.createContext(server);vm.runInContext(fs.readFileSync(serverPath,'utf8').split('(async function main() {')[0],server);
const html=server.renderPrototypeIndex({id:'autosave-test'}, {}, {}, __dirname);
const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(code=>code.includes('function savePrdDocument('));
function client(send){
  const editor={value:'原始正文'},message={textContent:''};
  const ctx={prdRawText:'原始正文',prdSavedText:'原始正文',prdDocumentId:'autosave-test',prdMode:'source',
    prdSaveInFlight:null,prdNavigationInFlight:null,prdNextNavigation:null,__PM_SHARE_MODE:false,
    prdRichBaseline:'',prdRichBaselineText:'',prdTraceabilityBlock:'',
    document:{getElementById:id=>({'prd-editor':editor,'prd-msg':message,'prd-preview-wrap':{}}[id])},
    pmViewerHasPerm:()=>true,pmFetch:send};
  vm.createContext(ctx);
  for(const name of ['readJsonFromApiResponse','finalizePrdFromVditor','setPrdMsg','syncPrdFromActiveMode','prdNeedsSaveBeforeNavigation','savePrdDocument','savePrdBeforeNavigation']){
    const start=script.indexOf('    function '+name+'('),end=script.indexOf('\n    function ',start+1);
    assert.notEqual(start,-1,name);vm.runInContext(script.slice(start,end),ctx);
  }
  return {ctx,editor,message};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const success=()=>new Response('{"ok":true}',{status:200});

test('pending saves serialize new edits and the last navigation runs after the newest snapshot succeeds',async()=>{
  const requests=[],release=[];
  const {ctx,editor}=client((url,options)=>new Promise(resolve=>{requests.push(JSON.parse(options.body));release.push(resolve);}));
  editor.value='第一版';const navigations=[];
  const pending=ctx.savePrdBeforeNavigation(()=>navigations.push('列表'));
  await tick();assert.deepEqual(requests,[{documentId:'autosave-test',content:'第一版'}]);
  editor.value='保存期间继续输入的第二版';
  assert.equal(ctx.savePrdDocument(false),ctx.prdSaveInFlight);
  assert.equal(ctx.savePrdBeforeNavigation(()=>navigations.push('批注')),pending);
  assert.deepEqual(navigations,[]);assert.equal(requests.length,1);
  release[0](success());await tick();assert.equal(requests.length,2);assert.deepEqual(navigations,[]);
  assert.equal(requests[1].content,'保存期间继续输入的第二版');
  release[1](success());await pending;
  assert.deepEqual(navigations,['批注']);assert.equal(ctx.prdSavedText,'保存期间继续输入的第二版');
  assert.equal(editor.value,'保存期间继续输入的第二版');assert.equal(ctx.prdNeedsSaveBeforeNavigation(),false);
});

test('a failed save preserves edits and cancels navigation until a retry succeeds',async()=>{
  let fail=true,navigated=false;
  const {ctx,editor,message}=client(async()=>fail?new Response('{"error":"网络异常"}',{status:503}):success());
  editor.value='尚未保存的正文';
  assert.equal(await ctx.savePrdBeforeNavigation(()=>{navigated=true;}),false);
  assert.equal(navigated,false);assert.equal(editor.value,'尚未保存的正文');assert.equal(ctx.prdSavedText,'原始正文');
  assert.match(message.textContent,/自动保存失败.*当前编辑已保留/);
  fail=false;await ctx.savePrdBeforeNavigation(()=>{navigated=true;});assert.equal(navigated,true);
  assert.equal(ctx.prdSavedText,'尚未保存的正文');
});

test('no edits and read-only viewers never trigger an automatic write',async()=>{
  const {ctx,editor}=client(()=>assert.fail('unexpected write'));
  await ctx.savePrdDocument(true);
  editor.value='变化';ctx.__PM_SHARE_MODE=true;
  assert.equal(ctx.prdNeedsSaveBeforeNavigation(),false);await ctx.savePrdDocument(true);
  ctx.__PM_SHARE_MODE=false;ctx.pmViewerHasPerm=()=>false;
  assert.equal(ctx.prdNeedsSaveBeforeNavigation(),false);await ctx.savePrdDocument(true);
});

test('rich text saves keep traceability metadata and do not treat initial editor normalization as an edit',async()=>{
  const requests=[];
  const {ctx}=client(async(url,options)=>{requests.push(JSON.parse(options.body));return success();});
  const metadata='<!-- TRACEABILITY-METADATA:BEGIN -->\n{"req":"REQ-1"}\n<!-- TRACEABILITY-METADATA:END -->';
  const original='# 标题\n\n正文\n\n'+metadata+'\n';let rich='# 标题\n\n正文';
  Object.assign(ctx,{prdMode:'rich',vditorReady:true,vditorInst:{getValue:()=>rich},prdRichBaseline:rich,
    prdRichBaselineText:original,prdSavedText:original,prdRawText:original,prdTraceabilityBlock:metadata});
  assert.equal(ctx.prdNeedsSaveBeforeNavigation(),false);await ctx.savePrdDocument(true);assert.equal(requests.length,0);
  rich='# 标题\n\n修改后的正文';await ctx.savePrdDocument(true);
  assert.equal(requests[0].content,'# 标题\n\n修改后的正文\n\n'+metadata);
  rich=ctx.prdRichBaseline;assert.equal(ctx.prdNeedsSaveBeforeNavigation(),true);
  await ctx.savePrdDocument(true);assert.equal(requests[1].content,original);
});
