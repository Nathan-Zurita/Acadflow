<template>
  <div class="space-y-6">
    <!-- Topo: o grupo em órbita do projeto -->
    <section class="xr-hero relative overflow-hidden rounded-3xl border border-dark-700/70 bg-dark-900/60 backdrop-blur-xl">
      <span v-if="!business" class="xr-blob xr-blob-1" aria-hidden="true" />
      <span v-if="!business" class="xr-blob xr-blob-2" aria-hidden="true" />
      <div class="relative grid gap-2 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div class="p-6 sm:p-8 lg:pr-0">
          <p class="text-xs font-semibold uppercase tracking-[0.18em] text-accent-400">{{ business ? 'Raio-X da equipe' : 'Raio-X do grupo' }}</p>
          <h1 class="mt-2 font-display text-3xl font-extrabold leading-tight text-strong sm:text-4xl">{{ data?.project.name ?? 'Carregando…' }}</h1>
          <p class="mt-3 max-w-md text-sm leading-relaxed text-dark-400">
            Quanto cada pessoa contribuiu: tarefas concluídas, horas de foco, conversas e arquivos.<template v-if="!business"> Cada membro é um planeta, do tamanho da sua parte.</template>
          </p>

          <!-- Equilíbrio da divisão do trabalho -->
          <div v-if="data?.has_activity" class="mt-6 flex items-center gap-4">
            <div class="xr-gauge" :style="{ '--v': balanceShown }">
              <span class="tabular-nums">{{ Math.round(balanceShown) }}%</span>
            </div>
            <div>
              <p class="text-sm font-semibold text-strong">{{ balanceTitle }}</p>
              <p class="text-xs text-dark-400">{{ balanceText }}</p>
            </div>
          </div>

          <div class="mt-6 flex flex-wrap gap-2">
            <button type="button" class="btn-primary" :disabled="!data?.has_activity || saving" @click="share">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" /></svg>
              {{ saving ? 'Gerando…' : canShare ? (business ? 'Enviar para a equipe' : 'Mandar no grupo') : 'Baixar imagem' }}
            </button>
            <button v-if="canShare" type="button" class="btn-secondary" :disabled="!data?.has_activity || saving" @click="download">Baixar imagem</button>
            <!-- Folha em PDF para entregar ao professor (Pro) -->
            <RouterLink :to="`/projects/${route.params.id}/relatorio`" class="btn-secondary">
              {{ business ? 'Relatório de contribuição' : 'Relatório para o professor' }}
              <span v-if="reportLocked" class="xr-pro">Pro</span>
            </RouterLink>
          </div>
        </div>

        <!-- Visual Business: a parte de cada um em barras, no lugar do universo 3D -->
        <div v-if="business && data && data.has_activity" class="xr-biz" aria-label="Parte de cada pessoa">
          <p class="xr-biz-k">Parte de cada pessoa</p>
          <ul>
            <li v-for="m in data.members" :key="m.id">
              <button type="button" class="xr-biz-row" :aria-label="`${m.name}: ${m.share}%. Ver detalhes`" @click="focusMember(m.id)">
                <UserAvatar :user="m" class="h-8 w-8 shrink-0 rounded-full text-[12px]" />
                <span class="min-w-0 flex-1">
                  <span class="xr-biz-name">{{ m.name }}</span>
                  <span class="xr-biz-track" aria-hidden="true"><i :style="{ width: `${m.share}%` }" /></span>
                </span>
                <b class="tabular-nums">{{ m.share }}%</b>
              </button>
            </li>
          </ul>
          <p class="xr-biz-foot">Projeto {{ data.project.progress }}% concluído</p>
        </div>
        <UniverseView
          v-else-if="data && data.has_activity"
          class="h-[340px] sm:h-[420px] lg:h-[460px]"
          :projects="planets" :overall="data.project.progress / 100"
          sun-label="do projeto concluído"
          hint="Clique num planeta para ver a pessoa"
          :pick="focusMember"
          @hover="id => (hovered = id)"
        />
        <div v-else-if="loading" class="m-6 h-[300px] rounded-2xl bg-dark-800/50 animate-pulse" />
      </div>
    </section>

    <!-- Ninguém fez nada ainda -->
    <div v-if="data && !data.has_activity" class="card">
      <EmptyState
        :title="business ? 'O raio-x aparece quando a equipe começar' : 'O raio-x aparece quando o grupo começar'"
        description="Conclua tarefas, use o modo foco e comente nas tarefas. A parte de cada um vai aparecendo aqui."
      >
        <template #action>
          <RouterLink :to="`/projects/${projectId}/kanban`" class="btn-primary">Ir para o Kanban</RouterLink>
        </template>
      </EmptyState>
    </div>

    <!-- Um cartão por membro -->
    <div v-if="data?.has_activity" class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 stagger-in">
      <article
        v-for="(m, i) in data.members" :key="m.id" :ref="el => { cardEls[m.id] = el as HTMLElement | null }"
        data-tilt class="card card-glow xr-card relative overflow-hidden"
        :class="{ 'xr-hot': hovered === m.id, 'xr-picked': picked === m.id }"
        :style="{ '--c1': colorOf(i)[0], '--c2': colorOf(i)[1] }"
        @pointerenter="hovered = m.id" @pointerleave="hovered = null"
      >
        <div class="flex items-start gap-3">
          <span class="xr-rank">{{ i + 1 }}</span>
          <UserAvatar :user="m" class="h-11 w-11 rounded-full border-2 border-dark-800 text-sm font-semibold" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-semibold text-strong">{{ m.name }}</p>
            <span class="xr-persona" :class="`xr-${m.persona.key}`" :title="m.persona.desc">{{ m.persona.title }}</span>
          </div>
          <p class="font-display text-3xl font-extrabold tabular-nums text-strong">{{ Math.round(shown[m.id] ?? 0) }}%</p>
        </div>

        <div class="mt-4 h-2 overflow-hidden rounded-full bg-dark-700/70">
          <div class="xr-bar h-full rounded-full" :style="{ width: `${shown[m.id] ?? 0}%` }" />
        </div>

        <dl class="mt-4 grid grid-cols-4 gap-2 text-center">
          <div class="xr-stat"><dt>Concluídas</dt><dd>{{ m.done }}</dd></div>
          <div class="xr-stat"><dt>No prazo</dt><dd>{{ m.dated_done ? `${Math.round(m.on_time / m.dated_done * 100)}%` : '—' }}</dd></div>
          <div class="xr-stat"><dt>Foco</dt><dd>{{ focusLabel(m.focus_minutes) }}</dd></div>
          <div class="xr-stat"><dt>Conversas</dt><dd>{{ m.comments }}</dd></div>
        </dl>
        <p class="mt-3 text-xs text-dark-500">
          {{ m.persona.desc }}<template v-if="m.overdue"> · {{ m.overdue }} atrasada{{ m.overdue > 1 ? 's' : '' }}</template><template v-if="m.files"> · {{ m.files }} arquivo{{ m.files > 1 ? 's' : '' }}</template>
        </p>
      </article>
    </div>

    <!-- Como a conta é feita -->
    <details v-if="data?.has_activity" class="card text-sm text-dark-400">
      <summary class="cursor-pointer font-semibold text-dark-200">Como a parte de cada um é calculada</summary>
      <p class="mt-3 leading-relaxed">
        Cada tarefa concluída vale pontos (tarefas urgentes valem mais, e quando duas pessoas dividem uma tarefa, os pontos são divididos).
        Somam também as horas no modo foco, os comentários nas tarefas, os arquivos enviados e as tarefas criadas. Tarefas atrasadas em aberto
        tiram pontos. A porcentagem é a parte de cada um no total {{ business ? 'da equipe' : 'do grupo' }}. O equilíbrio é 100% quando todo mundo fez o mesmo tanto.
      </p>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { projectsApi, type GroupXray } from '@/api/projects'
