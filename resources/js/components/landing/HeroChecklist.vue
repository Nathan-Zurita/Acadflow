<template>
  <div class="lp-glass t-ring" data-depth="1.6">
    <span class="glare" />
    <svg class="lp-ring" viewBox="0 0 120 120" aria-hidden="true">
      <defs><linearGradient id="lpRing" x1="0" x2="1"><stop offset="0" stop-color="#7b4dff" /><stop offset="1" stop-color="#ff5fa2" /></linearGradient></defs>
      <circle class="track" cx="60" cy="60" r="50" />
      <circle class="val" cx="60" cy="60" r="50" stroke="url(#lpRing)" stroke-dasharray="314.16" :stroke-dashoffset="314.16 * (1 - pct / 100)" />
    </svg>
    <div class="ring-label">{{ shown }}%</div>
    <small>da maquete pronta</small>
  </div>
  <div class="lp-glass t-tasks" data-depth="1">
    <span class="glare" />
    <h3>Feira de Ciências</h3>
    <p class="sub">Clique nas tarefas para concluir · entrega em 5 dias</p>
    <div v-for="k in list" :key="k.t" class="task" :class="{ done: k.done }">
      <button class="check" type="button" :aria-label="`${k.done ? 'Reabrir' : 'Concluir'}: ${k.t}`" @click="toggle(k, $event)">
        <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      </button>
      <span class="txt">{{ k.t }}</span>
      <span class="who" :style="{ background: PEOPLE[k.who][1] }">{{ PEOPLE[k.who][0] }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { PEOPLE } from './demoData'

const emit = defineEmits<{ done: [x: number, y: number] }>()

const list = reactive([
  { t: 'Comprar materiais', who: 3, done: true },
  { t: 'Montar o circuito', who: 0, done: true },
  { t: 'Testar a placa solar', who: 2, done: false },
  { t: 'Cartaz da feira', who: 1, done: false },
])
const pct = computed(() => Math.round(list.filter(k => k.done).length / list.length * 100))

// Porcentagem que conta até o valor novo
const shown = ref(pct.value)
watch(pct, (to, from) => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { shown.value = to; return }
  const t0 = performance.now()
  const step = (t: number) => {
    const p = Math.min(1, (t - t0) / 600)
    shown.value = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)))
    if (p < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
})

function toggle(k: (typeof list)[number], e: MouseEvent) {
  k.done = !k.done
  if (!k.done) return
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  emit('done', r.left + r.width / 2, r.top + r.height / 2)
}
</script>
