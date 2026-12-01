import * as Layer from 'effect/Layer'

import { ApiRoutes } from './routes/api.ts'
import { AssetRoutes } from './routes/assets.ts'
import { AuthRoutes, SessionGate } from './routes/auth.tsx'
import { SecurityHeaders } from './routes/headers.ts'
import { CalendarRoutes } from './routes/calendar.tsx'
import { RefsRoutes } from './routes/refs.tsx'
import { EntriesRoutes, SharedRoutes } from './routes/entries.tsx'

const Gated = Layer.mergeAll(EntriesRoutes, CalendarRoutes, ApiRoutes).pipe(
  Layer.provide(SessionGate),
)

export const Router = Layer.mergeAll(
  Gated,
  AuthRoutes,
  SharedRoutes,
  RefsRoutes,
  AssetRoutes,
  SecurityHeaders,
)
