import {
  example,
  validate,
  simulate,
  portfolio,
  rankAt,
  allocation,
  fixture,
  interpret,
  rolling,
} from './engine.mjs?v=4'
import { catalog } from './catalog.mjs'
import { snapshot, loadMarket, align, parseBasket } from './market.mjs?v=4'
import { indexHistory } from './members.mjs'
import { demo, stats, calendar } from './analytics.mjs'
import { chart, usd, pct, dateLabel, spark } from './chart.mjs'

const $ = (id) => document.getElementById(id)
const icon = (name) =>
  '<svg class="ico" aria-hidden="true"><use href="icons.svg#' +
  name +
  '"/></svg>'
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const val = (n) => (n == null ? '—' : n.toFixed(2))
function decorate(root = document) {
  for (const el of root.querySelectorAll('[data-i]'))
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.i))
}
const pages = {
  overview: ['Overview', 'layout-dashboard'],
  builder: ['Strategy builder', 'sliders-horizontal'],
  compare: ['Compare', 'git-compare-arrows'],
  trades: ['Trade log', 'list-ordered'],
  rolling: ['Rolling returns', 'chart-no-axes-combined'],
  history: ['Run history', 'history'],
  library: ['Strategy library', 'folder-open'],
  data: ['Data manager', 'database'],
  settings: ['Settings', 'settings'],
}
const indexNames = { NDX: 'Nasdaq-100', SP500: 'S&P 500' }
const indexed = (c) => c.indicator === 'Rank' && c.universe !== 'custom'
const sectors = 'XLB XLE XLF XLI XLK XLP XLU XLV XLY'
  .split(' ')
  .map((symbol, i) => ({ symbol, weight: i ? 11.11 : 11.12 }))
const presets = [
  { name: 'SMA Trend Following', c: example },
  {
    name: 'Top performers',
    c: {
      ...example,
      indicator: 'Rank',
      universe: 'NDX',
      market: snapshot,
      days: 126,
      skip: 0,
      top: 10,
      positive: true,
    },
  },
  {
    name: 'SPY Momentum',
    c: {
      ...example,
      indicator: 'Momentum',
      days: 63,
      frequency: 'Weekly',
      off: 20,
    },
  },
  { name: 'SPY / Cash 60:40', c: { ...example, indicator: 'Always', on: 60 } },
]
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}
let timer
function toast(message) {
  clearTimeout(timer)
  $('toast').hidden = false
  $('toast').textContent = message
  timer = setTimeout(() => ($('toast').hidden = true), 3600)
}
function report(e) {
  if ($('modal').open) $('alert').textContent = e.message
  else if (page === 'builder' && $('error')) $('error').textContent = e.message
  else toast(e.message)
}
function handle(fn) {
  return async (e) => {
    e?.preventDefault()
    try {
      await fn(e)
    } catch (error) {
      report(error)
    }
  }
}
function modal(title, html) {
  $('alert').textContent = ''
  $('modalTitle').textContent = title
  $('content').inert = false
  $('content').innerHTML = html
  decorate($('content'))
  $('modal').showModal()
}
const close = () => {
  loading?.abort()
  if ($('modal').open) {
    generation++
    $('modal').close()
  }
}
$('modal').oncancel = () => {
  loading?.abort()
  generation++
}
$('close').onclick = close
$('modal').onclick = (e) => {
  if (e.target !== $('modal')) return
  const box = e.target.getBoundingClientRect()
  if (
    e.clientX < box.left ||
    e.clientX > box.right ||
    e.clientY < box.top ||
    e.clientY > box.bottom
  )
    close()
}
function download(file, data) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data]))
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
function json(file, data) {
  download(file + '.json', JSON.stringify(data, null, 2))
}
function upload(accept, fn) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.onchange = handle(async () => {
    const file = input.files[0]
    if (file.size > 50000000)
      throw Error('The file must be smaller than 50 MB.')
    await fn(await file.text(), file.name)
  })
  input.click()
}
function rows(labels, content) {
  return (
    '<div class="scroll"><table><thead><tr>' +
    labels.map((x) => '<th>' + x + '</th>').join('') +
    '</tr></thead><tbody>' +
    content
      .map(
        (row) =>
          '<tr>' + row.map((x) => '<td>' + x + '</td>').join('') + '</tr>',
      )
      .join('') +
    '</tbody></table></div>'
  )
}
function list(values) {
  return Object.entries(values)
    .map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + escape(v) + '</dd></div>')
    .join('')
}
const group = (text) => '<div class="group">' + text + '</div>'
$('nav').innerHTML = Object.keys(pages)
  .slice(0, 7)
  .map(
    (id, i) =>
      (i === 0 ? group('Workspace') : i === 4 ? group('Research') : '') +
      '<button data-page="' +
      id +
      '" data-i="' +
      pages[id][1] +
      '">' +
      pages[id][0] +
      '</button>',
  )
  .join('')
decorate()
const updateChart = chart()
let page = 'overview',
  active = presets[0],
  versions = read('versions', []),
  runs = [],
  dataset = demo(),
  sourceId = 'demo-v2',
  sourceName = 'Synthetic data',
  result,
  spy,
  paths,
  draft
const all = () => [...presets, ...versions]
function theme(light) {
  document.documentElement.classList.toggle('light', light)
  $('theme').innerHTML = icon(light ? 'moon' : 'sun')
  $('theme').title = light ? 'Dark theme' : 'Light theme'
}
theme(read('light', false))
$('theme').onclick = handle(() => {
  theme(!document.documentElement.classList.contains('light'))
  localStorage.setItem(
    'light',
    JSON.stringify(document.documentElement.classList.contains('light')),
  )
})
$('brand').textContent = read('brand', 'QUANTLAB')
$('toggle').onclick = () =>
  document.body.classList.toggle(
    matchMedia('(max-width:1050px)').matches ? 'opened' : 'collapsed',
  )