import UniverseView from '@/components/orb/UniverseView.vue'
import type { UniverseProject } from '@/components/orb/universe'
import { renderXrayImage } from '@/components/orb/xrayImage'
import EmptyState from '@/components/ui/EmptyState.vue'
import UserAvatar from '@/components/ui/UserAvatar.vue'
import { useToast } from '@/composables/useToast'
import { useProjectsStore } from '@/stores/projects'
import { useBusinessUi } from '@/composables/useBusinessUi'

const route = useRoute()
const projects = useProjectsStore()
// Relatório para o professor é do Pro (plano do dono do grupo)
const reportLocked = computed(() => projects.currentProject?.plan_access?.report === false)
// Visual Business (plano do dono): sem universo 3D nem manchas de luz
const business = useBusinessUi()
const toast = useToast()
const projectId = Number(route.params.id)
const data = ref<GroupXray | null>(null)
const loading = ref(true)
const hovered = ref<number | null>(null)
const picked = ref<number | null>(null)
const cardEls: Record<number, HTMLElement | null> = {}

const COLORS: [string, string][] = [
  ['#7b4dff', '#ff5fa2'], ['#3ec7ff', '#7b4dff'], ['#ffb547', '#ff5fa2'],
  ['#22c55e', '#3ec7ff'], ['#ff5fa2', '#ffb547'], ['#a78bfa', '#3ec7ff'],
]
const colorOf = (i: number) => COLORS[i % COLORS.length]

