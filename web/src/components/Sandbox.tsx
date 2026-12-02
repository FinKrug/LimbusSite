// The banner across a "Load this snapshot" tab (t16): whose report it is and that nothing is saved.
import { gameData } from '../lib/data'
import { FEEDBACK_TYPES } from '../lib/feedback'
import type { SandboxInfo } from '../lib/sandbox'

export function SandboxBanner({ info }: { info: SandboxInfo }) {
  const type = FEEDBACK_TYPES.find((t) => t.id === info.type)?.label ?? info.type
  const gift = info.giftId ? gameData.gifts.find((g) => g.id === info.giftId)?.name ?? info.giftId : null
  const dataChanged = info.dataVersion && gameData.generatedAt && info.dataVersion !== gameData.generatedAt
  return (
    <div className="sandbox-banner" role="note">
      <p>
        <b>Player's snapshot</b> · {type}{gift ? ` · ${gift}` : ''}{info.context ? ` · ${info.context}` : ''} ·{' '}
        sent {info.createdAt ? new Date(info.createdAt).toLocaleString() : 'at an unknown time'} from <code>{info.screen}</code>
        {info.signedIn ? ' (signed in)' : ' (signed out)'}
      </p>
      <p className="sandbox-message">“{info.message}”</p>
      <p className="small">
        Nothing in this tab is saved or synced; your own data is untouched. Close the tab when you're done.
        {dataChanged && <> The game data has been updated since this was sent ({new Date(info.dataVersion).toLocaleDateString()} → {new Date(gameData.generatedAt!).toLocaleDateString()}), so some picks may differ.</>}
      </p>
    </div>
  )
}

export function SandboxMessage({ text, error }: { text: string; error?: boolean }) {
  return (
    <div className="sandbox-wait">
      <h1>GesellschaftMD</h1>
      <p className={error ? 'bad' : 'muted'}>{text}</p>
      {error && <p><a href="./">Open the site normally</a></p>}
    </div>
  )
}
