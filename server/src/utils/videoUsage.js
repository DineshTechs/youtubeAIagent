// One video's AI use from its jobs and per-call rows (27 Dec 2026). Pure, for tests.
const tidy = r => ({calls: r.calls || 0, input: r.input || 0, output: r.output || 0, thinking: r.thinking || 0, neurons: Math.round(r.neurons || 0)});
export function videoUsageFrom({jobs = [], byTask = [], byProvider = []}) {
  const fromJobs = jobs.reduce((a, j) => { for (const k of Object.keys(a)) a[k] += Number(j.tokenUsage?.[k]) || 0; return a; }, {calls: 0, input: 0, output: 0, thinking: 0, neurons: 0});
  const rows = byTask.map(r => ({task: r._id || 'Other', ...tidy(r)}));
  const totals = rows.length ? tidy(rows.reduce((a, r) => { for (const k of ['calls', 'input', 'output', 'thinking', 'neurons']) a[k] = (a[k] || 0) + r[k]; return a; }, {})) : tidy(fromJobs);
  if (!totals.calls) return null;
  return {totals, attempts: jobs.length, byTask: rows, byProvider: byProvider.map(r => ({provider: r._id?.provider || 'AI', model: r._id?.model || '', ...tidy(r)}))};
}
