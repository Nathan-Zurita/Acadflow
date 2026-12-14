import axios from 'axios'
import api from './client'
import type { Project, ProjectDashboard, MemberStats, Task, Attachment, Meeting, ProjectNote, ProjectWebhook, ProjectColumn, CalendarTask } from '@/types'
import { trackEvent } from '@/analytics'

/**
 * Ritmo do grupo (só em GET /projects/{id}): `time` = fração do prazo que já
 * passou, `work` = fração do trabalho feito (revisão conta metade), ambos 0..1.
 * `diff_days` > 0 = adiantados, < 0 = atrás do ritmo. Datas em AAAA-MM-DD.
 * Nulo quando o projeto não tem data de entrega.
 */
export interface ProjectPace {
  time: number
  work: number
  diff_days: number
  days_left: number
  span_days: number
  start: string
  end: string
}
export type ProjectWithPace = Project & { pace: ProjectPace | null }

export const projectsApi = {
  list: () => api.get<Project[]>('/projects'),
  get: (id: number) => api.get<ProjectWithPace>(`/projects/${id}`),
  create: (data: Partial<Project>) => api.post<Project>('/projects', data),
  update: (id: number, data: Partial<Project>) => api.put<Project>(`/projects/${id}`, data),
  delete: (id: number) => api.delete(`/projects/${id}`),
  dashboard: (id: number) => api.get<ProjectDashboard>(`/projects/${id}/dashboard`),
  members: (id: number) => api.get<MemberStats[]>(`/projects/${id}/members`),
  xray: (id: number) => api.get<GroupXray>(`/projects/${id}/xray`),
  addMember: (id: number, userId: number, role?: string) => api.post(`/projects/${id}/members`, { user_id: userId, role }),
  removeMember: (id: number, userId: number) => api.delete(`/projects/${id}/members/${userId}`),
  leave: (id: number) => api.delete(`/projects/${id}/leave`),
}

export const tasksApi = {
  list: (projectId: number, params?: Record<string, string>) => api.get<Task[]>(`/projects/${projectId}/tasks`, { params }),
  get: (projectId: number, taskId: number) => api.get<Task>(`/projects/${projectId}/tasks/${taskId}`),
  /** Cutucão em quem está com a tarefa (notificação + aviso ao vivo). */
  nudge: (projectId: number, taskId: number) => api.post<{ nudged: number }>(`/projects/${projectId}/tasks/${taskId}/nudge`),
  create: async (projectId: number, data: Partial<Task> & { tag_ids?: number[] }) => {
    const response = await api.post<Task>(`/projects/${projectId}/tasks`, data)
    trackEvent('task_created', { entity_type: 'task' })
    return response
  },
  update: (projectId: number, taskId: number, data: Partial<Task> & { tag_ids?: number[] }) => api.put<Task>(`/projects/${projectId}/tasks/${taskId}`, data),
  delete: async (projectId: number, taskId: number) => {
    const response = await api.delete(`/projects/${projectId}/tasks/${taskId}`)
    trackEvent('task_deleted', { entity_type: 'task' })
    return response
  },
  reorder: (projectId: number, tasks: Array<{ id: number; status: string; position: number }>) =>
    api.post(`/projects/${projectId}/tasks/reorder`, { tasks }),
  addComment: (projectId: number, taskId: number, content: string) =>
    api.post(`/projects/${projectId}/tasks/${taskId}/comments`, { content }),
  markCommentsDelivered: (projectId: number, taskId: number) =>
    api.post(`/projects/${projectId}/tasks/${taskId}/comments/delivered`),
  markCommentsRead: (projectId: number, taskId: number) =>
    api.post(`/projects/${projectId}/tasks/${taskId}/comments/read`),
  submitApproval: (projectId: number, taskId: number) =>
    api.post<{ approval_status: string }>(`/projects/${projectId}/tasks/${taskId}/submit-approval`),
  approveTask: (projectId: number, taskId: number) =>
    api.post<{ approval_status: string }>(`/projects/${projectId}/tasks/${taskId}/approve`),
  rejectTask: (projectId: number, taskId: number, note?: string) =>
    api.post<{ approval_status: string; rejection_note: string | null }>(`/projects/${projectId}/tasks/${taskId}/reject`, { note }),
  addChecklist: (projectId: number, taskId: number, title: string) =>
    api.post(`/projects/${projectId}/tasks/${taskId}/checklists`, { title }),
  updateChecklist: (projectId: number, taskId: number, checklistId: number, completed: boolean) =>
    api.put(`/projects/${projectId}/tasks/${taskId}/checklists/${checklistId}`, { completed }),
  deleteChecklist: (projectId: number, taskId: number, checklistId: number) =>
    api.delete(`/projects/${projectId}/tasks/${taskId}/checklists/${checklistId}`),
}

