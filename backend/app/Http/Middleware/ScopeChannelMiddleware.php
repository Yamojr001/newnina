<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ScopeChannelMiddleware
{
    /**
     * Handle an incoming request and enforce channel scope.
     */
    public function handle(Request $request, Closure $next, ?string $enforcedChannel = null): Response
    {
        // 1. Determine channel from middleware argument, route path, or header
        $channel = $enforcedChannel;

        if (!$channel) {
            $path = $request->path();
            if (str_starts_with($path, 'api/official')) {
                $channel = 'official';
            } elseif (str_starts_with($path, 'api/cash')) {
                $channel = 'cash';
            } elseif (str_starts_with($path, 'api/merged')) {
                $channel = 'merged';
            } else {
                $headerScope = strtolower($request->header('X-System-Scope', $request->header('X-Channel', $request->query('scope', 'official'))));
                $channel = in_array($headerScope, ['official', 'cash', 'merged']) ? $headerScope : 'official';
            }
        }

        // 2. Set channel in request attributes and container
        $request->attributes->set('channel', $channel);
        app()->instance('current_channel', $channel);

        // 3. Check authenticated user's channel access
        $user = $request->user();
        if ($user) {
            if ($user->channel_access === 'OFFICIAL' && in_array($channel, ['cash', 'merged'])) {
                return response()->json([
                    'message' => 'Access denied.',
                ], 403);
            }

            if ($user->channel_access === 'CASH' && in_array($channel, ['official', 'merged'])) {
                return response()->json([
                    'message' => 'Access denied.',
                ], 403);
            }

            if ($channel === 'merged' && !in_array($user->role, ['admin', 'general_manager'])) {
                return response()->json([
                    'message' => 'Access denied.',
                ], 403);
            }
        }

        return $next($request);
    }
}
