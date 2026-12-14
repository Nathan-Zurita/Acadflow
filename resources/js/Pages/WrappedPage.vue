<template>
  <div class="wr" :style="{ '--c1': slide?.colors[0], '--c2': slide?.colors[1] }" @keydown.stop>
    <div class="wr-bg" :class="{ still: business }" aria-hidden="true"><i /><i /><i /></div>
    <LivingOrbView v-if="!business" class="wr-orb" :fraction="slide?.orb ?? 0" :shape="slide?.shape ?? 'sphere'" :count="2600" />

    <!-- Barras de progresso dos stories -->
    <div class="wr-top">
      <div class="wr-bars">
        <span v-for="(s, i) in slides" :key="s.key" class="wr-bar">
          <span :style="{ width: (i < index ? 100 : i === index ? progress * 100 : 0) + '%' }" />
        </span>
      </div>
      <button type="button" class="wr-close" aria-label="Fechar a retrospectiva" @click="close">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>

    <!-- Toque: esquerda volta, direita avança; segurar pausa -->
    <div
      class="wr-stage" @pointerdown="hold(true)" @pointerup="onTap" @pointerleave="hold(false)"
      role="region" aria-roledescription="stories" :aria-label="`Retrospectiva, parte ${index + 1} de ${slides.length}`"
    >
      <div v-if="!data" class="wr-slide"><p class="wr-kicker">Juntando o seu semestre…</p></div>
      <div v-else-if="slide" :key="slide.key" class="wr-slide">
        <template v-if="slide.key === 'intro'">
          <p class="wr-kicker">{{ data.period.label }}</p>
          <h1 class="wr-title">{{ data.name }}, seu semestre no <span class="wr-grad">AcadFlow.</span></h1>
          <p class="wr-sub">Do caos ao plano, em números. Toque para avançar.</p>
        </template>

        <template v-else-if="slide.key === 'done'">
          <p class="wr-kicker">{{ data.done ? 'Você concluiu' : business ? 'Sua equipe concluiu' : 'Seu grupo concluiu' }}</p>
          <p class="wr-big">{{ counted }}</p>
          <h2 class="wr-title sm">tarefas neste semestre</h2>
          <p class="wr-sub">{{ data.done ? `Uma média de ${String(data.per_week).replace('.', ',')} por semana.` : 'As suas começam agora.' }}</p>
        </template>

        <template v-else-if="slide.key === 'day'">
          <p class="wr-kicker">Seu dia mais produtivo</p>
          <h2 class="wr-title">A <span class="wr-grad">{{ data.best_day }}</span> foi imbatível.</h2>
          <div class="wr-week">
            <div v-for="(n, i) in data.weekdays" :key="i" class="wr-col">
              <span class="wr-colbar" :style="{ height: barHeight(n) + '%', animationDelay: 0.3 + i * 0.07 + 's' }" :class="{ best: WEEK[i] === data.best_day }" />
              <small>{{ WEEK[i].slice(0, 3) }}</small>
            </div>
          </div>
        </template>

        <template v-else-if="slide.key === 'streak'">
          <p class="wr-kicker">Sua maior sequência</p>
          <p class="wr-big">{{ counted }}</p>
          <h2 class="wr-title sm">dia{{ data.streak === 1 ? '' : 's' }} seguido{{ data.streak === 1 ? '' : 's' }} entregando</h2>
          <p class="wr-sub">Constância é o que tira o trabalho do caos.</p>
        </template>

        <template v-else-if="slide.key === 'project' && data.top_project">
          <p class="wr-kicker">O projeto que mais saiu do caos</p>
          <h2 class="wr-title">{{ data.top_project.name }}</h2>
          <p class="wr-big">{{ counted }}%</p>
          <p class="wr-sub">{{ data.top_project.tasks }} tarefas no plano.</p>
        </template>

        <template v-else-if="slide.key === 'colleague' && data.top_colleague">
          <p class="wr-kicker">Quem mais entregou com você</p>
          <div class="wr-avatar">
            <img v-if="data.top_colleague.avatar" :src="data.top_colleague.avatar" alt="">
            <span v-else>{{ data.top_colleague.name.charAt(0) }}</span>
          </div>
          <h2 class="wr-title">{{ data.top_colleague.name }}</h2>
          <p class="wr-sub">{{ data.top_colleague.done }} tarefa{{ data.top_colleague.done === 1 ? '' : 's' }} concluída{{ data.top_colleague.done === 1 ? '' : 's' }}. Mande um obrigado.</p>
        </template>

        <template v-else-if="slide.key === 'persona'">
          <p class="wr-kicker">Seu estilo no semestre</p>
          <h2 class="wr-title xl"><span class="wr-grad">{{ data.persona.title }}</span></h2>
          <p class="wr-sub">{{ data.persona.text }}</p>
        </template>

        <template v-else-if="slide.key === 'share'">
          <p class="wr-kicker">{{ data.period.label }}</p>
          <h2 class="wr-title sm">Seu semestre em um card.</h2>
          <div class="wr-card">
            <div><strong>{{ data.done }}</strong><span>tarefas concluídas</span></div>
            <div><strong>{{ data.streak }}</strong><span>dias seguidos</span></div>
            <div><strong>{{ bestDayLabel }}</strong><span>dia mais produtivo</span></div>
            <div><strong>{{ data.comments + data.meetings }}</strong><span>comentários e reuniões</span></div>
            <div class="wide"><strong>{{ data.persona.title }}</strong><span>seu estilo</span></div>
          </div>
          <div class="wr-actions" @pointerdown.stop @pointerup.stop>
            <button type="button" class="wr-btn primary" :disabled="saving" @click="share">{{ canShare ? 'Compartilhar' : 'Baixar imagem' }}</button>
            <button v-if="canShare" type="button" class="wr-btn" :disabled="saving" @click="download">Baixar imagem</button>
            <button type="button" class="wr-btn" @click="restart">Ver de novo</button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { dashboardApi, type WrappedData } from '@/api/projects'
