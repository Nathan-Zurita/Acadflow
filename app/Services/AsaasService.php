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

    /** Busca os dados de uma cobrança específica. */
    public function getPayment(string $paymentId): ?array
    {
        $response = $this->http()->get("/payments/{$paymentId}");

        return $response->successful() ? $response->json() : null;
    }
}
