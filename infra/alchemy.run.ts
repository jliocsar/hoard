import * as Alchemy from 'alchemy'
import * as Exe from 'alchemy-exe-dev/Exe/Providers'
import { Vm } from 'alchemy-exe-dev/Exe/Vm'
import * as Effect from 'effect/Effect'

export default Alchemy.Stack(
  'hoard',
  { providers: Exe.providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const vm = yield* Vm('Hoard', {
      name: 'jc-hoard',
      tags: ['hoard', 'work'],
      public: true,
      port: 8000,
    })

    return { url: vm.httpsUrl }
  }),
)
