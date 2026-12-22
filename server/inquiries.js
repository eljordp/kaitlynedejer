import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { env } from 'node:process'
import { inbox, services } from '../src/content.js'
import { uuidPattern, readSettings } from './dashboard-settings.js'
import { databaseConfigured, RequestError, supabaseRequest } from './dashboard.js'

const testSender = 'Kaitlyn Edejer <onboarding@resend.dev>'
const unavailable = 'Please use your email app to send this inquiry.'

function validEmail(email) {
  if (email.length > 254 || /[\s\p{Cc}]/u.test(email)) return false
  const [local, domain, ...extra] = email.split('@')
  if (!domain || extra.length || local.length > 64 || !/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i.test(local) ||
      local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false
  const labels = domain.split('.')
  return labels.length > 1 && labels.every(label =>
    /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
}

function sender() {
  return env.RESEND_FROM?.trim() || testSender
}

export function inquiryAvailability() {
  const from = sender()
  const address = from.match(/^[^<>\r\n]*<([^<>]+)>$/)?.[1] || from
  const custom = !/(@|\.)resend\.dev$/i.test(address)
  const owner = env.ADMIN_EMAIL?.trim().toLowerCase() === inbox.toLowerCase()
  const enabled = Boolean(databaseConfigured() && env.RESEND_API_KEY?.trim() && validEmail(address) &&
    (custom || owner))
  return { enabled, sponsored: enabled && custom }
}

function field(input, key, max, optional = false) {
  const value = input[key] === undefined && optional ? '' : input[key]
  const invalid = 'Check the ' + key + ' field (up to ' + max + ' characters).'
  if (typeof value !== 'string' || value.length > max || !value.isWellFormed() || (!optional && !value.trim())) {
    throw new RequestError(400, invalid)
  }
  const checked = key === 'details' ? value.replace(/[\r\n\t]/g, '') : value
  if (/[\p{Cc}\u2028\u2029]/u.test(checked)) throw new RequestError(400, invalid)
  return value.trim().replace(/\r\n?/g, '\n')
}

function parseInquiry(input) {
  if (input.website !== undefined && input.website !== '') throw new RequestError(400, unavailable)
  if (typeof input.requestKey !== 'string' || !uuidPattern.test(input.requestKey)) {
    throw new RequestError(400, 'Please reopen the form and try again.')
  }
  const service = services.find(item => item.id === input.service)
  if (!service) throw new RequestError(400, 'Choose a service.')
  const email = field(input, 'email', 254)
  if (!validEmail(email)) throw new RequestError(400, 'Enter one valid email address.')
  const fields = {
    person: field(input, 'person', 64),
    brand: field(input, 'brand', 80),
    email,
    service: service.title,
    details: field(input, 'details', 600),
    timeline: field(input, 'timeline', 70, true),
    budget: field(input, 'budget', 60, true),
  }
  return { key: input.requestKey.toLowerCase(), fields, service }
}

function clientHash(req) {
  const forwarded = req.headers['x-vercel-forwarded-for']?.split(',')[0]?.trim()
  const address = forwarded || req.socket?.remoteAddress || ''
  return createHmac('sha256', env.SUPABASE_SERVICE_ROLE_KEY.trim())
    .update('inquiry-client:' + (isIP(address) ? address : 'unknown')).digest('hex')
}

async function notify(key, fields, service) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(8000), redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY.trim(),
      'Content-Type': 'application/json',
      'Idempotency-Key': 'website-inquiry/' + key,
    },
    body: JSON.stringify({
      from: sender(),
      to: [service.email],
      reply_to: fields.email,
      subject: fields.brand + ' — ' + service.title + ' inquiry',
      text: [
        fields.person + ' from ' + fields.brand + ' is interested in ' + service.title + '.',
        fields.email,
        '',
        fields.details,
        '',
        'Requested timeline — ' + (fields.timeline || 'Flexible'),
        'Budget — ' + (fields.budget || 'To discuss'),
      ].join('\n'),
    }),
  })
  return response.ok
}

export async function submitInquiry(req, input) {
  const { key, fields, service: route } = parseInquiry(input)
  const { enabled, sponsored } = inquiryAvailability()
  if (!enabled || (route.email !== inbox && !sponsored)) throw new RequestError(503, unavailable)

  // A content edit can rename an offering but never change its recipient.
  const published = await readSettings().catch(() => null)
  const title = published?.settings?.content.brand.services.find(row => row.id === route.id)?.title
  const service = { ...route, title: title ? title.replace(/[\r\n]+/g, ' ') : route.title }
  fields.service = service.title
  const response = await supabaseRequest('/rest/v1/rpc/dashboard_save_inquiry', {
    method: 'POST', serviceRole: true,
    body: { p_key: key, p_client: clientHash(req), p_fields: fields },
  })
  if (!response.ok) throw new Error('Inquiry unavailable')
  const state = await response.json()
  if (state === 'limited') throw new RequestError(429, 'Too many requests. Please try again later or use email.')
  if (state === 'conflict') throw new RequestError(409, 'The last request was different. Please reopen the form.')
  if (['sent', 'pending', 'failed'].includes(state)) return { saved: true, notified: state === 'sent' }
  if (state !== 'new') throw new Error('Unrecognized inquiry response')

  // The inquiry is now in the owner's inbox, even if the notification provider is down.
  const notified = await notify(key, fields, service).catch(() => false)
  // A failed status update leaves this row pending, never eligible for a second send.
  await supabaseRequest('/rest/v1/inquiries?request_key=eq.' + key + '&delivery=eq.pending', {
    method: 'PATCH', serviceRole: true, body: { delivery: notified ? 'sent' : 'failed' },
  }).catch(() => {})
  return { saved: true, notified }
}
