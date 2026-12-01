import { raw } from '@hoard/jsx'
import type { Node } from '@hoard/jsx'

import { THEME_BOOT } from '../components/Layout.tsx'
import { REFS_PATH, refHaystack, refLabel, refPath, refTitle } from '../refs.ts'
import type { Ref } from '../refs.ts'

const HEADING = 'font-serif text-[34px] leading-[1.15] font-normal tracking-[-0.01em]'
const MUTED = 'text-muted-foreground'
const LINK = 'underline underline-offset-4 hover:text-foreground'

const PublicLayout = (props: {
  readonly title: string
  readonly head?: Node
  readonly children?: Node
}) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <meta name="theme-color" content="#0f0f0f" />
      <meta name="robots" content="noindex" />
      <title>{props.title}</title>
      <link rel="icon" type="image/png" href="/assets/icons/favicon.png" />
      <script>{raw(THEME_BOOT)}</script>
      <link rel="stylesheet" href="/assets/app.css" />
      {props.head}
      <script src="/assets/refs.js" defer />
    </head>
    <body class="text-[14px] antialiased">
      <main class="mx-auto flex min-h-dvh w-full max-w-[640px] flex-col gap-4 px-4 py-10">
        {props.children}
      </main>
    </body>
  </html>
)

const RefRow = (props: { readonly ref: Ref }) => (
  <li
    class="flex items-baseline gap-3 py-1.5"
    data-ref-row
    data-ref-id={String(props.ref.id)}
    data-search={refHaystack(props.ref)}
    data-url={props.ref.url}
  >
    <a class={`shrink-0 text-xs tabular-nums ${MUTED} ${LINK}`} href={refPath(props.ref.id)}>
      {refLabel(props.ref.id)}
    </a>
    <a class="min-w-0 truncate hover:underline" href={props.ref.url} rel="noopener noreferrer">
      {refTitle(props.ref)}
    </a>
  </li>
)

export const RefsPage = (props: { readonly refs: readonly Ref[]; readonly query: string }) => (
  <PublicLayout title="Refs">
    <h1 class={HEADING}>Refs</h1>
    <form method="get" action={REFS_PATH} role="search" data-refs-search>
      <input
        class="input w-full"
        type="search"
        name="q"
        value={props.query}
        placeholder="R-042 or a word"
        aria-label="Search refs"
        autocomplete="off"
        spellcheck="false"
        autofocus
      />
    </form>
    <ul class="flex flex-col">
      {props.refs.map((ref) => (
        <RefRow ref={ref} />
      ))}
    </ul>
    <p class={`text-xs ${MUTED}`} data-refs-empty hidden={props.refs.length > 0}>
      No refs match.
    </p>
  </PublicLayout>
)

export const OpenerPage = (props: { readonly ref: Ref; readonly opener: string }) => (
  <PublicLayout
    title={refTitle(props.ref)}
    head={
      <noscript>
        <meta http-equiv="refresh" content={`0;url=${props.ref.url}`} />
      </noscript>
    }
  >
    <div
      class="flex flex-col gap-3"
      data-ref-open
      data-opener={props.opener}
      data-ref={String(props.ref.id)}
      data-url={props.ref.url}
    >
      <p class={`text-xs tabular-nums ${MUTED}`}>{refLabel(props.ref.id)}</p>
      <h1 class={`${HEADING} break-words`}>{refTitle(props.ref)}</h1>
      <p class={MUTED} data-ref-status>
        opening…
      </p>
      <a class={`self-start ${MUTED} ${LINK}`} href={props.ref.url} rel="noopener noreferrer">
        open here instead
      </a>
    </div>
  </PublicLayout>
)

export const RefMissingPage = (props: { readonly ref: string }) => (
  <PublicLayout title="No such ref">
    <h1 class={HEADING}>No ref {props.ref}</h1>
    <a class={`self-start ${MUTED} ${LINK}`} href={REFS_PATH}>
      All refs
    </a>
  </PublicLayout>
)
