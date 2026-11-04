<template>
  <div class="bd-wrap" :class="{ 'is-mobile': isMobile }">
    <!-- Barra de ferramentas (computador) -->
    <div v-if="!isMobile" class="bd-bar" role="toolbar" aria-label="Ferramentas do mural">
      <button v-for="t in TOOLS" :key="t.k" type="button" class="bd-tool" :class="{ on: tool === t.k }" :title="`${t.l} (${t.key})`" :aria-pressed="tool === t.k" @click="setTool(t.k)">
        <svg viewBox="0 0 24 24" v-html="t.icon" />
        <span>{{ t.l }}</span>
      </button>
      <!-- Tipo de forma (quando a ferramenta Forma está ativa) -->
      <template v-if="tool === 'shape'">
        <span class="bd-sep" />
        <button v-for="s in SHAPES" :key="s.k" type="button" class="bd-tool icon" :class="{ on: shapeKind === s.k }" :title="s.l" @click="shapeKind = s.k">
          <svg viewBox="0 0 24 24" v-html="s.icon" />
        </button>
      </template>
      <!-- Tipo de borracha -->
      <template v-if="tool === 'eraser'">
        <span class="bd-sep" />
        <button v-for="m in ERASERS" :key="m.k" type="button" class="bd-tool" :class="{ on: eraserMode === m.k }" :title="m.t" :aria-pressed="eraserMode === m.k" @click="eraserMode = m.k">
          <svg viewBox="0 0 24 24" v-html="m.icon" />
          <span>{{ m.l }}</span>
        </button>
      </template>
      <span class="bd-sep" />
      <button
        v-for="c in COLOR_KEYS" :key="c" type="button" class="bd-color" :class="{ on: color === c }"
        :style="{ background: tool === 'pen' || tool === 'arrow' || tool === 'text' ? INK[c] : PAPER[c] }" :title="COLOR_NAME[c]" :aria-label="`Cor ${COLOR_NAME[c]}`" @click="pickColor(c)"
      />
      <span class="bd-sep" />
      <button type="button" class="bd-tool icon" title="Desfazer (Ctrl+Z)" aria-label="Desfazer" :disabled="!undoStack.length" @click="undo"><svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg></button>
      <button type="button" class="bd-tool icon" title="Afastar" aria-label="Afastar" @click="zoomBy(1 / 1.2)"><svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg></button>
      <span class="bd-zoom">{{ Math.round(view.z * 100) }}%</span>
      <button type="button" class="bd-tool icon" title="Aproximar" aria-label="Aproximar" @click="zoomBy(1.2)"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></button>
      <button type="button" class="bd-tool icon" title="Centralizar" aria-label="Centralizar" @click="fit()"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg></button>
      <span class="bd-sep" />
      <button type="button" class="bd-tool" :class="{ on: showTemplates }" @click="showTemplates = !showTemplates">
        <svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
        <span>Modelos</span>
      </button>
      <button v-if="isLeader && items.length" type="button" class="bd-tool danger icon" title="Limpar o mural" aria-label="Limpar o mural" @click="clearAll"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg></button>
    </div>

    <!-- Menu de modelos -->
    <div v-if="showTemplates && !isMobile" class="bd-templates">
      <button v-for="t in BOARD_TEMPLATES" :key="t.key" type="button" class="bd-tpl" @click="applyTemplate(t)">
        <strong>{{ t.name }}</strong><span>{{ t.desc }}</span>
      </button>
    </div>

    <!-- Quadro infinito -->
    <div
      ref="stage" class="bd-stage" :class="`tool-${tool}`" :style="[gridStyle, { cursor: stageCursor }]"
      @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @pointerleave="onLeave"
      @wheel.prevent="onWheel" @dblclick="onDblClick"
    >
      <div class="bd-world" :style="{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }">
        <!-- Seções (atrás de tudo) -->
        <div
          v-for="s in sections" :key="s.id" class="bd-section" :class="{ sel: selected === s.id, locked: !canEdit(s), 'erase-hint': eraseHover === s.id }"
          :style="{ ...boxStyle(s), '--c': INK[s.data.color] }"
        >
          <div class="bd-section-head" :data-id="s.id" data-grab>
            <input v-if="editing === s.id" v-model="draft.title" class="bd-section-input" maxlength="80" @pointerdown.stop @keydown.enter="($event.target as HTMLElement).blur()" @blur="commitEditing">
            <span v-else>{{ s.data.title || 'Seção' }}</span>
          </div>
          <span v-if="selected === s.id && canEdit(s)" class="bd-resize" data-handle="resize" :data-id="s.id" />
        </div>

        <!-- Traços e setas -->
        <svg class="bd-ink" width="1" height="1">
          <defs>
            <marker v-for="c in COLOR_KEYS" :id="`ah-${c}`" :key="c" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M0 0 10 5 0 10z" :fill="INK[c]" />
            </marker>
          </defs>
          <template v-for="{ s, paths } in strokeViews" :key="s.id">
            <!-- Enquanto a borracha parcial corta, o traço aparece já em pedaços -->
            <template v-for="(d, k) in paths" :key="k">
              <path :d="d" :stroke="INK[s.data.color]" :stroke-width="s.data.width" class="bd-path" :class="{ sel: selected === s.id, 'erase-hint': eraseHover === s.id }" />
              <path :d="d" class="bd-hit" :stroke-width="Math.max(14, s.data.width + 10)" :data-id="s.id" />
            </template>
          </template>
          <template v-for="a in arrows" :key="a.id">
            <path
              :d="arrowPath(a)" :stroke="INK[a.data.color]" class="bd-path bd-arrow" :class="{ sel: selected === a.id, 'erase-hint': eraseHover === a.id }"
              :marker-end="a.data.head !== 'none' ? `url(#ah-${a.data.color})` : undefined"
              :marker-start="a.data.head === 'both' ? `url(#ah-${a.data.color})` : undefined"
            />
            <path :d="arrowPath(a)" class="bd-hit" stroke-width="16" :data-id="a.id" />
          </template>
          <path v-for="(l, k) in liveInk" :key="k" :d="pathOf(l.points)" :stroke="INK[l.color]" :stroke-width="l.width" class="bd-path live" />
          <!-- Traços que acabaram de ser feitos e ainda estão sendo salvos (não somem ao soltar o mouse) -->
          <path v-for="(p, k) in pendingInk" :key="`p${k}`" :d="p.d" :stroke="INK[p.color]" :stroke-width="p.width" class="bd-path" />
          <!-- Traço sendo desenhado: atualizado direto no SVG, sem redesenhar o mural a cada movimento -->
          <path v-show="penOn" ref="penPath" :stroke="INK[penStyle.color]" :stroke-width="penStyle.width" class="bd-path" />
          <path v-if="arrowDraft ?? pendingArrow" :d="arrowLine(arrowDraft ?? pendingArrow!)" :stroke="INK[color]" class="bd-path bd-arrow" :marker-end="`url(#ah-${color})`" />
        </svg>

        <!-- Caixas: post-its, formas, textos e listas -->
        <div
          v-for="b in boxes" :key="b.id" class="bd-box" :class="[`t-${b.type}`, `c-${b.data.color}`, { sel: selected === b.id, dragging: drag?.main === b.id, linkable: tool === 'arrow', editing: editing === b.id, locked: !canEdit(b), 'erase-hint': eraseHover === b.id }]"
          :style="boxStyle(b)" :data-id="b.id" data-grab
        >
          <!-- Post-it -->
          <template v-if="b.type === 'note'">
            <textarea v-if="editing === b.id" v-model="draft.text" class="bd-edit" maxlength="500" @pointerdown.stop @blur="commitEditing" @keydown.esc="($event.target as HTMLElement).blur()" />
            <p v-else class="bd-text">{{ b.data.text || 'Dois cliques para escrever' }}</p>
            <span v-if="b.author" class="bd-author">{{ b.author.name.split(' ')[0] }}</span>
          </template>
          <!-- Forma -->
          <template v-else-if="b.type === 'shape'">
            <span class="bd-shape" :class="`k-${b.data.kind}`" :style="{ '--c': INK[b.data.color] }" />
            <textarea v-if="editing === b.id" v-model="draft.text" class="bd-edit center" maxlength="300" @pointerdown.stop @blur="commitEditing" @keydown.esc="($event.target as HTMLElement).blur()" />
            <p v-else class="bd-shape-text">{{ b.data.text }}</p>
          </template>
          <!-- Texto livre -->
          <template v-else-if="b.type === 'text'">
            <textarea v-if="editing === b.id" v-model="draft.text" class="bd-free" :class="`s-${b.data.size}`" :style="{ color: INK[b.data.color] }" maxlength="500" @pointerdown.stop @blur="commitEditing" @keydown.esc="($event.target as HTMLElement).blur()" />
            <p v-else class="bd-free" :class="`s-${b.data.size}`" :style="{ color: INK[b.data.color] }">{{ b.data.text || 'Texto' }}</p>
          </template>
          <!-- Lista de checagem -->
          <template v-else-if="b.type === 'list'">
            <div class="bd-list" :style="{ '--c': INK[b.data.color] }">
              <input v-if="editing === b.id" v-model="draft.title" class="bd-list-title" maxlength="120" placeholder="Título da lista" @pointerdown.stop>
              <p v-else class="bd-list-title">{{ b.data.title || 'Lista' }}</p>
              <ul>
                <li v-for="(it, k) in (editing === b.id ? draft.items : b.data.items) ?? []" :key="k" :class="{ done: it.d }">
                  <button type="button" class="bd-check" :aria-label="it.d ? 'Desmarcar' : 'Marcar'" @pointerdown.stop @click.stop="toggleItem(b, k)">
                    <svg v-if="it.d" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10" /></svg>
                  </button>
                  <input v-if="editing === b.id && draft.items" v-model="draft.items[k].t" class="bd-item-in" maxlength="120" placeholder="Item…" @pointerdown.stop @keydown.enter.prevent="addListItem(k + 1)">
                  <span v-else>{{ it.t || '…' }}</span>
                </li>
              </ul>
              <div v-if="editing === b.id" class="bd-list-foot">
                <button type="button" class="bd-add-item" @pointerdown.stop @click.stop="addListItem()">+ item</button>
                <button type="button" class="bd-add-item" @pointerdown.stop @click.stop="commitEditing">Pronto</button>
              </div>
            </div>
          </template>
          <!-- Virou tarefa -->
          <RouterLink v-if="b.data.task" :to="`/projects/${projectId}/kanban`" class="bd-task-chip" @pointerdown.stop>No Kanban</RouterLink>
          <span v-if="selected === b.id && canEdit(b)" class="bd-resize" data-handle="resize" :data-id="b.id" />
        </div>

        <!-- Cursores dos colegas (tamanho fixo, apesar do zoom) -->
        <div v-for="c in cursorList" :key="c.id" class="bd-cursor" :style="{ transform: `translate(${c.x}px, ${c.y}px) scale(${1 / view.z})`, '--c': c.color }">
          <svg viewBox="0 0 24 24"><path d="M4 2.5 20 11l-7.2 1.8L9.6 20z" /></svg>
          <span>{{ c.name.split(' ')[0] }}</span>
        </div>
      </div>


      <!-- Ações do item selecionado -->
      <div v-if="selItem && !drag && !resizing && editing !== selItem.id" class="bd-actions" :style="isMobile ? undefined : actionsStyle" @pointerdown.stop>
        <!-- Item de outra pessoa: só mostra de quem é e deixa duplicar -->
        <template v-if="!canEdit(selItem)">
          <span class="bd-owner" title="Só quem criou ou o líder pode mexer">
            <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
            De {{ selItem.author?.name.split(' ')[0] ?? 'outra pessoa' }}
          </span>
          <button v-if="selItem.type !== 'arrow'" type="button" class="bd-act" title="Fazer uma cópia sua" @click="duplicate(selItem)">Duplicar</button>
        </template>
        <template v-else>
        <button v-for="c in COLOR_KEYS" :key="c" type="button" class="bd-color sm" :class="{ on: selItem.data.color === c }" :style="{ background: selItem.type === 'note' || selItem.type === 'section' ? PAPER[c] : INK[c] }" :aria-label="`Cor ${COLOR_NAME[c]}`" @click="patchSel({ color: c })" />
        <span class="bd-sep" />
        <template v-if="selItem.type === 'shape'">
          <button v-for="s in SHAPES" :key="s.k" type="button" class="bd-act icon" :class="{ on: selItem.data.kind === s.k }" :title="s.l" @click="patchSel({ kind: s.k })"><svg viewBox="0 0 24 24" v-html="s.icon" /></button>
          <span class="bd-sep" />
        </template>
        <template v-if="selItem.type === 'text'">
          <button v-for="s in TEXT_SIZES" :key="s" type="button" class="bd-act" :class="{ on: selItem.data.size === s }" @click="patchSel({ size: s })">{{ s.toUpperCase() }}</button>
          <span class="bd-sep" />
        </template>
        <template v-if="selItem.type === 'arrow'">
          <button type="button" class="bd-act" @click="patchSel({ style: selItem.data.style === 'curve' ? 'straight' : 'curve' })">{{ selItem.data.style === 'curve' ? 'Deixar reta' : 'Deixar curva' }}</button>
          <button type="button" class="bd-act" @click="patchSel({ head: selItem.data.head === 'end' ? 'both' : selItem.data.head === 'both' ? 'none' : 'end' })">{{ selItem.data.head === 'end' ? 'Duas pontas' : selItem.data.head === 'both' ? 'Sem ponta' : 'Uma ponta' }}</button>
          <span class="bd-sep" />
        </template>
        <button v-if="BOX_TYPES.has(selItem.type)" type="button" class="bd-act" title="Editar (ou dois cliques)" @click="startEdit(selItem)">Editar</button>
        <button v-if="(selItem.type === 'note' || selItem.type === 'list') && !selItem.data.task" type="button" class="bd-act accent" title="Criar uma tarefa no Kanban com isso" @click="toTask(selItem)">Virar tarefa</button>
        <button v-if="selItem.type !== 'arrow'" type="button" class="bd-act icon" title="Duplicar (Ctrl+D)" aria-label="Duplicar" @click="duplicate(selItem)"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg></button>
        <button v-if="selItem.type !== 'section'" type="button" class="bd-act icon" title="Trazer para frente" aria-label="Trazer para frente" @click="patchSel({}, true)"><svg viewBox="0 0 24 24"><path d="M12 19V5m-6 6 6-6 6 6" /></svg></button>
        <button type="button" class="bd-act icon danger" title="Apagar (Delete)" aria-label="Apagar" @click="remove(selItem.id)"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg></button>
        </template>
      </div>

      <p v-if="loaded && !items.length" class="bd-empty">
        <template v-if="isMobile">Quadro em branco. Escolha uma ferramenta aqui embaixo e toque no quadro, ou comece por um <strong>Modelo</strong> (no botão de três pontinhos).</template>
        <template v-else>Quadro em branco. Escolha uma ferramenta lá em cima e clique no quadro, ou comece por um <strong>Modelo</strong>.</template>
        <span>Todo mundo do grupo vê ao vivo.</span>
      </p>
      <OnlineAvatars v-if="!isMobile" :members="presence.members.value" :me-id="presence.meId" class="bd-online" />
    </div>

    <!-- Celular: mural em tela cheia, ferramentas embaixo (no alcance do polegar) -->
    <template v-if="isMobile">
      <div class="bm-top">
        <button type="button" class="bm-icon" aria-label="Voltar" @click="goBack">
          <svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <OnlineAvatars :members="presence.members.value" :me-id="presence.meId" class="bm-online" />
        <button type="button" class="bm-icon" aria-label="Desfazer" :disabled="!undoStack.length" @click="undo">
          <svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
        </button>
      </div>

      <Transition name="bm-fade">
        <p v-if="showPinchHint" class="bm-hint">Dois dedos para mover e dar zoom</p>
      </Transition>

      <!-- Balão logo acima da barra: cores, tipo de forma ou tipo de borracha -->
      <div v-if="balloon && !moreOpen" class="bm-balloon" :class="`b-${balloon}`">
        <template v-if="balloon === 'eraser'">
          <button
            v-for="m in ERASERS" :key="m.k" type="button" class="bm-pill" :class="{ on: eraserMode === m.k }" :aria-pressed="eraserMode === m.k"
            @click="eraserMode = m.k"
          >
            <svg viewBox="0 0 24 24" v-html="m.icon" />{{ m.l }}
          </button>
        </template>
        <template v-else>
          <div v-if="tool === 'shape'" class="bm-row">
            <button
              v-for="s in SHAPES" :key="s.k" type="button" class="bm-shape" :class="{ on: shapeKind === s.k }" :aria-label="s.l" :aria-pressed="shapeKind === s.k"
              @click="shapeKind = s.k"
            >
              <svg viewBox="0 0 24 24" v-html="s.icon" />
            </button>
          </div>
          <div class="bm-row">
            <button
              v-for="c in COLOR_KEYS" :key="c" type="button" class="bm-swatch" :class="{ on: color === c }" :aria-label="`Cor ${COLOR_NAME[c]}`" :aria-pressed="color === c"
              @click="pickColor(c)"
            >
              <i :style="{ background: tool === 'pen' || tool === 'arrow' || tool === 'text' ? INK[c] : PAPER[c] }" />
            </button>
          </div>
        </template>
      </div>

      <!-- Painel "…": as outras ferramentas, modelos e zoom -->
      <div v-if="moreOpen" class="bm-scrim" @click="closeMore" />
      <Transition name="bm-pop">
        <div v-if="moreOpen" class="bm-more" role="dialog" aria-label="Mais ferramentas">
          <template v-if="!showTemplates">
            <div class="bm-more-grid">
              <button
                v-for="t in EXTRA_TOOLS" :key="t.k" type="button" class="bm-more-tool" :class="{ on: tool === t.k }" :aria-pressed="tool === t.k"
                @click="pickExtra(t.k)"
              >
                <svg viewBox="0 0 24 24" v-html="t.icon" />
                <span>{{ t.l }}</span>
              </button>
            </div>
            <button type="button" class="bm-line" @click="showTemplates = true">
              <svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
              <span>Modelos</span>
              <svg class="bm-chev" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6" /></svg>
            </button>
            <div class="bm-zoom">
              <button type="button" class="bm-icon" aria-label="Afastar" @click="zoomBy(1 / 1.2)"><svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg></button>
              <span>{{ Math.round(view.z * 100) }}%</span>
              <button type="button" class="bm-icon" aria-label="Aproximar" @click="zoomBy(1.2)"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></button>
              <button type="button" class="bm-fit" @click="fit(); closeMore()">
                <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg>
                Centralizar
              </button>
            </div>
            <button v-if="isLeader && items.length" type="button" class="bm-line danger" @click="closeMore(); clearAll()">
              <svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
              <span>Limpar o mural</span>
            </button>
          </template>
          <template v-else>
            <button type="button" class="bm-line bm-back" @click="showTemplates = false">
              <svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg>
              <span>Modelos</span>
            </button>
            <div class="bm-tpls">
              <button v-for="t in BOARD_TEMPLATES" :key="t.key" type="button" class="bd-tpl" @click="applyTemplate(t)">
                <strong>{{ t.name }}</strong><span>{{ t.desc }}</span>
              </button>
            </div>
          </template>
        </div>
      </Transition>

      <div class="bm-tools" role="toolbar" aria-label="Ferramentas do mural">
        <button
          v-for="t in MAIN_TOOLS" :key="t.k" type="button" class="bm-tool" :class="{ on: tool === t.k && !moreOpen }" :aria-label="t.l" :aria-pressed="tool === t.k"
          @click="moreOpen = false; setTool(t.k)"
        >
          <svg viewBox="0 0 24 24" v-html="t.icon" />
        </button>
        <button
          type="button" class="bm-tool" :class="{ on: moreOpen || !!extraActive }" :aria-label="extraActive ? `${extraActive.l} (mais ferramentas)` : 'Mais ferramentas'"
          :aria-expanded="moreOpen" @click="toggleMore"
        >
          <svg v-if="extraActive && !moreOpen" viewBox="0 0 24 24" v-html="extraActive.icon" />
          <svg v-else viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></svg>
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useIsMobile } from '@/components/mobile/useIsMobile'
import { storeToRefs } from 'pinia'
import { boardApi, tasksApi, type BoardColor, type BoardData, type BoardItemData, type BoardType } from '@/api/projects'
import { BOARD_TEMPLATES, type BoardTemplate } from '@/components/board/boardTemplates'
import { useProjectPresence } from '@/composables/useProjectPresence'
import { useToast } from '@/composables/useToast'
import { useConfirm } from '@/composables/useConfirm'
import { useProjectsStore } from '@/stores/projects'
import { useAuthStore } from '@/stores/auth'
import OnlineAvatars from '@/components/presence/OnlineAvatars.vue'

