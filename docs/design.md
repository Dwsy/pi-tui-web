# pi-tui-web 设计文档

## 1. 项目概述

### 1.1 项目背景
pi-tui-web 是一个基于 Web 的 pi-coding-agent 交互界面。它将 pi-coding-agent 的 TUI (Terminal User Interface) 功能通过 Web 浏览器呈现，使用户能够通过浏览器与 AI 编码助手进行交互，同时保留了完整的 Extension UI 功能（Widget、Status Bar、Dialog 等）。

### 1.2 核心目标
- **Web 化**：将 pi-coding-agent 的 TUI 能力迁移到浏览器
- **完整兼容**：支持 pi-coding-agent 的 RPC 协议、Extension UI 协议
- **轻量级**：最小依赖，单文件部署
- **现代化体验**：保留终端风格，但提供更好的 Web 交互体验

### 1.3 技术栈
- **运行时**：Bun (TypeScript/JavaScript 运行时)
- **前端渲染**：xterm.js (终端模拟器)
- **ANSI 处理**：自定义 ANSI 转换函数
- **通信**：WebSocket + stdin/stdout JSONL

## 2. 系统架构

### 2.1 整体架构

```
┌─────────────────────────────────────────────────────────────────┐
│                        浏览器 (Browser)                          │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                      HTML + JavaScript                     │  │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐ │  │
│  │  │ xterm.js    │  │ WebSocket   │  │ UI 组件 (Widget/    │ │  │
│  │  │ (终端渲染)  │  │ (通信层)    │  │  Status/Dialog)     │ │  │
│  │  └─────────────┘  └─────────────┘  └─────────────────────┘ │  │
│  └───────────────────────────────────────────────────────────┘  │
└───────────────────────────────────┬──────────────────────────────┘
                                    │ WebSocket (JSON)
┌───────────────────────────────────▼──────────────────────────────┐
│                      Bun HTTP/WebSocket 服务器                    │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │                    server.ts (主服务器)                      │ │
│  │  ┌───────────┐  ┌──────────────┐  ┌─────────────────────┐  │ │
│  │  │ HTTP 路由 │  │ WebSocket    │  │ RPC 命令映射层      │  │ │
│  │  │ (静态文件)│  │ 连接管理     │  │ (30+ 命令)          │  │ │
│  │  └───────────┘  └──────────────┘  └─────────────────────┘  │ │
│  │                                                            │ │
│  │  ┌──────────────────────────────────────────────────────┐  │ │
│  │  │ lib/ (核心模块)                                      │  │ │
│  │  │  - config.ts          配置管理                       │  │ │
│  │  │  - pi-process.ts      pi 进程管理 (JSONL 解析)       │  │ │
│  │  │  - extension-ui.ts    Extension UI 协议处理          │  │ │
│  │  │  - client-xterm.js    前端 JavaScript               │  │ │
│  │  │  - html-template.ts   HTML 模板                     │  │ │
│  │  └──────────────────────────────────────────────────────┘  │ │
│  └─────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────┬──────────────────────────────┘
                                    │ stdin/stdout (JSONL)
┌───────────────────────────────────▼──────────────────────────────┐
│                    pi-coding-agent (--mode rpc)                  │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │                      RPC Mode Handler                       │ │
│  │  - JSONL 命令解析 (prompt/steer/abort 等)                   │ │
│  │  - Agent 执行引擎                                           │ │
│  │  - Extension UI 请求生成                                    │ │
│  │  - 工具调用 (bash/read/write/subagent 等)                   │ │
│  └─────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────┘
```

### 2.2 组件职责

| 组件 | 职责 |
|------|------|
| `server.ts` | HTTP/WebSocket 服务器、请求路由、命令映射 |
| `lib/pi-process.ts` | 启动和管理 pi 子进程、JSONL 流解析 |
| `lib/extension-ui.ts` | Extension UI 协议处理 (setWidget/setStatus/notify/dialog) |
| `lib/client-xterm.js` | 前端逻辑：xterm.js 终端、WebSocket 通信、UI 渲染 |
| `lib/html-template.ts` | HTML 页面模板（包含 xterm.js 和样式） |
| `lib/config.ts` | 环境变量配置加载 |

## 3. 通信协议

### 3.1 WebSocket 消息类型

#### 服务器 → 客户端

