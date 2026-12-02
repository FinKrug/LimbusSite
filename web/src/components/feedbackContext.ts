import { createContext, useContext } from 'react'
import type { FeedbackType } from '../lib/feedback'

export interface OpenFeedback {
  type?: FeedbackType
  giftId?: string | null
  context?: string | null
}

export const FeedbackContext = createContext<(o?: OpenFeedback) => void>(() => {})

/** Opens the feedback dialog, optionally about a gift ("Bad pick?"). Does nothing outside FeedbackProvider. */
export const useFeedback = () => useContext(FeedbackContext)
