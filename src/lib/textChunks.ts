// Cuts a long file into pieces that start at question boundaries, so no question is lost to a length limit.
export function chunkQuestions(text: string, max = 5000): string[] {
  if (text.length <= max) return [text];
  const starts = /\n(?=[ \t]*(?:(?:Q(?:uestion)?\.?\s*)?\d{1,2}\s*[.)]|QUESTION\b|Question\s+\w+))/g;
  const out: string[] = [];
  let rest = text;
  while (rest.length > max) {
    let cut = -1;
    for (const m of rest.slice(0, max).matchAll(starts)) if (m.index! > max / 4) cut = m.index!;
    if (cut < 0) cut = rest.lastIndexOf('\n\n', max);
    if (cut < max / 4) cut = rest.lastIndexOf('\n', max);
    if (cut < max / 4) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}
