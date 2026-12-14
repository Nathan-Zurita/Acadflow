<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\User;
use App\Notifications\Organizations\OrganizationInvitationNotification;
use App\Services\NotificationService;
use App\Services\OrganizationService;
use App\Services\ProjectService;
use App\Support\SafeNotify;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\Rule;

/**
 * Convites para a organização (Business).
 *
 * - Por e-mail: o dono ou um admin convida; só a conta com aquele e-mail aceita.
 *   Cada convite aberto reserva uma vaga até ser aceito, cancelado ou vencer.
 * - Por link: qualquer pessoa com o link entra como membro, enquanto houver vaga.
 *
 * O mesmo endereço (/convite/organizacao/{token}) serve aos dois.
 */
class OrganizationInvitationController extends Controller
{
    private const MAX_PER_REQUEST = 50;

    public function __construct(
        private OrganizationService $organizations,
        private NotificationService $notifications,
        private ProjectService $projects,
    ) {}

    /** GET /organization/invitations — convites em aberto. */
    public function index(Request $request): JsonResponse
    {
        $org = $this->managedOrganization($request);

        $list = $org->invitations()->with('inviter:id,name,display_name')->latest()->get()->map(fn (OrganizationInvitation $i) => [
            'id' => $i->id,
            'email' => $i->email,
            'role' => $i->role,
            'expires_at' => $i->expires_at->toIso8601String(),
            'expired' => ! $i->isValid(),
            'invited_by' => $i->inviter ? ($i->inviter->display_name ?: $i->inviter->name) : null,
            'created_at' => $i->created_at?->toIso8601String(),
        ]);

        return response()->json(['invitations' => $list]);
    }

    /**
     * POST /organization/invitations — convida uma lista de e-mails.
     * Quem já está na organização é pulado; convite que já existia é reenviado.
     */
    public function store(Request $request): JsonResponse
    {
        $org = $this->managedOrganization($request);
        $data = $request->validate([
            'emails' => ['required', 'array', 'min:1', 'max:' . self::MAX_PER_REQUEST],
            'emails.*' => ['required', 'string', 'email:rfc', 'max:255'],
            'role' => ['nullable', Rule::in([Organization::ROLE_ADMIN, Organization::ROLE_MEMBER])],
        ], [
            'emails.*.email' => 'Confira os e-mails: ":input" não é um e-mail válido.',
            'emails.max' => 'Dá para convidar até ' . self::MAX_PER_REQUEST . ' pessoas de uma vez.',
        ]);

        if (! $org->isBusiness()) {
            return response()->json(['message' => 'O plano Business da organização não está ativo. Reative para convidar pessoas.'], 403);
        }

        $role = $data['role'] ?? Organization::ROLE_MEMBER;
        $emails = collect($data['emails'])->map(fn ($e) => mb_strtolower(trim($e)))->unique()->values();

        $memberEmails = $org->members()->pluck('email')->map(fn ($e) => mb_strtolower($e))->flip();
        $pending = $org->invitations()->get()->keyBy(fn ($i) => mb_strtolower($i->email));
        $users = User::whereIn(DB::raw('LOWER(email)'), $emails)->get()->keyBy(fn ($u) => mb_strtolower($u->email));

        $skipped = [];
        $toSend = [];
        foreach ($emails as $email) {
            if (isset($memberEmails[$email])) {
                $skipped[] = ['email' => $email, 'reason' => 'Já faz parte da organização.'];
                continue;
            }
            $existing = $users->get($email);
            if ($existing && ($other = $existing->organization()) && $other->id !== $org->id) {
                $skipped[] = ['email' => $email, 'reason' => 'Já faz parte de outra organização.'];
                continue;
            }
            $toSend[] = $email;
        }

        // Vagas: convites novos (os reenviados já tinham a vaga reservada, se ainda valiam)
        $new = collect($toSend)->filter(fn ($e) => ! ($pending->get($e)?->isValid()))->count();
        $left = $org->seatsLeft();
        if ($left !== null && $new > $left) {
            return response()->json([
                'message' => $left === 0
                    ? 'Todas as vagas da organização estão ocupadas (pessoas e convites em aberto).'
                    : "Só há {$left} " . ($left === 1 ? 'vaga livre' : 'vagas livres') . ' na organização. Convide menos pessoas ou cancele convites em aberto.',
                'limit_reached' => 'seats',
            ], 422);
        }

        $inviter = $request->user();
        $sent = [];
        $resent = [];
        foreach ($toSend as $i => $email) {
            $invitation = $pending->get($email) ?? new OrganizationInvitation(['organization_id' => $org->id, 'email' => $email]);
            $wasPending = $invitation->exists;
            $invitation->role = $role;
            $invitation->invited_by = $inviter->id;
            $token = $invitation->refreshToken();
            $invitation->save();

            if ($i > 0) SafeNotify::pace();
            $this->send($org, $invitation, $token, $inviter, $users->get($email));
            if ($wasPending) $resent[] = $email; else $sent[] = $email;
        }

        if ($sent || $resent) {
            $org->audit($inviter, 'invitations.sent', ['emails' => [...$sent, ...$resent], 'role' => $role]);
        }

        return response()->json(['sent' => $sent, 'resent' => $resent, 'skipped' => $skipped], 201);
    }

