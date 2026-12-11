"use strict";
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { fixture } = require('./helpers/comment-db.cjs');
const serverPath = path.resolve(__dirname,'../server.js');
const sandbox = { require:createRequire(serverPath), __dirname:path.dirname(serverPath), process, console, Buffer, URL, URLSearchParams,
  setTimeout, clearTimeout, setInterval:()=>({unref(){}}), clearInterval };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(serverPath,'utf8').split('(async function main() {')[0],sandbox);
const route = (method, name) => sandbox.app._router.stack.find(layer => layer.route && layer.route.path === name && layer.route.methods[method]).route.stack.at(-1).handle;
const response = () => ({ statusCode:200, status(code){this.statusCode=code;return this;}, json(value){this.body=value;return this;} });
test('image-only comments pass through the authenticated route and retain reply-only permissions', async () => {
  const { service } = await fixture();
  sandbox.commentService=()=>service;
  sandbox.resolvePreviewOrigin=async()=> 'http://example.test';sandbox.getAppSettingValue=async()=>'';
  const images=[{name:'截图.png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII='}];
  const req={body:{documentId:'d1',content:'',images},headers:{},customerId:'t1',memberId:'t1',accountKind:'owner'};
  const res=response();await route('post','/api/prd/prototype-comments')(req,res);
  assert.equal(res.statusCode,200);assert.deepEqual(res.body.images,images);
  const replyReq={...req,body:{...req.body,parentId:res.body.id},memberId:'m1',accountKind:'sub',memberPermissions:{granted:['prd.prototype.comment.reply']}};
  const replyRes=response();await route('post','/api/prd/prototype-comments')(replyReq,replyRes);
  assert.equal(replyRes.statusCode,200);assert.deepEqual(replyRes.body.images,images);
  replyReq.body.parentId='';const denied=response();await route('post','/api/prd/prototype-comments')(replyReq,denied);
  assert.equal(denied.statusCode,403);
  const rows=await service.list('d1','t1','t1');assert.equal(rows.length,2);assert.deepEqual(rows[0].images,images);
});
test('reply-only members cannot create a main comment with a whitespace parent ID', async () => {
  const { service } = await fixture();
  sandbox.commentService=()=>service;
  sandbox.resolvePreviewOrigin=async()=> 'http://example.test';
  const req={body:{documentId:'d1',parentId:' ',content:'没有主帖权限'},customerId:'t1',memberId:'m1',accountKind:'sub',memberPermissions:{granted:['prd.prototype.comment.reply']}};
  const res=response();await route('post','/api/prd/prototype-comments')(req,res);
  assert.equal(res.statusCode,403);
  assert.equal((await service.list('d1','t1','m1')).length,0);
});
test('mention lookup is permission guarded for comment viewers, creators and repliers', () => {
  const catalog=require('../permissions/catalog');
  for (const perm of ['prd.prototype.comment.view','prd.prototype.comment.create','prd.prototype.comment.reply']) {
    assert.equal(catalog.checkRoutePermission([perm],'GET','/api/prd/comment-members').allowed,true);
  }
  assert.equal(catalog.checkRoutePermission([],'GET','/api/prd/comment-members').allowed,false);
});
test('comment links retain the frontend port when Vite proxies to a different backend port', async () => {
  const { service }=await fixture();let target;
  sandbox.commentService=()=>({...service,create:async input=>{target=input.previewUrl;return {id:'test'};}});
  sandbox.resolvePreviewOrigin=async()=> 'http://pm.test:3765';sandbox.getAppSettingValue=async()=>'';
  const req={body:{documentId:'d1',content:'普通评论'},headers:{origin:'http://pm.test:5173'},customerId:'t1',memberId:'t1',accountKind:'owner'};
  const res=response();await route('post','/api/prd/prototype-comments')(req,res);
  assert.equal(res.statusCode,200);assert.equal(target,'http://pm.test:5173/prototype-preview.html?documentId=d1');
});
test('a comment deep link survives preview authentication recovery', () => {
  const html=sandbox.renderPreviewAuthRecovery({headers:{host:'pm.test'}},'d1',{});
  const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
  let target;
  const context={URLSearchParams,location:{origin:'http://pm.test',pathname:'/prototype-preview.html',search:'?documentId=d1&tab=comment&commentId=c1',replace:v=>{target=v;}},localStorage:{getItem:()=> 'test-token'},fetch:async()=>({ok:true,status:200,json:async()=>({data:{ticket:'one-time-ticket'}})})};
  vm.runInNewContext(script,context);
  return new Promise(resolve=>setTimeout(resolve,10)).then(()=>{
    const url=new URL(target,'http://pm.test');assert.equal(url.searchParams.get('commentId'),'c1');assert.equal(url.searchParams.get('tab'),'comment');assert.equal(url.searchParams.get('ticket'),'one-time-ticket');
  });
});
