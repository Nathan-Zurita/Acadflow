<?php

use App\Models\User;

it('membros criam, movem e apagam post-its e traços no mural', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);

    $note = $this->actingAs($member)->postJson("/api/projects/{$project->id}/board", [
        'type' => 'note', 'data' => ['x' => 10, 'y' => 20, 'w' => 180, 'h' => 150, 'color' => 'yellow', 'text' => 'Ideia boa'],
    ])->assertCreated()->json();

    $stroke = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board", [
        'type' => 'stroke', 'data' => ['points' => [0, 0, 10.33, 12.77, 20, 5], 'color' => 'blue', 'width' => 4],
    ])->assertCreated()->json();
    expect($stroke['data']['points'][2])->toBe(10.3)->and($stroke['z'])->toBeGreaterThan($note['z']);

    // Mover o post-it (só os campos mandados mudam) e trazer para a frente
    $moved = $this->actingAs($leader)->patchJson("/api/projects/{$project->id}/board/{$note['id']}", ['data' => ['x' => 300], 'front' => true])
        ->assertOk()->json();
    expect($moved['data']['x'])->toEqual(300)->and($moved['data']['text'])->toBe('Ideia boa')->and($moved['z'])->toBeGreaterThan($stroke['z']);

    $this->actingAs($member)->deleteJson("/api/projects/{$project->id}/board/{$stroke['id']}")->assertOk();
    $this->actingAs($member)->getJson("/api/projects/{$project->id}/board")->assertOk()->assertJsonCount(1);
});

it('valida o que entra no mural', function () {
    [$leader, $project] = createLeaderAndProject();

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board", ['type' => 'note', 'data' => ['x' => 0, 'y' => 0, 'w' => 180, 'h' => 150, 'color' => 'laranja-neon']])
        ->assertUnprocessable();
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board", ['type' => 'circle', 'data' => []])->assertUnprocessable();
});

it('só o líder limpa o mural, e quem é de fora não vê nada', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);
    $stranger = User::factory()->create();
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board", ['type' => 'note', 'data' => ['x' => 0, 'y' => 0, 'w' => 180, 'h' => 150, 'color' => 'pink']]);

    $this->actingAs($stranger)->getJson("/api/projects/{$project->id}/board")->assertForbidden();
    $this->actingAs($member)->deleteJson("/api/projects/{$project->id}/board")->assertForbidden();
    $this->actingAs($leader)->deleteJson("/api/projects/{$project->id}/board")->assertOk();
    $this->actingAs($leader)->getJson("/api/projects/{$project->id}/board")->assertJsonCount(0);
});
