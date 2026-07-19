# Qinglong Deployment

## Repo Path

Put this repo under the Qinglong scripts directory, for example:

```bash
/ql/data/scripts/check_in
```

If you use subscription sync, keep the same repo path pattern and note the final folder name shown by Qinglong.

## Install Dependencies

Enter the repo directory inside the Qinglong container and run:

```bash
cd /ql/data/scripts/check_in
npm install --cache .npm-cache
```

## 100XLabs Env

```env
SUB2API_TASK_NAME=100XLabs Check-In
SUB2API_BASE_URL=https://sub.100xlabs.space
SUB2API_MODE=checkin
SUB2API_SYNC_QINGLONG_ENVS=false
SUB2API_ACCOUNT_NAME=default
SUB2API_AUTH_TOKEN=your_auth_token
SUB2API_REFRESH_TOKEN=your_refresh_token
SUB2API_TURNSTILE_TOKEN=
SUB2API_ACCOUNTS_JSON=[]
SUB2API_TIMEZONE=Asia/Shanghai
SUB2API_LANG=zh-CN
SUB2API_TIMEOUT_MS=15000
```

For multiple 100XLabs accounts, prefer `SUB2API_ACCOUNTS_JSON`:

```json
[
  {
    "name": "account1",
    "auth_token": "account1_auth_token",
    "refresh_token": "account1_refresh_token"
  },
  {
    "name": "account2",
    "auth_token": "account2_auth_token",
    "refresh_token": "account2_refresh_token"
  }
]
```

## ZeroAPI Saviour Env

Site:

- `https://api.saviour.cc.cd`
- UI route: `/daily-checkin`
- Real API endpoints:
  - `GET /api/v1/user/checkin/status`
  - `POST /api/v1/user/checkin`

The wheel is only a UI animation. The server already decides the reward and returns the result, so HTTP automation is enough.

```env
ZEROAPI_TASK_NAME=Saviour ZeroAPI Check-In
ZEROAPI_BASE_URL=https://api.saviour.cc.cd
ZEROAPI_MODE=checkin
ZEROAPI_ACCOUNT_NAME=default
ZEROAPI_AUTH_TOKEN=your_auth_token
ZEROAPI_REFRESH_TOKEN=your_refresh_token
ZEROAPI_ACCOUNTS_JSON=[]
ZEROAPI_TIMEZONE=Asia/Shanghai
ZEROAPI_LANG=zh-CN
ZEROAPI_TIMEOUT_MS=15000
```

For multiple ZeroAPI accounts:

```json
[
  {
    "name": "account1",
    "auth_token": "account1_auth_token",
    "refresh_token": "account1_refresh_token"
  },
  {
    "name": "account2",
    "auth_token": "account2_auth_token",
    "refresh_token": "account2_refresh_token"
  }
]
```

## Optional Qinglong OpenAPI Sync

Auto env sync is disabled by default for safety.

```env
SUB2API_SYNC_QINGLONG_ENVS=false
QL_BASE_URL=
QL_CLIENT_ID=
QL_CLIENT_SECRET=
QL_TIMEOUT_MS=15000
```

Only enable it after you have verified your Qinglong OpenAPI credentials.

## Task Commands

Run only 100XLabs:

```bash
task /ql/data/scripts/check_in/src/sub2api_100xlabs_checkin.js
```

Run only ZeroAPI:

```bash
task /ql/data/scripts/check_in/src/zeroapi_saviour_checkin.js
```

Run both sites in one task:

```bash
task /ql/data/scripts/check_in/src/run_all_checkins.js
```

If your Qinglong image does not provide `task`, use `node` directly:

```bash
node /ql/data/scripts/check_in/src/run_all_checkins.js
```

## Combined Runner Switches

```env
RUN_100XLABS=true
RUN_ZEROAPI=true
```

If you only want one site, set the other switch to `false`.

## Recommended First Test

Before production runs, set:

```env
SUB2API_MODE=status
ZEROAPI_MODE=status
```

Run the task manually once. If both sites return normal status logs, change them back to:

```env
SUB2API_MODE=checkin
ZEROAPI_MODE=checkin
```

## Cron Example

```cron
13 8 * * *
```

## Common Risks

- If 100XLabs later requires Turnstile for check-in, pure HTTP may stop working.
- If either site invalidates `refresh_token`, you need to log in again and update tokens.
- If you use multiple accounts, keep the JSON valid and avoid trailing commas.
