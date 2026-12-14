<?php

namespace App\Notifications\Organizations;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * E-mail de convite para a organização (Business). Vai para qualquer e-mail,
 * tenha a pessoa conta no AcadFlow ou não (envio "on-demand").
 * Disparado por App\Http\Controllers\Api\OrganizationInvitationController.
 */
class OrganizationInvitationNotification extends Notification
{
    public function __construct(
        public readonly string $organizationName,
        public readonly string $inviterName,
        public readonly string $role,
        public readonly string $token,
        public readonly int $daysValid,
    ) {}

    /** @return array<int, string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject("Convite para a organização {$this->organizationName} no AcadFlow")
            ->markdown('emails.organization-invitation', [
                'organization' => $this->organizationName,
                'inviter'      => $this->inviterName,
                'role'         => $this->role === 'admin' ? 'administrador' : 'membro',
                'days'         => $this->daysValid,
                'url'          => rtrim(config('app.url'), '/') . '/convite/organizacao/' . $this->token,
            ]);
    }
}
