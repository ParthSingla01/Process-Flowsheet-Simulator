package com.example.flowsheet.solver.unit;

import com.example.flowsheet.solver.model.StreamState;

import java.util.ArrayList;
import java.util.List;

public final class ReactorModel {

    private static final double FLOW_TOLERANCE = 1e-9;

    public StreamState calculate(
            StreamState inlet,
            List<Double> stoichiometry,
            int basisComponentIndex,
            double conversion
    ) {
        if (inlet == null) {
            throw new IllegalArgumentException("Reactor inlet must not be null");
        }

        int componentCount = inlet.componentMolarFlows().size();
        if (componentCount == 0) {
            throw new IllegalArgumentException("Reactor inlet must contain components");
        }
        if (stoichiometry == null || stoichiometry.size() != componentCount) {
            throw new IllegalArgumentException(
                    "Stoichiometry must have one value per component"
            );
        }
        if (basisComponentIndex < 0 || basisComponentIndex >= componentCount) {
            throw new IllegalArgumentException("Basis component index is out of range");
        }
        if (!Double.isFinite(conversion) || conversion < 0.0 || conversion > 1.0) {
            throw new IllegalArgumentException("Conversion must be between 0 and 1");
        }

        for (Double coefficient : stoichiometry) {
            if (coefficient == null || !Double.isFinite(coefficient)) {
                throw new IllegalArgumentException(
                        "Stoichiometric coefficients must be finite"
                );
            }
        }

        double basisCoefficient = stoichiometry.get(basisComponentIndex);
        if (basisCoefficient >= 0.0) {
            throw new IllegalArgumentException(
                    "Basis component must have a negative stoichiometric coefficient"
            );
        }

        double extent = conversion
                * inlet.componentMolarFlows().get(basisComponentIndex)
                / Math.abs(basisCoefficient);

        List<Double> outletFlows = new ArrayList<>(componentCount);

        for (int i = 0; i < componentCount; i++) {
            double outletFlow = inlet.componentMolarFlows().get(i)
                    + stoichiometry.get(i) * extent;

            if (!Double.isFinite(outletFlow) || outletFlow < -FLOW_TOLERANCE) {
                throw new IllegalArgumentException(
                        "Reaction would produce a negative flow for component index " + i
                );
            }

            outletFlows.add(Math.max(0.0, outletFlow));
        }

        return new StreamState(outletFlows);
    }
}