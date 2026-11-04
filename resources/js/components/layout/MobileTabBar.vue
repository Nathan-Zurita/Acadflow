<template>
  <!-- Barra de baixo do celular: as telas do dia a dia num toque, e o + no meio -->
  <nav class="mtb lg:hidden" :class="{ tucked: hidden && !sheetOpen, raised: sheetOpen }" aria-label="Navegação do celular">
    <div class="mtb-bar">
      <span class="mtb-blob" :style="{ '--n': Math.max(activeIndex, 0), '--gap': activeIndex >= 2 ? '72px' : '0px', opacity: activeIndex < 0 ? 0 : 1 }" aria-hidden="true" />

      <RouterLink
        v-for="(t, i) in leftTabs" :key="t.key" :to="t.to" class="mtb-tab" :class="{ on: activeIndex === i }"
        :aria-current="activeIndex === i ? 'page' : undefined" @click="tap"
      >
        <span class="mtb-icon">
          <AnimatedIcon :name="t.icon" :active="activeIndex === i" :size="22" />
          <span v-if="t.badge" class="mtb-badge">{{ t.badge > 99 ? '99+' : t.badge }}</span>
        </span>
        <span class="mtb-label">{{ t.label }}</span>
      </RouterLink>

      <button type="button" class="mtb-fab" :class="{ open: sheetOpen }" aria-label="Criar" :aria-expanded="sheetOpen" @click="toggleSheet">
        <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
      </button>

      <RouterLink
        :to="projectTab.to" class="mtb-tab" :class="{ on: activeIndex === 2 }"
        :aria-current="activeIndex === 2 ? 'page' : undefined" @click="tap"
      >
        <span class="mtb-icon"><AnimatedIcon :name="projectTab.icon" :active="activeIndex === 2" :size="22" /></span>
        <span class="mtb-label">{{ projectTab.label }}</span>
      </RouterLink>

      <button type="button" class="mtb-tab" aria-label="Abrir o menu completo" @click="tap(); $emit('menu')">
        <span class="mtb-icon">
          <svg class="mtb-menu" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10" /></svg>
        </span>
        <span class="mtb-label">Menu</span>
      </button>
    </div>
  </nav>

  <!-- Painel do + : criar coisas e instalar o app -->
  <Teleport to="body">
    <Transition name="mtb-fade">
      <div v-if="sheetOpen" class="mtb-backdrop lg:hidden" @click="closeSheet" />
    </Transition>
    <Transition name="mtb-sheet">
      <section
        v-if="sheetOpen" ref="sheetEl" class="mtb-sheet lg:hidden" role="dialog" aria-label="Criar"
        :style="dragY ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined"
        @pointerdown="onSheetDown"
      >
        <span class="mtb-handle" aria-hidden="true" />
        <p class="mtb-sheet-title">O que você quer fazer?</p>
        <div class="mtb-actions">
          <button type="button" class="mtb-action" @click="newTask">
            <span class="mtb-action-icon" style="--c: #7b4dff"><AnimatedIcon name="task" :size="22" /></span>
            <b>Nova tarefa</b>
            <small>{{ project ? `em ${shortName}` : 'escolha o projeto' }}</small>
          </button>
          <button type="button" class="mtb-action" @click="newProject">
            <span class="mtb-action-icon" style="--c: #ff5fa2"><AnimatedIcon name="folder" :size="22" /></span>
            <b>Novo projeto</b>
            <small>para um trabalho novo</small>
          </button>
          <button type="button" class="mtb-action" @click="go('/calendar')">
            <span class="mtb-action-icon" style="--c: #22c55e"><AnimatedIcon name="calendar" :size="22" /></span>
            <b>Calendário</b>
            <small>prazos e reuniões</small>
          </button>
          <button type="button" class="mtb-action" @click="search">
            <span class="mtb-action-icon" style="--c: #0ea5e9">
              <svg class="mtb-svg" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            </span>
            <b>Buscar</b>
            <small>tarefas, projetos, pessoas</small>
          </button>
        </div>

        <!-- Sem projeto aberto: escolhe em qual criar a tarefa -->
        <Transition name="mtb-fade">
          <div v-if="picking" class="mtb-pick">
            <p class="mtb-pick-title">Criar a tarefa em qual projeto?</p>
            <p v-if="!projects.projects.length" class="mtb-pick-empty">{{ projects.loading ? 'Carregando…' : 'Você ainda não tem projetos.' }}</p>
            <button v-for="p in projects.projects" :key="p.id" type="button" class="mtb-pick-item" @click="openTaskIn(p.id)">
              <span class="mtb-pick-dot" />{{ p.name }}
            </button>
          </div>
        </Transition>

        <!-- Instalar como app -->
        <button v-if="canInstall" type="button" class="mtb-install" @click="installApp">
          <img src="/pwa/icon-192.png" alt="" width="40" height="40">
          <span><b>Instalar o AcadFlow</b><small>Ícone na tela inicial e tela cheia, como um app</small></span>
          <span class="mtb-install-go">Instalar</span>
        </button>
        <div v-else-if="showIosHelp" class="mtb-install ios">
          <img src="/pwa/icon-192.png" alt="" width="40" height="40">
          <span><b>Instale no iPhone</b><small>Toque em <em>Compartilhar</em> e depois em <em>Adicionar à Tela de Início</em></small></span>
        </div>
      </section>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useProjectsStore } from '@/stores/projects'
