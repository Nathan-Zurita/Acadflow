<template>
  <div class="og">
    <!-- Carregando -->
    <div v-if="loading" class="og-skel" aria-hidden="true"><span v-for="i in 4" :key="i" /></div>

    <p v-else-if="loadError" class="og-error">
      Não foi possível carregar a organização.
      <button type="button" class="og-link" @click="load">Tentar de novo</button>
    </p>

    <!-- Sem organização: criar (Business) ou saber como ter uma -->
    <section v-else-if="!org" class="og-start">
      <div class="og-start-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1M9 13h1M9 17h1M14 9h1M14 13h1M14 17h1" /></svg>
      </div>
      <template v-if="canCreate">
        <h1>Crie a organização da sua empresa</h1>
        <p class="og-lead">
          As pessoas entram por convite, os projetos passam a ser da empresa e o plano Business vale para todos:
          até {{ seatLimitLabel }}, IA compartilhada e o espaço de arquivos do plano.
        </p>
        <form class="og-create" @submit.prevent="create">
          <label class="og-label" for="og-name">Nome da organização</label>
          <div class="og-create-row">
            <input id="og-name" v-model="newName" class="og-input" maxlength="120" placeholder="Ex.: Consultoria Alfa" autocomplete="organization" />
            <button type="submit" class="og-btn primary" :disabled="creating || newName.trim().length < 2">
              {{ creating ? 'Criando…' : 'Criar organização' }}
            </button>
          </div>
          <p v-if="personalProjects" class="og-hint">
            {{ personalProjects === 1 ? 'Seu projeto passa' : `Seus ${personalProjects} projetos passam` }} a ser da organização.
            Depois, ao criar um projeto, você escolhe se ele é da organização ou pessoal.
          </p>
        </form>
      </template>
      <template v-else>
        <h1>Organizações fazem parte do plano Business</h1>
        <p class="og-lead">
          Com o Business, a empresa tem um espaço próprio: convida as pessoas por e-mail, os projetos ficam com a empresa
          e todos usam os limites do plano. Se você recebeu um convite, abra o link que chegou no seu e-mail.
        </p>
        <RouterLink to="/plans" class="og-btn primary">Ver planos</RouterLink>
      </template>
    </section>

    <!-- Com organização -->
    <template v-else>
      <header class="og-head">
        <div class="og-head-copy">
          <p class="og-eyebrow">Organização</p>
          <h1>{{ org.name }}</h1>
          <p class="og-sum">
            {{ org.business ? 'Plano Business' : 'Plano Business inativo' }}
            <template v-if="org.owner"> · Responsável pela cobrança: {{ org.owner.name }}</template>
            · Seu papel: {{ roleLabel(org.role) }}
          </p>
        </div>
        <button v-if="manager" type="button" class="og-btn primary" :disabled="!org.business"
          :title="org.business ? undefined : 'Convites pausados até o plano Business voltar'" @click="openInvite">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Convidar pessoas
        </button>
      </header>

      <p v-if="!org.business" class="og-banner" role="status">
        O plano Business de {{ org.owner?.name ?? 'quem assina' }} não está ativo. A organização continua, mas sem os limites do
        Business e sem novos convites até a assinatura voltar.
        <RouterLink v-if="org.role === 'owner'" to="/plans" class="og-link">Reativar</RouterLink>
      </p>

      <!-- Números do plano -->
      <dl class="og-stats">
        <div>
          <dt>Pessoas</dt>
          <dd>{{ org.seats.used }}<span v-if="org.seats.limit"> de {{ org.seats.limit }}</span></dd>
          <small v-if="org.seats.pending">{{ plural(org.seats.pending, 'convite em aberto', 'convites em aberto') }}</small>
        </div>
        <div>
          <dt>Projetos</dt>
          <dd>{{ org.projects_count }}</dd>
        </div>
        <div>
          <dt>IA neste mês</dt>
          <dd>{{ org.ai.used }}<span v-if="org.ai.limit !== null"> de {{ org.ai.limit }}</span></dd>
          <small>compartilhada pela organização</small>
        </div>
        <div>
          <dt>Arquivos</dt>
          <dd>{{ formatBytes(org.storage.used_bytes) }}<span v-if="org.storage.limit_mb"> de {{ formatMb(org.storage.limit_mb) }}</span></dd>
        </div>
      </dl>

      <!-- Abas -->
      <nav class="og-tabs" role="tablist" aria-label="Seções da organização">
        <button v-for="t in tabs" :key="t.key" type="button" role="tab" :aria-selected="tab === t.key" @click="tab = t.key">
          {{ t.label }}<span v-if="t.count" class="og-n">{{ t.count }}</span>
        </button>
      </nav>

      <!-- Pessoas -->
      <section v-if="tab === 'pessoas'" class="og-card" aria-label="Pessoas">
        <div v-if="!members" class="og-skel" aria-hidden="true"><span v-for="i in 3" :key="i" /></div>
        <ul v-else class="og-list">
          <li v-for="m in members" :key="m.id" class="og-row og-person">
            <UserAvatar :user="m" class="og-avatar" />
            <div class="og-main">
              <p class="og-title">{{ m.name }}<span v-if="m.id === me" class="og-you">você</span></p>
              <p class="og-sub">{{ m.email }}</p>
            </div>
            <span class="og-pill" :class="m.role">{{ roleLabel(m.role) }}</span>
            <span class="og-meta og-c-proj">{{ plural(m.projects_count, 'projeto', 'projetos') }}</span>
            <span class="og-meta">{{ plural(m.open_tasks, 'tarefa aberta', 'tarefas abertas') }}</span>
            <span class="og-meta og-wide">{{ m.last_login_at ? `Acessou ${ago(m.last_login_at)}` : 'Ainda não acessou' }}</span>
            <span class="og-actions">
              <button
                v-if="manager && m.role !== 'owner' && m.id !== me"
                type="button" class="og-icon" :aria-label="`Mais ações para ${m.name}`" @click="openMemberMenu(m, $event)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
              </button>
            </span>
          </li>
        </ul>
        <div v-if="org.role !== 'owner'" class="og-foot">
          <button type="button" class="og-link danger" @click="leave">Sair da organização</button>
        </div>
      </section>

      <!-- Convites -->
      <section v-else-if="tab === 'convites'" class="og-stack" aria-label="Convites">
        <div class="og-card og-pad">
          <div class="og-section-head">
            <div>
              <h2>Link de convite</h2>
              <p>Quem tiver o link entra como membro, enquanto houver vaga. Troque o link se ele vazar.</p>
            </div>
          </div>
          <div v-if="org.invite_link" class="og-linkbox">
            <input :value="org.invite_link" readonly class="og-input" aria-label="Link de convite" @focus="($event.target as HTMLInputElement).select()" />
            <button type="button" class="og-btn" :class="{ ok: copied }" :disabled="linkBusy" @click="copyInviteLink">{{ copied ? 'Copiado' : 'Copiar link' }}</button>
            <button type="button" class="og-btn ghost" :disabled="linkBusy" @click="newLink">Gerar outro</button>
            <button type="button" class="og-btn ghost danger" :disabled="linkBusy" @click="removeLink">Desativar</button>
          </div>
          <button v-else type="button" class="og-btn" :disabled="linkBusy || !org.business" @click="copyInviteLink">Criar e copiar link</button>
        </div>

        <div class="og-card">
          <div class="og-section-head og-pad">
            <div>
              <h2>Convites por e-mail</h2>
              <p>Só a conta com o e-mail convidado consegue aceitar. Cada convite em aberto reserva uma vaga por {{ 7 }} dias.</p>
            </div>
            <button type="button" class="og-btn" :disabled="!org.business" @click="openInvite">Convidar</button>
          </div>
          <div v-if="!invitations" class="og-skel" aria-hidden="true"><span v-for="i in 2" :key="i" /></div>
          <p v-else-if="!invitations.length" class="og-empty">Nenhum convite em aberto.</p>
          <ul v-else class="og-list">
            <li v-for="i in invitations" :key="i.id" class="og-row og-invite">
              <div class="og-main">
                <p class="og-title">{{ i.email }}</p>
                <p class="og-sub">
                  {{ roleLabel(i.role) }}<template v-if="i.invited_by"> · convidado por {{ i.invited_by }}</template>
                </p>
              </div>
              <span class="og-meta" :class="{ bad: i.expired }">{{ i.expired ? 'Venceu' : `Vence ${until(i.expires_at)}` }}</span>
              <span class="og-actions">
                <button type="button" class="og-btn small ghost" :disabled="busy || !org.business" @click="resend(i)">Reenviar</button>
                <button type="button" class="og-btn small ghost danger" :disabled="busy" @click="cancelInvite(i)">Cancelar</button>
              </span>
            </li>
          </ul>
        </div>
      </section>

      <!-- Projetos -->
      <section v-else-if="tab === 'projetos'" class="og-card" aria-label="Projetos da organização">
        <div v-if="!projects" class="og-skel" aria-hidden="true"><span v-for="i in 3" :key="i" /></div>
        <p v-else-if="!projects.length" class="og-empty">
          Nenhum projeto ainda. Ao criar um projeto, escolha a organização em "Onde criar".
        </p>
        <ul v-else class="og-list">
          <li v-for="p in projects" :key="p.id" class="og-row og-project">
            <div class="og-main">
              <p class="og-title">{{ p.name }}</p>
              <p class="og-sub">{{ p.owner ? `Responsável: ${p.owner.name}` : '' }}<template v-if="p.deadline"> · entrega {{ shortDate(p.deadline) }}</template></p>
            </div>
            <span class="og-meta">{{ plural(p.members_count, 'pessoa', 'pessoas') }}</span>
            <span class="og-meta">
              {{ plural(p.open_tasks, 'tarefa aberta', 'tarefas abertas') }}<template v-if="p.late_tasks"> · <b class="og-late">{{ p.late_tasks }} atrasada{{ p.late_tasks > 1 ? 's' : '' }}</b></template>
            </span>
            <span class="og-progress og-wide" :title="`${p.progress}% concluído`"><i :style="{ width: `${p.progress}%` }" /><b>{{ p.progress }}%</b></span>
            <span class="og-actions">
              <RouterLink v-if="p.is_member" :to="`/projects/${p.id}`" class="og-btn small ghost">Abrir</RouterLink>
              <button v-else type="button" class="og-btn small ghost" :disabled="busy" @click="joinProject(p)">Entrar</button>
            </span>
          </li>
        </ul>
      </section>

      <!-- Pagamentos -->
      <section v-else-if="tab === 'pagamentos'" class="og-card" aria-label="Pagamentos">
        <p class="og-note og-pad">
          A assinatura é cobrada no cartão ou no PIX em nome de {{ org.owner?.name ?? 'quem assina' }}.
          Os links abaixo são comprovantes de pagamento; não são nota fiscal.
        </p>
        <div v-if="!payments" class="og-skel" aria-hidden="true"><span v-for="i in 3" :key="i" /></div>
        <p v-else-if="!paymentsAvailable" class="og-empty">Não foi possível carregar os pagamentos agora. Tente de novo mais tarde.</p>
        <p v-else-if="!payments.length" class="og-empty">Nenhum pagamento ainda.</p>
        <ul v-else class="og-list">
          <li v-for="p in payments" :key="p.id ?? p.due_date ?? ''" class="og-row og-payment">
            <div class="og-main">
              <p class="og-title">{{ money(p.value) }}</p>
              <p class="og-sub">{{ p.paid_at ? `Pago em ${shortDate(p.paid_at)}` : `Vence em ${shortDate(p.due_date)}` }}<template v-if="p.method"> · {{ methodLabel(p.method) }}</template></p>
            </div>
            <span class="og-pill" :class="paymentTone(p.status)">{{ paymentLabel(p.status) }}</span>
            <span class="og-actions">
              <a v-if="p.receipt_url" :href="p.receipt_url" target="_blank" rel="noopener" class="og-btn small ghost">Comprovante</a>
              <a v-else-if="p.invoice_url && !isPaid(p.status)" :href="p.invoice_url" target="_blank" rel="noopener" class="og-btn small ghost">Pagar</a>
            </span>
          </li>
        </ul>
      </section>

      <!-- Atividade (registro de auditoria) -->
      <section v-else-if="tab === 'atividade'" class="og-card" aria-label="Registro de atividade">
        <div class="og-section-head og-pad">
          <div>
            <h2>Registro de atividade</h2>
            <p>Quem entrou, saiu, mudou de papel, criou ou apagou projetos e exportou dados. Só o dono e os administradores veem.</p>
          </div>
          <button type="button" class="og-btn small ghost" :disabled="!!exporting" @click="exportData('atividade')">
            {{ exporting === 'atividade' ? 'Gerando...' : 'Baixar planilha' }}
          </button>
        </div>
        <div v-if="!audit" class="og-skel" aria-hidden="true"><span v-for="i in 4" :key="i" /></div>
        <p v-else-if="!audit.length" class="og-empty">Nada registrado ainda. As próximas ações da organização aparecem aqui.</p>
        <template v-else>
          <ul class="og-list">
            <li v-for="e in audit" :key="e.id" class="og-row og-audit">
              <UserAvatar :user="e.actor" class="og-avatar" />
              <p class="og-audit-text"><b>{{ e.actor.name }}</b> {{ e.text }}</p>
              <time class="og-meta" :datetime="e.created_at" :title="fullDate(e.created_at)">{{ when(e.created_at) }}</time>
            </li>
          </ul>
          <div v-if="auditHasMore" class="og-more">
            <button type="button" class="og-btn small ghost" :disabled="auditLoading" @click="loadMoreAudit">
              {{ auditLoading ? 'Carregando...' : 'Ver mais antigos' }}
            </button>
          </div>
        </template>
      </section>

      <!-- Configurações -->
      <section v-else-if="tab === 'config'" class="og-card og-pad" aria-label="Configurações">
        <form class="og-create" @submit.prevent="rename">
          <label class="og-label" for="og-rename">Nome da organização</label>
          <div class="og-create-row">
            <input id="og-rename" v-model="renameValue" class="og-input" maxlength="120" />
            <button type="submit" class="og-btn" :disabled="busy || renameValue.trim().length < 2 || renameValue.trim() === org.name">Salvar</button>
          </div>
        </form>
        <p v-if="org.owner?.email" class="og-hint">
          Responsável pela cobrança: {{ org.owner.name }} ({{ org.owner.email }}). A assinatura fica no plano dessa pessoa.
        </p>

        <div class="og-export">
          <div class="og-section-head">
            <div>
              <h2>Exportar dados</h2>
              <p>Planilhas para abrir no Excel ou no Google Planilhas. Cada exportação fica no registro de atividade.</p>
            </div>
          </div>
          <div class="og-export-grid">
            <button v-for="x in exportOptions" :key="x.type" type="button" class="og-export-item" :disabled="!!exporting" @click="exportData(x.type)">
              <span class="og-title">{{ x.label }}</span>
              <span class="og-sub">{{ exporting === x.type ? 'Gerando a planilha...' : x.hint }}</span>
            </button>
          </div>
        </div>

        <form v-if="org.role === 'owner'" class="og-create og-transfer" @submit.prevent="transferOwnership">
          <div class="og-section-head">
            <div>
              <h2>Passar a organização</h2>
              <p>
                Quem receber vira dono, e o plano Business da organização passa a ser o dessa pessoa. Você continua na
                organização com o papel Administrador.
              </p>
            </div>
          </div>
          <div class="og-create-row">
            <label class="sr-only" for="og-new-owner">Pessoa que vai receber a organização</label>
            <select id="og-new-owner" v-model="newOwner" class="og-input" :disabled="!transferCandidates.length">
              <option :value="null" disabled>{{ transferCandidates.length ? 'Escolha uma pessoa' : 'Ninguém além de você ainda' }}</option>
              <option v-for="m in transferCandidates" :key="m.id" :value="m.id">{{ m.name }} · {{ m.email }}</option>
            </select>
            <button type="submit" class="og-btn danger" :disabled="busy || !newOwner">Passar</button>
          </div>
          <p v-if="!transferCandidates.length && members" class="og-hint">Só dá para passar para quem já faz parte da organização: convide a pessoa primeiro.</p>
        </form>
      </section>
    </template>

    <!-- Menu de uma pessoa -->
    <div v-if="memberMenu" ref="menuEl" class="og-menu" role="menu" :style="{ left: `${memberMenu.x}px`, top: `${memberMenu.y}px` }" @keydown.esc="memberMenu = null">
      <button v-if="memberMenu.member.role === 'member'" type="button" role="menuitem" @click="setRole(memberMenu.member, 'admin')">Tornar administrador</button>
      <button v-else type="button" role="menuitem" @click="setRole(memberMenu.member, 'member')">Tornar membro</button>
      <hr />
      <button type="button" role="menuitem" class="danger" @click="askRemove(memberMenu.member)">Remover da organização</button>
    </div>

    <!-- Convidar -->
    <Teleport to="body">
      <Transition name="og-pop">
        <div v-if="inviteOpen && org" class="og-overlay" @mousedown.self="closeInvite">
          <div class="og-dialog og-inv" role="dialog" aria-modal="true" aria-labelledby="og-inv-title" @keydown.esc="closeInvite">
            <header class="og-inv-head">
              <div class="og-main">
                <h2 id="og-inv-title">Convidar para {{ org.name }}</h2>
                <p>
                  <template v-if="seatsLeft !== null">{{ plural(seatsLeft, 'vaga livre', 'vagas livres') }} · quem ainda não tem conta cria na hora</template>
                  <template v-else>Quem ainda não tem conta cria na hora</template>
                </p>
              </div>
              <button type="button" class="og-icon" aria-label="Fechar" @click="closeInvite">
                <svg viewBox="0 0 24 24" aria-hidden="true" class="og-stroke"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </header>

            <!-- Por e-mail: cada endereço vira uma etiqueta -->
            <form class="og-inv-body" novalidate @submit.prevent="sendInvites">
              <label class="og-label" for="og-email-input">Por e-mail</label>
              <div class="og-chips" @mousedown.self.prevent="emailInput?.focus()">
                <span
                  v-for="(c, i) in chips" :key="c.email" class="og-chip" :class="chipState(c)"
                  :title="chipTitle(c)" @click="editChip(i)"
                >
                  <span class="og-chip-av" aria-hidden="true">{{ chipState(c) === 'invalid' ? '!' : c.email[0].toUpperCase() }}</span>
                  <span class="og-chip-txt">{{ c.email }}</span>
                  <small v-if="chipState(c) === 'member'">já faz parte</small>
                  <small v-else-if="chipState(c) === 'pending'">reenviar</small>
                  <button type="button" :aria-label="`Remover ${c.email}`" @click.stop="removeChip(i)">
                    <svg viewBox="0 0 24 24" aria-hidden="true" class="og-stroke"><path d="M7 7l10 10M17 7L7 17" /></svg>
                  </button>
                </span>
                <input
                  id="og-email-input" ref="emailInput" v-model="draft" type="text" inputmode="email"
                  autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="og-email-hint"
                  :placeholder="chips.length ? 'Mais um e-mail…' : 'nome@empresa.com.br'"
                  @keydown="onChipKey" @paste="onChipPaste" @blur="commitDraft"
                />
              </div>
              <p id="og-email-hint" class="og-hint" :class="{ 'og-err-text': chipProblem }">{{ chipHint }}</p>

              <fieldset class="og-roles">
                <legend class="og-label">Entra como</legend>
                <div class="og-roles-grid">
                  <label>
                    <input v-model="inviteRole" type="radio" name="og-role" value="member" />
                    <span><b>Membro</b><small>Participa dos projetos em que for incluído</small></span>
                  </label>
                  <label>
                    <input v-model="inviteRole" type="radio" name="og-role" value="admin" />
                    <span><b>Administrador</b><small>Também convida pessoas e vê todos os projetos</small></span>
                  </label>
                </div>
              </fieldset>

              <p v-if="inviteError" class="og-err" role="alert">{{ inviteError }}</p>
              <div class="og-dialog-actions">
                <button type="button" class="og-btn ghost" @click="closeInvite">Cancelar</button>
                <button type="submit" class="og-btn primary" :disabled="!canSend">{{ sendLabel }}</button>
              </div>
            </form>

            <!-- Ou pelo link: copiar e mandar no grupo da empresa -->
            <section class="og-inv-link" aria-labelledby="og-link-title">
              <div class="og-inv-link-head">
                <span class="og-inv-link-ic" aria-hidden="true">
                  <svg viewBox="0 0 24 24" class="og-stroke"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></svg>
                </span>
                <div class="og-main">
                  <h3 id="og-link-title">Ou envie o link de convite</h3>
                  <p>Quem tiver o link entra como membro, enquanto houver vaga.</p>
                </div>
              </div>
              <div class="og-inv-link-row">
                <input
                  v-if="org.invite_link" ref="linkInput" :value="org.invite_link" readonly class="og-input og-mono" aria-label="Link de convite"
                  @focus="($event.target as HTMLInputElement).select()"
                />
                <span v-else class="og-inv-link-empty">Nenhum link ativo</span>
                <button type="button" class="og-btn" :class="{ ok: copied }" :disabled="linkBusy || !org.business" @click="copyInviteLink">
                  <svg v-if="copied" viewBox="0 0 24 24" aria-hidden="true" class="og-stroke"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  <svg v-else viewBox="0 0 24 24" aria-hidden="true" class="og-stroke"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" /></svg>
                  {{ copied ? 'Copiado' : org.invite_link ? 'Copiar link' : 'Criar e copiar link' }}
                </button>
              </div>
              <div v-if="org.invite_link" class="og-inv-link-more">
                <button type="button" :disabled="linkBusy" @click="newLink">Gerar outro link</button>
                <span aria-hidden="true">·</span>
                <button type="button" class="danger" :disabled="linkBusy" @click="removeLink">Desativar link</button>
              </div>
            </section>
          </div>
        </div>
      </Transition>

      <!-- Remover alguém -->
      <div v-if="removing" class="og-overlay" @click.self="removing = null">
        <form class="og-dialog" role="dialog" aria-modal="true" aria-labelledby="og-rm-title" @submit.prevent="confirmRemove" @keydown.esc="removing = null">
          <h2 id="og-rm-title">Remover {{ removing.name }}?</h2>
          <p class="og-hint">
            {{ firstName(removing.name) }} sai da organização e de todos os projetos da empresa. Projetos e arquivos ficam com a
            organização; os projetos pessoais de {{ firstName(removing.name) }} não mudam.
          </p>
          <label class="og-label" for="og-heir">
            {{ removing.open_tasks ? `Tarefas abertas de ${firstName(removing.name)} (${removing.open_tasks})` : 'Tarefas abertas' }}
          </label>
          <select id="og-heir" v-model="heir" class="og-input">
            <option :value="null">Deixar sem responsável</option>
            <option v-for="m in heirs" :key="m.id" :value="m.id">Passar para {{ m.name }}</option>
          </select>
          <p class="og-hint">Os projetos criados por {{ firstName(removing.name) }} passam para {{ heirName }}.</p>
          <div class="og-dialog-actions">
            <button type="button" class="og-btn ghost" @click="removing = null">Cancelar</button>
            <button type="submit" class="og-btn danger-solid" :disabled="busy">Remover</button>
          </div>
        </form>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { organizationApi, type Organization, type OrgAuditEntry, type OrgExportType, type OrgInvitation, type OrgMember, type OrgPayment, type OrgProject } from '@/api/organization'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { useConfirm } from '@/composables/useConfirm'
