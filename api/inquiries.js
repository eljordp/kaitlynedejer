import { checkOrigin, jsonHeaders, readJson, RequestError, sendJson } from '../server/dashboard.js'
import { inquiryAvailability, submitInquiry } from '../server/inquiries.js'

export default async function inquiries(req, res) {
  jsonHeaders(res)
  if (req.method === 'GET') return sendJson(res, 200, inquiryAvailability())
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return sendJson(res, 405, { error: 'Use GET or POST for inquiries.' })
  }
  try {
    checkOrigin(req)
    const input = await readJson(req, 12 * 1024)
    return sendJson(res, 200, await submitInquiry(req, input))
  } catch (error) {
    if (error instanceof RequestError) return sendJson(res, error.status, { error: error.message })
    return sendJson(res, 503, { error: 'Unable to confirm your inquiry. Please try again or use email.' })
  }
}
