<template>
  <div class="space-y-5" :class="{ biz: business }">
    <!-- Cabeçalho -->
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="font-display text-2xl font-extrabold tracking-tight text-strong">{{ business ? 'Ideias da equipe' : 'Ideias do grupo' }}</h1>
        <p class="text-sm text-dark-400">{{ business ? 'Cada pessoa tem 3 votos. A proposta mais votada vence.' : 'Joguem ideias, cada um tem 3 votos, e a bolha mais cheia vence.' }}</p>
        <p v-if="pollLimit !== null && loaded" class="ip-quota">
          {{ Math.min(polls.length, pollLimit) }} de {{ pollLimit }} votações do plano Gratuito
          <RouterLink to="/settings/plans" class="ip-quota-pro">Ilimitadas no Pro</RouterLink>
        </p>
      </div>
      <div v-if="atPollLimit" class="ip-full">
        <span>O grupo já usou as {{ pollLimit }} votações do Gratuito.</span>
        <button v-if="isOwner && trialAvailable" type="button" class="btn-primary shrink-0" :disabled="starting" @click="startTrial">Experimentar 7 dias grátis</button>
        <RouterLink v-else to="/settings/plans" class="btn-primary shrink-0">Conhecer o Pro</RouterLink>
      </div>
      <form v-else class="flex w-full gap-2 sm:w-auto" @submit.prevent="createPoll">
        <input v-model="newTitle" class="input ip-touch sm:w-72" maxlength="120" :placeholder="business ? 'Nova votação: nome, slogan, prioridade…' : 'Nova votação: tema, título, nome do grupo…'" aria-label="Título da nova votação">
        <button type="submit" class="btn-primary ip-touch shrink-0" :disabled="newTitle.trim().length < 3 || busy">Criar</button>
      </form>
    </div>

    <!-- Votações (abertas primeiro) -->
    <div v-if="polls.length" class="ip-tabs flex flex-wrap gap-1.5">
      <button
        v-for="p in sortedPolls" :key="p.id" type="button" class="ip-tab" :class="{ on: p.id === activeId, closed: p.closed_at }"
        @click="activeId = p.id"
      >
        <span class="ip-tab-dot" />{{ p.title }}
        <span class="ip-tab-n">{{ p.closed_at ? 'encerrada' : `${p.ideas.length} ideia${p.ideas.length === 1 ? '' : 's'}` }}</span>
      </button>
    </div>

    <!-- Nenhuma votação ainda -->
    <div v-if="loaded && !polls.length" class="card">
      <EmptyState title="Nenhuma votação ainda" :description="business ? 'Crie uma votação lá em cima (nome de produto, slogan, prioridade do trimestre) e convide a equipe para enviar propostas.' : 'Crie uma votação lá em cima (tema do seminário, título do trabalho, nome do grupo) e chame a galera para jogar ideias.'" />
    </div>

    <!-- Palco das bolhas -->
    <section v-if="active" class="ip-stage card !p-0">
      <div class="flex flex-wrap items-start justify-between gap-3 p-5 sm:p-6">
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-[0.18em] text-accent-400">{{ active.closed_at ? 'Votação encerrada' : 'Votação aberta' }}</p>
          <h2 class="mt-1 font-display text-2xl font-extrabold leading-tight text-strong">{{ active.title }}</h2>
          <p v-if="active.creator" class="mt-0.5 text-xs text-dark-500">criada por {{ active.creator.split(' ')[0] }}</p>
          <!-- Celular: votos que sobram logo abaixo do título -->
          <div v-if="!active.closed_at" class="ip-votes-m" :aria-label="`Você tem ${active.votes_left} de 3 votos`">
            <span v-for="n in 3" :key="n" class="ip-vote" :class="{ used: n > active.votes_left }" />
            <span>{{ active.votes_left ? `${active.votes_left} voto${active.votes_left === 1 ? '' : 's'} sobrando` : 'Seus 3 votos já foram' }}</span>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <!-- Votos que ainda tenho -->
          <div v-if="!active.closed_at" class="ip-votes ip-votes-d" :title="`Você tem ${active.votes_left} de 3 votos`">
            <span v-for="n in 3" :key="n" class="ip-vote" :class="{ used: n > active.votes_left }" />
            <span class="text-xs text-dark-400">{{ active.votes_left }} voto{{ active.votes_left === 1 ? '' : 's' }}</span>
          </div>
          <button v-if="active.can_manage && !active.closed_at && active.ideas.length" type="button" class="btn-secondary ip-touch" :disabled="busy" @click="closePoll">Encerrar</button>
          <button v-if="active.can_manage" type="button" class="ip-trash" title="Apagar votação" aria-label="Apagar votação" :disabled="busy" @click="removePoll">
            <svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
          </button>
        </div>
      </div>

      <!-- Vencedora -->
      <div v-if="winner" class="ip-winner">
        <span class="ip-crown">
          <svg viewBox="0 0 24 24"><path d="M3 8l4 4 5-7 5 7 4-4-2 11H5L3 8z" /></svg>
        </span>
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-wider text-amber-300">Ideia vencedora</p>
          <p class="truncate font-display text-lg font-extrabold text-strong">{{ winner.text }}</p>
        </div>
        <span class="ml-auto shrink-0 text-sm font-bold text-strong">{{ winner.votes }} voto{{ winner.votes === 1 ? '' : 's' }}</span>
      </div>

      <div v-if="!business" ref="stageEl" class="ip-canvas h-[420px] sm:h-[480px]">
        <!-- Texto de cada bolha (HTML por cima do 3D, nítido) -->
        <div
          v-for="i in active.ideas" :key="i.id" :ref="el => { labelEls[i.id] = el as HTMLElement | null }"
          class="ip-label" :class="{ mine: i.mine }"
        >
          <span class="ip-label-text">{{ i.text }}</span>
          <span class="ip-label-votes">{{ i.votes }} voto{{ i.votes === 1 ? '' : 's' }}<template v-if="i.mine"> · seu</template></span>
        </div>
        <p v-if="!active.ideas.length" class="ip-empty">Nenhuma ideia ainda. Jogue a primeira aí embaixo.</p>
        <p v-if="hoverIdea" class="ip-hint">
          {{ active.closed_at ? `${hoverIdea.author ? hoverIdea.author.split(' ')[0] + ' teve essa ideia' : ''}` : hoverIdea.mine ? 'Clique para tirar seu voto' : active.votes_left ? 'Clique para votar' : 'Seus 3 votos já foram, tire um para votar aqui' }}
        </p>
      </div>

      <!-- Visual Business: propostas em lista, com contagem de votos e os mesmos controles -->
      <template v-else>
        <p v-if="!active.ideas.length" class="ib-empty">Nenhuma proposta ainda. {{ active.closed_at ? '' : 'Envie a primeira no campo abaixo.' }}</p>
        <ul v-else class="ib-list" aria-label="Propostas">
          <li v-for="i in listIdeas" :key="i.id" class="ib-row" :class="{ win: i.id === active.winner_id && active.closed_at, mine: i.mine }">
            <div class="min-w-0 flex-1">
              <p class="ib-text">{{ i.text }}</p>
              <p class="ib-meta">
                <span v-if="i.author">Proposta de {{ i.author.split(' ')[0] }}</span>
                <span v-if="i.id === active.winner_id && active.closed_at" class="ib-tag">Vencedora</span>
                <span v-else-if="i.mine" class="ib-tag soft">Seu voto</span>
              </p>
              <div class="ib-bar" aria-hidden="true"><i :style="{ width: `${maxVotes ? (i.votes / maxVotes) * 100 : 0}%` }" /></div>
            </div>
            <span class="ib-count tabular-nums">{{ i.votes }} <span>voto{{ i.votes === 1 ? '' : 's' }}</span></span>
            <div v-if="!active.closed_at" class="ib-acts">
              <button
                type="button" class="ib-vote" :class="{ on: i.mine }" :aria-pressed="i.mine" :disabled="busy"
                :aria-label="i.mine ? `Tirar voto de ${i.text}` : `Votar em ${i.text}`" @click="vote(i.id)"
              >{{ i.mine ? 'Tirar voto' : 'Votar' }}</button>
              <button v-if="i.can_delete" type="button" class="ib-del" title="Apagar proposta" :aria-label="`Apagar ${i.text}`" :disabled="busy" @click="removeIdea(i.id)">
                <svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
              </button>
            </div>
          </li>
        </ul>
      </template>

      <p v-if="!business && isMobile && !active.closed_at && active.ideas.length" class="ip-tap-hint">Toque numa bolha para votar</p>

      <!-- Mandar ideia (no celular ele fica fixo embaixo, como numa conversa) -->
      <form v-if="!active.closed_at && !isMobile" class="flex gap-2 border-t border-dark-700/70 p-4 sm:p-5" @submit.prevent="addIdea">
        <input v-model="newIdea" class="input" maxlength="120" :placeholder="business ? 'Escreva uma proposta e aperte Enter…' : 'Jogue uma ideia e aperte Enter…'" :aria-label="business ? 'Nova proposta' : 'Nova ideia'">
        <button type="submit" class="btn-primary shrink-0" :disabled="!newIdea.trim() || busy">{{ business ? 'Enviar' : 'Jogar' }}</button>
      </form>
      <!-- Minhas ideias (para apagar) -->
      <div v-if="!business && !active.closed_at && mineDeletable.length" class="flex flex-wrap gap-1.5 px-4 pb-4 sm:px-5">
        <span class="text-xs text-dark-500">Apagar:</span>
        <button v-for="i in mineDeletable" :key="i.id" type="button" class="ip-del" :disabled="busy" @click="removeIdea(i.id)">{{ i.text }} ✕</button>
      </div>
    </section>

    <!-- Celular: espaço para o campo fixo não cobrir o fim da página -->
    <div v-if="showMobileComposer" class="ip-spacer" aria-hidden="true" />

    <!-- Celular: campo de ideia fixo embaixo, acima da barra do app -->
    <Teleport to="body">
      <form v-if="showMobileComposer" class="ip-composer" @submit.prevent="addIdea">
        <input v-model="newIdea" maxlength="120" :placeholder="business ? 'Nova proposta…' : 'Jogar uma ideia…'" :aria-label="business ? 'Nova proposta' : 'Nova ideia'" enterkeyhint="send">
        <button type="submit" :disabled="!newIdea.trim() || busy">Enviar</button>
      </form>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { pollsApi, type PollData } from '@/api/projects'
