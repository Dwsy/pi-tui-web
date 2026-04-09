/**
 * HTML 前端模板
 */

export const HTML_PAGE = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="icon" type="image/svg+xml" href="https://pi.dev/logo.svg">
  <link rel="icon" type="image/svg+xml" href="https://pi.dev/logo.svg" sizes="any">
  <title>pi-tui-web</title>
  <!-- xterm.js -->
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/xterm@5.3.0/css/xterm.css">
  <script src="https://cdn.jsdelivr.net/npm/xterm@5.3.0/lib/xterm.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/xterm-addon-fit@0.8.0/lib/xterm-addon-fit.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'JetBrains Mono', 'Fira Code', monospace;
      background: #1e1e1e;
      color: #d4d4d4;
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    #header {
      background: #2d2d2d;
      padding: 8px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #404040;
      font-size: 13px;
      flex-shrink: 0;
    }
    #header-controls {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    #header-controls select {
      background: #1e1e1e;
      border: 1px solid #404040;
      border-radius: 4px;
      padding: 4px 8px;
      color: #d4d4d4;
      font-size: 12px;
      cursor: pointer;
      outline: none;
    }
    #header-controls select:hover {
      border-color: #60a5fa;
    }
    #header-controls select:focus {
      border-color: #3b82f6;
    }
    #header .dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: #ef4444; transition: background 0.3s;
    }
    #header .dot.connected { background: #22c55e; }
    #header .dot.error { background: #ef4444; }
    #main {
      flex: 1; display: flex; flex-direction: column;
      overflow: hidden; min-height: 0;
    }
    #output {
      flex: 1; overflow-y: auto; padding: 12px;
      font-size: 14px; line-height: 1.6; min-height: 0;
    }
    #output .line {
      min-height: 22px; white-space: pre-wrap; word-break: break-word;
    }
    #output .line.streaming::after {
      content: "▋"; animation: blink 1s infinite; color: #3b82f6;
    }
    @keyframes blink { 0%, 50% { opacity: 1; } 51%, 100% { opacity: 0; } }
    
    /* Widget */
    #widget-above, #widget-below {
      background: #252526; border: 1px solid #404040; border-radius: 4px;
      padding: 8px 12px; margin: 4px 12px; font-size: 12px; color: #9ca3af;
      display: none;
    }
    #widget-above.visible, #widget-below.visible { display: block; }
    #widget-above .widget-title, #widget-below .widget-title {
      color: #6b7280; font-size: 11px; margin-bottom: 4px; text-transform: uppercase;
    }
    #widget-above .widget-content, #widget-below .widget-content {
      white-space: pre-wrap; line-height: 1.5;
    }
    
    /* Status Bar */
    #status-bar {
      background: #2d2d2d; border-top: 1px solid #404040;
      padding: 4px 12px; font-size: 11px; color: #9ca3af;
      display: flex; gap: 12px; flex-shrink: 0; min-height: 24px;
    }
    
    /* RPC Panel */
    #rpc-panel {
      background: #252526; border-top: 1px solid #404040;
      height: 180px; flex-shrink: 0; display: flex; flex-direction: column;
    }
    #rpc-panel h4 {
      color: #6b7280; padding: 6px 12px; font-weight: normal;
      font-size: 12px; border-bottom: 1px solid #404040;
    }
    #rpc-log {
      flex: 1; overflow-y: auto; padding: 6px 12px;
      font-size: 11px; color: #9ca3af; line-height: 1.5;
    }
    #rpc-log .event { padding: 2px 0; }

    /* Notification Panel */
    #notify-panel {
      background: #252526; border-top: 1px solid #404040;
      max-height: 150px; flex-shrink: 0; display: none; flex-direction: column;
    }
    #notify-panel.visible { display: flex; }
    #notify-panel h4 {
      color: #6b7280; padding: 6px 12px; font-weight: normal;
      font-size: 12px; border-bottom: 1px solid #404040;
      display: flex; justify-content: space-between; align-items: center;
    }
    #notify-panel h4 .clear-btn {
      background: none; border: 1px solid #404040; border-radius: 3px;
      color: #9ca3af; padding: 2px 8px; cursor: pointer; font-size: 11px;
    }
    #notify-panel h4 .clear-btn:hover { background: #404040; }
    #notify-log {
      flex: 1; overflow-y: auto; padding: 6px 12px;
      font-size: 12px; line-height: 1.5;
    }
    #notify-log .notify-item {
      padding: 4px 8px; margin-bottom: 4px; border-radius: 3px;
      border-left: 3px solid transparent;
    }
    #notify-log .notify-item.info {
      background: #1e3a5f; border-left-color: #3b82f6; color: #93c5fd;
    }
    #notify-log .notify-item.warning {
      background: #451a03; border-left-color: #eab308; color: #fde047;
    }
    #notify-log .notify-item.error {
      background: #450a0a; border-left-color: #ef4444; color: #fca5a5;
    }
    #notify-log .notify-time {
      color: #6b7280; font-size: 10px; margin-right: 8px;
    }
    
    /* Input */
    #input-area {
      background: #2d2d2d; border-top: 1px solid #404040;
      padding: 8px 12px; display: flex; gap: 8px;
      position: relative;
    }

    /* Autocomplete Popover */
    #autocomplete-popover {
      position: absolute;
      bottom: 100%;
      left: 12px;
      background: #252526;
      border: 1px solid #404040;
      border-radius: 6px;
      max-height: 200px;
      overflow-y: auto;
      min-width: 300px;
      max-width: 500px;
      display: none;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      z-index: 1000;
    }
    #autocomplete-popover.visible {
      display: block;
    }
    #autocomplete-popover .cmd-item {
      padding: 6px 12px;
      cursor: pointer;
      border-bottom: 1px solid #333;
      font-size: 13px;
    }
    #autocomplete-popover .cmd-item:hover,
    #autocomplete-popover .cmd-item.active {
      background: #264f78;
    }
    #autocomplete-popover .cmd-item .cmd-name {
      color: #4ec9b0;
      font-family: 'JetBrains Mono', monospace;
    }
    #autocomplete-popover .cmd-item .cmd-desc {
      color: #9ca3af;
      margin-left: 8px;
      font-size: 12px;
    }
    #input {
      flex: 1; background: #1e1e1e; border: 1px solid #404040;
      border-radius: 4px; padding: 8px 12px; color: #d4d4d4;
      font-family: inherit; font-size: 14px; outline: none;
    }
    #input:focus { border-color: #3b82f6; }
    #send-btn {
      background: #3b82f6; border: none; border-radius: 4px;
      padding: 8px 16px; color: white; font-size: 14px; cursor: pointer;
    }
    #send-btn:hover { background: #2563eb; }
    #send-btn:disabled { background: #6b7280; cursor: not-allowed; }
    
    /* Dialog */
    #dialog-overlay {
      position: fixed; top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(0,0,0,0.7); display: none;
      align-items: center; justify-content: center; z-index: 1000;
    }
    #dialog-overlay.visible { display: flex; }
    #dialog-box {
      background: #252526; border: 1px solid #404040; border-radius: 8px;
      padding: 20px; max-width: 500px; width: 90%;
      max-height: 80vh; overflow-y: auto;
    }
    #dialog-title { color: #d4d4d4; font-size: 16px; font-weight: bold; margin-bottom: 12px; }
    #dialog-message { color: #9ca3af; font-size: 14px; margin-bottom: 16px; }
    #dialog-input {
      width: 100%; background: #1e1e1e; border: 1px solid #404040;
      border-radius: 4px; padding: 8px 12px; color: #d4d4d4;
      font-family: inherit; font-size: 14px; margin-bottom: 12px;
    }
    #dialog-buttons { display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px; }
    #dialog-buttons button {
      background: #3b82f6; border: none; border-radius: 4px;
      padding: 8px 16px; color: white; cursor: pointer;
    }
    #dialog-buttons button.cancel-btn { background: #6b7280; }

    /* Option List for select dialog */
    #dialog-options {
      display: flex; flex-direction: column; gap: 4px;
      margin-bottom: 16px; max-height: 40vh; overflow-y: auto;
    }
    #dialog-options .opt-item {
      background: #1e1e1e; border: 1px solid #404040;
      border-radius: 6px; padding: 12px 16px;
      cursor: pointer; transition: all 0.15s;
      display: flex; align-items: center; gap: 12px;
    }
    #dialog-options .opt-item:hover {
      background: #2a3a4f; border-color: #3b82f6;
    }
    #dialog-options .opt-item.active {
      background: #264f78; border-color: #3b82f6;
      box-shadow: 0 0 0 1px #3b82f6;
    }
    #dialog-options .opt-index {
      color: #6b7280; font-size: 12px; min-width: 24px;
    }
    #dialog-options .opt-text {
      color: #d4d4d4; font-size: 14px; flex: 1;
    }
    #dialog-options .opt-item.active .opt-text {
      color: #60a5fa; font-weight: 500;
    }
    #dialog-options .opt-check {
      color: #22c55e; font-size: 16px; opacity: 0;
    }
    #dialog-options .opt-item.active .opt-check {
      opacity: 1;
    }
    
    /* Toast */
    #toast {
      position: fixed; top: 60px; right: 20px; background: #252526;
      border: 1px solid #404040; border-radius: 6px; padding: 12px 16px;
      color: #d4d4d4; display: none; z-index: 1001;
    }
    #toast.visible { display: block; }
    #toast.info { border-left: 3px solid #3b82f6; }
    #toast.warning { border-left: 3px solid #eab308; }
    #toast.error { border-left: 3px solid #ef4444; }
    
    .system-msg { color: #22c55e; }
    .user-msg { color: #3b82f6; font-weight: bold; }
    .error-msg { color: #ef4444; }
    .thinking { color: #6b7280; font-style: italic; }
    .tool-name { color: #a855f7; }
    .dim { opacity: 0.6; }
  </style>
</head>
<body>
  <div id="header">
    <div style="font-weight: bold;">🚀 pi-tui-web</div>
    <div id="header-controls">
      <select id="model-select" title="切换模型">
        <option value="">加载中...</option>
      </select>
      <select id="thinking-select" title="思考等级">
        <option value="off">Off</option>
        <option value="low">Low</option>
        <option value="medium" selected>Medium</option>
        <option value="high">High</option>
        <option value="xhigh">X-High</option>
      </select>
      <div class="status">
        <span id="status-text">连接中...</span>
        <div id="status-dot" class="dot"></div>
      </div>
    </div>
  </div>

  <div id="main">
    <div id="widget-above"></div>
    <div id="output"></div>
    <div id="widget-below"></div>
    
    <div id="status-bar"></div>
    
    <div id="rpc-panel">
      <h4>📡 RPC 事件流</h4>
      <div id="rpc-log"></div>
    </div>
    
    <div id="notify-panel">
      <h4>
        🔔 通知
        <button class="clear-btn" onclick="window.clearNotifications()">清除</button>
      </h4>
      <div id="notify-log"></div>
    </div>
  </div>

  <div id="input-area">
    <input id="input" type="text" placeholder="输入消息 (Tab 补全, Enter 发送)..." autocomplete="off" autofocus />
    <button id="send-btn">发送</button>
    <div id="autocomplete-popover"></div>
  </div>

  <div id="dialog-overlay"><div id="dialog-box"></div></div>
  <div id="toast"></div>

  <script src="/client.js"></script>
</body>
</html>`;
