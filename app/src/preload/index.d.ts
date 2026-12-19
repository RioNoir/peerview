import type { PeerviewApi } from '../shared/types'

declare global {
  interface Window {
    peerview: PeerviewApi
  }
}
