<?php

namespace App\Http\Controllers;

use App\Models\Project;
use App\Models\ProjectInvitation;
use App\Models\ProjectInviteToken;
use App\Models\User;
use App\Services\OgImage;
use Illuminate\Http\Response;
use Inertia\Inertia;
use Inertia\Response as InertiaResponse;

/**
 * Prévias de link (Open Graph). O WhatsApp e companhia não rodam JavaScript:
 * leem só as meta tags do HTML. Então o link de convite já sai do servidor com
 * título, descrição e uma imagem com o projeto, o progresso e os membros.
 * Mostra o mesmo que /api/invite/{token} já mostra (nada de e-mail).
 */
class OgController extends Controller
{
    /** A página do convite (o app Vue de sempre) com as meta tags do projeto. */
    public function invitePage(string $token): InertiaResponse
    {
        $page = Inertia::render('App');
        if (! $invite = $this->findInvite($token)) return $page;

        [$project, $inviter] = $invite;
        $who = $inviter ? (strtok(trim($inviter->display_name ?: $inviter->name), ' ') ?: 'Alguém') : 'Você';
        $members = $project->members()->count();

        return $page->withViewData(['og' => [
            'title' => "Convite para o grupo: {$project->name}",
            'description' => ($inviter ? "{$who} te chamou para o grupo no AcadFlow." : 'Você foi chamado para o grupo no AcadFlow.')
                ." {$members} ".($members === 1 ? 'membro' : 'membros')." · {$project->progress}% concluído.",
            'image' => route('og.invite', ['token' => $token]),
            'url' => url("/invite/{$token}"),
        ]]);
    }

    public function inviteImage(string $token, OgImage $og): Response
    {
        if (! $invite = $this->findInvite($token)) return $this->siteImage($og);

        [$project, $inviter] = $invite;
        $names = $project->members()->limit(5)->pluck('name');
        $png = $og->invite(
            $project->name,
            $inviter ? ($inviter->display_name ?: $inviter->name) : null,
            $project->members()->count(),
            (int) $project->progress,
            $names->map(fn ($n) => mb_substr(trim((string) $n), 0, 1))->all(),
        );

        return $this->png($png, 600);
    }

    public function siteImage(OgImage $og): Response
    {
        return $this->png($og->site(), 86400);
    }

    /** @return array{0: Project, 1: ?User}|null */
    private function findInvite(string $token): ?array
    {
        $link = ProjectInviteToken::with(['project', 'creator'])->where('token', $token)->first();
        if ($link && $link->isValid() && $link->project) return [$link->project, $link->creator];

        $inv = ProjectInvitation::with(['project', 'invitedByUser'])->where('token', $token)->first();
        if ($inv && $inv->isValid() && $inv->project) return [$inv->project, $inv->invitedByUser];

        return null;
    }

    private function png(string $bytes, int $maxAge): Response
    {
        return response($bytes, 200, [
            'Content-Type' => 'image/png',
            'Cache-Control' => "public, max-age={$maxAge}",
        ]);
    }
}
