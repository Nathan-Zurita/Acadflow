<template>
  <div v-if="members.length > 1" class="online" :title="names">
    <span class="online-dot" aria-hidden="true" />
    <div class="online-stack">
      <span
        v-for="m in shown" :key="m.id" class="online-av" :style="{ '--ring': presenceColor(m.id) }"
        :aria-label="m.id === meId ? `${m.name} (você)` : m.name"
      >
        <img v-if="m.avatar" :src="m.avatar" alt="">
        <span v-else>{{ m.name.charAt(0).toUpperCase() }}</span>
      </span>
      <span v-if="members.length > shown.length" class="online-av more">+{{ members.length - shown.length }}</span>
    </div>
    <span class="online-label">{{ members.length }} online agora</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { presenceColor, type PresenceMember } from '@/composables/useProjectPresence'

/** Quem do grupo está no projeto agora (aparece só com 2+ pessoas). */
const props = defineProps<{ members: PresenceMember[]; meId: number }>()
// Os colegas primeiro; você por último
const ordered = computed(() => [...props.members].sort((a, b) => Number(a.id === props.meId) - Number(b.id === props.meId)))
const shown = computed(() => ordered.value.slice(0, 5))
const names = computed(() => ordered.value.map(m => (m.id === props.meId ? `${m.name} (você)` : m.name)).join(', '))
</script>

<style scoped>
.online { display: inline-flex; align-items: center; gap: 0.55rem; padding: 0.3rem 0.75rem 0.3rem 0.6rem; border-radius: 999px; border: 1px solid rgb(var(--d-700) / 0.9); background: rgb(var(--d-900) / 0.6); animation: online-in 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
@keyframes online-in { from { opacity: 0; transform: scale(0.9); } }
.online-dot { width: 8px; height: 8px; border-radius: 99px; background: #22c55e; box-shadow: 0 0 0 3px rgb(34 197 94 / 0.25); animation: online-pulse 1.8s ease-in-out infinite; }
@keyframes online-pulse { 50% { box-shadow: 0 0 0 6px rgb(34 197 94 / 0); } }
.online-stack { display: flex; }
.online-av { width: 26px; height: 26px; margin-left: -7px; border-radius: 999px; overflow: hidden; display: grid; place-items: center; font-size: 11px; font-weight: 800; color: #fff; background: var(--ring); box-shadow: 0 0 0 2px rgb(var(--d-900)), 0 0 0 3.5px var(--ring); transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1); }
.online-av:first-child { margin-left: 0; }
.online-av:hover { transform: translateY(-3px) scale(1.12); z-index: 1; }
.online-av img { width: 100%; height: 100%; object-fit: cover; }
.online-av.more { background: rgb(var(--d-700)); color: rgb(var(--d-200)); box-shadow: 0 0 0 2px rgb(var(--d-900)); }
.online-label { font-size: 12px; font-weight: 600; color: rgb(var(--d-300)); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .online, .online-dot { animation: none; } }
</style>
