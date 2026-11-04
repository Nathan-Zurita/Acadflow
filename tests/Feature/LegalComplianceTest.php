<?php

use App\Models\AccessLog;
use App\Models\User;
use Illuminate\Support\Facades\Http;

it('guarda a data e a versão do aceite no cadastro, e pede de novo a quem não aceitou a versão atual', function () {
    $this->postJson('/api/auth/register', [
        'name' => 'Ana', 'email' => 'ana@example.com', 'password' => 'Str0ng#Pass1', 'password_confirmation' => 'Str0ng#Pass1', 'terms' => true,
    ])->assertCreated()->assertJsonPath('user.terms_outdated', false);

    $ana = User::where('email', 'ana@example.com')->first();
    expect($ana->terms_accepted_at)->not->toBeNull()->and($ana->terms_version)->toBe(config('legal.terms_version'));

    // Conta antiga (ou criada pelo Google): ainda não aceitou esta versão
    $old = User::factory()->create();
    $this->actingAs($old)->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.terms_outdated', true);
    $this->actingAs($old)->postJson('/api/account/terms', [])->assertUnprocessable();
    $this->actingAs($old)->postJson('/api/account/terms', ['accept' => true])->assertOk()->assertJsonPath('user.terms_outdated', false);
});

it('mostra quem vende e o e-mail de atendimento para quem ainda não entrou', function () {
    config(['legal.provider_name' => 'Fulano de Tal', 'legal.support_email' => 'contato@acadflow.online']);

    $this->getJson('/api/public/legal')->assertOk()
        ->assertJsonPath('provider_name', 'Fulano de Tal')
        ->assertJsonPath('support_email', 'contato@acadflow.online')
        ->assertJsonPath('withdrawal_days', 7);
});

it('deixa desistir da compra em até 7 dias, com estorno e volta ao gratuito', function () {
    Http::fake(['*' => Http::response(['deleted' => true], 200)]);
    $user = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'active', 'asaas_subscription_id' => 'sub_1',
        'asaas_last_payment_id' => 'pay_1', 'plan_contracted_at' => now()->subDays(2), 'asaas_last_payment_at' => now()->subDays(2),
    ]);

    $this->actingAs($user)->getJson('/api/plans')->assertOk()->assertJsonPath('current.withdraw_until', fn ($v) => $v !== null);
    $this->actingAs($user)->postJson('/api/subscriptions/withdraw')->assertOk();

    expect($user->fresh()->plan)->toBe('free');
    Http::assertSent(fn ($r) => str_contains($r->url(), '/payments/pay_1/refund'));
});

it('não deixa desistir depois de 7 dias nem sem pagamento', function () {
    Http::fake();
    $late = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'active', 'asaas_subscription_id' => 'sub_2',
        'asaas_last_payment_id' => 'pay_2', 'plan_contracted_at' => now()->subDays(8), 'asaas_last_payment_at' => now()->subDays(8),
    ]);
    $unpaid = User::factory()->create(['plan' => 'pro', 'plan_status' => 'pending', 'asaas_subscription_id' => 'sub_3', 'plan_contracted_at' => now()]);

    $this->actingAs($late)->postJson('/api/subscriptions/withdraw')->assertUnprocessable();
    $this->actingAs($unpaid)->postJson('/api/subscriptions/withdraw')->assertUnprocessable();
    Http::assertNothingSent();
});

it('anota os acessos (no máximo um a cada 30 min) e apaga os de mais de 6 meses', function () {
    $user = User::factory()->create(['email_verified_at' => now()]);
    $this->actingAs($user)->getJson('/api/notifications')->assertOk();
    $this->actingAs($user)->getJson('/api/notifications')->assertOk();
    expect(AccessLog::where('user_id', $user->id)->count())->toBe(1);

    AccessLog::record($user->id, '10.0.0.1', 'login');
    AccessLog::query()->update(['created_at' => now()->subMonths(7)]);
    AccessLog::record($user->id, '10.0.0.2', 'login');

    $this->artisan('access-logs:prune')->assertSuccessful();
    expect(AccessLog::count())->toBe(1);
});

test('subscribing records the contract date that starts the 7-day withdrawal window', function () {
    $user = User::factory()->create();
    $this->mock(\App\Services\AsaasService::class, function ($m) {
        $m->shouldReceive('ensureCustomer')->andReturn('cus_1');
        $m->shouldReceive('createSubscription')->andReturn(['id' => 'sub_1']);
        $m->shouldReceive('firstInvoiceUrl')->andReturn('https://pagar');
    });

    $this->actingAs($user)
        ->postJson('/api/subscriptions', ['plan' => 'pro', 'cycle' => 'monthly', 'cpf_cnpj' => '52998224725'])
        ->assertOk();

    // plan_contracted_at não era "fillable": o update() o descartava e o
    // arrependimento respondia sempre "o prazo já passou".
    expect($user->fresh()->plan_contracted_at)->not->toBeNull();
});