/**
 * Mural do projeto: quadro infinito com post-its, formas, texto, listas de
 * checagem, seções, setas que grudam nos itens e caneta. Tudo vai ao vivo
 * entre os navegadores (aviso direto) e fica salvo no servidor. Selecionar um
 * item mostra a alça de tamanho e uma barra de ações (cor, editar, duplicar,
 * frente, apagar, virar tarefa). Ctrl+Z desfaz as suas últimas ações.
 */
type Tool = 'move' | 'note' | 'shape' | 'text' | 'list' | 'arrow' | 'section' | 'pen' | 'eraser'
const TOOLS: { k: Tool; l: string; key: string; icon: string }[] = [
  { k: 'move', l: 'Mover', key: 'V', icon: '<path d="M5 3l14 8-6 2-2 6z"/>' },
  { k: 'note', l: 'Post-it', key: 'N', icon: '<path d="M5 4h14v10l-6 6H5z"/><path d="M13 20v-6h6"/>' },
  { k: 'shape', l: 'Forma', key: 'S', icon: '<rect x="3" y="3" width="10" height="10" rx="1.5"/><circle cx="15.5" cy="15.5" r="5.5"/>' },
  { k: 'text', l: 'Texto', key: 'T', icon: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>' },
  { k: 'list', l: 'Lista', key: 'L', icon: '<path d="m4 6 1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6h9M11 12h9M11 18h9"/>' },
  { k: 'arrow', l: 'Seta', key: 'A', icon: '<path d="M5 19 19 5M10 5h9v9"/>' },
  { k: 'section', l: 'Seção', key: 'F', icon: '<rect x="3" y="5" width="18" height="15" rx="2" stroke-dasharray="3 2"/><path d="M3 9h8"/>' },
  { k: 'pen', l: 'Caneta', key: 'P', icon: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>' },
  { k: 'eraser', l: 'Borracha', key: 'E', icon: '<path d="M8 20h12"/><path d="M5 15l9-9 5 5-8 8H8z"/>' },
]
type EraserMode = 'whole' | 'part'
const ERASERS: { k: EraserMode; l: string; t: string; icon: string }[] = [
  { k: 'whole', l: 'Inteira', t: 'Passe por cima: o que você tocar some inteiro', icon: '<path d="M8 20h12"/><path d="M5 15l9-9 5 5-8 8H8z"/><path d="m10 10 5 5"/>' },
  { k: 'part', l: 'Só o pedaço', t: 'Passe por cima dos desenhos da caneta: apaga só o pedaço que você tocar', icon: '<path d="M3 12c2-4 4-4 6 0"/><path d="M15 12c2 4 4 4 6 0"/><circle cx="12" cy="12" r="2.2"/>' },
]
/** Raio da borracha parcial, em pixels de tela. */
const ERASER_R = 11
const SHAPES: { k: 'rect' | 'ellipse' | 'diamond'; l: string; icon: string }[] = [
  { k: 'rect', l: 'Retângulo', icon: '<rect x="4" y="6" width="16" height="12" rx="2"/>' },
  { k: 'ellipse', l: 'Círculo', icon: '<ellipse cx="12" cy="12" rx="8.5" ry="7"/>' },
  { k: 'diamond', l: 'Losango', icon: '<path d="M12 3 21 12 12 21 3 12z"/>' },
]
const TEXT_SIZES = ['s', 'm', 'l', 'xl'] as const
const COLOR_KEYS: BoardColor[] = ['yellow', 'pink', 'blue', 'green', 'purple', 'white', 'red', 'black']
const COLOR_NAME: Record<BoardColor, string> = { yellow: 'amarelo', pink: 'rosa', blue: 'azul', green: 'verde', purple: 'roxo', white: 'branco', red: 'vermelho', black: 'preto' }
const PAPER: Record<BoardColor, string> = { yellow: '#fde68a', pink: '#fbcfe8', blue: '#bfdbfe', green: '#bbf7d0', purple: '#ddd6fe', white: '#f8fafc', red: '#fecaca', black: '#374151' }
const INK: Record<BoardColor, string> = { yellow: '#facc15', pink: '#f472b6', blue: '#60a5fa', green: '#4ade80', purple: '#a78bfa', white: '#f8fafc', red: '#f87171', black: '#111827' }
// Cópia profunda (os dados são JSON; structuredClone não aceita os objetos reativos do Vue)
const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))
const BOX_TYPES = new Set<BoardType>(['note', 'shape', 'text', 'list', 'section'])
const MIN: Partial<Record<BoardType, [number, number]>> = { note: [80, 60], shape: [40, 40], text: [60, 20], list: [160, 100], section: [200, 150] }

