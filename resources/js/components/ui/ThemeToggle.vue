<template>
  <button
    ref="btn" type="button" class="theme-toggle" :aria-pressed="isDark"
    :aria-label="isDark ? 'Usar modo claro' : 'Usar modo noturno'" :title="isDark ? 'Modo claro' : 'Modo noturno'"
    @click="toggle(btn)"
  >
    <svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" /></svg>
    <svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.3A8.5 8.5 0 0 1 9.7 3.5a8.5 8.5 0 1 0 10.8 10.8Z" /></svg>
  </button>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useTheme } from '@/composables/useTheme'

const { isDark, toggle } = useTheme()
const btn = ref<HTMLElement | null>(null)
</script>

<style scoped>
.theme-toggle {
  position: relative;
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  flex: 0 0 auto;
  overflow: hidden;
  border-radius: 9999px;
  color: rgb(var(--d-200));
  background: rgb(var(--d-900) / 0.6);
  border: 1px solid rgb(var(--d-700) / 0.8);
  backdrop-filter: blur(10px);
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), color 0.2s;
}
.theme-toggle:hover { transform: rotate(-12deg) scale(1.06); }
.theme-toggle svg {
  position: absolute;
  width: 1.2rem;
  height: 1.2rem;
  transition: transform 0.5s cubic-bezier(0.34, 1.4, 0.5, 1), opacity 0.3s;
}
/* Claro mostra o sol; noturno mostra a lua (amarela) */
.moon { transform: translateY(120%) rotate(-90deg); opacity: 0; color: #ffd772; }
:global(html[data-theme="dark"] .theme-toggle .sun) { transform: translateY(-120%) rotate(90deg); opacity: 0; }
:global(html[data-theme="dark"] .theme-toggle .moon) { transform: none; opacity: 1; }
</style>
