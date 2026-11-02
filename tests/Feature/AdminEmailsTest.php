<?php

use App\Models\User;

beforeEach(function () {
    config(['app.admin_emails' => ['dono@acadflow.test']]);
});

it('dá plano Ultra ao e-mail listado em ADMIN_EMAILS quando confirmado', function () {
    $user = User::factory()->create(['email' => 'Dono@AcadFlow.test', 'plan' => 'free']);

    expect($user->isAdmin())->toBeTrue()
        ->and($user->effectivePlan())->toBe('ultra');
});

it('não dá admin a quem se cadastrou com o e-mail mas não confirmou', function () {
    $user = User::factory()->unverified()->create(['email' => 'dono@acadflow.test']);

    expect($user->isAdmin())->toBeFalse()
        ->and($user->effectivePlan())->toBe('free');
});

it('não dá admin a outros e-mails', function () {
    expect(User::factory()->create()->isAdmin())->toBeFalse();
});

it('o comando app:admin promove os e-mails listados com conta confirmada', function () {
    $user = User::factory()->create(['email' => 'dono@acadflow.test', 'role' => 'member', 'plan' => 'free']);

    $this->artisan('app:admin')->assertSuccessful();

    expect($user->fresh())
        ->role->toBe('admin')
        ->plan->toBe('ultra')
        ->plan_status->toBe('active');
});
