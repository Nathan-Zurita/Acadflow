<template>
  <header class="mp lg:hidden">
    <div class="mp-top">
      <RouterLink to="/projects" class="mp-back" aria-label="Voltar para os projetos">
        <svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg>
      </RouterLink>
      <button type="button" class="mp-icon" aria-label="Buscar" @click="openPalette()">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
      </button>
    </div>
    <h1 class="mp-name font-display">{{ project.name }}</h1>
    <div class="mp-chips">
      <span v-if="deadline" class="mp-chip" :class="deadline.tone">{{ deadline.text }}</span>
      <span class="mp-chip">{{ project.progress }}% pronto</span>
    </div>

    <!-- Abas do projeto -->
    <nav class="mp-seg" aria-label="Telas do projeto">
      <span class="mp-seg-glow" :style="{ '--i': activeTab }" aria-hidden="true" />
      <RouterLink :to="`${base}/lista`" class="mp-tab" :class="{ on: activeTab === 0 }">Lista</RouterLink>
      <RouterLink :to="`${base}/kanban`" class="mp-tab" :class="{ on: activeTab === 1 }">Quadro</RouterLink>
      <button type="button" class="mp-tab" :class="{ on: activeTab === 2 }" @click="sheet = 'group'">{{ business ? 'Equipe' : 'Grupo' }}</button>
      <button type="button" class="mp-tab" :class="{ on: activeTab === 3 }" @click="sheet = 'more'">Mais</button>
    </nav>
  </header>

  <!-- Painéis de Grupo e Mais -->
  <Teleport to="body">
    <Transition name="mp-fade">
      <div v-if="sheet" class="mp-backdrop lg:hidden" @click="sheet = null" />
    </Transition>
    <Transition name="mp-up">
      <section
        v-if="sheet" ref="sheetEl" class="mp-sheet lg:hidden" role="dialog" :aria-label="sheet === 'group' ? (business ? 'Equipe' : 'Grupo') : 'Mais'"
        :style="sheetStyle()" @pointerdown="onPointerDown" @click.capture="onClickCapture"
      >
        <span class="mp-handle" aria-hidden="true" />
        <p class="mp-sheet-title font-display">{{ sheet === 'group' ? (business ? 'Equipe' : 'Grupo') : 'Mais do projeto' }}</p>
        <div class="mp-grid">
          <RouterLink
            v-for="(l, i) in (sheet === 'group' ? groupLinks : moreLinks)" :key="l.to" :to="l.to" class="mp-link"
            :style="{ '--c': l.color, '--i': i, display: l.hidden ? 'none' : undefined }" @click="sheet = null"
          >
            <span class="mp-link-ic"><AnimatedIcon :name="l.icon" :size="22" /></span>
            <b>{{ l.label }}</b>
            <small>{{ l.hint }}</small>
            <span v-if="l.pro" class="mp-pro">Pro</span>
          </RouterLink>
        </div>
      </section>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useShortcuts } from '@/composables/useShortcuts'
import AnimatedIcon from '@/components/ui/AnimatedIcon.vue'
import { useSheetDrag } from '@/composables/useSheetDrag'
import { useBusinessUi } from '@/composables/useBusinessUi'
import type { Project } from '@/types'

/**
 * Topo do projeto no celular: voltar, nome, prazo e as abas Lista, Quadro,
 * Grupo e Mais (as duas últimas abrem painéis com as outras telas).
 */
const props = defineProps<{ project: Project }>()
const route = useRoute()
const auth = useAuthStore()
const { openPalette } = useShortcuts()
const business = useBusinessUi()
const sheet = ref<'group' | 'more' | null>(null)
const sheetEl = ref<HTMLElement | null>(null)
// Arrastar o painel para baixo fecha (como o painel do +)
const { onPointerDown, onClickCapture, sheetStyle } = useSheetDrag(sheetEl, () => { sheet.value = null })
watch(() => route.path, () => { sheet.value = null })

const base = computed(() => `/projects/${props.project.id}`)
const isLeader = computed(() => props.project.is_owner || props.project.members.some(m => m.id === auth.user?.id && m.role === 'leader'))

interface ProjectLink { to: string; icon: string; label: string; hint: string; color: string; pro: boolean; hidden?: boolean }

const groupLinks = computed<ProjectLink[]>(() => [
  { to: `${base.value}/conversa`, icon: 'notes', label: 'Conversa', hint: business.value ? 'a equipe ao vivo' : 'o grupo ao vivo', color: '#7b4dff', pro: false },
  { to: `${base.value}/members`, icon: 'users', label: 'Membros', hint: business.value ? 'quem está na equipe' : 'quem está no grupo', color: '#0ea5e9', pro: false },
  { to: `${base.value}/raio-x`, icon: 'sparkles', label: 'Raio-X', hint: 'quanto cada um fez', color: '#ff5fa2', pro: false },
  { to: `${base.value}/ideias`, icon: 'crown', label: 'Ideias', hint: business.value ? 'votação da equipe' : 'votação do grupo', color: '#f59e0b', pro: false },
])
const moreLinks = computed<ProjectLink[]>(() => [
  ...(isLeader.value ? [{ to: base.value, icon: 'chart', label: 'Visão geral', hint: 'o projeto todo', color: '#7b4dff', pro: false }] : []),
  { to: `${base.value}/mural`, icon: 'board', label: 'Mural', hint: 'desenhar junto', color: '#ff5fa2', pro: props.project.plan_access?.board === false },
  { to: `${base.value}/ensaio`, icon: 'baton', label: business.value ? 'Treino' : 'Ensaio', hint: 'treinar a apresentação', color: '#22c55e', pro: props.project.plan_access?.rehearsal === false, hidden: true },
  { to: `${base.value}/files`, icon: 'paperclip', label: 'Arquivos', hint: 'fotos e documentos', color: '#0ea5e9', pro: false },
  { to: `${base.value}/notes`, icon: 'notes', label: 'Notas', hint: business.value ? 'textos da equipe' : 'textos do grupo', color: '#a855f7', pro: false },
  { to: `${base.value}/meetings`, icon: 'calendar', label: 'Reuniões', hint: 'encontros marcados', color: '#f59e0b', pro: false },
  ...(isLeader.value ? [{ to: `${base.value}/settings`, icon: 'settings', label: 'Configurações', hint: 'do projeto', color: '#64748b', pro: false }] : []),
])

