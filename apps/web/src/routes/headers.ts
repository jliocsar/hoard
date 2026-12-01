import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as HttpRouter from 'effect/http/HttpRouter'
import * as HttpServerRequest from 'effect/http/HttpServerRequest'
import * as HttpServerResponse from 'effect/http/HttpServerResponse'

import { INLINE_SCRIPTS } from '../components/Layout.tsx'
import { isOpenerPath } from '../refs.ts'
import { ObjectStore } from '../services/ObjectStore.ts'
import { Refs } from '../services/Refs.ts'

const scriptHash = (script: string) =>
  `'sha256-${new Bun.CryptoHasher('sha256').update(script).digest('base64')}'`

export const contentSecurityPolicy = (bucket: string, connect: readonly string[] = []) =>
  [
    "default-src 'self'",
    `script-src 'self' ${INLINE_SCRIPTS.map(scriptHash).join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${bucket}`,
    `media-src 'self' blob: ${bucket}`,
    `frame-src 'self' ${bucket}`,
    `connect-src 'self' ${[bucket, ...connect].join(' ')}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')

export const securityHeaders = (bucket: string, connect: readonly string[] = []) => ({
  'content-security-policy': contentSecurityPolicy(bucket, connect),
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
})

export const SecurityHeaders = HttpRouter.middleware(
  Effect.gen(function* () {
    const bucket = (yield* ObjectStore).origin
    const refs = yield* Refs
    const headers = securityHeaders(bucket)
    const openerHeaders = securityHeaders(bucket, Option.toArray(refs.opener))

    return (handler) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const response = yield* handler

        return HttpServerResponse.setHeaders(
          response,
          isOpenerPath(request.url) ? openerHeaders : headers,
        )
      })
  }),
  { global: true },
)
