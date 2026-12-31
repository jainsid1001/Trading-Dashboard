export const example = {
  indicator: 'SMA',
  days: 100,
  frequency: 'Monthly',
  on: 100,
  off: 0,
  cost: 5,
  capital: 100000,
}
export function validate(c) {
  allocation(c)
  if (
    !['SMA', 'Momentum', 'Always', 'Rank'].includes(c.indicator) ||
    !['Daily', 'Weekly', 'Monthly'].includes(c.frequency)
  )
    throw Error('Unsupported rule or schedule')
  for (const [key, min, max] of [
    ['days', 1, 500],
    ['on', 0, 100],
    ['off', 0, 100],
    ['cost', 0, 500],
    ['capital', 1, 1e10],
  ])
    if (!Number.isInteger(c[key]) || c[key] < min || c[key] > max)
      throw Error(key + ' must be an integer from ' + min + ' to ' + max)
  if (c.indicator === 'Rank') {
    if (!['custom', 'NDX', 'SP500'].includes(c.universe))
      throw Error('Choose a ranking universe.')
    const n =
      c.universe === 'custom'
        ? allocation(c).length
        : c.universe === 'NDX'
          ? 100
          : 500
    if (n < 2) throw Error('Choose two or more tickers to rank.')
    if (!Number.isInteger(c.top) || c.top < 1 || c.top >= n)
      throw Error('Choose between 1 and ' + (n - 1) + ' winners.')
    if (!Number.isInteger(c.skip) || c.skip < 0 || c.skip > 252)
      throw Error('Skip must be 0–252 sessions.')
    if (typeof c.positive !== 'boolean' || c.on === 0)
      throw Error('Choose the return filter and a positive exposure.')
  }
  return c
}
export function interpret(s) {
  const m =
    /^if SPY above (\d+) day SMA invest (\d+)% else (\d+)% (daily|weekly|monthly)$/i.exec(
      s.trim(),
    )
  if (!m)
    throw Error(
      'Use the displayed sentence format. Other conditions need manual selection.',
    )
  return validate({
    ...example,
    days: +m[1],
    on: +m[2],
    off: +m[3],
    frequency: m[4][0].toUpperCase() + m[4].slice(1).toLowerCase(),
  })
}
export function parse(text) {
  const [head, ...lines] = text.trim().split(/\r?\n/)
  if (head.trim() !== 'date,open,close' || lines.length < 8)
    throw Error('Expected date,open,close and at least eight sessions')
  let last = ''
  return lines.map((line, i) => {
    const [date, o, c, ...rest] = line.split(',')
    if (
      rest.length ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      date <= last ||
      ![o, c].every((x) => Number.isFinite(+x) && +x > 0)
    )
      throw Error('Invalid price, date or sequence at row ' + (i + 2))
    last = date
    return { date, open: +o, close: +c }
  })
}
export function fixture() {
  let seed = 37,
    p = 100,
    t = Date.UTC(2014, 0, 1)
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
  return Array.from({ length: 4200 }, (_, i) => {
    while ([0, 6].includes(new Date(t).getUTCDay())) t += 86400000
    const date = new Date(t).toISOString().slice(0, 10)
    t += 86400000
    const open = p * (1 + rand() * 0.012)
    p = open * (1.00035 + Math.sin(i / 97) * 0.001 + rand() * 0.031)
    return { date, open, close: p }
  })
}
function period(date, f) {
  if (f === 'Weekly') return Math.floor((Date.parse(date) / 86400000 + 3) / 7)
  return date.slice(0, f === 'Monthly' ? 7 : 10)
}
export function simulate(data, c, benchmark = false) {
  validate(c)
  if (c.indicator === 'Rank' && !benchmark)
    throw Error('Use portfolio to compare multiple symbols.')
  const fee = c.cost / 10000,
    trades = [],
    points = []
  let cash = c.capital,
    units = 0,
    peak = cash,
    worst = 0,
    fees = 0
  for (let i = 0; i < Math.floor(data.length / 2); i++) {
    const { date, open, close } = data[i],
      prev = data[i - 1]
    let weight = null
    if (benchmark || c.indicator === 'Always') {
      if (!i) weight = benchmark ? 1 : c.on / 100
      else if (
        !benchmark &&
        period(date, c.frequency) !== period(prev.date, c.frequency)
      )
        weight = c.on / 100
    } else if (
      i > c.days &&
      period(date, c.frequency) !== period(prev.date, c.frequency)
    ) {
      const reference =
        c.indicator === 'Momentum'
          ? data[i - 1 - c.days].close
          : data.slice(i - c.days, i).reduce((v, r) => v + r.close, 0) / c.days
      weight = (prev.close > reference ? c.on : c.off) / 100
    }
    if (weight !== null) {
      const value = units * open,
        gap = (cash + value) * weight - value
      const amount = gap / (1 + Math.sign(gap) * weight * fee)
      if (Math.abs(amount) > 1e-8) {
        const charge = Math.abs(amount) * fee
        units += amount / open
        cash -= amount + charge
        fees += charge
        trades.push({ date, open, amount, charge })
      }
    }
    const equity = cash + units * close
    peak = Math.max(peak, equity)
    const drawdown = equity / peak - 1
    worst = Math.min(worst, drawdown)
    points.push({ date, equity, drawdown, cash, units })
  }
  const end = points.at(-1).equity,
    years =
      (Date.parse(points.at(-1).date) - Date.parse(points[0].date) + 86400000) /
      31557600000
  return {
    points,
    trades,
    end,
    worst,
    fees,
    cagr: (end / c.capital) ** (1 / years) - 1,
  }
}

