// Diagnostic: for each input event in proof/tmp/trace/trace.json, list main-thread work from the
// event dispatch until the first Commit (frame presented) after it.
import { readFile } from 'node:fs/promises';
const raw = JSON.parse(await readFile(process.argv[2] ?? 'proof/tmp/trace/trace.json', 'utf8'));
const ev = raw.traceEvents ?? raw;
const main = ev.find((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
const m = ev.filter((e) => e.pid === main.pid && e.tid === main.tid && e.ph === 'X' && e.dur).sort((a, b) => a.ts - b.ts);
const inputs = m.filter((e) => e.name === 'EventDispatch' && ['pointerdown', 'keydown'].includes(e.args?.data?.type));
const tasks = m.filter((e) => e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask');
const names = ['FunctionCall', 'EventDispatch', 'UpdateLayoutTree', 'Layout', 'Paint', 'PrePaint', 'Commit', 'TimerFire', 'FireAnimationFrame', 'RunMicrotasks', 'HitTest', 'Layerize', 'ParseHTML', 'EvaluateScript', 'MajorGC', 'MinorGC', 'v8.compile', 'v8.parseOnBackground', 'ScheduleStyleRecalculation', 'InvalidateLayout', 'UpdateLayer', 'ProfileCall'];
for (const input of inputs) {
  const commit = m.find((e) => e.name === 'Commit' && e.ts > input.ts);
  if (!commit) continue;
  const within = tasks.filter((t) => t.ts + t.dur >= input.ts && t.ts <= commit.ts + commit.dur);
  const uniq = [...new Map(within.map((t) => [t.ts, t])).values()];
  console.log(`${input.args.data.type} -> commit after ${((commit.ts - input.ts) / 1000).toFixed(0)} ms`);
  for (const t of uniq) {
    const agg = {};
    for (const k of m) if (k.ts >= t.ts && k.ts + k.dur <= t.ts + t.dur && names.includes(k.name) && k !== t) agg[k.name] = (agg[k.name] ?? 0) + k.dur / 1000;
    const fn = m.find((k) => k.name === 'FunctionCall' && k.ts >= t.ts && k.ts <= t.ts + t.dur)?.args?.data;
    const where = fn ? `${(fn.url ?? '').split('/').pop()}:${fn.lineNumber}:${fn.columnNumber} ${fn.functionName ?? ''}` : '';
    console.log(`   task ${(t.dur / 1000).toFixed(0)} ms ${where} [${Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, v]) => `${n} ${v.toFixed(0)}`).join(', ')}]`);
  }
}
