import { EventEmitter } from 'events'
import path from 'path'
import { watch } from 'rollup'
import { Bundler } from '../src'
import logger from '../src/logger'

jest.mock('rollup', () => ({ watch: jest.fn() }))

afterEach(() => {
  jest.restoreAllMocks()
})

async function startWatch(onWatchFatal?: (error: Error) => void) {
  const watcher = Object.assign(new EventEmitter(), { close: jest.fn() })
  const log = jest.spyOn(logger, 'error').mockImplementation(() => {})
  const start = watch as jest.Mock
  start.mockReturnValueOnce(watcher)
  const bundler = new Bundler(
    { input: 'index.js' },
    { rootDir: path.join(__dirname, 'fixtures', 'defaults'), configFile: false }
  )
  const options = { watch: true, onWatchFatal }
  expect(await bundler.run(options)).toBe(bundler)
  return { watcher, log }
}

test('fatal watch errors release the watcher and notify the caller', async () => {
  const onFatal = jest.fn()
  const { watcher, log } = await startWatch(onFatal)
  const error = new Error('cannot write the initial bundle')
  watcher.emit('event', { code: 'FATAL', error })

  expect(log).toHaveBeenCalledWith(error.message)
  expect(watcher.close).toHaveBeenCalledTimes(1)
  expect(onFatal).toHaveBeenCalledWith(error)
})

test('a fatal watch error needs no CLI callback', async () => {
  const exitCode = process.exitCode
  const { watcher, log } = await startWatch()
  watcher.emit('event', { code: 'FATAL', error: new Error('failed') })

  expect(log).toHaveBeenCalledWith('failed')
  expect(watcher.close).toHaveBeenCalledTimes(1)
  expect(process.exitCode).toBe(exitCode)
})

test('ordinary watch errors allow the next build', async () => {
  const onFatal = jest.fn()
  const { watcher, log } = await startWatch(onFatal)
  watcher.emit('event', { code: 'START' })
  watcher.emit('event', { code: 'ERROR', error: new Error('invalid input') })
  watcher.emit('event', { code: 'END' })
  watcher.emit('event', { code: 'ERROR', error: new Error('second build') })

  expect(log.mock.calls).toEqual([['invalid input'], ['second build']])
  expect(watcher.close).not.toHaveBeenCalled()
  expect(onFatal).not.toHaveBeenCalled()
})