/* Celular: 4 ferramentas fixas na barra de baixo; o resto fica no "…" */
const MAIN_TOOLS = TOOLS.filter(t => ['move', 'note', 'pen', 'eraser'].includes(t.k))
const EXTRA_TOOLS = TOOLS.filter(t => ['text', 'list', 'arrow', 'section', 'shape'].includes(t.k))
const COLOR_TOOLS = new Set<Tool>(['note', 'shape', 'text', 'list', 'arrow', 'section', 'pen'])
const PINCH_HINT_KEY = 'acadflow:board-pinch-hint'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const isMobile = useIsMobile()
const projectId = Number(route.params.id)
const presence = useProjectPresence(projectId)
const projectsStore = useProjectsStore()
const { currentProject } = storeToRefs(projectsStore)
const meId = useAuthStore().user?.id
const isLeader = computed(() => {
  const p = currentProject.value
  return !!p && (p.is_owner || p.members.some(m => m.id === meId && m.role === 'leader'))
})

const items = ref<BoardItemData[]>([])
const loaded = ref(false)
const tool = ref<Tool>('move')
const color = ref<BoardColor>('yellow')
const shapeKind = ref<'rect' | 'ellipse' | 'diamond'>('rect')
const view = reactive({ x: 0, y: 0, z: 1 })
const stage = ref<HTMLElement | null>(null)
const selected = ref<number | null>(null)
const showTemplates = ref(false)
const eraserMode = ref<EraserMode>('whole')
const eraseHover = ref<number | null>(null)
/** Traços que a borracha parcial está cortando agora: id → pedaços que sobraram. */
const cutting = reactive<Record<number, number[][]>>({})

const byId = computed(() => new Map(items.value.map(i => [i.id, i])))
const sections = computed(() => items.value.filter(i => i.type === 'section').sort((a, b) => a.id - b.id))
const boxes = computed(() => items.value.filter(i => BOX_TYPES.has(i.type) && i.type !== 'section').sort((a, b) => a.z - b.z))
const strokes = computed(() => items.value.filter(i => i.type === 'stroke'))
const arrows = computed(() => items.value.filter(i => i.type === 'arrow'))
// Caminhos e limites dos traços ficam guardados: só são refeitos quando o traço muda,
// não a cada movimento do mouse (é isso que deixa o cursor leve)
const strokeViews = computed(() => strokes.value.map(s => ({ s, paths: (cutting[s.id] ?? [s.data.points]).map(pathOf) })))
const strokeBounds = computed(() => new Map(strokes.value.map(s => [s.id, bounds(s)])))
const selItem = computed(() => (selected.value ? byId.value.get(selected.value) ?? null : null))
/** Cada um mexe só no que criou; o líder mexe em tudo (o servidor confere de novo). */
const canEdit = (it?: BoardItemData | null) => !!it && (isLeader.value || it.author?.id === meId)
let warned = 0
function lockedWarn(it: BoardItemData) {
  if (Date.now() - warned < 2500) return
  warned = Date.now()
  toast.info(`Esse é de ${it.author?.name.split(' ')[0] ?? 'outra pessoa'}. Só quem criou ou o líder pode mexer.`)
}
/** A ponta da borracha é o próprio cursor do sistema (desenhado pela tela, sem atraso). */
function ringCursor(d: number, stroke: string, fill: string) {
  const c = d / 2 + 2
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${d + 4}' height='${d + 4}'><circle cx='${c}' cy='${c}' r='${d / 2}' fill='${fill}' stroke='rgba(0,0,0,.45)' stroke-width='3.5'/><circle cx='${c}' cy='${c}' r='${d / 2}' fill='none' stroke='${stroke}' stroke-width='2'/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, crosshair`
}
const ERASER_CURSOR = { whole: ringCursor(16, '#f87171', 'rgba(248,113,113,.25)'), part: ringCursor(ERASER_R * 2, '#ffffff', 'rgba(255,255,255,.15)') }
const stageCursor = computed(() => (tool.value === 'eraser' ? ERASER_CURSOR[eraserMode.value] : undefined))
const gridStyle = computed(() => {
  const s = 28 * view.z
  return { backgroundSize: `${s}px ${s}px`, backgroundPosition: `${view.x}px ${view.y}px` }
})

function setTool(t: Tool) {
  // Escolher a borracha de novo troca o tipo dela
  if (t === 'eraser' && tool.value === 'eraser') eraserMode.value = eraserMode.value === 'whole' ? 'part' : 'whole'
  if (t !== 'eraser') eraseHover.value = null
  tool.value = t; showTemplates.value = false
  if (t !== 'move') selected.value = null
  if ((t === 'text' || t === 'arrow' || t === 'pen') && color.value === 'yellow') color.value = 'white'
}
function pickColor(c: BoardColor) {
  color.value = c
  if (selItem.value && canEdit(selItem.value)) void patchSel({ color: c })
}

/* ── celular: barra de baixo, painel "…" e dica ─────────────────── */
const moreOpen = ref(false)
const extraActive = computed(() => EXTRA_TOOLS.find(t => t.k === tool.value) ?? null)
/** O que aparece no balão acima da barra (nada na ferramenta Mover). */
const balloon = computed<'colors' | 'eraser' | null>(() => (tool.value === 'eraser' ? 'eraser' : COLOR_TOOLS.has(tool.value) ? 'colors' : null))
function toggleMore() { moreOpen.value = !moreOpen.value; showTemplates.value = false }
function closeMore() { moreOpen.value = false; showTemplates.value = false }
function pickExtra(t: Tool) { setTool(t); closeMore() }
function goBack() {
  // Veio de outra tela do app: volta para ela; abriu o mural direto: vai para o Kanban
  if (window.history.state?.back) router.back()
  else void router.push(`/projects/${projectId}/kanban`)
}
const showPinchHint = ref(false)
let hintTimer = 0
/** "Dois dedos para mover e dar zoom": aparece nas 3 primeiras vezes (ou até a pessoa usar a pinça). */
function maybeShowPinchHint() {
  let seen = 0
  try { seen = Number(localStorage.getItem(PINCH_HINT_KEY)) || 0 } catch { /* sem armazenamento: mostra mesmo assim */ }
  if (seen >= 3) return
  try { localStorage.setItem(PINCH_HINT_KEY, String(seen + 1)) } catch { /* idem */ }
  showPinchHint.value = true
  hintTimer = window.setTimeout(() => { showPinchHint.value = false }, 5000)
}
function pinchLearned() {
  if (!showPinchHint.value) return
  showPinchHint.value = false
  clearTimeout(hintTimer)
  try { localStorage.setItem(PINCH_HINT_KEY, '3') } catch { /* tudo bem */ }
}

/* ── coordenadas e zoom ─────────────────────────────────────────── */
function toWorld(e: { clientX: number; clientY: number }) {
  const r = stage.value!.getBoundingClientRect()
  return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z }
}
function zoomAt(f: number, cx: number, cy: number) {
  const z = Math.max(0.2, Math.min(2.5, view.z * f))
  view.x = cx - (cx - view.x) * (z / view.z); view.y = cy - (cy - view.y) * (z / view.z); view.z = z
}
function zoomBy(f: number) { const r = stage.value!.getBoundingClientRect(); zoomAt(f, r.width / 2, r.height / 2) }
function onWheel(e: WheelEvent) {
  const r = stage.value!.getBoundingClientRect()
  zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top)
}
type Rect = [number, number, number, number]
function bounds(i: BoardItemData): Rect {
  if (BOX_TYPES.has(i.type)) return [i.data.x, i.data.y, i.data.x + i.data.w, i.data.y + i.data.h]
  if (i.type === 'stroke') {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let k = 0; k < i.data.points.length; k += 2) { x0 = Math.min(x0, i.data.points[k]); x1 = Math.max(x1, i.data.points[k]); y0 = Math.min(y0, i.data.points[k + 1]); y1 = Math.max(y1, i.data.points[k + 1]) }
    return [x0, y0, x1, y1]
  }
  const { p1, p2 } = arrowEnds(i)
  return [Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.max(p1.x, p2.x), Math.max(p1.y, p2.y)]
}
/** Enquadra tudo o que tem no mural. */
function fit(only?: BoardItemData[]) {
  const r = stage.value?.getBoundingClientRect()
  if (!r) return
  const bs = (only ?? items.value).map(bounds)
  if (!bs.length) { view.x = r.width / 2; view.y = r.height / 2; view.z = 1; return }
  const x0 = Math.min(...bs.map(b => b[0])), y0 = Math.min(...bs.map(b => b[1])), x1 = Math.max(...bs.map(b => b[2])), y1 = Math.max(...bs.map(b => b[3]))
  const pad = 90, z = Math.max(0.2, Math.min(1.2, Math.min(r.width / (x1 - x0 + pad * 2), r.height / (y1 - y0 + pad * 2))))
  view.z = z; view.x = r.width / 2 - ((x0 + x1) / 2) * z; view.y = r.height / 2 - ((y0 + y1) / 2) * z
}
function viewCenter() {
  const r = stage.value!.getBoundingClientRect()
  return { x: (r.width / 2 - view.x) / view.z, y: (r.height / 2 - view.y) / view.z }
}