$('dismiss').onclick = $('shade').onclick = () =>
  document.body.classList.remove('opened')
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('dismiss').click()
})
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-page]')
  if (b) navigate(b.dataset.page)
})
function shortcuts() {
  const colors = ['var(--mint)', 'var(--spy)', 'var(--amber)']
  const choices = [...presets, ...versions.slice(-3)]
  $('shortcuts').innerHTML = choices
    .map(
      ({ name }, i) =>
        '<button title="' +
        escape(name) +
        '" style="--dot:' +
        colors[i % 3] +
        '" class="' +
        (name === active.name ? 'selected' : '') +
        '"><span>' +
        escape(name) +
        '</span></button>',
    )
    .join('')
  ;[...$('shortcuts').children].forEach(
    (b, i) => (b.onclick = () => run(choices[i])),
  )
}
function navigate(id) {
  generation++
  close()
  $('dismiss').click()
  if ($('graph').classList.contains('expanded')) $('expand').click()
  page = id
  document.title = $('brand').textContent + ' · ' + pages[id][0]
  $('pageName').textContent = pages[id][0]
  document
    .querySelectorAll('aside [data-page]')
    .forEach((b) => b.classList.toggle('active', b.dataset.page === id))
  $('overview').hidden = id !== 'overview'
  $('secondary').hidden = id === 'overview'
  $('secondary').innerHTML = ''
  if (id !== 'overview') {
    const render = {
      builder,
      compare,
      trades,
      rolling: horizons,
      history,
      library,
      data: manager,
      settings,
    }
    render[id]()
    decorate($('secondary'))
  }
  window.scrollTo(0, 0)
}
function heading(title, sub, actions = '', body = '') {
  $('secondary').innerHTML =
    '<div class="row top"><div><h1>' +
    title +
    '</h1><p>' +
    sub +
    '</p></div><div class="actions push">' +
    actions +
    '</div></div>' +
    body
}
function summary(name, r, c) {
  return [
    name,
    pct(r.end / c.capital - 1),
    pct(r.cagr),
    pct(r.worst),
    usd(r.fees),
    r.trades.length,
  ]
}
const assetSummary = (c) =>
  indexed(c)
    ? indexNames[c.universe] + ' · available members'
    : c.indicator === 'Rank'
      ? tickers(c).join(' · ')
      : allocation(c)
          .map((a) => a.symbol + ' ' + a.weight + '%')
          .join(' · ')
const tickers = (c) => allocation(c).map((a) => a.symbol)
const favorites = [
  'SPY',
  'QQQ',
  'DIA',
  'IWM',
  'AAPL',
  'MSFT',
  'NVDA',
  'TSLA',
  'AMZN',
  'META',
  'GOOG',
  'AMD',
  'GLD',
  'TLT',
  'XLF',
  'XLK',
]
const names = {
  SPY: 'S&P 500',
  QQQ: 'Nasdaq 100',
  DIA: 'Dow Jones',
  IWM: 'Russell 2000',
  GLD: 'Gold',
  TLT: 'Long Treasury',
  AAPL: 'Apple',
  MSFT: 'Microsoft',
  NVDA: 'Nvidia',
  TSLA: 'Tesla',
  AMZN: 'Amazon',
  GOOG: 'Alphabet',
  GOOGL: 'Alphabet',
  META: 'Meta Platforms',
  AMD: 'Advanced Micro Devices',
  JPM: 'JPMorgan',
  XOM: 'Exxon Mobil',
  XLF: 'Financials',
  XLK: 'Technology',
  'BRK-B': 'Berkshire Hathaway',
}
let imported,
  coverage = [],
  generation = 0
function allocationCheck(c) {
  allocation(c)
  return c
}
function picker(c, apply, local = false) {
  const ranking = c.indicator === 'Rank'
  const available = local ? [...imported.series.keys()] : [...catalog.keys()]
  const selected = allocation(c)
    .filter((a) => available.includes(a.symbol))
    .map((a) => ({ ...a }))
  modal(
    local ? 'Imported assets' : 'US stocks & ETFs',
    '<div class="picker"><p>' +
      (local
        ? 'From your CSV'
        : available.length.toLocaleString('en-US') +
          ' tickers · Daily history from 1995 where available') +
      '. SPY is always the benchmark. Only the first half of shared history is tested.</p>' +
      '<input id="find" aria-label="Search ticker" placeholder="Search ticker, e.g. AAPL" autocomplete="off" maxlength="24"><div id="matches"></div>' +
      '<div class="row"><h3>Portfolio weights</h3><button class="quiet push" id="equal">Equal weight</button></div><div id="holdings"></div>' +
      '<div class="row"><b id="total"></b><button class="primary push" id="applyAssets">' +
      (apply ? 'Apply assets' : 'Run backtest') +
      '</button></div><small>Adding or removing a symbol resets weights equally. Each rule applies to its own share of the portfolio.</small></div>',
  )
  if (ranking) {
    $('equal').hidden = true
    $('equal').previousElementSibling.textContent = 'Ranking candidates'
    $('content').querySelector('.picker>small').textContent =
      'Winners share the invested amount equally. Candidate weights are ignored.'
  }
  const input = $('find')
  function equal() {
    const n = selected.length
    selected.forEach(
      (a, i) =>
        (a.weight = (Math.floor(10000 / n) + (i < 10000 % n ? 1 : 0)) / 100),
    )
    render()
  }
  function total() {
    if (ranking) {
      $('total').textContent = selected.length + ' candidates'
      return
    }
    const sum = selected.reduce((v, p) => v + Math.round(p.weight * 100), 0)
    $('total').textContent = 'Total ' + (sum / 100).toFixed(2) + '%'
    $('total').className = sum === 10000 ? 'pos' : 'neg'
  }
  function render() {
    $('alert').textContent = ''
    $('holdings').replaceChildren()
    selected.forEach((a, i) => {
      const block = document.createElement('div')
      block.className = 'row'
      block.innerHTML =
        '<b>' +
        a.symbol +
        '</b><input class="push" aria-label="' +
        a.symbol +
        ' weight" type="number" step=".01" min=".01" max="100" value="' +
        a.weight +
        '">%<button class="icon" aria-label="Remove ' +
        a.symbol +
        '">' +
        icon('x') +
        '</button>'
      if (ranking) {
        block.querySelector('input').hidden = true
        block.querySelector('input').nextSibling.textContent = ''
        block.querySelector('button').classList.add('push')
      }
      block.querySelector('input').oninput = (e) => {
        a.weight = e.target.valueAsNumber
        total()
      }
      block.querySelector('button').onclick = () => {
        selected.splice(i, 1)
        equal()
      }
      $('holdings').append(block)
    })
    total()
    suggest()
  }
  function suggest() {
    const q = input.value.trim().toUpperCase().replace('BRK.', 'BRK-')
    const symbols = q
      ? available
          .filter((s) => s.startsWith(q) || names[s]?.toUpperCase().includes(q))
          .sort(
            (a, b) =>
              Number(b === q) - Number(a === q) ||
              a.length - b.length ||
              a.localeCompare(b),
          )
      : local
        ? available
        : favorites
    $('matches').replaceChildren()
    if (!symbols.length)
      $('matches').textContent =
        'No match. Import adjusted prices in Data manager.'
    for (const s of symbols.slice(0, 40)) {
      const b = document.createElement('button')
      b.disabled = selected.some((a) => a.symbol === s)
      b.innerHTML =
        '<b>' +
        s +
        '</b><small>' +
        (names[s] || (!local && catalog.get(s) === 'macro' ? 'ETF' : '')) +
        '</small><span class="push">' +
        icon(b.disabled ? 'check' : 'plus') +
        '</span>'
      b.onclick = () => {
        selected.push({ symbol: s })
        input.value = ''
        equal()
        $('holdings').scrollTop = $('holdings').scrollHeight
        input.focus()
      }
      $('matches').append(b)
    }
  }
  input.oninput = suggest
  input.onkeydown = (e) => {
    if (e.key === 'Enter') $('matches').querySelector('button')?.click()
  }
  $('equal').onclick = equal
  $('applyAssets').onclick = handle(async () => {
    const config = (apply ? allocationCheck : validate)({
      ...c,
      assets: selected.map((a) => ({ ...a })),
      market: local ? imported.id : snapshot,
    })
    if (apply) {
      close()
      apply(config)
    } else await run({ name: active.name.replace(/^SPY /, ''), c: config })
  })
  render()
  input.focus()
}
$('assets').onclick = () =>
  indexed(active.c)
    ? edit(active)
    : picker(active.c, null, sourceId === imported?.id)
