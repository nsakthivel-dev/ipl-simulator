export function logInfo(message: string, meta?: Record<string, unknown>) {
  console.log(JSON.stringify({ level: 'info', time: new Date().toISOString(), message, ...meta }));
}

export function logWarn(message: string, meta?: Record<string, unknown>) {
  console.warn(JSON.stringify({ level: 'warn', time: new Date().toISOString(), message, ...meta }));
}

export function logError(message: string, error?: unknown, meta?: Record<string, unknown>) {
  console.error(
    JSON.stringify({
      level: 'error',
      time: new Date().toISOString(),
      message,
      error: error instanceof Error ? { message: error.message, stack: error.stack } : String(error),
      ...meta,
    })
  );
}
