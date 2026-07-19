require("dotenv").config();

const axios = require("axios");

const BASE_URL = (process.env.ZEROAPI_BASE_URL || "https://api.saviour.cc.cd").replace(/\/+$/, "");
const TIMEZONE = process.env.ZEROAPI_TIMEZONE || "Asia/Shanghai";
const MODE = (process.env.ZEROAPI_MODE || "checkin").toLowerCase();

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
    timeout: Number(process.env.ZEROAPI_TIMEOUT_MS || 15000),
    headers: {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": process.env.ZEROAPI_LANG || "zh-CN",
      "Content-Type": "application/json",
      "User-Agent":
        process.env.ZEROAPI_UA ||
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
  const response = await client.get("/user/checkin/status", {
    params: {
      timezone: TIMEZONE
    }
  });

  return response.data && typeof response.data === "object" && "data" in response.data
    ? response.data.data
    : response.data;
}

async function performCheckIn(client) {
  const response = await client.post("/user/checkin");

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
    client = createClient(refreshed.access_token);
    return work(client, {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token,
      expiresIn: refreshed.expires_in
    });
  }
}

function getAccounts() {
  const accountList = parseJsonEnv("ZEROAPI_ACCOUNTS_JSON", []);
  if (Array.isArray(accountList) && accountList.length > 0) {
    return accountList.map((item, index) => ({
      name: item.name || `account-${index + 1}`,
      authToken: item.auth_token || item.authToken || "",
      refreshToken: item.refresh_token || item.refreshToken || ""
    }));
  }

  return [
    {
      name: process.env.ZEROAPI_ACCOUNT_NAME || "default",
      authToken: process.env.ZEROAPI_AUTH_TOKEN || "",
      refreshToken: process.env.ZEROAPI_REFRESH_TOKEN || ""
    }
  ];
}

function formatPrize(prize) {
  if (!prize) {
    return "unknown";
  }

  const name = prize.prize_name || prize.name || prize.type || "unknown";
  if (prize.type === "balance") {
    return `${name} ${Number(prize.amount || 0).toFixed(2)}`;
  }

  if (prize.type === "concurrency") {
    return `${name} +${Number(prize.concurrency || 0)}`;
  }

  if (prize.type === "subscription") {
    return `${name} ${Number(prize.validity_days || 0)} days`;
  }

  return name;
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
    }

    const status = await getStatus(client);
    logs.push(
      `[${taskName}] account=${account.name} status: checked_in_today=${Boolean(
        status.checked_in_today
      )}, prize_count=${Array.isArray(status.prizes) ? status.prizes.length : 0}, recent_records=${
        Array.isArray(status.recent_records) ? status.recent_records.length : 0
      }`
    );

    if (MODE === "status") {
      return {
        statusOnly: true,
        alreadyDone: Boolean(status.checked_in_today),
        status
      };
    }

    if (status.checked_in_today) {
      return {
        alreadyDone: true,
        status
      };
    }

    const checkInResult = await performCheckIn(client);
    return {
      alreadyDone: Boolean(checkInResult.checked_in_today || checkInResult.already_checked_in),
      status,
      checkInResult
    };
  });

  if (result.alreadyDone) {
    logs.push(`[${taskName}] account=${account.name} already checked in today`);
  } else if (result.statusOnly) {
    logs.push(`[${taskName}] account=${account.name} status check only, no check-in request sent`);
  } else {
    const prizeText = formatPrize(result.checkInResult && result.checkInResult.prize);
    const prizeId = result.checkInResult && result.checkInResult.prize && result.checkInResult.prize.prize_id;
    logs.push(
      `[${taskName}] account=${account.name} success: prize=${prizeText}${prizeId ? `, prize_id=${prizeId}` : ""}`
    );
  }

  if (refreshedMeta) {
    logs.push(
      `[${taskName}] account=${account.name} new access token captured${refreshedMeta.refreshToken ? ", refresh token also rotated" : ""}`
    );
  }

  return logs;
}

async function main() {
  const taskName = process.env.ZEROAPI_TASK_NAME || "Saviour ZeroAPI Check-In";
  const accounts = getAccounts().filter((item) => item.authToken || item.refreshToken);

  if (accounts.length === 0) {
    throw new Error("missing ZEROAPI_AUTH_TOKEN / ZEROAPI_REFRESH_TOKEN or ZEROAPI_ACCOUNTS_JSON");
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
  const title = process.env.ZEROAPI_TASK_NAME || "Saviour ZeroAPI Check-In";
  const message = `[${title}] failed\n${getErrorMessage(error)}`;
  console.error(message);
  await sendNotify(title, message);
  process.exit(1);
});
