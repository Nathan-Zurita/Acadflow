<template>
  <div ref="page" class="lp" @pointermove="onGlow">
    <div class="aur" aria-hidden="true"><i /><i /><i /><i /></div>
    <div class="grain" aria-hidden="true" />
    <div class="cglow" aria-hidden="true" />

    <header class="lp-nav">
      <div class="wrap">
        <RouterLink to="/" class="lp-brand"><img src="/imagem/acadflow.png" alt=""><span>AcadFlow</span></RouterLink>
        <nav class="lp-links" aria-label="Seções">
          <a href="#ia">IA</a>
          <a href="#kanban">Kanban</a>
          <a href="#recursos">Recursos</a>
          <a href="#precos">Preços</a>
          <a href="#duvidas">Dúvidas</a>
        </nav>
        <div class="lp-actions">
          <button
            ref="themeBtn" class="theme-btn" type="button" :aria-pressed="isDark"
            :aria-label="isDark ? 'Usar modo claro' : 'Usar modo noturno'" @click="toggleTheme(themeBtn)"
          >
            <span class="sun" v-html="icon('sun')" /><span class="moon" v-html="icon('moon')" />
          </button>
          <RouterLink to="/login" class="lp-login">Entrar</RouterLink>
          <RouterLink to="/register" class="btn primary small">Criar conta</RouterLink>
        </div>
      </div>
    </header>

    <main class="wrap">
      <section class="hero">
        <div>
          <span class="chip"><span class="dot" />Seu grupo inteiro na mesma página</span>
          <h1>
            <template v-for="(w, i) in WORDS" :key="i"><span class="w" :style="{ animationDelay: i * 0.06 + 's' }">{{ w }}</span>{{ ' ' }}</template>
            <span class="hl" :style="{ animationDelay: `0s, ${WORDS.length * 0.06}s` }">plano.<svg class="sq" viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M3 13 Q 45 3, 90 11 T 180 10 T 297 8" /></svg></span>
          </h1>
          <p class="lead">Kanban, calendário, reuniões e uma IA que transforma o enunciado em tarefas. Feito para estudante: bonito, rápido e sem complicação.</p>
          <div class="ctas">
            <RouterLink to="/register" class="btn primary"><i class="ico" v-html="icon('sparkles')" />Criar meu primeiro projeto</RouterLink>
            <button class="btn ghost" type="button" :aria-pressed="chaos" @click="setChaos(!chaos)">
              <i class="ico" v-html="icon(chaos ? 'target' : 'shuffle')" />{{ chaos ? 'Organizar' : 'Ver o caos' }}
            </button>
          </div>
          <div class="shape-box">
            <div class="lbl">Veja o AcadFlow por dentro</div>
            <div class="shapes" role="group" aria-label="Forma da esfera">
              <button v-for="s in SHAPES" :key="s.key" type="button" :aria-pressed="shape === s.key" @click="setShape(s.key, true)">
                <i class="ico" v-html="icon(s.icon)" />{{ s.label }}
              </button>
            </div>
            <p :key="shape" class="shape-cap" aria-live="polite">{{ SHAPES.find(s => s.key === shape)?.cap }}</p>
          </div>
        </div>

        <div ref="stage" class="stage" @pointermove="onTilt" @pointerleave="resetTilt">
          <div ref="host" class="orb-host">
            <span
              v-for="(c, n) in chips" :key="n" :ref="el => { chipEls[n] = el as HTMLElement | null }"
              class="fchip" :class="{ extra: n === 3, hot: hot === n }"
              @pointerenter="hover(n)" @pointerleave="hover(null)"
            >
              <span v-if="c.avatars" class="avs"><i v-for="p in PEOPLE" :key="p[0]" :style="{ background: p[1] }">{{ p[0] }}</i></span>
              <i v-else class="ico" :style="{ color: c.color }" v-html="icon(c.icon!)" />
              <span><strong>{{ c.strong }}</strong>{{ c.rest }}</span>
            </span>
          </div>
          <HeroChecklist @done="celebrate" />
        </div>
      </section>

      <section id="ia" v-reveal>
        <AiPlanDemo :busy="busy" :count="aiCount" @generate="generate" />
      </section>

      <section id="kanban" v-reveal>
        <DemoKanban v-model="tasks" :title="kbTitle" @moved="onMoved" />
      </section>

      <section id="recursos">
        <div class="sec-head">
          <h2>Tudo o que o grupo precisa</h2>
          <p>Clique num recurso e veja as partículas mudarem de forma lá em cima.</p>
        </div>
        <div v-reveal class="feats">
          <button
            v-for="f in FEATS" :key="f.title" class="feat" type="button"
            @click="pickFeature(f.shape)" @pointermove="tiltFeat" @pointerleave="untiltFeat"
          >
            <span class="glare" />
            <div class="ib" :style="{ background: f.bg, color: f.fg }"><i class="ico" v-html="icon(f.icon)" /></div>
            <h3>{{ f.title }}</h3>
            <p>{{ f.text }}</p>
          </button>
        </div>
        <div v-reveal class="stats">
          <div v-for="s in STATS" :key="s[0]" class="stat"><div class="big">{{ s[0] }}</div><p>{{ s[1] }}</p></div>
        </div>
      </section>

      <LandingPricing v-reveal />
      <LandingFaq v-reveal />

      <section v-reveal class="lp-glass cta-final">
        <h2>O próximo trabalho já pode começar organizado.</h2>
        <p>Crie o projeto, chame o grupo e deixe a IA montar o primeiro plano. Leva menos de um minuto.</p>
        <div class="ctas">
          <RouterLink to="/register" class="btn primary"><i class="ico" v-html="icon('sparkles')" />Criar conta grátis</RouterLink>
          <RouterLink to="/login" class="btn ghost">Já tenho conta</RouterLink>
        </div>
      </section>
    </main>

    <footer class="lp-foot">
      <div class="wrap lp-foot-grid">
        <div class="lp-foot-brand">
          <RouterLink to="/" class="lp-brand"><img src="/imagem/acadflow.png" alt=""><span>AcadFlow</span></RouterLink>
          <p>Organização de trabalhos em grupo para estudantes: Kanban, calendário, mural e uma IA que transforma o enunciado em tarefas.</p>
        </div>
        <nav aria-label="Produto">
          <h4>Produto</h4>
          <a href="#recursos">Recursos</a>
          <a href="#precos">Preços</a>
          <a href="#duvidas">Perguntas frequentes</a>
          <RouterLink to="/register">Criar conta grátis</RouterLink>
        </nav>
        <nav aria-label="Suporte">
          <h4>Suporte</h4>
          <a :href="`mailto:${legal.support_email}`">{{ legal.support_email }}</a>
          <RouterLink to="/login">Entrar na conta</RouterLink>
        </nav>
        <nav aria-label="Documentos">
          <h4>Legal</h4>
          <RouterLink to="/termos">Termos de uso</RouterLink>
          <RouterLink to="/privacidade">Política de privacidade</RouterLink>
        </nav>
      </div>
      <div class="wrap lp-foot-bottom">
        <span>© {{ year }} AcadFlow<template v-if="legal.provider_name"> · {{ legal.provider_name }}</template><template v-if="legal.provider_document"> · {{ legal.provider_document }}</template><template v-if="legal.provider_address"> · {{ legal.provider_address }}</template>. Feito no Brasil para quem estuda.</span>
        <span>Pagamentos processados pelo Asaas</span>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import '../../css/landing.css'
