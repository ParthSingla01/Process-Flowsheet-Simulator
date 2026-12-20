package com.example.flowsheet.solver.model;

import java.util.List;

public record Flowsheet(
        List<Component> components,
        List<Unit> units,
        List<ProcessStream> streams
) {
    public Flowsheet {
        components = List.copyOf(components);
        units = List.copyOf(units);
        streams = List.copyOf(streams);
    }
}