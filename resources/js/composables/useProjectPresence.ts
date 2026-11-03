import { computed, onBeforeUnmount, ref } from 'vue'
import echo from '@/echo'
import { useAuthStore } from '@/stores/auth'

/**
 * Presença ao vivo num projeto: quem está online agora e os cursores dos
 * colegas no Kanban. Os cursores vão direto entre os navegadores ("whisper"),
 * sem passar pelo servidor do AcadFlow. Sem tempo real configurado, tudo
 * fica vazio e a tela segue normal.
 */
export interface PresenceMember { id: number; name: string; avatar: string | null }
export interface RemoteCursor {
  id: number
  name: string
  color: string
  /** Coluna (status) sob o cursor; null = cursor fora do quadro */
  s: string | null
  /** Posição relativa à coluna: x em fração da largura, y em px do topo */
  fx: number
  y: number
  /** Tarefa que a pessoa está arrastando agora */
  dragging: number | null
  at: number
}

const COLORS = ['#7b4dff', '#ff5fa2', '#0ea5e9', '#f59e0b', '#16a34a', '#ec4899', '#14b8a6', '#a855f7']
export const presenceColor = (id: number) => COLORS[id % COLORS.length]

const THROTTLE = 120 // ms entre envios do cursor (o Pusher aceita até 10 por segundo)

/** Giro da roleta: quem assiste recebe o começo e a força e vê o mesmo giro. */
export interface RouletteWhisper { by: number; byName: string; taskId: number; taskTitle: string; ids: number[]; th0: number; w0: number }
/** Votação mudou (ideia, voto, encerramento): quem está na tela recarrega e a bolha pula. */
export interface PollWhisper { by: number; pollId: number; ideaId: number | null }
/** Cutucão: o cartão treme para todo mundo; quem foi cutucado vê o mascote se assustar. */
export interface NudgeWhisper { by: number; byName: string; taskId: number; targets: number[] }

export function useProjectPresence(projectId: number) {
  const auth = useAuthStore()
  const meId = auth.user?.id ?? 0
  const meName = auth.user?.display_name || auth.user?.name || ''
  const color = presenceColor(meId)
  const members = ref<PresenceMember[]>([])
  const cursors = ref<Record<number, RemoteCursor>>({})
  const others = computed(() => members.value.filter(m => m.id !== meId))
  const name = `project-presence.${projectId}`

  const rouletteHandlers: ((p: RouletteWhisper) => void)[] = []
  const pollHandlers: ((p: PollWhisper) => void)[] = []
  const nudgeHandlers: ((p: NudgeWhisper) => void)[] = []

  type Whisper = Partial<RemoteCursor> & { id: number }
  const upsert = (e: Whisper) => {
    if (!e?.id || e.id === meId) return
    const prev = cursors.value[e.id]
    cursors.value[e.id] = {
      id: e.id, name: e.name ?? prev?.name ?? '', color: e.color ?? prev?.color ?? presenceColor(e.id),
      s: e.s !== undefined ? e.s : prev?.s ?? null, fx: e.fx ?? prev?.fx ?? 0, y: e.y ?? prev?.y ?? 0,
      dragging: e.dragging !== undefined ? e.dragging : prev?.dragging ?? null, at: Date.now(),
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let channel: any = null
  if (echo) {
    try {
      channel = echo.join(name)
        .here((list: PresenceMember[]) => { members.value = list })
        .joining((m: PresenceMember) => { if (!members.value.some(x => x.id === m.id)) members.value.push(m) })
        .leaving((m: PresenceMember) => {
          members.value = members.value.filter(x => x.id !== m.id)
          delete cursors.value[m.id]
        })
        .listenForWhisper('cursor', upsert)
        .listenForWhisper('drag', upsert)
        .listenForWhisper('roulette', (p: RouletteWhisper) => { if (p?.by !== meId) rouletteHandlers.forEach(h => h(p)) })
        .listenForWhisper('poll', (p: PollWhisper) => { if (p?.by !== meId) pollHandlers.forEach(h => h(p)) })
        .listenForWhisper('nudge', (p: NudgeWhisper) => { if (p?.by !== meId) nudgeHandlers.forEach(h => h(p)) })
      channel.error?.(() => { /* sem permissão ou servidor fora: segue sem presença */ })
    } catch { channel = null }
  }

  let lastSent = 0
  let trailing: ReturnType<typeof setTimeout> | null = null
  let pending: { s: string | null; fx: number; y: number } | null = null
  const flush = () => {
    trailing = null
    if (!pending || !channel) return
    channel.whisper('cursor', { id: meId, name: meName, color, ...pending })
    lastSent = Date.now()
    pending = null
  }

  /** Envia a posição do meu cursor (com limite de frequência; só se houver colegas). */
  function sendCursor(s: string | null, fx = 0, y = 0) {
    if (!channel || !others.value.length) return
    pending = { s, fx: Math.round(fx * 1000) / 1000, y: Math.round(y) }
    const wait = THROTTLE - (Date.now() - lastSent)
    if (wait <= 0) flush()
    else if (!trailing) trailing = setTimeout(flush, wait)
  }

  /** Avisa que comecei (taskId) ou parei (null) de arrastar um cartão. */
  function sendDrag(taskId: number | null) {
    if (!channel || !others.value.length) return
    channel.whisper('drag', { id: meId, name: meName, color, dragging: taskId })
  }

  onBeforeUnmount(() => {
    if (trailing) clearTimeout(trailing)
    if (echo) echo.leave(name)
  })

  /** Conta para quem está online que a roleta começou a girar. */
  function sendRoulette(p: Omit<RouletteWhisper, 'by' | 'byName'>) {
    if (!channel || !others.value.length) return
    channel.whisper('roulette', { ...p, by: meId, byName: meName })
  }
  function onRoulette(cb: (p: RouletteWhisper) => void) { rouletteHandlers.push(cb) }

  /** Avisa que a votação mudou (os outros recarregam). */
  function sendPoll(pollId: number, ideaId: number | null = null) {
    if (!channel || !others.value.length) return
    channel.whisper('poll', { by: meId, pollId, ideaId })
  }
  function onPoll(cb: (p: PollWhisper) => void) { pollHandlers.push(cb) }

  function sendNudge(taskId: number, targets: number[]) {
    if (!channel || !others.value.length) return
    channel.whisper('nudge', { by: meId, byName: meName, taskId, targets })
  }
  function onNudge(cb: (p: NudgeWhisper) => void) { nudgeHandlers.push(cb) }

  /** Aviso genérico entre os navegadores (ex.: o mural). Vai com quem mandou, nome e cor. */
  function whisper(event: string, payload: Record<string, unknown>) {
    if (!channel || !others.value.length) return
    channel.whisper(event, { ...payload, by: meId, byName: meName, color })
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function listen<T = any>(event: string, cb: (p: T & { by: number; byName: string; color: string }) => void) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    channel?.listenForWhisper(event, (p: any) => { if (p?.by !== meId) cb(p) })
  }

  return { available: !!channel, meId, members, others, cursors, sendCursor, sendDrag, sendRoulette, onRoulette, sendPoll, onPoll, sendNudge, onNudge, whisper, listen }
}