import { onBeforeUnmount, onMounted, ref, watch, type Directive } from 'vue'
import { useTheme } from '@/composables/useTheme'
import { useLegalInfo } from '@/composables/useLegalInfo'
import AiPlanDemo from '@/components/landing/AiPlanDemo.vue'
import DemoKanban from '@/components/landing/DemoKanban.vue'
import HeroChecklist from '@/components/landing/HeroChecklist.vue'
import LandingPricing from '@/components/landing/LandingPricing.vue'
import LandingFaq from '@/components/landing/LandingFaq.vue'
import { confetti } from '@/components/orb/confetti'
import { PEOPLE, newId, startTasks, type DemoCol, type DemoPlan } from '@/components/landing/demoData'
import { icon, type LandingIcon } from '@/components/landing/icons'
import { LivingOrb, type OrbShape, type SatPoint } from '@/components/orb/livingOrb'

const WORDS = ['Seu', 'trabalho', 'da', 'faculdade', 'sai', 'do', 'caos', 'e', 'vira']
const SHAPES: { key: OrbShape; icon: LandingIcon; label: string; cap: string }[] = [
  { key: 'sphere', icon: 'globe', label: 'Plano', cap: 'O plano do grupo: cada ponto é uma tarefa no lugar certo.' },
  { key: 'kanban', icon: 'kanban', label: 'Kanban', cap: 'As partículas viram as colunas: a fazer, em andamento e concluída.' },
  { key: 'calendar', icon: 'calendar', label: 'Calendário', cap: 'Um mês inteiro; os quadrados cheios são dias de entrega e reunião.' },
  { key: 'team', icon: 'users', label: 'Equipe', cap: 'O projeto no centro e os 4 membros em órbita, cada um com sua parte.' },
]
const FEATS: { icon: LandingIcon; title: string; text: string; bg: string; fg: string; shape: OrbShape }[] = [
  { icon: 'kanban', title: 'Kanban do grupo', text: 'Arraste, conclua e comemore. Todo mundo vê o que falta e quem está fazendo.', bg: '#efe7ff', fg: '#7b4dff', shape: 'kanban' },
  { icon: 'calendar', title: 'Calendário inteligente', text: 'Prazos e reuniões numa linha do tempo, com lembrete por e-mail na véspera.', bg: '#ffe7f1', fg: '#e8457f', shape: 'calendar' },
  { icon: 'video', title: 'Reuniões e equipe', text: 'Pauta, presença e quem ficou com cada parte, sem grupo perdido no WhatsApp.', bg: '#e3f6ff', fg: '#0f9bd7', shape: 'team' },
  { icon: 'sparkles', title: 'IA que entende o enunciado', text: 'Cole o texto ou o PDF da disciplina e receba o plano completo para revisar.', bg: '#f3ffd6', fg: '#4d7c0f', shape: 'sphere' },
]
const STATS: [string, string][] = [
  ['Grátis', 'para começar com o seu grupo'],
  ['Um lugar', 'para tarefas, prazos, arquivos e reuniões'],
  ['Segundos', 'para a IA transformar o enunciado em plano'],
]

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const wait = (ms: number) => new Promise(r => setTimeout(r, reduce ? 0 : ms))
const year = new Date().getFullYear()
// Quem vende e o e-mail de atendimento (config/legal.php)
const legal = useLegalInfo()

