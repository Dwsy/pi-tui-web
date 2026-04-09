/**
 * 配置管理
 */

export interface Config {
  port: number;
  piCommand: string;
  piArgs: string[];
  piCwd: string;
}

export function loadConfig(): Config {
  return {
    port: parseInt(Bun.env.PORT || "8787"),
    piCommand: Bun.env.PI_COMMAND || "pi",
    piArgs: (Bun.env.PI_ARGS || "--mode rpc").split(" ").filter(Boolean),
    piCwd: Bun.env.PI_CWD || process.cwd(),
  };
}
