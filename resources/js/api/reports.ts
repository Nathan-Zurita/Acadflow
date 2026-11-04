import api from './client'

export interface ContributionReport {
  code: string
  generated_at: string
  verify_url: string
  project: { name: string; category: string | null; deadline: string | null; started_at: string; progress: number }
  leader: string | null
  totals: { done: number; tasks: number; focus_minutes: number; on_time_pct: number | null; balance: number | null }
  members: Array<{
    name: string; leader: boolean; share: number; done: number; on_time: number; dated_done: number
    overdue: number; focus_minutes: number; comments: number; files: number
  }>
  tasks: Array<{
    title: string; who: string[]; due_date: string | null; done_at: string | null; status: string
    situation: 'on_time' | 'late' | 'overdue' | 'open'; days: number
  }>
}

export interface VerifiedReport {
  code: string
  generated_at: string
  project: { name: string }
  totals: { done: number; tasks: number }
  members: Array<{ name: string; share: number; done: number }>
}

export const reportsApi = {
  /** Gera (ou reaproveita, se nada mudou) o relatório com código de verificação. */
  create: (projectId: number) => api.post<ContributionReport>(`/projects/${projectId}/report`),
  /** O mesmo relatório em PDF, pronto para baixar. */
  pdf: (projectId: number) => api.get<Blob>(`/projects/${projectId}/report/pdf`, { responseType: 'blob' }),
  verify: (code: string) => api.get<VerifiedReport>(`/public/reports/${encodeURIComponent(code)}`),
}