/* ── desenho ────────────────────────────────────────────────────── */
function pathOf(p: number[]) {
  if (!p || p.length < 4) return ''
  let d = `M${p[0]} ${p[1]}`
  for (let i = 2; i < p.length - 2; i += 2) d += ` Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`
  return d + ` L${p[p.length - 2]} ${p[p.length - 1]}`
}
function boxStyle(b: BoardItemData) {
  const d = drag.value?.main === b.id ? drag.value : null
  const base = { left: `${b.data.x}px`, top: `${b.data.y}px`, width: `${b.data.w}px`, height: `${b.data.h}px` }
  if (b.type === 'section') return base
  const tilt = d && (b.type === 'note' || b.type === 'list') ? `rotateX(${(-d.vy * 0.6).toFixed(1)}deg) rotateY(${(d.vx * 0.6).toFixed(1)}deg) rotate(${(d.vx * 0.25).toFixed(1)}deg)`
    : b.type === 'note' ? `rotate(${((b.id * 37) % 7) - 3}deg)` : 'none'
  return { ...base, zIndex: d ? 9999 : b.z, transform: tilt }
}
/* Setas: grudadas nos itens (vão até a borda da caixa) ou soltas */
const boxOf = (id?: number | null) => { const it = id ? byId.value.get(id) : null; return it && BOX_TYPES.has(it.type) ? it.data : null }
const center = (b: BoardData) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
function edge(b: BoardData, toward: { x: number; y: number }) {
  const c = center(b), dx = toward.x - c.x, dy = toward.y - c.y
  if (!dx && !dy) return c
  const t = Math.min(Math.abs((b.w / 2 + 8) / (dx || 1e-9)), Math.abs((b.h / 2 + 8) / (dy || 1e-9)))
  return { x: c.x + dx * t, y: c.y + dy * t }
}
function arrowEnds(a: BoardItemData) {
  const fb = boxOf(a.data.from), tb = boxOf(a.data.to)
  const r1 = fb ? center(fb) : { x: a.data.x1, y: a.data.y1 }, r2 = tb ? center(tb) : { x: a.data.x2, y: a.data.y2 }
  return { p1: fb ? edge(fb, r2) : r1, p2: tb ? edge(tb, r1) : r2 }
}
function arrowPath(a: BoardItemData) {
  const { p1, p2 } = arrowEnds(a)
  if (a.data.style === 'curve') {
    const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2, dx = p2.x - p1.x, dy = p2.y - p1.y
    return `M${p1.x} ${p1.y} Q${mx - dy * 0.25} ${my + dx * 0.25} ${p2.x} ${p2.y}`
  }
  return `M${p1.x} ${p1.y} L${p2.x} ${p2.y}`
}
const actionsStyle = computed(() => {
  const it = selItem.value
  if (!it) return {}
  const b = bounds(it), top = it.type === 'section' ? b[1] - 16 : b[1]
  return { left: `${view.x + ((b[0] + b[2]) / 2) * view.z}px`, top: `${Math.max(64, view.y + top * view.z - 54)}px` }
})

/* ── dados, ao vivo e desfazer ──────────────────────────────────── */
const upsert = (it: BoardItemData) => {
  const i = items.value.findIndex(x => x.id === it.id)
  if (i >= 0) items.value[i] = it
  else items.value.push(it)
}
const removeLocal = (id: number) => { items.value = items.value.filter(x => x.id !== id); if (selected.value === id) selected.value = null }

const undoStack = ref<(() => Promise<void>)[]>([])
const pushUndo = (fn: () => Promise<void>) => { undoStack.value.push(fn); if (undoStack.value.length > 50) undoStack.value.shift() }
async function undo() {
  const fn = undoStack.value.pop()
  if (!fn) return
  try { await fn() } catch { toast.error('Não foi possível desfazer.') }
}

async function create(type: BoardType, data: Partial<BoardData>, undoable = true) {
  const { data: it } = await boardApi.create(projectId, type, data)
  upsert(it)
  presence.whisper('board', { op: 'upsert', item: it })
  if (undoable) pushUndo(async () => { await removeRaw(it.id) })
  return it
}
async function createMany(list: { type: BoardType; data: Partial<BoardData> }[]) {
  const { data } = await boardApi.batch(projectId, list)
  for (const it of data) { upsert(it); presence.whisper('board', { op: 'upsert', item: it }) }
  return data
}
async function patch(id: number, data: Partial<BoardData>, front = false, undoable = true) {
  const it = byId.value.get(id)
  if (!it) return
  const prev: Record<string, unknown> = {}
  for (const k of Object.keys(data)) prev[k] = clone((it.data as unknown as Record<string, unknown>)[k] ?? null)
  Object.assign(it.data, data)
  // Já traz para a frente aqui, para o item não "afundar" um instante enquanto salva
  if (front && it.type !== 'section') it.z = Math.max(0, ...items.value.map(i => i.z)) + 1
  const { data: saved } = await boardApi.update(projectId, id, data, front)
  upsert(saved)
  presence.whisper('board', { op: 'upsert', item: saved })
  if (undoable && Object.keys(data).length) pushUndo(async () => { await patch(id, prev as Partial<BoardData>, false, false) })
}
async function patchSel(data: Partial<BoardData>, front = false) {
  if (!selItem.value) return
  try { await patch(selItem.value.id, data, front) } catch { toast.error('Não foi possível salvar.') }
}
async function removeRaw(id: number) {
  removeLocal(id)
  await boardApi.remove(projectId, id)
  presence.whisper('board', { op: 'delete', id })
}
async function remove(id: number) {
  const backup = byId.value.get(id)
  try {
    await removeRaw(id)
    if (backup) pushUndo(async () => { await create(backup.type, clone(backup.data), false) })
  } catch { if (backup) upsert(backup); toast.error('Não foi possível apagar.') }
}
async function duplicate(it: BoardItemData) {
  const d = clone(it.data)
  if (it.type === 'stroke') d.points = d.points.map(v => v + 30)
  else { d.x += 30; d.y += 30 }
  if (d.task) d.task = null
  try { const n = await create(it.type, d); selected.value = n.id } catch { toast.error('Não foi possível duplicar.') }
}

const remoteCursors = reactive<Record<number, { id: number; name: string; color: string; x: number; y: number; at: number }>>({})
const cursorList = computed(() => Object.values(remoteCursors).filter(c => Date.now() - c.at < 8000))
const liveInk = reactive<Record<string, { points: number[]; color: BoardColor; width: number }>>({})
let lastCursor = 0
function sendCursor(e: PointerEvent) {
  // Cursores ao vivo só no plano pago do dono do grupo (gastam muitas mensagens).
  if (currentProject.value?.live_cursors === false) return
  const now = Date.now()
  if (now - lastCursor < 80) return
  lastCursor = now
  const w = toWorld(e)
  presence.whisper('bcursor', { x: Math.round(w.x), y: Math.round(w.y) })
}
presence.listen<{ x: number; y: number }>('bcursor', p => { remoteCursors[p.by] = { id: p.by, name: p.byName, color: p.color, x: p.x, y: p.y, at: Date.now() } })
presence.listen<{ op: string; item?: BoardItemData; id?: number; data?: Partial<BoardData>; key?: string; points?: number[]; c?: BoardColor; w?: number }>('board', p => {
  if (p.op === 'upsert' && p.item) { upsert(p.item); if (p.key) delete liveInk[p.key] }
  else if (p.op === 'delete' && p.id) removeLocal(p.id)
  else if (p.op === 'clear') items.value = []
  else if (p.op === 'patch' && p.id && p.data) { const n = byId.value.get(p.id); if (n) Object.assign(n.data, p.data) }
  else if (p.op === 'ink' && p.key && p.points) liveInk[p.key] = { points: p.points, color: p.c ?? 'white', width: p.w ?? 3 }
})

/* ── gestos no quadro ───────────────────────────────────────────── */
let activePointer: number | null = null
let pan: { x: number; y: number } | null = null
let erasing = false
// O traço em andamento não é reativo: os pontos vão direto para o <path>, uma vez por quadro
let drawing: { points: number[]; color: BoardColor; width: number; key: string } | null = null
const penPath = ref<SVGPathElement | null>(null)
const penOn = ref(false)
const penStyle = reactive<{ color: BoardColor; width: number }>({ color: 'white', width: 3 })
let penFrame = 0
const pendingInk = reactive<Record<string, { d: string; color: BoardColor; width: number }>>({})
type ArrowDraft = { x1: number; y1: number; x2: number; y2: number; from: number | null }
const arrowDraft = ref<ArrowDraft | null>(null)
const pendingArrow = ref<ArrowDraft | null>(null)
const arrowLine = (a: ArrowDraft) => `M${a.x1} ${a.y1} L${a.x2} ${a.y2}`
function paintPen() {
  penFrame = 0
  if (drawing) penPath.value?.setAttribute('d', pathOf(drawing.points))
}
const drag = ref<{ main: number; ids: number[]; start: Map<number, { x: number; y: number }>; px: number; py: number; vx: number; vy: number; lx: number; ly: number; moved: boolean } | null>(null)
const resizing = ref<{ id: number; w0: number; h0: number; px: number; py: number } | null>(null)
let lastInk = 0, lastLive = 0

const targetOf = (e: Event) => (e.target as Element | null)?.closest?.('[data-id]') as HTMLElement | null
const idOf = (el: HTMLElement | null) => (el?.dataset.id ? Number(el.dataset.id) : null)
function capture(e: PointerEvent) {
  activePointer = e.pointerId
  try { stage.value?.setPointerCapture(e.pointerId) } catch { /* ponteiro já solto */ }
}
/** Caixa debaixo de um ponto da tela (para a seta grudar). */
function boxAt(clientX: number, clientY: number): number | null {
  for (const el of document.elementsFromPoint(clientX, clientY)) {
    const box = (el as HTMLElement).closest?.('.bd-box, .bd-section-head') as HTMLElement | null
    if (box?.dataset.id) return Number(box.dataset.id)
  }
  return null
}

/* ── dois dedos (toque): mover o quadro e dar zoom ──────────────────
   Só ponteiros de toque entram aqui; mouse e caneta seguem o caminho de sempre.
   Um dedo usa a ferramenta; o segundo dedo cancela o que o primeiro começou
   e vira pinça. Depois da pinça, o dedo que sobrar não faz nada até soltar. */
const touches = new Map<number, { x: number; y: number }>()
let pinch: { d0: number; mx: number; my: number; vx: number; vy: number; vz: number } | null = null
let pinchLock = false
/** No toque, criar (post-it, forma…) espera o dedo soltar: assim a pinça não cria nada sem querer. */
let tapCreate: { t: Tool; x: number; y: number; cx: number; cy: number } | null = null

function pinchFrame() {
  const [a, b] = [...touches.values()]
  const r = stage.value!.getBoundingClientRect()
  return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top }
}
function startPinch() {
  cancelSingle()
  const f = pinchFrame()
  pinch = { d0: f.d, mx: f.mx, my: f.my, vx: view.x, vy: view.y, vz: view.z }
  pinchLock = true
  pinchLearned()
}
function movePinch() {
  if (!pinch || touches.size < 2) return
  const f = pinchFrame()
  const z = Math.max(0.2, Math.min(2.5, pinch.vz * (f.d / pinch.d0)))
  // O ponto do quadro que estava entre os dedos continua entre os dedos
  const wx = (pinch.mx - pinch.vx) / pinch.vz, wy = (pinch.my - pinch.vy) / pinch.vz
  view.z = z; view.x = f.mx - wx * z; view.y = f.my - wy * z
}
/** Desfaz o que o primeiro dedo começou (traço, seta, arrastar, tamanho), sem salvar nada. */
function cancelSingle() {
  activePointer = null; pan = null; tapCreate = null
  if (drawing) {
    const key = drawing.key
    drawing = null
    if (penFrame) { cancelAnimationFrame(penFrame); penFrame = 0 }
    penOn.value = false
    penPath.value?.setAttribute('d', '')
    presence.whisper('board', { op: 'ink', key, points: [] }) // some também na tela dos colegas
  }
  if (arrowDraft.value) arrowDraft.value = null
  if (drag.value) {
    const d = drag.value
    drag.value = null
    for (const id of d.ids) { const it = byId.value.get(id), s = d.start.get(id); if (it && s) { it.data.x = s.x; it.data.y = s.y } }
    const main = byId.value.get(d.main)
    if (main && d.moved) presence.whisper('board', { op: 'patch', id: main.id, data: { x: main.data.x, y: main.data.y } })
  }
  if (resizing.value) {
    const r = resizing.value, it = byId.value.get(r.id)
    resizing.value = null
    if (it) { it.data.w = r.w0; it.data.h = r.h0; presence.whisper('board', { op: 'patch', id: it.id, data: { w: r.w0, h: r.h0 } }) }
  }
  // A borracha já pode ter apagado algo: fecha a passada normalmente (dá para desfazer)
  if (erasing) { erasing = false; void finishErase().catch(() => {}) }
}

