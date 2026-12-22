// Public destinations. Keep the instructor accounts separate from the creator accounts.
export const links = {
  studio: 'https://www.thematwellness.com/vallejo',
  policies: 'https://www.thematwellness.com/studio-policies',
  directions: 'https://www.google.com/maps/search/?api=1&query=The+Mat+8332+Bennington+Ct+Vallejo+CA+94591',
  pinkRoom: 'https://www.thepinkroompilates.com/class-schedule',
  pinkDirections: 'https://www.google.com/maps/search/?api=1&query=The+Pink+Room+Pilates+104+Browns+Valley+Pkwy+Vacaville+CA',
  events: 'https://docs.google.com/forms/d/e/1FAIpQLSec2_byRjvc9AULCKyb5pn_EidPLUu1J_Wk0TWWJeehD7_Qog/viewform',
  sculptIG: 'https://www.instagram.com/sculptwithkaitlyn/',
  sculptTT: 'https://www.tiktok.com/@sculptwithkaitlyn',
  collective: 'https://www.kaitlynedejercollective.com/',
  linktree: 'https://linktr.ee/kaitlynedejer',
}
// Where each studio's classes are booked. Both run the same booking widget (?_mt=).
export const studios = {
  mat: { name: 'The Mat', city: 'Vallejo', site: links.studio, instructor: '6139' },
  pink: { name: 'The Pink Room', city: 'Vacaville', site: links.pinkRoom, instructor: '6117' },
}
export const socials = [
  ['Instagram', 'https://www.instagram.com/kaitlynedejer/', 'ig'],
  ['TikTok', 'https://www.tiktok.com/@kaitlynedejer', 'tt'],
  ['YouTube', 'https://www.youtube.com/@kaitlynedejer', 'yt'],
  ['Pinterest', 'https://www.pinterest.com/kaitlynnedejer/', 'pin'],
  ['LinkedIn', 'https://www.linkedin.com/in/kaitlyn-edejer-7120011b8/', 'li'],
  ['Linktree', links.linktree, 'tree'],
]
export const shops = [
  ['ShopMy', 'https://shopmy.us/shop/kaitlynedejerr'],
  ['Amazon storefront', 'https://www.amazon.com/shop/kaitlynedejer'],
  ['Poshmark', 'https://poshmark.com/closet/kaitlynedejer'],
  ['LTK', 'https://www.shopltk.com/explore/kaitlynedejer'],
  ['KK’s photo presets', 'https://www.etsy.com/shop/KKsPresetsShop'],
]
export const inbox = 'kaitlynedejer@yahoo.com'
export const services = [
  {
    id: 'ugc',
    title: 'UGC video & photography',
    text: 'I make short videos and product photos for your channels, from a morning matcha routine to three ways to style one jacket.',
    email: inbox,
  },
  {
    id: 'sponsored',
    title: 'Sponsored posts',
    text: 'Reach my audience with a sponsored Reel or TikTok. Share your launch date and the product you’d like me to try.',
    email: 'kaitlyn@hillermediagroup.com',
    contact: 'Hiller Media Group',
  },
  {
    id: 'management',
    title: 'Social media management',
    text: 'Through Kaitlyn Edejer Collective, I plan and make an ongoing mix of videos, photos and branded posts for your accounts.',
    email: inbox,
  },
  {
    id: 'consulting',
    title: '1:1 consulting',
    text: 'Bring your social accounts and goals to a one-on-one session. We’ll look at what’s working and plan what to post next.',
    email: inbox,
  },
]
// Selected work: her top brand TikToks. video is a file in public/video, image its cover in public/img.
// views: the count shown on the post, read December 21, 2026.
export const samples = [
  { title: 'Burt’s Bees', label: 'Sponsored TikTok', views: '32.1M', image: 'burts-bees', video: 'burts-bees', url: 'https://www.tiktok.com/@kaitlynedejer/video/7534802105815665934' },
  { title: 'Clorox', label: 'Sponsored TikTok', views: '13.3M', image: 'clorox', video: 'clorox', url: 'https://www.tiktok.com/@kaitlynedejer/video/7642023041878281486' },
  { title: 'Herbal Essences', label: 'Sponsored TikTok', views: '12.2M', image: 'herbal-essences', video: 'herbal-essences', url: 'https://www.tiktok.com/@kaitlynedejer/video/7381498266531220778' },
  { title: 'Hanes', label: 'Brand partner TikTok', views: '10.1M', image: 'hanes-drawer', video: 'hanes-drawer', url: 'https://www.tiktok.com/@kaitlynedejer/video/7607968435536022815' },
  { title: 'Kipling', label: 'Brand partner TikTok', views: '3.6M', image: 'kipling', video: 'kipling', url: 'https://www.tiktok.com/@kaitlynedejer/video/7387438079700716846' },
  { title: 'FLRT', label: 'Sponsored TikTok, before Sculpt', views: '1.9M', image: 'flrt', video: 'flrt', url: 'https://www.tiktok.com/@kaitlynedejer/video/7668743614389964045' },
]
// More of her most viewed posts, as a ranked list. Rows with a video open the full-screen viewer; the rest link out. Views as shown on each post, read December 21, 2026.
export const topPosts = [
  { views: '4.6M', title: 'Christmas decor shopping at JCPenney', video: 'jcpenney', where: 'TikTok', url: 'https://www.tiktok.com/@kaitlynedejer/video/7441311661681593630' },
  { views: '3.9M', title: 'Team sweet or sour at Dutch Bros', video: 'dutch-bros', where: 'TikTok', url: 'https://www.tiktok.com/@kaitlynedejer/video/7491373951965252910' },
  { views: '3.3M', title: 'Apartment upgrades with Wayfair', video: 'wayfair', where: 'TikTok', url: 'https://www.tiktok.com/@kaitlynedejer/video/7533344764452769038' },
  { views: '3.2M', title: 'Fresh socks with Hanes', video: 'hanes-socks', where: 'TikTok', url: 'https://www.tiktok.com/@kaitlynedejer/video/7609003872744410381' },
  { views: '2.5M', title: 'Selling my closet on Poshmark', video: 'poshmark', where: 'TikTok', url: 'https://www.tiktok.com/@kaitlynedejer/video/7352955866682903854' },
  { views: '1.4M', title: 'My to-go drawer with Theraflu', video: 'theraflu', where: 'TikTok', url: 'https://www.tiktok.com/@kaitlynedejer/video/7548526978341621006' },
  { views: '485K', title: 'Pottery Barn Dorm makeover', video: 'pottery-barn', where: 'TikTok', url: 'https://www.tiktok.com/@kaitlynedejer/video/7340707118527499566' },
  { views: '366K', title: 'Girls’ trip to Tahoe', where: 'Instagram', url: 'https://www.instagram.com/reel/DgncqJoh_XW/' },
  { views: '189K', title: 'VICI outlet try-on', video: 'vici', where: 'Instagram', url: 'https://www.instagram.com/reel/DfIokZiyQv6/' },
  { views: '183K', title: 'Photo booth date at Photomatica', where: 'Instagram', url: 'https://www.instagram.com/reel/Dd70HK-S9eR/' },
]
// Brands from her posts (ads and tags) and her USF interview. Shown in the moving band under the cover.
export const brands = ['Burt’s Bees', 'Clorox', 'Herbal Essences', 'Hanes', 'Walmart', 'Wayfair', 'Kipling', 'JCPenney', 'Dutch Bros', 'Theraflu', 'Pottery Barn', 'Nike', 'lululemon', 'SKIMS', 'Keurig', 'Jollibee', 'Vitaminwater', 'Six Flags']
// Audience numbers for brands. Only figures read off her public profiles, with the date read.
// Empty until checked: the row stays hidden.
export const stats = {
  checked: 'Public counts, December 2026',
  items: [
    ['92M', 'views on my top 12 brand TikToks'],
    ['32.1M', 'on one Burt’s Bees ad'],
    ['12', 'brand TikToks past 1M views'],
  ],
}
// Sculpt section picture. A clip of her teaching goes in public/video; the photo shows until then.
export const sculptMedia = {
  video: 'sculpt-class',
  image: 'sculpt-class',
  alt: 'Kaitlyn teaching Yoga Sculpt at The Mat',
}
// Short silent loop in the private class box.
export const eventMedia = { video: 'sip-sculpt', image: 'sip-sculpt' }
