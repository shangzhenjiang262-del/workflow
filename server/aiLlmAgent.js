"use strict";

var crypto = require("crypto");
var http = require("http");
var https = require("https");
var { URL } = require("url");
var { HttpsProxyAgent } = require("https-proxy-agent");

function newSessionId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "llm-" + Date.now().toString(36) + "-" + crypto.randomBytes(6).toString("hex");
}

function joinUrl(base, suffix) {
  var b = String(base || "").replace(/\/+$/, "");
  if (/\/v1$/i.test(b)) return b + suffix;
  return b + "/v1" + suffix;
}

function parseNoProxyList() {
  var raw = String(process.env.NO_PROXY || process.env.no_proxy || "").trim();
  if (!raw) return [];
  return raw.split(/[\s,]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
}

function hostMatchesNoProxy(hostname, patterns) {
  var host = String(hostname || "").toLowerCase();
  if (!host) return false;
  for (var i = 0; i < patterns.length; i++) {
    var p = patterns[i];
    if (!p || p === "*") return true;
    if (p.startsWith(".")) {
      if (host.endsWith(p) || host === p.slice(1)) return true;
      continue;
    }
    if (host === p || host.endsWith("." + p)) return true;
  }
  return false;
}

function resolveProxyUrl(targetUrlStr) {
  var u;
  try {
    u = new URL(targetUrlStr);
  } catch (e) {
    return "";
  }
  if (hostMatchesNoProxy(u.hostname, parseNoProxyList())) return "";
  if (u.protocol === "https:") {
    return String(process.env.HTTPS_PROXY || process.env.https_proxy || process.env.ALL_PROXY || process.env.all_proxy || process.env.HTTP_PROXY || process.env.http_proxy || "").trim();
  }
  return String(process.env.HTTP_PROXY || process.env.http_proxy || process.env.ALL_PROXY || process.env.all_proxy || "").trim();
}

/** 南京网关已知支持图片输入的模型（可按环境扩展） */
var AI_LLM_VISION_MODELS = [
  "xiaoxi/glm-4.6v-flash",
  "xiaoxi/PaddleOCR-VL",
];

function defaultVisionModel() {
  return String(process.env.AI_LLM_VISION_MODEL || "xiaoxi/glm-4.6v-flash").trim() || "xiaoxi/glm-4.6v-flash";
}

function defaultAgentModel() {
  return String(process.env.AI_LLM_DEFAULT_MODEL || "xiaoxi/GLM-5.2").trim() || "xiaoxi/GLM-5.2";
}

function modelSupportsVision(model) {
  var raw = String(model || "").trim();
  if (!raw) return false;
  var m = raw.toLowerCase();
  for (var i = 0; i < AI_LLM_VISION_MODELS.length; i++) {
    if (m === String(AI_LLM_VISION_MODELS[i]).toLowerCase()) return true;
  }
  // 名称启发式：含 vl / vision / ocr / 4.6v 等
  if (/(^|[\/_.-])(vl|vision|ocr)([\/_.-]|$)/i.test(raw)) return true;
  if (/glm-4\.6v|4\.6v-flash|gpt-4o|claude-(3|4)|gemini|qwen.*vl|internvl|llava/i.test(raw)) return true;
  return false;
}

/** 仅适合识图、不宜跑 tools Agent 的模型（vLLM OCR/小视觉窗等） */
function isVisionOnlyModel(model) {
  var raw = String(model || "").trim();
  if (!raw) return false;
  var m = raw.toLowerCase();
  for (var i = 0; i < AI_LLM_VISION_MODELS.length; i++) {
    if (m === String(AI_LLM_VISION_MODELS[i]).toLowerCase()) return true;
  }
  if (/paddleocr|ocr-vl|glm-4\.6v|4\.6v-flash/i.test(raw)) return true;
  if (/(^|[\/_.-])ocr([\/_.-]|$)/i.test(raw)) return true;
  return false;
}

/**
 * Agent 环必须用支持 tools 的对话模型；视觉/OCR 模型只用于识图阶段。
 * @returns {{ model: string, switched: boolean, from: string }}
 */
function resolveAgentModel(model) {
  var cur = String(model || "").trim() || defaultAgentModel();
  if (!isVisionOnlyModel(cur)) {
    return { model: cur, switched: false, from: cur };
  }
  var next = defaultAgentModel();
  if (isVisionOnlyModel(next)) next = "deepseek-v3.2";
  return { model: next, switched: next !== cur, from: cur };
}

function isImageInputUnsupportedError(msg) {
  return /No endpoints found that support image input|does not support image|image input|multimodal|vision/i.test(
    String(msg || "")
  );
}

function isContextWindowError(msg) {
  return /ContextWindowExceeded|maximum context length|context.?window|too many tokens|prompt is too long|max_tokens/i.test(
    String(msg || "")
  );
}

function isToolChoiceUnsupportedError(msg) {
  return /enable-auto-tool-choice|tool-call-parser|tool_choice|does not support tools|tools? (are )?not supported/i.test(
    String(msg || "")
  );
}

function visionDescribeModels() {
  var primary = defaultVisionModel();
  var list = [primary];
  for (var i = 0; i < AI_LLM_VISION_MODELS.length; i++) {
    if (list.indexOf(AI_LLM_VISION_MODELS[i]) < 0) list.push(AI_LLM_VISION_MODELS[i]);
  }
  return list;
}

function friendlyUpstreamError(msg, statusCode) {
  var m = String(msg || "");
  if (
    /Invalid proxy server token|token_not_found_in_db|LiteLLM_VerificationTokenTable|Authentication Error/i.test(m)
  ) {
    return (
      "LiteLLM Token 无效或已失效（HTTP " +
      (statusCode || 401) +
      "）。请到 LiteLLM 控制台重新生成虚拟 Key，并在工作台「AI API 设置」中更新保存后再试。"
    );
  }
  if (/Incorrect API key|invalid api key|Unauthorized/i.test(m)) {
    return "API Token 鉴权失败。请检查「AI API 设置」中的 Token 是否正确、完整。";
  }
  if (isImageInputUnsupportedError(m)) {
    return (
      "当前模型不支持图片输入。系统会先用视觉模型识图再交给对话模型；若仍失败，请去掉图片或改用 Claude Code 引擎。"
    );
  }
  if (isContextWindowError(m)) {
    return (
      "上下文超长（部分视觉模型上限仅约 2K tokens）。已尽量缩短识图提示；请减少截图数量/尺寸，或改用 Claude Code 引擎处理带图需求。"
    );
  }
  if (isToolChoiceUnsupportedError(m)) {
    return (
      "当前模型不支持工具调用（tool_choice）。请改选对话模型（如 deepseek-v3.2、xiaoxi/GLM-5.2），视觉/OCR 模型仅用于识图。"
    );
  }
  return m;
}

function formatNetworkError(err) {
  if (!err) return "未知网络错误";
  var parts = [];
  var msg = String(err.message || "").trim();
  if (/LiteLLM Token 无效|API Token 鉴权失败/.test(msg)) return msg;
  var code = err.code ? String(err.code) : "";
  if (err.name === "AggregateError" || code === "ETIMEDOUT" || code === "ENETUNREACH" || code === "ECONNREFUSED") {
    parts.push("无法连接上游 API");
    if (code) parts.push(code);
    var causes = Array.isArray(err.errors)
      ? err.errors.map(function (e) { return (e && e.code ? e.code : "") + (e && e.message ? (": " + e.message) : ""); }).filter(Boolean)
      : [];
    if (causes.length) parts.push(causes.slice(0, 3).join("；"));
    var proxy = String(process.env.HTTPS_PROXY || process.env.https_proxy || "").trim();
    if (!proxy) parts.push("若服务器需代理访问外网，请配置 HTTPS_PROXY");
    else parts.push("已尝试经代理访问，请检查代理或上游地址");
    return parts.join(" — ");
  }
  if (msg) return msg;
  if (code) return code;
  return String(err);
}

function httpJson(method, urlStr, headers, body, timeoutMs) {
  return new Promise(function (resolve, reject) {
    var u;
    try {
      u = new URL(urlStr);
    } catch (e) {
      reject(new Error("无效的 Base URL"));
      return;
    }
    var lib = u.protocol === "http:" ? http : https;
    var payload = body == null ? null : Buffer.from(JSON.stringify(body), "utf8");
    var opts = {
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port || (u.protocol === "http:" ? 80 : 443),
      path: u.pathname + (u.search || ""),
      method: method,
      headers: Object.assign(
        {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        headers || {},
        payload ? { "Content-Length": payload.length } : {}
      ),
      timeout: timeoutMs || 120000,
    };
    var proxyUrl = resolveProxyUrl(urlStr);
    // 公司代理常做 HTTPS 解密（自签/私有 CA）。默认：有代理时放宽校验；可用 AI_LLM_TLS_INSECURE=0 强制校验。
    var tlsInsecureEnv = String(process.env.AI_LLM_TLS_INSECURE || "").trim();
    var tlsInsecure =
      tlsInsecureEnv === "1" ||
      String(process.env.NODE_TLS_REJECT_UNAUTHORIZED || "").trim() === "0" ||
      (tlsInsecureEnv !== "0" && !!proxyUrl);
    if (tlsInsecure && u.protocol === "https:") {
      opts.rejectUnauthorized = false;
    }
    if (proxyUrl && u.protocol === "https:") {
      try {
        opts.agent = new HttpsProxyAgent(proxyUrl, {
          rejectUnauthorized: !tlsInsecure,
        });
      } catch (eAgent) {
        reject(new Error("代理配置无效: " + String(eAgent && eAgent.message ? eAgent.message : eAgent)));
        return;
      }
    }
    var req = lib.request(opts, function (res) {
      var chunks = [];
      res.on("data", function (c) {
        chunks.push(c);
      });
      res.on("end", function () {
        var raw = Buffer.concat(chunks).toString("utf8");
        var data = null;
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch (e) {
          reject(new Error("上游返回非 JSON（HTTP " + res.statusCode + "）: " + raw.slice(0, 240)));
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          var msg =
            (data && data.error && (data.error.message || data.error)) ||
            data.message ||
            raw.slice(0, 240) ||
            ("HTTP " + res.statusCode);
          reject(new Error(friendlyUpstreamError(String(msg), res.statusCode)));
          return;
        }
        resolve(data);
      });
    });
    req.on("timeout", function () {
      req.destroy();
      reject(new Error("上游请求超时"));
    });
    req.on("error", function (err) {
      reject(new Error(formatNetworkError(err)));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

function buildUserContent(message, images) {
  var text = String(message || "");
  var imgs = Array.isArray(images) ? images : [];
  if (!imgs.length) return text || "(空消息)";
  var parts = [];
  if (text) parts.push({ type: "text", text: text });
  for (var i = 0; i < imgs.length; i++) {
    var im = imgs[i] || {};
    var mt = String(im.media_type || "image/png");
    var data = String(im.data || "");
    if (!data) continue;
    parts.push({
      type: "image_url",
      image_url: { url: "data:" + mt + ";base64," + data },
    });
  }
  if (!parts.length) return text || "(空消息)";
  return parts;
}

function normalizeHistory(history) {
  var out = [];
  if (!Array.isArray(history)) return out;
  for (var i = 0; i < history.length && out.length < 24; i++) {
    var m = history[i] || {};
    var role = m.role === "assistant" ? "assistant" : m.role === "user" ? "user" : "";
    if (!role) continue;
    var text = typeof m.text === "string" ? m.text : typeof m.content === "string" ? m.content : "";
    if (!text.trim()) continue;
    out.push({ role: role, content: text });
  }
  return out;
}

function parseToolArgs(raw) {
  if (raw && typeof raw === "object") return { ok: true, args: raw };
  var s = String(raw || "").trim();
  if (!s) {
    return { ok: false, args: {}, error: "工具参数为空（arguments 未下发）" };
  }
  try {
    return { ok: true, args: JSON.parse(s) };
  } catch (e) {
    // 大文件 Write 的 JSON 被上游截断时最常见：静默 {} 会导致「缺少 path」且模型仍可能谎称已写入
    return {
      ok: false,
      args: {},
      error:
        "工具参数 JSON 解析失败（常见于 Write 大文件时 arguments 被截断）: " +
        String(e && e.message ? e.message : e) +
        "；原始长度=" +
        s.length,
    };
  }
}

function extractAssistantText(msg) {
  if (!msg) return "";
  if (typeof msg.content === "string") return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content
      .map(function (p) {
        if (!p) return "";
        if (typeof p === "string") return p;
        if (p.type === "text" && p.text) return String(p.text);
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

/**
 * 用短上下文视觉模型逐张识图（避免把巨型 system/tools 塞进 2K 窗口）。
 * @returns {Promise<string>}
 */
async function describeImagesForAgent(opts) {
  var apiKey = opts.apiKey;
  var baseUrl = opts.baseUrl;
  var images = (opts.images || []).filter(function (im) {
    return im && String(im.data || "").trim();
  });
  var focus = String(opts.message || "").replace(/\s+/g, " ").trim().slice(0, 280);
  var send = opts.send || function () {};
  var isEnded = opts.isEnded || function () { return false; };
  if (!images.length) return "";

  var url = joinUrl(baseUrl, "/chat/completions");
  var models = visionDescribeModels();
  var partsOut = [];

  for (var i = 0; i < images.length; i++) {
    if (isEnded()) return partsOut.join("\n\n");
    send({
      type: "status",
      msg: "正在识图 " + (i + 1) + "/" + images.length + "…",
    });
    var prompt =
      "简要描述这张产品/界面截图：布局、关键文案、控件、状态。" +
      (focus ? " 用户关注：" + focus : "") +
      " 只输出描述。";
    var userContent = buildUserContent(prompt, [images[i]]);
    var lastErr = null;
    var described = "";

    for (var mi = 0; mi < models.length; mi++) {
      var vModel = models[mi];
      try {
        var data = await httpJson(
          "POST",
          url,
          { Authorization: "Bearer " + apiKey },
          {
            model: vModel,
            messages: [
              {
                role: "system",
                content: "截图识读助手。中文，简洁，只描述可见信息。",
              },
              { role: "user", content: userContent },
            ],
            stream: false,
            temperature: 0.1,
            max_tokens: 512,
          },
          Number(process.env.AI_LLM_VISION_TIMEOUT_MS) || 120000
        );
        var choice = data && data.choices && data.choices[0];
        described = extractAssistantText(choice && choice.message).trim();
        if (described) {
          partsOut.push("【截图" + (i + 1) + " · " + vModel + "】\n" + described);
          lastErr = null;
          break;
        }
        lastErr = new Error("视觉模型未返回描述");
      } catch (eVis) {
        lastErr = eVis;
        var em = String(eVis && eVis.message ? eVis.message : eVis);
        // 上下文超长或当前视觉模型不可用时试下一个
        if (isContextWindowError(em) || isImageInputUnsupportedError(em) || /NotFound|404/i.test(em)) {
          continue;
        }
        // 其它错误也试下一个视觉模型
        continue;
      }
    }
    if (!described && lastErr) {
      throw lastErr;
    }
    if (!described) {
      partsOut.push("【截图" + (i + 1) + "】（识图失败，无描述）");
    }
  }

  return partsOut.join("\n\n");
}

/**
 * @param {object} opts
 * @param {function} opts.send - SSE send({type,...})
 * @param {function} opts.isEnded - () => boolean
 */
async function runLlmAgent(opts) {
  var apiKey = String(opts.apiKey || "").trim();
  var baseUrl = String(opts.baseUrl || "https://njlitellm.xiaoxitech.com").trim();
  var model = String(opts.model || "xiaoxi/GLM-5.2").trim();
  var systemText = String(opts.systemText || "");
  var message = String(opts.message || "");
  var images = opts.images || [];
  var toolRunner = opts.toolRunner;
  var send = opts.send;
  var isEnded = opts.isEnded || function () { return false; };
  // 业务上不再卡 12 轮；仅保留安全熔断防死循环。可用 AI_LLM_MAX_TOOL_ROUNDS 下调（0=用默认熔断）。
  var TOOL_ROUND_SAFETY_MAX = 200;
  var envRounds = process.env.AI_LLM_MAX_TOOL_ROUNDS;
  var maxRounds;
  if (opts.maxRounds != null && opts.maxRounds !== "" && !Number.isNaN(Number(opts.maxRounds))) {
    maxRounds = Number(opts.maxRounds);
  } else if (envRounds != null && String(envRounds).trim() !== "") {
    maxRounds = Number(envRounds);
  } else {
    maxRounds = TOOL_ROUND_SAFETY_MAX;
  }
  if (!maxRounds || maxRounds < 1) maxRounds = TOOL_ROUND_SAFETY_MAX;
  if (maxRounds > TOOL_ROUND_SAFETY_MAX) maxRounds = TOOL_ROUND_SAFETY_MAX;

  if (!apiKey) throw new Error("请先在 AI 设置中配置 Token");
  if (!toolRunner) throw new Error("缺少工具运行时");

  var sessionId = String(opts.sessionId || "").trim() || newSessionId();
  send({ type: "session", sessionId: sessionId });

  var hasImages = Array.isArray(images) && images.some(function (im) {
    return im && String(im.data || "").trim();
  });

  // Agent 禁止用 OCR/小视觉模型（不支持 tool_choice=auto）
  var agentResolved = resolveAgentModel(model);
  var agentModel = agentResolved.model;
  if (agentResolved.switched) {
    send({
      type: "status",
      msg:
        "「" +
        agentResolved.from +
        "」仅用于识图、不支持工具调用，已改用对话模型「" +
        agentModel +
        "」处理本轮。",
    });
  }

  // 两阶段：短上下文视觉模型识图 → 对话模型跑 Agent
  var agentUserText = message;
  if (hasImages) {
    send({
      type: "status",
      msg: "检测到截图：先用视觉模型识图，再用「" + agentModel + "」处理需求…",
    });
    var imageDesc = await describeImagesForAgent({
      apiKey: apiKey,
      baseUrl: baseUrl,
      images: images,
      message: message,
      send: send,
      isEnded: isEnded,
    });
    if (isEnded()) return { sessionId: sessionId, aborted: true };
    agentUserText =
      (message ? message + "\n\n" : "") +
      "—— 以下为截图识读结果（非原图）——\n" +
      (imageDesc || "（无描述）");
    send({ type: "status", msg: "识图完成，正在由「" + agentModel + "」继续处理…" });
  }

  var messages = [{ role: "system", content: systemText }];
  var hist = normalizeHistory(opts.history);
  for (var hi = 0; hi < hist.length; hi++) messages.push(hist[hi]);
  // Agent 环只传文字，不再塞 image_url
  messages.push({ role: "user", content: agentUserText || "(空消息)" });

  var tools = toolRunner.toolDefs();
  var url = joinUrl(baseUrl, "/chat/completions");
  var wroteText = false;
  var toolFallbackUsed = false;

  for (var round = 0; round < maxRounds; round++) {
    if (isEnded()) return { sessionId: sessionId, aborted: true };

    var body = {
      model: agentModel,
      messages: messages,
      tools: tools,
      tool_choice: "auto",
      stream: false,
      temperature: 0.2,
    };

    var data;
    try {
      data = await httpJson(
        "POST",
        url,
        { Authorization: "Bearer " + apiKey },
        body,
        Number(process.env.AI_LLM_TIMEOUT_MS) || 180000
      );
    } catch (eAgentHttp) {
      var emAgent = String(eAgentHttp && eAgentHttp.message ? eAgentHttp.message : eAgentHttp);
      var fb = defaultAgentModel();
      if (isVisionOnlyModel(fb)) fb = "deepseek-v3.2";
      if (!toolFallbackUsed && isToolChoiceUnsupportedError(emAgent) && agentModel !== fb) {
        toolFallbackUsed = true;
        send({
          type: "status",
          msg: "当前模型不支持工具调用，正在改用「" + fb + "」重试…",
        });
        agentModel = fb;
        round -= 1;
        continue;
      }
      throw eAgentHttp;
    }

    var choice = data && data.choices && data.choices[0];
    var msg = choice && choice.message;
    if (!msg) throw new Error("上游未返回 message");

    var content = msg.content == null ? "" : String(msg.content);
    var toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];

    if (content) {
      wroteText = true;
      send({ type: "text", delta: content });
    }

    if (!toolCalls.length) {
      if (!wroteText && !content) {
        throw new Error("当前模型未返回文本或工具调用。请确认模型支持 tools，或改用 Claude Code 引擎。");
      }
      send({ type: "done", subtype: "stop" });
      return { sessionId: sessionId, ok: true };
    }

    messages.push({
      role: "assistant",
      content: content || null,
      tool_calls: toolCalls,
    });

    for (var ti = 0; ti < toolCalls.length; ti++) {
      if (isEnded()) return { sessionId: sessionId, aborted: true };
      var tc = toolCalls[ti] || {};
      var fn = tc.function || {};
      var name = String(fn.name || tc.name || "").trim();
      var parsed = parseToolArgs(fn.arguments != null ? fn.arguments : tc.arguments);
      var args = parsed.args || {};
      var filePath = args.path || args.file_path || "";
      // SSE 只带路径摘要，避免把整份 HTML content 打进前端事件（体积大且用户误以为已成功）
      var toolInputPreview = { path: filePath || undefined };
      if (name === "Write" && args.content != null) {
        toolInputPreview.contentBytes = Buffer.byteLength(String(args.content), "utf8");
      }
      if (name === "Edit") {
        toolInputPreview.oldLen = String(args.old_string || "").length;
        toolInputPreview.newLen = String(args.new_string || "").length;
      }
      var result;
      if (!parsed.ok) {
        result = "错误: " + parsed.error;
      } else {
        result = toolRunner.execute(name, args);
      }
      var resultStr = String(result == null ? "" : result);
      var toolFailed = /^错误:/.test(resultStr);
      try {
        console.warn(
          "[ai-llm-tool]",
          name,
          filePath || "-",
          toolFailed ? "FAIL" : "OK",
          resultStr.slice(0, 180)
        );
      } catch (eLog) {}
      send({
        type: "tool",
        name: name,
        input: Object.assign({}, toolInputPreview, filePath ? { file_path: filePath } : {}),
        ok: !toolFailed,
        result: resultStr.slice(0, 500),
      });
      messages.push({
        role: "tool",
        tool_call_id: String(tc.id || "call_" + ti),
        content: resultStr.slice(0, 120000),
      });
    }
  }

  send({
    type: "error",
    msg:
      "工具调用已达安全熔断（" +
      maxRounds +
      " 轮），已停止以防死循环。可继续追问让模型接着改，或拆成更小任务。",
  });
  send({ type: "done", subtype: "max_rounds" });
  return { sessionId: sessionId, ok: false, maxRounds: true };
}

module.exports = {
  runLlmAgent: runLlmAgent,
  newSessionId: newSessionId,
  joinUrl: joinUrl,
  httpJson: httpJson,
  formatNetworkError: formatNetworkError,
  modelSupportsVision: modelSupportsVision,
  isVisionOnlyModel: isVisionOnlyModel,
  resolveAgentModel: resolveAgentModel,
  defaultVisionModel: defaultVisionModel,
  defaultAgentModel: defaultAgentModel,
  describeImagesForAgent: describeImagesForAgent,
  AI_LLM_VISION_MODELS: AI_LLM_VISION_MODELS,
};
