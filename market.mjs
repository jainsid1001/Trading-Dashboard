import { catalog } from './catalog.mjs'
import { parse } from './engine.mjs?v=4'

export const sources = {
  macro: 'feelfreeze-png/tech-prices/7c93d2d47088b6d5540bc7796734869432583053',
  stocks: 'eshaanmattoo/us_stocks/2c813eb66dadc77b1572901acca3a6316ca1e700',
  bars: 'jiaren19/market-data/70f534dacab1ce2e2b99e6fb79487b05be835a97',
}
export const snapshot = 'us-1995-v1'
export function archiveURL(symbol) {
  const repo = catalog.get(symbol)
  if (!repo)
    throw Error(symbol + ' is outside the archive. Import a CSV including SPY.')
  const path =
    repo === 'macro'
      ? sources.macro + '/macro'
      : repo === 'bars'
        ? sources.bars + '/data'
        : sources.stocks + '/' + repo + '/' + symbol
  return 'https://raw.githubusercontent.com/' + path + '/' + symbol + '.csv'
}
export function archivePrices(text, symbol) {
  const [header, ...lines] = text.trim().split(/\r?\n/)
  const adjusted = header === 'Date,Open,High,Low,Close,Volume,Daily_Return'
  if (!adjusted && !/^date,open,high,low,close,adj_?close,volume$/.test(header))
    throw Error('Unexpected archive format')
  const normalized = ['date,open,close']
  for (const line of lines) {
    const [day, o, h, l, c, adj] = line.split(',')
    const date = day.replace(/^"|"$/g, '')
    if (date < '1995-01-01') continue
    const close = adjusted ? +c : +adj
    if (!(+c > 0 && +o > 0 && close > 0 && +h >= +l))
      throw Error('Missing or invalid bar on ' + date)
    normalized.push([date, +o * (close / +c), close].join(','))
  }
  return parse(normalized.join('\n'))
}
const cache = new Map()
async function fetchSymbol(symbol) {
  if (cache.has(symbol)) return cache.get(symbol)
  const url = archiveURL(symbol)
  try {
    const res = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(20000),
    })
    if (!res.ok) throw Error('HTTP ' + res.status)
    const data = archivePrices(await res.text(), symbol)
    if (cache.size >= 60) cache.delete(cache.keys().next().value)
    cache.set(symbol, data)
    return data
  } catch (e) {
    throw Error(
      symbol +
        ' · ' +
        e.message +
        '. Try a different asset or upload adjusted prices.',
    )
  }
}
export async function loadMarket(symbols) {
  const series = new Map()
  const pending = [...new Set(['SPY', ...symbols])]
  async function worker() {
    while (pending.length) {
      const s = pending.shift()
      series.set(s, await fetchSymbol(s))
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker))
  return series
}
export function parseBasket(text) {
  if (text.trim().startsWith('date,open,close'))
    return new Map([['SPY', parse(text)]])
  const [header, ...lines] = text.trim().split(/\r?\n/)
  if (header !== 'symbol,date,open,close')
    throw Error('Expected symbol,date,open,close')
  const groups = new Map()
  for (const line of lines) {
    const [symbol, ...fields] = line.split(',')
    if (!/^[A-Z][A-Z0-9.-]{0,11}$/.test(symbol))
      throw Error('Use uppercase US tickers.')
    if (!groups.has(symbol)) groups.set(symbol, ['date,open,close'])
    groups.get(symbol).push(fields.join(','))
  }
  if (!groups.has('SPY')) throw Error('Include SPY prices for the benchmark.')
  return new Map([...groups].map(([s, lines]) => [s, parse(lines.join('\n'))]))
}
// Match by calendar date. Never fill a missing quote or trade through a halt.
export function align(series, symbols) {
  const tickers = [...new Set(['SPY', ...symbols])]
  const coverage = tickers.map((symbol) => {
    const data = series.get(symbol)
    if (!data?.length) throw Error('Missing ' + symbol + ' data')
    return {
      symbol,
      first: data[0].date,
      last: data.at(-1).date,
      count: data.length,
    }
  })
  const start = coverage
      .map((c) => c.first)
      .sort()
      .at(-1),
    end = coverage.map((c) => c.last).sort()[0]
  const trim = (s) =>
    series.get(s).filter((p) => p.date >= start && p.date <= end)
  const benchmark = trim('SPY')
  if (benchmark.length < 8)
    throw Error(
      'Fewer than eight shared sessions. Select a different combination.',
    )
  const assets = symbols.map((s) => {
    const data = trim(s)
    const i = benchmark.findIndex((p, i) => data[i]?.date !== p.date)
    if (i !== -1 || data.length !== benchmark.length)
      throw Error(
        s +
          ' has a calendar mismatch with SPY near ' +
          (benchmark[i]?.date || end) +
          '. No prices were filled.',
      )
    return data
  })
  return { benchmark, assets, coverage }
}
