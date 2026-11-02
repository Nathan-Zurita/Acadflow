<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AchievementService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AchievementController extends Controller
{
    public function __invoke(Request $request, AchievementService $achievements): JsonResponse
    {
        return response()->json($achievements->sync($request->user()));
    }
}
