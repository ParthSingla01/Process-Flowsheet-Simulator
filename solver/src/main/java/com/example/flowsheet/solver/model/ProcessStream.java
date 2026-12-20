package com.example.flowsheet.solver.model;

public record ProcessStream(
        String id,
        String fromUnitId,
        String toUnitId
) {
}