| 类型 | 说明 | 数据字段 |
|------|------|----------|
| `rpc` | pi 进程输出 | `{type:"rpc", data:{...}}` |
| `stdout` | 标准输出 | `{type:"stdout", data:"...", raw:"..."}` |
| `stderr` | 错误输出 | `{type:"stderr", data:"..."}` |
| `exit` | 进程退出 | `{type:"exit", code:number}` |
| `error` | 错误 | `{type:"error", message:"..."}` |
| `ui_update_widgets` | Widget 更新 | `{type:"ui_update_widgets", above:Widget[], below:Widget[]}` |
| `ui_update_status` | 状态栏更新 | `{type:"ui_update_status", status:{key:value}}` |
| `ui_notify` | 通知 | `{type:"ui_notify", message:"...", notifyType:"info\|warning\|error"}` |
| `ui_dialog` | 对话框 | `{type:"ui_dialog", data:{id, method, ...}}` |
| `ui_set_title` | 标题设置 | `{type:"ui_set_title", title:"..."}` |

#### 客户端 → 服务器

| 类型 | 说明 | 数据字段 |
|------|------|----------|
| `prompt` | 发送消息/命令 | `{type:"prompt", message:"..."}` |
| `extension_ui_response` | 对话框响应 | `{type:"extension_ui_response", id:"...", value/confirmed/cancelled}` |

### 3.2 RPC 命令映射

前端支持的所有 RPC 命令（通过 `prompt` 类型发送）：

```javascript
const rpcCommands = {
  prompt: { type: "prompt", message: data.message },
  abort: { type: "abort" },
  get_state: { type: "get_state" },
  get_messages: { type: "get_messages" },
  get_available_models: { type: "get_available_models" },
  set_model: { type: "set_model", provider: data.provider, modelId: data.model },
  set_thinking_level: { type: "set_thinking_level", level: data.level },
  compact: { type: "compact" },
  get_session_stats: { type: "get_session_stats" },
  export_html: { type: "export_html" },
  get_commands: { type: "get_commands" },
  steer: { type: "steer", message: data.message },
  follow_up: { type: "follow_up", message: data.message },
  new_session: { type: "new_session" },
  cycle_model: { type: "cycle_model" },
  cycle_thinking_level: { type: "cycle_thinking_level" },
  set_steering_mode: { type: "set_steering_mode", mode: data.mode },
  set_follow_up_mode: { type: "set_follow_up_mode", mode: data.mode },
  set_auto_compaction: { type: "set_auto_compaction", enabled: data.enabled },
  set_auto_retry: { type: "set_auto_retry", enabled: data.enabled },
  abort_retry: { type: "abort_retry" },
  bash: { type: "bash", command: data.command },
  abort_bash: { type: "abort_bash" },
  switch_session: { type: "switch_session", sessionPath: data.sessionPath },
  fork: { type: "fork", entryId: data.entryId },
  get_fork_messages: { type: "get_fork_messages" },
  get_last_assistant_text: { type: "get_last_assistant_text" },
  set_session_name: { type: "set_session_name", name: data.name },
};
```

## 4. 核心功能模块

### 4.1 终端渲染 (xterm.js)

使用 xterm.js 作为终端模拟器：
- 支持完整的 ANSI 转义序列
- 支持 24-bit RGB 真彩色
- 支持流式输出
- 支持思考模式渲染（灰色斜体）

### 4.2 Extension UI 系统

#### 4.2.1 Widget 系统

Widget 是扩展注册的 UI 组件，支持两种位置：
- `aboveEditor`：编辑器上方
- `belowEditor`：编辑器下方

每个 Widget 包含：
- `key`：唯一标识符
- `lines`：字符串数组，每行一条

#### 4.2.2 Status Bar

状态栏显示扩展注册的状态条目：
- 支持 ANSI 颜色（24-bit RGB）
- 动态更新/清除
- 格式：`key: value`

#### 4.2.3 Dialog 系统

支持四种对话框类型：
- `select`：下拉选择（带超时自动取消）
- `confirm`：是/否确认
- `input`：单行文本输入
- `editor`：多行文本编辑器

### 4.3 斜杠命令处理

所有斜杠命令（`/hotkeys`, `/settings`, `/skill:xxx` 等）都直接透传给 pi 进程，前端不进行任何处理。

pi-coding-agent 支持的斜杠命令：
- **内置命令**：`/settings`, `/model`, `/hotkeys`, `/export`, `/compact`, `/fork`, `/tree` 等
- **技能命令**：`/skill:name`
- **模板命令**：`/template_name`
- **扩展命令**：通过 `pi.registerCommand()` 注册

## 5. 数据流

### 5.1 消息发送流程

