<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AuthUserResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Dados de quem vende/controla os dados (rodapé e documentos) e o aceite dos Termos. */
class LegalController extends Controller
{
    /** GET /api/public/legal */
    public function info(): JsonResponse
    {
        return response()->json([
            'provider_name'     => config('legal.provider_name') ?: null,
            'provider_document' => config('legal.provider_document') ?: null,
            'provider_address'  => config('legal.provider_address') ?: null,
            'support_email'     => config('legal.support_email'),
            'privacy_email'     => config('legal.privacy_email'),
            'terms_version'     => config('legal.terms_version'),
            'withdrawal_days'   => (int) config('legal.withdrawal_days'),
        ]);
    }

    /** POST /api/account/terms — aceita a versão atual dos Termos e da Privacidade. */
    public function accept(Request $request): JsonResponse
    {
        $request->validate(['accept' => ['accepted']], ['accept.accepted' => 'Marque que você leu e aceita os Termos e a Política de Privacidade.']);
        $request->user()->acceptTerms();

        return response()->json(['user' => AuthUserResource::make($request->user()->fresh())]);
    }
}