    /** POST /organization/invitations/{invitation}/resend — novo link e mais 7 dias. */
    public function resend(Request $request, OrganizationInvitation $invitation): JsonResponse
    {
        $org = $this->managedOrganization($request);
        abort_unless($invitation->organization_id === $org->id, 404);

        if (! $org->isBusiness()) {
            return response()->json(['message' => 'O plano Business da organização não está ativo. Reative para convidar pessoas.'], 403);
        }
        if (! $invitation->isValid() && ($left = $org->seatsLeft()) !== null && $left < 1) {
            return response()->json(['message' => 'Não há vaga livre para reabrir este convite.', 'limit_reached' => 'seats'], 422);
        }

        $token = $invitation->refreshToken();
        $invitation->invited_by = $request->user()->id;
        $invitation->save();
        $this->send($org, $invitation, $token, $request->user(), User::whereRaw('LOWER(email) = ?', [mb_strtolower($invitation->email)])->first());
        $org->audit($request->user(), 'invitation.resent', ['email' => $invitation->email]);

        return response()->json(['expires_at' => $invitation->expires_at->toIso8601String()]);
    }

    /** DELETE /organization/invitations/{invitation} — cancela (libera a vaga). */
    public function destroy(Request $request, OrganizationInvitation $invitation): JsonResponse
    {
        $org = $this->managedOrganization($request);
        abort_unless($invitation->organization_id === $org->id, 404);
        $invitation->delete();
        $org->audit($request->user(), 'invitation.canceled', ['email' => $invitation->email]);

        return response()->json(null, 204);
    }

    /** GET /org-invite/{token} — prévia do convite (pública). */
    public function info(string $token): JsonResponse
    {
        [$org, $invitation] = $this->resolve($token);
        if (! $org) {
            return response()->json(['message' => 'Este convite expirou ou não existe mais.'], 404);
        }

        $inviter = $invitation?->inviter ?? $org->owner;

        return response()->json([
            'kind' => $invitation ? 'email' : 'link',
            'organization' => ['name' => $org->name, 'members_count' => $org->memberships()->count()],
            'role' => $invitation?->role ?? Organization::ROLE_MEMBER,
            'email_hint' => $invitation ? $this->maskEmail($invitation->email) : null,
            'invited_by' => $inviter ? ['name' => $inviter->display_name ?: $inviter->name, 'avatar' => $inviter->avatar] : null,
            'expires_at' => $invitation?->expires_at->toIso8601String(),
        ]);
    }

