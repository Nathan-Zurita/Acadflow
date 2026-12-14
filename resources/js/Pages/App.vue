<template>
  <div class="min-h-screen bg-dark-950">
    <RouterView />
    <CookieConsent />
  </div>
</template>

<script setup lang="ts">
import CookieConsent from '@/components/ui/CookieConsent.vue'
import { installBusinessUi } from '@/composables/useBusinessUi'

// Visual profissional do Business: marca o <html> conforme o plano (ver useBusinessUi)
installBusinessUi()
</script>