import { Bubbles, bubbleColor, type BubbleLabel } from '@/components/orb/bubbles'
import { confetti } from '@/components/orb/confetti'
import EmptyState from '@/components/ui/EmptyState.vue'
import { useProjectPresence } from '@/composables/useProjectPresence'
import { useToast } from '@/composables/useToast'
import { undoableDelete } from '@/composables/useUndoDelete'
import { useProjectsStore } from '@/stores/projects'
import { useFreePro } from '@/composables/useFreePro'
import { useBusinessUi } from '@/composables/useBusinessUi'

/**
 * Votação de ideias do projeto: cada ideia é uma bolha 3D que cresce com os
 * votos. Mudanças dos colegas chegam ao vivo (aviso no canal do projeto).
 */
const route = useRoute()
const toast = useToast()
const projectId = Number(route.params.id)
const presence = useProjectPresence(projectId)

const polls = ref<PollData[]>([])
const loaded = ref(false)
const activeId = ref<number | null>(null)
const busy = ref(false)
const newTitle = ref('')
const newIdea = ref('')
const hovered = ref<number | null>(null)

// No Gratuito o grupo tem um número de votações (vale o plano do dono); no Pro, sem limite.
const projects = useProjectsStore()
const pollLimit = computed(() => projects.currentProject?.plan_access?.polls_limit ?? null)
const isOwner = computed(() => !!projects.currentProject?.is_owner)
const { trialAvailable, starting, startTrial } = useFreePro()
const atPollLimit = computed(() => pollLimit.value !== null && polls.value.length >= pollLimit.value)

