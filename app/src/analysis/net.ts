// A small neural net, kept as text and worked out here. What goes in is decided in engine.ts, how it was trained in tools/engine/.
import type { Chances } from './chances';

type Packed = { scale: number; data: string };
function unpack({ scale, data }: Packed): Float32Array {
  const bytes = atob(data);
  const out = new Float32Array(bytes.length / 2);
  for (let i = 0; i < out.length; i++) {
    const n = bytes.charCodeAt(2 * i) | (bytes.charCodeAt(2 * i + 1) << 8);
    out[i] = (n > 32767 ? n - 65536 : n) * scale;
  }
  return out;
}

export type Feed = (input: number, value: number) => void;
type Layers = { hidden: [number, number]; weights: Packed; bias: Packed; midWeights: Packed; midBias: Packed; outWeights: Packed; outBias: Packed };
/** Two hidden layers (negative sums count as 0), then softmax. Most inputs are 0, so only the others are fed in. */
export function net(packed: Layers) {
  const [hidden, middle] = packed.hidden;
  const [weights, bias, midWeights, midBias, outWeights, outBias] =
    [packed.weights, packed.bias, packed.midWeights, packed.midBias, packed.outWeights, packed.outBias].map(unpack);
  const sums = new Float32Array(hidden);
  const from = Float32Array.from(bias);
  const mid = new Float32Array(middle);
  /** The sums above 0, and where their weights begin. */
  const value = new Float32Array(hidden);
  const at = new Int32Array(hidden);
  const feed: Feed = (input, times) => {
    const start = input * hidden;
    for (let h = 0; h < hidden; h++) sums[h] += times * weights[start + h];
  };
  /** `start`: `fill` says everything, or only what differs from the last `keep`. */
  const run = (fill: (feed: Feed) => void, start: 'empty' | 'kept' = 'empty'): Chances => {
    sums.set(start === 'kept' ? from : bias);
    fill(feed);
    let active = 0;
    for (let h = 0; h < hidden; h++) if (sums[h] > 0) { value[active] = sums[h]; at[active++] = h * middle; }
    // This is where most of the time goes. Four at a time, kept out of memory, takes less than half of it.
    for (let m = 0; m < middle; m += 4) {
      let [a, b, c, d] = [midBias[m], midBias[m + 1], midBias[m + 2], midBias[m + 3]];
      for (let k = 0; k < active; k++) {
        const x = value[k];
        const w = at[k] + m;
        a += x * midWeights[w];
        b += x * midWeights[w + 1];
        c += x * midWeights[w + 2];
        d += x * midWeights[w + 3];
      }
      mid[m] = a; mid[m + 1] = b; mid[m + 2] = c; mid[m + 3] = d;
    }
    const out = Array.from(outBias);
    for (let m = 0; m < middle; m++) {
      if (mid[m] > 0) for (let o = 0; o < 6; o++) out[o] += mid[m] * outWeights[m * 6 + o];
    }
    const top = Math.max(...out);
    const e = out.map((x) => Math.exp(x - top));
    const total = e.reduce((a, b) => a + b);
    return e.map((x) => x / total);
  };
  const keep = (fill: (feed: Feed) => void) => {
    sums.set(bias);
    fill(feed);
    from.set(sums);
  };
  return { run, keep };
}
