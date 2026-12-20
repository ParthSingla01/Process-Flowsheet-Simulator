package com.example.flowsheet.solver.model;

import java.util.List;
import java.util.Optional;

public record StreamState(List<Double> componentMolarFlows) {
    public StreamState {
        componentMolarFlows = List.copyOf(componentMolarFlows);

        for (double flow : componentMolarFlows) {
            if (!Double.isFinite(flow) || flow < 0.0) {
                throw new IllegalArgumentException(
                        "Component molar flows must be finite and non-negative"
                );
            }
        }
    }

    public double totalFlow() {
        return componentMolarFlows.stream()
                .mapToDouble(Double::doubleValue)
                .sum();
    }

    public Optional<List<Double>> moleFractions() {
        double total = totalFlow();
        if (total == 0.0) {
            return Optional.empty();
        }

        return Optional.of(componentMolarFlows.stream()
                .map(flow -> flow / total)
                .toList());
    }
}