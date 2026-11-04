<?php

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as GoogleUser;

function fakeGoogleUser(string $email): void
{
    $g = (new GoogleUser())->map(['id' => 'g-123', 'name' => 'Vítima', 'email' => $email, 'avatar' => null]);
    Socialite::shouldReceive('driver->user')->andReturn($g);
}

test('google login takes over an unverified squatted account safely', function () {
    // Atacante cadastrou o e-mail da vítima, não verificou e ficou logado.
    $squatted = User::factory()->unverified()->create([
        'email' => 'vitima@gmail.com', 'password' => Hash::make('senha-do-atacante'),
    ]);
    DB::table('sessions')->insert([
        'id' => 'sess-atacante', 'user_id' => $squatted->id, 'ip_address' => '1.1.1.1',
        'user_agent' => 'x', 'payload' => '', 'last_activity' => time(),
    ]);
    $oldRemember = $squatted->remember_token;

    fakeGoogleUser('vitima@gmail.com');
    $this->get('/api/auth/google/callback')->assertRedirect('/');

    $fresh = $squatted->fresh();
    expect($fresh->hasVerifiedEmail())->toBeTrue()
        ->and($fresh->password)->toBeNull()
        ->and($fresh->remember_token)->not->toBe($oldRemember)
        ->and(DB::table('sessions')->where('id', 'sess-atacante')->exists())->toBeFalse();
});

test('google login keeps password of an already verified account', function () {
    $user = User::factory()->create(['email' => 'dono@gmail.com', 'password' => Hash::make('minha-senha')]);

    fakeGoogleUser('dono@gmail.com');
    $this->get('/api/auth/google/callback')->assertRedirect('/');

    expect(Hash::check('minha-senha', $user->fresh()->password))->toBeTrue();
});

test('google-only user can delete the account by confirming the email', function () {
    $user = User::factory()->create(['email' => 'so-google@gmail.com', 'password' => null]);

    $this->actingAs($user)->deleteJson('/api/auth/account', ['confirm_email' => 'outro@gmail.com'])
        ->assertStatus(422);
    $this->actingAs($user)->deleteJson('/api/auth/account', ['confirm_email' => 'so-google@gmail.com'])
        ->assertSuccessful();

    expect(User::withTrashed()->find($user->id)->trashed())->toBeTrue();
});

test('google login returns to the invite link it started from', function () {
    $this->get('/api/auth/google/redirect?redirect=/invite/abc123');
    fakeGoogleUser('convidado@gmail.com');

    $this->get('/api/auth/google/callback')->assertRedirect('/invite/abc123?bemvindo=1'); // conta nova: conta o cadastro
});

test('google login ignores external redirect targets', function () {
    $this->get('/api/auth/google/redirect?redirect=//evil.com');
    fakeGoogleUser('alguem@gmail.com');

    $this->get('/api/auth/google/callback')->assertRedirect('/?bemvindo=1');
});

test('new google account starts verified and needs no email code', function () {
    fakeGoogleUser('novo@gmail.com');

    $this->get('/api/auth/google/callback')->assertRedirect('/?bemvindo=1');

    // email_verified_at não é "fillable": com create() ele era descartado em silêncio
    // e a conta caía na tela do código sem nenhum código enviado.
    $user = User::where('email', 'novo@gmail.com')->first();
    expect($user->hasVerifiedEmail())->toBeTrue();

    $this->getJson('/api/dashboard')->assertOk();
});
