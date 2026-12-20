package com.example.flowsheet.solver.unit;

import com.example.flowsheet.solver.model.StreamState;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class SplitterModel {

    private static final double FRACTION_TOLERANCE = 1e-9;

    public Map<String, StreamState> calculate(
            StreamState inlet,
            Map<String, Double> splitFractions
    ) {
        if (inlet == null) {
            throw new IllegalArgumentException("Splitter inlet must not be null");
        }
        if (inlet.componentMolarFlows().isEmpty()) {
            throw new IllegalArgumentException("Splitter inlet must contain components");
        }
        if (splitFractions == null || splitFractions.size() < 2) {
            throw new IllegalArgumentException("Splitter requires at least 2 outlets");
        }

        double sum = 0.0;
        for (Map.Entry<String, Double> entry : splitFractions.entrySet()) {
            String streamId = entry.getKey();
            Double fraction = entry.getValue();

            if (streamId == null || streamId.isBlank()) {
                throw new IllegalArgumentException("Splitter outlet stream IDs must not be blank");
            }
            if (fraction == null || !Double.isFinite(fraction)
                    || fraction < 0.0 || fraction > 1.0) {
                throw new IllegalArgumentException(
                        "Splitter fractions must be finite values from 0 to 1"
                );
            }

            sum += fraction;
        }

        if (Math.abs(sum - 1.0) > FRACTION_TOLERANCE) {
            throw new IllegalArgumentException("Splitter fractions must sum to 1");
        }

        Map<String, StreamState> outputs = new LinkedHashMap<>();
        for (Map.Entry<String, Double> entry : splitFractions.entrySet()) {
            List<Double> componentFlows = new ArrayList<>();

            for (double inletFlow : inlet.componentMolarFlows()) {
                componentFlows.add(inletFlow * entry.getValue());
            }

            outputs.put(entry.getKey(), new StreamState(componentFlows));
        }

        return Map.copyOf(outputs);
    }
}