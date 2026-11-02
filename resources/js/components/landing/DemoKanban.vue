<template>
  <div ref="root" class="kb">
    <div class="kb-top">
      <div>
        <h3>{{ title }}</h3>
        <p>Arraste para trocar de coluna ou de posição: o primeiro da coluna é a prioridade. No celular, segure o cartão para arrastar.</p>
      </div>
      <div class="kb-prog" :aria-label="`${pct}% concluído`">
        <span class="bar"><span :style="{ width: pct + '%' }" /></span><b>{{ pct }}%</b>
      </div>
    </div>
    <div class="kb-cols">
      <div v-for="c in COLS" :key="c.key" class="kcol" :class="{ over: drag && dropCol === c.key }" :data-col="c.key">
        <h4><i :style="{ background: c.color }" />{{ c.label }} <em>{{ byCol(c.key).length }}</em></h4>
        <div class="kstack">
          <TransitionGroup name="kc">
            <div
              v-for="t in byCol(c.key)" :key="t.id"
              class="kcard" :class="{ done: t.col === 'done', kplace: drag?.id === t.id }"
              :data-task="t.id" @pointerdown="onDown($event, t)" @contextmenu.prevent
            >
              <span class="kt">{{ t.t }}</span>
              <span class="kmeta">
                <span class="ktag" :style="{ background: TAGS[t.tag][0], color: TAGS[t.tag][1] }">{{ t.tag }}</span>
                <span class="kright">
                  <span class="who" :style="{ background: PEOPLE[t.who][1] }">{{ PEOPLE[t.who][0] }}</span>
                  <span v-if="t.col === 'done'" class="kdone"><i class="ico" v-html="icon('check')" />Feito</span>
                  <button v-else class="kbtn" type="button" @click="advance(t, $event)">
                    {{ t.col === 'doing' ? 'Concluir' : 'Começar' }}<i class="ico" v-html="icon('arrow')" />
                  </button>
                </span>
              </span>
            </div>
          </TransitionGroup>
          <div v-if="!byCol(c.key).length" class="kempty">Solte uma tarefa aqui</div>
          <div v-if="drag && dropCol === c.key" class="kdrop" :style="{ top: dropY + 'px' }" />
        </div>
      </div>
    </div>

    <!-- O cartão que acompanha o ponteiro fica no body: o vidro do quadro
         (backdrop-filter) deslocaria um elemento "fixed" aqui dentro. -->
    <Teleport to="body">
      <div v-if="drag?.active" class="lp-ghost" :style="ghostStyle">
        <span class="kt">{{ drag.task.t }}</span>
        <span class="ktag" :style="{ background: TAGS[drag.task.tag][0], color: TAGS[drag.task.tag][1] }">{{ drag.task.tag }}</span>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { icon } from './icons'
import { PEOPLE, TAGS, type DemoCol, type DemoTask } from './demoData'

defineProps<{ title: string }>()
const tasks = defineModel<DemoTask[]>({ required: true })
const emit = defineEmits<{ moved: [col: DemoCol, changed: boolean, x: number, y: number] }>()

const COLS: { key: DemoCol; label: string; color: string }[] = [
  { key: 'todo', label: 'A fazer', color: '#3ec7ff' },
  { key: 'doing', label: 'Em andamento', color: '#7b4dff' },
  { key: 'done', label: 'Concluída', color: '#22c55e' },
]
const NEXT: Partial<Record<DemoCol, DemoCol>> = { todo: 'doing', doing: 'done' }

const root = ref<HTMLElement | null>(null)
const byCol = (col: DemoCol) => tasks.value.filter(k => k.col === col)
const pct = computed(() => tasks.value.length
  ? Math.round(tasks.value.filter(k => k.col === 'done').length / tasks.value.length * 100) : 0)

/** Move a tarefa para a coluna, antes de "beforeId" (sem ele, vai para o fim da coluna). */
function move(id: number, col: DemoCol, beforeId: number | null, x: number, y: number) {
  const list = tasks.value
  const i = list.findIndex(k => k.id === id)
  if (i < 0 || beforeId === id) return
  const task = list[i], from = task.col
  list.splice(i, 1)
  task.col = col
  let at = beforeId != null ? list.findIndex(k => k.id === beforeId) : -1
  if (at < 0) {
    let last = -1
    list.forEach((k, n) => { if (k.col === col) last = n })
    at = last < 0 ? list.length : last + 1
  }
  list.splice(at, 0, task)
  emit('moved', col, from !== col, x, y)
}