import UserAvatar from '@/components/ui/UserAvatar.vue'
import type { OrgRole } from '@/types'

/**
 * Organização (Business): o painel da empresa. Pessoas, convites (e-mail e
 * link), todos os projetos e os pagamentos. Sem CNPJ e sem nota fiscal: a
 * cobrança é a assinatura de quem assina, com os comprovantes do Asaas.
 */

type Tab = 'pessoas' | 'convites' | 'projetos' | 'pagamentos' | 'atividade' | 'config'

const router = useRouter()
const auth = useAuthStore()
const toast = useToast()
const { confirm } = useConfirm()

const loading = ref(true)
const loadError = ref(false)
const org = ref<Organization | null>(null)
const canCreate = ref(false)
const personalProjects = ref(0)
const tab = ref<Tab>('pessoas')
const busy = ref(false)

const members = ref<OrgMember[] | null>(null)
const invitations = ref<OrgInvitation[] | null>(null)
const projects = ref<OrgProject[] | null>(null)
const payments = ref<OrgPayment[] | null>(null)
const paymentsAvailable = ref(true)
const audit = ref<OrgAuditEntry[] | null>(null)
const auditPage = ref(1)
const auditHasMore = ref(false)
const auditLoading = ref(false)

const me = computed(() => auth.user?.id)
const manager = computed(() => org.value?.role === 'owner' || org.value?.role === 'admin')
const seatsLeft = computed(() => {
  const s = org.value?.seats
  return s && s.limit !== null ? Math.max(0, s.limit - s.used - s.pending) : null
})
const seatLimitLabel = '50 pessoas'

