<template>
  <div ref="hostEl" class="desk" @pointerdown="markOrigin">
    <canvas v-show="!failed" ref="canvasEl" class="desk-canvas" aria-hidden="true" />
    <span ref="originEl" class="desk-origin" aria-hidden="true" />
    <div ref="tipEl" class="desk-tip" aria-hidden="true"><b /><span /></div>

    <!-- Tempo do Pomodoro (o mesmo relógio do cronômetro da tarefa e do modo foco) -->
    <button v-if="pomoChip" type="button" class="desk-pomo" :class="{ paused: !pomo.state.running }" title="Abrir o modo foco" @click="pomo.openFocus()">
      <i />{{ pomoChip }}
    </button>

    <p v-if="failed" class="desk-no3d">A mesa 3D não abriu neste navegador. O resumo do dia continua aqui ao lado.</p>

    <!-- Os mesmos objetos pelo teclado (aparecem ao receber foco) -->
    <div v-else class="desk-keys" role="toolbar" aria-label="Ferramentas da mesa">
      <button v-for="k in KEYS" :key="k.key" type="button" @click="ctrl?.trigger(k.key)">{{ k.label }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { TodayData } from '@/api/today'
import { notesApi } from '@/api/projects'
import { usePomodoro } from '@/composables/usePomodoro'
import { useTheme } from '@/composables/useTheme'
import { useShortcuts } from '@/composables/useShortcuts'
import { useToast } from '@/composables/useToast'
import { useProjectsStore } from '@/stores/projects'
import { achievementsState } from '@/components/achievements/achievements'
import { createStudyDesk, type DeskKey, type MeetingPage, type StudyDeskController } from './deskScene'

/**
 * Mesa de estudo 3D do Início no computador. Cada objeto é uma ferramenta:
 * ampulheta (Pomodoro), post-it (lembrete rápido), calendário (reuniões),
 * celular (aprovações), caneca (sequência), caderno (notas) e luminária (tema).
 */
const props = defineProps<{
  meetings: TodayData['meetings']
  approvals: TodayData['approvals']
}>()
const emit = defineEmits<{ approvals: [] }>()

const KEYS = [
  { key: 'pomo', label: 'Pomodoro' },
  { key: 'board', label: 'Lembrete rápido' },
  { key: 'cal', label: 'Próxima reunião' },
  { key: 'phone', label: 'Aprovações' },
  { key: 'mug', label: 'Sequência' },
  { key: 'notes', label: 'Anotações' },
  { key: 'lamp', label: 'Trocar tema' },
] as const

const router = useRouter()
const toast = useToast()
const pomo = usePomodoro()
const { isDark, toggle: toggleTheme } = useTheme()
const shortcuts = useShortcuts() as ReturnType<typeof useShortcuts> & { openQuickTask?: (title?: string) => void }
const projects = useProjectsStore()

const hostEl = ref<HTMLElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
const tipEl = ref<HTMLElement | null>(null)
const originEl = ref<HTMLElement | null>(null)
const ctrl = shallowRef<StudyDeskController | null>(null)
const failed = ref(false)

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/* ── Pomodoro ── */
const PHASE = { work: 'Foco', 'short-break': 'Pausa curta', 'long-break': 'Pausa longa' } as const
const idle = computed(() => !pomo.state.running && pomo.state.remaining === pomo.total.value)
const pomoChip = computed(() => {
  if (idle.value && pomo.state.phase === 'work') return ''
  return `${pomo.state.running || idle.value ? PHASE[pomo.state.phase] : 'Pausado'} · ${pomo.display.value}`
})
function syncPomo() {
  const c = ctrl.value; if (!c) return
  c.setPomodoro(idle.value ? 0 : pomo.state.remaining / pomo.total.value, pomo.state.running)
  const mins = Math.round(pomo.total.value / 60)
  const hint = pomo.state.running
    ? `${pomo.display.value} restantes · clique para pausar`
    : idle.value
      ? (pomo.state.phase === 'work' ? `Clique para virar e focar ${mins} min` : `Clique para virar e descansar ${mins} min`)
      : `Pausado em ${pomo.display.value} · clique para continuar`
  c.setInfo('pomo', pomo.state.taskTitle && pomo.state.phase === 'work' ? `Pomodoro · ${pomo.state.taskTitle}` : 'Pomodoro', hint)
}
watch([() => pomo.state.remaining, () => pomo.state.running, () => pomo.state.phase, () => pomo.state.taskTitle], syncPomo)

function onPomo(c: StudyDeskController) {
  if (c.flipping) return
  if (pomo.state.running) { pomo.pause(); toast.info('Pomodoro pausado'); return }
  if (!idle.value) { pomo.start(); return }
  c.flipHourglass(() => {
    pomo.start()
    const mins = Math.round(pomo.total.value / 60)
    toast.info(pomo.state.phase === 'work' ? `Pomodoro de ${mins} min começou` : `Pausa de ${mins} min começou`)
  })
}

/* ── Reuniões no calendário de mesa ── */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
function hourLabel(d: Date) {
  const h = d.getHours(), m = d.getMinutes()
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
}
const meetingPages = computed<MeetingPage[]>(() => props.meetings.map(m => {
  const d = new Date(m.scheduled_at)
  const dow = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
  const month = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')
  const day = String(d.getDate()).padStart(2, '0')
  return {
    top: `${dow.toUpperCase()} · ${month.toUpperCase()}`,
    day,
    time: hourLabel(d),
    title: m.title,
    hint: `${cap(dow)} ${day}/${String(d.getMonth() + 1).padStart(2, '0')} · ${hourLabel(d)} · ${m.title}`,
  }
}))

/* ── Celular (aprovações) e caneca (sequência) ── */
const streak = computed(() => achievementsState.data?.streak ?? { current: 0, best: 0, today: false })
function whoSent(list: TodayData['approvals']) {
  const names = [...new Set(list.map(a => a.who?.split(' ')[0]).filter(Boolean))] as string[]
  if (!names.length) return 'Revise e responda'
  if (names.length === 1) return `${names[0]} mandou`
  if (names.length === 2) return `${names[0]} e ${names[1]} mandaram`
  return `${names[0]}, ${names[1]} e mais ${names.length - 2}`
}
function syncPhoneAndMug() {
  const c = ctrl.value; if (!c) return
  const n = props.approvals.length, m = meetingPages.value[0], s = streak.value
  c.setPhone({
    approvals: n ? `${n} esperando você` : 'Nada para aprovar',
    approvalsSub: n ? whoSent(props.approvals) : 'Tudo revisado',
    meeting: m ? `Reunião ${m.top.split(' ')[0].toLowerCase()} ${m.time}` : 'Sem reuniões',
    meetingSub: m ? m.title : 'nos próximos 7 dias',
    streak: s.current ? `Sequência: ${plural(s.current, 'dia', 'dias')}` : 'Sem sequência ainda',
    streakSub: s.today ? 'Hoje já contou' : 'Conclua 1 tarefa hoje',
  }, n > 0)
  c.setInfo('phone', 'Avisos no celular', n ? `${plural(n, 'tarefa esperando', 'tarefas esperando')} você aprovar · clique para ver` : 'Nada esperando você aprovar')
  c.setStreak(s.current ? 1 : 0.25)
  c.setInfo('mug',
    s.current ? `Sequência de ${plural(s.current, 'dia', 'dias')}` : 'Sua sequência',
    s.today ? 'Hoje já contou. Volte amanhã para manter.' : s.current ? 'Conclua 1 tarefa hoje para manter' : 'Conclua 1 tarefa hoje para acender')
}
watch([() => props.approvals, meetingPages, streak], () => {
  ctrl.value?.setMeetings(meetingPages.value)
  syncPhoneAndMug()
}, { deep: true })

/* ── Caderno: notas do projeto atual (ou do primeiro) ── */
const notesProject = computed(() => projects.currentProject ?? projects.projects[0] ?? null)
let notesFor = 0
async function syncNotes() {
  const c = ctrl.value, p = notesProject.value
  if (!c) return
  if (!p) { c.setNotes('Anotações', [], 'Sem projeto ainda'); return }
  if (notesFor === p.id) return
  notesFor = p.id
  c.setNotes('Notas do grupo', [], p.name)
  try {
    const { data } = await notesApi.list(p.id)
    if (notesFor === p.id) ctrl.value?.setNotes('Notas do grupo', data.map(n => n.title).filter(Boolean).slice(0, 8), p.name)
  } catch { /* sem notas: o caderno fica com a página em branco */ }
}
watch(notesProject, () => { void syncNotes() })

/* ── O que cada objeto faz ── */
function onAction(key: DeskKey) {
  const c = ctrl.value; if (!c) return
  if (key === 'pomo') onPomo(c)
  else if (key === 'lamp') toggleTheme(originEl.value)
  else if (key === 'board') {
    if (shortcuts.openQuickTask) shortcuts.openQuickTask()
    else shortcuts.openPalette()
  } else if (key === 'phone') emit('approvals')
  else if (key === 'mug') {
    const s = streak.value
    toast.info(s.current
      ? `${plural(s.current, 'dia seguido', 'dias seguidos')} concluindo tarefas${s.today ? '' : '. Conclua uma hoje para manter.'}`
      : 'Conclua uma tarefa hoje para começar a sua sequência.')
  } else if (key === 'notes') {
    const p = notesProject.value
    c.setInfo('notes', 'Suas anotações', p ? `Clique de novo para abrir as notas de ${p.name}` : 'Crie um projeto para começar a anotar')
  } else if (key === 'notes-open') {
    const p = notesProject.value
    c.closeCover()
    c.setInfo('notes', 'Suas anotações', 'Clique para abrir o caderno')
    if (p) router.push(`/projects/${p.id}/notes`)
    else toast.info('Crie um projeto para começar suas anotações.')
  }
}

// O círculo da troca de tema nasce de onde a pessoa clicou
function markOrigin(e: PointerEvent) {
  const host = hostEl.value, o = originEl.value
  if (!host || !o) return
  const r = host.getBoundingClientRect()
  o.style.left = `${e.clientX - r.left}px`; o.style.top = `${e.clientY - r.top}px`
}

watch(isDark, d => ctrl.value?.setTheme(d))

onMounted(async () => {
  // As folhas, a tela do celular e o caderno são desenhados com as fontes do app
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]) } catch { /* segue */ }
  if (!hostEl.value || !canvasEl.value || !tipEl.value) return
  try {
    ctrl.value = createStudyDesk({ canvas: canvasEl.value, host: hostEl.value, tip: tipEl.value, dark: isDark.value, onAction })
  } catch {
    failed.value = true
    return
  }
  ctrl.value.setMeetings(meetingPages.value)
  syncPhoneAndMug()
  syncPomo()
  if (!projects.projects.length) projects.fetchProjects().catch(() => {})
  void syncNotes()
})

