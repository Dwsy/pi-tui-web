/**
 * ANSI 转义序列解析器
 * 将终端 ANSI 码转换为 HTML
 */

export class AnsiParser {
  private static readonly ANSI_SGR_REGEX = /\x1b\[([0-9;]*)m/g;
  private static readonly OSC_REGEX = /\x1b\][^\x07]*(?:\x07|\x1b\\)/g;

  private static readonly STYLES: Record<number, string> = {
    0: "",
    1: "font-weight:bold",
    2: "opacity:0.6",
    3: "font-style:italic",
    4: "text-decoration:underline",
    30: "color:#000000",
    31: "color:#ef4444",
    32: "color:#22c55e",
    33: "color:#eab308",
    34: "color:#3b82f6",
    35: "color:#a855f7",
    36: "color:#06b6d4",
    37: "color:#ffffff",
    90: "color:#6b7280",
    40: "background:#000000",
    41: "background:#ef4444",
    42: "background:#22c55e",
    43: "background:#eab308",
    44: "background:#3b82f6",
    45: "background:#a855f7",
    46: "background:#06b6d4",
    47: "background:#ffffff",
  };

  static ansiToHtml(text: string): string {
    let cleaned = text.replace(this.OSC_REGEX, "");

    let result = "";
    let lastIndex = 0;
    let currentStyles: string[] = [];

    const matches = [...cleaned.matchAll(this.ANSI_SGR_REGEX)];

    for (const match of matches) {
      const offset = match.index!;
      if (offset > lastIndex) {
        const plainText = this.escapeHtml(cleaned.slice(lastIndex, offset));
        if (currentStyles.length > 0) {
          result += `<span style="${currentStyles.join(";")}">${plainText}</span>`;
        } else {
          result += plainText;
        }
      }

      const codes = match[1]
        .split(";")
        .map(Number)
        .filter((n) => !isNaN(n));

      for (const code of codes) {
        if (code === 0) {
          currentStyles = [];
        } else {
          const style = this.STYLES[code];
          if (style) currentStyles.push(style);
        }
      }

      lastIndex = offset + match[0].length;
    }

    if (lastIndex < cleaned.length) {
      const plainText = this.escapeHtml(cleaned.slice(lastIndex));
      if (currentStyles.length > 0) {
        result += `<span style="${currentStyles.join(";")}">${plainText}</span>`;
      } else {
        result += plainText;
      }
    }

    return result;
  }

  static escapeHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  static stripAnsi(text: string): string {
    return text.replace(/\x1b\[[0-9;]*m/g, "").replace(this.OSC_REGEX, "");
  }
}
