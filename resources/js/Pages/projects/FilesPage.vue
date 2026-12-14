<template>
  <div class="space-y-6 stagger-in">
    <!-- Celular: título grande + espaço usado; filtros em pílulas -->
    <div v-if="isMobile" class="fm-head">
      <div class="fm-bar">
        <h1 class="font-display fm-title">Arquivos</h1>
        <span class="fm-sub">{{ attachments.length }} arquivo{{ attachments.length !== 1 ? 's' : '' }} · {{ formatSize(totalSize) }}</span>
      </div>
      <div v-if="attachments.length > 8" class="relative mb-2.5">
        <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input v-model="searchQuery" aria-label="Buscar arquivos" placeholder="Buscar arquivos..." class="fm-search" />
      </div>
      <div class="fm-pills" role="group" aria-label="Filtrar por tipo">
        <button v-for="ft in mobileFilters" :key="ft.value" type="button" class="fm-pill" :class="{ on: filterType === ft.value }"
          :aria-pressed="filterType === ft.value" @click="filterType = ft.value">{{ ft.label }}</button>
      </div>
    </div>

    <template v-else>
    <div class="flex items-center justify-between">
      <div>
        <h1 class="font-display text-2xl font-extrabold tracking-tight text-strong">Arquivos</h1>
        <p class="text-dark-400 text-sm">{{ filtered.length }} de {{ attachments.length }} arquivo{{ attachments.length !== 1 ? 's' : '' }}</p>
      </div>
      <div v-if="business" class="ml-auto mr-2 fp-view" role="group" aria-label="Como ver os arquivos">
        <button type="button" :class="{ on: bizView === 'list' }" :aria-pressed="bizView === 'list'" @click="setBizView('list')">Lista</button>
        <button type="button" :class="{ on: bizView === 'grid' }" :aria-pressed="bizView === 'grid'" @click="setBizView('grid')">Grade</button>
      </div>
      <div v-else class="ml-auto mr-2 fp-view" role="group" aria-label="Como ver os arquivos">
        <button type="button" :class="{ on: view === 'shelf' }" @click="setView('shelf')">Estante</button>
        <button type="button" :class="{ on: view === 'grid' }" @click="setView('grid')">Grade</button>
      </div>
      <button @click="showUploadModal = true" class="btn-primary">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
        </svg>
        Upload
      </button>
    </div>

    <!-- Search + type filters -->
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative flex-1 min-w-[160px] w-full sm:max-w-xs">
        <svg class="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none"
          fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input aria-label="Buscar arquivos" v-model="searchQuery" placeholder="Buscar arquivos..."
          class="w-full text-xs bg-dark-800 border border-dark-700 rounded-lg pl-7 pr-3 py-1.5 text-dark-200 placeholder-dark-600 focus:outline-none focus:border-accent-500" />
      </div>
      <div class="flex items-center gap-1">
        <button
          v-for="ft in fileTypeFilters" :key="ft.value"
          @click="filterType = filterType === ft.value ? '' : ft.value"
          :class="['text-xs px-2.5 py-1.5 rounded-lg border transition-colors',
            filterType === ft.value
              ? 'bg-accent-500/15 border-accent-500/30 text-accent-400'
              : 'border-dark-700 text-dark-400 hover:text-dark-200 hover:border-dark-600']">
          {{ ft.label }}
        </button>
      </div>
      <button v-if="searchQuery || filterType"
        @click="searchQuery = ''; filterType = ''"
        class="text-xs text-dark-500 hover:text-dark-300 px-2 py-1.5 rounded-lg hover:bg-dark-700 transition-colors">
        Limpar
      </button>
    </div>

    <!-- Upload progress (no celular ele aparece junto dos botões de baixo) -->
    <div v-if="uploading" class="card">
      <div class="flex items-center gap-3">
        <div class="w-4 h-4 border-2 border-accent-500/30 border-t-accent-500 rounded-full animate-spin flex-shrink-0" />
        <span class="text-sm text-dark-300">Enviando arquivo...<template v-if="uploadPct !== null"> {{ uploadPct }}%</template></span>
      </div>
    </div>
    </template>

    <!-- Files grid -->
    <div v-if="loading && isMobile" class="fm-grid">
      <Skeleton v-for="i in 6" :key="i" h="8.5rem" rounded="rounded-2xl" />
    </div>
    <div v-else-if="loading" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 stagger-in">
      <Skeleton v-for="i in 6" :key="i" h="14rem" rounded="rounded-xl" />
    </div>

    <!-- Celular: grade de 2 colunas com miniatura, nome e "autor · quando" -->
    <div v-else-if="filtered.length && isMobile" class="fm-grid">
      <div v-for="a in filtered" :key="a.id" class="fm-card">
        <button type="button" class="fm-open" :aria-label="`Abrir ${a.name}`" @click="openFile = a">
          <span class="fm-thumb" :class="thumbKind(a)">
            <img v-if="isImage(a)" :src="a.url" :alt="''" loading="lazy" />
            <template v-else>{{ thumbLabel(a) }}</template>
            <!-- PDF: a sigla fica até a página 1 ficar pronta (e volta sozinha se falhar) -->
            <PdfThumb v-if="isPdf(a)" :src="attachmentsApi.viewUrl(projectId, a.id)" :size="a.size" />
          </span>
          <span class="fm-info">
            <b>{{ a.name }}</b>
            <span>{{ [a.uploader?.name?.split(' ')[0], whenShort(a.created_at)].filter(Boolean).join(' · ') }}</span>
          </span>
        </button>
        <button type="button" class="fm-del" :aria-label="`Excluir ${a.name}`" @click="deleteFile(a.id)">
          <svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
        </button>
      </div>
    </div>

    <!-- Estante 3D: cada arquivo é um livro (as imagens, porta-retratos) -->
    <!-- Visual Business: lista clara com tipo, tamanho, autor, data e ações -->
    <div v-else-if="filtered.length && business && bizView === 'list'" class="card !p-0 overflow-hidden">
      <table class="fp-table">
        <caption class="sr-only">Arquivos do projeto</caption>
        <thead>
          <tr>
            <th scope="col">Nome</th>
            <th scope="col" class="fp-col-type">Tipo</th>
            <th scope="col" class="fp-col-size">Tamanho</th>
            <th scope="col" class="fp-col-who">Enviado por</th>
            <th scope="col" class="fp-col-date">Data</th>
            <th scope="col" class="fp-col-act"><span class="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in filtered" :key="a.id">
            <td>
              <button type="button" class="fp-name" :title="a.name" @click="openFile = a">
                <span class="fp-ico" :class="fileIconBg(a.mime_type)"><span :class="fileIconColor(a.mime_type)">{{ fileExt(a.name) }}</span></span>
                <span class="truncate">{{ a.name }}</span>
              </button>
            </td>
            <td class="fp-col-type">{{ typeLabel(a) }}</td>
            <td class="fp-col-size tabular-nums">{{ formatSize(a.size) }}</td>
            <td class="fp-col-who truncate">{{ a.uploader?.name ?? '—' }}</td>
            <td class="fp-col-date tabular-nums">{{ fmtDate(a.created_at) }}</td>
            <td class="fp-col-act">
              <div class="fp-acts">
                <button type="button" class="fp-act" title="Visualizar" :aria-label="`Visualizar ${a.name}`" @click="openFile = a">
                  <svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
                </button>
                <a class="fp-act" :href="attachmentsApi.downloadUrl(projectId, a.id)" title="Baixar" :aria-label="`Baixar ${a.name}`">
                  <svg viewBox="0 0 24 24"><path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1M16 12l-4 4-4-4M12 16V4" /></svg>
                </a>
                <button type="button" class="fp-act danger" title="Excluir" :aria-label="`Excluir ${a.name}`" @click="deleteFile(a.id)">
                  <svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else-if="filtered.length && !business && view === 'shelf' && !shelfFailed" ref="shelfEl" class="fp-shelf" :style="{ height: `${Math.min(760, 150 + Math.ceil(filtered.length / 12) * 170)}px` }">
      <div v-if="hoverFile" class="fp-tip" :style="{ transform: `translate(${tip.x}px, ${tip.y}px) translate(-50%, -100%)` }">
        <strong>{{ hoverFile.name }}</strong>
        <span>{{ formatSize(hoverFile.size) }}<template v-if="hoverFile.uploader"> · {{ hoverFile.uploader.name.split(' ')[0] }}</template> · clique para abrir</span>
      </div>
    </div>

    <div v-else-if="filtered.length" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 stagger-in">
      <div v-for="a in filtered" :key="a.id"
        data-tilt class="card card-glow !p-0 overflow-hidden group flex flex-col">

        <!-- Preview -->
        <div class="relative h-40 bg-dark-900/60 flex items-center justify-center overflow-hidden">
          <img v-if="isImage(a)" :src="a.url" :alt="a.name" loading="lazy"
            class="w-full h-full object-cover" />
          <video v-else-if="isVideo(a)" :src="a.url" controls preload="metadata"
            class="w-full h-full object-contain bg-black" />
          <template v-else-if="isPdf(a)">
            <div class="w-14 h-14 rounded-xl flex items-center justify-center" :class="fileIconBg(a.mime_type)">
              <span class="text-sm font-bold" :class="fileIconColor(a.mime_type)">PDF</span>
            </div>
            <PdfThumb :src="attachmentsApi.viewUrl(projectId, a.id)" :size="a.size" />
          </template>
          <div v-else class="w-14 h-14 rounded-xl flex items-center justify-center" :class="fileIconBg(a.mime_type)">
            <span class="text-sm font-bold" :class="fileIconColor(a.mime_type)">{{ fileExt(a.name) }}</span>
          </div>

          <!-- Hover actions overlay -->
          <div class="absolute top-2 right-2 flex items-center gap-1 transition-opacity" :class="business ? '' : 'opacity-0 group-hover:opacity-100'">
            <button v-if="business" type="button" @click.stop="openFile = a"
              class="p-1.5 rounded-lg bg-dark-900/80 backdrop-blur hover:bg-dark-700 text-dark-200 transition-colors"
              title="Visualizar" :aria-label="`Visualizar ${a.name}`">
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
            </button>
            <a :href="a.url" target="_blank" rel="noopener"
              class="p-1.5 rounded-lg bg-dark-900/80 backdrop-blur hover:bg-dark-700 text-dark-200 transition-colors"
              title="Abrir em nova aba" @click.stop>
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                  d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
            </a>
            <a :href="attachmentsApi.downloadUrl(projectId, a.id)"
              class="p-1.5 rounded-lg bg-dark-900/80 backdrop-blur hover:bg-dark-700 text-dark-200 transition-colors"
              title="Baixar arquivo" @click.stop>
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </a>
            <button @click.stop="deleteFile(a.id)"
              class="p-1.5 rounded-lg bg-dark-900/80 backdrop-blur hover:bg-red-600/30 text-dark-200 hover:text-red-400 transition-colors"
              title="Excluir arquivo">
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Info -->
        <div class="p-3 flex items-center gap-3">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" :class="fileIconBg(a.mime_type)">
            <span class="text-[10px] font-bold" :class="fileIconColor(a.mime_type)">{{ fileExt(a.name) }}</span>
          </div>
          <div class="flex-1 min-w-0">
            <p class="text-sm font-medium text-dark-100 truncate" :title="a.name">{{ a.name }}</p>
            <p class="text-xs text-dark-500 mt-0.5 truncate">{{ formatSize(a.size) }} • {{ a.uploader?.name }}</p>
          </div>
        </div>
      </div>
    </div>

    <EmptyState
      v-else-if="searchQuery || filterType"
      title="Nenhum arquivo encontrado"
      description="Tente ajustar a busca ou o filtro de tipo."
    >
      <template #icon>
        <svg class="relative h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
      </template>
      <template #action>
        <button class="btn-secondary" @click="searchQuery = ''; filterType = ''">Limpar filtros</button>
      </template>
    </EmptyState>

    <EmptyState
      v-else
      title="Nenhum arquivo ainda"
      description="Faça upload de documentos, imagens, vídeos e muito mais."
    >
      <template #action>
        <button class="btn-primary" @click="showUploadModal = true">
          <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/></svg>
          Enviar arquivo
        </button>
      </template>
    </EmptyState>

    <!-- Celular: espaço para os botões fixos não cobrirem o último arquivo -->
    <div v-if="isMobile" class="fm-spacer" aria-hidden="true" />
  </div>

  <!-- Celular: Câmera / Galeria / Arquivo fixos embaixo, acima da barra do app -->
  <Teleport to="body">
    <div v-if="isMobile" class="fm-up" :class="{ busy: uploading }">
      <div v-if="uploading" class="fm-progress" role="status">
        <span class="fm-progress-t">
          <span class="fm-spin" aria-hidden="true" />
          Enviando {{ uploadingName || 'arquivo' }}...<template v-if="uploadPct !== null"> {{ uploadPct }}%</template>
        </span>
        <span class="fm-progress-bar" aria-hidden="true"><i /></span>
      </div>
      <div class="fm-up-btns">
        <button type="button" class="pri" :disabled="uploading" @click="cameraInput?.click()">
          <svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          Câmera
        </button>
        <button type="button" :disabled="uploading" @click="galleryInput?.click()">
          <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></svg>
          Galeria
        </button>
        <button type="button" :disabled="uploading" @click="anyInput?.click()">
          <svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>
          Arquivo
        </button>
      </div>
      <input ref="cameraInput" type="file" accept="image/*" capture="environment" class="fm-hidden-input" tabindex="-1" aria-hidden="true" @change="onMobilePick($event, true)" />
      <input ref="galleryInput" type="file" accept="image/*" class="fm-hidden-input" tabindex="-1" aria-hidden="true" @change="onMobilePick($event, false)" />
      <input ref="anyInput" type="file" class="fm-hidden-input" tabindex="-1" aria-hidden="true" @change="onMobilePick($event, false)" />
    </div>
  </Teleport>

  <!-- Celular: passo rápido entre escolher o arquivo e enviar (nome já sugerido) -->
  <Teleport to="body">
    <Transition name="fm-fade">
      <div v-if="pick" class="fm-sheet-bg" @click="cancelPick" />
    </Transition>
    <Transition name="fm-rise">
      <form v-if="pick" class="fm-sheet" :style="{ bottom: `${keyboard}px` }" role="dialog" aria-modal="true" aria-label="Enviar arquivo" @submit.prevent="sendPick">
        <span class="fm-sheet-handle" aria-hidden="true" />
        <div class="fm-sheet-file">
          <span class="fm-sheet-thumb" :class="pick.kind">
            <img v-if="pick.preview" :src="pick.preview" alt="" />
            <template v-else>{{ pick.label }}</template>
          </span>
          <span class="fm-sheet-meta">
            <b>{{ pick.file.name }}</b>
            <span>{{ formatSize(pick.file.size) }}</span>
          </span>
        </div>
        <label class="fm-sheet-label" for="fm-pick-name">Nome do arquivo</label>
        <input
          id="fm-pick-name" ref="pickNameEl" v-model="pickName" class="fm-sheet-input" maxlength="200"
          autocomplete="off" autocapitalize="sentences" enterkeyhint="send" @focus="selectPickName"
        >
        <div class="fm-sheet-btns">
          <button type="button" class="fm-sheet-cancel" :disabled="uploading" @click="cancelPick">Cancelar</button>
          <button type="submit" class="fm-sheet-send" :disabled="uploading">
            <span v-if="uploading" class="fm-spin fm-spin-w" aria-hidden="true" />
            {{ uploading ? 'Enviando...' : 'Enviar' }}
          </button>
        </div>
      </form>
    </Transition>
  </Teleport>

  <!-- Upload Modal -->
  <Teleport to="body">
    <div v-if="showUploadModal"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      @click.self="closeUploadModal">
      <div class="w-full max-w-md bg-dark-800 border border-dark-700 rounded-2xl shadow-2xl">
        <div class="flex items-center justify-between px-6 py-4 border-b border-dark-700">
          <h2 class="font-semibold text-strong">Enviar arquivo</h2>
          <button aria-label="Fechar" @click="closeUploadModal" class="p-1 rounded-lg hover:bg-dark-700 text-dark-400">
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="p-6 space-y-4">
          <!-- File picker -->
          <div
            class="border-2 border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer"
            :class="isDragging ? 'border-accent-500 bg-accent-500/5' : 'border-dark-600 hover:border-dark-500'"
            @dragover.prevent="isDragging = true"
            @dragleave.self="isDragging = false"
            @drop.prevent="onDrop"
            @click="fileInput?.click()"
          >
            <input ref="fileInput" type="file" class="hidden" @change="onFileSelect" />
            <div v-if="!selectedFile">
              <svg class="w-8 h-8 text-dark-500 mx-auto mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"
                  d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              <p class="text-sm text-dark-400">Arraste um arquivo ou <span class="text-accent-400 font-medium">clique para selecionar</span></p>
              <p class="text-xs text-dark-600 mt-1">Até {{ maxUploadMb }} MB</p>
            </div>
            <div v-else class="flex items-center gap-3 text-left">
              <div class="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                :class="fileIconBg(selectedFile.type)">
                <span class="text-xs font-bold" :class="fileIconColor(selectedFile.type)">
                  {{ fileExt(selectedFile.name) }}
                </span>
              </div>
              <div class="flex-1 min-w-0">
                <p class="text-sm font-medium text-dark-200 truncate">{{ selectedFile.name }}</p>
                <p class="text-xs text-dark-500">{{ formatSize(selectedFile.size) }}</p>
              </div>
              <button aria-label="Remover arquivo selecionado" @click.stop="selectedFile = null" class="text-dark-500 hover:text-dark-300">
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <!-- Nome customizado -->
          <div>
            <label class="label" for="fu-1">Nome do arquivo <span class="text-dark-600 font-normal">(opcional)</span></label>
            <input id="fu-1"
              v-model="uploadName"
              class="input"
              placeholder="Ex: Relatório Final, Apresentação..."
            />
            <p class="text-xs text-dark-600 mt-1">Se não preenchido, usa o nome original do arquivo.</p>
          </div>

          <div class="flex gap-3 pt-1">
            <button @click="closeUploadModal" class="btn-secondary flex-1 justify-center">Cancelar</button>
            <button
              @click="handleUpload"
              :disabled="!selectedFile || uploading"
              class="btn-primary flex-1 justify-center disabled:opacity-50">
              <span v-if="uploading" class="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span v-else>Enviar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- Arquivo aberto pela estante -->
  <Teleport to="body">
    <div v-if="openFile" class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" @click.self="openFile = null">
      <div class="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-dark-700 bg-dark-800 shadow-2xl" role="dialog" aria-modal="true" :aria-label="openFile.name">
        <div class="flex items-center gap-3 border-b border-dark-700 px-5 py-3">
          <p class="min-w-0 flex-1 truncate font-semibold text-strong">{{ openFile.name }}</p>
          <a :href="openFile.url" target="_blank" rel="noopener" class="btn-secondary">{{ isMobile ? 'Abrir' : 'Abrir em nova aba' }}</a>
          <a :href="attachmentsApi.downloadUrl(projectId, openFile.id)" class="btn-primary">Baixar</a>
          <button aria-label="Fechar" class="rounded-lg p-1.5 text-dark-400 hover:bg-dark-700 hover:text-strong" @click="openFile = null">
            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div class="min-h-0 flex-1 bg-dark-950">
          <img v-if="isImage(openFile)" :src="openFile.url" :alt="openFile.name" class="mx-auto max-h-[78vh] object-contain">
          <video v-else-if="isVideo(openFile)" :src="openFile.url" controls autoplay class="max-h-[78vh] w-full bg-black" />
          <iframe v-else-if="isPdf(openFile)" :src="openFile.url" class="h-[78vh] w-full bg-white" :title="openFile.name" />
          <p v-else class="p-10 text-center text-sm text-dark-400">Esse tipo de arquivo não abre aqui dentro. Use "Abrir em nova aba" ou "Baixar".</p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, reactive, shallowRef, watch, nextTick } from 'vue'
