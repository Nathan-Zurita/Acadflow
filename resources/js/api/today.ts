import api from './client'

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

export interface TodayData {
  deliveries: TodayDelivery[]
  approvals: Array<{ id: number; title: string; project: { id: number; name: string }; who: string | null }>
  meetings: Array<{ id: number; title: string; scheduled_at: string; location: string | null; project: { id: number; name: string } }>
}

/** Tela "Hoje": entregas chegando, o que espera sua aprovação e próximas reuniões. */
export const todayApi = {
  get: () => api.get<TodayData>('/today'),
}
