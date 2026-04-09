/**
 * Extension UI 完整支持
 * 严格遵循 pi-mono 的 RPC Extension UI 协议
 * 
 * 参考: ~/.pi/pi-mono/packages/coding-agent/src/modes/rpc/rpc-types.ts
 */

export interface ExtensionUIRequest {
  type: "extension_ui_request";
  id: string;
  method: string;
  [key: string]: any;
}

export interface ExtensionUIResponse {
  type: "extension_ui_response";
  id: string;
  [key: string]: any;
}

export interface ExtensionWidgetOptions {
  placement?: "aboveEditor" | "belowEditor";
}

export interface Widget {
  key: string;
  lines: string[];
  placement: "above" | "below";
}

/**
 * Extension UI 处理器
 * 管理 widget、状态、通知和对话框
 */
export class ExtensionUIHandler {
  private widgets: Map<string, Widget> = new Map();
  private statusEntries: Map<string, string> = new Map();
  private pendingDialogs: Map<string, { resolve: (r: any) => void; timer?: any }> = new Map();
  private sendToClient: (msg: any) => void;

  constructor(sendToClient: (msg: any) => void) {
    this.sendToClient = sendToClient;
  }

  /**
   * 处理来自 pi 进程的 Extension UI 请求
   */
  handleRequest(data: ExtensionUIRequest): void {
    const { id, method } = data;
    console.log("[ExtUI] handleRequest 被调用, method:", method, "id:", id?.slice(0, 8));

    switch (method) {
      case "setWidget":
        this.handleSetWidget(data);
        break;
      case "setStatus":
        this.handleSetStatus(data);
        break;
      case "notify":
        this.handleNotify(data);
        break;
      case "setTitle":
        this.sendToClient({ type: "ui_set_title", title: data.title });
        break;
      case "set_editor_text":
        this.sendToClient({ type: "ui_set_editor_text", text: data.text });
        break;
      
      // 对话框方法 (需要响应)
      case "select":
      case "confirm":
      case "input":
      case "editor":
        this.handleDialog(id, method, data);
        break;
      
      default:
        console.log("[ExtUI] 未知方法:", method);
    }
  }

  /**
   * 处理来自客户端的 Extension UI 响应
   */
  handleResponse(data: ExtensionUIResponse): string | null {
    const { id } = data;
    const pending = this.pendingDialogs.get(id);
    
    if (pending) {
      clearTimeout(pending.timer);
      this.pendingDialogs.delete(id);
      pending.resolve(data);
      return JSON.stringify(data);
    }
    
    return null;
  }

  // ==================== Widget ====================

  private handleSetWidget(data: any): void {
    const { widgetKey, widgetLines, widgetPlacement = "aboveEditor" } = data;
    const placement = widgetPlacement === "belowEditor" ? "below" : "above";

    if (!widgetLines || widgetLines.length === 0) {
      // 清除 widget
      this.widgets.delete(widgetKey);
    } else {
      this.widgets.set(widgetKey, {
        key: widgetKey,
        lines: widgetLines,
        placement,
      });
    }

    this.sendWidgetsUpdate();
  }

  getWidgetsAbove(): Widget[] {
    return Array.from(this.widgets.values()).filter(w => w.placement === "above");
  }

  getWidgetsBelow(): Widget[] {
    return Array.from(this.widgets.values()).filter(w => w.placement === "below");
  }

  private sendWidgetsUpdate(): void {
    this.sendToClient({
      type: "ui_update_widgets",
      above: this.getWidgetsAbove(),
      below: this.getWidgetsBelow(),
    });
  }

  // ==================== Status ====================

  private handleSetStatus(data: any): void {
    const { statusKey, statusText } = data;
    console.log("[ExtUI] setStatus:", statusKey, "=>", statusText);

    if (!statusText) {
      this.statusEntries.delete(statusKey);
    } else {
      // 保留 ANSI 转义序列，前端会渲染
      this.statusEntries.set(statusKey, statusText);
    }

    const msg = {
      type: "ui_update_status",
      status: Object.fromEntries(this.statusEntries),
    };
    console.log("[ExtUI] 发送消息:", JSON.stringify(msg));
    this.sendToClient(msg);
  }

  // ==================== Notify ====================

  private handleNotify(data: any): void {
    const { message, notifyType = "info" } = data;
    this.sendToClient({
      type: "ui_notify",
      message,
      notifyType,
    });
  }

  // ==================== Dialogs ====================

  private handleDialog(id: string, method: string, data: any): void {
    this.sendToClient({
      type: "ui_dialog",
      data: { id, method, ...data },
    });
  }

  /**
   * 注册一个等待响应的对话框
   * 返回 Promise，等待客户端响应
   */
  registerDialog(id: string, timeout?: number): Promise<ExtensionUIResponse> {
    return new Promise((resolve) => {
      let timer: any = undefined;
      
      if (timeout) {
        timer = setTimeout(() => {
          this.pendingDialogs.delete(id);
          // 超时自动取消
          this.sendToClient({
            type: "extension_ui_response",
            id,
            cancelled: true,
          });
          resolve({ type: "extension_ui_response", id, cancelled: true });
        }, timeout);
      }
      
      this.pendingDialogs.set(id, { resolve, timer });
    });
  }

  // ==================== 清理 ====================

  dispose(): void {
    for (const [id, pending] of this.pendingDialogs) {
      clearTimeout(pending.timer);
      // 通知 pi 进程所有对话框已取消
      this.sendToClient({
        type: "extension_ui_response",
        id,
        cancelled: true,
      });
    }
    this.pendingDialogs.clear();
    this.widgets.clear();
    this.statusEntries.clear();
  }
}
