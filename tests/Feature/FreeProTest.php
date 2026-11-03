<?php

use App\Models\User;
use App\Services\FreeProService;
use Illuminate\Auth\Events\Verified;

function signUp(array $extra = []): User
{
    test()->postJson('/api/auth/register', array_merge([
        'name' => 'Aluno Novo',
        'email' => 'novo'.uniqid().'@example.com',
        'password' => 'Str0ng#Pass1',
        'password_confirmation' => 'Str0ng#Pass1',
        'terms' => true,
    ], $extra))->assertCreated();
    auth()->guard('web')->logout();

    return User::latest('id')->first();
}

it('conta nova começa com 7 dias de Pro, e o mural do grupo destrava', function () {
    $user = signUp();

    expect($user->effectivePlan())->toBe('pro')
        ->and($user->paidPlan())->toBe('free')
        ->and($user->trial_ends_at->isBetween(now()->addDays(6), now()->addDays(8)))->toBeTrue();

    // A tela de planos continua oferecendo a assinatura
    $user->markEmailAsVerified();
    $this->actingAs($user)->getJson('/api/plans')->assertOk()->assertJsonPath('current.plan', 'free');
});

it('o teste acaba sozinho e não volta', function () {
    $user = User::factory()->create(['trial_ends_at' => now()->subDay()]);

    expect($user->effectivePlan())->toBe('free')->and($user->canStartTrial())->toBeFalse();
    $this->actingAs($user)->postJson('/api/subscriptions/trial')->assertUnprocessable();
});

it('quem já tinha conta começa o teste uma vez pelo botão', function () {
    $user = User::factory()->create();

    $this->actingAs($user)->postJson('/api/subscriptions/trial')
        ->assertOk()
        ->assertJsonPath('user.plan', 'pro')
        ->assertJsonPath('user.free_pro.source', 'trial')
        ->assertJsonPath('user.trial_available', false);
    $this->actingAs($user)->postJson('/api/subscriptions/trial')->assertUnprocessable();
});

it('indicar um amigo dá 1 mês de Pro quando ele confirma o e-mail', function () {
    $referrer = User::factory()->create();
    $code = app(FreeProService::class)->codeFor($referrer);

    $friend = signUp(['ref' => $code]);
    expect($friend->referred_by)->toBe($referrer->id)
        ->and($referrer->fresh()->bonus_pro_until)->toBeNull(); // ainda não confirmou

    $friend->markEmailAsVerified();
    event(new Verified($friend));
    event(new Verified($friend)); // conta uma vez só

    $referrer->refresh();
    expect($referrer->effectivePlan())->toBe('pro')
        ->and($referrer->bonus_pro_until->isBetween(now()->addDays(27), now()->addDays(32)))->toBeTrue()
        ->and($referrer->notifications()->where('type', 'referral_reward')->count())->toBe(1);

    $this->actingAs($referrer)->getJson('/api/referrals')
        ->assertOk()
        ->assertJsonPath('code', $code)
        ->assertJsonPath('earned_months', 1)
        ->assertJsonPath('waiting', 0);
});

it('os meses de indicação somam depois do que já tinha', function () {
    $referrer = User::factory()->create(['bonus_pro_until' => now()->addDays(10)]);
    $code = app(FreeProService::class)->codeFor($referrer);

    $friend = User::factory()->create(['email_verified_at' => now()]);
    app(FreeProService::class)->attachReferrer($friend, $code);
    app(FreeProService::class)->rewardReferrer($friend);

    expect($referrer->fresh()->bonus_pro_until->isBetween(now()->addDays(37), now()->addDays(42)))->toBeTrue();
});

it('código inválido ou o próprio código não contam', function () {
    $user = User::factory()->create();
    $code = app(FreeProService::class)->codeFor($user);

    app(FreeProService::class)->attachReferrer($user, $code);
    app(FreeProService::class)->attachReferrer($user, 'nada-a-ver!');

    expect($user->fresh()->referred_by)->toBeNull();
});

it('quem assina continua no plano pago, sem o teste atrapalhar a cobrança', function () {
    $user = User::factory()->create([
        'plan' => 'ultra', 'plan_status' => 'active', 'plan_expires_at' => now()->addMonth(), 'trial_ends_at' => now()->addDays(3),
    ]);

    expect($user->effectivePlan())->toBe('ultra');
    $this->actingAs($user)->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.free_pro', null);
});
