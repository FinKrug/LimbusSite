// Send feedback from any screen (PRO150 req 5, t15/t16). The header has a Feedback button,
// gift recommendations have "Bad pick?", and both open this dialog. Reports go to Firestore
// (cloud.addFeedback) with a snapshot of the player's run unless they untick it.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import * as cloud from '../lib/cloud'
import {
  FEEDBACK_TYPES, LIMITS, buildReport, cooldownLeft, draftProblem, markSent, snapshotData, snapshotText,
  type FeedbackDraft,
} from '../lib/feedback'
import { describeProblem } from '../lib/syncproblem'
import { summarize, type SummaryLookups } from '../lib/transfer'
import type { Gift } from '../lib/types'
import { GiftLabel } from './bits'
import { Spinner } from './SyncPanel'
import { FeedbackContext, useFeedback, type OpenFeedback } from './feedbackContext'

declare const __BUILD_TIME__: string

/**
 * Holds the dialog for the whole app. `screen` names where the player is (tab id and title);
 * it's read when the dialog opens.
 */
export function FeedbackProvider({ screen, look, giftsById, dataVersion, children }: {
  screen: string; look: SummaryLookups; giftsById: Map<string, Gift>; dataVersion: string; children: ReactNode
}) {
  const [open, setOpen] = useState<(OpenFeedback & { screen: string }) | null>(null)
  const show = useCallback((o: OpenFeedback = {}) => setOpen({ ...o, screen }), [screen])
  return (
    <FeedbackContext.Provider value={show}>
      {children}
      {open && (
        <FeedbackDialog target={open} look={look} gift={open.giftId ? giftsById.get(open.giftId) ?? null : null}
          dataVersion={dataVersion} onClose={() => setOpen(null)} />
      )}
    </FeedbackContext.Provider>
  )
}

/** The header button. */
export function FeedbackButton() {
  const open = useFeedback()
  return (
    <button className="sync-btn feedback-btn" onClick={() => open()} title="Report a bad pick or wrong data, or suggest something">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /></svg>
      <span>Feedback</span>
    </button>
  )
}

/** "Bad pick?" on a gift recommendation: opens feedback about that gift, with where it was ranked. */
export function BadPick({ giftId, context }: { giftId: string; context: string }) {
  const open = useFeedback()
  return (
    <button type="button" className="link-btn bad-pick" onClick={() => open({ type: 'bad_pick', giftId, context })}
      title="Tell the developer this recommendation was wrong for your team or run">
      Bad pick?
    </button>
  )
}

type SendState =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'sent' }
  | { kind: 'error'; title: string; detail: string }

// Survives closing the dialog, so a half-written message isn't lost.
let savedDraft: FeedbackDraft | null = null

