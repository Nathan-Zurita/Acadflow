<template>
  <div v-if="failed" class="mx-auto mt-16 max-w-md text-center">
    <div class="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-red-500/15 text-red-400">
      <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 8v5m0 3.5v.5M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
    </div>
    <h2 class="font-display text-lg font-extrabold text-strong">Esta tela não carregou direito</h2>
    <p class="mt-1 text-sm text-dark-400">Pode ter sido uma falha de conexão ou uma versão nova do AcadFlow que acabou de sair.</p>
    <button type="button" class="btn-primary mt-5" @click="reload">Recarregar a tela</button>
  </div>
  <slot v-else />
</template>

<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue'

/**
 * Se a tela quebrar ao montar ou desenhar, mostra um aviso com "Recarregar"
 * em vez de deixar a área em branco. Erros em cliques e outros eventos seguem
 * o caminho normal (não derrubam a tela inteira).
 */
const failed = ref(false)

onErrorCaptured((err, _instance, info) => {
  if (!/render|setup|hook|watcher|scheduler|async component/i.test(info)) return
  console.error('[AcadFlow] a tela falhou:', info, err)
  failed.value = true
  return false
})

function reload() { location.reload() }
</script>
