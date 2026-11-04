import api from './client'

/** Tarefa citada numa mensagem (vira um cartão clicável na bolha). */
export interface MessageTaskRef {
  id: number
  title: string
  status: string
  column_label: string
  /** Classe de cor da coluna do Kanban (ex.: "text-blue-400"). */
  column_color: string | null
}

export interface ProjectMessage {
  id: number
  body: string
  created_at: string
  user: { id: number; name: string; avatar: string | null } | null
  task: MessageTaskRef | null
  /** Foi o usuário logado que mandou? (no evento ao vivo vem false; o cliente recalcula) */
  mine: boolean
}

export interface MessagesPage {
  /** Mais antigas primeiro. */
  messages: ProjectMessage[]
  has_more: boolean
}

export const messagesApi = {
  /** Últimas 40 mensagens; com `before`, as 40 anteriores a essa mensagem. */
  list: (projectId: number, before?: number) =>
    api.get<MessagesPage>(`/projects/${projectId}/messages`, { params: before ? { before } : undefined }),
  send: (projectId: number, body: string, taskId?: number | null) =>
    api.post<ProjectMessage>(`/projects/${projectId}/messages`, { body, task_id: taskId ?? null }),
}
