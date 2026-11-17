import { computed, reactive } from 'vue'
import { timeApi } from '@/api/projects'
import { trackEvent } from '@/analytics'

/**
 * Pomodoro compartilhado: o cronômetro da tarefa e o modo foco em tela cheia
 * mostram o MESMO relógio. Conta pelo horário de término (e não somando
 * segundos), então não atrasa com a aba em segundo plano.
 */
export type PomodoroPhase = 'work' | 'short-break' | 'long-break'

export const POMODORO = { work: 25 * 60, 'short-break': 5 * 60, 'long-break': 15 * 60, sessionsBeforeLong: 4 }

const state = reactive({
  projectId: 0,
  taskId: 0,
  taskTitle: '',
  phase: 'work' as PomodoroPhase,
  remaining: POMODORO.work,
  running: false,
  completedCycles: 0,
  soundEnabled: true,
  focusOpen: false,
  /** Muda a cada fim de fase: o modo foco usa para soltar a explosão. */
  phaseEndedAt: 0,
  lastEndedPhase: 'work' as PomodoroPhase,
})

let endAt = 0
let ticker: ReturnType<typeof setInterval> | null = null

const total = computed(() => POMODORO[state.phase])
const progress = computed(() => 1 - state.remaining / total.value)
const display = computed(() => {
  const m = Math.floor(state.remaining / 60).toString().padStart(2, '0')
  const s = (state.remaining % 60).toString().padStart(2, '0')
  return `${m}:${s}`
})

function tick() {
  state.remaining = Math.max(0, Math.round((endAt - Date.now()) / 1000))
  if (state.remaining <= 0) void onPhaseEnd()
}

function start() {
  if (state.running) return
  state.running = true
  trackEvent('feature_used', { feature_name: 'pomodoro', action: 'start' })
  endAt = Date.now() + state.remaining * 1000
  ticker = setInterval(tick, 250)
}

function pause() {
  state.running = false
  if (ticker) { clearInterval(ticker); ticker = null }
}

function setPhase(p: PomodoroPhase) {
  state.phase = p
  state.remaining = POMODORO[p]
}

async function onPhaseEnd() {
  pause()
  playSound()
  state.lastEndedPhase = state.phase
  state.phaseEndedAt = Date.now()
  if (state.phase === 'work') {
    state.completedCycles++
    // Pomodoro solto (sem tarefa ligada, ex.: a ampulheta do Início) não tem onde registrar o tempo
    if (state.taskId) {
      try { await timeApi.log(state.projectId, state.taskId, POMODORO.work) } catch { /* sem conexão: segue */ }
    }
    setPhase(state.completedCycles % POMODORO.sessionsBeforeLong === 0 ? 'long-break' : 'short-break')
  } else {
    setPhase('work')
  }
}

function skip() {
  pause()
  if (state.phase === 'work') {
    // Pular o foco não registra tempo
    setPhase(state.completedCycles % POMODORO.sessionsBeforeLong === POMODORO.sessionsBeforeLong - 1 ? 'long-break' : 'short-break')
  } else {
    setPhase('work')
  }
}

function reset() {
  pause()
  setPhase('work')
}

function playSound() {
  if (!state.soundEnabled) return
  try {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator(), gain = ctx.createGain()
    osc.connect(gain); gain.connect(ctx.destination)
    osc.frequency.value = state.phase === 'work' ? 440 : 528
    gain.gain.setValueAtTime(0.3, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8)
    osc.start(); osc.stop(ctx.currentTime + 0.8)
  } catch { /* navegador sem áudio */ }
}

/** Liga o cronômetro a uma tarefa. Se já está contando para outra, mantém o que está rodando. */
function bind(projectId: number, taskId: number, taskTitle: string) {
  if (state.taskId === taskId) { state.taskTitle = taskTitle; return }
  if (state.running) return
  Object.assign(state, { projectId, taskId, taskTitle, completedCycles: 0 })
  setPhase('work')
}

export function usePomodoro() {
  return {
    state, progress, display, total,
    start, pause, toggle: () => (state.running ? pause() : start()), skip, reset, bind,
    openFocus: () => { state.focusOpen = true },
    closeFocus: () => { state.focusOpen = false },
  }
}
