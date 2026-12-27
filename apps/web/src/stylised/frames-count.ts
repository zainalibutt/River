/** Forgets everything longer ago than `past`, and says what the rest comes to. Milliseconds throughout. */
export function slowest(
  times: number[],
  past: number,
): { mean: number; worst: number; dropped: number } {
  let [sum, from] = [0, times.length]
  while (from > 0 && sum < past) sum += times[--from] ?? 0
  times.splice(0, from)
  const mean = times.length === 0 ? 0 : sum / times.length
  const worst = Math.max(0, ...times)
  // Late is a picture that took the time of two, going by what is usual here.
  const usual = [...times].sort((a, b) => a - b)[times.length >> 1] ?? 0
  return { mean, worst, dropped: times.filter((time) => time > usual * 1.8).length }
}
