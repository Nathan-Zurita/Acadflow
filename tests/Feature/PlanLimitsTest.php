<?php

use App\Models\Attachment;
use App\Models\User;
use App\Services\AiPlanService;
use App\Services\PdfPageCounter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/** PDF mínimo com N páginas; comprimido = páginas dentro de um /ObjStm (PDF 1.5+). */
function pdfWithPages(int $pages, bool $compressed = false): string
{
    $kids = implode(' ', array_map(fn ($i) => ($i + 10) . ' 0 R', range(0, $pages - 1)));
    $objects = "<< /Type /Pages /Kids [{$kids}] /Count {$pages} >>";
    for ($i = 0; $i < $pages; $i++) {
        $objects .= "\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>";
    }

    $head = "%PDF-1.5\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
    $tail = "trailer\n<< /Root 1 0 R >>\n%%EOF\n";

    if (! $compressed) {
        return $head . "2 0 obj\n{$objects}\nendobj\n" . $tail;
    }

    $data = gzcompress($objects);

    return $head . "5 0 obj\n<< /Type /ObjStm /N {$pages} /First 0 /Filter /FlateDecode /Length " . strlen($data) . " >>\nstream\n{$data}\nendstream\nendobj\n" . $tail;
}

function countPdfPages(string $content): ?int
{
    $path = tempnam(sys_get_temp_dir(), 'pdf');
    file_put_contents($path, $content);

    try {
        return app(PdfPageCounter::class)->count($path);
    } finally {
        @unlink($path);
    }
}

function makePro(User $user): User
{
    $user->forceFill(['plan' => 'pro', 'plan_status' => 'active', 'plan_expires_at' => now()->addMonth()])->save();

    return $user;
}

// --- Contador de páginas ---

test('pdf page counter reads plain and compressed page trees', function () {
    expect(countPdfPages(pdfWithPages(3)))->toBe(3)
        ->and(countPdfPages(pdfWithPages(12, compressed: true)))->toBe(12)
        ->and(countPdfPages('não é um pdf'))->toBeNull();
});

// --- IA: só nos planos pagos, com páginas do PDF por plano ---

test('free plan has no ai and says which plans include it', function () {
    [$leader, $project] = createLeaderAndProject();
    $this->mock(AiPlanService::class)->shouldNotReceive('generatePlan');

    $this->actingAs($leader)
        ->postJson("/api/projects/{$project->id}/ai/generate-plan", ['content' => 'Trabalho X'])
        ->assertStatus(403)
        ->assertJsonPath('limit_reached', 'ai_per_month')
        ->assertJsonPath('message', fn ($m) => str_contains($m, 'Pro e Ultra'));
});

test('pdf above the plan page limit is refused before calling the ai', function () {
    [$leader, $project] = createLeaderAndProject();
    makePro($leader);
    $this->mock(AiPlanService::class)->shouldNotReceive('generatePlan');

    $pdf = UploadedFile::fake()->createWithContent('enunciado.pdf', pdfWithPages(21, compressed: true));

    $this->actingAs($leader)
        ->post("/api/projects/{$project->id}/ai/generate-plan", ['file' => $pdf], ['Accept' => 'application/json'])
        ->assertStatus(403)
        ->assertJsonPath('limit_reached', 'ai_pdf_pages');

    expect((int) $leader->fresh()->ai_usage_count)->toBe(0);
});

test('pdf within the plan page limit goes to the ai', function () {
    [$leader, $project] = createLeaderAndProject();
    makePro($leader);
    $this->mock(AiPlanService::class)->shouldReceive('generatePlan')->once()->andReturn([['title' => 'T']]);

    $pdf = UploadedFile::fake()->createWithContent('enunciado.pdf', pdfWithPages(20));

    $this->actingAs($leader)
        ->post("/api/projects/{$project->id}/ai/generate-plan", ['file' => $pdf], ['Accept' => 'application/json'])
        ->assertOk();
});

// --- Arquivos: tamanho e espaço pelo plano do dono ---

test('free owner cannot receive a file above the plan size', function () {
    Storage::fake(config('filesystems.uploads'));
    [$leader, $project] = createLeaderAndProject();

    $this->actingAs($leader)
        ->post("/api/projects/{$project->id}/attachments", ['file' => UploadedFile::fake()->create('slides.pdf', 6 * 1024)], ['Accept' => 'application/json'])
        ->assertStatus(403)
        ->assertJsonPath('limit_reached', 'file_mb');

    expect(Attachment::count())->toBe(0);
});

test('uploads stop when the owner storage is full, counting every group of the owner', function () {
    Storage::fake(config('filesystems.uploads'));
    [$leader, $project] = createLeaderAndProject();
    [, $other] = createLeaderAndProject();
    $other->forceFill(['owner_id' => $leader->id])->save();

    // 14 MB já usados em outro grupo do mesmo dono (limite grátis: 15 MB).
    Attachment::create([
        'project_id' => $other->id, 'uploaded_by' => $leader->id, 'name' => 'antigo.zip',
        'path' => 'attachments/x/antigo.zip', 'mime_type' => 'application/zip', 'size' => 14 * 1024 * 1024,
    ]);

    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);

    $this->actingAs($member)
        ->post("/api/projects/{$project->id}/attachments", ['file' => UploadedFile::fake()->create('foto.png', 2 * 1024)], ['Accept' => 'application/json'])
        ->assertStatus(403)
        ->assertJsonPath('limit_reached', 'storage_mb');

    makePro($leader);

    $this->actingAs($member)
        ->post("/api/projects/{$project->id}/attachments", ['file' => UploadedFile::fake()->create('foto.png', 2 * 1024)], ['Accept' => 'application/json'])
        ->assertCreated();
});

// --- Cursores ao vivo e admin ---

test('live cursors follow the owner plan', function () {
    [$leader, $project] = createLeaderAndProject();

    $this->actingAs($leader)->getJson("/api/projects/{$project->id}")
        ->assertOk()->assertJsonPath('live_cursors', false);

    makePro($leader);

    $this->actingAs($leader)->getJson("/api/projects/{$project->id}")
        ->assertOk()->assertJsonPath('live_cursors', true);
});

test('admin has no plan limits', function () {
    $admin = User::factory()->create(['role' => 'admin']);

    expect($admin->limitFor('ai_per_month'))->toBeNull()
        ->and($admin->limitFor('storage_mb'))->toBeNull()
        ->and($admin->hasFeature('live_cursors'))->toBeTrue();
});

it('mostra os planos para quem ainda não entrou (página inicial)', function () {
    $res = $this->getJson('/api/public/plans')->assertOk()->json('plans');

    expect(collect($res)->pluck('key')->all())->toBe(array_keys(config('plans.plans')))
        ->and($res[1]['prices']['monthly'])->toEqual(config('plans.plans.pro.prices.monthly'))
        ->and($res[0])->not->toHaveKey('current');
});
