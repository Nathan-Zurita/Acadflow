<?php

use App\Models\Task;
use Illuminate\Support\Facades\Http;

test('creating a task fires the subscribed project webhook', function () {
    $this->withoutDefer();
    Http::fake(['*' => Http::response('ok', 200)]);
    [$leader, $project] = createLeaderAndProject();
    $project->webhooks()->create(['url' => 'https://1.1.1.1/hook', 'events' => ['task_created'], 'active' => true]);

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks", ['title' => 'Nova', 'status' => 'backlog'])
        ->assertCreated();

    Http::assertSent(fn ($req) => $req->url() === 'https://1.1.1.1/hook'
        && $req['event'] === 'task_created' && $req['data']['title'] === 'Nova');
});

test('webhook is not fired for events it did not subscribe to', function () {
    $this->withoutDefer();
    Http::fake();
    [$leader, $project] = createLeaderAndProject();
    $project->webhooks()->create(['url' => 'https://1.1.1.1/hook', 'events' => ['member_added'], 'active' => true]);

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks", ['title' => 'Nova', 'status' => 'backlog']);

    Http::assertNothingSent();
});

test('internal webhook urls are rejected', function () {
    [$leader, $project] = createLeaderAndProject();

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/webhooks", [
        'name' => 'x', 'url' => 'http://169.254.169.254/latest/meta-data', 'events' => ['task_created'],
    ])->assertStatus(422)->assertJsonValidationErrors('url');
});

test('approving requires the task to be pending', function () {
    [$leader, $project] = createLeaderAndProject();
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'status' => 'in_progress', 'approval_status' => null]);

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/{$task->id}/approve")
        ->assertStatus(422);
});