const sortedPolls = computed(() => [...polls.value].sort((a, b) => Number(!!a.closed_at) - Number(!!b.closed_at)))
const active = computed(() => polls.value.find(p => p.id === activeId.value) ?? null)
const winner = computed(() => (active.value?.closed_at ? active.value.ideas.find(i => i.id === active.value!.winner_id) ?? null : null))
const hoverIdea = computed(() => active.value?.ideas.find(i => i.id === hovered.value) ?? null)
const mineDeletable = computed(() => active.value?.ideas.filter(i => i.can_delete) ?? [])

// Visual Business: lista no lugar das bolhas. Aberta, mantém a ordem de envio
// (a linha não foge do clique ao votar); encerrada, ordena pelos votos.
const business = useBusinessUi()
const listIdeas = computed(() => {
  const ideas = active.value?.ideas ?? []
  return active.value?.closed_at ? [...ideas].sort((a, b) => b.votes - a.votes) : ideas
})
const maxVotes = computed(() => Math.max(0, ...(active.value?.ideas.map(i => i.votes) ?? [])))

// Celular: abaixo de 1024px o campo de ideia fica fixo embaixo (acima da barra do app).
const mobileMq = window.matchMedia('(max-width: 1023px)')
const isMobile = ref(mobileMq.matches)
const onMobileMq = (e: MediaQueryListEvent) => { isMobile.value = e.matches }
mobileMq.addEventListener('change', onMobileMq)
onBeforeUnmount(() => mobileMq.removeEventListener('change', onMobileMq))
const showMobileComposer = computed(() => isMobile.value && !!active.value && !active.value.closed_at)