import { Bookshelf } from '@/components/orb/bookshelf'
import { useRoute } from 'vue-router'
import { attachmentsApi, DEFAULT_UPLOAD_MAX_MB } from '@/api/projects'
import { useProjectsStore } from '@/stores/projects'
import { useToast } from '@/composables/useToast'
import { undoableDelete } from '@/composables/useUndoDelete'
import Skeleton from '@/components/ui/Skeleton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PdfThumb from '@/components/files/PdfThumb.vue'
import { useBusinessUi } from '@/composables/useBusinessUi'
import type { Attachment } from '@/types'

const route = useRoute()
const projectId = Number(route.params.id)
const toast = useToast()
const projectsStore = useProjectsStore()
const loading = ref(true)
const uploading = ref(false)
const attachments = ref<Attachment[]>([])
const searchQuery = ref('')
const filterType = ref('')

const fileTypeFilters = [
  { value: 'image', label: 'Imagens' },
  { value: 'pdf',   label: 'PDFs' },
  { value: 'doc',   label: 'Documentos' },
  { value: 'video', label: 'Vídeos' },
]

// Celular: abaixo de 1024px a página usa grade de 2 colunas e botões de envio embaixo.
const mobileMq = window.matchMedia('(max-width: 1023px)')
const isMobile = ref(mobileMq.matches)
const onMobileMq = (e: MediaQueryListEvent) => { isMobile.value = e.matches }
mobileMq.addEventListener('change', onMobileMq)
onBeforeUnmount(() => mobileMq.removeEventListener('change', onMobileMq))