import { useShortcuts } from '@/composables/useShortcuts'
import { usePwa } from '@/composables/usePwa'
import { useToast } from '@/composables/useToast'
import AnimatedIcon from '@/components/ui/AnimatedIcon.vue'

/**
 * Navegação do celular: Início, Tarefas, + (criar), Kanban do projeto aberto e
 * Menu. Some ao rolar para baixo e volta ao rolar para cima, para dar espaço.
 */
const props = defineProps<{ myTasksCount: number; scrollEl: HTMLElement | null }>()
defineEmits<{ (e: 'menu'): void }>()

const route = useRoute()
const router = useRouter()
const projects = useProjectsStore()
const { openPalette } = useShortcuts()
const { canInstall, showIosHelp, install } = usePwa()
const toast = useToast()

const project = computed(() => projects.currentProject)
const shortName = computed(() => {
  const n = project.value?.name ?? ''
  return n.length > 22 ? `${n.slice(0, 21)}…` : n
})

const leftTabs = computed(() => [
  { key: 'home', to: '/', icon: 'home', label: 'Início' },
  { key: 'tasks', to: '/my-tasks', icon: 'task', label: 'Tarefas', badge: props.myTasksCount },
])
const projectTab = computed(() => project.value
  ? { to: `/projects/${project.value.id}/kanban`, icon: 'kanban', label: 'Kanban' }
  : { to: '/projects', icon: 'folder', label: 'Projetos' })

// Posição do destaque: 0 Início, 1 Tarefas, 2 Kanban/Projetos, 3 Menu (nenhum)
const activeIndex = computed(() => {
  const p = route.path
  if (p === '/') return 0
  if (p.startsWith('/my-tasks')) return 1
  if (p.startsWith('/projects')) return 2
  return -1
})

function tap() { navigator.vibrate?.(8) }

// ── Some ao rolar para baixo, volta ao rolar para cima ──
const hidden = ref(false)
let lastY = 0
function onScroll() {
  const el = props.scrollEl
  if (!el) return
  const y = el.scrollTop
  if (Math.abs(y - lastY) < 8) return
  hidden.value = y > lastY && y > 120
  lastY = y
}
watch(() => props.scrollEl, (el, old) => {
  old?.removeEventListener('scroll', onScroll)
  el?.addEventListener('scroll', onScroll, { passive: true })
}, { immediate: true })
watch(() => route.path, () => { hidden.value = false; lastY = 0; sheetOpen.value = false })

// ── Painel do + (arrasta para baixo para fechar) ──
const sheetOpen = ref(false)
const sheetEl = ref<HTMLElement | null>(null)
const dragY = ref(0)
function toggleSheet() { tap(); sheetOpen.value = !sheetOpen.value }
function closeSheet() { sheetOpen.value = false; dragY.value = 0; picking.value = false }
function onSheetDown(e: PointerEvent) {
  // Arrasta para fechar só pela alça/topo (o resto rola normalmente)
  if ((e.target as HTMLElement).closest("button, a") || (sheetEl.value?.scrollTop ?? 0) > 0 || e.clientY - (sheetEl.value?.getBoundingClientRect().top ?? 0) > 70) return
  const startY = e.clientY
  const move = (ev: PointerEvent) => { dragY.value = Math.max(0, ev.clientY - startY) }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    if (dragY.value > 90) closeSheet()
    dragY.value = 0
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

function go(path: string) { closeSheet(); router.push(path) }
const picking = ref(false)
function newTask() {
  if (project.value) return openTaskIn(project.value.id)
  // Nenhum projeto aberto: com um só, vai direto; com vários, pergunta qual.
  picking.value = true
  if (!projects.projects.length) {
    projects.fetchProjects().then(() => { if (projects.projects.length === 1) openTaskIn(projects.projects[0].id) }).catch(() => {})
  } else if (projects.projects.length === 1) openTaskIn(projects.projects[0].id)
}
function openTaskIn(id: number) {
  closeSheet()
  const kanban = `/projects/${id}/kanban`
  if (route.path === kanban) window.dispatchEvent(new CustomEvent('acadflow:new-task'))
  else router.push({ path: kanban, query: { nova: '1' } })
}
function newProject() {
  closeSheet()
  if (route.path === '/projects') window.dispatchEvent(new CustomEvent('acadflow:new-project'))
  else router.push({ path: '/projects', query: { new: '1' } })
}
function search() { closeSheet(); openPalette() }
async function installApp() {
  if (await install()) { closeSheet(); toast.success('Pronto! O AcadFlow está na sua tela inicial.') }
}

function onKey(e: KeyboardEvent) { if (e.key === 'Escape') closeSheet() }
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  props.scrollEl?.removeEventListener('scroll', onScroll)
})
</script>

