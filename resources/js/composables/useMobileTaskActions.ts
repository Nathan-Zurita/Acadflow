import { tasksApi } from '@/api/projects'
import { useToast } from '@/composables/useToast'
import { undoableDelete } from '@/composables/useUndoDelete'
import { trackEvent } from '@/analytics'

/**
 * Ações rápidas de tarefa no celular (gestos e caixinha): concluir e apagar,
 * as duas com "Desfazer". Quem chama cuida de como a lista muda (apply/remove).
 */
export function completeWithUndo(opts: {
  projectId: number
  task: { id: number; title: string; status: string }
  apply: (status: string) => void
}) {
  const toast = useToast()
  const prev = opts.task.status
  let undone = false

  opts.apply('done')
  navigator.vibrate?.([8, 40, 14])
  tasksApi.update(opts.projectId, opts.task.id, { status: 'done' })
    .then(() => {
      if (prev !== 'done') trackEvent('task_completed', { entity_type: 'task', completion_method: 'mobile_action' })
    })
    .catch(() => {
      if (undone) return
      opts.apply(prev)
      toast.error('Não foi possível concluir. A tarefa voltou como estava.')
    })

  const toastId = toast.show(`"${opts.task.title}" concluída.`, 'success', 4500, {
    label: 'Desfazer',
    run: () => {
      if (undone) return
      undone = true
      opts.apply(prev)
      toast.dismiss(toastId)
      tasksApi.update(opts.projectId, opts.task.id, { status: prev }).catch(() => {
        toast.error('Não foi possível desfazer agora.')
      })
    },
  })
}

export function deleteWithUndo(opts: {
  projectId: number
  task: { id: number; title: string }
  remove: () => void
  restore: () => void
}) {
  undoableDelete({
    message: `"${opts.task.title}" excluída.`,
    remove: opts.remove,
    restore: opts.restore,
    commit: () => tasksApi.delete(opts.projectId, opts.task.id),
    error: 'Não foi possível excluir a tarefa. Ela voltou.',
  })
}