const mobileFilters = [
  { value: '',      label: 'Tudo' },
  { value: 'image', label: 'Imagens' },
  { value: 'pdf',   label: 'PDF' },
  { value: 'doc',   label: 'Docs' },
]
const totalSize = computed(() => attachments.value.reduce((s, a) => s + (a.size || 0), 0))

const filtered = computed(() => {
  let list = attachments.value
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase()
    list = list.filter(a => a.name.toLowerCase().includes(q) || a.uploader?.name?.toLowerCase().includes(q))
  }
  if (filterType.value === 'image') list = list.filter(a => a.mime_type.startsWith('image/'))
  else if (filterType.value === 'pdf') list = list.filter(a => a.mime_type === 'application/pdf')
  else if (filterType.value === 'doc') list = list.filter(a => a.mime_type.includes('word') || a.mime_type.includes('document') || a.mime_type.includes('sheet') || a.mime_type.includes('excel') || a.mime_type.includes('presentation'))
  else if (filterType.value === 'video') list = list.filter(a => a.mime_type.startsWith('video/'))
  return list
})

// upload modal
const showUploadModal = ref(false)
const selectedFile = ref<File | null>(null)
const uploadName = ref('')
const isDragging = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

onMounted(async () => {
  try {
    // Carrega o projeto atual (senão, ao abrir/recarregar direto nesta página,
    // o menu do projeto some da barra lateral).
    if (projectsStore.currentProject?.id !== projectId) await projectsStore.fetchProject(projectId)
    const res = await attachmentsApi.list(projectId)
    attachments.value = res.data
  } catch {
    toast.error('Não foi possível carregar os arquivos deste projeto.')
  } finally { loading.value = false }
})

