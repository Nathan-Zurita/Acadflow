<template>
  <div
    ref="host" class="road-host" tabindex="0" role="group"
    aria-label="Estrada até a entrega em 3D. Use as setas para andar pela estrada."
    @keydown="onKey"
  >
    <div v-if="tip.on" class="road-tip" :style="{ left: tipX + 'px', top: tipY + 'px' }">
      <b>{{ tip.title }}</b><span>{{ tip.sub }}</span>
    </div>

    <!-- Sem WebGL: a mesma ideia numa linha do tempo simples -->
    <div v-if="failed" class="road-flat">
      <div class="rf-track">
        <span class="rf-done" :style="{ width: pct(data.work) }" />
        <span
          v-if="Math.abs(data.work - data.time) > 0.004" class="rf-gap" :class="data.work < data.time ? 'behind' : 'ahead'"
          :style="{ left: pct(Math.min(data.work, data.time)), width: pct(Math.abs(data.work - data.time)) }"
        />
        <button
          v-for="t in data.tasks" :key="t.id" type="button" class="rf-task" :style="{ left: pct(tOf(t.date)), '--c': t.color }"
          :title="`${t.title} · ${t.label} · ${t.who}`" :aria-label="`Abrir ${t.title}`" @click="emit('open-task', t.id)"
        />
        <span class="rf-today" :style="{ left: pct(data.time) }"><em>Hoje</em></span>
        <span class="rf-us" :style="{ left: pct(data.work) }" />
      </div>
      <div class="rf-ends"><span>{{ fmt(data.start) }}</span><span>Entrega · {{ fmt(data.end) }}</span></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useTheme } from '@/composables/useTheme'
import { DeliveryRoadScene, type RoadData, type RoadHover } from './deliveryRoad'
import { dateOf, daysBetween, fmtShort } from './pace'

const props = defineProps<{ data: RoadData }>()
const emit = defineEmits<{ 'open-task': [id: number]; failed: [] }>()

const host = ref<HTMLElement | null>(null)
const scene = shallowRef<DeliveryRoadScene | null>(null)
const failed = ref(false)
const tip = reactive({ on: false, title: '', sub: '', x: 0, y: 0 })
const { isDark } = useTheme()
let destroyed = false

// Dica sempre dentro da cena (não corta nas bordas)
const tipX = computed(() => Math.max(130, Math.min((host.value?.clientWidth ?? 0) - 130, tip.x)))
const tipY = computed(() => Math.max(64, tip.y))

function onHover(h: RoadHover | null, x: number, y: number) {
  if (!h) { tip.on = false; return }
  tip.on = true; tip.title = h.title; tip.sub = h.sub; tip.x = x; tip.y = y
}

onMounted(async () => {
  // As etiquetas são desenhadas em canvas: espera a fonte (no máximo 1,5 s)
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]) } catch { /* segue com a fonte do sistema */ }
  if (destroyed || !host.value) return
  try {
    const s = new DeliveryRoadScene(host.value, { onHover, onOpenTask: id => emit('open-task', id) })
    s.setTheme(isDark.value)
    s.setData(props.data)
    scene.value = s
  } catch {
    failed.value = true
    emit('failed')
  }
})

watch(() => props.data, d => scene.value?.setData(d))
watch(isDark, d => scene.value?.setTheme(d))

onBeforeUnmount(() => {
  destroyed = true
  scene.value?.destroy()
  scene.value = null
})

function onKey(e: KeyboardEvent) {
  if (!scene.value) return
  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); scene.value.nudge(1) }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); scene.value.nudge(-1) }
}

/** Leva a câmera até a tarefa (usado pelos painéis embaixo da estrada). */
function focusTask(id: number) { scene.value?.focusTask(id) }
defineExpose({ focusTask })

/* ── Versão sem 3D ─────────────────────────────────────────────── */
const pct = (v: number) => `${Math.max(0, Math.min(1, v)) * 100}%`
const fmt = (iso: string) => fmtShort(iso)
function tOf(iso: string) {
  const span = Math.max(1, daysBetween(dateOf(props.data.start), dateOf(props.data.end)))
  return daysBetween(dateOf(props.data.start), dateOf(iso)) / span
}
</script>

<style scoped>
.road-host { position: absolute; inset: 0; outline: none; }
.road-host:focus-visible { box-shadow: inset 0 0 0 2px rgb(var(--accent-500) / 0.7); border-radius: inherit; }
.road-host :deep(.road-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
.road-host :deep(.road-canvas.pointing) { cursor: pointer; }
.road-host :deep(.road-canvas.dragging) { cursor: grabbing; }

.road-tip {
  position: absolute; z-index: 3; pointer-events: none; transform: translate(-50%, calc(-100% - 12px)); max-width: 300px;
  padding: 9px 12px; border-radius: 12px; background: rgb(var(--d-900) / 0.86); border: 1px solid rgb(var(--d-700));
  box-shadow: 0 18px 40px -18px rgb(0 0 0 / 0.5); backdrop-filter: blur(14px); white-space: nowrap;
}
.road-tip b { display: block; font-size: 13px; font-weight: 600; color: rgb(var(--ink-strong)); overflow: hidden; text-overflow: ellipsis; }
.road-tip span { display: block; font-size: 12px; color: rgb(var(--d-400)); overflow: hidden; text-overflow: ellipsis; }

.road-flat { position: absolute; left: 44%; right: 6%; top: 50%; transform: translateY(-50%); }
.rf-track { position: relative; height: 14px; border-radius: 99px; background: rgb(var(--d-700)); }
.rf-done { position: absolute; left: 0; top: 4px; height: 6px; border-radius: 99px; background: #9b7bff; }
.rf-gap { position: absolute; top: 2px; height: 10px; border-radius: 99px; opacity: 0.55; }
.rf-gap.behind { background: #f0506e; }
.rf-gap.ahead { background: #22c55e; }
.rf-task { position: absolute; top: -16px; width: 12px; height: 12px; margin-left: -6px; border-radius: 99px; background: var(--c); box-shadow: 0 0 10px var(--c); }
.rf-today { position: absolute; top: -10px; bottom: -10px; width: 4px; margin-left: -2px; border-radius: 2px; background: #ffd166; }
.rf-today em { position: absolute; top: 30px; left: 50%; transform: translateX(-50%); font-style: normal; font-size: 11px; font-weight: 700; color: #c9971a; }
.rf-us { position: absolute; top: 50%; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 99px; background: rgb(var(--accent-500)); box-shadow: 0 0 14px rgb(var(--accent-500)); }
.rf-ends { display: flex; justify-content: space-between; margin-top: 30px; font-size: 12px; color: rgb(var(--d-400)); }
</style>
