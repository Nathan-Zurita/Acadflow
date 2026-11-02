<?php

use App\Models\Poll;
use App\Models\User;

function pollSetup(): array
{
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);

    return [$leader, $member, $project];
}

it('membros criam a votação, mandam ideias e votam', function () {
    [$leader, $member, $project] = pollSetup();

    $poll = $this->actingAs($member)->postJson("/api/projects/{$project->id}/polls", ['title' => 'Tema do seminário'])
        ->assertCreated()->assertJsonPath('can_manage', true)->json();

    $this->actingAs($member)->postJson("/api/projects/{$project->id}/polls/{$poll['id']}/ideas", ['text' => 'Mobilidade urbana'])->assertCreated();
    $res = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls/{$poll['id']}/ideas", ['text' => 'Energia solar'])->json();
    [$a, $b] = $res['ideas'];

    $res = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls/{$poll['id']}/ideas/{$a['id']}/vote")->assertOk()->json();
    expect($res['ideas'][0]['votes'])->toBe(1)->and($res['ideas'][0]['mine'])->toBeTrue()->and($res['votes_left'])->toBe(2);

    // Votar de novo tira o voto
    $res = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls/{$poll['id']}/ideas/{$a['id']}/vote")->json();
    expect($res['ideas'][0]['votes'])->toBe(0)->and($res['votes_left'])->toBe(3);
});

it('cada pessoa tem só 3 votos por votação', function () {
    [$leader, , $project] = pollSetup();
    $poll = Poll::create(['project_id' => $project->id, 'created_by' => $leader->id, 'title' => 'Nome do grupo']);
    $ideas = collect(range(1, 4))->map(fn ($i) => $poll->ideas()->create(['text' => "Ideia $i", 'user_id' => $leader->id]));

    foreach ($ideas->take(3) as $idea) {
        $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls/{$poll->id}/ideas/{$idea->id}/vote")->assertOk();
    }
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls/{$poll->id}/ideas/{$ideas[3]->id}/vote")
        ->assertStatus(422);
});

it('encerrar escolhe a mais votada; só quem criou ou o líder encerra', function () {
    [$leader, $member, $project] = pollSetup();
    $poll = Poll::create(['project_id' => $project->id, 'created_by' => $leader->id, 'title' => 'Título do trabalho']);
    $a = $poll->ideas()->create(['text' => 'A', 'user_id' => $leader->id]);
    $b = $poll->ideas()->create(['text' => 'B', 'user_id' => $member->id]);
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/polls/{$poll->id}/ideas/{$b->id}/vote");
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls/{$poll->id}/ideas/{$b->id}/vote");

    $this->actingAs($member)->postJson("/api/projects/{$project->id}/polls/{$poll->id}/close")->assertForbidden();
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls/{$poll->id}/close")
        ->assertOk()->assertJsonPath('winner_id', $b->id);

    // Encerrada: não dá mais para votar
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/polls/{$poll->id}/ideas/{$a->id}/vote")->assertStatus(422);
});

it('quem não é do projeto não vê nem vota', function () {
    [$leader, , $project] = pollSetup();
    $poll = Poll::create(['project_id' => $project->id, 'created_by' => $leader->id, 'title' => 'Secreta']);
    $idea = $poll->ideas()->create(['text' => 'X', 'user_id' => $leader->id]);
    $stranger = User::factory()->create();

    $this->actingAs($stranger)->getJson("/api/projects/{$project->id}/polls")->assertForbidden();
    $this->actingAs($stranger)->postJson("/api/projects/{$project->id}/polls/{$poll->id}/ideas/{$idea->id}/vote")->assertForbidden();
});
