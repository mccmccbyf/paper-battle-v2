import { fmtNum } from './engine.js'

// Angular, brush-cut battle figures. The paths share one gradient and a 48-unit cap height.
const glyph = {
  '0': 'M2 10 11 1 27 0 34 7 33 38 24 47 8 48 1 41Z M13 13 12 37 16 39 22 35 23 11 19 9Z',
  '1': 'M2 9 15 1 21 0 20 47 8 48 10 14 1 18Z',
  '2': 'M2 6 14 1 28 0 34 7 33 20 14 38 34 36 31 47 1 48 2 37 22 17 22 10 16 10 1 16Z',
  '3': 'M2 5 14 1 29 0 34 6 33 18 27 23 33 27 32 39 24 47 8 48 1 45 2 35 12 39 21 37 22 28 9 29 11 20 22 18 23 10 16 10 1 15Z',
  '4': 'M0 28 17 1 31 0 30 27 36 26 34 36 30 36 29 47 18 48 19 37 0 38Z M11 28 20 28 21 12Z',
  '5': 'M5 2 34 0 32 10 14 11 13 19 27 17 33 23 32 38 24 46 9 48 1 45 2 35 12 39 21 36 22 27 17 26 2 29Z',
  '6': 'M2 11 12 2 30 0 32 9 17 11 13 16 13 21 26 17 34 23 33 38 24 47 9 48 1 41Z M13 29 12 37 16 39 22 36 23 27Z',
  '7': 'M2 2 36 0 34 9 15 47 2 48 22 11 0 13Z',
  '8': 'M3 8 13 1 27 0 34 7 33 18 28 23 34 28 33 39 24 47 8 48 1 42 2 30 8 24 2 19Z M13 12 13 18 18 20 23 16 23 10 18 9Z M12 32 12 38 17 40 22 37 23 31 17 28Z',
  '9': 'M33 37 23 46 5 48 3 39 18 37 22 32 22 27 9 31 1 25 2 10 11 1 26 0 34 7Z M22 19 23 11 19 9 13 12 12 21Z',
  '.': 'M1 39 11 37 10 47 0 48Z',
  '-': 'M0 23 27 21 26 30 0 32Z',
  '+': 'M0 22 10 21 11 11 20 10 19 20 29 20 28 29 19 30 18 40 9 41 10 31 0 32Z'
}

export function hitNumber(delta, seat) {
  const heal = delta > 0
  const text = (heal ? '+' : '') + fmtNum(delta)
  let width = 0
  const paths = [...text].map(c => {
    const start = width
    width += ({'1':25, '.':15, '+':34, '-':32})[c] || 39
    return `<path d="${glyph[c]}" transform="translate(${start} 0)"/>`
  }).join('')
  return `<strong class="hit${heal ? ' healed' : ''}" aria-label="${heal ? '回复' : '扣除'}${fmtNum(Math.abs(delta))}点生命">
    <svg viewBox="-4 -5 ${width+14} 59" aria-hidden="true">
      <defs><linearGradient id="ink${seat}" x2="0%" y2="100%">
        <stop stop-color="#fff"/><stop offset=".36" stop-color="${heal ? '#ccfff5' : '#fff1b6'}"/>
        <stop offset="1" stop-color="${heal ? '#23eb9f' : '#ff673c'}"/>
      </linearGradient></defs>
      <g transform="translate(7 0) skewX(-9)" fill="url(#ink${seat})" stroke="currentColor" stroke-width="5" stroke-linejoin="round" paint-order="stroke fill" fill-rule="evenodd">${paths}</g>
    </svg></strong>`
}
