import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { notificationsApi, type AppNotification } from '@/api/notifications'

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

  return { items, unread, hasUnread, fetch, onIncoming, addIncoming, markRead, markAllRead, clearAll }
})