$('momentum').onclick = () =>
  edit(
    active.c.indicator === 'Rank'
      ? active
      : {
          name: 'Momentum rotation',
          c:
            allocation(active.c).length > 1
              ? {
                  ...active.c,
                  indicator: 'Rank',
                  universe: 'custom',
                  top: Math.min(3, allocation(active.c).length - 1),
                  skip: 0,
                  positive: true,
                  days: 126,
                  on: 100,
                  off: 0,
                }
              : presets[1].c,
        },
  )
let loading
function showLeaders(c, sample, r) {
  const box = $('leaders')
  box.hidden = c.indicator !== 'Rank'
  box.replaceChildren()
  if (box.hidden) return
  const total = r.selections.length
  box.innerHTML =
    '<div class="row"><h2>Momentum leaders</h2><button id="exportLeaders" class="quiet push">' +
    icon('download') +
    'Selections CSV</button></div>' +
    '<div class="row leaderBar"><label>Rebalance <select id="rotation" aria-label="Rebalance date"></select></label><button id="older" class="icon" aria-label="Earlier rebalance">←</button><button id="newer" class="icon" aria-label="Later rebalance">→</button><button class="push" id="more"></button></div>' +
    '<p id="basis"></p><div id="rankTable"></div><small id="ruleNote"></small>'
  const select = $('rotation')
  let full = false
  for (let i = total - 1; i >= 0; i--)
    select.add(new Option(r.selections[i].date, i))
  function refresh() {
    const j = Number(select.value),
      s = r.selections[j]
    $('older').disabled = j === 0
    $('newer').disabled = j === total - 1
    const { ranked } = rankAt(sample.assets, r.symbols, c, s.i)
    const selected = new Set(s.leaders.map((a) => a.symbol))
    $('more').textContent = full
      ? 'Winners only'
      : 'All ranks (' + s.count + ')'
    $('basis').textContent =
      'Returns from ' +
      dateLabel(s.from) +
      ' to ' +
      dateLabel(s.to) +
      ' · ' +
      s.count +
      ' eligible · ' +
      s.leaders.length +
      ' selected · ' +
      (100 - (s.leaders.length * c.on) / c.top).toFixed(2) +
      '% cash target'
    const table = full ? ranked : s.leaders
    $('rankTable').innerHTML = table.length
      ? rows(
          ['Rank', 'Ticker', 'Trailing return', 'Target weight'],
          table.map(({ symbol, score }, i) => [
            i + 1,
            '<b>' + symbol + '</b>',
            '<span class="' +
              (score < 0 ? 'neg' : 'pos') +
              '">' +
              pct(score) +
              '</span>',
            selected.has(symbol) ? (c.on / c.top).toFixed(2) + '%' : '—',
          ]),
        )
      : '<p>No qualifying stocks or funds. The strategy holds cash.</p>'
    $('ruleNote').textContent =
      'Signals at the ' +
      s.signal +
      ' close. Trades at the ' +
      s.date +
      ' open. ' +
      (sample.absent
        ? 'Membership is estimated from dated index records. Missing histories can bias results.'
        : 'Only your selected tickers compete.')
  }
  select.onchange = refresh
  $('older').onclick = () => {
    select.selectedIndex++
    refresh()
  }
  $('newer').onclick = () => {
    select.selectedIndex--
    refresh()
  }
  $('more').onclick = () => {
    full = !full
    refresh()
  }
  $('exportLeaders').onclick = () =>
    download(
      'momentum-selections.csv',
      [
        'source,execution,signal,start,end,eligible,rank,symbol,trailing_return,target_fraction',
        ...r.selections.flatMap((s) =>
          (s.leaders.length ? s.leaders : [null]).map((v, i) =>
            [
              sourceId,
              s.date,
              s.signal,
              s.from,
              s.to,
              s.count,
              v ? i + 1 : '',
              v?.symbol ?? 'CASH',
              v?.score ?? '',
              v ? c.on / (100 * c.top) : 1,
            ].join(','),
          ),
        ),
      ].join('\n'),
    )
  refresh()
  if (sample.absent) {
    const info = document.createElement('details')
    info.innerHTML =
      '<summary>Incomplete coverage · ' +
      sample.absent.length +
      ' historical symbols unavailable</summary><p>' +
      escape(sample.absent.join(', ')) +
      '</p><small>Only members with prices and enough history can rank. A blank entry date is treated as membership from January 2015. This sample has survivorship risk.</small>'
    box.append(info)
  }
}

