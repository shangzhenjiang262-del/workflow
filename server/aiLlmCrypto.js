"use strict";

var crypto = require("crypto");

function getSecret() {
  var raw = String(process.env.AI_LLM_KEY_SECRET || process.env.JWT_SECRET || "CHANGE_ME_JWT_SECRET").trim();
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

/** @returns {string} enc payload "v1:iv:tag:cipher" all hex except version */
function encryptSecret(plain) {
  var text = String(plain || "");
  if (!text) return "";
  var iv = crypto.randomBytes(12);
  var cipher = crypto.createCipheriv("aes-256-gcm", getSecret(), iv);
  var enc = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  var tag = cipher.getAuthTag();
  return "v1:" + iv.toString("hex") + ":" + tag.toString("hex") + ":" + enc.toString("hex");
}

function decryptSecret(payload) {
  var s = String(payload || "").trim();
  if (!s) return "";
  var parts = s.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") throw new Error("无效的密钥密文格式");
  var iv = Buffer.from(parts[1], "hex");
  var tag = Buffer.from(parts[2], "hex");
  var data = Buffer.from(parts[3], "hex");
  var decipher = crypto.createDecipheriv("aes-256-gcm", getSecret(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

function keyPrefix(rawKey) {
  var k = String(rawKey || "").trim();
  if (!k) return "";
  if (k.length <= 10) return k.slice(0, 4) + "…";
  return k.slice(0, 8) + "…";
}

module.exports = {
  encryptSecret: encryptSecret,
  decryptSecret: decryptSecret,
  keyPrefix: keyPrefix,
};
