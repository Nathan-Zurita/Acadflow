<?php

use App\Models\User;

// Aqui se testa o ensaio em si; o cadeado do plano Gratuito fica em PlanFeaturesTest.
beforeEach(fn () => config(['plans.plans.free.features.rehearsal' => true]));

it('monta a ordem do ensaio só com gente do projeto', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);
    $stranger = User::factory()->create();

    // Sem nada combinado: todo mundo, 2 minutos cada
    $default = $this->actingAs($member)->getJson("/api/projects/{$project->id}/rehearsal")->assertOk()->json();
    expect(collect($default['plan']['speakers'])->pluck('user_id')->sort()->values()->all())->toEqual(collect([$leader->id, $member->id])->sort()->values()->all())
        ->and($default['plan']['speakers'][0]['seconds'])->toBe(120);

    $this->actingAs($member)->putJson("/api/projects/{$project->id}/rehearsal/plan", ['auto' => true, 'speakers' => [
        ['user_id' => $member->id, 'seconds' => 60, 'topic' => 'Introdução'],
        ['user_id' => $leader->id, 'seconds' => 90, 'topic' => 'Resultados'],
    ]])->assertOk()->assertJsonPath('plan.speakers.0.topic', 'Introdução');

    $this->actingAs($member)->putJson("/api/projects/{$project->id}/rehearsal/plan", ['auto' => true, 'speakers' => [['user_id' => $stranger->id, 'seconds' => 60]]])
        ->assertUnprocessable();
    $this->actingAs($stranger)->getJson("/api/projects/{$project->id}/rehearsal")->assertForbidden();
});

it('passa a vez sozinho quando o tempo acaba e guarda o resultado', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);
    $url = "/api/projects/{$project->id}/rehearsal";

    $this->actingAs($leader)->putJson("$url/plan", ['auto' => true, 'speakers' => [
        ['user_id' => $leader->id, 'seconds' => 30],
        ['user_id' => $member->id, 'seconds' => 60],
    ]])->assertOk();

    $this->freezeTime();
    $this->actingAs($leader)->postJson("$url/action", ['action' => 'start'])->assertOk()->assertJsonPath('live.index', 0);

    // Não dá para mudar a ordem no meio do ensaio
    $this->actingAs($leader)->putJson("$url/plan", ['auto' => true, 'speakers' => [['user_id' => $leader->id, 'seconds' => 30]]])->assertUnprocessable();

    // 40 s depois: o líder já estourou (passou sozinho) e o membro está há 10 s; ele passa a vez e acaba
    $this->travel(40)->seconds();
    $end = $this->actingAs($member)->postJson("$url/action", ['action' => 'next'])->assertOk()->json();
    expect($end['live'])->toBeNull()
        ->and($end['last']['speakers'][0]['actual'])->toBe(30)
        ->and($end['last']['speakers'][1]['actual'])->toBe(10)
        ->and($end['last']['total'])->toBe(40);
});

it('pausa não conta tempo e terminar no meio guarda só o que foi falado', function () {
    [$leader, $project] = createLeaderAndProject();
    $url = "/api/projects/{$project->id}/rehearsal";
    $this->actingAs($leader)->putJson("$url/plan", ['auto' => false, 'speakers' => [['user_id' => $leader->id, 'seconds' => 30], ['user_id' => $leader->id, 'seconds' => 30]]]);

    $this->freezeTime();
    $this->actingAs($leader)->postJson("$url/action", ['action' => 'start']);
    $this->travel(10)->seconds();
    $this->actingAs($leader)->postJson("$url/action", ['action' => 'pause'])->assertOk();
    $this->travel(100)->seconds(); // pausado: não conta
    $this->actingAs($leader)->postJson("$url/action", ['action' => 'resume'])->assertOk();
    $this->travel(35)->seconds(); // sem passagem automática: estoura e continua na mesma pessoa
    $live = $this->actingAs($leader)->getJson($url)->json();
    expect($live['live']['index'])->toBe(0);

    $end = $this->actingAs($leader)->postJson("$url/action", ['action' => 'stop'])->assertOk()->json();
    expect($end['last']['speakers'][0]['actual'])->toBe(45)
        ->and($end['last']['speakers'][1]['actual'])->toBeNull();
});