const page = ref<HTMLElement | null>(null)
const stage = ref<HTMLElement | null>(null)
const host = ref<HTMLElement | null>(null)
const themeBtn = ref<HTMLElement | null>(null)
const { isDark, toggle: toggleTheme } = useTheme()

/* ── Esfera ─────────────────────────────────────────────── */
let orb: LivingOrb | null = null
const shape = ref<OrbShape>('sphere')
const chaos = ref(false)
let auto = true
const stopAuto = () => { auto = false }

function setChaos(c: boolean) {
  chaos.value = c
  orb?.setFraction(c ? 0 : 1)
  if (c) stopAuto()
}
function setShape(s: OrbShape, user = false) {
  if (user) stopAuto()
  shape.value = s
  orb?.setShape(s)
  if (chaos.value) setChaos(false)
  orb?.pulse()
}
function pickFeature(s: OrbShape) {
  setShape(s, true)
  stage.value?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
}
function celebrate(x: number, y: number) {
  confetti(x, y)
  orb?.pulse()
}

/* ── Selos que andam nos anéis ─────────────────────────────── */
const aiCount = ref(0)
interface Chip { icon?: LandingIcon; color?: string; avatars?: boolean; strong: string; rest: string }
const chips = ref<Chip[]>([
  { icon: 'sparkles', color: '#7b4dff', strong: '12 tarefas', rest: ' criadas pela IA' },
  { icon: 'check', color: '#16a34a', strong: 'Prazo', rest: ' em dia' },
  { avatars: true, strong: '4 membros', rest: '' },
  { icon: 'video', color: '#ff5fa2', strong: 'Reunião', rest: ' amanhã, 19h' },
])
watch(aiCount, n => { if (n) chips.value[0].strong = `${n} tarefas` })
const chipEls: (HTMLElement | null)[] = []
const hot = ref<number | null>(null)
function hover(n: number | null) {
  hot.value = n
  orb?.setOrbit(n === null)
}
// Cada selo segue a bolinha do seu anel; atrás da esfera fica menor e apagado
function placeChips(pts: SatPoint[]) {
  const h = host.value
  if (!h) return
  const W = h.clientWidth, H = h.clientHeight
  pts.forEach((p, n) => {
    const c = chipEls[n]
    if (!c) return
    const w2 = c.offsetWidth / 2, h2 = c.offsetHeight / 2
    const x = Math.max(w2, Math.min(W - w2, p.x)), y = Math.max(h2, Math.min(H - h2, p.y)), back = p.z < -0.4
    c.style.transform = `translate(${x - w2}px, ${y - h2}px) scale(${back ? 0.88 : 1})`
    c.style.opacity = String((back ? (W < 480 ? 0 : 0.5) : 1) * p.a)
    c.style.zIndex = back ? '0' : '3'
  })
}

/* ── Gerador de IA + Kanban ──────────────────────────────── */
const tasks = ref(startTasks())
const kbTitle = ref('Seminário de Sociologia · Mobilidade urbana')
const busy = ref(false)
let alive = true

