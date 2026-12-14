<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Cliente fino para a API do ASAAS.
 *
 * Responsável apenas por falar HTTP com o ASAAS (criar cliente, criar/cancelar
 * assinatura e ler cobranças). Nenhuma regra de negócio mora aqui — isso fica
 * no SubscriptionController.
 *
 * Docs: https://docs.asaas.com/reference
 */
class AsaasService
{
    private function http(): PendingRequest
    {
        $key = config('services.asaas.key');

        if (empty($key)) {
            throw new RuntimeException('ASAAS_API_KEY não configurada no .env.');
        }

        return Http::baseUrl(rtrim(config('services.asaas.base_url'), '/'))
            ->withHeaders([
                'access_token' => $key,
                'Content-Type' => 'application/json',
            ])
            ->acceptJson()
            ->timeout(20);
    }

    /**
     * Garante que o usuário tenha um "customer" no ASAAS, criando se necessário.
     * Retorna o ID do customer (ex: "cus_000005219613").
     */
    public function ensureCustomer(User $user, string $cpfCnpj): string
    {
        if ($user->asaas_customer_id) {
            return $user->asaas_customer_id;
        }

        $response = $this->http()->post('/customers', [
            'name'         => $user->name,
            'email'        => $user->email,
            'cpfCnpj'      => preg_replace('/\D/', '', $cpfCnpj),
            'externalReference' => (string) $user->id,
        ]);

        if ($response->failed()) {
            throw new RuntimeException('Falha ao criar cliente no ASAAS: ' . $response->body());
        }

        $customerId = $response->json('id');

        $user->update([
            'asaas_customer_id' => $customerId,
            'cpf_cnpj'          => preg_replace('/\D/', '', $cpfCnpj),
        ]);

        return $customerId;
    }

    /**
     * Cria uma assinatura recorrente mensal.
     *
     * billingType = UNDEFINED deixa o cliente escolher Pix, cartão OU boleto
     * na própria página de pagamento do ASAAS.
     *
     * @param  string  $cycle  Ciclo do ASAAS: 'MONTHLY' ou 'YEARLY'.
     * @return array{id:string, ...} dados da assinatura
     */
    public function createSubscription(string $customerId, float $value, string $description, string $cycle = 'MONTHLY'): array
    {
        $payload = [
            'customer'    => $customerId,
            'billingType' => 'UNDEFINED', // cliente escolhe Pix/cartão/boleto
            'value'       => $value,
            'nextDueDate' => now()->format('Y-m-d'),
            'cycle'       => $cycle,
            'description' => $description,
        ];

        // Redirect automático pós-pagamento: ao concluir, o ASAAS manda o cliente
        // de volta para o AcadFlow (tela de planos com aviso de sucesso).
        // O ASAAS só aceita 'callback' se a conta tiver um site cadastrado
        // (Minha Conta > Informações); sem isso a criação falha com HTTP 400.
        // Por isso fica desligado por padrão — ative ASAAS_ENABLE_CALLBACK=true
        // depois de cadastrar o domínio na conta.
        if (config('services.asaas.enable_callback')) {
            $payload['callback'] = [
                'successUrl'   => rtrim(config('app.url'), '/') . '/settings/plans?pagamento=sucesso',
                'autoRedirect' => true,
            ];
        }

        $response = $this->http()->post('/subscriptions', $payload);

        if ($response->failed()) {
            throw new RuntimeException('Falha ao criar assinatura no ASAAS: ' . $response->body());
        }

        return $response->json();
    }

    /**
     * Retorna a URL da fatura (página de pagamento) da primeira cobrança
     * gerada pela assinatura — é pra lá que mandamos o usuário pagar.
     */
    public function firstInvoiceUrl(string $subscriptionId): ?string
    {
        $response = $this->http()->get("/subscriptions/{$subscriptionId}/payments");

        if ($response->failed()) {
            return null;
        }

        $payments = $response->json('data', []);

        return $payments[0]['invoiceUrl'] ?? null;
    }

