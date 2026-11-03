<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Poll;
use App\Models\PollIdea;
use App\Models\PollVote;
use App\Models\Project;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Votação de ideias do projeto (as "bolhas" 3D). Qualquer membro cria uma
 * votação, manda ideias e distribui até 3 votos (clicar de novo tira o voto).
 * Quem criou a votação, ou um líder, encerra: vence a ideia mais votada
 * (no empate, a que chegou primeiro).
 */
class PollController extends Controller
{
    private const MAX_IDEAS = 30;

    public function index(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        $polls = $project->polls()->latest()->limit(20)->get();

        return response()->json($polls->map(fn (Poll $p) => $this->payload($p, $request->user(), $project)));
    }

    public function store(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        $data = $request->validate(['title' => ['required', 'string', 'min:3', 'max:120']]);
        $limit = $project->pollsLimit();
        abort_if($limit !== null && $project->polls()->count() >= $limit, 422,
            "No plano Gratuito o grupo cria até {$limit} votações. Com o Pro, são ilimitadas.");
        $poll =$project->polls()->create(['title' => trim($data['title']), 'created_by' => $request->user()->id]);

        return response()->json($this->payload($poll, $request->user(), $project), 201);
    }

    public function addIdea(Request $request, Project $project, Poll $poll): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($poll->isOpen(), 422, 'Essa votação já foi encerrada.');
        $data = $request->validate(['text' => ['required', 'string', 'min:1', 'max:120']]);
        abort_if($poll->ideas()->count() >= self::MAX_IDEAS, 422, 'Essa votação já tem ideias demais.');
        $poll->ideas()->create(['text' => trim($data['text']), 'user_id' => $request->user()->id]);

        return response()->json($this->payload($poll, $request->user(), $project), 201);
    }

    public function destroyIdea(Request $request, Project $project, Poll $poll, PollIdea $idea): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($poll->isOpen(), 422, 'Essa votação já foi encerrada.');
        abort_unless($idea->user_id === $request->user()->id || $request->user()->can('update', $project), 403);
        $idea->delete();

        return response()->json($this->payload($poll, $request->user(), $project));
    }

    /** Dá ou tira o voto nessa ideia. */
    public function vote(Request $request, Project $project, Poll $poll, PollIdea $idea): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($poll->isOpen(), 422, 'Essa votação já foi encerrada.');
        $user = $request->user();

        DB::transaction(function () use ($poll, $idea, $user) {
            $existing = PollVote::where('poll_idea_id', $idea->id)->where('user_id', $user->id)->first();
            if ($existing) {
                $existing->delete();
                return;
            }
            $used = PollVote::whereIn('poll_idea_id', $poll->ideas()->select('id'))->where('user_id', $user->id)->lockForUpdate()->count();
            abort_if($used >= Poll::VOTES_PER_MEMBER, 422, 'Você já usou seus '.Poll::VOTES_PER_MEMBER.' votos. Tire um voto para mudar.');
            PollVote::create(['poll_idea_id' => $idea->id, 'user_id' => $user->id]);
        });

        return response()->json($this->payload($poll, $user, $project));
    }

    public function close(Request $request, Project $project, Poll $poll): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($this->canManage($poll, $request->user(), $project), 403);
        abort_unless($poll->isOpen(), 422, 'Essa votação já foi encerrada.');

        $winner = $poll->ideas()->withCount('votes')->orderByDesc('votes_count')->orderBy('id')->first();
        $poll->update(['closed_at' => now(), 'winner_id' => $winner?->id]);

        return response()->json($this->payload($poll, $request->user(), $project));
    }

    public function destroy(Request $request, Project $project, Poll $poll): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($this->canManage($poll, $request->user(), $project), 403);
        $poll->delete();

        return response()->json(['ok' => true]);
    }

    private function canManage(Poll $poll, User $user, Project $project): bool
    {
        return $poll->created_by === $user->id || $user->can('update', $project);
    }

    /** @return array<string, mixed> */
    private function payload(Poll $poll, User $user, Project $project): array
    {
        $poll->load(['creator:id,name,display_name', 'ideas' => fn ($q) => $q->with('author:id,name,display_name')->withCount('votes')->orderBy('id')]);
        $mine = PollVote::whereIn('poll_idea_id', $poll->ideas->pluck('id'))->where('user_id', $user->id)->pluck('poll_idea_id')->all();
        $leader = $user->can('update', $project);
        $name = fn (?User $u) => $u ? ($u->display_name ?: $u->name) : null;

        return [
            'id' => $poll->id,
            'title' => $poll->title,
            'creator' => $name($poll->creator),
            'closed_at' => $poll->closed_at?->toIso8601String(),
            'winner_id' => $poll->winner_id,
            'can_manage' => $poll->created_by === $user->id || $leader,
            'votes_left' => Poll::VOTES_PER_MEMBER - count($mine),
            'ideas' => $poll->ideas->map(fn (PollIdea $i) => [
                'id' => $i->id,
                'text' => $i->text,
                'author' => $name($i->author),
                'votes' => $i->votes_count,
                'mine' => in_array($i->id, $mine, true),
                'can_delete' => $poll->isOpen() && ($i->user_id === $user->id || $leader),
            ])->values(),
        ];
    }
}
