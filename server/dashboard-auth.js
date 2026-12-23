import { env } from 'node:process'
import { databaseRows, RequestError, supabaseRequest } from './dashboard.js'
import { uuidPattern } from './dashboard-settings.js'

const cookieName = '__Host-dashboard'
const waitMessage = 'Too many sign-in requests. Please wait before trying again.'
const codePattern = /^\d{6,10}$/
const signInMessage = 'Sign in with the owner account.'
const invalidCode = 'Check the code in your latest email or request another one.'
const maxLifetime = 45 * 60

export function adminEmail() {
  return env.ADMIN_EMAIL?.trim().toLowerCase()
}

export function dashboardSession(req) {
  const prefix = cookieName + '='
  const pair = req.headers?.cookie?.split(/;\s*/).find(item => item.startsWith(prefix))
  const token = pair?.slice(prefix.length)
  return token && /^[a-zA-Z0-9_.-]{1,3800}$/.test(token) ? token : null
}

function setSession(res, token, seconds) {
  res.setHeader('Set-Cookie', cookieName + '=' + token + '; Path=/; Max-Age=' + seconds +
    '; HttpOnly; Secure; SameSite=Strict')
}

function verifiedOwner(user) {
  if (typeof user?.id !== 'string' || !uuidPattern.test(user.id) ||
      typeof user.email !== 'string' || user.email.toLowerCase() !== adminEmail() ||
      !user.email_confirmed_at || !Number.isFinite(Date.parse(user.email_confirmed_at))) {
    throw new RequestError(401, signInMessage)
  }
  return user.id
}

export async function authenticatedOwner(req) {
  const accessToken = dashboardSession(req)
  if (!accessToken) throw new RequestError(401, signInMessage)
  // Validate with Auth on every request. Never trust a decoded browser token.
  const response = await supabaseRequest('/auth/v1/user', { accessToken })
  if ([400, 401, 403].includes(response.status)) throw new RequestError(401, signInMessage)
  if (!response.ok) throw new Error('Auth unavailable')
  return verifiedOwner(await response.json())
}

// Supabase's admin link endpoint does not send an email or enforce delivery limits.
// The database serializes these checks across instances. A failed check never permits a send.
async function throttle(action) {
  const response = await supabaseRequest('/rest/v1/rpc/dashboard_try_login', {
    method: 'POST', serviceRole: true, body: { p_action: action },
  })
  if (!response.ok) throw new Error('Unable to check sign-in limit')
  const allowed = await response.json()
  if (allowed === false) throw new RequestError(429, waitMessage)
  if (allowed !== true) throw new Error('Invalid sign-in limit response')
}

async function emailCode() {
  const email = adminEmail()
  const apiKey = env.RESEND_API_KEY?.trim()
  if (!apiKey) throw new RequestError(503, 'Sign-in email has not been configured.')
  await throttle('login')
  // Auth converts magiclink to signup for a new owner. Both use email OTP verification.
  const generated = await supabaseRequest('/auth/v1/admin/generate_link', {
    method: 'POST', serviceRole: true, body: { type: 'magiclink', email },
  })
  if (generated.status === 429) throw new RequestError(429, waitMessage)
  if (!generated.ok) throw new Error('Unable to generate a sign-in code')
  const result = await generated.json()
  const code = result.email_otp
  if (typeof code !== 'string' || !codePattern.test(code) || result.email?.toLowerCase() !== email ||
      !['signup', 'magiclink'].includes(result.verification_type)) throw new Error('Invalid sign-in response')

  // The only recipient and sender come from server configuration. Never include a link or redirect.
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(8000), redirect: 'error',
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.RESEND_FROM?.trim() || 'Kaitlyn Edejer <onboarding@resend.dev>',
      to: [email],
      subject: 'Your website sign-in code',
      text: [
        'Use this code to sign in to the Kaitlyn Edejer dashboard.',
        code,
        'Keep this code private. If you didn’t request it, you can ignore this email.',
      ].join('\n\n'),
    }),
  })
  if (!response.ok) throw new RequestError(503, 'Unable to email a code right now. Please try again later.')
}

async function verify(res, email, code) {
  if (typeof code !== 'string' || !codePattern.test(code)) throw new RequestError(400, invalidCode)
  await throttle('verify')
  const response = await supabaseRequest('/auth/v1/verify', {
    method: 'POST', body: { email, token: code, type: 'email' },
  })
  if (response.status === 429) throw new RequestError(429, waitMessage)
  if (response.status >= 500) throw new Error('Auth unavailable')
  if (!response.ok) throw new RequestError(401, invalidCode)
  const { user, access_token: token, expires_in: lifetime } = await response.json()
  const ownerId = verifiedOwner(user)
  if (typeof token !== 'string' || !/^[a-zA-Z0-9_.-]{1,3800}$/.test(token) ||
      !Number.isInteger(lifetime) || lifetime < 1) throw new Error('Invalid session')

  // Pin the verified account once. An email reused by another Auth user cannot take over.
  const [row] = await databaseRows(
    'site_settings?id=eq.1&or=(owner_id.is.null,owner_id.eq.' + ownerId + ')&select=owner_id',
    { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: { owner_id: ownerId } },
  )
  if (row?.owner_id !== ownerId) throw new RequestError(401, signInMessage)
  setSession(res, token, Math.min(maxLifetime, lifetime))
}

export async function handleSignIn(req, res, input) {
  const { action, email, code } = input
  if (action === 'logout') {
    const accessToken = dashboardSession(req)
    setSession(res, '', 0)
    if (accessToken) {
      // Clear this browser even if the provider is unavailable or the token already expired.
      await supabaseRequest('/auth/v1/logout?scope=local', { method: 'POST', accessToken }).catch(() => {})
    }
    return
  }
  if (action !== 'login' && action !== 'verify') throw new RequestError(400, 'Unknown sign-in request.')
  if (typeof email !== 'string' || email.trim().toLowerCase() !== adminEmail()) {
    throw new RequestError(403, signInMessage)
  }
  if (action === 'verify') return verify(res, adminEmail(), code)
  return emailCode()
}
