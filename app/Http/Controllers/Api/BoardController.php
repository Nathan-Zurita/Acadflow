<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attachment;
use App\Models\BoardItem;
use App\Models\Project;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Mural do projeto: todos os membros veem tudo e criam à vontade, mas cada um
 * só move, edita e apaga o que criou; o líder mexe em tudo e limpa o mural.
 * As mudanças vão ao vivo direto entre os navegadores; aqui elas ficam salvas.
 */
class BoardController extends Controller
{
    private const MAX_ITEMS = 600;

    /**
     * Tipos aceitos: os do modelo e a imagem (o arquivo fica nos anexos do
     * projeto, pelo mesmo fluxo da tela de Arquivos e com os limites do plano).
     */
    public const TYPES = [...BoardItem::TYPES, 'image'];

    public const LOCKED = 'O mural faz parte do plano Pro. Quando o dono do grupo assinar, ele volta com tudo que já estava nele.';

    public function index(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($project->allows('board'), 403, self::LOCKED);

        return response()->json($project->boardItems()->with('author:id,name,display_name')->orderBy('z')->orderBy('id')->get()->map(fn (BoardItem $i) => $this->payload($i)));
    }

    public function store(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($project->allows('board'), 403, self::LOCKED);
        abort_if($project->boardItems()->count() >= self::MAX_ITEMS, 422, 'O mural está cheio. Apague alguns itens para continuar.');
        $type = $request->validate(['type' => ['required', Rule::in(self::TYPES)]])['type'];
        $data = $this->validData((array) $request->input('data'), $type, $project);

        $item = $project->boardItems()->create([
            'user_id' => $request->user()->id,
            'type' => $type,
            'data' => $data,
            'z' => $this->zFor($project, $type),
        ]);

        return response()->json($this->payload($item->load('author:id,name,display_name')), 201);
    }

