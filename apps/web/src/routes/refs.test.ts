import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { BunHttpServer } from '@effect/platform-bun'
import * as ConfigProvider from 'effect/ConfigProvider'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as ManagedRuntime from 'effect/ManagedRuntime'
import * as Option from 'effect/Option'
import * as Aead from 'effect/crypto/Aead'
import * as SecureRandom from 'effect/crypto/SecureRandom'
import * as FetchHttpClient from 'effect/http/FetchHttpClient'
import * as HttpClient from 'effect/http/HttpClient'
import * as HttpRouter from 'effect/http/HttpRouter'

import { Router } from '../router.ts'
import { Auth } from '../services/Auth.ts'
import { Calendar } from '../services/Calendar.ts'
import { Cipher } from '../services/Cipher.ts'
import { DatabaseLayer } from '../services/Database.ts'
import { Entries } from '../services/Entries.ts'
import { Google } from '../services/Google.ts'
import { Markdown } from '../services/Markdown.ts'
import { ObjectStore } from '../services/ObjectStore.ts'
import { Refs, openerOrigin } from '../services/Refs.ts'
import { ShareLinks } from '../services/ShareLinks.ts'
import { UTC } from '../zone.ts'

const REFS_SLUG = 'study-refs'
const OPENER = 'https://laptop.test:8443'
const OK = 200
const FOUND = 302
const SEE_OTHER = 303
const UNAUTHORIZED = 401
const NOT_FOUND = 404

const BODY = [
  '# Refs for the book',
  '- R-042 https://example.com/paxos  Paxos made simple',
  '- R-007 https://example.com/raft',
  '- R-008 javascript:alert(1)  Not a link',
  'some prose that mentions R-009 https://example.com/prose',
].join('\n')

const FakeObjectStore = Layer.succeed(ObjectStore)({
  origin: 'https://bucket.test',
  newKey: Effect.succeed('artifacts/new'),
  uploadUrl: (key) => `https://bucket.test/${key}?put`,
  downloadUrl: (key) => `https://bucket.test/${key}?get`,
  remove: () => Effect.void,
  head: () => Effect.succeedNone,
  upload: () => Effect.die('unused'),
})

const FakeCalendar = Layer.succeed(Calendar)({
  accounts: Effect.succeed([]),
  connect: () => Effect.die('unused'),
  disconnect: () => Effect.void,
  events: () => Effect.succeed([]),
})

const CipherLayer = Cipher.layer.pipe(
  Layer.provide(Aead.layerWebCrypto.pipe(Layer.provideMerge(SecureRandom.layerWebCrypto))),
)

const Storage = Layer.mergeAll(DatabaseLayer, CipherLayer, FakeObjectStore)

const Services = Layer.mergeAll(
  Auth.layer,
  Layer.mergeAll(Markdown.layer, Refs.layer).pipe(Layer.provideMerge(Entries.layer)),
  ShareLinks.layer,
  FakeCalendar,
  Layer.mock(Google)({ authUrl: () => 'https://google.test/auth' }),
  SecureRandom.layerWebCrypto,
).pipe(Layer.provideMerge(Storage))

const App = HttpRouter.serve(Router, { disableListenLog: true, disableLogger: true }).pipe(
  Layer.provideMerge(Services),
)

const testConfig = (extra: Record<string, string>) =>
  ConfigProvider.layer(
    ConfigProvider.fromUnknown({
      PASSWORD_HASH: Bun.password.hashSync(Bun.randomUUIDv7()),
      SESSION_SECRET: 'test-secret',
      ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      DATABASE_PATH: ':memory:',
      ...extra,
    }),
  )

const TestServer = App.pipe(Layer.provideMerge(BunHttpServer.layerTest))

const serve = (extra: Record<string, string>) =>
  ManagedRuntime.make(TestServer.pipe(Layer.provide(testConfig(extra))))

const BadOpener = Refs.layer.pipe(
  Layer.provide(
    Layer.mergeAll(
      Layer.mock(Entries)({}),
      testConfig({ REFS_SLUG, REFS_OPENER: 'http://laptop.test' }),
    ),
  ),
)

const badOpener = ManagedRuntime.make(BadOpener)

const plain = serve({ REFS_SLUG })
const withOpener = serve({ REFS_SLUG, REFS_OPENER: OPENER })
const off = serve({ REFS_OPENER: OPENER })

const get = (path: string) =>
  HttpClient.get(path).pipe(
    Effect.flatMap((response) =>
      Effect.map(response.text, (body) => ({
        status: response.status,
        headers: response.headers,
        body,
      })),
    ),
    Effect.provideService(FetchHttpClient.RequestInit, { keepalive: false, redirect: 'manual' }),
  )

const seed = Effect.gen(function* () {
  const entries = yield* Entries

  yield* entries.create({ type: 'note', title: Option.some(REFS_SLUG), body: BODY, zone: UTC })
})

beforeAll(() =>
  Promise.all([plain.runPromise(seed), withOpener.runPromise(seed), off.runPromise(seed)]),
)

afterAll(() =>
  Promise.all([plain.dispose(), withOpener.dispose(), off.dispose(), badOpener.dispose()]),
)

