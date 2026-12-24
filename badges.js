// One high-resolution master per observed family, shared by canvas labels and
// the inspector. Unknown models use no icon or reserved space.
const icons = new Map();
const palette = {
  anthropic: ['Anthropic', '#b74924'],
  deepseek: ['DeepSeek', '#2854de'],
  openai: ['OpenAI', '#087464'],
};

export function providerIcon(provider) {
  if (!Object.hasOwn(palette, provider)) return;
  if (icons.has(provider)) return icons.get(provider);
  const [name, color] = palette[provider];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const g = canvas.getContext('2d');
  g.scale(4, 4);
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(0, 0, 24, 24, 6);
  g.fill();
  g.fillStyle = g.strokeStyle = '#fffdf5';
  if (provider === 'anthropic') {
    g.fill(new Path2D('M2 19L8 5H11.5L17.6 19H14L12.8 16H6.7L5.5 19Z M8 13H11.6L9.8 8.6Z M12.8 5H16.3L22.4 19H18.9Z'), 'evenodd');
  } else if (provider === 'deepseek') {
    g.fill(new Path2D('M2 10 Q5 5 10 9 L15.8 14.3 Q17.7 12.5 17 10 Q13.6 10 14 6 Q17 6.1 18 8 Q19.3 5.2 22.8 5.6 Q22.5 9.5 19.2 10.1 Q20.7 13.9 17.5 16 L19.7 18 Q17 18.5 15 17 Q6.5 22 2 10 M6.2 10 Q9 15.9 13.7 15.1 Q11.2 14.8 9.2 12.7 Q7.9 11 6.2 10'), 'evenodd');
    g.fillStyle = color;
    g.beginPath();
    g.arc(5, 10.1, 0.9, 0, 2 * Math.PI);
    g.fill();
  } else {
    g.translate(12, 12);
    g.lineWidth = 1.65;
    g.lineJoin = 'round';
    const loop = new Path2D('M-3.1 1.8V-4.1L1.45 -6.73A5.1 5.1 0 0 1 8.7 -0.5');
    for (let i = 0; i < 6; i++) {
      g.stroke(loop);
      g.rotate(Math.PI / 3);
    }
  }
  const icon = { name, canvas };
  icons.set(provider, icon);
  return icon;
}