<style scoped>
.mtb {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 45; /* abaixo das janelas (z-50), acima do conteúdo */
  padding: 0 12px calc(10px + env(safe-area-inset-bottom));
  transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
}
.mtb.tucked { transform: translateY(calc(100% + 10px)); }
/* Com o painel do + aberto, a barra fica por cima dele (o + vira o X de fechar) */
.mtb.raised { z-index: 60; }
.mtb-bar {
  --w: calc((100% - 72px) / 4);
  position: relative; display: grid; grid-template-columns: 1fr 1fr 72px 1fr 1fr; align-items: center;
  height: 64px; max-width: 520px; margin: 0 auto; padding: 0 4px; border-radius: 22px; pointer-events: auto;
  background: rgb(var(--d-900) / 0.82); border: 1px solid rgb(var(--d-700) / 0.8);
  backdrop-filter: blur(18px) saturate(1.4); -webkit-backdrop-filter: blur(18px) saturate(1.4);
  box-shadow: 0 18px 40px -18px rgb(0 0 0 / 0.65), inset 0 1px 0 rgb(255 255 255 / 0.05);
}
/* Bolha que desliza até a aba ativa (pula o + do meio) */
.mtb-blob {
  position: absolute; top: 8px; left: 4px; width: calc((100% - 80px) / 4); height: 48px; border-radius: 16px;
  background: radial-gradient(120% 120% at 50% 0%, rgb(var(--accent-500) / 0.32), rgb(var(--accent-500) / 0.1));
  box-shadow: inset 0 0 0 1px rgb(var(--accent-500) / 0.28);
  transform: translateX(calc(var(--n) * 100% + var(--gap)));
  transition: transform 0.5s cubic-bezier(0.34, 1.4, 0.64, 1), opacity 0.2s;
}
.mtb-tab {
  position: relative; z-index: 1; display: flex; height: 100%; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  color: rgb(var(--d-400)); -webkit-tap-highlight-color: transparent; transition: color 0.2s;
}
.mtb-tab.on { color: rgb(var(--ink-strong)); }
.mtb-tab.on .mtb-icon { color: rgb(var(--accent-400)); animation: mtb-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1); }
.mtb-tab:active .mtb-icon { transform: scale(0.88); }
.mtb-icon { position: relative; display: grid; place-items: center; transition: transform 0.15s; }
.mtb-label { font-size: 10.5px; font-weight: 700; letter-spacing: 0.01em; }
.mtb-badge {
  position: absolute; top: -5px; right: -9px; min-width: 17px; height: 17px; padding: 0 4px; border-radius: 999px;
  display: grid; place-items: center; font-size: 10px; font-weight: 800; color: #fff; background: #ff5fa2; box-shadow: 0 0 0 2px rgb(var(--d-900));
}
.mtb-menu, .mtb-svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.mtb-fab {
  position: relative; z-index: 2; justify-self: center; display: grid; place-items: center; width: 58px; height: 58px; margin-top: -22px; border-radius: 20px;
  color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2);
  box-shadow: 0 14px 30px -10px #ff5fa2, 0 0 0 5px rgb(var(--d-950)); -webkit-tap-highlight-color: transparent;
  transition: transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1), border-radius 0.35s;
}
.mtb-fab svg { width: 26px; height: 26px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; transition: transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); }
.mtb-fab:active { transform: scale(0.9); }
.mtb-fab.open { border-radius: 50%; }
.mtb-fab.open svg { transform: rotate(135deg); }
@keyframes mtb-pop { 0% { transform: scale(0.7) translateY(3px); } 60% { transform: scale(1.15) translateY(-2px); } 100% { transform: none; } }

