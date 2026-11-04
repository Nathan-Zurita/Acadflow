<template>
  <div class="nt">
    <header class="nt-top">
      <h1 class="font-display">Avisos</h1>
      <div class="nt-top-acts">
        <button v-if="notif.unread" type="button" class="nt-read" @click="notif.markAllRead()">Marcar como lidos</button>
        <button v-if="notif.items.length" type="button" class="nt-clear" @click="notif.clearAllUndoable()">Limpar tudo</button>
      </div>
    </header>
    <p v-if="notif.items.length" class="nt-tip">Arraste um aviso para a esquerda para apagar.</p>

    <div v-if="loading && !notif.items.length" class="nt-skel"><span v-for="i in 5" :key="i" /></div>

    <div v-else-if="!notif.items.length" class="nt-empty">
      <span class="nt-empty-bell" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10 21h4" /></svg>
      </span>
      <p class="font-display">Nenhum aviso</p>
      <span>Quando alguém mexer nas suas tarefas ou pedir sua aprovação, aparece aqui.</span>
    </div>

    <template v-else>
      <section v-for="g in grouped" :key="g.label">
        <h2 class="nt-h">{{ g.label }}</h2>
        <TransitionGroup name="nt-list" tag="div" class="nt-list">
          <SwipeRow v-for="n in g.items" :key="n.id" :can-right="false" left-label="Apagar" @left="notif.removeOne(n.id)">
          <article
            class="nt-item" :class="{ unread: !n.read_at }"
            role="button" tabindex="0" @click="open(n)" @keydown.enter="open(n)"
          >
            <button type="button" class="nt-x" aria-label="Apagar aviso" @click.stop="notif.removeOne(n.id)">
              <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <span class="nt-ic" :style="{ '--c': look(n).color }" v-html="look(n).icon" />
            <div class="nt-body">
              <p class="nt-title">{{ n.title }}</p>
              <p class="nt-msg">{{ n.message }}</p>
              <time>{{ timeOf(n.created_at) }}</time>

              <!-- Aprovar ou reprovar ali mesmo -->
              <div v-if="canDecide(n)" class="nt-acts" @click.stop>
                <template v-if="!rejecting[n.id]">
                  <button type="button" class="nt-btn ok" :disabled="busy[n.id]" @click="approve(n)">Aprovar</button>
                  <button type="button" class="nt-btn" :disabled="busy[n.id]" @click="rejecting[n.id] = true">Reprovar</button>
                </template>
                <form v-else class="nt-reject" @submit.prevent="reject(n)">
                  <input v-model="notes[n.id]" class="input" placeholder="Motivo (opcional)" maxlength="500" aria-label="Motivo da reprovação">
                  <button type="submit" class="nt-btn bad" :disabled="busy[n.id]">Reprovar</button>
                </form>
              </div>
              <p v-else-if="decided[n.id]" class="nt-decided" :class="decided[n.id]">{{ decided[n.id] === 'ok' ? 'Você aprovou' : 'Você reprovou' }}</p>
            </div>
            <span v-if="!n.read_at" class="nt-dot" aria-label="Não lido" />
          </article>
          </SwipeRow>
        </TransitionGroup>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { tasksApi } from '@/api/projects'
import type { AppNotification } from '@/api/notifications'
import { useNotificationsStore } from '@/stores/notifications'
import { useToast } from '@/composables/useToast'
import SwipeRow from '@/components/mobile/SwipeRow.vue'

/**
 * Avisos (aba do celular, também abre no computador): agrupados por dia e
 * resolvidos ali mesmo; o líder aprova ou reprova a tarefa sem abrir nada.
 */
const notif = useNotificationsStore()
const router = useRouter()
const toast = useToast()
const loading = ref(true)

const busy = reactive<Record<number, boolean>>({})
const rejecting = reactive<Record<number, boolean>>({})
const notes = reactive<Record<number, string>>({})
const decided = reactive<Record<number, 'ok' | 'bad'>>({})

