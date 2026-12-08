import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

window.scrollTo = () => {} // jsdom has no scrolling

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})
