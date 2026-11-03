<template>
  <div class="bd-wrap">
    <!-- Barra de ferramentas -->
    <div class="bd-bar" role="toolbar" aria-label="Ferramentas do mural">
      <button v-for="t in TOOLS" :key="t.k" type="button" class="bd-tool" :class="{ on: tool === t.k }" :title="`${t.l} (${t.key})`" :aria-pressed="tool === t.k" @click="tool = t.k">
        <svg viewBox="0 0 24 24" v-html="t.icon" />
        <span>{{ t.l }}</span>
      </button>
      <span class="bd-sep" />
      <button
        v-for="c in COLOR_KEYS" :key="c" type="button" class="bd-color" :class="{ on: color === c }"
        :style="{ background: tool === 'pen' ? INK[c] : PAPER[c] }" :title="COLOR_NAME[c]" :aria-label="`Cor ${COLOR_NAME[c]}`" @click="color = c"
      />
      <span class="bd-sep" />
      <button type="button" class="bd-tool icon" title="Afastar" aria-label="Afastar" @click="zoomBy(1 / 1.2)"><svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg></button>
      <span class="bd-zoom">{{ Math.round(view.z * 100) }}%</span>
      <button type="button" class="bd-tool icon" title="Aproximar" aria-label="Aproximar" @click="zoomBy(1.2)"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></button>
      <button type="button" class="bd-tool icon" title="Centralizar" aria-label="Centralizar" @click="fit"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg></button>
      <template v-if="isLeader && items.length">
        <span class="bd-sep" />
        <button type="button" class="bd-tool danger" title="Limpar o mural" @click="clearAll"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg><span>Limpar</span></button>
      </template>
    </div>

    <!-- Quadro infinito -->
    <div
      ref="stage" class="bd-stage" :class="`tool-${tool}`" :style="gridStyle"
      @pointerdown="onStageDown" @pointermove="onStageMove" @pointerup="onStageUp" @pointercancel="onStageUp" @pointerleave="onLeave"
      @wheel.prevent="onWheel" @dblclick="onStageDblClick"
    >
      <div class="bd-world" :style="{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }">
        <!-- Traços de caneta (os salvos, os ao vivo dos colegas e o meu agora) -->
        <svg class="bd-ink" width="1" height="1">
          <path
            v-for="s in strokes" :key="s.id" :d="pathOf(s.data.points)" :stroke="INK[s.data.color]" :stroke-width="s.data.width"
            class="bd-path" :data-id="s.id" @pointerenter="eraseHover(s.id)" @pointerdown="eraseDown($event, s.id)"
          />
          <path v-for="(l, k) in liveInk" :key="k" :d="pathOf(l.points)" :stroke="INK[l.color]" :stroke-width="l.width" class="bd-path live" />
          <path v-if="drawing" :d="pathOf(drawing.points)" :stroke="INK[drawing.color]" :stroke-width="drawing.width" class="bd-path" />
        </svg>

        <!-- Post-its -->
        <div
          v-for="n in notes" :key="n.id" class="bd-note" :class="[`c-${n.data.color}`, { dragging: drag?.id === n.id, editing: editing === n.id }]"
          :style="noteStyle(n)" :data-id="n.id"
          @pointerdown.stop="onNoteDown($event, n)" @pointerenter="eraseHover(n.id)" @dblclick.stop="startEdit(n)"
        >
          <textarea
            v-if="editing === n.id" ref="editor" v-model="draft" class="bd-edit" maxlength="500"
            @pointerdown.stop @blur="finishEdit(n)" @keydown.esc="($event.target as HTMLElement).blur()"
          />
          <p v-else class="bd-text">{{ n.data.text || 'Dois cliques para escrever' }}</p>
          <span v-if="n.author" class="bd-author">{{ n.author.name.split(' ')[0] }}</span>
          <button type="button" class="bd-del" aria-label="Apagar post-it" @pointerdown.stop @click.stop="remove(n.id)">✕</button>
        </div>

        <!-- Cursores dos colegas (tamanho fixo, apesar do zoom) -->
        <div v-for="c in cursorList" :key="c.id" class="bd-cursor" :style="{ transform: `translate(${c.x}px, ${c.y}px) scale(${1 / view.z})`, '--c': c.color }">
          <svg viewBox="0 0 24 24"><path d="M4 2.5 20 11l-7.2 1.8L9.6 20z" /></svg>
          <span>{{ c.name.split(' ')[0] }}</span>
        </div>
      </div>

      <p v-if="loaded && !items.length" class="bd-empty">
        Quadro em branco. Escolha <strong>Post-it</strong> e clique em qualquer lugar, ou pegue a <strong>Caneta</strong> e rabisque.
        <span>Todo mundo do grupo vê ao vivo.</span>
      </p>
      <OnlineAvatars :members="presence.members.value" :me-id="presence.meId" class="bd-online" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import { boardApi, type BoardColor, type BoardItemData } from '@/api/projects'
