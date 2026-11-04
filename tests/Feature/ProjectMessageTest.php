<?php

use App\Models\Project;
use App\Models\ProjectMessage;
use App\Models\Task;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

function chatSetup(): array
{
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);

    return [$leader, $member, $project];
}

it('membro envia mensagem e a conversa lista com autor e flag mine', function () {
    [$leader, $member, $project] = chatSetup();

    $sent = $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => '  Oi, grupo!  '])
        ->assertCreated()
        ->assertJsonPath('body', 'Oi, grupo!')
        ->assertJsonPath('mine', true)
        ->assertJsonPath('user.id', $member->id)
        ->assertJsonPath('task', null)
        ->json();

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/messages", ['body' => 'Bora fechar a introdução'])
        ->assertCreated();

    $res = $this->actingAs($leader)->getJson("/api/projects/{$project->id}/messages")->assertOk()->json();

    expect($res['has_more'])->toBeFalse()
        ->and($res['messages'])->toHaveCount(2)
        ->and($res['messages'][0]['id'])->toBe($sent['id'])
        ->and($res['messages'][0]['mine'])->toBeFalse()
        ->and($res['messages'][1]['mine'])->toBeTrue();
});

it('cita uma tarefa do projeto com o rótulo da coluna', function () {
    [, $member, $project] = chatSetup();
    $task = Task::factory()->create(['project_id' => $project->id, 'status' => 'in_progress', 'title' => 'Slides da apresentação']);

    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => 'Olhem essa', 'task_id' => $task->id])
        ->assertCreated()
        ->assertJsonPath('task.id', $task->id)
        ->assertJsonPath('task.title', 'Slides da apresentação')
        ->assertJsonPath('task.column_label', 'Em andamento');
});

it('quem é de fora do projeto recebe 403', function () {
    [, , $project] = chatSetup();
    $outsider = User::factory()->create();

    $this->actingAs($outsider)->getJson("/api/projects/{$project->id}/messages")->assertForbidden();
    $this->actingAs($outsider)->postJson("/api/projects/{$project->id}/messages", ['body' => 'Oi'])->assertForbidden();
    expect(ProjectMessage::count())->toBe(0);
});

it('recusa tarefa de outro projeto e mensagem vazia ou longa demais', function () {
    [, $member, $project] = chatSetup();
    $other = Project::factory()->create();
    $foreign = Task::factory()->create(['project_id' => $other->id]);

    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => 'Olha', 'task_id' => $foreign->id])
        ->assertStatus(422)->assertJsonValidationErrors('task_id');
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => ''])
        ->assertStatus(422);
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => str_repeat('a', 2001)])
        ->assertStatus(422);
    expect(ProjectMessage::count())->toBe(0);
});

it('pagina com before, 40 por vez, mais antigas primeiro', function () {
    [$leader, , $project] = chatSetup();
    foreach (range(1, 45) as $i) {
        ProjectMessage::create(['project_id' => $project->id, 'user_id' => $leader->id, 'body' => "Mensagem $i"]);
    }

    $first = $this->actingAs($leader)->getJson("/api/projects/{$project->id}/messages")->assertOk()->json();
    expect($first['messages'])->toHaveCount(40)
        ->and($first['has_more'])->toBeTrue()
        ->and($first['messages'][0]['body'])->toBe('Mensagem 6')
        ->and($first['messages'][39]['body'])->toBe('Mensagem 45');

    $older = $this->actingAs($leader)->getJson("/api/projects/{$project->id}/messages?before={$first['messages'][0]['id']}")->assertOk()->json();
    expect($older['messages'])->toHaveCount(5)
        ->and($older['has_more'])->toBeFalse()
        ->and($older['messages'][0]['body'])->toBe('Mensagem 1')
        ->and($older['messages'][4]['body'])->toBe('Mensagem 5');
});

/* ── Anexos na conversa ───────────────────────────────────────────── */

function chatUpload($test, User $user, Project $project, string $name = 'foto.jpg', string $mime = 'image/jpeg'): array
{
    return $test->actingAs($user)
        ->post("/api/projects/{$project->id}/attachments", ['file' => UploadedFile::fake()->create($name, 120, $mime)], ['Accept' => 'application/json'])
        ->assertCreated()
        ->json();
}

it('envia mensagem com anexo do mesmo projeto e a conversa traz o arquivo', function () {
    Storage::fake(config('filesystems.uploads'));
    [$leader, $member, $project] = chatSetup();
    $file = chatUpload($this, $member, $project, 'Foto 03-11-2026 14h05.jpg');

    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => 'Olhem o quadro', 'attachment_id' => $file['id']])
        ->assertCreated()
        ->assertJsonPath('body', 'Olhem o quadro')
        ->assertJsonPath('attachment.id', $file['id'])
        ->assertJsonPath('attachment.name', 'Foto 03-11-2026 14h05.jpg')
        ->assertJsonPath('attachment.mime_type', 'image/jpeg')
        ->assertJsonPath('attachment.is_image', true)
        ->assertJsonPath('attachment.url', $file['url']);

    $pdf = chatUpload($this, $member, $project, 'roteiro.pdf', 'application/pdf');
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => 'Roteiro', 'attachment_id' => $pdf['id']])
        ->assertCreated()
        ->assertJsonPath('attachment.is_image', false);

    $res = $this->actingAs($leader)->getJson("/api/projects/{$project->id}/messages")->assertOk()->json();
    expect($res['messages'][0]['attachment']['id'])->toBe($file['id'])
        ->and($res['messages'][0]['attachment']['size'])->toBe(120 * 1024)
        ->and($res['messages'][1]['attachment']['name'])->toBe('roteiro.pdf');
});

it('recusa anexo de outro projeto', function () {
    Storage::fake(config('filesystems.uploads'));
    [, $member, $project] = chatSetup();
    [$otherLeader, $other] = createLeaderAndProject();
    $foreign = chatUpload($this, $otherLeader, $other);

    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => 'Olha', 'attachment_id' => $foreign['id']])
        ->assertStatus(422)->assertJsonValidationErrors('attachment_id');
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['attachment_id' => $foreign['id']])
        ->assertStatus(422);
    expect(ProjectMessage::count())->toBe(0);
});

it('aceita mensagem só com anexo, sem texto', function () {
    Storage::fake(config('filesystems.uploads'));
    [, $member, $project] = chatSetup();
    $file = chatUpload($this, $member, $project);

    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['attachment_id' => $file['id']])
        ->assertCreated()
        ->assertJsonPath('body', '')
        ->assertJsonPath('attachment.id', $file['id']);
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => '   ', 'attachment_id' => $file['id']])
        ->assertCreated()
        ->assertJsonPath('body', '');

    // Sem texto e sem anexo continua recusado
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", ['body' => '   '])->assertStatus(422);
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/messages", [])->assertStatus(422);
    expect(ProjectMessage::count())->toBe(2);
});
