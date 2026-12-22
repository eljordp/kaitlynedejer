import { Buffer } from 'node:buffer'
import { env } from 'node:process'
import { isRehearsal } from './editor-mode.js'

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function databaseConfigured() {
  return !isRehearsal(env) && Boolean(env.SUPABASE_URL?.trim() && env.SUPABASE_SERVICE_ROLE_KEY?.trim())
}

// Return the Response so callers can distinguish conflicts, auth errors and outages.
// Never forward browser headers, caller-supplied URLs or upstream error text.
export async function supabaseRequest(path, {
  method = 'GET', body, headers = {}, serviceRole = false, accessToken,
} = {}) {
  if (isRehearsal(env)) throw new Error('Database disabled during rehearsal')
  const base = new URL(env.SUPABASE_URL.trim())
  const url = new URL(path, base)
  const key = (serviceRole ? env.SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_ANON_KEY)?.trim()
  if (!key || base.protocol !== 'https:' || url.origin !== base.origin || !/^\/(auth|rest)\/v1\//.test(path)) {
    throw new Error('Invalid database configuration')
  }
  // New sb_secret_ and sb_publishable_ keys are not JWTs.
  const bearer = accessToken || (!key.startsWith('sb_') && key)
  return fetch(url, {
    method, signal: AbortSignal.timeout(8000), redirect: 'error', cache: 'no-store',
    headers: {
      ...headers,
      apikey: key,
      ...(bearer && { Authorization: 'Bearer ' + bearer }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

export async function databaseRows(path, options) {
  const response = await supabaseRequest('/rest/v1/' + path, { ...options, serviceRole: true })
  if (!response.ok) throw new Error('Database unavailable')
  const rows = await response.json()
  if (!Array.isArray(rows)) throw new Error('Invalid database response')
  return rows
}

export function jsonHeaders(res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
}

export function sendJson(res, status, body) {
  res.statusCode = status
  return res.end(JSON.stringify(body))
}

export function checkOrigin(req) {
  const { origin, host, 'sec-fetch-site': site } = req.headers ?? {}
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new RequestError(403, 'Open the dashboard on this website.')
  }
  if (req.method === 'GET' && !origin) return
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
  if (!host || (origin !== 'https://' + host && !(local && origin === 'http://' + host))) {
    throw new RequestError(403, 'Open the dashboard on this website.')
  }
}

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// Vercel parses JSON ahead of time. Vite passes the original request stream.
export async function readJson(req, maxBytes) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers?.['content-type'] ?? '')) {
    throw new RequestError(415, 'Send a JSON request.')
  }
  const tooLarge = new RequestError(413, 'This request is too large.')
  if (Number(req.headers['content-length']) > maxBytes) throw tooLarge
  const malformed = new RequestError(400, 'Invalid JSON request.')
  try {
    let body = req.body
    if (body === undefined) {
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += Buffer.byteLength(chunk)
        if (size > maxBytes) throw tooLarge
        chunks.push(Buffer.from(chunk))
      }
      body = Buffer.concat(chunks)
    }
    const raw = typeof body === 'string' || Buffer.isBuffer(body)
    if (Buffer.byteLength(raw ? body : JSON.stringify(body)) > maxBytes) throw tooLarge
    if (raw) body = JSON.parse(body.toString())
    if (!isRecord(body)) throw malformed
    return body
  } catch (error) {
    throw error === tooLarge ? tooLarge : malformed
  }
}