import { useProjectPresence } from '@/composables/useProjectPresence'
import { useToast } from '@/composables/useToast'
import { useConfirm } from '@/composables/useConfirm'
import { useProjectsStore } from '@/stores/projects'
import { useAuthStore } from '@/stores/auth'
import OnlineAvatars from '@/components/presence/OnlineAvatars.vue'

/**
 * Mural do projeto: quadro infinito com post-its e caneta, de todo o grupo.
 * Mudanças vão ao vivo entre os navegadores (aviso direto) e ficam salvas no
 * servidor. Arrastar o fundo move o quadro; a rodinha aproxima.
 */
type Tool = 'move' | 'note' | 'pen' | 'eraser'
const TOOLS: { k: Tool; l: string; key: string; icon: string }[] = [
  { k: 'move', l: 'Mover', key: 'V', icon: '<path d="M5 3l14 8-6 2-2 6z"/>' },
  { k: 'note', l: 'Post-it', key: 'N', icon: '<path d="M5 4h14v10l-6 6H5z"/><path d="M13 20v-6h6"/>' },
  { k: 'pen', l: 'Caneta', key: 'P', icon: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>' },
  { k: 'eraser', l: 'Borracha', key: 'E', icon: '<path d="M8 20h12"/><path d="M5 15l9-9 5 5-8 8H8z"/>' },
]
const COLOR_KEYS: BoardColor[] = ['yellow', 'pink', 'blue', 'green', 'purple', 'white', 'red', 'black']
const COLOR_NAME: Record<BoardColor, string> = { yellow: 'amarelo', pink: 'rosa', blue: 'azul', green: 'verde', purple: 'roxo', white: 'branco', red: 'vermelho', black: 'preto' }
const PAPER: Record<BoardColor, string> = { yellow: '#fde68a', pink: '#fbcfe8', blue: '#bfdbfe', green: '#bbf7d0', purple: '#ddd6fe', white: '#f8fafc', red: '#fecaca', black: '#374151' }
const INK: Record<BoardColor, string> = { yellow: '#facc15', pink: '#f472b6', blue: '#60a5fa', green: '#4ade80', purple: '#a78bfa', white: '#f8fafc', red: '#f87171', black: '#111827' }

const route = useRoute()
const toast = useToast()
const projectId = Number(route.params.id)
const presence = useProjectPresence(projectId)
const { currentProject } = storeToRefs(useProjectsStore())
const meId = useAuthStore().user?.id
const isLeader = computed(() => {
  const p = currentProject.value
  return !!p && (p.is_owner || p.members.some(m => m.id === meId && m.role === 'leader'))
})

const items = ref<BoardItemData[]>([])
const loaded = ref(false)
const tool = ref<Tool>('move')
const color = ref<BoardColor>('yellow')
const view = reactive({ x: 0, y: 0, z: 1 })
const stage = ref<HTMLElement | null>(null)

const notes = computed(() => items.value.filter(i => i.type === 'note').sort((a, b) => a.z - b.z))
const strokes = computed(() => items.value.filter(i => i.type === 'stroke'))
const gridStyle = computed(() => {
  const s = 28 * view.z
  return { backgroundSize: `${s}px ${s}px`, backgroundPosition: `${view.x}px ${view.y}px` }
})

/* ── coordenadas ────────────────────────────────────────────────── */
function toWorld(e: { clientX: number; clientY: number }) {
  const r = stage.value!.getBoundingClientRect()
  return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z }
}
function zoomAt(f: number, cx: number, cy: number) {
  const z = Math.max(0.25, Math.min(2.5, view.z * f))
  view.x = cx - (cx - view.x) * (z / view.z); view.y = cy - (cy - view.y) * (z / view.z); view.z = z
}
function zoomBy(f: number) { const r = stage.value!.getBoundingClientRect(); zoomAt(f, r.width / 2, r.height / 2) }
function onWheel(e: WheelEvent) {
  const r = stage.value!.getBoundingClientRect()
  zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top)
}
/** Enquadra tudo o que tem no mural. */
function fit() {
  const r = stage.value?.getBoundingClientRect()
  if (!r) return
  if (!items.value.length) { view.x = r.width / 2; view.y = r.height / 2; view.z = 1; return }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const i of items.value) {
    if (i.type === 'note') { x0 = Math.min(x0, i.data.x); y0 = Math.min(y0, i.data.y); x1 = Math.max(x1, i.data.x + i.data.w); y1 = Math.max(y1, i.data.y + i.data.h) }
    else for (let k = 0; k < i.data.points.length; k += 2) { x0 = Math.min(x0, i.data.points[k]); x1 = Math.max(x1, i.data.points[k]); y0 = Math.min(y0, i.data.points[k + 1]); y1 = Math.max(y1, i.data.points[k + 1]) }
  }
  const pad = 80, z = Math.max(0.25, Math.min(1.2, Math.min(r.width / (x1 - x0 + pad * 2), r.height / (y1 - y0 + pad * 2))))
  view.z = z; view.x = r.width / 2 - ((x0 + x1) / 2) * z; view.y = r.height / 2 - ((y0 + y1) / 2) * z
}