    /** POST /org-invite/{token}/accept — entra na organização. */
    public function accept(Request $request, string $token): JsonResponse
    {
        $user = $request->user();
        [$org, $invitation] = $this->resolve($token);
        if (! $org) {
            return response()->json(['message' => 'Este convite expirou ou não existe mais.'], 404);
        }

        $current = $user->organization();
        if ($current && $current->id === $org->id) {
            return response()->json(['already_member' => true, 'organization' => ['id' => $org->id, 'name' => $org->name]]);
        }
        if ($current) {
            return response()->json(['message' => "Você já faz parte da organização \"{$current->name}\". Saia dela antes de entrar em outra."], 422);
        }
        if ($invitation && mb_strtolower($invitation->email) !== mb_strtolower($user->email)) {
            return response()->json([
                'message' => 'Este convite foi enviado para outro e-mail. Entre com a conta desse e-mail.',
                'wrong_account' => true,
            ], 403);
        }
        if (! $org->isBusiness()) {
            return response()->json(['message' => 'Esta organização está com o plano inativo no momento. Fale com quem convidou você.'], 422);
        }

        // Convite por e-mail já reservou a vaga; pelo link, precisa haver uma livre
        $limit = $org->seatLimit();
        $full = $invitation
            ? ($limit !== null && $org->memberships()->count() >= $limit)
            : ($org->seatsLeft() === 0);
        if ($full) {
            return response()->json(['message' => 'A organização não tem vagas livres. Fale com quem convidou você.', 'limit_reached' => 'seats'], 422);
        }

        $role = $invitation?->role ?? Organization::ROLE_MEMBER;
        $this->organizations->addMember($org, $user, $role);
        $invitation?->delete();
        $org->audit($user, 'member.joined', ['via' => $invitation ? 'email' : 'link', 'role' => $role]);

        $name = $user->display_name ?: $user->name;
        $this->notifications->notify($invitation?->invited_by ?? $org->owner_id, 'organization_joined', 'Nova pessoa na organização',
            "{$name} entrou na organização \"{$org->name}\".", ['url' => '/organizacao']);
        $this->projects->broadcastDashboardStaleForUsers([$user->id]);

        return response()->json(['organization' => ['id' => $org->id, 'name' => $org->name], 'role' => $role]);
    }

    /** POST /org-invite/{token}/decline — recusa um convite por e-mail. */
    public function decline(Request $request, string $token): JsonResponse
    {
        $invitation = OrganizationInvitation::findByToken($token);
        if (! $invitation || mb_strtolower($invitation->email) !== mb_strtolower($request->user()->email)) {
            return response()->json(['message' => 'Convite não encontrado.'], 404);
        }

        $org = $invitation->organization;
        $invitation->delete();
        $org->audit($request->user(), 'invitation.declined', ['email' => $invitation->email]);
        $name = $request->user()->display_name ?: $request->user()->name;
        $this->notifications->notify($invitation->invited_by ?? $org->owner_id, 'organization_declined', 'Convite recusado',
            "{$name} recusou o convite para a organização \"{$org->name}\".", ['url' => '/organizacao']);

        return response()->json(null, 204);
    }

    /* ── Apoio ───────────────────────────────────────────────── */

    /** @return array{0: ?Organization, 1: ?OrganizationInvitation} */
    private function resolve(string $token): array
    {
        if (strlen($token) < 20 || strlen($token) > 80) {
            return [null, null];
        }
        $invitation = OrganizationInvitation::findByToken($token);
        if ($invitation) {
            return $invitation->isValid() ? [$invitation->organization, $invitation] : [null, null];
        }

        return [Organization::where('invite_token', $token)->first(), null];
    }

    private function send(Organization $org, OrganizationInvitation $invitation, string $token, User $inviter, ?User $existing): void
    {
        $inviterName = $inviter->display_name ?: $inviter->name;

        SafeNotify::attempt(
            fn () => Notification::route('mail', $invitation->email)->notify(new OrganizationInvitationNotification(
                $org->name, $inviterName, $invitation->role, $token, OrganizationInvitation::DAYS_VALID,
            )),
            'organization_invitation_email',
        );

        // Quem já tem conta também vê o convite no sino
        if ($existing) {
            $this->notifications->notify($existing, 'organization_invitation', 'Convite para organização',
                "{$inviterName} convidou você para a organização \"{$org->name}\".",
                ['url' => '/convite/organizacao/' . $token]);
        }
    }

    private function maskEmail(string $email): string
    {
        [$user, $domain] = array_pad(explode('@', $email, 2), 2, '');
        $visible = mb_substr($user, 0, min(2, max(1, mb_strlen($user) - 1)));

        return $visible . str_repeat('•', max(1, mb_strlen($user) - mb_strlen($visible))) . '@' . $domain;
    }

    private function managedOrganization(Request $request): Organization
    {
        $org = $request->user()->organization();
        abort_unless($org, 404, 'Você não faz parte de uma organização.');
        abort_unless($org->isManager($request->user()), 403, 'Só o dono e os administradores da organização podem convidar pessoas.');

        return $org;
    }
}
