// Whether a guest call may proceed. Kept free of chain imports so it can be
// tested offline.
//
// The demo key is not a secret: it ships in the README link the judges use. It
// exists to keep crawlers and drive-by traffic off a shared test wallet. Set
// DEMO_KEY in the environment to change it without a deploy.
export const DEFAULT_DEMO_KEY = 'shagun-217e8f83';

export function keyOk(provided, expected = process.env.DEMO_KEY || DEFAULT_DEMO_KEY) {
  if (!expected) return true;
  return typeof provided === 'string' && provided.length > 0 && provided === expected;
}