async function onDown(e: PointerEvent) {
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.size === 1) { pinch = null; pinchLock = false }
    else {
      try { stage.value?.setPointerCapture(e.pointerId) } catch { /* ponteiro já solto */ }
      startPinch()
      return
    }
  }
  if (e.button !== 0 && e.button !== 1) return
  showTemplates.value = false
  moreOpen.value = false
  if (editing.value && !(e.target as HTMLElement).closest('.editing, .bd-section-input')) commitEditing()
  const el = targetOf(e), id = idOf(el), w = toWorld(e)
  capture(e)

  if (e.button === 1) { pan = { x: e.clientX - view.x, y: e.clientY - view.y }; return }
  if (tool.value === 'pen') {
    drawing = { points: [w.x, w.y], color: color.value, width: 3.5 / Math.min(1.5, Math.max(0.6, view.z)), key: `${meId}-${Date.now()}` }
    penStyle.color = drawing.color; penStyle.width = drawing.width
    penPath.value?.setAttribute('d', '')
    penOn.value = true
    return
  }
  if (tool.value === 'eraser') { erasing = true; eraseLast = null; eraseStep(e); return }
  if (tool.value === 'arrow') { arrowDraft.value = { x1: w.x, y1: w.y, x2: w.x, y2: w.y, from: boxAt(e.clientX, e.clientY) }; return }
  if (tool.value !== 'move') {
    if (e.pointerType === 'touch') { tapCreate = { t: tool.value, x: w.x, y: w.y, cx: e.clientX, cy: e.clientY }; return }
    await createAt(tool.value, w.x, w.y); return
  }

  // Ferramenta Mover
  if (el?.dataset.handle === 'resize' && id && canEdit(byId.value.get(id))) {
    const it = byId.value.get(id)!
    resizing.value = { id, w0: it.data.w, h0: it.data.h, px: w.x, py: w.y }
    return
  }
  if (id && el && (el.dataset.grab !== undefined || el.classList.contains('bd-hit'))) {
    selected.value = id
    const it = byId.value.get(id)!
    // Item de outra pessoa: dá para selecionar (e duplicar), mas não arrastar
    if (!canEdit(it)) return
    if (BOX_TYPES.has(it.type)) {
      // Arrastar uma seção leva junto o que está dentro dela
      const ids = [id]
      if (it.type === 'section') {
        for (const b of items.value) {
          if (b.id === id || !BOX_TYPES.has(b.type) || b.type === 'section' || !canEdit(b)) continue
          if (b.data.x >= it.data.x && b.data.y >= it.data.y && b.data.x + b.data.w <= it.data.x + it.data.w && b.data.y + b.data.h <= it.data.y + it.data.h) ids.push(b.id)
        }
      }
      drag.value = { main: id, ids, start: new Map(ids.map(i => [i, { x: byId.value.get(i)!.data.x, y: byId.value.get(i)!.data.y }])), px: w.x, py: w.y, vx: 0, vy: 0, lx: e.clientX, ly: e.clientY, moved: false }
    }
    return
  }
  // Fundo: tira a seleção e move o quadro
  selected.value = null
  pan = { x: e.clientX - view.x, y: e.clientY - view.y }
}

function liveWhisper(id: number, data: Partial<BoardData>) {
  const now = Date.now()
  if (now - lastLive < 50) return
  lastLive = now
  presence.whisper('board', { op: 'patch', id, data })
}
function onMove(e: PointerEvent) {
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch) { movePinch(); return }
    if (pinchLock) return
  }
  if (activePointer !== null && e.pointerId !== activePointer) return
  sendCursor(e)
  const w = toWorld(e)
  // Antes de apagar inteiro, mostra o que vai sumir
  if (tool.value === 'eraser' && !erasing) eraseHover.value = eraserMode.value === 'whole' ? itemAt(e.clientX, e.clientY) : null
  if (pan) { view.x = e.clientX - pan.x; view.y = e.clientY - pan.y; return }
  if (resizing.value) {
    const r = resizing.value, it = byId.value.get(r.id)
    if (!it) return
    const [mw, mh] = MIN[it.type] ?? [40, 40]
    it.data.w = Math.max(mw, Math.round(r.w0 + (w.x - r.px))); it.data.h = Math.max(mh, Math.round(r.h0 + (w.y - r.py)))
    liveWhisper(it.id, { w: it.data.w, h: it.data.h })
    return
  }
  if (drag.value) {
    const d = drag.value, dx = w.x - d.px, dy = w.y - d.py
    for (const id of d.ids) { const it = byId.value.get(id), s = d.start.get(id); if (it && s) { it.data.x = Math.round(s.x + dx); it.data.y = Math.round(s.y + dy) } }
    d.vx = d.vx * 0.6 + Math.max(-30, Math.min(30, e.clientX - d.lx)) * 0.4
    d.vy = d.vy * 0.6 + Math.max(-30, Math.min(30, e.clientY - d.ly)) * 0.4
    d.lx = e.clientX; d.ly = e.clientY; d.moved = d.moved || Math.abs(dx) + Math.abs(dy) > 2
    const main = byId.value.get(d.main)
    if (main) liveWhisper(main.id, { x: main.data.x, y: main.data.y })
    return
  }
  if (arrowDraft.value) { arrowDraft.value.x2 = w.x; arrowDraft.value.y2 = w.y; return }
  if (drawing) {
    const p = drawing.points
    // Usa todos os pontos que o mouse mandou entre um quadro e outro: o traço sai mais liso
    const evs = e.getCoalescedEvents?.()
    for (const ev of evs?.length ? evs : [e]) {
      const q = toWorld(ev), dx = q.x - p[p.length - 2], dy = q.y - p[p.length - 1]
      if (dx * dx + dy * dy > 4 / view.z && p.length < 4000) p.push(Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10)
    }
    if (!penFrame) penFrame = requestAnimationFrame(paintPen)
    const now = Date.now()
    if (now - lastInk > 90 && p.length < 3000) { lastInk = now; presence.whisper('board', { op: 'ink', key: drawing.key, points: p, c: drawing.color, w: drawing.width }) }
    return
  }
  if (erasing) eraseStep(e)
}

/* ── borracha ───────────────────────────────────────────────────── */
// Só apaga o que é seu (ou tudo, se for líder); nos dos outros, só avisa.
let eraseLast: { cx: number; cy: number; wx: number; wy: number } | null = null
let erasedNow: BoardItemData[] = []
type Pt = { x: number; y: number }

function eraseStep(e: PointerEvent) {
  const w = toWorld(e)
  if (eraserMode.value === 'whole') eraseWholeAlong(e.clientX, e.clientY)
  else eraseCutAlong(w)
  eraseLast = { cx: e.clientX, cy: e.clientY, wx: w.x, wy: w.y }
}

/** Inteira: tudo o que a borracha tocar some (confere vários pontos do caminho, para não pular nada). */
function eraseWholeAlong(cx: number, cy: number) {
  const from = eraseLast ?? { cx, cy }
  const steps = Math.max(1, Math.ceil(Math.hypot(cx - from.cx, cy - from.cy) / 6))
  for (let s = 1; s <= steps; s++) {
    const id = itemAt(from.cx + ((cx - from.cx) * s) / steps, from.cy + ((cy - from.cy) * s) / steps)
    const it = id ? byId.value.get(id) : null
    if (!it) continue
    if (!canEdit(it)) { lockedWarn(it); continue }
    const backup = clone(it)
    erasedNow.push(backup)
    removeRaw(it.id).catch((err: any) => {
      erasedNow = erasedNow.filter(b => b.id !== backup.id)
      if (err?.response?.status === 404) return // já não existia: fica apagado mesmo
      upsert(backup); toast.error('Não foi possível apagar.')
    })
  }
}

/** Parcial: corta os traços da caneta só onde a borracha passa (os pedaços viram traços separados). */
function eraseCutAlong(w: Pt) {
  const a = eraseLast ? { x: eraseLast.wx, y: eraseLast.wy } : w
  const r = ERASER_R / view.z
  for (const s of strokes.value) {
    const pad = r + s.data.width / 2
    const [x0, y0, x1, y1] = strokeBounds.value.get(s.id) ?? bounds(s)
    if (Math.max(a.x, w.x) < x0 - pad || Math.min(a.x, w.x) > x1 + pad || Math.max(a.y, w.y) < y0 - pad || Math.min(a.y, w.y) > y1 + pad) continue
    const pieces = cutting[s.id] ?? [densify(s.data.points, r * 0.5)]
    let hit = false
    const next = pieces.flatMap(p => { const c = cutPiece(p, a, w, pad); if (c) hit = true; return c ?? [p] })
    if (!hit) continue
    if (!canEdit(s)) { lockedWarn(s); continue }
    cutting[s.id] = next
  }
}
/** Põe pontos a cada `step` no traço (para dar para cortar no meio de um trecho reto). */
function densify(p: number[], step: number) {
  let len = 0
  for (let i = 2; i < p.length; i += 2) len += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])
  step = Math.max(step, 0.5, len / 1900) // cada traço guarda no máximo 2000 pontos
  const out = [p[0], p[1]]
  for (let i = 2; i < p.length; i += 2) {
    const x0 = p[i - 2], y0 = p[i - 1], dx = p[i] - x0, dy = p[i + 1] - y0, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step))
    for (let k = 1; k <= n; k++) out.push(Math.round((x0 + (dx * k) / n) * 10) / 10, Math.round((y0 + (dy * k) / n) * 10) / 10)
  }
  return out
}
function distToSeg(px: number, py: number, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2)) : 0
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t))
}
/** Tira os pontos que a borracha tocou; devolve os pedaços que sobraram (ou null se não tocou). */
function cutPiece(p: number[], a: Pt, b: Pt, rad: number): number[][] | null {
  const out: number[][] = []
  let cur: number[] = [], hit = false
  for (let i = 0; i < p.length; i += 2) {
    if (distToSeg(p[i], p[i + 1], a, b) <= rad) { hit = true; if (cur.length >= 4) out.push(cur); cur = [] }
    else cur.push(p[i], p[i + 1])
  }
  if (!hit) return null
  if (cur.length >= 4) out.push(cur)
  return out
}

