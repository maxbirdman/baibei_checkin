require("dotenv").config();

const axios = require("axios");

const BASE_URL = (process.env.SUB2API_BASE_URL || "https://sub.100xlabs.space").replace(/\/+$/, "");
const TIMEZONE = process.env.SUB2API_TIMEZONE || "Asia/Shanghai";
const MODE = (process.env.SUB2API_MODE || "checkin").toLowerCase();
const SYNC_QINGLONG_ENVS = (process.env.SUB2API_SYNC_QINGLONG_ENVS || "false").toLowerCase();

function isEnabled(value, fallback = false) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function normalizeEnvList(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (payload && Array.isArray(payload.data)) {
    return payload.data;
  }

  return [];
}

function parseJsonEnv(name, fallback) {
  const raw = process.env[name];
  if (!raw || !raw.trim()) {
    return fallback;
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`${name} is not valid JSON: ${error.message}`);
  }
}

function createClient(authToken) {
  const client = axios.create({
    baseURL: `${BASE_URL}/api/v1`,
    timeout: Number(process.env.SUB2API_TIMEOUT_MS || 15000),
    headers: {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": process.env.SUB2API_LANG || "zh-CN",
      "Content-Type": "application/json",
      "User-Agent":
        process.env.SUB2API_UA ||
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36"
    }
  });

  if (authToken) {
    client.defaults.headers.Authorization = authToken.startsWith("Bearer ")
      ? authToken
      : `Bearer ${authToken}`;
  }

  return client;
}

async function sendNotify(title, message) {
  try {
    const { sendNotify: notify } = require("../sendNotify");
    await notify(title, message);
  } catch (error) {
    console.log("[notify] skip: sendNotify.js not found");
  }
}

async function refreshAccessToken(refreshToken) {
  const client = createClient();
  const response = await client.post("/auth/refresh", {
    refresh_token: refreshToken
  });

  const payload = response.data && typeof response.data === "object" && "data" in response.data
    ? response.data.data
    : response.data;

  if (!payload || !payload.access_token) {
    throw new Error("refresh token succeeded but no access_token was returned");
  }

  return payload;
}

async function getStatus(client) {
  const response = await client.get("/check-in/status", {
    params: {
      timezone: TIMEZONE
    }
  });

  return response.data && typeof response.data === "object" && "data" in response.data
    ? response.data.data
    : response.data;
}

async function performCheckIn(client, turnstileToken) {
  const body = turnstileToken
    ? { turnstile_token: turnstileToken }
    : {};

  const response = await client.post("/check-in", body);

  return response.data && typeof response.data === "object" && "data" in response.data
    ? response.data.data
    : response.data;
}

function getErrorMessage(error) {
  if (error.response && error.response.data) {
    try {
      return JSON.stringify(error.response.data);
    } catch (jsonError) {
      return String(error.response.data);
    }
  }

  return error.message || String(error);
}

async function getQinglongOpenApiToken() {
  const baseUrl = (process.env.QL_BASE_URL || "").replace(/\/+$/, "");
  const clientId = process.env.QL_CLIENT_ID;
  const clientSecret = process.env.QL_CLIENT_SECRET;

  if (!baseUrl || !clientId || !clientSecret) {
    return null;
  }

  const response = await axios.get(`${baseUrl}/open/auth/token`, {
    params: {
      client_id: clientId,
      client_secret: clientSecret
    },
    timeout: Number(process.env.QL_TIMEOUT_MS || 15000)
  });

  const payload = response.data && typeof response.data === "object" && "data" in response.data
    ? response.data.data
    : response.data;

  if (!payload || !payload.token) {
    throw new Error("qinglong openapi token request succeeded but returned no token");
  }

  return {
    baseUrl,
    token: payload.token
  };
}

