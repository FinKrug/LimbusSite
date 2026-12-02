// The site owner's feedback inbox (t16), on Home › Settings when signed in as the owner
// (cloud.ADMIN_EMAILS; firestore.rules is what actually lets only them read reports).
// Each report can be opened as a test tab with the player's snapshot (lib/sandbox.ts).
import { useEffect, useMemo, useState } from 'react'
import * as cloud from '../lib/cloud'
import { gameData } from '../lib/data'
import { FEEDBACK_TYPES } from '../lib/feedback'
import { Spinner } from './SyncPanel'

type Filter = 'new' | 'all'

export function FeedbackInbox() {
  const [items, setItems] = useState<cloud.FeedbackItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('new')
  const [reload, setReload] = useState(0)
  const gifts = useMemo(() => new Map(gameData.gifts.map((g) => [g.id, g.name])), [])

  useEffect(() => {
    let live = true
    cloud.listFeedback()
      .then((list) => { if (live) { setItems(list); setError(null) } })
      .catch((e) => { if (live) setError((e as { message?: string }).message ?? String(e)) })
    return () => { live = false }
  }, [reload])

  const setStatus = async (item: cloud.FeedbackItem, status: cloud.FeedbackItem['status']) => {
    setItems((l) => l?.map((x) => (x.id === item.id ? { ...x, status } : x)) ?? l)
    try {
      await cloud.setFeedbackStatus(item.id, status)
    } catch (e) {
      setItems((l) => l?.map((x) => (x.id === item.id ? item : x)) ?? l)
      setError(`Couldn't change the status: ${(e as { message?: string }).message ?? String(e)}`)
    }
  }
  const download = (item: cloud.FeedbackItem) => {
    const blob = new Blob([item.snapshot ?? ''], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `GesellschaftMD-feedback-${item.id.slice(0, 8)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const shown = (items ?? []).filter((x) => filter === 'all' || x.status === 'new')
  const newCount = (items ?? []).filter((x) => x.status === 'new').length
  return (
    <section className="panel settings-card inbox">
      <div className="inbox-head">
        <h2>Feedback inbox {items && <span className="muted small">{newCount} new · {items.length} in all</span>}</h2>
        <div className="seg" role="group" aria-label="Show">
          <button className={filter === 'new' ? 'seg-btn on' : 'seg-btn'} aria-pressed={filter === 'new'} onClick={() => setFilter('new')}>New</button>
          <button className={filter === 'all' ? 'seg-btn on' : 'seg-btn'} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
        </div>
        <button className="btn" onClick={() => { setItems(null); setReload((n) => n + 1) }}>Refresh</button>
      </div>
      <p className="muted small">Only you see this. Open a snapshot to see the site exactly as the player had it, in a tab that saves nothing.</p>
      {error && <p className="bad small" role="alert">{error}</p>}
      {!items && !error && <p className="muted sync-busy"><Spinner /> Loading feedback…</p>}
      {items && shown.length === 0 && <p className="muted">{filter === 'new' ? 'Nothing new.' : 'No feedback yet.'}</p>}
      <ul className="inbox-list">
        {shown.map((x) => (
          <li key={x.id} className={`inbox-item inbox-${x.status}`}>
            <div className="inbox-meta small">
              <span className="tag">{FEEDBACK_TYPES.find((t) => t.id === x.type)?.label ?? x.type}</span>
              <span className="muted">{x.createdAt ? new Date(x.createdAt).toLocaleString() : ''}</span>
              <span className="muted">on <code>{x.screen || '?'}</code></span>
              <span className="muted">{x.uid ? 'signed in' : 'signed out'}</span>
            </div>
            {(x.giftId || x.context) && (
              <p className="small inbox-about">
                {x.giftId && <b>{gifts.get(x.giftId) ?? x.giftId}</b>}{x.giftId && x.context ? ' · ' : ''}{x.context}
              </p>
            )}
            <p className="inbox-message">{x.message}</p>
            <div className="inbox-actions">
              {x.snapshot
                ? <>
                    <a className="btn primary" href={`./?snapshot=${encodeURIComponent(x.id)}`} target="_blank" rel="noreferrer">Open snapshot</a>
                    <button className="btn" onClick={() => download(x)}>Download as backup</button>
                  </>
                : <span className="muted small">No snapshot (the player turned it off)</span>}
              <label className="small inbox-status">
                Status{' '}
                <select value={x.status} onChange={(e) => void setStatus(x, e.target.value as cloud.FeedbackItem['status'])}>
                  <option value="new">New</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="fixed">Fixed</option>
                </select>
              </label>
              <span className="muted small" title="Site build and game data the player had">build {x.appVersion || '?'} · data {x.dataVersion ? x.dataVersion.slice(0, 10) : '?'}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
