import type { Sheet } from './screens.ts'

interface Sheets {
  readonly open: Sheet | null
  show(sheet: Sheet): void
  close: () => void
}

const OPENERS = { 'data-settings': 'settings', 'data-notes': 'notes' } as const satisfies Record<string, Sheet>

export function createSheets(changed: (sheet: Sheet | null) => void): Sheets {
  let open: Sheet | null = null
  const set = (next: Sheet | null): void => {
    if (open === next) return
    open = next
    changed(open)
  }
  const sheets: Sheets = {
    get open() {
      return open
    },
    show: set,
    close: () => set(null),
  }
  for (const [mark, sheet] of Object.entries(OPENERS))
    for (const button of document.querySelectorAll<HTMLButtonElement>(`[${mark}]`)) button.onclick = () => set(sheet)
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-done]')) button.onclick = sheets.close
  return sheets
}

export function offerCommunity(arcade: Window['OWA']): void {
  for (const name of ['feedback', 'discord'] as const) {
    const action = arcade?.[name]
    const click = typeof action?.open === 'function' ? () => action.open() : null
    for (const button of document.querySelectorAll<HTMLButtonElement>(`[data-${name}]`)) {
      button.hidden = !click
      button.onclick = click
    }
  }
}