const activeTab = computed(() => {
  const p = route.path
  if (p.endsWith('/lista')) return 0
  if (p.endsWith('/kanban')) return 1
  if (/\/(conversa|members|raio-x|ideias)$/.test(p)) return 2
  return 3
})

const deadline = computed(() => {
  const d = props.project.deadline
  if (!d) return null
  if (props.project.progress >= 100) return { text: 'Concluído', tone: 'ok' }
  // Dias de calendário (hoje = 0): contar horas arredondava "hoje" para "1 dia"
  const today = new Date().toLocaleDateString('sv-SE')
  const days = Math.round((new Date(`${d.slice(0, 10)}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86_400_000)
  if (days < 0) return { text: `Atrasado há ${-days} dia${days < -1 ? 's' : ''}`, tone: 'bad' }
  if (days === 0) return { text: 'Entrega hoje', tone: 'bad' }
  if (days <= 3) return { text: `Reta final · ${days} dia${days > 1 ? 's' : ''}`, tone: 'hot' }
  return { text: `Entrega em ${days} dias`, tone: '' }
})
</script>

<style scoped>
.mp { margin-bottom: 14px; }
.mp-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.mp-back, .mp-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 13px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); color: rgb(var(--d-200)); }
.mp-back svg, .mp-icon svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.mp-name { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; font-size: 24px; font-weight: 800; line-height: 1.15; color: rgb(var(--ink-strong)); }
.mp-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.mp-chip { padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; color: rgb(var(--d-200)); background: rgb(var(--d-800)); }
.mp-chip.hot { color: #f59e0b; background: rgb(245 158 11 / 0.15); }
.mp-chip.bad { color: #ef4444; background: rgb(239 68 68 / 0.14); }
.mp-chip.ok { color: #22c55e; background: rgb(34 197 94 / 0.14); }

.mp-seg { position: relative; display: grid; grid-template-columns: repeat(4, 1fr); margin-top: 14px; padding: 4px; border-radius: 15px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.mp-seg-glow {
  position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc((100% - 8px) / 4); border-radius: 11px; background: rgb(var(--ink-strong));
  transform: translateX(calc(var(--i) * 100%)); transition: transform 0.4s cubic-bezier(0.34, 1.3, 0.64, 1);
}
.mp-tab { position: relative; z-index: 1; display: grid; place-items: center; min-height: 38px; font-size: 13.5px; font-weight: 700; color: rgb(var(--d-400)); -webkit-tap-highlight-color: transparent; transition: color 0.25s; }
.mp-tab.on { color: rgb(var(--d-950)); }

.mp-backdrop { position: fixed; inset: 0; z-index: 58; background: rgb(0 0 0 / 0.5); backdrop-filter: blur(3px); }
.mp-sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 59; max-width: 560px; margin: 0 auto; max-height: 85vh; overflow-y: auto; overscroll-behavior: contain; touch-action: none; transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  padding: 10px 16px calc(var(--mtb-top) + 18px); border-radius: 26px 26px 0 0;
  background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); border-bottom: 0; box-shadow: 0 -20px 60px -20px rgb(0 0 0 / 0.6);
}
.mp-handle { display: block; width: 42px; height: 5px; margin: 0 auto 12px; border-radius: 999px; background: rgb(var(--d-600)); }
.mp-sheet-title { margin: 0 4px 12px; font-size: 18px; font-weight: 800; color: rgb(var(--ink-strong)); }
.mp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.mp-link {
  position: relative; display: grid; justify-items: start; gap: 2px; padding: 14px; border-radius: 18px; background: rgb(var(--d-800) / 0.7); border: 1px solid rgb(var(--d-700));
  animation: mp-rise 0.45s cubic-bezier(0.22, 1, 0.36, 1) both; animation-delay: calc(var(--i) * 35ms); -webkit-tap-highlight-color: transparent; transition: transform 0.15s;
}
.mp-link:active { transform: scale(0.96); }
.mp-link-ic { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 14px; color: #fff; background: var(--c); box-shadow: 0 10px 20px -10px var(--c); }
.mp-link b { margin-top: 8px; font-size: 14px; color: rgb(var(--ink-strong)); }
.mp-link small { font-size: 11.5px; color: rgb(var(--d-400)); }
.mp-pro { position: absolute; top: 12px; right: 12px; padding: 1px 7px; border-radius: 999px; font-size: 10px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); }
@keyframes mp-rise { from { opacity: 0; transform: translateY(12px); } }
.mp-fade-enter-active, .mp-fade-leave-active { transition: opacity 0.25s; }
.mp-fade-enter-from, .mp-fade-leave-to { opacity: 0; }
.mp-up-enter-active, .mp-up-leave-active { transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1); }
.mp-up-enter-from, .mp-up-leave-to { transform: translateY(100%); }
</style>
