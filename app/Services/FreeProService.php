<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Str;

/**
 * Pro sem pagar: o teste grátis de 7 dias (uma vez por conta) e o "Indique e
 * ganhe" (1 mês de Pro para quem indicou, quando o amigo confirma o e-mail).
 * Não mexe na assinatura do Asaas.
 */
class FreeProService
{
    public const TRIAL_DAYS = 7;

    /** Teto de meses ganhos indicando amigos. */
    public const MAX_REWARDS = 12;

    public function __construct(private readonly NotificationService $notifications) {}

    public function startTrial(User $user): bool
    {
        if (! $user->canStartTrial()) {
            return false;
        }

        $user->forceFill(['trial_ends_at' => now()->addDays(self::TRIAL_DAYS)])->save();

        return true;
    }

    /** Código do link de convite (criado na primeira vez que é pedido). */
    public function codeFor(User $user): string
    {
        if (! $user->referral_code) {
            do {
                $code = Str::upper(Str::random(8));
            } while (preg_match('/[0O1IL]/', $code) || User::where('referral_code', $code)->exists());
            $user->forceFill(['referral_code' => $code])->save();
        }

        return $user->referral_code;
    }

    /** Liga a conta nova a quem mandou o convite (só uma vez, nunca a si mesma). */
    public function attachReferrer(User $user, ?string $code): void
    {
        $code = Str::upper(trim((string) $code));
        if ($user->referred_by || ! preg_match('/^[A-Z0-9]{4,16}$/', $code)) {
            return;
        }

        $referrer = User::where('referral_code', $code)->first();
        if ($referrer && $referrer->id !== $user->id) {
            $user->forceFill(['referred_by' => $referrer->id])->save();
        }
    }

    /** O amigo confirmou o e-mail: quem indicou ganha 1 mês de Pro. */
    public function rewardReferrer(User $user): void
    {
        if (! $user->referred_by || $user->referral_rewarded_at || ! $user->hasVerifiedEmail()) {
            return;
        }

        $user->forceFill(['referral_rewarded_at' => now()])->save();

        $referrer = User::find($user->referred_by);
        if (! $referrer || $this->rewardsOf($referrer) > self::MAX_REWARDS) {
            return;
        }

        // Soma depois do que já tinha (teste ou meses anteriores), sem desperdiçar dias.
        $from = max(now(), $referrer->bonus_pro_until ?? now(), $referrer->trial_ends_at ?? now());
        $referrer->forceFill(['bonus_pro_until' => $from->copy()->addMonth()])->save();

        $this->notifications->notify($referrer, 'referral_reward', 'Você ganhou 1 mês de Pro',
            "{$user->name} entrou no AcadFlow pelo seu convite. O mês de Pro já está valendo.",
            []);
    }

    /** Amigos que entraram pelo convite e já contaram. */
    public function rewardsOf(User $user): int
    {
        return User::where('referred_by', $user->id)->whereNotNull('referral_rewarded_at')->count();
    }
}
