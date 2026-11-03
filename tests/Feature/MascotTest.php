<?php

use App\Models\User;

it('a pessoa escolhe o mascote e ele volta no /me', function () {
    $user = User::factory()->create();

    $this->actingAs($user)->putJson('/api/auth/mascot', ['mascot' => 'dino'])
        ->assertOk()->assertJsonPath('user.mascot', 'dino');

    $this->actingAs($user)->getJson('/api/auth/me')->assertJsonPath('user.mascot', 'dino');
});

it('não aceita mascote que não existe', function () {
    $user = User::factory()->create();

    $this->actingAs($user)->putJson('/api/auth/mascot', ['mascot' => 'unicornio'])->assertUnprocessable();
    expect($user->fresh()->mascot)->toBeNull();
});
