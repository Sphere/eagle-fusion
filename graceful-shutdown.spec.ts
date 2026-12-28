/* eslint-disable @typescript-eslint/no-require-imports */
const { EventEmitter } = require('events')
const { installGracefulShutdown } = require('./graceful-shutdown')

describe('graceful-shutdown', () => {
  let proc: any
  let server: any
  let exit: jest.Mock
  const log = { log: jest.fn(), error: jest.fn() }

  beforeEach(() => {
    jest.useFakeTimers()
    proc = new EventEmitter()
    exit = jest.fn()
    server = { close: jest.fn(), closeIdleConnections: jest.fn() }
  })

  afterEach(() => jest.useRealTimers())

  it('keeps serving during the delay, then closes and exits 0 on SIGTERM', () => {
    installGracefulShutdown(server, { delayMs: 5000, timeoutMs: 20000, exit, log, proc })
    proc.emit('SIGTERM')
    jest.advanceTimersByTime(4999)
    expect(server.close).not.toHaveBeenCalled()
    jest.advanceTimersByTime(1)
    expect(server.close).toHaveBeenCalled()
    expect(server.closeIdleConnections).toHaveBeenCalled()
    server.close.mock.calls[0][0]()
    expect(exit).toHaveBeenCalledWith(0)
  })

  it('closes at once on SIGINT', () => {
    installGracefulShutdown(server, { delayMs: 5000, exit, log, proc })
    proc.emit('SIGINT')
    jest.advanceTimersByTime(0)
    expect(server.close).toHaveBeenCalled()
  })

  it('exits 1 when requests are still open after the timeout', () => {
    installGracefulShutdown(server, { delayMs: 0, timeoutMs: 20000, exit, log, proc })
    proc.emit('SIGTERM')
    jest.advanceTimersByTime(0)
    expect(exit).not.toHaveBeenCalled()
    jest.advanceTimersByTime(20000)
    expect(exit).toHaveBeenCalledWith(1)
  })

  it('exits 1 when closing the server fails', () => {
    installGracefulShutdown(server, { delayMs: 0, exit, log, proc })
    proc.emit('SIGTERM')
    jest.advanceTimersByTime(0)
    server.close.mock.calls[0][0](new Error('not running'))
    expect(exit).toHaveBeenCalledWith(1)
  })

  it('ignores a second signal', () => {
    installGracefulShutdown(server, { delayMs: 0, exit, log, proc })
    proc.emit('SIGTERM')
    proc.emit('SIGTERM')
    jest.advanceTimersByTime(0)
    expect(server.close).toHaveBeenCalledTimes(1)
  })
})