const ymd = (d: Date) => d.toLocaleDateString('sv-SE')
const grouped = computed(() => {
  const today = ymd(new Date())
  const yesterday = ymd(new Date(Date.now() - 86_400_000))
  const map = new Map<string, AppNotification[]>()
  for (const n of notif.items) {
    const d = ymd(new Date(n.created_at))
    const label = d === today ? 'Hoje' : d === yesterday ? 'Ontem'
      : new Date(n.created_at).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
    if (!map.has(label)) map.set(label, [])
    map.get(label)!.push(n)
  }
  return [...map.entries()].map(([label, items]) => ({ label, items }))
})
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

const ICONS = {
  alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  hand: '<svg viewBox="0 0 24 24"><path d="M8 13V5a2 2 0 0 1 4 0v6M12 11V4a2 2 0 0 1 4 0v8M16 9a2 2 0 0 1 4 0v5a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.5L3 13a2 2 0 0 1 3.5-2L8 13"/></svg>',
  gift: '<svg viewBox="0 0 24 24"><path d="M20 12v8H4v-8M2 7h20v5H2zM12 20V7"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21h4"/></svg>',
}
function look(n: AppNotification) {
  switch (n.type) {
    case 'task_approval_requested': return { icon: ICONS.alert, color: '#f59e0b' }
    case 'task_comment': case 'task_mention': return { icon: ICONS.chat, color: '#7b4dff' }
    case 'task_approved': case 'completed': return { icon: ICONS.check, color: '#22c55e' }
    case 'task_rejected': return { icon: ICONS.x, color: '#ef4444' }
    case 'task_assigned': case 'project_member_joined': return { icon: ICONS.user, color: '#0ea5e9' }
    case 'task_nudge': return { icon: ICONS.hand, color: '#ff5fa2' }
    case 'referral_reward': case 'free_pro_ending': return { icon: ICONS.gift, color: '#a855f7' }
    default: return { icon: ICONS.bell, color: '#7b4dff' }
  }
}

const dataOf = (n: AppNotification) => (n.data ?? {}) as { project_id?: number; task_id?: number; url?: string }
const canDecide = (n: AppNotification) => n.type === 'task_approval_requested' && !decided[n.id] && !!dataOf(n).task_id

async function approve(n: AppNotification) {
  const d = dataOf(n)
  busy[n.id] = true
  try {
    await tasksApi.approveTask(d.project_id!, d.task_id!)
    decided[n.id] = 'ok'
    navigator.vibrate?.(12)
    if (!n.read_at) notif.markRead(n.id)
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível aprovar agora.')
  } finally { busy[n.id] = false }
}
async function reject(n: AppNotification) {
  const d = dataOf(n)
  busy[n.id] = true
  try {
    await tasksApi.rejectTask(d.project_id!, d.task_id!, notes[n.id]?.trim() || undefined)
    decided[n.id] = 'bad'
    rejecting[n.id] = false
    if (!n.read_at) notif.markRead(n.id)
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível reprovar agora.')
  } finally { busy[n.id] = false }
}

function open(n: AppNotification) {
  if (!n.read_at) notif.markRead(n.id)
  const d = dataOf(n)
  if (d.project_id && d.task_id) router.push({ path: `/projects/${d.project_id}/kanban`, query: { tarefa: String(d.task_id) } })
  else if (d.project_id) router.push(`/projects/${d.project_id}`)
  else if (typeof d.url === 'string' && d.url.startsWith('/')) router.push(d.url)
}

onMounted(async () => {
  try { await notif.fetch() } finally { loading.value = false }
})
</script>

