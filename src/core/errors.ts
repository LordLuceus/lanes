// The small fixed set of error codes from SPEC §6.4. Every adapter (MCP,
// REST, server functions) maps a LanesError to its own wire format.
export const ERROR_CODES = [
  'not_found',
  'permission_denied',
  'conflict',
  'validation_failed',
  'rate_limited',
  'limit_exceeded',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class LanesError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    /** Current state of the thing the caller tried to change, when useful. */
    readonly current?: unknown,
  ) {
    super(message);
    this.name = 'LanesError';
  }

  toJSON() {
    return {
      error: this.code,
      message: this.message,
      ...(this.current === undefined ? {} : { current: this.current }),
    };
  }
}

export const HTTP_STATUS: Record<ErrorCode, number> = {
  not_found: 404,
  permission_denied: 403,
  conflict: 409,
  validation_failed: 422,
  rate_limited: 429,
  limit_exceeded: 413,
};
