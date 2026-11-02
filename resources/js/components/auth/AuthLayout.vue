<template>
  <div class="aurora-theme relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-dark-950 px-4 py-6 text-dark-100 sm:px-6">
    <!-- ============================ BACKGROUND VIVO ============================ -->
    <AuthBackground />

    <!-- Modo claro / noturno (mesma escolha da página inicial) -->
    <ThemeToggle class="!absolute right-4 top-4 z-20 sm:right-6 sm:top-5" />

    <!-- ============ RETÂNGULO "LIQUID GLASS" (marca + formulário) ============ -->
    <div class="auth-card relative z-10 grid w-full max-w-md overflow-hidden rounded-[26px] lg:max-w-4xl lg:grid-cols-[1.02fr_1fr]">
      <!-- Painel de marca — somente desktop -->
      <aside class="brand-side relative hidden flex-col justify-center gap-12 overflow-hidden p-9 lg:flex xl:p-10">
        <!-- Topo: logo + wordmark -->
        <RouterLink to="/" class="flex items-center gap-3 animate-rise" style="animation-delay: 40ms">
          <BrandMark size="md" />
          <div class="leading-tight">
            <span class="block font-display text-lg font-extrabold tracking-tight text-strong">AcadFlow</span>
            <span class="block text-xs font-medium text-dark-400">Organização acadêmica com IA</span>
          </div>
        </RouterLink>

        <!-- Meio: headline + features -->
        <div class="max-w-md">
          <h2 class="animate-rise font-display text-[2.35rem] font-extrabold leading-[1.02] tracking-tight text-strong" style="animation-delay: 120ms">
            Seu trabalho da faculdade sai do caos e vira <span class="hl">plano.</span>
          </h2>
          <p class="animate-rise mt-4 text-[15px] leading-relaxed text-dark-400" style="animation-delay: 200ms">
            Kanban, calendário, reuniões e uma IA que transforma o enunciado em tarefas.
            Feito para estudante: bonito, rápido e sem complicação.
          </p>

          <ul class="mt-9 space-y-4">
            <li
              v-for="(f, i) in features"
              :key="f.title"
              class="group flex items-start gap-4 animate-rise"
              :style="{ animationDelay: `${280 + i * 90}ms` }"
            >
              <span class="feature-icon" :style="{ '--tint': f.tint }">
                <span v-html="f.icon" class="flex h-5 w-5 items-center justify-center" />
              </span>
              <div>
                <p class="text-sm font-semibold text-dark-100">{{ f.title }}</p>
                <p class="text-[13px] leading-snug text-dark-400">{{ f.desc }}</p>
              </div>
            </li>
          </ul>
        </div>

      </aside>

      <!-- Área do formulário -->
      <main class="flex flex-col justify-center p-6 sm:p-8" :class="compact ? 'lg:px-9 lg:py-5' : 'lg:p-9'">
        <!-- Logo compacto (mobile/tablet) -->
        <RouterLink v-if="!hideMobileLogo" to="/" class="mb-6 flex flex-col items-center gap-3 lg:hidden animate-scale-in">
          <BrandMark size="md" />
          <span class="font-display text-lg font-extrabold tracking-tight text-strong">AcadFlow</span>
        </RouterLink>

        <div class="w-full">
          <slot />
        </div>

        <div class="mt-5 w-full">
          <slot name="footer" />
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import BrandMark from './BrandMark.vue'
import AuthBackground from './AuthBackground.vue'
import ThemeToggle from '@/components/ui/ThemeToggle.vue'

defineProps<{ hideMobileLogo?: boolean; compact?: boolean }>()

const features = [
  {
    title: 'Kanban do grupo',
    desc: 'Todo mundo vê o que falta, quem está fazendo e o que já foi entregue.',
    tint: '123 77 255',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>`,
  },
  {
    title: 'Calendário inteligente',
    desc: 'Prazos e reuniões numa linha do tempo, com lembrete na véspera.',
    tint: '236 63 140',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`,
  },
  {
    title: 'IA que entende o enunciado',
    desc: 'Cole o texto da disciplina e receba o plano completo para revisar.',
    tint: '14 165 233',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5"><path d="M12 3l1.9 4.6L18.5 9.5 14 11.4 12 16l-2-4.6L5.5 9.5 10 7.6 12 3z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/></svg>`,
  },
]
</script>

<style scoped>
/* ---------------- Cartão de vidro ---------------- */
.auth-card {
  background: linear-gradient(155deg, rgb(var(--d-800) / 0.6), rgb(var(--d-900) / 0.5));
  backdrop-filter: blur(25px) saturate(160%);
  -webkit-backdrop-filter: blur(30px) saturate(160%);
  border: 1px solid rgb(var(--d-50) / 0.1);
  box-shadow:
    0 40px 90px -30px rgb(0 0 0 / 0.75),
    0 8px 30px -12px rgb(0 0 0 / 0.5),
    inset 0 1px 0 0 rgb(255 255 255 / 0.08);
}
:global(html[data-theme="light"] .auth-card) {
  background: rgb(255 255 255 / 0.66);
  border-color: rgb(255 255 255 / 0.9);
  box-shadow: 0 40px 90px -36px rgb(60 30 140 / 0.4), 0 8px 30px -14px rgb(60 30 140 / 0.18);
}

/* Lado da marca: leve tint em accent + divisória fina separando do formulário. */
.brand-side {
  background: linear-gradient(160deg, rgb(var(--accent-500) / 0.1), transparent 62%);
}
.brand-side::after {
  content: '';
  position: absolute;
  top: 8%;
  bottom: 8%;
  right: 0;
  width: 1px;
  background: linear-gradient(to bottom, transparent, rgb(var(--d-50) / 0.12), transparent);
}

/* Palavra em degradê, igual à página inicial */
.hl {
  background: linear-gradient(100deg, #7b4dff, #ff5fa2 55%, #ffb547);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: flow 6s ease-in-out infinite alternate;
}
@keyframes flow { to { background-position: 100% 0; } }

/* ---------------- Ícones dos recursos ---------------- */
.feature-icon {
  display: inline-flex;
  height: 2.25rem;
  width: 2.25rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 0.75rem;
  color: rgb(var(--tint));
  background: rgb(var(--tint) / 0.13);
  border: 1px solid rgb(var(--tint) / 0.22);
  transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.3s;
}
.group:hover .feature-icon {
  transform: translateY(-2px) rotate(-6deg) scale(1.06);
  background: rgb(var(--tint) / 0.2);
}
@media (prefers-reduced-motion: reduce) { .hl { animation: none; } }
</style>
