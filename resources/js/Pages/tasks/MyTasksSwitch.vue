<template>
  <component :is="business ? BusinessMyTasks : MyTasksPage" />
</template>

<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useBusinessUi } from '@/composables/useBusinessUi'

// Só aparência: o Business vê as mesmas tarefas numa lista densa, agrupada e com ações na linha
const business = useBusinessUi()
const MyTasksPage = defineAsyncComponent(() => import('@/Pages/MyTasksPage.vue'))
const BusinessMyTasks = defineAsyncComponent(() => import('@/Pages/tasks/BusinessMyTasks.vue'))
</script>
