import { useState } from 'react'
import { Arrow } from '../components/Icons'
import { manage } from './helpers'

export default function SignIn({ expired, onSignedIn }) {
  const [email, setEmail] = useState('')
  const [verify, setVerify] = useState(false)
  const [sending, setSending] = useState('')
  const [resent, setResent] = useState(0)
  const [error, setError] = useState('')

  async function submit(event, resend = false) {
    event.preventDefault()
    if (sending) return
    setSending(verify && !resend ? 'Signing in…' : 'Sending…')
    setError('')
    try {
      if (verify && !resend) {
        const code = new FormData(event.currentTarget).get('code')
        await manage('POST', { action: 'verify', code, email })
        await onSignedIn()
      } else {
        await manage('POST', { action: 'login', email: email.trim() })
        setEmail(email.trim())
        setResent(count => resend ? count + 1 : 0)
        setVerify(true)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setSending('')
    }
  }

  return <main className="db-welcome">
    <div className="db-login">
      <img src="/img/kaitlyn-sculpt.jpg" alt="" />
      <form onSubmit={submit}>
        <div className="db-eyebrow">Private dashboard</div>
        <h1>{verify ? 'Check your email' : expired ? 'Sign in again' : 'Welcome back'}</h1>
        {verify ? <>
          <p>Enter the latest code sent to <strong>{email}</strong>. Wait a minute before requesting another.</p>
          <label>Sign-in code
            <input key={resent} name="code" required inputMode="numeric" autoFocus autoComplete="one-time-code"
              pattern="[0-9]{6,10}" minLength={6} maxLength={10} placeholder="Enter code" />
          </label>
        </> : <>
          <p>{expired ? 'Your session expired. Sign in to continue.' : 'Use your owner email to manage your classes, profile and links.'}</p>
          <label>Email address
            <input key="email" required type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com" autoComplete="email" disabled={!!sending} />
          </label>
        </>}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="db-primary" disabled={!!sending}>
          {sending || (verify ? 'Sign in' : 'Email me a code')} <Arrow dir="right" />
        </button>
        {verify && <div className="db-between">
          <button type="button" className="db-text" disabled={!!sending} onClick={event => submit(event, true)}>Send a new code</button>
          <button type="button" disabled={!!sending} className="db-text" onClick={() => {
            setVerify(false)
            setResent(0)
            setError('')
          }}>Change email</button>
        </div>}
        {resent > 0 && !error && <small role="status">New code sent.</small>}
      </form>
    </div>
  </main>
}