async function generate(plan: DemoPlan, from: HTMLElement | null) {
  if (busy.value) return
  busy.value = true
  stopAuto()
  // Enquanto a IA "pensa" as partículas viram caos; com o plano pronto, viram o Kanban
  if (chaos.value) chaos.value = false
  orb?.setFraction(0)
  await wait(1100)
  if (!alive) return
  tasks.value.splice(0)
  orb?.setFraction(1)
  setShape('kanban', true)
  kbTitle.value = plan.title
  for (const [t, tag, who] of plan.plan) {
    await wait(260)
    if (!alive) return
    tasks.value.push({ id: newId(), t, tag, who, col: 'todo' })
  }
  busy.value = false
  aiCount.value = plan.plan.length
  const r = from?.getBoundingClientRect()
  if (r) confetti(r.left + r.width / 2, r.top + r.height / 2, 110)
  orb?.pulse()
}

function onMoved(col: DemoCol, changed: boolean, x: number, y: number) {
  if (col === 'done' && changed) celebrate(x, y)
}

/* ── Efeitos da página ─────────────────────────────────────── */
function onGlow(e: PointerEvent) {
  const el = page.value
  if (!el) return
  const r = el.getBoundingClientRect()
  el.style.setProperty('--cx', `${e.clientX - r.left}px`)
  el.style.setProperty('--cy', `${e.clientY - r.top}px`)
}
// Cartões de vidro do palco inclinam com o mouse
function onTilt(e: PointerEvent) {
  const s = stage.value
  if (!s || reduce || e.pointerType === 'touch') return
  const r = s.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5
  s.querySelectorAll<HTMLElement>('.lp-glass[data-depth]').forEach(c => {
    const d = Number(c.dataset.depth)
    c.style.transform = `rotateY(${x * 12 * d}deg) rotateX(${-y * 9 * d}deg) translateZ(${d * 20}px)`
    const cr = c.getBoundingClientRect()
    c.style.setProperty('--gx', `${e.clientX - cr.left}px`)
    c.style.setProperty('--gy', `${e.clientY - cr.top}px`)
  })
}
function resetTilt() {
  stage.value?.querySelectorAll<HTMLElement>('.lp-glass[data-depth]').forEach(c => { c.style.transform = '' })
}
function tiltFeat(e: PointerEvent) {
  if (reduce || e.pointerType === 'touch') return
  const f = e.currentTarget as HTMLElement, r = f.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5
  f.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 12}deg) translateY(-4px)`
  f.style.setProperty('--gx', `${e.clientX - r.left}px`)
  f.style.setProperty('--gy', `${e.clientY - r.top}px`)
}
function untiltFeat(e: PointerEvent) { (e.currentTarget as HTMLElement).style.transform = '' }

// Entrada ao rolar: só deslocamento, o conteúdo nunca fica invisível
const io = new IntersectionObserver(es => es.forEach(en => {
  if (!en.isIntersecting) return
  en.target.classList.add('in')
  io.unobserve(en.target)
}), { threshold: 0.15 })
const vReveal: Directive<HTMLElement> = {
  mounted: el => { el.classList.add('reveal'); io.observe(el) },
}

// Tecla C: ver o caos / organizar
function onKey(e: KeyboardEvent) {
  if ((e.key !== 'c' && e.key !== 'C') || e.ctrlKey || e.metaKey || e.altKey) return
  if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable]')) return
  if (orb) setChaos(!chaos.value)
}

let cycle: ReturnType<typeof setTimeout> | null = null
const prevTitle = document.title

onMounted(() => {
  document.title = 'AcadFlow · Organização acadêmica com IA para o seu grupo'
  document.documentElement.classList.add('lp-page')
  addEventListener('keydown', onKey)
  if (host.value && stage.value) {
    try {
      orb = new LivingOrb(host.value, { track: stage.value, dark: isDark.value, onFrame: placeChips, onInteract: stopAuto })
    } catch {
      orb = null // sem WebGL: a página continua funcionando sem a esfera
    }
  }
  // As formas trocam sozinhas até a pessoa interagir
  if (orb && !reduce) {
    let n = 0
    const tick = () => {
      if (!auto) return
      n = (n + 1) % SHAPES.length
      setShape(SHAPES[n].key)
      cycle = setTimeout(tick, 5200)
    }
    cycle = setTimeout(tick, 5200)
  }
})

watch(isDark, d => orb?.setDark(d))

onBeforeUnmount(() => {
  alive = false
  if (cycle) clearTimeout(cycle)
  removeEventListener('keydown', onKey)
  io.disconnect()
  orb?.destroy()
  orb = null
  document.documentElement.classList.remove('lp-page')
  document.title = prevTitle
})
</script>
