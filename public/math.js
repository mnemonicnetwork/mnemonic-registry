export function matrix(n, s) {
  const out = new Float32Array(n * n);
  for (let i = 0; i < out.length; i++) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    out[i] = s / 2147483648 - 1;
  }
  return out;
}
export function multiply(a, b, n, transpose = false) {
  const c = new Float32Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      let sum = 0;
      for (let k = 0; k < n; k++)
        sum += a[i * n + k] * b[transpose ? j * n + k : k * n + j];
      c[i * n + j] = sum;
    }
  return c;
}
