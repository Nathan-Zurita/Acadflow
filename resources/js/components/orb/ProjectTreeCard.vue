<template>
  <section class="card !p-0 overflow-hidden">
    <div class="flex flex-wrap items-end justify-between gap-3 p-5 pb-0">
      <div>
        <h3 class="text-sm font-semibold text-strong">Árvore do projeto</h3>
        <p class="text-xs text-dark-400">Ela cresce com o que o grupo entrega. Arraste para girar; passe o mouse numa folha para ver a tarefa.</p>
      </div>
      <ul class="pt-legend">
        <li><i class="leaf" />{{ counts.leaf }} concluída{{ counts.leaf === 1 ? '' : 's' }}</li>
        <li><i class="flower" />{{ counts.flower }} importante{{ counts.flower === 1 ? '' : 's' }} entregue{{ counts.flower === 1 ? '' : 's' }}</li>
        <li><i class="bud" />{{ counts.bud }} por fazer</li>
        <li v-if="counts.dry"><i class="dry" />{{ counts.dry }} atrasada{{ counts.dry === 1 ? '' : 's' }}</li>
      </ul>
    </div>
    <div ref="host" class="pt-stage">
      <div v-if="tip.task" class="pt-tip" :style="{ transform: `translate(${tip.x}px, ${tip.y}px) translate(-50%, calc(-100% - 12px))` }">
        <span>{{ KIND_LABEL[tip.task.kind] }}</span>
        <strong>{{ tip.task.title }}</strong>
      </div>
      <p v-if="failed" class="pt-fallback">Seu navegador não mostra 3D, mas a lista de tarefas está no Kanban.</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { tasksApi } from '@/api/projects'
import type { Task } from '@/types'
import { ProjectTree, type TreeTask } from './projectTree'

/** Árvore 3D do projeto: folhas, flores, brotos e folhas secas são as tarefas de verdade. */
const props = defineProps<{ projectId: number; progress: number; risk: 'low' | 'medium' | 'high' }>()
const KIND_LABEL: Record<TreeTask['kind'], string> = { leaf: 'Concluída', flower: 'Entrega importante', bud: 'Por fazer', dry: 'Atrasada' }

const host = ref<HTMLElement | null>(null)
const tree = shallowRef<ProjectTree | null>(null)
const failed = ref(false)
const tasks = ref<TreeTask[]>([])
const tip = reactive<{ task: TreeTask | null; x: number; y: number }>({ task: null, x: 0, y: 0 })
const counts = computed(() => {
  const c = { leaf: 0, flower: 0, bud: 0, dry: 0 }
  for (const t of tasks.value) c[t.kind]++
  return c
})

const kindOf = (t: Task): TreeTask['kind'] =>
  t.status === 'done' ? (t.priority === 'high' || t.priority === 'urgent' ? 'flower' : 'leaf') : t.is_overdue ? 'dry' : 'bud'

function rebuild() {
  tree.value?.build(tasks.value, props.progress / 100, props.risk, props.projectId)
}

onMounted(async () => {
  if (!host.value) return
  try {
    tree.value = new ProjectTree(host.value, { onHover: (task, x, y) => { tip.task = task; tip.x = x; tip.y = y } })
  } catch { failed.value = true; return }
  try {
    const { data } = await tasksApi.list(props.projectId)
    tasks.value = data.map(t => ({ id: t.id, title: t.title, kind: kindOf(t) }))
  } catch { /* sem as tarefas: a árvore nasce pequena */ }
  rebuild()
})
watch(() => [props.progress, props.risk], rebuild)
onBeforeUnmount(() => tree.value?.destroy())
</script>

<style scoped>
.pt-stage { position: relative; height: 400px; cursor: grab; touch-action: pan-y; background: radial-gradient(70% 70% at 50% 60%, rgb(123 77 255 / 0.16), transparent 70%); }
.pt-stage:active { cursor: grabbing; }
.pt-stage :deep(.tree-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.pt-legend { display: flex; flex-wrap: wrap; gap: 0.35rem 0.9rem; font-size: 11.5px; color: rgb(var(--d-300)); }
.pt-legend li { display: inline-flex; align-items: center; gap: 0.35rem; }
.pt-legend i { width: 0.6rem; height: 0.6rem; border-radius: 999px 0; }
.pt-legend .leaf { background: #5fbf6a; }
.pt-legend .flower { border-radius: 999px; background: #ff7eb6; box-shadow: 0 0 0 2px #ffd16655; }
.pt-legend .bud { border-radius: 999px; background: #b7f0a0; }
.pt-legend .dry { background: #c8742f; }
.pt-tip {
  position: absolute; left: 0; top: 0; z-index: 2; pointer-events: none; display: grid; gap: 1px; max-width: 15rem; padding: 0.4rem 0.7rem; border-radius: 0.7rem;
  background: rgb(10 7 24 / 0.86); border: 1px solid rgb(255 255 255 / 0.12); backdrop-filter: blur(8px); color: #fff; text-align: center;
}
.pt-tip span { font-size: 10px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #a7f3a0; }
.pt-tip strong { font-size: 12.5px; }
.pt-fallback { position: absolute; inset: 0; display: grid; place-items: center; padding: 1rem; text-align: center; font-size: 13px; color: rgb(var(--d-400)); }
</style>
