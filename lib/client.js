/**
 * 客户端 JavaScript
 * 处理 WebSocket 通信、渲染、Extension UI
 */

// ==================== 全局状态 ====================
const output = document.getElementById("output");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send-btn");
const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const rpcLog = document.getElementById("rpc-log");
const statusBar = document.getElementById("status-bar");
const widgetAbove = document.getElementById("widget-above");
const widgetBelow = document.getElementById("widget-below");
const dialogOverlay = document.getElementById("dialog-overlay");
const dialogBox = document.getElementById("dialog-box");
const toast = document.getElementById("toast");

let ws = null;
let reconnectAttempts = 0;
const MAX_RECONNECT = 10;
let streamingDiv = null;
let activeDialog = null;

// ==================== WebSocket ====================
function connect() {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(protocol + "//" + location.host + "/ws");

  ws.onopen = function() {
    statusDot.className = "dot connected";
    statusText.textContent = "已连接";
    reconnectAttempts = 0;
    sendBtn.disabled = false;
    input.disabled = false;
    input.focus();
  };

  ws.onmessage = function(event) {
    console.log("[WS] 收到消息:", event.data.substring(0, 200));
    try { 
      var msg = JSON.parse(event.data);
      console.log("[WS] 消息类型:", msg.type);
      handleMessage(msg); 
    }
    catch (e) { console.error("解析失败:", e); }
  };

  ws.onclose = function() {
    statusDot.className = "dot error";
    statusText.textContent = "断开";
    sendBtn.disabled = true;
    input.disabled = true;
    endStreaming();
    if (reconnectAttempts < MAX_RECONNECT) {
      reconnectAttempts++;
      setTimeout(connect, Math.min(1000 * Math.pow(2, reconnectAttempts), 30000));
    }
  };
}

function handleMessage(msg) {
  switch (msg.type) {
    case "rpc": handleRpcEvent(msg.data); break;
    case "stdout": appendLine(msg.data, "dim"); break;
    case "stderr": appendLine("[stderr] " + msg.data, "error-msg"); break;
    case "exit":
      endStreaming();
      appendLine("\n═══ 进程已退出 (代码: " + msg.code + ") ═══", "system-msg");
      break;
    case "error": appendLine("[错误] " + msg.message, "error-msg"); break;
    
    // Extension UI
    case "ui_update_widgets": updateWidgets(msg.above, msg.below); break;
    case "ui_update_status": updateStatusBar(msg.status); break;
    case "ui_notify": showToast(msg.message, msg.notifyType); break;
    case "ui_dialog": handleDialog(msg.data); break;
    case "ui_set_title": document.title = msg.title; break;
  }
}

// ==================== RPC 事件 ====================
function handleRpcEvent(data) {
  if (!data || !data.type) return;
  var timestamp = new Date().toLocaleTimeString();
  var logText = "";

  if (data.type === "message_update" && data.assistantMessageEvent) {
    var evt = data.assistantMessageEvent;
    if (evt.type === "text_delta" && evt.delta) {
      appendStreamingContent(evt.delta);
      logText = "text: ..." + evt.delta.slice(-30);
    } else if (evt.type === "thinking_delta" && evt.delta) {
      appendStreamingContent(evt.delta, true);
      logText = "thinking: ..." + evt.delta.slice(-30);
    } else if (evt.type === "text_end" || evt.type === "thinking_end") {
      endStreaming();
    } else if (evt.type === "toolcall_start") {
      endStreaming();
      logText = "🔧 工具: " + (evt.toolCall && evt.toolCall.name ? evt.toolCall.name : "");
    } else if (evt.type === "toolcall_end") {
      logText = "✅ 工具完成";
    } else {
      logText = evt.type;
    }
  } else if (data.type === "agent_start") {
    endStreaming();
    appendLine("\n═══ 🤖 Agent 开始 ═══", "system-msg");
    logText = "🤖 Agent 开始";
  } else if (data.type === "agent_end") {
    endStreaming();
    appendLine("═══ 🏁 Agent 完成 ═══", "system-msg");
    logText = "🏁 Agent 完成 (" + (data.messages ? data.messages.length : 0) + " 条)";
  } else if (data.type === "turn_start") {
    logText = "🔄 回合开始";
  } else if (data.type === "turn_end") {
    endStreaming();
    logText = "✅ 回合结束";
  } else if (data.type === "tool_execution_start") {
    endStreaming();
    appendLine("  🔧 执行: " + data.toolName, "tool-name");
    logText = "🔧 " + data.toolName;
  } else if (data.type === "tool_execution_end") {
    appendLine("  " + (data.isError ? "❌" : "✅") + " " + data.toolName, data.isError ? "error-msg" : "dim");
    logText = (data.isError ? "❌" : "✅") + " " + data.toolName;
  } else if (data.type === "extension_ui_request") {
    logText = "🎨 UI: " + data.method;
  } else {
    logText = data.type;
  }

  if (logText) appendRpcLog("[" + timestamp + "] " + logText);
}

