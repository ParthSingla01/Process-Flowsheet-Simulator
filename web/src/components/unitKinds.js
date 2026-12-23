const unitKinds = [
  { type: 'FEED', title: 'Feed', prefix: 'F', symbol: 'IN', hint: 'Material source' },
  { type: 'MIXER', title: 'Mixer', prefix: 'M', symbol: 'MX', hint: 'Combine streams' },
  { type: 'SPLITTER', title: 'Splitter', prefix: 'SP', symbol: 'SP', hint: 'Divide a stream' },
  { type: 'SEPARATOR', title: 'Separator', prefix: 'SEP', symbol: 'SEP', hint: 'Separate components' },
  { type: 'REACTOR', title: 'Reactor', prefix: 'R', symbol: 'RX', hint: 'React components' },
  { type: 'PRODUCT', title: 'Product', prefix: 'P', symbol: 'OUT', hint: 'Material destination' }
];

export default unitKinds;