export const columnsApi = {
  list:    (projectId: number) => api.get<ProjectColumn[]>(`/projects/${projectId}/columns`),
  create:  (projectId: number, data: { label: string; color?: string }) =>
    api.post<ProjectColumn>(`/projects/${projectId}/columns`, data),
  update:  (projectId: number, columnId: number, data: { label?: string; color?: string }) =>
    api.put<ProjectColumn>(`/projects/${projectId}/columns/${columnId}`, data),
  delete:  (projectId: number, columnId: number) =>
    api.delete(`/projects/${projectId}/columns/${columnId}`),
  reorder: (projectId: number, ids: number[]) =>
    api.post<ProjectColumn[]>(`/projects/${projectId}/columns/reorder`, { ids }),
}

/** O servidor recebe arquivos até este tamanho; acima disso o envio vai direto para o storage. */
export const SERVER_UPLOAD_MAX_BYTES = 50 * 1024 * 1024

/** Limite padrão quando o projeto ainda não disse o dele (`upload_max_mb`). */
export const DEFAULT_UPLOAD_MAX_MB = 50

/**
 * Arquivo grande (Business): pede um link assinado, envia direto do navegador
 * para o storage e confirma. O servidor nunca recebe o arquivo.
 */
async function uploadDirect(projectId: number, file: File, taskId?: number, name?: string, onProgress?: (pct: number) => void) {
  const { data: slot } = await api.post<{ url: string; headers: Record<string, string>; token: string }>(
    `/projects/${projectId}/attachments/upload-url`,
    { file_name: file.name, size: file.size, mime_type: file.type || 'application/octet-stream', task_id: taskId ?? null, name: name ?? null },
  )
  // axios "puro": sem a base /api, sem cookie de sessão e sem o cabeçalho XSRF
  await axios.put(slot.url, file, {
    headers: slot.headers,
    withCredentials: false,
    onUploadProgress: (e) => { if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100)) },
  })
  return api.post<Attachment>(`/projects/${projectId}/attachments/complete`, { token: slot.token })
}

export const attachmentsApi = {
  list: (projectId: number) => api.get<Attachment[]>(`/projects/${projectId}/attachments`),
  upload: (projectId: number, file: File, taskId?: number, name?: string, onProgress?: (pct: number) => void) => {
    if (file.size > SERVER_UPLOAD_MAX_BYTES) return uploadDirect(projectId, file, taskId, name, onProgress)
    const form = new FormData()
    form.append('file', file)
    if (taskId) form.append('task_id', String(taskId))
    if (name)   form.append('name', name)
    return api.post<Attachment>(`/projects/${projectId}/attachments`, form, {
      onUploadProgress: (e) => { if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100)) },
    })
  },
  viewUrl:     (projectId: number, attachmentId: number) =>
    `/api/projects/${projectId}/attachments/${attachmentId}/view`,
  downloadUrl: (projectId: number, attachmentId: number) =>
    `/api/projects/${projectId}/attachments/${attachmentId}/download`,
  delete: (projectId: number, attachmentId: number) => api.delete(`/projects/${projectId}/attachments/${attachmentId}`),
}

