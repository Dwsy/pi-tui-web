# pi-tui-web

将 pi-coding-agent 的 TUI 完整渲染到 Web 浏览器。

## 架构

```
┌─────────────────────────────────────────────────────┐
│                  浏览器 (Web UI)                     │
│                                                     │
│  ┌───────────────────────────────────────────────┐  │
│  │  client.js                                    │  │
│  │  ├─ WebSocket 通信                            │  │
│  │  ├─ RPC 事件渲染 (流式文本/thinking/工具)     │  │
│  │  ├─ Extension UI 处理                         │  │
│  │  │   ├─ Widget 渲染 (above/below editor)      │  │
│  │  │   ├─ Status Bar                            │  │
│  │  │   ├─ Toast 通知                            │  │
│  │  │   └─ Dialog (select/confirm/input/editor)  │  │
│  │  └─ 斜杠命令                                  │  │
│  └───────────────────────────────────────────────┘  │
└──────────────────┬──────────────────────────────────┘
                   │ WebSocket
┌──────────────────▼──────────────────────────────────┐
│              Bun 服务器 (server.ts)                  │
│                                                     │
│  ┌───────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │ HTTP 路由 │  │ WebSocket    │  │ RPC 命令映射 │  │
│  │           │  │ 消息分发     │  │ (30+ 命令)   │  │
│  └───────────┘  └──────────────┘  └──────────────┘  │
│                                                     │
│  ┌───────────────────────────────────────────────┐  │
│  │  lib/                                         │  │
│  │  ├─ config.ts          配置管理               │  │
│  │  ├─ ansi-parser.ts     ANSI → HTML 转换       │  │
│  │  ├─ pi-process.ts      pi 进程管理 (JSONL)    │  │
│  │  ├─ extension-ui.ts    Extension UI 协议处理  │  │
│  │  ├─ html-template.ts   HTML 模板              │  │
│  │  └─ client-js.ts       前端 JavaScript        │  │
│  └───────────────────────────────────────────────┘  │
└──────────────────┬──────────────────────────────────┘
                   │ stdin/stdout (JSONL)
┌──────────────────▼──────────────────────────────────┐
│           pi --mode rpc (pi-coding-agent)           │
│                                                     │
│  输出:                                              │
│  ├─ JSONL 事件流 (RPC events)                       │
│  └─ extension_ui_request (Extension UI 请求)        │
│                                                     │
│  输入:                                              │
│  ├─ JSONL 命令 (prompt/abort/get_state 等)          │
│  └─ extension_ui_response (Extension UI 响应)       │
└─────────────────────────────────────────────────────┘
```

## 快速开始

```bash
cd pi-tui-web
bun run server.ts
# 浏览器访问 http://localhost:8787
```

## 配置

| 环境变量 | 说明 | 默认值 |
|----------|------|--------|
| `PORT` | 服务器端口 | `8787` |
| `PI_COMMAND` | pi 命令路径 | `pi` |
| `PI_ARGS` | pi 参数 | `--mode rpc` |
| `PI_CWD` | 工作目录 | `process.cwd()` |

## 支持的 RPC 命令 (30+)

### Prompting
| 命令 | 说明 |
|------|------|
| `prompt` | 发送用户提示 |
| `steer` | 运行时转向消息 |
| `follow_up` | Agent 完成后后续消息 |
| `abort` | 中止操作 |
| `new_session` | 开始新会话 |

### State & Model
| 命令 | 说明 |
|------|------|
| `get_state` | 获取会话状态 |
| `get_messages` | 获取所有消息 |
| `get_available_models` | 列出可用模型 |
| `set_model` | 切换模型 |
| `cycle_model` | 循环模型 |

### Thinking
| 命令 | 说明 |
|------|------|
| `set_thinking_level` | 设置思考级别 |
| `cycle_thinking_level` | 循环思考级别 |

### Queue Modes
| 命令 | 说明 |
|------|------|
| `set_steering_mode` | 转向模式 |
| `set_follow_up_mode` | 后续模式 |

### Compaction & Retry
| 命令 | 说明 |
|------|------|
| `compact` | 手动压缩上下文 |
| `set_auto_compaction` | 自动压缩 |
| `set_auto_retry` | 自动重试 |
| `abort_retry` | 中止重试 |

