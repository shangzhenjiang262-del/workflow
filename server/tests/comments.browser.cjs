"use strict";
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const os = require('node:os');
const root = path.resolve(__dirname, '../..');
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(process.env.PM_PLAYWRIGHT_PATH || '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright'); }
const source = fs.readFileSync(path.join(root,'server/server.js'),'utf8').split('(async function main() {')[0];
const sandbox = { require: createRequire(path.join(root,'server/server.js')), __dirname:path.join(root,'server'), process,
  console, Buffer, URL, URLSearchParams, setTimeout, clearTimeout, setInterval: () => ({unref(){}}), clearInterval };
vm.createContext(sandbox);vm.runInContext(source,sandbox);
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'pm-comments-browser-'));
const html='<!doctype html><html><head><meta charset="utf-8"><style>body{margin:24px;position:relative;font:20px sans-serif;background:#f0f9ff}#hero{padding:80px 50px;height:480px;background:#dbeafe}#footer{margin-top:900px;padding:50px;background:#e0e7ff}</style></head><body><section id="hero"><h1>GloryCloud 首页</h1><p>这是一块需要讨论的首页区域</p><button>开始体验</button></section><section id="footer">底部区域</section></body></html>';
fs.writeFileSync(path.join(folder,'首页.html'),html);fs.writeFileSync(path.join(folder,'详情.html'),html.replace('首页','详情'));
const doc={id:'d1',title:'官网首页优化',status:'草稿',product_line_id:'p1',iteration_id:'i1'};
const prd='# 官网首页优化\n\n## 需求背景\n\n这是一段需要讨论的需求正文，支持选中文字添加评论。\n\n## 验收标准\n\n评论应当可以定位回原文。';
const rows=[],posts=[],errors=[];
const members=[{id:'m1',name:'小李',account:'li-first',bound:true,source:'team'},{id:'m2',name:'小王',account:'wang',bound:false,source:'team'},{id:'m3',name:'小李',account:'li-second',bound:true,source:'team'}];
let sequence=0,md=prd,rejectNextPost=false;
const output=path.join(root,'tmp/comments-20261106');fs.mkdirSync(output,{recursive:true});
async function run(){
 const browser=await playwright.chromium.launch({executablePath:process.env.PM_CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--unsafely-treat-insecure-origin-as-secure=http://pm.test']});
 const page=await browser.newPage({viewport:{width:1440,height:960},permissions:['clipboard-read','clipboard-write']});page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.hostname!=='pm.test'){await route.abort();return;}
  const pathname=decodeURIComponent(url.pathname),method=route.request().method();
  const respond=(data,type='application/json')=>route.fulfill({status:200,contentType:type,body:type==='application/json'?JSON.stringify(data):data});
  if(pathname==='/prototype-preview.html')return respond(sandbox.renderPrototypeIndex(doc,{p1:'GloryCloud'},{i1:'V3.0.2'},folder,{prototypeBaseHref:'/prd/demo/原型示例/',viewerName:'测试用户',viewerPlanTier:'pro'}),'text/html');
  if(pathname.endsWith('需求文档.md'))return respond(md,'text/plain');
  if(pathname.endsWith('__prototype_pages.json'))return respond([{kind:'html',file:'首页.html',title:'首页'},{kind:'html',file:'详情.html',title:'详情'}]);
  if(pathname.endsWith('首页.html')||pathname.endsWith('详情.html'))return respond(html,'text/html');
  if(pathname==='/api/prd/comment-members')return respond(members);
  if(pathname==='/api/prd/prototype-comments'){
   if(method==='GET')return respond(rows);
   if(rejectNextPost){rejectNextPost=false;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'测试：保存失败，请重试'})});}
   const data=route.request().postDataJSON();posts.push(data);const parent=rows.find(r=>r.id===data.parentId);
   const mentioned=members.filter(m=>data.mentions.includes(m.id));
   const row={id:'c'+(++sequence),document_id:'d1',page_file:data.pageFile,parent_id:data.parentId,author:data.author,content:data.content,images:data.images||[],anchor:parent?parent.anchor:data.anchor,mentions:mentioned,is_own:true,created_at:new Date().toISOString(),notification:{status:mentioned.length?(mentioned.some(m=>m.bound)?'sent':'unbound'):'none',unbound:mentioned.filter(m=>!m.bound).map(m=>m.name)}};rows.push(row);return respond(row);
  }
  if(pathname.startsWith('/api/prd/prototype-comments/')&&method==='DELETE'){const id=pathname.split('/').pop();for(let i=rows.length-1;i>=0;i--)if(rows[i].id===id||rows[i].parent_id===id)rows.splice(i,1);return respond({ok:true});}
  if(pathname.includes('prototype-annotation'))return respond({yaml:''});
  if(pathname==='/api/prd/doc-subscribers'||pathname==='/api/prd/attachments')return respond([]);
  if(pathname.startsWith('/api/'))return respond({});
  return respond('','text/plain');
 });
 try{
  await page.goto('http://pm.test/prototype-preview.html?documentId=d1');
  await page.locator('#prototype-frame').waitFor();
  await page.locator('[data-tab="comment"]').click();
  await page.locator('#comment-pick').click();
  const frame=page.frameLocator('#prototype-frame');
  await frame.locator('#hero').click({position:{x:10,y:10}});
  await page.locator('#comment-draft').waitFor({state:'visible'});
  await page.locator('#comment-content').fill('请调整首页 ');
  await page.locator('#comment-at').click();await page.locator('.comment-mention-picker button').filter({hasText:'小李'}).first().click();
  await page.locator('#comment-content').press('End');await page.locator('#comment-content').pressSequentially('请确认');
  await page.locator('#comment-submit').click();await page.locator('#comment-c1').waitFor();
  assert.equal(posts[0].anchor.type,'prototype');assert.deepEqual(posts[0].mentions,['m1']);assert.ok(posts[0].anchor.width>0);
  assert.equal(await frame.locator('.pm-comment-pin').count(),1);
  const region=await frame.locator('.pm-comment-pin').boundingBox(),target=await frame.locator('#hero').boundingBox();assert.ok(Math.abs(region.x-target.x)<4,'region must align with selected element even with positioned body');assert.ok(Math.abs(region.y-target.y)<4,'region y must align with selected element');
  await frame.locator('.pm-comment-pin button').click();assert.ok(await page.locator('#comment-c1').evaluate(el=>el.classList.contains('is-focused')));
  await page.reload();await page.locator('[data-tab="comment"]').click();await page.locator('[data-locate="c1"]').click();
  assert.equal(await page.frameLocator('#prototype-frame').locator('.pm-comment-pin').count(),1);
  await page.screenshot({path:path.join(output,'01-prototype-comment.png'),fullPage:true});
  // Reply mentions must retain the root location and report unbound recipients.
  await page.locator('#comment-c1 [data-reply]').first().click();const reply=page.locator('#reply-slot-c1 textarea');
  await reply.fill('@');await page.locator('.comment-mention-picker button').filter({hasText:'小王'}).click();await reply.pressSequentially('收到');
  await page.locator('#reply-slot-c1 .comment-inline-form__send').click();await page.locator('#comment-c2').waitFor();
  assert.deepEqual(posts[1].mentions,['m2']);assert.equal(rows[1].anchor.type,'prototype');
  assert.ok((await page.locator('#comment-c2').textContent()).includes('未绑定企微'));
  // PRD selection, reload, and deep-link navigation use the actual rendered page.
  await page.locator('#comment-prd').click();await page.locator('#prd-preview-wrap').getByText('这是一段需要讨论的需求正文',{exact:false}).waitFor();
  await page.evaluate(()=>{const root=document.getElementById('prd-preview-wrap'),p=[...root.querySelectorAll('p')].find(el=>el.textContent.includes('需要讨论'));const r=document.createRange();r.selectNodeContents(p);getSelection().removeAllRanges();getSelection().addRange(r);document.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));});
  await page.locator('.comment-selection-action').click();
  await page.locator('#comment-content').fill('请补充这一段的验收规则');await page.locator('#comment-submit').click();await page.locator('#comment-c3').waitFor();
  assert.equal(posts[2].anchor.type,'prd');assert.ok(posts[2].anchor.exact.includes('需要讨论'));
  await page.goto('http://pm.test/prototype-preview.html?documentId=d1&tab=comment&commentId=c3');
  await page.locator('.comment-prd-highlight').first().waitFor();assert.ok((await page.locator('.comment-prd-highlight').allTextContents()).join('').includes('需要讨论'));
  await page.screenshot({path:path.join(output,'02-prd-comment.png'),fullPage:true});
  md='# 官网首页优化\n\n原文已删除';await page.reload();await page.waitForFunction(()=>document.getElementById('comment-msg').textContent.includes('定位内容已变更'));
  // Removing the mention token removes the recipient, even after editing earlier text.
  await page.locator('#comment-content').fill('@');await page.locator('.comment-mention-picker button').filter({hasText:'小李'}).first().click();await page.locator('#comment-content').fill('纯文字评论');
  await page.locator('#comment-submit').click();await page.locator('#comment-c4').waitFor();assert.deepEqual(posts[3].mentions,[]);
  // Repeated text must not silently relocate to a different section after deletion.
  md='# 重复正文\n\n## 第一节\n\n相同内容\n\n## 第二节\n\n相同内容';
  await page.goto('http://pm.test/prototype-preview.html?documentId=d1&tab=prd');await page.locator('#prd-preview-wrap p').first().waitFor();
  await page.evaluate(()=>{const p=document.querySelector('#prd-preview-wrap p');const r=document.createRange();r.selectNodeContents(p);getSelection().removeAllRanges();getSelection().addRange(r);document.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));});
  await page.locator('.comment-selection-action').click();await page.locator('#comment-content').fill('针对第一处正文');await page.locator('#comment-submit').click();await page.locator('#comment-c5').waitFor();
  md='# 重复正文\n\n## 第二节\n\n相同内容';await page.goto('http://pm.test/prototype-preview.html?documentId=d1&tab=comment&commentId=c5');
  await page.waitForFunction(()=>document.getElementById('comment-msg').textContent.includes('定位内容已变更'),{timeout:3000});
  assert.equal(await page.locator('.comment-prd-highlight').count(),0);
  // Deleting the first of two equal display names must retain the second member ID.
  await page.locator('#comment-content').fill('@');await page.locator('.comment-mention-picker button').filter({hasText:'小李'}).first().click();
  await page.locator('#comment-at').click();await page.locator('.comment-mention-picker button').filter({hasText:'小李'}).last().click();
  await page.locator('#comment-content').evaluate(input=>input.setSelectionRange(0,4));await page.locator('#comment-content').press('Backspace');
  await page.locator('#comment-submit').click();await page.locator('#comment-c6').waitFor();assert.deepEqual(posts[5].mentions,['m3']);
  await page.locator('#comment-content').fill('@');await page.locator('.comment-mention-picker button').filter({hasText:'小李'}).first().click();
  await page.locator('#comment-at').click();await page.locator('.comment-mention-picker button').filter({hasText:'小李'}).last().click();
  await page.locator('#comment-content').evaluate(input=>{input.setSelectionRange(0,4);input.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,inputType:'insertFromPaste'}));input.setRangeText('@小李 ',0,4,'end');input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste'}));});
  await page.locator('#comment-submit').click();await page.locator('#comment-c7').waitFor();assert.deepEqual(posts[6].mentions,['m3']);
  // Exercise real OS clipboard paste: image previews, selected mentions, and pure-image posts.
  await page.evaluate(async()=>{const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;const ctx=canvas.getContext('2d');ctx.fillStyle='#dbeafe';ctx.fillRect(0,0,320,180);ctx.fillStyle='#1d4ed8';ctx.font='24px sans-serif';ctx.fillText('Comment screenshot',20,90);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);});
  const input=page.locator('#comment-content'),mainImages=page.locator('#comment-form .comment-image-draft');
  await input.fill('@');await page.locator('.comment-mention-picker button').filter({hasText:'小李'}).first().click();
  await input.press('Control+V');await mainImages.locator('img').waitFor();
  assert.equal(await input.inputValue(),'@小李 ');
  await page.locator('#comment-submit').click();await page.locator('#comment-c8 .comment-images img').waitFor();
  assert.deepEqual(posts[7].mentions,['m1']);assert.equal(posts[7].images.length,1);
  await page.locator('#comment-c8 [data-comment-image]').click();await page.locator('.comment-image-viewer[open]').waitFor();
  assert.ok(await page.locator('.comment-image-viewer img').evaluate(img=>img.complete&&img.naturalWidth===320));
  await page.keyboard.press('Escape');await page.locator('.comment-image-viewer').waitFor({state:'hidden'});
  await input.focus();await input.press('Control+V');await mainImages.locator('img').waitFor();
  await mainImages.getByRole('button',{name:'移除图片'}).click();assert.equal(await mainImages.locator('img').count(),0);
  await page.locator('#comment-submit').click();assert.equal(posts.length,8);
  await input.focus();await input.press('Control+V');await mainImages.locator('img').waitFor();
  await page.locator('#comment-submit').click();await page.locator('#comment-c9 .comment-images img').waitFor();assert.equal(posts[8].content,'');
  await page.locator('#comment-c9 [data-reply]').click();const imageReply=page.locator('#reply-slot-c9 textarea');
  await imageReply.press('Control+V');await page.locator('#reply-slot-c9 .comment-image-draft img').waitFor();
  await page.locator('#reply-slot-c9 .comment-inline-form__send').click();await page.locator('#comment-c10 .comment-images img').waitFor();assert.equal(posts[9].parentId,'c9');
  await page.reload();await page.locator('[data-tab="comment"]').click();await page.locator('#comment-c9 > .comment-card__body .comment-images img').waitFor();
  assert.equal(await page.locator('#comment-c10 .comment-images img').count(),1);
  await input.fill('图片保存失败后重试');await input.press('Control+V');await mainImages.locator('img').waitFor();rejectNextPost=true;
  await page.locator('#comment-submit').click();await page.waitForFunction(()=>document.getElementById('comment-msg').textContent.includes('保存失败'));
  assert.equal(await input.inputValue(),'图片保存失败后重试');assert.equal(await mainImages.locator('img').count(),1);
  await page.locator('#comment-submit').click();await page.locator('#comment-c11 .comment-images img').waitFor();assert.equal(posts.length,11);
  // Normal text paste still uses the browser default.
  await page.evaluate(()=>navigator.clipboard.writeText('普通粘贴文字'));
  await input.fill('前文：');await input.press('End');await input.press('Control+V');assert.equal(await input.inputValue(),'前文：普通粘贴文字');
  await input.fill('');
  // Delay only file reading to verify that an early submit cannot drop the image.
  await page.evaluate(()=>{window.originalCommentFileReader=window.FileReader;window.FileReader=class extends window.FileReader{readAsDataURL(file){setTimeout(()=>super.readAsDataURL(file),400);}};});
  const pendingData=rows[7].images[0].dataUrl;
  await input.evaluate(async(el,dataUrl)=>{const blob=await(await fetch(dataUrl)).blob();const data=new DataTransfer();data.items.add(new File([blob],'pending.png',{type:'image/png'}));el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},pendingData);
  await page.locator('#comment-submit').click();assert.equal(posts.length,11);
  assert.ok((await page.locator('#comment-msg').textContent()).includes('图片读取中'));
  await mainImages.locator('img').waitFor();await mainImages.getByRole('button',{name:'移除图片'}).click();
  await page.evaluate(()=>{window.FileReader=window.originalCommentFileReader;delete window.originalCommentFileReader;});
  await input.evaluate(el=>{const data=new DataTransfer();data.items.add(new File([new Uint8Array(2*1024*1024+1)],'too-large.png',{type:'image/png'}));el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));});
  assert.equal(await mainImages.locator('img').count(),0);assert.ok((await page.locator('#comment-msg').textContent()).includes('2MB'));
  const imageData=rows[7].images[0].dataUrl;
  await input.evaluate(async(el,dataUrl)=>{const blob=await(await fetch(dataUrl)).blob();const data=new DataTransfer();for(let i=0;i<4;i++)data.items.add(new File([blob],i+'.png',{type:'image/png'}));el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},imageData);
  await page.waitForFunction(()=>document.querySelectorAll('#comment-form .comment-image-draft img').length===4);
  await input.evaluate(async(el,dataUrl)=>{const blob=await(await fetch(dataUrl)).blob();const data=new DataTransfer();data.items.add(new File([blob],'fifth.png',{type:'image/png'}));el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},imageData);
  assert.equal(await mainImages.locator('img').count(),4);assert.ok((await page.locator('#comment-msg').textContent()).includes('4 张'));
  await page.setViewportSize({width:760,height:800});
  assert.ok(await mainImages.evaluate(el=>el.scrollWidth<=el.clientWidth),'image previews stay within the comment panel');
  await page.screenshot({path:path.join(output,'03-paste-images-narrow.png'),fullPage:true});
  await page.setViewportSize({width:1440,height:960});
  await page.screenshot({path:path.join(output,'04-image-comments.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  const result={passed:true,checks:['原型元素选取与编号','带边距及相对定位页面坐标对齐','评论到区域、编号到评论','刷新恢复定位','评论与回复 @ 选择','未绑定企微提示','PRD 跨页面选文定位','评论直达链接','原文变更提示','删除 @ 后不再通知','原文重复且删除时不跳到其他段落','删除同名 @ 保留正确成员身份','相同纯文字粘贴替换也清除被替换身份','无浏览器脚本错误'],posts:posts.length,screenshots:['01-prototype-comment.png','02-prd-comment.png']};
  result.checks.push('真实剪贴板 Ctrl+V 图片','图片粘贴保留 @ 身份','预览移除及图片放大 Esc 关闭','纯图片评论和回复','刷新恢复图片','保存失败保留草稿及重试','普通文字粘贴','读取中阻止提前发送','图片大小和数量限制','窄窗口图片不溢出');
  result.screenshots.push('03-paste-images-narrow.png','04-image-comments.png');
  fs.writeFileSync(path.join(output,'browser-result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await browser.close();fs.rmSync(folder,{recursive:true,force:true});}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
