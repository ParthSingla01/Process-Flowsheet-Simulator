package com.example.flowsheet.solver;

/**
 * Indicates that iterative recycle-stream calculation did not reach the
 * configured convergence tolerance within its iteration limit.
 */
public final class RecycleConvergenceException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public RecycleConvergenceException(
            int maximumIterations,
            double maximumRelativeResidual
    ) {
        super(
                "Recycle calculation did not converge after "
                        + maximumIterations
                        + " iterations; maximum relative residual was "
                        + maximumRelativeResidual
        );
    }
}
