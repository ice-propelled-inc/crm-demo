const MAX = 160;

/** The reason in one short line: the message out of a JSON answer, no stack trace, no request path. */
export function shortError(raw: string): string {
  const http = raw.match(/HTTP \d{3}/)?.[0];
  let text = raw.replace(/^failed:\s*/, '').replace(/^Vapi [A-Z]+ \S+: /, '').replace(/^HTTP \d{3}\s*/, '');
  try {
    const body = JSON.parse(text);
    const m = body?.message ?? body?.error?.message ?? body?.error;
    if (m) text = Array.isArray(m) ? m.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join('; ') : typeof m === 'string' ? m : JSON.stringify(m);
  } catch { /* not JSON: use the text as it is */ }
  text = text.replace(/\\n/g, '\n').replace(/<[^>]+>/g, ' ')
    .split(/\n\s*at |\s+at (?:async )?(?:[\w$.<>[\] ]+ )?\(?(?:file:|node:|https?:|[A-Za-z]:\\|\/)\S+:\d+:\d+/)[0]
    .replace(/\s+/g, ' ').trim();
  if (text.length > MAX) text = text.slice(0, MAX).trimEnd() + '…';
  return [http, text].filter(Boolean).join(': ');
}
