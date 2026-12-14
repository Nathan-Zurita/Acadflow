<template>
  <nav ref="navEl" class="sb" :class="{ collapsed }" aria-label="Menu principal" @click="onNavClick">
    <!-- Destaque do item ativo: um só, que desliza de um item para o outro -->
    <span class="sb-pill" :class="{ ready: pillReady }" :style="pillStyle" aria-hidden="true" />

    <div ref="listEl" class="sb-list">
      <NavItem to="/" icon="home" label="Dashboard" :exact="true" :collapsed="collapsed" />
      <NavItem to="/my-tasks" icon="task" label="Minhas Tarefas" :collapsed="collapsed">
        <template #badge>
          <span v-if="myTasksCount > 0" class="sb-count">{{ myTasksCount > 99 ? '99+' : myTasksCount }}</span>
        </template>
      </NavItem>
      <NavItem to="/projects" icon="folder" label="Projetos" :exact="true" :collapsed="collapsed" />
      <NavItem to="/calendar" icon="calendar" label="Calendário" :collapsed="collapsed" />
      <NavItem v-if="showOrg" to="/organizacao" icon="building" label="Organização" :collapsed="collapsed" />

      <!-- Projeto aberto -->
      <template v-if="project">
        <div v-if="collapsed" class="sb-divider" />

        <!-- Cartão do projeto: troca de projeto e atalho para as configurações -->
        <div v-else ref="switcherEl" class="sb-project">
          <button type="button" class="sb-project-btn" :aria-expanded="switcherOpen" aria-haspopup="listbox" @click="toggleSwitcher">
            <span class="sb-project-mark" :style="{ background: colorFor(project.id) }">{{ initial(project.name) }}</span>
            <span class="min-w-0 flex-1 text-left">
              <span class="sb-project-label">Projeto</span>
              <span class="sb-project-name">{{ project.name }}</span>
            </span>
            <svg class="sb-chev" :class="{ open: switcherOpen }" viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
          </button>
          <div class="sb-progress" :title="`${project.progress}% concluído`"><i :style="{ width: `${project.progress}%` }" /></div>
          <RouterLink v-if="isLeader" :to="`/projects/${project.id}/settings`" class="sb-gear" title="Configurações do projeto" aria-label="Configurações do projeto">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
          </RouterLink>

          <!-- Lista para trocar de projeto -->
          <Transition name="sb-pop">
            <div v-if="switcherOpen" class="sb-menu" role="listbox" aria-label="Trocar de projeto">
              <p v-if="!otherProjects.length && !projects.loading" class="sb-menu-empty">Você só tem este projeto.</p>
              <button
                v-for="p in otherProjects" :key="p.id" type="button" role="option" class="sb-menu-item" @click="switchTo(p.id)"
              >
                <span class="sb-project-mark sm" :style="{ background: colorFor(p.id) }">{{ initial(p.name) }}</span>
                <span class="min-w-0 flex-1 truncate">{{ p.name }}</span>
                <span class="sb-menu-pct">{{ p.progress }}%</span>
              </button>
              <RouterLink to="/projects" class="sb-menu-all" @click="switcherOpen = false">Ver todos os projetos</RouterLink>
            </div>
          </Transition>
        </div>

        <!-- Telas do projeto em grupos -->
        <div :key="project.id" class="sb-groups">
          <section v-for="(g, gi) in groups" :key="g.key" class="sb-group" :style="{ '--g': gi }">
            <button v-if="!collapsed" type="button" class="sb-group-head" :aria-expanded="isOpen(g.key)" @click="toggleGroup(g.key)">
              {{ g.label }}
              <svg class="sb-chev sm" :class="{ open: isOpen(g.key) }" viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
            </button>
            <div class="sb-group-body" :class="{ open: collapsed || isOpen(g.key) }">
              <div class="sb-group-inner">
                <NavItem
                  v-for="(it, i) in g.items" :key="it.to" :to="it.to" :icon="it.icon" :label="it.label" :exact="it.exact"
                  :collapsed="collapsed" class="sb-enter" :style="{ '--i': i, display: it.hidden ? 'none' : undefined }"
                >
                  <template v-if="it.pro" #badge><span class="sb-pro">Pro</span></template>
                </NavItem>
              </div>
            </div>
          </section>
        </div>
      </template>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useProjectsStore } from '@/stores/projects'
import NavItem from '@/components/ui/NavItem.vue'
import { useBusinessUi } from '@/composables/useBusinessUi'

