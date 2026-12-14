<template>
  <div class="rh-page">
    <!-- Celular, durante o ensaio: relógio grande no centro e botões enormes embaixo -->
    <section v-if="mobileLive && live" class="rh-m" :class="[`m-${ringMood}`, { paused: !!live.paused_at, biz: business }]" :aria-label="business ? 'Treino em andamento' : 'Ensaio em andamento'">
      <div class="rh-m-top">
        <button type="button" class="rh-m-icon" aria-label="Voltar" @click="goBack">
          <svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <span class="rh-m-chip">{{ business ? 'Treino' : 'Ensaio' }} · {{ Math.min(cur.i + 1, speakers.length) }} de {{ speakers.length }}</span>
        <button type="button" class="rh-m-end" :disabled="busy" @click="act('stop')">Terminar</button>
      </div>

      <!-- Relógio no meio do espaço que sobra -->
      <div class="rh-m-main">
        <div class="rh-m-ring" :class="{ warn: remaining <= 10 && remaining > 0 && cur.k <= 1, over: cur.k > 1 }" :style="{ '--p': ringPct }" role="timer">
          <div class="rh-m-ring-in">
            <span v-if="current && current.user_id === meId && !cur.finished" class="rh-you">Sua vez</span>
            <b class="rh-m-time font-display" :class="{ long: ringTime.length > 5 }">{{ ringTime }}</b>
            <span class="rh-m-who">{{ ringLabel }}</span>
          </div>
        </div>

        <p class="rh-m-next">
          <template v-if="cur.finished">{{ business ? 'Todo mundo falou. Fechando o treino…' : 'Todo mundo falou. Fechando o ensaio…' }}</template>
          <template v-else-if="cur.k > 1 && !data?.plan.auto">Passou do tempo, passe a vez quando terminar</template>
          <template v-else-if="next">Depois: <b>{{ firstName(next.user_id) }}</b><template v-if="next.topic"> · {{ next.topic }}</template></template>
          <template v-else>Última parte</template>
        </p>
      </div>

      <ol ref="peopleEl" class="rh-m-people" aria-label="Ordem de quem fala">
        <li
          v-for="(s, i) in speakers" :key="`${s.user_id}-${i}`" class="rh-m-sp"
          :class="{ done: i < cur.i, on: i === cur.i && !cur.finished, me: s.user_id === meId }"
        >
          <i>
            <svg v-if="i < cur.i" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10" /></svg>
            <UserAvatar v-else-if="business" :user="memberOf(s.user_id)" class="h-full w-full rounded-full text-[15px]" />
            <template v-else>{{ firstName(s.user_id).charAt(0).toUpperCase() }}</template>
          </i>
          <span>{{ s.user_id === meId ? 'Você' : firstName(s.user_id) }}</span>
        </li>
      </ol>

      <div class="rh-m-actions">
        <button
          type="button" class="rh-m-pause" :disabled="busy || cur.finished" :aria-label="live.paused_at ? 'Continuar' : 'Pausar'"
          @click="act(live.paused_at ? 'resume' : 'pause')"
        >
          <svg v-if="live.paused_at" viewBox="0 0 24 24" class="fill"><path d="M8 5v14l11-7z" /></svg>
          <svg v-else viewBox="0 0 24 24" class="fill"><rect x="6" y="5" width="4" height="14" rx="1.2" /><rect x="14" y="5" width="4" height="14" rx="1.2" /></svg>
        </button>
        <button type="button" class="rh-m-next-btn" :disabled="busy || cur.finished" @click="act('next')">
          {{ next ? 'Passar a vez' : 'Encerrar a última parte' }}
          <svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
        </button>
      </div>
    </section>

    <div v-show="!mobileLive" class="space-y-5">
    <!-- Cabeçalho -->
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="font-display text-2xl font-extrabold tracking-tight text-strong">{{ business ? 'Treino da apresentação' : 'Ensaio da apresentação' }}</h1>
        <p class="text-sm text-dark-400">{{ business ? 'Definam a ordem e o tempo de cada pessoa. No treino, a vez passa sozinha quando o tempo acaba, e toda a equipe vê o mesmo relógio.' : 'Combinem a ordem e o tempo de cada um. No ensaio, o bastão passa sozinho quando o tempo acaba, e todo mundo vê o mesmo relógio.' }}</p>
      </div>
      <span v-if="data" class="rh-total">Total combinado: <strong>{{ fmt(totalPlanned) }}</strong></span>
    </div>

    <!-- Palco -->
    <section class="rh-stage card !p-0" :class="{ biz: business }">
      <!-- Visual Business: quem fala agora + ordem com foto/iniciais e tempos -->
      <div v-if="business" class="rb">
        <div class="rb-now" :class="[`m-${moodOf(cur.k)}`, { paused: live?.paused_at, over: cur.k > 1 }]" role="timer">
          <template v-if="live && !cur.finished && current">
            <p class="rb-k">{{ live.paused_at ? 'Pausado' : 'Falando agora' }}</p>
            <div class="rb-who">
              <UserAvatar :user="memberOf(current.user_id)" class="h-11 w-11 shrink-0 rounded-full text-base" />
              <div class="min-w-0">
                <p class="rb-name">{{ nameOf(current.user_id) }}<span v-if="current.user_id === meId" class="rb-you">Você</span></p>
                <p v-if="current.topic" class="rb-topic">{{ current.topic }}</p>
              </div>
            </div>
            <p class="rb-time tabular-nums">{{ cur.k > 1 ? `+${fmt(cur.t - current.seconds)}` : fmt(remaining) }}</p>
            <p class="rb-sub">
              <template v-if="cur.k > 1">Passou do tempo{{ data?.plan.auto ? '' : ', passe a vez quando terminar' }}</template>
              <template v-else>de {{ fmt(current.seconds) }} combinados</template>
              <template v-if="next"> · Depois: {{ firstName(next.user_id) }}</template>
              <template v-else> · Última parte</template>
            </p>
          </template>
          <template v-else>
            <p class="rb-k">{{ live ? 'Encerrando' : 'Treino parado' }}</p>
            <p class="rb-idle">{{ speakers.length ? `${speakers.length} ${speakers.length === 1 ? 'parte' : 'partes'} · ${fmt(totalPlanned)} no total` : 'Monte a ordem de quem fala abaixo.' }}</p>
          </template>
        </div>

        <ol class="rb-list" aria-label="Ordem das falas">
          <li
            v-for="(s, i) in speakers" :key="`${s.user_id}-${i}`" class="rb-row"
            :class="{ on: live && i === cur.i && !cur.finished, done: live && i < cur.i }"
            :aria-current="live && i === cur.i && !cur.finished ? 'step' : undefined"
          >
            <span class="rb-n tabular-nums">{{ i + 1 }}</span>
            <UserAvatar :user="memberOf(s.user_id)" class="h-8 w-8 shrink-0 rounded-full text-[12px]" />
            <span class="min-w-0 flex-1">
              <b>{{ nameOf(s.user_id) }}<template v-if="s.user_id === meId"> (você)</template></b>
              <span v-if="s.topic" class="rb-row-topic">{{ s.topic }}</span>
            </span>
            <span v-if="live && i === cur.i && !cur.finished" class="rb-state on">Falando</span>
            <span v-else-if="live && i < cur.i" class="rb-state done">Concluído</span>
            <span class="rb-row-time tabular-nums">{{ live && i < cur.i ? `${fmt(cur.done[i] ?? 0)} / ${fmt(s.seconds)}` : fmt(s.seconds) }}</span>
          </li>
        </ol>
        <p v-if="!speakers.length && loaded" class="rb-empty">Ninguém na ordem ainda. Adicione as pessoas abaixo.</p>
      </div>

      <div v-else ref="stageEl" class="rh-canvas h-[360px] sm:h-[430px]">
        <!-- Nome de cada um embaixo do pedestal -->
        <div
          v-for="(s, i) in speakers" :key="`${s.user_id}-${i}`" :ref="el => { labelEls[i] = el as HTMLElement | null }"
          class="rh-name" :class="{ active: live && cur.i === i && !cur.finished, done: live && i < cur.i, me: s.user_id === meId }"
        >
          <strong>{{ firstName(s.user_id) }}</strong>
          <span v-if="s.topic" class="rh-name-topic">{{ s.topic }}</span>
          <span class="rh-name-time">{{ live && i < cur.i ? fmt(cur.done[i] ?? 0) : fmt(s.seconds) }}</span>
        </div>

        <!-- Cronômetro de quem fala -->
        <div v-if="live && !cur.finished && current" class="rh-hud" :class="[`m-${moodOf(cur.k)}`, { paused: live.paused_at, over: cur.k > 1, warn: remaining <= 10 && remaining > 0 }]">
          <p class="rh-hud-who">
            <span v-if="current.user_id === meId" class="rh-you">Sua vez</span>
            {{ firstName(current.user_id) }}<template v-if="current.topic"> · {{ current.topic }}</template>
          </p>
          <p class="rh-hud-time">{{ cur.k > 1 ? `+${fmt(cur.t - current.seconds)}` : fmt(remaining) }}</p>
          <p class="rh-hud-sub">
            <template v-if="live.paused_at">Pausado</template>
            <template v-else-if="cur.k > 1">Passou do tempo{{ data?.plan.auto ? '' : ', passe a vez quando terminar' }}</template>
            <template v-else-if="next">Depois: {{ firstName(next.user_id) }}</template>
            <template v-else>Última parte</template>
          </p>
        </div>
        <p v-if="!speakers.length && loaded" class="rh-empty">Ninguém na ordem ainda. Adicione as pessoas aí embaixo.</p>
      </div>

      <!-- Linha do ensaio: um pedaço por pessoa, do tamanho do tempo dela -->
      <div class="rh-bar" aria-hidden="true">
        <span
          v-for="(s, i) in speakers" :key="i" class="rh-seg" :class="{ done: live && i < cur.i, active: live && i === cur.i && !cur.finished }"
          :style="{ flexGrow: s.seconds }"
        >
          <i :style="{ width: `${segFill(i) * 100}%` }" />
        </span>
      </div>

      <!-- Controles -->
      <div class="rh-ctrl flex flex-wrap items-center gap-2 border-t border-dark-700/70 p-4 sm:p-5">
        <template v-if="!live">
          <button type="button" class="btn-primary" :disabled="busy || !speakers.length" @click="act('start')">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            {{ business ? 'Começar treino' : 'Começar ensaio' }}
          </button>
          <span class="text-xs text-dark-500">{{ business ? 'Toda a equipe que estiver nesta tela vê ao vivo.' : 'Todo mundo do grupo que estiver nesta tela vê ao vivo.' }}</span>
        </template>
        <template v-else>
          <button type="button" class="btn-primary" :disabled="busy" title="Passar a vez (seta para a direita)" @click="act('next')">
            {{ next ? `Passar para ${firstName(next.user_id)}` : 'Encerrar a última parte' }}
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
          </button>
          <button type="button" class="btn-secondary" :disabled="busy" title="Pausar ou continuar (espaço)" @click="act(live.paused_at ? 'resume' : 'pause')">
            {{ live.paused_at ? 'Continuar' : 'Pausar' }}
          </button>
          <button type="button" class="btn-secondary ml-auto" :disabled="busy" @click="act('stop')">{{ business ? 'Terminar treino' : 'Terminar ensaio' }}</button>
        </template>
      </div>
    </section>

    <div class="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
      <!-- Ordem e tempos -->
      <section class="card space-y-4">
        <div class="rh-order-head flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-display text-lg font-extrabold text-strong">Ordem de quem fala</h2>
            <p class="text-xs text-dark-500">{{ live ? (business ? 'Para mudar, termine o treino.' : 'Para mudar, termine o ensaio.') : 'Mudou aqui, mudou para todo mundo.' }}</p>
          </div>
          <label class="rh-toggle">
            <input v-model="plan.auto" type="checkbox" :disabled="!!live" @change="queueSave">
            <span>Passar a vez sozinho quando o tempo acabar</span>
          </label>
        </div>

        <ol class="space-y-2">
          <li v-for="(s, i) in speakers" :key="i" class="rh-row" :class="{ locked: live }">
            <span class="rh-n">{{ i + 1 }}</span>
            <select v-model.number="s.user_id" class="input rh-who" :disabled="!!live" :aria-label="`Quem fala na parte ${i + 1}`" @change="queueSave">
              <option v-for="m in data?.members ?? []" :key="m.id" :value="m.id">{{ m.name }}</option>
            </select>
            <input v-model="s.topic" class="input rh-topic" maxlength="80" placeholder="Parte (introdução, resultados…)" :disabled="!!live" @input="queueSave">
            <div class="rh-time">
              <button type="button" :disabled="!!live || s.seconds <= 15" aria-label="Menos 15 segundos" @click="bump(s, -15)">−</button>
              <span>{{ fmt(s.seconds) }}</span>
              <button type="button" :disabled="!!live || s.seconds >= 3600" aria-label="Mais 15 segundos" @click="bump(s, 15)">+</button>
            </div>
            <div class="rh-move">
              <button type="button" :disabled="!!live || i === 0" aria-label="Subir" @click="move(i, -1)"><svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6" /></svg></button>
              <button type="button" :disabled="!!live || i === speakers.length - 1" aria-label="Descer" @click="move(i, 1)"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg></button>
              <button type="button" class="del" :disabled="!!live || speakers.length <= 1" aria-label="Tirar da ordem" @click="removeAt(i)"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
            </div>
          </li>
        </ol>

        <div class="rh-foot flex flex-wrap items-center gap-2">
          <button type="button" class="btn-secondary rh-add" :disabled="!!live || speakers.length >= 20" @click="addSpeaker">+ Adicionar parte</button>
          <!-- No computador "display: contents" (fica tudo na mesma linha); no celular vira um bloco só -->
          <div class="rh-split">
            <span class="ml-auto text-xs text-dark-400">Tempo total</span>
            <input v-model.number="totalMinutes" type="number" inputmode="numeric" min="1" max="180" class="input w-20 text-center" :disabled="!!live" aria-label="Tempo total em minutos">
            <span class="text-xs text-dark-400">min</span>
            <button type="button" class="btn-secondary" :disabled="!!live || !speakers.length || !totalMinutes" @click="splitEvenly">Dividir igual</button>
          </div>
        </div>
      </section>

      <!-- Último ensaio -->
      <section class="card space-y-3">
        <h2 class="font-display text-lg font-extrabold text-strong">{{ business ? 'Último treino' : 'Último ensaio' }}</h2>
        <template v-if="data?.last">
          <p class="text-sm text-dark-400">
            Durou <strong class="text-strong">{{ fmt(data.last.total) }}</strong> de {{ fmt(lastPlanned) }} combinados
            <span :class="data.last.total > lastPlanned ? 'text-red-400' : 'text-emerald-400'">({{ diffText(data.last.total - lastPlanned) }})</span>
          </p>
          <ul class="space-y-2.5">
            <li v-for="(r, i) in data.last.speakers" :key="i">
              <div class="flex items-baseline justify-between gap-2 text-sm">
                <span class="truncate text-strong"><strong>{{ firstName(r.user_id) }}</strong><span v-if="r.topic" class="text-dark-400"> · {{ r.topic }}</span></span>
                <span v-if="r.actual === null" class="shrink-0 text-xs text-dark-500">não chegou a falar</span>
                <span v-else class="shrink-0 text-xs" :class="r.actual > r.planned + 5 ? 'text-red-400' : r.actual < r.planned - 15 ? 'text-amber-300' : 'text-emerald-400'">
                  {{ fmt(r.actual) }} / {{ fmt(r.planned) }}
                </span>
              </div>
              <div class="rh-cmp"><i :style="{ width: `${Math.min(100, ((r.actual ?? 0) / Math.max(r.planned, r.actual ?? 0, 1)) * 100)}%` }" :class="{ over: (r.actual ?? 0) > r.planned }" /></div>
            </li>
          </ul>
        </template>
        <p v-else class="text-sm text-dark-500">{{ business ? 'Quando a equipe terminar um treino, o tempo de cada pessoa aparece aqui para comparar com o combinado.' : 'Quando vocês terminarem um ensaio, o tempo de cada um aparece aqui para comparar com o combinado.' }}</p>
      </section>
    </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useIsMobile } from '@/components/mobile/useIsMobile'