### Bash
| 命令 | 说明 |
|------|------|
| `bash` | 执行 shell 命令 |
| `abort_bash` | 中止 bash 命令 |

### Session
| 命令 | 说明 |
|------|------|
| `get_session_stats` | 会话统计 |
| `export_html` | 导出 HTML |
| `switch_session` | 切换会话 |
| `fork` | 创建分支 |
| `get_fork_messages` | 获取分支消息 |
| `get_last_assistant_text` | 最后助手文本 |
| `set_session_name` | 设置会话名 |
| `get_commands` | 列出可用命令 |

## Extension UI 支持

完全遵循 pi-mono 的 RPC Extension UI 协议。

### Fire-and-Forget (无需响应)

| 方法 | 说明 |
|------|------|
| `setWidget` | 设置 widget (above/below editor) |
| `setStatus` | 设置状态栏条目 |
| `notify` | 显示通知 (info/warning/error) |
| `setTitle` | 设置页面标题 |
| `set_editor_text` | 设置编辑器文本 |

### Dialog (需要响应)

| 方法 | 请求格式 | 响应格式 |
|------|----------|----------|
| `select` | `{ id, method:"select", title, options[], timeout? }` | `{ id, value }` 或 `{ id, cancelled:true }` |
| `confirm` | `{ id, method:"confirm", title, message, timeout? }` | `{ id, confirmed:true/false }` 或 `{ id, cancelled:true }` |
| `input` | `{ id, method:"input", title, placeholder?, timeout? }` | `{ id, value:"text" }` 或 `{ id, cancelled:true }` |
| `editor` | `{ id, method:"editor", title, prefill? }` | `{ id, value:"text" }` 或 `{ id, cancelled:true }` |

### Widget 渲染

```
┌─────────────────────────────────────────────┐
│  Header (连接状态)                           │
├─────────────────────────────────────────────┤
│  Widget Above (extension)                   │
│  ┌───────────────────────────────────────┐  │
│  │ widget-key: plan-mode                  │  │
│  │ ● Planning... Turn 3                   │  │
│  └───────────────────────────────────────┘  │
├─────────────────────────────────────────────┤
│  主输出区                                    │
│  ➤ 用户消息                                  │
│  🤖 Agent 开始处理                           │
│  流式文本输出... ▋                           │
│  🔧 工具: write file                         │
├─────────────────────────────────────────────┤
│  Widget Below (extension)                   │
│  ┌───────────────────────────────────────┐  │
│  │ widget-key: stats                      │  │
│  │ 5.2k tok | 15s | $0.45                │  │
│  └───────────────────────────────────────┘  │
├─────────────────────────────────────────────┤
│  Status Bar                                 │
│  plan-mode: Turn 3 | mode: plan            │
├─────────────────────────────────────────────┤
│  RPC 事件流面板                              │
│  [14:30:25] 🤖 Agent 开始                   │
│  [14:30:26] text: Hello world               │
│  [14:30:27] 🔧 write                        │
├─────────────────────────────────────────────┤
│  输入框 [/help 查看命令]      [发送]         │
└─────────────────────────────────────────────┘
```

## 文件结构

```
pi-tui-web/
├── server.ts              # 主服务器 (HTTP + WebSocket)
├── lib/
│   ├── config.ts          # 配置管理
│   ├── ansi-parser.ts     # ANSI 转义码 → HTML
│   ├── pi-process.ts      # pi 进程管理 (JSONL 解析)
│   ├── extension-ui.ts    # Extension UI 协议处理
│   ├── html-template.ts   # HTML 页面模板
│   └── client-js.ts       # 前端 JavaScript
├── package.json
└── README.md
```

## 与 pi-mono 的对应关系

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
| `Container.render()` | DOM 操作 | 动态更新 |

## 与 Pico 的区别

| 维度 | Pico | pi-tui-web |
|------|------|------------|
| **实现方式** | React Native 重写 | 直接消费 pi 输出 |
| **通信** | SSE + REST API (pi-server) | WebSocket + stdin/stdout |
| **UI** | 现代化 Web UI | 终端风格 |
| **兼容性** | 需独立开发 UI | 100% 兼容扩展 |
| **部署** | 需要 pi-server | 单个 Bun 进程 |
| **Extension UI** | 通过 pi-server 中转 | 直接处理 |