/* ── desenho ────────────────────────────────────────────────────── */
function pathOf(p: number[]) {
  if (p.length < 4) return ''
  let d = `M${p[0]} ${p[1]}`
  // Curvas suaves passando pelo meio de cada par de pontos
  for (let i = 2; i < p.length - 2; i += 2) d += ` Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`
  return d + ` L${p[p.length - 2]} ${p[p.length - 1]}`
}
function noteStyle(n: BoardItemData) {
  const d = drag.value?.id === n.id ? drag.value : null
  const tilt = d ? `rotateX(${(-d.vy * 0.6).toFixed(1)}deg) rotateY(${(d.vx * 0.6).toFixed(1)}deg) rotate(${(d.vx * 0.25).toFixed(1)}deg)` : `rotate(${((n.id * 37) % 7) - 3}deg)`
  return { left: `${n.data.x}px`, top: `${n.data.y}px`, width: `${n.data.w}px`, height: `${n.data.h}px`, zIndex: d ? 9999 : n.z, transform: tilt }
}

/* ── ao vivo ────────────────────────────────────────────────────── */
const remoteCursors = reactive<Record<number, { id: number; name: string; color: string; x: number; y: number; at: number }>>({})
const cursorList = computed(() => Object.values(remoteCursors).filter(c => Date.now() - c.at < 8000))
const liveInk = reactive<Record<string, { points: number[]; color: BoardColor; width: number }>>({})
let lastCursor = 0
function sendCursor(e: PointerEvent) {
  const now = Date.now()
  if (now - lastCursor < 80) return
  lastCursor = now
  const w = toWorld(e)
  presence.whisper('bcursor', { x: Math.round(w.x), y: Math.round(w.y) })
}
const upsert = (it: BoardItemData) => {
  const i = items.value.findIndex(x => x.id === it.id)
  if (i >= 0) items.value[i] = it
  else items.value.push(it)
}
const removeLocal = (id: number) => { items.value = items.value.filter(x => x.id !== id) }

