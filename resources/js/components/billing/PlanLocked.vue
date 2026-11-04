<template>
  <div class="space-y-5">
    <div>
      <h1 class="font-display text-2xl font-extrabold tracking-tight text-strong">{{ info.title }}</h1>
      <p class="text-sm text-dark-400">{{ info.subtitle }}</p>
    </div>

    <section class="pl card !p-0">
      <!-- Prévia viva do recurso -->
      <div class="pl-stage" aria-hidden="true">
        <template v-if="feature === 'board'">
          <div class="pl-note n1">Roteiro do vídeo</div>
          <div class="pl-note n2">Ideia: abrir com uma pergunta</div>
          <div class="pl-note n3">Fontes até sexta</div>
          <svg class="pl-ink" viewBox="0 0 320 120"><path d="M14 90 C 70 20, 120 120, 180 60 S 280 30, 306 70" /></svg>
          <span class="pl-cursor c1"><i />Ana</span>
          <span class="pl-cursor c2"><i />Léo</span>
        </template>
        <template v-else-if="feature === 'report'">
          <div class="pl-doc">
            <b>Relatório de contribuição</b>
            <div v-for="(r, i) in DOC_ROWS" :key="i" class="pl-doc-row" :style="{ '--i': i }">
              <span>{{ r.name }}</span><i><s :style="{ width: `${r.share * 2.4}%` }" /></i><em>{{ r.share }}%</em>
            </div>
            <span class="pl-doc-code">AF-7K2Q-9MXD</span>
          </div>
        </template>
        <template v-else>
          <div class="pl-podium">
            <div v-for="(n, i) in ['Ana', 'Léo', 'Bia', 'Rui']" :key="n" class="pl-ped" :style="{ '--i': i }">
              <span class="pl-ped-name">{{ n }}</span>
            </div>
          </div>
          <div class="pl-clock"><span class="pl-clock-bar" /></div>
        </template>
        <span class="pl-lock">
          <Icon name="lock" :size="14" />
          Plano Pro
        </span>
      </div>

      <div class="pl-body">
        <ul class="pl-list">
          <li v-for="b in info.benefits" :key="b">
            <Icon name="check" :size="16" class="text-green-400 flex-shrink-0" />
            {{ b }}
          </li>
        </ul>

        <div class="pl-cta">
          <template v-if="project.is_owner && trialAvailable">
            <p class="text-sm text-dark-300">Experimente o Pro por 7 dias, sem cartão. Libera para todo mundo deste grupo.</p>
            <button type="button" class="btn-primary justify-center" :disabled="starting" @click="startTrial">
              {{ starting ? 'Liberando…' : 'Experimentar 7 dias grátis' }}
            </button>
            <RouterLink to="/settings/plans" class="pl-link">Ver os planos</RouterLink>
          </template>
          <template v-else-if="project.is_owner">
            <p class="text-sm text-dark-300">
              <template v-if="trialUsed">O teste grátis acabou, mas nada foi apagado: assinando, tudo volta como estava.</template>
              <template v-else>Com o Pro, isso fica liberado para todo mundo deste grupo.</template>
            </p>
            <RouterLink to="/settings/plans" class="btn-primary justify-center">{{ trialUsed ? 'Assinar o Pro' : 'Conhecer o Pro' }}</RouterLink>
          </template>
          <template v-else>
            <p class="text-sm text-dark-300">
              Quem libera é o dono do grupo<template v-if="ownerName">, {{ ownerName }}</template>.
              Quando o grupo estiver no Pro, isso aparece aqui para todo mundo.
            </p>
            <RouterLink to="/settings/plans" class="btn-secondary justify-center">Ver os planos</RouterLink>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Project } from '@/types'
import Icon from '@/components/ui/Icon.vue'
import { useFreePro } from '@/composables/useFreePro'
import { useAuthStore } from '@/stores/auth'

/**
 * No lugar do mural e do ensaio quando o plano do dono do grupo não inclui o
 * recurso. Nada é apagado: assinando o Pro, tudo volta como estava.
 */
const props = defineProps<{ feature: 'board' | 'rehearsal' | 'report'; project: Project }>()

