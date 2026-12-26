// Numbers such as 5e-7 are fine in plain text but read as "5 times Euler's number minus 7" inside a formula.
// This rewrites them as 5 × 10^{-7} inside $...$ and $$...$$ only, and leaves ordinary text alone.
const SCI = /(?<![\w.\\^{])(\d+(?:\.\d+)?)e([-+]?\d+)(?![\w^{])/g;
const fix = (math: string) => math.replace(SCI, (_m, mant: string, exp: string) => `${mant} \\times 10^{${Number(exp)}}`);
export function texSafe(text: string): string {
  return String(text).replace(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g, (_m, a: string | undefined, b: string | undefined) => (a !== undefined ? `$$${fix(a)}$$` : `$${fix(b as string)}$`));
}