```
用户输入消息 → 前端 sendInput()
    ↓
WebSocket 发送 {type: "prompt", message: "..."}
    ↓
服务器接收 → 映射为 pi RPC 命令
    ↓
写入 pi 进程 stdin (JSONL)
    ↓
pi 进程处理 → 生成 response/agent_start/message_update
    ↓
服务器读取 stdout → 解析 JSON → 转发 WebSocket
    ↓
前端 handleMessage() → xterm 渲染 / UI 更新
```

### 5.2 Extension UI 流程

```
pi 进程生成 extension_ui_request (JSON)
    ↓
服务器读取 stdout → 识别 type="extension_ui_request"
    ↓
ExtensionUIHandler.handleRequest()
    ↓
根据 method 分发：
  - setWidget → 更新 widgets Map → 发送 ui_update_widgets
  - setStatus → 更新 statusEntries Map → 发送 ui_update_status
  - notify → 发送 ui_notify
  - select/confirm/input/editor → 发送 ui_dialog
    ↓
前端接收 → 渲染 Widget/Status/Dialog
    ↓
用户操作 → 发送 extension_ui_response
    ↓
服务器转发到 pi 进程 stdin
```

## 6. 配置

### 6.1 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PORT` | 服务器端口 | `8787` |
| `PI_COMMAND` | pi 命令路径 | `pi` |
| `PI_ARGS` | pi 参数 | `--mode rpc` |
| `PI_CWD` | 工作目录 | `process.cwd()` |

### 6.2 示例

```bash
PORT=9000 PI_COMMAND=/usr/local/bin/pi bun run server.ts
PI_CWD=/path/to/project bun run server.ts
```

## 7. 部署

### 7.1 本地开发

```bash
cd pi-tui-web
bun run server.ts
```

### 7.2 生产部署

1. 安装 Bun 运行时
2. 安装 pi-coding-agent (`npm install -g @mariozechner/pi-coding-agent`)
3. 配置 pi (`pi login` 或配置 API Key)
4. 启动服务器

### 7.3 依赖

- **后端**：Bun (内置标准库)
- **前端**：xterm.js (CDN), xterm-addon-fit (CDN)
- **无其他运行时依赖**

## 8. 项目结构

```
pi-tui-web/
├── server.ts              # 主服务器 (154 行)
├── lib/
│   ├── client-xterm.js    # 前端 JavaScript (376 行)
│   ├── config.ts          # 配置管理 (20 行)
│   ├── extension-ui.ts    # Extension UI 处理 (218 行)
│   ├── html-template.ts   # HTML 模板 (193 行)
│   └── pi-process.ts      # pi 进程管理 (128 行)
├── package.json           # 项目配置
└── README.md              # 使用文档
```

## 9. 与 pi-mono 的对应关系

| pi-mono (TUI) | pi-tui-web (Web) | 说明 |
|---------------|------------------|------|
| `ctx.ui.setWidget(key, lines[])` | Widget 区域渲染 | above/below editor |
| `ctx.ui.setStatus(key, text)` | Status Bar | 底部状态栏 |
| `ctx.ui.notify(msg)` | Toast 通知 | 右上角弹出 |
| `ctx.ui.select(...)` | Dialog 弹窗 | 下拉选择 |
| `ctx.ui.confirm(...)` | Dialog 弹窗 | 确认对话框 |
| `ctx.ui.input(...)` | Dialog 弹窗 | 文本输入框 |
| `ctx.ui.editor(...)` | Dialog 弹窗 | 多行编辑器 |
| `tui.showOverlay(...)` | Dialog 覆盖层 | 模态对话框 |
| `TUI.requestRender()` | WebSocket 推送 | 实时更新 |
| `Container.render()` | xterm.js 渲染 | 终端渲染 |

## 10. 已知限制

1. **内置 TUI 命令不工作**：`/settings`, `/hotkeys` 等是 Interactive Mode 专属，RPC 模式下不支持
2. **组件工厂函数不支持**：`setWidget` 只支持字符串数组，不支持 `(tui, theme) => Component`
3. **图像渲染**：目前不支持 Kitty/iTerm2 图像协议

## 11. 未来改进

1. **Widget 支持组件工厂**：通过服务端渲染或自定义组件实现
2. **图像支持**：集成 Canvas 或 WebGL 渲染图像
3. **多会话管理**：支持同时连接多个 pi 实例
4. **主题系统**：支持自定义终端主题
5. **快捷键编辑**：可配置的快捷键映射

## 12. 许可证

MIT