import { useToast } from '@/composables/useToast'
import LivingOrbView from '@/components/orb/LivingOrbView.vue'
import { confetti } from '@/components/orb/confetti'
import type { OrbShape } from '@/components/orb/livingOrb'
import { renderWrappedImage } from '@/components/orb/wrappedImage'
import { useBusinessUi } from '@/composables/useBusinessUi'

/**
 * AcadFlow Wrapped: a retrospectiva do semestre em stories animados (tela
 * cheia). Avança sozinho; toque à direita avança, à esquerda volta, segurar
 * pausa; setas do teclado também funcionam. O último story gera a imagem.
 */
const WEEK = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']
const DURATION = 6000
const router = useRouter()
// Visual Business (plano da conta): sem esfera 3D e com o fundo parado
const business = useBusinessUi()
const toast = useToast()
const data = ref<WrappedData | null>(null)

interface Slide { key: string; colors: [string, string]; orb: number; shape: OrbShape; count?: number }
const slides = computed<Slide[]>(() => {
  const d = data.value
  if (!d) return []
  const list: Slide[] = [
    { key: 'intro', colors: ['#7b4dff', '#ff5fa2'], orb: 0, shape: 'sphere' },
    { key: 'done', colors: ['#6a3cff', '#3ec7ff'], orb: 1, shape: 'sphere', count: d.done || d.team_done },
  ]
  if (d.best_day) list.push({ key: 'day', colors: ['#0ea5e9', '#7b4dff'], orb: 1, shape: 'calendar' })
  if (d.streak) list.push({ key: 'streak', colors: ['#ff8a3d', '#ff5fa2'], orb: 0.8, shape: 'sphere', count: d.streak })
  if (d.top_project) list.push({ key: 'project', colors: ['#16a34a', '#3ec7ff'], orb: 0.3 + 0.7 * (d.top_project.progress / 100), shape: 'kanban', count: d.top_project.progress })
  if (d.top_colleague) list.push({ key: 'colleague', colors: ['#ec3f8c', '#7b4dff'], orb: 1, shape: 'team' })
  list.push({ key: 'persona', colors: ['#f59e0b', '#ec3f8c'], orb: 1, shape: 'sphere' })
  list.push({ key: 'share', colors: ['#7b4dff', '#0ea5e9'], orb: 1, shape: 'sphere' })
  return list
})

const index = ref(0)
const progress = ref(0)
const slide = computed(() => slides.value[index.value])
let paused = false, downAt = 0, raf = 0, last = 0

function go(i: number) {
  index.value = Math.max(0, Math.min(slides.value.length - 1, i))
  progress.value = 0
}
function tick(now: number) {
  const dt = last ? now - last : 0
  last = now
  if (data.value && !paused && slide.value?.key !== 'share') {
    progress.value += dt / DURATION
    if (progress.value >= 1) go(index.value + 1)
  }
  raf = requestAnimationFrame(tick)
}
function hold(on: boolean) {
  paused = on
  if (on) downAt = performance.now()
}
function onTap(e: PointerEvent) {
  const long = performance.now() - downAt > 300
  paused = false
  if (long) return // segurou para pausar: não troca de story
  const x = e.clientX / innerWidth
  go(index.value + (x < 0.33 ? -1 : 1))
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(index.value + 1) }
  else if (e.key === 'ArrowLeft') go(index.value - 1)
  else if (e.key === 'Escape') close()
}
function restart() { go(0) }
function close() { router.push('/') }

