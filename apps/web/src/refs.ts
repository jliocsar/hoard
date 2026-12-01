export interface Ref {
  readonly id: number
  readonly url: string
  readonly title: string | null
}

const REF_LINE = /^- R-(\d{1,4})[ \t]+(https?:\/\/\S+)(?:[ \t]+(.*?))?[ \t]*$/iu
const REF_ID = /^(?:r-?)?(\d{1,4})$/iu
const WEB_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:'])
const LABEL_DIGITS = 3

export const REFS_PATH = '/r'
export const OPEN_PATH = '/open/'

const webUrl = (raw: string) => {
  const url = URL.parse(raw)

  return url !== null && WEB_PROTOCOLS.has(url.protocol) && url.hostname !== '' ? url.href : null
}

const parseLine = (line: string): Ref | null => {
  const match = REF_LINE.exec(line)
  const url = match?.[2] === undefined ? null : webUrl(match[2])

  if (match?.[1] === undefined || url === null) {
    return null
  }

  const title = match[3]?.trim() ?? ''

  return { id: Number(match[1]), url, title: title === '' ? null : title }
}

export const parseRefs = (body: string): readonly Ref[] => {
  const seen = new Set<number>()

  return body.split(/\r?\n/u).flatMap((line) => {
    const ref = parseLine(line)

    if (ref === null || seen.has(ref.id)) {
      return []
    }

    seen.add(ref.id)

    return [ref]
  })
}

export const parseRefId = (raw: string): number | null => {
  const digits = REF_ID.exec(raw.trim())?.[1]

  return digits === undefined ? null : Number(digits)
}

export const refLabel = (id: number) => `R-${String(id).padStart(LABEL_DIGITS, '0')}`

export const refPath = (id: number) => `${REFS_PATH}/${id}`

export const refTitle = (ref: Ref) => ref.title ?? ref.url

export const refHaystack = (ref: Ref) =>
  [refLabel(ref.id), `r${ref.id}`, ref.title ?? '', ref.url]
    .filter((part) => part !== '')
    .join(' ')
    .toLowerCase()

export const refMatches = (ref: Ref, query: string) => {
  const needle = query.trim().toLowerCase()

  return needle === '' || parseRefId(needle) === ref.id || refHaystack(ref).includes(needle)
}

export const isOpenerPath = (url: string) => url.toLowerCase().startsWith(`${REFS_PATH}/`)
