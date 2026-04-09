/**
 * pi-tui-web 客户端 - 使用 xterm.js 渲染
 */

(function() {
  'use strict';

  // 全局状态
  var ws = null;
  var reconnectAttempts = 0;
  var MAX_RECONNECT = 10;
  var term = null;
  var rpcLog = null;
  var statusBarEl = null;
  var activeDialog = null;

  // 斜杠命令
  var SLASH_COMMANDS = ['help', 'clear', 'hotkeys'];

  // 输入历史
  var inputHistory = [];
  var historyIndex = -1;
  var tempInput = '';

  // 热键
  var HOTKEYS = {
    'Ctrl+C': '中断当前操作',
    'Ctrl+D': '发送 EOF',
    'Ctrl+L': '清屏',
    'Ctrl+K': '显示/隐藏 RPC 面板',
    'Ctrl+H': '显示热键帮助',
    'Escape': '关闭对话框',
    'Enter': '发送消息'
  };

  // Widget 和 Status 存储
  var widgets = { above: [], below: [] };
  var statusEntries = {};

  // DOM 元素
  var outputDiv, inputEl, sendBtn, statusDot, statusTextEl;
  var widgetAbove, widgetBelow, dialogOverlay, dialogBox;
  var rpcPanel;

  function init() {
    outputDiv = document.getElementById('output');
    inputEl = document.getElementById('input');
    sendBtn = document.getElementById('send-btn');
    statusDot = document.getElementById('status-dot');
    statusTextEl = document.getElementById('status-text');
    rpcLog = document.getElementById('rpc-log');
    statusBarEl = document.getElementById('status-bar');
    widgetAbove = document.getElementById('widget-above');
    widgetBelow = document.getElementById('widget-below');
    dialogOverlay = document.getElementById('dialog-overlay');
    dialogBox = document.getElementById('dialog-box');
    rpcPanel = document.getElementById('rpc-panel');

    // 初始化 xterm.js 终端
    term = new Terminal({
      convertEol: true,
      fontSize: 14,
      fontFamily: '"JetBrains Mono", "Fira Code", monospace',
      theme: {
        background: '#1e1e1e',
        foreground: '#d4d4d4',
        cursor: '#d4d4d4',
        selectionBackground: '#264f78',
        black: '#000000',
        red: '#cd3131',
        green: '#0dbc79',
        yellow: '#e5e510',
        blue: '#2472c8',
        magenta: '#bc3fbc',
        cyan: '#11a8cd',
        white: '#e5e5e5',
        brightBlack: '#666666',
        brightRed: '#f14c4c',
        brightGreen: '#23d18b',
        brightYellow: '#f5f543',
        brightBlue: '#3b8eea',
        brightMagenta: '#d670d6',
        brightCyan: '#29b8db',
        brightWhite: '#e5e5e5'
      },
      allowProposedApi: true,
      scrollback: 10000
    });

    term.open(outputDiv);

    // 绑定事件
    sendBtn.addEventListener('click', sendInput);
    inputEl.addEventListener('keydown', handleKeyDown);
    dialogOverlay.addEventListener('click', function(e) {
      if (e.target === dialogOverlay) cancelDialog();
    });

    connect();
    showWelcome();
  }

  function connect() {
    var protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(protocol + '//' + location.host + '/ws');

    ws.onopen = function() {
      statusDot.className = 'dot connected';
      statusTextEl.textContent = '已连接';
      reconnectAttempts = 0;
      sendBtn.disabled = false;
      inputEl.disabled = false;
      inputEl.focus();
    };

    ws.onmessage = function(event) {
      try {
        var msg = JSON.parse(event.data);
        handleMessage(msg);
      } catch (e) {
        term.writeln('\r\n[解析失败] ' + e.message);
      }
    };

    ws.onclose = function() {
      statusDot.className = 'dot error';
      statusTextEl.textContent = '断开';
      sendBtn.disabled = true;
      inputEl.disabled = true;

      if (reconnectAttempts < MAX_RECONNECT) {
        reconnectAttempts++;
        var delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000);
        setTimeout(connect, delay);
      }
    };
  }

  function handleMessage(msg) {
    switch (msg.type) {
      case 'rpc':
        handleRpcEvent(msg.data);
        break;
      case 'stdout':
        term.write(msg.raw || msg.data);
        break;
      case 'stderr':
        term.write('\x1b[31m' + (msg.raw || msg.data) + '\x1b[0m');
        break;
      case 'exit':
        term.writeln('\r\n\x1b[33m═══ 进程已退出 (代码: ' + msg.code + ') ═══\x1b[0m');
        break;
      case 'error':
        term.writeln('\x1b[31m[错误] ' + msg.message + '\x1b[0m');
        break;
      case 'ui_update_widgets':
        updateWidgets(msg.above, msg.below);
        break;
      case 'ui_update_status':
        updateStatusBar(msg.status);
        break;
      case 'ui_notify':
        showToast(msg.message, msg.notifyType);
        break;
      case 'ui_dialog':
        showDialog(msg.data);
        break;
      case 'ui_set_title':
        document.title = msg.title;
        break;
    }
  }

  function handleRpcEvent(data) {
    if (!data || !data.type) return;

    if (data.type === 'agent_start') {
      term.writeln('\r\n\x1b[32m═══ Agent 开始 ═══\x1b[0m');
    } else if (data.type === 'agent_end') {
      term.writeln('\x1b[32m═══ Agent 完成 ═══\x1b[0m');
    } else if (data.type === 'message_update' && data.assistantMessageEvent) {
      var evt = data.assistantMessageEvent;
      if (evt.type === 'text_delta' && evt.delta) {
        term.write(evt.delta);
      } else if (evt.type === 'thinking_delta' && evt.delta) {
        term.write('\x1b[2m' + evt.delta + '\x1b[0m');
      }
    } else if (data.type === 'tool_execution_start') {
      term.writeln('\r\n  \x1b[35m🔧 ' + data.toolName + '\x1b[0m');
    } else if (data.type === 'tool_execution_end') {
      term.writeln('  ' + (data.isError ? '\x1b[31m❌\x1b[0m' : '\x1b[32m✅\x1b[0m') + ' ' + data.toolName);
    } else if (data.type === 'extension_ui_request') {
      // Extension UI 请求已在服务器端处理
    }

    appendRpcLog(data.type);
  }

  function sendInput() {
    var text = inputEl.value.trim();
    if (!text || !ws) return;

    if (text.startsWith('/')) {
      var cmd = text.slice(1).split(' ')[0].toLowerCase();
      if (SLASH_COMMANDS.indexOf(cmd) !== -1) {
        handleLocalSlash(text);
      } else {
        ws.send(JSON.stringify({ type: 'prompt', message: text }));
        term.writeln('\r\n\x1b[34m⌨ ' + escapeHtml(text) + '\x1b[0m');
      }
    } else {
      ws.send(JSON.stringify({ type: 'prompt', message: text }));
      term.writeln('\r\n\x1b[34m➤ ' + escapeHtml(text) + '\x1b[0m');
    }

    saveToHistory(text);
    inputEl.value = '';
    inputEl.focus();
  }

  function handleLocalSlash(cmd) {
    var command = cmd.slice(1).split(' ')[0].toLowerCase();
    term.writeln('\r\n\x1b[32m⌨ ' + escapeHtml(cmd) + '\x1b[0m');

    if (command === 'help') {
      term.writeln('');
      term.writeln('可用命令:');
      term.writeln('  /help     - 显示帮助');
      term.writeln('  /clear    - 清屏');
      term.writeln('  /hotkeys  - 显示快捷键');
    } else if (command === 'clear') {
      term.clear();
    } else if (command === 'hotkeys') {
      term.writeln('');
      term.writeln('快捷键:');
      Object.keys(HOTKEYS).forEach(function(key) {
        term.writeln('  ' + key.padEnd(12) + HOTKEYS[key]);
      });
    } else {
      ws.send(JSON.stringify({ type: 'prompt', message: cmd }));
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendInput();
    }
    if (e.key === 'Escape' && activeDialog) {
      e.preventDefault();
      cancelDialog();
    }
    if (e.key === 'ArrowUp' && !activeDialog) {
      e.preventDefault();
      navigateHistory(1);
    }
    if (e.key === 'ArrowDown' && !activeDialog) {
      e.preventDefault();
      navigateHistory(-1);
    }
    if (e.ctrlKey || e.metaKey) {
      switch (e.key.toLowerCase()) {
        case 'c':
          e.preventDefault();
          if (activeDialog) cancelDialog();
          else {
            ws.send(JSON.stringify({ type: 'abort' }));
            term.writeln('\r\n\x1b[33m⚠️ 中断信号\x1b[0m');
          }
          break;
        case 'l':
          e.preventDefault();
          term.clear();
          break;
        case 'k':
          e.preventDefault();
          rpcPanel.style.display = rpcPanel.style.display === 'none' ? 'flex' : 'none';
          break;
        case 'h':
          e.preventDefault();
          handleLocalSlash('/hotkeys');
          break;
      }
    }
  }

  function updateWidgets(above, below) {
    widgets.above = above || [];
    widgets.below = below || [];

    renderWidgetArea(widgetAbove, widgets.above);
    renderWidgetArea(widgetBelow, widgets.below);
  }

  function renderWidgetArea(container, items) {
    if (!items.length) {
      container.style.display = 'none';
      return;
    }
    container.style.display = 'block';
    var html = items.map(function(w) {
      return '<div><strong>' + escapeHtml(w.key) + '</strong><br>' +
        w.lines.map(function(l) { return escapeHtml(l); }).join('<br>') + '</div>';
    }).join('<hr>');
    container.innerHTML = html;
  }

  function updateStatusBar(status) {
    statusEntries = status || {};
    var entries = Object.entries(statusEntries);
    if (!entries.length) {
      statusBarEl.style.display = 'none';
      return;
    }
    statusBarEl.style.display = 'flex';
    statusBarEl.innerHTML = entries.map(function(e) {
      return '<span><strong>' + escapeHtml(e[0]) + ':</strong> ' + e[1] + '</span>';
    }).join(' | ');
  }

  function showToast(message, type) {
    var toast = document.getElementById('toast');
    toast.className = type + ' visible';
    toast.textContent = message;
    setTimeout(function() { toast.classList.remove('visible'); }, 5000);
  }

  function showDialog(data) {
    activeDialog = data;
    var html = '<div id="dialog-title">' + escapeHtml(data.title || '提示') + '</div>';
    if (data.message) html += '<div id="dialog-message">' + escapeHtml(data.message) + '</div>';

    if (data.method === 'select') {
      html += '<select id="dialog-input">';
      (data.options || []).forEach(function(o, i) {
        html += '<option value="' + i + '">' + escapeHtml(o) + '</option>';
      });
      html += '</select>';
    } else if (data.method === 'editor') {
      html += '<textarea id="dialog-input" style="min-height:100px;">' + escapeHtml(data.prefill || '') + '</textarea>';
    } else if (data.method === 'input') {
      html += '<input id="dialog-input" type="text" placeholder="' + escapeHtml(data.placeholder || '') + '" />';
    }

    html += '<div id="dialog-buttons">';
    html += '<button class="cancel-btn" onclick="window.cancelDialog()">取消</button>';
    html += '<button onclick="window.submitDialog()">确定</button>';
    html += '</div>';

    dialogBox.innerHTML = html;
    dialogOverlay.classList.add('visible');
    setTimeout(function() {
      var inp = document.getElementById('dialog-input');
      if (inp) inp.focus();
    }, 100);

    if (data.timeout) {
      setTimeout(function() {
        if (activeDialog && activeDialog.id === data.id) cancelDialog();
      }, data.timeout);
    }
  }

  window.cancelDialog = function() {
    if (activeDialog) {
      ws.send(JSON.stringify({ type: 'extension_ui_response', id: activeDialog.id, cancelled: true }));
    }
    hideDialog();
  };

  window.submitDialog = function(confirmed) {
    if (!activeDialog) return;
    var response = { type: 'extension_ui_response', id: activeDialog.id };

    if (activeDialog.method === 'confirm') {
      response.confirmed = confirmed !== false;
    } else if (activeDialog.method === 'select') {
      var sel = document.getElementById('dialog-input');
      response.value = sel ? sel.options[sel.selectedIndex].text : '';
    } else {
      var inp = document.getElementById('dialog-input');
      response.value = inp ? inp.value : '';
    }

    ws.send(JSON.stringify(response));
    hideDialog();
  };

  function hideDialog() {
    dialogOverlay.classList.remove('visible');
    activeDialog = null;
  }

  function appendRpcLog(text) {
    var line = document.createElement('div');
    line.className = 'event';
    line.textContent = '[' + new Date().toLocaleTimeString() + '] ' + text;
    rpcLog.appendChild(line);
    while (rpcLog.children.length > 100) rpcLog.removeChild(rpcLog.firstChild);
    rpcLog.scrollTop = rpcLog.scrollHeight;
  }

  function showWelcome() {
    term.writeln('');
    term.writeln('\x1b[32m═══════════════════════════════════════════════════\x1b[0m');
    term.writeln('  \x1b[1m🚀 pi-tui-web 已启动\x1b[0m');
    term.writeln('\x1b[32m═══════════════════════════════════════════════════\x1b[0m');
    term.writeln('');
    term.writeln('  💡 输入 /help 查看命令');
    term.writeln('  ✨ 使用 xterm.js 完整 ANSI 支持');
    term.writeln('');
  }

  function saveToHistory(text) {
    if (!text.trim() || text.startsWith('/')) return;
    if (!inputHistory.length || inputHistory[0] !== text) {
      inputHistory.unshift(text);
      if (inputHistory.length > 100) inputHistory.pop();
    }
    historyIndex = -1;
    tempInput = '';
  }

  function navigateHistory(dir) {
    if (!inputHistory.length) return;
    if (historyIndex === -1) tempInput = inputEl.value;
    historyIndex += dir;
    if (historyIndex >= inputHistory.length) historyIndex = inputHistory.length - 1;
    if (historyIndex < -1) {
      historyIndex = -1;
      inputEl.value = tempInput;
      return;
    }
    inputEl.value = historyIndex === -1 ? tempInput : inputHistory[historyIndex];
  }

  function escapeHtml(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
