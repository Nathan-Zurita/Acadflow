<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BoardItem;
use App\Models\Project;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Mural do projeto: qualquer membro cria, move, edita e apaga post-its e traços
 * (é um quadro de todos). Só o líder limpa o mural inteiro. As mudanças vão ao
 * vivo direto entre os navegadores; aqui elas ficam salvas.
 */
class BoardController extends Controller
{
    private const MAX_ITEMS = 600;

    public function index(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        return response()->json($project->boardItems()->with('author:id,name,display_name')->orderBy('z')->orderBy('id')->get()->map(fn (BoardItem $i) => $this->payload($i)));
    }

    public function store(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        abort_if($project->boardItems()->count() >= self::MAX_ITEMS, 422, 'O mural está cheio. Apague alguns itens para continuar.');
        $type = $request->validate(['type' => ['required', Rule::in(['note', 'stroke'])]])['type'];
        $data = $this->validData($request, $type);

        $item = $project->boardItems()->create([
            'user_id' => $request->user()->id,
            'type' => $type,
            'data' => $data,
            'z' => (int) $project->boardItems()->max('z') + 1,
        ]);

        return response()->json($this->payload($item->load('author:id,name,display_name')), 201);
    }

    /** Move / edita (os campos mandados substituem os antigos) e traz para a frente se pedido. */
    public function update(Request $request, Project $project, BoardItem $boardItem): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($boardItem->project_id === $project->id, 404);
        $data = $this->validData($request, $boardItem->type, partial: true);
        $boardItem->data = array_merge($boardItem->data, $data);
        if ($request->boolean('front')) $boardItem->z = (int) $project->boardItems()->max('z') + 1;
        $boardItem->save();

        return response()->json($this->payload($boardItem->load('author:id,name,display_name')));
    }

    public function destroy(Request $request, Project $project, BoardItem $boardItem): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($boardItem->project_id === $project->id, 404);
        $boardItem->delete();

        return response()->json(['ok' => true]);
    }

    public function clear(Request $request, Project $project): JsonResponse
    {
        $this->authorize('update', $project);
        $project->boardItems()->delete();

        return response()->json(['ok' => true]);
    }

    /** @return array<string, mixed> */
    private function validData(Request $request, string $type, bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';
        $rules = $type === 'note'
            ? [
                'data.x' => [$req, 'numeric', 'between:-100000,100000'],
                'data.y' => [$req, 'numeric', 'between:-100000,100000'],
                'data.w' => [$req, 'numeric', 'between:80,600'],
                'data.h' => [$req, 'numeric', 'between:60,600'],
                'data.color' => [$req, Rule::in(BoardItem::COLORS)],
                'data.text' => ['sometimes', 'nullable', 'string', 'max:500'],
            ]
            : [
                'data.points' => [$req, 'array', 'min:4', 'max:4000'],
                'data.points.*' => ['numeric', 'between:-100000,100000'],
                'data.color' => [$req, Rule::in(BoardItem::COLORS)],
                'data.width' => [$req, 'numeric', 'between:1,24'],
            ];
        $valid = $request->validate($rules)['data'] ?? [];
        if (isset($valid['points'])) $valid['points'] = array_map(fn ($v) => round((float) $v, 1), $valid['points']);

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
