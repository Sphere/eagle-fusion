import { HttpErrorResponse } from '@angular/common/http'

// Console output in stage/production builds.
//
// `environment.production` is false in the prod build (see CLAUDE.md, "Known traps"), so LoggerService and
// every raw console call printed user records and API responses on the live sites. This runs once at startup
// in optimised builds (`!isDevMode()`), before anything else logs, and covers our code, LoggerService and the
// third-party packages alike. `yarn start` keeps the full console.

/** Debug output: dropped entirely. */
const SILENCED_METHODS = [
  'log', 'info', 'debug', 'trace', 'table', 'dir', 'dirxml',
  'group', 'groupCollapsed', 'groupEnd', 'time', 'timeLog', 'timeEnd', 'count', 'countReset',
] as const

/** Problems still need to be visible, but without the data attached to them. */
const REDACTED_METHODS = ['warn', 'error'] as const

/**
 * Keeps what explains a failure (message text, numbers, an Error with its stack, an HTTP status) and drops what
 * carries data: response bodies, request payloads, user/profile objects, arrays.
 */
export function redactConsoleArg(arg: unknown): unknown {
  if (arg === null || arg === undefined) {
    return arg
  }
  const type = typeof arg
  if (type === 'string' || type === 'number' || type === 'boolean' || type === 'bigint') {
    return arg
  }
  if (arg instanceof HttpErrorResponse) {
    // Not the url (it can carry ids and tokens) and not the body.
    return `HTTP ${arg.status}${arg.statusText ? ` ${arg.statusText}` : ''}`
  }
  if (arg instanceof Error) {
    return arg
  }
  return '[redacted]'
}

export function installProductionConsoleGuard(target: Console = console): void {
  const noop = () => undefined
  const writable = target as unknown as Record<string, (...args: unknown[]) => void>
  for (const method of SILENCED_METHODS) {
    if (typeof target[method] === 'function') {
      writable[method] = noop
    }
  }
  for (const method of REDACTED_METHODS) {
    const original = target[method]
    if (typeof original === 'function') {
      writable[method] = (...args: unknown[]) => original.apply(target, args.map(redactConsoleArg))
    }
  }
}
