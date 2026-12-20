package com.example.flowsheet.solver.unit;

import com.example.flowsheet.solver.model.StreamState;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class SeparatorModel {

    private static final double FRACTION_TOLERANCE = 1e-9;

    public Map<String, StreamState> calculate(
            StreamState inlet,
            Map<String, List<Double>> recoveryByOutlet
    ) {
        if (inlet == null) {
            throw new IllegalArgumentException("Separator inlet must not be null");
        }

        int componentCount = inlet.componentMolarFlows().size();
        if (componentCount == 0) {
            throw new IllegalArgumentException("Separator inlet must contain components");
        }
        if (recoveryByOutlet == null || recoveryByOutlet.size() < 2) {
            throw new IllegalArgumentException("Separator requires at least 2 outlets");
        }

        double[] recoverySums = new double[componentCount];

        for (Map.Entry<String, List<Double>> entry : recoveryByOutlet.entrySet()) {
            String streamId = entry.getKey();
            List<Double> recoveries = entry.getValue();

            if (streamId == null || streamId.isBlank()) {
                throw new IllegalArgumentException("Separator outlet stream IDs must not be blank");
            }
            if (recoveries == null || recoveries.size() != componentCount) {
                throw new IllegalArgumentException(
                        "Recovery vector for " + streamId
                                + " must contain " + componentCount + " values"
                );
            }

            for (int i = 0; i < componentCount; i++) {
                Double recovery = recoveries.get(i);
                if (recovery == null || !Double.isFinite(recovery)
                        || recovery < 0.0 || recovery > 1.0) {
                    throw new IllegalArgumentException(
                            "Separator recoveries must be finite values from 0 to 1"
                    );
                }
                recoverySums[i] += recovery;
            }
        }

        for (int i = 0; i < componentCount; i++) {
            if (Math.abs(recoverySums[i] - 1.0) > FRACTION_TOLERANCE) {
                throw new IllegalArgumentException(
                        "Outlet recoveries for component index " + i + " must sum to 1"
                );
            }
        }

        Map<String, StreamState> outputs = new LinkedHashMap<>();

        for (Map.Entry<String, List<Double>> entry : recoveryByOutlet.entrySet()) {
            List<Double> componentFlows = new ArrayList<>();

            for (int i = 0; i < componentCount; i++) {
                componentFlows.add(
                        inlet.componentMolarFlows().get(i) * entry.getValue().get(i)
                );
            }

            outputs.put(entry.getKey(), new StreamState(componentFlows));
        }

        return Map.copyOf(outputs);
    }
}