import { rehearsalApi, type RehearsalAction, type RehearsalData, type RehearsalLive, type RehearsalSpeaker } from '@/api/projects'
import { RehearsalStage, type StageLabel } from '@/components/orb/rehearsal'
import { MASCOT_KINDS, type MascotKind } from '@/components/orb/mascotRigs'
import { confetti } from '@/components/orb/confetti'
import { useProjectPresence } from '@/composables/useProjectPresence'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'
import { useBusinessUi } from '@/composables/useBusinessUi'
import UserAvatar from '@/components/ui/UserAvatar.vue'

/**
 * Ensaio da apresentação: a ordem e o tempo de cada um ficam salvos no
 * projeto; no ensaio, o relógio é o do servidor (cada tela acerta a diferença
 * do próprio relógio) e quem fala agora sai das contas, então todo mundo vê o
 * mesmo tempo. Quem age (passar, pausar…) avisa os colegas na hora.
 */
const route = useRoute()
const toast = useToast()
const projectId = Number(route.params.id)
const presence = useProjectPresence(projectId)
const meId = useAuthStore().user?.id

const data = ref<RehearsalData | null>(null)
const loaded = ref(false)
const busy = ref(false)
const plan = reactive<RehearsalData['plan']>({ auto: true, speakers: [] })
const totalMinutes = ref(10)
let offset = 0 // hora do servidor − hora daqui
const nowMs = ref(Date.now())

