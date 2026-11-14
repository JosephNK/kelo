export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export const formatLogLine = (level: LogLevel, message: string): string =>
  `[${level.toUpperCase()}] ${message}`;
