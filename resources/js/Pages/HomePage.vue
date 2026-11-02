<template>
  <component :is="auth.isAuthenticated ? AppLayout : LandingPage" />
</template>

<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useAuthStore } from '@/stores/auth'

// Raiz do site: quem está logado vê o app; visitante vê a página inicial.
// Cada lado é carregado só quando precisa (a página inicial traz o Three.js).
const auth = useAuthStore()
const AppLayout = defineAsyncComponent(() => import('@/layouts/AppLayout.vue'))
const LandingPage = defineAsyncComponent(() => import('@/Pages/LandingPage.vue'))
</script>