/* Painel */
.mtb-backdrop { position: fixed; inset: 0; z-index: 58; background: rgb(0 0 0 / 0.5); backdrop-filter: blur(3px); }
.mtb-sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 59; max-width: 560px; margin: 0 auto;
  max-height: 88vh; overflow-y: auto; overscroll-behavior: contain;
  padding: 10px 16px calc(96px + env(safe-area-inset-bottom)); border-radius: 26px 26px 0 0;
  background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); border-bottom: 0; box-shadow: 0 -20px 60px -20px rgb(0 0 0 / 0.6);
  transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1);
}
.mtb-handle { display: block; width: 42px; height: 5px; margin: 0 auto 12px; border-radius: 999px; background: rgb(var(--d-600)); }
.mtb-sheet-title { margin: 0 4px 12px; font-family: "Bricolage Grotesque", Geist, sans-serif; font-size: 18px; font-weight: 800; color: rgb(var(--ink-strong)); }
.mtb-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.mtb-action {
  display: grid; justify-items: start; gap: 2px; padding: 14px; border-radius: 18px; text-align: left;
  background: rgb(var(--d-800) / 0.7); border: 1px solid rgb(var(--d-700)); -webkit-tap-highlight-color: transparent;
  animation: mtb-rise 0.45s cubic-bezier(0.22, 1, 0.36, 1) both; transition: transform 0.15s, background-color 0.2s;
}
.mtb-action:nth-child(2) { animation-delay: 40ms; } .mtb-action:nth-child(3) { animation-delay: 80ms; } .mtb-action:nth-child(4) { animation-delay: 120ms; }
.mtb-action:active { transform: scale(0.96); }
.mtb-action:disabled { opacity: 0.45; }
.mtb-action b { margin-top: 8px; font-size: 14px; color: rgb(var(--ink-strong)); }
.mtb-action small { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; color: rgb(var(--d-400)); }
.mtb-action-icon { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 14px; color: #fff; background: var(--c); box-shadow: 0 10px 20px -10px var(--c); }
.mtb-install {
  display: flex; width: 100%; align-items: center; gap: 12px; margin-top: 12px; padding: 12px 14px; border-radius: 18px; text-align: left;
  background: linear-gradient(135deg, rgb(var(--accent-500) / 0.18), rgb(255 95 162 / 0.12)); border: 1px solid rgb(var(--accent-500) / 0.35);
  animation: mtb-rise 0.45s cubic-bezier(0.22, 1, 0.36, 1) 160ms both;
}
.mtb-install img { flex: none; border-radius: 12px; }
.mtb-install > span:not(.mtb-install-go) { display: grid; flex: 1; }
.mtb-install b { font-size: 14px; color: rgb(var(--ink-strong)); }
.mtb-install small { font-size: 11.5px; color: rgb(var(--d-300)); }
.mtb-install em { font-style: normal; font-weight: 700; color: rgb(var(--ink-strong)); }
.mtb-install-go { padding: 7px 12px; border-radius: 11px; font-size: 12.5px; font-weight: 800; color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); }
@keyframes mtb-rise { from { opacity: 0; transform: translateY(14px); } }
.mtb-pick { display: grid; gap: 6px; margin-top: 12px; padding: 12px; border-radius: 18px; background: rgb(var(--d-800) / 0.7); border: 1px solid rgb(var(--accent-500) / 0.35); }
.mtb-pick-title { margin: 0 0 4px; font-size: 13px; font-weight: 800; color: rgb(var(--ink-strong)); }
.mtb-pick-empty { margin: 0; font-size: 12.5px; color: rgb(var(--d-400)); }
.mtb-pick-item { display: flex; align-items: center; gap: 10px; padding: 11px 12px; border-radius: 12px; text-align: left; font-size: 14px; font-weight: 700; color: rgb(var(--d-100)); background: rgb(var(--d-900)); transition: transform 0.15s; }
.mtb-pick-item:active { transform: scale(0.97); }
.mtb-pick-dot { flex: none; width: 9px; height: 9px; border-radius: 99px; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); }

.mtb-fade-enter-active, .mtb-fade-leave-active { transition: opacity 0.25s; }
.mtb-fade-enter-from, .mtb-fade-leave-to { opacity: 0; }
.mtb-sheet-enter-from, .mtb-sheet-leave-to { transform: translateY(100%); }
@media (prefers-reduced-motion: reduce) {
  .mtb, .mtb-blob, .mtb-sheet, .mtb-fab, .mtb-fab svg { transition: none; }
  .mtb-tab.on .mtb-icon, .mtb-action, .mtb-install { animation: none; }
}
</style>
