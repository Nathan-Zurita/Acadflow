<?php

namespace App\Http\Requests\Project;

use Illuminate\Foundation\Http\FormRequest;

class StoreProjectRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        return [
            'name'        => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'category'    => ['nullable', 'string', 'max:100'],
            'status'      => ['nullable', 'in:planning,active,paused,completed,cancelled'],
            'deadline'    => ['nullable', 'date'],
            // Criar dentro da organização (o controller confere se a pessoa faz parte)
            'organization_id' => ['nullable', 'integer'],
        ];
    }
}
