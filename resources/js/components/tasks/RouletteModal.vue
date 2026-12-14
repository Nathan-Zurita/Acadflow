<template>
  <Teleport to="body">
    <div class="rl-overlay" @click.self="close">
      <div class="rl-card" :class="{ biz: business }" role="dialog" aria-modal="true" :aria-label="business ? 'Sorteio de responsável' : 'Roleta da tarefa'">
        <button type="button" class="rl-x" aria-label="Fechar" @click="close">
          <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>

        <!-- Visual Business: sorteio em lista (mesma conta da roda, mesmo resultado para quem assiste) -->
        <div v-if="business" class="rl-draw">
          <p class="rl-draw-k">Participantes</p>
          <ul class="rl-draw-list">
            <li
              v-for="(s, i) in slices" :key="s.id" class="rl-draw-item"
              :class="{ on: drawIdx === i && phase === 'spinning', won: phase === 'landed' && winner?.id === s.id }"
            >
              <UserAvatar :user="memberOf(s.id) ?? { name: s.name }" class="rl-draw-av" />
              <span class="rl-draw-name">{{ memberOf(s.id)?.name ?? s.name }}</span>
              <span v-if="phase === 'landed' && winner?.id === s.id" class="rl-draw-tag">Sorteado</span>
            </li>
          </ul>
          <p v-if="slices.length < 2" class="rl-draw-empty">Escolha pelo menos 2 pessoas para sortear.</p>
        </div>

        <!-- A roda -->
        <div v-else ref="wheelEl" class="rl-wheel" :class="{ 'rl-grab': !watch && phase === 'idle' }">
          <p v-if="failed" class="rl-fail">Seu navegador não conseguiu desenhar a roleta.</p>
        </div>

        <!-- Painel -->
        <div class="rl-side">
          <p class="text-xs font-semibold uppercase tracking-[0.18em] text-accent-400">{{ business ? 'Sorteio de responsável' : 'Roleta da tarefa' }}</p>

          <template v-if="watch">
            <h2 class="rl-title">{{ watch.byName.split(' ')[0] }} {{ business ? 'está sorteando o responsável' : 'está girando a roleta' }}</h2>
            <p class="rl-task">{{ watch.taskTitle }}</p>
          </template>
          <template v-else>
            <h2 class="rl-title">{{ business ? 'Quem fica com esta tarefa?' : 'Quem pega essa?' }}</h2>
            <p class="label mt-4">
              Tarefa
              <span v-if="projectName" class="rl-proj">do projeto {{ projectName }}</span>
            </p>
            <!-- Lista por grupo: primeiro as que ainda não têm ninguém, depois por coluna do Kanban -->
            <div ref="listEl" class="rl-list" role="listbox" aria-label="Tarefa para sortear">
              <template v-for="g in groups" :key="g.key">
                <p class="rl-group">{{ g.label }} <span>{{ g.tasks.length }}</span></p>
                <button
                  v-for="t in g.tasks" :key="t.id" type="button" role="option" class="rl-item"
                  :class="{ on: taskId === t.id }" :aria-selected="taskId === t.id" :data-task="t.id"
                  :disabled="phase !== 'idle'" @click="taskId = t.id"
                >
                  <span class="rl-item-title">{{ t.title }}</span>
                  <span class="rl-item-who">{{ whoOf(t) }}</span>
                </button>
              </template>
              <p v-if="!openTasks.length" class="px-3 py-4 text-sm text-dark-400">Nenhuma tarefa em aberto neste projeto.</p>
            </div>

            <p class="label mt-4">{{ business ? 'Quem participa do sorteio' : 'Quem entra na roda' }}</p>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="(m, i) in members" :key="m.id" type="button" class="rl-chip"
                :class="{ on: included.includes(m.id) }" :style="{ '--c': colorOf(i) }"
                :disabled="phase !== 'idle'" :aria-pressed="included.includes(m.id)" @click="toggle(m.id)"
              >
                <span class="rl-dot" />{{ m.name.split(' ')[0] }}
              </button>
            </div>
            <p v-if="included.length < 2" class="mt-2 text-xs text-amber-400">Escolha pelo menos 2 pessoas.</p>
          </template>

          <!-- Resultado -->
          <Transition name="rl-pop">
            <div v-if="winner" class="rl-result" role="status">
              <UserAvatar :user="winner" class="h-12 w-12 rounded-full text-base font-bold" />
              <div class="min-w-0">
                <p v-if="business" class="rl-win">{{ winner.id === meId ? 'Você ficou com a tarefa' : `${winner.name.split(' ')[0]} ficou com a tarefa` }}</p>
                <p v-else class="rl-win">{{ winner.id === meId ? 'Você pega essa!' : `${winner.name.split(' ')[0]} pega essa!` }}</p>
                <p class="text-xs text-dark-400">
                  {{ watch ? 'A tarefa vai para o nome sorteado.' : assigned ? 'A tarefa já está com essa pessoa.' : 'Atribuindo a tarefa…' }}
                </p>
              </div>
            </div>
          </Transition>

          <div class="mt-auto flex flex-wrap gap-2 pt-5">
            <template v-if="!watch">
              <button v-if="phase !== 'landed'" type="button" class="btn-primary flex-1 justify-center rl-go" :disabled="phase === 'spinning' || included.length < 2 || !taskId" @click="spinNow">
                <template v-if="business">{{ phase === 'spinning' ? 'Sorteando…' : 'Sortear' }}</template>
                <template v-else>{{ phase === 'spinning' ? 'Girando…' : 'Girar' }}</template>
              </button>
              <template v-else>
                <button type="button" class="btn-secondary flex-1 justify-center" :disabled="!assigned" @click="undo">Desfazer</button>
                <button type="button" class="btn-primary flex-1 justify-center" @click="again">{{ business ? 'Sortear de novo' : 'Girar de novo' }}</button>
              </template>
            </template>
            <button v-else type="button" class="btn-secondary flex-1 justify-center" @click="close">Fechar</button>
          </div>
          <p v-if="!watch && phase === 'idle' && !business" class="mt-2 text-center text-xs text-dark-500">ou agarre a roda e gire com o mouse</p>
          <p v-if="!watch && phase === 'idle' && others" class="mt-1 text-center text-xs text-emerald-400">{{ others }} vai assistir ao vivo</p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch as watchRef } from 'vue'
