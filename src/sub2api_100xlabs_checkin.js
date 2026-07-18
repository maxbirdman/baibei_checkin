require("dotenv").config();

const axios = require("axios");

const BASE_URL = (process.env.SUB2API_BASE_URL || "https://sub.100xlabs.space").replace(/\/+$/, "");
const TIMEZONE = process.env.SUB2API_TIMEZONE || "Asia/Shanghai";
const MODE = (process.env.SUB2API_MODE || "checkin").toLowerCase();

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

async function runWithRefresh(work) {
  let authToken = process.env.SUB2API_AUTH_TOKEN;
  const refreshToken = process.env.SUB2API_REFRESH_TOKEN;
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

async function main() {
  if (!process.env.SUB2API_AUTH_TOKEN && !process.env.SUB2API_REFRESH_TOKEN) {
    throw new Error("missing SUB2API_AUTH_TOKEN or SUB2API_REFRESH_TOKEN");
  }

  const taskName = process.env.SUB2API_TASK_NAME || "100XLabs Check-In";
  const turnstileToken = process.env.SUB2API_TURNSTILE_TOKEN;
  const logs = [
    `[${taskName}] start`,
    `[${taskName}] base_url: ${BASE_URL}`,
    `[${taskName}] timezone: ${TIMEZONE}`,
    `[${taskName}] mode: ${MODE}`
  ];

  let refreshedMeta = null;
  const result = await runWithRefresh(async (client, refreshMeta) => {
    if (refreshMeta) {
      refreshedMeta = refreshMeta;
      logs.push(`[${taskName}] access token refreshed`);
    }

    const status = await getStatus(client);

    if (!status || status.enabled === false) {
      throw new Error("check-in is disabled for this account");
    }

    logs.push(
      `[${taskName}] status: checked_in_today=${Boolean(status.checked_in_today)}, current_streak=${Number(
        status.current_streak || 0
      )}, today_reward=${Number(status.today_reward || 0).toFixed(2)}, turnstile_required=${Boolean(
        status.turnstile_required
      )}`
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

    if (status.turnstile_required && !turnstileToken) {
      throw new Error(
        "check-in requires SUB2API_TURNSTILE_TOKEN, but no token was provided"
      );
    }

    const checkInResult = await performCheckIn(client, turnstileToken);
    return {
      ok: true,
      alreadyDone: Boolean(checkInResult.already_checked_in),
      status,
      checkInResult
    };
  });

  if (result.alreadyDone) {
    logs.push(`[${taskName}] already checked in today`);
  } else if (result.statusOnly) {
    logs.push(`[${taskName}] status check only, no check-in request sent`);
  } else {
    const reward = Number(result.checkInResult && result.checkInResult.reward_amount || 0).toFixed(2);
    const streak = Number(result.checkInResult && result.checkInResult.current_streak || 0);
    logs.push(`[${taskName}] success: reward=${reward}, streak=${streak}`);
  }

  if (refreshedMeta) {
    logs.push(
      `[${taskName}] new access token captured${refreshedMeta.refreshToken ? ", refresh token also rotated" : ""}`
    );
  }

  const message = logs.join("\n");
  console.log(message);
  await sendNotify(taskName, message);
}

main().catch(async (error) => {
  const title = process.env.SUB2API_TASK_NAME || "100XLabs Check-In";
  const message = `[${title}] failed\n${getErrorMessage(error)}`;
  console.error(message);
  await sendNotify(title, message);
  process.exit(1);
});