const copy = {
  board: {
    title: 'Mural',
    subtitle: 'Um quadro livre do grupo: notas, desenhos, imagens e setas, com todo mundo mexendo junto.',
    benefits: [
      'Notas, canetas, formas e imagens num quadro sem fim',
      'Todo mundo desenhando ao mesmo tempo, ao vivo',
      'Cada um mexe no que criou, e o líder organiza tudo',
    ],
  },
  rehearsal: {
    title: 'Ensaio da apresentação',
    subtitle: 'Combinem a ordem e o tempo de cada um e ensaiem com o mesmo relógio para o grupo todo.',
    benefits: [
      'Ordem de fala e tempo de cada pessoa',
      'O bastão passa sozinho quando o tempo acaba',
      'No fim, quanto cada um falou de verdade',
    ],
  },
  report: {
    title: 'Relatório de contribuição',
    subtitle: 'Uma folha em PDF para entregar ao professor: quanto cada um participou e quem fez cada tarefa.',
    benefits: [
      'Participação de cada membro, com tarefas, prazos e horas de foco',
      'Lista de quem fez cada tarefa e se foi no prazo',
      'Código de verificação para o professor conferir a folha',
    ],
  },
}

const { trialAvailable, starting, startTrial } = useFreePro()
// Já usou o teste (e não tem Pro): o texto fala que nada se perdeu.
const auth = useAuthStore()
const trialUsed = computed(() => auth.user?.trial_available === false && !auth.user?.free_pro)

const info = computed(() => copy[props.feature])
const DOC_ROWS = [{ name: 'Ana', share: 34 }, { name: 'Léo', share: 27 }, { name: 'Bia', share: 22 }, { name: 'Rui', share: 17 }]
const ownerName = computed(() => props.project.owner?.name?.split(' ')[0] ?? '')
</script>