/* ── 3D ─────────────────────────────────────────────────────────── */
const stageEl = ref<HTMLElement | null>(null)
const bubbles = shallowRef<Bubbles | null>(null)
const labelEls: Record<number, HTMLElement | null> = {}

function place(labels: BubbleLabel[]) {
  for (const l of labels) {
    const el = labelEls[l.id]
    if (!el) continue
    const size = Math.max(40, l.r * 1.55)
    el.style.width = `${size}px`
    el.style.fontSize = `${Math.max(10.5, Math.min(17, l.r * 0.2))}px`
    el.style.transform = `translate(${l.x}px, ${l.y}px) translate(-50%, -50%)`
    el.style.opacity = String(l.a)
  }
}

function syncBubbles() {
  const p = active.value
  if (!bubbles.value || !p) return
  bubbles.value.set(p.ideas.map((i, n) => ({ id: i.id, votes: i.votes, mine: i.mine, color: bubbleColor(n) })), p.closed_at ? p.winner_id : null)
}

function mountBubbles() {
  bubbles.value?.destroy(); bubbles.value = null
  if (business.value || !stageEl.value) return
  try {
    bubbles.value = new Bubbles(stageEl.value, { onFrame: place, onPick: vote, onHover: id => { hovered.value = id } })
    syncBubbles()
  } catch { /* sem WebGL: os textos ficam, sem as bolhas */ }
}

watch(activeId, async () => { await nextTick(); mountBubbles() })
watch(() => active.value && JSON.stringify(active.value.ideas.map(i => [i.id, i.votes, i.mine])) + active.value.winner_id, syncBubbles)

/* ── Dados ──────────────────────────────────────────────────────── */
function upsert(p: PollData) {
  const i = polls.value.findIndex(x => x.id === p.id)
  if (i >= 0) polls.value[i] = p
  else polls.value.unshift(p)
}

async function load() {
  try {
    polls.value = (await pollsApi.list(projectId)).data
    if (!activeId.value || !polls.value.some(p => p.id === activeId.value)) activeId.value = sortedPolls.value[0]?.id ?? null
  } catch {
    toast.error('Não foi possível carregar as votações.')
  } finally {
    loaded.value = true
  }
}

