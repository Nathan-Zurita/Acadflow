<?php

namespace App\Http\Controllers\Api\Auth;

use App\Events\Auth\UserRegistered;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Auth\SessionService;
use App\Services\FreeProService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Socialite\Facades\Socialite;

/**
 * Login com Google via sessão/cookie. Registrado no grupo `web` (sessão + CSRF
 * state), portanto usa o fluxo COM proteção de state (sem `stateless()`) e sem
 * trafegar token na URL — após o callback o usuário entra pela sessão.
 */
class GoogleAuthController extends Controller
{
    public function redirect(Request $request): RedirectResponse
    {
        // Guarda o destino pós-login (ex.: link de convite). Só caminhos
        // internos, para não virar um redirecionamento aberto.
        $target = (string) $request->query('redirect', '');
        if (str_starts_with($target, '/') && ! str_starts_with($target, '//') && ! str_contains($target, '\\')) {
            $request->session()->put('auth.google_redirect', $target);
        } else {
            $request->session()->forget('auth.google_redirect');
        }
        // Código de quem convidou ("Indique e ganhe"), para quando a conta for criada agora.
        $request->session()->put('auth.referral', substr((string) $request->query('ref', ''), 0, 16));

        return Socialite::driver('google')->redirect();
    }

    public function callback(Request $request): RedirectResponse
    {
        try {
            $googleUser = Socialite::driver('google')->user();
        } catch (\Throwable $e) {
            return redirect('/login?error=google');
        }

        $user = User::where('google_id', $googleUser->getId())->first()
            ?? User::where('email', $googleUser->getEmail())->first();

        $isNew = ! $user;
        if ($isNew) {
            // forceCreate: email_verified_at não é "fillable" e o create() o descartava
            // em silêncio — a conta caía na tela do código sem nenhum código enviado.
            $user = User::forceCreate([
                'name' => $googleUser->getName() ?: ($googleUser->getNickname() ?: 'Usuário'),
                'email' => $googleUser->getEmail(),
                'google_id' => $googleUser->getId(),
                'avatar' => $googleUser->getAvatar(),
                'password' => null,
                'role' => 'member',
                'email_verified_at' => now(), // Google já garante o e-mail
            ]);

            event(new UserRegistered($user));

            // Conta nova: 7 dias de Pro, e quem convidou já ganha (o e-mail vem confirmado).
            $freePro = app(FreeProService::class);
            $freePro->attachReferrer($user, $request->session()->pull('auth.referral'));
            $freePro->startTrial($user);
            $freePro->rewardReferrer($user);
        } else {
            // Vincula o Google a uma conta existente com o mesmo e-mail.
            $updates = [];
            if (! $user->google_id) {
                $updates['google_id'] = $googleUser->getId();
            }
            if (! $user->avatar && $googleUser->getAvatar()) {
                $updates['avatar'] = $googleUser->getAvatar();
            }
            $wasUnverified = ! $user->hasVerifiedEmail();
            if ($wasUnverified) {
                $updates['email_verified_at'] = now();
                // Conta não verificada com este e-mail: quem a criou nunca provou
                // ser dono do endereço (o Google acabou de provar). Descarta a
                // senha e as sessões dela para impedir sequestro da conta.
                $updates['password'] = null;
            }
            if ($updates) {
                $user->forceFill($updates)->save();
            }
            if ($wasUnverified) {
                app(SessionService::class)->destroyAll($user);
                $user->tokens()->delete();
            }
        }

        Auth::guard('web')->login($user, remember: true);
        $request->session()->regenerate();
        $user->recordLogin($request->ip());

        // O tipo da conversão viaja uma vez pela sessão, não pela URL, e não
        // contém usuário nem outro dado pessoal.
        $to = $request->session()->pull('auth.google_redirect', '/');
        $request->session()->flash('analytics.auth_event', $isNew ? 'sign_up' : 'login');

        return redirect($isNew ? $to.(str_contains($to, '?') ? '&' : '?').'bemvindo=1' : $to);
    }
}
