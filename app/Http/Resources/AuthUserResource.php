<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Payload público do usuário autenticado, consumido pela SPA.
 * Mantém o mesmo formato usado historicamente + o estado de verificação.
 *
 * @mixin \App\Models\User
 */
class AuthUserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id'              => $this->id,
            'name'            => $this->name,
            'display_name'    => $this->display_name,
            'email'           => $this->email,
            'role'            => $this->role,
            'avatar'          => $this->avatar,
            'mascot'          => $this->mascot,
            'plan'            => $this->effectivePlan(),
            'plan_status'     => $this->plan_status,
            'plan_expires_at' => $this->plan_expires_at,
            // Pro sem pagar (teste de 7 dias ou meses ganhos indicando amigos)
            'free_pro'        => $this->paidPlan() === 'free' && $this->freeProSource() ? [
                'source' => $this->freeProSource(),
                'until'  => $this->freeProUntil()?->toIso8601String(),
            ] : null,
            'trial_available' => $this->canStartTrial(),
            'email_verified'  => ! is_null($this->email_verified_at),
            // Conta só com Google não tem senha: a UI pede o e-mail como confirmação.
            'has_password'    => ! is_null($this->password),
            // Termos/Privacidade mudaram desde o último aceite: a SPA pede o aceite de novo
            'terms_outdated'  => ! $this->acceptedCurrentTerms(),
            'created_at'      => $this->created_at,
        ];
    }
}