export const dashboardApi = {
  global:   () => api.get('/dashboard'),
  myTasks:  () => api.get('/my-tasks'),
  /** Concluídas da mais recente para a mais antiga, 30 por página */
  myTasksDone: (page = 1) => api.get<{ data: any[]; has_more: boolean }>('/my-tasks/done', { params: { page } }),
  users:    (q: string) => api.get('/users/search', { params: { q } }),
  wrapped:  () => api.get<WrappedData>('/wrapped'),
}

/** Conquistas e sequência de dias. */
export interface AchievementItem {
  key: string
  title: string
  text: string
  icon: string
  tier: 'bronze' | 'silver' | 'gold'
  progress: number
  target: number
  unlocked: boolean
  unlocked_at: string | null
  new: boolean
}
export interface AchievementsData {
  streak: { current: number; best: number; today: boolean }
  items: AchievementItem[]
  unlocked: number
  first_sync: boolean
}
export const achievementsApi = {
  get: () => api.get<AchievementsData>('/achievements'),
}

/** Retrospectiva do semestre (AcadFlow Wrapped). */
export interface WrappedData {
  period: { label: string; start: string; end: string }
  name: string
  done: number
  team_done: number
  per_week: number
  weekdays: number[]
  best_day: string | null
  streak: number
  projects: number
  projects_completed: number
  top_project: { id: number; name: string; progress: number; tasks: number } | null
  top_colleague: { name: string; avatar: string | null; done: number } | null
  comments: number
  meetings: number
  persona: { key: string; title: string; text: string }
}

export interface GlobalSearchResults {
  projects: Array<{ id: number; name: string; status: string }>
  tasks: Array<{ id: number; title: string; status: string; priority: string; project: { id: number; name: string } }>
  members: Array<{ id: number; name: string; email: string; avatar: string | null; project_id: number | null }>
}

export const searchApi = {
  global: (q: string, signal?: AbortSignal) =>
    api.get<GlobalSearchResults>('/search', { params: { q }, signal }),
}

export const calendarApi = {
  /** Tarefas dos projetos do usuário cujo intervalo cruza a janela [from, to] (YYYY-MM-DD). */
  range: (from: string, to: string) => api.get<CalendarTask[]>('/calendar', { params: { from, to } }),
}

export interface AiPlanTask {
  title: string
  description: string
  status: string
  priority: string
  due_date: string | null
  suggested_assignee_id: number | null
  subtasks: string[]
}

export const aiApi = {
  generatePlan: async (projectId: number, payload: { content?: string; file?: File | null; due_date?: string }) => {
    const form = new FormData()
    if (payload.content) form.append('content', payload.content)
    if (payload.file)    form.append('file', payload.file)
    if (payload.due_date) form.append('due_date', payload.due_date)
    const response = await api.post<{ tasks: AiPlanTask[] }>(`/projects/${projectId}/ai/generate-plan`, form)
    trackEvent('ai_used', { feature_name: 'plan_generation' })
    trackEvent('ai_request_completed', { feature_name: 'plan_generation', result: 'success' })
    return response
  },
  applyPlan: async (projectId: number, tasks: Array<Record<string, unknown>>) => {
    const response = await api.post<{ tasks: Task[] }>(`/projects/${projectId}/ai/apply-plan`, { tasks })
    trackEvent('ai_task_generated', { item_count: response.data.tasks.length })
    return response
  },
}

export const projectInvitationsApi = {
  send:    (projectId: number, userId: number, role?: string) =>
    api.post(`/projects/${projectId}/invitations`, { user_id: userId, role }),
  respond: (invitationId: number, action: 'accept' | 'decline') =>
    api.post(`/invitations/${invitationId}/respond`, { action }),
  pending: () =>
    api.get<Array<{
      id: number
      project: { id: number; name: string }
      role: string
      invited_by: { id: number; name: string; avatar: string | null }
      expires_at: string
      created_at: string
    }>>('/invitations/pending'),
}