// Números que contam do zero ao entrar no story
const counted = ref(0)
watch(slide, s => {
  const to = s?.count ?? 0
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { counted.value = to; return }
  counted.value = 0
  const t0 = performance.now()
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 1400)
    counted.value = Math.round(to * (1 - Math.pow(1 - k, 3)))
    if (k < 1 && slide.value === s) requestAnimationFrame(step)
  }
  setTimeout(() => requestAnimationFrame(step), 250)
  if (s?.key === 'share') setTimeout(() => confetti(innerWidth / 2, innerHeight / 3, 140), 300)
})

const bestDayLabel = computed(() => {
  const d = data.value?.best_day
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : '—'
})

const barHeight = (n: number) => {
  const max = Math.max(...(data.value?.weekdays ?? [1]), 1)
  return 8 + (n / max) * 92
}

/* ── Imagem para postar ─────────────────────────────────────── */
const saving = ref(false)
const canShare = typeof navigator !== 'undefined' && 'canShare' in navigator
async function makeFile(): Promise<File | null> {
  const d = data.value
  if (!d) return null
  const blob = await renderWrappedImage({
    period: d.period.label, name: d.name, done: d.done, streak: d.streak, bestDay: d.best_day ? bestDayLabel.value : null,
    persona: d.persona.title, topProject: d.top_project?.name ?? null, comments: d.comments, meetings: d.meetings,
  })
  return new File([blob], 'acadflow-retrospectiva.png', { type: 'image/png' })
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
      await navigator.share({ files: [file], title: 'Meu semestre no AcadFlow', text: 'Meu semestre no AcadFlow: do caos ao plano. acadflow.online' })
    } else {
      await download()
    }
  } catch { /* compartilhamento cancelado */ } finally {
    saving.value = false
  }
}

onMounted(async () => {
  addEventListener('keydown', onKey)
  raf = requestAnimationFrame(tick)
  try {
    data.value = (await dashboardApi.wrapped()).data
  } catch {
    toast.error('Não foi possível montar a sua retrospectiva agora.')
    router.push('/')
  }
})
onBeforeUnmount(() => { cancelAnimationFrame(raf); removeEventListener('keydown', onKey) })
</script>

<style scoped>
.wr {
  position: fixed; inset: 0; z-index: 60; overflow: hidden; color: #fff;
  background: #0b0a14; font-family: Geist, system-ui, sans-serif; user-select: none;
}
/* Aurora que muda de cor a cada story */
.wr-bg i { position: absolute; border-radius: 999px; filter: blur(90px); opacity: 0.5; transition: background 1.2s ease; animation: wr-drift 16s ease-in-out infinite alternate; }
.wr-bg i:nth-child(1) { width: 60vmax; height: 60vmax; left: -15vmax; top: -20vmax; background: var(--c1); }
.wr-bg i:nth-child(2) { width: 55vmax; height: 55vmax; right: -18vmax; bottom: -20vmax; background: var(--c2); animation-duration: 20s; }
.wr-bg i:nth-child(3) { width: 30vmax; height: 30vmax; left: 40%; top: 45%; background: var(--c1); opacity: 0.25; animation-duration: 24s; }
@keyframes wr-drift { to { transform: translate(6vmax, 4vmax) scale(1.12); } }
.wr-orb { position: absolute !important; inset: 0; opacity: 0.55; pointer-events: none; }
.wr-bg.still i { animation: none; opacity: 0.22; filter: blur(120px); }

