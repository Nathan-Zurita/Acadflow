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

/** Foto ou arquivo enviado na conversa (fica também em Arquivos do projeto). */
export interface MessageAttachment {
  id: number
  name: string
  mime_type: string | null
  /** Em bytes. */
  size: number
  /** Mesma URL que a tela de Arquivos usa para abrir o anexo. */
  url: string
  /** Imagem que o navegador mostra (vira miniatura na bolha). */
  is_image: boolean
}

export interface ProjectMessage {
  id: number
  /** Pode vir vazio quando a mensagem é só o anexo. */
  body: string
  created_at: string
  user: { id: number; name: string; avatar: string | null } | null
  task: MessageTaskRef | null
  attachment: MessageAttachment | null
  /** Foi o usuário logado que mandou? (no evento ao vivo vem false; o cliente recalcula) */
  mine: boolean
}

export interface MessagesPage {
  /** Mais antigas primeiro. */
  messages: ProjectMessage[]
  has_more: boolean
}

export interface SendMessagePayload {
  body?: string
  taskId?: number | null
  /** Anexo já enviado pelo fluxo de Arquivos (attachmentsApi.upload). */
  attachmentId?: number | null
}

export const messagesApi = {
  /** Últimas 40 mensagens; com `before`, as 40 anteriores a essa mensagem. */
  list: (projectId: number, before?: number) =>
    api.get<MessagesPage>(`/projects/${projectId}/messages`, { params: before ? { before } : undefined }),
  send: (projectId: number, { body = '', taskId = null, attachmentId = null }: SendMessagePayload) =>
    api.post<ProjectMessage>(`/projects/${projectId}/messages`, {
      body: body || null,
      task_id: taskId ?? null,
      attachment_id: attachmentId ?? null,
    }),
}