presence.listen<{ x: number; y: number }>('bcursor', p => { remoteCursors[p.by] = { id: p.by, name: p.byName, color: p.color, x: p.x, y: p.y, at: Date.now() } })
presence.listen<{ op: string; item?: BoardItemData; id?: number; x?: number; y?: number; key?: string; points?: number[]; c?: BoardColor; w?: number }>('board', p => {
  if (p.op === 'upsert' && p.item) { upsert(p.item); if (p.key) delete liveInk[p.key] }
  else if (p.op === 'delete' && p.id) removeLocal(p.id)
  else if (p.op === 'clear') items.value = []
  else if (p.op === 'move' && p.id) { const n = items.value.find(x => x.id === p.id); if (n) { n.data.x = p.x!; n.data.y = p.y! } }
  else if (p.op === 'ink' && p.key && p.points) liveInk[p.key] = { points: p.points, color: p.c ?? 'white', width: p.w ?? 3 }
})

/* ── interação no fundo do quadro ──────────────────────────────── */
let pan: { x: number; y: number } | null = null
// Ponteiro que começou o gesto atual (traço, arrasto ou mover o quadro): os outros são ignorados
let activePointer: number | null = null
const drawing = ref<{ points: number[]; color: BoardColor; width: number; key: string } | null>(null)
let lastInk = 0
let erasing = false

async function onStageDown(e: PointerEvent) {
  if (editing.value) commitEditing()
  if (e.button !== 0 && e.button !== 1) return
  activePointer = e.pointerId
  try { stage.value?.setPointerCapture(e.pointerId) } catch { /* ponteiro já solto */ }
  if (tool.value === 'pen' && e.button === 0) {
    const w = toWorld(e)
    drawing.value = { points: [w.x, w.y], color: color.value, width: 3.5 / Math.min(1.5, Math.max(0.6, view.z)), key: `${meId}-${Date.now()}` }
  } else if (tool.value === 'note' && e.button === 0) {
    const w = toWorld(e)
    await createNote(w.x - 90, w.y - 70)
  } else if (tool.value === 'eraser' && e.button === 0) {
    erasing = true
  } else {
    pan = { x: e.clientX - view.x, y: e.clientY - view.y }
  }
}
function onStageMove(e: PointerEvent) {
  if (activePointer !== null && e.pointerId !== activePointer) return
  sendCursor(e)
  if (drag.value) return moveNote(e)
  if (pan) { view.x = e.clientX - pan.x; view.y = e.clientY - pan.y; return }
  if (drawing.value) {
    const w = toWorld(e), p = drawing.value.points
    const dx = w.x - p[p.length - 2], dy = w.y - p[p.length - 1]
    if (dx * dx + dy * dy > 4 / view.z) { p.push(Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10) }
    // Os colegas veem o traço nascendo
    const now = Date.now()
    if (now - lastInk > 90 && p.length < 3000) { lastInk = now; presence.whisper('board', { op: 'ink', key: drawing.value.key, points: p, c: drawing.value.color, w: drawing.value.width }) }
  }
}
async function onStageUp(e?: PointerEvent) {
  if (e && activePointer !== null && e.pointerId !== activePointer) return
  activePointer = null
  pan = null; erasing = false
  if (drag.value) return endDrag()
  const d = drawing.value
  drawing.value = null
  if (d && d.points.length >= 4) {
    try {
      const { data } = await boardApi.create(projectId, 'stroke', { points: d.points.slice(0, 4000), color: d.color, width: d.width })
      upsert(data)
      presence.whisper('board', { op: 'upsert', item: data, key: d.key })
    } catch { toast.error('Não foi possível salvar o traço.') }
  }
}
function onLeave() { pan = null }
function onStageDblClick(e: MouseEvent) {
  // Dois cliques no fundo também criam um post-it (qualquer ferramenta menos a caneta)
  if (tool.value === 'pen' || (e.target as HTMLElement).closest('.bd-note')) return
  const w = toWorld(e); void createNote(w.x - 90, w.y - 70)
}

