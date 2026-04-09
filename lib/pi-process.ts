/**
 * pi 进程管理
 * 通过 RPC 模式与 pi-coding-agent 通信
 */

import { spawn, type ChildProcess } from "node:child_process";
import { AnsiParser } from "./ansi-parser.ts";

export interface ClientMessage {
  type: string;
  [key: string]: any;
}

export class PiProcess {
  private process: ChildProcess | null = null;
  private clientWs: any = null;
  private stdoutBuffer = "";
  private stderrBuffer = "";
  private isRunning = false;
  private onMessage?: (msg: ClientMessage) => void;

  constructor(
    private command: string,
    private args: string[],
    private cwd: string
  ) {}

  start(clientWs: any, onMessage?: (msg: ClientMessage) => void): void {
    this.clientWs = clientWs;
    this.onMessage = onMessage;
    this.isRunning = true;

    console.log(`启动 pi 进程: ${this.command} ${this.args.join(" ")}`);
    console.log(`工作目录: ${this.cwd}`);

    this.process = spawn(this.command, this.args, {
      cwd: this.cwd,
      env: { ...process.env, FORCE_COLOR: "1", TERM: "xterm-256color" },
      stdio: ["pipe", "pipe", "pipe"],
    });

    this.process.stdout?.on("data", (chunk: Buffer) => {
      this.stdoutBuffer += chunk.toString();
      const lines = this.stdoutBuffer.split("\n");
      this.stdoutBuffer = lines.pop() || "";
      
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) this.handleStdoutLine(trimmed);
      }
    });

    this.process.stderr?.on("data", (chunk: Buffer) => {
      this.stderrBuffer += chunk.toString();
      const lines = this.stderrBuffer.split("\n");
      this.stderrBuffer = lines.pop() || "";
      
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) this.handleStderrLine(trimmed);
      }
    });

    this.process.on("exit", (code) => {
      this.isRunning = false;
      this.sendToClient({ type: "exit", code });
    });

    this.process.on("error", (err) => {
      this.sendToClient({ type: "error", message: err.message });
    });
  }

  private handleStdoutLine(line: string): void {
    try {
      const data = JSON.parse(line);
      this.sendToClient({ type: "rpc", data });

      if (data.type) {
        console.log(`[RPC] ${data.type}`);
      }

      // 调用 onMessage 回调（用于 Extension UI 请求）
      if (this.onMessage) {
        this.onMessage({ type: "rpc", data });
      }
    } catch {
      if (line.trim()) {
        this.sendToClient({
          type: "stdout",
          data: AnsiParser.ansiToHtml(line),
          raw: line
        });
      }
    }
  }

  private handleStderrLine(line: string): void {
    if (line.trim()) {
      this.sendToClient({ 
        type: "stderr", 
        data: AnsiParser.escapeHtml(line),
        raw: line 
      });
    }
  }

  sendInput(data: string): void {
    if (this.process?.stdin && this.isRunning) {
      this.process.stdin.write(data + "\n");
    }
  }

  stop(): void {
    if (this.process) {
      this.process.kill("SIGTERM");
      this.process = null;
    }
    this.isRunning = false;
  }

  private sendToClient(message: ClientMessage): void {
    if (this.clientWs && this.clientWs.readyState === 1) {
      this.clientWs.send(JSON.stringify(message));
    }
  }
}
