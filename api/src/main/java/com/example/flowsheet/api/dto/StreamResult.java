package com.example.flowsheet.api.dto;

import java.util.List;

public record StreamResult(
        String id,
        String fromUnitId,
        String toUnitId,
        double totalFlow,
        List<Double> moleFractions
) {
}