// ==================== ANSI 转 HTML (使用 ansiHTML 库 + 真彩色支持) ====================
function ansiToHtml(text) {
  if (!text) return "";
  
  // 先处理 24-bit 真彩色序列 \x1b[38;2;R;G;Bm 和 \x1b[48;2;R;G;Bm
  text = text.replace(/\x1b\[(38|48);2;(\d+);(\d+);(\d+)m/g, function(match, type, r, g, b) {
    var prop = type === "38" ? "color" : "background-color";
    return '\x00' + prop + ':rgb(' + r + ',' + g + ',' + b + ')\x00';
  });
  
  // 再处理 8-bit 颜色 \x1b[38;5;Nm 和 \x1b[48;5;Nm
  text = text.replace(/\x1b\[(38|48);5;(\d+)m/g, function(match, type, n) {
    var prop = type === "38" ? "color" : "background-color";
    return '\x00' + prop + ':#' + n.toString(16).padStart(6, '0') + '\x00';
  });
  
  // 用 ansiHTML 处理标准 SGR 码
  var escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  
  var html = window.ansiHTML ? window.ansiHTML(escaped) : escaped;
  
  // 替换我们的真彩色占位符为 HTML span
  html = html.replace(/\x00([^:]+):([^;]+)\x00/g, '<span style="$1:$2;">');
  
  return html;
}

// ==================== 渲染 ====================
function appendLine(text, className) {
  if (!className) className = "";
  endStreaming();
  var line = document.createElement("div");
  line.className = "line " + className;
  line.innerHTML = text;
  output.appendChild(line);
  scrollToBottom();
}

function appendStreamingContent(text, isThinking) {
  if (!streamingDiv) {
    streamingDiv = document.createElement("div");
    streamingDiv.className = "line streaming";
    output.appendChild(streamingDiv);
  }
  var span = document.createElement("span");
  if (isThinking) span.className = "thinking";
  span.textContent = text;
  streamingDiv.appendChild(span);
  scrollToBottom();
}

function endStreaming() {
  if (streamingDiv) {
    streamingDiv.classList.remove("streaming");
    streamingDiv = null;
  }
}

function appendRpcLog(text) {
  var line = document.createElement("div");
  line.className = "event";
  line.textContent = text;
  rpcLog.appendChild(line);
  while (rpcLog.children.length > 100) rpcLog.removeChild(rpcLog.firstChild);
  rpcLog.scrollTop = rpcLog.scrollHeight;
}

function scrollToBottom() {
  requestAnimationFrame(function() {
    output.scrollTop = output.scrollHeight;
  });
}

function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ==================== Extension UI ====================

function updateWidgets(above, below) {
  renderWidgetArea(widgetAbove, above || []);
  renderWidgetArea(widgetBelow, below || []);
}

function renderWidgetArea(container, items) {
  if (!items || items.length === 0) {
    container.classList.remove("visible");
    container.innerHTML = "";
    return;
  }
  container.classList.add("visible");
  container.innerHTML = items.map(function(w) {
    return '<div class="widget-section" data-key="' + escapeHtml(w.key) + '">' +
      '<div class="widget-title">' + escapeHtml(w.key) + '</div>' +
      '<div class="widget-content">' + ansiToHtml(w.lines.join("\n")) + '</div>' +
      '</div>';
  }).join("<hr style='border-color:#404040;margin:8px 0;'>");
}

function updateStatusBar(status) {
  console.log("[StatusBar] updateStatusBar called, status:", JSON.stringify(status));
  var entries = Object.entries(status || {});
  console.log("[StatusBar] entries:", entries.length, entries);
  if (entries.length === 0) {
    statusBar.style.display = "none";
    statusBar.innerHTML = "";
    return;
  }
  statusBar.style.display = "flex";
  statusBar.innerHTML = entries.map(function(entry) {
    var k = entry[0];
    var v = entry[1];
    return '<span class="status-entry"><strong>' + escapeHtml(k) + ':</strong> ' + ansiToHtml(v) + '</span>';
  }).join(" | ");
  console.log("[StatusBar] rendered, innerHTML:", statusBar.innerHTML);
}

function showToast(message, type) {
  if (!type) type = "info";
  toast.className = type + " visible";
  toast.textContent = message;
  setTimeout(function() { toast.classList.remove("visible"); }, 5000);
}

// ==================== Dialog ====================

function handleDialog(data) {
  var id = data.id;
  var method = data.method;
  var title = data.title;
  var message = data.message;
  var options = data.options;
  var placeholder = data.placeholder;
  var prefill = data.prefill;
  var timeout = data.timeout;
  
  activeDialog = { id: id, method: method, timeout: timeout };
  
  var html = '<div id="dialog-title">' + escapeHtml(title || "提示") + '</div>';
  if (message) html += '<div id="dialog-message">' + escapeHtml(message) + '</div>';
  
  if (method === "select") {
    html += '<select id="dialog-input">';
    (options || []).forEach(function(o, i) {
      html += '<option value="' + i + '">' + escapeHtml(o) + '</option>';
    });
    html += '</select>';
  } else if (method === "editor") {
    html += '<textarea id="dialog-input" style="min-height:150px;font-family:monospace;">' + escapeHtml(prefill || "") + '</textarea>';
  } else if (method === "input") {
    html += '<input id="dialog-input" type="text" placeholder="' + escapeHtml(placeholder || "") + '" />';
  }
  
  html += '<div id="dialog-buttons">';
  if (method === "confirm") {
    html += '<button class="cancel-btn" onclick="cancelDialog()">取消</button>';
    html += '<button onclick="submitDialog(true)">确定</button>';
  } else {
    html += '<button class="cancel-btn" onclick="cancelDialog()">取消</button>';
    html += '<button onclick="submitDialog()">确定</button>';
  }
  html += '</div>';
  
  dialogBox.innerHTML = html;
  dialogOverlay.classList.add("visible");
  
  setTimeout(function() {
    var inp = document.getElementById("dialog-input");
    if (inp) inp.focus();
  }, 100);
  
  if (timeout) {
    setTimeout(function() { if (activeDialog && activeDialog.id === id) cancelDialog(); }, timeout);
  }
}

function submitDialog(confirmed) {
  if (!activeDialog) return;
  var response = { type: "extension_ui_response", id: activeDialog.id };
  
  if (activeDialog.method === "confirm") {
    response.confirmed = confirmed;
  } else if (activeDialog.method === "select") {
    var select = document.getElementById("dialog-input");
    response.value = select.options[select.selectedIndex].text;
  } else {
    var input = document.getElementById("dialog-input");
    response.value = input ? input.value : "";
  }
  
  ws.send(JSON.stringify(response));
  hideDialog();
  appendRpcLog("📤 UI 响应: " + JSON.stringify(response).slice(0, 60));
}

function cancelDialog() {
  if (activeDialog) {
    ws.send(JSON.stringify({ type: "extension_ui_response", id: activeDialog.id, cancelled: true }));
    hideDialog();
    appendRpcLog("❌ UI 取消: " + activeDialog.id.slice(0, 8));
  }
}

function hideDialog() {
  dialogOverlay.classList.remove("visible");
  activeDialog = null;
}

// ==================== 输入处理 ====================

function sendInput() {
  var text = input.value.trim();
  if (!text || !ws) return;

  // 本地命令（前端自己处理）
  var localCommands = ["help", "clear", "hotkeys"];
  
  if (text.startsWith("/")) {
    var cmd = text.slice(1).split(" ")[0].toLowerCase();
    
    if (localCommands.indexOf(cmd) !== -1) {
      // 前端本地处理
      handleLocalSlash(text);
    } else {
      // 所有其他斜杠命令 → 透传给 pi 处理
      ws.send(JSON.stringify({ type: "prompt", message: text }));
      appendLine("⌨ " + escapeHtml(text), "user-msg");
    }
  } else {
    // 普通消息 → prompt
    ws.send(JSON.stringify({ type: "prompt", message: text }));
    appendLine("➤ " + escapeHtml(text), "user-msg");
  }
  
  input.value = "";
  input.focus();
}

function handleLocalSlash(cmd) {
  var command = cmd.slice(1).split(" ")[0].toLowerCase();

  if (command === "help") {
    appendLine("═══════════════════════════════════════════════════", "system-msg");
    appendLine("  📖 pi-tui-web 命令", "system-msg");
    appendLine("═══════════════════════════════════════════════════", "system-msg");
    appendLine("", "");
    appendLine("  前端命令:", "bold");
    appendLine("    /help     - 显示此帮助", "dim");
    appendLine("    /clear    - 清除屏幕", "dim");
    appendLine("    /hotkeys  - 显示快捷键", "dim");
    appendLine("", "");
    appendLine("  透传给 pi 的命令:", "bold");
    appendLine("    /settings, /models, /thinking, /skill:xxx 等", "dim");
    appendLine("", "");
    appendLine("  直接输入文本将作为 prompt 发送给 Agent", "dim");
    appendLine("", "");
  } else if (command === "clear") {
    output.innerHTML = "";
    appendLine("═══ 屏幕已清除 ═══", "system-msg");
  } else if (command === "hotkeys") {
    showHotkeys();
  } else {
    // 未知前端命令 → 也透传给 pi
    ws.send(JSON.stringify({ type: "prompt", message: cmd }));
    appendLine("⌨ " + escapeHtml(cmd), "user-msg");
  }
}

// ==================== 热键系统 ====================
var HOTKEYS = {
  "Ctrl+C": "中断当前操作",
  "Ctrl+D": "发送 EOF / 优雅退出",
  "Ctrl+L": "清屏",
  "↑ / ↓": "浏览输入历史",
  "Tab": "命令补全",
  "Ctrl+K": "显示/隐藏 RPC 面板",
  "Ctrl+H": "显示热键帮助",
  "Escape": "关闭对话框 / 取消操作",
  "Enter": "发送消息",
  "Shift+Enter": "插入换行"
};

function showHotkeys() {
  appendLine("\n╔════════════════════════════════════════════════════════════╗", "system-msg");
  appendLine("  ⌨️  热键帮助", "system-msg");
  appendLine("╠════════════════════════════════════════════════════════════╣", "system-msg");
  Object.keys(HOTKEYS).forEach(function(key) {
    var desc = HOTKEYS[key];
    var line = "  " + key;
    while (line.length < 18) line += " ";
    appendLine(line + desc, "system-msg");
  });
  appendLine("╚════════════════════════════════════════════════════════════╝\n", "system-msg");
}

// 输入历史
var inputHistory = [];
var historyIndex = -1;
var tempInput = "";

function navigateHistory(direction) {
  if (inputHistory.length === 0) return;

  if (historyIndex === -1) {
    tempInput = input.value;
  }

  historyIndex += direction;

  if (historyIndex >= inputHistory.length) {
    historyIndex = inputHistory.length - 1;
  }
  if (historyIndex < -1) {
    historyIndex = -1;
    input.value = tempInput;
    return;
  }

  if (historyIndex === -1) {
    input.value = tempInput;
  } else {
    input.value = inputHistory[historyIndex];
  }

  setTimeout(function() {
    input.selectionStart = input.selectionEnd = input.value.length;
  }, 0);
}

function saveToHistory(text) {
  if (!text.trim() || text.startsWith("/")) return;
  if (inputHistory.length === 0 || inputHistory[0] !== text) {
    inputHistory.unshift(text);
    if (inputHistory.length > 100) inputHistory.pop();
  }
  historyIndex = -1;
  tempInput = "";
}

// RPC 面板显示状态
var rpcPanelVisible = true;
function toggleRpcPanel() {
  rpcPanelVisible = !rpcPanelVisible;
  var panel = document.getElementById("rpc-panel");
  panel.style.display = rpcPanelVisible ? "flex" : "none";
  appendLine(rpcPanelVisible ? "📡 RPC 面板已显示" : "📡 RPC 面板已隐藏", "system-msg");
}

function clearScreen() {
  output.innerHTML = "";
  appendLine("═══ 屏幕已清除 (Ctrl+L) ═══", "system-msg");
}

sendBtn.addEventListener("click", sendInput);
input.addEventListener("keydown", function(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    saveToHistory(input.value);
    sendInput();
  }
  if (e.key === "Escape" && activeDialog) {
    e.preventDefault();
    cancelDialog();
  }
  if (e.key === "ArrowUp" && !activeDialog) {
    e.preventDefault();
    navigateHistory(1);
  }
  if (e.key === "ArrowDown" && !activeDialog) {
    e.preventDefault();
    navigateHistory(-1);
  }

  // Ctrl 组合键
  if (e.ctrlKey || e.metaKey) {
    switch(e.key.toLowerCase()) {
      case "c":
        e.preventDefault();
        if (activeDialog) {
          cancelDialog();
        } else {
          ws.send(JSON.stringify({ type: "abort" }));
          appendLine("⚠️ 发送中断信号 (Ctrl+C)", "system-msg");
        }
        break;
      case "d":
        e.preventDefault();
        ws.send(JSON.stringify({ type: "send_eof" }));
        appendLine("📤 发送 EOF (Ctrl+D)", "system-msg");
        break;
      case "l":
        e.preventDefault();
        clearScreen();
        break;
      case "k":
        e.preventDefault();
        toggleRpcPanel();
        break;
      case "h":
        e.preventDefault();
        showHotkeys();
        break;
    }
  }
});

dialogOverlay.addEventListener("click", function(e) {
  if (e.target === dialogOverlay) cancelDialog();
});

connect();
setTimeout(function() {
  appendLine("═══════════════════════════════════════════════════", "system-msg");
  appendLine("  🚀 pi-tui-web 已启动", "system-msg");
  appendLine("═══════════════════════════════════════════════════", "system-msg");
  appendLine("", "");
  appendLine("  💡 输入 /help 查看命令", "dim");
  appendLine("  ✨ 支持流式输出 & Extension UI", "dim");
  appendLine("  🎨 setWidget / setStatus / notify / dialog", "dim");
  appendLine("", "");
}, 500);
