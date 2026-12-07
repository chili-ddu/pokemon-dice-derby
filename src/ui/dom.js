function element(tag, text, cls) {
  const el = document.createElement(tag)
  if (text !== undefined) el.textContent = text
  if (cls) el.className = cls
  return el
}

function control(text, fn, cls) {
  const el = element('button', text, cls)
  el.type = 'button'
  el.addEventListener('click', fn)
  return el
}

function animateStrip(walker, { frames, ticks }, index) {
  const strip = element('span', undefined, 'stride')
  walker.replaceChildren(strip)
  const total = ticks.reduce((sum, t) => sum + t, 0)
  let elapsed = 0
  const steps = frames.map((src, i) => {
    const img = element('img')
    img.src = src
    img.alt = ''
    strip.append(img)
    // A frame-wide gap keeps the next sprite out of view at fractional mobile widths.
    const step = { transform: 'translateX(' + -200 * i + '%)', offset: elapsed / total, easing: 'step-end' }
    elapsed += ticks[i]
    return step
  })
  steps.push({ transform: 'translateX(0)', offset: 1 })
  strip.animate(steps, { duration: (total * 1000) / 60, iterations: Infinity, delay: -index * 63 })
}

export { animateStrip, control, element }