async function updateEnvWithOpenApi(name, value, logs) {
  const auth = await getQinglongOpenApiToken();
  if (!auth) {
    return false;
  }

  const client = axios.create({
    baseURL: `${auth.baseUrl}/open`,
    timeout: Number(process.env.QL_TIMEOUT_MS || 15000),
    headers: {
      Authorization: `Bearer ${auth.token}`,
      "Content-Type": "application/json"
    }
  });

  const listResponse = await client.get("/envs", {
    params: {
      searchValue: name
    }
  });
  const envs = normalizeEnvList(listResponse.data);
  const currentEnv = envs.find((item) => item && item.name === name);

  if (!currentEnv) {
    await client.post("/envs", [
      {
        name,
        value,
        remarks: "auto synced by sub2api_100xlabs_checkin"
      }
    ]);
    logs.push(`[qinglong] created env via OpenAPI: ${name}`);
    return true;
  }

  await client.put("/envs", {
    id: currentEnv.id,
    _id: currentEnv._id,
    name,
    value,
    remarks: currentEnv.remarks || "auto synced by sub2api_100xlabs_checkin",
    status: currentEnv.status
  });
  logs.push(`[qinglong] updated env via OpenAPI: ${name}`);
  return true;
}

async function syncQinglongEnv(name, value, logs) {
  if (!value) {
    return false;
  }

  if (await updateEnvWithOpenApi(name, value, logs)) {
    return true;
  }

  return false;
}

async function syncRefreshedTokens(refreshedMeta, logs) {
  if (!refreshedMeta || !isEnabled(SYNC_QINGLONG_ENVS, true)) {
    return;
  }

  const updates = [];
  if (refreshedMeta.accessToken && refreshedMeta.accessToken !== process.env.SUB2API_AUTH_TOKEN) {
    updates.push({
      name: "SUB2API_AUTH_TOKEN",
      value: refreshedMeta.accessToken
    });
  }

  if (refreshedMeta.refreshToken && refreshedMeta.refreshToken !== process.env.SUB2API_REFRESH_TOKEN) {
    updates.push({
      name: "SUB2API_REFRESH_TOKEN",
      value: refreshedMeta.refreshToken
    });
  }

  if (updates.length === 0) {
    logs.push("[qinglong] token refresh succeeded, but no env values changed");
    return;
  }

  let syncedCount = 0;
  for (const item of updates) {
    if (await syncQinglongEnv(item.name, item.value, logs)) {
      process.env[item.name] = item.value;
      syncedCount += 1;
    }
  }

  if (syncedCount === 0) {
    logs.push(
      "[qinglong] token refresh succeeded, but env auto-sync was skipped; set SUB2API_SYNC_QINGLONG_ENVS=true and configure QL_BASE_URL/QL_CLIENT_ID/QL_CLIENT_SECRET to enable safe OpenAPI sync"
    );
  }
}

async function runWithRefresh(authToken, refreshToken, work) {
  let client = createClient(authToken);

  try {
    return await work(client);
  } catch (error) {
    const unauthorized = error.response && error.response.status === 401;
    if (!unauthorized || !refreshToken) {
      throw error;
    }

    const refreshed = await refreshAccessToken(refreshToken);
    authToken = refreshed.access_token;
    client = createClient(authToken);
    return work(client, {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token,
      expiresIn: refreshed.expires_in
    });
  }
}

function getAccounts() {
  const accountList = parseJsonEnv("SUB2API_ACCOUNTS_JSON", []);
  if (Array.isArray(accountList) && accountList.length > 0) {
    return accountList.map((item, index) => ({
      name: item.name || `account-${index + 1}`,
      authToken: item.auth_token || item.authToken || "",
      refreshToken: item.refresh_token || item.refreshToken || "",
      turnstileToken: item.turnstile_token || item.turnstileToken || process.env.SUB2API_TURNSTILE_TOKEN || ""
    }));
  }

  return [
    {
      name: process.env.SUB2API_ACCOUNT_NAME || "default",
      authToken: process.env.SUB2API_AUTH_TOKEN || "",
      refreshToken: process.env.SUB2API_REFRESH_TOKEN || "",
      turnstileToken: process.env.SUB2API_TURNSTILE_TOKEN || ""
    }
  ];
}