.wr-top { position: absolute; z-index: 3; inset: 0 0 auto; display: flex; align-items: center; gap: 12px; padding: max(14px, env(safe-area-inset-top)) 16px 0; }
.wr-bars { flex: 1; display: flex; gap: 6px; }
.wr-bar { flex: 1; height: 3px; border-radius: 99px; background: rgb(255 255 255 / 0.22); overflow: hidden; }
.wr-bar span { display: block; height: 100%; background: #fff; border-radius: inherit; }
.wr-close { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 999px; color: #fff; background: rgb(255 255 255 / 0.1); border: 1px solid rgb(255 255 255 / 0.18); }
.wr-close svg { width: 18px; height: 18px; }

.wr-stage { position: absolute; inset: 0; z-index: 2; display: grid; place-items: center; padding: 70px 24px 40px; cursor: pointer; }
.wr-slide { max-width: 680px; width: 100%; text-align: center; display: grid; justify-items: center; gap: 14px; }
.wr-slide > * { animation: wr-in 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.wr-slide > *:nth-child(2) { animation-delay: 0.12s; }
.wr-slide > *:nth-child(3) { animation-delay: 0.24s; }
.wr-slide > *:nth-child(4) { animation-delay: 0.36s; }
.wr-slide > *:nth-child(5) { animation-delay: 0.48s; }
@keyframes wr-in { from { opacity: 0; transform: translateY(22px) scale(0.97); filter: blur(10px); } }

.wr-kicker { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: rgb(255 255 255 / 0.75); }
.wr-title { margin: 0; font-family: "Bricolage Grotesque", Geist, sans-serif; font-weight: 800; font-size: clamp(2.1rem, 6.5vw, 3.6rem); line-height: 1.02; letter-spacing: -0.03em; text-wrap: balance; }
.wr-title.sm { font-size: clamp(1.4rem, 4vw, 2rem); }
.wr-title.xl { font-size: clamp(2.6rem, 9vw, 5rem); }
.wr-grad { background: linear-gradient(100deg, #c4b5ff, #ff9ec9 55%, #ffd27a); -webkit-background-clip: text; background-clip: text; color: transparent; }
.wr-big { margin: 0; font-family: "Bricolage Grotesque", Geist, sans-serif; font-weight: 800; font-size: clamp(6rem, 26vw, 13rem); line-height: 0.9; letter-spacing: -0.05em; font-variant-numeric: tabular-nums; text-shadow: 0 10px 60px rgb(0 0 0 / 0.35); }
.wr-sub { margin: 0; max-width: 40ch; font-size: 17px; line-height: 1.5; color: rgb(255 255 255 / 0.78); }

.wr-week { display: flex; align-items: flex-end; gap: 10px; height: 180px; margin-top: 10px; }
.wr-col { display: flex; flex-direction: column; align-items: center; gap: 8px; height: 100%; justify-content: flex-end; }
.wr-col small { font-size: 12px; color: rgb(255 255 255 / 0.7); text-transform: capitalize; }
.wr-colbar { width: 30px; border-radius: 10px 10px 4px 4px; background: rgb(255 255 255 / 0.28); transform-origin: bottom; animation: wr-grow 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
.wr-colbar.best { background: linear-gradient(180deg, #fff, #ff9ec9); box-shadow: 0 0 30px rgb(255 158 201 / 0.7); }
@keyframes wr-grow { from { transform: scaleY(0); } }

.wr-avatar { width: 128px; height: 128px; border-radius: 999px; overflow: hidden; display: grid; place-items: center; font-size: 56px; font-weight: 800; background: linear-gradient(135deg, #7b4dff, #ff5fa2); box-shadow: 0 0 0 6px rgb(255 255 255 / 0.15), 0 20px 60px -10px rgb(255 95 162 / 0.6); }
.wr-avatar img { width: 100%; height: 100%; object-fit: cover; }

.wr-card { width: min(100%, 460px); display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 16px; border-radius: 26px; background: rgb(255 255 255 / 0.08); border: 1px solid rgb(255 255 255 / 0.16); backdrop-filter: blur(16px); }
.wr-card > div { display: grid; gap: 2px; padding: 14px; border-radius: 18px; background: rgb(255 255 255 / 0.06); text-align: left; }
.wr-card > div.wide { grid-column: 1 / -1; }
.wr-card strong { font-family: "Bricolage Grotesque", Geist, sans-serif; font-size: 28px; font-weight: 800; }
.wr-card span { font-size: 13px; color: rgb(255 255 255 / 0.72); }
.wr-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 6px; cursor: default; }
.wr-btn { padding: 12px 18px; border-radius: 14px; font-weight: 700; font-size: 14px; color: #fff; background: rgb(255 255 255 / 0.12); border: 1px solid rgb(255 255 255 / 0.2); transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1); }
.wr-btn:hover { transform: translateY(-2px); }
.wr-btn.primary { background: linear-gradient(135deg, #7b4dff, #ff5fa2); border-color: transparent; box-shadow: 0 12px 30px -10px rgb(123 77 255 / 0.7); }
.wr-btn:disabled { opacity: 0.6; }
@media (prefers-reduced-motion: reduce) {
  .wr-slide > *, .wr-colbar, .wr-bg i { animation: none; }
}
</style>
