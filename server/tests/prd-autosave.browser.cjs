"use strict";
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(process.env.PM_PLAYWRIGHT_PATH || '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright'); }
const root=path.resolve(__dirname,'../..'),serverPath=path.join(root,'server/server.js');
const ctx={require:createRequire(serverPath),__dirname:path.dirname(serverPath),process,console,Buffer,URL,URLSearchParams,
  setTimeout,clearTimeout,setInterval:()=>({unref(){}}),clearInterval};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(serverPath,'utf8').split('(async function main() {')[0],ctx);
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'pm-prd-autosave-'));
fs.writeFileSync(path.join(folder,'首页.html'),'<!doctype html><h1>首页</h1>');
const original='# 自动保存测试\n\n## 需求背景\n\n原始正文。';
const doc={id:'autosave-test',title:'PRD 自动保存',status:'草稿'};
const output=path.join(root,'tmp/prd-autosave-20261017');fs.mkdirSync(output,{recursive:true});
const vditorRoot=process.env.PM_VDITOR_PATH;
async function run(){
  const browser=await playwright.chromium.launch({executablePath:process.env.PM_CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  const errors=[],posts=[];let disk=original,fail=false,hold=null,delay=false,requests=0,maxRequests=0;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    const vditorPrefix=url.hostname==='unpkg.com'?'/vditor@3.10.4/':'/npm/vditor@3.10.4/';
    if(vditorRoot&&['cdn.jsdelivr.net','unpkg.com'].includes(url.hostname)&&url.pathname.startsWith(vditorPrefix)){
      const file=path.resolve(vditorRoot,decodeURIComponent(url.pathname.slice(vditorPrefix.length)));
      if(file.startsWith(path.resolve(vditorRoot)+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
    }
    if(url.hostname!=='pm.test')return route.abort();
    const pathname=decodeURIComponent(url.pathname),method=route.request().method();
    const respond=(data,type='application/json',status=200)=>route.fulfill({status,contentType:type,body:type==='application/json'?JSON.stringify(data):data});
    if(pathname==='/prototype-preview.html')return respond(ctx.renderPrototypeIndex(doc,{}, {},folder,{prototypeBaseHref:'/prd/test/原型示例/',viewerPlanTier:'pro'}),'text/html');
    if(pathname.endsWith('需求文档.md'))return respond(disk,'text/plain');
    if(pathname.endsWith('__prototype_pages.json'))return respond([{file:'首页.html',title:'首页'}]);
    if(pathname.endsWith('首页.html'))return respond('<!doctype html><h1>首页</h1>','text/html');
    if(pathname==='/api/prd/requirement-doc'&&method==='PUT'){
      posts.push(route.request().postDataJSON());requests++;maxRequests=Math.max(maxRequests,requests);
      if(delay){delay=false;await new Promise(resolve=>{hold=resolve;});}
      requests--;
      if(fail)return respond({error:'测试网络异常'},'application/json',503);
      disk=route.request().postDataJSON().content;return respond({ok:true});
    }
    if(pathname.includes('prototype-annotation'))return respond({yaml:''});
    if(pathname==='/api/prd/doc-subscribers'||pathname==='/api/prd/attachments'||pathname==='/api/prd/prototype-comments')return respond([]);
    return respond({});
  });
  const open=async()=>{await page.locator('[data-tab="prd"]').click();await page.locator('#prd-preview-wrap h1').waitFor();};
  const edit=async text=>{await page.locator('[data-prd-mode="source"]').click();await page.locator('#prd-editor').fill(text);};
  try{
    await page.goto('http://pm.test/prototype-preview.html?documentId=autosave-test');await open();
    // The reported regression: leave PRD without pressing Save, then reopen it.
    const first=original+'\n\n切换页面前新增的内容。';await edit(first);
    await page.locator('[data-tab="list"]').click();await page.locator('#prototype-frame').waitFor();
    assert.equal(posts.length,1,'leaving PRD must save without pressing Save');assert.equal(disk,first);
    await open();await page.locator('[data-prd-mode="source"]').click();assert.equal(await page.locator('#prd-editor').inputValue(),first);
    // A failed save must keep both the editor and the unsaved text.
    const second=first+'\n\n保存失败后仍保留。';await page.locator('#prd-editor').fill(second);fail=true;
    await page.locator('[data-tab="anno"]').click();await page.locator('#prd-msg').filter({hasText:'自动保存失败'}).waitFor();
    assert.equal(await page.locator('#prd-editor').inputValue(),second);assert.ok(await page.locator('[data-tab="prd"]').evaluate(el=>el.classList.contains('is-active')));
    await page.screenshot({path:path.join(output,'01-save-failed-preserved.png')});
    fail=false;await page.locator('[data-tab="anno"]').click();await page.locator('#prototype-frame').waitFor();assert.equal(disk,second);
    // Switching view modes also saves; an unchanged transition does not write again.
    await open();const third=second+'\n\n切换阅读模式时保存。';await edit(third);
    await page.locator('[data-prd-mode="read"]').click();await page.locator('#prd-preview-wrap').getByText('切换阅读模式时保存。').waitFor();assert.equal(disk,third);
    const count=posts.length;await page.locator('[data-tab="comment"]').click();await page.locator('[data-tab="list"]').click();await page.locator('#prototype-frame').waitFor();assert.equal(posts.length,count);
    // New input during an outstanding request is saved before any pending navigation.
    await open();await edit(third+'\n\n请求期间的第一版。');delay=true;
    await page.locator('[data-tab="list"]').click();await page.waitForFunction(()=>document.getElementById('prd-msg').textContent.includes('自动保存中'));
    while(!hold)await new Promise(resolve=>setTimeout(resolve,10));
    const latest=third+'\n\n请求期间继续编辑的最终版。';await page.locator('#prd-editor').fill(latest);
    await page.locator('[data-tab="anno"]').click();hold();hold=null;
    await page.locator('#prototype-frame').waitFor();assert.equal(disk,latest);assert.equal(maxRequests,1);
    assert.ok(await page.locator('[data-tab="anno"]').evaluate(el=>el.classList.contains('is-active')));
    await open();assert.ok((await page.locator('#prd-preview-wrap').textContent()).includes('最终版'));
    await page.screenshot({path:path.join(output,'02-autosaved-reopened.png')});
    const reopened=latest+'\n\n重复点击 PRD 入口也保留。';await edit(reopened);
    const oldPreview=await page.locator('#prd-preview-wrap').elementHandle();
    await page.locator('[data-tab="prd"]').click();await page.waitForFunction(el=>!el.isConnected,oldPreview);
    await page.locator('#prd-preview-wrap h1').waitFor();assert.equal(disk,reopened);
    assert.ok((await page.locator('#prd-preview-wrap').textContent()).includes('重复点击 PRD 入口也保留'));
    if(vditorRoot){
      // Exercise the real Vditor used by the product, including its normalization.
      const countBeforeRich=posts.length;
      await page.locator('[data-prd-mode="rich"]').click();
      await page.waitForFunction(()=>vditorReady);
      await page.locator('[data-tab="list"]').click();await page.locator('#prototype-frame').waitFor();
      assert.equal(posts.length,countBeforeRich,'opening rich text without edits must not save');
      const metadata='<!-- TRACEABILITY-METADATA:BEGIN -->\n{"req":"REQ-1"}\n<!-- TRACEABILITY-METADATA:END -->';
      disk=original+'\n\n'+metadata;await open();
      await page.locator('[data-prd-mode="rich"]').click();await page.waitForFunction(()=>vditorReady);
      const editor=page.locator('#vditor-root .vditor-wysiwyg [contenteditable="true"]');
      await editor.click();await editor.press('Control+End');await editor.press('Enter');await editor.pressSequentially('富文本编辑后切换页面也会保存。');
      await page.waitForFunction(()=>vditorInst.getValue().includes('富文本编辑后切换页面也会保存。'));
      await page.locator('[data-tab="list"]').click();await page.locator('#prototype-frame').waitFor();
      assert.ok(disk.includes('富文本编辑后切换页面也会保存。'));assert.ok(disk.includes(metadata));
      await open();await page.locator('#prd-preview-wrap').getByText('富文本编辑后切换页面也会保存。').waitFor();
      await page.screenshot({path:path.join(output,'03-rich-text-autosaved.png')});
      // Table edits use the editor's native visual controls and persist through reading/reopening.
      disk='# 表格编辑\n\n| 位置 | 文案修改 |\n| ---- | ---- |\n| 原始位置 | 首行<br />次行 |';
      await open();
      await page.locator('[data-prd-mode="rich"]').click();await page.waitForFunction(()=>vditorReady);
      const rows=page.locator('#vditor-root table tbody tr');
      await rows.first().locator('td').first().click();
      await page.locator('#vditor-root [aria-label^="在下方插入一行"]').click();
      await page.waitForFunction(()=>document.querySelectorAll('#vditor-root table tbody tr').length===2);
      await rows.nth(1).locator('td').first().click();await page.keyboard.insertText('新增位置');
      await rows.nth(1).locator('td').nth(1).click();await page.keyboard.insertText('新增首行');
      await page.keyboard.press('Shift+Enter');await page.keyboard.insertText('新增次行');
      await page.waitForFunction(()=>vditorInst.getValue().includes('新增次行'));
      await page.locator('[data-prd-mode="read"]').click();
      const added=page.locator('#prd-preview-wrap tbody tr').nth(1);
      await added.getByText('新增位置',{exact:true}).waitFor();
      assert.equal(await added.locator('br').count(),1);
      assert.ok((await added.innerText()).includes('新增首行\n新增次行'));
      assert.ok(disk.includes('新增位置')&&disk.includes('新增次行'));
      await page.locator('[data-tab="list"]').click();await page.locator('#prototype-frame').waitFor();
      await open();await page.locator('[data-prd-mode="rich"]').click();await page.waitForFunction(()=>vditorReady);
      assert.equal(await rows.count(),2);assert.ok((await rows.nth(1).innerText()).includes('新增位置'));
      await page.screenshot({path:path.join(output,'04-table-row-saved-reopened.png')});
    }
    assert.deepEqual(errors,[]);
    const result={passed:true,checks:['切换页面前保存','重新进入编辑内容仍在','重复点击 PRD 入口也保存','保存失败保留编辑并阻止切换','失败后可重试','切换阅读模式自动保存','无修改不重复写入','保存期间继续输入不丢失','连续切换最后一次生效','保存请求串行','无脚本错误'],richTextVerified:!!vditorRoot,tableEditingVerified:!!vditorRoot,requests:posts.length};
    fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
  }finally{if(hold)hold();await browser.close();fs.rmSync(folder,{recursive:true,force:true});}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