function closeUploadModal() {
  showUploadModal.value = false
  selectedFile.value = null
  uploadName.value = ''
  isDragging.value = false
}

function onFileSelect(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) selectedFile.value = f
}

function onDrop(e: DragEvent) {
  isDragging.value = false
  const f = e.dataTransfer?.files?.[0]
  if (f) selectedFile.value = f
}

/**
 * Envio único da página (janela de upload no computador e botões Câmera /
 * Galeria / Arquivo no celular): mesmo limite, mesmas mensagens, mesmo aviso
 * de "enviando". O limite vem do projeto (plano do dono + armazenamento); o
 * servidor confere de novo e, se recusar, a mensagem dele é mostrada.
 */
const maxUploadMb = computed(() =>
  projectsStore.currentProject?.id === projectId ? (projectsStore.currentProject.upload_max_mb ?? DEFAULT_UPLOAD_MAX_MB) : DEFAULT_UPLOAD_MAX_MB)
const uploadingName = ref('')
const uploadPct = ref<number | null>(null)
const errMsg = (e: unknown, fallback: string) => (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback

async function uploadFile(file: File, name?: string): Promise<boolean> {
  if (file.size > maxUploadMb.value * 1048576) {
    toast.error(`Esse arquivo tem ${formatSize(file.size)}. O limite é ${maxUploadMb.value} MB.`)
    return false
  }
  uploading.value = true
  uploadingName.value = name || file.name
  uploadPct.value = file.size > 5 * 1048576 ? 0 : null
  try {
    const res = await attachmentsApi.upload(projectId, file, undefined, name, (pct) => { if (uploadPct.value !== null) uploadPct.value = pct })
    attachments.value.unshift(res.data)
    toast.success('Arquivo enviado com sucesso.')
    return true
  } catch (e) {
    toast.error(errMsg(e, 'Erro ao enviar arquivo.'))
    return false
  } finally {
    uploading.value = false
    uploadingName.value = ''
    uploadPct.value = null
  }
}

async function handleUpload() {
  if (!selectedFile.value || uploading.value) return
  const ok = await uploadFile(selectedFile.value, uploadName.value.trim() || undefined)
  if (ok) closeUploadModal()
  if (fileInput.value) fileInput.value.value = ''
}

/* ── Celular: Câmera / Galeria / Arquivo (passam pelo painel de nome antes de enviar) ── */
const cameraInput = ref<HTMLInputElement | null>(null)
const galleryInput = ref<HTMLInputElement | null>(null)
const anyInput = ref<HTMLInputElement | null>(null)

// Foto da câmera chega como "image.jpg" no iPhone: dá um nome com data e hora.
function cameraName() {
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0')
  return `Foto ${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}h${p(d.getMinutes())}`
}

/* Depois de escolher/tirar a foto: painel de baixo com miniatura, nome sugerido
   (todo selecionado, para trocar digitando ou só tocar em Enviar), Cancelar e Enviar. */
type Pick = { file: File; preview: string; kind: string; label: string }
const pick = shallowRef<Pick | null>(null)
const pickName = ref('')
const pickNameEl = ref<HTMLInputElement | null>(null)

function stripExt(name: string) {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(0, i) : name
}

function onMobilePick(e: Event, fromCamera: boolean) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f || uploading.value) return
  const like = { name: f.name, mime_type: f.type || '' } as Attachment
  if (pick.value?.preview) URL.revokeObjectURL(pick.value.preview)
  pick.value = {
    file: f,
    preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : '',
    kind: thumbKind(like),
    label: thumbLabel(like),
  }
  pickName.value = fromCamera ? cameraName() : stripExt(f.name)
  void nextTick(() => {
    // O iPhone só abre o teclado com toque; mesmo assim o campo já fica focado
    // e, ao tocar nele, o texto todo é selecionado (selectPickName).
    pickNameEl.value?.focus({ preventScroll: true })
    pickNameEl.value?.select()
  })
}

