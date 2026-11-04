<?php

use App\Models\Task;
use App\Models\User;

function memberIn($project): User
{
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);

    return $member;
}

it('arrastar a tarefa para a Revisão deixa ela esperando o líder', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = memberIn($project);
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $member->id, 'status' => 'in_progress', 'approval_status' => null]);

    $this->actingAs($member)->postJson("/api/projects/{$project->id}/tasks/reorder", [
        'tasks' => [['id' => $task->id, 'status' => 'review', 'position' => 0]],
    ])->assertOk();

    expect($task->fresh()->approval_status)->toBe('pending')
        ->and($leader->notifications()->where('type', 'task_approval_requested')->count())->toBe(1);
});

it('mudar o status para Revisão pelo cartão também pede a aprovação', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = memberIn($project);
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $member->id, 'status' => 'in_progress', 'approval_status' => 'rejected', 'rejection_note' => 'Faltou fonte']);

    $this->actingAs($member)->putJson("/api/projects/{$project->id}/tasks/{$task->id}", ['status' => 'review'])
        ->assertOk()
        ->assertJsonPath('approval_status', 'pending')
        ->assertJsonPath('rejection_note', null);
});

it('o líder aprova ou reprova, com o motivo, o que está parado na Revisão', function () {
    [$leader, $project] = createLeaderAndProject();
    $a = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'status' => 'review', 'approval_status' => null]);
    $b = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'status' => 'review', 'approval_status' => null]);

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/{$a->id}/approve")
        ->assertOk()->assertJsonPath('approval_status', 'approved');
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/{$b->id}/reject", ['note' => 'Refazer a conclusão'])
        ->assertOk()->assertJsonPath('rejection_note', 'Refazer a conclusão');
});

it('mexer dentro da própria Revisão não pede aprovação de novo', function () {
    [$leader, $project] = createLeaderAndProject();
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'status' => 'review', 'approval_status' => 'approved']);

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/reorder", [
        'tasks' => [['id' => $task->id, 'status' => 'review', 'position' => 3]],
    ])->assertOk();

    expect($task->fresh()->approval_status)->toBe('approved');
});

it('tirar da Revisão (sem ir para Concluída) deixa de esperar o líder', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = memberIn($project);
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $member->id, 'status' => 'review', 'approval_status' => 'pending']);

    $this->actingAs($member)->postJson("/api/projects/{$project->id}/tasks/reorder", [
        'tasks' => [['id' => $task->id, 'status' => 'in_progress', 'position' => 0]],
    ])->assertOk();
    expect($task->fresh()->approval_status)->toBeNull();

    // Pelo cartão também
    $task->update(['status' => 'review', 'approval_status' => 'pending']);
    $this->actingAs($member)->putJson("/api/projects/{$project->id}/tasks/{$task->id}", ['status' => 'pending'])
        ->assertOk()->assertJsonPath('approval_status', null);
});

it('o motivo da reprovação só aparece para quem está com a tarefa', function () {
    [$leader, $project] = createLeaderAndProject();
    $owner = memberIn($project);
    $other = memberIn($project);
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $owner->id, 'status' => 'review', 'approval_status' => 'pending']);
    $task->assignees()->sync([$owner->id]);

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/{$task->id}/reject", ['note' => 'Faltou citar as fontes'])->assertOk();

    $note = fn (User $u) => collect($this->actingAs($u)->getJson("/api/projects/{$project->id}/tasks")->json())->firstWhere('id', $task->id)['rejection_note'];
    expect($note($owner))->toBe('Faltou citar as fontes')
        ->and($note($other))->toBeNull();
});