<style scoped>
.nt { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.nt-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.nt-top h1 { font-size: 34px; font-weight: 800; line-height: 1.05; color: rgb(var(--ink-strong)); }
.nt-read { padding: 6px 2px; font-size: 13px; font-weight: 700; color: rgb(var(--accent-400)); }
.nt-top-acts { display: flex; gap: 14px; }
.nt-clear { padding: 6px 2px; font-size: 13px; font-weight: 700; color: rgb(var(--d-400)); }
.nt-clear:active { color: #ef4444; }
.nt-tip { margin: 0 4px; font-size: 12px; color: rgb(var(--d-500)); }
.nt-x { position: absolute; top: 6px; right: 6px; z-index: 1; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 10px; color: rgb(var(--d-500)); -webkit-tap-highlight-color: transparent; }
.nt-x:active { background: rgb(var(--d-800)); color: rgb(var(--ink-strong)); }
.nt-x svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
.nt-h { margin: 16px 4px 8px; font-size: 12px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--d-500)); }
.nt-list { display: grid; gap: 8px; }
.nt-item {
  position: relative; display: flex; gap: 12px; padding: 12px 38px 12px 12px; border-radius: 18px; cursor: pointer;
  background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700) / 0.9); -webkit-tap-highlight-color: transparent;
}
.nt-item:active { background: rgb(var(--d-800)); }
.nt-item.unread { border-color: rgb(var(--accent-500) / 0.35); background: linear-gradient(135deg, rgb(var(--accent-500) / 0.08), rgb(var(--d-900))); }
.nt-ic { flex: none; display: grid; place-items: center; width: 38px; height: 38px; border-radius: 13px; color: var(--c); background: color-mix(in srgb, var(--c) 18%, transparent); }
.nt-ic :deep(svg) { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.nt-body { flex: 1; min-width: 0; }
.nt-title { font-size: 14px; font-weight: 800; color: rgb(var(--ink-strong)); }
.nt-msg { margin-top: 2px; font-size: 13px; line-height: 1.4; color: rgb(var(--d-300)); }
.nt-body time { display: block; margin-top: 4px; font-size: 11.5px; color: rgb(var(--d-500)); }
.nt-dot { position: absolute; top: 46px; right: 16px; width: 8px; height: 8px; border-radius: 99px; background: #ff5fa2; box-shadow: 0 0 8px #ff5fa2; }
.nt-acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.nt-btn { min-height: 40px; padding: 0 16px; border-radius: 12px; font-size: 13.5px; font-weight: 800; color: rgb(var(--ink-strong)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }
.nt-btn.ok { color: #052e16; background: #22c55e; border-color: #22c55e; }
.nt-btn.bad { color: #fff; background: #ef4444; border-color: #ef4444; }
.nt-btn:disabled { opacity: 0.6; }
.nt-reject { display: flex; width: 100%; gap: 8px; }
.nt-reject .input { flex: 1; min-width: 0; }
.nt-decided { margin-top: 8px; font-size: 13px; font-weight: 800; }
.nt-decided.ok { color: #22c55e; }
.nt-decided.bad { color: #ef4444; }
.nt-list-enter-active, .nt-list-leave-active { transition: opacity 0.25s, transform 0.3s; }
.nt-list-enter-from, .nt-list-leave-to { opacity: 0; transform: translateY(-6px); }
.nt-skel { display: grid; gap: 8px; margin-top: 16px; }
.nt-skel span { height: 72px; border-radius: 18px; background: rgb(var(--d-800)); animation: nt-pulse 1.4s ease-in-out infinite; }
@keyframes nt-pulse { 50% { opacity: 0.5; } }
.nt-empty { display: grid; justify-items: center; gap: 6px; padding: 50px 16px; text-align: center; }
.nt-empty-bell { display: grid; place-items: center; width: 68px; height: 68px; border-radius: 22px; color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); box-shadow: 0 16px 40px -14px #ff5fa2; animation: nt-swing 3s ease-in-out infinite; }
.nt-empty-bell svg { width: 30px; height: 30px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.nt-empty p { margin-top: 8px; font-size: 19px; font-weight: 800; color: rgb(var(--ink-strong)); }
.nt-empty span { max-width: 280px; font-size: 13.5px; color: rgb(var(--d-400)); }
@keyframes nt-swing { 0%, 70%, 100% { transform: rotate(0); } 78% { transform: rotate(-10deg); } 86% { transform: rotate(8deg); } 94% { transform: rotate(-4deg); } }
</style>
