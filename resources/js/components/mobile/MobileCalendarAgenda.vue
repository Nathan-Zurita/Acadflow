<template>
  <div class="mca">
    <!-- Título grande + Semana/Mês -->
    <div class="mca-bar">
      <div class="min-w-0">
        <p class="mca-sub">{{ titleYear }}</p>
        <h1 class="font-display mca-title">{{ titleMonth }}</h1>
      </div>
      <div class="mca-seg" role="group" aria-label="Como ver">
        <button type="button" :class="{ on: mode === 'week' }" :aria-pressed="mode === 'week'" @click="setMode('week')">Semana</button>
        <button type="button" :class="{ on: mode === 'month' }" :aria-pressed="mode === 'month'" @click="setMode('month')">Mês</button>
      </div>
    </div>

    <!-- ── Semana ─────────────────────────────────────────── -->
    <template v-if="mode === 'week'">
      <div class="mca-nav">
        <button type="button" class="mca-arrow" aria-label="Semana anterior" @click="shiftWeek(-1)">
          <svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <span class="mca-range">{{ weekLabel }}</span>
        <button v-if="selected !== todayKey" type="button" class="mca-today" @click="goToday">Hoje</button>
        <button type="button" class="mca-arrow" aria-label="Próxima semana" @click="shiftWeek(1)">
          <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>

      <div class="mca-week-wrap" @touchstart.passive="onTouchStart" @touchend="onTouchEnd($event, shiftWeek)">
        <Transition :name="slideName" mode="out-in">
          <div :key="weekStartKey" class="mca-week">
            <button
              v-for="d in weekDays" :key="d.key" type="button" class="mca-wd"
              :class="{ on: d.key === selected, today: d.key === todayKey }"
              :aria-pressed="d.key === selected" :aria-label="d.aria"
              @click="selected = d.key"
            >
              <span class="mca-wd-name">{{ d.name }}</span>
              <b class="font-display">{{ d.num }}</b>
              <span class="mca-dots" aria-hidden="true">
                <i v-for="(c, n) in d.dots" :key="n" :class="c" />
              </span>
            </button>
          </div>
        </Transition>
      </div>

      <!-- Agenda do dia escolhido -->
      <p class="mca-h">
        <span>{{ dayHeading }}</span>
        <em v-if="dayItems.length">{{ dayItems.length }} {{ dayItems.length === 1 ? 'item' : 'itens' }}</em>
      </p>

      <div v-if="loading && !dayItems.length" class="space-y-2">
        <div v-for="i in 3" :key="i" class="mca-skel" />
      </div>

      <div v-else-if="dayItems.length" class="mca-list">
        <div v-for="it in dayItems" :key="it.key" class="mca-slot">
          <time>{{ it.time }}</time>
          <button type="button" class="mca-ev" :class="it.tone" @click="openItem(it)">
            <b>{{ it.title }}</b>
            <span>{{ it.sub }}</span>
          </button>
        </div>
      </div>

      <div v-else class="mca-empty">
        <span class="mca-empty-ic" aria-hidden="true">
          <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /><path d="M9 15l2 2 4-4" /></svg>
        </span>
        <p class="mca-empty-t">Dia livre</p>
        <p class="mca-empty-d">Nenhum prazo nem reunião {{ selected === todayKey ? 'hoje' : 'neste dia' }}.</p>
        <button v-if="nextBusy" type="button" class="mca-next" @click="selected = nextBusy.day">
          Próximo: {{ nextBusy.title }} · {{ shortDate(nextBusy.day) }}
        </button>
      </div>
    </template>

    <!-- ── Mês ────────────────────────────────────────────── -->
    <template v-else>
      <div class="mca-nav">
        <button type="button" class="mca-arrow" aria-label="Mês anterior" @click="shiftMonth(-1)">
          <svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <span class="mca-range">Toque num dia para ver a agenda</span>
        <button type="button" class="mca-arrow" aria-label="Próximo mês" @click="shiftMonth(1)">
          <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>

      <div class="mca-month-wrap" @touchstart.passive="onTouchStart" @touchend="onTouchEnd($event, shiftMonth)">
        <div class="mca-mhead" aria-hidden="true">
          <span v-for="n in WEEK_HEAD" :key="n">{{ n }}</span>
        </div>
        <Transition :name="slideName" mode="out-in">
          <div :key="monthKey" class="mca-month">
            <button
              v-for="d in monthDays" :key="d.key" type="button" class="mca-md"
              :class="{ out: !d.inMonth, on: d.key === selected, today: d.key === todayKey }"
              :aria-label="d.aria"
              @click="pickFromMonth(d.key)"
            >
              <span class="mca-md-n">{{ d.num }}</span>
              <span class="mca-dots" aria-hidden="true">
                <i v-for="(c, n) in d.dots" :key="n" :class="c" />
              </span>
            </button>
          </div>
        </Transition>
      </div>
      <div class="mca-legend" aria-hidden="true">
        <span><i class="task" /> Prazo</span>
        <span><i class="late" /> Atrasada</span>
        <span><i class="meeting" /> Reunião</span>
      </div>
    </template>

    <!-- Detalhe da reunião -->
    <Teleport to="body">
      <Transition name="mca-sheet">
        <div v-if="openMeeting" class="mca-backdrop" @click.self="openMeeting = null">
          <div class="mca-sheet" role="dialog" aria-modal="true" :aria-label="openMeeting.meeting.title">
            <span class="mca-handle" aria-hidden="true" />
            <p class="mca-kicker">Reunião · {{ openMeeting.project.name }}</p>
            <h2 class="font-display mca-sheet-title">{{ openMeeting.meeting.title }}</h2>
            <div class="mca-props">
              <div class="mca-prop"><small>Quando</small><b>{{ meetingWhen(openMeeting.meeting) }}</b></div>
              <div class="mca-prop"><small>Onde</small><b>{{ openMeeting.meeting.location || 'Não informado' }}</b></div>
            </div>
            <p v-if="openMeeting.meeting.description" class="mca-desc">{{ openMeeting.meeting.description }}</p>
            <div class="mca-sheet-acts">
              <a v-if="meetingLink" :href="meetingLink" target="_blank" rel="noopener" class="mca-btn pri">Entrar na reunião</a>
              <RouterLink :to="{ name: 'project-meetings', params: { id: openMeeting.project.id } }" class="mca-btn" :class="{ pri: !meetingLink }">Ver reuniões do projeto</RouterLink>
              <button type="button" class="mca-btn ghost" @click="openMeeting = null">Fechar</button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script lang="ts">
