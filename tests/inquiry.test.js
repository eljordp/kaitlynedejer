import assert from 'node:assert/strict'
import test from 'node:test'
import { composeBrief } from '../src/inquiry.js'
import { services } from '../src/content.js'

const sample = {
  person: ' Sample ', brand: 'A&B + Co.', details: 'A launch video? #spring',
  timeline: 'March', budget: '',
}

test('routes sponsored posts to management and the remaining services to the Collective', () => {
  for (const service of services) {
    const { href, text } = composeBrief(service, sample)
    const url = new URL(href)
    assert.equal(url.protocol, 'mailto:')
    const sponsored = service.title === 'Sponsored posts'
    assert.equal(url.pathname, sponsored ? 'kaitlyn@hillermediagroup.com' : 'kaitlynedejer@yahoo.com')
    assert.ok(text.includes(sponsored ? 'Hi Hiller Media Group,' : 'Hi Kaitlyn,'))
    assert.ok(text.includes(url.pathname))
  }
})

test('preserves special characters and project details in both versions', () => {
  const { href, text } = composeBrief(services[0], sample)
  const params = new URL(href).searchParams
  assert.deepEqual([...params.keys()], ['subject', 'body'])
  assert.ok(params.get('subject').includes(sample.brand))
  assert.ok(params.get('body').includes(sample.details))
  assert.match(params.get('body'), /Timeline: March\r\nBudget: To discuss/)
  assert.ok(text.endsWith(params.get('body')))
})

test('copy includes the reply address when switching to email after a form error', () => {
  const { href, text } = composeBrief(services[0], { ...sample, email: ' test+reply@example.com ' })
  assert.match(text, /Reply to: test\+reply@example.com/)
  assert.ok(text.endsWith(new URL(href).searchParams.get('body')))
})

test('service IDs are unique and keep management separate', () => {
  assert.deepEqual(services.map(service => service.id), ['ugc', 'sponsored', 'management', 'consulting'])
  assert.equal(services.find(service => service.id === 'sponsored').contact, 'Hiller Media Group')
})
