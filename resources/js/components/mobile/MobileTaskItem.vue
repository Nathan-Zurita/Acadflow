<template>
  <div class="mt" :class="{ done, late: !done && overdue, waiting }" role="button" tabindex="0" @click="$emit('open')" @keydown.enter="$emit('open')">
    <button type="button" class="mt-check" :class="{ on: done }" :aria-label="done ? 'Concluída' : 'Marcar como concluída'" @click.stop="!done && $emit('complete')">
      <svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
    </button>
    <span class="mt-text">
      <b>{{ title }}</b>
      <span v-if="sub">{{ sub }}</span>
    </span>
    <span v-if="chip" class="mt-chip" :class="chipTone">{{ chip }}</span>
    <span v-if="who" class="mt-who" :style="{ background: whoColor }">{{ who }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

/** Tarefa em linha, do tamanho do dedo: caixinha para concluir, título e prazo. */
const props = defineProps<{
  title: string
  sub?: string
  dueDate?: string | null
  overdue?: boolean
  done?: boolean
  waiting?: boolean
  who?: string
  whoColor?: string
}>()
defineEmits<{ (e: 'open'): void; (e: 'complete'): void }>()

// Datas no dia local (não em UTC: à noite o UTC já é amanhã)
const ymd = (d: Date) => d.toLocaleDateString('sv-SE')
const today = () => ymd(new Date())
const chip = computed(() => {
  if (props.waiting) return 'aprovar'
  if (props.done || !props.dueDate) return ''
  if (props.overdue) return 'atrasada'
  const d = props.dueDate.slice(0, 10)
  if (d === today()) return 'hoje'
  const tomorrow = ymd(new Date(Date.now() + 86_400_000))
  if (d === tomorrow) return 'amanhã'
  const dt = new Date(`${d}T12:00:00`)
  const days = (dt.getTime() - Date.now()) / 86_400_000
  return days < 6
    ? dt.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
    : dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
})
const chipTone = computed(() => (props.waiting ? 'a' : props.overdue ? 'r' : chip.value === 'hoje' ? 'a' : ''))
</script>

<style scoped>
.mt {
  display: flex; align-items: center; gap: 11px; min-height: 58px; padding: 10px 12px; border-radius: 16px;
  background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700) / 0.9); cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.mt:active { background: rgb(var(--d-800)); }
.mt.waiting { border-color: rgb(245 158 11 / 0.45); }
.mt-check {
  flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 9px; border: 2px solid rgb(var(--d-600));
  color: transparent; transition: background-color 0.2s, border-color 0.2s, transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.mt-check:active { transform: scale(0.85); }
.mt-check.on { background: #16a34a; border-color: #16a34a; color: #fff; }
.mt-check svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.mt-text { flex: 1; min-width: 0; display: grid; }
.mt-text b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14.5px; font-weight: 700; color: rgb(var(--ink-strong)); }
.mt-text span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: rgb(var(--d-400)); }
.mt.done .mt-text b { color: rgb(var(--d-400)); text-decoration: line-through; }
.mt-chip { flex: none; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; color: rgb(var(--d-200)); background: rgb(var(--d-800)); }
.mt-chip.a { color: #f59e0b; background: rgb(245 158 11 / 0.15); }
.mt-chip.r { color: #ef4444; background: rgb(239 68 68 / 0.14); }
.mt-who { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 999px; font-size: 11px; font-weight: 800; color: #fff; }
</style>