import type { Meeting } from '@/types'

/** Reunião com o projeto de onde veio (o calendário junta todos os projetos). */
export interface AgendaMeeting { meeting: Meeting; project: { id: number; name: string } }
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ymd, addDays, parseYmd } from '@/composables/useCalendar'
import type { CalendarTask } from '@/types'

/**
 * Agenda de bolso do Calendário no celular: semana no topo (deslizável),
 * agenda do dia escolhido embaixo, e uma grade de mês compacta. Os dados vêm
 * da página (mesmas tarefas que o calendário do computador carrega).
 */
const props = defineProps<{ tasks: CalendarTask[]; meetings: AgendaMeeting[]; loading: boolean }>()
const emit = defineEmits<{
  (e: 'range', r: { from: string; to: string }): void
  (e: 'openTask', t: CalendarTask): void
}>()

type Tone = 'task' | 'late' | 'meeting' | 'done'
interface Item { key: string; tone: Tone; time: string; sort: number; title: string; sub: string; task?: CalendarTask; meeting?: AgendaMeeting }

const WEEK_NAMES = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']
const WEEK_HEAD = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']
const MODE_KEY = 'acadflow:calendar-mobile-mode'

const todayKey = ymd(new Date())
const selected = ref(todayKey)
const mode = ref<'week' | 'month'>((() => { try { return localStorage.getItem(MODE_KEY) === 'month' ? 'month' : 'week' } catch { return 'week' } })())
const monthCursor = ref(firstOfMonth(parseYmd(todayKey)))
const slideName = ref('mca-next')
const openMeeting = ref<AgendaMeeting | null>(null)

function setMode(m: 'week' | 'month') {
  if (m === 'month') monthCursor.value = firstOfMonth(parseYmd(selected.value))
  mode.value = m
  try { localStorage.setItem(MODE_KEY, m) } catch { /* sem storage */ }
}