/**
 * Menu lateral do app: atalhos gerais e, com um projeto aberto, as telas dele
 * em grupos que abrem e fecham. Um destaque único desliza até o item ativo.
 */
const props = defineProps<{ collapsed: boolean; myTasksCount: number }>()

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const projects = useProjectsStore()
const business = useBusinessUi()
// Organização: quem faz parte de uma, ou quem assina o Business (para criar a sua)
const showOrg = computed(() => !!auth.user?.organization || auth.user?.plan === 'business')

const project = computed(() => projects.currentProject)
const isLeader = computed(() => {
  const p = project.value
  if (!p) return false
  return p.is_owner || p.members.some(m => m.id === auth.user?.id && m.role === 'leader')
})

interface Item { to: string; icon: string; label: string; exact?: boolean; pro?: boolean; hidden?: boolean }
const groups = computed<{ key: string; label: string; items: Item[] }[]>(() => {
  const p = project.value
  if (!p) return []
  const base = `/projects/${p.id}`
  return [
    {
      key: 'work', label: 'Organização', items: [
        ...(isLeader.value ? [{ to: base, icon: 'chart', label: 'Visão Geral', exact: true }] : []),
        { to: `${base}/kanban`, icon: 'kanban', label: 'Kanban' },
        { to: `${base}/meetings`, icon: 'calendar', label: 'Reuniões' },
        { to: `${base}/notes`, icon: 'notes', label: 'Notas' },
        { to: `${base}/files`, icon: 'paperclip', label: 'Arquivos' },
      ],
    },
    {
      key: 'team', label: 'Equipe', items: [
        { to: `${base}/conversa`, icon: 'notes', label: business.value ? 'Conversa da equipe' : 'Conversa do grupo' },
        { to: `${base}/members`, icon: 'users', label: 'Membros' },
        { to: `${base}/raio-x`, icon: 'sparkles', label: business.value ? 'Raio-X da equipe' : 'Raio-X do grupo' },
        { to: `${base}/ideias`, icon: 'crown', label: business.value ? 'Ideias da equipe' : 'Ideias do grupo' },
      ],
    },
    {
      key: 'create', label: 'Criar e apresentar', items: [
        { to: `${base}/mural`, icon: 'board', label: 'Mural', pro: p.plan_access?.board === false },
        { to: `${base}/ensaio`, icon: 'baton', label: business.value ? 'Treino da apresentação' : 'Ensaio da apresentação', pro: p.plan_access?.rehearsal === false, hidden: true },
      ],
    },
  ]
})

// ── Grupos que abrem e fecham (lembra a escolha neste navegador) ──
const GROUPS_KEY = 'acadflow.sidebar.closed'
const closed = ref<string[]>((() => {
  try { return JSON.parse(localStorage.getItem(GROUPS_KEY) ?? '[]') } catch { return [] }
})())
const isOpen = (key: string) => !closed.value.includes(key)
function toggleGroup(key: string) {
  closed.value = isOpen(key) ? [...closed.value, key] : closed.value.filter(k => k !== key)
  try { localStorage.setItem(GROUPS_KEY, JSON.stringify(closed.value)) } catch { /* só nesta visita */ }
}
// Entrou numa tela de um grupo fechado: abre o grupo para mostrar onde está.
watch(() => route.path, path => {
  const g = groups.value.find(g => g.items.some(i => (i.exact ? path === i.to : path.startsWith(i.to))))
  if (g && !isOpen(g.key)) closed.value = closed.value.filter(k => k !== g.key)
}, { immediate: true })

// ── Trocar de projeto ──
const switcherOpen = ref(false)
const switcherEl = ref<HTMLElement | null>(null)
const otherProjects = computed(() => projects.projects.filter(p => p.id !== project.value?.id))
function toggleSwitcher() {
  switcherOpen.value = !switcherOpen.value
  if (switcherOpen.value && !projects.projects.length) projects.fetchProjects().catch(() => {})
}
function switchTo(id: number) {
  switcherOpen.value = false
  const cur = project.value
  // Mesma tela no outro projeto; Visão Geral e Configurações são de líder, então vai para o Kanban.
  const rest = cur ? route.path.replace(`/projects/${cur.id}`, '') : ''
  router.push(`/projects/${id}${rest && rest !== '/settings' ? rest : '/kanban'}`)
}
function onDocPointer(e: PointerEvent) {
  if (switcherOpen.value && switcherEl.value && !switcherEl.value.contains(e.target as Node)) switcherOpen.value = false
}
function onKey(e: KeyboardEvent) { if (e.key === 'Escape') switcherOpen.value = false }

