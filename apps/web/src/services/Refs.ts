import * as Config from 'effect/Config'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import { entrySlug } from '../domain.ts'
import { parseRefs } from '../refs.ts'
import type { Ref } from '../refs.ts'
import { Entries } from './Entries.ts'

export interface RefsShape {
  readonly enabled: boolean
  readonly opener: Option.Option<string>
  readonly list: Effect.Effect<readonly Ref[]>
}

export const REFS_CACHE_TTL = '60 seconds'

export const openerOrigin = (value: string) => {
  const url = URL.parse(value)
  const bare =
    url !== null &&
    url.protocol === 'https:' &&
    url.username === '' &&
    url.password === '' &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === ''

  return bare ? Option.some(url.origin) : Option.none()
}

const OpenerOrigin = Schema.String.check(
  Schema.makeFilter((value) => Option.isSome(openerOrigin(value)) || 'an https origin'),
)

const NO_REFS: readonly Ref[] = []

export class Refs extends Context.Service<Refs, RefsShape>()('app/Refs', {
  make: Effect.gen(function* () {
    const entries = yield* Entries
    const config = yield* Config.all({
      slug: Config.option(Config.String('REFS_SLUG')),
      opener: Config.option(Config.schema(OpenerOrigin, 'REFS_OPENER')),
    })
    const slug = Option.filter(
      Option.map(config.slug, (value) => value.trim()),
      (value) => value !== '',
    )

    const read = Option.match(slug, {
      onNone: () => Effect.succeed(NO_REFS),
      onSome: (value) =>
        entries.bySlug(entrySlug(value)).pipe(
          Effect.map((entry) => (entry.type === 'note' ? parseRefs(entry.body) : NO_REFS)),
          Effect.catchTag('EntryNotFound', () =>
            Effect.as(
              Effect.logWarning('refs note not found').pipe(Effect.annotateLogs({ slug: value })),
              NO_REFS,
            ),
          ),
        ),
    })

    const list = yield* Effect.cachedWithTTL(read, REFS_CACHE_TTL)

    return {
      enabled: Option.isSome(slug),
      opener: Option.isSome(slug) ? Option.flatMap(config.opener, openerOrigin) : Option.none(),
      list,
    } satisfies RefsShape
  }),
}) {
  static readonly layer = Layer.effect(this)(this.make)
}
