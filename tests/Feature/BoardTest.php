<?php

use App\Models\Attachment;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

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

it('coloca imagens do projeto no mural e redimensiona', function () {
    Storage::fake(config('filesystems.uploads', 'public'));
    [$leader, $project] = createLeaderAndProject();

    // A imagem sobe pelo fluxo de anexos (limites do plano), como na tela de Arquivos
    $file = $this->actingAs($leader)
        ->post("/api/projects/{$project->id}/attachments", ['file' => UploadedFile::fake()->image('foto.jpg', 800, 600), 'name' => 'Imagem do mural'], ['Accept' => 'application/json'])
        ->assertCreated()->json();

    $img = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board", ['type' => 'image', 'data' => [
        'x' => 10, 'y' => 20, 'w' => 400, 'h' => 300, 'attachment_id' => $file['id'], 'url' => 'https://outro-site.example/x.png',
    ]])->assertCreated()->json();

    // A URL sai do anexo, nunca do que o navegador mandou
    expect($img['type'])->toBe('image')
        ->and($img['data']['attachment_id'])->toBe($file['id'])
        ->and($img['data']['url'])->toBe($file['url']);

    // Redimensionar mantém o anexo
    $this->actingAs($leader)->patchJson("/api/projects/{$project->id}/board/{$img['id']}", ['data' => ['w' => 200, 'h' => 150, 'x' => 110]])
        ->assertOk()->assertJsonPath('data.w', 200)->assertJsonPath('data.attachment_id', $file['id'])->assertJsonPath('data.url', $file['url']);

    // Duplicar (vários de uma vez) também aceita imagem
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board/batch", ['items' => [
        ['type' => 'image', 'data' => ['x' => 40, 'y' => 50, 'w' => 200, 'h' => 150, 'attachment_id' => $file['id']]],
    ]])->assertCreated()->assertJsonPath('0.data.url', $file['url']);
});

it('recusa imagem de outro projeto, arquivo que não é imagem e tamanho fora do limite', function () {
    Storage::fake(config('filesystems.uploads', 'public'));
    [$leader, $project] = createLeaderAndProject();
    [$other, $otherProject] = createLeaderAndProject();

    $foreign = $this->actingAs($other)
        ->post("/api/projects/{$otherProject->id}/attachments", ['file' => UploadedFile::fake()->image('dela.png', 100, 100)], ['Accept' => 'application/json'])
        ->assertCreated()->json();
    $pdf = Attachment::create([
        'project_id' => $project->id, 'uploaded_by' => $leader->id, 'name' => 'trabalho.pdf',
        'path' => "attachments/{$project->id}/trabalho.pdf", 'mime_type' => 'application/pdf', 'size' => 1000,
    ]);
    $mine = Attachment::create([
        'project_id' => $project->id, 'uploaded_by' => $leader->id, 'name' => 'foto.jpg',
        'path' => "attachments/{$project->id}/foto.jpg", 'mime_type' => 'image/jpeg', 'size' => 1000,
    ]);
    $post = fn (array $data) => $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board", ['type' => 'image', 'data' => $data]);

    $post(['x' => 0, 'y' => 0, 'w' => 200, 'h' => 150, 'attachment_id' => $foreign['id']])->assertUnprocessable()->assertJsonValidationErrors('data.attachment_id');
    $post(['x' => 0, 'y' => 0, 'w' => 200, 'h' => 150, 'attachment_id' => $pdf->id])->assertUnprocessable()->assertJsonValidationErrors('data.attachment_id');
    $post(['x' => 0, 'y' => 0, 'w' => 200, 'h' => 150])->assertUnprocessable();
    $post(['x' => 0, 'y' => 0, 'w' => 9000, 'h' => 150, 'attachment_id' => $mine->id])->assertUnprocessable();

    // Trocar a imagem por uma de outro projeto também não passa
    $img = $post(['x' => 0, 'y' => 0, 'w' => 200, 'h' => 150, 'attachment_id' => $mine->id])->assertCreated()->json();
    $this->actingAs($leader)->patchJson("/api/projects/{$project->id}/board/{$img['id']}", ['data' => ['attachment_id' => $foreign['id']]])->assertUnprocessable();
});

it('apagar duas vezes o mesmo item responde 404 (o navegador trata como já apagado)', function () {
    [$leader, $project] = createLeaderAndProject();
    $note = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/board", ['type' => 'note', 'data' => ['x' => 0, 'y' => 0, 'w' => 180, 'h' => 150, 'color' => 'yellow']])->json();

    $this->actingAs($leader)->deleteJson("/api/projects/{$project->id}/board/{$note['id']}")->assertOk();
    $this->actingAs($leader)->deleteJson("/api/projects/{$project->id}/board/{$note['id']}")->assertNotFound();
});
