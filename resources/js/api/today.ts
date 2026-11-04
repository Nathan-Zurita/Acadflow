import api from './client'

export interface TodayData {
  deliveries: Array<{ id: number; name: string; deadline: string; progress: number; open_tasks: number; late_tasks: number }>
  approvals: Array<{ id: number; title: string; project: { id: number; name: string }; who: string | null }>
  meetings: Array<{ id: number; title: string; scheduled_at: string; location: string | null; project: { id: number; name: string } }>
}

/** Tela "Hoje": entregas chegando, o que espera sua aprovação e próximas reuniões. */
export const todayApi = {
  get: () => api.get<TodayData>('/today'),
}
