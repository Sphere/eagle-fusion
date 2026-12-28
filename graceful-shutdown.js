/**
 * Clean shutdown for server.js on a Kubernetes rollout.
 *
 * Without a SIGTERM handler, node running as PID 1 ignores the signal: Kubernetes waits the
 * whole grace period (30 s by default) and then SIGKILLs the pod, cutting off any request
 * still in flight. That slowed every rollout and could fail a user's request mid-deploy.
 *
 * On SIGTERM the server keeps serving for `delayMs` first, because Kubernetes removes the pod
 * from the Service endpoints at the same time as it sends SIGTERM, and the routing change takes
 * a few seconds to reach every node; a pod that closed at once would refuse requests still being
 * sent to it. Then it stops accepting connections, lets open requests finish, and exits. If
 * requests are still open after `timeoutMs`, it exits anyway, well inside the grace period.
 * SIGINT (Ctrl+C locally) skips the delay.
 */
const DEFAULT_DELAY_MS = 5000
const DEFAULT_TIMEOUT_MS = 20000

function installGracefulShutdown(server, {
  delayMs = DEFAULT_DELAY_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  exit = code => process.exit(code),
  log = console,
  proc = process,
} = {}) {
  let shuttingDown = false

  function shutdown(signal) {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    const wait = signal === 'SIGINT' ? 0 : delayMs
    log.log(`${signal} received — finishing open requests, exiting within ${(wait + timeoutMs) / 1000}s`)

    setTimeout(() => {
      server.close(err => {
        if (err) {
          log.error('Error while closing the server:', err.message)
        }
        exit(err ? 1 : 0)
      })
      // Keep-alive connections with no request in progress would hold close() open.
      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections()
      }
      const force = setTimeout(() => {
        log.error(`Requests still open after ${timeoutMs / 1000}s — exiting`)
        exit(1)
      }, timeoutMs)
      if (typeof force.unref === 'function') {
        force.unref()
      }
    }, wait)
  }

  proc.on('SIGTERM', () => shutdown('SIGTERM'))
  proc.on('SIGINT', () => shutdown('SIGINT'))
  return shutdown
}

module.exports = { installGracefulShutdown, DEFAULT_DELAY_MS, DEFAULT_TIMEOUT_MS }
