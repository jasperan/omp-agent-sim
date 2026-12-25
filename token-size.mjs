// How many characters of tool output make one token. Oracle Vector Agent takes four for
// every model. These were measured in OMP logs, from how much the input a provider
// reported grew with the tool text added. See docs/savings.md.
const assumed = 4;
const measured = [
  [/claude/i, 2.2],
  [/gpt/i, 3.4],
  [/deepseek/i, 3.3],
];
const sizeOf = (model) => measured.find(([name]) => name.test(model ?? ''))?.[1] ?? assumed;

// Turns the plugin's count into the model's own.
export const tokenScale = (model) => assumed / sizeOf(model);
// Without a model, counts as the plugin does.
export const estimate = (chars, model) => Math.ceil(chars / sizeOf(model));
