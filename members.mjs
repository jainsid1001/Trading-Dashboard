import { sources, archivePrices } from './market.mjs?v=4'
// Missing ticker paths in the pinned repository tree, for membership spells
// intersecting Jan 2015 through Dec 28 2020 (last development close).
const missing = new Set(
  'ABMD ACE ADS AET AGN AIV ALTR ALXN ANDV ANSS APC ARG ARNC ATVI AVP BATRA BBBY BCR BHI BMS BRCM BXLT CA CAM CCE CELG CERN CFN CHK CMA CMCSK COL COV CPGX CSC CSRA CTLT CTRA CTRX CTXS CVC CXO DAY DFS DISCA DISCK DISH DNB DNR DO DPS DRE DTV DWDP EMC ENDP ESRX ESV ETFC EVHC FBHS FDO FI FL FLIR FRC FTR GAS GGP GMCR GPS HAR HBI HCBK HES HFC HOLX HOT HSP INFO IPG JNPR JOY JWN K KRFT KSU LEG LLL LLTC LM LMCA LMCK LO LVLT MJN MNK MON MRO MXIM MYL NBL NFX NLOK NLSN OI PBCT PCL PCP PDCO PETM PLL POM PXD QEP QRTEA QRVO RAI RHT RTN SCG SEE SGEN SHPG SIAL SIVB SNI SPLK SPLS SRCL STI STJ SWN SWY TE TEG TFCF TFCFA TGNA TIF TSS TWC TWTR TWX TYC VAR VIAB VIP WBA WCG WFM WIN WLTW WYN XEC XL XLNX YHOO'.split(
    ' ',
  ),
)
const root = 'https://raw.githubusercontent.com/' + sources.bars + '/data/'
const cache = new Map()
export function spells(text, index, start, end) {
  const groups = new Map()
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    // Names can contain quoted commas. Only the first four columns are used.
    const [symbol, universe, added, removed] = line.split(',')
    if (index !== universe || added > end || (removed && removed <= start))
      continue
    if (!/^[A-Z][A-Z-]*$/.test(symbol))
      throw Error('Invalid membership symbol.')
    if (!groups.has(symbol)) groups.set(symbol, [])
    groups.get(symbol).push([added, removed])
  }
  return groups
}
export function memberSeries(bars, dates, windows) {
  const quotes = Array(dates.size)
  for (const bar of bars) {
    const i = dates.get(bar.date)
    if (i === undefined) continue
    quotes[i] = {
      open: bar.open,
      close: bar.close,
      streak: 1 + (quotes[i - 1]?.streak || 0),
      eligible: windows.some(
        ([added, removed]) =>
          added <= bar.date && (!removed || bar.date < removed),
      ),
    }
  }
  return quotes
}
async function file(name, signal) {
  const response = await fetch(root + name + '.csv', {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  })
  if (!response.ok)
    throw Error(
      name + ' unavailable (HTTP ' + response.status + '). Retry the scan.',
    )
  return response.text()
}
export async function indexHistory(index, progress, signal) {
  if (cache.has(index)) return cache.get(index)
  const benchmark = archivePrices(await file('SPY', signal), 'SPY')
  const development = benchmark.slice(0, Math.floor(benchmark.length / 2))
  const dates = new Map(development.map(({ date }, i) => [date, i]))
  const windows = spells(
    await file('_membership', signal),
    index,
    benchmark[0].date,
    development.at(-1).date,
  )
  const symbols = [...windows.keys()].filter((s) => !missing.has(s)).sort()
  if (!symbols.length) throw Error('No matching historical members.')
  const absent = [...windows.keys()].filter((s) => missing.has(s))
  const assets = [],
    coverage = [],
    pending = symbols.map((_, i) => i)
  let done = 0
  progress(done, symbols.length)
  async function worker() {
    while (pending.length) {
      signal.throwIfAborted()
      const k = pending.shift(),
        symbol = symbols[k]
      const text = await file(symbol, signal)
      if (text.trim().split('\n').length < 9 && text.startsWith('date,open,')) {
        absent.push(symbol)
        progress(++done, symbols.length)
        continue
      }
      let bars
      try {
        bars = archivePrices(text, symbol)
      } catch (e) {
        throw Error(symbol + ' · ' + e.message)
      }
      assets[k] = memberSeries(bars, dates, windows.get(symbol))
      coverage[k] = {
        symbol,
        first: bars[0].date,
        last: bars.at(-1).date,
        count: bars.length,
      }
      progress(++done, symbols.length)
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker))
  const usable = symbols
    .map((_, k) => k)
    .filter((k) => {
      if (assets[k]?.some((b) => b.eligible)) return true
      if (assets[k]) absent.push(symbols[k])
      return false
    })
  const sample = {
    assets: usable.map((k) => assets[k]),
    symbols: usable.map((k) => symbols[k]),
    absent: absent.sort(),
    benchmark,
    coverage: usable.map((k) => coverage[k]),
  }
  cache.set(index, sample)
  return sample
}
