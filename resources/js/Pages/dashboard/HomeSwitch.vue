<template>
  <!-- Celular: "Hoje". Computador: o painel de sempre. -->
  <component :is="mobile ? TodayPage : DashboardPage" />
</template>

<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useIsMobile } from '@/composables/useIsMobile'

const mobile = useIsMobile()
const TodayPage = defineAsyncComponent(() => import('@/Pages/mobile/TodayPage.vue'))
const DashboardPage = defineAsyncComponent(() => import('@/Pages/dashboard/DashboardPage.vue'))
</script>