const COLORS = ['#7b4dff', '#ff5fa2', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7']
const colorFor = (id: number) => COLORS[id % COLORS.length]
const initial = (name: string) => name.trim().charAt(0).toUpperCase() || '?'

// ── Destaque que desliza até o item ativo ──
const navEl = ref<HTMLElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const pill = ref({ top: 0, height: 0, visible: false })
const pillReady = ref(false)
const pillStyle = computed(() => ({
  transform: `translateY(${pill.value.top}px)`,
  height: `${pill.value.height}px`,
  opacity: pill.value.visible ? 1 : 0,
}))

function measure(target?: HTMLElement) {
  const el = target ?? navEl.value?.querySelector<HTMLElement>('[data-nav-active="true"]')
  // Item dentro de um grupo fechado (altura zero): esconde o destaque.
  if (!el || !navEl.value || el.offsetHeight === 0 || el.closest('.sb-group-body:not(.open)')) {
    pill.value = { ...pill.value, visible: false }
    return
  }
  const nav = navEl.value.getBoundingClientRect()
  const r = el.getBoundingClientRect()
  pill.value = { top: r.top - nav.top + navEl.value.scrollTop, height: r.height, visible: true }
}

// Desliza já no clique, sem esperar a próxima tela carregar (a rota confirma depois).
function onNavClick(e: MouseEvent) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const a = (e.target as HTMLElement).closest<HTMLElement>('a.nav-item')
  if (a) measure(a)
}

let ro: ResizeObserver | null = null
watch(() => [route.path, props.collapsed, project.value?.id, closed.value.length], () => nextTick(measure))
onMounted(() => {
  nextTick(() => {
    measure()
    // Primeira posição sem animação; dali em diante, desliza.
    requestAnimationFrame(() => { pillReady.value = true })
  })
  // Grupos abrindo/fechando e o menu recolhendo mudam as posições: acompanha.
  ro = new ResizeObserver(() => measure())
  if (listEl.value) ro.observe(listEl.value)
  document.addEventListener('pointerdown', onDocPointer)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  document.removeEventListener('pointerdown', onDocPointer)
  document.removeEventListener('keydown', onKey)
})
</script>

<style scoped>
.sb { position: relative; flex: 1; overflow-y: auto; overflow-x: hidden; padding: 1rem 0.5rem; }
.sb-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }

.sb-pill {
  position: absolute; left: 0.5rem; right: 0.5rem; top: 0; z-index: 0; border-radius: 0.6rem; pointer-events: none;
  background: linear-gradient(90deg, rgb(var(--accent-500) / 0.24), rgb(var(--accent-500) / 0.1));
  box-shadow: inset 0 0 0 1px rgb(var(--accent-500) / 0.25);
  transition: opacity 0.2s;
}
.sb-pill::before {
  content: ''; position: absolute; left: 0; top: 50%; width: 3px; height: 55%; translate: 0 -50%; border-radius: 0 4px 4px 0;
  background: rgb(var(--accent-400)); box-shadow: 0 0 10px rgb(var(--accent-400) / 0.7);
}
.sb.collapsed .sb-pill::before { display: none; }
.sb-pill.ready { transition: transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), height 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s; }

.sb-count { margin-left: auto; min-width: 18px; padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 800; line-height: 1; text-align: center; color: #fff; background: rgb(var(--accent-600)); }
.sb-pro { margin-left: auto; padding: 1px 7px; border-radius: 999px; font-size: 10px; font-weight: 800; letter-spacing: 0.02em; color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); }
.sb-divider { height: 1px; margin: 0.6rem 0.4rem; background: rgb(var(--d-700) / 0.8); }

