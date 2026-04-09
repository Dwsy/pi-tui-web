# pi-tui-web 项目上下文

## 项目概述

pi-tui-web 是一个基于 Web 的 [pi-coding-agent](https://github.com/badlogic/pi-mono) 交互界面。它将 pi-coding-agent 的 TUI (Terminal User Interface) 功能通过 Web 浏览器呈现，使用户能够通过浏览器与 AI 编码助手进行交互。

### 核心目标
- **Web 化**：将 pi-coding-agent 的 TUI 能力迁移到浏览器
- **完整兼容**：支持 pi-coding-agent 的 RPC 协议、Extension UI 协议
- **轻量级**：最小依赖，单 Bun 进程部署
- **现代化体验**：保留终端风格，提供 Web 交互体验

### 技术栈
- **运行时**：Bun (TypeScript/JavaScript)
- **前端渲染**：xterm.js (终端模拟器，CDN 加载)
- **ANSI 处理**：自定义 ANSI 转换函数 + ansi-to-html (CDN)
- **通信**：WebSocket + stdin/stdout JSONL

## 项目结构

```
pi-tui-web/
├── server.ts              # 主服务器 (HTTP + WebSocket 路由)
├── lib/
│   ├── config.ts          # 配置管理 (环境变量加载)
│   ├── pi-process.ts      # pi 进程管理 (spawn + JSONL 解析)
│   ├── extension-ui.ts    # Extension UI 协议处理
│   ├── html-template.ts   # HTML 页面模板 (内联)
│   ├── client-xterm.js    # 前端 JavaScript (xterm.js 集成)
│   ├── client.js          # 前端 JavaScript (旧版本，备用)
│   ├── ansi-parser.ts     # ANSI 转义码 → HTML 转换
│   ├── ansi-html.js       # ansi-html 库 (CommonJS 原版)
│   └── ansi-html-browser.js # ansi-html 浏览器兼容版
├── docs/
│   └── design.md          # 详细设计文档
├── package.json           # 项目配置
├── bun.lock               # Bun 锁定文件
└── README.md              # 使用文档
```

## 启动和运行

### 前置条件
1. 安装 [Bun](https://bun.sh/) 运行时
2. 安装 pi-coding-agent: `npm install -g @mariozechner/pi-coding-agent`
3. 配置 pi: `pi login` 或配置 `~/.pi/config.toml`

### 启动命令

```bash
cd pi-tui-web
bun run server.ts
# 或
bun run dev
```

### 访问地址
打开浏览器访问: `http://localhost:8787`

### 环境变量配置

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PORT` | 服务器端口 | `8787` |
| `PI_COMMAND` | pi 命令路径 | `pi` |
| `PI_ARGS` | pi 参数 | `--mode rpc` |
| `PI_CWD` | 工作目录 | `process.cwd()` |

### 示例

```bash
# 自定义端口和 pi 路径
PORT=9000 PI_COMMAND=/usr/local/bin/pi bun run server.ts

# 指定工作目录
PI_CWD=/path/to/project bun run server.ts
```

## 核心架构

### 通信流程

```
浏览器 ←→ WebSocket ←→ Bun 服务器 ←→ stdin/stdout (JSONL) ←→ pi-coding-agent
```

### WebSocket 消息类型

#### 服务器 → 客户端
| 类型 | 说明 |
|------|------|
| `rpc` | pi 进程输出 (JSON 事件) |
| `stdout` | 标准输出 (ANSI 文本) |
| `stderr` | 错误输出 |
| `exit` | 进程退出 |
| `error` | 错误信息 |
| `ui_update_widgets` | Widget 更新 |
| `ui_update_status` | 状态栏更新 |
| `ui_notify` | 通知消息 |
| `ui_dialog` | 对话框请求 |
| `ui_set_title` | 标题设置 |

#### 客户端 → 服务器
| 类型 | 说明 |
|------|------|
| `prompt` | 发送消息/斜杠命令 |
| `extension_ui_response` | 对话框响应 |

### 支持的 RPC 命令 (30+)

服务器支持以下 RPC 命令映射：
- **Prompting**: `prompt`, `steer`, `follow_up`, `abort`, `new_session`
- **State/Model**: `get_state`, `get_messages`, `get_available_models`, `set_model`, `cycle_model`
- **Thinking**: `set_thinking_level`, `cycle_thinking_level`
- **Queue Modes**: `set_steering_mode`, `set_follow_up_mode`
- **Compaction**: `compact`, `set_auto_compaction`
- **Retry**: `set_auto_retry`, `abort_retry`
- **Bash**: `bash`, `abort_bash`
- **Session**: `get_session_stats`, `export_html`, `switch_session`, `fork`, `set_session_name`, `get_commands`

### Extension UI 支持

完全遵循 pi-mono 的 RPC Extension UI 协议：

**Fire-and-Forget** (无需响应):
- `setWidget` - Widget 渲染 (above/below editor)
- `setStatus` - 状态栏条目
- `notify` - 通知 (info/warning/error)
- `setTitle` - 页面标题
- `set_editor_text` - 编辑器文本

**Dialog** (需要响应):
- `select` - 下拉选择 (带超时)
- `confirm` - 确认对话框
- `input` - 文本输入
- `editor` - 多行编辑器

## 开发约定

### 代码风格
- TypeScript 用于后端代码
- 纯 JavaScript (ES5) 用于前端客户端代码 (避免模板字符串转义问题)
- 使用 `var` 而非 `let/const` 在前端代码中 (兼容性考虑)

### 关键注意事项

1. **前端代码必须是纯 JavaScript**
   - `lib/client-xterm.js` 使用 ES5 语法
   - 不使用模板字符串（避免转义问题）
   - 通过 `readFileSync` 在服务端读取并作为静态文件提供

2. **ANSI 颜色处理**
   - 状态栏使用 `ansi-to-html` CDN 库处理 24-bit RGB 颜色
   - xterm.js 原生支持 ANSI 转义序列

3. **斜杠命令**
   - 所有斜杠命令（`/hotkeys`, `/settings`, `/skill:xxx` 等）都直接透传给 pi
   - 前端不拦截任何斜杠命令
   - **注意**：内置 TUI 命令（如 `/settings`, `/hotkeys`）在 RPC 模式下**不支持**，仅 Interactive Mode 支持

4. **WebSocket 连接**
   - 每个 WebSocket 连接对应一个独立的 pi 进程
   - 连接关闭时自动终止 pi 进程

## 已知限制

1. **内置 TUI 命令不工作**：`/settings`, `/hotkeys` 等是 Interactive Mode 专属，RPC 模式下不支持
2. **组件工厂函数不支持**：`setWidget` 只支持字符串数组，不支持 `(tui, theme) => Component`
3. **图像渲染**：目前不支持 Kitty/iTerm2 图像协议

## 调试

### 查看日志

服务器日志包含以下前缀：
- `[RPC]` - pi 进程输出
- `[RPC→]` - 发送到 pi 的命令
- `[ExtUI←]` - 收到的 Extension UI 请求
- `[ExtUI→]` - 发送的 Extension UI 响应
- `[StatusBar]` - 状态栏调试信息
- `[WS]` - WebSocket 消息

### 前端调试

打开浏览器开发者工具 (F12) → Console 标签，查看前端日志。

## 参考文档

- 详细设计文档: `docs/design.md`
- pi-mono 源码: `~/.pi/pi-mono/`
- pi-coding-agent RPC 文档: `~/.pi/pi-mono/packages/coding-agent/docs/rpc.md`
- DeepWiki 查询结果: 通过 `~/.pi/agent/skills/deepwiki` 获取
