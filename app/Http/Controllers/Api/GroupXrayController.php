<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Services\GroupContribution;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** "Raio-X do grupo": quanto cada membro contribuiu para o projeto. */
class GroupXrayController extends Controller
{
    public function __invoke(Request $request, Project $project, GroupContribution $contribution): JsonResponse
    {
        $this->authorize('view', $project);

        return response()->json($contribution->for($project));
    }
}
