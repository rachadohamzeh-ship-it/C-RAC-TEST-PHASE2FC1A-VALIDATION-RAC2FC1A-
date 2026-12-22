import { expect, test } from 'vitest'
import { FUNCTION_NAMES } from '../src/engine'
import { helpFor } from '../src/help'

test('every function has a help text in both languages', () => {
  for (const n of ['$', ...FUNCTION_NAMES]) for (const l of ['ar', 'en'] as const) expect(helpFor(n, l), n).toBeTruthy()
})