export const inviteApi = {
  generate: (projectId: number, role: 'member' | 'leader') =>
    api.post<{ token: string; role: string; expires_at: string }>(`/projects/${projectId}/invite`, { role }),
  info: (token: string) =>
    api.get<{
      project: { id: number; name: string; description: string | null; members_count: number }
      role: string
      expires_at: string
      invited_by: { name: string; avatar: string | null } | null
    }>(`/invite/${token}`),
  accept: (token: string) =>
    api.post<{ message: string; project_id: number; role: string; already_member?: boolean }>(`/invite/${token}/accept`),
}

export const timeApi = {
  log: (projectId: number, taskId: number, seconds: number) =>
    api.post<{ time_seconds: number }>(`/projects/${projectId}/tasks/${taskId}/time`, { seconds }),
}

export const meetingsApi = {
  list:   (projectId: number) => api.get<Meeting[]>(`/projects/${projectId}/meetings`),
  create: async (projectId: number, data: Partial<Meeting>) => {
    const response = await api.post<Meeting>(`/projects/${projectId}/meetings`, data)
    trackEvent('meeting_created', { entity_type: 'meeting' })
    return response
  },
  update: async (projectId: number, id: number, data: Partial<Meeting>) => {
    const response = await api.put<Meeting>(`/projects/${projectId}/meetings/${id}`, data)
    trackEvent('meeting_updated', { entity_type: 'meeting' })
    return response
  },
  delete: (projectId: number, id: number) => api.delete(`/projects/${projectId}/meetings/${id}`),
}

export const notesApi = {
  list:   (projectId: number) => api.get<ProjectNote[]>(`/projects/${projectId}/notes`),
  create: (projectId: number, data: { title: string; content?: string }) => api.post<ProjectNote>(`/projects/${projectId}/notes`, data),
  update: (projectId: number, id: number, data: { title?: string; content?: string }) => api.put<ProjectNote>(`/projects/${projectId}/notes/${id}`, data),
  delete: (projectId: number, id: number) => api.delete(`/projects/${projectId}/notes/${id}`),
}

export const webhooksApi = {
  list:   (projectId: number) => api.get<ProjectWebhook[]>(`/projects/${projectId}/webhooks`),
  create: (projectId: number, data: { url: string; events: string[] }) => api.post<ProjectWebhook>(`/projects/${projectId}/webhooks`, data),
  update: (projectId: number, id: number, data: Partial<ProjectWebhook>) => api.put<ProjectWebhook>(`/projects/${projectId}/webhooks/${id}`, data),
  delete: (projectId: number, id: number) => api.delete(`/projects/${projectId}/webhooks/${id}`),
  test:   (projectId: number, id: number) => api.post<{ success: boolean; message: string }>(`/projects/${projectId}/webhooks/${id}/test`),
}

/** Raio-X do grupo: a fatia de cada membro no trabalho do projeto. */
export interface XrayMember {
  id: number
  name: string
  avatar: string | null
  share: number
  done: number
  on_time: number
  dated_done: number
  overdue: number
  focus_minutes: number
  comments: number
  files: number
  created: number
  persona: { key: string; title: string; desc: string }
}
export interface GroupXray {
  project: { id: number; name: string; progress: number }
  balance: number
  has_activity: boolean
  totals: { done: number; tasks: number; focus_minutes: number; comments: number }
  members: XrayMember[]
}

/** Torre de entregas: tarefas concluídas no semestre, da base (mais antiga) ao topo. */
export interface TowerData {
  period: string
  projects: Array<{ id: number; name: string }>
  blocks: Array<{ id: number; title: string; project_id: number; priority: string; done_at: string | null; mine: boolean }>
  mine: number
}
export const towerApi = {
  get: () => api.get<TowerData>('/tower'),
}

