# 100XLabs 青龙部署

## 目录准备

把当前项目放到青龙脚本目录，例如：

```bash
/ql/data/scripts/check_in
```

如果你是用订阅拉取仓库，也让它落到这个目录或你自己的脚本目录即可。

## 依赖安装

进入项目目录后执行：

```bash
cd /ql/data/scripts/check_in
npm install --cache .npm-cache
```

如果你的青龙容器已经装过依赖，后续更新脚本通常不用重复安装。

## 环境变量

在青龙面板的环境变量里添加这些值：

```env
SUB2API_TASK_NAME=100XLabs Check-In
SUB2API_BASE_URL=https://sub.100xlabs.space
SUB2API_MODE=checkin
SUB2API_SYNC_QINGLONG_ENVS=false
SUB2API_ACCOUNT_NAME=default
SUB2API_AUTH_TOKEN=你的_auth_token
SUB2API_REFRESH_TOKEN=你的_refresh_token
SUB2API_TURNSTILE_TOKEN=
SUB2API_ACCOUNTS_JSON=[]
SUB2API_TIMEZONE=Asia/Shanghai
SUB2API_LANG=zh-CN
SUB2API_TIMEOUT_MS=15000
```

说明：

- `SUB2API_MODE=checkin` 表示真正执行签到
- `SUB2API_SYNC_QINGLONG_ENVS=false` 默认关闭自动回写，避免误操作环境变量
- `SUB2API_ACCOUNT_NAME` 单账号模式下的账号名称
- `SUB2API_TURNSTILE_TOKEN` 先留空；只有状态返回要求 Turnstile 时才需要处理
- `SUB2API_REFRESH_TOKEN` 建议一起配上，这样 access token 过期后可以自动刷新
- `SUB2API_ACCOUNTS_JSON` 用于多账号批量签到；配置后优先于单账号变量

如果你明确需要自动回写青龙环境变量，只建议走 OpenAPI，并额外配置：

```env
QL_BASE_URL=http://127.0.0.1:5700
QL_CLIENT_ID=你的_client_id
QL_CLIENT_SECRET=你的_client_secret
QL_TIMEOUT_MS=15000
```

然后把：

```env
SUB2API_SYNC_QINGLONG_ENVS=true
```

再打开。

## 多账号示例

如果你有多个账号，建议只保留 `SUB2API_ACCOUNTS_JSON`，格式如下：

```json
[
  {
    "name": "account1",
    "auth_token": "第一个账号的auth_token",
    "refresh_token": "第一个账号的refresh_token"
  },
  {
    "name": "account2",
    "auth_token": "第二个账号的auth_token",
    "refresh_token": "第二个账号的refresh_token"
  }
]
```

这时脚本会按账号逐个执行，并在日志里带上账号名称。

## 任务命令

新建青龙任务，命令填：

```bash
task /ql/data/scripts/check_in/src/sub2api_100xlabs_checkin.js
```

如果你的环境没有 `task` 命令，就用：

```bash
node /ql/data/scripts/check_in/src/sub2api_100xlabs_checkin.js
```

## 定时表达式

可以先用一个每天早上的例子：

```cron
10 8 * * *
```

如果你希望更稳一点，也可以改成：

```cron
13 8 * * *
```

避免和太多整点任务撞在一起。

## 首次上线建议

首次在青龙跑之前，建议先临时用一次：

```env
SUB2API_MODE=status
```

确认日志正常、登录态有效后，再改回：

```env
SUB2API_MODE=checkin
```

## 日志预期

正常情况下会看到类似：

```text
[100XLabs Check-In] start
[100XLabs Check-In] base_url: https://sub.100xlabs.space
[100XLabs Check-In] timezone: Asia/Shanghai
[100XLabs Check-In] mode: checkin
```

如果当天已经签到，会输出：

```text
already checked in today
```

如果 token 失效，脚本会先尝试用 `refresh_token` 自动刷新。

## 风险点

- 如果后续站点把签到切成 `turnstile_required=true`，纯 HTTP 脚本会被拦住
- 这种情况下需要额外处理 Turnstile，或者改成 Playwright 浏览器自动化方案
- 如果你更换密码、退出登录或站点重置登录态，需要更新 `SUB2API_AUTH_TOKEN` 和 `SUB2API_REFRESH_TOKEN`