const tabs = computed(() => {
  const list: Array<{ key: Tab; label: string; count?: number }> = [{ key: 'pessoas', label: 'Pessoas', count: org.value?.seats.used }]
  if (manager.value) {
    list.push(
      { key: 'convites', label: 'Convites', count: org.value?.seats.pending || undefined },
      { key: 'projetos', label: 'Projetos', count: org.value?.projects_count || undefined },
      { key: 'pagamentos', label: 'Pagamentos' },
      { key: 'atividade', label: 'Atividade' },
      { key: 'config', label: 'Configurações' },
    )
  }
  return list
})

/* ── Carregar ── */
async function load() {
  loading.value = true
  loadError.value = false
  try {
    const { data } = await organizationApi.get()
    org.value = data.organization
    canCreate.value = data.can_create
    personalProjects.value = data.personal_projects ?? 0
    renameValue.value = data.organization?.name ?? ''
    members.value = invitations.value = projects.value = payments.value = audit.value = null
    if (org.value) void loadTab()
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}
/** Carrega a aba atual. Com `fresh`, busca de novo mesmo já tendo dados (a lista
 *  antiga continua na tela até a nova chegar, sem piscar). */
async function loadTab(fresh = false) {
  try {
    // A aba Configurações do dono também usa a lista (para passar a organização)
    if ((tab.value === 'pessoas' || (tab.value === 'config' && org.value?.role === 'owner')) && (fresh || !members.value)) {
      members.value = (await organizationApi.members()).data.members
    }
    if (tab.value === 'convites' && (fresh || !invitations.value)) invitations.value = (await organizationApi.invitations()).data.invitations
    if (tab.value === 'projetos' && (fresh || !projects.value)) projects.value = (await organizationApi.projects()).data.projects
    if (tab.value === 'pagamentos' && (fresh || !payments.value)) {
      const { data } = await organizationApi.payments()
      payments.value = data.payments
      paymentsAvailable.value = data.available
    }
    if (tab.value === 'atividade' && (fresh || !audit.value)) {
      const { data } = await organizationApi.audit(1)
      audit.value = data.entries
      auditPage.value = 1
      auditHasMore.value = data.has_more
    }
  } catch {
    toast.error('Não foi possível carregar esta parte. Tente de novo.')
  }
}
async function refreshOrg() {
  const { data } = await organizationApi.get()
  org.value = data.organization
}
/** Outras pessoas mexem na organização (entram, saem, criam projetos): ao trocar de
 *  aba ou voltar para a janela, os números e a lista são buscados de novo. */
function refreshAll() {
  if (!org.value) return
  refreshOrg().catch(() => {})
  void loadTab(true)
}
watch(tab, refreshAll)
function onVisible() { if (document.visibilityState === 'visible') refreshAll() }
onMounted(() => document.addEventListener('visibilitychange', onVisible))
onUnmounted(() => document.removeEventListener('visibilitychange', onVisible))

/* ── Atividade e exportação ── */
async function loadMoreAudit() {
  auditLoading.value = true
  try {
    const { data } = await organizationApi.audit(auditPage.value + 1)
    const seen = new Set(audit.value?.map(e => e.id))
    audit.value = [...(audit.value ?? []), ...data.entries.filter(e => !seen.has(e.id))]
    auditPage.value++
    auditHasMore.value = data.has_more
  } catch {
    toast.error('Não foi possível carregar mais registros. Tente de novo.')
  } finally {
    auditLoading.value = false
  }
}

const exportOptions: Array<{ type: OrgExportType; label: string; hint: string }> = [
  { type: 'pessoas', label: 'Pessoas', hint: 'Nome, e-mail, papel, último acesso e tarefas abertas' },
  { type: 'projetos', label: 'Projetos', hint: 'Status, progresso, prazo, responsável e atrasos' },
  { type: 'tarefas', label: 'Tarefas', hint: 'Todas as tarefas de todos os projetos, com responsáveis e prazos' },
  { type: 'atividade', label: 'Registro de atividade', hint: 'Tudo o que aparece na aba Atividade' },
]
const exporting = ref<OrgExportType | null>(null)
async function exportData(type: OrgExportType) {
  exporting.value = type
  try {
    const res = await organizationApi.exportCsv(type)
    const header = String(res.headers['content-disposition'] ?? '')
    const name = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1] ?? /filename="?([^";]+)"?/i.exec(header)?.[1]
    const url = URL.createObjectURL(res.data)
    const a = document.createElement('a')
    a.href = url
    a.download = name ? decodeURIComponent(name) : `organizacao-${type}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    // A exportação entra no registro: a aba Atividade busca de novo na próxima vez
    if (tab.value === 'atividade') void loadTab(true)
    else audit.value = null
  } catch (e: any) {
    // Com responseType blob, a mensagem de erro do servidor também chega como Blob
    let message = 'Não foi possível gerar a planilha. Tente de novo.'
    const body = e?.response?.data
    if (body instanceof Blob) {
      try { message = JSON.parse(await body.text()).message ?? message } catch { /* mantém a padrão */ }
    }
    toast.error(e?.response?.status === 429 ? 'Muitas exportações seguidas. Espere um minuto e tente de novo.' : message)
  } finally {
    exporting.value = null
  }
}

/* ── Criar ── */
const newName = ref('')
const creating = ref(false)
async function create() {
  creating.value = true
  try {
    const { data } = await organizationApi.create(newName.value.trim())
    org.value = data.organization
    renameValue.value = data.organization.name
    await auth.fetchMe()
    toast.success('Organização criada. Agora convide as pessoas.')
    void loadTab()
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível criar a organização.')
  } finally {
    creating.value = false
  }
}

/* ── Nome ── */
const renameValue = ref('')
async function rename() {
  busy.value = true
  try {
    const { data } = await organizationApi.rename(renameValue.value.trim())
    org.value = data.organization
    await auth.fetchMe()
    toast.success('Nome atualizado.')
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível salvar o nome.')
  } finally {
    busy.value = false
  }
}

/* ── Passar a organização ── */
const newOwner = ref<number | null>(null)
const transferCandidates = computed(() => (members.value ?? []).filter(m => m.role !== 'owner'))
async function transferOwnership() {
  const to = transferCandidates.value.find(m => m.id === newOwner.value)
  if (!to || !org.value) return
  const first = firstName(to.name)
  const ok = await confirm({
    title: `Passar a organização para ${first}?`,
    message: `O plano Business da organização passa a ser o de ${first}; sem ele, a organização fica inativa até a assinatura. `
      + 'A sua assinatura não é cancelada sozinha: se não for mais pagar, cancele em Planos. '
      + `Para desfazer, só ${first} pode devolver.`,
    confirmText: 'Passar',
    variant: 'danger',
  })
  if (!ok) return
  busy.value = true
  try {
    await organizationApi.transfer(to.id)
    newOwner.value = null
    await Promise.all([load(), auth.fetchMe()])
    toast.success(`A organização agora é de ${to.name}.`)
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível passar a organização.')
  } finally {
    busy.value = false
  }
}

/* ── Convidar ── */
const inviteOpen = ref(false)
const inviteRole = ref<'member' | 'admin'>('member')
const inviteError = ref('')
const sending = ref(false)
const emailInput = ref<HTMLInputElement | null>(null)

/* Cada e-mail digitado ou colado vira uma etiqueta (como no Gmail) */
interface Chip { email: string; valid: boolean }
type ChipState = 'invalid' | 'member' | 'pending' | 'new'
const EMAIL_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]{2,}$/
const chips = ref<Chip[]>([])
const draft = ref('')
const memberEmails = computed(() => new Set((members.value ?? []).map(m => m.email.toLowerCase())))
const pendingEmails = computed(() => new Set((invitations.value ?? []).filter(i => !i.expired).map(i => i.email.toLowerCase())))
function chipState(c: Chip): ChipState {
  if (!c.valid) return 'invalid'
  if (memberEmails.value.has(c.email)) return 'member'
  if (pendingEmails.value.has(c.email)) return 'pending'
  return 'new'
}
function chipTitle(c: Chip) {
  return ({ invalid: 'Este e-mail não parece válido. Clique para corrigir.', member: 'Já faz parte da organização', pending: 'Já tem convite em aberto: o e-mail é enviado de novo', new: c.email } as const)[chipState(c)]
}
function addEmails(raw: string) {
  for (const part of raw.split(/[\s,;<>]+/)) {
    const email = part.trim().toLowerCase().replace(/^mailto:/, '')
    if (!email || chips.value.some(c => c.email === email)) continue
    if (chips.value.length >= 50) break
    chips.value.push({ email, valid: EMAIL_RE.test(email) })
  }
}
function commitDraft() {
  if (!draft.value.trim()) return
  addEmails(draft.value)
  draft.value = ''
}
// Espaço, vírgula ou ponto e vírgula fecham a etiqueta. Olha o texto, não a tecla:
// o teclado do celular (Android) costuma não dizer qual tecla foi apertada.
watch(draft, (value) => {
  if (!/[\s,;]/.test(value)) return
  const parts = value.split(/[\s,;]+/)
  const rest = /[\s,;]$/.test(value) ? '' : parts.pop() ?? ''
  addEmails(parts.join(' '))
  draft.value = rest
})
function onChipKey(e: KeyboardEvent) {
  if (draft.value.trim() && (e.key === 'Enter' || e.key === 'Tab')) {
    e.preventDefault()
    commitDraft()
  } else if (e.key === 'Backspace' && !draft.value && chips.value.length) {
    // Volta a última etiqueta para o campo, para corrigir
    e.preventDefault()
    draft.value = chips.value.pop()!.email
  }
}
function onChipPaste(e: ClipboardEvent) {
  const text = e.clipboardData?.getData('text') ?? ''
  if (!/[\s,;]/.test(text.trim())) return // um e-mail só: deixa colar normalmente
  e.preventDefault()
  addEmails(`${draft.value} ${text}`)
  draft.value = ''
}
function removeChip(i: number) {
  chips.value.splice(i, 1)
  emailInput.value?.focus()
}
function editChip(i: number) {
  commitDraft()
  draft.value = chips.value.splice(i, 1)[0].email
  void nextTick(() => emailInput.value?.focus())
}
const toInvite = computed(() => chips.value.filter(c => ['new', 'pending'].includes(chipState(c))))
const needSeats = computed(() => chips.value.filter(c => chipState(c) === 'new').length)
const chipProblem = computed(() =>
  chips.value.some(c => !c.valid) || (seatsLeft.value !== null && needSeats.value > seatsLeft.value))
const chipHint = computed(() => {
  const invalid = chips.value.filter(c => !c.valid).length
  if (invalid) return invalid === 1 ? 'Um e-mail está em vermelho: clique nele para corrigir ou tire da lista.' : `${invalid} e-mails estão em vermelho: clique para corrigir ou tire da lista.`
  if (seatsLeft.value !== null && needSeats.value > seatsLeft.value) return `Só ${seatsLeft.value === 1 ? 'resta 1 vaga' : `restam ${seatsLeft.value} vagas`}. Tire ${needSeats.value - seatsLeft.value} da lista.`
  if (!chips.value.length) return 'Aperte Enter depois de cada e-mail, ou cole uma lista inteira.'
  const members = chips.value.length - toInvite.value.length
  return `${plural(toInvite.value.length, 'pessoa recebe', 'pessoas recebem')} o convite${members ? ` · ${members} já ${members === 1 ? 'faz' : 'fazem'} parte` : ''}`
})
const canSend = computed(() => !sending.value && !chipProblem.value && (toInvite.value.length > 0 || EMAIL_RE.test(draft.value.trim().toLowerCase())))
const sendLabel = computed(() => {
  if (sending.value) return 'Enviando…'
  const n = toInvite.value.length + (draft.value.trim() ? 1 : 0)
  return n > 1 ? `Enviar ${n} convites` : 'Enviar convite'
})
function openInvite() {
  inviteError.value = ''
  inviteOpen.value = true
  // Para marcar quem já faz parte ou já foi convidado
  if (!members.value) organizationApi.members().then(r => { members.value = r.data.members }).catch(() => {})
  if (!invitations.value) organizationApi.invitations().then(r => { invitations.value = r.data.invitations }).catch(() => {})
  void nextTick(() => emailInput.value?.focus())
}
function closeInvite() {
  inviteOpen.value = false // as etiquetas ficam, caso feche sem querer
}
async function sendInvites() {
  commitDraft()
  if (!canSend.value) return
  sending.value = true
  inviteError.value = ''
  try {
    const { data } = await organizationApi.invite(toInvite.value.map(c => c.email), inviteRole.value)
    const parts = []
    if (data.sent.length) parts.push(plural(data.sent.length, 'convite enviado', 'convites enviados'))
    if (data.resent.length) parts.push(plural(data.resent.length, 'reenviado', 'reenviados'))
    if (data.skipped.length) parts.push(`${data.skipped.length} ${data.skipped.length === 1 ? 'pulado' : 'pulados'} (${data.skipped.map(s => `${s.email}: ${s.reason.toLowerCase().replace(/\.$/, '')}`).join('; ')})`)
    toast.success(parts.join(' · ') || 'Nada para enviar.')
    inviteOpen.value = false
    chips.value = []
    invitations.value = null
    await refreshOrg()
    if (tab.value === 'convites') void loadTab()
  } catch (e: any) {
    const errors = e?.response?.data?.errors
    inviteError.value = (errors && (Object.values(errors)[0] as string[])[0]) || e?.response?.data?.message || 'Não foi possível enviar os convites.'
  } finally {
    sending.value = false
  }
}
async function resend(i: OrgInvitation) {
  busy.value = true
  try {
    await organizationApi.resend(i.id)
    toast.success(`Convite reenviado para ${i.email}.`)
    invitations.value = null
    await loadTab()
    await refreshOrg()
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível reenviar.')
  } finally {
    busy.value = false
  }
}
async function cancelInvite(i: OrgInvitation) {
  if (!(await confirm({ title: 'Cancelar convite', message: `O link enviado para ${i.email} deixa de funcionar e a vaga fica livre.`, confirmText: 'Cancelar convite', cancelText: 'Voltar', variant: 'danger' }))) return
  busy.value = true
  try {
    await organizationApi.cancel(i.id)
    invitations.value = (invitations.value ?? []).filter(x => x.id !== i.id)
    await refreshOrg()
  } catch {
    toast.error('Não foi possível cancelar o convite.')
  } finally {
    busy.value = false
  }
}

/* ── Link de convite ── */
const copied = ref(false)
const linkBusy = ref(false)
const linkInput = ref<HTMLInputElement | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
function flashCopied() {
  copied.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => { copied.value = false }, 2000)
}
async function newLink() {
  if (org.value?.invite_link && !(await confirm({ title: 'Gerar outro link', message: 'O link atual deixa de funcionar. Quem já entrou continua na organização.', confirmText: 'Gerar outro' }))) return
  linkBusy.value = true
  try {
    const { data } = await organizationApi.createLink()
    if (org.value) org.value.invite_link = data.invite_link
    copied.value = false
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível criar o link.')
  } finally {
    linkBusy.value = false
  }
}
async function removeLink() {
  if (!(await confirm({ title: 'Desativar link', message: 'Ninguém mais entra pelo link. Os convites por e-mail continuam valendo.', confirmText: 'Desativar', variant: 'danger' }))) return
  linkBusy.value = true
  try {
    await organizationApi.deleteLink()
    if (org.value) org.value.invite_link = null
  } catch {
    toast.error('Não foi possível desativar o link.')
  } finally {
    linkBusy.value = false
  }
}
/** Copia o link; se ainda não existe, cria e copia no mesmo clique. */
async function copyInviteLink() {
  const existing = org.value?.invite_link
  if (existing) {
    try {
      await navigator.clipboard.writeText(existing)
      flashCopied()
    } catch {
      toast.error('Não foi possível copiar. Selecione o link e copie.')
    }
    return
  }
  linkBusy.value = true
  const created = organizationApi.createLink().then(({ data }) => {
    if (org.value) org.value.invite_link = data.invite_link
    return data.invite_link
  })
  try {
    // O Safari só copia dentro do clique: o ClipboardItem aceita o texto que ainda vai chegar
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) throw new Error('sem ClipboardItem')
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': created.then(t => new Blob([t], { type: 'text/plain' })) })])
    } catch {
      await navigator.clipboard.writeText(await created)
    }
    flashCopied()
  } catch {
    try {
      await created
      // Copiar foi bloqueado: deixa o link selecionado, pronto para copiar
      linkBusy.value = false
      await nextTick()
      linkInput.value?.focus()
      linkInput.value?.select()
      toast.error('Link criado. Ele já está selecionado: é só copiar.')
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Não foi possível criar o link.')
    }
  } finally {
    linkBusy.value = false
  }
}

/* ── Pessoas ── */
const memberMenu = ref<{ member: OrgMember; x: number; y: number } | null>(null)
const menuEl = ref<HTMLElement | null>(null)
async function openMemberMenu(m: OrgMember, e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  memberMenu.value = { member: m, x: Math.max(8, r.right - 220), y: r.bottom + 4 }
  await nextTick()
  const h = menuEl.value?.offsetHeight ?? 0
  if (r.bottom + 4 + h > innerHeight - 8) memberMenu.value = { ...memberMenu.value!, y: Math.max(8, r.top - h - 4) }
  menuEl.value?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
}
function onDocDown(e: MouseEvent) {
  if (memberMenu.value && !menuEl.value?.contains(e.target as Node)) memberMenu.value = null
}
async function setRole(m: OrgMember, role: 'admin' | 'member') {
  memberMenu.value = null
  try {
    await organizationApi.setRole(m.id, role)
    m.role = role
    toast.success(role === 'admin'
      ? `${m.name} agora administra a organização.`
      : `${m.name} agora participa como membro.`)
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível mudar o papel.')
  }
}
const removing = ref<OrgMember | null>(null)
const heir = ref<number | null>(null)
const heirs = computed(() => (members.value ?? []).filter(m => m.id !== removing.value?.id))
const heirName = computed(() => {
  const chosen = heirs.value.find(m => m.id === heir.value)
  return chosen ? chosen.name : (org.value?.owner?.name ?? 'o dono da organização')
})
function askRemove(m: OrgMember) {
  memberMenu.value = null
  heir.value = null
  removing.value = m
}
async function confirmRemove() {
  const m = removing.value
  if (!m) return
  busy.value = true
  try {
    await organizationApi.remove(m.id, heir.value)
    // Recarrega: quem herdou projetos e tarefas muda de números
    members.value = null
    projects.value = null
    removing.value = null
    void loadTab()
    toast.success(`${m.name} saiu da organização.`)
    await refreshOrg()
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível remover.')
  } finally {
    busy.value = false
  }
}
async function leave() {
  if (!(await confirm({
    title: 'Sair da organização',
    message: 'Você sai de todos os projetos da organização, e as suas tarefas abertas neles ficam sem responsável. Para voltar, precisa de um novo convite.',
    confirmText: 'Sair', variant: 'danger',
  }))) return
  try {
    await organizationApi.leave()
    await auth.fetchMe()
    toast.success('Você saiu da organização.')
    await load()
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível sair.')
  }
}

/* ── Projetos ── */
async function joinProject(p: OrgProject) {
  busy.value = true
  try {
    await organizationApi.joinProject(p.id)
    await router.push(`/projects/${p.id}`)
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível entrar no projeto.')
  } finally {
    busy.value = false
  }
}

/* ── Formatação ── */
function plural(n: number, one: string, many: string) { return `${n} ${n === 1 ? one : many}` }
function firstName(name: string) { return name.split(' ')[0] }
function roleLabel(r: OrgRole | 'admin' | 'member') { return { owner: 'Dono', admin: 'Administrador', member: 'Membro' }[r] }
function formatBytes(b: number) {
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`
  if (b < 1024 ** 3) return `${(b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',')} MB`
  return `${(b / 1024 ** 3).toFixed(1).replace('.', ',')} GB`
}
function formatMb(mb: number) { return mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0).replace('.', ',')} GB` : `${mb} MB` }
function shortDate(d: string | null) {
  if (!d) return '—'
  const date = new Date(d.length === 10 ? `${d}T00:00:00` : d)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).replace('.', '')
}
function ago(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (days <= 0) return 'hoje'
  if (days === 1) return 'ontem'
  if (days < 30) return `há ${days} dias`
  return `em ${shortDate(iso)}`
}
/** Registro de atividade: hora para hoje, "ontem 14:05", e data nos outros dias. */
function when(iso: string) {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const today = new Date()
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return `hoje, ${time}`
  if (d.toDateString() === yesterday.toDateString()) return `ontem, ${time}`
  return `${shortDate(iso)}, ${time}`
}
function fullDate(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' })
}
function until(iso: string) {
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000)
  return days <= 1 ? 'amanhã' : `em ${days} dias`
}
function money(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }
const PAID = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']
function isPaid(s: string | null) { return !!s && PAID.includes(s) }
function paymentLabel(s: string | null) {
  if (isPaid(s)) return 'Pago'
  return ({ PENDING: 'Em aberto', OVERDUE: 'Vencido', REFUNDED: 'Estornado', REFUND_REQUESTED: 'Estorno pedido' } as Record<string, string>)[s ?? ''] ?? 'Outro'
}
function paymentTone(s: string | null) { return isPaid(s) ? 'ok' : s === 'OVERDUE' ? 'bad' : '' }
function methodLabel(m: string) { return ({ CREDIT_CARD: 'cartão', PIX: 'PIX', BOLETO: 'boleto' } as Record<string, string>)[m] ?? m.toLowerCase() }

onMounted(() => {
  void load()
  document.addEventListener('mousedown', onDocDown)
})
onUnmounted(() => document.removeEventListener('mousedown', onDocDown))
</script>

<style scoped>
.og { --og-bad: #f87171; --og-ok: #34d399; --og-warn: #fbbf24; display: grid; gap: 18px; max-width: 1080px; }

/* Cabeçalho */
.og-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 20px; }
.og-head-copy { flex: 1 1 320px; min-width: 0; }
.og-eyebrow { font-size: 11.5px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--d-400)); }
.og-head h1, .og-start h1 { margin-top: 2px; font-size: 24px; line-height: 1.2; font-weight: 700; letter-spacing: -0.01em; color: rgb(var(--ink-strong)); }
.og-sum { margin-top: 4px; font-size: 13px; color: rgb(var(--d-400)); }

/* Botões */
.og-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 14px; border-radius: 9px;
  font-size: 13px; font-weight: 600; color: rgb(var(--d-100)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-600));
  transition: background-color 0.15s, border-color 0.15s, color 0.15s; white-space: nowrap;
}
.og-btn:hover:not(:disabled) { border-color: rgb(var(--d-500)); background: rgb(var(--d-700)); }
.og-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.og-btn svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
.og-btn.primary { color: #fff; background: rgb(var(--accent-600)); border-color: rgb(var(--accent-600)); }
.og-btn.primary:hover:not(:disabled) { background: rgb(var(--accent-500)); border-color: rgb(var(--accent-500)); }
.og-btn.ghost { background: transparent; }
.og-btn.danger { color: var(--og-bad); }
.og-btn.danger-solid { color: #fff; background: #dc2646; border-color: #dc2646; }
.og-btn.small { height: 28px; padding: 0 10px; font-size: 12.5px; }
.og-link { font-weight: 600; color: rgb(var(--accent-400)); text-decoration: underline; text-underline-offset: 3px; }
.og-link.danger { color: var(--og-bad); }

/* Aviso de plano inativo */
.og-banner { padding: 10px 14px; border-radius: 10px; font-size: 13px; color: rgb(var(--d-200)); background: rgb(251 191 36 / 0.1); border: 1px solid rgb(251 191 36 / 0.35); }

/* Números */
.og-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border: 1px solid rgb(var(--d-700)); border-radius: 12px; background: rgb(var(--d-800) / 0.5); }
.og-stats > div { padding: 12px 16px; min-width: 0; }
.og-stats > div + div { border-left: 1px solid rgb(var(--d-700)); }
.og-stats dt { font-size: 12px; color: rgb(var(--d-400)); }
.og-stats dd { margin-top: 2px; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; color: rgb(var(--ink-strong)); }
.og-stats dd span { font-size: 13px; font-weight: 500; color: rgb(var(--d-400)); }
.og-stats small { display: block; font-size: 11.5px; color: rgb(var(--d-400)); }

/* Abas */
.og-tabs { display: flex; gap: 2px; border-bottom: 1px solid rgb(var(--d-700)); overflow-x: auto; scrollbar-width: none; }
.og-tabs button { display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 12px; font-size: 13.5px; font-weight: 600; color: rgb(var(--d-400)); border-bottom: 2px solid transparent; margin-bottom: -1px; white-space: nowrap; }
.og-tabs button:hover { color: rgb(var(--d-200)); }
.og-tabs button[aria-selected="true"] { color: rgb(var(--ink-strong)); border-bottom-color: rgb(var(--accent-500)); }
.og-n { min-width: 20px; padding: 0 6px; border-radius: 99px; text-align: center; font-size: 11.5px; font-weight: 700; color: rgb(var(--d-300)); background: rgb(var(--d-800)); }

/* Cartões e listas */
.og-card { border: 1px solid rgb(var(--d-700)); border-radius: 12px; background: rgb(var(--d-800) / 0.5); overflow: hidden; }
.og-pad { padding: 16px; }
.og-stack { display: grid; gap: 14px; }
.og-section-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px 16px; }
.og-section-head h2 { font-size: 14.5px; font-weight: 700; color: rgb(var(--ink-strong)); }
.og-section-head p { margin-top: 2px; font-size: 13px; color: rgb(var(--d-400)); max-width: 620px; }
.og-list { display: grid; }
.og-row { display: grid; align-items: center; gap: 12px; min-height: 56px; padding: 8px 16px; border-top: 1px solid rgb(var(--d-700) / 0.7); }
.og-list > .og-row:first-child { border-top: 0; }
.og-card > .og-section-head + .og-list > .og-row:first-child { border-top: 1px solid rgb(var(--d-700) / 0.7); }
.og-person { grid-template-columns: 32px minmax(0, 1fr) 110px 90px 120px 150px 32px; }
.og-invite { grid-template-columns: minmax(0, 1fr) 130px auto; }
.og-project { grid-template-columns: minmax(0, 1fr) 90px 190px 140px 80px; }
.og-payment { grid-template-columns: minmax(0, 1fr) 110px 120px; }
.og-audit { grid-template-columns: 32px minmax(0, 1fr) 130px; min-height: 52px; }
.og-audit-text { min-width: 0; font-size: 13.5px; line-height: 1.45; color: rgb(var(--d-200)); overflow-wrap: anywhere; }
.og-audit-text b { font-weight: 600; color: rgb(var(--ink-strong)); }
.og-audit .og-meta { justify-self: end; font-variant-numeric: tabular-nums; }
.og-more { display: flex; justify-content: center; padding: 12px 16px 16px; border-top: 1px solid rgb(var(--d-700) / 0.7); }
.og-export { display: grid; gap: 12px; max-width: 760px; margin-top: 22px; padding-top: 20px; border-top: 1px solid rgb(var(--d-700) / 0.7); }
.og-export-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.og-export-item {
  display: grid; gap: 2px; padding: 12px 14px; border-radius: 10px; text-align: left;
  border: 1px solid rgb(var(--d-700)); background: rgb(var(--d-800) / 0.6);
  transition: border-color 0.15s, background-color 0.15s;
}
.og-export-item:hover:not(:disabled) { border-color: rgb(var(--accent-500) / 0.5); background: rgb(var(--d-700) / 0.6); }
.og-export-item:focus-visible { outline: 2px solid rgb(var(--accent-500)); outline-offset: 2px; }
.og-export-item:disabled { opacity: 0.6; cursor: progress; }
.og-export-item .og-sub { white-space: normal; }
.og-avatar { width: 32px; height: 32px; }
.og-main { min-width: 0; }
.og-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13.5px; font-weight: 600; color: rgb(var(--ink-strong)); }
.og-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: rgb(var(--d-400)); }
.og-you { margin-left: 6px; font-size: 11px; font-weight: 600; color: rgb(var(--d-400)); }
.og-meta { font-size: 12.5px; color: rgb(var(--d-300)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.og-meta.bad { color: var(--og-bad); }
.og-late { font-weight: 600; color: var(--og-bad); }
.og-actions { display: inline-flex; justify-content: flex-end; gap: 6px; }
.og-pill { justify-self: start; padding: 2px 9px; border-radius: 99px; font-size: 11.5px; font-weight: 600; color: rgb(var(--d-200)); background: rgb(var(--d-700) / 0.7); }
.og-pill.owner { color: rgb(var(--accent-300)); background: rgb(var(--accent-500) / 0.15); }
.og-pill.admin { color: rgb(var(--d-100)); background: rgb(var(--d-600) / 0.8); }
.og-pill.ok { color: var(--og-ok); background: rgb(52 211 153 / 0.12); }
.og-pill.bad { color: var(--og-bad); background: rgb(248 113 113 / 0.12); }
.og-icon { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 8px; color: rgb(var(--d-300)); }
.og-icon:hover { background: rgb(var(--d-700)); color: rgb(var(--ink-strong)); }
.og-icon svg { width: 16px; height: 16px; fill: currentColor; }
.og-progress { position: relative; display: flex; align-items: center; gap: 8px; }
.og-progress::before { content: ''; flex: 1; height: 5px; border-radius: 99px; background: rgb(var(--d-700)); }
.og-progress i { position: absolute; left: 0; top: 50%; height: 5px; margin-top: -2.5px; max-width: calc(100% - 44px); border-radius: 99px; background: rgb(var(--accent-500)); }
.og-progress b { width: 36px; text-align: right; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; color: rgb(var(--d-300)); }
.og-empty { padding: 18px 16px; font-size: 13.5px; color: rgb(var(--d-400)); }
.og-note { font-size: 13px; color: rgb(var(--d-300)); border-bottom: 1px solid rgb(var(--d-700) / 0.7); }
.og-foot { padding: 12px 16px; border-top: 1px solid rgb(var(--d-700) / 0.7); }
.og-linkbox { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.og-linkbox .og-input { flex: 1 1 320px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }

/* Campos */
.og-label { display: block; margin-bottom: 6px; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-300)); }
.og-input { width: 100%; height: 36px; padding: 0 12px; border-radius: 9px; font-size: 13.5px; color: rgb(var(--d-100)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-600)); }
.og-input:focus { outline: none; border-color: rgb(var(--accent-500)); box-shadow: 0 0 0 3px rgb(var(--accent-500) / 0.2); }
.og-area { height: auto; padding: 10px 12px; resize: vertical; line-height: 1.5; }
.og-hint { margin-top: 6px; font-size: 12.5px; color: rgb(var(--d-400)); }
.og-err { margin-top: 10px; font-size: 12.5px; color: var(--og-bad); }
.og-create { display: grid; gap: 0; max-width: 560px; }
.og-create-row { display: flex; gap: 8px; }
.og-create-row .og-input { flex: 1; min-width: 0; }
.og-transfer { gap: 10px; max-width: 640px; margin-top: 22px; padding-top: 20px; border-top: 1px solid rgb(var(--d-700) / 0.7); }

/* Começo (sem organização) */
.og-start { display: grid; justify-items: start; gap: 10px; max-width: 640px; padding: 28px; border: 1px solid rgb(var(--d-700)); border-radius: 14px; background: rgb(var(--d-800) / 0.5); }
.og-start-mark { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 12px; color: rgb(var(--accent-300)); background: rgb(var(--accent-500) / 0.12); }
.og-start-mark svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.og-lead { font-size: 14px; line-height: 1.55; color: rgb(var(--d-300)); }
.og-start .og-create { width: 100%; margin-top: 6px; }

/* Menu e diálogos */
.og-menu { position: fixed; z-index: 60; width: 220px; padding: 6px; border-radius: 12px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-600)); box-shadow: 0 16px 40px rgb(0 0 0 / 0.32); }
.og-menu button { display: flex; width: 100%; height: 32px; align-items: center; padding: 0 10px; border-radius: 7px; font-size: 13px; color: rgb(var(--d-200)); text-align: left; }
.og-menu button:hover, .og-menu button:focus-visible { outline: none; background: rgb(var(--d-700)); color: rgb(var(--ink-strong)); }
.og-menu button.danger { color: var(--og-bad); }
.og-menu hr { margin: 4px 2px; border: 0; border-top: 1px solid rgb(var(--d-700)); }
/* Abaixo do diálogo de confirmação global (z 60), que pode abrir por cima */
.og-overlay { --og-bad: #f87171; --og-ok: #34d399; }
.og-overlay { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 0.55); }

/* Convidar: e-mails em etiquetas + link para copiar */
.og-stroke { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.og-dialog.og-inv { display: flex; flex-direction: column; width: min(560px, 100%); max-height: calc(100dvh - 32px); padding: 0; overflow: hidden; }
.og-inv-head { display: flex; align-items: flex-start; gap: 12px; padding: 20px 20px 0; }
.og-inv-head h2 { font-size: 17px; line-height: 1.3; }
.og-inv-head p { margin-top: 3px; font-size: 13px; color: rgb(var(--d-400)); }
.og-inv-head .og-icon { margin: -4px -6px 0 0; flex-shrink: 0; }
.og-inv-head .og-icon svg { width: 18px; height: 18px; fill: none; }
.og-inv-body { padding: 4px 20px 20px; overflow-y: auto; }
.og-inv-body > .og-label:first-child { margin-top: 18px; }

.og-chips {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 46px; max-height: 156px; overflow-y: auto;
  padding: 7px 8px; border-radius: 11px; cursor: text; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-600));
  transition: border-color 0.15s, box-shadow 0.15s;
}
.og-chips:focus-within { border-color: rgb(var(--accent-500)); box-shadow: 0 0 0 3px rgb(var(--accent-500) / 0.2); }
.og-chips input { flex: 1 0 180px; min-width: 0; height: 30px; padding: 0 6px; border: 0; outline: none; background: transparent; font-size: 14px; color: rgb(var(--d-100)); }
.og-chips input::placeholder { color: rgb(var(--d-500)); }
.og-chip {
  display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 30px; padding: 0 3px 0 3px; border-radius: 99px;
  font-size: 13px; color: rgb(var(--d-100)); background: rgb(var(--d-700) / 0.75); border: 1px solid rgb(var(--d-600)); cursor: pointer;
}
.og-chip-av { display: grid; place-items: center; flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; font-size: 11px; font-weight: 700; color: #fff; background: rgb(var(--accent-600)); }
.og-chip-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.og-chip small { font-size: 11px; color: rgb(var(--d-400)); white-space: nowrap; }
.og-chip button { display: grid; place-items: center; flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; color: rgb(var(--d-400)); }
.og-chip button:hover { color: rgb(var(--ink-strong)); background: rgb(var(--d-600)); }
.og-chip button svg { width: 13px; height: 13px; }
.og-chip.invalid { color: var(--og-bad); background: rgb(248 113 113 / 0.1); border-color: rgb(248 113 113 / 0.55); }
.og-chip.invalid .og-chip-av { background: #dc2646; }
.og-chip.member { opacity: 0.6; }
.og-chip.member .og-chip-av, .og-chip.pending .og-chip-av { background: rgb(var(--d-500)); }
.og-err-text { color: var(--og-bad); }

.og-roles { min-width: 0; margin: 18px 0 0; padding: 0; border: 0; }
.og-dialog .og-roles .og-label { margin-top: 0; padding: 0; }
.og-roles-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.og-roles label {
  display: flex; align-items: flex-start; gap: 10px; padding: 11px 12px; border-radius: 11px; cursor: pointer;
  border: 1px solid rgb(var(--d-600)); transition: border-color 0.15s, background-color 0.15s;
}
.og-roles label:hover { border-color: rgb(var(--d-500)); }
.og-roles label:has(input:checked) { border-color: rgb(var(--accent-500)); background: rgb(var(--accent-500) / 0.08); }
.og-roles label:has(input:focus-visible) { box-shadow: 0 0 0 3px rgb(var(--accent-500) / 0.25); }
.og-roles input {
  appearance: none; flex-shrink: 0; width: 16px; height: 16px; margin-top: 2px; border-radius: 50%;
  border: 1.5px solid rgb(var(--d-500)); background: rgb(var(--d-900)); transition: border-color 0.15s, box-shadow 0.15s;
}
.og-roles input:checked { border-color: rgb(var(--accent-500)); box-shadow: inset 0 0 0 3.5px rgb(var(--d-900)); background: rgb(var(--accent-500)); }
.og-roles input:focus { outline: none; }
.og-roles b { display: block; font-size: 13.5px; font-weight: 600; color: rgb(var(--ink-strong)); }
.og-roles small { display: block; margin-top: 1px; font-size: 12px; line-height: 1.4; color: rgb(var(--d-400)); }

.og-inv-link { padding: 16px 20px 18px; border-top: 1px solid rgb(var(--d-700)); background: rgb(var(--d-900) / 0.55); }
.og-inv-link-head { display: flex; align-items: flex-start; gap: 10px; }
.og-inv-link-ic { display: grid; place-items: center; flex-shrink: 0; width: 32px; height: 32px; border-radius: 9px; color: rgb(var(--accent-300)); background: rgb(var(--accent-500) / 0.13); }
.og-inv-link-ic svg { width: 16px; height: 16px; }
.og-inv-link h3 { font-size: 13.5px; font-weight: 700; color: rgb(var(--ink-strong)); }
.og-inv-link p { margin-top: 1px; font-size: 12.5px; color: rgb(var(--d-400)); }
.og-inv-link-row { display: flex; gap: 8px; margin-top: 12px; }
.og-inv-link-row .og-input { flex: 1; min-width: 0; }
.og-inv-link-row .og-btn { flex-shrink: 0; height: 36px; }
.og-inv-link-row .og-btn svg { width: 15px; height: 15px; fill: none; }
.og-inv-link-empty { display: flex; flex: 1; align-items: center; height: 36px; padding: 0 12px; border-radius: 9px; font-size: 13px; color: rgb(var(--d-400)); border: 1px dashed rgb(var(--d-600)); }
.og-inv-link-more { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 12.5px; color: rgb(var(--d-500)); }
.og-inv-link-more button { color: rgb(var(--d-400)); text-underline-offset: 3px; }
.og-inv-link-more button:hover:not(:disabled) { color: rgb(var(--d-200)); text-decoration: underline; }
.og-inv-link-more button.danger:hover:not(:disabled) { color: var(--og-bad); }
.og-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
.og-btn.ok, .og-btn.ok:hover { color: var(--og-ok); border-color: rgb(52 211 153 / 0.5); }

.og-pop-enter-active, .og-pop-leave-active { transition: opacity 0.16s ease; }
.og-pop-enter-active .og-dialog, .og-pop-leave-active .og-dialog { transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1); }
.og-pop-enter-from, .og-pop-leave-to { opacity: 0; }
.og-pop-enter-from .og-dialog, .og-pop-leave-to .og-dialog { transform: translateY(8px) scale(0.98); }
@media (max-width: 560px) {
  .og-overlay:has(.og-inv) { align-items: end; padding: 8px; }
  .og-roles-grid { grid-template-columns: 1fr; }
  .og-inv-link-row { flex-wrap: wrap; }
  .og-inv-link-row .og-btn { width: 100%; }
  .og-inv .og-dialog-actions .og-btn { flex: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .og-pop-enter-active, .og-pop-leave-active, .og-pop-enter-active .og-dialog, .og-pop-leave-active .og-dialog { transition: none; }
}
.og-dialog { width: min(480px, 100%); padding: 20px; border-radius: 14px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-600)); box-shadow: 0 24px 60px rgb(0 0 0 / 0.4); }
.og-dialog h2 { font-size: 16px; font-weight: 700; color: rgb(var(--ink-strong)); }
.og-dialog .og-label { margin-top: 14px; }
.og-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }

/* Carregando / erro */
.og-skel { display: grid; gap: 8px; padding: 8px; }
.og-skel span { height: 48px; border-radius: 10px; background: rgb(var(--d-800)); animation: og-pulse 1.4s ease-in-out infinite; }
@keyframes og-pulse { 50% { opacity: 0.5; } }
.og-error { font-size: 13.5px; color: rgb(var(--d-300)); }

/* Larguras menores */
@media (max-width: 1100px) {
  .og-person { grid-template-columns: 32px minmax(0, 1fr) 110px 120px 32px; }
  .og-c-proj, .og-wide { display: none; }
  .og-project { grid-template-columns: minmax(0, 1fr) 90px 190px 80px; }
}
@media (max-width: 760px) {
  .og-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .og-stats > div:nth-child(3) { border-left: 0; }
  .og-stats > div:nth-child(n + 3) { border-top: 1px solid rgb(var(--d-700)); }
  .og-person { grid-template-columns: 32px minmax(0, 1fr) auto 32px; }
  .og-person .og-meta { display: none; }
  .og-invite, .og-payment { grid-template-columns: minmax(0, 1fr) auto; }
  .og-invite .og-meta { display: none; }
  .og-project { grid-template-columns: minmax(0, 1fr) auto; }
  .og-project .og-meta { display: none; }
  .og-audit { grid-template-columns: 32px minmax(0, 1fr); }
  .og-audit .og-meta { grid-column: 2; justify-self: start; margin-top: -8px; font-size: 12px; }
  .og-export-grid { grid-template-columns: 1fr; }
  .og-create-row { flex-direction: column; }
  .og-head .og-btn { width: 100%; }
}
@media (prefers-reduced-motion: reduce) { .og-skel span { animation: none; } }
</style>

<style>
html[data-theme="light"] .og { --og-bad: #c81e44; --og-ok: #12803a; --og-warn: #a15c00; }
/* A caixa inteira já mostra o foco: sem segundo anel no campo e nos botões de papel */
html[data-ui="business"] .og-chips input:focus-visible,
html[data-ui="business"] .og-roles input:focus-visible { outline: none; }
/* O modal vai para o body (Teleport): as cores do tema claro valem lá também */
html[data-theme="light"] .og-overlay { --og-bad: #c81e44; --og-ok: #12803a; }
</style>
