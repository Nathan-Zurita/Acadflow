<template>
  <LegalDocument title="Política de Privacidade" updated-at="16 de novembro de 2026">
    <p>
      Esta Política explica, em linguagem simples, quais dados pessoais o <strong>AcadFlow</strong> coleta,
      para que usa, com quem compartilha e por quanto tempo guarda, de acordo com a
      <strong>Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018)</strong>.
    </p>

    <h2>1. Quem cuida dos seus dados</h2>
    <p>
      O controlador dos dados é
      <template v-if="legal.provider_name"><strong>{{ legal.provider_name }}</strong><template v-if="legal.provider_document"> ({{ legal.provider_document }})</template><template v-if="legal.provider_address">, {{ legal.provider_address }}</template></template>
      <template v-else>o responsável pelo AcadFlow</template>.
      Para qualquer assunto de privacidade, escreva para
      <a :href="`mailto:${legal.privacy_email}`">{{ legal.privacy_email }}</a>.
    </p>

    <h2>2. Dados que coletamos</h2>
    <ul>
      <li><strong>Cadastro:</strong> nome, e-mail, senha (guardada criptografada), foto de perfil e mascote (opcionais);</li>
      <li><strong>Login com o Google:</strong> se você escolher, recebemos nome, e-mail e foto da sua conta Google;</li>
      <li><strong>Conteúdo:</strong> projetos, tarefas, comentários, arquivos, notas, itens do mural e demais conteúdos que você cria;</li>
      <li><strong>Assinatura:</strong> plano, ciclo, datas de pagamento e o CPF ou CNPJ informado na contratação. Os dados do cartão ficam só com o Asaas, nunca passam por nós;</li>
      <li><strong>Registros de acesso:</strong> data, hora e endereço IP de quando você entra e usa o app, e o tipo de navegador;</li>
      <li><strong>Estatísticas:</strong> contamos de forma anônima quais telas são abertas, o tipo de navegador e o site de origem com o GoatCounter, sem cookies. Se você consentir, o Google Analytics também registra telas, ações concluídas e dados técnicos do dispositivo, sem receber nomes, e-mails, conteúdo de projetos ou outros dados pessoais enviados pelo AcadFlow.</li>
    </ul>

    <h2>3. Para que usamos e com qual base legal</h2>
    <ul>
      <li><strong>Fazer o serviço funcionar</strong> (conta, projetos, colaboração ao vivo, IA, arquivos): execução do contrato com você;</li>
      <li><strong>Cobrar os planos pagos</strong>: execução do contrato e cumprimento de obrigações fiscais;</li>
      <li><strong>Guardar os registros de acesso</strong>: cumprimento de obrigação legal (Marco Civil da Internet, art. 15);</li>
      <li><strong>Proteger sua conta e evitar fraudes</strong>: legítimo interesse;</li>
      <li><strong>Enviar avisos</strong> (confirmação de e-mail, segurança, cobrança, lembretes de prazo): execução do contrato;</li>
      <li><strong>Estatísticas sem cookies pelo GoatCounter</strong> para melhorar o produto: legítimo interesse;</li>
      <li><strong>Google Analytics</strong> para entender navegação, uso de funcionalidades e conversões: seu consentimento, que pode ser recusado sem prejudicar o serviço.</li>
    </ul>
    <p>Não vendemos seus dados e não usamos seu conteúdo para publicidade.</p>

    <h2>4. Com quem compartilhamos</h2>
    <p>Usamos fornecedores que guardam ou processam dados em nosso nome, só para fazer o AcadFlow funcionar:</p>
    <ul>
      <li><strong>Render</strong> (hospedagem do site, Estados Unidos);</li>
      <li><strong>Aiven</strong> (banco de dados);</li>
      <li><strong>Supabase</strong> (armazenamento dos arquivos enviados);</li>
      <li><strong>Pusher</strong> (atualizações ao vivo, como cursores e mural);</li>
      <li><strong>Resend</strong> (envio de e-mails);</li>
      <li><strong>Anthropic</strong> (inteligência artificial, Estados Unidos): recebe apenas o enunciado ou o PDF que você envia ao pedir um plano com IA. Pelos termos desse fornecedor, os dados enviados pela API não são usados para treinar modelos;</li>
      <li><strong>Google</strong> (login, se você escolher entrar com o Google, e Google Analytics, somente com seu consentimento);</li>
      <li><strong>Asaas</strong> (pagamentos, Brasil);</li>
      <li><strong>GoatCounter</strong> (estatísticas anônimas, sem cookies).</li>
    </ul>
    <p>Também podemos compartilhar dados quando a lei ou uma ordem judicial exigir.</p>

    <h2>5. Dados fora do Brasil</h2>
    <p>
      Vários desses fornecedores guardam ou processam dados em servidores fora do Brasil, principalmente nos
      Estados Unidos. Essa transferência acontece nas hipóteses permitidas pelo art. 33 da LGPD, para cumprir
      o contrato com você, com fornecedores que adotam medidas de segurança e confidencialidade.
    </p>

    <h2>6. Cookies e armazenamento no navegador</h2>
    <p>
      Cookies essenciais mantêm você conectado e protegem o login. Preferências como tema claro ou escuro e a
      visualização escolhida ficam guardadas no seu navegador. O GoatCounter não usa cookies. O Google Analytics
      só é carregado após você escolher “Aceitar”; “Somente essenciais” mantém esse rastreamento desligado.
    </p>
    <p>
      <button type="button" class="btn-secondary" @click="disableAnalytics">
        Desativar Google Analytics neste navegador
      </button>
    </p>

    <h2>7. Por quanto tempo guardamos</h2>
    <ul>
      <li><strong>Conta e conteúdo:</strong> enquanto a conta existir. Ao excluir a conta, tudo é apagado em definitivo depois de 30 dias (prazo para você desfazer, se mudar de ideia);</li>
      <li><strong>Registros de acesso:</strong> 6 meses, como exige o Marco Civil da Internet, e depois são apagados automaticamente, mesmo que a conta já tenha sido excluída;</li>
      <li><strong>Pagamentos:</strong> os comprovantes ficam com o Asaas pelo prazo exigido pela legislação fiscal.</li>
    </ul>

    <h2>8. Crianças e adolescentes</h2>
    <p>
      O AcadFlow é para quem tem 13 anos ou mais; abaixo de 18, com autorização dos pais ou responsáveis, que
      também são quem pode contratar um plano pago. Não coletamos de propósito dados de menores de 13 anos; se
      soubermos de uma conta assim, ela será apagada.
    </p>

    <h2>9. Seus direitos</h2>
    <p>Pela LGPD, você pode a qualquer momento:</p>
    <ul>
      <li>Saber se tratamos seus dados e acessá-los;</li>
      <li>Corrigir dados incompletos ou desatualizados;</li>
      <li><strong>Exportar</strong> seus dados (Configurações → Segurança → Exportar meus dados);</li>
      <li><strong>Excluir</strong> sua conta e seus dados (Configurações → Segurança → Excluir conta);</li>
      <li>Saber com quem compartilhamos seus dados, revogar consentimentos e se opor a um tratamento.</li>
    </ul>
    <p>
      Para o que não estiver nas configurações, escreva para
      <a :href="`mailto:${legal.privacy_email}`">{{ legal.privacy_email }}</a>. Respondemos em até 15 dias.
      Você também pode reclamar na Autoridade Nacional de Proteção de Dados (ANPD).
    </p>

    <h2>10. Segurança</h2>
    <p>
      Usamos conexão segura (HTTPS), senhas criptografadas e controle de quem acessa cada projeto. Nenhum sistema é 100% inviolável: se acontecer um incidente que possa causar risco a você,
      avisaremos você e a ANPD, como manda a lei.
    </p>

    <h2>11. Mudanças nesta Política</h2>
    <p>
      Se esta Política mudar de forma relevante, avisaremos no próprio app e pediremos que você aceite a nova
      versão antes de continuar.
    </p>
  </LegalDocument>
</template>

<script setup lang="ts">
import LegalDocument from '@/components/legal/LegalDocument.vue'
import { useLegalInfo } from '@/composables/useLegalInfo'
import { ANALYTICS_CONSENT_EVENT, ANALYTICS_CONSENT_KEY } from '@/analytics'

const legal = useLegalInfo()

function disableAnalytics() {
  try {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, JSON.stringify({ choice: 'essential', at: new Date().toISOString() }))
  } catch { /* sem armazenamento: o consentimento já não persiste */ }
  window.dispatchEvent(new CustomEvent(ANALYTICS_CONSENT_EVENT, { detail: { choice: 'essential' } }))
}
</script>