/* ── Datas ─────────────────────────────────────────────── */
function firstOfMonth(d: Date) { return new Date(d.getFullYear(), d.getMonth(), 1) }
function startOfWeek(d: Date) { return addDays(d, -((d.getDay() + 6) % 7)) } // segunda
function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1) }
function monthName(d: Date) { return cap(d.toLocaleDateString('pt-BR', { month: 'long' })) }
function shortDate(key: string) { const [, m, d] = key.split('-'); return `${d}/${m}` }

const titleDate = computed(() => (mode.value === 'month' ? monthCursor.value : parseYmd(selected.value)))
const titleMonth = computed(() => monthName(titleDate.value))
const titleYear = computed(() => String(titleDate.value.getFullYear()))

const weekStart = computed(() => startOfWeek(parseYmd(selected.value)))
const weekStartKey = computed(() => ymd(weekStart.value))
const weekLabel = computed(() => {
  const a = weekStart.value, b = addDays(a, 6)
  const mb = b.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} a ${b.getDate()} de ${mb}`
  const ma = a.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')
  return `${a.getDate()} de ${ma} a ${b.getDate()} de ${mb}`
})
const dayHeading = computed(() => {
  const d = parseYmd(selected.value)
  const wd = cap(d.toLocaleDateString('pt-BR', { weekday: 'long' }).split('-')[0])
  const prefix = selected.value === todayKey ? 'Hoje · ' : ''
  return `${prefix}${wd}, ${d.getDate()}`
})

function shiftWeek(n: number) {
  slideName.value = n > 0 ? 'mca-next' : 'mca-prev'
  selected.value = ymd(addDays(parseYmd(selected.value), 7 * n))
}
function shiftMonth(n: number) {
  slideName.value = n > 0 ? 'mca-next' : 'mca-prev'
  const c = monthCursor.value
  monthCursor.value = new Date(c.getFullYear(), c.getMonth() + n, 1)
}
function goToday() {
  slideName.value = todayKey > selected.value ? 'mca-next' : 'mca-prev'
  selected.value = todayKey
}
function pickFromMonth(key: string) {
  selected.value = key
  setMode('week')
}

/* ── Deslizar com o dedo ───────────────────────────────── */
let touch: { x: number; y: number } | null = null
function onTouchStart(e: TouchEvent) { const t = e.touches[0]; touch = { x: t.clientX, y: t.clientY } }
function onTouchEnd(e: TouchEvent, shift: (n: number) => void) {
  if (!touch) return
  const t = e.changedTouches[0]
  const dx = t.clientX - touch.x, dy = t.clientY - touch.y
  touch = null
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) shift(dx < 0 ? 1 : -1)
}

/* ── Janela de dados pedida à página ───────────────────── */
// Cobre todas as semanas do mês visível (a faixa da semana sempre cai dentro dele).
const range = computed(() => {
  const base = mode.value === 'month' ? monthCursor.value : firstOfMonth(parseYmd(selected.value))
  const from = startOfWeek(base)
  const last = new Date(base.getFullYear(), base.getMonth() + 1, 0)
  const to = addDays(startOfWeek(last), 7) // fim exclusivo, como no FullCalendar
  // A semana escolhida pode passar do mês (ex.: 28/10 a 3/11): inclui ela também.
  const ws = weekStart.value
  return {
    from: ymd(ws.getTime() < from.getTime() ? ws : from),
    to: ymd(addDays(ws, 7).getTime() > to.getTime() ? addDays(ws, 7) : to),
  }
})
watch(() => `${range.value.from}|${range.value.to}`, () => emit('range', range.value), { immediate: true })

/* ── Itens por dia ─────────────────────────────────────── */
const byDay = computed(() => {
  const map = new Map<string, Item[]>()
  const push = (k: string, it: Item) => { const l = map.get(k); if (l) l.push(it); else map.set(k, [it]) }

  for (const t of props.tasks) {
    if (!t.due_date) continue
    const done = t.status === 'done'
    const late = !done && t.is_overdue
    const when = done ? 'concluída' : late ? 'atrasada' : t.due_date === todayKey ? 'vence hoje' : 'prazo'
    const who = (t.assignee ?? t.assignees[0])?.name.split(' ')[0]
    push(t.due_date, {
      key: `t${t.id}`, tone: done ? 'done' : late ? 'late' : 'task', time: 'dia',
      sort: done ? 2 : late ? 0 : 1, title: t.title,
      sub: [t.project.name, when, who].filter(Boolean).join(' · '), task: t,
    })
  }
  for (const m of props.meetings) {
    const d = new Date(m.meeting.scheduled_at)
    if (Number.isNaN(d.getTime())) continue
    const hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0')
    push(ymd(d), {
      key: `m${m.meeting.id}`, tone: 'meeting', time: `${hh}:${mm}`,
      sort: 10 + d.getHours() * 60 + d.getMinutes(), title: m.meeting.title,
      sub: [m.project.name, m.meeting.location].filter(Boolean).join(' · '), meeting: m,
    })
  }
  for (const l of map.values()) l.sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title))
  return map
})

function dotsFor(key: string): string[] {
  const items = byDay.value.get(key) ?? []
  const open = items.filter(i => i.tone !== 'done')
  return (open.length ? open : items).slice(0, 3).map(i => i.tone)
}

function aria(d: Date, key: string) {
  const n = byDay.value.get(key)?.length ?? 0
  const label = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  return n ? `${label}, ${n} ${n === 1 ? 'item' : 'itens'}` : label
}

const weekDays = computed(() => Array.from({ length: 7 }, (_, i) => {
  const d = addDays(weekStart.value, i), key = ymd(d)
  return { key, name: WEEK_NAMES[d.getDay()], num: d.getDate(), dots: dotsFor(key), aria: aria(d, key) }
}))

const monthKey = computed(() => ymd(monthCursor.value))
const monthDays = computed(() => {
  const base = monthCursor.value
  const start = startOfWeek(base)
  const last = new Date(base.getFullYear(), base.getMonth() + 1, 0)
  const count = Math.round((addDays(startOfWeek(last), 7).getTime() - start.getTime()) / 86400000)
  return Array.from({ length: count }, (_, i) => {
    const d = addDays(start, i), key = ymd(d)
    return { key, num: d.getDate(), inMonth: d.getMonth() === base.getMonth(), dots: dotsFor(key), aria: aria(d, key) }
  })
})

const dayItems = computed(() => byDay.value.get(selected.value) ?? [])

// Dia vazio: aponta o próximo compromisso já carregado
const nextBusy = computed(() => {
  const keys = [...byDay.value.keys()].filter(k => k > selected.value).sort()
  for (const k of keys) {
    const it = byDay.value.get(k)!.find(i => i.tone !== 'done')
    if (it) return { day: k, title: it.title }
  }
  return null
})

/* ── Abrir ─────────────────────────────────────────────── */
function openItem(it: Item) {
  if (it.task) emit('openTask', it.task)
  else if (it.meeting) openMeeting.value = it.meeting
}
function meetingWhen(m: Meeting) {
  const d = new Date(m.scheduled_at)
  const day = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  return `${cap(day)} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}