const speakers = computed(() => plan.speakers)
const live = computed(() => data.value?.live ?? null)
const totalPlanned = computed(() => plan.speakers.reduce((s, x) => s + x.seconds, 0))
const lastPlanned = computed(() => data.value?.last?.speakers.reduce((s, x) => s + x.planned, 0) ?? 0)
const nameOf = (id: number) => data.value?.members.find(m => m.id === id)?.name ?? 'Alguém'
const firstName = (id: number) => nameOf(id).split(' ')[0]
// Visual Business: sem palco 3D; a lista mostra foto (ou iniciais) de cada um
const business = useBusinessUi()
const memberOf = (id: number) => data.value?.members.find(m => m.id === id) ?? { name: nameOf(id), avatar: null }
const fmt = (s: number) => { const v = Math.max(0, Math.round(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}` }
const diffText = (d: number) => (Math.abs(d) < 1 ? 'no tempo certinho' : d > 0 ? `${fmt(d)} a mais` : `${fmt(-d)} a menos`)
const moodOf = (k: number) => (k < 0.75 ? 'ok' : k < 0.92 ? 'warn' : 'late')

/** Mesmo cálculo do servidor: quem fala agora, há quanto tempo e o que já foi falado. */
function derive(l: RehearsalLive | null, now: number) {
  const secs = plan.speakers.map(s => s.seconds)
  if (!l) return { i: -1, t: 0, done: [] as number[], k: 0, finished: false }
  let i = l.index, t = ((l.paused_at ?? now) - l.base_at) / 1000
  const done = [...l.done]
  while (plan.auto && i < secs.length && t >= secs[i]) { done.push(secs[i]); t -= secs[i]; i++ }
  t = Math.max(0, t)
  const finished = i >= secs.length
  return { i, t, done, k: finished ? 1 : t / secs[i], finished }
}
const cur = computed(() => derive(live.value, nowMs.value))
const current = computed<RehearsalSpeaker | null>(() => plan.speakers[cur.value.i] ?? null)
const next = computed<RehearsalSpeaker | null>(() => plan.speakers[cur.value.i + 1] ?? null)
const remaining = computed(() => (current.value ? Math.ceil(current.value.seconds - cur.value.t) : 0))
function segFill(i: number) {
  if (!live.value) return 0
  if (i < cur.value.i) return 1
  return i === cur.value.i ? Math.min(1, cur.value.k) : 0
}

/* ── celular durante o ensaio ───────────────────────────────────── */
const router = useRouter()
const isMobile = useIsMobile()
/** Celular com ensaio rolando: troca o palco 3D pelo relógio grande. */
const mobileLive = computed(() => isMobile.value && !!live.value)
/** Quanto do anel ainda está aceso (o tempo que falta de quem fala), de 0 a 100. */
const ringPct = computed(() => (cur.value.finished ? 0 : cur.value.k > 1 ? 100 : Math.round((1 - cur.value.k) * 1000) / 10))
const ringMood = computed(() => (cur.value.k > 1 ? 'late' : moodOf(cur.value.k)))
const ringTime = computed(() => {
  if (cur.value.finished || !current.value) return '0:00'
  return cur.value.k > 1 ? `+${fmt(cur.value.t - current.value.seconds)}` : fmt(remaining.value)
})
const ringLabel = computed(() => {
  if (cur.value.finished) return business.value ? 'Fim do treino' : 'Fim do ensaio'
  if (live.value?.paused_at) return 'Pausado'
  if (!current.value) return ''
  const who = current.value.user_id === meId ? 'Você está falando' : `${firstName(current.value.user_id)} falando`
  return current.value.topic ? `${who} · ${current.value.topic}` : who
})
const peopleEl = ref<HTMLElement | null>(null)
// Quem fala agora fica no meio da fileira de avatares
watch(() => cur.value.i, async () => {
  if (!mobileLive.value) return
  await nextTick()
  const box = peopleEl.value, el = box?.querySelector<HTMLElement>('.rh-m-sp.on')
  if (box && el) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' })
})
// Celular: vibra quando faltam 10 segundos
watch(remaining, (r, prev) => {
  if (!mobileLive.value || live.value?.paused_at || cur.value.finished || cur.value.k > 1) return
  if (prev > 10 && r <= 10 && r > 0) navigator.vibrate?.([70, 60, 70])
})
// Durante o ensaio no celular, o topo do projeto (nome, abas) sai: a tela fica só com o relógio
watch(mobileLive, m => document.documentElement.classList.toggle('rh-live', m), { immediate: true })
onUnmounted(() => document.documentElement.classList.remove('rh-live'))
function goBack() {
  if (window.history.state?.back) router.back()
  else void router.push(`/projects/${projectId}`)
}

/* ── 3D ─────────────────────────────────────────────────────────── */
const stageEl = ref<HTMLElement | null>(null)
const stage = shallowRef<RehearsalStage | null>(null)
const labelEls: (HTMLElement | null)[] = []
function placeLabels(list: StageLabel[]) {
  for (const l of list) {
    const el = labelEls[l.i]
    if (el) el.style.transform = `translate(${l.x}px, ${l.y}px) translate(-50%, 0)`
  }
}
const kindOf = (id: number): MascotKind => {
  const k = data.value?.members.find(m => m.id === id)?.mascot
  return (MASCOT_KINDS as readonly string[]).includes(k ?? '') ? (k as MascotKind) : 'bolinha'
}
function syncStage() {
  stage.value?.setSpeakers(plan.speakers.map((s, i) => ({ key: `${s.user_id}-${i}`, kind: kindOf(s.user_id) })))
}
watch(() => plan.speakers.map(s => s.user_id).join(','), syncStage)
/** Cria o palco 3D (não no celular durante o ensaio: lá ele some e não gasta bateria). */
function mountStage() {
  if (business.value || stage.value || !stageEl.value || mobileLive.value) return
  try {
    stage.value = new RehearsalStage(stageEl.value, {
      state: () => {
        const d = derive(live.value, Date.now() + offset)
        return { active: live.value ? d.i : -1, k: d.k, paused: !!live.value?.paused_at, finished: !!live.value && d.finished }
      },
      onFrame: placeLabels,
    })
    syncStage()
  } catch { /* sem WebGL: fica o cronômetro e a lista */ }
}
function unmountStage() {
  stage.value?.destroy()
  stage.value = null
}
let mounted = false
watch(mobileLive, m => { if (!mounted) return; if (m) unmountStage(); else mountStage() }, { flush: 'post' })

/* ── dados e ao vivo ────────────────────────────────────────────── */
function apply(d: Pick<RehearsalData, 'plan' | 'live' | 'last'> & Partial<RehearsalData>, fromServer: boolean) {
  const wasLive = !!data.value?.live
  if (fromServer && d.now) offset = d.now - Date.now()
  data.value = { ...(data.value ?? { members: [], now: 0 }), ...d } as RehearsalData
  // Não atropela o que estou editando agora
  if (!saveTimer) { plan.auto = d.plan.auto; plan.speakers = d.plan.speakers.map(s => ({ ...s })) }
  nowMs.value = Date.now() + offset
  if (wasLive && !d.live && d.last) void celebrate()
}
async function load() {
  try { const { data: d } = await rehearsalApi.get(projectId); apply(d, true) } catch { toast.error(business.value ? 'Não foi possível abrir o treino.' : 'Não foi possível abrir o ensaio.') } finally { loaded.value = true }
}
const share = () => { if (data.value) presence.whisper('rehearsal', { plan: data.value.plan, live: data.value.live, last: data.value.last }) }
presence.listen<Pick<RehearsalData, 'plan' | 'live' | 'last'>>('rehearsal', p => apply(p, false))

async function act(a: RehearsalAction, quiet = false) {
  if (busy.value) return
  if (saveTimer) await flushSave()
  busy.value = true
  try { const { data: d } = await rehearsalApi.action(projectId, a); apply(d, true); share() } catch (err: any) {
    if (!quiet) toast.error(err?.response?.data?.message ?? 'Não foi possível agora.')
  } finally { busy.value = false }
}

// Edição da ordem: salva um pouquinho depois da última mudança
let saveTimer: ReturnType<typeof setTimeout> | null = null
function queueSave() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void flushSave(), 700)
}
async function flushSave() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  try { const { data: d } = await rehearsalApi.plan(projectId, { auto: plan.auto, speakers: plan.speakers }); apply(d, true); share() } catch (err: any) {
    toast.error(err?.response?.data?.message ?? 'Não foi possível salvar a ordem.')
  }
}
function bump(s: RehearsalSpeaker, d: number) { s.seconds = Math.max(15, Math.min(3600, s.seconds + d)); queueSave() }
function move(i: number, d: number) { const l = plan.speakers; [l[i], l[i + d]] = [l[i + d], l[i]]; queueSave() }
function removeAt(i: number) { plan.speakers.splice(i, 1); queueSave() }
function addSpeaker() {
  const used = new Set(plan.speakers.map(s => s.user_id))
  const who = data.value?.members.find(m => !used.has(m.id)) ?? data.value?.members[0]
  if (!who) return
  plan.speakers.push({ user_id: who.id, seconds: plan.speakers.at(-1)?.seconds ?? 120, topic: '' })
  queueSave()
}
function splitEvenly() {
  const n = plan.speakers.length
  if (!n || !totalMinutes.value) return
  // Em passos de 15 s; o que sobra vai para os primeiros
  const each = Math.max(15, Math.floor((totalMinutes.value * 60) / n / 15) * 15)
  let rest = totalMinutes.value * 60 - each * n
  for (const s of plan.speakers) { s.seconds = Math.min(3600, each + (rest >= 15 ? 15 : 0)); if (rest >= 15) rest -= 15 }
  queueSave()
}

/* ── efeitos ────────────────────────────────────────────────────── */
async function celebrate() {
  // No celular o palco acabou de reaparecer (estava escondido no ensaio): espera a tela atualizar
  await nextTick()
  let r = stageEl.value?.getBoundingClientRect()
  if (!r || !r.width) r = new DOMRect(0, 0, innerWidth, innerHeight)
  const box = r
  ;[0.25, 0.5, 0.75].forEach((x, i) => setTimeout(() => confetti(box.left + box.width * x, box.top + box.height * 0.35, 70), 150 + i * 170))
}
// Passou a vez para mim: aviso (e vibra no celular). No celular, vibra também a cada troca de vez.
watch(() => (live.value && !cur.value.finished ? cur.value.i : -1), (i, prev) => {
  if (i < 0 || i === prev) return
  const mine = plan.speakers[i]?.user_id === meId
  // No celular o relógio já mostra "Sua vez" (e o aviso cobriria os botões de baixo)
  if (mine && !mobileLive.value) toast.info('Sua vez de falar!')
  if (isMobile.value) {
    if (mine) navigator.vibrate?.([160, 80, 160])
    else if (prev !== undefined && prev >= 0) navigator.vibrate?.(120)
  } else if (mine) navigator.vibrate?.(180)
})
// Acabou o tempo de todo mundo (passagem automática): alguém fecha o ensaio no servidor
watch(() => !!live.value && cur.value.finished, fin => {
  if (fin) setTimeout(() => { if (live.value && cur.value.finished) void act('stop', true) }, 200 + Math.random() * 900)
})

function onKey(e: KeyboardEvent) {
  if (!live.value || (e.target as HTMLElement)?.closest?.('input, textarea, select')) return
  if (e.key === ' ') { e.preventDefault(); void act(live.value.paused_at ? 'resume' : 'pause') }
  else if (e.key === 'ArrowRight') { e.preventDefault(); void act('next') }
}

let tick: ReturnType<typeof setInterval> | undefined
onMounted(async () => {
  await load()
  totalMinutes.value = Math.max(1, Math.round(totalPlanned.value / 60))
  await nextTick()
  mounted = true
  mountStage()
  tick = setInterval(() => { nowMs.value = Date.now() + offset }, 200)
  addEventListener('keydown', onKey)
  addEventListener('focus', load)
})
onBeforeUnmount(() => {
  clearInterval(tick)
  removeEventListener('keydown', onKey)
  removeEventListener('focus', load)
  if (saveTimer) void flushSave()
  mounted = false
  unmountStage()
})
</script>

<style scoped>
.rh-total { padding: 0.35rem 0.8rem; border-radius: 999px; font-size: 12.5px; color: rgb(var(--d-300)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }
.rh-total strong { color: rgb(var(--ink-strong)); }
.rh-stage { overflow: hidden; background: radial-gradient(90% 75% at 50% 55%, rgb(123 77 255 / 0.2), transparent 65%), rgb(var(--d-900)); }
.rh-canvas { position: relative; overflow: hidden; }
.rh-canvas :deep(.rehearsal-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.rh-empty { position: absolute; inset: 0; display: grid; place-items: center; font-size: 14px; color: rgb(var(--d-400)); }

.rh-name {
  position: absolute; left: 0; top: 0; z-index: 2; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: 1px;
  max-width: 9rem; text-align: center; color: #fff; text-shadow: 0 1px 6px rgb(0 0 0 / 0.6); will-change: transform; transition: opacity 0.3s;
}
.rh-name strong { font-size: 13px; font-weight: 800; }
.rh-name-topic { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: rgb(255 255 255 / 0.7); }
.rh-name-time { margin-top: 2px; padding: 0 7px; border-radius: 999px; font-size: 10.5px; font-weight: 700; background: rgb(255 255 255 / 0.12); }
.rh-name.active strong { color: #fde68a; }
.rh-name.active .rh-name-time { background: rgb(253 230 138 / 0.25); }
.rh-name.done { opacity: 0.6; }
.rh-name.me strong::after { content: ' (você)'; font-weight: 600; font-size: 10.5px; opacity: 0.75; }

.rh-hud {
  position: absolute; left: 50%; top: 1rem; z-index: 3; translate: -50% 0; min-width: 13rem; padding: 0.6rem 1.25rem 0.7rem; border-radius: 1.25rem; text-align: center;
  background: rgb(10 7 24 / 0.55); border: 1px solid rgb(255 255 255 / 0.1); backdrop-filter: blur(10px); box-shadow: 0 18px 40px -20px rgb(0 0 0 / 0.8);
  --c: #4ade80;
}
.rh-hud.m-warn { --c: #fbbf24; }
.rh-hud.m-late, .rh-hud.over { --c: #f87171; }
.rh-hud-who { display: flex; align-items: center; justify-content: center; gap: 0.4rem; font-size: 13px; font-weight: 700; color: rgb(255 255 255 / 0.85); }
.rh-you { padding: 1px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #1a1030; background: #fde68a; }
.rh-hud-time { font-family: theme('fontFamily.display'); font-size: 52px; font-weight: 800; line-height: 1.05; font-variant-numeric: tabular-nums; color: var(--c); text-shadow: 0 0 24px color-mix(in srgb, var(--c) 45%, transparent); }
.rh-hud.warn .rh-hud-time { animation: rh-pulse 1s ease-in-out infinite; }
.rh-hud.over .rh-hud-time { animation: rh-pulse 0.6s ease-in-out infinite; }
.rh-hud.paused .rh-hud-time { opacity: 0.45; animation: none; }
.rh-hud-sub { font-size: 12px; color: rgb(255 255 255 / 0.6); }
@keyframes rh-pulse { 50% { transform: scale(1.06); } }

.rh-bar { display: flex; gap: 3px; padding: 0 1rem; height: 6px; margin-top: -2px; }
.rh-seg { position: relative; flex-basis: 0; overflow: hidden; border-radius: 999px; background: rgb(var(--d-700)); }
.rh-seg i { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: linear-gradient(90deg, #7b4dff, #c13cff); transition: width 0.2s linear; }
.rh-seg.done i { background: rgb(var(--d-500)); }
.rh-seg.active { box-shadow: 0 0 0 1px rgb(253 230 138 / 0.6); }

.rh-toggle { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 12.5px; color: rgb(var(--d-300)); cursor: pointer; }
.rh-toggle input { width: 1rem; height: 1rem; accent-color: rgb(var(--accent-500)); }
.rh-row { display: grid; grid-template-columns: auto minmax(7rem, 1fr) minmax(8rem, 1.4fr) auto auto; align-items: center; gap: 0.5rem; }
/* Rodapé da ordem: no computador as peças ficam soltas na mesma linha */
.rh-split { display: contents; }
.rh-n { display: grid; place-items: center; width: 1.6rem; height: 1.6rem; border-radius: 999px; font-size: 12px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #7b4dff, #c13cff); }
.rh-time { display: inline-flex; align-items: center; border-radius: 0.7rem; border: 1px solid rgb(var(--d-700)); background: rgb(var(--d-800)); }
.rh-time span { min-width: 3.1rem; text-align: center; font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; color: rgb(var(--ink-strong)); }
.rh-time button { width: 1.9rem; height: 2.1rem; font-size: 16px; font-weight: 700; color: rgb(var(--d-300)); }
.rh-time button:hover:not(:disabled) { color: rgb(var(--ink-strong)); }
.rh-move { display: inline-flex; gap: 0.15rem; }
.rh-move button { display: grid; place-items: center; width: 1.8rem; height: 1.8rem; border-radius: 0.5rem; color: rgb(var(--d-400)); }
.rh-move button:hover:not(:disabled) { color: rgb(var(--ink-strong)); background: rgb(var(--d-700) / 0.6); }
.rh-move button.del:hover:not(:disabled) { color: #f87171; }
.rh-move svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.rh-row button:disabled { opacity: 0.35; cursor: not-allowed; }
.rh-cmp { margin-top: 0.3rem; height: 6px; overflow: hidden; border-radius: 999px; background: rgb(var(--d-700)); }
.rh-cmp i { display: block; height: 100%; border-radius: inherit; background: #4ade80; }
.rh-cmp i.over { background: #f87171; }

:global(html[data-theme="light"] .rh-stage) { background: radial-gradient(90% 75% at 50% 55%, rgb(123 77 255 / 0.14), transparent 65%), #f6f3ff; }

/* ═════════════════════════════════════════════════════════════════
   CELULAR (< 1024px)
   ═════════════════════════════════════════════════════════════════ */
/* Montando a ordem: cada parte vira um cartão alinhado, tudo com alvo de toque de 44px */
@media (max-width: 1023.98px) {
  .rh-page .card { padding: 16px; }
  .rh-page .input { min-height: 44px; }
  .rh-page .btn-primary, .rh-page .btn-secondary { min-height: 44px; justify-content: center; }
  .rh-n { width: 2rem; height: 2rem; font-size: 13px; }

  /* Cabeçalho da página */
  .rh-total { align-self: flex-start; }

  /* Abaixo do palco: botão inteiro e o aviso centralizado embaixo */
  .rh-ctrl { flex-direction: column; align-items: stretch; gap: 10px; text-align: center; padding: 14px 16px 16px; }
  .rh-ctrl .btn-primary { width: 100%; min-height: 48px; font-size: 15px; font-weight: 700; border-radius: 14px; }
  .rh-ctrl .ml-auto { margin-left: 0; }

  /* "Passar a vez sozinho": linha inteira, texto à esquerda e a caixinha à direita */
  .rh-order-head { flex-direction: column; align-items: stretch; gap: 12px; }
  .rh-toggle {
    width: 100%; min-height: 48px; flex-direction: row-reverse; justify-content: space-between; gap: 12px; padding: 10px 14px; border-radius: 14px;
    font-size: 13.5px; line-height: 1.3; background: rgb(var(--d-900) / 0.6); border: 1px solid rgb(var(--d-700));
  }
  .rh-toggle input { width: 1.35rem; height: 1.35rem; flex: 0 0 auto; }

  /* Cada parte:  [1] [quem fala.........]
                  [parte (introdução…)....]
                  [− 2:00 +]       [↑][↓][×] */
  .rh-row {
    grid-template-columns: 2rem minmax(0, 1fr) auto;
    grid-template-areas: "n who who" "topic topic topic" "time time move";
    gap: 8px; padding: 10px; border-radius: 16px; background: rgb(var(--d-900) / 0.6); border: 1px solid rgb(var(--d-700));
  }
  .rh-row + .rh-row { margin-top: 10px; }
  .rh-n { grid-area: n; }
  .rh-who { grid-area: who; min-width: 0; }
  .rh-topic { grid-area: topic; min-width: 0; }
  .rh-time { grid-area: time; justify-self: start; border-radius: 14px; }
  .rh-time span { min-width: 3.4rem; font-size: 15px; }
  .rh-time button { width: 44px; height: 44px; font-size: 20px; }
  .rh-move { grid-area: move; justify-self: end; gap: 2px; }
  .rh-move button { width: 44px; height: 44px; border-radius: 12px; background: rgb(var(--d-800)); }
  .rh-move button.del { color: rgb(var(--d-400)); }
  .rh-move svg { width: 18px; height: 18px; }

  /* Rodapé: "Adicionar parte" inteiro; embaixo, o tempo total e "Dividir igual" num bloco só */
  .rh-foot { flex-direction: column; align-items: stretch; gap: 10px; }
  .rh-add { width: 100%; }
  .rh-split {
    display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 14px; border-radius: 16px;
    background: rgb(var(--d-900) / 0.6); border: 1px solid rgb(var(--d-700));
  }
  .rh-split .ml-auto { margin-left: 0; font-size: 13px; }
  .rh-split .input { width: 4.25rem; flex: 0 0 auto; }
  .rh-split .btn-secondary { margin-left: auto; white-space: nowrap; }
}

/* Durante o ensaio: relógio em anel no centro, ocupando a tela (o topo do projeto some) */
.rh-m {
  --c1: rgb(var(--accent-500)); --c2: #ff5fa2;
  display: flex; flex-direction: column; align-items: stretch; text-align: center;
  /* altura da área do app: tela − margem de cima − barra de baixo */
  min-height: calc(100dvh - env(safe-area-inset-top) - 1rem - var(--mtb-top) - 24px);
  padding-bottom: 72px; /* espaço para os botões fixos embaixo */
}
.rh-m.m-warn { --c1: #f59e0b; --c2: #fbbf24; }
.rh-m.m-late { --c1: #ef4444; --c2: #f87171; }
/* Voltar | contador no meio exato | Terminar */
.rh-m-top { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; }
.rh-m-top > :first-child { justify-self: start; }
.rh-m-icon {
  display: grid; place-items: center; width: 44px; height: 44px; border-radius: 14px; color: rgb(var(--ink-strong));
  background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700));
}
.rh-m-icon svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.rh-m-chip {
  padding: 6px 12px; border-radius: 999px; font-size: 12.5px; font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums;
  color: rgb(var(--accent-300)); background: rgb(var(--accent-500) / 0.18); border: 1px solid rgb(var(--accent-500) / 0.35);
}
.rh-m-end {
  justify-self: end; min-width: 44px; height: 44px; padding: 0 14px; border-radius: 14px; font-size: 13.5px; font-weight: 700;
  color: rgb(var(--d-300)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700));
}
.rh-m-end:disabled { opacity: 0.5; }

.rh-m-main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 20px 0 8px; }
.rh-m-ring {
  position: relative; display: grid; place-items: center; width: min(72vw, 300px, 44dvh); aspect-ratio: 1; border-radius: 50%;
  background: conic-gradient(var(--c1) 0%, var(--c2) calc(var(--p) * 1%), rgb(var(--d-700) / 0.55) calc(var(--p) * 1%) 100%);
  box-shadow: 0 30px 60px -30px color-mix(in srgb, var(--c2) 70%, transparent);
  transition: box-shadow 0.4s;
}
.rh-m-ring::before {
  content: ''; position: absolute; inset: 13px; border-radius: 50%;
  background: radial-gradient(circle at 50% 30%, color-mix(in srgb, var(--c1) 22%, rgb(var(--d-800))), rgb(var(--d-900)) 75%);
}
/* Conteúdo do anel: largura fixa (78%) para nada passar da borda redonda */
.rh-m-ring-in { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; width: 78%; }
.rh-m-time {
  display: block; max-width: 100%; font-size: clamp(48px, 16vw, 72px); font-weight: 800; line-height: 1; letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums; color: rgb(var(--ink-strong));
}
.rh-m-time.long { font-size: clamp(40px, 13vw, 58px); } /* "+12:34" */
.rh-m.m-warn .rh-m-time { color: #f59e0b; }
.rh-m.m-late .rh-m-time { color: #ef4444; }
.rh-m-ring.warn .rh-m-time { animation: rh-pulse 1s ease-in-out infinite; }
.rh-m-ring.over .rh-m-time { animation: rh-pulse 0.6s ease-in-out infinite; }
.rh-m.paused .rh-m-time { opacity: 0.45; animation: none; }
.rh-m-who { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 700; color: rgb(var(--d-300)); }
.rh-m-next {
  display: -webkit-box; max-width: 32ch; min-height: 2.8em; padding: 0 8px; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  font-size: 14px; line-height: 1.4; color: rgb(var(--d-400));
}
.rh-m-next b { color: rgb(var(--ink-strong)); }

/* Fileira de quem fala: vai de ponta a ponta da tela e rola de lado; com poucas pessoas fica no meio */
.rh-m-people {
  position: relative; display: flex; gap: 10px; margin: 4px -16px 0; padding: 8px 16px 10px; overflow-x: auto; scrollbar-width: none;
  scroll-snap-type: x proximity; overscroll-behavior-x: contain;
}
.rh-m-people::-webkit-scrollbar { display: none; }
.rh-m-sp { flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 6px; width: 56px; scroll-snap-align: center; font-size: 11.5px; font-weight: 700; color: rgb(var(--d-400)); }
.rh-m-sp:first-child { margin-left: auto; }
.rh-m-sp:last-child { margin-right: auto; }
.rh-m-sp span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rh-m-sp i {
  display: grid; place-items: center; width: 42px; height: 42px; border-radius: 999px; font-style: normal; font-size: 15px; font-weight: 800;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-700)); transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.3s;
}
.rh-m-sp i svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.rh-m-sp.done i { color: #fff; background: #22c55e; }
.rh-m-sp.done { color: rgb(var(--d-500)); }
.rh-m-sp.on { color: rgb(var(--ink-strong)); }
.rh-m-sp.on i { color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); box-shadow: 0 0 0 3px rgb(255 95 162 / 0.35); transform: scale(1.1); }

/* Botões enormes, fixos embaixo (acima da barra do app), alinhados com as margens da tela */
.rh-m-actions {
  position: fixed; left: 16px; right: 16px; bottom: calc(var(--mtb-top) + 10px); z-index: 40;
  display: grid; grid-template-columns: 56px 1fr; gap: 10px; max-width: 520px; margin: 0 auto;
}
.rh-m-actions button { height: 56px; border-radius: 18px; transition: transform 0.15s; }
.rh-m-actions button:active:not(:disabled) { transform: scale(0.96); }
.rh-m-actions button:disabled { opacity: 0.5; }
.rh-m-pause { display: grid; place-items: center; color: rgb(var(--ink-strong)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); box-shadow: 0 14px 30px -18px rgb(0 0 0 / 0.7); }
.rh-m-pause svg { width: 22px; height: 22px; fill: currentColor; }
.rh-m-next-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 16px; font-weight: 800; color: #fff;
  background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); box-shadow: 0 16px 32px -14px #ff5fa2;
}
.rh-m-next-btn svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
@media (prefers-reduced-motion: reduce) {
  .rh-m-ring.warn .rh-m-time, .rh-m-ring.over .rh-m-time { animation: none; }
}
</style>

<!-- Não-scoped: com o ensaio rolando no celular, o topo do projeto (nome e abas) sai da tela (a classe sai junto com o ensaio). -->
<style>
@media (max-width: 1023.98px) {
  html.rh-live .app-main > .mp { display: none !important; }
}

/* ── Visual Business: palco em 2D ───────────────────── */
.rh-stage.biz { background: rgb(var(--d-800)); }
:global(html[data-theme="light"] .rh-stage.biz) { background: #fff; }
.rb { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: 0; min-height: 300px; }
.rb-now { --c: #16a34a; display: flex; flex-direction: column; justify-content: center; gap: 6px; padding: 24px 28px; border-right: 1px solid rgb(var(--d-700)); }
.rb-now.m-warn { --c: #d97706; }
.rb-now.m-late, .rb-now.over { --c: #e5484d; }
:global(html:not([data-theme="light"]) .rb-now) { --c: #4ade80; }
:global(html:not([data-theme="light"]) .rb-now.m-warn) { --c: #fbbf24; }
:global(html:not([data-theme="light"]) .rb-now.m-late), :global(html:not([data-theme="light"]) .rb-now.over) { --c: #f87171; }
.rb-k { font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--d-400)); }
.rb-who { margin-top: 6px; display: flex; align-items: center; gap: 12px; }
.rb-name { display: flex; align-items: center; gap: 8px; font-size: 17px; font-weight: 700; color: rgb(var(--ink-strong)); }
.rb-you { padding: 1px 8px; border-radius: 99px; font-size: 11px; font-weight: 700; color: rgb(var(--accent-400)); background: rgb(var(--accent-500) / 0.14); }
.rb-topic { margin-top: 1px; font-size: 13px; color: rgb(var(--d-400)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rb-time { margin-top: 8px; font-family: theme('fontFamily.display'); font-size: 56px; font-weight: 800; line-height: 1; letter-spacing: -0.02em; color: var(--c); }
.rb-now.paused .rb-time { opacity: 0.5; }
.rb-sub { font-size: 13px; color: rgb(var(--d-400)); }
.rb-idle { font-size: 15px; color: rgb(var(--d-300)); }
.rb-list { display: grid; align-content: start; gap: 2px; padding: 14px 16px; max-height: 430px; overflow-y: auto; }
.rb-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; border: 1px solid transparent; }
.rb-row b { display: block; font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rb-row-topic { display: block; font-size: 12px; color: rgb(var(--d-400)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rb-row.on { border-color: rgb(var(--accent-500) / 0.45); background: rgb(var(--accent-500) / 0.08); }
.rb-row.done b { color: rgb(var(--d-300)); }
.rb-n { width: 20px; flex: 0 0 auto; text-align: right; font-size: 12px; font-weight: 700; color: rgb(var(--d-500)); }
.rb-state { flex: 0 0 auto; padding: 1px 8px; border-radius: 99px; font-size: 11.5px; font-weight: 700; }
.rb-state.on { color: rgb(var(--accent-400)); background: rgb(var(--accent-500) / 0.14); }
.rb-state.done { color: #15803d; background: rgb(34 197 94 / 0.14); }
:global(html:not([data-theme="light"]) .rb-state.done) { color: #4ade80; }
.rb-row-time { flex: 0 0 auto; min-width: 3.2rem; text-align: right; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-300)); }
.rb-empty { grid-column: 1 / -1; padding: 0 24px 24px; font-size: 14px; color: rgb(var(--d-400)); }
.biz .rh-seg i { background: rgb(var(--accent-500)); }
.biz .rh-seg.active { box-shadow: 0 0 0 1px rgb(var(--accent-500) / 0.6); }
.biz .rh-bar { margin-top: 0; padding-bottom: 2px; }
@media (max-width: 1023.98px) {
  .rb { grid-template-columns: 1fr; }
  .rb-now { border-right: 0; border-bottom: 1px solid rgb(var(--d-700)); padding: 18px; }
  .rb-time { font-size: 48px; }
  .rb-list { max-height: none; padding: 10px; }
}
/* Celular durante o ensaio: anel sem brilho e sem pulsar */
.rh-m.biz:not(.m-warn):not(.m-late) { --c2: rgb(var(--accent-400)); }
.rh-m.biz .rh-m-ring { box-shadow: none; }
.rh-m.biz .rh-m-ring::before { background: rgb(var(--d-900)); }
.rh-m.biz .rh-m-time { animation: none; }
.rh-m.biz .rh-m-sp.on i { background: rgb(var(--accent-500)); box-shadow: 0 0 0 3px rgb(var(--accent-500) / 0.4); transform: none; }
.rh-m.biz .rh-m-chip { color: rgb(var(--accent-400)); }
:global(html[data-ui="business"] .rh-n) { background: rgb(var(--accent-600)); }
</style>