async function runAccount(taskName, account) {
  if (!account.authToken && !account.refreshToken) {
    throw new Error(`[${account.name}] missing auth_token or refresh_token`);
  }

  const logs = [
    `[${taskName}] account: ${account.name}`,
    `[${taskName}] base_url: ${BASE_URL}`,
    `[${taskName}] timezone: ${TIMEZONE}`,
    `[${taskName}] mode: ${MODE}`
  ];

  let refreshedMeta = null;
  const result = await runWithRefresh(account.authToken, account.refreshToken, async (client, refreshMeta) => {
    if (refreshMeta) {
      refreshedMeta = refreshMeta;
      logs.push(`[${taskName}] account=${account.name} access token refreshed`);
      await syncRefreshedTokens(refreshMeta, logs);
    }

    const status = await getStatus(client);

    if (!status || status.enabled === false) {
      throw new Error(`[${account.name}] check-in is disabled for this account`);
    }

    logs.push(
      `[${taskName}] account=${account.name} status: checked_in_today=${Boolean(
        status.checked_in_today
      )}, current_streak=${Number(status.current_streak || 0)}, today_reward=${Number(
        status.today_reward || 0
      ).toFixed(2)}, turnstile_required=${Boolean(status.turnstile_required)}`
    );

    if (MODE === "status") {
      return {
        ok: true,
        statusOnly: true,
        alreadyDone: Boolean(status.checked_in_today),
        status
      };
    }

    if (status.checked_in_today) {
      return {
        ok: true,
        alreadyDone: true,
        status
      };
    }

    if (status.turnstile_required && !account.turnstileToken) {
      throw new Error(
        `[${account.name}] check-in requires SUB2API_TURNSTILE_TOKEN, but no token was provided`
      );
    }

    const checkInResult = await performCheckIn(client, account.turnstileToken);
    return {
      ok: true,
      alreadyDone: Boolean(checkInResult.already_checked_in),
      status,
      checkInResult
    };
  });

  if (result.alreadyDone) {
    logs.push(`[${taskName}] account=${account.name} already checked in today`);
  } else if (result.statusOnly) {
    logs.push(`[${taskName}] account=${account.name} status check only, no check-in request sent`);
  } else {
    const reward = Number(result.checkInResult && result.checkInResult.reward_amount || 0).toFixed(2);
    const streak = Number(result.checkInResult && result.checkInResult.current_streak || 0);
    logs.push(`[${taskName}] account=${account.name} success: reward=${reward}, streak=${streak}`);
  }

  if (refreshedMeta) {
    logs.push(
      `[${taskName}] account=${account.name} new access token captured${refreshedMeta.refreshToken ? ", refresh token also rotated" : ""}`
    );
  }

  return logs;
}

async function main() {
  const taskName = process.env.SUB2API_TASK_NAME || "100XLabs Check-In";
  const accounts = getAccounts().filter((item) => item.authToken || item.refreshToken);

  if (accounts.length === 0) {
    throw new Error("missing SUB2API_AUTH_TOKEN / SUB2API_REFRESH_TOKEN or SUB2API_ACCOUNTS_JSON");
  }

  const logs = [`[${taskName}] start`, `[${taskName}] accounts: ${accounts.length}`];
  let hasFailure = false;

  for (const account of accounts) {
    try {
      const accountLogs = await runAccount(taskName, account);
      logs.push(...accountLogs);
    } catch (error) {
      hasFailure = true;
      logs.push(`[${taskName}] account=${account.name} failed: ${getErrorMessage(error)}`);
    }
  }

  const message = logs.join("\n");
  console.log(message);
  await sendNotify(taskName, message);

  if (hasFailure) {
    process.exit(1);
  }
}

main().catch(async (error) => {
  const title = process.env.SUB2API_TASK_NAME || "100XLabs Check-In";
  const message = `[${title}] failed\n${getErrorMessage(error)}`;
  console.error(message);
  await sendNotify(title, message);
  process.exit(1);
});