onBeforeUnmount(() => {
  ctrl.value?.dispose()
  ctrl.value = null
})
</script>

<style scoped>
.desk { position: absolute; inset: 0; }
.desk-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
.desk-canvas.pointing { cursor: pointer; }
.desk-canvas.dragging { cursor: grabbing; }
.desk-origin { position: absolute; width: 1px; height: 1px; pointer-events: none; }

.desk-tip {
  position: absolute; z-index: 3; pointer-events: none; transform: translate(-50%, calc(-100% - 12px));
  padding: 9px 12px; border-radius: 12px; white-space: nowrap; opacity: 0; transition: opacity 0.15s;
  background: rgb(var(--d-900) / 0.82); border: 1px solid rgb(var(--d-600) / 0.6);
  box-shadow: 0 24px 60px -30px rgb(0 0 0 / 0.75); backdrop-filter: blur(14px);
}
.desk-tip.show { opacity: 1; }
.desk-tip b { display: block; font-size: 13px; color: rgb(var(--ink-strong)); }
.desk-tip span { font-size: 12px; color: rgb(var(--d-400)); }

.desk-pomo {
  position: absolute; z-index: 3; right: 18px; bottom: 18px; height: 34px; padding: 0 14px; border-radius: 999px;
  display: inline-flex; align-items: center; gap: 8px; font-weight: 600; font-variant-numeric: tabular-nums;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-900) / 0.78); border: 1px solid rgb(var(--d-700));
  backdrop-filter: blur(10px); transition: border-color 0.2s;
}
.desk-pomo:hover { border-color: rgb(var(--d-600)); }
.desk-pomo i { width: 8px; height: 8px; border-radius: 99px; background: #ff5fa2; animation: desk-blink 1s infinite; }
.desk-pomo.paused i { animation: none; opacity: 0.5; }
@keyframes desk-blink { 50% { opacity: 0.3; } }

.desk-no3d { position: absolute; right: 28px; top: 50%; transform: translateY(-50%); max-width: 280px; font-size: 13.5px; color: rgb(var(--d-400)); }

.desk-keys { position: absolute; z-index: 4; right: 18px; top: 18px; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; max-width: 60%; opacity: 0; pointer-events: none; }
.desk-keys:focus-within { opacity: 1; pointer-events: auto; }
.desk-keys button {
  height: 30px; padding: 0 11px; border-radius: 999px; font-size: 12.5px; font-weight: 600;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-900) / 0.85); border: 1px solid rgb(var(--d-700));
}

@media (prefers-reduced-motion: reduce) {
  .desk-pomo i { animation: none; }
}
</style>