const errMsg = (e: unknown, fallback: string) => (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback

async function run<T>(fn: () => Promise<T>, fallback: string): Promise<T | null> {
  busy.value = true
  try { return await fn() } catch (e) { toast.error(errMsg(e, fallback)); return null } finally { busy.value = false }
}

async function createPoll() {
  const title = newTitle.value.trim()
  if (title.length < 3) return
  const res = await run(() => pollsApi.create(projectId, title), 'Não foi possível criar a votação.')
  if (!res) return
  newTitle.value = ''
  upsert(res.data); activeId.value = res.data.id
  presence.sendPoll(res.data.id)
}

async function addIdea() {
  const p = active.value, text = newIdea.value.trim()
  if (!p || !text) return
  const res = await run(() => pollsApi.addIdea(projectId, p.id, text), 'Não foi possível mandar a ideia.')
  if (!res) return
  newIdea.value = ''
  upsert(res.data)
  presence.sendPoll(p.id)
}

async function vote(ideaId: number) {
  const p = active.value
  if (!p || p.closed_at || busy.value) return
  const idea = p.ideas.find(i => i.id === ideaId)
  if (idea && !idea.mine && p.votes_left <= 0) { toast.info('Seus 3 votos já foram. Tire um voto para votar aqui.'); return }
  const res = await run(() => pollsApi.vote(projectId, p.id, ideaId), 'Não foi possível votar agora.')
  if (!res) return
  upsert(res.data)
  bubbles.value?.pulse(ideaId)
  presence.sendPoll(p.id, ideaId)
}

async function removeIdea(ideaId: number) {
  const p = active.value
  if (!p) return
  const res = await run(() => pollsApi.removeIdea(projectId, p.id, ideaId), 'Não foi possível apagar a ideia.')
  if (res) { upsert(res.data); presence.sendPoll(p.id) }
}

async function closePoll() {
  const p = active.value
  if (!p) return
  const res = await run(() => pollsApi.close(projectId, p.id), 'Não foi possível encerrar agora.')
  if (!res) return
  upsert(res.data)
  celebrate()
  presence.sendPoll(p.id)
}

function removePoll() {
  const p = active.value
  if (!p) return
  undoableDelete({
    message: `Votação "${p.title}" apagada.`,
    remove: () => {
      polls.value = polls.value.filter(x => x.id !== p.id)
      activeId.value = sortedPolls.value[0]?.id ?? null
    },
    restore: () => {
      if (!polls.value.some(x => x.id === p.id)) polls.value = [p, ...polls.value]
      activeId.value = p.id
    },
    commit: async () => {
      await pollsApi.remove(projectId, p.id)
      presence.sendPoll(p.id)
    },
    error: 'Não foi possível apagar a votação. Ela voltou.',
  })
}

function celebrate() {
  const r = stageEl.value?.getBoundingClientRect()
  if (!r) return
  ;[0.25, 0.5, 0.75].forEach((x, i) => setTimeout(() => confetti(r.left + r.width * x, r.top + r.height * 0.4, 80), 300 + i * 180))
}

// Ao vivo: um colega mexeu na votação → recarrega e faz a bolha pular
presence.onPoll(async ({ pollId, ideaId }) => {
  const wasOpen = polls.value.find(p => p.id === pollId)?.closed_at === null
  await load()
  if (ideaId && pollId === activeId.value) bubbles.value?.pulse(ideaId)
  const now = polls.value.find(p => p.id === pollId)
  if (wasOpen && now?.closed_at && pollId === activeId.value) celebrate()
})

onMounted(load)
onBeforeUnmount(() => bubbles.value?.destroy())
</script>

<style scoped>
.ip-quota { margin-top: 0.35rem; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-400)); }
.ip-quota-pro { padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); }
.ip-full { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; padding: 0.55rem 0.6rem 0.55rem 1rem; border-radius: 1rem; font-size: 13.5px; font-weight: 600; color: rgb(var(--ink-strong)); background: rgb(123 77 255 / 0.12); border: 1px solid rgb(123 77 255 / 0.35); }
.ip-tab {
  display: inline-flex; align-items: center; gap: 0.45rem; max-width: 100%; padding: 0.4rem 0.8rem; border-radius: 999px;
  font-size: 13px; font-weight: 600; color: rgb(var(--d-300)); background: rgb(var(--d-800) / 0.7); border: 1px solid rgb(var(--d-700));
  transition: all 0.2s;
}
.ip-tab:hover { color: rgb(var(--ink-strong)); }
.ip-tab.on { color: rgb(var(--ink-strong)); border-color: rgb(123 77 255 / 0.6); background: rgb(123 77 255 / 0.16); }
.ip-tab-dot { width: 7px; height: 7px; border-radius: 999px; background: #22c55e; box-shadow: 0 0 8px #22c55e; }
.ip-tab.closed .ip-tab-dot { background: rgb(var(--d-500)); box-shadow: none; }
.ip-tab-n { font-size: 11px; font-weight: 500; color: rgb(var(--d-500)); }
.ip-stage { overflow: hidden; background: radial-gradient(100% 80% at 50% 60%, rgb(123 77 255 / 0.16), transparent 65%), rgb(var(--d-800)); }
.ip-canvas { position: relative; overflow: hidden; touch-action: none; }
.ip-canvas :deep(.bubbles-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.ip-label {
  position: absolute; left: 0; top: 0; z-index: 2; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: 0.15rem;
  text-align: center; color: #fff; text-shadow: 0 1px 6px rgb(0 0 0 / 0.55); will-change: transform; transition: opacity 0.25s;
}
.ip-label-text { font-weight: 800; line-height: 1.15; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.ip-label-votes { font-size: 0.72em; font-weight: 700; opacity: 0.85; }
.ip-label.mine .ip-label-votes { color: #fde68a; opacity: 1; }
.ip-empty { position: absolute; inset: 0; display: grid; place-items: center; padding: 2rem; text-align: center; font-size: 14px; color: rgb(var(--d-400)); }
.ip-hint { position: absolute; left: 50%; bottom: 0.9rem; z-index: 3; transform: translateX(-50%); padding: 0.35rem 0.8rem; border-radius: 999px; font-size: 12px; font-weight: 600; color: rgb(var(--ink-strong)); background: rgb(var(--d-900) / 0.85); border: 1px solid rgb(var(--d-700)); pointer-events: none; white-space: nowrap; }
.ip-votes { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.35rem 0.6rem; border-radius: 999px; background: rgb(var(--d-900) / 0.6); border: 1px solid rgb(var(--d-700)); }
.ip-vote { width: 10px; height: 10px; border-radius: 999px; background: linear-gradient(135deg, #7b4dff, #ff5fa2); box-shadow: 0 0 8px rgb(255 95 162 / 0.6); transition: all 0.3s; }
.ip-vote.used { background: rgb(var(--d-700)); box-shadow: none; }
.ip-trash { display: grid; place-items: center; width: 2.3rem; height: 2.3rem; border-radius: 0.7rem; color: rgb(var(--d-400)); border: 1px solid rgb(var(--d-700)); }
.ip-trash:hover { color: #f87171; border-color: rgb(239 68 68 / 0.5); }
.ip-trash svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.ip-winner {
  margin: 0 1.25rem 0.5rem; display: flex; align-items: center; gap: 0.8rem; padding: 0.8rem 1rem; border-radius: 1rem;
  background: linear-gradient(135deg, rgb(245 158 11 / 0.2), rgb(255 95 162 / 0.14)); border: 1px solid rgb(245 158 11 / 0.35);
}
.ip-crown { display: grid; place-items: center; width: 2.4rem; height: 2.4rem; border-radius: 0.8rem; flex: 0 0 auto; background: linear-gradient(135deg, #ffcf6b, #f59e0b); box-shadow: 0 8px 20px -8px #f59e0b; }
.ip-crown svg { width: 20px; height: 20px; fill: #fff; }
.ip-del { max-width: 14rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0.15rem 0.55rem; border-radius: 999px; font-size: 11.5px; color: rgb(var(--d-400)); border: 1px solid rgb(var(--d-700)); }
.ip-del:hover { color: #f87171; border-color: rgb(239 68 68 / 0.5); }
/* ── Celular (< 1024px) ─────────────────────────────── */
.ip-votes-m { display: none; }
.ip-tap-hint { display: none; }
@media (max-width: 1023px) {
  .ip-touch { min-height: 44px; }
  .ip-tabs { flex-wrap: nowrap; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
  .ip-tabs::-webkit-scrollbar { display: none; }
  .ip-tab { flex: none; min-height: 44px; max-width: 78vw; }
  .ip-votes-d { display: none; }
  .ip-votes-m { display: flex; align-items: center; gap: 5px; margin-top: 0.5rem; font-size: 12.5px; font-weight: 700; color: rgb(var(--d-400)); }
  .ip-trash { width: 44px; height: 44px; }
  /* As bolhas ocupam a tela (o campo de ideia fica fixo embaixo) */
  .ip-canvas { height: max(340px, calc(100dvh - 380px)); }
  .ip-tap-hint { display: block; padding: 0 1rem 0.9rem; text-align: center; font-size: 12.5px; color: rgb(var(--d-400)); }
  .ip-del { min-height: 44px; padding: 0 0.85rem; font-size: 12.5px; }
}
.ip-spacer { height: 76px; }
.ip-composer {
  position: fixed; left: 12px; right: 12px; bottom: calc(var(--mtb-top) + 10px); z-index: 40;
  display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 14px; border-radius: 18px;
  background: rgb(var(--d-800) / 0.94); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  box-shadow: 0 16px 34px -20px rgb(0 0 0 / 0.7);
}
@media (min-width: 1024px) { .ip-composer { display: none; } }
.ip-composer input { flex: 1; min-width: 0; min-height: 44px; font-size: 16px; color: rgb(var(--ink-strong)); background: transparent; border: 0; outline: none; }
.ip-composer input::placeholder { color: rgb(var(--d-500)); }
.ip-composer button { flex: none; min-height: 44px; padding: 0 16px; border-radius: 13px; font-size: 14px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); transition: opacity 0.2s, transform 0.15s; }
.ip-composer button:disabled { opacity: 0.5; }
.ip-composer button:active { transform: scale(0.96); }
:global(html[data-theme="light"] .ip-stage) { background: radial-gradient(100% 80% at 50% 60%, rgb(123 77 255 / 0.12), transparent 65%), #fff; }

/* ── Visual Business: propostas em lista ─────────────── */
.biz .ip-stage { background: rgb(var(--d-800)); }
:global(html[data-theme="light"] .biz .ip-stage) { background: #fff; }
.biz .ip-tab.on { border-color: rgb(var(--accent-500) / 0.6); background: rgb(var(--accent-500) / 0.12); }
.biz .ip-tab-dot { box-shadow: none; }
.biz .ip-vote { background: rgb(var(--accent-500)); box-shadow: none; }
.biz .ip-vote.used { background: rgb(var(--d-700)); }
.biz .ip-winner { background: rgb(245 158 11 / 0.1); border-color: rgb(245 158 11 / 0.35); }
.biz .ip-crown { background: rgb(245 158 11 / 0.18); box-shadow: none; }
.biz .ip-crown svg { fill: #d97706; }
:global(html:not([data-theme="light"]) .biz .ip-crown svg) { fill: #fbbf24; }
.ib-empty { padding: 1.5rem 1.5rem 2rem; font-size: 14px; color: rgb(var(--d-400)); }
.ib-list { display: grid; padding: 0 1.25rem 0.75rem; }
.ib-row { display: flex; align-items: center; gap: 16px; padding: 14px 0; border-top: 1px solid rgb(var(--d-700)); }
.ib-row:first-child { border-top: 0; }
.ib-text { font-size: 15px; font-weight: 600; line-height: 1.35; color: rgb(var(--ink-strong)); overflow-wrap: anywhere; }
.ib-meta { margin-top: 3px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12.5px; color: rgb(var(--d-400)); }
.ib-tag { padding: 1px 8px; border-radius: 99px; font-size: 11.5px; font-weight: 700; color: #b45309; background: rgb(245 158 11 / 0.16); }
:global(html:not([data-theme="light"]) .ib-tag:not(.soft)) { color: #fbbf24; }
.ib-tag.soft { color: rgb(var(--accent-400)); background: rgb(var(--accent-500) / 0.12); }
.ib-bar { margin-top: 9px; height: 6px; max-width: 420px; border-radius: 99px; overflow: hidden; background: rgb(var(--d-700)); }
.ib-bar i { display: block; height: 100%; border-radius: inherit; background: rgb(var(--accent-500)); transition: width 0.3s ease; }
.ib-row.win .ib-bar i { background: #f59e0b; }
.ib-count { flex: 0 0 auto; min-width: 64px; text-align: right; font-size: 18px; font-weight: 800; color: rgb(var(--ink-strong)); }
.ib-count span { font-size: 12px; font-weight: 600; color: rgb(var(--d-400)); }
.ib-acts { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; }
.ib-vote { min-width: 96px; min-height: 36px; padding: 0 14px; border-radius: 10px; font-size: 13px; font-weight: 700; color: rgb(var(--ink-strong)); border: 1px solid rgb(var(--d-600)); background: rgb(var(--d-800)); transition: background-color 0.15s, border-color 0.15s; }
.ib-vote:hover:not(:disabled) { border-color: rgb(var(--accent-500)); }
.ib-vote.on { color: #fff; border-color: rgb(var(--accent-600)); background: rgb(var(--accent-600)); }
.ib-vote:disabled { opacity: 0.6; }
.ib-del { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; color: rgb(var(--d-400)); }
.ib-del:hover:not(:disabled) { color: #e5484d; background: rgb(229 72 77 / 0.12); }
.ib-del svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
@media (prefers-reduced-motion: reduce) { .ib-bar i { transition: none; } }
@media (max-width: 640px) {
  .ib-list { padding: 0 1rem 0.5rem; }
  .ib-row { flex-wrap: wrap; gap: 10px 12px; }
  .ib-row > .min-w-0 { flex-basis: 100%; }
  .ib-count { min-width: 0; text-align: left; margin-right: auto; }
  .ib-vote, .ib-del { min-height: 44px; }
  .ib-del { width: 44px; height: 44px; }
}
:global(html[data-ui="business"] .ip-composer button) { background: rgb(var(--accent-600)); }
</style>