import type { Task } from '@/types'
import type { RouletteWhisper } from '@/composables/useProjectPresence'
import { Roulette, type RouletteSlice } from '@/components/orb/roulette'
import { START_THETA, landingIndex, randomForce, spinDist } from '@/components/orb/rouletteMath'
import { confetti } from '@/components/orb/confetti'
import UserAvatar from '@/components/ui/UserAvatar.vue'
import { useTasksStore } from '@/stores/tasks'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'
import { useBusinessUi } from '@/composables/useBusinessUi'

/**
 * Roleta 3D para decidir quem pega uma tarefa. O líder gira (botão ou
 * arrastando a roda) e a tarefa vai para o sorteado, com "Desfazer". Quem
 * está online no projeto vê o mesmo giro ao vivo (modo `watch`).
 * No visual Business vira um sorteio em lista, sem 3D nem som, com a mesma
 * conta (rouletteMath): quem assiste chega ao mesmo nome.
 */
interface Member { id: number; name: string; avatar: string | null }
const props = defineProps<{
  projectId: number
  members: Member[]
  tasks: Task[]
  initialTaskId?: number | null
  /** Assistindo o giro de outra pessoa */
  watch?: RouletteWhisper | null
  /** Quantos colegas estão online (para avisar que vão assistir) */
  onlineCount?: number
  broadcast?: (p: Omit<RouletteWhisper, 'by' | 'byName'>) => void
  /** Colunas do Kanban (para agrupar a lista de tarefas) e o nome do projeto */
  columns?: { status: string; label: string }[]
  projectName?: string
}>()
const emit = defineEmits<{ close: [] }>()

