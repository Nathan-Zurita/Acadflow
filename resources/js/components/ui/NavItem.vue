<template>
  <RouterLink
    :to="to"
    :exact="exact"
    class="nav-item group"
    :class="{ active: isActive, collapsed }"
    :data-nav-active="isActive ? 'true' : undefined"
    :title="collapsed ? (title || label) : undefined"
    :aria-current="isActive ? 'page' : undefined"
  >
    <!-- O fundo do item ativo é o destaque que desliza (SidebarNav) -->
    <AnimatedIcon :name="icon" :active="isActive" :size="18" class="nav-icon flex-shrink-0" />
    <span v-if="!collapsed" class="flex-1 truncate">{{ label }}</span>
    <slot v-if="!collapsed" name="badge" />
  </RouterLink>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AnimatedIcon from '@/components/ui/AnimatedIcon.vue'

const props = defineProps<{
  to: string
  label: string
  icon: string
  exact?: boolean
  collapsed?: boolean
  /** Dica ao passar o mouse quando o menu está recolhido (padrão: o rótulo). */
  title?: string
}>()

defineSlots<{ badge?: () => any }>()

const route = useRoute()
const isActive = computed(() =>
  props.exact
    ? route.path === props.to
    : (route.path.startsWith(props.to) && props.to !== '/') || (props.to === '/' && route.path === '/')
)
</script>

<style scoped>
.nav-item {
  position: relative; z-index: 1; display: flex; align-items: center; gap: 0.65rem;
  padding: 0.5rem 0.75rem; border-radius: 0.6rem; font-size: 0.875rem;
  color: rgb(var(--d-400)); transition: color 0.2s, background-color 0.2s;
}
.nav-item:hover:not(.active) { color: rgb(var(--d-100)); background: rgb(var(--d-800) / 0.7); }
.nav-item.active { color: rgb(var(--ink-strong)); font-weight: 600; }
.nav-item.active :deep(.nav-icon) { color: rgb(var(--accent-400)); }
.nav-item.collapsed { justify-content: center; padding: 0.55rem; }
.nav-icon { transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1); }
.nav-item:hover .nav-icon { transform: translateX(2px) scale(1.06); }
.nav-item.collapsed:hover .nav-icon { transform: scale(1.12); }
</style>