// Cada membro vira um planeta: tamanho = parte no trabalho, anel = a mesma
// parte, cor = alerta (modo avião / atrasado), luas = horas de foco
const planets = computed<UniverseProject[]>(() => (data.value?.members ?? []).map(m => ({
  id: m.id,
  name: m.name.split(' ')[0],
  progress: m.share,
  tasks: Math.round(m.share / 3),
  risk: m.persona.key === 'aviao' ? 'high' : m.persona.key === 'correndo' ? 'medium' : 'low',
  moons: Math.min(3, Math.ceil(m.focus_minutes / 60)),
})))

const focusLabel = (min: number) => (min >= 60 ? `${Math.round(min / 6) / 10}h` : `${min}min`)

/* Números que sobem até o valor (porcentagens e equilíbrio) */
const shown = reactive<Record<number, number>>({})
const balanceShown = ref(0)
function countUp() {
  const d = data.value
  if (!d) return
  // Visual Business: os números aparecem prontos, sem a contagem subindo
  if (business.value) { for (const m of d.members) shown[m.id] = m.share; balanceShown.value = d.balance; return }
  const t0 = performance.now(), dur = 1200
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3)
    for (const m of d.members) shown[m.id] = m.share * e
    balanceShown.value = d.balance * e
    if (k < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

const balanceTitle = computed(() => {
  const b = data.value?.balance ?? 0
  if (b >= 85) return 'Trabalho bem dividido'
  if (b >= 60) return 'Divisão razoável'
  if (b >= 35) return business.value ? 'Alguém está carregando a equipe' : 'Alguém está carregando o grupo'
  return 'Uma pessoa está fazendo quase tudo'
})
const balanceText = computed(() => {
  const top = data.value?.members[0]
  return top ? `${top.name.split(' ')[0]} tem a maior parte: ${top.share}%.` : ''
})

function focusMember(id: number) {
  picked.value = id
  cardEls[id]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  setTimeout(() => { if (picked.value === id) picked.value = null }, 1800)
}

/* Imagem para mandar no grupo */
const saving = ref(false)
const canShare = typeof navigator !== 'undefined' && 'canShare' in navigator
async function makeFile(): Promise<File | null> {
  if (!data.value) return null
  const blob = await renderXrayImage(data.value, business.value)
  return new File([blob], 'acadflow-raio-x.png', { type: 'image/png' })
}
async function download() {
  saving.value = true
  try {
    const file = await makeFile()
    if (!file) return
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url; a.download = file.name; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  } catch {
    toast.error('Não foi possível gerar a imagem.')
  } finally {
    saving.value = false
  }
}
async function share() {
  if (!canShare) return download()
  saving.value = true
  try {
    const file = await makeFile()
    if (file && navigator.canShare({ files: [file] })) {
      await navigator.share(business.value
        ? { files: [file], title: 'Raio-X da equipe', text: `Raio-X da equipe no AcadFlow: ${data.value?.project.name}. acadflow.online` }
        : { files: [file], title: 'Raio-X do grupo', text: `Raio-X do grupo no AcadFlow: ${data.value?.project.name}. acadflow.online` })
    } else {
      await download()
    }
  } catch { /* compartilhamento cancelado */ } finally {
    saving.value = false
  }
}

onMounted(async () => {
  try {
    data.value = (await projectsApi.xray(projectId)).data
    requestAnimationFrame(countUp)
  } catch {
    toast.error('Não foi possível montar o raio-x agora.')
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.xr-pro { margin-left: 6px; padding: 1px 7px; border-radius: 999px; font-size: 10px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); }
.xr-blob { position: absolute; border-radius: 9999px; filter: blur(70px); pointer-events: none; opacity: 0.3; }
.xr-blob-1 { width: 420px; height: 420px; right: -80px; top: -140px; background: rgb(var(--accent-500)); }
.xr-blob-2 { width: 320px; height: 320px; left: -120px; bottom: -160px; background: #ff5fa2; opacity: 0.18; }
:global(html[data-theme="light"] .xr-hero) { background: rgb(255 255 255 / 0.62); border-color: rgb(255 255 255 / 0.9); box-shadow: 0 30px 60px -34px rgb(60 30 140 / 0.35); }
:global(html[data-theme="light"] .xr-hero .xr-blob) { opacity: 0.16; }
/* Visual Business: parte de cada um em barras */
.xr-biz { padding: 24px; align-self: center; }
@media (min-width: 1024px) { .xr-biz { padding: 32px 32px 32px 8px; } }
.xr-biz-k { margin-bottom: 10px; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--d-400)); }
.xr-biz ul { display: grid; gap: 4px; }
.xr-biz-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 8px 10px; border-radius: 12px; text-align: left; transition: background-color 0.15s; }
.xr-biz-row:hover { background: rgb(var(--d-800) / 0.7); }
.xr-biz-row b { min-width: 3rem; text-align: right; font-size: 15px; font-weight: 800; color: rgb(var(--ink-strong)); }
.xr-biz-name { display: block; font-size: 13.5px; font-weight: 600; color: rgb(var(--ink-strong)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.xr-biz-track { display: block; margin-top: 5px; height: 6px; border-radius: 99px; overflow: hidden; background: rgb(var(--d-700)); }
.xr-biz-track i { display: block; height: 100%; border-radius: inherit; background: rgb(var(--accent-500)); }
.xr-biz-foot { margin-top: 12px; font-size: 12.5px; color: rgb(var(--d-400)); }

/* Medidor do equilíbrio */
.xr-gauge {
  position: relative; display: grid; place-items: center; width: 4.5rem; height: 4.5rem; border-radius: 9999px; flex: 0 0 auto;
  background: conic-gradient(from -90deg, #7b4dff, #ff5fa2 calc(var(--v) * 1%), rgb(var(--d-700) / 0.7) 0);
}
.xr-gauge::before { content: ''; position: absolute; inset: 6px; border-radius: inherit; background: rgb(var(--d-900)); }
.xr-gauge span { position: relative; font-weight: 800; font-size: 1rem; color: rgb(var(--ink-strong)); }

/* Cartão do membro */
.xr-card { transition-property: rotate, scale, border-color, box-shadow; }
.xr-card.xr-hot { border-color: color-mix(in srgb, var(--c1) 60%, transparent); }
.xr-card.xr-picked { animation: xr-pick 1.6s ease-out; }
@keyframes xr-pick { 0%, 40% { box-shadow: 0 0 0 3px var(--c1), 0 24px 50px -20px var(--c1); } 100% { box-shadow: none; } }
.xr-rank {
  display: grid; place-items: center; width: 1.6rem; height: 1.6rem; border-radius: 0.5rem; flex: 0 0 auto; margin-top: 0.6rem;
  font-size: 12px; font-weight: 800; color: #fff; background: linear-gradient(135deg, var(--c1), var(--c2));
}
.xr-bar { background: linear-gradient(90deg, var(--c1), var(--c2)); box-shadow: 0 0 14px -2px var(--c1); }
.xr-persona {
  display: inline-block; margin-top: 0.2rem; padding: 0.1rem 0.5rem; border-radius: 999px; font-size: 11px; font-weight: 700;
  color: rgb(var(--accent-300)); background: rgb(var(--accent-500) / 0.14); border: 1px solid rgb(var(--accent-500) / 0.25);
}
.xr-persona.xr-motor { color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); border-color: transparent; }
.xr-persona.xr-prazo { color: #34d399; background: rgb(16 185 129 / 0.14); border-color: rgb(16 185 129 / 0.3); }
.xr-persona.xr-correndo { color: #fbbf24; background: rgb(245 158 11 / 0.14); border-color: rgb(245 158 11 / 0.3); }
.xr-persona.xr-aviao { color: #f87171; background: rgb(239 68 68 / 0.12); border-color: rgb(239 68 68 / 0.3); }
.xr-stat { border-radius: 0.6rem; padding: 0.4rem 0.2rem; background: rgb(var(--d-900) / 0.5); }
.xr-stat dt { font-size: 10.5px; color: rgb(var(--d-500)); }
.xr-stat dd { margin-top: 0.1rem; font-size: 14px; font-weight: 700; color: rgb(var(--ink-strong)); font-variant-numeric: tabular-nums; }
</style>
