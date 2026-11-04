import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { notificationsApi, type AppNotification } from '@/api/notifications'
import { undoableDelete } from '@/composables/useUndoDelete'

export const useNotificationsStore = defineStore('notifications', () => {
  const items  = ref<AppNotification[]>([])
  const unread = ref(0)

  const hasUnread = computed(() => unread.value > 0)

  // Sem tempo real (Reverb desligado) as notificações chegam pelo polling:
  // detecta as novas para disparar o aviso do navegador também nesse caso.
  const knownIds = new Set<number>()
  let loadedOnce = false
  const incomingHandlers: Array<(n: AppNotification) => void> = []

  function onIncoming(handler: (n: AppNotification) => void) {
    incomingHandlers.push(handler)
    return () => incomingHandlers.splice(incomingHandlers.indexOf(handler), 1)
  }

  async function fetch() {
    const { data } = await notificationsApi.list()
    const fresh = loadedOnce
      ? data.items.filter(n => !n.read_at && !knownIds.has(n.id))
      : []
    data.items.forEach(n => knownIds.add(n.id))
    loadedOnce = true
    items.value  = data.items
    unread.value = data.unread
    fresh.forEach(n => incomingHandlers.forEach(h => h(n)))
  }

  function addIncoming(n: Omit<AppNotification, 'read_at'> & { read_at?: string | null }) {
    const notification: AppNotification = { ...n, read_at: null }
    if (items.value.some(i => i.id === notification.id)) return
    knownIds.add(notification.id)
    items.value.unshift(notification)
    if (items.value.length > 30) items.value.splice(30)
    unread.value++
  }

  async function markRead(id: number) {
    await notificationsApi.markRead(id)
    const n = items.value.find(i => i.id === id)
    if (n && !n.read_at) { n.read_at = new Date().toISOString(); unread.value = Math.max(0, unread.value - 1) }
  }

  async function markAllRead() {
    await notificationsApi.markAllRead()
    items.value.forEach(n => { if (!n.read_at) n.read_at = new Date().toISOString() })
    unread.value = 0
  }

  async function clearAll() {
    await notificationsApi.clearAll()
    items.value = []
    unread.value = 0
  }

  /** Tira um aviso da lista com "Desfazer"; o servidor só apaga quando o aviso some. */
  function removeOne(id: number) {
    const idx = items.value.findIndex(i => i.id === id)
    if (idx < 0) return
    const item = items.value[idx]
    undoableDelete({
      message: 'Aviso apagado.',
      remove: () => {
        items.value = items.value.filter(i => i.id !== id)
        if (!item.read_at) unread.value = Math.max(0, unread.value - 1)
      },
      restore: () => {
        if (items.value.some(i => i.id === id)) return
        items.value.splice(Math.min(idx, items.value.length), 0, item)
        if (!item.read_at) unread.value++
      },
      commit: () => notificationsApi.remove(id),
      error: 'Não deu para apagar o aviso.',
    })
  }

  /** Limpa todos com "Desfazer" (em vez de perguntar "tem certeza?"). */
  function clearAllUndoable() {
    const before = [...items.value], unreadBefore = unread.value
    if (!before.length) return
    undoableDelete({
      message: 'Avisos limpos.',
      remove: () => { items.value = []; unread.value = 0 },
      restore: () => { items.value = before; unread.value = unreadBefore },
      commit: () => notificationsApi.clearAll(),
      error: 'Não deu para limpar os avisos.',
    })
  }

  return { items, unread, hasUnread, fetch, onIncoming, addIncoming, markRead, markAllRead, clearAll, removeOne, clearAllUndoable }
})