const meetingLink = computed(() => {
  const loc = openMeeting.value?.meeting.location?.trim() ?? ''
  return /^https?:\/\/\S+$/i.test(loc) ? loc : null
})
</script>

<style scoped>
.mca { padding-bottom: 0.5rem; }
.mca-bar { display: flex; align-items: flex-end; justify-content: space-between; gap: 0.75rem; margin: 0.25rem 0 0.6rem; }
.mca-sub { font-size: 12.5px; font-weight: 600; color: rgb(var(--d-400)); }
.mca-title { font-size: 30px; font-weight: 800; line-height: 1.05; letter-spacing: -0.01em; color: rgb(var(--ink-strong)); }
.mca-seg { display: flex; gap: 3px; padding: 3px; border-radius: 14px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); flex: none; }
.mca-seg button { min-height: 36px; padding: 0 12px; border-radius: 11px; font-size: 12.5px; font-weight: 700; color: rgb(var(--d-400)); transition: background 0.2s, color 0.2s; }
.mca-seg button.on { color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); }

.mca-nav { display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.5rem; }
.mca-range { flex: 1; min-width: 0; font-size: 12.5px; font-weight: 700; color: rgb(var(--d-400)); text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mca-arrow { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; flex: none; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); color: rgb(var(--d-300)); }
.mca-arrow svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.mca-today { flex: none; min-height: 32px; padding: 0 11px; border-radius: 999px; font-size: 12px; font-weight: 800; color: rgb(var(--accent-400)); background: rgb(var(--accent-500) / 0.14); border: 1px solid rgb(var(--accent-500) / 0.4); }

