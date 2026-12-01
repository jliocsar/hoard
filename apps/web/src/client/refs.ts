import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Predicate from 'effect/Predicate'
import * as FetchHttpClient from 'effect/http/FetchHttpClient'
import * as HttpClient from 'effect/http/HttpClient'
import * as HttpClientResponse from 'effect/http/HttpClientResponse'

import { OPEN_PATH, parseRefId } from '../refs.ts'

const OPENER_TIMEOUT = '1200 millis'

const isOpened = Predicate.compose(Predicate.isObject, Predicate.hasProperty('opened'))

const OpenerFetch = Layer.mergeAll(
  FetchHttpClient.layer,
  Layer.succeed(FetchHttpClient.RequestInit)({
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  }),
  Layer.succeed(HttpClient.TracerPropagationEnabled)(false),
)

const askOpener = (opener: string, ref: string) =>
  HttpClient.get(`${opener}${OPEN_PATH}${ref}`).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.json),
    Effect.filterOrFail((body) => isOpened(body) && body.opened === true),
    Effect.timeout(OPENER_TIMEOUT),
    Effect.as(true),
    Effect.catchCause((cause) => Effect.as(Effect.logDebug('opener did not answer', cause), false)),
  )

const mountOpener = Effect.fn('mountOpener')(function* (root: HTMLElement) {
  const { opener, ref, url } = root.dataset

  if (opener === undefined || ref === undefined || url === undefined) {
    return
  }

  const opened = yield* askOpener(opener, ref)

  yield* Effect.sync(() => {
    const status = root.querySelector('[data-ref-status]')

    if (!opened) {
      location.replace(url)
    } else if (status !== null) {
      status.textContent = 'opened on your laptop'
    }
  })
})

const rowMatches = (row: HTMLElement, query: string) => {
  const needle = query.trim().toLowerCase()

  return (
    needle === '' ||
    (row.dataset.search ?? '').includes(needle) ||
    parseRefId(needle) === Number(row.dataset.refId)
  )
}

const mountSearch = (form: HTMLFormElement) => {
  const input = form.querySelector('input')
  const rows = [...document.querySelectorAll<HTMLElement>('[data-ref-row]')]
  const empty = document.querySelector<HTMLElement>('[data-refs-empty]')

  if (input === null) {
    return
  }

  const filter = () => {
    for (const row of rows) {
      row.hidden = !rowMatches(row, input.value)
    }

    if (empty !== null) {
      empty.hidden = rows.some((row) => row.hidden === false)
    }
  }

  input.addEventListener('input', filter)
  form.addEventListener('submit', (event) => {
    const id = parseRefId(input.value)
    const exact = id === null ? undefined : rows.find((row) => Number(row.dataset.refId) === id)
    const url = (exact ?? rows.find((row) => row.hidden === false))?.dataset.url

    event.preventDefault()

    if (url !== undefined) {
      location.assign(url)
    }
  })
  filter()
}

const openerRoot = document.querySelector<HTMLElement>('[data-ref-open]')
const searchForm = document.querySelector<HTMLFormElement>('[data-refs-search]')

if (openerRoot !== null) {
  Effect.runFork(mountOpener(openerRoot).pipe(Effect.provide(OpenerFetch)))
}

if (searchForm !== null) {
  mountSearch(searchForm)
}
