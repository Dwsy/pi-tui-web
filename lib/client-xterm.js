/**
 * pi-tui-web 客户端 - 使用 xterm.js 渲染终端
 */
(function() {
  'use strict';

  var ws = null;
  var reconnectAttempts = 0;
  var MAX_RECONNECT = 10;
  var term = null;
  var rpcLog = null;
  var notifyPanel = null;
  var notifyLog = null;
  var statusBarEl = null;
  var activeDialog = null;

  // 模型相关
  var modelsLoaded = false;
  var currentModelKey = null;

  // 斜杠命令补全
  var availableCommands = []; // 从 get_commands 获取
  var commandsLoaded = false;

  var inputHistory = [];
  var historyIndex = -1;
  var tempInput = '';

  var widgets = { above: [], below: [] };
  var statusEntries = {};

  var outputDiv, inputEl, sendBtn, statusDot, statusTextEl;
  var modelSelect, thinkingSelect;
  var widgetAbove, widgetBelow, dialogOverlay, dialogBox, rpcPanel;
  var autocompletePopover;

  // 补全状态
  var activeMatches = [];
  var activeIndex = -1;

  function init() {
    outputDiv = document.getElementById('output');
    inputEl = document.getElementById('input');
    sendBtn = document.getElementById('send-btn');
    statusDot = document.getElementById('status-dot');
    statusTextEl = document.getElementById('status-text');
    modelSelect = document.getElementById('model-select');
    thinkingSelect = document.getElementById('thinking-select');
    rpcLog = document.getElementById('rpc-log');
    statusBarEl = document.getElementById('status-bar');
    widgetAbove = document.getElementById('widget-above');
    widgetBelow = document.getElementById('widget-below');
    dialogOverlay = document.getElementById('dialog-overlay');
    dialogBox = document.getElementById('dialog-box');
    rpcPanel = document.getElementById('rpc-panel');
    autocompletePopover = document.getElementById('autocomplete-popover');
    notifyPanel = document.getElementById('notify-panel');
    notifyLog = document.getElementById('notify-log');

    // 初始化 xterm.js 终端
    term = new Terminal({
      convertEol: true,
      fontSize: 14,
      fontFamily: '"JetBrains Mono", "Fira Code", monospace',
      theme: {
        background: '#1e1e1e',
        foreground: '#d4d4d4',
        cursor: '#d4d4d4',
        selectionBackground: '#264f78'
      },
      scrollback: 10000,
      cursorBlink: true
    });
    term.open(outputDiv);

    sendBtn.addEventListener('click', sendInput);
    inputEl.addEventListener('keydown', handleKeyDown);
    inputEl.addEventListener('input', handleInputChange);
    modelSelect.addEventListener('change', handleModelChange);
    thinkingSelect.addEventListener('change', handleThinkingChange);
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
      
      // 连接建立后加载数据
      loadCommands();
      loadState();
      loadAvailableModels();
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
        setTimeout(connect, Math.min(1000 * Math.pow(2, reconnectAttempts), 30000));
      }
    };
  }

  function handleMessage(msg) {
    switch (msg.type) {
      case 'rpc': handleRpcEvent(msg.data); break;
      case 'stdout': term.write(msg.raw || msg.data); break;
      case 'stderr': term.write('\x1b[31m' + (msg.raw || msg.data) + '\x1b[0m'); break;
      case 'exit':
        term.writeln('\r\n\x1b[33m═══ 进程已退出 (代码: ' + msg.code + ') ═══\x1b[0m');
        break;
      case 'error': term.writeln('\x1b[31m[错误] ' + msg.message + '\x1b[0m'); break;
      case 'ui_update_widgets': updateWidgets(msg.above, msg.below); break;
      case 'ui_update_status': updateStatusBar(msg.status); break;
      case 'ui_notify': showToast(msg.message, msg.notifyType); break;
      case 'ui_dialog': showDialog(msg.data); break;
      case 'ui_set_title': document.title = msg.title; break;
      default:
        // 未知事件类型，记录到终端以便调试
        term.writeln('\r\n\x1b[33m[未知事件] ' + escapeHtml(msg.type) + '\x1b[0m');
        console.log('[未知事件]', msg);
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
      if (evt.type === 'text_delta' && evt.delta) term.write(evt.delta);
      else if (evt.type === 'thinking_delta' && evt.delta) term.write('\x1b[2m' + evt.delta + '\x1b[0m');
    } else if (data.type === 'tool_execution_start') {
      term.writeln('\r\n  \x1b[35m🔧 ' + data.toolName + '\x1b[0m');
    } else if (data.type === 'tool_execution_end') {
      term.writeln('  ' + (data.isError ? '\x1b[31m❌\x1b[0m' : '\x1b[32m✅\x1b[0m') + ' ' + data.toolName);
    } else if (data.type === 'message_start' && data.message) {
      // 处理自定义消息开始
      var msg = data.message;
      if (msg.role === 'custom' && msg.customType) {
        // custom 类型消息（如 memory-distill, role-notify 等）
        if (msg.content) {
          term.writeln('\r\n\x1b[36m━━━ ' + msg.customType + ' ━━━\x1b[0m');
          term.writeln(msg.content);
        }
      } else if (msg.role === 'user' || msg.role === 'assistant') {
        // 用户/助手消息开始
        var content = '';
        if (typeof msg.content === 'string') {
          content = msg.content;
        } else if (Array.isArray(msg.content)) {
          // 数组格式：[{type: "text", text: "..."}, ...]
          for (var ci = 0; ci < msg.content.length; ci++) {
            if (msg.content[ci].type === 'text') {
              content += msg.content[ci].text;
            }
          }
        }
        if (content) {
          if (msg.role === 'user') {
            term.writeln('\r\n\x1b[34m➤ \x1b[1m[用户]\x1b[0m');
            term.writeln(content);
          } else {
            term.writeln('\r\n\x1b[32m\x1b[1m[助手]\x1b[0m');
            term.write(content);
          }
        }
      }
    } else if (data.type === 'message_end' && data.message) {
      // custom 消息结束（已在 start 时渲染，这里可以忽略）
    } else if (data.type === 'response' && data.command === 'get_commands') {
      // 处理命令列表响应
      handleCommandsResponse(data);
    } else if (data.type === 'response' && data.command === 'get_state') {
      // 处理状态响应（模型信息）
      handleStateResponse(data);
    } else if (data.type === 'response' && data.command === 'get_available_models') {
      // 处理可用模型列表
      handleModelsResponse(data);
    }
    appendRpcLog(data.type);
  }

  function handleCommandsResponse(data) {
    if (data.success && data.data && data.data.commands) {
      availableCommands = data.data.commands.map(function(cmd) {
        return { name: cmd.name, description: cmd.description || '' };
      });
      commandsLoaded = true;
      console.log('[Commands] 已加载 ' + availableCommands.length + ' 个命令');
    } else {
      console.log('[Commands] 获取命令列表失败');
    }
  }

  function handleInputChange() {
    var text = inputEl.value;
    if (text.startsWith('/')) {
      var spaceIndex = text.indexOf(' ');
      
      if (spaceIndex !== -1) {
        // 有空格表示命令已输入完成，后续是参数，隐藏补全
        hideAutocomplete();
        return;
      }
      
      var cmdPrefix = text.slice(1).toLowerCase();
      
      if (cmdPrefix) {
        activeMatches = availableCommands.filter(function(cmd) {
          return cmd.name.toLowerCase().indexOf(cmdPrefix) === 0;
        });
        
        if (activeMatches.length > 0) {
          activeIndex = 0;
          showAutocompletePopover();
        } else {
          hideAutocomplete();
        }
      } else {
        // 只输入了 "/" 没有任何前缀，显示所有命令
        activeMatches = availableCommands.slice();
        activeIndex = 0;
        showAutocompletePopover();
      }
    } else {
      hideAutocomplete();
    }
  }

  function sendInput() {
    var text = inputEl.value.trim();
    if (!text || !ws) return;
    // 所有消息（包括斜杠命令）都直接透传给 pi
    ws.send(JSON.stringify({ type: 'prompt', message: text }));
    term.writeln('\r\n\x1b[34m➤ ' + escapeHtml(text) + '\x1b[0m');
    saveToHistory(text);
    inputEl.value = '';
    inputEl.focus();
  }


  function handleKeyDown(e) {
    if (e.key === 'Escape') {
      if (activeDialog) { e.preventDefault(); cancelDialog(); }
      else if (activeMatches.length > 0) { e.preventDefault(); hideAutocomplete(); }
    }
    // 对话框打开时的上下箭头导航
    if (e.key === 'ArrowUp') {
      if (activeDialog && activeDialog.method === 'select') {
        e.preventDefault();
        navigateDialogOptions(-1);
      } else if (activeMatches.length > 0 && autocompletePopover.classList.contains('visible')) {
        e.preventDefault();
        navigateAutocomplete(-1);
      } else if (!activeDialog) {
        e.preventDefault();
        navigateHistory(1);
      }
    }
    if (e.key === 'ArrowDown') {
      if (activeDialog && activeDialog.method === 'select') {
        e.preventDefault();
        navigateDialogOptions(1);
      } else if (activeMatches.length > 0 && autocompletePopover.classList.contains('visible')) {
        e.preventDefault();
        navigateAutocomplete(1);
      } else if (!activeDialog) {
        e.preventDefault();
        navigateHistory(-1);
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // 如果对话框打开且是 select 类型，确认选择
      if (activeDialog && activeDialog.method === 'select') {
        window.submitDialog();
      } else if (activeDialog && activeDialog.method === 'confirm') {
        window.submitDialog(true);
      } else if (activeMatches.length > 0 && activeIndex >= 0) {
        selectCommand(activeIndex);
      } else {
        sendInput();
      }
    }
    if (e.key === 'Tab' && !activeDialog) {
      e.preventDefault();
      completeInput();
    }
    if (e.ctrlKey || e.metaKey) {
      switch(e.key.toLowerCase()) {
        case 'c': e.preventDefault();
          if (activeDialog) cancelDialog();
          else if (activeMatches.length > 0) hideAutocomplete();
          else { ws.send(JSON.stringify({ type: 'abort' })); term.writeln('\r\n\x1b[33m⚠️ 中断\x1b[0m'); }
          break;
        case 'l': e.preventDefault(); term.clear(); break;
        case 'k': e.preventDefault();
          rpcPanel.style.display = rpcPanel.style.display === 'none' ? 'flex' : 'none';
          break;
      }
    }
  }

  // 斜杠命令补全
  function completeInput() {
    var text = inputEl.value;
    if (!text.startsWith('/')) {
      hideAutocomplete();
      return;
    }
    
    var spaceIndex = text.indexOf(' ');
    var cmdPart, argPart;
    
    if (spaceIndex !== -1) {
      // 有参数部分：/role list
      cmdPart = text.slice(1, spaceIndex).toLowerCase();
      argPart = text.slice(spaceIndex); // 包含空格和参数 " list"
    } else {
      // 只有命令部分：/role
      cmdPart = text.slice(1).toLowerCase();
      argPart = '';
    }
    
    if (!cmdPart) {
      hideAutocomplete();
      return;
    }
    
    // 查找匹配的命令
    activeMatches = availableCommands.filter(function(cmd) {
      return cmd.name.toLowerCase().indexOf(cmdPart) === 0;
    });
    
    if (activeMatches.length === 0) {
      hideAutocomplete();
      return;
    }
    
    if (activeMatches.length === 1) {
      // 完全匹配 - 保留参数部分
      inputEl.value = '/' + activeMatches[0].name + (argPart || ' ');
      hideAutocomplete();
    } else {
      // 多个匹配 - 显示 popover
      activeIndex = 0;
      showAutocompletePopover();
    }
  }

  function showAutocompletePopover() {
    if (activeMatches.length === 0) {
      hideAutocomplete();
      return;
    }
    
    var html = activeMatches.map(function(cmd, idx) {
      var activeClass = idx === activeIndex ? ' active' : '';
      return '<div class="cmd-item' + activeClass + '" data-index="' + idx + '">' +
        '<span class="cmd-name">/' + escapeHtml(cmd.name) + '</span>' +
        (cmd.description ? '<span class="cmd-desc">' + escapeHtml(cmd.description) + '</span>' : '') +
        '</div>';
    }).join('');
    
    autocompletePopover.innerHTML = html;
    autocompletePopover.classList.add('visible');
    
    // 绑定点击事件
    var items = autocompletePopover.querySelectorAll('.cmd-item');
    for (var i = 0; i < items.length; i++) {
      items[i].addEventListener('click', (function(idx) {
        return function() { selectCommand(idx); };
      })(i));
    }
  }

  function hideAutocomplete() {
    autocompletePopover.classList.remove('visible');
    activeMatches = [];
    activeIndex = -1;
  }

  function selectCommand(index) {
    if (index >= 0 && index < activeMatches.length) {
      var text = inputEl.value;
      var spaceIndex = text.indexOf(' ');
      var argPart = spaceIndex !== -1 ? text.slice(spaceIndex) : '';
      inputEl.value = '/' + activeMatches[index].name + (argPart || ' ');
      inputEl.focus();
    }
    hideAutocomplete();
  }

  function navigateAutocomplete(direction) {
    if (activeMatches.length === 0) return;
    
    activeIndex += direction;
    if (activeIndex >= activeMatches.length) activeIndex = 0;
    if (activeIndex < 0) activeIndex = activeMatches.length - 1;
    
    // 更新高亮
    var items = autocompletePopover.querySelectorAll('.cmd-item');
    for (var i = 0; i < items.length; i++) {
      if (i === activeIndex) {
        items[i].classList.add('active');
        items[i].scrollIntoView({ block: 'nearest' });
      } else {
        items[i].classList.remove('active');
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
    if (!items.length) { container.style.display = 'none'; return; }
    container.style.display = 'block';
    container.innerHTML = items.map(function(w) {
      return '<div><strong>' + escapeHtml(w.key) + '</strong><br>' +
        w.lines.map(function(l) { return escapeHtml(l); }).join('<br>') + '</div>';
    }).join('<hr>');
  }

  function updateStatusBar(status) {
    console.log('[StatusBar] updateStatusBar called');
    console.log('[StatusBar] raw status:', status);
    statusEntries = status || {};
    var entries = Object.entries(statusEntries);
    console.log('[StatusBar] entries count:', entries.length);
    
    // 调试：打印原始数据
    entries.forEach(function(e) {
      console.log('[StatusBar] key:', e[0], 'val type:', typeof e[1], 'val length:', (e[1]||'').length);
      console.log('[StatusBar] val char codes:', Array.from(e[1]||'').map(function(c){ return c.charCodeAt(0); }).slice(0, 20));
    });
    
    if (!entries.length) {
      statusBarEl.style.display = 'none';
      statusBarEl.innerHTML = '';
      return;
    }
    statusBarEl.style.display = 'flex';
    statusBarEl.innerHTML = entries.map(function(e) {
      var key = escapeHtml(e[0]);
      var val = e[1] || '';
      // 检查是否包含 ANSI 转义序列 (ESC = char code 27 = 0x1b)
      var hasAnsi = false;
      for (var k = 0; k < val.length; k++) {
        if (val.charCodeAt(k) === 27) { hasAnsi = true; break; }
      }
      console.log('[StatusBar] hasAnsi:', hasAnsi, 'for key:', e[0]);
      if (hasAnsi) {
        val = ansiToHtml(val);
        console.log('[StatusBar] converted HTML:', val);
      } else {
        val = escapeHtml(val);
      }
      return '<span><strong>' + key + ':</strong> ' + val + '</span>';
    }).join(' | ');
    console.log('[StatusBar] final innerHTML:', statusBarEl.innerHTML);
  }

  // 自定义 ANSI 转 HTML，支持 24-bit RGB 颜色
  function ansiToHtml(text) {
    var result = '';
    var i = 0;
    var currentStyle = '';
    
    while (i < text.length) {
      if (text.charCodeAt(i) === 27 && i + 1 < text.length && text[i+1] === '[') {
        // 找到 ANSI 转义序列 \x1b[
        var j = i + 2;
        var codeStr = '';
        while (j < text.length && text[j] !== 'm') {
          codeStr += text[j];
          j++;
        }
        if (j < text.length && text[j] === 'm') {
          var codes = codeStr.split(';').map(Number);
          // 处理 24-bit RGB 颜色: 38;2;R;G;B (前景) 或 48;2;R;G;B (背景)
          if (codes.length >= 5 && (codes[0] === 38 || codes[0] === 48) && codes[1] === 2) {
            var r = codes[2], g = codes[3], b = codes[4];
            var prop = codes[0] === 38 ? 'color' : 'background-color';
            currentStyle = prop + ':rgb(' + r + ',' + g + ',' + b + ');';
          } else if (codes.length >= 1 && codes[0] === 0) {
            currentStyle = '';
          }
          i = j + 1; // 跳过 'm'
        } else {
          result += escapeHtml(text[i]);
          i++;
        }
      } else {
        if (currentStyle) {
          result += '<span style="' + currentStyle + '">' + escapeHtml(text[i]) + '</span>';
        } else {
          result += escapeHtml(text[i]);
        }
        i++;
      }
    }
    return result;
  }

  function showToast(message, type) {
    // 显示通知面板
    if (!notifyPanel.classList.contains('visible')) {
      notifyPanel.classList.add('visible');
    }
    
    var time = new Date().toLocaleTimeString();
    var item = document.createElement('div');
    item.className = 'notify-item ' + (type || 'info');
    item.innerHTML = '<span class="notify-time">' + time + '</span>' + escapeHtml(message);
    
    notifyLog.appendChild(item);
    
    // 限制最多 50 条通知
    while (notifyLog.children.length > 50) {
      notifyLog.removeChild(notifyLog.firstChild);
    }
    
    // 滚动到底部
    notifyLog.scrollTop = notifyLog.scrollHeight;
  }

  window.clearNotifications = function() {
    notifyLog.innerHTML = '';
    notifyPanel.classList.remove('visible');
  };

  // 对话框选中索引
  var dialogSelectedIndex = 0;

  function showDialog(data) {
    activeDialog = data;
    dialogSelectedIndex = 0;
    var html = '<div id="dialog-title">' + escapeHtml(data.title || '提示') + '</div>';
    if (data.message) html += '<div id="dialog-message">' + escapeHtml(data.message) + '</div>';
    if (data.method === 'select') {
      // 使用列表选择替代下拉框
      html += '<div id="dialog-options">';
      (data.options || []).forEach(function(o, i) {
        html += '<div class="opt-item' + (i === 0 ? ' active' : '') + '" data-index="' + i + '">' +
          '<span class="opt-index">' + (i + 1) + '</span>' +
          '<span class="opt-text">' + escapeHtml(o) + '</span>' +
          '<span class="opt-check">✓</span>' +
          '</div>';
      });
      html += '</div>';
    } else if (data.method === 'editor') {
      html += '<textarea id="dialog-input" style="min-height:100px;">' + escapeHtml(data.prefill || '') + '</textarea>';
    } else if (data.method === 'input') {
      html += '<input id="dialog-input" type="text" placeholder="' + escapeHtml(data.placeholder || '') + '" />';
    }
    html += '<div id="dialog-buttons"><button class="cancel-btn" onclick="window.cancelDialog()">取消</button><button onclick="window.submitDialog()">确定</button></div>';
    dialogBox.innerHTML = html;
    dialogOverlay.classList.add('visible');
    
    // 绑定选项点击事件
    if (data.method === 'select') {
      var opts = dialogBox.querySelectorAll('.opt-item');
      for (var i = 0; i < opts.length; i++) {
        opts[i].addEventListener('click', (function(idx) {
          return function() {
            dialogSelectedIndex = idx;
            var all = dialogBox.querySelectorAll('.opt-item');
            for (var j = 0; j < all.length; j++) all[j].classList.remove('active');
            this.classList.add('active');
          };
        })(i));
      }
    } else {
      setTimeout(function() { var inp = document.getElementById('dialog-input'); if (inp) inp.focus(); }, 100);
    }
    
    if (data.timeout) setTimeout(function() { if (activeDialog && activeDialog.id === data.id) cancelDialog(); }, data.timeout);
  }

  window.cancelDialog = function() {
    if (activeDialog) ws.send(JSON.stringify({ type: 'extension_ui_response', id: activeDialog.id, cancelled: true }));
    hideDialog();
  };

  window.submitDialog = function(confirmed) {
    if (!activeDialog) return;
    var response = { type: 'extension_ui_response', id: activeDialog.id };
    if (activeDialog.method === 'confirm') {
      response.confirmed = confirmed !== false;
    } else if (activeDialog.method === 'select') {
      // 使用 dialogSelectedIndex
      var opt = activeDialog.options[dialogSelectedIndex];
      response.value = opt || '';
    } else {
      var inp = document.getElementById('dialog-input');
      response.value = inp ? inp.value : '';
    }
    ws.send(JSON.stringify(response));
    hideDialog();
  };

  function navigateDialogOptions(direction) {
    if (!activeDialog || !activeDialog.options) return;
    
    dialogSelectedIndex += direction;
    if (dialogSelectedIndex >= activeDialog.options.length) dialogSelectedIndex = 0;
    if (dialogSelectedIndex < 0) dialogSelectedIndex = activeDialog.options.length - 1;
    
    // 更新高亮
    var items = dialogBox.querySelectorAll('.opt-item');
    for (var i = 0; i < items.length; i++) {
      if (i === dialogSelectedIndex) {
        items[i].classList.add('active');
        items[i].scrollIntoView({ block: 'nearest' });
      } else {
        items[i].classList.remove('active');
      }
    }
  }

  function hideDialog() { dialogOverlay.classList.remove('visible'); activeDialog = null; }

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
    term.writeln('  💡 按 Tab 补全斜杠命令');
    term.writeln('  ✨ 使用 xterm.js 完整 ANSI 支持');
    term.writeln('');
    
    // 请求可用命令列表用于补全
    // loadCommands();  // 已移到 onopen
    // loadState();     // 已移到 onopen
    // loadAvailableModels();  // 已移到 onopen
  }

  function loadCommands() {
    if (!ws || ws.readyState !== 1) return;
    ws.send(JSON.stringify({ type: 'get_commands' }));
  }

  function loadState() {
    if (!ws || ws.readyState !== 1) return;
    ws.send(JSON.stringify({ type: 'get_state' }));
  }

  function selectModelByKey(key) {
    if (!key) return;
    // 尝试精确匹配
    for (var i = 0; i < modelSelect.options.length; i++) {
      if (modelSelect.options[i].value === key) {
        modelSelect.selectedIndex = i;
        return;
      }
    }
    // 尝试按 modelId 匹配
    var parts = key.split('|');
    if (parts.length >= 2) {
      var id = parts[1];
      for (var i = 0; i < modelSelect.options.length; i++) {
        if (modelSelect.options[i].value.indexOf(id) !== -1) {
          modelSelect.selectedIndex = i;
          return;
        }
      }
    }
  }

  function handleStateResponse(data) {
    if (data.success && data.data) {
      var state = data.data;
      
      // 设置思考级别
      if (state.thinkingLevel && thinkingSelect) {
        thinkingSelect.value = state.thinkingLevel;
      }
      
      // 保存当前模型 key，等模型列表加载后匹配
      if (state.model) {
        // 打印完整的 model 对象以便调试
        console.log('[State] model 对象:', JSON.stringify(state.model));
        var provider = state.model.provider || '';
        var modelId = state.model.id || '';
        currentModelKey = provider + '|' + modelId;
        console.log('[State] 当前模型 key:', currentModelKey);
        
        // 如果模型列表已加载，立即匹配
        if (modelsLoaded) {
          selectModelByKey(currentModelKey);
        }
      }
      
      // 显示会话名称
      if (state.sessionName) {
        document.title = state.sessionName + ' - pi-tui-web';
      }
      
      console.log('[State] 思考级别:', state.thinkingLevel);
    }
  }

  function handleModelChange() {
    var val = modelSelect.value;
    if (!val || !ws) return;
    
    var parts = val.split('|');
    var provider = parts[0];
    var modelId = parts[1];
    
    ws.send(JSON.stringify({
      type: 'set_model',
      provider: provider,
      model: modelId
    }));
    
    showToast('模型切换: ' + modelId, 'info');
    console.log('[Model] 切换: ' + val);
  }

  function handleThinkingChange() {
    var level = thinkingSelect.value;
    if (!ws) return;
    
    ws.send(JSON.stringify({
      type: 'set_thinking_level',
      level: level
    }));
    
    showToast('思考级别: ' + level.toUpperCase(), 'info');
    console.log('[Thinking] 级别: ' + level);
  }

  function loadAvailableModels() {
    if (!ws || ws.readyState !== 1) {
      console.log('[Models] WebSocket 未连接，延迟加载');
      return;
    }
    console.log('[Models] 请求可用模型列表');
    ws.send(JSON.stringify({ type: 'get_available_models' }));
  }

  function handleModelsResponse(data) {
    console.log('[Models] 收到响应:', JSON.stringify(data).slice(0, 200));
    if (data.success && data.data) {
      var models = data.data.models || data.data;
      if (!Array.isArray(models)) {
        console.log('[Models] 数据格式不是数组:', typeof models);
        return;
      }
      
      modelSelect.innerHTML = '';
      
      models.forEach(function(m) {
        var opt = document.createElement('option');
        var provider = m.provider || '';
        var modelId = m.id || m.name || '';
        var name = m.name || m.id || '';
        opt.value = provider + '|' + modelId;
        opt.textContent = provider + ' / ' + name;
        if (m.current) opt.selected = true;
        modelSelect.appendChild(opt);
      });
      
      console.log('[Models] 已加载 ' + models.length + ' 个模型');
      modelsLoaded = true;
      // 如果 get_state 已经返回过当前模型，更新下拉框选中
      if (currentModelKey) {
        selectModelByKey(currentModelKey);
      }
    } else {
      console.log('[Models] 获取失败:', JSON.stringify(data).slice(0, 200));
      modelSelect.innerHTML = '<option value="">获取失败</option>';
    }
  }

  function saveToHistory(text) {
    if (!text.trim() || text.startsWith('/')) return;
    if (!inputHistory.length || inputHistory[0] !== text) {
      inputHistory.unshift(text);
      if (inputHistory.length > 100) inputHistory.pop();
    }
    historyIndex = -1; tempInput = '';
  }

  function navigateHistory(dir) {
    if (!inputHistory.length) return;
    if (historyIndex === -1) tempInput = inputEl.value;
    historyIndex += dir;
    if (historyIndex >= inputHistory.length) historyIndex = inputHistory.length - 1;
    if (historyIndex < -1) { historyIndex = -1; inputEl.value = tempInput; return; }
    inputEl.value = historyIndex === -1 ? tempInput : inputHistory[historyIndex];
  }

  function escapeHtml(t) { return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  document.addEventListener('DOMContentLoaded', init);
})();