async function run(strategy = active, silent = false, override) {
  const request = ++generation
  let control
  try {
    const c = validate(strategy.c)
    const symbols = tickers(c)
    const id = indexed(c)
      ? snapshot + '-' + c.universe
      : (override?.id ??
        c.market ??
        (sourceId.startsWith(snapshot + '-') ? snapshot : sourceId))
    let data = override?.data ?? dataset
    let name = override?.name ?? sourceName
    let series, indexData
    if (indexed(c)) {
      control = new AbortController()
      loading = control
      modal(
        'Scanning ' + indexNames[c.universe],
        '<p id="scanStatus">Loading historical membership…</p><progress id="scanProgress"></progress><p>Using adjusted daily prices from 2015. Only the first half of SPY sessions can generate signals. Missing members can bias the rankings.</p><button id="cancelScan">Cancel</button>',
      )
      $('cancelScan').onclick = close
      indexData = await indexHistory(
        c.universe,
        (done, total) => {
          if (request !== generation) return
          $('scanProgress').max = total
          $('scanProgress').value = done
          $('scanStatus').textContent =
            'Loading historical prices · ' + done + ' of ' + total + ' symbols'
        },
        control.signal,
      )
      name = indexNames[c.universe] + ' subset'
    } else if (id === snapshot) {
      const go = $('modal').open && $('applyAssets')
      if (go) {
        $('content').inert = true
        go.disabled = true
        go.textContent = 'Loading prices…'
      } else if (!silent) toast('Loading daily prices…')
      series = await loadMarket(symbols)
      name = 'US archive · unverified'
    } else if (id === imported?.id) {
      series = imported.series
      name = 'Unverified CSV'
    } else {
      if (
        (id !== sourceId && !override) ||
        !['demo-v2', 'fixture-v1'].includes(id)
      )
        throw Error(
          'Reload your original CSV and reselect the imported assets.',
        )
      if (symbols.some((s) => s !== 'SPY'))
        throw Error('Choose historical assets for this ticker.')
      series = new Map([['SPY', data]])
    }
    if (request !== generation) return
    const sample = indexData ?? align(series, symbols)
    data = sample.benchmark
    const next = portfolio(sample.assets, c, indexData),
      base = simulate(data, c, true)
    if (
      ![next, base].every(
        (r) =>
          Number.isFinite(r.cagr) &&
          r.points.every((p) => Number.isFinite(p.equity) && p.equity > 0),
      )
    )
      throw Error('Check the price scale and date range.')
    if (
      id !== sourceId ||
      dataset[0].date !== data[0].date ||
      dataset.at(-1).date !== data.at(-1).date
    )
      runs = []
    sourceId = id
    sourceName = name
    dataset = data
    coverage = sample.coverage
    active = strategy
    result = next
    spy = base
    const points = result.points
    paths = [stats(points, c.capital), stats(spy.points, c.capital)]
    const record = {
      name: active.name,
      time: new Date().toISOString(),
      sourceId,
      source: sourceName,
      config: c,
      start: points[0].date,
      end: points.at(-1).date,
      count: points.length,
      engine: 3,
      coverage: indexData
        ? {
            available: indexData.symbols.length,
            missing: indexData.absent.length,
          }
        : coverage,
      summary: summary(active.name, result, c),
      benchmark: summary('SPY', spy, c),
    }
    runs = [record, ...runs.slice(0, 9)]
    draft = undefined
    navigate('overview')
    $('source').textContent =
      sourceId === 'fixture-v1'
        ? 'Original demo'
        : sourceId === 'demo-v2'
          ? 'Synthetic data'
          : indexed(c)
            ? name
            : sourceId === snapshot
              ? 'US history · unverified'
              : 'Unverified CSV'
    $('assets').innerHTML =
      icon(indexed(c) ? 'sliders-horizontal' : 'plus') +
      (indexed(c) ? 'Edit ranking' : 'Choose assets')
    $('momentum').hidden = indexed(c)
    $('basket').textContent =
      assetSummary(c) +
      (indexed(c) ? ' · ' + indexData.absent.length + ' unavailable' : '')
    showLeaders(c, sample, next)
    $('sample').textContent =
      indexed(c) || sourceId === snapshot || sourceId === imported?.id
        ? 'Loaded ' +
          data[0].date +
          ' – ' +
          data.at(-1).date +
          ' · Development only'
        : 'Use historical prices →'
    $('sample').onclick = (e) => {
      if (sourceId === 'demo-v2' || sourceId === 'fixture-v1') {
        e.stopPropagation()
        picker(c)
      }
    }
    $('name').textContent = active.name
    $('dates').innerHTML =
      icon('calendar-days') +
      dateLabel(record.start) +
      ' – ' +
      dateLabel(record.end)
    $('count').textContent = points.length.toLocaleString('en-US') + ' sessions'
    shortcuts()
    metrics()
    const last = points.at(-1)
    $('heldAt').textContent =
      'At the last development close · ' +
      dateLabel(last.date) +
      ' · Adjusted prices and fractional units'
    const lastPicks = new Set(
      next.selections.at(-1)?.leaders.map((row) => row.symbol),
    )
    const holdings = next.symbols
      .map((symbol, k) => {
        if (c.indicator === 'Rank' && !last.units[k]) return null
        const weight =
          c.indicator === 'Rank'
            ? lastPicks.has(symbol)
              ? (c.on / c.top).toFixed(2)
              : 0
            : allocation(c)[k].weight
        const close = sample.assets[k][points.length - 1].close
        const units = last.units[k],
          value = units * close
        return [
          symbol,
          weight + '%',
          val(close),
          units.toFixed(4),
          usd(value),
          ((value / last.equity) * 100).toFixed(2) + '%',
        ]
      })
      .filter(Boolean)
    holdings.push([
      'Cash',
      '—',
      '—',
      '—',
      usd(last.cash),
      ((100 * last.cash) / last.equity).toFixed(2) + '%',
    ])
    $('positions').innerHTML = rows(
      [
        'Asset',
        c.indicator === 'Rank' ? 'Last target' : 'Base weight',
        'Close · USD',
        'Units',
        'Value',
        'Actual weight',
      ],
      holdings,
    )
    updateChart(...paths, points)
    heatmap()
    $('details').innerHTML = list(parameters(c))
    if (!silent)
      toast(
        next.trades.length
          ? 'Backtest complete · ' + next.trades.length + ' trades'
          : 'No trades. Check the lookback and target weights.',
      )
    try {
      localStorage.setItem(
        'runs',
        JSON.stringify([...read('runs', []), record]),
      )
    } catch {
      toast('Storage full. This run is available for this session only.')
    }
  } catch (error) {
    if (request === generation) {
      if (control && $('modal').open) {
        $('scanStatus').textContent = 'Scan stopped'
        $('scanProgress').hidden = true
        $('cancelScan').textContent = 'Close'
      }
      report(error)
    }
  } finally {
    if (control) {
      control.abort()
      if (loading === control) loading = undefined
    }
    const go = $('applyAssets')
    if (go && request === generation) {
      $('content').inert = false
      go.disabled = false
      go.textContent = 'Run backtest'
    }
  }
}
function parameters(c) {
  return {
    Assets: assetSummary(c),
    Signal:
      c.indicator === 'Rank'
        ? 'Top ' + c.top + ' · ' + c.days + ' sessions'
        : c.indicator === 'Always'
          ? 'Fixed allocation'
          : c.days +
            '-session ' +
            (c.indicator === 'Momentum' ? 'momentum' : 'SMA'),
    Rebalance: c.frequency,
    ...(c.indicator === 'Rank'
      ? {
          Invested: c.on + '%',
          Skip: c.skip + ' sessions',
          'Positive only': c.positive ? 'Yes' : 'No',
        }
      : {
          'Exposure per asset':
            c.on + '%' + (c.indicator === 'Always' ? '' : ' / ' + c.off + '%'),
        }),
    'Initial capital': usd(c.capital),
    'Cost per side': c.cost + ' bps',
    Execution: c.indicator === 'Always' ? 'Session open' : 'Next open',
    'Cash yield': '0%',
  }
}
function metrics() {
  const a = paths[0],
    step = Math.max(1, Math.floor(a.equity.length / 64))
  const sample = (path) =>
    path.filter((v, i) => i % step === 0 || i === path.length - 1)
  const yearly = a.equity.map(
    (v, i) => v / (a.equity[i - 252] || active.c.capital) - 1,
  )
  const items = [
    [
      'Ending value',
      usd(result.end),
      usd(spy.end),
      a.equity,
      'Closing portfolio value after fees, including cash and open positions. The line shows account value.',
    ],
    [
      'Annualized return',
      pct(result.cagr),
      pct(spy.cagr),
      yearly,
      'Compound annual growth over the development period, using calendar days. The line shows trailing returns over up to 252 sessions. Short periods can exaggerate growth.',
    ],
    [
      'Sharpe ratio',
      val(a.sharpe.at(-1)),
      val(paths[1].sharpe.at(-1)),
      a.sharpe.slice(63),
      'Mean daily return divided by sample standard deviation, scaled by √252. Assumes a zero risk-free rate. The line shows estimates from session 64 onward.',
    ],
    [
      'Max drawdown',
      pct(result.worst),
      pct(spy.worst),
      a.drawdown,
      'Largest decline from prior peak equity, including starting capital. The line shows drawdown through time.',
    ],
  ]
  $('metrics').innerHTML = items
    .map(([name, value, benchmark, line], i) => {
      const color =
        i === 3 || value.startsWith('-')
          ? 'var(--bad)'
          : i === 2
            ? 'var(--spy)'
            : 'var(--mint)'
      return (
        '<div class="metric' +
        (value.length > 9 || benchmark.length > 10 ? ' wide' : '') +
        '"><button>' +
        name +
        icon('info') +
        '</button><b class="' +
        (i === 1 || i === 3 ? (value.startsWith('-') ? 'neg' : 'pos') : '') +
        '" style="' +
        (value.length > 10 ? 'font-size:18px' : '') +
        '">' +
        value +
        '</b><small><i></i>SPY <span>' +
        benchmark +
        '</span></small>' +
        spark(sample(line), color, 'spark' + i) +
        '</div>'
      )
    })
    .join('')
  document
    .querySelectorAll('.metric button')
    .forEach(
      (b, i) =>
        (b.onclick = () =>
          modal(
            items[i][0],
            '<p>' +
              items[i][4] +
              '</p><p>All metrics use the full development sample. Range buttons change only the chart zoom.</p>',
          )),
    )
}
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
function heatmap() {
  const [a, b] = [result, spy].map((r) => calendar(r.points, active.c.capital))
  const mode = $('heat').selectedIndex
  const html = rows(
    ['Year', ...months, 'Total'],
    Object.keys(a)
      .reverse()
      .map((year) => [
        year,
        ...Array.from({ length: 13 }, (_, i) => {
          const k = i === 12 ? 'total' : i + 1,
            x = a[year][k],
            y = b[year][k]
          if (x === undefined) return '–'
          const v = mode === 0 ? x : mode === 1 ? y : x - y
          const color =
            v < 0 ? 'var(--bad)' : v > 0 ? 'var(--mint)' : 'var(--dim)'
          const style =
            'color:' +
            color +
            ';background:color-mix(in srgb,' +
            color +
            ' ' +
            Math.min(32, 6 + Math.abs(v) * 370) +
            '%,transparent)'
          return (
            '<span title="' +
            (months[i] || 'Total') +
            ' ' +
            year +
            ' · ' +
            pct(v) +
            '" style="' +
            style +
            '">' +
            (100 * v).toFixed(1) +
            '</span>'
          )
        }),
      ]),
  )
  $('months').innerHTML = html
}
$('heat').onchange = heatmap
$('run').onclick = () => {
  const { name, c } = active
  modal(
    'Run backtest',
    '<p>' +
      escape(name) +
      ' · ' +
      escape(assetSummary(c)) +
      ' · ' +
      escape(sourceName) +
      '</p><form id="quick"><label>Capital · USD<input id="capital" type="number" min="1" max="10000000000" required value="' +
      c.capital +
      '"></label><label>Trading cost per side · bps<input id="cost" type="number" min="0" max="500" required value="' +
      c.cost +
      '"></label><p>Run on the first ' +
      result.points.length.toLocaleString('en-US') +
      ' sessions. Saved rules remain unchanged.</p><div class="actions"><button type="button" id="fullEdit">Edit rules</button><button class="primary push" data-i="play">Run backtest</button></div></form>',
  )
  const strategy = () => ({
    name,
    c: {
      ...c,
      capital: $('capital').valueAsNumber,
      cost: $('cost').valueAsNumber,
    },
  })
  $('fullEdit').onclick = () => {
    if ($('quick').reportValidity()) edit(strategy())
  }
  $('quick').onsubmit = handle(() => run(strategy()))
}
$('choose').onclick = () => {
  modal(
    'Switch strategy',
    all()
      .map(
        (v) => '<button data-i="chart-spline">' + escape(v.name) + '</button>',
      )
      .join('') +
      '<button class="quiet" data-page="library">Manage strategies →</button>',
  )
  all().forEach((s, i) => ($('content').children[i].onclick = () => run(s)))
}
$('export').onclick = () => {
  modal(
    'Export results',
    '<button data-i="table-2">Portfolio history · CSV</button><button data-i="list-ordered">Trade log · CSV</button><button data-i="sliders-horizontal">Strategy rules · JSON</button><button data-i="history">Run history · JSON</button>',
  )
  const actions = [
    () =>
      download(
        'portfolio.csv',
        [
          'source,date,equity,spy,drawdown,cash,' +
            result.symbols.map((s) => s + '_units').join(','),
          ...result.points.map((p, i) =>
            [
              sourceId,
              p.date,
              p.equity,
              spy.points[i].equity,
              p.drawdown,
              p.cash,
              ...p.units,
            ].join(','),
          ),
        ].join('\n'),
      ),
    tradeFile,
    () => json('strategy', active.c),
    () => json('runs', read('runs', [])),
  ]
  actions.forEach(
    (fn, i) =>
      ($('content').children[i].onclick = () => {
        fn()
        close()
      }),
  )
}
$('help').onclick = () =>
  modal(
    'Workspace guide',
    '<p>Top performers ranks a list at each rebalance. Select an index, your tickers or the sector ETF shortcut. Review eligible names under All ranks.</p><p>Choose a strategy to run it. Use Strategy builder to change rules and save your own versions. Compare shows the latest runs on the current dataset.</p><p>Hover or use arrow keys on the chart. Click a legend item to isolate one series. The time buttons zoom the chart only.</p><p>Choose assets loads historical prices. Demo prices are synthetic. Analysis uses only the first half of the shared sample. Saved versions and run history stay in this browser.</p><button data-page="data">Manage data →</button>',
  )