/* ── post-its ───────────────────────────────────────────────────── */
async function createNote(x: number, y: number) {
  const c = tool.value === 'pen' ? 'yellow' : color.value
  try {
    const { data } = await boardApi.create(projectId, 'note', { x: Math.round(x), y: Math.round(y), w: 180, h: 150, color: c, text: '' })
    upsert(data)
    presence.whisper('board', { op: 'upsert', item: data })
    tool.value = 'move'
    startEdit(data)
  } catch (e: any) { toast.error(e?.response?.data?.message ?? 'Não foi possível criar o post-it.') }
}

const drag = ref<{ id: number; ox: number; oy: number; vx: number; vy: number; lx: number; ly: number; moved: boolean } | null>(null)
let lastMove = 0
function onNoteDown(e: PointerEvent, n: BoardItemData) {
  if (tool.value === 'eraser') { void remove(n.id); return }
  if (editing.value === n.id || e.button !== 0) return
  activePointer = e.pointerId
  try { stage.value?.setPointerCapture(e.pointerId) } catch { /* ponteiro já solto */ }
  const w = toWorld(e)
  drag.value = { id: n.id, ox: w.x - n.data.x, oy: w.y - n.data.y, vx: 0, vy: 0, lx: e.clientX, ly: e.clientY, moved: false }
}
function moveNote(e: PointerEvent) {
  const d = drag.value!, n = items.value.find(x => x.id === d.id)
  if (!n) return
  const w = toWorld(e)
  n.data.x = Math.round(w.x - d.ox); n.data.y = Math.round(w.y - d.oy)
  // Inclinação 3D pela velocidade do arrasto (papel balançando)
  d.vx = d.vx * 0.6 + Math.max(-30, Math.min(30, e.clientX - d.lx)) * 0.4
  d.vy = d.vy * 0.6 + Math.max(-30, Math.min(30, e.clientY - d.ly)) * 0.4
  d.lx = e.clientX; d.ly = e.clientY; d.moved = true
  const now = Date.now()
  if (now - lastMove > 50) { lastMove = now; presence.whisper('board', { op: 'move', id: n.id, x: n.data.x, y: n.data.y }) }
}
async function endDrag() {
  const d = drag.value!
  drag.value = null
  const n = items.value.find(x => x.id === d.id)
  if (!n || !d.moved) return
  try {
    const { data } = await boardApi.update(projectId, n.id, { x: n.data.x, y: n.data.y }, true)
    upsert(data)
    presence.whisper('board', { op: 'upsert', item: data })
  } catch { toast.error('Não foi possível salvar a posição.') }
}

const editing = ref<number | null>(null)
const draft = ref('')
const editor = ref<HTMLTextAreaElement[] | null>(null)
/** Salva o post-it que está sendo editado (sem depender do foco sair da caixa de texto). */
function commitEditing() {
  const n = items.value.find(x => x.id === editing.value)
  if (n) void finishEdit(n)
}
async function startEdit(n: BoardItemData) {
  if (editing.value && editing.value !== n.id) commitEditing()
  editing.value = n.id; draft.value = n.data.text ?? ''
  await nextTick(); editor.value?.[0]?.focus()
}
async function finishEdit(n: BoardItemData) {
  if (editing.value !== n.id) return
  editing.value = null
  const text = draft.value.trim()
  if (text === (n.data.text ?? '')) return
  n.data.text = text
  try {
    const { data } = await boardApi.update(projectId, n.id, { text })
    upsert(data)
    presence.whisper('board', { op: 'upsert', item: data })
  } catch { toast.error('Não foi possível salvar o texto.') }
}

