// Synthetic weekday paths for UI exploration only. No historical quotes.
export function demo() {
  let state = 713,
    price = 100,
    time = Date.UTC(2018, 0, 1)
  const uniform = () =>
    (state = (state * 16807) % 2147483647) / 2147483647 - 0.5
  return Array.from({ length: 4176 }, (_, i) => {
    while ([0, 6].includes(new Date(time).getUTCDay())) time += 86400000
    const date = new Date(time).toISOString().slice(0, 10)
    time += 86400000
    const open = price * (1 + uniform() * 0.01)
    price = open * (1.00042 + Math.sin(i / 66) * 0.0015 + uniform() * 0.027)
    return { date, open, close: price }
  })
}
export function stats(points, capital) {
  let prev = capital,
    sum = 0,
    squares = 0
  const paths = { equity: [], return: [], drawdown: [], sharpe: [] }
  points.forEach(({ equity, drawdown }, i) => {
    const r = equity / prev - 1,
      n = i + 1
    prev = equity
    sum += r
    squares += r * r
    const sd = i ? Math.sqrt(Math.max(0, (squares - (sum * sum) / n) / i)) : 0
    paths.sharpe.push(sd > 1e-12 ? (Math.sqrt(252) * sum) / n / sd : null)
    paths.equity.push(equity)
    paths.return.push(equity / capital - 1)
    paths.drawdown.push(drawdown)
  })
  return paths
}
export function calendar(points, capital) {
  const closes = new Map(),
    rows = {}
  for (const p of points) closes.set(p.date.slice(0, 7), p.equity)
  let previous = capital
  for (const [date, value] of closes) {
    const [year, month] = date.split('-')
    if (!rows[year]) rows[year] = { start: previous }
    rows[year][+month] = value / previous - 1
    rows[year].total = value / rows[year].start - 1
    previous = value
  }
  return rows
}