/** Fim da passada: salva o que foi cortado/apagado e guarda um único "desfazer" para tudo. */
async function finishErase() {
  eraseLast = null
  if (erasedNow.length) {
    const list = erasedNow
    erasedNow = []
    pushUndo(async () => {
      for (let k = 0; k < list.length; k += 40) await createMany(list.slice(k, k + 40).map(b => ({ type: b.type, data: clone(b.data) })))
    })
  }
  const ids = Object.keys(cutting).map(Number)
  if (!ids.length) return
  const before: BoardItemData[] = [], made: number[] = []
  for (const id of ids) {
    const it = byId.value.get(id), pieces = cutting[id]
    try {
      if (!it) continue
      before.push(clone(it))
      if (!pieces.length) { await removeRaw(id); continue }
      await patch(id, { points: pieces[0] }, false, false)
      for (let k = 1; k < pieces.length; k += 40) {
        const list = pieces.slice(k, k + 40).map(points => ({ type: 'stroke' as BoardType, data: { points, color: it.data.color, width: it.data.width } }))
        made.push(...(await createMany(list)).map(n => n.id))
      }
    } catch (err: any) {
      // Já tinha sido apagado (por outra pessoa ou outra aba): só tira da tela
      if (err?.response?.status === 404) { removeLocal(id); before.splice(before.findIndex(b => b.id === id), 1) }
      else toast.error('Não foi possível apagar esse pedaço.')
    } finally {
      delete cutting[id]
    }
  }
  if (before.length) {
    pushUndo(async () => {
      for (const id of made) if (byId.value.has(id)) await removeRaw(id)
      for (const b of before) {
        if (byId.value.has(b.id)) await patch(b.id, { points: b.data.points }, false, false)
        else await create('stroke', b.data, false)
      }
    })
  }
}

async function onUp(e?: PointerEvent) {
  if (e?.pointerType === 'touch' && touches.has(e.pointerId)) {
    touches.delete(e.pointerId)
    if (pinch || pinchLock) {
      // Ainda com dois dedos (de três): continua a pinça com eles; com um só, espera soltar
      if (touches.size >= 2) startPinch()
      else pinch = null
      if (!touches.size) pinchLock = false
      return
    }
  }
  if (e && activePointer !== null && e.pointerId !== activePointer) return
  activePointer = null; pan = null
  try {
    if (tapCreate) {
      const t = tapCreate
      tapCreate = null
      // Só cria se foi um toque (o dedo não andou)
      if (e && e.type === 'pointerup' && Math.hypot(e.clientX - t.cx, e.clientY - t.cy) < 12) await createAt(t.t, t.x, t.y)
    } else if (erasing) { erasing = false; await finishErase() }
    else if (resizing.value) {
      const r = resizing.value, it = byId.value.get(r.id)
      resizing.value = null
      if (it && (it.data.w !== r.w0 || it.data.h !== r.h0)) { const { w, h } = it.data; it.data.w = r.w0; it.data.h = r.h0; await patch(r.id, { w, h }) }
    } else if (drag.value) {
      const d = drag.value
      drag.value = null
      if (d.moved) {
        for (const id of d.ids) {
          const it = byId.value.get(id), s = d.start.get(id)
          if (!it || !s) continue
          const { x, y } = it.data
          it.data.x = s.x; it.data.y = s.y
          await patch(id, { x, y }, id === d.main && it.type !== 'section')
        }
      }
    } else if (arrowDraft.value) {
      const a = arrowDraft.value
      arrowDraft.value = null
      const to = e ? boxAt(e.clientX, e.clientY) : null
      if (Math.hypot(a.x2 - a.x1, a.y2 - a.y1) > 12 || (to && to !== a.from)) {
        pendingArrow.value = a // continua na tela até salvar
        try {
          const n = await create('arrow', { x1: Math.round(a.x1), y1: Math.round(a.y1), x2: Math.round(a.x2), y2: Math.round(a.y2), from: a.from, to: to !== a.from ? to : null, color: color.value, style: 'straight', head: 'end' })
          selected.value = n.id
        } finally { pendingArrow.value = null }
      }
    } else if (drawing) {
      const d = drawing
      drawing = null
      if (penFrame) { cancelAnimationFrame(penFrame); penFrame = 0 }
      // O traço fica na tela (como "salvando") até o servidor responder: nada pisca ao soltar
      if (d.points.length >= 4) pendingInk[d.key] = { d: pathOf(d.points), color: d.color, width: d.width }
      penOn.value = false
      if (d.points.length >= 4) {
        try {
          const { data } = await boardApi.create(projectId, 'stroke', { points: d.points.slice(0, 4000), color: d.color, width: d.width })
          upsert(data)
          presence.whisper('board', { op: 'upsert', item: data, key: d.key })
          pushUndo(async () => { await removeRaw(data.id) })
        } finally { delete pendingInk[d.key] }
      }
    }
  } catch (err: any) {
    toast.error(err?.response?.data?.message ?? 'Não foi possível salvar.')
  }
}
function onLeave() { pan = null; eraseHover.value = null }
/** Item debaixo de um ponto da tela. Com o ponteiro capturado pelo quadro, o alvo do evento é o próprio quadro. */
function itemAt(cx: number, cy: number): number | null {
  for (const el of document.elementsFromPoint(cx, cy)) {
    const id = idOf((el as HTMLElement).closest?.('[data-id]') as HTMLElement | null)
    if (id) return id
  }
  return null
}
function onDblClick(e: MouseEvent) {
  const id = idOf(targetOf(e)) ?? itemAt(e.clientX, e.clientY)
  if (id) {
    const it = byId.value.get(id)
    if (it && BOX_TYPES.has(it.type)) { if (canEdit(it)) void startEdit(it); else lockedWarn(it) }
    return
  }
  if (tool.value === 'move') { const w = toWorld(e); void createAt('note', w.x, w.y) }
}

/* ── criar ──────────────────────────────────────────────────────── */
async function createAt(t: Tool, x: number, y: number) {
  const c = color.value
  const defs: Partial<Record<Tool, [BoardType, Partial<BoardData>]>> = {
    note: ['note', { x: x - 90, y: y - 70, w: 180, h: 150, color: c, text: '' }],
    shape: ['shape', { x: x - 80, y: y - 55, w: 160, h: 110, color: c, kind: shapeKind.value, text: '' }],
    text: ['text', { x: x - 10, y: y - 25, w: 360, h: 60, color: c, text: '', size: 'l' }],
    list: ['list', { x: x - 120, y: y - 30, w: 240, h: 200, color: c, title: 'Lista', items: [{ t: '', d: false }] }],
    section: ['section', { x: x - 200, y: y - 30, w: 420, h: 320, color: c, title: 'Nova seção' }],
  }
  const def = defs[t]
  if (!def) return
  try {
    const it = await create(def[0], def[1])
    selected.value = it.id
    tool.value = 'move'
    await startEdit(it)
  } catch (err: any) { toast.error(err?.response?.data?.message ?? 'Não foi possível criar.') }
}

/* ── editar texto, título e listas ──────────────────────────────── */
const editing = ref<number | null>(null)
const draft = reactive<{ text: string; title: string; items: { t: string; d: boolean }[] | null }>({ text: '', title: '', items: null })
async function startEdit(it: BoardItemData) {
  if (editing.value && editing.value !== it.id) commitEditing()
  editing.value = it.id
  draft.text = it.data.text ?? ''; draft.title = it.data.title ?? ''
  draft.items = it.data.items ? clone(it.data.items) : null
  await nextTick()
  const host = stage.value?.querySelector<HTMLElement>(`.bd-box[data-id="${it.id}"], .bd-section-head[data-id="${it.id}"]`)
  host?.querySelector<HTMLElement>('textarea, input')?.focus()
}
/** Salva o que está sendo editado (sem depender do foco sair da caixa). */
function commitEditing() {
  const id = editing.value
  editing.value = null
  const it = id ? byId.value.get(id) : null
  if (!it) return
  const changes: Partial<BoardData> = {}
  if (['note', 'shape', 'text'].includes(it.type) && draft.text.trim() !== (it.data.text ?? '')) changes.text = draft.text.trim()
  if (['list', 'section'].includes(it.type) && draft.title.trim() !== (it.data.title ?? '')) changes.title = draft.title.trim()
  if (it.type === 'list' && draft.items) {
    const cleaned = draft.items.filter((x, k) => x.t.trim() || k === 0).map(x => ({ t: x.t.trim(), d: x.d }))
    if (JSON.stringify(cleaned) !== JSON.stringify(it.data.items)) changes.items = cleaned
  }
  if (Object.keys(changes).length) void patch(it.id, changes).catch(() => toast.error('Não foi possível salvar o texto.'))
}
function addListItem(at?: number) {
  if (!draft.items) draft.items = []
  if (draft.items.length >= 20) return
  const pos = at ?? draft.items.length
  draft.items.splice(pos, 0, { t: '', d: false })
  void nextTick(() => {
    const host = stage.value?.querySelector<HTMLElement>(`.bd-box[data-id="${editing.value}"]`)
    host?.querySelectorAll<HTMLInputElement>('.bd-item-in')[pos]?.focus()
  })
}
async function toggleItem(it: BoardItemData, k: number) {
  if (!canEdit(it)) { lockedWarn(it); return }
  if (editing.value === it.id && draft.items) { draft.items[k].d = !draft.items[k].d; return }
  const list = clone(it.data.items ?? [])
  if (!list[k]) return
  list[k].d = !list[k].d
  try { await patch(it.id, { items: list }) } catch { toast.error('Não foi possível marcar.') }
}

/* ── virar tarefa do Kanban ─────────────────────────────────────── */
async function toTask(it: BoardItemData) {
  let title: string, description: string
  if (it.type === 'note') {
    const lines = (it.data.text ?? '').split('\n').map(l => l.trim()).filter(Boolean)
    title = lines[0] ?? 'Ideia do mural'; description = lines.slice(1).join('\n')
  } else {
    title = it.data.title || 'Lista do mural'
    description = (it.data.items ?? []).filter(x => x.t).map(x => `${x.d ? '[x]' : '[ ]'} ${x.t}`).join('\n')
  }
  try {
    const { data } = await tasksApi.create(projectId, { title: title.slice(0, 255), description: description || null, status: 'backlog' })
    await patch(it.id, { task: data.id }, false, false)
    toast.success(`"${title.slice(0, 40)}" virou tarefa no Kanban!`)
  } catch { toast.error('Não foi possível criar a tarefa.') }
}

/* ── modelos ────────────────────────────────────────────────────── */
async function applyTemplate(t: BoardTemplate) {
  showTemplates.value = false
  moreOpen.value = false
  const c = viewCenter()
  const members = (currentProject.value?.members ?? []).map(m => m.name.split(' ')[0])
  const { items: list, arrows: links } = t.build(c.x, c.y, { members, project: currentProject.value?.name ?? 'Projeto' })
  try {
    let all = await createMany(list)
    if (links.length) {
      const made = all
      all = all.concat(await createMany(links.map(l => ({
        type: 'arrow' as const,
        data: { x1: made[l.from].data.x, y1: made[l.from].data.y, x2: made[l.to].data.x, y2: made[l.to].data.y, from: made[l.from].id, to: made[l.to].id, color: l.color ?? 'white', style: l.style ?? 'straight', head: 'end' as const },
      }))))
    }
    pushUndo(async () => { for (const it of all) await removeRaw(it.id) })
    await nextTick(); fit(all)
    toast.success(`Modelo "${t.name}" colocado no mural.`)
  } catch (err: any) { toast.error(err?.response?.data?.message ?? 'Não foi possível usar o modelo.') }
}

async function clearAll() {
  const { confirm } = useConfirm()
  if (!(await confirm({ title: 'Limpar o mural?', message: 'Todos os itens do grupo serão apagados.', confirmText: 'Limpar', variant: 'danger' }))) return
  try { await boardApi.clear(projectId); items.value = []; undoStack.value = []; presence.whisper('board', { op: 'clear' }) } catch { toast.error('Não foi possível limpar o mural.') }
}

