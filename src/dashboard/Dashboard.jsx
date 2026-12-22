import { useEffect, useState } from 'react'
import { Arrow, Heart } from '../components/Icons'
import { Icon } from './Controls'
import SignIn from './SignIn'
import Schedule from './Schedule'
import { Profile, Links } from './Profile'
import Inquiries from './Inquiries'
import { manage } from './helpers'
import './dashboard.css'

const sections = ['Classes', 'Profile', 'Links', 'Inquiries']

export default function Dashboard() {
  const [account, setAccount] = useState(null)
  const [draft, setDraft] = useState(null)
  const [screen, setScreen] = useState('loading')
  const [section, setSection] = useState('Classes')
  const [pending, setPending] = useState('')
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const dirty = account && JSON.stringify(account.settings) !== JSON.stringify(draft)

  useEffect(() => {
    const controller = new AbortController()
    manage('GET', null, controller.signal).then(data => {
      if (controller.signal.aborted) return
      setAccount(data)
      setDraft(data.settings)
      setScreen('ready')
    }).catch(err => {
      if (controller.signal.aborted) return
      setScreen(err.status === 401 ? 'signin' : 'failure')
      setError(err)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!dirty) return
    const warn = event => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4500)
    return () => clearTimeout(timer)
  }, [notice])

  function selectSection(name) {
    setSection(name)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function update(patch) {
    setDraft({ ...draft, ...patch })
    setNotice('')
    if (error?.status !== 409) setError(null)
  }

  function handleError(err) {
    if (err.status === 401) setScreen('signin')
    setError(err)
  }

  // A refresh can update the inbox and class feed without changing a draft
  // or promoting its revision past edits made on another device.
  async function refresh(discard = false) {
    if (discard && dirty && !window.confirm('Discard your unsaved changes and load the latest version?')) return
    setPending('refresh')
    setNotice('')
    try {
      const data = await manage('GET')
      const keep = !discard && dirty && data.email === account.email
      if (keep) {
        setAccount({ ...data, settings: account.settings, revision: account.revision })
      } else {
        setAccount(data)
        setDraft(data.settings)
      }
      setScreen('ready')
      if (keep && data.revision !== account.revision) {
        setError({ status: 409 })
      } else {
        setError(null)
        if (screen === 'ready') setNotice('Dashboard refreshed')
      }
    } catch (err) {
      // A verified code is single use. Retry just this read on a service outage.
      if (screen !== 'ready') setScreen('failure')
      handleError(err)
    } finally {
      setPending('')
    }
  }

  async function save() {
    if (pending || !dirty) return
    if (!draft.intro.trim() || !draft.bio.trim()) {
      selectSection('Profile')
      setError(new Error('Fill in both profile fields to save.'))
      return
    }
    setPending('save')
    setNotice('')
    try {
      const { settings, revision } = await manage('PUT', { settings: draft, revision: account.revision })
      setAccount({ ...account, settings, revision })
      setDraft(settings)
      setError(null)
      setNotice('Changes saved to your website')
    } catch (err) {
      handleError(err)
    } finally {
      setPending('')
    }
  }

  async function logout() {
    if (dirty && !window.confirm('Discard your unsaved changes and sign out?')) return
    setPending('logout')
    try {
      await manage('POST', { action: 'logout' })
      setAccount(null)
      setDraft(null)
      setError(null)
      setNotice('')
      setSection('Classes')
      setScreen('signin')
    } catch (err) {
      handleError(err)
    } finally {
      setPending('')
    }
  }

  const conflict = error?.status === 409
  return <div className="db">
    <header className="db-top">
      <div className="db-wrap db-between">
        <div className="signature">Kaitlyn Edejer<Heart /></div>
        <a href="/" className="db-text" target="_blank" rel="noopener noreferrer">View website <Arrow /></a>
      </div>
    </header>
    {screen === 'loading' && <p role="status" className="db-center">Opening your dashboard…</p>}
    {screen === 'failure' && <main className="db-center">
      <h1>Dashboard unavailable</h1>
      <p role="alert">{error.message}</p>
      <button className="db-primary" disabled={!!pending} onClick={() => refresh()}>
        {pending ? 'Retrying…' : 'Try again'}
      </button>
    </main>}
    {screen === 'signin' && <SignIn expired={!!account} onSignedIn={() => refresh()} />}
    {screen === 'ready' && <>
      <div className="db-wrap db-layout" aria-busy={!!pending} inert={!!pending}>
        <aside>
          <div className="db-greeting">
            <img src="/img/kaitlyn-sculpt.jpg" alt="" />
            <div><b>Hi, Kaitlyn</b><small title={account.email}>{account.email}</small></div>
          </div>
          <nav aria-label="Dashboard">
            {sections.map(name => <button key={name} aria-current={section === name ? 'page' : undefined}
              onClick={() => selectSection(name)}><Icon name={name.toLowerCase()} />{name}</button>)}
          </nav>
          <div className="db-tools">
            <button className="db-text" onClick={() => refresh()}><Icon name="refresh" />{pending === 'refresh' ? 'Refreshing…' : 'Refresh'}</button>
            <button className="db-text" onClick={logout}><Icon name="logout" />{pending === 'logout' ? 'Signing out…' : 'Sign out'}</button>
          </div>
        </aside>
        <main>
          {section === 'Classes' && <Schedule account={account} draft={draft} update={update} />}
          {section === 'Profile' && <Profile draft={draft} update={update} />}
          {section === 'Links' && <Links draft={draft} update={update} />}
          {section === 'Inquiries' && <Inquiries items={account.inquiries} />}
        </main>
      </div>
      {(dirty || error || notice) && <div className="db-tray">
        <div className="db-wrap db-between">
          {error ? <span role="alert">{conflict ? 'Your website changed elsewhere. Copy any edits you want to keep before reloading.' : error.message}</span>
            : <span role="status">{dirty ? 'Unsaved changes' : <><Icon name="check" />{notice}</>}</span>}
          {conflict ? <button className="db-primary" disabled={!!pending} onClick={() => refresh(true)}>Reload latest</button>
            : dirty ? <div className="db-actions">
              <button className="db-light" disabled={!!pending} onClick={() => {
                if (window.confirm('Discard all unsaved changes?')) {
                  setDraft(account.settings)
                  setError(null)
                }
              }}>Discard</button>
              <button className="db-primary" disabled={!!pending} onClick={save}>{pending === 'save' ? 'Saving…' : 'Save changes'}</button>
            </div> : <button className="db-icon" aria-label="Dismiss" onClick={() => { setNotice(''); setError(null) }}><Icon name="close" /></button>}
        </div>
      </div>}
    </>}
  </div>
}