function selectPickName() {
  const el = pickNameEl.value
  if (!el) return
  // iOS posiciona o cursor depois do focus: seleciona no quadro seguinte
  requestAnimationFrame(() => { try { el.setSelectionRange(0, el.value.length) } catch { el.select() } })
}

function closePick() {
  if (pick.value?.preview) URL.revokeObjectURL(pick.value.preview)
  pick.value = null
  pickName.value = ''
}
function cancelPick() { if (!uploading.value) closePick() }

async function sendPick() {
  const p = pick.value
  if (!p || uploading.value) return
  pickNameEl.value?.blur()
  // O servidor já põe a extensão: se a pessoa digitou ".pdf" no fim, não duplica
  const ext = p.file.name.includes('.') ? p.file.name.split('.').pop()!.toLowerCase() : ''
  let name = pickName.value.trim()
  if (ext && name.toLowerCase().endsWith(`.${ext}`)) name = name.slice(0, -(ext.length + 1)).trim()
  const ok = await uploadFile(p.file, name || undefined)
  if (ok) closePick()
}

// iPhone: o teclado cobre o que está fixo embaixo; o painel sobe junto com ele
const keyboard = ref(0)
function onViewport() {
  const vv = window.visualViewport
  keyboard.value = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0
}
watch(() => !!pick.value, open => {
  const vv = window.visualViewport
  if (!vv) return
  if (open) { vv.addEventListener('resize', onViewport); vv.addEventListener('scroll', onViewport); onViewport() }
  else { vv.removeEventListener('resize', onViewport); vv.removeEventListener('scroll', onViewport); keyboard.value = 0 }
})
onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener('resize', onViewport)
  window.visualViewport?.removeEventListener('scroll', onViewport)
  if (pick.value?.preview) URL.revokeObjectURL(pick.value.preview)
})
// Virou computador com o painel aberto: fecha (lá o envio é pela janela de upload)
watch(isMobile, m => { if (!m && !uploading.value) closePick() })

function deleteFile(id: number) {
  const index = attachments.value.findIndex(a => a.id === id)
  const file = attachments.value[index]
  if (!file) return
  undoableDelete({
    message: `"${file.name}" excluído.`,
    remove: () => { attachments.value = attachments.value.filter(a => a.id !== id) },
    restore: () => {
      const list = [...attachments.value]
      list.splice(Math.max(0, index), 0, file)
      attachments.value = list
    },
    commit: () => attachmentsApi.delete(projectId, id),
    error: 'Não foi possível excluir o arquivo. Ele voltou.',
  })
}

