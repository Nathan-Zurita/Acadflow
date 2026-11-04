<template>
  <Teleport to="body">
    <!-- No celular os avisos ficam em cima da barra de baixo, na largura da tela -->
    <div class="toast-stack pointer-events-none fixed z-[300] flex flex-col gap-2">
      <TransitionGroup
        enter-active-class="transition-all duration-300 ease-out"
        enter-from-class="opacity-0 translate-y-4 sm:translate-y-0 sm:translate-x-8 scale-95"
        enter-to-class="opacity-100 translate-x-0 translate-y-0 scale-100"
        leave-active-class="transition-all duration-200 ease-in"
        leave-from-class="opacity-100 translate-x-0 scale-100"
        leave-to-class="opacity-0 translate-y-2 sm:translate-y-0 sm:translate-x-8 scale-95"
      >
        <div
          v-for="t in toasts"
          :key="t.id"
          class="toast relative flex items-center gap-3 overflow-hidden rounded-xl py-3 pl-4 pr-3 text-sm font-medium shadow-2xl backdrop-blur-md pointer-events-auto w-full sm:w-80"
          :class="classes(t.type)"
          role="status"
        >
          <Icon :name="icon(t.type)" :size="20" class="flex-shrink-0" />
          <span class="flex-1 leading-snug">{{ t.message }}</span>
          <button v-if="t.action" type="button" class="toast-action" @click="t.action.run()">{{ t.action.label }}</button>
          <button v-else aria-label="Dispensar aviso" @click="dismiss(t.id)"
            class="opacity-50 hover:opacity-100 transition-opacity flex-shrink-0 p-0.5 rounded">
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <!-- Tempo que resta para desfazer -->
          <span v-if="t.ms" class="toast-time" :style="{ animationDuration: `${t.ms}ms` }" />
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { useToast } from '@/composables/useToast'
import Icon from '@/components/ui/Icon.vue'
const { toasts, dismiss } = useToast()

function icon(type: string) {
  return { success: 'check_circle', error: 'cancel', info: 'delete', warning: 'warning' }[type] ?? 'notifications'
}
function classes(type: string) {
  return {
    success: 'bg-emerald-900/90 border border-emerald-700/50 text-emerald-100',
    error:   'bg-red-900/90 border border-red-700/50 text-red-100',
    info:    'bg-dark-800/95 border border-dark-600 text-strong',
    warning: 'bg-amber-900/90 border border-amber-700/50 text-amber-100',
  }[type] ?? 'bg-dark-700 border border-dark-600 text-dark-100'
}
</script>

<style scoped>
.toast-stack { left: 12px; right: 12px; bottom: calc(84px + env(safe-area-inset-bottom)); }
@media (min-width: 640px) { .toast-stack { left: auto; right: 24px; } }
@media (min-width: 1024px) { .toast-stack { bottom: 24px; } }
.toast-action {
  flex: none; padding: 6px 12px; border-radius: 9px; font-size: 13px; font-weight: 800; color: #fff;
  background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); transition: transform 0.15s;
}
.toast-action:active { transform: scale(0.94); }
.toast-time {
  position: absolute; left: 0; bottom: 0; height: 3px; width: 100%; transform-origin: left;
  background: linear-gradient(90deg, rgb(var(--accent-400)), #ff5fa2); animation: toast-time linear forwards;
}
@keyframes toast-time { from { transform: scaleX(1); } to { transform: scaleX(0); } }
</style>
