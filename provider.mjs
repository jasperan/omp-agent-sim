// Whose model a session uses, read from OMP's provider name and model ID. Many
// providers resell other companies' models, so the ID is consulted as well.
const vendors = new Map([
  ['deepseek', 'deepseek'],
  ['deepseek-ai', 'deepseek'],
  ['anthropic', 'anthropic'],
  ['openai', 'openai'],
  ['openai-codex', 'openai'],
]);
const families = [
  ['deepseek', /^deepseek(?![a-z])/],
  ['anthropic', /^claude(?![a-z])/],
  // Not every GPT is OpenAI's: GPT-J, GPT-NeoX and GPT4All are not.
  ['openai', /^(?:gpt-?\d+(?:\.\d+)?o?|gpt-oss|chatgpt|codex|o[134])(?![a-z\d.])/],
];
// Bedrock and others: "us.anthropic.claude-…", "anthropic--claude-…".
const prefixed = /^(?:[a-z-]+\.)?(anthropic|deepseek|openai)(?:\.|--)/;

// Returns 'deepseek', 'anthropic', 'openai', or null when the names identify
// none of them or disagree.
export function modelProvider(host, model) {
  const found = new Set();
  const note = (name) => vendors.has(name) && found.add(vendors.get(name));
  if (typeof host === 'string') note(host.toLowerCase());
  if (typeof model === 'string') {
    const path = model.toLowerCase().split('/');
    const id = path.pop();
    for (const part of path) note(part.replace(/^~/, ''));
    note(prefixed.exec(id)?.[1]);
    for (const [vendor, family] of families) if (family.test(id)) found.add(vendor);
  }
  return found.size === 1 ? found.values().next().value : null;
}