const store = useTasksStore()
const toast = useToast()
const meId = useAuthStore().user?.id ?? 0
const business = useBusinessUi()
const memberOf = (id: number) => props.members.find(m => m.id === id) ?? null
const COLORS = ['#7b4dff', '#ff5fa2', '#0ea5e9', '#f59e0b', '#16a34a', '#ec4899', '#14b8a6', '#a855f7', '#ef4444', '#6366f1']
const colorOf = (i: number) => COLORS[i % COLORS.length]

const openTasks = computed(() => props.tasks.filter(t => t.status !== 'done'))
const hasPeople = (t: Task) => !!(t.assignees?.length || t.assignee)
const whoOf = (t: Task) => {
  const names = t.assignees?.length ? t.assignees.map(a => a.name) : t.assignee ? [t.assignee.name] : []
  return names.length ? `com ${names.map(n => n.split(' ')[0]).join(', ')}` : 'ninguém ainda'
}
// Primeiro as tarefas sem ninguém (as que mais fazem sentido sortear), depois por coluna
const groups = computed(() => {
  const out = [{ key: 'free', label: 'Ainda sem responsável', tasks: openTasks.value.filter(t => !hasPeople(t)) }]
  const cols = (props.columns ?? []).filter(c => c.status !== 'done')
  for (const c of cols) out.push({ key: c.status, label: c.label, tasks: openTasks.value.filter(t => hasPeople(t) && t.status === c.status) })
  const known = new Set(cols.map(c => c.status))
  out.push({ key: 'other', label: 'Outras', tasks: openTasks.value.filter(t => hasPeople(t) && !known.has(t.status)) })
  return out.filter(g => g.tasks.length)
})
const listEl = ref<HTMLElement | null>(null)
const taskId = ref<number | null>(
  props.initialTaskId ?? openTasks.value.find(t => !t.assignees?.length && !t.assignee)?.id ?? openTasks.value[0]?.id ?? null,
)
const included = ref<number[]>(props.watch ? [...props.watch.ids] : props.members.map(m => m.id))
const phase = ref<'idle' | 'spinning' | 'landed'>('idle')
const winner = ref<Member | null>(null)
const assigned = ref(false)
let previous: number[] = []
const others = computed(() => {
  const n = props.onlineCount ?? 0
  return n === 1 ? '1 colega' : n > 1 ? `${n} colegas` : ''
})

const wheelEl = ref<HTMLElement | null>(null)
const wheel = shallowRef<Roulette | null>(null)
const failed = ref(false)

// A ordem das fatias importa: quem assiste monta a roda na ordem que veio de quem girou
const slices = computed<RouletteSlice[]>(() => {
  const order = props.watch ? props.watch.ids : props.members.map(m => m.id).filter(id => included.value.includes(id))
  return order.map(id => {
    const i = props.members.findIndex(m => m.id === id)
    return { id, name: props.members[i]?.name ?? 'Colega', color: colorOf(Math.max(0, i)) }
  })
})

function toggle(id: number) {
  included.value = included.value.includes(id) ? included.value.filter(x => x !== id) : [...included.value, id]
}
watchRef(slices, s => wheel.value?.setSlices(s))

/* ── Som do "tique" (Web Audio, bem baixinho) ──────────────────── */
let audio: AudioContext | null = null
function tick(speed: number) {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const o = audio.createOscillator(), g = audio.createGain()
    o.type = 'triangle'
    o.frequency.value = 900 + Math.min(900, speed * 45) + Math.random() * 120
    g.gain.setValueAtTime(0.05, audio.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.05)
    o.connect(g).connect(audio.destination)
    o.start(); o.stop(audio.currentTime + 0.06)
  } catch { /* sem áudio */ }
}
function fanfare() {
  try {
    audio ??= new AudioContext()
    ;[523, 659, 784, 1047].forEach((f, i) => {
      const o = audio!.createOscillator(), g = audio!.createGain(), t = audio!.currentTime + i * 0.09
      o.type = 'sine'; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
      o.connect(g).connect(audio!.destination); o.start(t); o.stop(t + 0.4)
    })
  } catch { /* sem áudio */ }
}

