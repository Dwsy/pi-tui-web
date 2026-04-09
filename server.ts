/**
 * pi-tui-web 主服务器
 * 将 pi-coding-agent 的 TUI 渲染到 Web
 */

import { loadConfig } from "./lib/config.ts";
import { PiProcess } from "./lib/pi-process.ts";
import { ExtensionUIHandler } from "./lib/extension-ui.ts";
import { HTML_PAGE } from "./lib/html-template.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const config = loadConfig();

// 读取静态文件
const CLIENT_JS = readFileSync(join(process.cwd(), "lib/client-xterm.js"), "utf-8");
const ANSI_HTML_JS = readFileSync(join(process.cwd(), "lib/ansi-html-browser.js"), "utf-8");

// ==================== HTTP 服务器 ====================
const server = Bun.serve({
  port: config.port,
  fetch(req, server) {
    const url = new URL(req.url);

    // WebSocket 升级
    if (url.pathname === "/ws") {
      const upgraded = server.upgrade(req);
      if (upgraded) return undefined;
      return new Response("WebSocket upgrade failed", { status: 400 });
    }

    // HTML 页面
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(HTML_PAGE, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    // 客户端 JS
    if (url.pathname === "/client.js") {
      return new Response(CLIENT_JS, {
        headers: { "Content-Type": "application/javascript; charset=utf-8" },
      });
    }

    // ansi-html 库
    if (url.pathname === "/ansi-html.js") {
      return new Response(ANSI_HTML_JS, {
        headers: { "Content-Type": "application/javascript; charset=utf-8" },
      });
    }

    return new Response("Not Found", { status: 404 });
  },

  websocket: {
    message(ws, message) {
      try {
        const data = JSON.parse(message as string);
        const piProcess = ws.data.piProcess as PiProcess;
        const extUI = ws.data.extUI as ExtensionUIHandler;
        
        // Extension UI 响应 → 转发给 pi 进程
        if (data.type === "extension_ui_response") {
          piProcess.sendInput(JSON.stringify(data));
          console.log(`[ExtUI→] ${data.id?.slice(0, 8)}`);
          return;
        }
        
        // RPC 命令映射
        const rpcCommands: Record<string, any> = {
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
        
        const cmd = rpcCommands[data.type];
        if (cmd) {
          piProcess.sendInput(JSON.stringify(cmd));
          console.log(`[RPC→] ${data.type}`);
        } else {
          console.log("[RPC] 未知命令:", data.type);
        }
      } catch (err) {
        console.error("[RPC] 解析失败:", err);
      }
    },

    open(ws) {
      // 防止重复连接（浏览器刷新时可能快速建立多个连接）
      if (ws.data?.piProcess) {
        console.log("⚠️  忽略重复连接");
        return;
      }
      
      console.log("🔗 WebSocket 客户端连接");
      const piProcess = new PiProcess(config.piCommand, config.piArgs, config.piCwd);
      const extUI = new ExtensionUIHandler((msg) => {
        if (ws.readyState === 1) ws.send(JSON.stringify(msg));
      });
      
      piProcess.start(ws, (msg) => {
        if (msg.type === "rpc" && msg.data?.type === "extension_ui_request") {
          console.log(`[ExtUI←] ${msg.data.method} (${msg.data.id.slice(0, 8)})`);
          extUI.handleRequest(msg.data);
        }
      });
      
      ws.data = { piProcess, extUI };
    },

    close(ws) {
      console.log("🔌 WebSocket 客户端断开");
      const piProcess = ws.data.piProcess as PiProcess;
      const extUI = ws.data.extUI as ExtensionUIHandler;
      if (piProcess) piProcess.stop();
      if (extUI) extUI.dispose();
    },
  },
});

console.log(`
╔═══════════════════════════════════════════════════╗
║                                                   ║
║   🚀  pi-tui-web 已启动                          ║
║                                                   ║
║   📡 地址: http://localhost:${config.port}              ║
║   🔧 pi: ${config.piCommand} ${config.piArgs.join(" ")}                   
║   📁 目录: ${config.piCwd}                         
║                                                   ║
╚═══════════════════════════════════════════════════╝

打开浏览器: http://localhost:${config.port}
`);
