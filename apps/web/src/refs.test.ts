import { describe, expect, test } from 'bun:test'

import { isOpenerPath, parseRefId, parseRefs, refLabel, refMatches } from './refs.ts'

describe('parseRefs', () => {
  test('reads id, url and the optional title', () => {
    const refs = parseRefs(
      [
        '- R-042 https://example.com/x  The x paper',
        '- R-7 http://example.com/plain',
        '- r-100 https://example.com/lower?a=1#b   spaced title  ',
      ].join('\r\n'),
    )

    expect(refs).toEqual([
      { id: 42, url: 'https://example.com/x', title: 'The x paper' },
      { id: 7, url: 'http://example.com/plain', title: null },
      { id: 100, url: 'https://example.com/lower?a=1#b', title: 'spaced title' },
    ])
  })

  test('ignores lines that do not match', () => {
    const refs = parseRefs(
      [
        '# Refs',
        '',
        'R-001 https://example.com/no-bullet',
        '* R-002 https://example.com/star',
        '  - R-003 https://example.com/indented',
        '- R-004',
        '- R-005 example.com/no-scheme',
        '- R-12345 https://example.com/too-long-id',
        '- R-abc https://example.com/not-a-number',
        '- R-006https://example.com/glued',
        '- R-007 https://example.com/kept',
      ].join('\n'),
    )

    expect(refs.map((ref) => ref.id)).toEqual([7])
  })

  test('rejects anything but http(s)', () => {
    const refs = parseRefs(
      [
        '- R-001 javascript:alert(1)',
        '- R-002 data:text/html,hi',
        '- R-003 ftp://example.com/file',
        '- R-004 file:///etc/passwd',
        '- R-005 https://',
        '- R-006 https:/example.com',
      ].join('\n'),
    )

    expect(refs).toEqual([])
  })

  test('the first line for an id wins', () => {
    const refs = parseRefs('- R-042 https://example.com/first\n- R-42 https://example.com/second')

    expect(refs).toEqual([{ id: 42, url: 'https://example.com/first', title: null }])
  })
})

describe('parseRefId', () => {
  test('takes the forms printed and typed', () => {
    for (const raw of ['42', '042', 'R-042', 'r-042', 'r42', 'R42', ' 42 ']) {
      expect(parseRefId(raw)).toBe(42)
    }
  })

  test('refuses anything else', () => {
    for (const raw of ['', 'R-', 'x42', '42a', '4 2', '12345', '-42', 'R--42', '4.2']) {
      expect(parseRefId(raw)).toBeNull()
    }
  })
})

describe('refLabel and refMatches', () => {
  const ref = { id: 42, url: 'https://example.com/paxos', title: 'Paxos made simple' }

  test('labels pad to three digits', () => {
    expect(refLabel(42)).toBe('R-042')
    expect(refLabel(1234)).toBe('R-1234')
  })

  test('matches an id in any form, or a word of the title or url', () => {
    for (const query of ['', '42', 'R-42', 'r042', 'paxos', 'MADE', 'example.com']) {
      expect(refMatches(ref, query)).toBe(true)
    }

    expect(refMatches(ref, 'raft')).toBe(false)
  })

  test('only /r/… paths are opener pages', () => {
    expect(isOpenerPath('/r/42')).toBe(true)
    expect(isOpenerPath('/R/42')).toBe(true)
    expect(isOpenerPath('/r')).toBe(false)
    expect(isOpenerPath('/notes')).toBe(false)
  })
})