/* ── Giro ───────────────────────────────────────────────────────── */
function spinNow() {
  if (phase.value !== 'idle' || included.value.length < 2) return
  if (business.value) { draw(drawTheta, randomForce(), true); return }
  wheel.value?.spinRandom()
}

/* ── Sorteio em lista (visual Business) ─────────────────────────── */
// Mesmo "ângulo" da roda: o próximo sorteio começa de onde o último parou
let drawTheta = START_THETA
let drawTimer = 0
const drawIdx = ref(-1)
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
/** Destaca os nomes em sequência, desacelerando, até parar no sorteado (~1 s). */
function draw(th0: number, w0: number, mine: boolean) {
  const n = slices.value.length
  if (n < 1) return
  const target = landingIndex(th0, w0, n)
  drawTheta = th0 + spinDist(w0)
  if (mine) onUserSpin(th0, w0)
  else { phase.value = 'spinning'; winner.value = null }
  clearTimeout(drawTimer)
  if (reduceMotion) { drawIdx.value = target; void onLand(target); return }
  const start = Math.max(0, drawIdx.value)
  const steps = n + ((target - start + n) % n)
  let k = 0
  const step = () => {
    drawIdx.value = (start + k) % n
    if (k >= steps) { void onLand(target); return }
    k++
    drawTimer = window.setTimeout(step, 45 + 190 * (k / steps) ** 2)
  }
  step()
}
function onUserSpin(th0: number, w0: number) {
  phase.value = 'spinning'
  winner.value = null
  const t = props.tasks.find(x => x.id === taskId.value)
  if (t) props.broadcast?.({ taskId: t.id, taskTitle: t.title, ids: slices.value.map(s => s.id), th0, w0 })
}
async function onLand(index: number) {
  const s = slices.value[index]
  winner.value = props.members.find(m => m.id === s?.id) ?? null
  phase.value = 'landed'
  if (!business.value) fanfare()
  const r = wheelEl.value?.getBoundingClientRect()
  if (r) [0.3, 0.5, 0.7].forEach((x, i) => setTimeout(() => confetti(r.left + r.width * x, r.top + r.height * 0.35, 70), i * 160))
  if (props.watch || !winner.value || !taskId.value) return

  const t = props.tasks.find(x => x.id === taskId.value)
  previous = t?.assignees?.length ? t.assignees.map(a => a.id) : t?.assignee ? [t.assignee.id] : []
  try {
    await store.updateTask(props.projectId, taskId.value, { assignee_ids: [winner.value.id] })
    assigned.value = true
  } catch {
    toast.error('Não foi possível atribuir a tarefa agora.')
  }
}
async function undo() {
  if (!taskId.value) return
  try {
    await store.updateTask(props.projectId, taskId.value, { assignee_ids: previous })
    toast.info('Pronto, a tarefa voltou como estava.')
    again()
  } catch {
    toast.error('Não foi possível desfazer agora.')
  }
}
function again() {
  phase.value = 'idle'; winner.value = null; assigned.value = false
  wheel.value?.setSlices(slices.value)
}
function close() {
  if (phase.value === 'spinning' && !props.watch) return
  emit('close')
}
function onKey(e: KeyboardEvent) { if (e.key === 'Escape') close() }

onMounted(() => {
  addEventListener('keydown', onKey)
  // A tarefa já escolhida aparece na lista (sem precisar rolar)
  listEl.value?.querySelector<HTMLElement>(`[data-task="${taskId.value}"]`)?.scrollIntoView({ block: 'nearest' })
  // Visual Business: sem roda 3D; quem assiste vê o mesmo sorteio em lista
  if (business.value) {
    if (props.watch) draw(props.watch.th0, props.watch.w0, false)
    return
  }
  if (!wheelEl.value) return
  try {
    wheel.value = new Roulette(wheelEl.value, slices.value, { interactive: !props.watch, onTick: tick, onLand, onUserSpin })
    if (props.watch) {
      phase.value = 'spinning'
      wheel.value.play(props.watch.th0, props.watch.w0)
    }
  } catch {
    failed.value = true
  }
})
onBeforeUnmount(() => {
  removeEventListener('keydown', onKey)
  clearTimeout(drawTimer)
  wheel.value?.destroy()
  void audio?.close()
})
</script>

