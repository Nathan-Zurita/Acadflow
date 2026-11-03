<template>
  <Teleport to="body">
    <div class="mp-overlay" @click.self="emit('close')">
      <div class="mp-card" role="dialog" aria-modal="true" aria-label="Escolher mascote">
        <button type="button" class="mp-x" aria-label="Fechar" @click="emit('close')">
          <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>

        <!-- Prévia grande, viva (olha o mouse, dá para cutucar) -->
        <div class="mp-stage">
          <div ref="stageEl" class="mp-preview" />
          <p class="mp-name">{{ MASCOT_INFO[selected].name }}</p>
          <p class="mp-tip">Cutuca ele!</p>
        </div>

        <div class="mp-side">
          <p class="text-xs font-semibold uppercase tracking-[0.18em] text-accent-400">Seu mascote</p>
          <h2 class="mt-1 font-display text-2xl font-extrabold leading-tight text-strong">Quem vai cuidar do seu quadro?</h2>
          <p class="mt-1 text-sm text-dark-400">Ele fica no Kanban, comemora suas entregas e se preocupa com os atrasos.</p>

          <div class="mp-grid">
            <button
              v-for="k in MASCOT_KINDS" :key="k" type="button" class="mp-opt" :class="{ on: selected === k }"
              :style="{ '--c': MASCOT_INFO[k].color }" :aria-pressed="selected === k" @click="choose(k)"
            >
              <img v-if="thumbs[k]" :src="thumbs[k]" :alt="MASCOT_INFO[k].name" class="mp-thumb">
              <span v-else class="mp-thumb mp-thumb-empty" />
              <span class="mp-opt-name">{{ MASCOT_INFO[k].name }}</span>
            </button>
          </div>

          <div class="mt-auto flex gap-2 pt-5">
            <button type="button" class="btn-secondary flex-1 justify-center" @click="emit('close')">Cancelar</button>
            <button type="button" class="btn-primary flex-1 justify-center" :disabled="saving" @click="save">
              {{ saving ? 'Salvando…' : `Escolher ${MASCOT_INFO[selected].name}` }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { Mascot } from './mascot'
import { MASCOT_INFO, MASCOT_KINDS, type MascotKind } from './mascotRigs'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'

/** Escolher o mascote: prévia 3D grande e as 10 opções em miniatura. */
const emit = defineEmits<{ close: []; saved: [kind: MascotKind] }>()
const auth = useAuthStore()
const toast = useToast()

const current = (MASCOT_KINDS as readonly string[]).includes(auth.user?.mascot ?? '') ? auth.user!.mascot as MascotKind : 'bolinha'
const selected = ref<MascotKind>(current)
const saving = ref(false)
const thumbs = reactive<Partial<Record<MascotKind, string>>>({})
const stageEl = ref<HTMLElement | null>(null)
const preview = shallowRef<Mascot | null>(null)

function choose(k: MascotKind) {
  selected.value = k
  preview.value?.setKind(k)
  preview.value?.cheer()
}

async function save() {
  saving.value = true
  try {
    await auth.updateMascot(selected.value)
    toast.success(`${MASCOT_INFO[selected.value].name} agora cuida do seu quadro!`)
    emit('saved', selected.value)
    emit('close')
  } catch {
    toast.error('Não foi possível salvar agora.')
  } finally {
    saving.value = false
  }
}

/** Miniaturas: um mascote escondido tira a foto de cada personagem. */
function makeThumbs() {
  const box = document.createElement('div')
  box.style.cssText = 'position:fixed;left:-9999px;top:0;width:150px;height:150px;pointer-events:none'
  document.body.appendChild(box)
  let cam: Mascot | null = null
  try {
    cam = new Mascot(box, { interactive: false })
    for (const k of MASCOT_KINDS) { cam.setKind(k); thumbs[k] = cam.snapshot() }
  } catch { /* sem WebGL: só os nomes */ } finally {
    cam?.destroy(); box.remove()
  }
}

function onKey(e: KeyboardEvent) { if (e.key === 'Escape') emit('close') }

onMounted(() => {
  addEventListener('keydown', onKey)
  if (stageEl.value) {
    try { preview.value = new Mascot(stageEl.value, { kind: selected.value, onPoke: () => preview.value?.cheer() }); preview.value.setMood('happy') } catch { /* sem WebGL */ }
  }
  requestAnimationFrame(makeThumbs)
})
onBeforeUnmount(() => { removeEventListener('keydown', onKey); preview.value?.destroy() })
</script>

<style scoped>
.mp-overlay { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; padding: 1rem; background: rgb(8 6 18 / 0.72); backdrop-filter: blur(10px); animation: mp-fade 0.25s ease-out; }
.mp-card {
  position: relative; display: grid; width: min(58rem, 100%); max-height: calc(100vh - 2rem); overflow: auto;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); border-radius: 1.75rem; border: 1px solid rgb(var(--d-700) / 0.8);
  background: radial-gradient(120% 90% at 20% 0%, rgb(123 77 255 / 0.22), transparent 60%), rgb(var(--d-900) / 0.96);
  box-shadow: 0 40px 100px -30px rgb(0 0 0 / 0.8); animation: mp-rise 0.4s cubic-bezier(0.22, 1, 0.36, 1);
}
.mp-stage { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 22rem; padding: 1.5rem; }
.mp-preview { position: relative; width: 100%; height: 18rem; cursor: pointer; }
.mp-preview :deep(.mascot-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.mp-name { font-family: theme('fontFamily.display'); font-weight: 800; font-size: 1.5rem; color: rgb(var(--ink-strong)); }
.mp-tip { font-size: 12px; color: rgb(var(--d-500)); }
.mp-side { display: flex; flex-direction: column; padding: 2rem 1.75rem 1.75rem 0.5rem; }
.mp-grid { margin-top: 1.1rem; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0.5rem; }
.mp-opt {
  display: flex; flex-direction: column; align-items: center; gap: 0.2rem; padding: 0.4rem 0.2rem 0.5rem; border-radius: 1rem;
  border: 1px solid rgb(var(--d-700) / 0.8); background: rgb(var(--d-800) / 0.6); transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1), border-color 0.2s, background 0.2s;
}
.mp-opt:hover { transform: translateY(-3px); }
.mp-opt.on { border-color: var(--c); background: color-mix(in srgb, var(--c) 18%, transparent); box-shadow: 0 10px 24px -14px var(--c); }
.mp-thumb { width: 100%; aspect-ratio: 1; object-fit: contain; }
.mp-thumb-empty { display: block; border-radius: 999px; background: rgb(var(--d-700) / 0.5); }
.mp-opt-name { font-size: 11.5px; font-weight: 700; color: rgb(var(--d-300)); }
.mp-opt.on .mp-opt-name { color: rgb(var(--ink-strong)); }
.mp-x { position: absolute; top: 1rem; right: 1rem; z-index: 2; display: grid; place-items: center; width: 2.2rem; height: 2.2rem; border-radius: 999px; color: rgb(var(--d-400)); background: rgb(var(--d-800) / 0.7); }
.mp-x:hover { color: rgb(var(--ink-strong)); }
.mp-x svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
@keyframes mp-fade { from { opacity: 0; } }
@keyframes mp-rise { from { transform: translateY(16px) scale(0.97); opacity: 0; } }
@media (max-width: 760px) {
  .mp-card { grid-template-columns: 1fr; }
  .mp-stage { min-height: 14rem; padding-bottom: 0; }
  .mp-preview { height: 12rem; }
  .mp-side { padding: 0 1.25rem 1.25rem; }
  .mp-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); }
}
:global(html[data-theme="light"] .mp-card) { background: radial-gradient(120% 90% at 20% 0%, rgb(123 77 255 / 0.14), transparent 60%), rgb(255 255 255 / 0.97); }
</style>
