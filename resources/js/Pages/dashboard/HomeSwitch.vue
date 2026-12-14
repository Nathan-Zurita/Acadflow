<template>
  <!-- Celular: "Hoje". Computador: o painel de sempre, ou o painel profissional no Business. -->
  <component :is="mobile ? TodayPage : business ? BusinessHome : DashboardPage" />
</template>

<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useIsMobile } from '@/composables/useIsMobile'
import { useBusinessUi } from '@/composables/useBusinessUi'

const mobile = useIsMobile()
// Só aparência: o painel Business mostra os mesmos dados, sem a mesa 3D
const business = useBusinessUi()
const TodayPage = defineAsyncComponent(() => import('@/Pages/mobile/TodayPage.vue'))
const DashboardPage = defineAsyncComponent(() => import('@/Pages/dashboard/DashboardPage.vue'))
const BusinessHome = defineAsyncComponent(() => import('@/Pages/dashboard/BusinessHome.vue'))
</script>
