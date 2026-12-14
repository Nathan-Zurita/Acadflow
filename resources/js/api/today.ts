import api from './client'
import type { Project } from '@/types'

/** Ritmo do grupo (App\Support\ProjectPace): quanto do prazo passou x quanto do trabalho foi feito. */
export interface ProjectPace {
  time: number
  work: number
  /** Positivo = dias adiantados; negativo = dias atrás do ritmo. */
  diff_days: number
  days_left: number
  span_days: number
  start: string
  end: string
}

export interface TodayDelivery {
  id: number
  name: string
  deadline: string
  progress: number
  total_tasks: number
  done_tasks: number
  review_tasks: number
  open_tasks: number
  late_tasks: number
  pace: ProjectPace | null
  members: Array<{ id: number; name: string; avatar: string | null }>
}

/** Um projeto da carteira (`?projects=1`): o mesmo resumo das entregas, com ou sem prazo. */
export interface TodayProject extends Omit<TodayDelivery, 'deadline'> {
  deadline: string | null
  status: Project['status']
  /** Você é dono ou líder (pode aprovar tarefas ali) */
  is_leader: boolean
}

export interface TodayData {
  deliveries: TodayDelivery[]
  approvals: Array<{ id: number; title: string; project: { id: number; name: string }; who: string | null }>
  meetings: Array<{ id: number; title: string; scheduled_at: string; location: string | null; project: { id: number; name: string } }>
  /** Só quando pedido com `{ projects: true }` */
  projects?: TodayProject[]
}

/** Tela "Hoje": entregas chegando, o que espera sua aprovação e próximas reuniões. */
export const todayApi = {
  get: (opts: { projects?: boolean } = {}) =>
    api.get<TodayData>('/today', { params: opts.projects ? { projects: 1 } : undefined }),
}
