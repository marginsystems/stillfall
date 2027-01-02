import './armory.css'
import { carry, choose, onOutfit, outfitNow, rifleNow, SHELF } from '../../game/outfit.ts'
import { FITTINGS, fittingsFor, MOUNTS, permitted, rifleAt, RIFLES } from '../../sim/fittings.ts'
import type { Fit, FittingId, Mount } from '../../sim/fittings.ts'
import type { CarryId } from '../../sim/kinds.ts'
import { WEAPONS } from '../../sim/weapons.ts'
import type { Margins, Workshop } from '../../view/armory/index.ts'
import { calm, el } from '../dom.ts'
import { createLabel } from '../label.ts'
import { createMover } from '../mover.ts'
import type { Mover } from '../mover.ts'
import { CRISP, SOFT } from '../spring.ts'
import { createBars } from './bars.ts'
import { createPane } from './pane.ts'
import { createPicker } from './picker.ts'
import type { Picker } from './picker.ts'
import { createRank } from './rank.ts'
import type { Progress } from './rank.ts'
import { statsOf } from './stats.ts'

interface Plan {
  shop: Workshop
  mounts: readonly Mount[]
  progress: () => Progress
  click: () => void
  close: () => void
}

export interface Armory {
  enter(): void
  leave(): void
  step(dt: number, seen: boolean): void
  refresh(): void
}

type Option = FittingId | 'none'

const NAMES: Readonly<Record<Mount, string>> = { optic: 'Scope', muzzle: 'Muzzle', grip: 'Grip', magazine: 'Magazine' }
const SLOTS: readonly CarryId[][] = [['sniper'], SHELF, ['pistol'], ['saw']]
const BARE: Readonly<Record<Mount, string>> = {
  optic: 'Own sights',
  muzzle: 'Own muzzle',
  grip: 'No grip',
  magazine: 'Own magazine',
}
const TURN = 0.0075
const ROW = 0.9

const bareName = (arm: CarryId, mount: Mount): string =>
  arm === 'sniper' && mount === 'optic' ? `Own scope ${WEAPONS.sniper.zoom}x` : BARE[mount]

