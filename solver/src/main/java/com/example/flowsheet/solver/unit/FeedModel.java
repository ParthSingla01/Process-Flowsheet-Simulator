package com.example.flowsheet.solver.unit;

import com.example.flowsheet.solver.model.StreamState;

import java.util.ArrayList;
import java.util.List;

public final class FeedModel {

    private static final double FRACTION_TOLERANCE = 1e-9;

    public StreamState calculate(double totalFlow, List<Double> moleFractions) {
        if (!Double.isFinite(totalFlow) || totalFlow <= 0.0) {
            throw new IllegalArgumentException("Feed total flow must be finite and positive");
        }
        if (moleFractions == null || moleFractions.isEmpty()) {
            throw new IllegalArgumentException("Feed mole fractions must not be empty");
        }

        double sum = 0.0;
        List<Double> componentFlows = new ArrayList<>();

        for (Double fraction : moleFractions) {
            if (fraction == null || !Double.isFinite(fraction) || fraction < 0.0) {
                throw new IllegalArgumentException(
                        "Feed mole fractions must be finite and non-negative"
                );
            }

            sum += fraction;
            componentFlows.add(totalFlow * fraction);
        }

        if (Math.abs(sum - 1.0) > FRACTION_TOLERANCE) {
            throw new IllegalArgumentException("Feed mole fractions must sum to 1");
        }

        return new StreamState(componentFlows);
    }
}