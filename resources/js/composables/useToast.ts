import { ref } from 'vue'

export interface ToastItem {
  id: number
  message: string
  type: 'success' | 'error' | 'info' | 'warning'
  /** Botão no aviso (ex.: "Desfazer"). */
  action?: { label: string; run: () => void }
  /** Duração, para a barrinha de tempo do aviso com ação. */
  ms?: number
}

const toasts = ref<ToastItem[]>([])
let seq = 0

export function useToast() {
  function show(message: string, type: ToastItem['type'] = 'success', ms = 3500, action?: ToastItem['action']) {
    const id = ++seq
    toasts.value.push({ id, message, type, action, ms: action ? ms : undefined })
    setTimeout(() => dismiss(id), ms)
    return id
  }
  function dismiss(id: number) {
    toasts.value = toasts.value.filter(t => t.id !== id)
  }
  return {
    toasts,
    dismiss,
    show,
    success: (msg: string) => show(msg, 'success'),
    error:   (msg: string) => show(msg, 'error', 5000),
    info:    (msg: string) => show(msg, 'info'),
    warning: (msg: string) => show(msg, 'warning', 4000),
  }
}
