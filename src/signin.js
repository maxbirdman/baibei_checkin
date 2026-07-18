require("dotenv").config();

const axios = require("axios");

function parseJsonEnv(name, fallback) {
  const raw = process.env[name];
  if (!raw || !raw.trim()) {
    return fallback;
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`${name} 不是合法 JSON: ${error.message}`);
  }
}

function parseCsvEnv(name, fallback) {
  const raw = process.env[name];
  if (!raw || !raw.trim()) {
    return fallback;
  }

  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function toPrintable(data) {
  if (typeof data === "string") {
    return data;
  }

  try {
    return JSON.stringify(data);
  } catch (error) {
    return String(data);
  }
}

function hasAnyKeyword(text, keywords) {
  const lowerText = text.toLowerCase();
  return keywords.some((keyword) => lowerText.includes(keyword.toLowerCase()));
}

function buildHeaders() {
  const baseHeaders = parseJsonEnv("SIGNIN_HEADERS_JSON", {});

  if (process.env.SIGNIN_COOKIE) {
    baseHeaders.Cookie = process.env.SIGNIN_COOKIE;
  }

  if (process.env.SIGNIN_TOKEN) {
    baseHeaders.Authorization = process.env.SIGNIN_TOKEN.startsWith("Bearer ")
      ? process.env.SIGNIN_TOKEN
      : `Bearer ${process.env.SIGNIN_TOKEN}`;
  }

  if (process.env.SIGNIN_UA) {
    baseHeaders["User-Agent"] = process.env.SIGNIN_UA;
  }

  return baseHeaders;
}

async function sendNotify(title, message) {
  try {
    const { sendNotify: notify } = require("../sendNotify");
    await notify(title, message);
  } catch (error) {
    console.log("[notify] 未检测到 sendNotify.js，跳过通知推送");
  }
}

async function requestPage(client, method, url, headers, body) {
  const response = await client.request({
    method,
    url,
    headers,
    data: body,
    validateStatus: () => true
  });

  return {
    status: response.status,
    data: response.data
  };
}

async function main() {
  const name = process.env.SIGNIN_NAME || "Website Sign-In";
  const method = (process.env.SIGNIN_METHOD || "POST").toUpperCase();
  const signUrl = process.env.SIGNIN_URL;
  const preUrl = process.env.SIGNIN_PRE_URL;
  const timeout = Number(process.env.SIGNIN_TIMEOUT_MS || 15000);
  const headers = buildHeaders();
  const body = parseJsonEnv("SIGNIN_BODY_JSON", {});
  const successKeywords = parseCsvEnv("SIGNIN_SUCCESS_KEYWORDS", [
    "success",
    "already",
    "签到成功",
    "已签到"
  ]);
  const failKeywords = parseCsvEnv("SIGNIN_FAIL_KEYWORDS", ["error", "fail", "失败"]);

  if (!signUrl) {
    throw new Error("缺少 SIGNIN_URL 环境变量");
  }

  const client = axios.create({
    timeout
  });

  const logs = [];
  logs.push(`[${name}] 开始执行`);
  logs.push(`[${name}] 请求方式: ${method}`);
  logs.push(`[${name}] 签到地址: ${signUrl}`);

  if (preUrl) {
    logs.push(`[${name}] 预访问地址: ${preUrl}`);
    const preflight = await requestPage(client, "GET", preUrl, headers);
    logs.push(`[${name}] 预访问状态码: ${preflight.status}`);
  }

  const response = await requestPage(client, method, signUrl, headers, body);
  const responseText = toPrintable(response.data);

  logs.push(`[${name}] 响应状态码: ${response.status}`);
  logs.push(`[${name}] 响应摘要: ${responseText.slice(0, 300)}`);

  if (response.status >= 400) {
    throw new Error(`[${name}] 请求失败，状态码 ${response.status}`);
  }

  if (hasAnyKeyword(responseText, failKeywords)) {
    throw new Error(`[${name}] 响应命中失败关键词`);
  }

  const success = successKeywords.length === 0 || hasAnyKeyword(responseText, successKeywords);
  const resultText = success ? "执行成功" : "执行完成，但未命中成功关键词，请人工确认";
  logs.push(`[${name}] ${resultText}`);

  const message = logs.join("\n");
  console.log(message);
  await sendNotify(name, message);

  if (!success) {
    process.exitCode = 1;
  }
}

main().catch(async (error) => {
  const title = process.env.SIGNIN_NAME || "Website Sign-In";
  const message = `[${title}] 执行失败\n${error.stack || error.message}`;
  console.error(message);
  await sendNotify(title, message);
  process.exit(1);
});
