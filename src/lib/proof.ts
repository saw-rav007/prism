import { readFile } from 'node:fs/promises';
import { z } from 'zod';

const metric = z.object({
  value: z.union([z.number(), z.string(), z.boolean()]),
  unit: z.string(),
  method: z.string(),
});
const mobile = z.object({
  performance: z.number(),
  accessibility: z.number(),
  lcpMs: z.number(),
  cls: z.number(),
  tbtMs: z.number(),
});
const proofSchema = z.object({
  showcase: z.literal('prism'),
  generatedAt: z.iso.datetime({ offset: true }),
  commit: z.string().regex(/^[0-9a-f]{7,40}$/),
  lighthouse: z.object({ mobile }),
  domain: z.record(z.string(), metric),
});

export async function readProof() {
  try {
    const source = await readFile('proof/proof.json', 'utf8');
    const result = proofSchema.safeParse(JSON.parse(source));
    return result.success ? result.data : undefined;
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (error instanceof Error && 'code' in error && error.code === 'ENOENT')
    ) {
      return undefined;
    }
    throw error;
  }
}
