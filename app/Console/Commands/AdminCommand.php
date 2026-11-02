<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;

/**
 * Dá acesso de administrador (role=admin, plano Ultra ativo) por e-mail.
 *
 *   php artisan app:admin                → promove os e-mails de ADMIN_EMAILS que já têm conta confirmada
 *   php artisan app:admin voce@email.com → promove essa conta; se ela não existir, cria
 *                                          (a senha é digitada no terminal, sem aparecer na tela)
 */
class AdminCommand extends Command
{
    protected $signature = 'app:admin {email? : E-mail da conta}';

    protected $description = 'Dá acesso de administrador (plano Ultra) a uma conta ou aos e-mails de ADMIN_EMAILS.';

    public function handle(): int
    {
        $email = $this->argument('email');

        if (! $email) {
            foreach (config('app.admin_emails', []) as $listed) {
                $user = User::where('email', $listed)->whereNotNull('email_verified_at')->first();
                $user ? $this->promote($user) : $this->line("· {$listed}: ainda sem conta confirmada (vira admin ao confirmar).");
            }

            return self::SUCCESS;
        }

        $email = strtolower(trim($email));
        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->error('E-mail inválido.');

            return self::FAILURE;
        }

        $user = User::where('email', $email)->first();

        if (! $user) {
            $name = $this->ask('Nome', 'Administrador');
            $password = (string) $this->secret('Senha (mínimo 8 caracteres)');
            if (mb_strlen($password) < 8 || $password !== (string) $this->secret('Repita a senha')) {
                $this->error('Senha curta ou diferente na confirmação. Nada foi criado.');

                return self::FAILURE;
            }

            $user = User::create(['name' => $name, 'email' => $email, 'password' => $password, 'role' => 'member']);
            $user->forceFill(['email_verified_at' => now()])->save();
        }

        $this->promote($user);

        return self::SUCCESS;
    }

    private function promote(User $user): void
    {
        $user->forceFill([
            'role'            => 'admin',
            'plan'            => 'ultra',
            'plan_status'     => 'active',
            'plan_cycle'      => 'annual',
            'email_verified_at' => $user->email_verified_at ?? now(),
        ])->save();

        $this->info("✓ {$user->email} agora é administrador (plano Ultra liberado).");
    }
}