function edit(strategy) {
  draft = { ...strategy }
  navigate('builder')
}
$('add').onclick = () => edit({ name: 'New strategy', c: example })
function importRules() {
  upload('.json', (text) =>
    edit({ name: 'Imported strategy', c: validate(JSON.parse(text)) }),
  )
}
function builder() {
  const current = draft || active
  draft = undefined
  const num = (key, label, min, max) =>
    '<label>' +
    label +
    '<input required type="number" min="' +
    min +
    '" max="' +
    max +
    '" name="' +
    key +
    '"></label>'
  heading(
    'Strategy builder',
    'Set a target for each asset and rebalance at the next market open.',
    '<button id="import" data-i="file-up">Import rules</button><button id="rules" data-i="file-down">Export rules</button>',
    `<div class="split"><article><form id="editor">
 <h2>Trading rules</h2>
 <div id="candidateList" class="builderAssets"><h3 id="weights"></h3><small id="marketLabel"></small><div class="actions"><button type="button" id="editAssets" data-i="plus">Choose assets</button><button type="button" id="localAssets">From CSV</button></div></div>
 <label>Strategy name<input name="label" required maxlength="48"></label>
 <div class="pair"><label>Signal<select name="indicator"><option value="SMA">Close above SMA</option><option value="Rank">Top performers</option><option value="Momentum">Positive momentum</option><option value="Always">Fixed allocation</option></select></label>
 ${num('days', 'Lookback · sessions', 1, 500)}</div>
 <div id="rankOptions" hidden>
 <label>Rank within<select name="universe"><option value="NDX">Nasdaq-100 · available members</option><option value="SP500">S&amp;P 500 · available members</option><option value="custom">Selected tickers</option></select></label>
 <div class="pair">${num('top', 'Top performers', 1, 500)}${num('skip', 'Skip recent sessions', 0, 252)}</div>
 <label>Return filter<select name="filter"><option value="positive">Only positive returns</option><option value="any">Include negative returns</option></select></label>
 <small id="sampleNote"></small></div>
 <div class="pair">${num('on', 'Invested · %', 0, 100)}${num('off', 'Otherwise · %', 0, 100)}</div>
 <label>Rebalance<select name="frequency"><option>Monthly</option><option>Weekly</option><option>Daily</option></select></label>
 <div class="pair">${num('capital', 'Capital · USD', 1, 10000000000)}${num('cost', 'Cost per side · bps', 0, 500)}</div>
 <p role="alert" id="error"></p>
 <div class="actions" style="margin-top:18px"><button id="save" type="button" data-i="bookmark">Save as new</button><button class="primary" data-i="play">Run backtest</button></div>
 </form></article><div><article><h2>Rule preview</h2><p id="preview"></p><small>Fractional units · Pretax · Cash earns 0%. Includes fees on both purchases and sales. No forced sale at the end.</small></article>
 <article id="rankingGuide" hidden><h2>How ranking works</h2><p>Each rebalance compares adjusted returns ending at the prior close, less any skipped sessions. Orders fill at the next open. A ticker needs a full price window. Ties go alphabetically.</p><p>Choose 21 sessions for roughly one month, 63 for a quarter, 126 for six months or 252 for a year. For 12–1 momentum, use 231 sessions and skip 21.</p><button type="button" id="sectors">Use 9 US sector ETFs</button></article>
 <article id="sentencePanel"><h2>Sentence builder</h2><p>Use “each asset” for a portfolio. Choose daily, weekly or monthly.</p>
 <label>Rule<textarea rows="4" id="sentence">If each asset above 100 day SMA invest 100% else 0% monthly</textarea></label>
 <button id="translate">Apply to editor</button></article></div></div>`,
  )
  const form = $('editor'),
    field = (k) => form.elements.namedItem(k)
  let assets = allocation(current.c),
    market = current.c.market
  const isRank = () => field('indicator').value === 'Rank'
  const useIndex = () => isRank() && field('universe').value !== 'custom'
  const config = () =>
    validate({
      assets: useIndex() ? undefined : assets,
      market: useIndex() ? snapshot : market,
      ...(isRank()
        ? {
            universe: field('universe').value,
            top: field('top').valueAsNumber,
            skip: field('skip').valueAsNumber,
            positive: field('filter').value === 'positive',
          }
        : {}),
      ...Object.fromEntries(
        Object.entries(example).map(([k, v]) => [
          k,
          typeof v === 'number' ? field(k).valueAsNumber : field(k).value,
        ]),
      ),
    })
  function selectAssets(next) {
    assets = next.assets
    if (isRank() && field('top').valueAsNumber >= assets.length)
      field('top').value = Math.max(1, assets.length - 1)
    market = next.market
    update()
  }
  const pick = (local) =>
    picker(
      {
        ...current.c,
        assets,
        indicator: field('indicator').value,
        universe: 'custom',
      },
      selectAssets,
      local,
    )
  $('editAssets').onclick = () => pick(false)
  $('sectors').onclick = () => {
    assets = sectors
    market = snapshot
    field('universe').value = 'custom'
    field('top').value = 3
    update()
  }
  $('localAssets').hidden = !imported
  $('localAssets').onclick = () => pick(true)
  function update() {
    const rank = isRank()
    $('rankOptions').hidden = $('rankingGuide').hidden = !rank
    $('sentencePanel').hidden = rank
    $('candidateList').hidden = useIndex()
    field('off').parentElement.hidden = rank
    field('top').disabled = field('skip').disabled = !rank
    $('sampleNote').textContent = useIndex()
      ? '2015–2020 development sample · Historical membership is approximate. Missing former members can bias results. The first scan downloads ' +
        (field('universe').value === 'NDX' ? '125' : '504') +
        ' price files.'
      : 'Only selected symbols compete. SPY is a benchmark unless you also select it.'
    $('weights').textContent = rank
      ? tickers({ assets }).join(' · ')
      : assetSummary({ assets })
    $('marketLabel').textContent =
      (market ?? sourceId) === snapshot
        ? 'US historical prices · SPY benchmark'
        : market
          ? 'Imported CSV'
          : sourceName
    const fixed = field('indicator').value === 'Always'
    field('days').disabled = fixed
    field('off').disabled = fixed || rank
    if (rank) field('off').value = 0
    if (fixed) {
      if (!field('days').validity.valid) field('days').value = 100
      if (!field('off').validity.valid) field('off').value = 0
    }
    $('error').textContent = ''
    try {
      const c = config()
      if (rank) {
        $('preview').textContent =
          'Every ' +
          { Weekly: 'week', Monthly: 'month', Daily: 'session' }[c.frequency] +
          ', rank ' +
          (useIndex()
            ? indexNames[c.universe] + ' candidates'
            : assets.length + ' tickers') +
          ' by their ' +
          c.days +
          '-session return' +
          (c.skip ? ', skipping the latest ' + c.skip + ' sessions' : '') +
          '. Buy up to ' +
          c.top +
          ' leaders' +
          (c.positive ? ' with positive returns' : '') +
          ' at ' +
          (c.on / c.top).toFixed(2) +
          '% each. Leave unfilled slots and unused capital in cash.'
        return
      }
      const condition =
        c.indicator === 'SMA'
          ? 'the previous close exceeds its ' + c.days + '-session average'
          : 'the previous ' + c.days + '-session return is positive'
      $('preview').textContent =
        (fixed
          ? 'Start at ' + c.on + '% of each asset allocation.'
          : 'Hold cash for ' +
            (c.days + 1) +
            ' sessions. Invest ' +
            c.on +
            '% of each allocation if ' +
            condition +
            ', otherwise ' +
            c.off +
            '%.') +
        ' Rebalance ' +
        c.frequency.toLowerCase() +
        ' at the first available open. Keep the rest in cash.'
    } catch (e) {
      $('preview').textContent = e.message
    }
  }
  function fill(c) {
    for (const k in example) field(k).value = c[k]
    field('universe').value =
      c.universe ?? (assets.length > 1 ? 'custom' : 'NDX')
    field('top').value =
      c.top ?? (assets.length > 1 ? Math.min(3, assets.length - 1) : 10)
    field('skip').value = c.skip ?? 0
    field('filter').value = c.positive === false ? 'any' : 'positive'
    update()
  }
  field('label').value = current.name
  form.oninput = (e) => {
    if (e.target === field('universe')) {
      if (field('universe').value === 'custom')
        field('top').value = Math.max(1, Math.min(3, assets.length - 1))
      else field('top').value = 10
    }
    if (
      e.target === field('indicator') &&
      isRank() &&
      presets.some((p) => p.name === field('label').value)
    )
      field('label').value = 'Momentum rotation'
    update()
  }
  fill(current.c)
  function strategy() {
    const name = field('label').value.trim()
    if (!name) throw Error('Enter a strategy name.')
    return { name, c: config() }
  }
  $('translate').onclick = handle(() => {
    if (
      /^if SPY /i.test($('sentence').value.trim()) &&
      assetSummary({ assets }) !== 'SPY 100%'
    )
      throw Error('Use “If each asset above …” for non-SPY portfolios.')
    const { days, on, off, frequency, indicator } = interpret(
      $('sentence')
        .value.trim()
        .replace(/^if each asset /i, 'If SPY '),
    )
    fill({ ...config(), days, on, off, frequency, indicator })
    toast('Rule applied to the editor')
  })
  $('rules').onclick = handle(() => json('strategy', config()))
  $('import').onclick = importRules
  $('save').onclick = handle(() => {
    const entry = strategy()
    if (all().some((v) => v.name.toLowerCase() === entry.name.toLowerCase()))
      throw Error('Give this version a new name before saving.')
    const next = [...versions, entry]
    localStorage.setItem('versions', JSON.stringify(next))
    versions = next
    shortcuts()
    toast('Saved to the strategy library')
  })
  form.onsubmit = handle(() => run(strategy()))
}
function library() {
  heading(
    'Strategy library',
    'Open a copy in the builder or run a strategy on the current data.',
    '<button id="import" data-i="file-up">Import rules</button><button class="primary" id="new" data-i="plus">New strategy</button>',
    '<article id="entries"></article>',
  )
  $('new').onclick = $('add').onclick
  $('import').onclick = importRules
  all().forEach((v, i) => {
    const el = document.createElement('div')
    el.className = 'entry'
    el.innerHTML =
      '<div><h3>' +
      escape(v.name) +
      '</h3><small>' +
      (i < presets.length ? 'Template' : 'Saved') +
      ' · ' +
      escape(assetSummary(v.c)) +
      ' · ' +
      escape(parameters(v.c).Signal) +
      ' · ' +
      escape(v.c.frequency) +
      '</small></div><div class="row"><button>Open</button><button>Duplicate</button><button>Run</button></div>'
    const [open, copy, go] = el.querySelectorAll('button')
    open.onclick = () => edit(v)
    copy.onclick = () => edit({ ...v, name: v.name + ' copy' })
    go.onclick = () => run(v)
    $('entries').append(el)
  })
}
function trades() {
  const ts = result.trades
  heading(
    'Trade log',
    escape(active.name) +
      ' · ' +
      ts.length +
      ' trades · ' +
      usd(result.fees) +
      ' in fees',
    '<button id="tradeFile" data-i="download">Export CSV</button>',
    '<article><h2>Executed trades</h2>' +
      (ts.length
        ? rows(
            ['Date', 'Asset', 'Side', 'Adjusted open', 'Units', 'Value', 'Fee'],
            ts
              .slice()
              .reverse()
              .map((t) => [
                t.date,
                t.symbol,
                t.amount > 0
                  ? '<span class="pos">Buy</span>'
                  : '<span class="neg">Sell</span>',
                val(t.open),
                Math.abs(t.amount / t.open).toFixed(4),
                usd(Math.abs(t.amount)),
                val(t.charge),
              ]),
          )
        : '<p>No trades for these rules. Check the lookback and weights.</p>') +
      '</article>',
  )
  $('tradeFile').onclick = tradeFile
}
function tradeFile() {
  download(
    'trades.csv',
    [
      'source,date,symbol,open,signed_usd,fee',
      ...result.trades.map((t) =>
        [sourceId, t.date, t.symbol, t.open, t.amount, t.charge].join(','),
      ),
    ].join('\n'),
  )
}
function compare() {
  heading(
    'Compare runs',
    'Last ten runs on this source and date range. The SPY benchmark uses the latest run’s capital and fees.',
    '<button data-page="library" data-i="plus">Choose strategy</button>',
    '<article><h2>Net performance</h2>' +
      rows(
        [
          'Strategy',
          'Assets',
          'Capital',
          'Return',
          'CAGR',
          'Max drawdown',
          'Fees',
          'Trades',
        ],
        [
          [
            'SPY Buy & Hold',
            'SPY',
            usd(active.c.capital),
            ...runs[0].benchmark.slice(1),
          ],
          ...runs.map((r, i) => [
            '<button class="quiet" data-run="' +
              i +
              '">' +
              escape(r.name) +
              ' · #' +
              (runs.length - i) +
              '</button>',
            escape(assetSummary(r.config)),
            usd(r.config.capital),
            ...r.summary.slice(1),
          ]),
        ],
      ) +
      '<p>Select a run to inspect its configuration.</p></article>',
  )
  document
    .querySelectorAll('[data-run]')
    .forEach((b) => (b.onclick = () => inspect(runs[+b.dataset.run])))
}
function inspect(record) {
  modal(
    record.name || record.summary[0],
    '<dl>' +
      list(parameters(record.config)) +
      '</dl><button class="quiet" id="reopen">Open in builder</button>',
  )
  $('reopen').onclick = () =>
    edit({ name: record.name || 'Previous run', c: record.config })
}
function history() {
  const log = read('runs', []).reverse()
  heading(
    'Run history',
    'Stored in this browser. Reimport the matching CSV to reopen a file-based portfolio.',
    '<button id="registry" data-i="download">Export JSON</button>',
    '<article><h2>Backtests</h2>' +
      rows(
        ['Strategy', 'Run time', 'Source', 'Start', 'End', 'Return', 'CAGR'],
        log.map((r, i) => [
          '<button data-log="' +
            i +
            '" class="quiet">' +
            escape(r.name || r.summary[0]) +
            '</button>',
          new Date(r.time).toLocaleString(),
          escape(r.source) + ' · ' + escape(assetSummary(r.config)),
          escape(r.start),
          escape(r.end),
          ...r.summary.slice(1, 3).map(escape),
        ]),
      ) +
      '</article>',
  )
  document
    .querySelectorAll('[data-log]')
    .forEach((b) => (b.onclick = () => inspect(log[+b.dataset.log])))
  $('registry').onclick = () => json('runs', read('runs', []))
}
function horizons() {
  const windows = rolling(result.points, spy.points).filter((r) => r.n)
  heading(
    'Rolling returns',
    escape(active.name) + ' · Cumulative return minus SPY over each window.',
    '',
    '<article><h2>Excess performance</h2><p>First close of each month to first close of the target month. Differences in percentage points. Overlapping windows are dependent.</p>' +
      (windows.length
        ? rows(
            [
              'Horizon',
              'Windows',
              'Disjoint',
              'Strategy wins',
              'Mean',
              'Median',
              'Worst',
              'Best',
            ],
            windows.map((r) => [
              r.span < 12 ? r.span + ' mo' : r.span / 12 + ' yr',
              r.n,
              r.separate,
              pct(r.wins),
              ...[r.mean, r.median, r.low, r.high].map((v) => val(100 * v)),
            ]),
          )
        : '<p>No complete windows in this dataset.</p>') +
      '</article>',
  )
}
function manager() {
  heading(
    'Data manager',
    'Each run uses real or simulated data exclusively. The comparison table resets when dates or sources change.',
    '',
    '<article><div class="row"><h2>US stocks & ETFs</h2><button class="primary push" id="market">Choose assets</button></div><p>Daily history from January 1995 where available. The ' +
      catalog.size.toLocaleString('en-US') +
      '-symbol catalog is a set of public snapshots, not a complete record of US listings. Ticker reuse, missing delistings and survivorship bias can affect results. No live quotes or independent calendar verification.</p>' +
      '<h3>' +
      escape(sourceName) +
      '</h3>' +
      rows(
        ['Symbol', 'First session', 'Last session', 'Rows'],
        coverage.map((v) => [v.symbol, v.first, v.last, v.count]),
      ) +
      (indexed(active.c)
        ? '<p>SPY calendar for index ranking · '
        : '<p>Common history · ') +
      dataset[0].date +
      ' to ' +
      dataset.at(-1).date +
      ' · ' +
      dataset.length +
      ' sessions. Performance uses only the first ' +
      result.points.length +
      ' sessions. Changing the asset mix may change the common window and split dates. Separate runs can overlap and are exploratory.</p>' +
      '<details><summary>Sources and adjustments</summary><p>Prices load directly from pinned public snapshots on GitHub. The selected symbols are sent to GitHub. Strategy rules and weights stay in your browser. Yahoo Finance data via <a href="https://github.com/feelfreeze-png/tech-prices">tech-prices</a> for ETFs, <a href="https://github.com/eshaanmattoo/us_stocks">us_stocks</a> for adjusted equities, and <a href="https://github.com/jiaren19/market-data">market-data</a> for additional names from 2015. For unadjusted opens we apply the same-day adjusted close / close ratio. We reject internal gaps against SPY and never extend prices back before available history.</p></details></article>' +
      '<div class="split"><article><h2>Import your own prices</h2><p>Upload a CSV with header <code>symbol,date,open,close</code> including SPY and each ticker. Use uppercase symbols, ascending ISO dates per asset and split- and dividend-adjusted USD prices. Minimum eight shared sessions. A SPY-only file can omit symbol. Maximum 50 MB.</p><button id="csv" data-i="file-up">Import CSV</button></article>' +
      '<article><h2>Simulated examples</h2><p>Return to a SPY-only test with simulated weekday prices.</p><div class="actions"><button id="demo">2025 demo</button><button id="original">Original demo</button></div></article></div>',
  )
  $('market').onclick = () =>
    indexed(active.c) ? edit(active) : picker(active.c)
  $('csv').onclick = () =>
    upload('.csv', async (text) => {
      const series = parseBasket(text)
      const hash = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(text),
      )
      imported = {
        series,
        id:
          'csv-' +
          Array.from(new Uint8Array(hash), (v) =>
            v.toString(16).padStart(2, '0'),
          ).join(''),
      }
      if (indexed(active.c)) {
        picker(example, null, true)
        return
      }
      if (active.c.market === imported.id) return run(active)
      if (series.size === 1)
        return run({
          name: active.name,
          c: { ...active.c, market: imported.id, assets: undefined },
        })
      picker(active.c, null, true)
    })
  $('demo').onclick = () =>
    run(presets[0], false, {
      data: demo(),
      id: 'demo-v2',
      name: 'Synthetic data',
    })
  $('original').onclick = () =>
    run(presets[0], false, {
      data: fixture(),
      id: 'fixture-v1',
      name: 'Original demo',
    })
}
function settings() {
  heading(
    'Settings',
    'Workspace preferences are stored on this device.',
    '',
    '<article><h2>Appearance</h2><form id="preferences"><label>Application name<input maxlength="14" required id="title"></label><label>Theme<select id="mode"><option>Dark</option><option>Light</option></select></label><button class="primary">Save preferences</button></form></article>',
  )
  $('title').value = $('brand').textContent
  $('mode').selectedIndex =
    +document.documentElement.classList.contains('light')
  $('preferences').onsubmit = handle(() => {
    const name = $('title').value.trim()
    if (!name) throw Error('Choose a name')
    localStorage.setItem('brand', JSON.stringify(name))
    $('brand').textContent = name
    document.title = name + ' · Settings'
    if (
      Boolean($('mode').selectedIndex) !==
      document.documentElement.classList.contains('light')
    )
      $('theme').click()
    toast('Preferences saved')
  })
}
async function start() {
  if (new URLSearchParams(location.search).get('demo') === '1')
    return run(active, true)
  $('overview').hidden = true
  $('sidebar').inert = true
  $('work').inert = true
  $('secondary').hidden = false
  $('secondary').innerHTML =
    '<p role="status">Loading daily SPY history from 1995…</p>'
  $('source').textContent = 'Loading prices'
  await run(active, true, { id: snapshot })
  if (!result) {
    await run(active, true)
    toast(
      'Historical data unavailable. Showing the synthetic demo. Retry in Choose assets.',
    )
  }
  $('sidebar').inert = false
  $('work').inert = false
}
start().then(() => {
  if (new URLSearchParams(location.search).get('strategy') === 'leaders')
    $('momentum').click()
})