    /** Vários itens de uma vez (modelos prontos, duplicar). Devolve na mesma ordem. */
    public function batch(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($project->allows('board'), 403, self::LOCKED);
        $list = $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:40'],
            'items.*.type' => ['required', Rule::in(self::TYPES)],
            'items.*.data' => ['required', 'array'],
        ])['items'];
        abort_if($project->boardItems()->count() + count($list) > self::MAX_ITEMS, 422, 'O mural está cheio. Apague alguns itens para continuar.');

        $valid = array_map(fn ($it) => [$it['type'], $this->validData($it['data'], $it['type'], $project)], $list);
        $created = [];
        foreach ($valid as [$type, $data]) {
            $created[] = $project->boardItems()->create([
                'user_id' => $request->user()->id, 'type' => $type, 'data' => $data, 'z' => $this->zFor($project, $type),
            ])->load('author:id,name,display_name');
        }

        return response()->json(array_map(fn ($i) => $this->payload($i), $created), 201);
    }

    /** Cada um mexe só no que criou; o líder (ou dono) mexe em tudo. */
    private function ensureCanEdit(Request $request, Project $project, BoardItem $item): void
    {
        $user = $request->user();
        abort_unless($item->user_id === $user->id || $user->can('update', $project), 403, 'Só quem criou (ou o líder) pode mexer nesse item.');
    }

    /** Seções ficam atrás de tudo; o resto entra por cima. */
    private function zFor(Project $project, string $type): int
    {
        return $type === 'section' ? 0 : (int) $project->boardItems()->max('z') + 1;
    }

    /** Move / edita (os campos mandados substituem os antigos) e traz para a frente se pedido. */
    public function update(Request $request, Project $project, BoardItem $boardItem): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($project->allows('board'), 403, self::LOCKED);
        abort_unless($boardItem->project_id === $project->id, 404);
        $this->ensureCanEdit($request, $project, $boardItem);
        $data = $this->validData((array) $request->input('data'), $boardItem->type, $project, partial: true);
        $boardItem->data = array_merge($boardItem->data, $data);
        if ($request->boolean('front') && $boardItem->type !== 'section') $boardItem->z = (int) $project->boardItems()->max('z') + 1;
        $boardItem->save();

        return response()->json($this->payload($boardItem->load('author:id,name,display_name')));
    }

    public function destroy(Request $request, Project $project, BoardItem $boardItem): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($project->allows('board'), 403, self::LOCKED);
        abort_unless($boardItem->project_id === $project->id, 404);
        $this->ensureCanEdit($request, $project, $boardItem);
        $boardItem->delete();

        return response()->json(['ok' => true]);
    }

    public function clear(Request $request, Project $project): JsonResponse
    {
        $this->authorize('update', $project);
        abort_unless($project->allows('board'), 403, self::LOCKED);
        $project->boardItems()->delete();

        return response()->json(['ok' => true]);
    }

    /**
     * Regras de cada tipo. Na edição (partial) só valida o que veio.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function validData(array $data, string $type, Project $project, bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';
        $coord = [$req, 'numeric', 'between:-100000,100000'];
        $box = fn (int $minW, int $maxW, int $minH, int $maxH) => [
            'x' => $coord, 'y' => $coord,
            'w' => [$req, 'numeric', "between:$minW,$maxW"], 'h' => [$req, 'numeric', "between:$minH,$maxH"],
            'color' => [$req, Rule::in(BoardItem::COLORS)],
        ];
        $task = ['task' => ['sometimes', 'nullable', 'integer']];

        $rules = match ($type) {
            'note' => $box(80, 600, 60, 600) + ['text' => ['sometimes', 'nullable', 'string', 'max:500']] + $task,
            'shape' => $box(40, 900, 40, 900) + ['kind' => [$req, Rule::in(['rect', 'ellipse', 'diamond'])], 'text' => ['sometimes', 'nullable', 'string', 'max:300']],
            'text' => $box(60, 1600, 20, 900) + ['text' => ['sometimes', 'nullable', 'string', 'max:500'], 'size' => [$req, Rule::in(['s', 'm', 'l', 'xl'])]],
            'list' => $box(160, 600, 100, 900) + $task + [
                'title' => ['sometimes', 'nullable', 'string', 'max:120'],
                'items' => ['sometimes', 'array', 'max:20'], 'items.*.t' => ['nullable', 'string', 'max:120'], 'items.*.d' => ['boolean'],
            ],
            'section' => $box(200, 4000, 150, 4000) + ['title' => ['sometimes', 'nullable', 'string', 'max:80']],
            // A URL sai sempre do anexo (a mesma da tela de Arquivos); a que vier é ignorada
            'image' => [
                'x' => $coord, 'y' => $coord,
                'w' => [$req, 'numeric', 'between:24,4000'], 'h' => [$req, 'numeric', 'between:24,4000'],
                'attachment_id' => [$req, 'integer'],
                'url' => ['sometimes', 'nullable', 'string', 'max:2048'],
            ],
            'arrow' => [
                'x1' => $coord, 'y1' => $coord, 'x2' => $coord, 'y2' => $coord,
                'from' => ['sometimes', 'nullable', 'integer'], 'to' => ['sometimes', 'nullable', 'integer'],
                'color' => [$req, Rule::in(BoardItem::COLORS)],
                'style' => [$req, Rule::in(['straight', 'curve'])], 'head' => [$req, Rule::in(['end', 'both', 'none'])],
            ],
            default => [ // stroke
                'points' => [$req, 'array', 'min:4', 'max:4000'], 'points.*' => ['numeric', 'between:-100000,100000'],
                'color' => [$req, Rule::in(BoardItem::COLORS)], 'width' => [$req, 'numeric', 'between:1,24'],
            ],
        };
        $valid = Validator::make($data, $rules)->validate();
        if (isset($valid['points'])) $valid['points'] = array_map(fn ($v) => round((float) $v, 1), $valid['points']);
        if (isset($valid['items'])) $valid['items'] = array_values(array_map(fn ($i) => ['t' => (string) ($i['t'] ?? ''), 'd' => (bool) ($i['d'] ?? false)], $valid['items']));
        if ($type === 'image') {
            unset($valid['url']);
            if (isset($valid['attachment_id'])) {
                // Tem que ser uma imagem enviada para este mesmo projeto
                $file = Attachment::where('project_id', $project->id)->whereKey($valid['attachment_id'])->first();
                if (! $file || ! str_starts_with((string) $file->mime_type, 'image/')) {
                    throw ValidationException::withMessages(['data.attachment_id' => 'Essa imagem não é deste projeto.']);
                }
                $valid['attachment_id'] = $file->id;
                $valid['url'] = $file->url;
            }
        }

        return $valid;
    }

    /** @return array<string, mixed> */
    private function payload(BoardItem $i): array
    {
        return [
            'id' => $i->id,
            'type' => $i->type,
            'data' => $i->data,
            'z' => $i->z,
            'author' => $i->author ? ['id' => $i->author->id, 'name' => $i->author->display_name ?: $i->author->name] : null,
        ];
    }
}
