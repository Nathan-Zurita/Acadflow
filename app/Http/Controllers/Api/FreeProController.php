<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AuthUserResource;
use App\Models\User;
use App\Services\FreeProService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Teste grátis do Pro e "Indique e ganhe". */
class FreeProController extends Controller
{
    public function __construct(private readonly FreeProService $freePro) {}

    /** Quem já tinha conta antes do teste automático começa os 7 dias por aqui. */
    public function startTrial(Request $request): JsonResponse
    {
        abort_unless($this->freePro->startTrial($request->user()), 422, 'O teste grátis só pode ser usado uma vez por conta, e sem assinatura ativa.');

        return response()->json(['user' => new AuthUserResource($request->user()->fresh())]);
    }

    public function referrals(Request $request): JsonResponse
    {
        $user = $request->user();
        $code = $this->freePro->codeFor($user);
        $earned = $this->freePro->rewardsOf($user);

        return response()->json([
            'code' => $code,
            'link' => url('/register?ref='.$code),
            'earned_months' => min($earned, FreeProService::MAX_REWARDS),
            'max_months' => FreeProService::MAX_REWARDS,
            // Criaram a conta pelo link, mas ainda não confirmaram o e-mail.
            'waiting' => User::where('referred_by', $user->id)->whereNull('referral_rewarded_at')->count(),
            'bonus_until' => $user->bonus_pro_until?->isFuture() ? $user->bonus_pro_until->toIso8601String() : null,
        ]);
    }
}