describe('/r without an opener', () => {
  test('lists every ref with no session, and sets no cookie', () =>
    plain.runPromise(
      Effect.gen(function* () {
        const answer = yield* get('/r')

        expect(answer.status).toBe(OK)
        expect(answer.body).toContain('R-042')
        expect(answer.body).toContain('Paxos made simple')
        expect(answer.body).toContain('href="https://example.com/raft"')
        expect(answer.body).not.toContain('javascript:')
        expect(answer.body).not.toContain('R-009')
        expect(answer.body).toContain('src="/assets/refs.js"')
        expect(answer.headers['set-cookie']).toBeUndefined()
      }),
    ))

  test('?q= filters the list without JS', () =>
    plain.runPromise(
      Effect.gen(function* () {
        const answer = yield* get('/r?q=raft')

        expect(answer.body).toContain('R-007')
        expect(answer.body).not.toContain('Paxos made simple')
      }),
    ))

  test('a known id in any form is a 302 to its url', () =>
    plain.runPromise(
      Effect.gen(function* () {
        for (const ref of ['42', '042', 'R-042', 'r42']) {
          const answer = yield* get(`/r/${ref}`)

          expect(answer.status).toBe(FOUND)
          expect(answer.headers['location']).toBe('https://example.com/paxos')
          expect(answer.headers['set-cookie']).toBeUndefined()
        }
      }),
    ))

  test('an unknown or malformed id is a 404 page', () =>
    plain.runPromise(
      Effect.gen(function* () {
        for (const ref of ['999', 'R-008', 'nope']) {
          const answer = yield* get(`/r/${ref}`)

          expect(answer.status).toBe(NOT_FOUND)
          expect(answer.body).toContain('No ref')
        }
      }),
    ))

  test('upper-case QR paths work too', () =>
    plain.runPromise(
      Effect.gen(function* () {
        const one = yield* get('/R/42')
        const prefixed = yield* get('/R/R-042')
        const index = yield* get('/R')

        expect(one.status).toBe(FOUND)
        expect(one.headers['location']).toBe('https://example.com/paxos')
        expect(prefixed.headers['location']).toBe('https://example.com/paxos')
        expect(index.status).toBe(OK)
        expect(index.body).toContain('R-042')
      }),
    ))

  test('everything else still needs a session', () =>
    plain.runPromise(
      Effect.gen(function* () {
        const home = yield* get('/')
        const notes = yield* get('/notes')
        const api = yield* get('/api/tags')

        expect(home.status).toBe(SEE_OTHER)
        expect(notes.status).toBe(SEE_OTHER)
        expect(notes.headers['location']).toBe('/login?next=%2Fnotes')
        expect(api.status).toBe(UNAUTHORIZED)
      }),
    ))

  test('the CSP connects nowhere new', () =>
    plain.runPromise(
      Effect.gen(function* () {
        const answer = yield* get('/r/42')

        expect(answer.headers['content-security-policy']).toContain(
          "connect-src 'self' https://bucket.test;",
        )
      }),
    ))
})

describe('/r/:n with an opener', () => {
  test('a known id is a page that asks the opener, with a no-JS fallback', () =>
    withOpener.runPromise(
      Effect.gen(function* () {
        const answer = yield* get('/r/R-042')

        expect(answer.status).toBe(OK)
        expect(answer.body).toContain(`data-opener="${OPENER}"`)
        expect(answer.body).toContain('data-ref="42"')
        expect(answer.body).toContain('src="/assets/refs.js"')
        expect(answer.body).toContain(
          '<noscript><meta http-equiv="refresh" content="0;url=https://example.com/paxos"></noscript>',
        )
        expect(answer.body).toContain('href="https://example.com/paxos"')
        expect(answer.headers['set-cookie']).toBeUndefined()
      }),
    ))

  test('only the opener page adds the opener to connect-src', () =>
    withOpener.runPromise(
      Effect.gen(function* () {
        const page = yield* get('/r/42')
        const upper = yield* get('/R/42')
        const index = yield* get('/r')
        const login = yield* get('/login')
        const pageCsp = page.headers['content-security-policy'] ?? ''

        expect(pageCsp).toContain(`connect-src 'self' https://bucket.test ${OPENER};`)
        expect(pageCsp).toContain("script-src 'self' 'sha256-")
        expect(pageCsp).toContain("frame-ancestors 'none'")
        expect(upper.headers['content-security-policy']).toContain(OPENER)
        expect(index.headers['content-security-policy']).not.toContain(OPENER)
        expect(login.headers['content-security-policy']).not.toContain(OPENER)
      }),
    ))

  test('an unknown id is still a 404', () =>
    withOpener.runPromise(
      Effect.gen(function* () {
        const answer = yield* get('/r/1')

        expect(answer.status).toBe(NOT_FOUND)
      }),
    ))
})

describe('REFS_SLUG unset', () => {
  test('every /r route is a 404 and the opener never reaches the CSP', () =>
    off.runPromise(
      Effect.gen(function* () {
        for (const path of ['/r', '/r/42', '/R', '/R/42']) {
          const answer = yield* get(path)

          expect(answer.status).toBe(NOT_FOUND)
          expect(answer.headers['content-type']).toContain('text/plain')
          expect(answer.headers['content-security-policy']).not.toContain(OPENER)
        }
      }),
    ))
})

describe('REFS_OPENER', () => {
  test('takes a bare https origin only', () => {
    expect(Option.getOrNull(openerOrigin(OPENER))).toBe(OPENER)
    expect(Option.getOrNull(openerOrigin(`${OPENER}/`))).toBe(OPENER)

    for (const value of [
      'http://laptop.test:8443',
      `${OPENER}/open`,
      `${OPENER}?x=1`,
      'https://user:pass@laptop.test',
      'laptop.test',
    ]) {
      expect(Option.isNone(openerOrigin(value))).toBe(true)
    }
  })

  test('a bad one stops the boot', () =>
    expect(badOpener.runPromise(Effect.void)).rejects.toThrow())
})
