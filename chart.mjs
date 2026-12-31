const $ = (id) => document.getElementById(id)
export const usd = (x) =>
  x.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  })
export const pct = (x) => (x > 0 ? '+' : '') + (x * 100).toFixed(2) + '%'
export const dateLabel = (d) =>
  new Date(d).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
function compact(v) {
  v = +v.toPrecision(6)
  const n = Math.abs(v)
  return (
    '$' +
    (n >= 1e9
      ? +(v / 1e9).toPrecision(5) + 'B'
      : n >= 1e6
        ? +(v / 1e6).toPrecision(5) + 'M'
        : n >= 1000
          ? +(v / 1000).toPrecision(5) + 'k'
          : +v.toPrecision(4))
  )
}
export function spark(values, color, id) {
  const a = values.filter(Number.isFinite)
  if (a.length < 2) return ''
  let low = Infinity,
    high = -Infinity
  for (const v of a) {
    low = Math.min(v, low)
    high = Math.max(v, high)
  }
  const d = a
    .map(
      (v, i) =>
        (i ? 'L' : 'M') +
        ((i * 100) / (a.length - 1)).toFixed(1) +
        ' ' +
        (38 - ((v - low) / (high - low || 1)) * 34).toFixed(1),
    )
    .join('')
  return (
    '<svg class="spark" viewBox="0 0 100 48" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="' +
    id +
    '" x2="0" y2="1"><stop stop-color="' +
    color +
    '" stop-opacity=".24"/><stop offset="1" stop-color="' +
    color +
    '" stop-opacity="0"/></linearGradient></defs><path d="' +
    d +
    'V48H0Z" fill="url(#' +
    id +
    ')"/><path d="' +
    d +
    '" fill="none" stroke="' +
    color +
    '" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>'
  )
}
export function chart() {
  const plot = $('plot'),
    cross = $('cross'),
    tip = $('tooltip'),
    graph = $('graph')
  let series = [],
    dates = [],
    span = 0,
    cursor,
    geometry
  const visible = [true, true],
    colors = ['var(--mint)', 'var(--spy)']
  function hide() {
    cross.hidden = tip.hidden = true
    cursor = undefined
  }
  function draw() {
    hide()
    const w = plot.clientWidth,
      h = plot.clientHeight
    if (!w || !dates.length) return
    const key = $('view').value
    $('chartTitle').textContent = {
      equity: 'Portfolio growth',
      return: 'Cumulative return',
      drawdown: 'Drawdown',
    }[key]
    const end = new Date(dates.at(-1))
    const cutoff = new Date(
      Date.UTC(
        end.getUTCFullYear(),
        end.getUTCMonth() - span,
        end.getUTCDate(),
      ),
    )
    if (cutoff.getUTCDate() !== end.getUTCDate()) cutoff.setUTCDate(0)
    const first = span
      ? Math.min(
          dates.length - 2,
          dates.findIndex((d) => d >= cutoff.toISOString().slice(0, 10)),
        )
      : 0
    const lines = series.map((s) => s[key].slice(first)),
      n = lines[0].length
    let min = Infinity,
      max = -Infinity
    lines.forEach((line, i) => {
      if (visible[i])
        for (const v of line) {
          min = Math.min(min, v)
          max = Math.max(max, v)
        }
    })
    if (min === max) {
      min -= key === 'equity' ? 1 : 0.01
      max += key === 'equity' ? 1 : 0.01
    }
    const rough = (max - min) / 5,
      base = 10 ** Math.floor(Math.log10(rough))
    const step =
      [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * base >= rough) * base
    const lo = Math.floor(min / step) * step,
      hi = Math.ceil(max / step) * step
    const left = w < 450 ? 51 : 69,
      right = w - 14,
      top = 10,
      bottom = h - 30
    const x = (i) => left + (i * (right - left)) / (n - 1),
      y = (v) => bottom - ((bottom - top) * (v - lo)) / (hi - lo)
    geometry = { lines, n, x, y, first, left, right, key }
    let svg =
      '<defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="var(--mint)" stop-opacity=".22"/><stop offset="1" stop-color="var(--mint)" stop-opacity=".008"/></linearGradient></defs>'
    for (let i = 0; i <= Math.round((hi - lo) / step); i++) {
      const v = +(lo + i * step).toPrecision(9),
        pos = y(v)
      const label =
        key === 'equity' ? compact(v) : +(100 * v).toPrecision(5) + '%'
      svg +=
        '<path d="M' +
        left +
        ' ' +
        pos +
        'H' +
        right +
        '" stroke="var(--line)" stroke-dasharray="3 4" opacity=".72"/><text x="0" y="' +
        (pos + 4) +
        '">' +
        label +
        '</text>'
    }
    const interval = Math.min(
      n - 1,
      Math.max(2, Math.floor((right - left) / 98)),
      8,
    )
    const years = +dates.at(-1).slice(0, 4) - Number(dates[first].slice(0, 4))
    const yearTicks = years >= 3 && years <= 12
    const jump = Math.max(1, Math.ceil((years + 1) / (interval + 1)))
    let lastX = -Infinity
    if (yearTicks) {
      for (let i = 0; i < n; i++) {
        const year = dates[first + i].slice(0, 4)
        if (i && year === dates[first + i - 1].slice(0, 4)) continue
        if (
          (+year - Number(dates[first].slice(0, 4))) % jump ||
          x(i) - lastX < 55
        )
          continue
        svg +=
          '<text x="' +
          x(i) +
          '" y="' +
          (h - 3) +
          '" text-anchor="' +
          (i === 0 ? 'start' : 'middle') +
          '">' +
          year +
          '</text>'
        lastX = x(i)
      }
    } else
      for (let j = 0; j <= interval; j++) {
        const i = Math.round(((n - 1) * j) / interval),
          date = new Date(dates[i + first])
        const format =
          n > 370
            ? { month: 'short', year: 'numeric' }
            : n > 100
              ? { month: 'short', year: '2-digit' }
              : { month: 'short', day: 'numeric' }
        const label = date.toLocaleDateString('en-US', {
          ...format,
          timeZone: 'UTC',
        })
        svg +=
          '<text x="' +
          x(i) +
          '" y="' +
          (h - 3) +
          '" text-anchor="' +
          (j === interval ? 'end' : j === 0 ? 'start' : 'middle') +
          '">' +
          label +
          '</text>'
      }
    for (const i of [1, 0]) {
      if (!visible[i]) continue
      const path = lines[i]
        .map(
          (v, k) => (k ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(v).toFixed(1),
        )
        .join('')
      if (!i)
        svg +=
          '<path d="' +
          path +
          'V' +
          bottom +
          'H' +
          left +
          'Z" fill="url(#fill)"/>'
      svg +=
        '<path d="' +
        path +
        '" fill="none" stroke="' +
        colors[i] +
        '" opacity="' +
        (i ? 0.83 : 1) +
        '" stroke-width="' +
        (i ? 1.55 : 2) +
        '" stroke-linejoin="round"/><circle cx="' +
        right +
        '" cy="' +
        y(lines[i].at(-1)) +
        '" r="4" fill="' +
        colors[i] +
        '" stroke="var(--card)" stroke-width="1.5"/>'
    }
    $('series').innerHTML = svg
  }
  function inspect(index) {
    const { lines, n, x, y, first, key } = geometry
    cursor = Math.min(n - 1, Math.max(0, index))
    tip.hidden = cross.hidden = false
    cross.style.left = x(cursor) + 'px'
    tip.innerHTML = dateLabel(dates[first + cursor])
    cross.innerHTML = ''
    lines.forEach((line, i) => {
      if (!visible[i]) return
      const value = line[cursor]
      cross.innerHTML +=
        '<i style="background:' +
        colors[i] +
        ';top:' +
        (y(value) - 9) +
        'px"></i>'
      tip.innerHTML +=
        '<div>' +
        (i ? 'SPY' : 'Strategy') +
        '<b style="color:' +
        colors[i] +
        '">' +
        (key === 'equity' ? usd : pct)(value) +
        '</b></div>'
    })
    tip.style.left =
      Math.max(
        0,
        x(cursor) + tip.offsetWidth + 16 > plot.clientWidth
          ? x(cursor) - tip.offsetWidth - 12
          : x(cursor) + 12,
      ) + 'px'
  }
  plot.onpointermove = plot.onpointerdown = (e) => {
    const { left, right, n } = geometry
    inspect(
      Math.round(
        ((e.clientX - plot.getBoundingClientRect().left - left) /
          (right - left)) *
          (n - 1),
      ),
    )
  }
  plot.onpointerleave = plot.onblur = hide
  plot.onkeydown = (e) => {
    if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      e.preventDefault()
      inspect((cursor ?? geometry.n - 1) + (e.key === 'ArrowRight' ? 1 : -1))
    }
  }
  for (const [months, label] of [
    [1, '1M'],
    [3, '3M'],
    [6, '6M'],
    [12, '1Y'],
    [36, '3Y'],
    [0, 'All'],
  ]) {
    const b = document.createElement('button')
    b.textContent = label
    b.classList.toggle('active', months === span)
    b.onclick = () => {
      $('ranges').querySelector('.active').classList.remove('active')
      b.classList.add('active')
      span = months
      draw()
    }
    $('ranges').append(b)
  }
  ;['strategyLine', 'spyLine'].forEach(
    (id, i) =>
      ($(id).onclick = () => {
        visible[i] = !visible[i]
        if (!visible[i]) visible[1 - i] = true
        $('strategyLine').setAttribute('aria-pressed', visible[0])
        $('spyLine').setAttribute('aria-pressed', visible[1])
        draw()
      }),
  )
  $('view').onchange = draw
  $('expand').onclick = () => {
    const full = graph.classList.toggle('expanded')
    document.body.style.overflow = full ? 'hidden' : ''
    $('expand')
      .querySelector('use')
      .setAttribute('href', 'icons.svg#' + (full ? 'shrink' : 'expand'))
    $('expand').ariaLabel = $('expand').title = full
      ? 'Restore chart'
      : 'Expand chart'
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && graph.classList.contains('expanded'))
      $('expand').click()
  })
  new ResizeObserver(draw).observe(plot)
  return (a, b, points) => {
    dates = points.map((p) => p.date)
    series = [a, b]
    draw()
  }
}