<style scoped>
.rl-overlay {
  position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; padding: 1rem;
  background: rgb(8 6 18 / 0.72); backdrop-filter: blur(10px); animation: rl-fade 0.25s ease-out;
}
.rl-card {
  position: relative; display: grid; width: min(60rem, 100%); max-height: calc(100vh - 2rem); overflow: auto;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  border-radius: 1.75rem; border: 1px solid rgb(var(--d-700) / 0.8);
  background: radial-gradient(120% 90% at 20% 0%, rgb(123 77 255 / 0.22), transparent 60%), rgb(var(--d-900) / 0.95);
  box-shadow: 0 40px 100px -30px rgb(0 0 0 / 0.8); animation: rl-rise 0.4s cubic-bezier(0.22, 1, 0.36, 1);
}
.rl-wheel { position: relative; min-height: 26rem; touch-action: none; }
.rl-wheel :deep(.roulette-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.rl-grab { cursor: grab; }
.rl-grab:active { cursor: grabbing; }
.rl-fail { position: absolute; inset: 0; display: grid; place-items: center; padding: 2rem; text-align: center; color: rgb(var(--d-400)); font-size: 14px; }
.rl-side { display: flex; flex-direction: column; padding: 2rem 1.75rem 1.75rem 0.5rem; }
.rl-title { margin-top: 0.4rem; font-family: theme('fontFamily.display'); font-weight: 800; font-size: 1.8rem; line-height: 1.05; color: rgb(var(--ink-strong)); }
.rl-task { margin-top: 0.5rem; font-size: 14px; color: rgb(var(--d-300)); }
.rl-proj { margin-left: 0.3rem; font-weight: 500; text-transform: none; letter-spacing: 0; color: rgb(var(--d-500)); }
.rl-list {
  max-height: 14rem; overflow-y: auto; padding: 0.35rem; border-radius: 0.9rem;
  border: 1px solid rgb(var(--d-700) / 0.9); background: rgb(var(--d-950) / 0.45);
}
.rl-group { position: sticky; top: -0.35rem; z-index: 1; margin: 0.35rem 0 0.2rem; padding: 0.3rem 0.5rem; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: rgb(var(--d-400)); background: rgb(var(--d-900) / 0.95); border-radius: 0.5rem; }
.rl-group:first-child { margin-top: 0; }
.rl-group span { margin-left: 0.25rem; color: rgb(var(--d-600)); }
.rl-item { display: flex; width: 100%; flex-direction: column; gap: 0.1rem; padding: 0.5rem 0.65rem; border-radius: 0.6rem; text-align: left; border: 1px solid transparent; transition: background 0.15s, border-color 0.15s; }
.rl-item:hover:not(:disabled) { background: rgb(var(--d-800) / 0.8); }
.rl-item.on { background: rgb(123 77 255 / 0.18); border-color: rgb(123 77 255 / 0.55); }
.rl-item:disabled:not(.on) { opacity: 0.45; }
.rl-item-title { font-size: 13.5px; font-weight: 600; line-height: 1.3; color: rgb(var(--ink-strong)); }
.rl-item-who { font-size: 11.5px; color: rgb(var(--d-500)); }
.rl-item.on .rl-item-who { color: rgb(var(--accent-300)); }
.rl-chip {
  display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.3rem 0.65rem; border-radius: 999px; font-size: 12.5px; font-weight: 600;
  color: rgb(var(--d-400)); border: 1px solid rgb(var(--d-700)); background: rgb(var(--d-800) / 0.6); transition: all 0.2s;
}
.rl-chip.on { color: rgb(var(--ink-strong)); border-color: color-mix(in srgb, var(--c) 60%, transparent); background: color-mix(in srgb, var(--c) 18%, transparent); }
.rl-chip:disabled { opacity: 0.6; }
.rl-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--c); opacity: 0.35; }
.rl-chip.on .rl-dot { opacity: 1; box-shadow: 0 0 8px var(--c); }
.rl-result {
  margin-top: 1.25rem; display: flex; align-items: center; gap: 0.9rem; padding: 0.9rem 1rem; border-radius: 1.1rem;
  background: linear-gradient(135deg, rgb(123 77 255 / 0.22), rgb(255 95 162 / 0.16)); border: 1px solid rgb(255 255 255 / 0.12);
}
.rl-win { font-family: theme('fontFamily.display'); font-weight: 800; font-size: 1.35rem; color: rgb(var(--ink-strong)); }
.rl-go { font-size: 1rem; padding-top: 0.75rem; padding-bottom: 0.75rem; }
.rl-x { position: absolute; top: 1rem; right: 1rem; z-index: 2; display: grid; place-items: center; width: 2.2rem; height: 2.2rem; border-radius: 999px; color: rgb(var(--d-400)); background: rgb(var(--d-800) / 0.7); }
.rl-x:hover { color: rgb(var(--ink-strong)); }
.rl-x svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
.rl-pop-enter-active { transition: transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.3s; }
.rl-pop-enter-from { transform: scale(0.85) translateY(8px); opacity: 0; }
@keyframes rl-fade { from { opacity: 0; } }
@keyframes rl-rise { from { transform: translateY(16px) scale(0.97); opacity: 0; } }
@media (max-width: 760px) {
  .rl-card { grid-template-columns: 1fr; }
  .rl-wheel { min-height: 20rem; }
  .rl-side { padding: 0 1.25rem 1.25rem; }
}
:global(html[data-theme="light"] .rl-card) { background: radial-gradient(120% 90% at 20% 0%, rgb(123 77 255 / 0.14), transparent 60%), rgb(255 255 255 / 0.96); }
@media (prefers-reduced-motion: reduce) { .rl-overlay, .rl-card { animation: none; } }

