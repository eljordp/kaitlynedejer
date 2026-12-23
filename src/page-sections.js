// One list drives the page order, the menu, the top buttons and the skip link.
const anchors = { classes: '#sculpt', brands: '#brands', about: '#about', shop: '#shop' }
const labels = { classes: 'Classes', brands: 'Brand work', about: 'About', shop: 'Shop' }

export function pageSections(look, hasShop) {
  const visible = look.sections
    .filter(item => item.show && (item.id !== 'shop' || hasShop))
    .map(({ id }) => ({ id, label: labels[id], anchor: anchors[id] }))
  const ids = visible.map(item => item.id)
  const footerShop = ids.at(-1) === 'shop'
  return {
    nav: visible,
    main: ids.filter(id => id !== 'shop' || !footerShop),
    footerShop,
    heroActions: visible.filter(item => item.id === 'classes' || item.id === 'brands'),
    showsBrands: ids.includes('brands'),
    skip: ids.includes('classes')
      ? { anchor: anchors.classes, label: 'Skip to class bookings' }
      : { anchor: visible[0]?.anchor || '#links', label: 'Skip to content' },
  }
}

// Old bookmarks to a section she has hidden land on her contact links instead.
export function jumpTo(id, behavior) {
  if (!id) return
  const hidden = Object.values(anchors).includes('#' + id) ? document.getElementById('links') : null
  const target = document.getElementById(id) || hidden
  target?.scrollIntoView({ behavior })
}
