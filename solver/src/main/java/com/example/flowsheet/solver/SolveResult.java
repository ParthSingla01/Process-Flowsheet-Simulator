package com.example.flowsheet.solver;

import com.example.flowsheet.solver.model.StreamState;

import java.util.Map;

/**
 * A solved stream-state map together with convergence diagnostics.
 * Acyclic flowsheets report zero recycle iterations and zero residual.
 */
public record SolveResult(
        Map<String, StreamState> streamStates,
        int iterations,
        double residual
) {
    public SolveResult {
        streamStates = Map.copyOf(streamStates);

        if (iterations < 0) {
            throw new IllegalArgumentException("Iteration count must be non-negative");
        }
        if (!Double.isFinite(residual) || residual < 0.0) {
            throw new IllegalArgumentException("Residual must be finite and non-negative");
        }
    }
}
