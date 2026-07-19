# 青龙面板网站签到脚手架

## 当前已支持站点

- `https://sub.100xlabs.space/`
- `https://api.saviour.cc.cd/`

## 当前脚本

- `src/sub2api_100xlabs_checkin.js`：100XLabs，多账号支持
- `src/zeroapi_saviour_checkin.js`：Saviour ZeroAPI，多账号支持
- `src/run_all_checkins.js`：顺序执行两个站点

## Saviour ZeroAPI 签到模式说明

虽然页面是转盘抽奖样式，前端实际调用的是：

- `GET /api/v1/user/checkin/status`
- `POST /api/v1/user/checkin`

也就是说，奖品结果由服务端直接返回，前端转盘只是展示动画，因此可以使用纯 HTTP 自动化完成签到。

## 已适配站点

当前已经补了一份 `https://sub.100xlabs.space/` 的专用脚本：

- 入口文件：`src/sub2api_100xlabs_checkin.js`
- 站点框架：`Sub2API`
- 实际接口前缀：`/api/v1`
- 鉴权方式：`Authorization: Bearer <auth_token>`
- 签到状态接口：`GET /api/v1/check-in/status`
- 执行签到接口：`POST /api/v1/check-in`
- 可选刷新接口：`POST /api/v1/auth/refresh`

### 100XLabs 环境变量

| 变量名 | 说明 |
| --- | --- |
| `SUB2API_BASE_URL` | 默认 `https://sub.100xlabs.space` |
| `SUB2API_MODE` | `status` 只测登录态，`checkin` 才真正签到 |
| `SUB2API_AUTH_TOKEN` | 登录后浏览器 `localStorage.auth_token` |
| `SUB2API_REFRESH_TOKEN` | 可选，登录后浏览器 `localStorage.refresh_token` |
| `SUB2API_TURNSTILE_TOKEN` | 可选，只有签到状态要求 Turnstile 时才需要 |
| `SUB2API_TIMEZONE` | 默认 `Asia/Shanghai` |
| `SUB2API_LANG` | 默认 `zh-CN` |
| `SUB2API_TIMEOUT_MS` | 请求超时，默认 `15000` |

### 100XLabs 本地运行

```bash
npm install
npm run debug:status
```

首次建议先把 `SUB2API_MODE=status`，确认登录态有效、接口能访问、是否要求 Turnstile。

如果状态检查正常，再把：

```env
SUB2API_MODE=checkin
```

然后执行：

```bash
npm start
```

### 100XLabs 青龙任务命令

```bash
task /ql/data/scripts/check_in/src/sub2api_100xlabs_checkin.js
```

或：

```bash
node /ql/data/scripts/check_in/src/sub2api_100xlabs_checkin.js
```

### 如何拿到 Token

1. 浏览器登录 `https://sub.100xlabs.space/`
2. 打开开发者工具 Console
3. 执行：

```js
localStorage.getItem("auth_token")
localStorage.getItem("refresh_token")
```

把结果填到青龙环境变量即可。

### 注意

这个站点前端显示签到支持 Turnstile 校验。如果你的账号签到状态返回 `turnstile_required=true`，那就不能只靠普通 HTTP 请求完成，需要额外提供 `SUB2API_TURNSTILE_TOKEN`，或者改成浏览器自动化方案。

这是一个适合部署到青龙面板的通用签到模板，默认使用 `Node.js + axios` 发起请求。

它适合以下场景：

- 网站签到本质是一个 HTTP 请求
- 已经能从浏览器抓到签到接口、请求头、Cookie 或 Token
- 希望在青龙里按 Cron 定时执行

它不太适合以下场景：

- 必须执行复杂前端 JavaScript 才能生成签名
- 必须使用图形浏览器完成登录或验证码
- 站点启用了强风控、滑块、人机校验

## 目录结构

```text
.
|-- .env.example
|-- package.json
`-- src
    `-- signin.js
```

## 本地准备

1. 安装依赖

```bash
npm install
```

2. 复制环境变量并按目标站点填写

```bash
cp .env.example .env
```

3. 执行脚本

```bash
node src/signin.js
```

## 环境变量说明

| 变量名 | 说明 |
| --- | --- |
| `SIGNIN_NAME` | 任务名称，用于日志和通知 |
| `SIGNIN_METHOD` | 请求方式，支持 `GET` / `POST` / `PUT` 等 |
| `SIGNIN_URL` | 实际签到接口地址 |
| `SIGNIN_PRE_URL` | 可选，签到前先访问一次页面，用于建立会话 |
| `SIGNIN_COOKIE` | 登录后的 Cookie |
| `SIGNIN_TOKEN` | 可选，接口鉴权 Token |
| `SIGNIN_UA` | User-Agent |
| `SIGNIN_HEADERS_JSON` | 额外请求头，JSON 字符串 |
| `SIGNIN_BODY_JSON` | 请求体，JSON 字符串 |
| `SIGNIN_SUCCESS_KEYWORDS` | 成功关键词，多个值用逗号分隔 |
| `SIGNIN_FAIL_KEYWORDS` | 失败关键词，多个值用逗号分隔 |
| `SIGNIN_TIMEOUT_MS` | 超时时间，默认 `15000` |

## 青龙部署

### 方式一：手动新建任务

1. 把项目放到青龙的脚本目录，或通过订阅拉取到面板。
2. 在青龙环境变量里配置上面这些参数。
3. 新建任务，命令示例：

```bash
task /ql/data/scripts/check_in/src/signin.js
```

如果你的青龙镜像没有 `task` 命令，也可以直接用：

```bash
node /ql/data/scripts/check_in/src/signin.js
```

Cron 示例：

```cron
10 8 * * *
```

表示每天 08:10 执行一次。

### 方式二：仓库订阅

如果你后面把这个项目放到 Git 仓库，可以在青龙里添加订阅，让面板自动拉取更新，然后再创建定时任务执行 `src/signin.js`。

## 如何抓取目标网站的签到参数

推荐用浏览器开发者工具：

1. 登录目标网站。
2. 打开开发者工具的 Network。
3. 手动点击签到按钮。
4. 找到对应请求，记录以下内容：
   - 请求 URL
   - 请求方式
   - Request Headers
   - Cookie
   - Request Payload 或 Form Data
   - 成功响应内容

拿到这些信息后，对应填入环境变量即可。

## 常见改造方式

### 1. 只有 Cookie 就能签到

- `SIGNIN_COOKIE` 填登录后的 Cookie
- `SIGNIN_URL` 填签到接口
- `SIGNIN_BODY_JSON` 根据接口要求填写

### 2. 需要先访问页面再签到

- 在 `SIGNIN_PRE_URL` 填活动页地址
- 保留 `SIGNIN_URL` 为真正接口地址

### 3. 需要自定义请求头

在 `SIGNIN_HEADERS_JSON` 中写入 JSON，例如：

```json
{"Origin":"https://example.com","Referer":"https://example.com/activity"}
```

## 可继续扩展的方向

- 增加多账号支持
- 增加表单编码 `application/x-www-form-urlencoded`
- 增加响应 JSON 字段断言
- 接入青龙通知 `sendNotify.js`
- 针对某个网站写专属适配器

## 你接下来只需要补给我的信息

如果你想让我直接把某个网站接好，我只需要这些内容：

1. 目标网站名称
2. 签到请求 URL
3. 请求方式
4. 请求头样例
5. 请求体样例
6. 成功响应样例
7. 登录态使用的是 Cookie 还是 Token

有了这些，我可以继续帮你把这个模板改成可直接上线到青龙的专用脚本。