function advance(t: DemoTask, e: MouseEvent) {
  const next = NEXT[t.col]
  if (!next) return
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  move(t.id, next, null, r.left + r.width / 2, r.top + r.height / 2)
}

/* ── Arrastar (mouse direto; no toque, segurando um instante) ─────────── */
interface Drag { id: number; task: DemoTask; active: boolean; ox: number; oy: number; w: number; x: number; y: number }
const drag = ref<Drag | null>(null)
const dropCol = ref<DemoCol | null>(null)
const dropBefore = ref<number | null>(null)
const dropY = ref(0)
const ghostStyle = computed(() => drag.value && {
  width: drag.value.w + 'px',
  transform: `translate(${drag.value.x - drag.value.ox}px, ${drag.value.y - drag.value.oy}px) rotate(2.5deg)`,
})

function begin(card: HTMLElement, t: DemoTask, x: number, y: number) {
  const r = card.getBoundingClientRect()
  drag.value = { id: t.id, task: t, active: true, ox: x - r.left, oy: y - r.top, w: r.width, x, y }
  track(x, y)
}

function track(x: number, y: number) {
  const d = drag.value
  if (!d) return
  d.x = x; d.y = y
  const hit = document.elementFromPoint(x, y) as HTMLElement | null
  const colEl = hit?.closest<HTMLElement>('[data-col]')
  if (!colEl || !root.value?.contains(colEl)) { dropCol.value = null; return }
  const stack = colEl.querySelector<HTMLElement>('.kstack')!
  const cards = [...stack.querySelectorAll<HTMLElement>('[data-task]')].filter(el => Number(el.dataset.task) !== d.id)
  const after = cards.find(el => { const b = el.getBoundingClientRect(); return y < b.top + b.height / 2 })
  const sr = stack.getBoundingClientRect()
  dropCol.value = colEl.dataset.col as DemoCol
  dropBefore.value = after ? Number(after.dataset.task) : null
  if (after) dropY.value = after.getBoundingClientRect().top - sr.top - 6
  else if (cards.length) dropY.value = cards[cards.length - 1].getBoundingClientRect().bottom - sr.top + 2
  else dropY.value = 0
}

function finish(drop: boolean) {
  const d = drag.value
  drag.value = null
  if (d?.active && drop && dropCol.value) move(d.id, dropCol.value, dropBefore.value, d.x, d.y)
  dropCol.value = null
}

let cleanup: (() => void) | null = null

function onDown(e: PointerEvent, t: DemoTask) {
  if (e.button !== 0 || drag.value || (e.target as HTMLElement).closest('button')) return
  const card = e.currentTarget as HTMLElement
  const x0 = e.clientX, y0 = e.clientY
  let lx = x0, ly = y0
  let timer: ReturnType<typeof setTimeout> | null = null

  const mv = (ev: PointerEvent) => {
    lx = ev.clientX; ly = ev.clientY
    if (e.pointerType === 'touch') {
      // Antes de "pegar", mexer o dedo é rolar a página
      if (timer) { if (Math.abs(lx - x0) + Math.abs(ly - y0) > 8) stop(false); return }
    } else if (!drag.value) {
      if (Math.abs(lx - x0) + Math.abs(ly - y0) < 5) return
      begin(card, t, x0, y0)
    }
    track(lx, ly)
  }
  const up = () => stop(true)
  const cancel = () => stop(false)
  const stop = (drop: boolean) => {
    if (timer) clearTimeout(timer)
    timer = null
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel)
    cleanup = null
    finish(drop)
  }

  if (e.pointerType === 'touch') {
    timer = setTimeout(() => { timer = null; navigator.vibrate?.(12); begin(card, t, lx, ly) }, 320)
  } else {
    e.preventDefault()
  }
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', cancel)
  cleanup = () => stop(false)
}

// Enquanto um cartão é arrastado no toque, a página não rola
const blockScroll = (e: TouchEvent) => { if (drag.value) e.preventDefault() }
onMounted(() => addEventListener('touchmove', blockScroll, { passive: false }))
onBeforeUnmount(() => { removeEventListener('touchmove', blockScroll); cleanup?.() })
</script>