/** Votação de ideias do projeto (bolhas 3D). */
export interface PollIdeaData { id: number; text: string; author: string | null; votes: number; mine: boolean; can_delete: boolean }
export interface PollData {
  id: number
  title: string
  creator: string | null
  closed_at: string | null
  winner_id: number | null
  can_manage: boolean
  votes_left: number
  ideas: PollIdeaData[]
}
export const pollsApi = {
  list: (projectId: number) => api.get<PollData[]>(`/projects/${projectId}/polls`),
  create: (projectId: number, title: string) => api.post<PollData>(`/projects/${projectId}/polls`, { title }),
  addIdea: (projectId: number, pollId: number, text: string) => api.post<PollData>(`/projects/${projectId}/polls/${pollId}/ideas`, { text }),
  removeIdea: (projectId: number, pollId: number, ideaId: number) => api.delete<PollData>(`/projects/${projectId}/polls/${pollId}/ideas/${ideaId}`),
  vote: (projectId: number, pollId: number, ideaId: number) => api.post<PollData>(`/projects/${projectId}/polls/${pollId}/ideas/${ideaId}/vote`),
  close: (projectId: number, pollId: number) => api.post<PollData>(`/projects/${projectId}/polls/${pollId}/close`),
  remove: (projectId: number, pollId: number) => api.delete(`/projects/${projectId}/polls/${pollId}`),
}

/** Mural do projeto: post-its, formas, texto, listas, seções, setas e traços. */
export type BoardColor = 'yellow' | 'pink' | 'blue' | 'green' | 'purple' | 'white' | 'black' | 'red'
export type BoardType = 'note' | 'stroke' | 'shape' | 'text' | 'list' | 'section' | 'arrow'
export interface BoardData {
  // caixas (post-it, forma, texto, lista, seção)
  x: number; y: number; w: number; h: number
  color: BoardColor
  text?: string | null
  title?: string | null
  kind?: 'rect' | 'ellipse' | 'diamond'
  size?: 's' | 'm' | 'l' | 'xl'
  items?: { t: string; d: boolean }[]
  task?: number | null
  // traço
  points: number[]; width: number
  // seta
  x1: number; y1: number; x2: number; y2: number
  from?: number | null; to?: number | null
  style?: 'straight' | 'curve'; head?: 'end' | 'both' | 'none'
}
export interface BoardItemData {
  id: number
  type: BoardType
  data: BoardData
  z: number
  author: { id: number; name: string } | null
}
export const boardApi = {
  list: (projectId: number) => api.get<BoardItemData[]>(`/projects/${projectId}/board`),
  create: (projectId: number, type: BoardType, data: Partial<BoardData>) => api.post<BoardItemData>(`/projects/${projectId}/board`, { type, data }),
  batch: (projectId: number, items: { type: BoardType; data: Partial<BoardData> }[]) => api.post<BoardItemData[]>(`/projects/${projectId}/board/batch`, { items }),
  update: (projectId: number, id: number, data: Partial<BoardData>, front = false) => api.patch<BoardItemData>(`/projects/${projectId}/board/${id}`, { data, front }),
  remove: (projectId: number, id: number) => api.delete(`/projects/${projectId}/board/${id}`),
  clear: (projectId: number) => api.delete(`/projects/${projectId}/board`),
}

/** Ensaio da apresentação: ordem, tempos, o ensaio rolando (relógio do servidor) e o último resultado. */
export interface RehearsalSpeaker { user_id: number; seconds: number; topic: string }
export interface RehearsalLive { index: number; base_at: number; paused_at: number | null; done: number[] }
export interface RehearsalData {
  plan: { auto: boolean; speakers: RehearsalSpeaker[] }
  live: RehearsalLive | null
  last: { finished_at: string; total: number; speakers: { user_id: number; topic: string; planned: number; actual: number | null }[] } | null
  members: { id: number; name: string; avatar?: string | null; mascot: string }[]
  /** Hora do servidor (ms), para todo mundo contar o mesmo tempo. */
  now: number
}
export type RehearsalAction = 'start' | 'next' | 'pause' | 'resume' | 'stop'

export const rehearsalApi = {
  get: (projectId: number) => api.get<RehearsalData>(`/projects/${projectId}/rehearsal`),
  plan: (projectId: number, plan: RehearsalData['plan']) => api.put<RehearsalData>(`/projects/${projectId}/rehearsal/plan`, plan),
  action: (projectId: number, action: RehearsalAction) => api.post<RehearsalData>(`/projects/${projectId}/rehearsal/action`, { action }),
}
