<?php

namespace App\Http\Controllers\Api\Auth;

use App\Events\Auth\UserRegistered;
use App\Http\Controllers\Api\Auth\Concerns\RespondsWithUser;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\RegisterRequest;
use App\Models\User;
use App\Services\Auth\EmailVerificationService;
use App\Services\AvatarService;
use App\Services\FreeProService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Auth;

class RegisteredUserController extends Controller
{
    use RespondsWithUser;

    public function __construct(
        private readonly EmailVerificationService $verification,
        private readonly AvatarService $avatars,
        private readonly FreeProService $freePro,
    ) {}

    public function store(RegisterRequest $request): JsonResponse
    {
        $user = User::create([
            'name'     => $request->string('name'),
            'email'    => $request->string('email'),
            'password' => $request->string('password'), // cast 'hashed' aplica o hash
            'role'     => 'member',
            'avatar'   => $request->hasFile('avatar')
                ? $this->avatars->store($request->file('avatar'))
                : null,
        ]);

        // Prova do aceite dos Termos e da Privacidade (data e versão)
        $user->acceptTerms();

        // Conta nova começa com 7 dias de Pro; quem convidou ganha quando o e-mail for confirmado.
        $this->freePro->attachReferrer($user, $request->input('ref'));
        $this->freePro->startTrial($user);

        event(new UserRegistered($user));

        // Inicia a sessão já autenticada, mas o acesso ao app fica bloqueado
        // pelo middleware 'verified' até a confirmação do e-mail por código.
        Auth::guard('web')->login($user);
        $request->session()->regenerate();
        $user->recordLogin($request->ip());

        $this->verification->send($user);

        return $this->userResponse($user, 201);
    }
}
