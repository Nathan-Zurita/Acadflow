import { ref } from 'vue'
import api from '@/api/client'

/**
 * Quem vende e controla os dados, e como falar com ele (config/legal.php).
 * Busca uma vez só e reaproveita no rodapé e nos documentos.
 */
export interface LegalInfo {
  provider_name: string | null
  provider_document: string | null
  provider_address: string | null
  support_email: string
  privacy_email: string
  terms_version: string
  withdrawal_days: number
}

const FALLBACK: LegalInfo = {
  provider_name: null, provider_document: null, provider_address: null,
  support_email: 'contato@acadflow.online', privacy_email: 'contato@acadflow.online', terms_version: '', withdrawal_days: 7,
}
const info = ref<LegalInfo>(FALLBACK)
let loading: Promise<void> | null = null

export function useLegalInfo() {
  loading ??= api.get<LegalInfo>('/public/legal').then(r => { info.value = r.data }).catch(() => { /* fica o padrão */ })
  return info
}
