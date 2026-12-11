"use strict";

var fs = require("fs");
var path = require("path");
var child_process = require("child_process");

var MAX_READ_BYTES = 1024 * 1024;
var MAX_WRITE_BYTES = 2 * 1024 * 1024;
var MAX_GREP_HITS = 80;
var MAX_GLOB_HITS = 200;

var AI_SCREENSHOT_ALLOW_PREFIX =
  "google-chrome --headless=new --disable-gpu --no-sandbox --hide-scrollbars";

function toolDefs(canEdit) {
  var tools = [
    {
      type: "function",
      function: {
        name: "Read",
        description: "读取工作目录内的文本文件。path 为相对当前 PRD 文档目录的相对路径。",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "相对路径，如 需求文档.md 或 原型示例/foo.html" },
            offset: { type: "integer", description: "可选，从第几行开始（1-based）" },
            limit: { type: "integer", description: "可选，最多读多少行" },
          },
          required: ["path"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "Glob",
        description: "按 glob 模式列出工作目录内文件（如 原型示例/**/*.html）。",
        parameters: {
          type: "object",
          properties: {
            pattern: { type: "string" },
          },
          required: ["pattern"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "Grep",
        description: "在工作目录内搜索文件内容（字面量或简单正则）。",
        parameters: {
          type: "object",
          properties: {
            pattern: { type: "string" },
            path: { type: "string", description: "可选，限定子目录或文件" },
            case_insensitive: { type: "boolean" },
          },
          required: ["pattern"],
        },
      },
    },
  ];
  if (canEdit) {
    tools.push(
      {
        type: "function",
        function: {
          name: "Edit",
          description: "精确替换文件中的一段文本并写回。old_string 必须在文件中唯一匹配。",
          parameters: {
            type: "object",
            properties: {
              path: { type: "string" },
              old_string: { type: "string" },
              new_string: { type: "string" },
            },
            required: ["path", "old_string", "new_string"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "Write",
          description: "创建或覆盖写入整个文件。",
          parameters: {
            type: "object",
            properties: {
              path: { type: "string" },
              content: { type: "string" },
            },
            required: ["path", "content"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "Bash",
          description:
            "仅允许执行白名单无头 Chrome 截图命令。其余命令会被拒绝。",
          parameters: {
            type: "object",
            properties: {
              command: { type: "string" },
            },
            required: ["command"],
          },
        },
      }
    );
  }
  return tools;
}

function createToolRunner(opts) {
  var cwd = path.resolve(opts.cwd);
  var canEdit = !!opts.canEdit;
  var allowRoots = (opts.allowRoots || [cwd]).map(function (r) {
    return path.resolve(r);
  });
  var searchRoots = allowRoots.map(function (r) {
    try { return fs.realpathSync(r); } catch (e) { return r; }
  });

  function isUnderRoot(absPath, roots) {
    var resolved = path.resolve(absPath);
    roots = roots || allowRoots;
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (resolved === root || resolved.indexOf(root + path.sep) === 0) return true;
    }
    return false;
  }

  function resolveInSandbox(rel) {
    var raw = String(rel || "").trim();
    if (!raw) throw new Error("缺少 path");
    if (path.isAbsolute(raw)) {
      if (!isUnderRoot(raw)) throw new Error("禁止访问工作目录外的绝对路径");
      return path.resolve(raw);
    }
    var abs = path.resolve(cwd, raw);
    if (!isUnderRoot(abs)) throw new Error("路径越界: " + raw);
    return abs;
  }

  function toRel(abs) {
    var r = path.relative(cwd, abs);
    return r || ".";
  }

  function globToRegExp(pattern) {
    var p = String(pattern || "").replace(/\\/g, "/");
    var out = "";
    for (var i = 0; i < p.length; i++) {
      var ch = p[i];
      if (ch === "*" && p[i + 1] === "*") {
        out += ".*";
        i++;
        if (p[i + 1] === "/") i++;
      } else if (ch === "*") {
        out += "[^/]*";
      } else if (ch === "?") {
        out += "[^/]";
      } else if ("+|(){}^$[].\\".indexOf(ch) >= 0) {
        out += "\\" + ch;
      } else {
        out += ch;
      }
    }
    return new RegExp("^" + out + "$", "i");
  }

  function* walkFiles(dir, ancestors) {
    ancestors = ancestors || new Set();
    var realDir;
    var entries;
    try {
      realDir = fs.realpathSync(dir);
      if (!isUnderRoot(realDir, searchRoots) || ancestors.has(realDir)) return;
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return;
    }
    ancestors.add(realDir);
    try {
      for (var i = 0; i < entries.length; i++) {
        var ent = entries[i];
        var full = path.join(dir, ent.name);
        if (ent.name === "node_modules" || ent.name === ".git") continue;
        var st = ent;
        if (ent.isSymbolicLink()) {
          try {
            if (!isUnderRoot(fs.realpathSync(full), searchRoots)) continue;
            st = fs.statSync(full);
          } catch (e) {
            continue;
          }
        }
        if (st.isDirectory()) {
          // Keep mount names discoverable while also searching their contents.
          if (ent.isSymbolicLink()) yield full;
          yield* walkFiles(full, ancestors);
        } else if (st.isFile()) {
          yield full;
        }
      }
    } finally {
      // Track only the current branch so separate aliases can both be searched.
      ancestors.delete(realDir);
    }
  }

  function runRead(input) {
    var abs = resolveInSandbox(input.path);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      return "错误: 文件不存在 " + input.path;
    }
    var buf = fs.readFileSync(abs);
    if (buf.length > MAX_READ_BYTES) {
      return "错误: 文件过大（>" + MAX_READ_BYTES + " bytes）";
    }
    var text = buf.toString("utf8");
    var lines = text.split(/\r?\n/);
    var offset = Math.max(1, Number(input.offset) || 1);
    var limit = Number(input.limit);
    if (!limit || limit < 1) limit = lines.length;
    var slice = lines.slice(offset - 1, offset - 1 + limit);
    var numbered = slice.map(function (ln, idx) {
      return String(offset + idx).padStart(6, " ") + "| " + ln;
    });
    return numbered.join("\n") || "(空文件)";
  }

  function runGlob(input) {
    var pattern = String(input.pattern || "").trim();
    if (!pattern) return "错误: 缺少 pattern";
    var re = globToRegExp(pattern.indexOf("/") >= 0 || pattern.indexOf("**") >= 0 ? pattern : "**/" + pattern);
    var hits = [];
    for (var file of walkFiles(cwd)) {
      var rel = toRel(file).replace(/\\/g, "/");
      if (re.test(rel) || re.test("./" + rel)) hits.push(rel);
      if (hits.length >= MAX_GLOB_HITS) break;
    }
    return hits.length ? hits.join("\n") : "(无匹配)";
  }

  function runGrep(input) {
    var pattern = String(input.pattern || "");
    if (!pattern) return "错误: 缺少 pattern";
    var flags = input.case_insensitive ? "i" : "";
    var re;
    try {
      re = new RegExp(pattern, flags);
    } catch (e) {
      return "错误: 无效正则 — " + e.message;
    }
    var rootAbs = input.path ? resolveInSandbox(input.path) : cwd;
    if (fs.existsSync(rootAbs) && !isUnderRoot(fs.realpathSync(rootAbs), searchRoots)) {
      throw new Error("路径越界: " + (input.path || "."));
    }
    var files = fs.existsSync(rootAbs) && fs.statSync(rootAbs).isFile()
      ? [rootAbs] : walkFiles(rootAbs);
    var out = [];
    for (var abs of files) {
      if (out.length >= MAX_GREP_HITS) break;
      var st;
      try {
        st = fs.statSync(abs);
      } catch (e) {
        continue;
      }
      if (!st.isFile() || st.size > MAX_READ_BYTES) continue;
      var text;
      try {
        text = fs.readFileSync(abs, "utf8");
      } catch (e) {
        continue;
      }
      var lines = text.split(/\r?\n/);
      for (var li = 0; li < lines.length && out.length < MAX_GREP_HITS; li++) {
        if (re.test(lines[li])) {
          out.push(toRel(abs).replace(/\\/g, "/") + ":" + (li + 1) + ": " + lines[li]);
        }
      }
    }
    return out.length ? out.join("\n") : "(无匹配)";
  }

  function runEdit(input) {
    if (!canEdit) return "错误: 当前用户无 AI 修改权限";
    var abs = resolveInSandbox(input.path);
    if (!fs.existsSync(abs)) return "错误: 文件不存在";
    var text = fs.readFileSync(abs, "utf8");
    var oldStr = String(input.old_string == null ? "" : input.old_string);
    var newStr = String(input.new_string == null ? "" : input.new_string);
    if (!oldStr) return "错误: old_string 为空";
    var count = text.split(oldStr).length - 1;
    if (count === 0) return "错误: old_string 未匹配到任何内容";
    if (count > 1) return "错误: old_string 匹配到 " + count + " 处，请提供更唯一的上下文";
    var next = text.replace(oldStr, newStr);
    if (Buffer.byteLength(next, "utf8") > MAX_WRITE_BYTES) return "错误: 写入后文件过大";
    fs.writeFileSync(abs, next, "utf8");
    var st = fs.statSync(abs);
    return (
      "已更新 " +
      toRel(abs).replace(/\\/g, "/") +
      "（" +
      st.size +
      " bytes，mtime=" +
      st.mtime.toISOString() +
      "）"
    );
  }

  function runWrite(input) {
    if (!canEdit) return "错误: 当前用户无 AI 修改权限";
    var abs = resolveInSandbox(input.path);
    var content = String(input.content == null ? "" : input.content);
    if (!String(input.path || "").trim()) return "错误: 缺少 path";
    if (!content) return "错误: content 为空，拒绝写入空文件";
    if (Buffer.byteLength(content, "utf8") > MAX_WRITE_BYTES) return "错误: 内容过大";
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
    // 写后复核：避免模型只凭「调用了 Write」误报落盘
    if (!fs.existsSync(abs)) return "错误: 写入后文件不存在 " + toRel(abs).replace(/\\/g, "/");
    var st = fs.statSync(abs);
    if (st.size !== Buffer.byteLength(content, "utf8")) {
      return "错误: 写入后字节数不一致 expect=" + Buffer.byteLength(content, "utf8") + " actual=" + st.size;
    }
    return (
      "已写入 " +
      toRel(abs).replace(/\\/g, "/") +
      "（" +
      st.size +
      " bytes，mtime=" +
      st.mtime.toISOString() +
      "）"
    );
  }

  function runBash(input) {
    if (!canEdit) return "错误: 当前用户无 AI 修改权限";
    var cmd = String(input.command || "").trim();
    if (!cmd) return "错误: 缺少 command";
    var normalized = cmd.replace(/\s+/g, " ");
    if (normalized.indexOf(AI_SCREENSHOT_ALLOW_PREFIX) !== 0) {
      return "错误: Bash 仅放行无头 Chrome 截图白名单命令，其余已拒绝";
    }
    try {
      var r = child_process.spawnSync(cmd, {
        cwd: cwd,
        shell: true,
        encoding: "utf8",
        timeout: 120000,
        env: process.env,
      });
      var out = String(r.stdout || "") + String(r.stderr || "");
      if (r.status !== 0) {
        return "命令退出码 " + r.status + "\n" + (out || "(无输出)");
      }
      return out || "ok";
    } catch (e) {
      return "错误: " + String(e && e.message ? e.message : e);
    }
  }

  function execute(name, rawInput) {
    var input = rawInput && typeof rawInput === "object" ? rawInput : {};
    try {
      if (name === "Read") return runRead(input);
      if (name === "Glob") return runGlob(input);
      if (name === "Grep") return runGrep(input);
      if (name === "Edit") return runEdit(input);
      if (name === "Write") return runWrite(input);
      if (name === "Bash") return runBash(input);
      return "错误: 未知工具 " + name;
    } catch (e) {
      return "错误: " + String(e && e.message ? e.message : e);
    }
  }

  return {
    execute: execute,
    toolDefs: function () {
      return toolDefs(canEdit);
    },
  };
}

module.exports = {
  createToolRunner: createToolRunner,
  toolDefs: toolDefs,
  AI_SCREENSHOT_ALLOW_PREFIX: AI_SCREENSHOT_ALLOW_PREFIX,
};
