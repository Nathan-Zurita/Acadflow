<template>
  <div class="lp-glass ai">
    <div>
      <span class="tag"><i class="ico" v-html="icon('sparkles')" />Demonstração</span>
      <h2>Cole o enunciado. A IA monta o plano.</h2>
      <p>Escolha um exemplo ou escreva o seu trabalho. As tarefas aparecem no Kanban logo abaixo, com responsável e prioridade. Na sua conta, a IA lê o seu enunciado de verdade.</p>
      <div class="presets">
        <button v-for="(p, n) in PRESETS" :key="p.key" type="button" :aria-pressed="text === p.text" @click="text = PRESETS[n].text">{{ p.label }}</button>
      </div>
    </div>
    <div>
      <label for="lp-ai-text">Enunciado do trabalho</label>
      <textarea id="lp-ai-text" v-model="text" rows="4" maxlength="600" />
      <div class="row">
        <button ref="btn" class="btn primary" :class="{ loading: busy }" type="button" :disabled="busy || !text.trim()" @click="emit('generate', pickPlan(text), btn)">
          <i class="ico" v-html="icon('sparkles')" />{{ busy ? 'Gerando plano…' : count ? 'Gerar de novo' : 'Gerar plano com IA' }}
        </button>
        <span class="status" aria-live="polite">
          <template v-if="busy">A IA está lendo o enunciado…</template>
          <template v-else-if="count"><strong>{{ count }} tarefas</strong> criadas e distribuídas entre 4 membros.</template>
          <template v-else>O plano vai direto para o Kanban.</template>
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { icon } from './icons'
import { PRESETS, pickPlan, type DemoPlan } from './demoData'

defineProps<{ busy: boolean; count: number }>()
const emit = defineEmits<{ generate: [plan: DemoPlan, from: HTMLElement | null] }>()

const text = ref(PRESETS[0].text)
const btn = ref<HTMLElement | null>(null)
</script>
