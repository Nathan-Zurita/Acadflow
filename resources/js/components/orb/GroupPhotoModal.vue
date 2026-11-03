<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" @click.self="$emit('close')">
      <div class="gp-box w-full max-w-4xl overflow-hidden rounded-2xl border border-dark-700 bg-dark-800 shadow-2xl" role="dialog" aria-modal="true" aria-label="Foto do grupo">
        <div class="flex items-center justify-between gap-3 border-b border-dark-700 px-5 py-4">
          <div>
            <h2 class="font-display text-lg font-extrabold text-strong">Foto do grupo</h2>
            <p class="text-xs text-dark-400">Cada um aparece com o mascote que escolheu. Escolha a pose e o cenário e baixe para mandar no grupo.</p>
          </div>
          <button aria-label="Fechar" class="rounded-lg p-1.5 text-dark-400 hover:bg-dark-700 hover:text-strong" @click="$emit('close')">
            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div ref="host" class="gp-stage">
          <!-- Nomes por cima (na foto baixada eles vêm desenhados) -->
          <div class="gp-flash" :class="{ on: flash }" aria-hidden="true" />
          <p v-if="failed" class="gp-fallback">Seu navegador não mostra 3D, então não dá para tirar a foto aqui.</p>
        </div>

        <div class="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
          <div class="gp-group" role="group" aria-label="Pose">
            <span>Pose</span>
            <button v-for="p in POSES" :key="p.k" type="button" :class="{ on: pose === p.k }" @click="setPose(p.k)">{{ p.l }}</button>
          </div>
          <div class="gp-group" role="group" aria-label="Cenário">
            <span>Cenário</span>
            <button v-for="s in SCENES" :key="s.k" type="button" :class="{ on: scene === s.k }" @click="setScene(s.k)">{{ s.l }}</button>
          </div>
          <button type="button" class="btn-primary ml-auto" :disabled="failed || saving" @click="download">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" /></svg>
            {{ saving ? 'Preparando…' : 'Baixar foto' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { GroupPhoto, type PhotoPose, type PhotoScene } from './groupPhoto'
import { MASCOT_KINDS, type MascotKind } from './mascotRigs'

/** Estúdio da foto do grupo: mascotes juntos, pose, cenário e download em PNG. */
const props = defineProps<{ projectName: string; members: { name: string; mascot?: string | null }[] }>()
const emit = defineEmits<{ close: [] }>()
const POSES: { k: PhotoPose; l: string }[] = [{ k: 'smile', l: 'Sorrindo' }, { k: 'jump', l: 'Pulando' }, { k: 'cheer', l: 'Comemorando' }]
const SCENES: { k: PhotoScene; l: string }[] = [{ k: 'stage', l: 'Palco' }, { k: 'galaxy', l: 'Galáxia' }, { k: 'sunset', l: 'Pôr do sol' }]

const host = ref<HTMLElement | null>(null)
const photo = shallowRef<GroupPhoto | null>(null)
const failed = ref(false)
const pose = ref<PhotoPose>('smile')
const scene = ref<PhotoScene>('stage')
const saving = ref(false)
const flash = ref(false)

const kind = (m?: string | null): MascotKind => ((MASCOT_KINDS as readonly string[]).includes(m ?? '') ? (m as MascotKind) : 'bolinha')
function setPose(p: PhotoPose) { pose.value = p; photo.value?.setPose(p) }
function setScene(s: PhotoScene) { scene.value = s; photo.value?.setScene(s) }

async function download() {
  if (!photo.value) return
  saving.value = true
  flash.value = true; setTimeout(() => { flash.value = false }, 450)
  try {
    const date = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
    const blob = await photo.value.snapshot(props.projectName, `${props.members.length} pessoa${props.members.length === 1 ? '' : 's'} · ${date}`)
    if (!blob) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `foto-do-grupo-${props.projectName.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'acadflow'}.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  } finally { saving.value = false }
}

const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') emit('close') }
onMounted(() => {
  addEventListener('keydown', onKey)
  if (!host.value) return
  try {
    photo.value = new GroupPhoto(host.value)
    photo.value.setPeople(props.members.map(m => ({ name: m.name, kind: kind(m.mascot) })))
  } catch { failed.value = true }
})
onBeforeUnmount(() => { removeEventListener('keydown', onKey); photo.value?.destroy() })
</script>

<style scoped>
.gp-stage { position: relative; height: min(58vh, 460px); background: #0b0718; }
.gp-stage :deep(.photo-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.gp-flash { position: absolute; inset: 0; z-index: 2; pointer-events: none; background: #fff; opacity: 0; transition: opacity 0.45s ease; }
.gp-flash.on { opacity: 0.85; transition-duration: 0.05s; }
.gp-fallback { position: absolute; inset: 0; display: grid; place-items: center; padding: 1rem; text-align: center; font-size: 13px; color: rgb(var(--d-400)); }
.gp-group { display: flex; align-items: center; gap: 0.25rem; padding: 3px; border-radius: 0.75rem; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.gp-group span { padding: 0 0.5rem; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: rgb(var(--d-500)); }
.gp-group button { padding: 0.3rem 0.7rem; border-radius: 0.55rem; font-size: 12.5px; font-weight: 700; color: rgb(var(--d-300)); }
.gp-group button.on { color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #c13cff); }
</style>
