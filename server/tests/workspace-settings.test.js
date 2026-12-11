"use strict";
const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const initSqlJs=require('sql.js');
const serverPath=path.resolve(__dirname,'../server.js');
async function setup(){
 const SQL=await initSqlJs(),raw=new SQL.Database();
 raw.run(`CREATE TABLE app_settings(k TEXT,v TEXT,customer_id TEXT,PRIMARY KEY(k,customer_id));
 CREATE TABLE documents(id TEXT,short_id INTEGER,status TEXT,pool_item_ids TEXT,customer_id TEXT);
 CREATE TABLE iterations(id TEXT,status TEXT,customer_id TEXT);
 CREATE TABLE product_lines(id TEXT,customer_id TEXT);
 CREATE TABLE requirement_pool(id TEXT,status TEXT,customer_id TEXT);
 CREATE TABLE customers(id TEXT,parent_customer_id TEXT,account_kind TEXT,status TEXT,plan_tier TEXT,account TEXT,name TEXT,permissions_json TEXT);
 INSERT INTO customers VALUES('owner','','owner','active','pro','main','主账号','{}'),('member','owner','sub','active','free','sub','团队成员','{}');
 INSERT INTO app_settings VALUES('sso_push_project','test-project','owner'),('sso_push_secret','test-signing-secret','owner'),
 ('wechat_agent_id','123','owner'),('preview_origin','http://pm.test:5173','owner'),('notify_merge_window_min','5','owner'),
 ('current_iteration_id','old-iteration','owner'),('sso_push_secret','other-tenant-secret','other');`);
 const db={async execute(sql,args=[]){const stmt=raw.prepare(sql);stmt.bind(args);const rows=[];while(stmt.step())rows.push(stmt.getAsObject());stmt.free();return [rows];}};
 const ctx={require:createRequire(serverPath),__dirname:path.dirname(serverPath),process,console,Buffer,URL,URLSearchParams,setTimeout,clearTimeout,setInterval:()=>({unref(){}}),clearInterval};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(serverPath,'utf8').split('(async function main() {')[0],ctx);
 ctx.pool=db;
 // Only filesystem projection is replaced; workspace and settings SQL execute against a real database.
 ctx.getCustomerShortId=async()=> '1';ctx.readWorkspace=async()=>({productLines:[],iterations:[],documents:[]});ctx.syncPrdDocuments=()=>{};
 return {ctx,db};
}
test('saving a workspace preserves SSO push credentials and other tenant settings',async()=>{
 const {ctx,db}=await setup();
 await ctx.writeWorkspace({productLines:[],iterations:[],documents:[],settings:{current_iteration_id:'new-iteration'}},'owner');
 const [rows]=await db.execute('SELECT k,v FROM app_settings WHERE customer_id=?',['owner']);
 const settings=Object.fromEntries(rows.map(r=>[r.k,r.v]));
 assert.equal(settings.sso_push_project,'test-project');assert.equal(settings.sso_push_secret,'test-signing-secret');
 assert.equal(settings.wechat_agent_id,'123');assert.equal(settings.preview_origin,'http://pm.test:5173');
 assert.equal(settings.notify_merge_window_min,'5');assert.equal(settings.current_iteration_id,'new-iteration');
 const [others]=await db.execute('SELECT v FROM app_settings WHERE customer_id=? AND k=?',['other','sso_push_secret']);assert.equal(others[0].v,'other-tenant-secret');
 await ctx.writeWorkspace({settings:{current_iteration_id:null}},'owner');
 const [cleared]=await db.execute('SELECT v FROM app_settings WHERE customer_id=? AND k=?',['owner','current_iteration_id']);assert.equal(cleared.length,0);
 assert.equal(await ctx.getAppSettingValue('sso_push_secret','owner'),'test-signing-secret');
});
test('team members resolve the owner tenant and use the same SSO push configuration',async()=>{
 const {ctx}=await setup();
 const owner=await ctx.resolveTenantContext('owner',{}),member=await ctx.resolveTenantContext('member',{});
 assert.equal(owner.tenantId,'owner');assert.equal(member.tenantId,'owner');assert.equal(member.customerId,'owner');assert.equal(member.memberId,'member');
 let requested;
 ctx.ssoOpenapiMsgSend=async(project,secret,payload)=>{requested={project,secret,payload};return {code:1};};
 const result=await ctx.sendPersonalWechatMessage(member.customerId,['wx-recipient'],{title:'提醒',description:'测试',url:'http://pm.test'});
 assert.equal(result.sent,true);assert.equal(result.channel,'sso');assert.equal(requested.project,'test-project');
 assert.equal(requested.secret,'test-signing-secret');assert.equal(requested.payload.touser,'wx-recipient');
});