<style scoped>
.pl { overflow: hidden; }
.pl-stage {
  position: relative; height: 240px; overflow: hidden;
  background: radial-gradient(90% 90% at 50% 40%, rgb(123 77 255 / 0.18), transparent 70%), rgb(var(--d-800));
  border-bottom: 1px solid rgb(var(--d-700) / 0.7);
}
.pl-lock {
  position: absolute; top: 14px; right: 14px; display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 11px; border-radius: 999px; font-size: 12px; font-weight: 800; color: #fff;
  background: linear-gradient(135deg, #7b4dff, #ff5fa2); box-shadow: 0 8px 22px -10px #ff5fa2;
}

/* Mural */
.pl-note {
  position: absolute; width: 132px; padding: 12px; border-radius: 10px; font-size: 12.5px; font-weight: 700; line-height: 1.3;
  color: #3b2a00; box-shadow: 0 14px 26px -16px rgb(0 0 0 / 0.55); animation: pl-float 6s ease-in-out infinite;
}
.n1 { left: 9%; top: 22%; background: #fde68a; transform: rotate(-4deg); }
.n2 { left: 40%; top: 14%; background: #fbcfe8; color: #4a1030; transform: rotate(3deg); animation-delay: -2s; }
.n3 { right: 12%; top: 46%; background: #bbf7d0; color: #0f3d22; transform: rotate(-2deg); animation-delay: -4s; }
.pl-ink { position: absolute; left: 6%; bottom: 8%; width: 60%; height: 46%; overflow: visible; }
.pl-ink path {
  fill: none; stroke: #7b4dff; stroke-width: 4; stroke-linecap: round;
  stroke-dasharray: 420; stroke-dashoffset: 420; animation: pl-draw 5s ease-in-out infinite;
}
.pl-cursor { position: absolute; display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 800; color: #fff; }
.pl-cursor i { width: 10px; height: 10px; border-radius: 2px 50% 50% 50%; }
.pl-cursor.c1 { left: 30%; top: 62%; animation: pl-walk1 7s ease-in-out infinite; }
.pl-cursor.c1 i { background: #ff5fa2; }
.pl-cursor.c2 { left: 62%; top: 26%; animation: pl-walk2 8s ease-in-out infinite; }
.pl-cursor.c2 i { background: #22c55e; }

/* Relatório */
.pl-doc {
  position: absolute; left: 50%; top: 26px; width: 300px; max-width: 80%; translate: -50% 0; display: grid; gap: 9px; padding: 16px 18px 14px;
  border-radius: 10px; background: #fff; color: #16131f; box-shadow: 0 24px 40px -22px rgb(0 0 0 / 0.6); rotate: -2deg; animation: pl-float 6s ease-in-out infinite;
}
.pl-doc b { font-size: 13px; padding-bottom: 6px; border-bottom: 2px solid #7b4dff; }
.pl-doc-row { display: grid; grid-template-columns: 34px 1fr 32px; align-items: center; gap: 8px; font-size: 11px; font-weight: 700; }
.pl-doc-row i { height: 6px; border-radius: 99px; background: #f1eef8; overflow: hidden; }
.pl-doc-row s { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #7b4dff, #ff5fa2); transform-origin: left; animation: pl-grow 4s ease-out infinite; animation-delay: calc(var(--i) * 0.15s); }
.pl-doc-row em { font-style: normal; text-align: right; color: #6b6880; }
.pl-doc-code { justify-self: end; font: 700 10px ui-monospace, monospace; color: #6b6880; }
@keyframes pl-grow { 0% { transform: scaleX(0); } 30%, 100% { transform: scaleX(1); } }

/* Ensaio */
.pl-podium { position: absolute; inset: 0 0 46px; display: flex; align-items: flex-end; justify-content: center; gap: 18px; }
.pl-ped {
  position: relative; width: 64px; height: 70px; border-radius: 12px 12px 4px 4px;
  background: linear-gradient(180deg, rgb(var(--d-600)), rgb(var(--d-700))); animation: pl-turn 8s infinite; animation-delay: calc(var(--i) * 2s - 8s);
}
.pl-ped-name { position: absolute; left: 0; right: 0; bottom: 10px; text-align: center; font-size: 12px; font-weight: 800; color: rgb(var(--ink-strong)); }
.pl-clock { position: absolute; left: 50%; bottom: 22px; width: 300px; max-width: 70%; height: 8px; transform: translateX(-50%); border-radius: 999px; background: rgb(var(--d-700)); overflow: hidden; }
.pl-clock-bar { display: block; height: 100%; width: 100%; background: linear-gradient(90deg, #7b4dff, #ff5fa2); transform-origin: left; animation: pl-time 2s linear infinite; }

.pl-body { display: grid; gap: 20px; padding: 22px; grid-template-columns: minmax(0, 1fr); }
@media (min-width: 768px) { .pl-body { grid-template-columns: minmax(0, 1fr) 320px; align-items: center; } }
.pl-list { display: grid; gap: 10px; font-size: 14px; color: rgb(var(--d-200)); }
.pl-list li { display: flex; align-items: center; gap: 8px; }
.pl-cta { display: grid; gap: 12px; }
.pl-link { justify-self: center; font-size: 13px; font-weight: 600; color: rgb(var(--d-400)); }
.pl-link:hover { color: rgb(var(--ink-strong)); }

@keyframes pl-float { 50% { translate: 0 -8px; } }
@keyframes pl-draw { 0% { stroke-dashoffset: 420; } 55%, 80% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: -420; } }
@keyframes pl-walk1 { 50% { translate: 90px -40px; } }
@keyframes pl-walk2 { 50% { translate: -110px 50px; } }
@keyframes pl-turn {
  0%, 25% { height: 96px; background: linear-gradient(180deg, #a78bfa, #7b4dff); box-shadow: 0 0 30px -6px #7b4dff; }
  26%, 100% { height: 70px; background: linear-gradient(180deg, rgb(var(--d-600)), rgb(var(--d-700))); box-shadow: none; }
}
@keyframes pl-time { from { transform: scaleX(1); } to { transform: scaleX(0); } }
@media (prefers-reduced-motion: reduce) {
  .pl-stage *, .pl-stage { animation: none !important; }
  .pl-ink path { stroke-dashoffset: 0; }
}
:global(html[data-theme="light"] .pl-stage) { background: radial-gradient(90% 90% at 50% 40%, rgb(123 77 255 / 0.12), transparent 70%), #fff; }
</style>
