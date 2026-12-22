import { shops, socials } from './content.js'

const link = ([label, url]) => ({ label, url })

export const defaultSettings = {
  intro: 'I teach Yoga Sculpt in Vallejo and create fashion, fitness, and lifestyle content for brands.',
  bio: 'I grew up in the Bay Area and started sharing outfits online in 2020. These days, you’ll find me teaching a heated Sculpt class in Vallejo or filming in San Francisco, usually with a matcha in hand.',
  socials: socials.map(link),
  shops: shops.map(link),
  events: [],
  overrides: {},
}
