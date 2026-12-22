import { defaultContent } from './editor-model.js'
import { shops, socials } from './content.js'

const link = ([label, url]) => ({ label, url })

export const defaultSettings = {
  intro: 'I teach Yoga Sculpt in Vallejo and Vacaville, and create fashion, fitness and lifestyle content for brands.',
  bio: 'I grew up in the Bay Area and started sharing outfits online in 2020. My goal is to inspire other girls and women to embrace their bodies, souls, minds and lives with confidence. I only promote brands that I like, and I just want to connect with people and spread positivity.',
  socials: socials.map(link),
  shops: shops.map(link),
  content: defaultContent,
  events: [],
  overrides: {},
}