export function createArmory({ shop, mounts: offered, progress, click, close }: Plan): Armory {
  const takes = (id: CarryId): Mount[] => MOUNTS.filter((m) => fittingsFor(id, m).length > 0)
  const mountsOf = (id: CarryId): Mount[] => takes(id).filter((m) => offered.includes(m))
  const arms = SLOTS.flat()
  let arm: CarryId = rifleAt(rifleNow(), progress().level)
  let mount: Mount | null = null
  let looked: { mount: Mount; id: FittingId } | null = null
  let margins: Margins = { left: 0, right: 0, top: 0, bottom: 0 }

  const root = el('section', 'armory')
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Armory')
  root.hidden = true
  const stage = el('div', 'bench')
  stage.tabIndex = 0
  stage.setAttribute('role', 'slider')
  stage.setAttribute('aria-label', 'Turn the weapon. Arrow keys turn it, plus and minus come closer.')
  stage.setAttribute('aria-valuemin', '0')
  stage.setAttribute('aria-valuemax', '359')
  const head = el('header', 'top')
  const back = el('button', 'plain', 'Back')
  back.type = 'button'
  const title = el('h2', 'head', 'Armory')
  const rank = createRank(offered)
  head.append(back, title, rank.root)
  const left = el('div', 'fit')
  const fitPane = createPane(left)
  const right = el('div', 'facts')
  const name = el('h3')
  const note = el('p', 'says')
  const bars = createBars(statsOf(arm, {}))
  right.append(name, note, bars.root)
  const foot = el('footer', 'rack')
  const live = el('p', 'sr')
  live.setAttribute('role', 'status')
  const dusk = el('div', 'dusk')
  root.append(dusk, stage, head, left, right, foot, live)
  document.body.append(root)

  const writeName = createLabel(name, WEAPONS[arm].name)
  const writeNote = createLabel(note, ' ')
  const shade = createMover(dusk, { fade: 0 })
  const parts: Mover[] = [head, left, right, foot].map((e) => createMover(e, { fade: 0, y: 14 }))

  const level = (): number => progress().level
  let listed = level()
  const kept = (): Fit => permitted(outfitNow(), level())[arm] ?? {}
  const shown = (): Fit => (looked ? { ...kept(), [looked.mount]: looked.id } : kept())

  let mounts: Picker<Mount> | null = null
  let options: Picker<Option> | null = null
  let optionPane: ReturnType<typeof createPane> | null = null
  let tellCarry: (() => void) | null = null

  const partName = (m: Mount): string => {
    const id = kept()[m]
    return id ? FITTINGS[id].name : bareName(arm, m)
  }
  const explain = (): string => {
    const id = mount && shown()[mount]
    if (!id) return mount ? 'As it left the workshop.' : 'Drag to turn it, use the wheel to come closer.'
    const f = FITTINGS[id]
    return f.level > level() ? `Opens at level ${f.level}. ${f.note}` : f.note
  }
  const update = (jump: boolean): void => {
    const fit = shown()
    shop.fit(fit, jump)
    bars.show(statsOf(arm, fit), statsOf(arm, {}), jump)
    for (const m of mountsOf(arm)) mounts?.aside(m, partName(m))
    mounts?.mark(mount)
    if (mount) options?.mark(fit[mount] ?? 'none')
    writeNote(explain())
  }

  const pick = (id: Option): void => {
    if (!mount) return
    const part = id === 'none' ? undefined : id
    if (part && FITTINGS[part].level > level()) looked = { mount, id: part }
    else {
      looked = null
      choose(arm, mount, part)
    }
    update(false)
    const f = part && FITTINGS[part]
    live.textContent = f
      ? `${f.name}. ${looked ? `Locked until level ${f.level}. Only shown, not kept.` : 'Fitted.'}`
      : `${bareName(arm, mount)}. Fitted.`
  }
  const buildOptions = (m: Mount): HTMLElement => {
    listed = level()
    const items = fittingsFor(arm, m).map((id) => {
      const f = FITTINGS[id]
      const locked = f.level > level()
      return { id, label: f.name, aside: locked ? `Level ${f.level}` : '', says: f.note, locked }
    })
    options = createPicker<Option>({
      name: NAMES[m],
      cls: 'parts',
      items: [{ id: 'none', label: bareName(arm, m) }, ...items],
      value: shown()[m] ?? 'none',
      pick,
    })
    return options.root
  }
  const open = (m: Mount): void => {
    const again = mount === m
    mount = again ? null : m
    looked = null
    options = null
    update(false)
    shop.look(mount)
    const host = optionPane
    if (mount) host?.show(buildOptions(mount))
    else host?.show(el('div'))
  }
  const opensAt = (id: CarryId): number => {
    const rifle = SHELF.find((r) => r === id)
    return rifle ? RIFLES[rifle] : 1
  }
  const buildFit = (): HTMLElement => {
    const sheet = el('div')
    const list = mountsOf(arm)
    const mine = SHELF.find((id) => id === arm)
    tellCarry = null
    if (mine) {
      const button = el('button', 'carry')
      button.type = 'button'
      const write = createLabel(button, '')
      const tell = (): void => {
        const shut = opensAt(mine) > level()
        const on = rifleAt(rifleNow(), level()) === mine
        write(shut ? `Opens at level ${opensAt(mine)}` : on ? 'You carry this rifle' : 'Carry this rifle')
        button.disabled = shut
        button.setAttribute('aria-pressed', String(on))
      }
      button.onclick = () => {
        carry(mine)
        tell()
      }
      tell()
      tellCarry = tell
      sheet.append(button)
    }
    mounts = null
    options = null
    optionPane = null
    if (!list.length) {
      sheet.append(
        el('p', 'none', takes(arm).length ? 'Parts for it are still being made.' : 'This one takes no parts.'),
      )
      return sheet
    }
    mounts = createPicker<Mount>({
      name: 'Mount',
      cls: 'mounts',
      items: list.map((m) => ({ id: m, label: NAMES[m], aside: partName(m) })),
      value: null,
      pick: open,
    })
    const host = el('div')
    optionPane = createPane(host)
    optionPane.show(el('div'))
    sheet.append(mounts.root, host)
    return sheet
  }

  const take = (next: CarryId, jump = false): void => {
    if (next === arm && !jump) return
    arm = next
    mount = null
    looked = null
    shop.take(arm, kept(), jump)
    rack.mark(arm)
    writeName(WEAPONS[arm].name)
    fitPane.show(buildFit())
    update(jump)
  }
  const buildRack = (): Picker<CarryId> =>
    createPicker<CarryId>({
      name: 'Weapons',
      cls: 'guns',
      items: arms.map((id) => {
        const locked = opensAt(id) > level()
        const slot = SLOTS.findIndex((s) => s.includes(id)) + 1
        return { id, label: WEAPONS[id].name, aside: locked ? `Level ${opensAt(id)}` : String(slot), locked }
      }),
      value: arm,
      pick: (id) => take(id),
    })
  let rack = buildRack()
  let racked = level()
  foot.append(rack.root)
  const restock = (): void => {
    racked = level()
    const old = rack
    const typing = old.root.contains(document.activeElement)
    rack = buildRack()
    old.root.replaceWith(rack.root)
    if (typing) rack.root.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ preventScroll: true })
  }

  const measure = (): void => {
    const w = Math.max(1, innerWidth)
    const h = Math.max(1, innerHeight)
    const { paddingLeft, paddingBottom } = getComputedStyle(root)
    const side = (e: HTMLElement): number => e.offsetWidth + 2 * parseFloat(paddingLeft)
    const under = left.offsetTop + left.offsetHeight
    if (right.offsetTop >= under) {
      margins = { left: 0, right: 0, top: under / h, bottom: 1 - right.offsetTop / h }
      return
    }
    margins = {
      left: side(left) / w,
      right: side(right) / w,
      top: (head.offsetHeight * ROW) / h,
      bottom: (foot.offsetHeight + parseFloat(paddingBottom)) / h,
    }
  }

  let drag: { x: number; y: number; t: number } | null = null
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    stage.setPointerCapture(e.pointerId)
    stage.classList.add('held')
    drag = { x: e.clientX, y: e.clientY, t: e.timeStamp }
    shop.turn.grab()
  })
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return
    shop.turn.drag((e.clientX - drag.x) * TURN, (e.clientY - drag.y) * TURN, (e.timeStamp - drag.t) / 1000)
    drag = { x: e.clientX, y: e.clientY, t: e.timeStamp }
  })
  const drop = (): void => {
    drag = null
    stage.classList.remove('held')
    shop.turn.drop()
    speak()
  }
  stage.addEventListener('pointerup', drop)
  stage.addEventListener('pointercancel', drop)
  root.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      shop.turn.zoom(Math.max(-1.5, Math.min(1.5, e.deltaY / 90)))
    },
    { passive: false },
  )
  let spoken = 0
  const speak = (): void => {
    spoken = shop.turn.yaw
    const turned = ((Math.round((shop.turn.yaw * 180) / Math.PI) % 360) + 360) % 360
    stage.setAttribute('aria-valuenow', String(turned))
    stage.setAttribute('aria-valuetext', `${turned} degrees`)
  }
  stage.addEventListener('focus', speak)
  stage.addEventListener('keydown', (e) => {
    const moves: Readonly<Record<string, () => void>> = {
      ArrowLeft: () => shop.turn.nudge(-0.35, 0),
      ArrowRight: () => shop.turn.nudge(0.35, 0),
      ArrowUp: () => shop.turn.nudge(0, -0.2),
      ArrowDown: () => shop.turn.nudge(0, 0.2),
      '+': () => shop.turn.zoom(-1),
      '=': () => shop.turn.zoom(-1),
      '-': () => shop.turn.zoom(1),
    }
    const move = moves[e.key]
    if (!move) return
    e.preventDefault()
    move()
    speak()
  })

  const keys = (e: KeyboardEvent): void => {
    if (e.code !== 'Escape' || e.repeat) return
    e.preventDefault()
    e.stopImmediatePropagation()
    close()
  }
  back.onclick = close
  let forget = (): void => undefined
  let on = false

  return {
    enter() {
      on = true
      root.hidden = false
      root.inert = false
      measure()
      rank.show(progress())
      take(arm, true)
      shop.look(null, true)
      restock()
      shade.to({ fade: 1 }, { spring: SOFT })
      parts.forEach((p, i) => p.to({ fade: 1, y: 0 }, { spring: SOFT, delay: 120 + i * 45 }))
      back.focus({ preventScroll: true })
      addEventListener('keydown', keys, true)
      addEventListener('resize', measure)
      forget = onOutfit(() => update(false))
    },
    leave() {
      on = false
      looked = null
      root.inert = true
      forget()
      removeEventListener('keydown', keys, true)
      removeEventListener('resize', measure)
      shade.to({ fade: 0 }, { spring: CRISP })
      parts.forEach((p) =>
        p.to(
          { fade: 0, y: calm() ? 0 : 10 },
          {
            spring: CRISP,
            done: () => {
              if (!on) root.hidden = true
            },
          },
        ),
      )
    },
    step(dt, seen) {
      bars.step(dt)
      if (shop.step(dt)) click()
      if (Math.abs(shop.turn.yaw - spoken) > (document.activeElement === stage ? 0.5 : 0.1)) speak()
      if (seen) shop.draw(margins)
    },
    refresh() {
      if (!on) return
      rank.show(progress())
      tellCarry?.()
      if (racked !== level()) {
        racked = level()
        parts[3].to(
          { fade: 0 },
          {
            spring: CRISP,
            done: () => {
              restock()
              parts[3].to({ fade: 1 }, { spring: SOFT })
            },
          },
        )
      }
      if (looked && FITTINGS[looked.id].level <= level()) looked = null
      if (mount && listed !== level()) {
        const typing = options?.root.contains(document.activeElement)
        optionPane?.show(buildOptions(mount))
        if (typing) options?.root.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ preventScroll: true })
      }
      update(false)
    },
  }
}
