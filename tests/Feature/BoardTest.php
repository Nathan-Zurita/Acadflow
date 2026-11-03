<?php

use App\Models\User;

// Aqui se testa o mural em si; o cadeado do plano Gratuito fica em PlanFeaturesTest.
beforeEach(fn () => config(['plans.plans.free.features.board' => true]));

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

    // O traço é do líder: o membro não apaga, o líder apaga
    $this->actingAs($member)->deleteJson("/api/projects/{$project->id}/board/{$stroke['id']}")->assertForbidden();
    $this->actingAs($leader)->deleteJson("/api/projects/{$project->id}/board/{$stroke['id']}")->assertOk();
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

it('aceita formas, texto, listas, seções e setas (e cria vários de uma vez)', function () {
    [$leader, $project] = createLeaderAndProject();

    $made = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board/batch", ['items' => [
        ['type' => 'section', 'data' => ['x' => 0, 'y' => 0, 'w' => 800, 'h' => 500, 'color' => 'purple', 'title' => 'Ideias']],
        ['type' => 'shape', 'data' => ['x' => 40, 'y' => 60, 'w' => 160, 'h' => 100, 'color' => 'blue', 'kind' => 'diamond', 'text' => 'Decisão']],
        ['type' => 'text', 'data' => ['x' => 40, 'y' => 10, 'w' => 300, 'h' => 50, 'color' => 'white', 'text' => 'Título', 'size' => 'xl']],
        ['type' => 'list', 'data' => ['x' => 300, 'y' => 60, 'w' => 220, 'h' => 200, 'color' => 'green', 'title' => 'Fazer', 'items' => [['t' => 'Ler', 'd' => true], ['t' => 'Resumir', 'd' => false]]]],
    ]])->assertCreated()->json();

    expect(array_column($made, 'type'))->toBe(['section', 'shape', 'text', 'list'])
        ->and($made[0]['z'])->toBe(0) // seção fica atrás de tudo
        ->and($made[3]['data']['items'][0])->toBe(['t' => 'Ler', 'd' => true]);

    $arrow = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board", ['type' => 'arrow', 'data' => [
        'x1' => 0, 'y1' => 0, 'x2' => 100, 'y2' => 50, 'from' => $made[1]['id'], 'to' => $made[3]['id'], 'color' => 'white', 'style' => 'curve', 'head' => 'end',
    ]])->assertCreated()->json();
    expect($arrow['data']['to'])->toBe($made[3]['id']);

    // Marcar item da lista (só a lista muda)
    $this->actingAs($leader)->patchJson("/api/projects/{$project->id}/board/{$made[3]['id']}", ['data' => ['items' => [['t' => 'Ler', 'd' => true], ['t' => 'Resumir', 'd' => true]]]])
        ->assertOk()->assertJsonPath('data.items.1.d', true)->assertJsonPath('data.title', 'Fazer');

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board", ['type' => 'shape', 'data' => ['x' => 0, 'y' => 0, 'w' => 100, 'h' => 100, 'color' => 'blue', 'kind' => 'estrela']])
        ->assertUnprocessable();
});

it('cada membro só mexe no que criou; o líder mexe em tudo', function () {
    [$leader, $project] = createLeaderAndProject();
    $ana = User::factory()->create();
    $bruno = User::factory()->create();
    $project->members()->attach([$ana->id => ['role' => 'member'], $bruno->id => ['role' => 'member']]);
    $note = fn ($u) => $this->actingAs($u)->postJson("/api/projects/{$project->id}/board", ['type' => 'note', 'data' => ['x' => 0, 'y' => 0, 'w' => 180, 'h' => 150, 'color' => 'yellow', 'text' => 'oi']])->json();

    $daAna = $note($ana);

    // Bruno vê, mas não move nem apaga o da Ana
    $this->actingAs($bruno)->getJson("/api/projects/{$project->id}/board")->assertOk()->assertJsonCount(1);
    $this->actingAs($bruno)->patchJson("/api/projects/{$project->id}/board/{$daAna['id']}", ['data' => ['x' => 50]])->assertForbidden();
    $this->actingAs($bruno)->deleteJson("/api/projects/{$project->id}/board/{$daAna['id']}")->assertForbidden();

    // A própria Ana e o líder podem
    $this->actingAs($ana)->patchJson("/api/projects/{$project->id}/board/{$daAna['id']}", ['data' => ['x' => 50]])->assertOk();
    $this->actingAs($leader)->patchJson("/api/projects/{$project->id}/board/{$daAna['id']}", ['data' => ['text' => 'revisado']])->assertOk();
    $this->actingAs($leader)->deleteJson("/api/projects/{$project->id}/board/{$daAna['id']}")->assertOk();
});