/* ── atalhos ────────────────────────────────────────────────────── */
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable]')) return
  const k = e.key.toLowerCase()
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); void undo(); return }
  if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); if (selItem.value) void duplicate(selItem.value); return }
  if ((k === 'delete' || k === 'backspace') && selItem.value) {
    e.preventDefault()
    if (canEdit(selItem.value)) void remove(selItem.value.id)
    else lockedWarn(selItem.value)
    return
  }
  if (k === 'escape') { selected.value = null; setTool('move'); return }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const t = TOOLS.find(x => x.key.toLowerCase() === k)
  if (t) setTool(t.k)
}

let tick = 0
onMounted(async () => {
  // Celular: o mural ocupa a tela toda e a barra de baixo do app some (CSS abaixo, só < 1024px)
  document.documentElement.classList.add('board-fullscreen')
  if (isMobile.value) maybeShowPinchHint()
  addEventListener('keydown', onKey)
  tick = window.setInterval(() => { for (const id in remoteCursors) if (Date.now() - remoteCursors[id].at > 8000) delete remoteCursors[id] }, 3000)
  // Abrindo o mural direto: carrega o projeto (membros e quem é líder)
  if (currentProject.value?.id !== projectId) void projectsStore.fetchProject(projectId).catch(() => {})
  try { items.value = (await boardApi.list(projectId)).data } catch { toast.error('Não foi possível carregar o mural.') } finally { loaded.value = true }
  await nextTick(); fit()
})
onBeforeUnmount(() => { commitEditing(); removeEventListener('keydown', onKey); clearInterval(tick); clearTimeout(hintTimer) })
onUnmounted(() => { document.documentElement.classList.remove('board-fullscreen') })
</script>

<style scoped>
.bd-wrap { position: relative; height: calc(100vh - 7.5rem); min-height: 30rem; }
.bd-stage {
  position: absolute; inset: 0; overflow: hidden; border-radius: 1.25rem; border: 1px solid rgb(var(--d-700) / 0.8); touch-action: none;
  background-color: rgb(var(--d-900)); background-image: radial-gradient(circle, rgb(var(--d-600) / 0.55) 1.1px, transparent 1.3px);
  cursor: grab;
}
.bd-stage:active { cursor: grabbing; }
.bd-stage.tool-pen, .bd-stage.tool-arrow { cursor: crosshair; }
.bd-stage.tool-note, .bd-stage.tool-shape, .bd-stage.tool-text, .bd-stage.tool-list, .bd-stage.tool-section { cursor: copy; }
.bd-stage.tool-eraser * { cursor: inherit !important; }
.erase-hint { opacity: 0.3; transition: opacity 0.12s; }
.bd-world { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform; }
.bd-ink { position: absolute; left: 0; top: 0; overflow: visible; z-index: 1; pointer-events: none; }
.bd-path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.bd-path.sel { filter: drop-shadow(0 0 4px rgb(167 139 250 / 0.95)); }
.bd-path.live { opacity: 0.7; }
.bd-arrow { stroke-width: 3; }
.bd-hit { fill: none; stroke: transparent; pointer-events: stroke; cursor: pointer; }
.tool-pen .bd-hit, .tool-note .bd-hit, .tool-shape .bd-hit, .tool-text .bd-hit, .tool-list .bd-hit, .tool-section .bd-hit, .tool-arrow .bd-hit { pointer-events: none; }