/* Faixa da semana */
.mca-week-wrap { overflow: hidden; touch-action: pan-y; margin: 0 -2px 0.25rem; padding: 2px; }
.mca-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; }
.mca-wd {
  display: flex; flex-direction: column; align-items: center; padding: 7px 0 8px; min-height: 64px; border-radius: 14px;
  background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); color: rgb(var(--d-400)); transition: transform 0.15s;
}
.mca-wd:active { transform: scale(0.95); }
.mca-wd-name { font-size: 9.5px; font-weight: 800; letter-spacing: 0.04em; }
.mca-wd b { font-size: 17px; font-weight: 800; line-height: 1.2; margin: 1px 0 3px; color: rgb(var(--ink-strong)); }
.mca-wd.today:not(.on) { border-color: rgb(var(--accent-500) / 0.6); }
.mca-wd.on { border-color: transparent; background: linear-gradient(160deg, #7b4dff, #ff5fa2); color: #fff; box-shadow: 0 10px 22px -12px #ff5fa2; }
.mca-wd.on b { color: #fff; }

.mca-dots { display: flex; gap: 2px; height: 5px; }
.mca-dots i { width: 5px; height: 5px; border-radius: 9px; background: #ff5fa2; }
.mca-dots i.late { background: #ef4444; }
.mca-dots i.meeting { background: #0ea5e9; }
.mca-dots i.done { background: rgb(var(--d-500)); }
.on .mca-dots i { background: #fff; }

/* Agenda */
.mca-h { display: flex; justify-content: space-between; align-items: baseline; margin: 1rem 2px 0.55rem; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: rgb(var(--d-400)); }
.mca-h em { font-style: normal; text-transform: none; letter-spacing: 0; color: rgb(var(--accent-500)); }
.mca-list { display: grid; gap: 8px; }
.mca-slot { display: flex; gap: 10px; }
.mca-slot time { width: 40px; flex: none; padding-top: 12px; font-size: 11.5px; font-weight: 700; text-align: right; color: rgb(var(--d-400)); font-variant-numeric: tabular-nums; }
.mca-ev {
  flex: 1; min-width: 0; min-height: 52px; padding: 10px 12px; border-radius: 14px; text-align: left;
  border: 1px solid rgb(var(--d-700)); border-left: 3px solid #7b4dff; background: rgb(var(--d-800)); transition: transform 0.15s;
}
.mca-ev:active { transform: scale(0.98); }
.mca-ev b { display: block; font-size: 14px; font-weight: 700; color: rgb(var(--ink-strong)); line-height: 1.3; }
.mca-ev span { display: block; margin-top: 2px; font-size: 12px; color: rgb(var(--d-400)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mca-ev.meeting { border-left-color: #0ea5e9; background: linear-gradient(rgb(14 165 233 / 0.08), rgb(14 165 233 / 0.08)), rgb(var(--d-800)); }
.mca-ev.late { border-left-color: #ef4444; background: linear-gradient(rgb(239 68 68 / 0.08), rgb(239 68 68 / 0.08)), rgb(var(--d-800)); }
.mca-ev.done { border-left-color: rgb(var(--d-500)); opacity: 0.65; }
.mca-ev.done b { text-decoration: line-through; }
.mca-skel { height: 56px; border-radius: 14px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); animation: mca-pulse 1.2s ease-in-out infinite; }
@keyframes mca-pulse { 50% { opacity: 0.5; } }

.mca-empty { display: flex; flex-direction: column; align-items: center; padding: 1.75rem 1rem; border-radius: 18px; text-align: center; background: rgb(var(--d-800)); border: 1px dashed rgb(var(--d-700)); }
.mca-empty-ic { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 16px; margin-bottom: 0.6rem; background: rgb(var(--accent-500) / 0.14); color: rgb(var(--accent-500)); }
.mca-empty-ic svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.mca-empty-t { font-size: 15px; font-weight: 800; color: rgb(var(--ink-strong)); }
.mca-empty-d { margin-top: 2px; font-size: 13px; color: rgb(var(--d-400)); }
.mca-next { margin-top: 0.85rem; max-width: 100%; min-height: 40px; padding: 0 14px; border-radius: 12px; font-size: 12.5px; font-weight: 700; color: rgb(var(--ink-strong)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* Mês compacto */
.mca-month-wrap { overflow: hidden; touch-action: pan-y; padding: 10px 8px; border-radius: 18px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }
.mca-mhead, .mca-month { display: grid; grid-template-columns: repeat(7, 1fr); }
.mca-mhead span { padding-bottom: 6px; text-align: center; font-size: 11px; font-weight: 800; color: rgb(var(--d-400)); }
.mca-month { row-gap: 4px; }
.mca-md { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; height: 46px; margin: 0 2px; border-radius: 12px; }
.mca-md-n { font-size: 14px; font-weight: 700; color: rgb(var(--ink-strong)); }
.mca-md.out .mca-md-n { color: rgb(var(--d-500)); }
.mca-md.today:not(.on) { box-shadow: inset 0 0 0 1.5px rgb(var(--accent-500) / 0.7); }
.mca-md.on { background: linear-gradient(160deg, #7b4dff, #ff5fa2); }
.mca-md.on .mca-md-n { color: #fff; }
.mca-legend { display: flex; justify-content: center; gap: 14px; margin-top: 0.7rem; font-size: 11.5px; font-weight: 600; color: rgb(var(--d-400)); }
.mca-legend span { display: inline-flex; align-items: center; gap: 5px; }
.mca-legend i { width: 7px; height: 7px; border-radius: 9px; background: #ff5fa2; }
.mca-legend i.late { background: #ef4444; }
.mca-legend i.meeting { background: #0ea5e9; }

/* Troca de semana/mês deslizando */
.mca-next-enter-active, .mca-next-leave-active, .mca-prev-enter-active, .mca-prev-leave-active { transition: transform 0.18s ease, opacity 0.18s ease; }
.mca-next-enter-from, .mca-prev-leave-to { transform: translateX(28px); opacity: 0; }
.mca-next-leave-to, .mca-prev-enter-from { transform: translateX(-28px); opacity: 0; }

/* Folha da reunião */
.mca-backdrop { position: fixed; inset: 0; z-index: 55; display: flex; align-items: flex-end; background: rgb(0 0 0 / 0.55); backdrop-filter: blur(3px); }
.mca-sheet {
  width: 100%; max-height: 85vh; overflow-y: auto; padding: 10px 16px calc(env(safe-area-inset-bottom) + 18px);
  border-radius: 26px 26px 0 0; background: rgb(var(--d-800)); border-top: 1px solid rgb(var(--d-700));
}
.mca-handle { display: block; width: 38px; height: 4px; margin: 0 auto 12px; border-radius: 9px; background: rgb(var(--d-600)); }
.mca-kicker { font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #0ea5e9; }
.mca-sheet-title { margin: 4px 0 12px; font-size: 21px; font-weight: 800; line-height: 1.2; color: rgb(var(--ink-strong)); }
.mca-props { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; margin-bottom: 12px; }
.mca-prop { min-width: 0; padding: 9px 11px; border-radius: 13px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.mca-prop small { display: block; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: rgb(var(--d-400)); }
.mca-prop b { display: block; font-size: 13px; color: rgb(var(--ink-strong)); overflow-wrap: anywhere; }
.mca-desc { margin-bottom: 12px; font-size: 13.5px; line-height: 1.5; color: rgb(var(--d-300)); white-space: pre-line; }
.mca-sheet-acts { display: grid; gap: 8px; }
.mca-btn { display: grid; place-items: center; min-height: 48px; border-radius: 15px; font-size: 14px; font-weight: 800; color: rgb(var(--ink-strong)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.mca-btn.pri { color: #fff; border: 0; background: linear-gradient(135deg, #7b4dff, #ff5fa2); }
.mca-btn.ghost { background: transparent; border-color: transparent; color: rgb(var(--d-400)); }
.mca-sheet-enter-active, .mca-sheet-leave-active { transition: opacity 0.22s ease; }
.mca-sheet-enter-active .mca-sheet, .mca-sheet-leave-active .mca-sheet { transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1); }
.mca-sheet-enter-from, .mca-sheet-leave-to { opacity: 0; }
.mca-sheet-enter-from .mca-sheet, .mca-sheet-leave-to .mca-sheet { transform: translateY(100%); }
@media (prefers-reduced-motion: reduce) {
  .mca-next-enter-active, .mca-next-leave-active, .mca-prev-enter-active, .mca-prev-leave-active, .mca-sheet-enter-active .mca-sheet, .mca-sheet-leave-active .mca-sheet { transition: none; }
}
</style>
