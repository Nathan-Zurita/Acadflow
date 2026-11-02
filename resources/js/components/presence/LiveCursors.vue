<template>
  <Teleport to="body">
    <div class="lc-layer" aria-hidden="true">
      <div
        v-for="c in list" :key="c.id" :ref="el => { els[c.id] = el as HTMLElement | null }"
        class="lc" :style="{ '--c': c.color }"
      >
        <svg viewBox="0 0 24 24" class="lc-arrow"><path d="M4 2.5 20 11l-7.2 1.8L9.6 20z" /></svg>
        <span class="lc-name">{{ c.name }}<template v-if="c.dragging"> · arrastando</template></span>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import type { RemoteCursor } from '@/composables/useProjectPresence'

/**
 * Cursores dos colegas por cima do Kanban. A posição chega relativa à coluna
 * (fração da largura + px do topo), então funciona mesmo com telas de
 * tamanhos diferentes; o movimento é suavizado a cada quadro. O cartão que um
 * colega está arrastando ganha um contorno na cor dele.
 */
const props = defineProps<{ cursors: Record<number, RemoteCursor>; board: HTMLElement | null }>()

const STALE = 6000 // some depois de 6 s parado
const list = computed(() => Object.values(props.cursors))
const els: Record<number, HTMLElement | null> = {}
const pos: Record<number, { x: number; y: number; ok: boolean }> = {}
let raf = 0

function target(c: RemoteCursor): { x: number; y: number } | null {
  if (!c.s || !props.board || Date.now() - c.at > STALE) return null
  const col = props.board.querySelector<HTMLElement>(`[data-col-status="${CSS.escape(c.s)}"]`)
  if (!col) return null
  const r = col.getBoundingClientRect()
  return { x: r.left + c.fx * r.width, y: r.top + c.y }
}

function frame() {
  for (const c of list.value) {
    const el = els[c.id]
    if (!el) continue
    const t = target(c)
    const p = pos[c.id] ??= { x: t?.x ?? 0, y: t?.y ?? 0, ok: false }
    if (t) {
      // Suaviza: anda 25% do caminho por quadro
      p.x += (t.x - p.x) * (p.ok ? 0.25 : 1); p.y += (t.y - p.y) * (p.ok ? 0.25 : 1); p.ok = true
      el.style.transform = `translate(${p.x}px, ${p.y}px)`
      el.style.opacity = '1'
    } else {
      el.style.opacity = '0'
      p.ok = false
    }
  }
  raf = requestAnimationFrame(frame)
}

// Contorno no cartão que cada colega está arrastando
const marked = new Map<number, HTMLElement>()
watch(() => list.value.map(c => [c.id, c.dragging, c.color, c.name] as const), entries => {
  for (const [id, el] of marked) {
    const c = props.cursors[id]
    if (!c || !c.dragging || el.dataset.taskId !== String(c.dragging)) {
      el.classList.remove('remote-dragging'); el.style.removeProperty('--rc'); el.removeAttribute('data-remote-who')
      marked.delete(id)
    }
  }
  for (const [id, dragging, color, name] of entries) {
    if (!dragging || marked.has(id)) continue
    const el = props.board?.querySelector<HTMLElement>(`[data-task-id="${dragging}"]`)
    if (!el) continue
    el.classList.add('remote-dragging'); el.style.setProperty('--rc', color); el.dataset.remoteWho = name
    marked.set(id, el)
  }
}, { deep: true })

onMounted(() => { raf = requestAnimationFrame(frame) })
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  for (const el of marked.values()) el.classList.remove('remote-dragging')
})
</script>

<style>
.lc-layer { position: fixed; inset: 0; z-index: 45; pointer-events: none; overflow: hidden; }
.lc { position: absolute; left: 0; top: 0; opacity: 0; transition: opacity 0.3s; will-change: transform; }
.lc-arrow { width: 20px; height: 20px; fill: var(--c); stroke: #fff; stroke-width: 1.4; stroke-linejoin: round; filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.35)); }
.lc-name { position: absolute; left: 16px; top: 16px; white-space: nowrap; padding: 2px 8px; border-radius: 8px 8px 8px 2px; font-size: 11.5px; font-weight: 700; color: #fff; background: var(--c); box-shadow: 0 6px 14px -6px rgb(0 0 0 / 0.5); }
/* Cartão que um colega está arrastando */
.remote-dragging { position: relative; outline: 2px solid var(--rc); outline-offset: 2px; box-shadow: 0 0 24px -4px var(--rc) !important; animation: remote-pulse 1.2s ease-in-out infinite; }
.remote-dragging::after { content: attr(data-remote-who) " está movendo"; position: absolute; right: 6px; top: -10px; padding: 1px 7px; border-radius: 6px; font-size: 10.5px; font-weight: 700; color: #fff; background: var(--rc); }
@keyframes remote-pulse { 50% { outline-offset: 5px; } }
@media (prefers-reduced-motion: reduce) { .remote-dragging { animation: none; } }
</style>