/* Seções */
.bd-section { position: absolute; z-index: 0; border-radius: 1.25rem; border: 2px dashed color-mix(in srgb, var(--c) 55%, transparent); background: color-mix(in srgb, var(--c) 8%, transparent); pointer-events: none; }
.bd-section.sel { border-style: solid; box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 30%, transparent); }
.bd-section-head { position: absolute; left: 1rem; top: -0.95rem; padding: 0.2rem 0.75rem; border-radius: 0.6rem; font-size: 15px; font-weight: 800; color: #111827; background: var(--c); cursor: grab; max-width: calc(100% - 2rem); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; pointer-events: auto; }
.bd-section-input { width: 14rem; border: 0; outline: 0; background: transparent; font: inherit; color: inherit; }
.bd-section .bd-resize { pointer-events: auto; }

/* Caixas */
.bd-box { position: absolute; z-index: 2; cursor: grab; transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s; transform-style: preserve-3d; user-select: none; }
.bd-box.dragging { cursor: grabbing; transition: box-shadow 0.2s; scale: 1.04; }
.bd-box.sel { outline: 2px solid rgb(167 139 250); outline-offset: 4px; }
.bd-box.linkable:hover { outline: 2px dashed rgb(167 139 250); outline-offset: 4px; }
.bd-box.t-note {
  display: flex; flex-direction: column; padding: 0.8rem 0.85rem 1.4rem; border-radius: 0.25rem 0.25rem 1rem 0.25rem;
  color: #1f2937; box-shadow: 0 2px 0 rgb(0 0 0 / 0.08), 0 14px 28px -14px rgb(0 0 0 / 0.55);
}
.bd-box.t-note.dragging { box-shadow: 0 30px 50px -18px rgb(0 0 0 / 0.65); }
.t-note.c-yellow { background: linear-gradient(160deg, #fef3c7, #fde68a); }
.t-note.c-pink { background: linear-gradient(160deg, #fce7f3, #fbcfe8); }
.t-note.c-blue { background: linear-gradient(160deg, #dbeafe, #bfdbfe); }
.t-note.c-green { background: linear-gradient(160deg, #dcfce7, #bbf7d0); }
.t-note.c-purple { background: linear-gradient(160deg, #ede9fe, #ddd6fe); }
.t-note.c-white { background: linear-gradient(160deg, #ffffff, #f1f5f9); }
.t-note.c-red { background: linear-gradient(160deg, #fee2e2, #fecaca); }
.t-note.c-black { background: linear-gradient(160deg, #4b5563, #374151); color: #f9fafb; }
.bd-text { flex: 1; overflow: hidden; white-space: pre-wrap; word-break: break-word; font-size: 15px; font-weight: 600; line-height: 1.3; }
.bd-edit { flex: 1; width: 100%; resize: none; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: 15px; font-weight: 600; line-height: 1.3; }
.bd-edit.center { position: absolute; inset: 18%; width: auto; text-align: center; z-index: 1; color: rgb(var(--ink-strong)); }
.bd-author { position: absolute; left: 0.85rem; bottom: 0.4rem; font-size: 10.5px; font-weight: 700; opacity: 0.55; }

/* Formas */
.bd-box.t-shape { display: grid; place-items: center; }
.bd-shape { position: absolute; inset: 0; background: color-mix(in srgb, var(--c) 22%, rgb(var(--d-900))); border: 2.5px solid var(--c); border-radius: 0.6rem; box-shadow: 0 14px 28px -16px rgb(0 0 0 / 0.6); }
.bd-shape.k-ellipse { border-radius: 50%; }
.bd-shape.k-diamond { border: 0; background: var(--c); clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); box-shadow: none; }
.bd-shape.k-diamond::after { content: ''; position: absolute; inset: 3px; clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); background: color-mix(in srgb, var(--c) 22%, rgb(var(--d-900))); }
.bd-shape-text { position: relative; z-index: 1; padding: 0.5rem 18%; text-align: center; font-size: 15px; font-weight: 700; line-height: 1.25; color: rgb(var(--ink-strong)); white-space: pre-wrap; word-break: break-word; }

/* Texto livre */
.bd-free { display: block; width: 100%; height: 100%; font-family: theme('fontFamily.display'); font-weight: 800; line-height: 1.1; white-space: pre-wrap; word-break: break-word; background: transparent; border: 0; outline: 0; resize: none; overflow: visible; }
.bd-free.s-s { font-size: 16px; font-family: inherit; font-weight: 600; }
.bd-free.s-m { font-size: 22px; }
.bd-free.s-l { font-size: 32px; }
.bd-free.s-xl { font-size: 48px; }

/* Lista */
.bd-box.t-list { overflow: hidden; border-radius: 1rem; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); box-shadow: 0 16px 32px -18px rgb(0 0 0 / 0.65); }
.bd-list { height: 100%; padding: 0.9rem 0.9rem 0.6rem; border-top: 5px solid var(--c); display: flex; flex-direction: column; overflow: hidden; }
.bd-list-title { width: 100%; margin-bottom: 0.45rem; font-family: theme('fontFamily.display'); font-weight: 800; font-size: 16px; color: rgb(var(--ink-strong)); background: transparent; border: 0; outline: 0; }
.bd-list ul { display: flex; flex-direction: column; gap: 0.3rem; overflow: auto; }
.bd-list li { display: flex; align-items: center; gap: 0.45rem; font-size: 13.5px; color: rgb(var(--d-200)); }
.bd-list li.done span { text-decoration: line-through; color: rgb(var(--d-500)); }
.bd-check { display: grid; place-items: center; width: 1.15rem; height: 1.15rem; flex: 0 0 auto; border-radius: 0.35rem; border: 2px solid var(--c); }
.bd-list li.done .bd-check { background: var(--c); }
.bd-check svg { width: 12px; height: 12px; fill: none; stroke: #111827; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.bd-item-in { flex: 1; min-width: 0; background: transparent; border: 0; outline: 0; color: inherit; font: inherit; border-bottom: 1px dashed rgb(var(--d-600)); }
.bd-list-foot { margin-top: auto; padding-top: 0.4rem; display: flex; justify-content: space-between; }
.bd-add-item { font-size: 12px; font-weight: 700; color: var(--c); }

.bd-task-chip { position: absolute; right: 0.4rem; top: -0.7rem; z-index: 3; padding: 1px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #7b4dff, #c13cff); }
.bd-resize { position: absolute; right: -7px; bottom: -7px; z-index: 4; width: 14px; height: 14px; border-radius: 4px; background: #fff; border: 2px solid rgb(167 139 250); cursor: nwse-resize; }

/* Barra de ações do item selecionado */
.bd-actions {
  position: absolute; z-index: 20; translate: -50% 0; display: flex; align-items: center; gap: 0.2rem; padding: 0.3rem; border-radius: 0.9rem;
  background: rgb(var(--d-900) / 0.94); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(10px); box-shadow: 0 14px 34px -16px rgb(0 0 0 / 0.7); white-space: nowrap;
}
.bd-act { display: inline-flex; align-items: center; justify-content: center; gap: 0.3rem; height: 1.9rem; padding: 0 0.55rem; border-radius: 0.55rem; font-size: 12px; font-weight: 700; color: rgb(var(--d-300)); }
.bd-act.icon { width: 1.9rem; padding: 0; }
.bd-act:hover { color: rgb(var(--ink-strong)); background: rgb(var(--d-700) / 0.7); }
.bd-act.on { color: #fff; background: rgb(var(--accent-500) / 0.5); }
.bd-act.accent { color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #c13cff); }
.bd-act.danger:hover { color: #f87171; }
.bd-owner { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0 0.55rem; font-size: 12px; font-weight: 700; color: rgb(var(--d-300)); }
.bd-owner svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
.tool-move .bd-box.locked, .tool-move .bd-section.locked .bd-section-head { cursor: default; }

.bd-cursor { position: absolute; left: 0; top: 0; z-index: 10000; pointer-events: none; transform-origin: 0 0; transition: transform 0.12s linear; }
.bd-cursor svg { width: 20px; height: 20px; fill: var(--c); stroke: #fff; stroke-width: 1.4; filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.35)); }
.bd-cursor span { position: absolute; left: 16px; top: 16px; padding: 1px 7px; border-radius: 7px 7px 7px 2px; font-size: 11px; font-weight: 700; color: #fff; background: var(--c); white-space: nowrap; }

/* Barra de ferramentas */
.bd-bar {
  position: absolute; left: 50%; top: 0.75rem; z-index: 25; translate: -50% 0; display: flex; align-items: center; gap: 0.2rem; max-width: calc(100% - 1.5rem);
  overflow-x: auto; scrollbar-width: none; padding: 0.35rem; border-radius: 1rem; background: rgb(var(--d-900) / 0.88); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(12px);
  box-shadow: 0 16px 40px -20px rgb(0 0 0 / 0.7);
}
.bd-bar::-webkit-scrollbar { display: none; }
.bd-tool { display: inline-flex; align-items: center; gap: 0.35rem; flex: 0 0 auto; height: 2.1rem; padding: 0 0.6rem; border-radius: 0.65rem; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-300)); }
.bd-tool.icon { width: 2.1rem; padding: 0; justify-content: center; }
.bd-tool:hover:not(:disabled) { color: rgb(var(--ink-strong)); background: rgb(var(--d-700) / 0.6); }
.bd-tool:disabled { opacity: 0.35; }
.bd-tool.on { color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #c13cff); }
.bd-tool.danger:hover { color: #f87171; }
.bd-tool svg, .bd-act svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
@media (max-width: 1280px) { .bd-tool:not(.icon):not(.on) span { display: none; } .bd-tool:not(.icon):not(.on) { width: 2.1rem; padding: 0; justify-content: center; } }
.bd-color { flex: 0 0 auto; width: 1.3rem; height: 1.3rem; border-radius: 999px; border: 2px solid rgb(var(--d-900)); box-shadow: 0 0 0 1px rgb(var(--d-600)); transition: transform 0.15s; }
.bd-color.sm { width: 1.1rem; height: 1.1rem; }
.bd-color.on { transform: scale(1.2); box-shadow: 0 0 0 2px rgb(var(--accent-400)); }
.bd-sep { flex: 0 0 1px; height: 1.4rem; margin: 0 0.2rem; background: rgb(var(--d-700)); }
.bd-zoom { min-width: 2.8rem; text-align: center; font-size: 12px; font-variant-numeric: tabular-nums; color: rgb(var(--d-400)); }
.bd-templates {
  position: absolute; left: 50%; top: 4.2rem; z-index: 30; translate: -50% 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 0.4rem;
  width: min(48rem, calc(100% - 1.5rem)); padding: 0.5rem; border-radius: 1rem; background: rgb(var(--d-900) / 0.96); border: 1px solid rgb(var(--d-700)); box-shadow: 0 24px 50px -20px rgb(0 0 0 / 0.75);
}
.bd-tpl { display: flex; flex-direction: column; gap: 0.15rem; padding: 0.65rem 0.75rem; border-radius: 0.75rem; text-align: left; background: rgb(var(--d-800) / 0.7); border: 1px solid rgb(var(--d-700) / 0.7); }
.bd-tpl:hover { border-color: rgb(var(--accent-500) / 0.6); background: rgb(var(--accent-500) / 0.12); }
.bd-tpl strong { font-size: 13.5px; color: rgb(var(--ink-strong)); }
.bd-tpl span { font-size: 11.5px; color: rgb(var(--d-400)); }
.bd-empty { position: absolute; left: 50%; top: 50%; translate: -50% -50%; max-width: 28rem; text-align: center; font-size: 14px; color: rgb(var(--d-400)); pointer-events: none; }
.bd-empty strong { color: rgb(var(--ink-strong)); }
.bd-empty span { display: block; margin-top: 0.3rem; font-size: 12px; color: rgb(var(--d-500)); }
.bd-online { position: absolute; right: 0.9rem; bottom: 0.9rem; z-index: 5; }
:global(html[data-theme="light"] .bd-stage) { background-color: #fbfaff; }

/* ═════════════════════════════════════════════════════════════════
   CELULAR (< 1024px): mural em tela cheia, ferramentas embaixo
   ═════════════════════════════════════════════════════════════════ */
.bd-wrap.is-mobile {
  --bm-top: calc(env(safe-area-inset-top) + 10px);
  --bm-bottom: calc(env(safe-area-inset-bottom) + 12px);
  --bm-above: calc(var(--bm-bottom) + 68px); /* logo acima da barra de ferramentas */
  position: fixed; inset: 0; z-index: 40; height: auto; min-height: 0;
  background: rgb(var(--d-900)); touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.is-mobile .bd-stage { border: 0; border-radius: 0; }
.is-mobile .bd-empty { max-width: calc(100% - 3rem); }
.is-mobile .bd-resize { right: -11px; bottom: -11px; width: 22px; height: 22px; border-radius: 6px; }

/* Ações do item selecionado: no celular, num balão acima da barra */
.is-mobile .bd-actions {
  left: 50%; top: auto; bottom: var(--bm-above); max-width: calc(100% - 20px); padding: 0.35rem; border-radius: 1.1rem;
  overflow-x: auto; scrollbar-width: none; touch-action: pan-x; animation: bm-in 0.22s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.is-mobile .bd-actions::-webkit-scrollbar { display: none; }
.is-mobile .bd-act { flex: 0 0 auto; height: 40px; min-width: 40px; border-radius: 0.75rem; font-size: 13px; }
.is-mobile .bd-act.icon { width: 40px; }
.is-mobile .bd-actions .bd-color.sm { width: 26px; height: 26px; margin: 0 2px; }

/* Topo: voltar, quem está online, desfazer */
.bm-top {
  position: absolute; top: var(--bm-top); left: 10px; right: 10px; z-index: 30;
  display: flex; align-items: center; justify-content: space-between; gap: 8px; pointer-events: none;
}
.bm-top > * { pointer-events: auto; }
.bm-icon {
  display: grid; place-items: center; flex: 0 0 auto; width: 44px; height: 44px; border-radius: 14px; color: rgb(var(--ink-strong));
  background: rgb(var(--d-800) / 0.9); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(12px);
  box-shadow: 0 10px 24px -14px rgb(0 0 0 / 0.6); transition: transform 0.15s;
}
.bm-icon:active { transform: scale(0.92); }
.bm-icon:disabled { opacity: 0.4; }
.bm-icon svg, .bm-tool svg, .bm-more svg, .bm-pill svg, .bm-shape svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.bm-online { min-width: 0; }
@media (max-width: 400px) { .bm-online :deep(.online-label) { display: none; } }

.bm-hint {
  position: absolute; top: calc(var(--bm-top) + 56px); left: 50%; translate: -50% 0; z-index: 29; pointer-events: none; white-space: nowrap;
  padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; color: rgb(var(--d-300));
  background: rgb(var(--d-800) / 0.9); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(12px);
}

/* Barra de ferramentas flutuante embaixo */
.bm-tools {
  position: absolute; left: 50%; bottom: var(--bm-bottom); translate: -50% 0; z-index: 32; width: min(420px, calc(100% - 20px));
  display: flex; align-items: center; justify-content: space-around; padding: 8px; border-radius: 22px;
  background: rgb(var(--d-900) / 0.92); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(16px);
  box-shadow: 0 18px 40px -18px rgb(0 0 0 / 0.75);
}
.bm-tool {
  display: grid; place-items: center; width: 40px; height: 40px; border-radius: 14px; color: rgb(var(--d-300));
  transition: transform 0.15s, background-color 0.2s, color 0.2s;
}
.bm-tool:active { transform: scale(0.9); }
.bm-tool.on { color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); box-shadow: 0 10px 20px -10px #ff5fa2; }

/* Balão de cores / forma / borracha */
.bm-balloon {
  position: absolute; left: 50%; bottom: var(--bm-above); translate: -50% 0; z-index: 31; max-width: calc(100% - 20px);
  display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 24px;
  background: rgb(var(--d-900) / 0.94); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(16px);
  box-shadow: 0 16px 36px -18px rgb(0 0 0 / 0.75); animation: bm-in 0.22s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.bm-balloon.b-eraser { flex-direction: row; gap: 4px; padding: 5px; }
.bm-row { display: flex; align-items: center; gap: 2px; }
.bm-swatch { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 999px; }
.bm-swatch i { width: 22px; height: 22px; border-radius: 999px; box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.15); transition: transform 0.15s, box-shadow 0.15s; }
.bm-swatch.on i { transform: scale(1.05); box-shadow: 0 0 0 2px rgb(var(--d-900)), 0 0 0 4px rgb(var(--ink-strong)); }
.bm-shape { display: grid; place-items: center; width: 44px; height: 36px; border-radius: 12px; color: rgb(var(--d-300)); }
.bm-shape.on, .bm-pill.on { color: #fff; background: rgb(var(--accent-500) / 0.55); }
.bm-pill { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 14px; border-radius: 999px; font-size: 13px; font-weight: 700; color: rgb(var(--d-300)); }
.bm-pill svg { width: 18px; height: 18px; }

/* Painel "…" */
.bm-scrim { position: absolute; inset: 0; z-index: 30; background: rgb(0 0 0 / 0.25); }
.bm-more {
  position: absolute; left: 50%; bottom: var(--bm-above); translate: -50% 0; z-index: 31; width: min(420px, calc(100% - 20px));
  max-height: calc(100% - var(--bm-above) - var(--bm-top) - 60px); overflow-y: auto; overscroll-behavior: contain;
  display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 22px;
  background: rgb(var(--d-900) / 0.97); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(18px);
  box-shadow: 0 24px 50px -20px rgb(0 0 0 / 0.8);
}
.bm-more-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.bm-more-tool {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 64px; border-radius: 16px;
  font-size: 11.5px; font-weight: 700; color: rgb(var(--d-300)); background: rgb(var(--d-800) / 0.8); border: 1px solid rgb(var(--d-700) / 0.8);
}
.bm-more-tool.on { color: #fff; border-color: transparent; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); }
.bm-line {
  display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 14px; border-radius: 14px; font-size: 14px; font-weight: 700;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-800) / 0.8); border: 1px solid rgb(var(--d-700) / 0.8); text-align: left;
}
.bm-line .bm-chev { margin-left: auto; color: rgb(var(--d-400)); }
.bm-line.danger { color: #f87171; }
.bm-back { background: transparent; border-color: transparent; padding-left: 4px; }
.bm-zoom { display: flex; align-items: center; gap: 6px; }
.bm-zoom .bm-icon { box-shadow: none; }
.bm-zoom > span { min-width: 3.2rem; text-align: center; font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; color: rgb(var(--d-400)); }
.bm-fit {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; flex: 1; height: 44px; border-radius: 14px; font-size: 13.5px; font-weight: 700;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-800) / 0.8); border: 1px solid rgb(var(--d-700) / 0.8);
}
.bm-tpls { display: grid; gap: 6px; }
.bm-tpls .bd-tpl { min-height: 52px; }

@keyframes bm-in { from { opacity: 0; transform: translateY(8px) scale(0.96); } }
.bm-pop-enter-active { transition: opacity 0.2s, transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1); }
.bm-pop-leave-active { transition: opacity 0.15s, transform 0.15s; }
.bm-pop-enter-from, .bm-pop-leave-to { opacity: 0; transform: translateY(10px) scale(0.97); }
.bm-fade-enter-active, .bm-fade-leave-active { transition: opacity 0.3s; }
.bm-fade-enter-from, .bm-fade-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .bm-balloon, .is-mobile .bd-actions { animation: none; }
  .bm-pop-enter-active, .bm-pop-leave-active { transition: opacity 0.15s; }
  .bm-pop-enter-from, .bm-pop-leave-to { transform: none; }
}
</style>

<!-- Não-scoped: com o mural aberto no celular, a barra de baixo do app some (a classe sai ao fechar o mural). -->
<style>
@media (max-width: 1023.98px) {
  html.board-fullscreen .mtb { display: none !important; }
}
</style>