/* ── Visual Business: sorteio em lista ─────────────────────────── */
.rl-card.biz { background: rgb(var(--d-900)); border-radius: 1.25rem; animation: none; }
:global(html[data-theme="light"] .rl-card.biz) { background: #fff; }
.rl-card.biz .rl-title { font-size: 1.5rem; }
.rl-card.biz .rl-result { background: rgb(var(--d-800)); border-color: rgb(var(--d-700)); }
.rl-card.biz .rl-win { font-size: 1.1rem; }
.rl-draw { display: flex; flex-direction: column; justify-content: center; min-height: 20rem; padding: 2rem 1.25rem 1.75rem 1.75rem; }
.rl-draw-k { margin-bottom: 0.6rem; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: rgb(var(--d-500)); }
.rl-draw-list { display: grid; gap: 0.4rem; }
.rl-draw-item {
  display: flex; align-items: center; gap: 0.75rem; padding: 0.55rem 0.75rem; border-radius: 0.75rem;
  border: 1px solid rgb(var(--d-700)); background: rgb(var(--d-800) / 0.6); transition: background 0.12s, border-color 0.12s;
}
.rl-draw-item.on { border-color: rgb(var(--accent-500) / 0.7); background: rgb(var(--accent-500) / 0.12); }
.rl-draw-item.won { border-color: #22c55e; background: rgb(34 197 94 / 0.12); }
.rl-draw-av { width: 2rem; height: 2rem; flex: none; border-radius: 999px; font-size: 12px; }
.rl-draw-name { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong)); }
.rl-draw-tag { flex: none; padding: 0.1rem 0.5rem; border-radius: 999px; font-size: 11.5px; font-weight: 700; color: #16a34a; background: rgb(34 197 94 / 0.15); }
.rl-draw-empty { margin-top: 0.75rem; font-size: 13px; color: rgb(var(--d-400)); }
@media (max-width: 760px) {
  .rl-draw { min-height: 0; padding: 3.25rem 1.25rem 0.5rem; }
}
</style>
