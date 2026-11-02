<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DeleteAccountRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        // Conta só com Google (sem senha) confirma digitando o próprio e-mail.
        if ($this->user()->password === null) {
            return [
                'confirm_email' => ['required', 'string', Rule::in([$this->user()->email])],
            ];
        }

        return [
            'current_password' => ['required', 'string', 'current_password'],
        ];
    }

    public function messages(): array
    {
        return [
            'current_password.current_password' => 'A senha está incorreta.',
            'confirm_email.in'                   => 'O e-mail digitado não confere com o da sua conta.',
        ];
    }
}
