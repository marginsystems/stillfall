import { el } from './dom.ts'

export function showLost(text: string, again: () => void): void {
  const card = el('section', 'lost')
  card.setAttribute('role', 'alert')
  const button = el('button', 'primary', 'Reload')
  button.type = 'button'
  button.onclick = again
  card.append(el('p', '', text), button)
  document.body.append(card)
  button.focus()
}
