import {
  example,
  validate,
  simulate,
  parse,
  fixture,
  interpret,
  rolling,
} from './engine.mjs'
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
const presets = [
  { name: 'SMA Trend Following', c: example },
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
  $('content').innerHTML = html
  decorate($('content'))
  $('modal').showModal()
}
const close = () => $('modal').close()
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
    if (file.size > 2000000) throw Error('The file must be smaller than 2 MB.')
    fn(await file.text(), file.name)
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
function run(strategy = active, silent = false) {
  const c = validate(strategy.c)
  const next = simulate(dataset, c),
    base = simulate(dataset, c, true)
  if (
    ![next, base].every(
      (r) =>
        Number.isFinite(r.cagr) &&
        r.points.every((p) => Number.isFinite(p.equity) && p.equity > 0),
    )
  )
    throw Error('Check the price scale and date range.')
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
    engine: 1,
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
        : 'Unverified CSV'
  $('name').textContent = active.name
  $('dates').innerHTML =
    icon('calendar-days') +
    dateLabel(record.start) +
    ' – ' +
    dateLabel(record.end)
  $('count').textContent = points.length.toLocaleString('en-US') + ' sessions'
  shortcuts()
  metrics()
  updateChart(...paths, points)
  heatmap()
  $('details').innerHTML =
    '<div><dt>Asset</dt><dd>SPY</dd></div>' + list(parameters(c))
  if (!silent)
    toast(
      next.trades.length
        ? 'Backtest complete · ' + next.trades.length + ' trades'
        : 'No trades. Check the lookback and target weights.',
    )
  try {
    localStorage.setItem('runs', JSON.stringify([...read('runs', []), record]))
  } catch {
    toast('Storage full. This run is available for this session only.')
  }
}
function parameters(c) {
  return {
    Signal:
      c.indicator === 'Always'
        ? 'Fixed allocation'
        : c.days +
          '-session ' +
          (c.indicator === 'Momentum' ? 'momentum' : 'SMA'),
    Rebalance: c.frequency,
    'SPY weight':
      c.on + '%' + (c.indicator === 'Always' ? '' : ' / ' + c.off + '%'),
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
          'source,date,equity,spy,drawdown,cash,units',
          ...result.points.map((p, i) =>
            [
              sourceId,
              p.date,
              p.equity,
              spy.points[i].equity,
              p.drawdown,
              p.cash,
              p.units,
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
    '<p>Choose a strategy to run it. Use Strategy builder to change rules and save your own versions. Compare shows the latest runs on the current dataset.</p><p>Hover or use arrow keys on the chart. Click a legend item to isolate one series. The time buttons zoom the chart only.</p><p>Demo prices are synthetic. Analysis uses only the first half of each file. Saved versions and run history stay in this browser.</p><button data-page="data">Manage data →</button>',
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
    'Define SPY exposure and rebalance at the next market open.',
    '<button id="import" data-i="file-up">Import rules</button><button id="rules" data-i="file-down">Export rules</button>',
    `<div class="split"><article><form id="editor">
 <h2>Trading rules</h2>
 <label>Strategy name<input name="label" required maxlength="48"></label>
 <div class="pair"><label>Signal<select name="indicator"><option value="SMA">Close above SMA</option><option value="Momentum">Positive momentum</option><option value="Always">Fixed allocation</option></select></label>
 ${num('days', 'Lookback · sessions', 1, 500)}</div>
 <div class="pair">${num('on', 'Invested · %', 0, 100)}${num('off', 'Otherwise · %', 0, 100)}</div>
 <label>Rebalance<select name="frequency"><option>Monthly</option><option>Weekly</option><option>Daily</option></select></label>
 <div class="pair">${num('capital', 'Capital · USD', 1, 10000000000)}${num('cost', 'Cost per side · bps', 0, 500)}</div>
 <p role="alert" id="error"></p>
 <div class="actions" style="margin-top:18px"><button id="save" type="button" data-i="bookmark">Save as new</button><button class="primary" data-i="play">Run backtest</button></div>
 </form></article><div><article><h2>Rule preview</h2><p id="preview"></p><small>Fractional units · Pretax · Cash earns 0%. Includes fees on both purchases and sales. No forced sale at the end.</small></article>
 <article><h2>Sentence builder</h2><p>Change the values in this SMA template. Choose daily, weekly or monthly.</p>
 <label>Rule<textarea rows="4" id="sentence">If SPY above 100 day SMA invest 100% else 0% monthly</textarea></label>
 <button id="translate">Apply to editor</button></article></div></div>`,
  )
  const form = $('editor'),
    field = (k) => form.elements.namedItem(k)
  const config = () =>
    validate(
      Object.fromEntries(
        Object.entries(example).map(([k, v]) => [
          k,
          typeof v === 'number' ? field(k).valueAsNumber : field(k).value,
        ]),
      ),
    )
  function update() {
    const fixed = field('indicator').value === 'Always'
    field('days').disabled = field('off').disabled = fixed
    if (fixed) {
      if (!field('days').validity.valid) field('days').value = 100
      if (!field('off').validity.valid) field('off').value = 0
    }
    $('error').textContent = ''
    try {
      const c = config()
      const condition =
        c.indicator === 'SMA'
          ? 'the previous close exceeds its ' + c.days + '-session average'
          : 'the previous ' + c.days + '-session return is positive'
      $('preview').textContent =
        (fixed
          ? 'Start at ' + c.on + '% SPY.'
          : 'Hold cash for ' +
            (c.days + 1) +
            ' sessions. Invest ' +
            c.on +
            '% in SPY if ' +
            condition +
            ', otherwise ' +
            c.off +
            '%.') +
        ' Rebalance ' +
        c.frequency.toLowerCase() +
        ' at the first available open. Keep the rest in cash.'
    } catch {
      $('preview').textContent = 'Enter valid values to preview the rule.'
    }
  }
  function fill(c) {
    for (const k in example) field(k).value = c[k]
    update()
  }
  field('label').value = current.name
  form.oninput = update
  fill(current.c)
  function strategy() {
    const name = field('label').value.trim()
    if (!name) throw Error('Enter a strategy name.')
    return { name, c: config() }
  }
  $('translate').onclick = handle(() => {
    const { days, on, off, frequency, indicator } = interpret(
      $('sentence').value,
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
            ['Date', 'Side', 'Adjusted open', 'Units', 'Value', 'Fee'],
            ts
              .slice()
              .reverse()
              .map((t) => [
                t.date,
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
      'source,date,open,signed_usd,fee',
      ...result.trades.map((t) =>
        [sourceId, t.date, t.open, t.amount, t.charge].join(','),
      ),
    ].join('\n'),
  )
}
function compare() {
  heading(
    'Compare runs',
    'Last ten runs on this dataset. The SPY benchmark uses the latest run’s capital and fees.',
    '<button data-page="library" data-i="plus">Choose strategy</button>',
    '<article><h2>Net performance</h2>' +
      rows(
        [
          'Strategy',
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
    'Stored locally in this browser. Opening a rule uses the current dataset.',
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
          escape(r.source),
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
function reset(data, id, name) {
  const previous = [dataset, sourceId, sourceName, runs]
  dataset = data
  sourceId = id
  sourceName = name
  runs = []
  try {
    run()
  } catch (e) {
    ;[dataset, sourceId, sourceName, runs] = previous
    throw e
  }
}
function manager() {
  heading(
    'Data manager',
    'Files are processed in your browser. Loading data reruns the current strategy and resets the comparison table.',
    '',
    '<div class="split"><article><h2>SPY total-return data</h2><p>Import a CSV with the header <code>date,open,close</code> and at least eight sessions in ascending order. Use YYYY-MM-DD dates and positive USD prices adjusted consistently for splits and distributions. Maximum 2 MB.</p><button class="primary" data-i="file-up" id="csv">Import CSV</button><p>Check the calendar and adjustments independently. Imported prices are unverified. Keep the full sample fixed to protect reserved periods.</p><h2>Simulated examples</h2><p>Synthetic weekday prices for testing the interface. These paths do not represent actual SPY returns.</p><div class="actions"><button id="demo">2025 demo</button><button id="original">Original demo</button></div></article><article><h2>Current sample</h2><dl>' +
      list({
        Source: sourceName,
        Sessions: dataset.length,
        Development: result.points.length,
        Validation: 'Excluded',
        Holdout: 'Excluded',
      }) +
      '</dl><p>Calculations use the first half of the file only. The remaining two quarters stay out of all results.</p></article></div>',
  )
  $('csv').onclick = () =>
    upload('.csv', (text) =>
      reset(parse(text), crypto.randomUUID(), 'Unverified CSV'),
    )
  $('demo').onclick = () => reset(demo(), 'demo-v2', 'Synthetic data')
  $('original').onclick = () => reset(fixture(), 'fixture-v1', 'Original demo')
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
run(active, true)
