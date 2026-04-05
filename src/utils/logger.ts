type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const LEVEL_COLORS: Record<LogLevel, string> = {
  debug: "\x1b[90m",
  info: "\x1b[36m",
  warn: "\x1b[33m",
  error: "\x1b[31m",
};

const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";

class Logger {
  private minLevel: LogLevel;

  constructor() {
    const env = process.env.LOG_LEVEL as LogLevel | undefined;
    this.minLevel = env && env in LEVEL_PRIORITY ? env : "info";
  }

  private shouldLog(level: LogLevel): boolean {
    return LEVEL_PRIORITY[level] >= LEVEL_PRIORITY[this.minLevel];
  }

  private formatTimestamp(): string {
    return new Date().toISOString();
  }

  private log(level: LogLevel, message: string, data?: Record<string, unknown>): void {
    if (!this.shouldLog(level)) return;

    const color = LEVEL_COLORS[level];
    const ts = this.formatTimestamp();
    const prefix = `${color}${BOLD}[${level.toUpperCase()}]${RESET}`;
    const timestamp = `\x1b[90m${ts}${RESET}`;

    if (data) {
      console.log(`${timestamp} ${prefix} ${message}`, JSON.stringify(data, null, 2));
    } else {
      console.log(`${timestamp} ${prefix} ${message}`);
    }
  }

  debug(message: string, data?: Record<string, unknown>): void {
    this.log("debug", message, data);
  }

  info(message: string, data?: Record<string, unknown>): void {
    this.log("info", message, data);
  }

  warn(message: string, data?: Record<string, unknown>): void {
    this.log("warn", message, data);
  }

  error(message: string, data?: Record<string, unknown>): void {
    this.log("error", message, data);
  }

  step(stepName: string, status: "start" | "done" | "error", latencyMs?: number): void {
    const icon = status === "start" ? ">>>" : status === "done" ? "<<<" : "!!!";
    const suffix = latencyMs !== undefined ? ` (${latencyMs}ms)` : "";
    this.info(`${icon} ${stepName} ${status}${suffix}`);
  }
}

export const logger = new Logger();
