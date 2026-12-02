import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'
import * as HttpRouter from 'effect/http/HttpRouter'
import * as HttpServerRequest from 'effect/http/HttpServerRequest'
import * as HttpServerResponse from 'effect/http/HttpServerResponse'

import { OpenerPage, RefMissingPage, RefsPage } from '../pages/Refs.tsx'
import { REFS_PATH, parseRefId, refMatches } from '../refs.ts'
import { respond } from '../render.ts'
import { Refs } from '../services/Refs.ts'

const RefParams = Schema.Struct({ n: Schema.String })

const SearchParams = Schema.Struct({ q: Schema.optional(Schema.String) })

const NO_STORE = { 'cache-control': 'no-store' }

const off = HttpServerResponse.text('not found', { status: 404 })

const fresh = HttpServerResponse.setHeaders(NO_STORE)

const indexRoute = Effect.gen(function* () {
  const refs = yield* Refs

  if (!refs.enabled) {
    return off
  }

  const params = yield* HttpServerRequest.schemaSearchParams(SearchParams).pipe(
    Effect.orElseSucceed(() => ({ q: undefined })),
  )
  const query = params.q ?? ''
  const listed = yield* refs.list

  return fresh(
    respond(RefsPage({ refs: listed.filter((ref) => refMatches(ref, query)), query }), 200),
  )
})

const refRoute = Effect.gen(function* () {
  const refs = yield* Refs

  if (!refs.enabled) {
    return off
  }

  const params = yield* HttpRouter.schemaPathParams(RefParams)
  const id = parseRefId(params.n)
  const listed = yield* refs.list
  const ref = listed.find((candidate) => candidate.id === id)

  if (ref === undefined) {
    return fresh(respond(RefMissingPage({ ref: params.n }), 404))
  }

  return Option.match(refs.opener, {
    onNone: () => HttpServerResponse.redirect(ref.url, { status: 302, headers: NO_STORE }),
    onSome: (opener) => fresh(respond(OpenerPage({ ref, opener }), 200)),
  })
}).pipe(Effect.orElseSucceed(() => off))

export const RefsRoutes = Layer.mergeAll(
  HttpRouter.add('GET', REFS_PATH, indexRoute),
  HttpRouter.add('GET', `${REFS_PATH}/:n`, refRoute),
)