/* Cartão do projeto */
.sb-project { position: relative; z-index: 2; margin: 1rem 0.15rem 0.35rem; padding: 0.35rem; border-radius: 0.9rem; background: rgb(var(--accent-600) / 0.09); border: 1px solid rgb(var(--accent-500) / 0.22); }
.sb-project-btn { display: flex; width: 100%; align-items: center; gap: 0.6rem; padding: 0.3rem 3.6rem 0.3rem 0.3rem; border-radius: 0.65rem; transition: background-color 0.2s; }
.sb-project-btn:hover { background: rgb(var(--accent-500) / 0.1); }
.sb-project-mark { display: grid; flex: none; place-items: center; width: 2rem; height: 2rem; border-radius: 0.6rem; font-size: 0.85rem; font-weight: 800; color: #fff; box-shadow: 0 6px 14px -8px currentColor; }
.sb-project-mark.sm { width: 1.6rem; height: 1.6rem; border-radius: 0.5rem; font-size: 0.72rem; }
.sb-project-label { display: block; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--accent-400) / 0.85); }
.sb-project-name { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.85rem; font-weight: 700; line-height: 1.25; color: rgb(var(--ink-strong)); }
.sb-chev { flex: none; width: 16px; height: 16px; fill: none; stroke: rgb(var(--d-400)); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
.sb-chev.sm { width: 13px; height: 13px; }
.sb-chev.open { transform: rotate(180deg); }
.sb-progress { height: 4px; margin: 0.4rem 0.35rem 0.25rem; border-radius: 999px; background: rgb(var(--d-700) / 0.8); overflow: hidden; }
.sb-progress i { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, rgb(var(--accent-500)), #ff5fa2); transition: width 0.8s cubic-bezier(0.22, 1, 0.36, 1); }
.sb-gear { position: absolute; top: 0.55rem; right: 2.1rem; display: grid; place-items: center; width: 1.6rem; height: 1.6rem; border-radius: 0.5rem; color: rgb(var(--d-400)); transition: color 0.2s, background-color 0.2s, transform 0.4s; }
.sb-gear:hover { color: rgb(var(--ink-strong)); background: rgb(var(--accent-500) / 0.14); transform: rotate(60deg); }
.sb-gear.router-link-active { color: rgb(var(--accent-400)); }
.sb-gear svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.sb-project-btn .sb-chev { position: absolute; right: 0.75rem; top: 1.05rem; }

.sb-menu {
  position: absolute; left: -0.15rem; right: -0.15rem; top: calc(100% + 6px); z-index: 30; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; padding: 0.35rem;
  max-height: 18rem; overflow-y: auto; border-radius: 0.85rem; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700));
  box-shadow: 0 24px 40px -18px rgb(0 0 0 / 0.55);
}
.sb-menu-item { display: flex; align-items: center; gap: 0.55rem; padding: 0.4rem 0.45rem; border-radius: 0.55rem; font-size: 0.82rem; font-weight: 600; color: rgb(var(--d-200)); text-align: left; transition: background-color 0.15s; }
.sb-menu-item:hover { background: rgb(var(--d-800)); color: rgb(var(--ink-strong)); }
.sb-menu-pct { font-size: 11px; font-weight: 700; color: rgb(var(--d-500)); font-variant-numeric: tabular-nums; }
.sb-menu-empty { padding: 0.5rem; font-size: 0.8rem; color: rgb(var(--d-400)); }
.sb-menu-all { margin-top: 2px; padding: 0.45rem; border-top: 1px solid rgb(var(--d-700) / 0.7); font-size: 0.78rem; font-weight: 700; text-align: center; color: rgb(var(--accent-400)); }
.sb-pop-enter-active, .sb-pop-leave-active { transition: opacity 0.18s, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1); }
.sb-pop-enter-from, .sb-pop-leave-to { opacity: 0; transform: translateY(-6px) scale(0.98); }

/* Grupos */
.sb-groups { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.15rem; }
.sb.collapsed .sb-groups { gap: 2px; }
.sb-group-head {
  display: flex; width: 100%; align-items: center; justify-content: space-between; margin-top: 0.6rem; padding: 0.3rem 0.75rem;
  font-size: 10.5px; font-weight: 800; letter-spacing: 0.09em; text-transform: uppercase; color: rgb(var(--d-500)); border-radius: 0.5rem; transition: color 0.2s;
}
.sb-group-head:hover { color: rgb(var(--d-200)); }
.sb-group-body { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.32s cubic-bezier(0.22, 1, 0.36, 1); }
.sb-group-body.open { grid-template-rows: 1fr; }
.sb-group-inner { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; min-height: 0; overflow: hidden; }
.sb-group-body:not(.open) .sb-group-inner { visibility: hidden; transition: visibility 0s 0.32s; }

/* Ao abrir um projeto, as telas entram em cascata */
.sb-enter { animation: sb-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) both; animation-delay: calc(var(--g, 0) * 70ms + var(--i, 0) * 35ms); }
@keyframes sb-in { from { opacity: 0; transform: translateX(-8px); } }
@media (prefers-reduced-motion: reduce) {
  .sb-pill.ready, .sb-group-body, .sb-chev { transition: none; }
  .sb-enter { animation: none; }
}
</style>