function FeedbackDialog({ target, look, gift, dataVersion, onClose }: {
  target: OpenFeedback & { screen: string }; look: SummaryLookups; gift: Gift | null; dataVersion: string; onClose: () => void
}) {
  const [draft, setDraft] = useState<FeedbackDraft>(() => ({
    message: savedDraft?.message ?? '',
    attach: savedDraft?.attach ?? true,
    type: target.type ?? savedDraft?.type ?? (target.giftId ? 'bad_pick' : 'idea'),
  }))
  const [send, setSend] = useState<SendState>({ kind: 'idle' })
  const [wait, setWait] = useState(() => cooldownLeft(localStorage))
  const unavailable = cloud.cloudUnavailable()
  const snapshot = useMemo(() => snapshotText(localStorage), [])
  const rows = useMemo(() => summarize(snapshotData(snapshot), look).filter((r) => r.text && r.text !== '—'), [snapshot, look])

  useEffect(() => {
    savedDraft = send.kind === 'sent' ? null : draft
  }, [draft, send.kind])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait(cooldownLeft(localStorage)), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const problem = draftProblem(draft)
  const submit = async () => {
    if (problem || send.kind === 'sending' || cooldownLeft(localStorage) > 0) return
    setSend({ kind: 'sending' })
    try {
      const report = buildReport(draft, target, { app: __BUILD_TIME__, data: dataVersion }, snapshot)
      await cloud.addFeedback(report)
      markSent(localStorage)
      setSend({ kind: 'sent' })
    } catch (e) {
      const p = describeProblem(e, 'save')
      const title = p.kind === 'offline' ? 'Couldn\'t send: you seem to be offline.' : 'Couldn\'t send your feedback.'
      const detail = p.kind === 'offline'
        ? 'Your message is still here. Send it again when you\'re back online.'
        : `${p.kind === 'failed' ? p.detail.replace(/ They're kept.*$/, '') : ''} Your message is still here; try again in a moment.`.trim()
      setSend({ kind: 'error', title, detail })
    }
  }

  const type = FEEDBACK_TYPES.find((t) => t.id === draft.type)!
  return (
    <div className="picker-backdrop" onClick={onClose}>
      <div className="picker dialog feedback-dialog" role="dialog" aria-modal="true" aria-label="Send feedback" onClick={(e) => e.stopPropagation()}>
        <header className="picker-head">
          <h2>Send feedback</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="picker-scroll dialog-body feedback-body">
          {send.kind === 'sent' ? (
            <div className="feedback-sent" role="status">
              <p className="good"><b>✓ Thanks! Your feedback was sent.</b></p>
              <p className="muted">
                {draft.attach && snapshot ? 'Your run came with it, so the problem can be looked at exactly as you saw it.' : 'It\'s read by the developer.'}
              </p>
              <button className="btn primary" onClick={onClose}>Close</button>
            </div>
          ) : unavailable === 'snapshot' ? (
            <p className="hint">This tab shows a player's snapshot, so feedback is off here.</p>
          ) : unavailable ? (
            <p className="hint">Feedback needs the online site: open <a href="https://gesellschaftmd.com" target="_blank" rel="noreferrer">gesellschaftmd.com</a> to send it.</p>
          ) : (
            <>
              <div className="seg feedback-types" role="radiogroup" aria-label="What kind of feedback">
                {FEEDBACK_TYPES.map((t) => (
                  <button key={t.id} type="button" role="radio" aria-checked={draft.type === t.id}
                    className={`seg-btn${draft.type === t.id ? ' on' : ''}`} onClick={() => setDraft({ ...draft, type: t.id })}>
                    {t.label}
                  </button>
                ))}
              </div>
              <p className="muted small feedback-type-hint">{type.hint}</p>
              {gift && (
                <p className="feedback-about">
                  <span className="muted small">About</span> <GiftLabel gift={gift} icon={28} link={false} />
                  {target.context && <span className="muted small"> · {target.context}</span>}
                </p>
              )}
              <label className="feedback-field">
                <span className="small muted">What happened?</span>
                <textarea value={draft.message} maxLength={LIMITS.message} rows={5} autoFocus
                  placeholder={draft.type === 'bad_pick' ? 'e.g. It said Take, but this gift does nothing for a Rupture team because…' : 'Tell us what you saw or what you\'d like.'}
                  onChange={(e) => setDraft({ ...draft, message: e.target.value })} />
                <span className={`small feedback-count${draft.message.length > LIMITS.message - 50 ? ' warn' : ''}`}>{draft.message.length}/{LIMITS.message}</span>
              </label>
              <label className="feedback-attach">
                <input type="checkbox" checked={draft.attach} disabled={!snapshot} onChange={(e) => setDraft({ ...draft, attach: e.target.checked })} />
                <span>
                  Attach my run so it can be reproduced
                  <span className="muted small"> (team, gifts, floor and settings; no personal details)</span>
                </span>
              </label>
              {!snapshot && <p className="muted small">Your saved data is too big to attach; the message goes on its own.</p>}
              {draft.attach && snapshot && (
                <details className="feedback-what">
                  <summary className="small">What's attached</summary>
                  <ul className="small">
                    {rows.map((r) => <li key={r.id}><b>{r.label}:</b> {r.text}{r.detail && <span className="muted"> ({r.detail})</span>}</li>)}
                    <li className="muted">Also: this screen ({target.screen}), the site and data versions{cloud.cloudUnavailable() ? '' : ', and your account id if you\'re signed in'}.</li>
                  </ul>
                </details>
              )}
              {send.kind === 'error' && (
                <div className="sync-problem" role="alert">
                  <p className="sync-problem-title">{send.title}</p>
                  <p className="sync-problem-detail">{send.detail}</p>
                </div>
              )}
              <div className="feedback-foot">
                <span className="muted small">Read by the site's developer. Please don't include personal details.</span>
                <button className="btn primary" data-tap-once disabled={!!problem || send.kind === 'sending' || wait > 0} onClick={() => void submit()}
                  title={problem ?? undefined}>
                  {send.kind === 'sending' ? <><Spinner /> Sending…</> : send.kind === 'error' ? 'Try again' : wait > 0 ? `Wait ${Math.ceil(wait / 1000)} s` : 'Send'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
