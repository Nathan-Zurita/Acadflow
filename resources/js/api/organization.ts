import api from './client'
import type { OrgRole } from '@/types'

/** Organização do plano Business (o "espaço da empresa"). */
export interface Organization {
  id: number
  name: string
  role: OrgRole
  /** O plano Business de quem assina está ativo */
  business: boolean
  owner: { id: number; name: string; email: string | null } | null
  seats: { used: number; pending: number; limit: number | null }
  ai: { used: number; limit: number | null }
  storage: { used_bytes: number; limit_mb: number | null }
  projects_count: number
  /** Só para dono e admins */
  invite_link: string | null
  plan_status: string | null
  plan_expires_at: string | null
  created_at: string
}

export interface OrgOverview {
  organization: Organization | null
  can_create: boolean
  personal_projects?: number
}

export interface OrgMember {
  id: number
  name: string
  email: string
  avatar: string | null
  role: OrgRole
  joined_at: string | null
  last_login_at: string | null
  projects_count: number
  open_tasks: number
}

export interface OrgInvitation {
  id: number
  email: string
  role: 'admin' | 'member'
  expires_at: string
  expired: boolean
  invited_by: string | null
  created_at: string
}

export interface OrgProject {
  id: number
  name: string
  status: string
  progress: number
  deadline: string | null
  owner: { id: number; name: string } | null
  members_count: number
  open_tasks: number
  late_tasks: number
  is_member: boolean
}

export interface OrgPayment {
  id: string | null
  value: number
  status: string | null
  due_date: string | null
  paid_at: string | null
  method: string | null
  receipt_url: string | null
  invoice_url: string | null
}

/** Uma linha do registro de atividade da organização. `text` segue o nome de quem fez. */
export interface OrgAuditEntry {
  id: number
  action: string
  actor: { id: number | null; name: string; avatar: string | null }
  text: string
  created_at: string
}

export type OrgExportType = 'pessoas' | 'projetos' | 'tarefas' | 'atividade'

export interface InviteResult {
  sent: string[]
  resent: string[]
  skipped: Array<{ email: string; reason: string }>
}

export interface OrgInviteInfo {
  kind: 'email' | 'link'
  organization: { name: string; members_count: number }
  role: 'admin' | 'member'
  email_hint: string | null
  invited_by: { name: string; avatar: string | null } | null
  expires_at: string | null
}

export const organizationApi = {
  get: () => api.get<OrgOverview>('/organization'),
  create: (name: string) => api.post<{ organization: Organization }>('/organization', { name }),
  rename: (name: string) => api.patch<{ organization: Organization }>('/organization', { name }),

  members: () => api.get<{ members: OrgMember[] }>('/organization/members'),
  setRole: (userId: number, role: 'admin' | 'member') => api.patch(`/organization/members/${userId}`, { role }),
  remove: (userId: number, transferTo: number | null) =>
    api.delete(`/organization/members/${userId}`, { data: { transfer_to: transferTo } }),
  leave: () => api.post('/organization/leave'),
  transfer: (userId: number) => api.post<{ owner_id: number; business: boolean }>('/organization/transfer', { user_id: userId }),

  invitations: () => api.get<{ invitations: OrgInvitation[] }>('/organization/invitations'),
  invite: (emails: string[], role: 'admin' | 'member') =>
    api.post<InviteResult>('/organization/invitations', { emails, role }),
  resend: (id: number) => api.post(`/organization/invitations/${id}/resend`),
  cancel: (id: number) => api.delete(`/organization/invitations/${id}`),
  createLink: () => api.post<{ invite_link: string }>('/organization/invite-link'),
  deleteLink: () => api.delete('/organization/invite-link'),

  projects: () => api.get<{ projects: OrgProject[] }>('/organization/projects'),
  joinProject: (projectId: number) => api.post<{ project_id: number }>(`/organization/projects/${projectId}/join`),
  payments: () => api.get<{ payments: OrgPayment[]; available: boolean }>('/organization/payments'),
  audit: (page = 1) => api.get<{ entries: OrgAuditEntry[]; has_more: boolean }>('/organization/audit', { params: { page } }),
  /** Planilha CSV; o nome do arquivo vem no Content-Disposition. */
  exportCsv: (type: OrgExportType) => api.get<Blob>(`/organization/export/${type}`, { responseType: 'blob' }),

  inviteInfo: (token: string) => api.get<OrgInviteInfo>(`/org-invite/${token}`),
  acceptInvite: (token: string) =>
    api.post<{ organization: { id: number; name: string }; role?: string; already_member?: boolean }>(`/org-invite/${token}/accept`),
  declineInvite: (token: string) => api.post(`/org-invite/${token}/decline`),
}
