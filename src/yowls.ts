export const yowls = [
  'foley/yowl',
  'foley/yowl2',
  'foley/yowl3',
  'foley/yowl4',
  'foley/yowl5',
  'foley/yowl6',
]

// The host draws once per grab and sends the same voice to the caught keeper.
// Practice shares the draw between its Scare and Pounce buttons.
let remaining: number[] = []
let previous = -1
export function nextYowl() {
  if (!remaining.length) remaining = yowls.map((_, i) => i)
  const choices = remaining.filter((i) => i !== previous)
  previous = choices[Math.floor(Math.random() * choices.length)]
  remaining.splice(remaining.indexOf(previous), 1)
  return previous
}
