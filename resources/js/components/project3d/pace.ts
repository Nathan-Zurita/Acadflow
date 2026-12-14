import type { ProjectPace } from '@/api/projects'
import type { Task, KanbanColumnDef } from '@/types'

/**
 * Ritmo do grupo no navegador. O servidor manda o ritmo pronto em
 * GET /projects/{id} (`pace`); aqui ele é recalculado com as tarefas da tela,
 * para a estrada e o título acompanharem as mudanças ao vivo. Mesma regra do
 * App\Support\ProjectPace: tarefa em revisão conta metade.
 */

const DAY = 86_400_000
export const dateOf = (iso: string) => new Date(iso.slice(0, 10) + 'T00:00:00')
export const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export function today(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

export function isoOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Recalcula o ritmo a partir das datas do servidor e das tarefas atuais. */
export function livePace(base: ProjectPace, tasks: Task[] | null): ProjectPace {
  if (!tasks) return base
  const start = dateOf(base.start), end = dateOf(base.end), now = today()
  const span = Math.max(1, daysBetween(start, end))
  const time = clamp(daysBetween(start, now) / span, 0, 1)
  const work = tasks.length
    ? tasks.reduce((s, t) => s + (t.status === 'done' ? 1 : t.status === 'review' ? 0.5 : 0), 0) / tasks.length
    : 0
  return {
    time,
    work,
    diff_days: Math.round((work - time) * span),
    days_left: daysBetween(now, end),
    span_days: span,
    start: base.start,
    end: base.end,
  }
}

const dias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`

/** "No ritmo" / "2 dias atrás do ritmo" / "3 dias adiantados" (sem ponto final). */
export function paceText(p: ProjectPace): string {
  const d = p.diff_days
  if (d >= 1) return `${dias(d)} ${d === 1 ? 'adiantado' : 'adiantados'}`
  if (d <= -1) return `${dias(-d)} atrás do ritmo`
  return 'No ritmo'
}

export interface PaceCopy { title: string; lead: string; behind: boolean }

/** Título e frase do topo da Visão geral. `business`: sem a metáfora da estrada (o cartão Business não a desenha). */
export function paceCopy(p: ProjectPace, done: number, total: number, business = false): PaceCopy {
  const pct = Math.round(p.work * 100)
  const left = p.days_left
  const entrega = fmtLong(p.end)
  if (!total && business) {
    return {
      title: 'Nenhuma tarefa ainda.',
      lead: `Crie as tarefas com data de entrega para acompanhar o ritmo da equipe até ${entrega}.`,
      behind: false,
    }
  }
  if (!total) {
    return {
      title: 'Estrada vazia.',
      lead: `Ainda não há tarefas. Crie as tarefas com data de entrega e elas aparecem como postes na estrada até ${entrega}.`,
      behind: false,
    }
  }
  if (done === total) {
    return {
      title: 'Tudo feito.',
      lead: `${total === 1 ? 'A tarefa está concluída' : `As ${total} tarefas estão concluídas`}. ${left > 0 ? `Agora é só entregar em ${entrega}.` : 'Trabalho entregue.'}`,
      behind: false,
    }
  }
  const behind = p.diff_days <= -1
  const falta = left > 1 ? `Faltam ${left} dias para a entrega.` : left === 1 ? 'A entrega é amanhã.' : left === 0 ? 'A entrega é hoje.' : `O prazo passou há ${dias(-left)}.`
  if (behind) {
    return {
      title: paceText(p) + '.',
      lead: `Já passou ${Math.round(p.time * 100)}% do prazo e o trabalho está em ${pct}%. ${falta}`,
      behind,
    }
  }
  const ate = left > 1 ? `${left} dias até a entrega` : left === 1 ? 'a entrega é amanhã' : left === 0 ? 'a entrega é hoje' : `o prazo passou há ${dias(-left)}`
  return {
    title: paceText(p) + '.',
    lead: `${done} de ${total} ${total === 1 ? 'tarefa feita' : 'tarefas feitas'} e ${ate}. ${p.diff_days >= 1 ? 'Dá para respirar.' : 'Mantendo assim, chega no prazo.'}`,
    behind,
  }
}

/** "qua 05/11" */
export function fmtShort(iso: string): string {
  return dateOf(iso).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '').replace(',', '')
}
/** "12 de dezembro" */
export function fmtLong(iso: string): string {
  return dateOf(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
}

/* ── Status e pessoas ──────────────────────────────────────────── */

/** Cor de cada etapa na estrada (as 5 colunas padrão; coluna criada pelo grupo usa a de "a fazer"). */
export const STATUS_COLOR: Record<string, string> = {
  backlog: '#8f86c4',
  pending: '#a59cd6',
  in_progress: '#7b4dff',
  review: '#f5a524',
  done: '#22c55e',
}
export const statusColor = (s: string) => STATUS_COLOR[s] ?? STATUS_COLOR.backlog

const DEFAULT_LABEL: Record<string, string> = {
  backlog: 'Backlog', pending: 'Pendente', in_progress: 'Em andamento', review: 'Revisão', done: 'Concluída',
}
export function statusLabel(s: string, columns?: KanbanColumnDef[]): string {
  return columns?.find(c => c.status === s)?.label ?? DEFAULT_LABEL[s] ?? s
}

/** Mesma paleta do avatar sem foto (UserAvatar), para a cor da pessoa bater em todo lugar. */
const AVATAR_COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#eab308', '#10b981', '#06b6d4', '#3b82f6', '#14b8a6']
export function personColor(name: string): string {
  if (!name) return AVATAR_COLORS[0]
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name

/** Quem está com a tarefa (vários responsáveis viram "Ana +1"). */
export function peopleOf(t: Task): Array<{ id: number; name: string; avatar?: string | null }> {
  const all = [...(t.assignees ?? []), ...(t.assignee ? [t.assignee] : [])]
  return all.filter((u, i) => all.findIndex(x => x.id === u.id) === i)
}
export function whoLabel(t: Task): string {
  const p = peopleOf(t)
  if (!p.length) return 'Sem responsável'
  return p.length === 1 ? firstName(p[0].name) : `${firstName(p[0].name)} +${p.length - 1}`
}