    /**
     * Checkout recorrente no cartão: a pessoa digita o cartão na página do
     * Asaas (os dados nunca passam pelo AcadFlow) e a assinatura nasce lá,
     * cobrando sozinha a cada ciclo. Só a criação: o pagamento é confirmado
     * pelo webhook, nunca pela volta do navegador.
     *
     * Docs: https://docs.asaas.com/docs/checkout-com-assinatura-recorrente
     *
     * @param  string  $cycle  'MONTHLY' ou 'YEARLY'
     * @param  string  $firstDueDate  Data da primeira cobrança (Y-m-d)
     * @return array{id: string, link: string}
     */
    public function createCardCheckout(
        ?string $customerId,
        float $value,
        string $itemName,
        string $description,
        string $cycle,
        string $firstDueDate,
        string $externalReference,
    ): array {
        // O Asaas recusa URLs de volta sem https (ex.: localhost). Em teste local,
        // ASAAS_CALLBACK_URL aponta para um endereço https; em produção é o APP_URL.
        $site = (string) (config('services.asaas.callback_url') ?: config('app.url'));
        $back = rtrim($site, '/') . '/settings/plans?cartao=';

        $payload = [
            'billingTypes'      => ['CREDIT_CARD'],
            'chargeTypes'       => ['RECURRENT'],
            'minutesToExpire'   => 60,
            'externalReference' => $externalReference,
            'callback'          => [
                'successUrl' => $back . 'ok',
                'cancelUrl'  => $back . 'cancelado',
                'expiredUrl' => $back . 'expirado',
            ],
            'items' => [array_filter([
                'name'        => mb_substr($itemName, 0, 30),
                'description' => mb_substr($description, 0, 150),
                'quantity'    => 1,
                'value'       => $value,
                'imageBase64' => $this->checkoutImage(),
            ], fn ($v) => $v !== null)],
            // Sem endDate: renova até alguém cancelar
            'subscription' => [
                'cycle'       => $cycle,
                'nextDueDate' => $firstDueDate,
            ],
        ];

        // Cliente já cadastrado só serve se tiver telefone e endereço (o que
        // nasce de um checkout tem). Sem isso o Asaas recusa e o checkout vai
        // sem cliente: a pessoa preenche tudo na página e o webhook liga a
        // assinatura pela sessão do checkout.
        $response = null;
        if ($customerId) {
            $response = $this->http()->post('/checkouts', $payload + ['customer' => $customerId]);
        }
        if (! $response || ($response->status() === 400 && str_contains($response->body(), 'customer informado'))) {
            $response = $this->http()->post('/checkouts', $payload);
        }

        if ($response->failed() || ! $response->json('id') || ! $response->json('link')) {
            throw new RuntimeException('Falha ao criar checkout no ASAAS: ' . $response->body());
        }

        return ['id' => (string) $response->json('id'), 'link' => (string) $response->json('link')];
    }

    /** Encerra um checkout que ficou aberto (a pessoa começou outro). */
    public function cancelCheckout(string $checkoutId): bool
    {
        return $this->http()->post("/checkouts/{$checkoutId}/cancel")->successful();
    }

    /**
     * Dados de uma assinatura (inclui checkoutSession quando nasceu de um
     * checkout). Null se não existe; exceção se o Asaas não respondeu.
     */
    public function getSubscription(string $subscriptionId): ?array
    {
        $response = $this->http()->get("/subscriptions/{$subscriptionId}");

        if ($response->status() === 404) {
            return null;
        }
        if ($response->failed()) {
            throw new RuntimeException('Falha ao consultar assinatura no ASAAS: ' . $response->status());
        }

        return $response->json();
    }

    /** Ícone do AcadFlow para o item do checkout (o Asaas pede a imagem em base64). */
    private function checkoutImage(): ?string
    {
        $path = public_path('pwa/icon-192.png');

        return is_file($path) ? base64_encode((string) file_get_contents($path)) : null;
    }

    /** Cancela uma assinatura no ASAAS. */
    public function cancelSubscription(string $subscriptionId): bool
    {
        $response = $this->http()->delete("/subscriptions/{$subscriptionId}");

        return $response->successful();
    }

    /** Estorna o valor total de uma cobrança paga (direito de arrependimento). */
    public function refundPayment(string $paymentId, string $description = ''): bool
    {
        $response = $this->http()->post("/payments/{$paymentId}/refund", array_filter(['description' => $description]));

        return $response->successful();
    }

    /**
     * Cobranças de uma assinatura, da mais recente para a mais antiga
     * (valor, situação, vencimento, link da fatura e do comprovante).
     *
     * @return array<int, array<string, mixed>>
     */
    public function subscriptionPayments(string $subscriptionId, int $limit = 24): array
    {
        $response = $this->http()->get("/subscriptions/{$subscriptionId}/payments", ['limit' => $limit]);

        if ($response->failed()) {
            throw new RuntimeException('Falha ao listar cobranças no ASAAS: ' . $response->status());
        }

        return collect($response->json('data', []))
            ->sortByDesc(fn ($p) => $p['dueDate'] ?? '')
            ->values()
            ->all();
    }

    /** Busca os dados de uma cobrança específica. */
    public function getPayment(string $paymentId): ?array
    {
        $response = $this->http()->get("/payments/{$paymentId}");

        return $response->successful() ? $response->json() : null;
    }
}