// Compare close-to-close changes in ongoing portfolios, without resetting positions.
export function rolling(a, b) {
  const months = new Map()
  a.forEach(({ date }, i) => {
    const key = 12 * Number(date.slice(0, 4)) + Number(date.slice(5, 7))
    if (!months.has(key)) months.set(key, i)
  })
  return [1, 3, 6, 12, 24, 36, 60, 84, 120, 180, 240, 300, 360].map((span) => {
    const excess = []
    let separate = 0,
      next = 0
    for (const [month, i] of months) {
      const j = months.get(month + span)
      if (j === undefined) continue
      excess.push(a[j].equity / a[i].equity - b[j].equity / b[i].equity)
      if (i >= next) {
        separate++
        next = j
      }
    }
    const n = excess.length
    if (!n) return { span, n }
    excess.sort((x, y) => x - y)
    return {
      span,
      n,
      separate,
      wins: excess.filter((x) => x > 0).length / n,
      mean: excess.reduce((x, y) => x + y, 0) / n,
      median: (excess[Math.floor(n / 2)] + excess[Math.floor((n - 1) / 2)]) / 2,
      low: excess[0],
      high: excess.at(-1),
    }
  })
}

export function allocation(c) {
  const a = c.assets === undefined ? [{ symbol: 'SPY', weight: 100 }] : c.assets
  if (
    !Array.isArray(a) ||
    !a.length ||
    a.some(
      (p) =>
        typeof p?.symbol !== 'string' ||
        !/^[A-Z][A-Z0-9.-]{0,11}$/.test(p.symbol) ||
        !Number.isFinite(p.weight) ||
        p.weight <= 0 ||
        p.weight > 100 ||
        Math.abs(p.weight * 100 - Math.round(p.weight * 100)) > 1e-6,
    )
  )
    throw Error('Use positive weights with at most two decimal places.')
  if (new Set(a.map((p) => p.symbol)).size !== a.length)
    throw Error('Each ticker can appear only once.')
  if (a.reduce((v, p) => v + Math.round(p.weight * 100), 0) !== 10000)
    throw Error('Portfolio weights must add up to 100%.')
  return a
}

// i is an execution session. Only previous closes and prior membership can rank.
export function rankAt(series, symbols, c, i) {
  const end = i - 1 - c.skip,
    start = end - c.days
  if (start < 0) throw Error('Insufficient momentum history')
  const ranked = []
  for (let k = 0; k < symbols.length; k++) {
    const data = series[k]
    if (!data[i - 1] || data[i - 1].eligible === false) continue
    if (!data[start] || !data[end] || data[i - 1].streak < c.days + c.skip + 1)
      continue
    const score = data[end].close / data[start].close - 1
    ranked.push({ symbol: symbols[k], k, score })
  }
  ranked.sort((a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1))
  const leaders = ranked
    .slice(0, c.top)
    .filter((row) => !c.positive || row.score > 0)
  return { ranked, leaders }
}