/* ── apagar ─────────────────────────────────────────────────────── */
async function remove(id: number) {
  const backup = items.value.find(x => x.id === id)
  removeLocal(id)
  try {
    await boardApi.remove(projectId, id)
    presence.whisper('board', { op: 'delete', id })
  } catch { if (backup) upsert(backup); toast.error('Não foi possível apagar.') }
}
function eraseHover(id: number) { if (erasing && tool.value === 'eraser') void remove(id) }
function eraseDown(e: PointerEvent, id: number) { if (tool.value === 'eraser') { e.stopPropagation(); erasing = true; try { stage.value?.setPointerCapture(e.pointerId) } catch { /* ponteiro já solto */ } void remove(id) } }
async function clearAll() {
  const { confirm } = useConfirm()
  if (!(await confirm({ title: 'Limpar o mural?', message: 'Todos os post-its e desenhos do grupo serão apagados.', confirmText: 'Limpar', variant: 'danger' }))) return
  try { await boardApi.clear(projectId); items.value = []; presence.whisper('board', { op: 'clear' }) } catch { toast.error('Não foi possível limpar o mural.') }
}

/* ── atalhos ────────────────────────────────────────────────────── */
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.closest('input, textarea, [contenteditable]')) return
  const k = e.key.toLowerCase()
  if (k === 'v') tool.value = 'move'
  else if (k === 'n') tool.value = 'note'
  else if (k === 'p') tool.value = 'pen'
  else if (k === 'e') tool.value = 'eraser'
}

let tick = 0
onMounted(async () => {
  addEventListener('keydown', onKey)
  tick = window.setInterval(() => { for (const id in remoteCursors) if (Date.now() - remoteCursors[id].at > 8000) delete remoteCursors[id] }, 3000)
  try { items.value = (await boardApi.list(projectId)).data } catch { toast.error('Não foi possível carregar o mural.') } finally { loaded.value = true }
  await nextTick(); fit()
})
onBeforeUnmount(() => { commitEditing(); removeEventListener('keydown', onKey); clearInterval(tick) })
</script>