function isImage(a: Attachment) { return a.mime_type.startsWith('image/') }
function isVideo(a: Attachment) { return a.mime_type.startsWith('video/') }
function isPdf(a: Attachment)   { return a.mime_type === 'application/pdf' }

function fileExt(name: string) {
  return name.split('.').pop()?.toUpperCase().slice(0, 4) ?? 'FILE'
}

function fileIconBg(mime: string) {
  if (mime.includes('pdf')) return 'bg-red-600/20'
  if (mime.includes('image')) return 'bg-blue-600/20'
  if (mime.includes('word') || mime.includes('document')) return 'bg-accent-600/20'
  if (mime.includes('sheet') || mime.includes('excel')) return 'bg-emerald-600/20'
  return 'bg-dark-700'
}

function fileIconColor(mime: string) {
  if (mime.includes('pdf')) return 'text-red-400'
  if (mime.includes('image')) return 'text-blue-400'
  if (mime.includes('word') || mime.includes('document')) return 'text-accent-400'
  if (mime.includes('sheet') || mime.includes('excel')) return 'text-emerald-400'
  return 'text-dark-400'
}

/** Miniatura do celular: imagem de verdade ou a sigla colorida do tipo. */
function thumbKind(a: Attachment) {
  const m = a.mime_type, ext = a.name.split('.').pop()?.toLowerCase() ?? ''
  if (isImage(a)) return 'img'
  if (isPdf(a)) return 'pdf'
  if (m.includes('sheet') || m.includes('excel') || ['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return 'xls'
  if (m.includes('presentation') || m.includes('powerpoint') || ['ppt', 'pptx', 'odp', 'key'].includes(ext)) return 'ppt'
  if (m.includes('word') || m.includes('document') || ['doc', 'docx', 'odt', 'rtf', 'txt'].includes(ext)) return 'doc'
  if (isVideo(a)) return 'vid'
  return 'other'
}
function thumbLabel(a: Attachment) {
  const k = thumbKind(a)
  return k === 'other' ? fileExt(a.name) : k === 'vid' ? 'VÍDEO' : k.toUpperCase()
}
/** "hoje", "ontem", "3 dias", "2 sem", "4 meses" */
function whenShort(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((start(new Date()) - start(d)) / 86400000)
  if (days <= 0) return 'hoje'
  if (days === 1) return 'ontem'
  if (days < 7) return `${days} dias`
  if (days < 30) return `${Math.floor(days / 7)} sem`
  if (days < 365) { const m = Math.floor(days / 30); return `${m} ${m === 1 ? 'mês' : 'meses'}` }
  const y = Math.floor(days / 365); return `${y} ano${y === 1 ? '' : 's'}`
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

/* ── Estante 3D (ou grade, à escolha; fica lembrado neste navegador) ── */
const VIEW_KEY = 'acadflow:files-view'
const view = ref<'shelf' | 'grid'>((() => { try { return localStorage.getItem(VIEW_KEY) === 'shelf' ? 'shelf' : 'grid' } catch { return 'grid' } })())
function setView(v: 'shelf' | 'grid') { view.value = v; try { localStorage.setItem(VIEW_KEY, v) } catch { /* sem armazenamento */ } }

// Visual Business: sem estante 3D; lista (padrão) ou grade, lembrada à parte
const business = useBusinessUi()
const BIZ_VIEW_KEY = 'acadflow:files-view-business'
const bizView = ref<'list' | 'grid'>((() => { try { return localStorage.getItem(BIZ_VIEW_KEY) === 'grid' ? 'grid' : 'list' } catch { return 'list' } })())
function setBizView(v: 'list' | 'grid') { bizView.value = v; try { localStorage.setItem(BIZ_VIEW_KEY, v) } catch { /* sem armazenamento */ } }
const fmtDate = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR') }
function typeLabel(a: Attachment) { const k = thumbKind(a); return ({ img: 'Imagem', pdf: 'PDF', xls: 'Planilha', ppt: 'Apresentação', doc: 'Documento', vid: 'Vídeo' } as Record<string, string>)[k] ?? fileExt(a.name) }
const shelfEl = ref<HTMLElement | null>(null)
const shelf = shallowRef<Bookshelf | null>(null)
const shelfFailed = ref(false)
const hoverId = ref<number | null>(null)
const tip = reactive({ x: 0, y: 0 })
const hoverFile = computed(() => attachments.value.find(a => a.id === hoverId.value) ?? null)
const openFile = ref<Attachment | null>(null)

function syncShelf() {
  shelf.value?.setFiles(filtered.value.map(a => ({ id: a.id, name: a.name, mime: a.mime_type, size: a.size, url: a.url })))
}
watch([view, () => filtered.value.map(a => a.id).join(), loading, isMobile, business], async () => {
  await nextTick()
  if (business.value || view.value !== 'shelf' || isMobile.value || !shelfEl.value) { shelf.value?.destroy(); shelf.value = null; return }
  if (!shelf.value) {
    try {
      shelf.value = new Bookshelf(shelfEl.value, {
        onHover: (id, x, y) => { hoverId.value = id; tip.x = x; tip.y = y },
        onOpen: id => { openFile.value = attachments.value.find(a => a.id === id) ?? null },
      })
    } catch { shelfFailed.value = true; return }
  }
  syncShelf()
}, { immediate: true })
onBeforeUnmount(() => shelf.value?.destroy())
</script>

<style scoped>
.fp-view { display: flex; padding: 2px; border-radius: 0.6rem; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.fp-view button { padding: 0.3rem 0.7rem; border-radius: 0.45rem; font-size: 12px; font-weight: 700; color: rgb(var(--d-400)); }
.fp-view button.on { color: rgb(var(--ink-strong)); background: rgb(var(--d-700)); }
.fp-shelf { position: relative; overflow: hidden; border-radius: 1.25rem; border: 1px solid rgb(var(--d-700)); background: radial-gradient(80% 70% at 50% 40%, rgb(255 190 120 / 0.12), transparent 70%), #120c0a; }
.fp-shelf :deep(.shelf-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.fp-tip {
  position: absolute; left: 0; top: 0; z-index: 2; pointer-events: none; display: grid; gap: 1px; max-width: 18rem; padding: 0.45rem 0.75rem; border-radius: 0.7rem; text-align: center;
  background: rgb(10 7 24 / 0.86); border: 1px solid rgb(255 255 255 / 0.12); backdrop-filter: blur(8px); color: #fff;
}
.fp-tip strong { font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fp-tip span { font-size: 11px; color: rgb(255 255 255 / 0.7); }

/* ── Visual Business: lista de arquivos ───────────────── */
.fp-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 13.5px; }
.fp-table th { padding: 10px 14px; text-align: left; font-size: 11.5px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: rgb(var(--d-400)); background: rgb(var(--d-900) / 0.5); border-bottom: 1px solid rgb(var(--d-700)); }
.fp-table td { padding: 8px 14px; color: rgb(var(--d-300)); border-top: 1px solid rgb(var(--d-700)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fp-table tbody tr:first-child td { border-top: 0; }
.fp-table tbody tr:hover td { background: rgb(var(--d-800) / 0.6); }
.fp-col-type { width: 120px; }
.fp-col-size { width: 96px; }
.fp-col-who { width: 170px; }
.fp-col-date { width: 128px; }
.fp-col-act { width: 124px; }
.fp-name { display: flex; align-items: center; gap: 10px; width: 100%; min-width: 0; padding: 4px; margin: -4px; border-radius: 8px; text-align: left; font-weight: 600; color: rgb(var(--ink-strong)); }
.fp-name:hover .truncate { text-decoration: underline; text-underline-offset: 3px; }
.fp-ico { display: grid; place-items: center; width: 32px; height: 32px; flex: 0 0 auto; border-radius: 8px; font-size: 9.5px; font-weight: 800; }
.fp-acts { display: flex; justify-content: flex-end; gap: 4px; }
.fp-act { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 8px; color: rgb(var(--d-300)); transition: background-color 0.15s, color 0.15s; }
.fp-act:hover { background: rgb(var(--d-700)); color: rgb(var(--ink-strong)); }
.fp-act.danger:hover { background: rgb(229 72 77 / 0.14); color: #e5484d; }
.fp-act svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
@media (max-width: 1279px) { .fp-col-type, .fp-col-who { display: none; } }

/* ── Celular (< 1024px) ─────────────────────────────── */
.fm-bar { display: flex; align-items: flex-end; justify-content: space-between; gap: 0.75rem; margin: 0.25rem 0 0.75rem; }
.fm-title { font-size: 30px; font-weight: 800; line-height: 1.05; letter-spacing: -0.01em; color: rgb(var(--ink-strong)); }
.fm-sub { padding-bottom: 4px; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-400)); white-space: nowrap; }
.fm-search { width: 100%; min-height: 44px; padding: 0 12px 0 36px; border-radius: 14px; font-size: 16px; color: rgb(var(--ink-strong)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); outline: none; }
.fm-search:focus { border-color: rgb(var(--accent-500)); }
.fm-pills { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
.fm-pills::-webkit-scrollbar { display: none; }
.fm-pill { flex: none; min-height: 38px; padding: 0 14px; border-radius: 999px; font-size: 13px; font-weight: 700; color: rgb(var(--d-300)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); transition: background 0.2s, border-color 0.2s, color 0.2s; }
.fm-pill.on { color: rgb(var(--ink-strong)); background: rgb(var(--accent-500) / 0.22); border-color: rgb(var(--accent-500)); }

.fm-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.fm-card { position: relative; overflow: hidden; border-radius: 16px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }
.fm-open { display: block; width: 100%; text-align: left; transition: transform 0.15s; }
.fm-open:active { transform: scale(0.98); }
.fm-thumb { position: relative; display: grid; place-items: center; height: 92px; overflow: hidden; font-size: 14px; font-weight: 800; letter-spacing: 0.04em; color: rgb(var(--d-300)); background: rgb(var(--d-900)); }
.fm-thumb img { width: 100%; height: 100%; object-fit: cover; }
.fm-thumb.img { background: linear-gradient(135deg, rgb(245 158 11 / 0.33), rgb(255 95 162 / 0.27)); }
.fm-thumb.pdf { background: rgb(239 68 68 / 0.2); color: #fca5a5; }
.fm-thumb.doc { background: rgb(14 165 233 / 0.2); color: #7dd3fc; }
.fm-thumb.xls { background: rgb(34 197 94 / 0.2); color: #86efac; }
.fm-thumb.ppt { background: rgb(245 158 11 / 0.2); color: #fcd34d; }
.fm-thumb.vid { background: rgb(123 77 255 / 0.22); color: #c4b5fd; }
:global(html[data-theme="light"] .fm-thumb.pdf) { color: #dc2626; }
:global(html[data-theme="light"] .fm-thumb.doc) { color: #0284c7; }
:global(html[data-theme="light"] .fm-thumb.xls) { color: #16a34a; }
:global(html[data-theme="light"] .fm-thumb.ppt) { color: #d97706; }
:global(html[data-theme="light"] .fm-thumb.vid) { color: #6d28d9; }
.fm-info { display: block; padding: 8px 10px 10px; min-width: 0; }
.fm-info b { display: block; font-size: 12.5px; font-weight: 700; color: rgb(var(--ink-strong)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fm-info span { display: block; margin-top: 1px; font-size: 11px; font-weight: 600; color: rgb(var(--d-400)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fm-del { position: absolute; top: 6px; right: 6px; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 11px; color: #fff; background: rgb(10 7 24 / 0.55); backdrop-filter: blur(6px); }
.fm-del svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.fm-del:active { background: rgb(239 68 68 / 0.8); }
/* Altura dos botões fixos (56) + folga (10) + respiro */
.fm-spacer { height: 76px; }

.fm-up { position: fixed; left: 12px; right: 12px; bottom: calc(var(--mtb-top) + 10px); z-index: 40; display: grid; gap: 8px; }
@media (min-width: 1024px) { .fm-up { display: none; } }
.fm-up-btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.fm-up-btns button {
  display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 52px; border-radius: 16px; font-size: 13.5px; font-weight: 800;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-800) / 0.92); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 14px 30px -18px rgb(0 0 0 / 0.6); transition: transform 0.15s, opacity 0.2s;
}
.fm-up-btns button:active { transform: scale(0.96); }
.fm-up-btns button:disabled { opacity: 0.55; }
.fm-up-btns button.pri { color: #fff; border: 0; background: linear-gradient(135deg, #7b4dff, #ff5fa2); box-shadow: 0 14px 28px -14px #ff5fa2; }
.fm-up-btns svg { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.fm-progress { display: grid; gap: 7px; padding: 10px 12px; border-radius: 14px; background: rgb(var(--d-800) / 0.95); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
.fm-progress-t { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 12.5px; font-weight: 700; color: rgb(var(--ink-strong)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fm-spin { width: 14px; height: 14px; flex: none; border-radius: 999px; border: 2px solid rgb(var(--accent-500) / 0.3); border-top-color: rgb(var(--accent-500)); animation: fm-spin 0.8s linear infinite; }
@keyframes fm-spin { to { transform: rotate(360deg); } }
.fm-progress-bar { position: relative; display: block; height: 4px; overflow: hidden; border-radius: 9px; background: rgb(var(--d-700)); }
.fm-progress-bar i { position: absolute; top: 0; bottom: 0; width: 40%; border-radius: 9px; background: linear-gradient(90deg, #7b4dff, #ff5fa2); animation: fm-indet 1.1s ease-in-out infinite; }
@keyframes fm-indet { from { left: -40%; } to { left: 100%; } }
.fm-hidden-input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; overflow: hidden; }

/* Painel "nome do arquivo" (celular): acima da barra do app, sobe com o teclado */
.fm-sheet-bg { position: fixed; inset: 0; z-index: 61; background: rgb(0 0 0 / 0.5); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); }
.fm-sheet {
  position: fixed; left: 0; right: 0; z-index: 62; max-width: 560px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px;
  padding: 10px 16px calc(14px + env(safe-area-inset-bottom)); border-radius: 24px 24px 0 0;
  background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); border-bottom: 0; box-shadow: 0 -20px 60px -20px rgb(0 0 0 / 0.6);
  transition: bottom 0.2s ease-out;
}
.fm-sheet-handle { justify-self: center; width: 40px; height: 5px; border-radius: 999px; background: rgb(var(--d-600)); }
.fm-sheet-file { display: flex; align-items: center; gap: 12px; min-width: 0; }
.fm-sheet-thumb {
  flex: none; display: grid; place-items: center; width: 64px; height: 64px; overflow: hidden; border-radius: 14px;
  font-size: 12px; font-weight: 800; letter-spacing: 0.04em; color: rgb(var(--d-300)); background: rgb(var(--d-800));
}
.fm-sheet-thumb img { width: 100%; height: 100%; object-fit: cover; }
.fm-sheet-thumb.pdf { background: rgb(239 68 68 / 0.2); color: #fca5a5; }
.fm-sheet-thumb.doc { background: rgb(14 165 233 / 0.2); color: #7dd3fc; }
.fm-sheet-thumb.xls { background: rgb(34 197 94 / 0.2); color: #86efac; }
.fm-sheet-thumb.ppt { background: rgb(245 158 11 / 0.2); color: #fcd34d; }
.fm-sheet-thumb.vid { background: rgb(123 77 255 / 0.22); color: #c4b5fd; }
:global(html[data-theme="light"] .fm-sheet-thumb.pdf) { color: #dc2626; }
:global(html[data-theme="light"] .fm-sheet-thumb.doc) { color: #0284c7; }
:global(html[data-theme="light"] .fm-sheet-thumb.xls) { color: #16a34a; }
:global(html[data-theme="light"] .fm-sheet-thumb.ppt) { color: #d97706; }
:global(html[data-theme="light"] .fm-sheet-thumb.vid) { color: #6d28d9; }
.fm-sheet-meta { display: grid; min-width: 0; gap: 2px; }
.fm-sheet-meta b { font-size: 13.5px; font-weight: 700; color: rgb(var(--ink-strong)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fm-sheet-meta span { font-size: 12px; font-weight: 600; color: rgb(var(--d-400)); }
.fm-sheet-label { margin-top: 2px; font-size: 12.5px; font-weight: 700; color: rgb(var(--d-400)); }
/* 16px: o iPhone não dá zoom ao focar */
.fm-sheet-input {
  width: 100%; min-height: 48px; padding: 0 14px; border-radius: 14px; font-size: 16px; font-weight: 600;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); outline: 0;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.fm-sheet-input:focus { border-color: rgb(var(--accent-500)); box-shadow: 0 0 0 3px rgb(var(--accent-500) / 0.2); }
.fm-sheet-btns { display: grid; grid-template-columns: 1fr 1.6fr; gap: 8px; margin-top: 2px; }
.fm-sheet-btns button {
  display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 50px; border-radius: 16px; font-size: 14.5px; font-weight: 800;
  -webkit-tap-highlight-color: transparent; transition: transform 0.15s, opacity 0.2s;
}
.fm-sheet-btns button:active { transform: scale(0.97); }
.fm-sheet-btns button:disabled { opacity: 0.6; }
.fm-sheet-cancel { color: rgb(var(--ink-strong)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }
.fm-sheet-send { color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); box-shadow: 0 14px 28px -14px #ff5fa2; }
.fm-spin-w { border-color: rgb(255 255 255 / 0.35); border-top-color: #fff; }
.fm-fade-enter-active, .fm-fade-leave-active { transition: opacity 0.25s; }
.fm-fade-enter-from, .fm-fade-leave-to { opacity: 0; }
.fm-rise-enter-active, .fm-rise-leave-active { transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
.fm-rise-enter-from, .fm-rise-leave-to { transform: translateY(100%); }
@media (prefers-reduced-motion: reduce) {
  .fm-rise-enter-active, .fm-rise-leave-active, .fm-fade-enter-active, .fm-fade-leave-active { transition: none; }
}
</style>
