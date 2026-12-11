// Whether a guest-funding call may proceed. Kept free of chain imports so it can
// be tested offline.
export function keyOk(provided, expected = process.env.DEMO_KEY) {
  if (!expected) return true; // no key configured: the demo is open for a judge
  return provided === expected;
}