<style scoped>
.bd-wrap { position: relative; height: calc(100vh - 7.5rem); min-height: 28rem; }
.bd-stage {
  position: absolute; inset: 0; overflow: hidden; border-radius: 1.25rem; border: 1px solid rgb(var(--d-700) / 0.8); touch-action: none;
  background-color: rgb(var(--d-900)); background-image: radial-gradient(circle, rgb(var(--d-600) / 0.55) 1.1px, transparent 1.3px);
  cursor: grab;
}
.bd-stage:active { cursor: grabbing; }
.bd-stage.tool-pen { cursor: crosshair; }
.bd-stage.tool-note { cursor: copy; }
.bd-stage.tool-eraser { cursor: cell; }
.bd-world { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform; }
.bd-ink { position: absolute; left: 0; top: 0; overflow: visible; }
.bd-path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.tool-eraser .bd-path { cursor: cell; pointer-events: stroke; stroke-opacity: 0.9; }
.tool-eraser .bd-path:hover { stroke-opacity: 0.35; }
.bd-path.live { opacity: 0.7; }
.bd-note {
  position: absolute; display: flex; flex-direction: column; padding: 0.8rem 0.85rem 1.4rem; border-radius: 0.25rem 0.25rem 1rem 0.25rem;
  color: #1f2937; box-shadow: 0 2px 0 rgb(0 0 0 / 0.08), 0 14px 28px -14px rgb(0 0 0 / 0.55); cursor: grab;
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s; transform-style: preserve-3d; user-select: none;
}
.bd-note.dragging { cursor: grabbing; transition: box-shadow 0.2s; box-shadow: 0 30px 50px -18px rgb(0 0 0 / 0.65); scale: 1.05; }
.bd-note.c-yellow { background: linear-gradient(160deg, #fef3c7, #fde68a); }
.bd-note.c-pink { background: linear-gradient(160deg, #fce7f3, #fbcfe8); }
.bd-note.c-blue { background: linear-gradient(160deg, #dbeafe, #bfdbfe); }
.bd-note.c-green { background: linear-gradient(160deg, #dcfce7, #bbf7d0); }
.bd-note.c-purple { background: linear-gradient(160deg, #ede9fe, #ddd6fe); }
.bd-note.c-white { background: linear-gradient(160deg, #ffffff, #f1f5f9); }
.bd-note.c-red { background: linear-gradient(160deg, #fee2e2, #fecaca); }
.bd-note.c-black { background: linear-gradient(160deg, #4b5563, #374151); color: #f9fafb; }
.bd-text { flex: 1; overflow: hidden; white-space: pre-wrap; word-break: break-word; font-size: 15px; font-weight: 600; line-height: 1.3; }
.bd-text:empty::before { content: ''; }
.bd-note:not(.editing) .bd-text:first-letter { text-transform: none; }
.bd-edit { flex: 1; resize: none; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: 15px; font-weight: 600; line-height: 1.3; }
.bd-author { position: absolute; left: 0.85rem; bottom: 0.4rem; font-size: 10.5px; font-weight: 700; opacity: 0.55; }
.bd-del { position: absolute; top: 0.25rem; right: 0.35rem; width: 1.3rem; height: 1.3rem; border-radius: 999px; font-size: 11px; line-height: 1; color: inherit; opacity: 0; transition: opacity 0.15s; }
.bd-note:hover .bd-del { opacity: 0.6; }
.bd-del:hover { opacity: 1 !important; background: rgb(0 0 0 / 0.1); }
.bd-cursor { position: absolute; left: 0; top: 0; z-index: 10000; pointer-events: none; transform-origin: 0 0; transition: transform 0.12s linear; }
.bd-cursor svg { width: 20px; height: 20px; fill: var(--c); stroke: #fff; stroke-width: 1.4; filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.35)); }
.bd-cursor span { position: absolute; left: 16px; top: 16px; padding: 1px 7px; border-radius: 7px 7px 7px 2px; font-size: 11px; font-weight: 700; color: #fff; background: var(--c); white-space: nowrap; }
.bd-bar {
  position: absolute; left: 50%; top: 0.75rem; z-index: 5; translate: -50% 0; display: flex; align-items: center; gap: 0.25rem; max-width: calc(100% - 1.5rem);
  overflow-x: auto; scrollbar-width: none; padding: 0.35rem; border-radius: 1rem; background: rgb(var(--d-900) / 0.85); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(12px);
  box-shadow: 0 16px 40px -20px rgb(0 0 0 / 0.7);
}
.bd-bar::-webkit-scrollbar { display: none; }
.bd-tool { display: inline-flex; align-items: center; gap: 0.35rem; flex: 0 0 auto; height: 2.1rem; padding: 0 0.65rem; border-radius: 0.65rem; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-300)); }
.bd-tool.icon { width: 2.1rem; padding: 0; justify-content: center; }
.bd-tool:hover { color: rgb(var(--ink-strong)); background: rgb(var(--d-700) / 0.6); }
.bd-tool.on { color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #c13cff); }
.bd-tool.danger:hover { color: #f87171; }
.bd-tool svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.bd-color { flex: 0 0 auto; width: 1.3rem; height: 1.3rem; border-radius: 999px; border: 2px solid rgb(var(--d-900)); box-shadow: 0 0 0 1px rgb(var(--d-600)); transition: transform 0.15s; }
.bd-color.on { transform: scale(1.2); box-shadow: 0 0 0 2px rgb(var(--accent-400)); }
.bd-sep { flex: 0 0 1px; height: 1.4rem; margin: 0 0.2rem; background: rgb(var(--d-700)); }
.bd-zoom { min-width: 2.8rem; text-align: center; font-size: 12px; font-variant-numeric: tabular-nums; color: rgb(var(--d-400)); }
.bd-empty { position: absolute; left: 50%; top: 50%; translate: -50% -50%; max-width: 26rem; text-align: center; font-size: 14px; color: rgb(var(--d-400)); pointer-events: none; }
.bd-empty strong { color: rgb(var(--ink-strong)); }
.bd-empty span { display: block; margin-top: 0.3rem; font-size: 12px; color: rgb(var(--d-500)); }
.bd-online { position: absolute; right: 0.9rem; bottom: 0.9rem; z-index: 5; }
:global(html[data-theme="light"] .bd-stage) { background-color: #fbfaff; }
</style>
