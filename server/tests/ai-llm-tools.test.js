"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createToolRunner } = require("../aiLlmTools");

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pm-kb-search-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, "document");
  const kb = path.join(root, "reference", "GloryCloud 参考库");
  fs.mkdirSync(path.join(cwd, "知识库"), { recursive: true });
  fs.mkdirSync(path.join(kb, "code"), { recursive: true });
  fs.writeFileSync(path.join(kb, "参考基线.md"), "# 参考基线\n");
  fs.writeFileSync(path.join(kb, "code", "social.js"), "const channel = 'linkedin';\n");
  fs.symlinkSync(kb, path.join(cwd, "知识库", "GloryCloud 参考库"), "dir");
  const runner = createToolRunner({ cwd, canEdit: false, allowRoots: [cwd, kb] });
  return { root, cwd, kb, runner };
}

test("Glob discovers code through mounted knowledge-base directories", t => {
  const { runner } = fixture(t);
  assert.equal(runner.execute("Glob", { pattern: "知识库/**/*.js" }),
    "知识库/GloryCloud 参考库/code/social.js");
  assert.equal(runner.execute("Glob", { pattern: "知识库/*" }), "知识库/GloryCloud 参考库");
});

test("Grep finds the same reference from the document, knowledge root and specific library", t => {
  const { runner } = fixture(t);
  const expected = "知识库/GloryCloud 参考库/code/social.js:1: const channel = 'linkedin';";
  for (const searchPath of [undefined, "知识库", "知识库/GloryCloud 参考库"]) {
    assert.equal(runner.execute("Grep", { pattern: "linkedin", path: searchPath }), expected);
  }
});

test("Glob matches a file after more than 200 unrelated files", t => {
  const { cwd, runner } = fixture(t);
  for (let i = 0; i < 220; i++) {
    fs.writeFileSync(path.join(cwd, "a" + String(i).padStart(3, "0") + ".txt"), "unrelated\n");
  }
  fs.writeFileSync(path.join(cwd, "z-target.js"), "target\n");
  assert.equal(runner.execute("Glob", { pattern: "z-target.js" }), "z-target.js");
});

test("Grep matches content after more than 200 unrelated files", t => {
  const { cwd, runner } = fixture(t);
  for (let i = 0; i < 220; i++) {
    fs.writeFileSync(path.join(cwd, "a" + String(i).padStart(3, "0") + ".txt"), "unrelated\n");
  }
  fs.writeFileSync(path.join(cwd, "z-target.txt"), "unique_search_target\n");
  assert.equal(runner.execute("Grep", { pattern: "unique_search_target" }),
    "z-target.txt:1: unique_search_target");
});

test("search follows file links but skips broken links and directory cycles", t => {
  const { cwd, kb, runner } = fixture(t);
  fs.symlinkSync(kb, path.join(kb, "code", "loop"), "dir");
  fs.symlinkSync(path.join(kb, "missing"), path.join(kb, "code", "broken"));
  fs.symlinkSync(path.join(kb, "code", "social.js"), path.join(cwd, "social-alias.js"), "file");
  assert.deepEqual(runner.execute("Glob", { pattern: "**/*.js" }).split("\n").sort(), [
    "social-alias.js", "知识库/GloryCloud 参考库/code/social.js",
  ]);
  assert.equal(runner.execute("Grep", { pattern: "linkedin" }).split("\n").length, 2);
});

test("both mount aliases remain searchable when they point to the same library", t => {
  const { cwd, kb, runner } = fixture(t);
  fs.symlinkSync(kb, path.join(cwd, "知识库", "公共参考库"), "dir");
  assert.equal(runner.execute("Glob", { pattern: "知识库/公共参考库/**/*.js" }),
    "知识库/公共参考库/code/social.js");
});

test("search skips links outside the allowed roots, including links inside a reference library", t => {
  const { root, cwd, kb, runner } = fixture(t);
  const outside = path.join(root, "other-tenant");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "secret.txt"), "outside_search_secret\n");
  fs.symlinkSync(outside, path.join(cwd, "outside-dir"), "dir");
  fs.symlinkSync(path.join(outside, "secret.txt"), path.join(kb, "outside-file.txt"), "file");
  assert.equal(runner.execute("Glob", { pattern: "**/secret.txt" }), "(无匹配)");
  assert.equal(runner.execute("Glob", { pattern: "**/outside-file.txt" }), "(无匹配)");
  assert.equal(runner.execute("Grep", { pattern: "outside_search_secret" }), "(无匹配)");
  assert.match(runner.execute("Grep", { pattern: "outside_search_secret", path: "outside-dir" }), /^错误:/);
  assert.match(runner.execute("Grep", {
    pattern: "outside_search_secret", path: "知识库/GloryCloud 参考库/outside-file.txt",
  }), /^错误:/);
});