// Each asset independently switches between its on/off fraction of its own sleeve.
// Solve for total equity after simultaneous trading costs before setting targets.
export function portfolio(series, c, indexSample) {
  validate(c)
  const ranked = c.indicator === 'Rank'
  if (ranked && c.universe !== 'custom' && !indexSample)
    throw Error('Historical members are required.')
  const sleeves = indexSample
    ? indexSample.symbols.map((symbol) => ({ symbol }))
    : allocation(c)
  const symbols = sleeves.map((a) => a.symbol)
  const calendar = indexSample?.benchmark ?? series[0]
  const selections = []
  if (series.length !== sleeves.length)
    throw Error('Price series do not match the selected assets.')
  const fee = c.cost / 10000,
    points = [],
    trades = [],
    units = sleeves.map(() => 0)
  let cash = c.capital,
    peak = cash,
    worst = 0,
    fees = 0
  const limit = Math.floor(calendar.length / 2)
  for (let i = 0; i < limit; i++) {
    const { date } = calendar[i]
    if (indexSample)
      for (let k = 0; k < units.length; k++) {
        if (units[k] && !series[k][i])
          throw Error(
            'Missing price for holding ' +
              symbols[k] +
              ' on ' +
              date +
              '. Cannot value the portfolio.',
          )
      }
    const rebalance =
      !i ||
      period(date, c.frequency) !== period(calendar[i - 1].date, c.frequency)
    if (
      rebalance &&
      (c.indicator === 'Always' || i > c.days + (ranked ? c.skip : 0))
    ) {
      let weights
      if (ranked) {
        const { ranked: table, leaders } = rankAt(series, symbols, c, i)
        weights = Array(symbols.length).fill(0)
        for (const { k } of leaders) {
          if (!series[k][i])
            throw Error(
              'No execution price for ' +
                symbols[k] +
                ' on ' +
                date +
                '. Ranking cannot be filled.',
            )
          weights[k] = c.on / (100 * c.top)
        }
        selections.push({
          i,
          date,
          signal: calendar[i - 1].date,
          from: calendar[i - 1 - c.skip - c.days].date,
          to: calendar[i - 1 - c.skip].date,
          count: table.length,
          leaders,
        })
      } else
        weights = sleeves.map(({ weight }, k) => {
          const data = series[k]
          let exposure = c.on
          if (c.indicator !== 'Always') {
            const ref =
              c.indicator === 'Momentum'
                ? data[i - 1 - c.days].close
                : data
                    .slice(i - c.days, i)
                    .reduce((sum, p) => sum + p.close, 0) / c.days
            if (data[i - 1].close <= ref) exposure = c.off
          }
          return (weight * exposure) / 10000
        })
      const values = units.map((u, k) => (u ? u * series[k][i].open : 0))
      const before = values.reduce((v, x) => v + x, cash)
      let net = before
      // Contraction factor <= 0.05, even at the highest allowed fee.
      for (let j = 0; j < 14; j++)
        net =
          before -
          fee *
            values.reduce((v, x, k) => v + Math.abs(weights[k] * net - x), 0)
      const orders = values
        .map((v, k) => ({ k, amount: weights[k] * net - v }))
        .sort((a, b) => a.amount - b.amount)
      for (const { k, amount } of orders) {
        if (Math.abs(amount) <= Math.max(1e-8, before * 1e-14)) continue
        const open = series[k][i].open,
          charge = Math.abs(amount) * fee
        cash -= amount + charge
        fees += charge
        units[k] = (weights[k] * net) / open
        trades.push({ date, symbol: sleeves[k].symbol, open, amount, charge })
      }
      if (cash < -Math.max(1e-6, before * 1e-12))
        throw Error('Rebalance would require borrowing.')
      if (cash < 0) cash = 0
    }
    const equity = units.reduce(
      (v, u, k) => (u ? v + u * series[k][i].close : v),
      cash,
    )
    peak = Math.max(peak, equity)
    const drawdown = equity / peak - 1
    worst = Math.min(worst, drawdown)
    points.push({ date, equity, drawdown, cash, units: [...units] })
  }
  if (ranked && !selections.length)
    throw Error(
      'No rebalance after warm-up. Shorten the lookback or skip, or use more history.',
    )
  const end = points.at(-1).equity,
    years =
      (Date.parse(points.at(-1).date) - Date.parse(points[0].date) + 86400000) /
      31557600000
  return {
    selections,
    symbols,
    points,
    trades,
    end,
    worst,
    fees,
    cagr: (end / c.capital) ** (1 / years) - 1,
  }
}
