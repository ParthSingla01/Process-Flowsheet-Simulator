package com.example.flowsheet.solver.model;

import java.util.Map;

public record Unit(String id, UnitType type, Map<String, Object> params) {
    public Unit {
        params = Map.copyOf(params);
    }
}