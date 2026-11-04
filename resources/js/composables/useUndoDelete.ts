import { useToast } from '@/composables/useToast'

/**
 * Apagar com "Desfazer" em vez de perguntar "Tem certeza?": o item some na
 * hora, o aviso oferece desfazer por alguns segundos e só então o servidor
 * apaga de verdade. Se a pessoa fechar a aba antes, apaga na saída.
 */
const UNDO_MS = 5000
const pending = new Map<number, () => void>()
let seq = 0

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { for (const commit of [...pending.values()]) commit() })
}

export function undoableDelete(opts: {
  /** Ex.: 'Tarefa excluída.' */
  message: string
  /** Tira o item da tela. */
  remove: () => void
  /** Põe o item de volta (desfazer ou erro no servidor). */
  restore: () => void
  /** Apaga no servidor. */
  commit: () => Promise<unknown>
  error?: string
}) {
  const toast = useToast()
  const key = ++seq
  let done = false

  opts.remove()
  navigator.vibrate?.(12)

  const commit = () => {
    if (done) return
    done = true
    pending.delete(key)
    clearTimeout(timer)
    opts.commit().catch(() => {
      opts.restore()
      toast.error(opts.error ?? 'Não foi possível apagar. Ele voltou para o lugar.')
    })
  }
  const timer = setTimeout(commit, UNDO_MS)
  pending.set(key, commit)

  const toastId = toast.show(opts.message, 'info', UNDO_MS, {
    label: 'Desfazer',
    run: () => {
      if (done) return
      done = true
      pending.delete(key)
      clearTimeout(timer)
      opts.restore()
      toast.dismiss(toastId)
    },
  })
}
