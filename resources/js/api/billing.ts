import api from './client'
import type { Plan, PlanKey, BillingCycle, User } from '@/types'

/** card = cartão com renovação automática; invoice = fatura por Pix, boleto ou cartão avulso */
export type BillingMethod = 'card' | 'invoice'

export interface PlansResponse {
  current: {
    plan: PlanKey
    status: string | null
    cycle: BillingCycle
    pending_plan: PlanKey | null
    expires_at: string | null
    /** Dia da próxima cobrança (sem os dias de tolerância). */
    renews_at?: string | null
    /** Até quando dá para desistir da compra com reembolso total (7 dias). */
    withdraw_until?: string | null
    /** Como a assinatura atual é paga (null sem assinatura). */
    billing?: BillingMethod | null
    /** Já tem cliente no Asaas: não pede o CPF de novo. */
    has_document?: boolean
    /** Abriu o checkout do cartão e o Asaas ainda não confirmou. */
    card_pending?: boolean
  }
  /** Cartão com renovação automática disponível. */
  card_checkout?: boolean
  plans: Plan[]
}

export interface SubscribeResponse {
  message: string
  invoice_url: string | null
  /** Página do Asaas para cadastrar o cartão (só no cartão). */
  checkout_url?: string | null
  subscription_id?: string
}

export const billingApi = {
  plans: () => api.get<PlansResponse>('/plans'),
  subscribe: (plan: PlanKey, cycle: BillingCycle, cpf_cnpj: string, method: BillingMethod = 'invoice') =>
    api.post<SubscribeResponse>('/subscriptions', { plan, cycle, cpf_cnpj, method }),
  /** Passa a assinatura atual para o cartão com renovação automática (ou troca o cartão). */
  card: () => api.post<SubscribeResponse>('/subscriptions/card'),
  cancel: () => api.post('/subscriptions/cancel'),
  /** Direito de arrependimento: desfaz a compra e devolve o valor (até 7 dias). */
  withdraw: () => api.post<{ message: string }>('/subscriptions/withdraw'),
  /** Começa os 7 dias de Pro grátis (uma vez por conta). */
  startTrial: () => api.post<{ user: User }>('/subscriptions/trial'),
  /** Link de convite e quanto já ganhou ("Indique e ganhe"). */
  referrals: () => api.get<ReferralInfo>('/referrals'),
}

export interface ReferralInfo {
  code: string
  link: string
  earned_months: number
  max_months: number
  waiting: number
  bonus_until: string | null
}