test("search still ignores dependency and git directories inside mounted libraries", t => {
  const { kb, runner } = fixture(t);
  for (const folder of ["node_modules", ".git"]) {
    fs.mkdirSync(path.join(kb, folder));
    fs.writeFileSync(path.join(kb, folder, "ignored.js"), "ignored_search_target\n");
  }
  assert.equal(runner.execute("Glob", { pattern: "**/ignored.js" }), "(无匹配)");
  assert.equal(runner.execute("Grep", { pattern: "ignored_search_target" }), "(无匹配)");
});

test("Glob and Grep cap matched results while scanning beyond unrelated files", t => {
  const { cwd, runner } = fixture(t);
  for (let i = 0; i < 220; i++) {
    fs.writeFileSync(path.join(cwd, "a" + String(i).padStart(3, "0") + ".txt"), "unrelated\n");
    fs.writeFileSync(path.join(cwd, "z" + String(i).padStart(3, "0") + ".js"), "capped_search_target\n");
  }
  const glob = runner.execute("Glob", { pattern: "z*.js" }).split("\n");
  assert.equal(glob.length, 200);
  assert.equal(glob[0], "z000.js");
  assert.equal(glob[199], "z199.js");
  const grep = runner.execute("Grep", { pattern: "capped_search_target" }).split("\n");
  assert.equal(grep.length, 80);
  assert.equal(grep[0], "z000.js:1: capped_search_target");
  assert.equal(grep[79], "z079.js:1: capped_search_target");
});

test("the chat route keeps selected temporary attachments searchable without exposing sibling uploads", async t => {
  const { root, cwd } = fixture(t);
  const upload = path.join(root, "uploads");
  fs.mkdirSync(upload);
  fs.writeFileSync(path.join(upload, "attached.txt"), "attachment_search_target\n");
  fs.writeFileSync(path.join(upload, "unselected.txt"), "unselected_upload\n");
  const vm = require("node:vm");
  const { createRequire } = require("node:module");
  const serverPath = path.resolve(__dirname, "../server.js");
  const context = {
    require: createRequire(serverPath), __dirname: path.dirname(serverPath),
    process, console, Buffer, URL, URLSearchParams, setTimeout, clearTimeout,
    setInterval: () => ({ unref() {} }), clearInterval,
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(serverPath, "utf8").split("(async function main() {")[0], context);
  context.planAllows = () => true;
  context.hasMemberPermission = () => false;
  context.loadCustomerAiLlmSettings = async () => ({ configured: true, enc: "test", model: "test" });
  context.aiLlmCrypto = { decryptSecret: () => "test-token" };
  context.getDocumentPrototypePaths = async () => ({
    folder: cwd, prototypeFolder: path.join(cwd, "原型示例"), customerId: "tenant", productLineIds: [],
  });
  context.readAiTmpUpload = id => id === "selected" ? {
    filename: "attached.txt", absPath: path.join(upload, "attached.txt"),
  } : null;
  let results;
  context.aiLlmAgent = { async runLlmAgent({ toolRunner }) {
    results = {
      glob: toolRunner.execute("Glob", { pattern: "__本次附件__/*.txt" }),
      grep: toolRunner.execute("Grep", { pattern: "attachment_search_target", path: "__本次附件__" }),
      unselected: toolRunner.execute("Grep", { pattern: "unselected_upload", path: path.join(upload, "unselected.txt") }),
    };
  } };
  const route = context.app._router.stack.find(layer => layer.route && layer.route.path === "/api/ai/chat")
    .route.stack.at(-1).handle;
  const req = {
    body: { documentId: "test", message: "search attachment", engine: "llm_api", attachments: ["selected"] },
    memberId: "member", customerId: "tenant", on() {},
  };
  const res = {
    on() {}, setHeader() {}, flushHeaders() {}, write() {}, end() {},
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; },
  };
  await route(req, res);
  assert.ok(results, JSON.stringify(res.body));
  assert.equal(results.glob, "__本次附件__/attached.txt");
  assert.equal(results.grep, "__本次附件__/attached.txt:1: attachment_search_target");
  assert.match(results.unselected, /^错误:/);
});
