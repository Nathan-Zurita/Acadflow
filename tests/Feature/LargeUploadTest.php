<?php

use App\Models\Attachment;
use App\Models\Project;
use App\Models\User;
use Illuminate\Support\Facades\Storage;

/*
 * Arquivos acima de 50 MB (Business): o navegador pede um link assinado, envia
 * direto para o storage e confirma. O servidor nunca recebe o arquivo grande.
 */

const MB = 1024 * 1024;

function largeUploadProject(string $plan = 'business'): array
{
    $owner = User::factory()->create();
    $owner->forceFill(['plan' => $plan, 'plan_status' => 'active', 'plan_expires_at' => now()->addMonth()])->save();
    $project = Project::factory()->create(['owner_id' => $owner->id]);
    $project->members()->attach($owner->id, ['role' => 'leader']);

    return [$owner, $project];
}

/** Storage S3 de mentira: o link "assinado" aponta para o caminho do arquivo. */
function fakeS3(): void
{
    config(['filesystems.uploads' => 's3', 'filesystems.upload_max_mb' => 250]);
    Storage::fake('s3');
    Storage::disk('s3')->buildTemporaryUploadUrlsUsing(fn (string $path) => [
        'url' => 'https://storage.test/' . $path,
        'headers' => ['Host' => ['storage.test'], 'Content-Type' => ['video/mp4']],
    ]);
}

function pathFromUploadUrl(string $url): string
{
    return substr($url, strlen('https://storage.test/'));
}

it('dá um link assinado para arquivo grande no Business e registra o anexo ao confirmar', function () {
    fakeS3();
    [$owner, $project] = largeUploadProject();

    $slot = $this->actingAs($owner)->postJson("/api/projects/{$project->id}/attachments/upload-url", [
        'file_name' => 'Gravação da reunião.mp4', 'size' => 180 * MB, 'mime_type' => 'video/mp4',
    ])->assertOk()->json();

    expect($slot['headers'])->toBe(['Content-Type' => 'video/mp4'])
        ->and($slot['token'])->toHaveLength(40);

    $path = pathFromUploadUrl($slot['url']);
    expect($path)->toStartWith("attachments/{$project->id}/")->toEndWith('.mp4');

    // O navegador envia direto para o storage
    Storage::disk('s3')->put($path, str_repeat('v', 2048));

    $this->actingAs($owner)->postJson("/api/projects/{$project->id}/attachments/complete", ['token' => $slot['token']])
        ->assertCreated()
        ->assertJsonPath('name', 'Gravação da reunião.mp4')
        ->assertJsonPath('size', 2048);

    expect(Attachment::where('project_id', $project->id)->where('path', $path)->exists())->toBeTrue();

    // O mesmo token não registra duas vezes
    $this->actingAs($owner)->postJson("/api/projects/{$project->id}/attachments/complete", ['token' => $slot['token']])
        ->assertUnprocessable();
});

it('segura o Business em 50 MB enquanto o armazenamento não aceitar mais', function () {
    fakeS3();
    config(['filesystems.upload_max_mb' => 50]);
    [$owner, $project] = largeUploadProject();

    $this->actingAs($owner)->postJson("/api/projects/{$project->id}/attachments/upload-url", [
        'file_name' => 'video.mp4', 'size' => 120 * MB,
    ])->assertForbidden()->assertJsonPath('message', 'No momento, o armazenamento aceita arquivos de até 50 MB.');

    $this->actingAs($owner)->getJson("/api/projects/{$project->id}")->assertJsonPath('upload_max_mb', 50);
});

it('não dá link para arquivo acima do limite do plano', function () {
    fakeS3();
    [$owner, $project] = largeUploadProject('pro');

    $this->actingAs($owner)->postJson("/api/projects/{$project->id}/attachments/upload-url", [
        'file_name' => 'video.mp4', 'size' => 120 * MB,
    ])->assertForbidden()->assertJsonPath('limit_reached', 'file_mb');
});

it('confere o tamanho que chegou ao storage, não o declarado', function () {
    fakeS3();
    [$owner, $project] = largeUploadProject();

    $slot = $this->actingAs($owner)->postJson("/api/projects/{$project->id}/attachments/upload-url", [
        'file_name' => 'planilha.xlsx', 'size' => 60 * MB,
    ])->assertOk()->json();
    $path = pathFromUploadUrl($slot['url']);
    Storage::disk('s3')->put($path, str_repeat('x', 3 * MB));

    // O limite cai para 1 MB antes da confirmação: o arquivo real (3 MB) passa dele
    config(['plans.plans.business.limits.file_mb' => 1]);

    $this->actingAs($owner)->postJson("/api/projects/{$project->id}/attachments/complete", ['token' => $slot['token']])
        ->assertForbidden();

    Storage::disk('s3')->assertMissing($path);
    expect(Attachment::count())->toBe(0);
});

it('não aceita o token de outra pessoa', function () {
    fakeS3();
    [$owner, $project] = largeUploadProject();
    $other = User::factory()->create();
    $project->members()->attach($other->id, ['role' => 'member']);

    $slot = $this->actingAs($owner)->postJson("/api/projects/{$project->id}/attachments/upload-url", [
        'file_name' => 'video.mp4', 'size' => 80 * MB,
    ])->assertOk()->json();
    Storage::disk('s3')->put(pathFromUploadUrl($slot['url']), 'conteudo');

    $this->actingAs($other)->postJson("/api/projects/{$project->id}/attachments/complete", ['token' => $slot['token']])
        ->assertUnprocessable();
});

it('sem storage externo, arquivo acima de 50 MB é recusado com aviso', function () {
    config(['filesystems.uploads' => 'public', 'filesystems.upload_max_mb' => 250]);
    [$owner, $project] = largeUploadProject();

    $this->actingAs($owner)->postJson("/api/projects/{$project->id}/attachments/upload-url", [
        'file_name' => 'video.mp4', 'size' => 80 * MB,
    ])->assertUnprocessable()->assertJsonPath('message', 'Arquivos acima de 50 MB precisam do armazenamento externo.');
});

it('o projeto informa o maior arquivo aceito', function () {
    config(['filesystems.upload_max_mb' => 250]);
    [$owner, $project] = largeUploadProject();
    [$proOwner, $proProject] = largeUploadProject('pro');

    expect($project->fresh()->uploadMaxMb())->toBe(250)
        ->and($proProject->fresh()->uploadMaxMb())->toBe(25);
});
