<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class ExpenseController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = Expense::query()->orderBy('date', 'desc')->orderBy('id', 'desc');

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        }

        return response()->json($query->take(100)->get());
    }

    public function store(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        $validated = $request->validate([
            'category' => 'required|string|max:100',
            'amount' => 'required|numeric|gt:0',
            'payment_method' => 'required|string',
            'description' => 'nullable|string',
            'date' => 'required|date',
        ]);

        $targetChannel = ($channel === 'merged') ? 'official' : $channel;

        $expense = Expense::create([
            'channel' => $targetChannel,
            'category' => $validated['category'],
            'amount' => $validated['amount'],
            'payment_method' => $validated['payment_method'],
            'description' => $validated['description'] ?? null,
            'date' => $validated['date'],
            'recorded_by' => $user->name ?? 'Admin',
        ]);

        return response()->json($expense, 201);
    }

    public function destroy(Request $request, $id): JsonResponse
    {
        $expense = Expense::findOrFail($id);
        $expense->delete();
        return response()->json(['message' => 'Expense deleted successfully.']);
    }
}
