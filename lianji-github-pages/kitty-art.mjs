// Animate the two existing eyes; retain every original path and color.
export function prepareKittyArtwork(svg) {
  const eyes = ['M343.92508 123.34244', 'M383.17590 123.68420'];
  for (const [index, start] of eyes.entries()) {
    const needle = `<path d="${start}`;
    if (svg.split(needle).length !== 2) throw new Error('Kitty eye artwork no longer matches the animation anchors.');
    svg = svg.replace(needle, `<path class="kitty-eye kitty-eye-${index + 1}" d="${start}`);
  }
  return svg;
}
