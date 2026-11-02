<?php

namespace App\Jobs;

use App\Models\Attachment;
use App\Models\Meeting;
use App\Models\ProjectNote;
use App\Models\Task;
use App\Models\TaskComment;
use App\Models\TaskTimeLog;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Exclusão DEFINITIVA de uma conta previamente marcada com soft delete.
 *
 * O hard delete dispara os cascades de FK (tarefas, comentários, anexos,
 * reuniões, notas e projetos do usuário). Para não apagar o trabalho dos
 * colegas de grupo:
 *  - projetos dele que têm outros membros são transferidos a outro membro;
 *  - projetos só dele são apagados (com os arquivos do storage);
 *  - se ainda restar conteúdo dele em projetos de outras pessoas, a linha do
 *    usuário é mantida anonimizada (já sem e-mail/Google desde o soft delete)
 *    em vez de removida.
 */
class PurgeDeletedUser implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public readonly int $userId) {}

    public function handle(): void
    {
        $user = User::withTrashed()->find($this->userId);

        if (! $user || ! $user->trashed()) {
            return;
        }

        DB::transaction(function () use ($user): void {
            $this->handOverOrDeleteOwnedProjects($user);

            if ($this->hasContentInOtherProjects($user)) {
                $user->forceFill([
                    'name'         => 'Usuário removido',
                    'display_name' => null,
                    'avatar'       => null,
                    'password'     => null,
                ])->saveQuietly();
                $user->projects()->detach();

                return;
            }

            $user->forceDelete();
        });
    }

    private function handOverOrDeleteOwnedProjects(User $user): void
    {
        foreach ($user->ownedProjects()->get() as $project) {
            $heir = $project->members()
                ->where('users.id', '!=', $user->id)
                ->orderByRaw("CASE WHEN project_members.role = 'leader' THEN 0 ELSE 1 END")
                ->orderBy('project_members.created_at')
                ->first();

            if ($heir) {
                $project->update(['owner_id' => $heir->id]);
                $project->members()->updateExistingPivot($heir->id, ['role' => 'leader']);
                continue;
            }

            $paths = $project->attachments()->pluck('path')->all();
            $project->delete();
            if ($paths) {
                rescue(fn () => Storage::disk(config('filesystems.uploads', 'public'))->delete($paths), report: false);
            }
        }
    }

    private function hasContentInOtherProjects(User $user): bool
    {
        return Task::where('created_by', $user->id)->exists()
            || TaskComment::where('user_id', $user->id)->exists()
            || Attachment::where('uploaded_by', $user->id)->exists()
            || Meeting::where('created_by', $user->id)->exists()
            || ProjectNote::where('user_id', $user->id)->exists()
            || TaskTimeLog::where('user_id', $user->id)->exists();
    }
}
